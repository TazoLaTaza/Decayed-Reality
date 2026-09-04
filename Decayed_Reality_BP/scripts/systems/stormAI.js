import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { overworld as getOverworld } from "../core/world.js";
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const num = (key, fallback) => {
    const raw = Config.get(key, fallback), value = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(value) ? value : fallback;
};
const int = (key, fallback) => Math.floor(num(key, fallback));
const bool = (key, fallback) => Config.get(key, fallback) !== false;
const dynNumber = (entity, key, fallback = 0) => {
    try {
        const value = entity.getDynamicProperty(key);
        return typeof value === "number" && Number.isFinite(value) ? value : fallback;
    }
    catch (error) {
        reportCaughtError("systems/stormAI", "const value=entity.getDynamicProperty(key);return typeof value===\"number\"&&Number.isFinite(value)?value:fallback at source line 61", error);
        return fallback;
    }
};
const dynString = (entity, key) => {
    try {
        const value = entity.getDynamicProperty(key);
        return typeof value === "string" ? value : undefined;
    }
    catch (error) {
        reportCaughtError("systems/stormAI", "const value=entity.getDynamicProperty(key);return typeof value===\"string\"?value:undefined at source line 64", error);
        return undefined;
    }
};
const hasFamily = (entity, family) => { try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
}
catch (error) {
    reportCaughtError("systems/stormAI", "return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 66", error);
    return false;
} };
const entityHasSheared = (entity) => {
    if (!entity)
        return false;
    try {
        const component = entity.getComponent("minecraft:is_sheared");
        return typeof component?.value === "boolean" ? component.value : !!component;
    }
    catch (error) {
        reportCaughtError("systems/stormAI", "read minecraft:is_sheared component", error);
        return false;
    }
};
const sameDimension = (a, b) => a.dimension.id === b.dimension.id;
const runCommandSafe = (dimension, command) => { try {
    dimension.runCommand(command.startsWith("/") ? command.slice(1) : command);
}
catch (error) {
    reportCaughtError("systems/stormAI", "dimension.runCommand(command.startsWith(\"/\")?command.slice(1):command) at source line 72", error);
} };
const isSpectator = (player) => { try {
    return String(player.getGameMode()).toLowerCase().includes("spectator");
}
catch (error) {
    reportCaughtError("systems/stormAI", "return String(player.getGameMode()).toLowerCase().includes(\"spectator\") at source line 73", error);
    return false;
} };
const cachedSkinId = (entity) => {
    const cached = cache.stormDragonDataById?.get(entity.id);
    if (cached)
        return cached.skinId;
    try {
        const value = entity.getComponent("minecraft:skin_id")?.value;
        return typeof value === "number" ? value : null;
    }
    catch (error) {
        reportCaughtError("systems/stormAI", "const value=entity.getComponent(\"minecraft:skin_id\")?.value;return typeof value===\"number\"?value:null at source line 79", error);
        return null;
    }
};
const nearestMainStorm = (from) => {
    let best = null, bestSq = Infinity;
    for (const dragon of cache.mainStormDragons ?? []) {
        if (!dragon?.isValid || dragon.dimension.id !== from.dimension.id)
            continue;
        const data = cache.stormDragonDataById?.get(dragon.id);
        if (data?.skinId === 2 || !data?.group)
            continue;
        const a = from.location, b = dragon.location, dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestSq) {
            bestSq = d2;
            best = dragon;
        }
    }
    return best;
};
class StormAIController {
    constructor() {
        this.ACTION_AGGRESSIVE = 0;
        this.ACTION_DEFENSIVE = 1;
        this.ACTION_SIEGE = 2;
        this.ACTION_RAGE_LITE = 3;
        this.ACTIONS = [0, 1, 2];
        this.currentRotationBias = 0;
        this.alertness = 0;
        this.sessionData = new Map();
        this._cachedNearestPlayer = null;
        this._cfgTick = -9999;
        this.lastStuckCheckTick = new Map();
        this.dormantStorms = new Set();
        this._refreshCfg = () => {
            const tick = system.currentTick;
            if (this._cfg && tick - this._cfgTick < 40)
                return this._cfg;
            this._cfgTick = tick;
            this._cfg = {
                enabled: bool("stormBehavior.stormAI.enabled", true),
                learningRate: clamp(num("stormBehavior.stormAI.learning_rate", 0.2), 0, 1),
                discount: clamp(num("stormBehavior.stormAI.discount_factor", 0.9), 0, 1),
                startTemp: Math.max(0.001, num("stormBehavior.stormAI.start_temp", 2)),
                minTemp: Math.max(0.001, num("stormBehavior.stormAI.min_temp", 0.1)),
                cooling: clamp(num("stormBehavior.stormAI.cooling_rate", 0.995), 0.5, 0.99999),
                decisionInterval: clamp(int("stormBehavior.stormAI.decision_interval", 60), 1, 600),
                stopDistance: clamp(num("stormBehavior.stormAI.stop_distance", 16), 0, 200),
                skullTickMod: clamp(int("stormBehavior.stormAI.skulls.tick_mod", 2), 1, 40),
                skullSearchRadius: clamp(num("stormBehavior.stormAI.skulls.search_radius", 30), 1, 256),
                skullBaseHoming: clamp(num("stormBehavior.stormAI.skulls.base_homing", 0.06), 0, 1),
                skullSiegeHoming: clamp(num("stormBehavior.stormAI.skulls.siege_homing", 0.12), 0, 1),
                stuckCheckInterval: clamp(int("stormBehavior.stormAI.stuck.check_interval", 80), 1, 1200),
                stuckMinDistSq: Math.max(0, num("stormBehavior.stormAI.stuck.min_dist_sq", 4)),
                unstickExplosionRadius: clamp(num("stormBehavior.stormAI.stuck.explosion_radius", 2), 0, 10),
                reward: {
                    dmgDealtMult: num("stormBehavior.stormAI.reward.damage_dealt_mult", 3),
                    dmgTakenMult: num("stormBehavior.stormAI.reward.damage_taken_mult", 1),
                    boredomTick: num("stormBehavior.stormAI.reward.boredom_start_ticks", 100),
                    boredomPenalty: num("stormBehavior.stormAI.reward.boredom_penalty", -2),
                    frustrationCap: num("stormBehavior.stormAI.reward.frustration_cap", 20),
                    frustrationRate: num("stormBehavior.stormAI.reward.frustration_rate", 10),
                    hintAggressiveClose: num("stormBehavior.stormAI.reward.hint_aggressive_close", 0.5),
                    hintDefensiveHurtSurvive: num("stormBehavior.stormAI.reward.hint_defensive_hurt_survive", 1),
                    hintDefensiveCoward: num("stormBehavior.stormAI.reward.hint_defensive_coward", -0.5),
                    hintSiegeKite: num("stormBehavior.stormAI.reward.hint_siege_kite", 0.2)
                },
                aura: {
                    enabled: bool("stormBehavior.stormAI.commanded_aura.enabled", true),
                    baseRadius: clamp(num("stormBehavior.stormAI.commanded_aura.base_radius", 3), 0, 64),
                    tickInterval: clamp(int("stormBehavior.stormAI.commanded_aura.tick_interval", 10), 1, 200),
                    duration: clamp(int("stormBehavior.stormAI.commanded_aura.effect_duration", 25), 1, 200),
                    amplifier: clamp(int("stormBehavior.stormAI.commanded_aura.effect_amplifier", 0), 0, 10),
                    variantDisable: clamp(int("stormBehavior.stormAI.commanded_aura.disable_if_variant", 1), -1, 99),
                    markStart: clamp(int("stormBehavior.stormAI.commanded_aura.mark_start", 15), 0, 99),
                    markScale: clamp(num("stormBehavior.stormAI.commanded_aura.mark_scale_per_variant", 0.05), 0, 1),
                    excludeFamily: String(Config.get("stormBehavior.stormAI.commanded_aura.exclude_family", "wither_storm") ?? "wither_storm")
                }
            };
            return this._cfg;
        };
        this.update = (storm) => {
            if (!storm?.isValid)
                return;
            const config = this._refreshCfg();
            if (!config.enabled)
                return;
            if (this.isPlayDead(storm)) {
                this.enterDormant(storm);
                return;
            }
            this.dormantStorms.delete(storm.id);
            try {
                const tick = system.currentTick;
                this._cachedNearestPlayer = this.getNearestPlayer(storm);
                this.checkStuck(storm, tick);
                if (tick % config.decisionInterval === 0)
                    this.performLearningStep(storm);
                this.applyCurrentAction(storm);
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "const tick=system.currentTick; this._cachedNearestPlayer=this.getNearestPlayer(storm); this.checkStuck(storm,tick); if(tick%config.decisionI at source line 178", error);
            }
            finally {
                this._cachedNearestPlayer = null;
            }
        };
        this.enterDormant = (storm) => {
            if (this.dormantStorms.has(storm.id))
                return;
            this.dormantStorms.add(storm.id);
            this.sessionData.delete(storm.id);
            this.lastStuckCheckTick.delete(storm.id);
            try {
                storm.setDynamicProperty("rage_lite_active", false);
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "storm.setDynamicProperty(\"rage_lite_active\",false) at source line 187", error);
            }
            for (const effect of ["speed", "strength", "resistance", "regeneration"]) {
                try {
                    storm.removeEffect(effect);
                }
                catch (error) {
                    reportCaughtError("systems/stormAI", "storm.removeEffect(effect) at source line 188", error);
                }
            }
        };
        this.performLearningStep = (storm) => {
            const currentState = this.getEnvironmentState(storm), nextAction = this.chooseAction(storm, currentState);
            const lastState = dynString(storm, "q_last_state"), rawLastAction = dynNumber(storm, "q_last_action", -1);
            if (lastState !== undefined && rawLastAction >= 0) {
                const lastAction = rawLastAction;
                const reward = this.calculateReward(storm);
                this.updateQTable(storm, lastState, lastAction, reward, currentState, nextAction);
            }
            try {
                storm.setDynamicProperty("q_last_state", currentState);
                storm.setDynamicProperty("q_last_action", nextAction);
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "storm.setDynamicProperty(\"q_last_state\",currentState);storm.setDynamicProperty(\"q_last_action\",nextAction) at source line 199", error);
            }
            this.resetSessionData(storm);
        };
        this.getEnvironmentState = (storm) => {
            let hpPct = 1;
            try {
                const hp = storm.getComponent("minecraft:health");
                if (hp)
                    hpPct = hp.currentValue / Math.max(1, hp.effectiveMax);
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "const hp=storm.getComponent(\"minecraft:health\");if(hp)hpPct=hp.currentValue/Math.max(1,hp.effectiveMax) at source line 205", error);
            }
            const hpState = hpPct < 0.3 ? "CRIT" : hpPct < 0.7 ? "LOW" : "HIGH";
            const nearest = this._cachedNearestPlayer ?? this.getNearestPlayer(storm);
            const distanceSq = nearest ? this.distSq(storm.location, nearest.location) : 9999;
            const distanceState = distanceSq < 400 ? "CLOSE" : "FAR";
            const frustration = dynNumber(storm, "storm_frustration", 0), combatState = frustration > 5 ? "RAGE" : "CALM";
            const hungerState = system.currentTick - dynNumber(storm, "last_fed_tick", -9999) > 600 ? "HUNGRY" : "FED";
            let verticalState = "LEVEL";
            if (nearest) {
                const dy = nearest.location.y - storm.location.y;
                if (dy > 10)
                    verticalState = "ABOVE";
                else if (dy < -10)
                    verticalState = "BELOW";
            }
            let nearbyCount = 0;
            for (const player of cache.players ?? []) {
                if (!player?.isValid || player.dimension.id !== storm.dimension.id || isSpectator(player))
                    continue;
                if (this.distSq(storm.location, player.location) < 4096)
                    nearbyCount++;
            }
            const crowdState = nearbyCount > 1 ? "SWARM" : "SOLO";
            let losState = "CLEAR";
            if (nearest) {
                const from = { x: storm.location.x, y: storm.location.y + 5, z: storm.location.z };
                const to = { x: nearest.location.x, y: nearest.location.y + 1, z: nearest.location.z };
                const delta = this.sub(to, from), distance = Math.sqrt(delta.x * delta.x + delta.y * delta.y + delta.z * delta.z);
                if (distance > 1) {
                    try {
                        if (storm.dimension.getBlockFromRay(from, this.norm(delta), { maxDistance: distance, includeLiquidBlocks: false, includePassableBlocks: false }))
                            losState = "BLOCKED";
                    }
                    catch (error) {
                        reportCaughtError("systems/stormAI", "if(storm.dimension.getBlockFromRay(from,this.norm(delta),{maxDistance:distance,includeLiquidBlocks:false,includePassableBlocks:false}))losSt at source line 229", error);
                    }
                }
            }
            return `${hpState}_${distanceState}_${combatState}_${verticalState}_${crowdState}_${losState}_${hungerState}`;
        };
        this.chooseAction = (storm, state) => {
            const config = this._cfg ?? this._refreshCfg();
            let temp = dynNumber(storm, "q_temp", config.startTemp);
            if (!Number.isFinite(temp) || temp <= 0)
                temp = config.startTemp;
            const values = this.ACTIONS.map(action => this.getQValue(storm, state, action)), max = Math.max(...values);
            const exps = values.map(value => Math.exp((value - max) / temp)), sum = exps.reduce((a, b) => a + b, 0);
            let roll = Math.random(), chosen = this.ACTION_AGGRESSIVE;
            for (let i = 0; i < this.ACTIONS.length; i++) {
                roll -= exps[i] / sum;
                if (roll <= 0) {
                    chosen = this.ACTIONS[i];
                    break;
                }
            }
            try {
                storm.setDynamicProperty("q_temp", Math.max(config.minTemp, temp * config.cooling));
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "storm.setDynamicProperty(\"q_temp\",Math.max(config.minTemp,temp*config.cooling)) at source line 246", error);
            }
            return chosen;
        };
        this.getQValue = (storm, state, action) => {
            const value = storm.getDynamicProperty(`qtable_${state}_${action}`);
            return typeof value === "number" ? value : action === this.ACTION_AGGRESSIVE ? 10 : 0;
        };
        this.updateQTable = (storm, state, action, reward, nextState, nextAction) => {
            const config = this._cfg ?? this._refreshCfg(), current = this.getQValue(storm, state, action), next = this.getQValue(storm, nextState, nextAction);
            const value = current + config.learningRate * (reward + config.discount * next - current);
            try {
                storm.setDynamicProperty(`qtable_${state}_${action}`, value);
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "storm.setDynamicProperty(`qtable_${state}_${action}`,value) at source line 258", error);
            }
        };
        this.calculateReward = (storm) => {
            const data = this.sessionData.get(storm.id);
            if (!data)
                return 0;
            const rewardConfig = (this._cfg ?? this._refreshCfg()).reward;
            const lastAction = dynNumber(storm, "q_last_action", this.ACTION_AGGRESSIVE);
            let reward = dynNumber(storm, "temp_damage_dealt", 0) * rewardConfig.dmgDealtMult;
            let hpPct = 1, hpLost = 0;
            try {
                const hp = storm.getComponent("minecraft:health");
                if (hp) {
                    hpPct = hp.currentValue / Math.max(1, hp.effectiveMax);
                    hpLost = data.startHP - hp.currentValue;
                    if (hpLost > 0)
                        reward -= hpLost * rewardConfig.dmgTakenMult;
                }
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "const hp=storm.getComponent(\"minecraft:health\"); if(hp){hpPct=hp.currentValue/Math.max(1,hp.effectiveMax);hpLost=data.startHP-hp.currentValu at source line 272", error);
            }
            const ticksSinceHit = system.currentTick - dynNumber(storm, "last_hit_tick", 0);
            let frustration = 0;
            if (ticksSinceHit > rewardConfig.boredomTick) {
                reward += rewardConfig.boredomPenalty;
                frustration = Math.min(rewardConfig.frustrationCap, (ticksSinceHit - rewardConfig.boredomTick) / Math.max(1, rewardConfig.frustrationRate));
            }
            try {
                storm.setDynamicProperty("storm_frustration", frustration);
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "storm.setDynamicProperty(\"storm_frustration\",frustration) at source line 280", error);
            }
            const nearest = this._cachedNearestPlayer ?? this.getNearestPlayer(storm), currentDistance = nearest ? this.distSq(storm.location, nearest.location) : 99999;
            const improvement = data.startDistSq - currentDistance;
            if (lastAction === this.ACTION_AGGRESSIVE && improvement > 25)
                reward += rewardConfig.hintAggressiveClose;
            else if (lastAction === this.ACTION_DEFENSIVE) {
                if (hpPct < 0.5 && hpLost <= 0)
                    reward += rewardConfig.hintDefensiveHurtSurvive;
                if (hpPct > 0.8)
                    reward += rewardConfig.hintDefensiveCoward;
            }
            else if (lastAction === this.ACTION_SIEGE && improvement < -100)
                reward += rewardConfig.hintSiegeKite;
            else if (lastAction === this.ACTION_RAGE_LITE) {
                const hungry = system.currentTick - dynNumber(storm, "last_fed_tick", -9999) > 600;
                reward += frustration > 25 && hungry ? 5 : -2;
            }
            return reward;
        };
        this.resetSessionData = (storm) => {
            const nearest = this._cachedNearestPlayer ?? this.getNearestPlayer(storm), distance = nearest ? this.distSq(storm.location, nearest.location) : 99999;
            let hpValue = 100;
            try {
                hpValue = storm.getComponent("minecraft:health")?.currentValue ?? 100;
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "hpValue=storm.getComponent(\"minecraft:health\")?.currentValue??100 at source line 299", error);
            }
            this.sessionData.set(storm.id, { startHP: hpValue, startDistSq: distance });
            try {
                storm.setDynamicProperty("temp_damage_dealt", 0);
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "storm.setDynamicProperty(\"temp_damage_dealt\",0) at source line 301", error);
            }
        };
        this.applyCurrentAction = (storm) => {
            const config = this._cfg ?? this._refreshCfg(), refresh = system.currentTick % 20 === 0;
            const action = dynNumber(storm, "q_last_action", this.ACTION_AGGRESSIVE);
            const nearest = this._cachedNearestPlayer ?? this.getNearestPlayer(storm), distance = Math.sqrt(nearest ? this.distSq(storm.location, nearest.location) : 99999);
            this.alertness = 0;
            this.currentRotationBias = 0;
            try {
                storm.setDynamicProperty("rage_lite_active", action === this.ACTION_RAGE_LITE);
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "storm.setDynamicProperty(\"rage_lite_active\",action===this.ACTION_RAGE_LITE) at source line 309", error);
            }
            try {
                if (action === this.ACTION_AGGRESSIVE) {
                    this.alertness = 3;
                    if (refresh) {
                        this.removeEffects(storm, ["resistance", "regeneration"]);
                        if (distance > config.stopDistance)
                            storm.addEffect("speed", 40, { amplifier: 1, showParticles: false });
                        else
                            storm.removeEffect("speed");
                        storm.addEffect("strength", 40, { amplifier: 1, showParticles: false });
                    }
                }
                else if (action === this.ACTION_DEFENSIVE) {
                    this.alertness = 2;
                    this.currentRotationBias = 25;
                    if (refresh) {
                        this.removeEffects(storm, ["speed", "strength"]);
                        storm.addEffect("resistance", 40, { amplifier: 1, showParticles: true });
                        storm.addEffect("regeneration", 40, { amplifier: 4, showParticles: true });
                    }
                }
                else if (action === this.ACTION_SIEGE) {
                    this.alertness = 0.5;
                    if (refresh)
                        this.removeEffects(storm, ["speed", "strength", "resistance", "regeneration"]);
                    if (system.currentTick % 120 === 0 && nearest)
                        this.tryBunkerBuster(storm, nearest);
                }
                else if (action === this.ACTION_RAGE_LITE) {
                    this.alertness = 3.5;
                }
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "if(action===this.ACTION_AGGRESSIVE){ this.alertness=3; if(refresh){ this.removeEffects(storm,[\"resistance\",\"regeneration\"]); if(distance>con at source line 333", error);
            }
        };
        this.removeEffects = (entity, effects) => { for (const effect of effects)
            try {
                entity.removeEffect(effect);
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "entity.removeEffect(effect) at source line 336", error);
            } };
        this.tryBunkerBuster = (storm, target) => {
            const start = { x: storm.location.x, y: storm.location.y + 5, z: storm.location.z }, end = { x: target.location.x, y: target.location.y + 1, z: target.location.z };
            const delta = this.sub(end, start), distance = Math.sqrt(delta.x * delta.x + delta.y * delta.y + delta.z * delta.z);
            if (distance <= 1)
                return;
            try {
                const hit = storm.dimension.getBlockFromRay(start, this.norm(delta), { maxDistance: distance, includeLiquidBlocks: false, includePassableBlocks: false });
                if (!hit?.block?.location)
                    return;
                const block = hit.block.location, hitDistance = Math.sqrt(this.distSq(start, block));
                if (hitDistance < distance - 2.5 && this.canExplode(storm))
                    storm.dimension.createExplosion(block, 5, { breaksBlocks: true, source: storm });
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "const hit=storm.dimension.getBlockFromRay(start,this.norm(delta),{maxDistance:distance,includeLiquidBlocks:false,includePassableBlocks:false at source line 347", error);
            }
        };
        this.updateSmartSkulls = (storm) => {
            const config = this._cfg ?? this._refreshCfg();
            if (system.currentTick % config.skullTickMod !== 0)
                return;
            const action = dynNumber(storm, "q_last_action", this.ACTION_AGGRESSIVE);
            this.runSkullLogic(storm, action === this.ACTION_SIEGE ? config.skullSiegeHoming : config.skullBaseHoming, config.skullSearchRadius);
        };
        this.runSkullLogic = (storm, homingStrength, searchRadius) => {
            let skulls = [];
            try {
                skulls = storm.dimension.getEntities({ type: "minecraft:wither_skull", location: storm.location, maxDistance: searchRadius });
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "skulls=storm.dimension.getEntities({type:\"minecraft:wither_skull\",location:storm.location,maxDistance:searchRadius}) at source line 359", error);
                return;
            }
            if (!skulls.length)
                return;
            const players = (cache.players ?? []).filter(player => player?.isValid && player.dimension.id === storm.dimension.id && !isSpectator(player));
            if (!players.length)
                return;
            for (const skull of skulls)
                if (skull?.isValid)
                    this.steerSkull(skull, players, homingStrength);
        };
        this.steerSkull = (skull, players, strength) => {
            let nearest = null, minDistance = Infinity;
            for (const player of players) {
                const distance = this.distSq(skull.location, player.location);
                if (distance < minDistance) {
                    minDistance = distance;
                    nearest = player;
                }
            }
            if (!nearest || minDistance >= 3600)
                return;
            try {
                const velocity = skull.getVelocity(), speed = Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y + velocity.z * velocity.z);
                if (speed <= 0.1)
                    return;
                const desired = this.norm(this.sub(nearest.location, skull.location)), current = this.norm(velocity);
                skull.applyImpulse({ x: (desired.x - current.x) * strength * speed * 0.5, y: (desired.y - current.y) * strength * speed * 0.5, z: (desired.z - current.z) * strength * speed * 0.5 });
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "const velocity=skull.getVelocity(),speed=Math.sqrt(velocity.x*velocity.x+velocity.y*velocity.y+velocity.z*velocity.z); if(speed<=0.1)return; at source line 375", error);
            }
        };
        this.checkStuck = (storm, tick) => {
            const config = this._cfg ?? this._refreshCfg(), last = this.lastStuckCheckTick.get(storm.id) ?? tick;
            if (!this.lastStuckCheckTick.has(storm.id)) {
                this.lastStuckCheckTick.set(storm.id, tick);
                this.storeStuckPosition(storm);
                return;
            }
            if (tick - last < config.stuckCheckInterval)
                return;
            this.lastStuckCheckTick.set(storm.id, tick);
            const lastX = dynNumber(storm, "last_stuck_x", storm.location.x), lastZ = dynNumber(storm, "last_stuck_z", storm.location.z);
            const dx = storm.location.x - lastX, dz = storm.location.z - lastZ;
            if (dx * dx + dz * dz < config.stuckMinDistSq)
                this.unstick(storm);
            this.storeStuckPosition(storm);
        };
        this.storeStuckPosition = (storm) => { try {
            storm.setDynamicProperty("last_stuck_x", storm.location.x);
            storm.setDynamicProperty("last_stuck_z", storm.location.z);
        }
        catch (error) {
            reportCaughtError("systems/stormAI", "storm.setDynamicProperty(\"last_stuck_x\",storm.location.x);storm.setDynamicProperty(\"last_stuck_z\",storm.location.z) at source line 389", error);
        } };
        this.unstick = (storm) => {
            const radius = (this._cfg ?? this._refreshCfg()).unstickExplosionRadius;
            try {
                if (this.canExplode(storm))
                    storm.dimension.createExplosion(storm.location, radius, { breaksBlocks: true, source: storm });
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "if(this.canExplode(storm))storm.dimension.createExplosion(storm.location,radius,{breaksBlocks:true,source:storm}) at source line 393", error);
            }
        };
        this.distSq = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return dx * dx + dy * dy + dz * dz; };
        this.sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
        this.norm = (value) => { const length = Math.sqrt(value.x * value.x + value.y * value.y + value.z * value.z); return length ? { x: value.x / length, y: value.y / length, z: value.z / length } : { x: 0, y: 0, z: 0 }; };
        this.getSkinId = (entity) => cachedSkinId(entity);
        this.isPlayDead = (entity) => entity.typeId === "minecraft:ender_dragon" && cachedSkinId(entity) === 2;
        this.canExplode = (entity) => {
            if (this.isPlayDead(entity))
                return false;
            if (entity.typeId === "decayed:commanded_wither") {
                try {
                    if ((entity.getComponent("minecraft:mark_variant")?.value ?? 0) <= 15)
                        return false;
                }
                catch (error) {
                    reportCaughtError("systems/stormAI", "if((entity.getComponent(\"minecraft:mark_variant\")?.value??0)<=15)return false at source line 405", error);
                    return false;
                }
            }
            return true;
        };
        this.getNearestPlayer = (entity) => {
            let nearest = null, minDistance = Infinity;
            for (const player of cache.players ?? []) {
                if (!player?.isValid || player.dimension.id !== entity.dimension.id || isSpectator(player))
                    continue;
                const distance = this.distSq(entity.location, player.location);
                if (distance < minDistance) {
                    minDistance = distance;
                    nearest = player;
                }
            }
            return nearest;
        };
    }
}
export const StormAI = new StormAIController();
world.afterEvents.entityHurt.subscribe(event => {
    try {
        const hurt = event.hurtEntity;
        if (!hurt?.isValid)
            return;
        const isHead = hurt.typeId === "decayed:storm_head" || (hurt.typeId === "minecraft:ender_dragon" && StormAI.getSkinId(hurt) === 10);
        let storm = null;
        if (isHead) {
            storm = nearestMainStorm(hurt) ?? (cache.commandedWithers ?? []).find(entity => entity?.isValid && entity.dimension.id === hurt.dimension.id) ?? null;
            if (!storm || StormAI.isPlayDead(storm))
                return;
            const frustration = Math.min(50, dynNumber(storm, "storm_frustration", 0) + 5);
            storm.setDynamicProperty("storm_frustration", frustration);
            const state = dynString(storm, "q_last_state"), action = dynNumber(storm, "q_last_action", -1);
            if (state !== undefined && action >= 0) {
                const key = `qtable_${state}_${action}`;
                storm.setDynamicProperty(key, dynNumber(storm, key, 0) - 5);
            }
            storm.setDynamicProperty("last_hit_tick", system.currentTick);
            return;
        }
        if (hurt.typeId === "decayed:wither_storm" || (hurt.typeId === "minecraft:ender_dragon" && !StormAI.isPlayDead(hurt)) || (hurt.typeId === "decayed:commanded_wither" && entityHasSheared(hurt)))
            storm = hurt;
        if (storm)
            storm.setDynamicProperty("last_hit_tick", system.currentTick);
    }
    catch (error) {
        reportCaughtError("systems/stormAI", "const hurt=event.hurtEntity; if(!hurt?.isValid)return; const isHead=hurt.typeId===\"decayed:storm_head\"||(hurt.typeId===\"minecraft:ender_drag at source line 449", error);
    }
});
world.afterEvents.entityHitEntity.subscribe(event => {
    try {
        let attacker = event.damagingEntity;
        const victim = event.hitEntity;
        if (!attacker?.isValid || victim?.typeId !== "minecraft:player")
            return;
        try {
            const projectile = attacker.getComponent("minecraft:projectile");
            if (projectile?.owner)
                attacker = projectile.owner;
        }
        catch (error) {
            reportCaughtError("systems/stormAI", "const projectile=attacker.getComponent(\"minecraft:projectile\");if(projectile?.owner)attacker=projectile.owner at source line 457", error);
        }
        if (!attacker?.isValid || StormAI.isPlayDead(attacker))
            return;
        const isStorm = attacker.typeId === "decayed:wither_storm" || attacker.typeId === "minecraft:ender_dragon" || (attacker.typeId === "decayed:commanded_wither" && entityHasSheared(attacker));
        if (isStorm)
            attacker.setDynamicProperty("temp_damage_dealt", dynNumber(attacker, "temp_damage_dealt", 0) + 1);
    }
    catch (error) {
        reportCaughtError("systems/stormAI", "let attacker=event.damagingEntity; const victim=event.hitEntity; if(!attacker?.isValid||victim?.typeId!==\"minecraft:player\")return; try{cons at source line 461", error);
    }
});
scheduleInterval("systems/stormAI", "gameplay", () => {
    const config = StormAI._refreshCfg();
    if (!config.enabled || !config.aura.enabled || system.currentTick % config.aura.tickInterval !== 0)
        return;
    for (const wither of cache.commandedWithers ?? []) {
        if (!wither?.isValid)
            continue;
        try {
            if (config.aura.variantDisable >= 0 && (wither.getComponent("minecraft:variant")?.value ?? 0) === config.aura.variantDisable)
                continue;
        }
        catch (error) {
            reportCaughtError("systems/stormAI", "if(config.aura.variantDisable>=0&&(wither.getComponent(\"minecraft:variant\")?.value??0)===config.aura.variantDisable)continue at source line 472", error);
        }
        let radius = config.aura.baseRadius;
        try {
            const mark = wither.getComponent("minecraft:mark_variant")?.value ?? 0;
            if (mark > config.aura.markStart)
                radius *= 1 + (mark - config.aura.markStart) * config.aura.markScale;
        }
        catch (error) {
            reportCaughtError("systems/stormAI", "const mark=wither.getComponent(\"minecraft:mark_variant\")?.value??0;if(mark>config.aura.markStart)radius*=1+(mark-config.aura.markStart)*conf at source line 474", error);
        }
        let entities = [];
        try {
            entities = wither.dimension.getEntities({ location: wither.location, maxDistance: radius });
        }
        catch (error) {
            reportCaughtError("systems/stormAI", "entities=wither.dimension.getEntities({location:wither.location,maxDistance:radius}) at source line 476", error);
        }
        for (const entity of entities) {
            if (!entity?.isValid || entity.id === wither.id || (config.aura.excludeFamily && hasFamily(entity, config.aura.excludeFamily)))
                continue;
            try {
                entity.addEffect("wither", config.aura.duration, { amplifier: config.aura.amplifier, showParticles: false });
            }
            catch (error) {
                reportCaughtError("systems/stormAI", "entity.addEffect(\"wither\",config.aura.duration,{amplifier:config.aura.amplifier,showParticles:false}) at source line 479", error);
            }
        }
    }
}, 5);
const beginSideGlide = (dimension, side) => {
    const animation = side === "lefty" ? "animation.commanded.glide_left" : "animation.commanded.glide_right";
    runCommandSafe(dimension, "execute as @e[type=decayed:commanded_wither,c=1] at @s run tag @p add target");
    runCommandSafe(dimension, `tag @e[type=decayed:commanded_wither,c=1] add ${side}`);
    runCommandSafe(dimension, `playanimation @e[type=decayed:commanded_wither,c=1] ${animation}`);
    const wither = (cache.commandedWithers ?? []).find(entity => entity?.isValid && entity.dimension.id === dimension.id);
    if (wither)
        try {
            dimension.playSound("block.cluster_consume", wither.location, { volume: 1, pitch: 0.9 });
        }
        catch (error) {
            reportCaughtError("systems/stormAI", "dimension.playSound(\"block.cluster_consume\",wither.location,{volume:1,pitch:0.9}) at source line 494", error);
        }
    else
        runCommandSafe(dimension, "execute as @e[type=decayed:commanded_wither,c=1] at @s run playsound block.cluster_consume @a[r=25]");
    system.runTimeout(() => {
        runCommandSafe(dimension, `tag @e[tag=${side}] remove ${side}`);
        runCommandSafe(dimension, "tag @e[tag=target] remove target");
    }, 26);
};
system.afterEvents.scriptEventReceive.subscribe(event => {
    if (event.id !== "decayed:lefty" && event.id !== "decayed:righty")
        return;
    const dimension = event.sourceEntity?.dimension ?? getOverworld();
    if (!dimension)
        return;
    beginSideGlide(dimension, event.id === "decayed:lefty" ? "lefty" : "righty");
});

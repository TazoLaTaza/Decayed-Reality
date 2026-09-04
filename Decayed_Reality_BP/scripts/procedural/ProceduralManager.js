import { reportCaughtError } from "../core/diagnostics.js";
import { Player, WeatherType, system } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { isActiveMainStorm } from "../clusters/clusterUtils.js";
import { Config } from "../customComponents/config.js";
import { sbGet, sbSet } from "../core/world.js";
import { emitStormTrigger, registerTickTask, runtimeLog } from "../ticking/TickBus.js";
const O_PP = "ws_pp", O_PR = "ws_pr";
const LEVEL_DP = "decayed:procedural_level";
const MASS_DP = "decayed:mass";
const MAX_SCORE = 2147483647;
const MAX_SCALE = 1073741823;
const levelHandlers = new Set();
const consequenceStates = new Map();
const kindMap = { weather: "procedural_weather", destruction: "procedural_destruction", difficulty: "procedural_difficulty" };
let configCache;
let configRefreshTick = -1;
let unregisterTick;
let eventsStarted = false;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const numberConfig = (key, fallback, min, max) => {
    const raw = Number(Config.get(key, fallback));
    return Number.isFinite(raw) ? clamp(raw, min, max) : fallback;
};
const boolConfig = (key, fallback) => Config.get(key, fallback) !== false;
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("procedural/ProceduralManager", "return !!entity?.isValid at source line 47", error);
    return false;
} };
const hasTag = (entity, tag) => { try {
    return entity.hasTag(tag);
}
catch (error) {
    reportCaughtError("procedural/ProceduralManager", "return entity.hasTag(tag) at source line 48", error);
    return false;
} };
const distanceSquared = (a, b) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return x * x + y * y + z * z; };
const safeNumber = (value, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
const safeProperty = (entity, key, fallback = 0) => { try {
    return safeNumber(entity.getProperty(key), fallback);
}
catch (error) {
    reportCaughtError("procedural/ProceduralManager", "return safeNumber(entity.getProperty(key),fallback) at source line 51", error);
    return fallback;
} };
const setProperty = (entity, key, value) => { try {
    entity.setProperty(key, value);
}
catch (error) {
    reportCaughtError("procedural/ProceduralManager", "entity.setProperty(key,value as never) at source line 52", error);
} };
const setDynamic = (entity, key, value) => { try {
    entity.setDynamicProperty(key, value);
}
catch (error) {
    reportCaughtError("procedural/ProceduralManager", "entity.setDynamicProperty(key,value) at source line 53", error);
} };
export const getProceduralConfig = () => {
    if (configCache && system.currentTick < configRefreshTick)
        return configCache;
    configRefreshTick = system.currentTick + 40;
    configCache = {
        enabled: boolConfig("procedural.enabled", true),
        tickInterval: Math.floor(numberConfig("procedural.tick_interval", 20, 1, 200)),
        tierBase: numberConfig("procedural.tier_base", 64, 1, 1000000),
        weather: {
            enabled: boolConfig("procedural.weather.enabled", true),
            threshold: numberConfig("procedural.weather.threshold", 80, 0, 1000000000),
            radius: numberConfig("procedural.weather.radius", 320, 16, 2048),
            duration: Math.floor(numberConfig("procedural.weather.duration", 24000, 200, 1000000)),
            refresh: Math.floor(numberConfig("procedural.weather.refresh", 6000, 100, 200000))
        },
        destruction: {
            enabled: boolConfig("procedural.destruction.enabled", true),
            threshold: numberConfig("procedural.destruction.threshold", 160, 0, 1000000000),
            baseScale: numberConfig("procedural.destruction.base_scale", 1, 0.25, 4),
            scalePerDoubling: numberConfig("procedural.destruction.scale_per_doubling", 0.2, 0, 2),
            maxScale: numberConfig("procedural.destruction.max_scale", 2.5, 0.25, 8)
        },
        difficulty: {
            enabled: boolConfig("procedural.difficulty.enabled", true),
            threshold: numberConfig("procedural.difficulty.threshold", 120, 0, 1000000000),
            radius: numberConfig("procedural.difficulty.radius", 128, 16, 512),
            refresh: Math.floor(numberConfig("procedural.difficulty.refresh", 100, 20, 1200)),
            effectTicks: Math.floor(numberConfig("procedural.difficulty.effect_ticks", 140, 20, 2400)),
            maxEntities: Math.floor(numberConfig("procedural.difficulty.max_entities", 24, 1, 96)),
            maxAmplifier: Math.floor(numberConfig("procedural.difficulty.max_amplifier", 3, 0, 8))
        },
        environment: {
            enabled: boolConfig("procedural.environment.enabled", true),
            threshold: numberConfig("procedural.environment.threshold", 40, 0, 1000000000),
            radius: numberConfig("procedural.environment.radius", 192, 16, 768),
            refresh: Math.floor(numberConfig("procedural.environment.refresh", 100, 20, 1200)),
            rumbleChance: numberConfig("procedural.environment.rumble_chance", 0.18, 0, 1)
        }
    };
    return configCache;
};
export const invalidateProceduralConfig = () => { configCache = undefined; configRefreshTick = -1; };
const readLevel = (storm) => {
    try {
        const value = storm.getDynamicProperty(LEVEL_DP);
        if (typeof value === "number" && Number.isFinite(value) && value >= 0)
            return Math.floor(value);
    }
    catch (error) {
        reportCaughtError("procedural/ProceduralManager", "const value=storm.getDynamicProperty(LEVEL_DP); if(typeof value===\"number\"&&Number.isFinite(value)&&value>=0)return Math.floor(value); at source line 102", error);
    }
    return Math.max(0, sbGet(storm, O_PP));
};
const writeLevel = (storm, level) => {
    const safe = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(level)));
    setDynamic(storm, LEVEL_DP, safe);
    setDynamic(storm, MASS_DP, safe);
    sbSet(storm, O_PP, Math.min(MAX_SCORE, safe));
};
const hash = (text) => { let value = 2166136261; for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
} return value | 0; };
const nextRandom = (storm) => {
    let state = sbGet(storm, O_PR) | 0;
    if (!state) {
        state = (hash(storm.id) ^ system.currentTick ^ (readLevel(storm) + 1)) | 0;
        if (!state)
            state = 123456789;
    }
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state |= 0;
    sbSet(storm, O_PR, state);
    return (state >>> 0) / 4294967296;
};
const addScale = (storm, points) => {
    let x = Math.max(0, Math.floor(safeProperty(storm, "decayed:proc_scale_x"))), y = Math.max(0, Math.floor(safeProperty(storm, "decayed:proc_scale_y"))), z = Math.max(0, Math.floor(safeProperty(storm, "decayed:proc_scale_z")));
    const applyAxis = (axis) => { if (axis === 0)
        x = Math.min(MAX_SCALE, x + 1);
    else if (axis === 1)
        y = Math.min(MAX_SCALE, y + 1);
    else
        z = Math.min(MAX_SCALE, z + 1); };
    if (points <= 128) {
        for (let i = 0; i < points; i++) {
            const roll = nextRandom(storm);
            if (roll < 0.55)
                applyAxis(Math.floor(nextRandom(storm) * 3));
            else if (roll < 0.9) {
                const a = Math.floor(nextRandom(storm) * 3);
                let b = Math.floor(nextRandom(storm) * 3);
                if (a === b)
                    b = (b + 1) % 3;
                applyAxis(a);
                applyAxis(b);
            }
            else {
                applyAxis(0);
                applyAxis(1);
                applyAxis(2);
            }
        }
    }
    else {
        const total = Math.max(points, Math.round(points * 1.55));
        const weights = [0.85 + nextRandom(storm) * 0.3, 0.85 + nextRandom(storm) * 0.3, 0.85 + nextRandom(storm) * 0.3];
        const sum = weights[0] + weights[1] + weights[2];
        const adds = [Math.floor(total * weights[0] / sum), Math.floor(total * weights[1] / sum), 0];
        adds[2] = total - adds[0] - adds[1];
        x = Math.min(MAX_SCALE, x + adds[0]);
        y = Math.min(MAX_SCALE, y + adds[1]);
        z = Math.min(MAX_SCALE, z + adds[2]);
    }
    setProperty(storm, "decayed:proc_scale_x", x);
    setProperty(storm, "decayed:proc_scale_y", y);
    setProperty(storm, "decayed:proc_scale_z", z);
};
const tierFor = (level, base) => level <= 0 ? 0 : Math.max(0, Math.floor(Math.log2(1 + level / base)));
const pressureFor = (level, base) => level <= 0 ? 0 : Math.log2(1 + level / base);
const runtimeActive = (storm) => isActiveMainStorm(storm) && hasTag(storm, "infinite_growth");
export const getProceduralState = (storm) => {
    const cfg = getProceduralConfig(), level = readLevel(storm);
    let propertyActive = false;
    try {
        propertyActive = storm.getProperty("decayed:proc_active") === true;
    }
    catch (error) {
        reportCaughtError("procedural/ProceduralManager", "propertyActive=storm.getProperty(\"decayed:proc_active\")===true at source line 149", error);
    }
    return { level, tier: tierFor(level, cfg.tierBase), pressure: pressureFor(level, cfg.tierBase), scaleX: safeProperty(storm, "decayed:proc_scale_x"), scaleY: safeProperty(storm, "decayed:proc_scale_y"), scaleZ: safeProperty(storm, "decayed:proc_scale_z"), active: runtimeActive(storm) && propertyActive };
};
const emitLevel = (storm, previousLevel, previousTier) => {
    const state = getProceduralState(storm);
    if (state.level === previousLevel && state.tier === previousTier)
        return;
    const event = { storm, previousLevel, level: state.level, previousTier, tier: state.tier };
    if (state.tier !== previousTier)
        runtimeLog("Procedural", "info", "tier changed", { storm: storm.id, from: previousTier, to: state.tier, level: state.level });
    for (const handler of [...levelHandlers])
        try {
            handler(event);
        }
        catch (error) {
            runtimeLog("Procedural", "error", "level handler failed", { error: String(error) });
        }
};
export const onProceduralLevelChange = (handler) => { levelHandlers.add(handler); return () => levelHandlers.delete(handler); };
export const addProceduralGrowth = (storm, points = 1, bypassTag = false) => {
    if (!valid(storm))
        return 0;
    const amount = Math.max(0, Math.floor(points));
    if (!amount)
        return readLevel(storm);
    if (!bypassTag && !hasTag(storm, "infinite_growth"))
        return readLevel(storm);
    const before = getProceduralState(storm);
    const next = Math.min(Number.MAX_SAFE_INTEGER, before.level + amount);
    addScale(storm, amount);
    writeLevel(storm, next);
    if (hasTag(storm, "infinite_growth"))
        setProperty(storm, "decayed:proc_active", true);
    emitLevel(storm, before.level, before.tier);
    return next;
};
export const resetProceduralGrowth = (storm) => {
    if (!valid(storm))
        return;
    const before = getProceduralState(storm);
    setProperty(storm, "decayed:proc_scale_x", 0);
    setProperty(storm, "decayed:proc_scale_y", 0);
    setProperty(storm, "decayed:proc_scale_z", 0);
    setProperty(storm, "decayed:proc_active", false);
    setDynamic(storm, LEVEL_DP, 0);
    setDynamic(storm, MASS_DP, 0);
    setDynamic(storm, "decayed:procedural_destruction", undefined);
    setDynamic(storm, "decayed:procedural_destruction_scale", undefined);
    setDynamic(storm, "decayed:procedural_pressure", undefined);
    setDynamic(storm, "decayed:procedural_tier", undefined);
    sbSet(storm, O_PP, 0);
    sbSet(storm, O_PR, 0);
    consequenceStates.delete(storm.id);
    emitStormTrigger({ storm, kind: "procedural_reset", level: 0, intensity: 0, active: false });
    emitLevel(storm, before.level, before.tier);
};
export const setProceduralGrowth = (storm, total, bypassTag = false) => {
    const value = Math.max(0, Math.floor(total));
    resetProceduralGrowth(storm);
    return value ? addProceduralGrowth(storm, value, bypassTag) : 0;
};
const playersNear = (storm, radius) => {
    const r2 = radius * radius, out = [];
    for (const player of cache.players ?? []) {
        if (!player?.isValid || player.dimension.id !== storm.dimension.id)
            continue;
        if (distanceSquared(player.location, storm.location) <= r2)
            out.push(player);
    }
    return out;
};
const consequenceState = (id) => {
    let state = consequenceStates.get(id);
    if (!state) {
        state = { weather: false, destruction: false, difficulty: false, nextWeather: 0, nextDifficulty: 0, nextEnvironment: 0 };
        consequenceStates.set(id, state);
    }
    return state;
};
const transition = (storm, state, key, active, level, intensity) => {
    if (state[key] === active)
        return;
    state[key] = active;
    const kind = key;
    emitStormTrigger({ storm, kind: kindMap[kind], level, intensity, active });
    runtimeLog("Procedural", "info", "consequence changed", { storm: storm.id, consequence: key, active, level, intensity });
};
const deactivateConsequences = (storm, state, level) => {
    transition(storm, state, "weather", false, level, 0);
    transition(storm, state, "destruction", false, level, 0);
    transition(storm, state, "difficulty", false, level, 0);
    setDynamic(storm, "decayed:procedural_destruction", undefined);
    setDynamic(storm, "decayed:procedural_destruction_scale", undefined);
};
const applyWeather = (storm, level, pressure, cfg, state, tick) => {
    const active = cfg.enabled && cfg.weather.enabled && level >= cfg.weather.threshold;
    transition(storm, state, "weather", active, level, pressure);
    if (!active || tick < state.nextWeather)
        return;
    if (!playersNear(storm, cfg.weather.radius).length)
        return;
    state.nextWeather = tick + cfg.weather.refresh;
    try {
        storm.dimension.setWeather(WeatherType.Thunder, cfg.weather.duration);
    }
    catch (error) {
        runtimeLog("Procedural", "warn", "weather application failed", { storm: storm.id, error: String(error) });
    }
};
const applyDestruction = (storm, level, pressure, cfg, state) => {
    const active = cfg.enabled && cfg.destruction.enabled && level >= cfg.destruction.threshold;
    const localPressure = active ? Math.log2(1 + Math.max(0, level - cfg.destruction.threshold) / Math.max(1, cfg.destruction.threshold)) : 0;
    const scale = active ? clamp(cfg.destruction.baseScale + localPressure * cfg.destruction.scalePerDoubling, cfg.destruction.baseScale, cfg.destruction.maxScale) : 1;
    transition(storm, state, "destruction", active, level, scale);
    setDynamic(storm, "decayed:procedural_destruction", active || undefined);
    setDynamic(storm, "decayed:procedural_destruction_scale", active ? scale : undefined);
};
const applyDifficulty = (storm, level, pressure, cfg, state, tick) => {
    const active = cfg.enabled && cfg.difficulty.enabled && level >= cfg.difficulty.threshold;
    const localPressure = active ? Math.log2(1 + level / Math.max(1, cfg.difficulty.threshold)) : 0;
    transition(storm, state, "difficulty", active, level, localPressure);
    if (!active || tick < state.nextDifficulty)
        return;
    state.nextDifficulty = tick + cfg.difficulty.refresh;
    const amplifier = clamp(Math.floor(localPressure), 0, cfg.difficulty.maxAmplifier);
    let mobs = [];
    try {
        mobs = storm.dimension.getEntities({ families: ["monster"], excludeFamilies: ["wither_storm", "main_wither_storm"], location: storm.location, maxDistance: cfg.difficulty.radius, closest: cfg.difficulty.maxEntities });
    }
    catch (error) {
        reportCaughtError("procedural/ProceduralManager", "mobs=storm.dimension.getEntities({families:[\"monster\"],excludeFamilies:[\"wither_storm\",\"main_wither_storm\"],location:storm.location,maxDista at source line 251", error);
        return;
    }
    for (const mob of mobs) {
        if (!valid(mob))
            continue;
        try {
            mob.addEffect("strength", cfg.difficulty.effectTicks, { amplifier, showParticles: false });
        }
        catch (error) {
            reportCaughtError("procedural/ProceduralManager", "mob.addEffect(\"strength\",cfg.difficulty.effectTicks,{amplifier,showParticles:false}) at source line 254", error);
        }
        if (amplifier > 0)
            try {
                mob.addEffect("resistance", cfg.difficulty.effectTicks, { amplifier: Math.min(2, amplifier - 1), showParticles: false });
            }
            catch (error) {
                reportCaughtError("procedural/ProceduralManager", "mob.addEffect(\"resistance\",cfg.difficulty.effectTicks,{amplifier:Math.min(2,amplifier-1),showParticles:false}) at source line 255", error);
            }
    }
};
const applyEnvironment = (storm, level, pressure, cfg, state, tick) => {
    if (!cfg.enabled || !cfg.environment.enabled || level < cfg.environment.threshold || tick < state.nextEnvironment)
        return;
    state.nextEnvironment = tick + cfg.environment.refresh;
    const chance = clamp(cfg.environment.rumbleChance * (1 + pressure * 0.15), 0, 0.8);
    for (const player of playersNear(storm, cfg.environment.radius)) {
        if (Math.random() > chance)
            continue;
        try {
            player.playSound("ambient.world.rumble", { volume: clamp(0.08 + pressure * 0.025, 0.08, 0.35), pitch: clamp(0.75 - pressure * 0.025, 0.45, 0.75) });
        }
        catch (error) {
            reportCaughtError("procedural/ProceduralManager", "player.playSound(\"ambient.world.rumble\",{volume:clamp(0.08+pressure*0.025,0.08,0.35),pitch:clamp(0.75-pressure*0.025,0.45,0.75)}) at source line 265", error);
        }
    }
};
export const tickProceduralStorm = (storm, tick = system.currentTick) => {
    if (!valid(storm))
        return;
    const cfg = getProceduralConfig(), level = readLevel(storm), tier = tierFor(level, cfg.tierBase), pressure = pressureFor(level, cfg.tierBase), state = consequenceState(storm.id);
    setDynamic(storm, "decayed:procedural_tier", tier);
    setDynamic(storm, "decayed:procedural_pressure", pressure);
    if (!runtimeActive(storm)) {
        deactivateConsequences(storm, state, level);
        return;
    }
    applyWeather(storm, level, pressure, cfg, state, tick);
    applyDestruction(storm, level, pressure, cfg, state);
    applyDifficulty(storm, level, pressure, cfg, state, tick);
    applyEnvironment(storm, level, pressure, cfg, state, tick);
};
const parseCommand = (message) => {
    const parts = String(message ?? "").trim().split(/\s+/).filter(Boolean), mode = String(parts[0] ?? "add").toLowerCase();
    const number = Number.parseInt(parts[1] ?? "1", 10), amount = Number.isFinite(number) ? number : 1;
    if (mode === "start")
        return { mode: "start", amount: 1 };
    if (mode === "reset" || mode === "off" || mode === "stop")
        return { mode: "reset", amount: 0 };
    if (mode === "set")
        return { mode: "set", amount: Math.max(0, amount) };
    if (mode === "status")
        return { mode: "status", amount: 0 };
    if (mode === "add")
        return { mode: "add", amount: Math.max(1, amount) };
    const direct = Number.parseInt(mode, 10);
    return { mode: "add", amount: Number.isFinite(direct) ? Math.max(1, direct) : 1 };
};
const findStormNear = (player, maxDistance = 9999) => {
    const maxSq = maxDistance * maxDistance;
    let best, bestSq = maxSq;
    for (const storm of cache.dragons ?? []) {
        if (!isActiveMainStorm(storm) || storm.dimension.id !== player.dimension.id)
            continue;
        const d2 = distanceSquared(player.location, storm.location);
        if (d2 < bestSq) {
            bestSq = d2;
            best = storm;
        }
    }
    return best;
};
const tell = (player, text) => { try {
    player.sendMessage(text);
}
catch (error) {
    reportCaughtError("procedural/ProceduralManager", "player.sendMessage(text) at source line 303", error);
} };
const executeCommand = (player, command) => {
    const storm = findStormNear(player);
    if (!storm) {
        tell(player, "§cNo Wither Storm found nearby.");
        return;
    }
    if (command.mode === "start") {
        setProperty(storm, "decayed:proc_active", hasTag(storm, "infinite_growth"));
        if (readLevel(storm) === 0)
            addProceduralGrowth(storm, 1, true);
        tell(player, hasTag(storm, "infinite_growth") ? "§aProcedural growth started." : "§eProcedural level prepared, but the current Storm phase is not procedural-enabled.");
        return;
    }
    if (command.mode === "reset") {
        resetProceduralGrowth(storm);
        tell(player, "§aProcedural growth reset.");
        return;
    }
    if (command.mode === "set") {
        const level = setProceduralGrowth(storm, command.amount, true);
        tell(player, `§aProcedural level set to ${level}.`);
        return;
    }
    if (command.mode === "status") {
        const state = getProceduralState(storm);
        tell(player, `§bProcedural level ${state.level} | tier ${state.tier} | pressure ${state.pressure.toFixed(2)} | active ${state.active ? "yes" : "no"}`);
        return;
    }
    const level = addProceduralGrowth(storm, command.amount, true);
    tell(player, `§aAdded ${command.amount} procedural point${command.amount === 1 ? "" : "s"}. Level: ${level}.`);
};
const startScriptEvents = () => {
    if (eventsStarted)
        return;
    eventsStarted = true;
    system.afterEvents.scriptEventReceive.subscribe(event => {
        if (event.id !== "decayed_storm:procedural_growth" || !(event.sourceEntity instanceof Player))
            return;
        try {
            executeCommand(event.sourceEntity, parseCommand(event.message));
        }
        catch (error) {
            runtimeLog("Procedural", "error", "script command failed", { error: String(error) });
        }
    });
};
export const startProceduralManager = () => {
    startScriptEvents();
    if (unregisterTick)
        return;
    unregisterTick = registerTickTask({ id: "procedural-manager", scope: "Procedural", lane: "gameplay", priority: 80, interval: () => getProceduralConfig().tickInterval, run: ({ tick }) => {
            const present = new Set();
            for (const storm of cache.mainStormDragons ?? []) {
                if (!valid(storm))
                    continue;
                present.add(storm.id);
                tickProceduralStorm(storm, tick);
            }
            for (const id of [...consequenceStates.keys()])
                if (!present.has(id))
                    consequenceStates.delete(id);
        } });
};
export const stopProceduralManager = () => { unregisterTick?.(); unregisterTick = undefined; };
export const ProceduralManager = { start: startProceduralManager, stop: stopProceduralManager, add: addProceduralGrowth, set: setProceduralGrowth, reset: resetProceduralGrowth, getState: getProceduralState, getConfig: getProceduralConfig, invalidateConfig: invalidateProceduralConfig, onLevelChange: onProceduralLevelChange, tickStorm: tickProceduralStorm };

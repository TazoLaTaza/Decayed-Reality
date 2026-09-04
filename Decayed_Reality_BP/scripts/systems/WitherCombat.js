import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world, BlockPermutation } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { StormAI } from "./stormAI.js";
import { Config } from "../customComponents/config.js";
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const n = (k, d) => { const v = Config.get(k, d), x = typeof v === "number" ? v : Number(v); return Number.isFinite(x) ? x : d; };
const i = (k, d) => Math.floor(n(k, d));
const b = (k, d) => Config.get(k, d) !== false;
const rI = (a, b) => a + ((Math.random() * (b - a + 1)) | 0);
const ease = t => t * t * (3 - 2 * t);
const d2 = (A, B) => { const x = A.x - B.x, y = A.y - B.y, z = A.z - B.z; return x * x + y * y + z * z; };
const DEF = {
    enabled: true,
    dash: {
        enabled: true,
        tick: 1,
        requireTargetEvent: false,
        requireGateComponent: true,
        gateComponent: "minecraft:is_sheared",
        propName: "decayed:dash",
        delayMin: 8, delayMax: 20,
        durMin: 14, durMax: 22,
        fwdDurMin: 16, fwdDurMax: 28,
        stepF: 0.9, stepS: 1.15,
        upF: 0.08, upS: 0.1,
        senseReuse: 4,
        senseRadius: 28,
        dotThreshold: 0.05,
        noTargetPostpone: 16,
        ai: {
            enabled: true,
            agMin: 6, agMax: 18,
            siegeMin: 12, siegeMax: 32,
            agForceFChance: 0.95,
            defForwardToSide: true,
            siegeSkipChance: 0.25,
            siegeSkipPostpone: 20,
            alertnessDelayScale: 0.02,
            alertnessStepScale: 0.05,
            rotationBiasSideStrength: 0.25
        }
    },
    skull: {
        enabled: false,
        eventId: "decayed:wither_hurt_shoot_skull",
        onlyFrom: "decayed:storm_head",
        projectile: "decayed:flaming_wither_skull_tormented",
        speed: 0.3,
        pitchMin: 45,
        pitchMax: 90,
        variantChance: 0.08,
        architect: "decayed:flaming_wither_skull_architect",
        engineer: "decayed:flaming_wither_skull_engineer",
        rogue: "decayed:flaming_wither_skull_rogue",
        warrior: "decayed:flaming_wither_skull_warrior"
    },
    fire: {
        enabled: true,
        radius: 6,
        replace: "fire",
        tormented: "decayed:stormed_fire",
        warrior: "decayed:warrior_fire",
        rogue: "decayed:rogue_fire",
        engineer: "decayed:enginner_fire",
        architect: "decayed:architect_fire"
    }
};
const C = () => ({
    enabled: b("stormBehavior.combat.enabled", DEF.enabled),
    dash: {
        enabled: b("stormBehavior.combat.dash.enabled", DEF.dash.enabled),
        tick: clamp(i("stormBehavior.combat.dash.tick_interval", DEF.dash.tick), 1, 80),
        requireTargetEvent: b("stormBehavior.combat.dash.require_target_event", DEF.dash.requireTargetEvent),
        requireGateComponent: b("stormBehavior.combat.dash.require_gate_component", DEF.dash.requireGateComponent),
        gateComponent: String(Config.get("stormBehavior.combat.dash.gate_component", DEF.dash.gateComponent) ?? DEF.dash.gateComponent),
        propName: String(Config.get("stormBehavior.combat.dash.prop_name", DEF.dash.propName) ?? DEF.dash.propName),
        delayMin: clamp(i("stormBehavior.combat.dash.delay_min", DEF.dash.delayMin), 0, 9999),
        delayMax: clamp(i("stormBehavior.combat.dash.delay_max", DEF.dash.delayMax), 0, 9999),
        durMin: clamp(i("stormBehavior.combat.dash.duration_min", DEF.dash.durMin), 1, 999),
        durMax: clamp(i("stormBehavior.combat.dash.duration_max", DEF.dash.durMax), 1, 999),
        fwdDurMin: clamp(i("stormBehavior.combat.dash.forward_duration_min", DEF.dash.fwdDurMin), 1, 999),
        fwdDurMax: clamp(i("stormBehavior.combat.dash.forward_duration_max", DEF.dash.fwdDurMax), 1, 999),
        stepF: n("stormBehavior.combat.dash.step_forward", DEF.dash.stepF),
        stepS: n("stormBehavior.combat.dash.step_side", DEF.dash.stepS),
        upF: n("stormBehavior.combat.dash.up_forward", DEF.dash.upF),
        upS: n("stormBehavior.combat.dash.up_side", DEF.dash.upS),
        senseReuse: clamp(i("stormBehavior.combat.dash.sense_reuse_ticks", DEF.dash.senseReuse), 0, 200),
        senseRadius: clamp(i("stormBehavior.combat.dash.sense_radius", DEF.dash.senseRadius), 1, 80),
        dotThreshold: clamp(n("stormBehavior.combat.dash.forward_dot_threshold", DEF.dash.dotThreshold), -1, 1),
        noTargetPostpone: clamp(i("stormBehavior.combat.dash.no_target_postpone_ticks", DEF.dash.noTargetPostpone), 0, 9999),
        ai: {
            enabled: b("stormBehavior.combat.dash.ai.enabled", DEF.dash.ai.enabled),
            agMin: clamp(i("stormBehavior.combat.dash.ai.aggressive_delay_min", DEF.dash.ai.agMin), 0, 9999),
            agMax: clamp(i("stormBehavior.combat.dash.ai.aggressive_delay_max", DEF.dash.ai.agMax), 0, 9999),
            siegeMin: clamp(i("stormBehavior.combat.dash.ai.siege_delay_min", DEF.dash.ai.siegeMin), 0, 9999),
            siegeMax: clamp(i("stormBehavior.combat.dash.ai.siege_delay_max", DEF.dash.ai.siegeMax), 0, 9999),
            agForceFChance: clamp(n("stormBehavior.combat.dash.ai.aggressive_force_forward_chance", DEF.dash.ai.agForceFChance), 0, 1),
            defForwardToSide: b("stormBehavior.combat.dash.ai.defensive_convert_forward_to_side", DEF.dash.ai.defForwardToSide),
            siegeSkipChance: clamp(n("stormBehavior.combat.dash.ai.siege_skip_chance", DEF.dash.ai.siegeSkipChance), 0, 1),
            siegeSkipPostpone: clamp(i("stormBehavior.combat.dash.ai.siege_skip_postpone_ticks", DEF.dash.ai.siegeSkipPostpone), 0, 9999),
            alertnessDelayScale: clamp(n("stormBehavior.combat.dash.ai.alertness_delay_scale", DEF.dash.ai.alertnessDelayScale), 0, 1),
            alertnessStepScale: clamp(n("stormBehavior.combat.dash.ai.alertness_step_scale", DEF.dash.ai.alertnessStepScale), 0, 2),
            rotationBiasSideStrength: clamp(n("stormBehavior.combat.dash.ai.rotation_bias_side_strength", DEF.dash.ai.rotationBiasSideStrength), 0, 1),
        }
    },
    skull: {
        enabled: b("stormBehavior.combat.skull.enabled", DEF.skull.enabled),
        eventId: String(Config.get("stormBehavior.combat.skull.event_id", DEF.skull.eventId) ?? DEF.skull.eventId),
        onlyFrom: String(Config.get("stormBehavior.combat.skull.only_from_type", DEF.skull.onlyFrom) ?? DEF.skull.onlyFrom),
        projectile: String(Config.get("stormBehavior.combat.skull.projectile_id", DEF.skull.projectile) ?? DEF.skull.projectile),
        speed: n("stormBehavior.combat.skull.speed", DEF.skull.speed),
        pitchMin: clamp(n("stormBehavior.combat.skull.pitch_min_deg", DEF.skull.pitchMin), -90, 90),
        pitchMax: clamp(n("stormBehavior.combat.skull.pitch_max_deg", DEF.skull.pitchMax), -90, 90),
        variantChance: clamp(n("stormBehavior.combat.skull.variant_chance", DEF.skull.variantChance), 0, 1),
        architect: String(Config.get("stormBehavior.combat.skull.architect", DEF.skull.architect) ?? DEF.skull.architect),
        engineer: String(Config.get("stormBehavior.combat.skull.engineer", DEF.skull.engineer) ?? DEF.skull.engineer),
        rogue: String(Config.get("stormBehavior.combat.skull.rogue", DEF.skull.rogue) ?? DEF.skull.rogue),
        warrior: String(Config.get("stormBehavior.combat.skull.warrior", DEF.skull.warrior) ?? DEF.skull.warrior),
    },
    fire: {
        enabled: b("stormBehavior.combat.fire.enabled", DEF.fire.enabled),
        radius: clamp(i("stormBehavior.combat.fire.radius", DEF.fire.radius), 0, 32),
        replace: String(Config.get("stormBehavior.combat.fire.replace_block", DEF.fire.replace) ?? DEF.fire.replace),
        tormented: String(Config.get("stormBehavior.combat.fire.tormented", DEF.fire.tormented) ?? DEF.fire.tormented),
        warrior: String(Config.get("stormBehavior.combat.fire.warrior", DEF.fire.warrior) ?? DEF.fire.warrior),
        rogue: String(Config.get("stormBehavior.combat.fire.rogue", DEF.fire.rogue) ?? DEF.fire.rogue),
        engineer: String(Config.get("stormBehavior.combat.fire.engineer", DEF.fire.engineer) ?? DEF.fire.engineer),
        architect: String(Config.get("stormBehavior.combat.fire.architect", DEF.fire.architect) ?? DEF.fire.architect),
    }
});
function applyDashRush(c) {
    const d = c?.dash;
    if (!d)
        return c;
    const scale = v => Math.max(1, Math.floor(v));
    d.delayMin = scale(d.delayMin * 0.7);
    d.delayMax = Math.max(d.delayMin, scale(d.delayMax * 0.7));
    d.durMin = scale(d.durMin * 0.9);
    d.durMax = Math.max(d.durMin, scale(d.durMax * 0.9));
    d.fwdDurMin = scale(d.fwdDurMin * 0.9);
    d.fwdDurMax = Math.max(d.fwdDurMin, scale(d.fwdDurMax * 0.9));
    d.stepF *= 0.85;
    d.stepS *= 0.85;
    d.upF *= 0.8;
    d.upS *= 0.8;
    d.senseReuse = Math.max(0, Math.floor(d.senseReuse * 0.85));
    d.senseRadius = Math.min(80, Math.floor(d.senseRadius * 1.1));
    d.noTargetPostpone = Math.max(0, Math.floor(d.noTargetPostpone * 1.25));
    if (d.ai) {
        d.ai.agMin = scale(d.ai.agMin * 0.8);
        d.ai.agMax = Math.max(d.ai.agMin, scale(d.ai.agMax * 0.8));
        d.ai.siegeMin = scale(d.ai.siegeMin * 0.8);
        d.ai.siegeMax = Math.max(d.ai.siegeMin, scale(d.ai.siegeMax * 0.8));
        d.ai.siegeSkipChance = clamp(d.ai.siegeSkipChance * 0.85, 0, 1);
        d.ai.siegeSkipPostpone = Math.max(0, Math.floor(d.ai.siegeSkipPostpone * 1.15));
        d.ai.alertnessDelayScale = clamp(d.ai.alertnessDelayScale * 0.9, 0, 1);
        d.ai.alertnessStepScale = clamp(d.ai.alertnessStepScale * 0.8, 0, 2);
        d.ai.rotationBiasSideStrength = clamp(Math.max(d.ai.rotationBiasSideStrength, 0.15), 0, 1);
        d.ai.agForceFChance = clamp(Math.max(d.ai.agForceFChance, 0.95), 0, 1);
    }
    return c;
}
const dashState = new Map();
const active = new Set();
const senseCache = new Map();
const nextDash = new Map();
let _cachedCombatCfg = null;
let _combatCfgTick = -1;
const CC = () => {
    const tick = system.currentTick;
    if (_cachedCombatCfg && tick - _combatCfgTick < 40)
        return _cachedCombatCfg;
    _cachedCombatCfg = applyDashRush(C());
    _combatCfgTick = tick;
    return _cachedCombatCfg;
};
const dashVal = t => t === "forward" ? "front" : t === "left" ? "left" : t === "right" ? "right" : "none";
const dashEvt = v => v === "front" ? "decayed:storm_dash_front" : v === "left" ? "decayed:storm_dash_left" : v === "right" ? "decayed:storm_dash_right" : "decayed:storm_dash_none";
const dashAnim = t => t === "forward" ? "animation.wither_admin.glide_forward" : t === "left" ? "animation.wither_admin.glide_left" : t === "right" ? "animation.wither_admin.glide_right" : "";
const setDash = (w, prop, v) => { if (!w?.isValid)
    return; try {
    w.setProperty(prop, v);
    return;
}
catch (error) {
    reportCaughtError("systems/WitherCombat", "w.setProperty(prop,v);return; at source line 211", error);
} try {
    w.triggerEvent(dashEvt(v));
}
catch (error) {
    reportCaughtError("systems/WitherCombat", "w.triggerEvent(dashEvt(v)); at source line 211", error);
} };
const hasComp = (w, comp) => { try {
    return !!w.getComponent(comp);
}
catch (error) {
    reportCaughtError("systems/WitherCombat", "return !!w.getComponent(comp); at source line 212", error);
    return false;
} };
const playDashAnim = (w, type) => { if (!w?.isValid)
    return; const anim = dashAnim(type); if (!anim)
    return; const cmd = `playanimation @s ${anim}`; try {
    w.runCommandAsync?.(cmd)?.catch(() => { });
}
catch (error) {
    reportCaughtError("systems/WitherCombat", "w.runCommandAsync?.(cmd)?.catch(()=>{}); at source line 213", error);
    try {
        w.runCommand?.(cmd);
    }
    catch (error) {
        reportCaughtError("systems/WitherCombat", "w.runCommand?.(cmd) at source line 213", error);
    }
} };
function pickDashType(w, c) {
    if (!w?.isValid)
        return null;
    const now = system.currentTick, id = w.id;
    const cached = senseCache.get(id);
    if (cached && now - cached.t < c.dash.senseReuse)
        return cached.res;
    let best = null, bestD = 1e18;
    try {
        for (const e of w.dimension.getEntities({ location: w.location, maxDistance: c.dash.senseRadius, excludeTypes: ["decayed:commanded_wither"] })) {
            if (!e?.isValid)
                continue;
            const isP = e.typeId === "minecraft:player";
            if (!isP) {
                try {
                    const fam = e.getComponent("minecraft:type_family");
                    if (!fam?.hasTypeFamily("mob"))
                        continue;
                }
                catch (error) {
                    reportCaughtError("systems/WitherCombat", "const fam=e.getComponent(\"minecraft:type_family\"); if(!fam?.hasTypeFamily(\"mob\")) continue; at source line 227", error);
                    continue;
                }
            }
            const dd = d2(e.location, w.location);
            if (dd < bestD) {
                bestD = dd;
                best = e;
            }
        }
    }
    catch (error) {
        reportCaughtError("systems/WitherCombat", "for(const e of w.dimension.getEntities({location:w.location,maxDistance:c.dash.senseRadius,excludeTypes:[\"decayed:commanded_wither\"]})){ if( at source line 232", error);
    }
    if (!best)
        return null;
    const view = w.getViewDirection();
    const relX = best.location.x - w.location.x, relZ = best.location.z - w.location.z;
    const dot = view.x * relX + view.z * relZ;
    const cross = view.x * relZ - view.z * relX;
    let type = "forward";
    if (dot < c.dash.dotThreshold)
        type = cross > 0 ? "left" : "right";
    if (c.dash.ai.enabled && c.dash.ai.rotationBiasSideStrength > 0 && type !== "forward") {
        const bias = StormAI.currentRotationBias ?? 0;
        if (bias !== 0 && Math.random() < c.dash.ai.rotationBiasSideStrength)
            type = bias > 0 ? "left" : "right";
    }
    const res = { type };
    senseCache.set(id, { t: now, res });
    return res;
}
function scheduleNext(w, c, aiAction) {
    const now = system.currentTick;
    let mn = c.dash.delayMin, mx = c.dash.delayMax;
    if (c.dash.ai.enabled) {
        if (aiAction === 0) {
            mn = c.dash.ai.agMin;
            mx = c.dash.ai.agMax;
        }
        else if (aiAction === 2) {
            mn = c.dash.ai.siegeMin;
            mx = c.dash.ai.siegeMax;
        }
        const A = StormAI.alertness ?? 0;
        if (c.dash.ai.alertnessDelayScale > 0) {
            const sc = clamp(1 - (A * c.dash.ai.alertnessDelayScale), 0.2, 3);
            mn = Math.floor(mn * sc);
            mx = Math.floor(mx * sc);
            if (mx < mn)
                mx = mn;
        }
    }
    const activeMul = active.has(w.id) ? 0.95 : 1.15;
    mn = Math.max(1, Math.floor(mn * activeMul));
    mx = Math.max(mn, Math.floor(mx * activeMul));
    mn = Math.max(1, Math.floor(mn * 0.8));
    mx = Math.max(mn, Math.floor(mx * 0.8));
    const t = now + rI(mn, Math.max(mn, mx));
    nextDash.set(w.id, t);
    return t;
}
function startDash(w, type, c, force = false) {
    if (!w?.isValid)
        return;
    if (c.dash.requireGateComponent && !hasComp(w, c.dash.gateComponent)) {
        setDash(w, c.dash.propName, "none");
        return;
    }
    const fwd = type === "forward";
    const mn = fwd ? c.dash.fwdDurMin : c.dash.durMin, mx = fwd ? c.dash.fwdDurMax : c.dash.durMax;
    dashState.set(w.id, { w, st: system.currentTick, dur: rI(mn, Math.max(mn, mx)), type });
    setDash(w, c.dash.propName, dashVal(type));
    playDashAnim(w, type);
    const ai = w.getDynamicProperty("q_last_action") ?? 0;
    scheduleNext(w, c, ai);
}
system.afterEvents.scriptEventReceive.subscribe(ev => {
    const c = CC();
    if (!c.enabled)
        return;
    const s = ev.sourceEntity;
    if (!s?.isValid)
        return;
    if (ev.id === "decayed:wither_has_target" && s.typeId === "decayed:commanded_wither") {
        active.add(s.id);
        if (!nextDash.has(s.id))
            scheduleNext(s, c, s.getDynamicProperty("q_last_action") ?? 0);
        return;
    }
    if (ev.id === "decayed:wither_lost_target" && s.typeId === "decayed:commanded_wither") {
        active.delete(s.id);
        dashState.delete(s.id);
        setDash(s, c.dash.propName, "none");
        nextDash.set(s.id, system.currentTick + 60);
        return;
    }
    if (ev.id === "decayed:debug_dash" && s.typeId === "decayed:commanded_wither") {
        if (c.dash.enabled)
            startDash(s, (pickDashType(s, c)?.type) || "forward", c, true);
        return;
    }
    if (!c.skull.enabled || ev.id !== c.skull.eventId)
        return;
    const isStormHead = s.typeId === c.skull.onlyFrom;
    const isHeadDragon = s.typeId === "minecraft:ender_dragon" && StormAI.getSkinId(s) === 10;
    if (!isStormHead && !isHeadDragon)
        return;
    const dim = s.dimension;
    if (!dim)
        return;
    const ang = Math.random() * Math.PI * 2;
    const pMin = Math.min(c.skull.pitchMin, c.skull.pitchMax), pMax = Math.max(c.skull.pitchMin, c.skull.pitchMax);
    const pitch = pMin + Math.random() * (pMax - pMin);
    let projId = c.skull.projectile;
    if (Math.random() < c.skull.variantChance) {
        const arr = [c.skull.architect, c.skull.engineer, c.skull.rogue, c.skull.warrior].filter(Boolean);
        if (arr.length)
            projId = arr[(Math.random() * arr.length) | 0] || projId;
    }
    let srcLoc;
    try {
        srcLoc = s.getHeadLocation();
    }
    catch (error) {
        reportCaughtError("systems/WitherCombat", "srcLoc=s.getHeadLocation() at source line 335", error);
        srcLoc = s.location;
    }
    let skull;
    try {
        skull = dim.spawnEntity(projId, srcLoc);
    }
    catch (error) {
        reportCaughtError("systems/WitherCombat", "skull=dim.spawnEntity(projId,srcLoc) at source line 338", error);
        return;
    }
    const proj = skull.getComponent("projectile");
    if (!proj)
        return;
    proj.owner = s;
    const sp = c.skull.speed;
    try {
        proj.shoot({ x: Math.cos(ang) * sp, y: (-(pitch * Math.PI) / 180) * sp, z: Math.sin(ang) * sp });
    }
    catch (error) {
        reportCaughtError("systems/WitherCombat", "proj.shoot({x:Math.cos(ang)*sp,y:(-(pitch*Math.PI)/180)*sp,z:Math.sin(ang)*sp}) at source line 344", error);
    }
});
scheduleInterval("systems/WitherCombat", "gameplay", () => {
    if (!(cache.commandedWithers?.length))
        return;
    const c = CC();
    if (!c.enabled || !c.dash.enabled)
        return;
    const now = system.currentTick;
    if (c.dash.tick > 1 && (now % c.dash.tick) !== 0)
        return;
    for (const [id, st] of dashState) {
        const w = st.w;
        if (!w?.isValid) {
            dashState.delete(id);
            active.delete(id);
            nextDash.delete(id);
            senseCache.delete(id);
            continue;
        }
        if (c.dash.requireGateComponent && !hasComp(w, c.dash.gateComponent)) {
            setDash(w, c.dash.propName, "none");
            dashState.delete(id);
            continue;
        }
        const t = (now - st.st) / st.dur;
        if (t >= 1) {
            setDash(w, c.dash.propName, "none");
            dashState.delete(id);
            continue;
        }
        const e = ease(t);
        const f = w.getViewDirection(), loc = w.location;
        const L = Math.hypot(f.x, f.z) || 1, fx = f.x / L, fz = f.z / L;
        let dx = fx, dz = fz, up = c.dash.upF, step = c.dash.stepF;
        if (st.type === "left") {
            dx = -fz;
            dz = fx;
            up = c.dash.upS;
            step = c.dash.stepS;
        }
        else if (st.type === "right") {
            dx = fz;
            dz = -fx;
            up = c.dash.upS;
            step = c.dash.stepS;
        }
        if (c.dash.ai.enabled && c.dash.ai.alertnessStepScale > 0) {
            const A = StormAI.alertness ?? 0;
            step *= (1 + A * c.dash.ai.alertnessStepScale);
        }
        const sStep = step * e;
        try {
            w.teleport({ x: loc.x + dx * sStep, y: loc.y + up * e, z: loc.z + dz * sStep }, { keepVelocity: false });
        }
        catch (error) {
            reportCaughtError("systems/WitherCombat", "w.teleport({x:loc.x+dx*sStep,y:loc.y+up*e,z:loc.z+dz*sStep},{keepVelocity:false}); at source line 380", error);
        }
    }
    const arr = cache.commandedWithers || [];
    for (const w of arr) {
        if (!w?.isValid)
            continue;
        const id = w.id;
        if (dashState.has(id))
            continue;
        const ai = w.getDynamicProperty("q_last_action") ?? 0;
        const next = nextDash.get(id);
        if (next === undefined) {
            scheduleNext(w, c, ai);
            continue;
        }
        if (now < next)
            continue;
        let choice = pickDashType(w, c);
        if (!choice) {
            nextDash.set(id, now + c.dash.noTargetPostpone);
            continue;
        }
        if (c.dash.ai.enabled) {
            if (ai === 0) {
                if (Math.random() < c.dash.ai.agForceFChance)
                    choice.type = "forward";
            }
            else if (ai === 1) {
                if (c.dash.ai.defForwardToSide && choice.type === "forward")
                    choice.type = Math.random() < 0.5 ? "left" : "right";
            }
            else if (ai === 2) {
                if (Math.random() < c.dash.ai.siegeSkipChance) {
                    nextDash.set(id, now + c.dash.ai.siegeSkipPostpone);
                    continue;
                }
            }
        }
        startDash(w, choice.type, c, false);
    }
    if (senseCache.size > 256 && now % 200 === 0)
        senseCache.clear();
}, 1);
world.beforeEvents.explosion.subscribe(({ source }) => {
    const c = CC();
    if (!c.enabled || !c.fire.enabled)
        return;
    if (!source?.isValid)
        return;
    const dim = source.dimension, loc = source.location;
    if (!dim || !loc)
        return;
    const id = source.typeId;
    let fire = null;
    if (id.endsWith("tormented"))
        fire = c.fire.tormented;
    else if (id.endsWith("warrior"))
        fire = c.fire.warrior;
    else if (id.endsWith("rogue"))
        fire = c.fire.rogue;
    else if (id.endsWith("engineer"))
        fire = c.fire.engineer;
    else if (id.endsWith("architect"))
        fire = c.fire.architect;
    else
        return;
    const ns = x => x.includes(":") ? x : `minecraft:${x}`;
    const r = c.fire.radius, rep = ns(c.fire.replace), fireId = ns(fire);
    let perm = null;
    try {
        perm = BlockPermutation.resolve(fireId);
    }
    catch (error) {
        reportCaughtError("systems/WitherCombat", "perm=BlockPermutation.resolve(fireId) at source line 434", error);
        perm = null;
    }
    const bx = Math.floor(loc.x), by = Math.floor(loc.y), bz = Math.floor(loc.z);
    const cmd = `fill ${bx - r} ${by - r} ${bz - r} ${bx + r} ${by + r} ${bz + r} ${fire} replace ${c.fire.replace}`;
    system.run(() => {
        try {
            if (!perm)
                throw 0;
            for (let x = bx - r; x <= bx + r; x++)
                for (let y = by - r; y <= by + r; y++)
                    for (let z = bz - r; z <= bz + r; z++) {
                        const b = dim.getBlock({ x, y, z });
                        if (!b || b.typeId !== rep)
                            continue;
                        b.setPermutation(perm);
                    }
        }
        catch (error) {
            reportCaughtError("systems/WitherCombat", "if(!perm) throw 0; for(let x=bx-r;x<=bx+r;x++)for(let y=by-r;y<=by+r;y++)for(let z=bz-r;z<=bz+r;z++){ const b=dim.getBlock({x,y,z}); if(!b|| at source line 446", error);
            try {
                dim.runCommand(cmd);
            }
            catch (error) {
                reportCaughtError("systems/WitherCombat", "dim.runCommand(cmd) at source line 447", error);
            }
        }
    });
});

import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
const PROP = "decayed:tentacle_attack", SHOCK = "decayed:shockwave", TENT = "decayed:attack_tentacle", DISABLE_EV = "decayed:tentacle_attack_disable";
const obsCache = new Map(), nextOk = new Map(), disH = new Map(), rep = new Map(), underOk = new Map(), cmdOk = new Map(), bigPhaseOk = new Map();
const abs = (n) => (n < 0 ? -n : n), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), sq = (n) => n * n;
const num = (v, f) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : f;
};
const gN = (k, f, a = -1e9, b = 1e9) => clamp(num(Config.get(k, f), f), a, b);
const gI = (k, f, a = -1e9, b = 1e9) => Math.floor(gN(k, f, a, b));
const gB = (k, f) => {
    const v = Config.get(k, f);
    if (typeof v === "boolean")
        return v;
    if (typeof v === "number")
        return v !== 0;
    if (typeof v === "string")
        return v.toLowerCase() === "true";
    return f;
};
const gS = (k, f) => {
    const v = Config.get(k, f);
    return typeof v === "string" && v.length ? v : f;
};
const DEF = {
    check_interval: 6,
    player_outer_radius: 60,
    player_inner_radius: 15,
    player_inner_below_radius: 2,
    allow_mobs: false,
    mob_outer_radius: 70,
    mob_inner_radius: 18,
    max_below_hard: 40,
    max_above: 60,
    below_bias_start: 4,
    below_bias_strong: 10,
    shockwave_ring_radius: 22,
    reset_ticks: 20 * 4,
    cooldown_a12: 20 * 4,
    cooldown_a_other: 20 * 6,
    cooldown_b: 20 * 15,
    cooldown_cmd: 20 * 10,
    max_repeat: 2,
    near_player_nudge: 2.5,
    cmd_max_y_offset: -1.2,
    cmd_spawn_attack_tentacle: true,
    cmd_attack_tentacle_event: "small",
    cmd_min_mark: 20,
    big_phase_attack_tentacle: true,
    big_phase_close_radius: 46,
    big_phase_tentacle_cooldown: 20 * 15,
    a_variant_min: 1,
    a_variant_max: 5,
    b_variant_min: 7,
    b_variant_max: 12,
    siege_selfdefense_radius: 10,
    expl_aggressive: 2,
    expl_defensive: 4,
    expl_siege: 3,
    expl_breaks_blocks: true,
};
const cfg = { ...DEF, r2: {} };
function reload() {
    cfg.check_interval = gI("tentacles.check_interval", DEF.check_interval, 1, 80);
    cfg.player_outer_radius = gN("tentacles.player_outer_radius", DEF.player_outer_radius, 8, 500);
    cfg.player_inner_radius = gN("tentacles.player_inner_radius", DEF.player_inner_radius, 0, 200);
    cfg.player_inner_below_radius = gN("tentacles.player_inner_below_radius", DEF.player_inner_below_radius, 0, 200);
    cfg.allow_mobs = gB("tentacles.allow_mobs", DEF.allow_mobs);
    cfg.mob_outer_radius = gN("tentacles.mob_outer_radius", DEF.mob_outer_radius, 4, 400);
    cfg.mob_inner_radius = gN("tentacles.mob_inner_radius", DEF.mob_inner_radius, 0, 200);
    cfg.max_below_hard = gN("tentacles.max_below_hard", DEF.max_below_hard, 8, 600);
    cfg.max_above = gN("tentacles.max_above", DEF.max_above, 8, 600);
    cfg.below_bias_start = gN("tentacles.below_bias_start", DEF.below_bias_start, 0, 200);
    cfg.below_bias_strong = gN("tentacles.below_bias_strong", DEF.below_bias_strong, 0, 300);
    cfg.shockwave_ring_radius = gN("tentacles.shockwave_ring_radius", DEF.shockwave_ring_radius, 2, 120);
    cfg.reset_ticks = gI("tentacles.reset_ticks", DEF.reset_ticks, 1, 4000);
    cfg.cooldown_a12 = gI("tentacles.cooldown_a12", DEF.cooldown_a12, 0, 4000);
    cfg.cooldown_a_other = gI("tentacles.cooldown_a_other", DEF.cooldown_a_other, 0, 4000);
    cfg.cooldown_b = gI("tentacles.cooldown_b", DEF.cooldown_b, 0, 8000);
    cfg.cooldown_cmd = gI("tentacles.cooldown_cmd", DEF.cooldown_cmd, 0, 8000);
    cfg.max_repeat = gI("tentacles.max_repeat", DEF.max_repeat, 1, 10);
    cfg.near_player_nudge = gN("tentacles.near_player_nudge", DEF.near_player_nudge, 0, 30);
    cfg.cmd_max_y_offset = gN("tentacles.cmd_max_y_offset", DEF.cmd_max_y_offset, -60, 20);
    cfg.cmd_spawn_attack_tentacle = gB("tentacles.cmd_spawn_attack_tentacle", DEF.cmd_spawn_attack_tentacle);
    cfg.cmd_attack_tentacle_event = gS("tentacles.cmd_attack_tentacle_event", DEF.cmd_attack_tentacle_event);
    cfg.cmd_min_mark = gI("tentacles.cmd_min_mark", DEF.cmd_min_mark, 0, 200);
    cfg.big_phase_attack_tentacle = gB("tentacles.big_phase_attack_tentacle", DEF.big_phase_attack_tentacle);
    cfg.big_phase_close_radius = gN("tentacles.big_phase_close_radius", DEF.big_phase_close_radius, 2, 100);
    cfg.big_phase_tentacle_cooldown = gI("tentacles.big_phase_tentacle_cooldown", DEF.big_phase_tentacle_cooldown, 20, 8000);
    cfg.a_variant_min = gI("tentacles.a_variant_min", DEF.a_variant_min, 0, 100);
    cfg.a_variant_max = gI("tentacles.a_variant_max", DEF.a_variant_max, 0, 100);
    cfg.b_variant_min = gI("tentacles.b_variant_min", DEF.b_variant_min, 0, 100);
    cfg.b_variant_max = gI("tentacles.b_variant_max", DEF.b_variant_max, 0, 100);
    cfg.siege_selfdefense_radius = gN("tentacles.siege_selfdefense_radius", DEF.siege_selfdefense_radius, 1, 80);
    cfg.expl_aggressive = gI("tentacles.expl_aggressive", DEF.expl_aggressive, 0, 12);
    cfg.expl_defensive = gI("tentacles.expl_defensive", DEF.expl_defensive, 0, 12);
    cfg.expl_siege = gI("tentacles.expl_siege", DEF.expl_siege, 0, 12);
    cfg.expl_breaks_blocks = gB("tentacles.expl_breaks_blocks", DEF.expl_breaks_blocks);
    cfg.r2.po = sq(cfg.player_outer_radius);
    cfg.r2.pi = sq(cfg.player_inner_radius);
    cfg.r2.pib = sq(cfg.player_inner_below_radius);
    cfg.r2.mo = sq(cfg.mob_outer_radius);
    cfg.r2.mi = sq(cfg.mob_inner_radius);
    cfg.r2.siege = sq(cfg.siege_selfdefense_radius);
}
reload();
scheduleInterval("systems/tentacleattacks", "gameplay", reload, 40);
const deg2rad = (d) => d * (Math.PI / 180);
function getYaw(st) {
    try {
        const r = st.getRotation?.();
        if (r && typeof r.y === "number")
            return deg2rad(r.y);
    }
    catch (error) {
        reportCaughtError("systems/tentacleattacks", "const r = st.getRotation?.(); if (r && typeof r.y === \"number\") return deg2rad(r.y); at source line 232", error);
    }
    try {
        const v = st.getViewDirection();
        const l = Math.hypot(v.x, v.z) || 1;
        return Math.atan2(v.z / l, v.x / l);
    }
    catch (error) {
        reportCaughtError("systems/tentacleattacks", "const v = st.getViewDirection(); const l = Math.hypot(v.x, v.z) || 1; return Math.atan2(v.z / l, v.x / l); at source line 237", error);
    }
    return 0;
}
function dirLocal(yaw, deg, off = 0) {
    const fx = Math.cos(yaw), fz = Math.sin(yaw), rx = -fz, rz = fx;
    const a = deg2rad((deg + off) % 360), c = Math.cos(a), s = Math.sin(a);
    return { x: fx * c + rx * s, z: fz * c + rz * s };
}
function makeArea(stLoc, yaw, deg, cR, r, val, ev, off = 0) {
    const d = dirLocal(yaw, deg, off);
    return {
        val,
        ev,
        c: { x: stLoc.x + d.x * cR, y: stLoc.y, z: stLoc.z + d.z * cR },
        r,
        r2: r * r,
    };
}
function dist2xz(a, b) {
    const dx = a.x - b.x, dz = a.z - b.z;
    return dx * dx + dz * dz;
}
function passY(pY, sY) {
    const dy = pY - sY;
    return !(dy < -cfg.max_below_hard || dy > cfg.max_above);
}
function setTent(st, v, ev) {
    let propSuccess = false;
    let evSuccess = false;
    try {
        st.setProperty(PROP, v);
        propSuccess = true;
    }
    catch (error) {
        reportCaughtError("systems/tentacleattacks", "st.setProperty(PROP, v); propSuccess = true; at source line 276", error);
    }
    if (ev) {
        try {
            st.triggerEvent(ev);
            evSuccess = true;
        }
        catch (error) {
            reportCaughtError("systems/tentacleattacks", "st.triggerEvent(ev); evSuccess = true; at source line 281", error);
        }
        try {
            st.runCommand?.(`event entity @s ${ev}`);
            evSuccess = true;
        }
        catch (error) {
            reportCaughtError("systems/tentacleattacks", "st.runCommand?.(`event entity @s ${ev}`); evSuccess = true; at source line 285", error);
        }
    }
    return propSuccess || evSuccess;
}
function scheduleDisable(st) {
    const id = st.id, prev = disH.get(id);
    if (prev !== undefined)
        try {
            clearScheduledRun(prev);
        }
        catch (error) {
            reportCaughtError("systems/tentacleattacks", "clearScheduledRun(prev); at source line 296", error);
        }
    const h = system.runTimeout(() => {
        try {
            if (st?.isValid) {
                let success = false;
                if (DISABLE_EV) {
                    try {
                        st.triggerEvent(DISABLE_EV);
                        success = true;
                    }
                    catch (error) {
                        reportCaughtError("systems/tentacleattacks", "st.triggerEvent(DISABLE_EV); success = true; at source line 305", error);
                    }
                    try {
                        st.runCommand?.(`event entity @s ${DISABLE_EV}`);
                        success = true;
                    }
                    catch (error) {
                        reportCaughtError("systems/tentacleattacks", "st.runCommand?.(`event entity @s ${DISABLE_EV}`); success = true; at source line 309", error);
                    }
                }
                try {
                    if (setTent(st, 0, null))
                        success = true;
                }
                catch (error) {
                    reportCaughtError("systems/tentacleattacks", "// Always try to clear the property as well (covers cases where event doesn't run) if (setTent(st, 0, null)) success = true; at source line 314", error);
                }
            }
        }
        catch (error) {
            reportCaughtError("systems/tentacleattacks", "if (st?.isValid) { let success = false; if (DISABLE_EV) { try { st.triggerEvent(DISABLE_EV); success = true; } catch {} try { st.runCommand? at source line 316", error);
        }
        disH.delete(id);
    }, cfg.reset_ticks);
    disH.set(id, h);
}
function pickShock(pLoc, c, r) {
    const dx = pLoc.x - c.x, dz = pLoc.z - c.z, d = Math.hypot(dx, dz);
    const maxR = Math.max(0.5, r - 0.7);
    let ux = 1, uz = 0, dist = d;
    if (d > 1e-4) {
        ux = dx / d;
        uz = dz / d;
    }
    else {
        const a = Math.random() * Math.PI * 2;
        ux = Math.cos(a);
        uz = Math.sin(a);
        dist = 0;
    }
    let desired = Math.min(maxR, Math.max(0.5, dist - cfg.near_player_nudge));
    if (desired < 0.75)
        desired = Math.min(0.75, maxR);
    return { x: c.x + ux * desired, y: pLoc.y, z: c.z + uz * desired };
}
function isSkin1(d) {
    try {
        if (!d?.isValid || d.typeId !== "minecraft:ender_dragon")
            return false;
        return (d.getComponent("minecraft:skin_id")?.value ?? 0) === 1;
    }
    catch (error) {
        reportCaughtError("systems/tentacleattacks", "if (!d?.isValid || d.typeId !== \"minecraft:ender_dragon\") return false; return (d.getComponent(\"minecraft:skin_id\")?.value ?? 0) === 1; at source line 346", error);
        return false;
    }
}
function getVar(d) {
    try {
        return d.getComponent("minecraft:variant")?.value ?? 0;
    }
    catch (error) {
        reportCaughtError("systems/tentacleattacks", "return d.getComponent(\"minecraft:variant\")?.value ?? 0; at source line 353", error);
        return 0;
    }
}
function getMark(w) {
    try {
        return w.getComponent("minecraft:mark_variant")?.value ?? 0;
    }
    catch (error) {
        reportCaughtError("systems/tentacleattacks", "return w.getComponent(\"minecraft:mark_variant\")?.value ?? 0; at source line 360", error);
        return 0;
    }
}
function getHitResult(st, p) {
    const k = `${st.id}_${p.id}`, now = system.currentTick, c = obsCache.get(k);
    if (c && now - c.t < 10 && !c.o)
        return null;
    try {
        const tp = p.location, s = { x: st.location.x, y: st.location.y + 2, z: st.location.z };
        const dx = tp.x - s.x, dy = tp.y - s.y, dz = tp.z - s.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist >= 1) {
            const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
            const hit = st.dimension.getBlockFromRay(s, dir, {
                maxDistance: dist,
                includeLiquidBlocks: false,
                includePassableBlocks: false,
            });
            obsCache.set(k, { t: now, o: !!hit });
            return hit;
        }
    }
    catch (error) {
        reportCaughtError("systems/tentacleattacks", "const tp = p.location, s = { x: st.location.x, y: st.location.y + 2, z: st.location.z }; const dx = tp.x - s.x, dy = tp.y - s.y, dz = tp.z - at source line 392", error);
    }
    obsCache.set(k, { t: now, o: false });
    return null;
}
function spawnSmall(dim, loc) {
    if (!cfg.cmd_spawn_attack_tentacle)
        return;
    try {
        const t = dim.spawnEntity(TENT, loc);
        if (t?.isValid)
            try {
                t.triggerEvent(cfg.cmd_attack_tentacle_event);
            }
            catch (error) {
                reportCaughtError("systems/tentacleattacks", "t.triggerEvent(cfg.cmd_attack_tentacle_event); at source line 404", error);
            }
    }
    catch (error) {
        reportCaughtError("systems/tentacleattacks", "const t = dim.spawnEntity(TENT, loc); if (t?.isValid) try { t.triggerEvent(cfg.cmd_attack_tentacle_event); } catch {} at source line 405", error);
    }
}
function targetsFor(st) {
    const out = [], stLoc = st.location, dimId = st.dimension?.id;
    const pls = cache.players || [];
    for (const p of pls) {
        if (!p?.isValid || p.dimension?.id !== dimId)
            continue;
        const pl = p.location;
        if (!passY(pl.y, stLoc.y))
            continue;
        const r2 = dist2xz(pl, stLoc);
        const dy = pl.y - stLoc.y;
        if (r2 > cfg.r2.po)
            continue;
        if (dy < -1 ? r2 < cfg.r2.pib : r2 < cfg.r2.pi)
            continue;
        out.push({ e: p, loc: pl, isP: true, dy, r2 });
    }
    if (cfg.allow_mobs) {
        let ents = [];
        try {
            ents = st.dimension.getEntities({
                location: stLoc,
                maxDistance: cfg.mob_outer_radius,
                excludeTypes: ["minecraft:ender_dragon", SHOCK],
            });
        }
        catch (error) {
            reportCaughtError("systems/tentacleattacks", "ents = st.dimension.getEntities({ location: stLoc, maxDistance: cfg.mob_outer_radius, excludeTypes: [\"minecraft:ender_dragon\", SHOCK], }); at source line 431", error);
        }
        for (const e of ents) {
            if (!e?.isValid || e.typeId === "item")
                continue;
            const l = e.location;
            if (!passY(l.y, stLoc.y))
                continue;
            const r2 = dist2xz(l, stLoc), dy = l.y - stLoc.y;
            if (r2 > cfg.r2.mo)
                continue;
            if (dy < -1 ? r2 < cfg.r2.mi : r2 < cfg.r2.mi)
                continue;
            out.push({ e, loc: l, isP: false, dy, r2 });
        }
    }
    return out;
}
const OFF = 0;
const A_RADIUS_MAIN = 26, A_RADIUS_BOTTOM = 25, A_BELOW_BONUS = 14, B_RADIUS = 90;
const A_DEFS = [
    { deg: 45, r: A_RADIUS_MAIN, val: 5, ev: "decayed:tentacle_attack_a5" },
    { deg: 315, r: A_RADIUS_MAIN, val: 3, ev: "decayed:tentacle_attack_a3" },
    { deg: 270, r: A_RADIUS_MAIN, val: 4, ev: "decayed:tentacle_attack_a4" },
    { deg: 135, r: A_RADIUS_BOTTOM, val: 1, ev: "decayed:tentacle_attack_a1" },
    { deg: 225, r: A_RADIUS_BOTTOM, val: 2, ev: "decayed:tentacle_attack_a2" },
];
const B_DEFS = [
    { deg: 135, r: B_RADIUS, val: 6, ev: "decayed:tentacle_attack_b1" },
    { deg: 225, r: B_RADIUS, val: 7, ev: "decayed:tentacle_attack_b2" },
];
const UNDER_XZ = 8, UNDER_MIN_BELOW = 4, UNDER_MAX_BELOW = 180, UNDER_CD = 20 * 8;
function drillObstruction(dim, startLoc, targetLoc, source) {
    if (!dim || !startLoc || !targetLoc)
        return;
    const dx = targetLoc.x - startLoc.x;
    const dy = targetLoc.y - startLoc.y;
    const dz = targetLoc.z - startLoc.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < 0.1)
        return;
    const ux = dx / dist, uy = dy / dist, uz = dz / dist;
    const step = 1.5;
    const count = Math.min(8, Math.floor(dist / step));
    let currentX = startLoc.x;
    let currentY = startLoc.y;
    let currentZ = startLoc.z;
    let i = 0;
    const interval = scheduleInterval("systems/tentacleattacks", "gameplay", () => {
        if (i >= count) {
            clearScheduledRun(interval);
            return;
        }
        currentX += ux * step;
        currentY += uy * step;
        currentZ += uz * step;
        try {
            dim.createExplosion({ x: currentX, y: currentY, z: currentZ }, 3, {
                breaksBlocks: true,
                source: source
            });
        }
        catch (error) {
            reportCaughtError("systems/tentacleattacks", "dim.createExplosion({x: currentX, y: currentY, z: currentZ}, 3, { breaksBlocks: true, source: source }); at source line 508", error);
        }
        i++;
    }, 2);
}
function underSlam(st, tick) {
    const id = st.id, ok = underOk.get(id) || 0;
    if (tick < ok)
        return;
    const pls = cache.players || [];
    if (!pls.length)
        return;
    const s = st.location, dimId = st.dimension?.id;
    for (const p of pls) {
        if (!p?.isValid || p.dimension?.id !== dimId)
            continue;
        const l = p.location;
        if (abs(l.x - s.x) > UNDER_XZ || abs(l.z - s.z) > UNDER_XZ)
            continue;
        const dy = l.y - s.y;
        if (dy > -UNDER_MIN_BELOW || dy < -UNDER_MAX_BELOW)
            continue;
        const hit = getHitResult(st, p);
        if (hit) {
            if (hit.block) {
                drillObstruction(st.dimension, hit.block.location, p.location, st);
                underOk.set(id, tick + 40);
                return;
            }
            continue;
        }
        const pos = { x: l.x, y: l.y, z: l.z };
        try {
            st.dimension.spawnEntity(TENT, pos);
        }
        catch (error) {
            reportCaughtError("systems/tentacleattacks", "st.dimension.spawnEntity(TENT, pos); at source line 543", error);
        }
        try {
            st.dimension.createExplosion(pos, 2, { breaksBlocks: false, source: st });
        }
        catch (error) {
            reportCaughtError("systems/tentacleattacks", "st.dimension.createExplosion(pos, 2, { breaksBlocks: false, source: st }); at source line 546", error);
        }
        underOk.set(id, tick + UNDER_CD);
        return;
    }
}
scheduleInterval("systems/tentacleattacks", "gameplay", () => {
    const tick = system.currentTick;
    if (tick % 100 === 0)
        obsCache.clear();
    const dragons = cache.dragons || [], cws = cache.commandedWithers || [], pls = cache.players || [];
    if ((!dragons.length && !cws.length) || !pls.length)
        return;
    if (tick % cfg.check_interval !== 0)
        return;
    for (const d of dragons)
        if (isSkin1(d))
            underSlam(d, tick);
    for (const w of cws)
        if (w?.isValid && getMark(w) > Math.max(23, cfg.cmd_min_mark - 1))
            underSlam(w, tick);
    for (const w of cws) {
        if (!w?.isValid)
            continue;
        const mark = getMark(w);
        if (mark < cfg.cmd_min_mark)
            continue;
        if (mark < 30)
            continue;
        const id = w.id, ok = cmdOk.get(id) || 0;
        if (tick < ok)
            continue;
        const a = (w.getDynamicProperty("q_last_action") ?? 0) | 0;
        const base = cfg.cooldown_cmd;
        const cd = a === 0
            ? Math.max(20, Math.floor(base * 0.5))
            : a === 1
                ? base
                : Math.floor(base * 1.5);
        const maxDist = a === 0 ? 15 : a === 1 ? 10 : cfg.siege_selfdefense_radius;
        const max2 = maxDist * maxDist;
        const wLoc = w.location, dimId = w.dimension?.id;
        let best = null, best2 = 1e30;
        let drillTarget = null, drill2 = 1e30, drillHit = null;
        for (const p of pls) {
            if (!p?.isValid || p.dimension?.id !== dimId)
                continue;
            const l = p.location, dy = l.y - wLoc.y;
            if (dy < -cfg.max_below_hard || dy > cfg.max_above)
                continue;
            const d2 = dist2xz(l, wLoc);
            if (d2 > max2)
                continue;
            const hit = getHitResult(w, p);
            if (hit) {
                if (d2 < drill2) {
                    drill2 = d2;
                    drillTarget = p;
                    drillHit = hit;
                }
            }
            else {
                if (d2 < best2) {
                    best2 = d2;
                    best = p;
                }
            }
        }
        if (best) {
            let pos = { ...best.location };
            const maxY = wLoc.y + cfg.cmd_max_y_offset;
            if (pos.y > maxY)
                pos.y = maxY;
            spawnSmall(w.dimension, pos);
            try {
                const pwr = a === 0
                    ? cfg.expl_aggressive
                    : a === 1
                        ? cfg.expl_defensive
                        : cfg.expl_siege;
                if (pwr > 0)
                    w.dimension.createExplosion(pos, pwr, {
                        breaksBlocks: cfg.expl_breaks_blocks,
                        source: w,
                    });
            }
            catch (error) {
                reportCaughtError("systems/tentacleattacks", "const pwr = a === 0 ? cfg.expl_aggressive : a === 1 ? cfg.expl_defensive : cfg.expl_siege; if (pwr > 0) w.dimension.createExplosion(pos, pwr at source line 639", error);
            }
            cmdOk.set(id, tick + cd);
        }
        else if (drillHit && drillHit.block && drillTarget) {
            drillObstruction(w.dimension, drillHit.block.location, drillTarget.location, w);
            cmdOk.set(id, tick + 30);
        }
    }
    if (cfg.big_phase_attack_tentacle) {
        const _bigSrcs = [dragons, cws];
        for (let _bi = 0; _bi < _bigSrcs.length; _bi++) {
            for (const st of _bigSrcs[_bi]) {
                if (!st?.isValid)
                    continue;
                if (st.typeId === "minecraft:ender_dragon" && !isSkin1(st))
                    continue;
                if (st.typeId !== "minecraft:ender_dragon" && getMark(st) < cfg.cmd_min_mark)
                    continue;
                const id = st.id;
                const ok = bigPhaseOk.get(id) || 0;
                if (tick < ok)
                    continue;
                const stLoc = st.location;
                const dimId = st.dimension?.id;
                let foundClose = false;
                const closeRadius2 = cfg.big_phase_close_radius * cfg.big_phase_close_radius;
                for (const p of pls) {
                    if (!p?.isValid || p.dimension?.id !== dimId)
                        continue;
                    const pLoc = p.location;
                    const dx = pLoc.x - stLoc.x;
                    const dz = pLoc.z - stLoc.z;
                    const d2 = dx * dx + dz * dz;
                    if (d2 < closeRadius2) {
                        foundClose = true;
                        break;
                    }
                }
                if (!foundClose)
                    continue;
                try {
                    const t = st.dimension.spawnEntity(TENT, stLoc);
                    if (t?.isValid) {
                        try {
                            t.triggerEvent("decayed:tentacle_attack_a1");
                        }
                        catch (error) {
                            reportCaughtError("systems/tentacleattacks", "// Use a non-\"small\" event for big phase attacks t.triggerEvent(\"decayed:tentacle_attack_a1\"); at source line 691", error);
                        }
                    }
                }
                catch (error) {
                    reportCaughtError("systems/tentacleattacks", "const t = st.dimension.spawnEntity(TENT, stLoc); if (t?.isValid) { try { // Use a non-\"small\" event for big phase attacks t.triggerEvent(\"de at source line 693", error);
                }
                try {
                    st.dimension.createExplosion(stLoc, 3, { breaksBlocks: cfg.expl_breaks_blocks, source: st });
                }
                catch (error) {
                    reportCaughtError("systems/tentacleattacks", "st.dimension.createExplosion(stLoc, 3, { breaksBlocks: cfg.expl_breaks_blocks, source: st }); at source line 698", error);
                }
                bigPhaseOk.set(id, tick + cfg.big_phase_tentacle_cooldown);
            }
        }
    }
    for (const st of dragons) {
        if (!isSkin1(st))
            continue;
        const v = getVar(st);
        const isA = v >= cfg.a_variant_min && v <= cfg.a_variant_max, isB = v >= cfg.b_variant_min && v <= cfg.b_variant_max;
        if (!isA && !isB)
            continue;
        const id = st.id, stLoc = st.location, yaw = getYaw(st);
        const ai = (st.getDynamicProperty("q_last_action") ?? 0) | 0, siege = ai === 2;
        const cR_A = cfg.shockwave_ring_radius;
        const cR_B = cfg.shockwave_ring_radius * 1.75;
        const defs = isB ? B_DEFS : A_DEFS;
        const areas = new Array(defs.length);
        for (let k = 0; k < defs.length; k++) {
            const d = defs[k];
            areas[k] = makeArea(stLoc, yaw, d.deg, isB ? cR_B : cR_A, d.r, d.val, d.ev, OFF);
        }
        const list = targetsFor(st);
        let bestP = null, bestIdx = -1, bestScore = 1e30, altIdx = -1, altScore = 1e30;
        let bestDrillHit = null;
        let bestDrillScore = 1e30;
        let bestDrillTarget = null;
        const rs = rep.get(id) || { last: -1, streak: 0 };
        for (const t of list) {
            const e = t.e;
            let hit = null;
            if (t.isP) {
                hit = getHitResult(st, e);
            }
            if (siege && t.r2 > cfg.r2.siege)
                continue;
            const isBelow = t.dy < -cfg.below_bias_start, isBelowStrong = t.dy < -cfg.below_bias_strong;
            for (let a = 0; a < areas.length; a++) {
                const ar = areas[a];
                if (!isB) {
                    const isBottomTentacle = ar.val === 1 || ar.val === 2;
                    const isTopTentacle = ar.val === 3 || ar.val === 4 || ar.val === 5;
                    if (t.dy < -cfg.below_bias_start && !isBottomTentacle)
                        continue;
                    if (t.dy >= -cfg.below_bias_start && !isTopTentacle)
                        continue;
                }
                let per = nextOk.get(id);
                if (!per || typeof per.get !== "function") {
                    per = new Map();
                    nextOk.set(id, per);
                }
                if (tick < (per.get(ar.val) || 0))
                    continue;
                let r2 = ar.r2;
                if (!isB && isBelow && (ar.val === 1 || ar.val === 2)) {
                    const rr = ar.r + (isBelowStrong ? A_BELOW_BONUS * 1.35 : A_BELOW_BONUS);
                    r2 = rr * rr;
                }
                const dx = t.loc.x - ar.c.x, dz = t.loc.z - ar.c.z, d2 = dx * dx + dz * dz;
                if (d2 > r2)
                    continue;
                let score = d2 + t.r2 * 0.15;
                if (!isB && isBelow && (ar.val === 1 || ar.val === 2))
                    score *= isBelowStrong ? 0.18 : 0.25;
                if (hit) {
                    if (score < bestDrillScore) {
                        bestDrillScore = score;
                        bestDrillHit = hit;
                        bestDrillTarget = e;
                    }
                }
                else {
                    if (score < bestScore) {
                        bestScore = score;
                        bestP = e;
                        bestIdx = a;
                    }
                    if (ar.val !== rs.last && score < altScore) {
                        altScore = score;
                        altIdx = a;
                    }
                }
            }
        }
        if ((!bestP || bestIdx < 0) && bestDrillHit && bestDrillHit.block && bestDrillTarget) {
            drillObstruction(st.dimension, bestDrillHit.block.location, bestDrillTarget.location, st);
            continue;
        }
        if (!bestP || bestIdx < 0)
            continue;
        let idx = bestIdx, val = areas[idx].val;
        if (rs.last === val && rs.streak >= cfg.max_repeat) {
            if (altIdx >= 0) {
                idx = altIdx;
                val = areas[idx].val;
            }
            else {
                let closestDiffIdx = -1;
                let closestDiffScore = 1e30;
                for (let a = 0; a < areas.length; a++) {
                    if (areas[a].val === rs.last)
                        continue;
                    if (bestP) {
                        const ar = areas[a];
                        const dx = bestP.location.x - ar.c.x, dz = bestP.location.z - ar.c.z, d2 = dx * dx + dz * dz;
                        let score = d2 + dist2xz(bestP.location, st.location) * 0.15;
                        if (score < closestDiffScore) {
                            closestDiffScore = score;
                            closestDiffIdx = a;
                        }
                    }
                }
                if (closestDiffIdx >= 0) {
                    idx = closestDiffIdx;
                    val = areas[idx].val;
                }
            }
        }
        const area = areas[idx];
        setTent(st, val, area.ev);
        try {
            const pos = pickShock(bestP.location, area.c, area.r);
            st.dimension.spawnEntity(SHOCK, pos);
            const pwr = ai === 0
                ? cfg.expl_aggressive
                : ai === 1
                    ? cfg.expl_defensive
                    : cfg.expl_siege;
            if (pwr > 0)
                st.dimension.createExplosion(pos, pwr, {
                    breaksBlocks: cfg.expl_breaks_blocks,
                    source: st,
                });
        }
        catch (error) {
            reportCaughtError("systems/tentacleattacks", "const pos = pickShock(bestP.location, area.c, area.r); st.dimension.spawnEntity(SHOCK, pos); const pwr = ai === 0 ? cfg.expl_aggressive : ai at source line 883", error);
        }
        scheduleDisable(st);
        if (rs.last === val)
            rs.streak++;
        else {
            rs.last = val;
            rs.streak = 1;
        }
        rep.set(id, rs);
        let cd = isB
            ? cfg.cooldown_b
            : val === 1 || val === 2
                ? cfg.cooldown_a12
                : cfg.cooldown_a_other;
        let per = nextOk.get(id);
        if (!per || typeof per.get !== "function") {
            per = new Map();
            nextOk.set(id, per);
        }
        per.set(val, tick + cd);
    }
}, 2);

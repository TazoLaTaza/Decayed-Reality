import {
    system,
    world
} from "@minecraft/server";

const TAU = Math.PI * 2;
const SEATS = {
    destroyer: [
        /*0 CENTER*/
        [-1.2, -1.5, 16.0],
        /*1 LEFT  */
        [-15.0, 5.5, 16.5],
        /*2 RIGHT */
        [8.0, 5.5, 24.0],
    ],
    huge_destroyer: [
        /*0 CENTER*/
        [-1.2, -0.5, 14.0],
        /*1 LEFT  */
        [-14.0, 6.0, 13.5],
        /*2 RIGHT */
        [9.0, 6.5, 15.0],
    ],
    devour: [
        /*0 CENTER*/
        [-1.4, 0.0, 12.5],
        /*1 LEFT  */
        [-13.0, 6.0, 11.0],
        /*2 RIGHT */
        [11.0, 7.0, 13.0],
    ],
    severed: [
        /*0 CENTER*/
        [-1.4, -7.0, 6.0],
        /*1 LEFT  */
        [-6.0, -7.0, 5.0],
        /*2 RIGHT */
        [3.0, -7.0, 5.0],
    ],
};

const CFG = {
    MAX_HEADS: 3,
    ACQ_D2: 512 * 512,
    KEEP_D2: 256 * 256,
    HELP_D2: 180 * 180,

    LOCK_YAW: 85,
    LOCK_YAW_SEVERED: 22,
    PITCH_CLAMP: 65,
    PITCH_UP_SEVERED: -6,
    PITCH_DOWN_SEVERED: 78,

    IDLE_PITCH: 55,
    IDLE_SWAY: 53,
    IDLE_SWAY_SEVERED: 14,
    IDLE_PERIOD: 160,

    ROT_SMOOTH: 0.25,

    // Head position smoothing
    POS_SMOOTH_MAIN: 0.22, // smooth when close
    POS_SMOOTH_SIDE: 0.18, // keep side smooth
    POS_EPS_D2: 0.0002, // ignore micro

    // Seat basis smoothing (reduces tiny carrier noise)
    CARRIER_ROT_SMOOTH_MAIN: 0.35,
    CARRIER_ROT_SMOOTH_SIDE: 0.10,
};

const headToStorm = new Map(),
    rotState = new Map(),
    posState = new Map(),
    idleState = new Map(),
    carrierRot = new Map();
let run = -1,
    probe = -1;

const ok = e => {
    try {
        return typeof e?.isValid === "function" ? e.isValid : !!e?.isValid
    } catch {
        return false
    }
};
const d2 = (a, b) => {
    const dx = a.x - b.x,
        dy = a.y - b.y,
        dz = a.z - b.z;
    return dx * dx + dy * dy + dz * dz
};
const wrap180 = a => {
    a %= 360;
    if (a > 180) a -= 360;
    else if (a < -180) a += 360;
    return a
};
const clamp = (v, mi, ma) => v < mi ? mi : v > ma ? ma : v;
const lerp = (a, b, t) => a + (b - a) * t;
const lerpAng = (a, b, t) => wrap180(a + wrap180(b - a) * t);
const cross = (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
});
const norm = v => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return {
        x: v.x / l,
        y: v.y / l,
        z: v.z / l
    }
};

function hasTag(e, t) {
    if (!ok(e) || !t) return false;
    let a = [];
    try {
        a = e.getTags?.() ?? []
    } catch {
        a = []
    }
    for (let i = 0; i < a.length; i++)
        if (a[i] === t) return true;
    return false;
}

function hasFamily(e, f) {
    try {
        const c = e.getComponent("minecraft:type_family");
        return !!c && c.hasTypeFamily(f)
    } catch {
        return false
    }
}

function loadedDims() {
    const out = [],
        seen = new Set();
    for (const id of ["overworld", "nether", "the_end"]) {
        try {
            const d = world.getDimension(id);
            if (d && !seen.has(d.id)) {
                seen.add(d.id);
                out.push(d)
            }
        } catch {}
    }
    try {
        for (const p of world.getAllPlayers()) {
            try {
                const d = p.dimension;
                if (d && !seen.has(d.id)) {
                    seen.add(d.id);
                    out.push(d)
                }
            } catch {}
        }
    } catch {}
    return out;
}

function basisFromRotation(rot) {
    const yaw = rot.y * Math.PI / 180,
        pitch = rot.x * Math.PI / 180,
        cp = Math.cos(pitch),
        sp = Math.sin(pitch),
        cy = Math.cos(yaw),
        sy = Math.sin(yaw);
    const f = {
        x: -sy * cp,
        y: -sp,
        z: cy * cp
    };
    const upRef = Math.abs(f.y) > 0.99 ? {
        x: 0,
        y: 0,
        z: 1
    } : {
        x: 0,
        y: 1,
        z: 0
    };
    const r = norm(cross(upRef, f)),
        u = norm(cross(f, r));
    return {
        f,
        u,
        l: {
            x: -r.x,
            y: -r.y,
            z: -r.z
        }
    };
}

function localToWorld(origin, rot, off) {
    const b = basisFromRotation(rot);
    return {
        x: origin.x + b.l.x * off[0] + b.u.x * off[1] + b.f.x * off[2],
        y: origin.y + b.l.y * off[0] + b.u.y * off[1] + b.f.y * off[2],
        z: origin.z + b.l.z * off[0] + b.u.z * off[1] + b.f.z * off[2]
    };
}

function stormGroup(s) {
    if (!ok(s) || s.typeId !== "minecraft:ender_dragon") return "";
    if (hasTag(s, "s_l")) return "s_l";
    if (hasTag(s, "s_r")) return "s_r";
    if (hasFamily(s, "main_wither_storm")) return "main";
    return "";
}

function phaseOf(s) {
    if (hasTag(s, "s_l")) return "severed_left";
    if (hasTag(s, "s_r")) return "severed_right";
    try {
        return s.getProperty("decayed:storm_phases")
    } catch {
        return "phase4"
    }
}
const isSeveredPhase = p => p === "severed_left" || p === "severed_right";

function seatSetFor(phase) {
    if (phase === "phase5" || phase === "phase5_5") return SEATS.huge_destroyer;
    if (phase === "phase_devour") return SEATS.devour;
    if (phase === "severed_left" || phase === "severed_right") return SEATS.severed;
    return SEATS.destroyer;
}

function nearestHelper(storm, isLeft) {
    let ents = [];
    try {
        ents = storm.dimension.getEntities({
            type: "decayed:direction_helper",
            location: storm.location,
            maxDistance: 240
        });
    } catch {
        return null
    }
    const need = isLeft ? "s_l" : "s_r";
    let best = null,
        bd = Infinity;
    for (const e of ents) {
        if (!ok(e)) continue;
        if (!hasTag(e, need) && e.nameTag !== need) continue;
        const dd = d2(e.location, storm.location);
        if (dd < bd) {
            bd = dd;
            best = e;
        }
    }
    return best && bd <= CFG.HELP_D2 ? best : null;
}

function anchorFor(storm, phase) {
    const g = stormGroup(storm);
    if (g === "s_l" || g === "s_r") return storm;
    if (phase === "severed_left") return nearestHelper(storm, true) || storm;
    if (phase === "severed_right") return nearestHelper(storm, false) || storm;
    return storm;
}

function isMainHead(e) {
    if (!ok(e)) return false;
    if (e.typeId === "decayed:storm_head") return true;
    return hasTag(e, "dragon_head");
}

function isSideHead(e) {
    if (!ok(e) || e.typeId !== "minecraft:ender_dragon") return false;
    return hasTag(e, "dragon_head_s_l") || hasTag(e, "dragon_head_s_r");
}

function headGroup(h) {
    if (hasTag(h, "dragon_head_s_l")) return "s_l";
    if (hasTag(h, "dragon_head_s_r")) return "s_r";
    return "main";
}

function currentStorms() {
    const out = [];
    for (const dim of loadedDims()) {
        try {
            for (const d of dim.getEntities({
                    type: "minecraft:ender_dragon"
                })) {
                if (!ok(d) || d.typeId !== "minecraft:ender_dragon") continue;
                const g = stormGroup(d);
                if (g) out.push(d);
            }
        } catch {}
    }
    return out;
}

function currentHeads() {
    const out = [];
    for (const dim of loadedDims()) {
        try {
            for (const h of dim.getEntities({
                    type: "decayed:storm_head"
                }))
                if (isMainHead(h)) out.push(h);
            for (const d of dim.getEntities({
                    type: "minecraft:ender_dragon"
                })) {
                if (!ok(d) || d.typeId !== "minecraft:ender_dragon") continue;
                if (stormGroup(d)) continue;
                if (isMainHead(d) || isSideHead(d)) out.push(d);
            }
        } catch {}
    }
    return out;
}

function bindHeads(heads, storms) {
    const stormsByGroup = {
        main: [],
        s_l: [],
        s_r: []
    };
    const stormsById = new Map();
    for (const s of storms) {
        stormsById.set(s.id, s);
        stormsByGroup[stormGroup(s)]?.push(s);
    }

    const alive = new Set(heads.map(h => h.id));
    for (const hid of [...headToStorm.keys()]) {
        if (!alive.has(hid)) {
            headToStorm.delete(hid);
            rotState.delete(hid);
            posState.delete(hid);
            idleState.delete(hid);
        }
    }

    for (const h of heads) {
        const g = headGroup(h),
            cands = stormsByGroup[g] || [];
        let sid = headToStorm.get(h.id),
            s = sid ? stormsById.get(sid) : null;

        if (s) {
            if (stormGroup(s) !== g || h.dimension.id !== s.dimension.id || d2(h.location, s.location) > CFG.KEEP_D2) s = null;
        }
        if (!s) {
            let best = null,
                bd = Infinity;
            for (const st of cands) {
                if (h.dimension.id !== st.dimension.id) continue;
                const dd = d2(h.location, st.location);
                if (dd < bd) {
                    bd = dd;
                    best = st;
                }
            }
            if (best && bd <= CFG.ACQ_D2) headToStorm.set(h.id, best.id);
            else headToStorm.delete(h.id);
        }
    }
}

function hashId(id) {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
        h ^= id.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function smoothCarrierRot(sid, rot, side) {
    let st = carrierRot.get(sid);
    if (!st) {
        st = {
            x: rot.x,
            y: rot.y
        };
        carrierRot.set(sid, st);
        return st;
    }
    const sm = side ? CFG.CARRIER_ROT_SMOOTH_SIDE : CFG.CARRIER_ROT_SMOOTH_MAIN;
    st.y = lerpAng(st.y, rot.y, sm);
    st.x = lerp(st.x, rot.x, sm);
    return st;
}

function smoothPos(hid, tgt, side) {
    let st = posState.get(hid);
    if (!st) {
        st = {
            x: tgt.x,
            y: tgt.y,
            z: tgt.z
        };
        posState.set(hid, st);
        return {
            p: st,
            snap: true
        };
    }

    const dx = tgt.x - st.x,
        dy = tgt.y - st.y,
        dz = tgt.z - st.z;
    const dd = dx * dx + dy * dy + dz * dz;
    if (dd < CFG.POS_EPS_D2) return {
        p: st,
        snap: false
    };

    const dist = Math.sqrt(dd);
    const t = side ?
        clamp(CFG.POS_SMOOTH_SIDE + Math.min(dist * 0.012, 0.16), CFG.POS_SMOOTH_SIDE, 0.34) :
        clamp(CFG.POS_SMOOTH_MAIN + Math.min(dist * 0.016, 0.2), CFG.POS_SMOOTH_MAIN, 0.46);
    st.x += dx * t;
    st.y += dy * t;
    st.z += dz * t;
    return {
        p: st,
        snap: false
    };
}

function idleSway(hid, tick, isSevered) {
    let st = idleState.get(hid);
    if (!st) {
        const h = hashId(hid);
        st = {
            x: 0,
            y: 0,
            a: ((h & 65535) / 65535) * TAU,
            b: (((h >>> 16) & 65535) / 65535) * TAU,
            c: (((h >>> 8) & 65535) / 65535) * TAU,
            d: (((h >>> 24) & 65535) / 65535) * TAU
        };
        idleState.set(hid, st);
    }
    const speed = isSevered ? 0.012 : 0.0095;
    const t = tick * speed;
    const ay = isSevered ? 1.2 : 2.6;
    const ax = isSevered ? 0.85 : 2.15;
    const ny = (Math.sin(t + st.a) * 0.62) + (Math.sin(t * 1.71 + st.b) * 0.26) + (Math.sin(t * 2.37 + st.c) * 0.12);
    const nx = (Math.cos(t * 0.83 + st.b) * 0.5) + (Math.sin(t * 1.29 + st.d) * 0.34) + (Math.cos(t * 2.11 + st.a) * 0.16);
    st.y = lerp(st.y, ny * ay, 0.03);
    st.x = lerp(st.x, nx * ax, 0.03);
    return st;
}

function computeRotation(hid, anchorYaw, isSevered, tick, snap) {
    const lock = isSevered ? CFG.LOCK_YAW_SEVERED : CFG.LOCK_YAW;
    const amp = isSevered ? CFG.IDLE_SWAY_SEVERED : CFG.IDLE_SWAY;
    const ist = idleSway(hid, tick, isSevered);

    const hs = hashId(hid),
        p1 = CFG.IDLE_PERIOD + ((hs >>> 28) & 15) - 7,
        p2 = (p1 * 0.63) | 0,
        p3 = (p1 * 1.71) | 0;
    const t1 = (tick + (hs % p1)) * Math.PI * 2 / p1,
        t2 = (tick + ((hs * 3) % p2)) * Math.PI * 2 / p2,
        t3 = (tick + ((hs * 7) % p3)) * Math.PI * 2 / p3;

    let yawT = wrap180(anchorYaw + Math.sin(t1) * amp * 0.55 + Math.sin(t2) * amp * 0.25 + ist.y);
    let pitchT = CFG.IDLE_PITCH + Math.sin(t3) * (isSevered ? 1.1 : 1.7) + ist.x;

    let dy = wrap180(yawT - anchorYaw);
    dy = clamp(dy, -lock, lock);
    yawT = wrap180(anchorYaw + dy);
    pitchT = isSevered ? clamp(pitchT, CFG.PITCH_UP_SEVERED, CFG.PITCH_DOWN_SEVERED) : clamp(pitchT, -CFG.PITCH_CLAMP, CFG.PITCH_CLAMP);

    const st = rotState.get(hid) || {
        y: yawT,
        x: pitchT
    };
    if (snap) {
        st.y = yawT;
        st.x = pitchT;
        rotState.set(hid, st);
        return {
            x: st.x,
            y: st.y
        };
    }
    st.y = lerpAng(st.y, yawT, CFG.ROT_SMOOTH);
    st.x = lerp(st.x, pitchT, CFG.ROT_SMOOTH);
    rotState.set(hid, st);
    return {
        x: st.x,
        y: st.y
    };
}

function tick() {
    const storms = currentStorms();
    if (!storms.length) {
        stop();
        startProbe();
        return;
    }
    const heads = currentHeads();
    if (!heads.length) return;

    bindHeads(heads, storms);
    const headsById = new Map(heads.map(h => [h.id, h]));

    const boundByStorm = new Map();
    for (const [hid, sid] of headToStorm) {
        const h = headsById.get(hid);
        if (!h) continue;
        let a = boundByStorm.get(sid);
        if (!a) boundByStorm.set(sid, a = []);
        a.push(hid);
    }

    const now = system.currentTick;
    for (const s of storms) {
        const sid = s.id,
            phase = phaseOf(s),
            isSev = isSeveredPhase(phase);
        const anchor = anchorFor(s, phase);
        if (!ok(anchor) || anchor.dimension.id !== s.dimension.id) continue;

        let rawRot = {
            x: 0,
            y: 0
        };
        try {
            rawRot = s.getRotation()
        } catch {}
        const side = (stormGroup(s) !== "main");
        const seatRot = smoothCarrierRot(sid, rawRot, side);

        const origin = anchor.location,
            anchorYaw = rawRot.y;
        const bound = (boundByStorm.get(sid) || []).slice().sort();
        if (!bound.length) continue;

        const seats = seatSetFor(phase);
        const useN = Math.min(CFG.MAX_HEADS, seats.length, bound.length);

        for (let i = 0; i < useN; i++) {
            const hid = bound[i],
                h = headsById.get(hid);
            if (!h || !ok(h) || h.dimension.id !== s.dimension.id) continue;

            const tgt = localToWorld(origin, seatRot, seats[i]);
            const sm = smoothPos(hid, tgt, side);
            const rot = computeRotation(hid, anchorYaw, isSev, now, sm.snap);

            try {
                h.teleport(sm.p, {
                    dimension: s.dimension,
                    checkForBlocks: false,
                    keepVelocity: false
                });
                h.setRotation(rot)
            } catch {}
        }
    }
}
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (entity.typeId != "minecraft:ender_dragon") return
    if (entity.getComponent("minecraft:skin_id")?.value != 10) return
    entity.nameTag = "Wither Storm Head"
})
function start() {
    if (run !== -1) return;
    run = system.runInterval(tick, 1);
}

function stop() {
    if (run === -1) return;
    system.clearRun(run);
    run = -1;
}

function startProbe() {
    if (probe !== -1) return;
    probe = system.runInterval(() => {
        if (currentStorms().length) {
            system.clearRun(probe);
            probe = -1;
            start();
        }
    }, 1);
}
startProbe();
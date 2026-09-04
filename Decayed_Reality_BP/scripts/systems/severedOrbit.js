import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { STORM_MOTION_OWNER, claimStormMotionOwner, isSeveredStormBody } from "./stormMotionOwnership.js";
const TICK_INTERVAL = 1;
const MAX_RADIUS = 160;
const SOFT_RADIUS = 105;
const SAFE_RETURN_RADIUS = 148;
const FORMATION_RADIUS_MIN = 14;
const FORMATION_RADIUS_MAX = 158;
const FORMATION_HEIGHT_MIN = -8;
const FORMATION_HEIGHT_MAX = 30;
const FORMATION_TARGET_MIN_TICKS = 240;
const FORMATION_TARGET_MAX_TICKS = 460;
const FORMATION_RADIUS_SMOOTH = 0.0065;
const FORMATION_HEIGHT_SMOOTH = 0.0055;
const FORMATION_SPEED_SMOOTH = 0.01;
const ANGULAR_SPEED_MIN = 0.00115;
const ANGULAR_SPEED_MAX = 0.0023;
const LANE_RADIUS_OFFSET = 30;
const LANE_HEIGHT_OFFSET = 10;
const LANE_SPEED_ASYMMETRY = 0.07;
const SEPARATION_RADIUS = 38;
const SEPARATION_STRENGTH = 0.13;
const NORMAL_SPEED_MIN = 0.08;
const NORMAL_SPEED_MAX = 0.28;
const RETURN_SPEED = 0.24;
const MOVE_ACCEL = 0.042;
const RETURN_ACCEL = 0.075;
const CENTER_FOLLOW = 0.92;
const MAX_CENTER_CARRY = 1.05;
const LOOK_VECTOR_SMOOTH = 0.022;
const YAW_RESPONSE = 0.018;
const PITCH_RESPONSE = 0.015;
const YAW_VELOCITY_SMOOTH = 0.055;
const PITCH_VELOCITY_SMOOTH = 0.045;
const MAX_YAW_SPEED = 0.58;
const MAX_PITCH_SPEED = 0.26;
const ROTATION_DEADBAND = 0.12;
const MAX_PITCH = 23;
const TAU = Math.PI * 2;
const RAD_TO_DEG = 180 / Math.PI;
const formations = new Map();
const states = new Map();
const clamp = (value, min, max) => value < min ? min : value > max ? max : value;
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("systems/severedOrbit", "return !!entity?.isValid at source line 103", error);
    return false;
} };
const distSq = (a, b) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return x * x + y * y + z * z; };
const distance = (a, b) => Math.sqrt(distSq(a, b));
const componentNumber = (entity, id) => {
    try {
        return Number(entity.getComponent(id)?.value ?? 0);
    }
    catch (error) {
        reportCaughtError("systems/severedOrbit", "return Number(entity.getComponent(id)?.value??0) at source line 108", error);
        return 0;
    }
};
const propertyString = (entity, id) => {
    try {
        const value = entity.getProperty(id);
        return typeof value === "string" ? value : "";
    }
    catch (error) {
        reportCaughtError("systems/severedOrbit", "const value=entity.getProperty(id as never);return typeof value===\"string\"?value:\"\" at source line 112", error);
        return "";
    }
};
const hasFamily = (entity, family) => {
    try {
        return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
    }
    catch (error) {
        reportCaughtError("systems/severedOrbit", "return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 116", error);
        return false;
    }
};
const hasTag = (entity, tag) => { try {
    return entity.hasTag(tag);
}
catch (error) {
    reportCaughtError("systems/severedOrbit", "return entity.hasTag(tag) at source line 119", error);
    return false;
} };
const health = (entity) => { try {
    return entity.getComponent("minecraft:health")?.currentValue ?? 1;
}
catch (error) {
    reportCaughtError("systems/severedOrbit", "return entity.getComponent(\"minecraft:health\")?.currentValue??1 at source line 120", error);
    return 1;
} };
const hash = (text) => {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
};
const randomFormation = (state) => {
    state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
    return state.seed / 0x100000000;
};
const laneOf = (entity) => {
    const variant = componentNumber(entity, "minecraft:variant"), phase = propertyString(entity, "decayed:storm_phases");
    if (variant === 14 || phase === "severed_left" || hasTag(entity, "s_l"))
        return -1;
    if (variant === 15 || phase === "severed_right" || hasTag(entity, "s_r"))
        return 1;
    return (hash(entity.id) & 1) ? 1 : -1;
};
const lookFromRotation = (yaw, pitch) => {
    const yr = yaw / RAD_TO_DEG, pr = pitch / RAD_TO_DEG, cp = Math.cos(pr);
    return { x: -Math.sin(yr) * cp, y: -Math.sin(pr), z: Math.cos(yr) * cp };
};
const stateFor = (entity, tick) => {
    let state = states.get(entity.id);
    if (state) {
        state.lastSeenTick = tick;
        return state;
    }
    const seed = hash(entity.id || "severed") || 1, first = seed / 0xffffffff, lane = laneOf(entity);
    let yaw = 0, pitch = 0;
    try {
        const rotation = entity.getRotation();
        yaw = rotation.y;
        pitch = rotation.x;
    }
    catch (error) {
        reportCaughtError("systems/severedOrbit", "const rotation=entity.getRotation();yaw=rotation.y;pitch=rotation.x at source line 151", error);
    }
    state = {
        seed,
        lane,
        orbitDirection: lane,
        orbitAngle: 0,
        orbitInitialized: false,
        velocity: { x: 0, y: 0, z: 0 },
        lookVector: lookFromRotation(yaw, pitch),
        yaw,
        pitch,
        yawVelocity: 0,
        pitchVelocity: 0,
        wobbleA: first * TAU,
        wobbleB: ((seed >>> 8) & 0xffff) / 0xffff * TAU,
        lastSeenTick: tick
    };
    states.set(entity.id, state);
    return state;
};
const activeSevered = (entity) => {
    if (!isSeveredStormBody(entity) || componentNumber(entity, "minecraft:skin_id") === 10)
        return false;
    const cycle = propertyString(entity, "decayed:storm_cycles");
    if (cycle === "severed")
        return true;
    const phase = propertyString(entity, "decayed:storm_phases");
    const skin = componentNumber(entity, "minecraft:skin_id"), variant = componentNumber(entity, "minecraft:variant");
    return skin === 3 && (variant === 14 || variant === 15) && (phase === "severed_left" || phase === "severed_right");
};
const anchorCandidate = (entity) => {
    if (!valid(entity) || entity.typeId !== "minecraft:ender_dragon" || isSeveredStormBody(entity))
        return false;
    const data = cache.stormDragonDataById?.get(entity.id);
    if (data?.isHead || componentNumber(entity, "minecraft:skin_id") === 10)
        return false;
    if (data && !data.isMainStorm && !hasFamily(entity, "main_wither_storm"))
        return false;
    if (!data && !hasFamily(entity, "main_wither_storm"))
        return false;
    return health(entity) > 0;
};
const nearestAnchor = (severed, anchors) => {
    let best, bestD2 = Infinity;
    let location, dimensionId;
    try {
        location = severed.location;
        dimensionId = severed.dimension.id;
    }
    catch (error) {
        reportCaughtError("systems/severedOrbit", "location=severed.location;dimensionId=severed.dimension.id at source line 195", error);
        return undefined;
    }
    for (const anchor of anchors) {
        if (!anchorCandidate(anchor))
            continue;
        try {
            if (anchor.dimension.id !== dimensionId)
                continue;
            const d2 = distSq(location, anchor.location);
            if (d2 < bestD2) {
                bestD2 = d2;
                best = anchor;
            }
        }
        catch (error) {
            reportCaughtError("systems/severedOrbit", "if(anchor.dimension.id!==dimensionId)continue; const d2=distSq(location,anchor.location); if(d2<bestD2){bestD2=d2;best=anchor} at source line 202", error);
        }
    }
    return best;
};
const formationFor = (anchor, tick) => {
    let state = formations.get(anchor.id);
    if (state) {
        state.lastSeenTick = tick;
        return state;
    }
    const seed = hash(`${anchor.id}_severed_formation`) || 1, first = seed / 0xffffffff;
    const radius = FORMATION_RADIUS_MIN + first * (FORMATION_RADIUS_MAX - FORMATION_RADIUS_MIN);
    const height = FORMATION_HEIGHT_MIN + (((seed >>> 8) & 0xffff) / 0xffff) * (FORMATION_HEIGHT_MAX - FORMATION_HEIGHT_MIN);
    const angularSpeed = ANGULAR_SPEED_MIN + (((seed >>> 16) & 0xffff) / 0xffff) * (ANGULAR_SPEED_MAX - ANGULAR_SPEED_MIN);
    state = {
        seed,
        phaseBase: first * TAU,
        radius,
        targetRadius: radius,
        height,
        targetHeight: height,
        angularSpeed,
        targetAngularSpeed: angularSpeed,
        nextRetargetTick: tick + FORMATION_TARGET_MIN_TICKS,
        centerDelta: { x: 0, y: 0, z: 0 },
        lastUpdateTick: -1,
        lastSeenTick: tick
    };
    formations.set(anchor.id, state);
    return state;
};
const updateFormation = (anchor, state, tick) => {
    if (state.lastUpdateTick === tick)
        return;
    state.lastUpdateTick = tick;
    state.lastSeenTick = tick;
    let center;
    try {
        center = anchor.location;
    }
    catch (error) {
        reportCaughtError("systems/severedOrbit", "center=anchor.location at source line 238", error);
        return;
    }
    if (state.lastCenter) {
        state.centerDelta = {
            x: center.x - state.lastCenter.x,
            y: center.y - state.lastCenter.y,
            z: center.z - state.lastCenter.z
        };
    }
    else
        state.centerDelta = { x: 0, y: 0, z: 0 };
    state.lastCenter = { x: center.x, y: center.y, z: center.z };
    if (tick >= state.nextRetargetTick) {
        state.targetRadius = FORMATION_RADIUS_MIN + randomFormation(state) * (FORMATION_RADIUS_MAX - FORMATION_RADIUS_MIN);
        state.targetHeight = FORMATION_HEIGHT_MIN + randomFormation(state) * (FORMATION_HEIGHT_MAX - FORMATION_HEIGHT_MIN);
        state.targetAngularSpeed = ANGULAR_SPEED_MIN + randomFormation(state) * (ANGULAR_SPEED_MAX - ANGULAR_SPEED_MIN);
        state.nextRetargetTick = tick + Math.round(FORMATION_TARGET_MIN_TICKS + randomFormation(state) * (FORMATION_TARGET_MAX_TICKS - FORMATION_TARGET_MIN_TICKS));
    }
    state.radius = lerp(state.radius, state.targetRadius, FORMATION_RADIUS_SMOOTH);
    state.height = lerp(state.height, state.targetHeight, FORMATION_HEIGHT_SMOOTH);
    state.angularSpeed = lerp(state.angularSpeed, state.targetAngularSpeed, FORMATION_SPEED_SMOOTH);
};
const targetPosition = (center, formation, state, tick) => {
    if (!state.orbitInitialized) {
        state.orbitAngle = formation.phaseBase + (state.lane === 1 ? Math.PI : 0);
        state.orbitInitialized = true;
    }
    const speedFactor = 1 + state.lane * LANE_SPEED_ASYMMETRY;
    state.orbitAngle += formation.angularSpeed * speedFactor * state.orbitDirection;
    if (state.orbitAngle > TAU)
        state.orbitAngle -= TAU;
    else if (state.orbitAngle < 0)
        state.orbitAngle += TAU;
    const radialWobble = Math.sin(tick * 0.0075 + state.wobbleA) * 4.2 + Math.sin(tick * 0.0034 + state.wobbleB) * 2.1;
    const tangentWobble = Math.sin(tick * 0.0052 + state.wobbleB) * 3.2;
    const verticalWobble = Math.sin(tick * 0.0062 + state.wobbleA) * 4.8 + Math.sin(tick * 0.0028 + state.wobbleB) * 2.2;
    const radius = clamp(formation.radius + state.lane * LANE_RADIUS_OFFSET + radialWobble, 66, 194);
    const angle = state.orbitAngle + tangentWobble / Math.max(radius, 1);
    return {
        x: center.x + Math.cos(angle) * radius,
        y: center.y + formation.height + state.lane * LANE_HEIGHT_OFFSET + verticalWobble,
        z: center.z + Math.sin(angle) * radius
    };
};
const limitVector = (v, max) => {
    const length = Math.hypot(v.x, v.y, v.z);
    if (length <= max || length < 0.0001)
        return v;
    const scale = max / length;
    return { x: v.x * scale, y: v.y * scale, z: v.z * scale };
};
const normalize = (v) => {
    const length = Math.hypot(v.x, v.y, v.z);
    if (length < 0.0001)
        return { x: 0, y: 0, z: 1 };
    const scale = 1 / length;
    return { x: v.x * scale, y: v.y * scale, z: v.z * scale };
};
const normalizeTo = (from, to, length) => {
    const x = to.x - from.x, y = to.y - from.y, z = to.z - from.z, d = Math.hypot(x, y, z);
    if (d < 0.0001)
        return { x: 0, y: 0, z: 0 };
    const scale = length / d;
    return { x: x * scale, y: y * scale, z: z * scale };
};
const separationVelocity = (entity, location, peers) => {
    let x = 0, y = 0, z = 0;
    for (const peer of peers) {
        if (peer.id === entity.id || !valid(peer))
            continue;
        let other;
        try {
            other = peer.location;
        }
        catch (error) {
            reportCaughtError("systems/severedOrbit", "other=peer.location at source line 314", error);
            continue;
        }
        const dx = location.x - other.x, dy = location.y - other.y, dz = location.z - other.z, d = Math.hypot(dx, dy, dz);
        if (d >= SEPARATION_RADIUS || d < 0.001)
            continue;
        const strength = (1 - d / SEPARATION_RADIUS) * SEPARATION_STRENGTH;
        x += dx / d * strength;
        y += dy / d * strength * 0.55;
        z += dz / d * strength;
    }
    return { x, y, z };
};
const wrapDelta = (from, to) => ((to - from + 540) % 360) - 180;
const updateRotation = (state, target, next) => {
    let raw = { x: state.velocity.x, y: state.velocity.y, z: state.velocity.z };
    if (Math.hypot(raw.x, raw.y, raw.z) < 0.025)
        raw = { x: target.x - next.x, y: target.y - next.y, z: target.z - next.z };
    const wantedLook = normalize(raw);
    state.lookVector = normalize({
        x: lerp(state.lookVector.x, wantedLook.x, LOOK_VECTOR_SMOOTH),
        y: lerp(state.lookVector.y, wantedLook.y, LOOK_VECTOR_SMOOTH),
        z: lerp(state.lookVector.z, wantedLook.z, LOOK_VECTOR_SMOOTH)
    });
    const horizontal = Math.hypot(state.lookVector.x, state.lookVector.z);
    if (horizontal < 0.001)
        return;
    const wantedYaw = Math.atan2(-state.lookVector.x, state.lookVector.z) * RAD_TO_DEG;
    const wantedPitch = clamp(-Math.atan2(state.lookVector.y, horizontal) * RAD_TO_DEG, -MAX_PITCH, MAX_PITCH);
    const yawError = wrapDelta(state.yaw, wantedYaw), pitchError = wantedPitch - state.pitch;
    const wantedYawVelocity = Math.abs(yawError) <= ROTATION_DEADBAND ? 0 : clamp(yawError * YAW_RESPONSE, -MAX_YAW_SPEED, MAX_YAW_SPEED);
    const wantedPitchVelocity = Math.abs(pitchError) <= ROTATION_DEADBAND ? 0 : clamp(pitchError * PITCH_RESPONSE, -MAX_PITCH_SPEED, MAX_PITCH_SPEED);
    state.yawVelocity = lerp(state.yawVelocity, wantedYawVelocity, YAW_VELOCITY_SMOOTH);
    state.pitchVelocity = lerp(state.pitchVelocity, wantedPitchVelocity, PITCH_VELOCITY_SMOOTH);
    if (Math.abs(yawError) <= ROTATION_DEADBAND)
        state.yawVelocity *= 0.86;
    if (Math.abs(pitchError) <= ROTATION_DEADBAND)
        state.pitchVelocity *= 0.84;
    state.yaw += state.yawVelocity;
    state.pitch = clamp(state.pitch + state.pitchVelocity, -MAX_PITCH, MAX_PITCH);
};
const clampToRadius = (position, center, state) => {
    const dx = position.x - center.x, dy = position.y - center.y, dz = position.z - center.z, d = Math.hypot(dx, dy, dz);
    if (d <= MAX_RADIUS || d < 0.0001)
        return position;
    const nx = dx / d, ny = dy / d, nz = dz / d, scale = MAX_RADIUS - 1;
    const outward = state.velocity.x * nx + state.velocity.y * ny + state.velocity.z * nz;
    if (outward > 0) {
        state.velocity.x -= nx * outward;
        state.velocity.y -= ny * outward;
        state.velocity.z -= nz * outward;
    }
    return { x: center.x + nx * scale, y: center.y + ny * scale, z: center.z + nz * scale };
};
const moveSevered = (entity, anchor, formation, peers, tick) => {
    let location, center;
    try {
        location = entity.location;
        center = anchor.location;
    }
    catch (error) {
        reportCaughtError("systems/severedOrbit", "location=entity.location;center=anchor.location at source line 375", error);
        return;
    }
    const state = stateFor(entity, tick), centerDistance = distance(location, center);
    let target = targetPosition(center, formation, state, tick);
    const returnBlend = smoothstep(SOFT_RADIUS, MAX_RADIUS, centerDistance);
    if (returnBlend > 0) {
        const dx = target.x - center.x, dz = target.z - center.z, len = Math.hypot(dx, dz) || 1;
        const safeRadius = SAFE_RETURN_RADIUS + state.lane * LANE_RADIUS_OFFSET * 0.62;
        const safe = {
            x: center.x + dx / len * safeRadius,
            y: center.y + clamp(formation.height + state.lane * LANE_HEIGHT_OFFSET, -18, 36),
            z: center.z + dz / len * safeRadius
        };
        target = {
            x: lerp(target.x, safe.x, returnBlend),
            y: lerp(target.y, safe.y, returnBlend),
            z: lerp(target.z, safe.z, returnBlend)
        };
    }
    const targetDistance = distance(location, target);
    const normalSpeed = clamp(NORMAL_SPEED_MIN + targetDistance * 0.006, NORMAL_SPEED_MIN, NORMAL_SPEED_MAX);
    const wantedSpeed = lerp(normalSpeed, RETURN_SPEED, returnBlend);
    const desired = normalizeTo(location, target, wantedSpeed);
    const centerCarry = limitVector(formation.centerDelta, MAX_CENTER_CARRY);
    desired.x += centerCarry.x * CENTER_FOLLOW;
    desired.y += centerCarry.y * CENTER_FOLLOW;
    desired.z += centerCarry.z * CENTER_FOLLOW;
    const separation = separationVelocity(entity, location, peers);
    desired.x += separation.x;
    desired.y += separation.y;
    desired.z += separation.z;
    const accel = lerp(MOVE_ACCEL, RETURN_ACCEL, returnBlend);
    state.velocity.x = lerp(state.velocity.x, desired.x, accel);
    state.velocity.y = lerp(state.velocity.y, desired.y, accel);
    state.velocity.z = lerp(state.velocity.z, desired.z, accel);
    state.velocity = limitVector(state.velocity, RETURN_SPEED + MAX_CENTER_CARRY * CENTER_FOLLOW);
    if (!claimStormMotionOwner(entity, STORM_MOTION_OWNER.SIDE, tick))
        return;
    const next = clampToRadius({
        x: location.x + state.velocity.x,
        y: location.y + state.velocity.y,
        z: location.z + state.velocity.z
    }, center, state);
    updateRotation(state, target, next);
    try {
        entity.teleport(next, {
            rotation: { x: state.pitch, y: state.yaw },
            keepVelocity: false,
            checkForBlocks: false
        });
    }
    catch (error) {
        reportCaughtError("systems/severedOrbit", "entity.teleport(next,{ rotation:{x:state.pitch,y:state.yaw}, keepVelocity:false, checkForBlocks:false }); at source line 431", error);
    }
};
const cleanup = (tick) => {
    if (tick % 200 !== 0)
        return;
    for (const [id, state] of states)
        if (tick - state.lastSeenTick > 400)
            states.delete(id);
    for (const [id, state] of formations)
        if (tick - state.lastSeenTick > 400)
            formations.delete(id);
};
scheduleInterval("systems/severedOrbit", "gameplay", () => {
    const tick = system.currentTick;
    if (tick % TICK_INTERVAL !== 0)
        return;
    const dragons = cache.dragons ?? [];
    if (!dragons.length) {
        cleanup(tick);
        return;
    }
    const anchors = dragons.filter(anchorCandidate);
    if (!anchors.length) {
        cleanup(tick);
        return;
    }
    const groups = new Map();
    for (const severed of dragons) {
        if (!valid(severed) || !activeSevered(severed))
            continue;
        const anchor = nearestAnchor(severed, anchors);
        if (!anchor)
            continue;
        let group = groups.get(anchor.id);
        if (!group) {
            group = { anchor, severeds: [] };
            groups.set(anchor.id, group);
        }
        group.severeds.push(severed);
    }
    for (const group of groups.values()) {
        const formation = formationFor(group.anchor, tick);
        updateFormation(group.anchor, formation, tick);
        for (const severed of group.severeds)
            moveSevered(severed, group.anchor, formation, group.severeds, tick);
    }
    cleanup(tick);
}, 1);

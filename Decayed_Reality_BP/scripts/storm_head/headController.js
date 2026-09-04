import { reportCaughtError } from "../core/diagnostics.js";
import { system, world } from "@minecraft/server";
import { getStormDistractionFocus } from "../systems/stormDistraction.js";
import { isStormHuntEligible } from "../systems/stormHuntEligibility.js";
import { BEAM_CFG, HEAD_CFG, HEAD_MODE_OFFSET, HEAD_SEATS } from "./config.js";
import { clamp, distSq, halfLifeAlpha, hash, lerp, lerpAngle, localToWorld, lookRotation, randomInt, wrap180 } from "./math.js";
import { attackTargets, carrierStates, explicitHeadTargets, headAimTargets, headBindings, headModeOverrides, headStates } from "./state.js";
import { anchorFor, canBeamTarget, currentHeads, currentStormBodies, headGroup, isBeamSource, isSeveredPhase, phaseOf, stormGroup, targetPoint } from "./source.js";
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("storm_head/headController", "return !!entity?.isValid at source line 12", error);
    return false;
} };
const seatsFor = (phase) => phase === "phase5" || phase === "phase5_5" ? HEAD_SEATS.hugeDestroyer : phase === "phase_devour" ? HEAD_SEATS.devour : isSeveredPhase(phase) ? HEAD_SEATS.severed : HEAD_SEATS.destroyer;
const makeIdle = (id, tick) => { const h = hash(id), a = (h & 65535) / 65535 * Math.PI * 2, b = ((h >>> 16) & 65535) / 65535 * Math.PI * 2, c = ((h >>> 8) & 65535) / 65535 * Math.PI * 2; return { pitch: HEAD_CFG.idlePitch, yaw: 0, targetPitch: HEAD_CFG.idlePitch, targetYaw: 0, nextLook: tick, a, b, c }; };
const makeHeadState = (head, target, tick) => { let rotation = { x: 0, y: 0 }; try {
    rotation = head.getRotation();
}
catch (error) {
    reportCaughtError("storm_head/headController", "rotation=head.getRotation() at source line 15", error);
} return { entity: head, position: { ...target }, rotation, idle: makeIdle(head.id, tick), mode: "idle", lastSeen: tick }; };
const bindHeads = (heads, storms) => {
    const grouped = { main: [], s_l: [], s_r: [] }, byId = new Map();
    for (const storm of storms) {
        const group = stormGroup(storm);
        if (!group)
            continue;
        grouped[group].push(storm);
        byId.set(storm.id, storm);
    }
    const live = new Set(heads.map(head => head.id));
    for (const id of [...headBindings.keys()])
        if (!live.has(id)) {
            headBindings.delete(id);
            headStates.delete(id);
            headModeOverrides.delete(id);
            explicitHeadTargets.delete(id);
            headAimTargets.delete(id);
            attackTargets.delete(id);
        }
    for (const head of heads) {
        const group = headGroup(head), existing = headBindings.get(head.id), bound = existing ? byId.get(existing) : undefined;
        if (bound && stormGroup(bound) === group && bound.dimension.id === head.dimension.id && distSq(bound.location, head.location) <= HEAD_CFG.keepDistance ** 2)
            continue;
        let best, bestD = Infinity;
        for (const storm of grouped[group]) {
            if (storm.dimension.id !== head.dimension.id)
                continue;
            const d = distSq(storm.location, head.location);
            if (d < bestD) {
                best = storm;
                bestD = d;
            }
        }
        if (best && bestD <= HEAD_CFG.acquireDistance ** 2)
            headBindings.set(head.id, best.id);
        else
            headBindings.delete(head.id);
    }
};
const carrierFor = (storm, anchor, side, tick) => {
    let raw = { x: 0, y: 0 };
    try {
        raw = storm.getRotation();
    }
    catch (error) {
        reportCaughtError("storm_head/headController", "raw=storm.getRotation() at source line 26", error);
    }
    let state = carrierStates.get(storm.id);
    const location = anchor.location;
    if (!state) {
        state = { rotation: { ...raw }, lastAnchor: { ...location }, lastSeen: tick };
        carrierStates.set(storm.id, state);
        return { rotation: state.rotation, delta: { x: 0, y: 0, z: 0 } };
    }
    const delta = state.lastAnchor ? { x: location.x - state.lastAnchor.x, y: location.y - state.lastAnchor.y, z: location.z - state.lastAnchor.z } : { x: 0, y: 0, z: 0 }, alpha = halfLifeAlpha(side ? HEAD_CFG.carrierHalfLifeSide : HEAD_CFG.carrierHalfLifeMain);
    state.rotation.y = lerpAngle(state.rotation.y, raw.y, alpha);
    state.rotation.x = lerp(state.rotation.x, raw.x, alpha);
    state.lastAnchor = { ...location };
    state.lastSeen = tick;
    return { rotation: state.rotation, delta };
};
const chooseIdleTarget = (state, severed, tick) => { const idle = state.idle, yawRange = severed ? HEAD_CFG.severedYawLimit : HEAD_CFG.idleYawRange; idle.targetYaw = (Math.random() * 2 - 1) * yawRange; idle.targetPitch = severed ? 28 + Math.random() * 38 : 20 + Math.random() * 48; idle.nextLook = tick + randomInt(severed ? HEAD_CFG.severedIdleRethinkMin : HEAD_CFG.idleRethinkMin, severed ? HEAD_CFG.severedIdleRethinkMax : HEAD_CFG.idleRethinkMax); };
const idleTarget = (state, anchorYaw, severed, tick) => { const idle = state.idle; if (tick >= idle.nextLook)
    chooseIdleTarget(state, severed, tick); const alpha = halfLifeAlpha(18); idle.yaw = lerp(idle.yaw, idle.targetYaw, alpha); idle.pitch = lerp(idle.pitch, idle.targetPitch, alpha); const q = tick * (severed ? .010 : .013), yaw = idle.yaw + Math.sin(q + idle.a) * HEAD_CFG.idleMicroYaw + Math.sin(q * 1.61 + idle.c) * .8, pitch = idle.pitch + Math.sin(q * 1.73 + idle.b) * HEAD_CFG.idleMicroPitch, yawLimit = severed ? HEAD_CFG.severedYawLimit : HEAD_CFG.yawLimit; return { x: clamp(pitch, severed ? HEAD_CFG.severedPitchMin : HEAD_CFG.pitchMin, severed ? HEAD_CFG.severedPitchMax : HEAD_CFG.pitchMax), y: wrap180(anchorYaw + clamp(yaw, -yawLimit, yawLimit)) }; };
const targetDescriptor = (entity) => { let fast = false; try {
    fast = !!entity.getComponent("minecraft:type_family")?.hasTypeFamily("rocket");
}
catch (error) {
    reportCaughtError("storm_head/headController", "fast=!!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(\"rocket\") at source line 34", error);
} return { entity, point: targetPoint(entity), fast }; };
const targetAllowedForHead = (head, target, anchorYaw, severed, reserved) => {
    if (!valid(target) || reserved.has(target.id) || target.typeId === "decayed:cluster" || !canBeamTarget(head, target))
        return false;
    try {
        if (target.getEffect("minecraft:invisibility"))
            return false;
    }
    catch (error) {
        reportCaughtError("storm_head/headController", "if(target.getEffect(\"minecraft:invisibility\"))return false at source line 37", error);
    }
    const rotation = lookRotation(head.location, targetPoint(target)), limit = severed ? HEAD_CFG.severedYawLimit : HEAD_CFG.yawLimit;
    return Math.abs(wrap180(rotation.y - anchorYaw)) <= limit;
};
const refreshAttackCandidate = (head, anchorYaw, severed, reserved) => {
    if (!isBeamSource(head)) {
        headAimTargets.delete(head.id);
        return undefined;
    }
    const existing = headAimTargets.get(head.id);
    if (valid(existing) && targetAllowedForHead(head, existing, anchorYaw, severed, reserved) && distSq(head.location, existing.location) <= BEAM_CFG.stormMaxDistance ** 2) {
        reserved.add(existing.id);
        return existing;
    }
    headAimTargets.delete(head.id);
    if ((system.currentTick + (hash(head.id) & 7)) % 8 !== 0)
        return undefined;
    let entities = [];
    try {
        entities = head.dimension.getEntities({ location: head.location, maxDistance: severed ? 256 : BEAM_CFG.stormMaxDistance, closest: 12 });
    }
    catch (error) {
        reportCaughtError("storm_head/headController", "entities=head.dimension.getEntities({location:head.location,maxDistance:severed?256:BEAM_CFG.stormMaxDistance,closest:12}) at source line 47", error);
        return undefined;
    }
    let best, bestD = Infinity;
    for (const target of entities) {
        if (!targetAllowedForHead(head, target, anchorYaw, severed, reserved))
            continue;
        const d = distSq(head.location, target.location);
        if (d < bestD) {
            best = target;
            bestD = d;
        }
    }
    if (best) {
        headAimTargets.set(head.id, best);
        reserved.add(best.id);
    }
    return best;
};
const distractionTarget = (head, storm) => { const explicit = explicitHeadTargets.get(head.id); if (valid(explicit))
    return targetDescriptor(explicit); if (!isStormHuntEligible(storm))
    return undefined; const focus = getStormDistractionFocus(storm); if (!focus)
    return undefined; const h = hash(head.id), spread = focus.kind === "structure" ? HEAD_CFG.structureSpread : HEAD_CFG.fireworkSpread, a = (h % 6283) / 1000; return { point: { x: focus.anchor.x + Math.cos(a) * spread, y: focus.anchor.y + 3 + ((h >>> 8) % 5), z: focus.anchor.z + Math.sin(a) * spread }, fast: focus.kind === "firework" }; };
const attackTarget = (head) => { const locked = attackTargets.get(head.id); if (valid(locked))
    return targetDescriptor(locked); const candidate = headAimTargets.get(head.id); return valid(candidate) ? targetDescriptor(candidate) : undefined; };
const desiredMode = (head, storm) => {
    const override = headModeOverrides.get(head.id) ?? "auto", explicit = explicitHeadTargets.get(head.id), attack = attackTarget(head), tracking = distractionTarget(head, storm);
    if (override === "idle")
        return { mode: "idle" };
    if (override === "tracking")
        return { mode: "tracking", target: tracking ?? attack };
    if (override === "attack")
        return { mode: "attack", target: valid(explicit) ? targetDescriptor(explicit) : attack ?? tracking };
    if (valid(explicit))
        return { mode: "tracking", target: targetDescriptor(explicit) };
    if (attack)
        return { mode: "attack", target: attack };
    if (tracking)
        return { mode: "tracking", target: tracking };
    return { mode: "idle" };
};
const aimTarget = (headPos, point, anchorYaw, severed) => { const raw = lookRotation(headPos, point), yawLimit = severed ? HEAD_CFG.severedYawLimit : HEAD_CFG.yawLimit; return { x: clamp(raw.x, severed ? HEAD_CFG.severedPitchMin : HEAD_CFG.pitchMin, severed ? HEAD_CFG.severedPitchMax : HEAD_CFG.pitchMax), y: wrap180(anchorYaw + clamp(wrap180(raw.y - anchorYaw), -yawLimit, yawLimit)) }; };
const updateRotation = (state, mode, target, fast = false) => { const halfLife = mode === "idle" ? HEAD_CFG.idleLookHalfLife : fast ? HEAD_CFG.fastAttackLookHalfLife : mode === "attack" ? HEAD_CFG.attackLookHalfLife : HEAD_CFG.trackingLookHalfLife, alpha = halfLifeAlpha(halfLife); state.rotation.y = lerpAngle(state.rotation.y, target.y, alpha); state.rotation.x = lerp(state.rotation.x, target.x, alpha); state.mode = mode; return state.rotation; };
const carryPosition = (state, delta) => { state.position.x += delta.x; state.position.y += delta.y; state.position.z += delta.z; };
const updatePosition = (state, target, side) => { const d2 = distSq(state.position, target); if (d2 >= HEAD_CFG.positionSnapDistance ** 2) {
    state.position = { ...target };
    return state.position;
} const alpha = halfLifeAlpha(side ? HEAD_CFG.positionHalfLifeSide : HEAD_CFG.positionHalfLifeMain); state.position.x = lerp(state.position.x, target.x, alpha); state.position.y = lerp(state.position.y, target.y, alpha); state.position.z = lerp(state.position.z, target.z, alpha); return state.position; };
const seatForMode = (seat, mode) => { const offset = HEAD_MODE_OFFSET[mode]; return [seat[0] + offset[0], seat[1] + offset[1], seat[2] + offset[2]]; };
export const setHeadMode = (head, mode) => { if (valid(head))
    headModeOverrides.set(head.id, mode); };
export const setHeadTarget = (head, target) => { if (!valid(head))
    return; if (valid(target))
    explicitHeadTargets.set(head.id, target);
else
    explicitHeadTargets.delete(head.id); };
export const clearHeadOverrides = () => { headModeOverrides.clear(); explicitHeadTargets.clear(); headAimTargets.clear(); };
export const tickHeadController = () => {
    const storms = currentStormBodies(), heads = currentHeads(), tick = system.currentTick;
    if (!storms.length || !heads.length)
        return;
    bindHeads(heads, storms);
    const headsById = new Map(heads.map(head => [head.id, head])), byStorm = new Map(), reserved = new Set();
    for (const [headId, stormId] of headBindings) {
        if (!headsById.has(headId))
            continue;
        const list = byStorm.get(stormId) ?? [];
        list.push(headId);
        byStorm.set(stormId, list);
    }
    for (const storm of storms) {
        const phase = phaseOf(storm), severed = isSeveredPhase(phase), anchor = anchorFor(storm, phase);
        if (!valid(anchor) || anchor.dimension.id !== storm.dimension.id)
            continue;
        const side = stormGroup(storm) !== "main", carrier = carrierFor(storm, anchor, side, tick), ids = (byStorm.get(storm.id) ?? []).slice().sort(), seats = seatsFor(phase), count = Math.min(HEAD_CFG.maxHeads, ids.length, seats.length);
        for (let index = 0; index < count; index++) {
            const head = headsById.get(ids[index]);
            if (!valid(head) || head.dimension.id !== storm.dimension.id)
                continue;
            const locked = attackTargets.get(head.id);
            if (valid(locked))
                reserved.add(locked.id);
            else
                refreshAttackCandidate(head, carrier.rotation.y, severed, reserved);
            const resolved = desiredMode(head, storm), seat = localToWorld(anchor.location, carrier.rotation, seatForMode(seats[index], resolved.mode));
            let state = headStates.get(head.id);
            if (!state) {
                state = makeHeadState(head, seat, tick);
                headStates.set(head.id, state);
            }
            state.entity = head;
            state.stormId = storm.id;
            state.lastSeen = tick;
            carryPosition(state, carrier.delta);
            const position = updatePosition(state, seat, side), desired = resolved.target?.point ? aimTarget(position, resolved.target.point, carrier.rotation.y, severed) : idleTarget(state, carrier.rotation.y, severed, tick), rotation = updateRotation(state, resolved.mode, desired, resolved.target?.fast ?? false);
            try {
                head.teleport(position, { dimension: storm.dimension, checkForBlocks: false, keepVelocity: false, rotation });
            }
            catch (error) {
                reportCaughtError("storm_head/headController", "head.teleport(position,{dimension:storm.dimension,checkForBlocks:false,keepVelocity:false,rotation}) at source line 85", error);
            }
        }
    }
};
try {
    world.afterEvents.entitySpawn.subscribe(({ entity }) => { if (entity.typeId !== "minecraft:ender_dragon")
        return; try {
        if (entity.getComponent("minecraft:skin_id")?.value === 10)
            entity.nameTag = "Wither Storm Head";
    }
    catch (error) {
        reportCaughtError("storm_head/headController", "if(entity.getComponent(\"minecraft:skin_id\")?.value===10)entity.nameTag=\"Wither Storm Head\" at source line 90", error);
    } });
}
catch (error) {
    reportCaughtError("storm_head/headController", "world.afterEvents.entitySpawn.subscribe(({entity})=>{if(entity.typeId!==\"minecraft:ender_dragon\")return;try{if(entity.getComponent(\"minecraf at source line 90", error);
}

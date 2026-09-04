import { reportCaughtError } from "../core/diagnostics.js";
import { Player, system } from "@minecraft/server";
import { consumeClusterGroup, markClusterPulled, setClusterPullOwner, syncGluedChildren } from "../clusters/clusterData.js";
import { BEAM_CFG } from "./config.js";
import { clamp, clampMagnitude, closestRayT, dist, lerp, mag, mul, normalize, pointOnRay, sub, wrap180 } from "./math.js";
import { attackTargets, beamLocks, escapeCooldowns } from "./state.js";
import { canBeamTarget, collectBeamSources, isSurvival, makeBeamSource, targetPoint } from "./source.js";
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("storm_head/beamController", "return !!entity?.isValid at source line 11", error);
    return false;
} };
const setBool = (entity, id, value) => { try {
    entity.setProperty(id, value);
}
catch (error) {
    reportCaughtError("storm_head/beamController", "entity.setProperty(id as never,value) at source line 12", error);
} };
export const beamRadiusAt = (source, t) => {
    const d = clamp(t, 0, source.maxDistance);
    return source.maxDistance <= 0 ? source.radius : source.radius + (source.endRadius - source.radius) * (d / source.maxDistance);
};
const insideBeam = (source, entity, radiusScale = 1) => {
    const point = targetPoint(entity), delta = sub(point, source.origin), t = closestRayT(point, source.origin, source.direction);
    if (t < 0 || t > source.maxDistance)
        return { inside: false, t };
    const nearest = pointOnRay(source.origin, source.direction, t), radius = beamRadiusAt(source, t) * radiusScale;
    return { inside: dist(point, nearest) <= radius, t };
};
export const getBeamHits = (source) => {
    let entities = [];
    try {
        entities = source.entity.dimension.getEntities({ location: source.origin, maxDistance: source.maxDistance, excludeTypes: ["misc:raycast"] });
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "entities=source.entity.dimension.getEntities({location:source.origin,maxDistance:source.maxDistance,excludeTypes:[\"misc:raycast\"]}) at source line 26", error);
        return [];
    }
    const hits = [];
    for (const entity of entities) {
        if (!canBeamTarget(source.entity, entity))
            continue;
        const hit = insideBeam(source, entity);
        if (hit.inside)
            hits.push({ entity, t: hit.t });
    }
    hits.sort((a, b) => a.t - b.t);
    return hits;
};
const setLockMetadata = (entity, source, locked) => {
    try {
        if (locked) {
            if (!entity.hasTag("decayed:tractor_locked"))
                entity.addTag("decayed:tractor_locked");
            if (!entity.hasTag("absorbed"))
                entity.addTag("absorbed");
            entity.setDynamicProperty("decayed:tractor_lock_source", source.id);
            entity.setDynamicProperty("headAbsorbId", source.id);
        }
        else {
            if (entity.hasTag("decayed:tractor_locked"))
                entity.removeTag("decayed:tractor_locked");
            if (entity.hasTag("absorbed"))
                entity.removeTag("absorbed");
            entity.setDynamicProperty("decayed:tractor_lock_source", undefined);
            entity.setDynamicProperty("headAbsorbId", undefined);
        }
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "if(locked){if(!entity.hasTag(\"decayed:tractor_locked\"))entity.addTag(\"decayed:tractor_locked\");if(!entity.hasTag(\"absorbed\"))entity.addTag(\" at source line 36", error);
    }
    if (entity instanceof Player) {
        setBool(entity, "decayed:is_on_beam", locked);
        setBool(entity, "decayed:is_beamed", locked);
    }
};
const releaseLock = (id, cooldown = 0) => {
    const state = beamLocks.get(id);
    if (!state)
        return;
    beamLocks.delete(id);
    setLockMetadata(state.entity, state.source, false);
    if (state.entity instanceof Player)
        try {
            state.entity.runCommand("camerashake stop @s");
        }
        catch (error) {
            reportCaughtError("storm_head/beamController", "state.entity.runCommand(\"camerashake stop @s\") at source line 42", error);
        }
    if (valid(state.entity) && state.entity.typeId === "decayed:cluster")
        try {
            setClusterPullOwner(state.entity, "vortex", undefined);
        }
        catch (error) {
            reportCaughtError("storm_head/beamController", "setClusterPullOwner(state.entity,\"vortex\",undefined) at source line 43", error);
        }
    if (cooldown > 0)
        escapeCooldowns.set(id, system.currentTick + cooldown);
};
export const releaseBeamLock = (entity, cooldown = true) => releaseLock(entity.id, cooldown ? BEAM_CFG.escapeCooldownTicks : 0);
export const releaseBeamLocksForSource = (source) => { for (const [id, state] of beamLocks)
    if (state.source.id === source.id)
        releaseLock(id); };
export const isBeamLocked = (entity) => beamLocks.has(entity.id);
export const isBeamEscapeCooling = (entity) => (escapeCooldowns.get(entity.id) ?? 0) > system.currentTick;
export const captureBeamLock = (entity, source, origin, direction, endPoint) => {
    if (!valid(entity) || !valid(source) || !canBeamTarget(source, entity) || isBeamEscapeCooling(entity))
        return false;
    const sourceData = makeBeamSource(source);
    if (!sourceData)
        return false;
    const existing = beamLocks.get(entity.id);
    if (existing && valid(existing.source)) {
        existing.lastHitTick = system.currentTick;
        return existing.source.id === source.id;
    }
    if (existing)
        releaseLock(entity.id);
    const o = origin ?? sourceData.origin, d = normalize(direction ?? sourceData.direction), point = endPoint ?? targetPoint(entity), t = clamp(closestRayT(point, o, d), 0, sourceData.maxDistance), location = { ...entity.location };
    const state = { entity, source, beamT: t, capturedTick: system.currentTick, lastHitTick: system.currentTick, lastLocation: location, lastSource: { ...o }, manualTicks: 0, lastFeedbackTick: 0 };
    beamLocks.set(entity.id, state);
    setLockMetadata(entity, source, true);
    if (entity.typeId === "decayed:cluster")
        try {
            setClusterPullOwner(entity, "beam", source.id);
        }
        catch (error) {
            reportCaughtError("storm_head/beamController", "setClusterPullOwner(entity,\"beam\",source.id) at source line 61", error);
        }
    return true;
};
const playerOverride = (player) => {
    try {
        const move = player.inputInfo.getMovementVector();
        if (Math.hypot(move.x, move.y) >= BEAM_CFG.manualEscapeInput)
            return true;
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "const move=player.inputInfo.getMovementVector();if(Math.hypot(move.x,move.y)>=BEAM_CFG.manualEscapeInput)return true at source line 66", error);
    }
    try {
        return player.isJumping;
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "return player.isJumping at source line 67", error);
        return false;
    }
};
const feedbackPlayer = (player, state) => {
    if (system.currentTick - state.lastFeedbackTick < BEAM_CFG.playerFeedbackInterval)
        return;
    state.lastFeedbackTick = system.currentTick;
    const progress = clamp(state.manualTicks / Math.max(1, BEAM_CFG.manualEscapeTicks), 0, 1);
    try {
        player.onScreenDisplay.setActionBar(BEAM_CFG.playerFeedbackText);
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "player.onScreenDisplay.setActionBar(BEAM_CFG.playerFeedbackText) at source line 73", error);
    }
    try {
        player.runCommand(`camerashake add @s ${(0.025 + progress * 0.085).toFixed(3)} 2.45 positional`);
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "player.runCommand(`camerashake add @s ${(0.025+progress*0.085).toFixed(3)} 2.45 positional`) at source line 74", error);
    }
};
const sourceFollow = (sourceDelta) => clampMagnitude(mul(sourceDelta, BEAM_CFG.sourceFollowPlayer), BEAM_CFG.sourceFollowMaxImpulse);
const applyPlayerPull = (player, state, target, sourceDelta) => {
    if (!isSurvival(player))
        return false;
    const manual = playerOverride(player);
    state.manualTicks = manual ? state.manualTicks + 1 : Math.max(0, state.manualTicks - 1);
    feedbackPlayer(player, state);
    if (state.manualTicks >= BEAM_CFG.manualEscapeTicks)
        return false;
    let velocity = { x: 0, y: 0, z: 0 };
    try {
        velocity = player.getVelocity();
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "velocity=player.getVelocity() at source line 83", error);
    }
    const error = sub(target, player.location), follow = sourceFollow(sourceDelta), limit = BEAM_CFG.playerMaxImpulse * (manual ? BEAM_CFG.playerManualPullScale : 1);
    const impulse = clampMagnitude({ x: error.x * BEAM_CFG.playerSpring - velocity.x * BEAM_CFG.playerDamping + follow.x, y: error.y * BEAM_CFG.playerSpring - velocity.y * BEAM_CFG.playerDamping + follow.y, z: error.z * BEAM_CFG.playerSpring - velocity.z * BEAM_CFG.playerDamping + follow.z }, limit);
    try {
        player.applyImpulse(impulse);
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "player.applyImpulse(impulse) at source line 86", error);
    }
    return true;
};
const applyEntityPull = (entity, target) => {
    let velocity = { x: 0, y: 0, z: 0 };
    try {
        velocity = entity.getVelocity();
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "velocity=entity.getVelocity() at source line 90", error);
    }
    const error = sub(target, entity.location), length = mag(error);
    if (length < 0.001)
        return;
    const direction = mul(error, 1 / length), speed = length <= BEAM_CFG.entityNearDistance ? BEAM_CFG.entityNearSpeed : BEAM_CFG.entitySpeed;
    const desired = mul(direction, speed), impulse = clampMagnitude({ x: desired.x - velocity.x * BEAM_CFG.entityVelocityDamping, y: desired.y - velocity.y * BEAM_CFG.entityVelocityDamping, z: desired.z - velocity.z * BEAM_CFG.entityVelocityDamping }, BEAM_CFG.entityMaxImpulse);
    try {
        entity.applyImpulse(impulse);
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "entity.applyImpulse(impulse) at source line 94", error);
    }
};
const applyClusterPull = (cluster, state, source) => {
    const current = cluster.location, distance = dist(current, source.origin);
    if (distance <= BEAM_CFG.clusterAbsorbDistance) {
        consumeClusterGroup(cluster);
        return false;
    }
    const near = 1 - clamp(distance / BEAM_CFG.clusterNearDistance, 0, 1), shrink = lerp(BEAM_CFG.clusterBeamShrinkFar, BEAM_CFG.clusterBeamShrinkNear, near);
    state.beamT = Math.max(BEAM_CFG.clusterAbsorbDistance, state.beamT - shrink);
    const target = pointOnRay(source.origin, source.direction, state.beamT), error = sub(target, current);
    let velocity = { x: 0, y: 0, z: 0 };
    try {
        velocity = cluster.getVelocity();
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "velocity=cluster.getVelocity() at source line 103", error);
    }
    const impulse = clampMagnitude({ x: error.x * BEAM_CFG.clusterSpring - velocity.x * BEAM_CFG.clusterDamping, y: error.y * BEAM_CFG.clusterSpring - velocity.y * BEAM_CFG.clusterDamping, z: error.z * BEAM_CFG.clusterSpring - velocity.z * BEAM_CFG.clusterDamping }, BEAM_CFG.clusterMaxImpulse);
    try {
        cluster.clearVelocity();
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "cluster.clearVelocity() at source line 106", error);
    }
    try {
        cluster.applyImpulse(impulse);
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "cluster.applyImpulse(impulse) at source line 107", error);
    }
    try {
        setClusterPullOwner(cluster, "beam", source.entity.id);
        markClusterPulled(cluster);
        syncGluedChildren(cluster);
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "setClusterPullOwner(cluster,\"beam\",source.entity.id);markClusterPulled(cluster);syncGluedChildren(cluster) at source line 108", error);
    }
    return true;
};
const rotateCommanded = (source, target) => {
    if (source.typeId !== "decayed:commanded_wither" || target.typeId === "decayed:cluster" || dist(source.location, target.location) >= BEAM_CFG.commandedRotateDistance)
        return;
    try {
        const rotation = source.getRotation(), delta = sub(target.location, source.location), targetYaw = Math.atan2(-delta.x, delta.z) * 180 / Math.PI;
        source.setRotation({ x: 45, y: rotation.y + wrap180(targetYaw - rotation.y) * BEAM_CFG.commandedRotateAlpha });
    }
    catch (error) {
        reportCaughtError("storm_head/beamController", "const rotation=source.getRotation(),delta=sub(target.location,source.location),targetYaw=Math.atan2(-delta.x,delta.z)*180/Math.PI;source.set at source line 114", error);
    }
};
const updateAttackTarget = (state) => {
    if (!valid(state.source) || !valid(state.entity))
        return;
    const current = attackTargets.get(state.source.id);
    if (!valid(current) || dist(state.entity.location, state.source.location) < dist(current.location, state.source.location))
        attackTargets.set(state.source.id, state.entity);
};
const refreshHits = (sources) => {
    for (const source of sources) {
        for (const hit of getBeamHits(source)) {
            const lock = beamLocks.get(hit.entity.id);
            if (lock && lock.source.id !== source.entity.id && valid(lock.source))
                continue;
            if (!lock)
                captureBeamLock(hit.entity, source.entity, source.origin, source.direction, pointOnRay(source.origin, source.direction, hit.t));
            const state = beamLocks.get(hit.entity.id);
            if (state && state.source.id === source.entity.id) {
                state.lastHitTick = system.currentTick;
                if (state.entity.typeId !== "decayed:cluster")
                    state.beamT = hit.t;
            }
        }
    }
};
export const tickBeamController = () => {
    const sources = collectBeamSources(), byId = new Map(sources.map(source => [source.entity.id, source]));
    attackTargets.clear();
    refreshHits(sources);
    for (const [id, state] of [...beamLocks]) {
        const source = byId.get(state.source.id), entity = state.entity;
        if (!source || !valid(entity) || entity.dimension.id !== source.entity.dimension.id) {
            releaseLock(id);
            continue;
        }
        if (system.currentTick - state.lastHitTick > BEAM_CFG.lockGraceTicks) {
            const held = insideBeam(source, entity, BEAM_CFG.releaseRadiusScale);
            if (!held.inside) {
                releaseLock(id);
                continue;
            }
        }
        const current = entity.location;
        if (dist(current, state.lastLocation) > BEAM_CFG.teleportEscapeDistance) {
            releaseLock(id, BEAM_CFG.escapeCooldownTicks);
            continue;
        }
        const sourceDelta = sub(source.origin, state.lastSource);
        if (mag(sourceDelta) > BEAM_CFG.sourceTeleportReleaseDistance) {
            releaseLock(id);
            continue;
        }
        let alive = true;
        if (entity instanceof Player)
            alive = applyPlayerPull(entity, state, source.origin, sourceDelta);
        else if (entity.typeId === "decayed:cluster")
            alive = applyClusterPull(entity, state, source);
        else
            applyEntityPull(entity, source.origin);
        if (!alive) {
            if (valid(entity) && entity.typeId === "decayed:cluster")
                releaseLock(id, BEAM_CFG.clusterReleaseCooldownTicks);
            else
                releaseLock(id, BEAM_CFG.escapeCooldownTicks);
            continue;
        }
        rotateCommanded(source.entity, entity);
        updateAttackTarget(state);
        state.lastLocation = { ...current };
        state.lastSource = { ...source.origin };
    }
    for (const [id, until] of escapeCooldowns)
        if (system.currentTick >= until)
            escapeCooldowns.delete(id);
};
export const getBeamLockCount = () => beamLocks.size;
export const getClusterBeamLockCount = () => { let count = 0; for (const state of beamLocks.values())
    if (state.entity.typeId === "decayed:cluster")
        count++; return count; };

import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import { cache } from "./cache.js";
import { CLUSTER_ENTITY_TYPE, CLUSTER_TAGS, LIFECYCLE_CONFIG } from "./clusterConfig.js";
import { claimBlockForEntity } from "./displayEntity.js";
import { findClusterGroundContact, getStoredBlockType, restoreClusterGroup } from "./blockConversion.js";
import { isValidTerrainBlock, validEntity } from "./clusterUtils.js";
import { beginClusterFall, getClusterState, isClusterPullable, markClusterActivated, resolveClusterLeader, syncGluedChildren } from "./clusterData.js";
let started = false;
const hasTag = (entity, tag) => { try {
    return entity.hasTag(tag);
}
catch (error) {
    reportCaughtError("clusters/clusterSpawn", "return entity.hasTag(tag) at source line 13", error);
    return false;
} };
const targetBlock = (entity) => {
    try {
        const x = entity.getDynamicProperty("targetBlockX"), y = entity.getDynamicProperty("targetBlockY"), z = entity.getDynamicProperty("targetBlockZ");
        if (typeof x === "number" && typeof y === "number" && typeof z === "number") {
            const block = entity.dimension.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
            if (isValidTerrainBlock(block))
                return block;
        }
    }
    catch (error) {
        reportCaughtError("clusters/clusterSpawn", "const x=entity.getDynamicProperty(\"targetBlockX\"),y=entity.getDynamicProperty(\"targetBlockY\"),z=entity.getDynamicProperty(\"targetBlockZ\"); i at source line 22", error);
    }
    const location = entity.location, x = Math.floor(location.x), z = Math.floor(location.z), startY = Math.floor(location.y);
    for (let depth = 0; depth <= 10; depth++)
        try {
            const block = entity.dimension.getBlock({ x, y: startY - depth, z });
            if (isValidTerrainBlock(block))
                return block;
        }
        catch (error) {
            reportCaughtError("clusters/clusterSpawn", "const block=entity.dimension.getBlock({x,y:startY-depth,z}); if(isValidTerrainBlock(block))return block; at source line 27", error);
        }
    return undefined;
};
const claimExternalCluster = (entity) => {
    if (!validEntity(entity) || entity.typeId !== CLUSTER_ENTITY_TYPE || hasTag(entity, CLUSTER_TAGS.managed) || hasTag(entity, CLUSTER_TAGS.displayOnly))
        return;
    const block = targetBlock(entity);
    if (block && claimBlockForEntity(entity, block))
        return;
    if (getStoredBlockType(entity))
        return;
    try {
        entity.remove();
    }
    catch (error) {
        reportCaughtError("clusters/clusterSpawn", "entity.remove() at source line 36", error);
    }
};
const ready = (entity) => isClusterPullable(entity);
const stopped = (entity) => {
    let velocity = { x: 0, y: 0, z: 0 };
    try {
        velocity = entity.getVelocity();
    }
    catch (error) {
        reportCaughtError("clusters/clusterSpawn", "velocity=entity.getVelocity() at source line 42", error);
    }
    const limit = LIFECYCLE_CONFIG.stalledSpeed * LIFECYCLE_CONFIG.stalledSpeed;
    return velocity.x * velocity.x + velocity.y * velocity.y + velocity.z * velocity.z <= limit;
};
const fallCluster = (leader) => {
    const state = getClusterState(leader);
    if (!state)
        return;
    const contact = findClusterGroundContact(leader);
    if (contact) {
        if (restoreClusterGroup(leader, contact) > 0)
            return;
        try {
            leader.applyImpulse({ x: (Math.random() - 0.5) * 0.025, y: 0.08, z: (Math.random() - 0.5) * 0.025 });
        }
        catch (error) {
            reportCaughtError("clusters/clusterSpawn", "leader.applyImpulse({x:(Math.random()-0.5)*0.025,y:0.08,z:(Math.random()-0.5)*0.025}) at source line 53", error);
        }
        return;
    }
    let velocity = { x: 0, y: 0, z: 0 };
    try {
        velocity = leader.getVelocity();
    }
    catch (error) {
        reportCaughtError("clusters/clusterSpawn", "velocity=leader.getVelocity() at source line 57", error);
    }
    state.fallSpeed = Math.min(LIFECYCLE_CONFIG.maxFallSpeed, Math.max(LIFECYCLE_CONFIG.fallSpeed, state.fallSpeed + LIFECYCLE_CONFIG.fallAcceleration));
    const desired = -state.fallSpeed;
    const impulse = {
        x: -velocity.x * 0.18,
        y: Math.max(-LIFECYCLE_CONFIG.fallAcceleration, Math.min(LIFECYCLE_CONFIG.fallAcceleration, desired - velocity.y * 0.72)),
        z: -velocity.z * 0.18
    };
    try {
        leader.applyImpulse(impulse);
    }
    catch (error) {
        reportCaughtError("clusters/clusterSpawn", "leader.applyImpulse(impulse) at source line 65", error);
    }
};
const tickLifecycle = () => {
    const tick = system.currentTick, processed = new Set();
    for (const cluster of cache.clusterEntities ?? []) {
        if (!validEntity(cluster) || hasTag(cluster, CLUSTER_TAGS.displayOnly))
            continue;
        const leader = resolveClusterLeader(cluster);
        if (!leader || processed.has(leader.id))
            continue;
        processed.add(leader.id);
        syncGluedChildren(leader);
        const state = getClusterState(leader);
        if (!state)
            continue;
        if (!state.activated && tick >= state.activationTick)
            markClusterActivated(leader);
        if (!ready(leader) || !state.activated || !getStoredBlockType(leader))
            continue;
        if (!state.falling && (tick - state.lastPullTick >= LIFECYCLE_CONFIG.inactiveTicks || (tick - state.lastPullTick >= LIFECYCLE_CONFIG.tickInterval && stopped(leader))))
            beginClusterFall(leader);
        if (state.falling)
            fallCluster(leader);
    }
};
export const startClusterLifecycle = () => {
    if (started)
        return;
    started = true;
    world.afterEvents.entitySpawn.subscribe(({ entity }) => {
        if (entity?.typeId === CLUSTER_ENTITY_TYPE)
            system.run(() => claimExternalCluster(entity));
    });
    scheduleInterval("clusters/clusterSpawn", "visual", tickLifecycle, LIFECYCLE_CONFIG.tickInterval);
};

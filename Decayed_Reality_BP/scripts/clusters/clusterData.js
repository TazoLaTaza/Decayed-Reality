import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import { CLUSTER_DYNAMIC, CLUSTER_PROPERTIES, CLUSTER_TAGS, LIFECYCLE_CONFIG } from "./clusterConfig.js";
import { validEntity } from "./clusterUtils.js";
export const clusterHierarchy = new Map();
const clusterStates = new Map();
const groupChildren = new Map();
const consumedGroups = new Map();
const ZERO = { x: 0, y: 0, z: 0 };
const hasTag = (entity, tag) => { try {
    return entity.hasTag(tag);
}
catch (error) {
    reportCaughtError("clusters/clusterData", "return entity.hasTag(tag) at source line 38", error);
    return false;
} };
const setTag = (entity, tag, value) => {
    try {
        if (value && !entity.hasTag(tag))
            entity.addTag(tag);
        else if (!value && entity.hasTag(tag))
            entity.removeTag(tag);
    }
    catch (error) {
        reportCaughtError("clusters/clusterData", "if(value&&!entity.hasTag(tag))entity.addTag(tag); else if(!value&&entity.hasTag(tag))entity.removeTag(tag); at source line 42", error);
    }
};
const setDynamic = (entity, key, value) => { try {
    entity.setDynamicProperty(key, value);
}
catch (error) {
    reportCaughtError("clusters/clusterData", "entity.setDynamicProperty(key,value) at source line 43", error);
} };
export const isClusterPullable = (entity) => { try {
    return entity.getProperty(CLUSTER_PROPERTIES.pullable) === true;
}
catch (error) {
    reportCaughtError("clusters/clusterData", "return entity.getProperty(CLUSTER_PROPERTIES.pullable)===true at source line 46", error);
    return false;
} };
const setClusterPullable = (entity, value) => { try {
    entity.setProperty(CLUSTER_PROPERTIES.pullable, value);
}
catch (error) {
    reportCaughtError("clusters/clusterData", "entity.setProperty(CLUSTER_PROPERTIES.pullable,value) at source line 49", error);
} };
const clearRelationProperties = (entity) => {
    setDynamic(entity, CLUSTER_DYNAMIC.leaderId, undefined);
    setDynamic(entity, CLUSTER_DYNAMIC.offsetX, undefined);
    setDynamic(entity, CLUSTER_DYNAMIC.offsetY, undefined);
    setDynamic(entity, CLUSTER_DYNAMIC.offsetZ, undefined);
};
const persistRelation = (child, leaderId, offset) => {
    setDynamic(child, CLUSTER_DYNAMIC.leaderId, leaderId);
    setDynamic(child, CLUSTER_DYNAMIC.offsetX, offset.x);
    setDynamic(child, CLUSTER_DYNAMIC.offsetY, offset.y);
    setDynamic(child, CLUSTER_DYNAMIC.offsetZ, offset.z);
};
const applyPullOwner = (entity, owner) => {
    setDynamic(entity, CLUSTER_DYNAMIC.pullMode, owner?.mode);
    setDynamic(entity, CLUSTER_DYNAMIC.sourceId, owner?.sourceId);
    const beam = owner?.mode === "beam";
    setTag(entity, CLUSTER_TAGS.beamOwned, beam);
    setTag(entity, CLUSTER_TAGS.vortexOwned, !!owner && !beam);
    setTag(entity, "beam", beam);
};
const removeChildIndex = (childId, leaderId) => {
    const resolvedLeaderId = leaderId ?? clusterHierarchy.get(childId)?.leaderId;
    clusterHierarchy.delete(childId);
    if (!resolvedLeaderId)
        return;
    const children = groupChildren.get(resolvedLeaderId);
    children?.delete(childId);
    if (!children?.size)
        groupChildren.delete(resolvedLeaderId);
};
const indexChild = (record) => {
    clusterHierarchy.set(record.child.id, record);
    let children = groupChildren.get(record.leaderId);
    if (!children) {
        children = new Set();
        groupChildren.set(record.leaderId, children);
    }
    children.add(record.child.id);
};
const removeEntitySafe = (entity) => {
    if (!validEntity(entity))
        return false;
    try {
        entity.remove();
        return true;
    }
    catch (error) {
        reportCaughtError("clusters/clusterData", "entity.remove();return true at source line 92", error);
    }
    try {
        entity.triggerEvent("decayed:death");
        return true;
    }
    catch (error) {
        reportCaughtError("clusters/clusterData", "entity.triggerEvent(\"decayed:death\");return true at source line 93", error);
    }
    try {
        entity.runCommand("kill @s");
        return true;
    }
    catch (error) {
        reportCaughtError("clusters/clusterData", "entity.runCommand(\"kill @s\");return true at source line 94", error);
    }
    return false;
};
export const recoverGluedChild = (child) => {
    if (!validEntity(child))
        return undefined;
    let leaderId, x, y, z;
    try {
        leaderId = child.getDynamicProperty(CLUSTER_DYNAMIC.leaderId);
        x = child.getDynamicProperty(CLUSTER_DYNAMIC.offsetX);
        y = child.getDynamicProperty(CLUSTER_DYNAMIC.offsetY);
        z = child.getDynamicProperty(CLUSTER_DYNAMIC.offsetZ);
    }
    catch (error) {
        reportCaughtError("clusters/clusterData", "leaderId=child.getDynamicProperty(CLUSTER_DYNAMIC.leaderId); x=child.getDynamicProperty(CLUSTER_DYNAMIC.offsetX); y=child.getDynamicProperty at source line 107", error);
        return undefined;
    }
    if (typeof leaderId !== "string" || !leaderId || leaderId === child.id || typeof x !== "number" || typeof y !== "number" || typeof z !== "number" || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
        return undefined;
    let leader;
    try {
        leader = world.getEntity(leaderId);
    }
    catch (error) {
        reportCaughtError("clusters/clusterData", "leader=world.getEntity(leaderId) at source line 110", error);
    }
    if (!validEntity(leader) || leader.dimension.id !== child.dimension.id)
        return undefined;
    return registerGluedChild(leader, child, { x, y, z });
};
export const detachGluedChild = (child) => {
    const previous = clusterHierarchy.get(child.id);
    removeChildIndex(child.id, previous?.leaderId);
    if (!validEntity(child))
        return;
    clearRelationProperties(child);
    setTag(child, CLUSTER_TAGS.child, false);
    setTag(child, CLUSTER_TAGS.groupChild, false);
    setTag(child, CLUSTER_TAGS.leader, false);
    setTag(child, CLUSTER_TAGS.managed, true);
    primeClusterState(child);
};
export const resolveClusterLeader = (entity) => {
    if (!validEntity(entity))
        return undefined;
    const relation = clusterHierarchy.get(entity.id);
    if (relation && validEntity(relation.leader))
        return relation.leader;
    const isChild = !!relation || hasTag(entity, CLUSTER_TAGS.child) || hasTag(entity, CLUSTER_TAGS.groupChild);
    if (!isChild)
        return entity;
    const recovered = recoverGluedChild(entity);
    if (recovered)
        return recovered.leader;
    detachGluedChild(entity);
    return entity;
};
export const getClusterPullOwner = (entity) => {
    const leader = resolveClusterLeader(entity) ?? entity;
    let mode, sourceId;
    try {
        mode = leader.getDynamicProperty(CLUSTER_DYNAMIC.pullMode);
        sourceId = leader.getDynamicProperty(CLUSTER_DYNAMIC.sourceId);
    }
    catch (error) {
        reportCaughtError("clusters/clusterData", "mode=leader.getDynamicProperty(CLUSTER_DYNAMIC.pullMode);sourceId=leader.getDynamicProperty(CLUSTER_DYNAMIC.sourceId) at source line 145", error);
    }
    const resolvedMode = mode === "vortex" ? "vortex" : mode === "beam" || hasTag(leader, CLUSTER_TAGS.beamOwned) || hasTag(leader, "beam") ? "beam" : "vortex";
    return { mode: resolvedMode, sourceId: typeof sourceId === "string" && sourceId ? sourceId : undefined };
};
export const setClusterPullOwner = (entity, mode, sourceId) => {
    const leader = resolveClusterLeader(entity) ?? entity;
    const owner = { mode, sourceId };
    for (const member of getClusterMembers(leader))
        applyPullOwner(member.entity, owner);
};
export const primeClusterState = (entity, activationTick = system.currentTick) => {
    const leader = resolveClusterLeader(entity);
    if (!leader)
        return undefined;
    let state = clusterStates.get(leader.id);
    const tick = system.currentTick;
    if (!state) {
        const activated = isClusterPullable(leader);
        state = { leader, createdTick: tick, activationTick: Math.max(tick, activationTick), activated, lastPullTick: tick, falling: hasTag(leader, CLUSTER_TAGS.falling), fallSpeed: 0 };
        clusterStates.set(leader.id, state);
    }
    else {
        state.leader = leader;
        state.activationTick = Math.max(state.activationTick, activationTick);
    }
    setTag(leader, CLUSTER_TAGS.managed, true);
    return state;
};
export const getClusterState = (entity) => {
    const leader = resolveClusterLeader(entity);
    if (!leader)
        return undefined;
    return clusterStates.get(leader.id) ?? primeClusterState(leader);
};
export const getClusterMembers = (entity) => {
    const leader = resolveClusterLeader(entity);
    if (!leader)
        return [];
    const members = [{ entity: leader, offset: { ...ZERO } }];
    const childIds = groupChildren.get(leader.id);
    if (!childIds?.size)
        return members;
    for (const childId of [...childIds]) {
        const relation = clusterHierarchy.get(childId);
        if (!relation) {
            childIds.delete(childId);
            continue;
        }
        const child = relation.child;
        if (!validEntity(child)) {
            removeChildIndex(childId, leader.id);
            continue;
        }
        if (!validEntity(relation.leader) || relation.leader.id !== leader.id) {
            const recovered = recoverGluedChild(child);
            if (!recovered || recovered.leader.id !== leader.id)
                continue;
            members.push({ entity: child, offset: { ...recovered.offset } });
            continue;
        }
        members.push({ entity: child, offset: { ...relation.offset } });
    }
    if (!childIds.size)
        groupChildren.delete(leader.id);
    return members;
};
export const markClusterActivated = (entity) => {
    const state = getClusterState(entity);
    if (!state)
        return undefined;
    state.activated = true;
    state.lastPullTick = system.currentTick;
    for (const member of getClusterMembers(state.leader))
        setClusterPullable(member.entity, true);
    return state;
};
export const markClusterPulled = (entity) => {
    const state = getClusterState(entity);
    if (!state || !state.activated || !isClusterPullable(state.leader))
        return undefined;
    state.lastPullTick = system.currentTick;
    state.falling = false;
    state.fallSpeed = 0;
    for (const member of getClusterMembers(state.leader))
        setTag(member.entity, CLUSTER_TAGS.falling, false);
    return state;
};
export const beginClusterFall = (entity) => {
    const state = getClusterState(entity);
    if (!state)
        return undefined;
    state.falling = true;
    state.fallSpeed = 0;
    for (const member of getClusterMembers(state.leader))
        setTag(member.entity, CLUSTER_TAGS.falling, true);
    return state;
};
export const registerGluedChild = (leader, child, offset) => {
    if (!validEntity(leader) || !validEntity(child) || leader.id === child.id || leader.dimension.id !== child.dimension.id)
        return undefined;
    const root = resolveClusterLeader(leader);
    if (!root || root.id === child.id)
        return undefined;
    clusterStates.delete(child.id);
    removeChildIndex(child.id);
    const record = { child, leader: root, leaderId: root.id, offset: { x: offset.x, y: offset.y, z: offset.z }, lastSync: { ...child.location }, lastSyncTick: system.currentTick };
    indexChild(record);
    persistRelation(child, root.id, record.offset);
    setDynamic(root, CLUSTER_DYNAMIC.leaderId, root.id);
    setDynamic(root, CLUSTER_DYNAMIC.offsetX, 0);
    setDynamic(root, CLUSTER_DYNAMIC.offsetY, 0);
    setDynamic(root, CLUSTER_DYNAMIC.offsetZ, 0);
    setTag(root, CLUSTER_TAGS.managed, true);
    setTag(root, CLUSTER_TAGS.leader, true);
    setTag(child, CLUSTER_TAGS.managed, true);
    setTag(child, CLUSTER_TAGS.child, true);
    setTag(child, CLUSTER_TAGS.groupChild, true);
    setTag(child, CLUSTER_TAGS.leader, false);
    if (isClusterPullable(root))
        setClusterPullable(child, true);
    if (hasTag(root, CLUSTER_TAGS.falling))
        setTag(child, CLUSTER_TAGS.falling, true);
    applyPullOwner(child, getClusterPullOwner(root));
    primeClusterState(root);
    return record;
};
export const syncGluedChildren = (entity) => {
    const leader = resolveClusterLeader(entity);
    if (!leader)
        return 0;
    const location = leader.location, minDistanceSq = LIFECYCLE_CONFIG.childSyncDistance ** 2, tick = system.currentTick;
    let synced = 0;
    for (const member of getClusterMembers(leader)) {
        if (member.entity.id === leader.id)
            continue;
        const relation = clusterHierarchy.get(member.entity.id);
        if (!relation)
            continue;
        const target = { x: location.x + member.offset.x, y: location.y + member.offset.y, z: location.z + member.offset.z };
        const last = relation.lastSync, movedSq = last ? (target.x - last.x) ** 2 + (target.y - last.y) ** 2 + (target.z - last.z) ** 2 : Infinity;
        if (movedSq < minDistanceSq && tick - (relation.lastSyncTick ?? 0) < LIFECYCLE_CONFIG.childSyncMaxTicks)
            continue;
        try {
            member.entity.teleport(target, { keepVelocity: false });
            member.entity.clearVelocity();
            relation.lastSync = target;
            relation.lastSyncTick = tick;
            synced++;
        }
        catch (error) {
            reportCaughtError("clusters/clusterData", "member.entity.teleport(target,{keepVelocity:false});member.entity.clearVelocity(); relation.lastSync=target;relation.lastSyncTick=tick;synce at source line 265", error);
        }
    }
    return synced;
};
export const forgetClusterGroup = (entity) => {
    const leader = resolveClusterLeader(entity);
    if (!leader)
        return;
    const members = getClusterMembers(leader);
    for (const member of members) {
        if (member.entity.id !== leader.id) {
            removeChildIndex(member.entity.id, leader.id);
            clearRelationProperties(member.entity);
            setTag(member.entity, CLUSTER_TAGS.child, false);
            setTag(member.entity, CLUSTER_TAGS.groupChild, false);
        }
        setTag(member.entity, CLUSTER_TAGS.leader, false);
        setTag(member.entity, CLUSTER_TAGS.falling, false);
        applyPullOwner(member.entity, undefined);
    }
    clearRelationProperties(leader);
    groupChildren.delete(leader.id);
    clusterStates.delete(leader.id);
};
export const consumeClusterGroup = (entity) => {
    const leader = resolveClusterLeader(entity);
    if (!leader || consumedGroups.has(leader.id))
        return 0;
    const members = getClusterMembers(leader).filter(member => validEntity(member.entity));
    if (!members.length)
        return 0;
    consumedGroups.set(leader.id, system.currentTick);
    forgetClusterGroup(leader);
    for (const member of members)
        removeEntitySafe(member.entity);
    return members.length;
};
export const cleanupClusterData = () => {
    for (const [childId, relation] of [...clusterHierarchy]) {
        if (!validEntity(relation.child)) {
            removeChildIndex(childId, relation.leaderId);
            continue;
        }
        if (!validEntity(relation.leader))
            detachGluedChild(relation.child);
    }
    for (const [leaderId, state] of clusterStates)
        if (!validEntity(state.leader)) {
            clusterStates.delete(leaderId);
            groupChildren.delete(leaderId);
        }
    const expiry = system.currentTick - Math.max(20, LIFECYCLE_CONFIG.cleanupInterval * 4);
    for (const [leaderId, tick] of consumedGroups)
        if (tick <= expiry)
            consumedGroups.delete(leaderId);
};
let cleanupStarted = false;
export const startClusterDataCleanup = () => {
    if (cleanupStarted)
        return;
    cleanupStarted = true;
    scheduleInterval("clusters/clusterData", "visual", cleanupClusterData, LIFECYCLE_CONFIG.cleanupInterval);
};

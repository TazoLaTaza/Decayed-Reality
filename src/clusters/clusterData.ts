import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isGrassTerrain } from "./variantSelection.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { CLUSTER_WATCHDOG_LIMITS_ENABLED, clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import {clearModelHand} from "./modelEquipment.js";
import type { Entity, Vector3 } from "@minecraft/server";
import { CLUSTER_DYNAMIC, CLUSTER_PROPERTIES, CLUSTER_TAGS, LIFECYCLE_CONFIG, TERRAIN_CLUSTER_CONFIG } from "./clusterConfig.js";
import { validEntity } from "./clusterUtils.js";
import { terrainClusterVisual } from "../systems/constructionBlocks.js";

export type ClusterPullMode = "vortex" | "beam";
export type ClusterPullOwner = { mode: ClusterPullMode; sourceId?: string };

export type GluedClusterRecord = {
  child: Entity;
  leader: Entity;
  leaderId: string;
  offset: Vector3;
  lastSync?: Vector3;
  lastSyncTick?: number;
};

export type ClusterState = {
  leader: Entity;
  createdTick: number;
  activationTick: number;
  activated: boolean;
  lastPullTick: number;
  falling: boolean;
  fallSpeed: number;
};

export type ClusterMember = { entity: Entity; offset: Vector3 };

export const clusterHierarchy = new Map<string, GluedClusterRecord>();
export const pendingExternalClaims = new Map<string, Entity>();

const clusterStates = new Map<string, ClusterState>();
const groupChildren = new Map<string, Set<string>>();
const consumedGroups = new Map<string, number>();
const pullOwners = new WeakMap<Entity, { tick: number; owner: ClusterPullOwner }>();
const ZERO: Vector3 = { x: 0, y: 0, z: 0 };
let terrainSpawnTick = -1,
  terrainSpawns = 0;

/** Enforces one shared terrain-cluster spawn budget across body and beam producers. */
export const claimTerrainClusterSpawnBudget = (): boolean => {
  if (terrainSpawnTick !== system.currentTick) {
    terrainSpawnTick = system.currentTick;
    terrainSpawns = 0;
  }
  if (CLUSTER_WATCHDOG_LIMITS_ENABLED && terrainSpawns >= TERRAIN_CLUSTER_CONFIG.spawnBudgetPerTick)
    return false;
  terrainSpawns++;
  return true;
};

const hasTag = (entity: Entity, tag: string): boolean => {
  if (!validEntity(entity)) return false;
  try {
    return entity.hasTag(tag);
  } catch (error) {
    reportCaughtError("clusters/clusterData", "return entity.hasTag(tag) at source line 38", error);
    return false;
  }
};
const setTag = (entity: Entity, tag: string, value: boolean): void => {
  try {
    if (value && !entity.hasTag(tag) && !entity.addTag(tag)) return;
    else if (!value && entity.hasTag(tag)) entity.removeTag(tag);
    if (value && tag === CLUSTER_TAGS.managed) pendingExternalClaims.delete(entity.id);
  } catch (error) {
    reportCaughtError(
      "clusters/clusterData",
      "if(value&&!entity.hasTag(tag))entity.addTag(tag); else if(!value&&entity.hasTag(tag))entity.removeTag(tag); at source line 42",
      error,
    );
  }
};
export const markClusterManaged = (entity: Entity): void => setTag(entity, CLUSTER_TAGS.managed, true);
const setDynamic = (
  entity: Entity,
  key: string,
  value: boolean | number | string | Vector3 | undefined,
): void => {
  if (key === CLUSTER_DYNAMIC.pullMode || key === CLUSTER_DYNAMIC.sourceId) pullOwners.delete(entity);
  try {
    (countRuntimeOperation("dynamicWrites"), entity.setDynamicProperty(key, value));
  } catch (error) {
    reportCaughtError(
      "clusters/clusterData",
      "entity.setDynamicProperty(key,value) at source line 43",
      error,
    );
  }
};

/** Returns the client-synchronized pull activation property. */
export const isClusterPullable = (entity: Entity): boolean => {
  if (!validEntity(entity)) return false;
  try {
    return entity.getProperty(CLUSTER_PROPERTIES.pullable) === true;
  } catch (error) {
    reportCaughtError(
      "clusters/clusterData",
      "return entity.getProperty(CLUSTER_PROPERTIES.pullable)===true at source line 46",
      error,
    );
    return false;
  }
};

/** Updates the pull activation property without creating a legacy tag. */
const setClusterPullable = (entity: Entity, value: boolean): void => {
  try {
    (countRuntimeOperation("propertyWrites"), entity.setProperty(CLUSTER_PROPERTIES.pullable, value));
  } catch (error) {
    reportCaughtError(
      "clusters/clusterData",
      "entity.setProperty(CLUSTER_PROPERTIES.pullable,value) at source line 49",
      error,
    );
  }
};

const clearRelationProperties = (entity: Entity): void => {
  setDynamic(entity, CLUSTER_DYNAMIC.leaderId, undefined);
  setDynamic(entity, CLUSTER_DYNAMIC.offsetX, undefined);
  setDynamic(entity, CLUSTER_DYNAMIC.offsetY, undefined);
  setDynamic(entity, CLUSTER_DYNAMIC.offsetZ, undefined);
};

const persistRelation = (child: Entity, leaderId: string, offset: Vector3): void => {
  setDynamic(child, CLUSTER_DYNAMIC.leaderId, leaderId);
  setDynamic(child, CLUSTER_DYNAMIC.offsetX, offset.x);
  setDynamic(child, CLUSTER_DYNAMIC.offsetY, offset.y);
  setDynamic(child, CLUSTER_DYNAMIC.offsetZ, offset.z);
};

const applyPullOwner = (entity: Entity, owner: ClusterPullOwner | undefined): void => {
  setDynamic(entity, CLUSTER_DYNAMIC.pullMode, owner?.mode);
  setDynamic(entity, CLUSTER_DYNAMIC.sourceId, owner?.sourceId);
  const beam = owner?.mode === "beam";
  setTag(entity, CLUSTER_TAGS.beamOwned, beam);
  setTag(entity, CLUSTER_TAGS.vortexOwned, !!owner && !beam);
  setTag(entity, "beam", beam);
};

const removeChildIndex = (childId: string, leaderId?: string): void => {
  const resolvedLeaderId = leaderId ?? clusterHierarchy.get(childId)?.leaderId;
  clusterHierarchy.delete(childId);
  if (!resolvedLeaderId) return;
  const children = groupChildren.get(resolvedLeaderId);
  children?.delete(childId);
  if (!children?.size) groupChildren.delete(resolvedLeaderId);
};

const indexChild = (record: GluedClusterRecord): void => {
  clusterHierarchy.set(record.child.id, record);
  let children = groupChildren.get(record.leaderId);
  if (!children) {
    children = new Set<string>();
    groupChildren.set(record.leaderId, children);
  }
  children.add(record.child.id);
};

const removeEntitySafe = (entity: Entity): boolean => {
  if (!validEntity(entity)) return false;
  try {
    entity.remove();
    return true;
  } catch (error) {
    reportCaughtError("clusters/clusterData", "entity.remove();return true at source line 92", error);
  }
  try {
    entity.triggerEvent("decayed:death");
    return true;
  } catch (error) {
    reportCaughtError(
      "clusters/clusterData",
      'entity.triggerEvent("decayed:death");return true at source line 93',
      error,
    );
  }
  try {
    entity.runCommand("kill @s");
    return true;
  } catch (error) {
    reportCaughtError(
      "clusters/clusterData",
      'entity.runCommand("kill @s");return true at source line 94',
      error,
    );
  }
  return false;
};

/** Restores a persisted child-to-leader relationship after a script reload. */
export const recoverGluedChild = (child: Entity): GluedClusterRecord | undefined => {
  if (!validEntity(child)) return undefined;
  let leaderId: unknown, x: unknown, y: unknown, z: unknown;
  try {
    leaderId = (countRuntimeOperation("dynamicReads"), child.getDynamicProperty(CLUSTER_DYNAMIC.leaderId));
    x = (countRuntimeOperation("dynamicReads"), child.getDynamicProperty(CLUSTER_DYNAMIC.offsetX));
    y = (countRuntimeOperation("dynamicReads"), child.getDynamicProperty(CLUSTER_DYNAMIC.offsetY));
    z = (countRuntimeOperation("dynamicReads"), child.getDynamicProperty(CLUSTER_DYNAMIC.offsetZ));
  } catch (error) {
    reportCaughtError(
      "clusters/clusterData",
      "leaderId=child.getDynamicProperty(CLUSTER_DYNAMIC.leaderId); x=child.getDynamicProperty(CLUSTER_DYNAMIC.offsetX); y=child.getDynamicProperty at source line 107",
      error,
    );
    return undefined;
  }
  if (
    typeof leaderId !== "string" ||
    !leaderId ||
    leaderId === child.id ||
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof z !== "number" ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z)
  )
    return undefined;
  let leader: Entity | undefined;
  try {
    leader = world.getEntity(leaderId);
  } catch (error) {
    reportCaughtError("clusters/clusterData", "leader=world.getEntity(leaderId) at source line 110", error);
  }
  if (!validEntity(leader) || leader.dimension.id !== child.dimension.id) return undefined;
  return registerGluedChild(leader, child, { x, y, z });
};

/** Detaches an invalid glued child and promotes it to a normal managed cluster. */
export const detachGluedChild = (child: Entity): void => {
  const previous = clusterHierarchy.get(child.id);
  removeChildIndex(child.id, previous?.leaderId);
  if (!validEntity(child)) return;
  clearRelationProperties(child);
  setTag(child, CLUSTER_TAGS.child, false);
  setTag(child, CLUSTER_TAGS.groupChild, false);
  setTag(child, CLUSTER_TAGS.leader, false);
  setTag(child, CLUSTER_TAGS.managed, true);
  primeClusterState(child);
};

/** Resolves any glued child to the single leader that owns physics for its group. */
export const resolveClusterLeader = (entity: Entity): Entity | undefined => {
  if (!validEntity(entity)) return undefined;
  const relation = clusterHierarchy.get(entity.id);
  if (relation && validEntity(relation.leader)) return relation.leader;
  const isChild = !!relation || hasTag(entity, CLUSTER_TAGS.child) || hasTag(entity, CLUSTER_TAGS.groupChild);
  if (!isChild) return entity;
  const recovered = recoverGluedChild(entity);
  if (recovered) return recovered.leader;
  detachGluedChild(entity);
  return entity;
};

/** Returns the persistent pull owner; legacy beam-tagged clusters are treated as beam-owned. */
export const getClusterPullOwner = (entity: Entity): ClusterPullOwner => {
  const leader = resolveClusterLeader(entity);
  if (!leader) return { mode: "vortex" };
  const cached = pullOwners.get(leader);
  if (cached && system.currentTick - cached.tick < 20) return cached.owner;
  let mode: unknown, sourceId: unknown;
  try {
    mode = (countRuntimeOperation("dynamicReads"), leader.getDynamicProperty(CLUSTER_DYNAMIC.pullMode));
    sourceId = (countRuntimeOperation("dynamicReads"), leader.getDynamicProperty(CLUSTER_DYNAMIC.sourceId));
  } catch (error) {
    reportCaughtError(
      "clusters/clusterData",
      "mode=leader.getDynamicProperty(CLUSTER_DYNAMIC.pullMode);sourceId=leader.getDynamicProperty(CLUSTER_DYNAMIC.sourceId) at source line 145",
      error,
    );
  }
  const resolvedMode: ClusterPullMode =
    mode === "vortex"
      ? "vortex"
      : mode === "beam" || hasTag(leader, CLUSTER_TAGS.beamOwned) || hasTag(leader, "beam")
        ? "beam"
        : "vortex";
  const owner = {
    mode: resolvedMode,
    sourceId: typeof sourceId === "string" && sourceId ? sourceId : undefined,
  };
  pullOwners.set(leader, { tick: system.currentTick, owner });
  return owner;
};

/** Assigns one exclusive pull owner to a cluster group and persists it on every member. */
export const setClusterPullOwner = (entity: Entity, mode: ClusterPullMode, sourceId?: string): void => {
  const leader = resolveClusterLeader(entity) ?? entity;
  const owner: ClusterPullOwner = { mode, sourceId };
  for (const member of getClusterMembers(leader)) applyPullOwner(member.entity, owner);
};

/** Creates or refreshes the runtime lifecycle state for a cluster leader. */
export const primeClusterState = (
  entity: Entity,
  activationTick = system.currentTick,
): ClusterState | undefined => {
  const leader = resolveClusterLeader(entity);
  if (!leader) return undefined;
  let state = clusterStates.get(leader.id);
  const tick = system.currentTick;
  if (!state) {
    if (hasTag(leader, CLUSTER_TAGS.terrain)) clearModelHand(leader);
    const activated = isClusterPullable(leader);
    state = {
      leader,
      createdTick: tick,
      activationTick: Math.max(tick, activationTick),
      activated,
      lastPullTick: tick,
      falling: hasTag(leader, CLUSTER_TAGS.falling),
      fallSpeed: 0,
    };
    clusterStates.set(leader.id, state);
  } else {
    state.leader = leader;
    state.activationTick = Math.max(state.activationTick, activationTick);
  }
  setTag(leader, CLUSTER_TAGS.managed, true);
  return state;
};

/** Returns lifecycle state for the resolved leader. */
export const getClusterState = (entity: Entity): ClusterState | undefined => {
  const leader = resolveClusterLeader(entity);
  if (!leader) return undefined;
  return clusterStates.get(leader.id) ?? primeClusterState(leader);
};

/** Returns the rigid member list and stored offsets for a glued group. */
export const getClusterMembers = (entity: Entity): ClusterMember[] => {
  const leader = resolveClusterLeader(entity);
  if (!leader) return [];
  const members: ClusterMember[] = [{ entity: leader, offset: { ...ZERO } }];
  const childIds = groupChildren.get(leader.id);
  if (!childIds?.size) return members;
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
      if (!recovered || recovered.leader.id !== leader.id) continue;
      members.push({ entity: child, offset: { ...recovered.offset } });
      continue;
    }
    members.push({ entity: child, offset: { ...relation.offset } });
  }
  if (!childIds.size) groupChildren.delete(leader.id);
  return members;
};

/** Marks one rigid leader as the visual/mechanical terrain-cluster subtype. */
export const markTerrainCluster= (
  entity: Entity,
  variant: number,
  sourceType: string,
  flatVariant = 2,
  allowGrass = false,
): Entity | undefined => {
  if (variant !== 14 && isGrassTerrain(sourceType) && !allowGrass) return undefined;
  const leader = resolveClusterLeader(entity);
  if (!leader) return undefined;
  const visualVariant =
      variant === 14 ? 14 : Math.max(0, Math.min(TERRAIN_CLUSTER_CONFIG.variants - 1, Math.floor(variant))),
    visual = terrainClusterVisual(sourceType);
  setTag(leader, CLUSTER_TAGS.terrain, true);
  for (let index = 0; index <= 14; index++)
    setTag(leader, `terrain_cluster_variant_${index}`, index === visualVariant);
  setDynamic(leader, CLUSTER_DYNAMIC.terrainVariant, visualVariant);
  try {
    (countRuntimeOperation("propertyWrites"), leader.setProperty(CLUSTER_PROPERTIES.terrain, true));
    clearModelHand(leader);
    (countRuntimeOperation("propertyWrites"),
      leader.setProperty(CLUSTER_PROPERTIES.terrainShape, visualVariant));
    (countRuntimeOperation("propertyWrites"),
      leader.setProperty(CLUSTER_PROPERTIES.flatVariant, Math.max(0, Math.min(13, Math.floor(flatVariant)))));
    (countRuntimeOperation("propertyWrites"),
      leader.setProperty(CLUSTER_PROPERTIES.terrainMaterial, visual.material));
    (countRuntimeOperation("propertyWrites"),
      leader.setProperty(CLUSTER_PROPERTIES.terrainGrass, visual.grass));
    (countRuntimeOperation("propertyWrites"),
      leader.setProperty(CLUSTER_PROPERTIES.terrainTransparent, visual.transparent));
    (countRuntimeOperation("propertyWrites"), leader.setProperty(CLUSTER_PROPERTIES.terrainAbsorbing, false));
  } catch (error) {
    reportCaughtError("clusters/clusterData", "sync terrain cluster visuals", error, { cooldownTicks: 100 });
  }
  return leader;
};

export const isTerrainCluster= (entity: Entity): boolean => {
  const leader = resolveClusterLeader(entity);
  return !!leader && hasTag(leader, CLUSTER_TAGS.terrain);
};

export const setTerrainClusterAbsorbing = (entity: Entity, value: boolean): void => {
  const leader = resolveClusterLeader(entity);
  if (!leader || !hasTag(leader, CLUSTER_TAGS.terrain)) return;
  try {
    (countRuntimeOperation("propertyWrites"), leader.setProperty(CLUSTER_PROPERTIES.terrainAbsorbing, value));
  } catch (error) {
    reportCaughtError("clusters/clusterData", "sync terrain absorbing state", error, { cooldownTicks: 100 });
  }
};

/** Marks a cluster as ready for storm pulling. */
export const markClusterActivated = (entity: Entity): ClusterState | undefined => {
  const state = getClusterState(entity);
  if (!state) return undefined;
  state.activated = true;
  state.lastPullTick = system.currentTick;
  for (const member of getClusterMembers(state.leader)) setClusterPullable(member.entity, true);
  return state;
};

/** Refreshes pull activity without bypassing the required pullable-property activation gate. */
export const markClusterPulled = (entity: Entity): ClusterState | undefined => {
  const state = getClusterState(entity);
  if (!state || !state.activated || !isClusterPullable(state.leader)) return undefined;
  state.lastPullTick = system.currentTick;
  state.falling = false;
  state.fallSpeed = 0;
  setTerrainClusterAbsorbing(state.leader, true);
  for (const member of getClusterMembers(state.leader)) setTag(member.entity, CLUSTER_TAGS.falling, false);
  return state;
};

/** Starts gravity fallback after a cluster has not been pulled recently. */
export const beginClusterFall = (entity: Entity): ClusterState | undefined => {
  const state = getClusterState(entity);
  if (!state) return undefined;
  state.falling = true;
  state.fallSpeed = 0;
  setTerrainClusterAbsorbing(state.leader, false);
  for (const member of getClusterMembers(state.leader)) setTag(member.entity, CLUSTER_TAGS.falling, true);
  return state;
};

/** Registers one child under a rigid leader and copies ownership/lifecycle metadata. */
export const registerGluedChild = (
  leader: Entity,
  child: Entity,
  offset: Vector3,
): GluedClusterRecord | undefined => {
  if (
    !validEntity(leader) ||
    !validEntity(child) ||
    leader.id === child.id ||
    leader.dimension.id !== child.dimension.id
  )
    return undefined;
  const root = resolveClusterLeader(leader);
  if (!root || root.id === child.id) return undefined;
  clusterStates.delete(child.id);
  removeChildIndex(child.id);
  const record: GluedClusterRecord = {
    child,
    leader: root,
    leaderId: root.id,
    offset: { x: offset.x, y: offset.y, z: offset.z },
    lastSync: { ...child.location },
    lastSyncTick: system.currentTick,
  };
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
  if (isClusterPullable(root)) setClusterPullable(child, true);
  if (hasTag(root, CLUSTER_TAGS.falling)) setTag(child, CLUSTER_TAGS.falling, true);
  applyPullOwner(child, getClusterPullOwner(root));
  primeClusterState(root);
  return record;
};

/** Teleports children to their rigid offsets only when correction is actually needed. */
export const syncGluedChildren = (entity: Entity): number => {
  const leader = resolveClusterLeader(entity);
  if (!leader) return 0;
  const location = leader.location,
    minDistanceSq = LIFECYCLE_CONFIG.childSyncDistance ** 2,
    tick = system.currentTick;
  let synced = 0;
  for (const member of getClusterMembers(leader)) {
    if (member.entity.id === leader.id) continue;
    const relation = clusterHierarchy.get(member.entity.id);
    if (!relation) continue;
    const target = {
      x: location.x + member.offset.x,
      y: location.y + member.offset.y,
      z: location.z + member.offset.z,
    };
    const last = relation.lastSync,
      movedSq = last
        ? (target.x - last.x) ** 2 + (target.y - last.y) ** 2 + (target.z - last.z) ** 2
        : Infinity;
    if (movedSq < minDistanceSq && tick - (relation.lastSyncTick ?? 0) < LIFECYCLE_CONFIG.childSyncMaxTicks)
      continue;
    try {
      member.entity.teleport(target, { keepVelocity: false });
      member.entity.clearVelocity();
      relation.lastSync = target;
      relation.lastSyncTick = tick;
      synced++;
    } catch (error) {
      reportCaughtError(
        "clusters/clusterData",
        "member.entity.teleport(target,{keepVelocity:false});member.entity.clearVelocity(); relation.lastSync=target;relation.lastSyncTick=tick;synce at source line 265",
        error,
      );
    }
  }
  return synced;
};

/** Removes hierarchy metadata without deleting the entities. */
export const forgetClusterGroup = (entity: Entity): void => {
  const leader = resolveClusterLeader(entity);
  if (!leader) return;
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

/** Atomically consumes a full glued group so no orphaned children remain. */
export const consumeClusterGroup = (entity: Entity): number => {
  if (consumedGroups.has(entity.id)) return 0;
  const leader = resolveClusterLeader(entity);
  if (!leader || consumedGroups.has(leader.id)) return 0;
  const members = getClusterMembers(leader).filter((member) => validEntity(member.entity));
  if (!members.length) return 0;
  for (const member of members) consumedGroups.set(member.entity.id, system.currentTick);
  forgetClusterGroup(leader);
  let removed = 0;
  for (const member of members) {
    const represented = Math.max(
      1,
      Math.min(65, Math.floor(Number(member.entity.getDynamicProperty("decayed:cluster_blocks")) || 1)),
    );
    if (removeEntitySafe(member.entity)) removed += represented;
    else consumedGroups.delete(member.entity.id);
  }
  return removed;
};

/** Prunes invalid hierarchy, lifecycle and consumption records. */
export const cleanupClusterData = (): void => {
  for (const [childId, relation] of [...clusterHierarchy]) {
    if (!validEntity(relation.child)) {
      removeChildIndex(childId, relation.leaderId);
      continue;
    }
    if (!validEntity(relation.leader)) detachGluedChild(relation.child);
  }
  for (const [leaderId, state] of clusterStates)
    if (!validEntity(state.leader)) {
      clusterStates.delete(leaderId);
      groupChildren.delete(leaderId);
    }
  const expiry = system.currentTick - Math.max(20, LIFECYCLE_CONFIG.cleanupInterval * 4);
  for (const [leaderId, tick] of consumedGroups) if (tick <= expiry) consumedGroups.delete(leaderId);
};

let cleanupStarted = false;
/** Starts periodic hierarchy cleanup once. */
export const startClusterDataCleanup = (): void => {
  if (cleanupStarted) return;
  cleanupStarted = true;
  scheduleInterval(
    "clusters/clusterData",
    "cluster",
    cleanupClusterData,
    LIFECYCLE_CONFIG.cleanupInterval,
    40,
  );
};

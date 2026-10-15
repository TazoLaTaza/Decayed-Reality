import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { feedAbsorbedEntity } from "../storm_head/absorption.js";
import { isCatalystState } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { CLUSTER_WATCHDOG_LIMITS_ENABLED, clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache.js";
import { headBindings } from "../storm_head/state.js";
import { clusterPhaseProgress } from "./phaseProgress.js";
import { beamLocks } from "../storm_head/state.js";
import {
  CLUSTER_DYNAMIC,
  CLUSTER_ENTITY_TYPE,
  CLUSTER_RUNTIME_CONFIG,
  clusterAbsorptionConfig,clusterAbsorptionTarget,CATALYST_CLUSTER_CONFIG,
  LIFECYCLE_CONFIG,
  getClusterPullConfig,
} from "./clusterConfig.js";
import {
  clamp,
  getComponentValue,
  hashAngle,
  isPassiveCommandedStorm,
  isActiveClusterConsumer,
  isSolidBlock,
  lerp,
  normalize,
  normalizeCommandedStage,
  validEntity,
} from "./clusterUtils.js";
import { awardStormEvolutionPoints } from "../ticking/WitherStormTick_evolution.js";
import {
  consumeClusterGroup,
  getClusterMembers,
  getClusterPullOwner,
  isClusterPullable,
  markClusterPulled,
  resolveClusterLeader,
  setClusterPullOwner,
} from "./clusterData.js";

type SourceData = {
  entity: Entity;
  id: string;
  dimensionId: string;
  location: Vector3;
  vortexY: number;
  radiusMultiplier: number;
  pullMultiplier: number;
  progress: number;
  intensity: number;
};
type AvoidanceState = {
  nextProbe: number;
  holdUntil: number;
  side: number;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  lastSeen: number;
};
type MotionState = {
  strength: number;
  sourceKey: string;
  nearTicks: number;
  mustPull: boolean;
  lastSeen: number;
};
type SpatialGrid = Map<string, Map<number, {entity:Entity;position:Vector3}[]>>;
const packCell = (cx: number, cy: number, cz: number): number =>
  (((cx & 0x3FF) << 20) | ((cy & 0x3FF) << 10) | (cz & 0x3FF)) >>> 0;
const beamBodyOwnerCache = new Map<string, string | undefined>();
const beamCaptureUntilCache = new Map<string, number>();
export const clearDynamicPropertyCache = (entityId?: string): void => {
  if (entityId) {
    beamBodyOwnerCache.delete(entityId);
    beamCaptureUntilCache.delete(entityId);
  } else {
    beamBodyOwnerCache.clear();
    beamCaptureUntilCache.clear();
  }
};
const getBeamBodyOwner = (entity: Entity): string | undefined => {
  let cached = beamBodyOwnerCache.get(entity.id);
  if (cached !== undefined) return cached;
  try {
    const raw = (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty("decayed:beam_body_owner"));
    cached = typeof raw === "string" ? raw : undefined;
    if (beamBodyOwnerCache.size > 1024) beamBodyOwnerCache.clear();
    beamBodyOwnerCache.set(entity.id, cached);
    return cached;
  } catch { return undefined; }
};
const getBeamCaptureUntil = (entity: Entity): number => {
  const cached = beamCaptureUntilCache.get(entity.id);
  if (cached !== undefined && system.currentTick <= cached + 20) return cached;
  try {
    const val = Number((countRuntimeOperation("dynamicReads"), entity.getDynamicProperty("decayed:beam_capture_until")) ?? 0);
    if (beamCaptureUntilCache.size > 1024) beamCaptureUntilCache.clear();
    beamCaptureUntilCache.set(entity.id, val);
    return val;
  } catch { return 0; }
};

const activeCatalystPulls=new Map<string,{entity:Entity;sourceId:string}>();
export const canPullCatalystCluster=(entity:Entity,owner:Entity):boolean=>{
  if(!isCatalystState(owner))return true;
  if((owner.getComponent("minecraft:health")?.currentValue??0)<=1)return false;
  const ids=new Set<string>();
  for(const [id,pull] of activeCatalystPulls)if(validEntity(pull.entity)&&pull.sourceId===owner.id)ids.add(id);
  for(const [id,lock] of beamLocks)if(validEntity(lock.entity)&&lock.entity.typeId===CLUSTER_ENTITY_TYPE&&lock.ownerId===owner.id)ids.add(id);
  ids.delete(entity.id);return ids.size<CATALYST_CLUSTER_CONFIG.maxActivePulls;
};
const avoidance = new Map<string, AvoidanceState>();
const motion = new Map<string, MotionState>();
let started = false,
  lastCleanup = 0,
  leaderCursor = 0,
  miscCursor = 0;

const hasTag = (entity: Entity, tag: string): boolean => {
  try {
    return entity.hasTag(tag);
  } catch(error){reportCaughtError("clusters/clusterPull","return entity.hasTag(tag); at source line 72",error);
    return false;
  }
};
const velocityOf = (entity: Entity): Vector3 => {
  try {
    return entity.getVelocity();
  } catch(error){reportCaughtError("clusters/clusterPull","return entity.getVelocity(); at source line 79",error);
    return { x: 0, y: 0, z: 0 };
  }
};

/** Converts current storm growth into a stable 0..1 intensity value. */
const stormProgress=clusterPhaseProgress;

/** Builds active body-vortex sources only. Heads and tractor beams are deliberately excluded. */
const bodySources = (): SourceData[] => {
  const out: SourceData[] = [];
  for (const entity of cache.vortexSources ?? []) {
    if (!validEntity(entity)||(isCatalystState(entity)&&(entity.getComponent("minecraft:health")?.currentValue??0)<=1)) continue;
    const location = clusterAbsorptionTarget(entity),
      progress = stormProgress(entity),
      intensity = 0.65 + progress * 0.75;
    if (isActiveClusterConsumer(entity))
      out.push({
        entity,
        id: entity.id,
        dimensionId: entity.dimension.id,
        location,
        vortexY: location.y,
        radiusMultiplier: 1.55 + progress * 0.65,
        pullMultiplier: 0.9 + progress * 0.6,
        progress,
        intensity,
      });
    else if (isPassiveCommandedStorm(entity))
      out.push({
        entity,
        id: entity.id,
        dimensionId: entity.dimension.id,
        location,
        vortexY: location.y,
        radiusMultiplier: 1 + progress * 0.35,
        pullMultiplier: 0.9 + progress * 0.6,
        progress,
        intensity,
      });
  }
  return out;
};

/** Selects the nearest active storm center in the entity's dimension. */
const nearestStorm = (
  entity: Entity,
  sources: SourceData[],
): SourceData | undefined => {
  const position = entity.location,
    dimensionId = entity.dimension.id;
  let best: SourceData | undefined,
    bestDistance = Infinity;
  for (const source of sources) {
    if (source.dimensionId !== dimensionId) continue;
    const dx = source.location.x - position.x,
      dy = source.vortexY - position.y,
      dz = source.location.z - position.z,
      d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestDistance) {
      bestDistance = d2;
      best = source;
    }
  }
  return best;
};

/** Reuses an assigned storm center when possible, otherwise falls back to the nearest active storm. */
const sourceFor = (
  entity: Entity,
  sources: SourceData[],
  byId: Map<string, SourceData>,
): SourceData | undefined => {
  const owner = getClusterPullOwner(entity);
  const sourceId = owner.sourceId;
  const savedBody = getBeamBodyOwner(entity);
  const linked = (typeof sourceId === "string" ? byId.get(sourceId) : undefined) ?? (owner.mode === "beam" && typeof savedBody === "string" ? byId.get(savedBody) : undefined);
  if (typeof sourceId === "string" && sourceId) return linked?.dimensionId === entity.dimension.id ? linked : undefined;
  return nearestStorm(entity, sources);
};

/** Migrates legacy beam-owned clusters to explicit vortex ownership once a storm takes control. */
const ensureVortexOwner = (entity: Entity, source: SourceData): void => {
  if (entity.typeId !== CLUSTER_ENTITY_TYPE) return;
  const owner = getClusterPullOwner(entity);
  if (owner.mode !== "vortex" || owner.sourceId !== source.id)
    setClusterPullOwner(entity, "vortex", source.id);
};

/** Snapshots positions for this synchronous vortex update; forces do not teleport leaders. */
const buildSpatialGrid = (leaders: Entity[], size: number): SpatialGrid => {
  const grid: SpatialGrid = new Map();
  for (const leader of leaders) {
    const position = leader.location,
      dimId = leader.dimension.id,
      cx = Math.floor(position.x / size),
      cy = Math.floor(position.y / size),
      cz = Math.floor(position.z / size),
      cell = packCell(cx, cy, cz);
    let dimGrid = grid.get(dimId);
    if (!dimGrid) {
      dimGrid = new Map();
      grid.set(dimId, dimGrid);
    }
    const bucket = dimGrid.get(cell),
      entry = { entity: leader, position };
    if (bucket) bucket.push(entry);
    else dimGrid.set(cell, [entry]);
  }
  return grid;
};

/** Keeps independent leaders and glued formations from collapsing into one point. */
const separationFor = (
  entity: Entity,
  grid: SpatialGrid,
  radius: number,
  strength: number,
): Vector3 => {
  if (strength <= 0) return { x: 0, y: 0, z: 0 };
  const dimGrid = grid.get(entity.dimension.id);
  if (!dimGrid) return { x: 0, y: 0, z: 0 };
  const position = entity.location,
    size = radius,
    cx = Math.floor(position.x / size),
    cy = Math.floor(position.y / size),
    cz = Math.floor(position.z / size);
  let x = 0,
    y = 0,
    z = 0;
  for (let ox = -1; ox <= 1; ox++)
    for (let oy = -1; oy <= 1; oy++)
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = dimGrid.get(packCell(cx + ox, cy + oy, cz + oz));
        if (!bucket) continue;
        for (const { entity: other, position: otherPosition } of bucket) {
          if (other.id === entity.id || !validEntity(other)) continue;
          let dx = position.x - otherPosition.x,
            dy = position.y - otherPosition.y,
            dz = position.z - otherPosition.z,
            distance = Math.hypot(dx, dy, dz);
          if (distance >= radius) continue;
          if (distance < 0.001) {
            const angle = hashAngle(entity.id + other.id);
            dx = Math.cos(angle);
            dy = 0.15;
            dz = Math.sin(angle);
            distance = 1;
          }
          const force = (1 - distance / radius) * strength;
          x += (dx / distance) * force;
          y += (dy / distance) * force * 0.4;
          z += (dz / distance) * force;
        }
      }
  return { x, y, z };
};

/** Probes representative members so avoidance protects the complete glued silhouette. */
const groupBlocked = (
  leader: Entity,
  direction: Vector3,
  distance: number,
): boolean => {
  const base = leader.location,
    members = getClusterMembers(leader).slice(
      0,
      LIFECYCLE_CONFIG.collisionProbeMembers,
    );
  for (const member of members) {
    const origin = {
      x: base.x + member.offset.x,
      y: base.y + member.offset.y + 0.35,
      z: base.z + member.offset.z,
    };
    try {
      const hit = (countRuntimeOperation("raycasts"),leader.dimension.getBlockFromRay(origin, direction, {
        maxDistance: distance,
        includeLiquidBlocks: false,
        includePassableBlocks: false,
      }));
      if (hit?.block && isSolidBlock(hit.block)) return true;
    } catch(error){reportCaughtError("clusters/clusterPull","const hit = leader.dimension.getBlockFromRay(origin, direction, { maxDistance: distance, includeLiquidBlocks: false, includePassableBlocks:  at source line 271",error);}
  }
  return false;
};

/** Smooths terrain side-stepping without moving glued children independently. */
const avoidTerrain = (
  entity: Entity,
  impulse: Vector3,
  config: ReturnType<typeof getClusterPullConfig>,
): Vector3 => {
  const tick = system.currentTick;
  let state = avoidance.get(entity.id);
  if (!state) {
    state = {
      nextProbe: tick + (entity.id.length % 7),
      holdUntil: 0,
      side: hashAngle(entity.id) > Math.PI ? 1 : -1,
      x: 0,
      y: 0,
      z: 0,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      lastSeen: tick,
    };
    avoidance.set(entity.id, state);
  }
  state.lastSeen = tick;
  const horizontal = Math.hypot(impulse.x, impulse.z);
  if (tick >= state.nextProbe) {
    state.nextProbe = tick + 9;
    let blocked = false,
      dir = { x: 0, y: 0, z: 0 };
    if (horizontal > 0.01) {
      dir = { x: impulse.x / horizontal, y: 0, z: impulse.z / horizontal };
      blocked = groupBlocked(entity, dir, config.avoidLookahead);
    }
    if (blocked) {
      state.targetX =
        -dir.z * config.avoidSteer * state.side - impulse.x * 0.38;
      state.targetY = config.avoidLift;
      state.targetZ = dir.x * config.avoidSteer * state.side - impulse.z * 0.38;
      state.holdUntil = tick + 9;
    } else if (tick >= state.holdUntil) {
      state.targetX = 0;
      state.targetY = 0;
      state.targetZ = 0;
    }
  }
  const smoothing = tick < state.holdUntil ? 0.22 : 0.14;
  state.x = lerp(state.x, state.targetX, smoothing);
  state.y = lerp(state.y, state.targetY, smoothing);
  state.z = lerp(state.z, state.targetZ, smoothing);
  return {
    x: impulse.x + state.x,
    y: impulse.y + state.y,
    z: impulse.z + state.z,
  };
};

const slowFactor = (entity: Entity): number =>
  hasTag(entity, "no_suck_slow") ? 0.28 : 1;
const eventHorizonFor=(source:SourceData,config:ReturnType<typeof getClusterPullConfig>):number=>isCatalystState(source.entity)?clusterAbsorptionConfig(source.entity).radius:config.eventHorizon;

/** Converts a target vertical speed into bounded acceleration to prevent Y spikes. */
const verticalControl = (
  currentY: number,
  targetY: number,
  currentVelocity: number,
  config: ReturnType<typeof getClusterPullConfig>,
  deadband = 0,
): number => {
  const error = targetY - currentY,
    desired =
      Math.abs(error) <= deadband
        ? 0
        : clamp(
            error * config.verticalGain,
            config.verticalMaxDown,
            config.verticalMaxUp,
          );
  return clamp(
    desired - currentVelocity,
    -config.verticalMaxAcceleration,
    config.verticalMaxAcceleration,
  );
};

const motionState = (entity: Entity, source: SourceData): MotionState => {
  const sourceKey = `vortex:${source.id}`;
  let state = motion.get(entity.id);
  if (!state || state.sourceKey !== sourceKey) {
    state = {
      strength: 0,
      sourceKey,
      nearTicks: 0,
      mustPull: false,
      lastSeen: system.currentTick,
    };
    motion.set(entity.id, state);
  }
  state.lastSeen = system.currentTick;
  return state;
};

const rampStrength = (
  state: MotionState,
  target: number,
  acceleration: number,
  deceleration = acceleration * 0.15,
): number => {
  const delta = target - state.strength;
  state.strength = Math.max(
    0,
    state.strength + clamp(delta, -deceleration, acceleration),
  );
  return state.strength;
};

const oscillationFor = (
  entity: Entity,
  source: SourceData,
  distance: number,
  fastBoundary: number,
  config: ReturnType<typeof getClusterPullConfig>,
): { x: number; y: number; z: number } => {
  const phase =
      system.currentTick * config.oscillationSpeed +
      hashAngle(entity.id + source.id),
    sign = hashAngle(entity.id) < Math.PI ? 1 : -1;
  const eventHorizon=eventHorizonFor(source,config),coreFade = clamp(
    (distance - eventHorizon) /
      Math.max(1, fastBoundary - eventHorizon),
    0,
    1,
  );
  const rangeScale = clamp(
    distance / Math.max(1, config.maxDistance * 0.45),
    0.35,
    1,
  );
  const strength =
    config.oscillationStrength * source.intensity * coreFade * rangeScale;
  return {
    x: Math.sin(phase) * strength * sign,
    y:
      Math.sin(phase * 0.65 + 1.2) * strength * config.verticalOscillationScale,
    z: Math.cos(phase) * strength * sign,
  };
};

/** Applies one bounded vortex impulse after terrain avoidance and anti-clumping correction. */
const applyImpulse = (
  entity: Entity,
  impulse: Vector3,
  config: ReturnType<typeof getClusterPullConfig>,
): void => {
  const factor = slowFactor(entity);
  impulse = {
    x: impulse.x * factor,
    y: impulse.y * factor,
    z: impulse.z * factor,
  };
  impulse = avoidTerrain(entity, impulse, config);
  const horizontal = Math.hypot(impulse.x, impulse.z);
  if (horizontal > config.vortexImpulseLimit) {
    const scale = config.vortexImpulseLimit / horizontal;
    impulse.x *= scale;
    impulse.z *= scale;
  }
  impulse.y = clamp(
    impulse.y,
    -config.verticalMaxAcceleration,
    config.verticalMaxAcceleration,
  );
  try {
    entity.applyImpulse(impulse);
  } catch(error){reportCaughtError("clusters/clusterPull","entity.applyImpulse(impulse); at source line 448",error);}
  if (entity.typeId === CLUSTER_ENTITY_TYPE) markClusterPulled(entity);
};

/** Recreates the old far/middle/inner spiral and adds stage-scaled X/Y oscillation. */
const applyVortexPull = (
  entity: Entity,
  source: SourceData,
  separation: Vector3,
  config: ReturnType<typeof getClusterPullConfig>,
  state: MotionState,
  sizeFactor: number,
): void => {
  const position = entity.location,
    velocity = velocityOf(entity),
    center = { x: source.location.x, y: source.vortexY, z: source.location.z };
  const centerDelta = {
      x: center.x - position.x,
      y: center.y - position.y,
      z: center.z - position.z,
    },
    distance = Math.hypot(centerDelta.x, centerDelta.y, centerDelta.z);
  if (!distance) return;

  const fastBoundary = config.fastPullRadius * source.radiusMultiplier,
    farBoundary = config.farRadius * source.radiusMultiplier,
    innerBoundary = config.innerRadius * source.radiusMultiplier;
  const collapseBoundary = config.collapseRadius * source.radiusMultiplier,
    collapseStart =
      (config.farRadius + config.collapseRange) * source.radiusMultiplier;
  const wave = oscillationFor(entity, source, distance, fastBoundary, config);
  state.nearTicks = distance < fastBoundary ? state.nearTicks + 1 : 0;

  const leafDebris=hasTag(entity,"decayed:leaf_debris");
  if (
    !leafDebris&&
    position.y > source.vortexY + config.directPullHeight &&
    distance > fastBoundary
  ) {
    const direction = normalize(centerDelta),
      targetSpeed =
        Math.min(
          config.maxPull,
          config.directPullSpeed * source.intensity * source.pullMultiplier,
        ) * sizeFactor;
    const speed = rampStrength(state, targetSpeed, config.pullAcceleration);
applyImpulse(entity,{
  x:direction.x*speed-velocity.x*config.directPullDamping+separation.x*0.35+wave.x,
  y:verticalControl(position.y,source.vortexY,velocity.y,config)+separation.y*0.2+wave.y,
  z:direction.z*speed-velocity.z*config.directPullDamping+separation.z*0.35+wave.z
},config);
    return;
  }

  if (!leafDebris&&(distance <= fastBoundary || state.nearTicks >= 18)) {
    const direction = normalize(centerDelta),
      core = 1 - clamp(distance / Math.max(1, fastBoundary), 0, 1);
    const damping = config.velocityDamping * (1 + core * 1.75);
    const targetSpeed =
      config.fastPullSpeed *
      source.intensity *
      source.pullMultiplier *
      (1 + core * config.coreSpeedBoost) *
      sizeFactor;
    const speed = rampStrength(
      state,
      targetSpeed,
      config.fastPullAcceleration,
      0,
    );
    applyImpulse(
      entity,
      {
        x:
          direction.x * speed -
          velocity.x * damping +
          separation.x * 0.22 +
          wave.x * 0.2,
        y:
          verticalControl(position.y, source.vortexY, velocity.y, config) +
          separation.y * 0.12 +
          wave.y * 0.2,
        z:
          direction.z * speed -
          velocity.z * damping +
          separation.z * 0.22 +
          wave.z * 0.2,
      },
      config,
    );
    return;
  }

  const laneFade = clamp(
      (distance - fastBoundary) / Math.max(1, farBoundary - fastBoundary),
      0,
      1,
    ),
    baseLaneAngle = hashAngle(entity.id + source.id),
    spreadBias = Math.sin(
      (position.x + position.z + source.location.x + source.location.z) * 0.31 +
        source.progress * 8.6,
    ),
    laneAngle = baseLaneAngle + spreadBias * 1.3,
    lane = config.laneRadius * (0.6 + laneFade * 0.9);
  const laneTarget = {
    x: center.x + Math.cos(laneAngle) * lane + spreadBias * 0.75,
    y: center.y + Math.sin(baseLaneAngle + source.progress) * 0.5,
    z: center.z + Math.sin(laneAngle) * lane + spreadBias * 0.75,
  };
  const rx = laneTarget.x - position.x,
    rz = laneTarget.z - position.z,
    horizontalDistance = Math.hypot(rx, rz);
  const radial =
    horizontalDistance > 0.05
      ? { x: rx / horizontalDistance, y: 0, z: rz / horizontalDistance }
      : { x: Math.cos(laneAngle), y: 0, z: Math.sin(laneAngle) };
  const tangent = { x: -radial.z, y: 0, z: radial.x };

  let orbitWeight: number, radialWeight: number, speedScale: number;
  if(leafDebris){
    if(distance>farBoundary){orbitWeight=1.2;radialWeight=.38;speedScale=.82}
    else if(distance>innerBoundary){orbitWeight=.92;radialWeight=.82;speedScale=1.05}
    else{orbitWeight=.34;radialWeight=1.35;speedScale=1.35}
  }else if (distance > farBoundary) {
    orbitWeight = 0.55;
    radialWeight = 0.85;
    speedScale = 1;
  } else if (distance > innerBoundary) {
    orbitWeight = 0.4;
    radialWeight = 1.15;
    speedScale = 1.2;
  } else {
    orbitWeight = 0.1;
    radialWeight = 1.1;
    speedScale = 1.3;
  }

  if (distance < collapseStart) {
    const denominator = Math.max(0.001, collapseStart - collapseBoundary),
      t = clamp((collapseStart - distance) / denominator, 0, 1),
      collapse = t * t * (3 - 2 * t),
      boost = collapse * 0.9;
    radialWeight *= 1 + 1.8 * boost;
    orbitWeight = Math.max(leafDebris ? .14 : 0, orbitWeight * (1 - 0.85 * boost));
  }

  const direction = normalize({
    x: radial.x * radialWeight + tangent.x * orbitWeight,
    y: 0,
    z: radial.z * radialWeight + tangent.z * orbitWeight,
  });
  const targetSpeed =
    Math.min(
      config.maxPull,
      config.basePull * speedScale * source.intensity * source.pullMultiplier,
    ) * sizeFactor;
  const speed = rampStrength(state, targetSpeed, config.pullAcceleration),
    pullBoost = state.mustPull ? 1.15 : 1,
    orbitY = source.vortexY - config.orbitYOffset;
  const impulse = {
    x:
      direction.x * speed * pullBoost -
      velocity.x * config.velocityDamping +
      separation.x +
      wave.x,
    y:
      verticalControl(
        position.y,
        orbitY,
        velocity.y,
        config,
        config.verticalDeadband,
      ) +
      separation.y +
      wave.y,
    z:
      direction.z * speed * pullBoost -
      velocity.z * config.velocityDamping +
      separation.z +
      wave.z,
  };
  applyImpulse(entity, impulse, config);
  const desired = Math.abs(direction.x * speed) + Math.abs(direction.z * speed),
    current = Math.abs(velocity.x) + Math.abs(velocity.z);
  state.mustPull = desired > 0.035 && current < 0.025;
};

/** Applies pull only while an active storm center exists and the cluster is inside its stage-scaled radius. */
const applyPull = (
  entity: Entity,
  source: SourceData,
  separation: Vector3,
  groupSize = 1,
): number | undefined => {
  const config = getClusterPullConfig(),
    position = entity.location;
  const dx = source.location.x - position.x,
    dy = source.vortexY - position.y,
    dz = source.location.z - position.z,
    distance = Math.hypot(dx, dy, dz);
  const activeRadius =
    config.minimumPullRadius +
    (config.maxDistance - config.minimumPullRadius) *
      Math.pow(source.progress, 0.72);
  if (distance > activeRadius) return undefined;
  if (
    (entity.typeId!==CLUSTER_ENTITY_TYPE||isCatalystState(source.entity)||distance<=2)&&distance <= eventHorizonFor(source,config)
  ) {
    try {
      const represented=consumeClusterGroup(entity);
      if(represented){
        clearDynamicPropertyCache(entity.id);
        if(isCatalystState(source.entity))feedAbsorbedEntity(source.entity,represented);
        else if(typeof awardStormEvolutionPoints==="function")awardStormEvolutionPoints(source.entity,represented);
      }
    } catch(error){reportCaughtError("clusters/clusterPull","entity.remove(); at source line 649",error);}
    return undefined;
  }
  if(isCatalystState(source.entity)){
    if(!canPullCatalystCluster(entity,source.entity)){entity.clearVelocity();return undefined}
    activeCatalystPulls.set(entity.id,{entity,sourceId:source.id});
  }
  ensureVortexOwner(entity, source);
  const sizeFactor =
    1 / Math.sqrt(1 + Math.max(0, groupSize - 1) * config.groupMassInfluence);
  applyVortexPull(
    entity,
    source,
    separation,
    config,
    motionState(entity, source),
    sizeFactor,
  );
  return distance;
};

/** Adds a budgeted circular debris trail and slight deterministic rotation. */
const updateVisuals = (
  leader: Entity,
  source: SourceData,
  distance: number,
  config: ReturnType<typeof getClusterPullConfig>,
  trailBudget: { value: number },
): void => {
  const tick = system.currentTick,
    hash = Math.floor(hashAngle(leader.id) * 1000),
    phase =
      hashAngle(leader.id + source.id) + tick * config.oscillationSpeed * 0.75;
  if (
    trailBudget.value > 0 &&
    distance <= config.trailDistance &&
    (tick + hash) % config.trailInterval === 0
  ) {
    const p = leader.location,
      r = config.trailRadius * (0.8 + source.progress * 0.35);
  }
  if ((tick + hash) % config.rotationInterval !== 0) return;
  const members = getClusterMembers(leader).slice(
    0,
    config.rotationMemberLimit,
  );
  for (let index = 0; index < members.length; index++)
    try {
      const memberPhase = phase + index * 0.73;
      members[index].entity.setRotation({
        x: Math.sin(memberPhase * 0.7) * config.rotationTilt,
        y:
          (tick * config.rotationSpeed * source.intensity +
            memberPhase * 57.2958) %
          360,
      });
    } catch(error){reportCaughtError("clusters/clusterPull","const memberPhase = phase + index * 0.73; members[index].entity.setRotation({ x: Math.sin(memberPhase * 0.7) * config.rotationTilt, y: (tick at source line 708",error);}
};

/** Collects a bounded rotating slice of pullable leaders so glued groups are simulated once. */
const collectLeaders = (limit:number): Entity[] => {
  const candidates=cache.clusterEntities??[],leaders:Entity[]=[],seen=new Set<string>();
  if(!candidates.length){leaderCursor=0;return leaders}
  const start=leaderCursor%candidates.length;let scanned=0;
  while(scanned<Math.min(candidates.length,limit*4)&&leaders.length<limit){
    const candidate=candidates[(start+scanned)%candidates.length];scanned++;
    if(!validEntity(candidate)||!isClusterPullable(candidate))continue;
    const leader=resolveClusterLeader(candidate);
    if(!leader||seen.has(leader.id)||beamLocks.has(leader.id)||!isClusterPullable(leader)||getBeamCaptureUntil(leader)>system.currentTick)continue;
    seen.add(leader.id);leaders.push(leader);
  }
  leaderCursor=(start+scanned)%candidates.length;return leaders;
};

/** Runs storm-center-only vortex motion; tractor beams never participate in cluster attraction. */
const tickVortex = (): void => {
  const config = getClusterPullConfig();
  if (system.currentTick % config.moveInterval !== 0) return;
  const sources = bodySources();
  if (!sources.length){activeCatalystPulls.clear();return}
  for(const [id,pull] of activeCatalystPulls)if(!validEntity(pull.entity)||!sources.some(source=>source.id===pull.sourceId&&isCatalystState(source.entity))||beamLocks.has(id))activeCatalystPulls.delete(id);
  const byId = new Map(sources.map((source) => [source.id, source])),
    leaders = collectLeaders(CLUSTER_WATCHDOG_LIMITS_ENABLED?CLUSTER_RUNTIME_CONFIG.pullLeadersPerTick:(cache.clusterEntities??[]).length),
    grid = buildSpatialGrid(leaders, config.separationRadius),
    trailBudget = { value: config.trailBudget };
  for(const source of sources){const previous=(countRuntimeOperation("dynamicReads"),source.entity.getDynamicProperty("decayed:previous_commanded"));if(typeof previous==="string"&&!byId.has(previous))byId.set(previous,source)}
  for(const [headId,ownerId] of headBindings){const owner=byId.get(ownerId);if(owner)byId.set(headId,owner)}

  for (const leader of leaders) {
    const source = sourceFor(leader, sources, byId);
    if (!source) continue;
    const members = getClusterMembers(leader),
      separation = separationFor(
        leader,
        grid,
        config.separationRadius,
        config.separationStrength,
      );
    const distance = applyPull(leader, source, separation, members.length);
    if (distance !== undefined && validEntity(leader))
      updateVisuals(leader, source, distance, config, trailBudget);
  }

  const misc=cache.clusterLikeEntities??[];
  if(misc.length){
    const start=miscCursor%misc.length;let scanned=0,processed=0;
    const miscLimit=CLUSTER_WATCHDOG_LIMITS_ENABLED?CLUSTER_RUNTIME_CONFIG.miscPullEntitiesPerTick:misc.length;
    while(scanned<misc.length&&processed<miscLimit){
      const candidate=misc[(start+scanned)%misc.length];scanned++;
      if(!validEntity(candidate)||candidate.typeId===CLUSTER_ENTITY_TYPE||beamLocks.has(candidate.id))continue;
      processed++;const source=nearestStorm(candidate,sources);if(source)applyPull(candidate,source,{x:0,y:0,z:0});
    }
    miscCursor=(start+scanned)%misc.length;
  }else miscCursor=0;

  if (system.currentTick - lastCleanup >= 200) {
    lastCleanup = system.currentTick;
    for (const [id, state] of avoidance)
      if (system.currentTick - state.lastSeen > 400) avoidance.delete(id);
    for (const [id, state] of motion)
      if (system.currentTick - state.lastSeen > 400) motion.delete(id);
  }
};

/** Starts the storm vortex system once. */
export const startClusterPullSystem = (): void => {
  if (started) return;
  started = true;
  scheduleInterval("clusters/clusterPull","cluster",tickVortex,1,90);
};

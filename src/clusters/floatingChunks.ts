import { countRuntimeOperation,profileCallback,isRuntimeProfileEnabled,setRuntimeGauge } from "../core/RuntimePerformance.js";
import { isCatalystState } from "../core/stormIdentity.js";
import { catalystProgress,isGrassTerrain,isDestroyerClusterSource,destroyerGrassKind,selectPhaseClusterVariant } from "./variantSelection.js";
import { clusterPhaseProgress } from "./phaseProgress.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { CLUSTER_WATCHDOG_LIMITS_ENABLED, clearScheduledRun, getSchedulerHealth, scheduleInterval } from "../core/Scheduler.js";
import { system,world } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache.js";
import { claimTerrainClusterSpawnBudget, consumeClusterGroup, markClusterActivated, markClusterPulled, markTerrainCluster, registerGluedChild, setClusterPullOwner } from "./clusterData.js";
import type { ClusterPullMode } from "./clusterData.js";
import { createClusterFromBlock } from "./displayEntity.js";
import { clusterAbsorptionTarget,CATALYST_CLUSTER_CONFIG,catalystOutputScale,CLUSTER_DYNAMIC, CLUSTER_TAGS,CLUSTER_TUNING, SMALL_INDIVIDUAL_CLUSTER_CONFIG, SPAWN_CONFIG, TERRAIN_CLUSTER_CONFIG, commandedClusterRadius, smallIndividualAttemptBudget, terrainClusterImpactSpec } from "./clusterConfig.js";
import { createTerrainClusterShape, createTerrainImpactShape } from "./clusterShape.js";
import type { ClusterShapeOffset } from "./clusterShape.js";
import { hasAxisSurfaceWithin, pointWithinRadius } from "./surfaceProximity.js";
import { clamp, getComponentValue, isActiveCommandedStorm, isPassiveCommandedStorm, isBodyClusterStorm, isChunkError, isReplaceableBlock, isValidTerrainBlock, normalizeCommandedStage, validEntity } from "./clusterUtils.js";
import { getBeamDir, getBeamLoc } from "../beam_functions/beam_loc.js";
import { isBeamSource } from "../beam_functions/beam_filters.js";
import { BEAM_CFG } from "../storm_head/config.js";
import { isStructureAttackActive } from "../storm_head/structureTargets.js";
import { isTerrainClusterSourceBlock, isTerrainGroundBlock, isTerrainTreeBlock } from "../systems/constructionBlocks.js";
import {prepareClusterFootprint,commitClusterFootprint} from "./atomicFootprint.js";

type WaveSpec = {
  interval: number;
  intervalVariance: number;
  staggerMin: number;
  staggerMax: number;
  groups: number;
  singles: number;
  radius: number;
  minMembers: number;
  maxMembers: number;
};
type SpawnKind = "group" | "single";
export type ClusterSummonOptions = { center?: Vector3; members?: number; radius?: number };

type ClusterJob = {
  queuedAt?: number;
  retryTick?: number;
  source: Entity;
  sourceId: string;
  sourceMode: ClusterPullMode;
  dimension: Dimension;
  center: { x: number; y: number; z: number };
  offsets: ClusterShapeOffset[];
  reservationKeys: string[];
  index: number;
  spawned: number;
  terrainExplosion: boolean;
  leader?: Entity;
  leaderOffset?: ClusterShapeOffset;
};

type SpawnBatch = {
  source: Entity;
  sourceId: string;
  spec: WaveSpec;
  selected: Vector3[];
  remaining: number;
};
type ScheduledSpawn = { batch: SpawnBatch; kind: SpawnKind; readyTick: number };
type SurfaceState = { nextTick: number; near: boolean; radius: number };
type LeafJob = {
  queuedAt?: number;
  retryTick?: number;
  source: Entity;
  sourceId: string;
  dimension: Dimension;
  center: Vector3;
  offsets: ClusterShapeOffset[];
  reservationKeys: string[];
  index: number;
  leader?: Entity;
  leaderOffset?: ClusterShapeOffset;
  spawned: number;
};
type LeafGroupState = { leader: Entity; source: Entity; sourceId: string; born: number };
type TerrainImpactJob = {
  cluster: Entity;
  dimension: Dimension;
  variant?: number;
  flatVariant?: number;
  center: Vector3;
  offsets: ClusterShapeOffset[];
  index: number;
  removed: number;
  maxBlocks: number;
  allowTreeBlocks: boolean;
};

export const LEAF_ABSORPTION_CONFIG = {
  scanInterval: 8,
  scanRays: 3,
  maxDiscoveryRaysPerTick: 6,
  minRadius: 20,
  maxRadius: 92,
  maxGroupsPerStorm: 12,
  maxQueuedGroups: 24,
  membersMin: 3,
  membersMax: 6,
  operationsPerTick: 4,
  timeoutTicks: 1200,
} as const;
const LEAF_OFFSETS: ClusterShapeOffset[] = [
  { x: 0, y: 0, z: 0, d2: 0 },
  { x: 1, y: 0, z: 0, d2: 1 },
  { x: -1, y: 0, z: 0, d2: 1 },
  { x: 0, y: 0, z: 1, d2: 1 },
  { x: 0, y: 0, z: -1, d2: 1 },
  { x: 1, y: 1, z: 0, d2: 2 },
  { x: -1, y: 1, z: 0, d2: 2 },
  { x: 0, y: 1, z: 1, d2: 2 },
  { x: 0, y: 1, z: -1, d2: 2 },
  { x: 1, y: 0, z: 1, d2: 2 },
  { x: -1, y: 0, z: -1, d2: 2 },
  { x: 1, y: -1, z: 0, d2: 2 },
  { x: 0, y: -1, z: 1, d2: 2 },
];
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const jobs: ClusterJob[] = [];
const smallJobs: ClusterJob[] = [];
const terrainImpacts: TerrainImpactJob[] = [];
const terrainCreations: {
  dimensionId: string;
  source: Entity;
  mode: ClusterPullMode;
  position: Vector3;
  shape: number;
  flatVariant: number;
  offsets: ClusterShapeOffset[];
  sourceType: string;
}[] = [];
let atomicCreationTick = -1;
const TERRAIN_IMPACT = "decayed:terrain_impact";
const terrainRecovery = new Map<string, Entity>();
const saveTerrainImpact = (job: TerrainImpactJob): void => {
  if (!job.cluster.isValid) return;
  const represented = job.removed + 1;
  if (job.cluster.getDynamicProperty("decayed:cluster_blocks") !== represented)
    job.cluster.setDynamicProperty("decayed:cluster_blocks", represented);
  const value = terrainImpacts.includes(job)
    ? JSON.stringify({
        dimension: job.dimension.id,
        variant: job.variant,
        flatVariant: job.flatVariant,
        center: job.center,
        offsets: job.offsets,
        index: job.index,
        removed: job.removed,
        maxBlocks: job.maxBlocks,
        allowTreeBlocks: job.allowTreeBlocks,
      })
    : undefined;
  if (job.cluster.getDynamicProperty(TERRAIN_IMPACT) !== value)
    job.cluster.setDynamicProperty(TERRAIN_IMPACT, value);
};
const leafJobs: LeafJob[] = [];
const leafGroups = new Map<string, LeafGroupState>();
const leafScanState = new Map<string, { nextTick: number; cursor: number }>();
const scheduledSpawns: ScheduledSpawn[] = [];
const nextWaveTick = new Map<string, number>();
const surfaceStates = new Map<string, SurfaceState>();
const reservedBlocks = new Set<string>();
const extractionExplosions = new Set<string>();
let cursor = 0,
  smallCursor = 0,
  smallSourceCursor = 0,
  leafCursor = 0,
  leafSourceCursor = 0,
  started = false;

const reservationKey = (dimension: Dimension, x: number, y: number, z: number): string =>
  `${dimension.id}|${x}|${y}|${z}`;
type CatalystOutput = {
  tick: number;
  attempts: number;
  generated: number;
  attemptLimit: number;
  generationLimit: number;
  attemptCarry: number;
  generationCarry: number;
  live: Map<string, Entity>;
  snapshot?: readonly Entity[];
};
const catalystOutput = new Map<string, CatalystOutput>();
const outputFor = (source: Entity): CatalystOutput => {
  let state = catalystOutput.get(source.id);
  if (!state) {
    state = {
      tick: system.currentTick - Math.max(1, CATALYST_CLUSTER_CONFIG.interval),
      attempts: 0,
      generated: 0,
      attemptLimit: 0,
      generationLimit: 0,
      attemptCarry: 0,
      generationCarry: 0,
      live: new Map(),
    };
    catalystOutput.set(source.id, state);
  }
  if (system.currentTick - state.tick >= Math.max(1, CATALYST_CLUSTER_CONFIG.interval)) {
    const scale = catalystOutputScale(getComponentValue(source, "minecraft:mark_variant")),
      attempts = CATALYST_CLUSTER_CONFIG.attemptsPerInterval * scale + state.attemptCarry,
      generated = CATALYST_CLUSTER_CONFIG.maxGeneratedPerInterval * scale + state.generationCarry;
    state.attemptLimit = Math.floor(attempts + 1e-9);
    state.generationLimit = Math.floor(generated + 1e-9);
    state.attemptCarry = Math.max(0, attempts - state.attemptLimit);
    state.generationCarry = Math.max(0, generated - state.generationLimit);
    state.tick = system.currentTick;
    state.attempts = 0;
    state.generated = 0;
  }
  if (state.snapshot !== cache.clusterEntities) {
    state.snapshot = cache.clusterEntities;
    for (const cluster of cache.clusterEntities ?? [])
      if (
        cluster.isValid &&
        ((countRuntimeOperation("dynamicReads"),
        cluster.getDynamicProperty("decayed:catalyst_cluster_owner")) === source.id ||
          (countRuntimeOperation("dynamicReads"), cluster.getDynamicProperty(CLUSTER_DYNAMIC.sourceId)) ===
            source.id)
      )
        state.live.set(cluster.id, cluster);
  }
  for (const [id, entity] of state.live) if (!entity.isValid) state.live.delete(id);
  return state;
};
export const claimCatalystAttempt = (source: Entity): boolean => {
  if (!isCatalystState(source)) return true;
  const state = outputFor(source);
  if (state.attempts >= state.attemptLimit) return false;
  state.attempts++;
  return true;
};
let capacitySnapshot: Entity[] | undefined,
  capacityCreations = 0;
export const createForSource = (
  source: Entity,
  block: Block,
  location?: Vector3,
  activationTicks?: number,
): Entity | undefined => {
  if (capacitySnapshot !== cache.clusterEntities) {
    capacitySnapshot = cache.clusterEntities;
    capacityCreations = 0;
  }
  if (cache.clusterEntities.length + capacityCreations >= CLUSTER_TUNING.maxActive) return;
  if (!isCatalystState(source)) {
    const entity = createClusterFromBlock(block, location, activationTicks);
    if (entity) capacityCreations++;
    return entity;
  }
  const state = outputFor(source);
  const liveLimit =
    getComponentValue(source, "minecraft:mark_variant") === 39
      ? CATALYST_CLUSTER_CONFIG.finalMaxLiveClusters
      : CATALYST_CLUSTER_CONFIG.maxLiveClusters;
  if (
    (source.getComponent("minecraft:health")?.currentValue ?? 0) <= 1 ||
    state.live.size >= liveLimit ||
    state.generated >= state.generationLimit
  )
    return;
  const entity = createClusterFromBlock(block, location, activationTicks);
  if (entity) {
    capacityCreations++;
    (countRuntimeOperation("dynamicWrites"),
      entity.setDynamicProperty("decayed:catalyst_cluster_owner", source.id));
    state.generated++;
    state.live.set(entity.id, entity);
  }
  return entity;
};
const commandedRadialRadius = (source: Entity): number =>
  isCatalystState(source) ? commandedClusterRadius(getComponentValue(source, "minecraft:mark_variant")) : 0;
const activeCommandedRadialSource = (source: Entity): boolean =>
  isPassiveCommandedStorm(source) &&
  (source.getComponent("minecraft:health")?.currentValue ?? 0) > 1 &&
  commandedRadialRadius(source) > 0;
const activeBodySource = (source: Entity): boolean =>
  isBodyClusterStorm(source) || activeCommandedRadialSource(source);
const activeLeafSource = (source: Entity): boolean =>
  isBodyClusterStorm(source) || isActiveCommandedStorm(source);
const radialRadius = (source: Entity): number =>
  isCatalystState(source) ? commandedRadialRadius(source) : SPAWN_CONFIG.surfaceRadius;
const minimumRadialRadius = (source: Entity): number =>
  isCatalystState(source)
    ? Math.min(CATALYST_CLUSTER_CONFIG.minimumRadius, Math.max(0, radialRadius(source) - 1))
    : Math.min(SPAWN_CONFIG.minimumRadius, Math.max(0, radialRadius(source) - 1));
const nearSurface = (source: Entity): boolean => {
  const radius = radialRadius(source);
  if (radius <= 0) return false;
  if (isCatalystState(source)) return true;
  const cached = surfaceStates.get(source.id);
  if (cached && cached.radius === radius && system.currentTick < cached.nextTick) return cached.near;
  const near = hasAxisSurfaceWithin(source, radius);
  surfaceStates.set(source.id, {
    near,
    radius,
    nextTick: system.currentTick + SPAWN_CONFIG.surfaceCheckInterval,
  });
  return near;
};
const validSource = (source: Entity, mode: ClusterPullMode): boolean =>
  mode === "beam"
    ? validEntity(source) && isBeamSource(source)
    : activeBodySource(source) && nearSurface(source);
const withinBodyRadius= (source: Entity, point: Vector3): boolean =>
  pointWithinRadius(
    source.location,
    isCatalystState(source) ? { ...point, y: source.location.y } : point,
    radialRadius(source),
  );
const withinBodyBlock = (source: Entity, block: Block): boolean =>
  withinBodyRadius(source, { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 });
const randomInt= (min: number, max: number): number =>
  min + Math.floor(Math.random() * (Math.max(min, max) - min + 1));
const randomWaveInterval = (spec: WaveSpec): number =>
  Math.max(20, spec.interval + randomInt(-spec.intervalVariance, spec.intervalVariance));
const workNow = (): number => {
  try {
    const perf = (globalThis as typeof globalThis & { performance?: { now?: () => number } }).performance;
    if (typeof perf?.now === "function") return perf.now();
  } catch {}
  return Date.now();
};

const terrainAt = (dimension: Dimension, x: number, y: number, z: number): Block | undefined => {
  try {
    return (countRuntimeOperation("blockQueries"), dimension.getBlock({ x, y, z }));
  } catch (error) {
    reportCaughtError(
      "clusters/floatingChunks",
      "return dimension.getBlock({x,y,z}) at source line 60",
      error,
    );
    return undefined;
  }
};
const hashString = (value: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash | 0;
};
const terrainSeed = (source: Entity, block: Block): number =>
  ((block.x * 73856093) ^ (block.y * 19349663) ^ (block.z * 83492791) ^ hashString(source.id)) | 0;
const terrainSupport = (
  block: Block,
): { support: number; flat: boolean; higher: boolean; exposed: boolean } => {
  if (!isTerrainGroundBlock(block.typeId)) return { support: 0, flat: false, higher: false, exposed: true };
  let support = 0,
    exposed = 0,
    higher = false,
    centerExposed = false;
  const r = TERRAIN_CLUSTER_CONFIG.supportRadius;
  for (let x = -r; x <= r; x++)
    for (let z = -r; z <= r; z++)
      if (x * x + z * z <= r * r) {
        const sample = terrainAt(block.dimension, block.x + x, block.y, block.z + z);
        if (sample && isTerrainGroundBlock(sample.typeId)) {
          support++;
          const above = terrainAt(block.dimension, sample.x, sample.y + 1, sample.z);
          if (above && isTerrainGroundBlock(above.typeId)) higher = true;
          if (above && isReplaceableBlock(above)) {
            exposed++;
            if (x === 0 && z === 0) centerExposed = true;
          }
        }
      }
  return { support, flat: support >= 12 && exposed >= 12, higher, exposed: centerExposed };
};
export const terrainSupportCount = (block: Block): number => terrainSupport(block).support;
export const selectTerrainCluster = (
  source: Entity,
  block: Block,
  beamContact = false,
): { shape: number; flatVariant: number; kind?: "single" | "glue" } | undefined => {
  const sample = terrainSupport(block),
    seed = terrainSeed(source, block),
    grass = isGrassTerrain(block.typeId);
  if ((sample.higher || !sample.exposed) && (!beamContact || grass)) return;
  const grassFlat = grass && sample.support >= 1;
  const devour = getComponentValue(source, "minecraft:skin_id", 1) === 3,
    phase = getComponentValue(source, "minecraft:variant", 1);
  let growth = 0;
  if (devour)
    for (const axis of ["x", "y", "z"]) {
      const value = source.getProperty("decayed:proc_scale_" + axis);
      if (typeof value === "number" && Number.isFinite(value)) growth = Math.max(growth, value);
    }
  const stage = {
    devour,
    phase: isCatalystState(source)
      ? getComponentValue(source, "minecraft:mark_variant")
      : devour
        ? phase - 15
        : phase,
    growth,
    commanded: isCatalystState(source),
  };
  const grassKind =
    grass && isDestroyerClusterSource(source)
      ? destroyerGrassKind(phase, grassFlat, Math.imul(seed ^ 0x51ed270b, 0x85ebca6b))
      : undefined;
  if (grassKind === "single" || grassKind === "glue") return { shape: 0, flatVariant: 2, kind: grassKind };
  const flat =
    (grass ? grassFlat : sample.flat) && (grassKind ? grassKind === "flat" : grass || (seed >>> 0) % 10 < 6);
  if (grass && !flat && !grassKind) return;
  const variant = selectPhaseClusterVariant(stage, flat, seed);
  if (stage.commanded && grass)
    return { shape: 0, flatVariant: 2, kind: (seed >>> 0) % 3 === 0 ? "single" : "glue" };
  return { shape: flat && !stage.commanded ? 14 : variant, flatVariant: flat ? variant : 2 };
};
export const selectTerrainClusterShape = (source: Entity, block: Block): number => {
  const selection = selectTerrainCluster(source, block);
  return selection && !selection.kind ? selection.shape : -1;
};

/** Queues one variant-shaped terrain bite for a live terrain cluster. */
export const queueTerrainClusterImpact = (
  cluster: Entity,
  center: Vector3,
  variant: number,
  sourceType = "",
  flatVariant = 2,
): boolean => {
  if (!TERRAIN_CLUSTER_CONFIG.carveFootprint) return false;
  if (!validEntity(cluster) || terrainImpacts.length >= TERRAIN_CLUSTER_CONFIG.destructionQueueLimit)
    return false;
  if (terrainImpacts.some((job) => job.cluster.id === cluster.id)) return false;
  const seed =
      ((Math.floor(center.x) * 73856093) ^
        (Math.floor(center.y) * 19349663) ^
        (Math.floor(center.z) * 83492791) ^
        (cluster.id.length * 2654435761)) |
      0,
    spec = terrainClusterImpactSpec(variant, flatVariant);
  const offsets = createTerrainImpactShape(
    spec.radius,
    variant,
    seed,
    spec.maxBlocks,
    cluster.getRotation().y,
    flatVariant,
  );
  terrainImpacts.push({
    cluster,
    dimension: cluster.dimension,
    variant,
    flatVariant,
    center: { x: Math.floor(center.x), y: Math.floor(center.y), z: Math.floor(center.z) },
    offsets,
    index: 0,
    removed: 0,
    maxBlocks: spec.maxBlocks,
    allowTreeBlocks: spec.size === "small" && isTerrainTreeBlock(sourceType),
  });
  saveTerrainImpact(terrainImpacts[terrainImpacts.length - 1]);
  return true;
};

/** Removes only classified natural terrain under one bounded global processor. */
const processTerrainImpacts = (): void => {
  let recover = 2;
  for (const [id, entity] of terrainRecovery) {
    if (!entity.isValid) {
      terrainRecovery.delete(id);
      continue;
    }
    if (!recover-- || terrainImpacts.length >= TERRAIN_CLUSTER_CONFIG.destructionQueueLimit) break;
    terrainRecovery.delete(id);
    restoreTerrainImpact(entity);
  }
  if (atomicCreationTick !== system.currentTick && terrainCreations.length) {
    const job = terrainCreations.shift()!;
    if (validSource(job.source, job.mode) && job.source.dimension.id === job.dimensionId) {
      const block = terrainAt(job.source.dimension, job.position.x, job.position.y, job.position.z);
      if (!block || block.typeId === job.sourceType) {
        const entity = commitTerrainCreation(job);
        if (!entity) terrainCreations.push(job);
      }
    }
  }
  if (
    !TERRAIN_CLUSTER_CONFIG.carveFootprint ||
    atomicCreationTick === system.currentTick ||
    !terrainImpacts.length
  )
    return;
  const job = terrainImpacts.shift()!;
  if (!validEntity(job.cluster) || job.cluster.dimension.id !== job.dimension.id) return;
  const prepared = prepareClusterFootprint(
    job.dimension,
    job.center,
    job.offsets.slice(job.index),
    job.maxBlocks - job.removed,
    job.allowTreeBlocks,
  );
  if (!prepared) {
    terrainImpacts.push(job);
    return;
  }
  atomicCreationTick = system.currentTick;
  const prior = { removed: job.removed, index: job.index };
  try {
    commitClusterFootprint(
      prepared,
      () => job.cluster,
      (_entity, removed) => {
        job.removed += removed;
        job.index = job.offsets.length;
        saveTerrainImpact(job);
      },
      false,
    );
  } catch (error) {
    job.removed = prior.removed;
    job.index = prior.index;
    terrainImpacts.push(job);
    reportCaughtError("clusters/floatingChunks", "atomic legacy footprint recovery", error, {
      cooldownTicks: 100,
    });
  }
};
const restoreTerrainImpact = (entity: Entity): void => {
  if (!TERRAIN_CLUSTER_CONFIG.carveFootprint || entity.typeId !== "decayed:cluster") return;
  const existing = terrainImpacts.find((job) => job.cluster.id === entity.id);
  if (existing) {
    existing.cluster = entity;
    return;
  }
  const saved = entity.getDynamicProperty(TERRAIN_IMPACT);
  if (typeof saved !== "string") return;
  try {
    const data = JSON.parse(saved);
    if (data.dimension !== entity.dimension.id) {
      entity.setDynamicProperty(TERRAIN_IMPACT);
      return;
    }
    if (terrainImpacts.length >= TERRAIN_CLUSTER_CONFIG.destructionQueueLimit) {
      if (terrainRecovery.size < 32) terrainRecovery.set(entity.id, entity);
      return;
    }
    if (
      ![data.center?.x, data.center?.y, data.center?.z, data.index, data.removed, data.maxBlocks].every(
        Number.isInteger,
      ) ||
      !Array.isArray(data.offsets) ||
      data.offsets.length > 64 ||
      data.index < 0 ||
      data.index > data.offsets.length ||
      data.maxBlocks < 1 ||
      data.maxBlocks > 64 ||
      !data.offsets.every((p: Vector3) => [p.x, p.y, p.z].every(Number.isInteger))
    )
      throw new Error("Invalid persisted terrain footprint");
    terrainImpacts.push({
      ...data,
      cluster: entity,
      dimension: entity.dimension,
      allowTreeBlocks: data.allowTreeBlocks === true,
    });
  } catch (error) {
    reportCaughtError("clusters/floatingChunks", "recover persisted terrain footprint", error, {
      cooldownTicks: 100,
    });
  }
};
world.afterEvents.entityLoad.subscribe(({ entity }) => restoreTerrainImpact(entity));
world.beforeEvents.explosion.subscribe(
  profileCallback("clusters/floatingChunks/explosion", (event) => {
    try {
      if (
        event.source?.typeId !== "decayed:cluster" ||
        (!extractionExplosions.has(event.source.id) && !event.source.hasTag(CLUSTER_TAGS.terrain))
      )
        return;
      event.setImpactedBlocks(
        world.gameRules.mobGriefing
          ? event
              .getImpactedBlocks()
              .filter(
                (block) =>
                  isTerrainClusterSourceBlock(block.typeId) &&
                  !block.getComponent("minecraft:inventory") &&
                  !reservedBlocks.has(reservationKey(block.dimension, block.x, block.y, block.z)),
              )
              .slice(0, TERRAIN_CLUSTER_CONFIG.explosionMaxBlocks)
          : [],
      );
    } catch (error) {
      event.cancel = true;
      reportCaughtError("clusters/floatingChunks", "filter tiny terrain explosion", error, {
        cooldownTicks: 100,
      });
    }
  }),
);
export const terrainImpactDiagnostics = () => ({
  extractionGaps: {
    pending: extractionGaps.length,
    cleared: gapCleared,
    probes: gapProbes,
    oldestTicks: Math.max(0, ...extractionGaps.map((job) => system.currentTick - (job.expires - 1200))),
    maxBlocksPerGap: TERRAIN_CLUSTER_CONFIG.explosionMaxBlocks,
  },
  pendingRecovery: terrainRecovery.size,
  pendingCreations: terrainCreations.length,
  atomicAdmissionTick: atomicCreationTick,
  jobs: terrainImpacts.map((job) => ({
    cluster: job.cluster.id,
    variant: job.variant,
    flatVariant: job.flatVariant,
    origin: job.center,
    footprintDimensions: ["x", "y", "z"].map(
      (axis) =>
        Math.max(...job.offsets.map((p) => p[axis as keyof Vector3])) -
        Math.min(...job.offsets.map((p) => p[axis as keyof Vector3])) +
        1,
    ),
    scheduled: job.offsets.length,
    removed: job.removed,
    remaining: job.offsets.length - job.index,
    dimension: job.dimension.id,
  })),
});

const memberLimit = (source: Entity, spec: WaveSpec): number => {
  const skin = getComponentValue(source, "minecraft:skin_id", 1),
    phase = getComponentValue(source, "minecraft:variant", 1);
  const progress = isCatalystState(source)
    ? catalystProgress(getComponentValue(source, "minecraft:mark_variant"))
    : skin === 3
      ? clamp((phase - 16) / 6, 0, 1)
      : clamp((phase - 1) / 11, 0, 1);
  const groupChance = 0.68 + progress * 0.22;
  if (
    !(isCatalystState(source) && getComponentValue(source, "minecraft:mark_variant") === 39) &&
    Math.random() > groupChance
  )
    return 1;
  const high = Math.round(spec.minMembers + (spec.maxMembers - spec.minMembers) * progress);
  return Math.max(
    spec.minMembers,
    Math.min(spec.maxMembers, spec.minMembers + Math.floor(Math.random() * (high - spec.minMembers + 1))),
  );
};

/** Returns a random horizontal offset. Bias values above one favor the center of the radius. */
const diskOffset = (radius: number, minimumRadius = 0, bias = 0.5): { x: number; z: number } => {
  const angle = Math.random() * Math.PI * 2,
    span = Math.max(0, radius - minimumRadius),
    distance = minimumRadius + Math.pow(Math.random(), bias) * span;
  return { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance };
};

const pickTerrainBlockNear= (
  dimension: Dimension,
  origin: Vector3,
  radius: number,
  preferCenter = false,
  minimumRadius = 0,
  accept?: (block: Block) => boolean,
  pickAttempts = 3,
  deadline = Infinity,
  groundColumn = false,
): Block | undefined => {
  let best: Block | undefined;
  const bounded = Number.isFinite(deadline);
  for (let attempt = 0; attempt < Math.min(pickAttempts, SPAWN_CONFIG.pickAttempts); attempt++) {
    if (bounded && workNow() >= deadline) break;
    const offset = diskOffset(radius, minimumRadius, preferCenter ? SPAWN_CONFIG.bodyCenterBias : 0.5);
    const x = Math.floor(origin.x + offset.x),
      z = Math.floor(origin.z + offset.z),
      top = Math.min(dimension.heightRange.max - 1, Math.floor(origin.y + SPAWN_CONFIG.verticalScan));
    if (groundColumn) {
      if (
        !dimension.isChunkLoaded({
          x,
          y: Math.max(dimension.heightRange.min, Math.min(dimension.heightRange.max - 1, origin.y)),
          z,
        })
      )
        continue;
      try {
        countRuntimeOperation("blockQueries");
        const block = dimension.getTopmostBlock({ x, z });
        if (
          block &&
          isValidTerrainBlock(block) &&
          !reservedBlocks.has(reservationKey(dimension, x, block.y, z)) &&
          (!accept || accept(block)) &&
          (!best || block.y > best.y)
        )
          best = block;
      } catch (error) {
        reportCaughtError("clusters/floatingChunks", "Catalyst ground column", error, { cooldownTicks: 100 });
      }
      continue;
    }
    for (
      let y = top;
      y >= Math.max(dimension.heightRange.min, Math.floor(origin.y - SPAWN_CONFIG.verticalScan));
      y--
    ) {
      if (bounded && workNow() >= deadline) break;
      const block = terrainAt(dimension, x, y, z);
      if (!block) break;
      if (!isValidTerrainBlock(block)) continue;
      if (
        !reservedBlocks.has(reservationKey(dimension, x, y, z)) &&
        (!accept || accept(block)) &&
        (!best || block.y > best.y)
      )
        best = block;
      break;
    }
  }
  return best;
};

const pickBodyTerrainBlock = (
  source: Entity,
  origin: Vector3 = source.location,
  radius: number = radialRadius(source),
  preferCenter: boolean = true,
  minimumRadius: number = minimumRadialRadius(source),
): Block | undefined =>
  pickTerrainBlockNear(
    source.dimension,
    origin,
    radius,
    isCatalystState(source) ? false : preferCenter,
    minimumRadius,
    (block) => withinBodyBlock(source, block),
    3,
    Infinity,
    isCatalystState(source),
  );

const pickBeamTerrainBlock= (source: Entity): Block | undefined => {
  const dimension = source.dimension,
    origin = getBeamLoc(source),
    direction = getBeamDir(source);
  const maxDistance = isCatalystState(source) ? BEAM_CFG.commandedMaxDistance : BEAM_CFG.stormMaxDistance;
  try {
    const hit = (countRuntimeOperation("raycasts"),
    dimension.getBlockFromRay(origin, direction, {
      maxDistance,
      includeLiquidBlocks: false,
      includePassableBlocks: false,
    }))?.block;
    if (
      hit &&
      isValidTerrainBlock(hit) &&
      !reservedBlocks.has(reservationKey(dimension, hit.x, hit.y, hit.z))
    )
      return hit;
  } catch (error) {
    reportCaughtError(
      "clusters/floatingChunks",
      "const hit=dimension.getBlockFromRay(origin,direction,{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false})?.block; if(hit&&is at source line 106",
      error,
    );
  }
  const fallback = {
    x: origin.x + direction.x * Math.min(24, maxDistance),
    y: origin.y + direction.y * Math.min(24, maxDistance),
    z: origin.z + direction.z * Math.min(24, maxDistance),
  };
  return pickTerrainBlockNear(dimension, fallback, 10);
};

const reserveShape = (
  dimension: Dimension,
  center: Vector3,
  offsets: ClusterShapeOffset[],
): string[] | undefined => {
  const keys = offsets.map((offset) =>
    reservationKey(dimension, center.x + offset.x, center.y + offset.y, center.z + offset.z),
  );
  if (keys.some((key) => reservedBlocks.has(key))) return undefined;
  for (const key of keys) reservedBlocks.add(key);
  return keys;
};

/** Creates one asynchronous extraction job from an already selected terrain anchor. */
const enqueueAtBlock = (
  source: Entity,
  mode: ClusterPullMode,
  block: Block,
  members: number,
  radius: number,
): boolean => {
  if (
    (isGrassTerrain(block.typeId) && !isDestroyerClusterSource(source) && !isCatalystState(source)) ||
    jobs.length >= SPAWN_CONFIG.queueLimit ||
    !validSource(source, mode)
  )
    return false;
  const center = { x: block.x, y: block.y, z: block.z };
  if (mode === "vortex" && !withinBodyBlock(source, block)) return false;
  const seed =
    ((block.x * 73856093) ^
      (block.y * 19349663) ^
      (block.z * 83492791) ^
      system.currentTick ^
      (source.id.length * 2654435761)) |
    0;
  const requested = Math.max(1, Math.floor(members));
  const rawOffsets =
    requested === 1
      ? [{ x: 0, y: 0, z: 0, d2: 0 }]
      : createTerrainClusterShape(block.dimension, center, requested, radius, seed);
  const offsets =
    mode === "vortex"
      ? rawOffsets.filter((offset) =>
          withinBodyRadius(source, {
            x: center.x + offset.x + 0.5,
            y: center.y + offset.y + 0.5,
            z: center.z + offset.z + 0.5,
          }),
        )
      : rawOffsets;
  if (!offsets.length) return false;
  const reservationKeys = reserveShape(block.dimension, center, offsets);
  if (!reservationKeys) return false;
  jobs.push({
    queuedAt: system.currentTick,
    source,
    sourceId: source.id,
    sourceMode: mode,
    dimension: block.dimension,
    center,
    offsets,
    reservationKeys,
    index: 0,
    spawned: 0,
    terrainExplosion: isTerrainGroundBlock(block.typeId),
  });
  return true;
};

const enqueueSmallAtBlock = (source: Entity, block: Block): boolean => {
  if (
    smallJobs.length >= SMALL_INDIVIDUAL_CLUSTER_CONFIG.queueLimit ||
    !validSource(source, "vortex") ||
    (isGrassTerrain(block.typeId) && !isDestroyerClusterSource(source) && !isCatalystState(source)) ||
    !withinBodyBlock(source, block)
  )
    return false;
  const center = { x: block.x, y: block.y, z: block.z },
    offsets: ClusterShapeOffset[] = [{ x: 0, y: 0, z: 0, d2: 0 }],
    reservationKeys = reserveShape(block.dimension, center, offsets);
  if (!reservationKeys) return false;
  smallJobs.push({
    queuedAt: system.currentTick,
    source,
    sourceId: source.id,
    sourceMode: "vortex",
    dimension: block.dimension,
    center,
    offsets,
    reservationKeys,
    index: 0,
    spawned: 0,
    terrainExplosion: isTerrainGroundBlock(block.typeId),
  });
  return true;
};

const activateCommandedCluster = (cluster: Entity, source: Entity): void => {
  if (!isCatalystState(source)) return;
  markClusterActivated(cluster);
  markClusterPulled(cluster);
  const target = clusterAbsorptionTarget(source),
    dx = target.x - cluster.location.x,
    dy = target.y - cluster.location.y,
    dz = target.z - cluster.location.z,
    length = Math.hypot(dx, dy, dz) || 1;
  try {
    cluster.applyImpulse({ x: (dx / length) * 0.16, y: (dy / length) * 0.16, z: (dz / length) * 0.16 });
  } catch (error) {
    reportCaughtError("clusters/floatingChunks", "start commanded proximity pull", error, {
      cooldownTicks: 100,
    });
  }
};
const extractionGaps: {
  dimension: Dimension;
  center: Vector3;
  cursor: number;
  removed: number;
  expires: number;
}[] = [];
const gapRadius = TERRAIN_CLUSTER_CONFIG.explosionRadius,
  gapSide = gapRadius * 2 + 1,
  gapVolume = gapSide ** 3;
const gapOffsets = Array.from({ length: gapVolume }, (_, index) => ({
  x: (index % gapSide) - gapRadius,
  y: Math.floor(index / (gapSide * gapSide)) - gapRadius,
  z: (Math.floor(index / gapSide) % gapSide) - gapRadius,
}))
  .filter((p) => p.x * p.x + p.y * p.y + p.z * p.z <= gapRadius * gapRadius)
  .sort((a, b) => a.x * a.x + a.y * a.y + a.z * a.z - b.x * b.x - b.y * b.y - b.z * b.z);
let gapCleared = 0,
  gapProbes = 0;
export const explodeTerrainExtraction = (entity: Entity, dimension: Dimension, position: Vector3): void => {
  if (
    TERRAIN_CLUSTER_CONFIG.carveFootprint ||
    !validEntity(entity) ||
    !world.gameRules.mobGriefing ||
    extractionGaps.length >= TERRAIN_CLUSTER_CONFIG.destructionQueueLimit
  )
    return;
  const center = { x: Math.floor(position.x), y: Math.floor(position.y), z: Math.floor(position.z) };
  if (
    extractionGaps.some(
      (job) =>
        job.dimension.id === dimension.id &&
        Math.hypot(job.center.x - center.x, job.center.y - center.y, job.center.z - center.z) < gapRadius,
    )
  )
    return;
  extractionGaps.push({ dimension, center, cursor: 0, removed: 0, expires: system.currentTick + 1200 });
};
scheduleInterval(
  "clusters/extraction-gaps",
  "background",
  () => {
    if (!world.gameRules.mobGriefing) {
      extractionGaps.length = 0;
      return;
    }
    if (getSchedulerHealth().pressure >= 2) return;
    let probes = 0,
      writes = 0;
    while (
      extractionGaps.length &&
      probes < TERRAIN_CLUSTER_CONFIG.destructionProbesPerTick &&
      writes < TERRAIN_CLUSTER_CONFIG.destructionBlocksPerTick
    ) {
      const job = extractionGaps.shift()!;
      if (
        job.expires < system.currentTick ||
        job.cursor >= gapOffsets.length ||
        job.removed >= TERRAIN_CLUSTER_CONFIG.explosionMaxBlocks
      )
        continue;
      extractionGaps.push(job);
      const { x, y, z } = gapOffsets[job.cursor++];
      probes++;
      gapProbes++;
      try {
        const p = { x: job.center.x + x, y: job.center.y + y, z: job.center.z + z };
        if (!job.dimension.isChunkLoaded(p)) continue;
        const block = (countRuntimeOperation("blockQueries"), job.dimension.getBlock(p));
        if (
          !block ||
          !isTerrainClusterSourceBlock(block.typeId) ||
          !isValidTerrainBlock(block) ||
          block.getComponent("minecraft:inventory") ||
          reservedBlocks.has(reservationKey(block.dimension, block.x, block.y, block.z))
        )
          continue;
        block.setType("minecraft:air");
        writes++;
        job.removed++;
        gapCleared++;
      } catch (error) {
        if (!isChunkError(error))
          reportCaughtError("clusters/floatingChunks", "clear extraction gap", error, { cooldownTicks: 100 });
      }
    }
  },
  1,
);
const commitTerrainCreation = (job: (typeof terrainCreations)[number]): Entity | undefined => {
  if (
    atomicCreationTick === system.currentTick ||
    !validSource(job.source, job.mode) ||
    job.source.dimension.id !== job.dimensionId
  )
    return;
  const dimension = job.source.dimension,
    block = terrainAt(dimension, job.position.x, job.position.y, job.position.z);
  if (!block || block.typeId !== job.sourceType) return;
  const placement = terrainClusterImpactSpec(job.shape, job.flatVariant),
    offsets = [{ x: 0, y: 0, z: 0, d2: 0 }, ...(TERRAIN_CLUSTER_CONFIG.carveFootprint ? job.offsets : [])];
  const prepared = prepareClusterFootprint(
    dimension,
    job.position,
    offsets,
    TERRAIN_CLUSTER_CONFIG.carveFootprint ? Math.min(64, placement.maxBlocks + 1) : 1,
    placement.size === "small" && isTerrainTreeBlock(job.sourceType),
  );
  if (
    !prepared ||
    (!prepared.blocks.includes(block) &&
      !prepared.blocks.some((b) => b.x === block.x && b.y === block.y && b.z === block.z))
  )
    return;
  if (!claimTerrainClusterSpawnBudget()) return;
  atomicCreationTick = system.currentTick;
  try {
    const entity = commitClusterFootprint(
      prepared,
      () =>
        createForSource(job.source, block, {
          x: block.x + 0.5 - placement.anchor.x,
          y: block.y + 1 - placement.topOffset,
          z: block.z + 0.5 - placement.anchor.z,
        }),
      (entity, removed) => {
        entity.setRotation({ x: 0, y: 0 });
        markTerrainCluster(
          entity,
          job.shape,
          job.sourceType,
          job.flatVariant,
          isDestroyerClusterSource(job.source),
        );
        entity.setDynamicProperty("decayed:cluster_blocks", removed);
        setClusterPullOwner(entity, job.mode, job.source.id);
        activateCommandedCluster(entity, job.source);
      },
    );
    if (entity) explodeTerrainExtraction(entity, dimension, job.position);
    return entity;
  } catch (error) {
    reportCaughtError("clusters/floatingChunks", "atomic terrain creation", error, { cooldownTicks: 100 });
    return;
  }
};
const spawnTerrainClusterAtBlock = (
  source: Entity,
  mode: ClusterPullMode,
  block: Block,
): Entity | undefined => {
  if (!validSource(source, mode) || !isTerrainClusterSourceBlock(block.typeId)) return;
  const selection = selectTerrainCluster(source, block);
  if (!selection) return;
  if (selection.kind) {
    enqueueAtBlock(
      source,
      mode,
      block,
      selection.kind === "single" ? 1 : 2,
      selection.kind === "single" ? 1 : SPAWN_CONFIG.beam.radius,
    );
    return;
  }
  const { shape, flatVariant } = selection,
    spec = terrainClusterImpactSpec(shape, flatVariant),
    position = { x: block.x, y: block.y, z: block.z };
  const job = {
    dimensionId: block.dimension.id,
    source,
    mode,
    position,
    shape,
    flatVariant,
    offsets: TERRAIN_CLUSTER_CONFIG.carveFootprint
      ? createTerrainImpactShape(
          spec.radius,
          shape,
          terrainSeed(source, block),
          spec.maxBlocks,
          0,
          flatVariant,
        )
      : [],
    sourceType: block.typeId,
  };
  const entity = commitTerrainCreation(job);
  if (
    !entity &&
    terrainCreations.length < TERRAIN_CLUSTER_CONFIG.destructionQueueLimit &&
    !terrainCreations.some(
      (j) =>
        j.source.id === source.id &&
        j.position.x === position.x &&
        j.position.y === position.y &&
        j.position.z === position.z,
    )
  )
    terrainCreations.push(job);
  return entity;
};
export const summonStormCluster = (source: Entity, options: ClusterSummonOptions = {}): boolean => {
  if (!validSource(source, "vortex")) return false;
  const block = options.center
    ? pickBodyTerrainBlock(source, options.center, 4, false, 0)
    : pickBodyTerrainBlock(source);
  return !!block && enqueueAtBlock(source, "vortex", block, 1, 1);
};

export const summonStormGluedCluster = (source: Entity, options: ClusterSummonOptions = {}): boolean => {
  if (!validSource(source, "vortex")) return false;
  const block = options.center
    ? pickBodyTerrainBlock(source, options.center, 4, false, 0)
    : pickBodyTerrainBlock(source);
  const members = clamp(
    Math.floor(options.members ?? SPAWN_CONFIG.body.minMembers),
    2,
    SPAWN_CONFIG.body.maxMembers,
  );
  const radius = clamp(
    Math.floor(options.radius ?? SPAWN_CONFIG.body.radius),
    2,
    SPAWN_CONFIG.shapeProbeRadius,
  );
  return !!block && enqueueAtBlock(source, "vortex", block, members, radius);
};

/** Queues terrain selected by the beam as a beam-owned single or rigid glued cluster group. */
export const summonBeamCluster = (
  beamSource: Entity,
  glued = true,
  options: ClusterSummonOptions = {},
): boolean => {
  if (!validSource(beamSource, "beam")) return false;
  const block = options.center
    ? pickTerrainBlockNear(beamSource.dimension, options.center, 4)
    : pickBeamTerrainBlock(beamSource);
  if (!block) return false;
  const members = glued
    ? clamp(Math.floor(options.members ?? SPAWN_CONFIG.beam.minMembers), 2, SPAWN_CONFIG.beam.maxMembers)
    : 1;
  const radius = glued
    ? clamp(Math.floor(options.radius ?? SPAWN_CONFIG.beam.radius), 2, SPAWN_CONFIG.shapeProbeRadius)
    : 1;
  return enqueueAtBlock(beamSource, "beam", block, members, radius);
};

/** Finds a spaced terrain anchor while retaining the center-weighted storm sampling bias. */
const pickSpacedBlock = (source: Entity, selected: Vector3[], spacingSq: number): Block | undefined => {
  let fallback: Block | undefined;
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = pickTerrainBlockNear(
      source.dimension,
      source.location,
      radialRadius(source),
      !isCatalystState(source),
      minimumRadialRadius(source),
      (block) => withinBodyBlock(source, block) && isTerrainClusterSourceBlock(block.typeId),
      3,
      Infinity,
      isCatalystState(source),
    );
    if (!candidate) continue;
    fallback ??= candidate;
    if (selected.every((other) => (other.x - candidate.x) ** 2 + (other.z - candidate.z) ** 2 >= spacingSq))
      return candidate;
  }
  return fallback;
};

/** Creates a randomized per-cluster schedule instead of enqueuing the whole wave on one tick. */
const scheduleWave = (source: Entity, spec: WaveSpec): void => {
  const available = SPAWN_CONFIG.scheduledLimit - scheduledSpawns.length;
  if (available <= 0) return;
  const kinds: SpawnKind[] = [];
  for (let index = 0; index < spec.groups; index++) kinds.push("group");
  for (let index = 0; index < spec.singles; index++) kinds.push("single");
  for (let index = kinds.length - 1; index > 0; index--) {
    const swap = randomInt(0, index);
    [kinds[index], kinds[swap]] = [kinds[swap], kinds[index]];
  }
  const spawnChance = isCatalystState(source)
    ? 0.9 * CLUSTER_TUNING.generationMultiplier
    : SPAWN_CONFIG.bodySpawnChance *
      (isStructureAttackActive(source)
        ? CLUSTER_TUNING.generationMultiplier
        : SPAWN_CONFIG.generalSpawnScale);
  for (let index = kinds.length - 1; index >= 0; index--)
    if (Math.random() > spawnChance) kinds.splice(index, 1);
  kinds.length = Math.min(kinds.length, available);
  const batch: SpawnBatch = { source, sourceId: source.id, spec, selected: [], remaining: kinds.length };
  let readyTick = system.currentTick + randomInt(0, spec.staggerMax);
  for (const kind of kinds) {
    readyTick += randomInt(spec.staggerMin, spec.staggerMax);
    scheduledSpawns.push({ batch, kind, readyTick });
  }
  scheduledSpawns.sort((a, b) => a.readyTick - b.readyTick);
};

/** Converts due scheduled entries into extraction jobs under a separate small budget. */
const processScheduledSpawns= (): void => {
  const tick = system.currentTick;
  let processed = 0;
  const limit = CLUSTER_WATCHDOG_LIMITS_ENABLED ? SPAWN_CONFIG.scheduledPerTick : scheduledSpawns.length;
  while (scheduledSpawns.length && scheduledSpawns[0].readyTick <= tick && processed < limit) {
    const request = scheduledSpawns.shift()!,
      batch = request.batch;
    batch.remaining--;
    processed++;
    if (batch.source.id !== batch.sourceId || !validSource(batch.source, "vortex")) continue;
    if (!claimCatalystAttempt(batch.source)) continue;
    const spacingSq = request.kind === "group" ? 36 : 16;
    const block = pickSpacedBlock(batch.source, batch.selected, spacingSq);
    if (!block) continue;
    batch.selected.push(block.location);
    if (
      request.kind === "group" &&
      isCatalystState(batch.source) &&
      getComponentValue(batch.source, "minecraft:mark_variant") === 39
    ) {
      enqueueAtBlock(batch.source, "vortex", block, memberLimit(batch.source, batch.spec), batch.spec.radius);
      continue;
    }
    if (isGrassTerrain(block.typeId)) {
      spawnTerrainClusterAtBlock(batch.source, "vortex", block);
      continue;
    }
    if (request.kind === "single") enqueueAtBlock(batch.source, "vortex", block, 1, 1);
    else {
      const terrain =
        isTerrainClusterSourceBlock(block.typeId) &&
        Math.random() <
          (isCatalystState(batch.source)
            ? 0.2 + 0.35 * catalystProgress(getComponentValue(batch.source, "minecraft:mark_variant"))
            : TERRAIN_CLUSTER_CONFIG.spawnChance);
      if (terrain) spawnTerrainClusterAtBlock(batch.source, "vortex", block);
      else {
        const members = memberLimit(batch.source, batch.spec),
          radius = members === 1 ? 1 : batch.spec.radius;
        enqueueAtBlock(batch.source, "vortex", block, members, radius);
      }
    }
  }
};

/** Removes nearby item drops once per completed cluster job. */
const clearNearbyItems = (job: ClusterJob): void => {
  if (!job.spawned) return;
  const radius = job.spawned > 1 ? SPAWN_CONFIG.itemCleanupGroupRadius : SPAWN_CONFIG.itemCleanupSingleRadius;
  const location =
    job.leader && validEntity(job.leader)
      ? job.leader.location
      : { x: job.center.x + 0.5, y: job.center.y + 0.5, z: job.center.z + 0.5 };
  let items: Entity[] = [];
  try {
    items =
      (countRuntimeOperation("entityQueries"),
      job.dimension.getEntities({ type: "minecraft:item", location, maxDistance: radius }));
  } catch (error) {
    reportCaughtError(
      "clusters/floatingChunks",
      'items=job.dimension.getEntities({type:"minecraft:item",location,maxDistance:radius}) at source line 215',
      error,
    );
  }
  for (const item of items.slice(0, 48))
    try {
      if (item.isValid && item.getComponent("minecraft:item")?.itemStack?.typeId !== "decayed:command_star")
        item.remove();
    } catch (error) {
      reportCaughtError("clusters/floatingChunks", "if(item.isValid)item.remove() at source line 216", error);
    }
};

/** Finalizes a job and releases all of its reserved source blocks. */
const finishJob = (index: number): void => {
  const [job] = jobs.splice(index, 1);
  if (job) {
    for (const key of job.reservationKeys) reservedBlocks.delete(key);
    if (job.terrainExplosion && job.spawned && job.leader)
      explodeTerrainExtraction(job.leader, job.dimension, job.center);
    clearNearbyItems(job);
  }
  if (cursor >= jobs.length) cursor = 0;
};

const deferUnloadedJob = (job: ClusterJob | LeafJob): boolean => {
  if (system.currentTick < (job.retryTick ?? 0)) return true;
  const offset = job.offsets[job.index],
    point = { x: job.center.x + offset.x, y: job.center.y + offset.y, z: job.center.z + offset.z },
    range = job.dimension.heightRange;
  if (point.y >= range.min && point.y < range.max && !job.dimension.isChunkLoaded(point)) {
    job.retryTick = system.currentTick + SPAWN_CONFIG.jobTickInterval;
    countRuntimeOperation("deferredJobs");
    return true;
  }
  return false;
};
/** Extracts one block and attaches it to the job's rigid leader. */
const processOperation = (job: ClusterJob): boolean => {
  if (job.index >= job.offsets.length) return true;
  if (deferUnloadedJob(job)) return false;
  const offset = job.offsets[job.index++];
  const block = terrainAt(
    job.dimension,
    job.center.x + offset.x,
    job.center.y + offset.y,
    job.center.z + offset.z,
  );
  if (
    !block ||
    !isValidTerrainBlock(block) ||
    (isGrassTerrain(block.typeId) && !isDestroyerClusterSource(job.source) && !isCatalystState(job.source))
  )
    return job.index >= job.offsets.length;
  const location = { x: block.x + 0.5, y: block.y, z: block.z + 0.5 };
  if (job.sourceMode === "vortex" && !withinBodyRadius(job.source, location))
    return job.index >= job.offsets.length;
  let entity: Entity | undefined;
  try {
    entity = createForSource(job.source, block, location);
  } catch (error) {
    reportCaughtError(
      "clusters/floatingChunks",
      "entity=createClusterFromBlock(block,location,activationTicks) at source line 235",
      error,
    );
    if (isChunkError(error)) return true;
  }
  if (!entity) return job.index >= job.offsets.length;
  if (!job.leader) {
    job.leader = entity;
    job.leaderOffset = offset;
    setClusterPullOwner(entity, job.sourceMode, job.sourceId);
    if (job.sourceMode === "vortex") activateCommandedCluster(entity, job.source);
    if (job.offsets.length > 1)
      try {
        entity.addTag(CLUSTER_TAGS.leader);
      } catch (error) {
        reportCaughtError(
          "clusters/floatingChunks",
          "entity.addTag(CLUSTER_TAGS.leader) at source line 240",
          error,
        );
      }
  } else {
    const root = job.leaderOffset!;
    registerGluedChild(job.leader, entity, {
      x: offset.x - root.x,
      y: offset.y - root.y,
      z: offset.z - root.z,
    });
  }
  job.spawned++;
  return job.index >= job.offsets.length;
};

const finishSmallJob = (index: number): void => {
  const [job] = smallJobs.splice(index, 1);
  if (job) {
    for (const key of job.reservationKeys) reservedBlocks.delete(key);
    if (job.terrainExplosion && job.spawned && job.leader)
      explodeTerrainExtraction(job.leader, job.dimension, job.center);
    clearNearbyItems(job);
  }
  if (smallCursor >= smallJobs.length) smallCursor = 0;
};

export const processSmallIndividualClusters = (): number => {
  const health = getSchedulerHealth(),
    pressure = CLUSTER_WATCHDOG_LIMITS_ENABLED ? Math.max(0, Math.min(3, health.pressure)) : 0,
    deadline = CLUSTER_WATCHDOG_LIMITS_ENABLED
      ? workNow() +
        SMALL_INDIVIDUAL_CLUSTER_CONFIG.sliceMs * SMALL_INDIVIDUAL_CLUSTER_CONFIG.pressureScale[pressure]
      : Infinity;
  for (let index = smallJobs.length - 1; index >= 0; index--) {
    const job = smallJobs[index],
      center = { x: job.center.x + 0.5, y: job.center.y + 0.5, z: job.center.z + 0.5 };
    if (
      job.source.id !== job.sourceId ||
      !validSource(job.source, "vortex") ||
      job.source.dimension.id !== job.dimension.id ||
      (job.leader && !validEntity(job.leader)) ||
      !withinBodyRadius(job.source, center)
    )
      finishSmallJob(index);
  }
  let operations = CLUSTER_WATCHDOG_LIMITS_ENABLED
      ? SMALL_INDIVIDUAL_CLUSTER_CONFIG.operationsPerRun
      : Number.MAX_SAFE_INTEGER,
    spawned = 0;
  const drain = (): void => {
    while (operations > 0 && smallJobs.length && workNow() < deadline) {
      if (smallCursor >= smallJobs.length) smallCursor = 0;
      operations--;
      const job = smallJobs[smallCursor],
        before = job.spawned;
      if (processOperation(job)) finishSmallJob(smallCursor);
      else smallCursor++;
      spawned += job.spawned - before;
    }
  };
  drain();
  if (workNow() >= deadline) return spawned;
  const sources = [...(cache.mainStormDragons ?? []), ...(cache.commandedWithers ?? [])].filter((source) =>
    activeBodySource(source),
  );
  if (!sources.length) {
    smallSourceCursor = 0;
    return spawned;
  }
  const progress = sources.reduce((best, source) => Math.max(best, clusterPhaseProgress(source)), 0),
    attempts = smallIndividualAttemptBudget(progress, pressure);
  for (
    let attempt = 0;
    attempt < attempts &&
    smallJobs.length < SMALL_INDIVIDUAL_CLUSTER_CONFIG.queueLimit &&
    workNow() < deadline;
    attempt++
  ) {
    const source = sources[smallSourceCursor % sources.length];
    smallSourceCursor = (smallSourceCursor + 1) % sources.length;
    if (!nearSurface(source) || !claimCatalystAttempt(source)) continue;
    const block = pickTerrainBlockNear(
      source.dimension,
      source.location,
      radialRadius(source),
      !isCatalystState(source),
      minimumRadialRadius(source),
      (candidate) => withinBodyBlock(source, candidate) && isTerrainClusterSourceBlock(candidate.typeId),
      SMALL_INDIVIDUAL_CLUSTER_CONFIG.pickAttempts,
      deadline,
      isCatalystState(source),
    );
    if (block) enqueueSmallAtBlock(source, block);
  }
  drain();
  return spawned;
};

const isLeafBlock = (block: Block | undefined): block is Block => !!block && /_leaves$/.test(block.typeId);
const activeLeafGroups = (sourceId: string): number => {
  let count = 0;
  for (const group of leafGroups.values())
    if (group.sourceId === sourceId && validEntity(group.leader)) count++;
  for (const job of leafJobs) if (job.sourceId === sourceId) count++;
  return count;
};
const leafOffsets = (members: number): ClusterShapeOffset[] =>
  LEAF_OFFSETS.slice(0, Math.max(1, Math.min(LEAF_OFFSETS.length, members)));
const enqueueLeafGroup = (source: Entity, block: Block): boolean => {
  if (
    leafJobs.length >= LEAF_ABSORPTION_CONFIG.maxQueuedGroups ||
    activeLeafGroups(source.id) >= LEAF_ABSORPTION_CONFIG.maxGroupsPerStorm
  )
    return false;
  const members = randomInt(LEAF_ABSORPTION_CONFIG.membersMin, LEAF_ABSORPTION_CONFIG.membersMax),
    offsets = leafOffsets(members),
    center = { x: block.x, y: block.y, z: block.z },
    reservationKeys = reserveShape(block.dimension, center, offsets);
  if (!reservationKeys) return false;
  leafJobs.push({
    queuedAt: system.currentTick,
    source,
    sourceId: source.id,
    dimension: block.dimension,
    center,
    offsets,
    reservationKeys,
    index: 0,
    spawned: 0,
  });
  return true;
};
const discoverLeaves = (): void => {
  const tick = system.currentTick,
    sources = (cache.vortexSources ?? []).filter((source) => activeLeafSource(source)),
    alive = new Set(sources.map((source) => source.id));
  let rayBudget = CLUSTER_WATCHDOG_LIMITS_ENABLED
    ? LEAF_ABSORPTION_CONFIG.maxDiscoveryRaysPerTick
    : sources.length * LEAF_ABSORPTION_CONFIG.scanRays;
  for (let checked = 0; checked < sources.length && rayBudget > 0; checked++) {
    const source = sources[leafSourceCursor % sources.length];
    leafSourceCursor = (leafSourceCursor + 1) % sources.length;
    let state = leafScanState.get(source.id);
    if (!state) {
      state = { nextTick: tick + (source.id.length % LEAF_ABSORPTION_CONFIG.scanInterval), cursor: 0 };
      leafScanState.set(source.id, state);
    }
    if (tick < state.nextTick || activeLeafGroups(source.id) >= LEAF_ABSORPTION_CONFIG.maxGroupsPerStorm)
      continue;
    state.nextTick = tick + LEAF_ABSORPTION_CONFIG.scanInterval;
    const range = source.dimension.heightRange,
      span = LEAF_ABSORPTION_CONFIG.maxRadius - LEAF_ABSORPTION_CONFIG.minRadius;
    for (
      let ray = 0;
      ray < LEAF_ABSORPTION_CONFIG.scanRays &&
      rayBudget > 0 &&
      activeLeafGroups(source.id) < LEAF_ABSORPTION_CONFIG.maxGroupsPerStorm;
      ray++
    ) {
      if (!claimCatalystAttempt(source)) break;
      rayBudget--;
      const n = state.cursor++,
        fraction = (n * 0.61803398875) % 1,
        radius = LEAF_ABSORPTION_CONFIG.minRadius + Math.sqrt(fraction) * span,
        angle = n * GOLDEN_ANGLE + (source.id.length % 31) * 0.17;
      const origin = {
        x: source.location.x + Math.cos(angle) * radius,
        y: Math.min(range.max - 1, source.location.y + 48),
        z: source.location.z + Math.sin(angle) * radius,
      };
      if (origin.y < range.min || !source.dimension.isChunkLoaded(origin)) continue;
      try {
        const hit = (countRuntimeOperation("raycasts"),
        source.dimension.getBlockFromRay(
          origin,
          { x: 0, y: -1, z: 0 },
          {
            maxDistance: Math.min(192, origin.y - range.min),
            includeLiquidBlocks: false,
            includePassableBlocks: true,
          },
        ))?.block;
        if (isLeafBlock(hit) && (!isCatalystState(source) || withinBodyBlock(source, hit)))
          enqueueLeafGroup(source, hit);
      } catch (error) {
        reportCaughtError("clusters/floatingChunks", "discover leaf canopy", error, {
          cooldownTicks: 100,
          details: { stormId: source.id },
        });
      }
    }
  }
  for (const id of [...leafScanState.keys()]) if (!alive.has(id)) leafScanState.delete(id);
  if (!sources.length) leafSourceCursor = 0;
};
const finishLeafJob = (index: number): void => {
  const [job] = leafJobs.splice(index, 1);
  if (job) for (const key of job.reservationKeys) reservedBlocks.delete(key);
  if (leafCursor >= leafJobs.length) leafCursor = 0;
};
const processLeafOperation = (job: LeafJob): boolean => {
  if (job.index >= job.offsets.length) return true;
  if (deferUnloadedJob(job)) return false;
  const offset = job.offsets[job.index++],
    block = terrainAt(
      job.dimension,
      job.center.x + offset.x,
      job.center.y + offset.y,
      job.center.z + offset.z,
    );
  if (!isLeafBlock(block)) return job.index >= job.offsets.length;
  let entity: Entity | undefined;
  try {
    entity = createForSource(job.source, block, { x: block.x + 0.5, y: block.y, z: block.z + 0.5 });
  } catch (error) {
    reportCaughtError("clusters/floatingChunks", "convert leaf debris", error, { cooldownTicks: 40 });
    return true;
  }
  if (!entity) return job.index >= job.offsets.length;
  try {
    entity.addTag("decayed:leaf_debris");
  } catch (error) {
    reportCaughtError("clusters/floatingChunks", "tag leaf debris", error, { cooldownTicks: 100 });
  }
  if (!job.leader) {
    job.leader = entity;
    job.leaderOffset = offset;
    setClusterPullOwner(entity, "vortex", job.sourceId);
    markClusterActivated(entity);
    leafGroups.set(entity.id, {
      leader: entity,
      source: job.source,
      sourceId: job.sourceId,
      born: system.currentTick,
    });
  } else {
    const root = job.leaderOffset!;
    registerGluedChild(job.leader, entity, {
      x: offset.x - root.x,
      y: offset.y - root.y,
      z: offset.z - root.z,
    });
  }
  job.spawned++;
  return job.index >= job.offsets.length;
};
const cleanupLeafGroups = (): void => {
  for (const [id, group] of [...leafGroups]) {
    if (!validEntity(group.leader)) {
      leafGroups.delete(id);
      continue;
    }
    if (
      !validEntity(group.source) ||
      group.source.dimension.id !== group.leader.dimension.id ||
      system.currentTick - group.born > LEAF_ABSORPTION_CONFIG.timeoutTicks
    ) {
      consumeClusterGroup(group.leader);
      leafGroups.delete(id);
    }
  }
};
const processLeafJobs = (): number => {
  discoverLeaves();
  cleanupLeafGroups();
  const budget = CLUSTER_WATCHDOG_LIMITS_ENABLED
    ? LEAF_ABSORPTION_CONFIG.operationsPerTick
    : leafJobs.reduce((total, job) => total + Math.max(0, job.offsets.length - job.index), 0);
  let operations = budget;
  for (let index = leafJobs.length - 1; index >= 0; index--) {
    const job = leafJobs[index];
    if (
      job.source.id !== job.sourceId ||
      !activeLeafSource(job.source) ||
      job.dimension.id !== job.source.dimension.id ||
      (job.leader && !validEntity(job.leader))
    )
      finishLeafJob(index);
  }
  while (operations > 0 && leafJobs.length) {
    if (leafCursor >= leafJobs.length) leafCursor = 0;
    operations--;
    if (processLeafOperation(leafJobs[leafCursor])) finishLeafJob(leafCursor);
    else leafCursor++;
  }
  return CLUSTER_WATCHDOG_LIMITS_ENABLED ? budget - operations : 0;
};

/** Starts randomized autonomous body schedules and removes timers for inactive bodies. */
const scheduleWaves = (): void => {
  const tick = system.currentTick,
    sources = [...(cache.mainStormDragons ?? []), ...(cache.commandedWithers ?? [])].filter((source) =>
      activeBodySource(source),
    );
  if (!sources.length) {
    nextWaveTick.clear();
    surfaceStates.clear();
    return;
  }
  const activeIds = new Set<string>();
  for (const id of catalystOutput.keys())
    if (!sources.some((source) => source.id === id && isCatalystState(source))) catalystOutput.delete(id);
  for (const source of sources) {
    activeIds.add(source.id);
    if (!nearSurface(source)) continue;
    const progress = clusterPhaseProgress(source),
      commandedStage = isCatalystState(source)
        ? normalizeCommandedStage(getComponentValue(source, "minecraft:mark_variant"))
        : 40,
      earlyCommanded = isCatalystState(source) && commandedStage < 16,
      spec: WaveSpec = {
        ...SPAWN_CONFIG.body,
        groups: earlyCommanded ? SPAWN_CONFIG.body.groups * 3 : SPAWN_CONFIG.body.groups,
        singles: earlyCommanded ? SPAWN_CONFIG.body.singles * 3 : SPAWN_CONFIG.body.singles,
        interval: isCatalystState(source) ? CATALYST_CLUSTER_CONFIG.interval : Math.round(60 - 40 * progress),
        intervalVariance: 5,
      };
    let next = nextWaveTick.get(source.id);
    if (commandedStage === 39) {
      spec.groups = 8;
      spec.singles = 2;
      spec.staggerMin = 2;
      spec.staggerMax = 6;
    }
    if (next === undefined) {
      nextWaveTick.set(source.id, tick + randomWaveInterval(spec));
      scheduleWave(source, spec);
      continue;
    }
    if (tick < next) continue;
    nextWaveTick.set(source.id, tick + randomWaveInterval(spec));
    scheduleWave(source, spec);
  }
  for (const id of nextWaveTick.keys()) if (!activeIds.has(id)) nextWaveTick.delete(id);
  for (const id of surfaceStates.keys()) if (!activeIds.has(id)) surfaceStates.delete(id);
};

/** Processes schedules and extraction jobs under fixed per-tick budgets. */
const processJobs = (): void => {
  scheduleWaves();
  processScheduledSpawns();
  const leafOperations = processLeafJobs();
  for (let index = jobs.length - 1; index >= 0; index--) {
    const job = jobs[index],
      center = { x: job.center.x + 0.5, y: job.center.y + 0.5, z: job.center.z + 0.5 };
    if (
      job.source.id !== job.sourceId ||
      !validSource(job.source, job.sourceMode) ||
      job.source.dimension.id !== job.dimension.id ||
      (job.leader && !validEntity(job.leader)) ||
      (job.sourceMode === "vortex" && !withinBodyRadius(job.source, center))
    )
      finishJob(index);
  }
  let operations = CLUSTER_WATCHDOG_LIMITS_ENABLED
    ? Math.max(0, SPAWN_CONFIG.operationsPerTick - leafOperations)
    : jobs.reduce((total, job) => total + Math.max(0, job.offsets.length - job.index), 0);
  while (operations-- > 0 && jobs.length) {
    if (cursor >= jobs.length) cursor = 0;
    if (processOperation(jobs[cursor])) finishJob(cursor);
    else cursor++;
  }
  if (isRuntimeProfileEnabled())
    for (const [scope, queue] of [
      ["clusters/extraction", jobs],
      ["clusters/small-extraction", smallJobs],
      ["clusters/leaf-extraction", leafJobs],
    ] as const) {
      setRuntimeGauge(scope, "queueDepth", queue.length);
      setRuntimeGauge(
        scope,
        "queueDelayTicks",
        queue.reduce(
          (age, job) => Math.max(age, system.currentTick - (job.queuedAt ?? system.currentTick)),
          0,
        ),
      );
    }
};

/** Starts the terrain-cluster summoning queue once. */
export const startTerrainClusterJobs = (): void => {
  if (started) return;
  started = true;
  scheduleInterval("clusters/floatingChunks", "cluster", processJobs, SPAWN_CONFIG.jobTickInterval, 80);
  scheduleInterval("clusters/terrainImpact", "cluster", processTerrainImpacts, 1, 75);
  scheduleInterval(
    "clusters/smallIndividuals",
    "clusterSmall",
    () => {
      processSmallIndividualClusters();
    },
    SMALL_INDIVIDUAL_CLUSTER_CONFIG.interval,
    85,
  );
};

/** Returns extraction jobs plus delayed spawn entries waiting to become jobs. */
export const getPendingClusterJobCount = (): number =>
  jobs.length +
  smallJobs.length +
  leafJobs.length +
  scheduledSpawns.length +
  terrainImpacts.length +
  terrainCreations.length;
export const getSmallIndividualClusterWorkload = () => ({
  jobs: smallJobs.length,
  queueLimit: SMALL_INDIVIDUAL_CLUSTER_CONFIG.queueLimit,
  sliceMs: SMALL_INDIVIDUAL_CLUSTER_CONFIG.sliceMs,
});
export const getLeafAbsorptionWorkload = () => ({
  jobs: leafJobs.length,
  groups: leafGroups.size,
  trackedStorms: leafScanState.size,
});

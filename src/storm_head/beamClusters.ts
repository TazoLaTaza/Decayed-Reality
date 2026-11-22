import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { syncBeamLight,cleanupBeamLights } from "./beamLighting.js";
import { runConstructionSlice } from "../clusters/constructionBudget.js";
import { CLUSTER_WATCHDOG_LIMITS_ENABLED, getSchedulerHealth } from "../core/Scheduler.js";
import { isGrassTerrain,isDestroyerClusterSource } from "../clusters/variantSelection.js";
import { commandedHeadOwner } from "./commandedHeads.js";
import { clusterPhaseProgress } from "../clusters/phaseProgress.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { system } from "@minecraft/server";
import type { Block, BlockRaycastHit, Entity, Vector3 } from "@minecraft/server";
import { BEAM_CLUSTER_ACTIVATION_TICKS, SPAWN_CONFIG, TERRAIN_CLUSTER_CONFIG,terrainClusterImpactSpec } from "../clusters/clusterConfig.js";
import { isClusterPullable, markTerrainCluster, registerGluedChild, setClusterPullOwner } from "../clusters/clusterData.js";
import { createTerrainClusterShape } from "../clusters/clusterShape.js";
import { createForSource,claimCatalystAttempt,explodeTerrainExtraction,queueTerrainClusterImpact, selectTerrainCluster } from "../clusters/floatingChunks.js";
import { cache } from "../clusters/cache.js";
import { constructionWeight, isTerrainClusterSourceBlock,isTerrainGroundBlock } from "../systems/constructionBlocks.js";
import { BEAM_CFG, BEAM_VISUAL_CFG, GROUND_BEAM_CFG } from "./config.js";
import { beamRadiusAt, relockGeneratedCluster } from "./beamController.js";
import { clamp, closestRayT, dist, lerp, pointOnRay } from "./math.js";
import { collectBeamSources, makeBeamSource } from "./source.js";
import type { BeamSourceData } from "./source.js";
import { acknowledgeHeadStructureConversion, recordHeadStructureContact } from "./structureTargets.js";
import { headStates } from "./state.js";
import { isClusterSourceBlockType } from "../clusters/sourceEligibility.js";

const GLUED_CHANCE = 0.42;
const nextSpawn = new Map<string, number>();
type PendingCapture = {
  cluster: Entity;
  source: Entity;
  dueTick: number;
  attempts: number;
  expires: number;
  active?: boolean;
};
type SpawnJob = {
  source: Entity;
  offsets: { x: number; z: number }[];
  index: number;
  spawned: number;
  visited: Set<string>;
  startedTick: number;
  construction: boolean;
};
type BeamContact = {
  block?: Block;
  point: Vector3;
  normal?: Vector3;
  distance: number;
  tick: number;
  origin: Vector3;
  direction: Vector3;
  dimension: string;
  maxDistance: number;
  rayDistance: number;
};
type BeamVisualState = { distance: number; lastSynced: number };
type SweepState = { lastContact?: Vector3; nextSweepTick: number; recent: Map<string, number> };
type BeamRejectReason =
  | "cooldown"
  | "missingContact"
  | "invalidBlock"
  | "outsideBeam"
  | "duplicate"
  | "spawnFailed"
  | "terrainBudget"
  | "invalidSource"
  | "staleJob";
const pendingCaptures = new Map<string, PendingCapture>();
const spawnJobs = new Map<string, SpawnJob>();
const beamContacts = new Map<string, BeamContact>();
const beamVisuals = new Map<string, BeamVisualState>();
const sweepStates = new Map<string, SweepState>();
const generalBudgetCarry = new Map<string, number>();
const CAPTURES_PER_TICK = 8,
  MISS_RETRY_TICKS = 2,
  DIAG_WINDOW_TICKS = 200,
  STALE_JOB_TICKS = 80;
const newRejects = (): Record<BeamRejectReason, number> => ({
  cooldown: 0,
  missingContact: 0,
  invalidBlock: 0,
  outsideBeam: 0,
  duplicate: 0,
  spawnFailed: 0,
  terrainBudget: 0,
  invalidSource: 0,
  staleJob: 0,
});
let modelTick = -1,
  modelsThisTick = 0,
  lastGenerationTick = -1;
const claimBeamModel = (): boolean => {
  if (modelTick !== system.currentTick) {
    modelTick = system.currentTick;
    modelsThisTick = 0;
  }
  if (modelsThisTick >= GROUND_BEAM_CFG.terrainModelsPerTick) return false;
  modelsThisTick++;
  return true;
};
let sourceCursor = 0,
  visualContactCursor = 0,
  diagStart = 0,
  diagAttempts = 0,
  diagSucceeded = 0,
  lastAttemptTick = -1,
  lastSuccessTick = -1,
  diagRejected = newRejects();
const rollDiagnostics = (): void => {
  const tick = system.currentTick;
  if (!diagStart) diagStart = tick;
  else if (tick - diagStart >= DIAG_WINDOW_TICKS) {
    diagStart = tick;
    diagAttempts = 0;
    diagSucceeded = 0;
    diagRejected = newRejects();
  }
};
const recordAttempt = (): void => {
  rollDiagnostics();
  diagAttempts++;
  lastAttemptTick = system.currentTick;
};
const recordSuccess = (): void => {
  rollDiagnostics();
  diagSucceeded++;
  lastSuccessTick = system.currentTick;
};
const recordReject = (reason: BeamRejectReason): void => {
  rollDiagnostics();
  diagRejected[reason]++;
};
const ignored = new Set([
  "minecraft:air",
  "minecraft:cave_air",
  "minecraft:void_air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
  "minecraft:fire",
  "minecraft:bedrock",
  "minecraft:barrier",
  "minecraft:structure_void",
  "minecraft:short_grass",
  "minecraft:tall_grass",
  "minecraft:fern",
  "minecraft:large_fern",
  "minecraft:vines",
  "minecraft:weeping_vines",
  "minecraft:twisting_vines",
  "minecraft:cave_vines",
  "minecraft:dandelion",
  "minecraft:poppy",
  "minecraft:blue_orchid",
  "minecraft:allium",
  "minecraft:azure_bluet",
  "minecraft:red_tulip",
  "minecraft:orange_tulip",
  "minecraft:white_tulip",
  "minecraft:pink_tulip",
  "minecraft:oxeye_daisy",
  "minecraft:cornflower",
  "minecraft:lily_of_the_valley",
  "minecraft:wither_rose",
  "minecraft:sugar_cane",
  "minecraft:bamboo",
  "minecraft:kelp",
  "minecraft:seagrass",
]);
const valid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("storm_head/beamClusters", "return !!entity?.isValid at source line 15", error);
    return false;
  }
};
const randomInt = (min: number, max: number): number => min + Math.floor(Math.random() * (max - min + 1));
const solid = (block: Block | undefined): block is Block =>
  !!block &&
  !block.isAir &&
  !block.isLiquid &&
  isClusterSourceBlockType(block.typeId) &&
  !ignored.has(block.typeId);
const clusterBudget = (): number =>
  Math.max(1, Math.round(GROUND_BEAM_CFG.baseClusters * GROUND_BEAM_CFG.outputMultiplier));
const generalClusterBudget = (id: string): number => {
  const target = clusterBudget() * GROUND_BEAM_CFG.generalOutputScale,
    whole = Math.floor(target),
    fraction = target - whole,
    carry = (generalBudgetCarry.get(id) ?? 0) + fraction,
    extra = carry >= 1 ? 1 : 0;
  generalBudgetCarry.set(id, carry - extra);
  return Math.max(1, whole + extra);
};
const terrainPhaseSource = (source: Entity): Entity => {
  const commanded = commandedHeadOwner(source);
  if (commanded) return commanded;
  const stormId = headStates.get(source.id)?.stormId;
  return stormId ? (cache.stormDragonDataById.get(stormId)?.entity ?? source) : source;
};
const sweepState = (id: string): SweepState => {
  let state = sweepStates.get(id);
  if (!state) {
    state = { nextSweepTick: 0, recent: new Map() };
    sweepStates.set(id, state);
  }
  return state;
};
const contactKey = (block: Block): string => {
  const size = GROUND_BEAM_CFG.contactDedupeCell;
  return `${Math.floor(block.x / size)}|${Math.floor(block.y / size)}|${Math.floor(block.z / size)}`;
};
const pruneRecent = (state: SweepState, tick = system.currentTick): void => {
  for (const [key, until] of state.recent) if (tick >= until) state.recent.delete(key);
};
const rememberContactSuccess = (id: string, block: Block): void => {
  const state = sweepState(id),
    key = contactKey(block);
  pruneRecent(state);
  state.recent.set(key, system.currentTick + GROUND_BEAM_CFG.contactDedupeTicks);
  while (state.recent.size > GROUND_BEAM_CFG.contactHistoryLimit)
    state.recent.delete(state.recent.keys().next().value!);
};

const offsets = (multiplier = 1, budget = clusterBudget()): { x: number; z: number }[] => {
  const out: { x: number; z: number }[] = [];
  for (let x = -GROUND_BEAM_CFG.radius; x <= GROUND_BEAM_CFG.radius; x++)
    for (let z = -GROUND_BEAM_CFG.radius; z <= GROUND_BEAM_CFG.radius; z++)
      if ((x !== 0 || z !== 0) && x * x + z * z <= GROUND_BEAM_CFG.radius ** 2) out.push({ x, z });
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  const count = Math.min(out.length + 1, Math.max(1, budget * Math.max(1, Math.floor(multiplier))));
  return [{ x: 0, z: 0 }, ...out.slice(0, count - 1)];
};

const findSurface = (
  source: BeamSourceData,
  x: number,
  z: number,
  startY: number,
  constructionOnly = false,
): Block | undefined => {
  const dimension = source.entity.dimension,
    range = dimension.heightRange;
  let fallback: Block | undefined;
  for (let i = 0; i <= GROUND_BEAM_CFG.surfaceScan * 2; i++) {
    const y = startY + (i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2)),
      point = { x, y, z };
    if (y < range.min || y >= range.max || !dimension.isChunkLoaded(point)) continue;
    try {
      const block = (countRuntimeOperation("blockQueries"), dimension.getBlock(point));
      if (!solid(block) || !onBeamPath(source, block)) continue;
      if (constructionWeight(block.typeId) > 0) return block;
      if (!constructionOnly && !fallback) {
        fallback = block;
        break;
      }
    } catch (error) {
      reportCaughtError("storm_head/beamClusters", "sample beam impact column", error, {
        cooldownTicks: 100,
      });
      return undefined;
    }
  }
  return fallback;
};

const queueCapture = (cluster: Entity, source: Entity): void => {
  const owner = terrainPhaseSource(source);
  if (owner.id !== source.id)
    (countRuntimeOperation("dynamicWrites"), cluster.setDynamicProperty("decayed:beam_body_owner", owner.id));
  (countRuntimeOperation("dynamicWrites"),
    cluster.setDynamicProperty("decayed:beam_capture_until", system.currentTick + 200));
  pendingCaptures.set(cluster.id, {
    cluster,
    source,
    dueTick: system.currentTick + 1,
    attempts: 0,
    expires: system.currentTick + 200,
  });
};
const tickPendingCaptures = (): BeamSourceData[] | undefined => {
  let sources: BeamSourceData[] | undefined;
  const finish = (id: string, pending: PendingCapture): void => {
    pendingCaptures.delete(id);
    if (valid(pending.cluster))
      try {
        (countRuntimeOperation("dynamicWrites"),
          pending.cluster.setDynamicProperty("decayed:beam_capture_until", undefined));
      } catch (error) {
        reportCaughtError("storm_head/beamClusters", "clear terminal pending capture", error);
      }
  };
  let processed = 0;
  const limit = CLUSTER_WATCHDOG_LIMITS_ENABLED ? CAPTURES_PER_TICK : Math.min(32, pendingCaptures.size);
  for (const [id, pending] of pendingCaptures) {
    if (
      !valid(pending.cluster) ||
      !valid(pending.source) ||
      pending.cluster.dimension.id !== pending.source.dimension.id
    ) {
      finish(id, pending);
      continue;
    }
    if (system.currentTick < pending.dueTick) continue;
    if (++processed > limit) break;
    if (system.currentTick >= pending.expires || !valid(pending.cluster)) {
      finish(id, pending);
      continue;
    }
    if (!isClusterPullable(pending.cluster)) {
      pending.dueTick = system.currentTick + 4;
      continue;
    }
    sources ??= collectBeamSources();
    if (!pending.active) {
      pending.active = true;
      pending.expires = system.currentTick + 40;
      (countRuntimeOperation("dynamicWrites"),
        pending.cluster.setDynamicProperty("decayed:beam_capture_until", pending.expires));
    }
    if (relockGeneratedCluster(pending.cluster, pending.source, sources)) {
      finish(id, pending);
      continue;
    }
    pending.attempts++;
    if (pending.attempts >= 5) finish(id, pending);
    else pending.dueTick = system.currentTick + 8;
  }
  return sources;
};

const decorate = (cluster: Entity, source: Entity): void => {
  for (const tag of ["beam_ground_cluster", "beam", "sm", "non_absorb"])
    try {
      if (!cluster.hasTag(tag)) cluster.addTag(tag);
    } catch (error) {
      reportCaughtError(
        "storm_head/beamClusters",
        "if(!cluster.hasTag(tag))cluster.addTag(tag) at source line 39",
        error,
      );
    }
  try {
    (countRuntimeOperation("dynamicWrites"), cluster.setDynamicProperty("headId", source.id));
    (countRuntimeOperation("dynamicWrites"), cluster.setDynamicProperty("headAbsorbId", source.id));
  } catch (error) {
    reportCaughtError(
      "storm_head/beamClusters",
      'cluster.setDynamicProperty("headId",source.id);cluster.setDynamicProperty("headAbsorbId",source.id) at source line 40',
      error,
    );
  }
};

/** Creates one terrain-volume cluster or the existing canonical/glued beam cluster. */
const spawnCluster = (
  source: BeamSourceData,
  block: Block,
  constructionOnly = false,
  terrainCluster = false,
  groupedOverride?: boolean,
): Entity | undefined => {
  if (terrainCluster) {
    if (constructionOnly || !isTerrainClusterSourceBlock(block.typeId)) return undefined;
    const selection = selectTerrainCluster(terrainPhaseSource(source.entity), block, true);
    if (!selection) return spawnCluster(source, block, false, false, false);
    if (selection.kind) return spawnCluster(source, block, false, false, selection.kind === "glue");
    const sourceType = block.typeId,
      { shape: shapeVariant, flatVariant } = selection,
      placement = terrainClusterImpactSpec(shapeVariant, flatVariant),
      cluster = createForSource(
        terrainPhaseSource(source.entity),
        block,
        {
          x: block.x + 0.5 - placement.anchor.x,
          y: block.y + 1 - placement.topOffset,
          z: block.z + 0.5 - placement.anchor.z,
        },
        BEAM_CLUSTER_ACTIVATION_TICKS,
      );
    if (!cluster) return undefined;
    cluster.setRotation({ x: 0, y: 0 });
    markTerrainCluster(
      cluster,
      shapeVariant,
      sourceType,
      flatVariant,
      isDestroyerClusterSource(terrainPhaseSource(source.entity)),
    );
    setClusterPullOwner(cluster, "beam", source.entity.id);
    decorate(cluster, source.entity);
    queueTerrainClusterImpact(cluster, block.location, shapeVariant, sourceType, flatVariant);
    if (isTerrainGroundBlock(sourceType)) explodeTerrainExtraction(cluster, block.dimension, block.location);
    queueCapture(cluster, source.entity);
    return cluster;
  }
  if (
    isGrassTerrain(block.typeId) &&
    groupedOverride !== false &&
    !isDestroyerClusterSource(terrainPhaseSource(source.entity))
  )
    return undefined;
  const grouped = groupedOverride ?? Math.random() < GLUED_CHANCE;
  const terrainExplosion = !constructionOnly && isTerrainGroundBlock(block.typeId),
    center = block.location;
  const requested = grouped
    ? randomInt(SPAWN_CONFIG.beam.minMembers, Math.min(4, SPAWN_CONFIG.beam.maxMembers))
    : 1;
  const seed =
    ((block.x * 73856093) ^
      (block.y * 19349663) ^
      (block.z * 83492791) ^
      system.currentTick ^
      (source.entity.id.length * 2654435761)) |
    0;
  const shape = grouped
    ? createTerrainClusterShape(block.dimension, block.location, requested, SPAWN_CONFIG.beam.radius, seed)
    : [{ x: 0, y: 0, z: 0, d2: 0 }];
  if (!shape.length) return undefined;
  let leader: Entity | undefined, root: { x: number; y: number; z: number } | undefined;
  for (const offset of shape) {
    const point = { x: block.x + offset.x, y: block.y + offset.y, z: block.z + offset.z },
      range = block.dimension.heightRange;
    if (point.y < range.min || point.y >= range.max || !block.dimension.isChunkLoaded(point)) continue;
    let terrain: Block | undefined;
    try {
      terrain =
        (countRuntimeOperation("blockQueries"),
        block.dimension.getBlock({ x: block.x + offset.x, y: block.y + offset.y, z: block.z + offset.z }));
    } catch (error) {
      reportCaughtError(
        "storm_head/beamClusters",
        "terrain=block.dimension.getBlock({x:block.x+offset.x,y:block.y+offset.y,z:block.z+offset.z}) at source line 52",
        error,
      );
    }
    if (
      !solid(terrain) ||
      (isGrassTerrain(terrain.typeId) &&
        groupedOverride !== false &&
        !isDestroyerClusterSource(terrainPhaseSource(source.entity))) ||
      (constructionOnly && constructionWeight(terrain.typeId) === 0)
    )
      continue;
    const leaf = /_leaves$/.test(terrain.typeId),
      cluster = createForSource(
        terrainPhaseSource(source.entity),
        terrain,
        undefined,
        BEAM_CLUSTER_ACTIVATION_TICKS,
      );
    if (!cluster) continue;
    if (leaf)
      try {
        cluster.addTag("decayed:leaf_debris");
      } catch (error) {
        reportCaughtError("storm_head/beamClusters", "tag beam leaf debris", error, { cooldownTicks: 100 });
      }
    if (!leader) {
      leader = cluster;
      root = offset;
      setClusterPullOwner(cluster, "beam", source.entity.id);
    } else if (root)
      registerGluedChild(leader, cluster, {
        x: offset.x - root.x,
        y: offset.y - root.y,
        z: offset.z - root.z,
      });
    decorate(cluster, source.entity);
  }
  if (!leader) return undefined;
  setClusterPullOwner(leader, "beam", source.entity.id);
  if (terrainExplosion) explodeTerrainExtraction(leader, block.dimension, center);
  queueCapture(leader, source.entity);
  return leader;
};

const hitPoint = (hit: BlockRaycastHit): Vector3 => ({
  x: hit.block.x + (hit.faceLocation?.x ?? 0.5),
  y: hit.block.y + (hit.faceLocation?.y ?? 0.5),
  z: hit.block.z + (hit.faceLocation?.z ?? 0.5),
});
export const getBeamTerrainContact = (source: BeamSourceData, maxAge = 0): BeamContact => {
  const cached = beamContacts.get(source.entity.id),
    tick = system.currentTick,
    dimension = source.entity.dimension.id,
    rayDistance = Math.min(source.maxDistance, GROUND_BEAM_CFG.maxDistance);
  if (
    cached &&
    tick - cached.tick <= maxAge &&
    cached.dimension === dimension &&
    cached.maxDistance === source.maxDistance &&
    cached.rayDistance === rayDistance &&
    cached.block?.isValid !== false &&
    dist(cached.origin, source.origin) < 0.01 &&
    dist(cached.direction, source.direction) < 0.001
  )
    return cached;
  let hit: BlockRaycastHit | undefined;
  try {
    hit =
      (countRuntimeOperation("raycasts"),
      source.entity.dimension.getBlockFromRay(source.origin, source.direction, {
        maxDistance: rayDistance,
        includeLiquidBlocks: false,
        includePassableBlocks: false,
      }));
  } catch (error) {
    reportCaughtError("storm_head/beamClusters", "raycast beam terrain", error, { cooldownTicks: 100 });
  }
  const block = hit?.block,
    point = hit ? hitPoint(hit) : pointOnRay(source.origin, source.direction, source.maxDistance),
    distance = block
      ? clamp(closestRayT(point, source.origin, source.direction), 0, source.maxDistance)
      : source.maxDistance;
  const face = String(hit?.face),
    normal =
      face === "Up"
        ? { x: 0, y: 1, z: 0 }
        : face === "Down"
          ? { x: 0, y: -1, z: 0 }
          : face === "East"
            ? { x: 1, y: 0, z: 0 }
            : face === "West"
              ? { x: -1, y: 0, z: 0 }
              : face === "South"
                ? { x: 0, y: 0, z: 1 }
                : { x: 0, y: 0, z: -1 };
  const contact = {
    block,
    point,
    normal,
    distance,
    tick,
    origin: { ...source.origin },
    direction: { ...source.direction },
    dimension,
    maxDistance: source.maxDistance,
    rayDistance,
  };
  beamContacts.set(source.entity.id, contact);
  return contact;
};
const groundHit = (source: BeamSourceData): Block | undefined => {
  const contact = getBeamTerrainContact(source);
  return contact.block?.isValid && source.entity.dimension.isChunkLoaded(contact.point)
    ? contact.block
    : undefined;
};
const onBeamPath = (source: BeamSourceData, block: Block): boolean => {
  const point = { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 },
    t = closestRayT(point, source.origin, source.direction);
  return (
    t >= -BEAM_CFG.clusterCaptureMargin &&
    t <= source.length + BEAM_CFG.clusterCaptureMargin &&
    dist(point, pointOnRay(source.origin, source.direction, t)) <=
      beamRadiusAt(source, t) + BEAM_CFG.clusterCaptureMargin
  );
};
const finishJob = (id: string, job: SpawnJob): void => {
  spawnJobs.delete(id);
  nextSpawn.set(
    id,
    system.currentTick +
      (job.spawned > 0
        ? Math.max(
            1,
            Math.round(
              randomInt(GROUND_BEAM_CFG.cooldownMin, GROUND_BEAM_CFG.cooldownMax) *
                (1.5 - clusterPhaseProgress(terrainPhaseSource(job.source))),
            ),
          )
        : MISS_RETRY_TICKS),
  );
};
const processJob = (id: string, job: SpawnJob): void => {
  if (!claimCatalystAttempt(terrainPhaseSource(job.source))) return;
  const source = makeBeamSource(job.source);
  if (!source) {
    recordReject("invalidSource");
    finishJob(id, job);
    return;
  }
  const base = groundHit(source),
    offset = job.offsets[job.index++];
  recordAttempt();
  if (!base) recordReject("missingContact");
  else {
    recordHeadStructureContact(job.source, base.location);
    const construction = constructionWeight(base.typeId) > 0;
    {
      const block =
        (job.index % 2 === 1 && solid(base)
          ? base
          : findSurface(source, base.x + offset.x, base.z + offset.z, base.y, construction)) ??
        (solid(base) ? base : undefined);
      if (!block) recordReject("invalidBlock");
      else if (block !== base && !onBeamPath(source, block)) recordReject("outsideBeam");
      else {
        const key = `${block.x}|${block.y}|${block.z}`;
        if (job.visited.has(key)) recordReject("duplicate");
        else {
          job.visited.add(key);
          const location = { ...block.location },
            terrainCandidate =
              !construction &&
              isTerrainClusterSourceBlock(block.typeId) &&
              ((isGrassTerrain(block.typeId) && isDestroyerClusterSource(terrainPhaseSource(job.source))) ||
                Math.random() < TERRAIN_CLUSTER_CONFIG.spawnChance);
          const terrain = terrainCandidate && claimBeamModel();
          if (terrainCandidate && !terrain) recordReject("terrainBudget");
          if (spawnCluster(source, block, construction, terrain, construction ? undefined : false)) {
            job.spawned++;
            beamContacts.delete(id);
            recordSuccess();
            rememberContactSuccess(id, block);
            acknowledgeHeadStructureConversion(job.source, location);
          } else recordReject("spawnFailed");
        }
      }
    }
  }
  if (job.index >= job.offsets.length) finishJob(id, job);
};
const startOneDueJob = (sources: BeamSourceData[]): void => {
  if (!sources.length || spawnJobs.size >= GROUND_BEAM_CFG.maxJobs) {
    sourceCursor = 0;
    return;
  }
  const tick = system.currentTick;
  for (let checked = 0; checked < Math.min(16, sources.length); checked++) {
    const source = sources[(sourceCursor + checked) % sources.length],
      id = source.entity.id;
    if (spawnJobs.has(id)) continue;
    const state = sweepState(id),
      contact = getBeamTerrainContact(source),
      normalReady = tick >= (nextSpawn.get(id) ?? 0);
    pruneRecent(state, tick);
    const moved =
        !!contact.block &&
        !!state.lastContact &&
        dist(contact.point, state.lastContact) >= GROUND_BEAM_CFG.sweepContactDistance,
      sweepReady = moved && tick >= state.nextSweepTick;
    if (!normalReady && !sweepReady) {
      recordReject("cooldown");
      continue;
    }
    sourceCursor = (sourceCursor + checked + 1) % sources.length;
    const base = contact.block;
    if (!base?.isValid || !source.entity.dimension.isChunkLoaded(contact.point)) {
      recordReject("missingContact");
      if (normalReady) nextSpawn.set(id, tick + MISS_RETRY_TICKS);
      continue;
    }
    const construction = constructionWeight(base.typeId) > 0;
    state.lastContact = { ...contact.point };
    state.nextSweepTick = tick + GROUND_BEAM_CFG.sweepCooldown;
    recordHeadStructureContact(source.entity, base.location);
    const multiplier = construction ? GROUND_BEAM_CFG.constructionMultiplier : 1,
      budget = construction ? clusterBudget() : generalClusterBudget(id);
    spawnJobs.set(id, {
      source: source.entity,
      offsets: offsets(multiplier, budget),
      index: 0,
      spawned: 0,
      visited: new Set<string>(),
      startedTick: tick,
      construction,
    });
    return;
  }
  sourceCursor = (sourceCursor + 1) % sources.length;
};

/** Immediate developer-command entry point. Automatic generation uses sliced jobs. */
export const summonGroundClusters = (sourceEntity: Entity): number => {
  const source = makeBeamSource(sourceEntity);
  if (!source) return 0;
  const base = groundHit(source);
  if (!base) return 0;
  let count = 0;
  const construction = constructionWeight(base.typeId) > 0;
  for (const offset of offsets(construction ? GROUND_BEAM_CFG.constructionMultiplier : 1)) {
    const block = findSurface(source, base.x + offset.x, base.z + offset.z, base.y, construction);
    if (block && onBeamPath(source, block) && spawnCluster(source, block, construction)) count++;
  }
  return count;
};

const BEAM_DISTANCE_PROPERTY = "decayed:beam_distance";
let lightingCursor = 0;
const supportsBeamDistance = (entity: Entity): boolean => {
  try {
    return typeof entity.getProperty(BEAM_DISTANCE_PROPERTY as never) === "number";
  } catch {
    return false;
  }
};
const cachedVisualContact = (source: BeamSourceData): BeamContact | undefined => {
  const contact = beamContacts.get(source.entity.id);
  return contact && system.currentTick - contact.tick <= BEAM_VISUAL_CFG.contactMaxAge ? contact : undefined;
};
export const tickBeamVisualContacts = (maxSources = 1): void => {
  const sources = collectBeamSources().filter((source) => supportsBeamDistance(source.entity));
  if (!sources.length) {
    visualContactCursor = 0;
    return;
  }
  const count = Math.min(sources.length, Math.max(1, Math.floor(maxSources)));
  for (let i = 0; i < count; i++) getBeamTerrainContact(sources[(visualContactCursor + i) % sources.length]);
  visualContactCursor = (visualContactCursor + count) % sources.length;
};
const syncBeamVisualLength = (cachedOnly: boolean): void => {
  const sources = collectBeamSources(),
    alive = new Set(sources.map((source) => source.entity.id));
  for (let i = 0; i < sources.length; i++) {
    const source = sources[(lightingCursor + i) % sources.length];
    if (!supportsBeamDistance(source.entity)) continue;
    const existing = beamVisuals.get(source.entity.id),
      contact = cachedOnly ? cachedVisualContact(source) : getBeamTerrainContact(source),
      target = clamp(
        contact?.distance ?? existing?.distance ?? source.maxDistance,
        BEAM_VISUAL_CFG.minDistance,
        source.maxDistance,
      );
    syncBeamLight(
      source.entity.id,
      source.entity.dimension,
      contact,
      source.entity,
      terrainPhaseSource(source.entity).id,
    );
    const distance = existing
      ? lerp(
          existing.distance,
          target,
          target < existing.distance ? BEAM_VISUAL_CFG.shrinkAlpha : BEAM_VISUAL_CFG.extendAlpha,
        )
      : target;
    const state = existing ?? { distance, lastSynced: Number.NaN };
    state.distance = distance;
    beamVisuals.set(source.entity.id, state);
    if (
      Number.isFinite(state.lastSynced) &&
      Math.abs(state.lastSynced - distance) < BEAM_VISUAL_CFG.syncEpsilon
    )
      continue;
    try {
      (countRuntimeOperation("propertyWrites"),
        source.entity.setProperty(BEAM_DISTANCE_PROPERTY as never, distance as never));
      state.lastSynced = distance;
    } catch (error) {
      reportCaughtError("storm_head/beamClusters", "sync beam visual distance", error, {
        cooldownTicks: 200,
        details: { sourceId: source.entity.id },
      });
    }
  }
  for (const id of [...beamVisuals.keys()]) if (!alive.has(id)) beamVisuals.delete(id);
  cleanupBeamLights(alive);
  lightingCursor = (lightingCursor + 1) % Math.max(1, sources.length);
  for (const id of [...beamContacts.keys()]) if (!alive.has(id)) beamContacts.delete(id);
};
export const tickBeamVisualLength = (): void => syncBeamVisualLength(false);
export const tickBeamVisualContinuity = (): void => syncBeamVisualLength(true);

export const tickBeamClusters = (): void => {
  const pendingSources = tickPendingCaptures();
  rollDiagnostics();
  if (!GROUND_BEAM_CFG.enabled || lastGenerationTick === system.currentTick) return;
  lastGenerationTick = system.currentTick;
  const sources = pendingSources ?? collectBeamSources(),
    alive = new Set(sources.map((source) => source.entity.id)),
    tick = system.currentTick;
  for (const id of [...nextSpawn.keys()])
    if (!alive.has(id)) {
      nextSpawn.delete(id);
      spawnJobs.delete(id);
    }
  for (const id of [...generalBudgetCarry.keys()]) if (!alive.has(id)) generalBudgetCarry.delete(id);
  for (const id of [...beamContacts.keys()]) if (!alive.has(id)) beamContacts.delete(id);
  for (const [id, state] of sweepStates) {
    if (!alive.has(id)) sweepStates.delete(id);
    else pruneRecent(state, tick);
  }
  for (let n = 0; n < GROUND_BEAM_CFG.startsPerTick; n++) {
    const before = spawnJobs.size;
    startOneDueJob(sources);
    if (spawnJobs.size === before) break;
  }
  const deadline =
    Date.now() + GROUND_BEAM_CFG.generationBudgetMs * (CLUSTER_WATCHDOG_LIMITS_ENABLED ? 1 : 2);
  let remaining = CLUSTER_WATCHDOG_LIMITS_ENABLED
    ? GROUND_BEAM_CFG.operationsPerTick
    : GROUND_BEAM_CFG.maxOperationsPerTick;
  let processedConstruction = false;
  for (const [id, job] of [...spawnJobs]) {
    if (!alive.has(id) || !valid(job.source)) {
      spawnJobs.delete(id);
      recordReject("invalidSource");
      continue;
    }
    if (tick - job.startedTick > STALE_JOB_TICKS) {
      recordReject("staleJob");
      finishJob(id, job);
      continue;
    }
    if (
      pendingCaptures.size >= GROUND_BEAM_CFG.pendingCaptureLimit ||
      remaining <= 0 ||
      Date.now() >= deadline
    )
      break;
    if (job.construction && processedConstruction) continue;
    if (job.construction) processedConstruction = true;
    const operations = job.construction
      ? GROUND_BEAM_CFG.constructionOperationsPerTick
      : Math.min(4, remaining);
    for (
      let n = 0;
      n < operations &&
      remaining > 0 &&
      Date.now() < deadline &&
      spawnJobs.has(id) &&
      pendingCaptures.size < GROUND_BEAM_CFG.pendingCaptureLimit;
      n++, remaining--
    )
      processJob(id, job);
    if (spawnJobs.has(id)) {
      spawnJobs.delete(id);
      spawnJobs.set(id, job);
    }
  }
  runConstructionSlice(() => {
    if (pendingCaptures.size >= GROUND_BEAM_CFG.pendingCaptureLimit) return false;
    for (const [id, job] of spawnJobs) {
      if (!job.construction) continue;
      const source = makeBeamSource(job.source),
        contact = source && groundHit(source);
      if (!contact || constructionWeight(contact.typeId) <= 0) {
        job.construction = false;
        continue;
      }
      processJob(id, job);
      if (spawnJobs.has(id)) {
        spawnJobs.delete(id);
        spawnJobs.set(id, job);
      }
      return true;
    }
    return false;
  }, getSchedulerHealth().pressure);
};

export const getBeamClusterWorkload = () => {
  rollDiagnostics();
  let recentContacts = 0;
  for (const state of sweepStates.values()) recentContacts += state.recent.size;
  return {
    jobs: spawnJobs.size,
    pendingCaptures: pendingCaptures.size,
    nextSources: nextSpawn.size,
    contacts: beamContacts.size,
    sweepSources: sweepStates.size,
    recentContacts,
    windowTicks: Math.max(0, system.currentTick - diagStart),
    attempts: diagAttempts,
    succeeded: diagSucceeded,
    rejected: { ...diagRejected },
    lastAttemptTick,
    lastSuccessTick,
  };
};
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    nextSpawn.delete(id);
    spawnJobs.delete(id);
    beamContacts.delete(id);
    beamVisuals.delete(id);
    sweepStates.delete(id);
    generalBudgetCarry.delete(id);
  }
  for (const [id, capture] of pendingCaptures) if (ids.has(capture.source.id)) pendingCaptures.delete(id);
});

import { addRuntimeCounter, countRuntimeOperation, profileCallback, setRuntimeGauge } from "../core/RuntimePerformance.js";
import { isCatalystState,isStormHostDragon } from "../core/stormIdentity.js";
import { isStormRehydrating,onStormReloadCleanup,onStormReloadResume } from "../core/stormReloadGuard.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import type { Dimension, Entity, Player } from "@minecraft/server";
import { dimensions as discoverDimensions, overworld as getOverworld } from "../core/world.js";
import { CLUSTER_ENTITY_TYPE, CLUSTER_LIKE_TYPES, CLUSTER_TAGS, getClusterPullConfig } from "./clusterConfig.js";
import { isPassiveCommandedStorm, isActiveMainStorm,isSeveredClusterConsumer } from "./clusterUtils.js";
import { isBeamSource } from "../beam_functions/beam_filters.js";

export { getOverworld };

export type StormGroup = "classic" | "extra" | "huge" | "devour";
export type StormDragonData = {
  entity: Entity;
  skinId: number;
  variant: number;
  group: StormGroup | null;
  isMainStorm: boolean;
  isHead: boolean;
  isAuraSource: boolean;
};

export type DecayedCache = {
  players: Player[];
  dimensions: Dimension[];
  dragons: Entity[];
  stormDragonData: StormDragonData[];
  stormDragonDataById: Map<string, StormDragonData>;
  mainStormDragons: Entity[];
  stormHeadDragons: Entity[];
  auraStormDragons: Entity[];
  commandedWithers: Entity[];
  primedFormidibombs: Entity[];
  stormHeads: Entity[];
  s_r2: Entity[];
  s_l2: Entity[];
  directionHelpers: Entity[];
  shakingClusters: Entity[];
  clusterEntities: Entity[];
  clusterLikeEntities: Entity[];
  vortexSources: Entity[];
  beamSources: Entity[];
};

export const cache: DecayedCache = {
  players: [],
  dimensions: [],
  dragons: [],
  stormDragonData: [],
  stormDragonDataById: new Map(),
  mainStormDragons: [],
  stormHeadDragons: [],
  auraStormDragons: [],
  commandedWithers: [],
  primedFormidibombs: [],
  stormHeads: [],
  s_r2: [],
  s_l2: [],
  directionHelpers: [],
  shakingClusters: [],
  clusterEntities: [],
  clusterLikeEntities: [],
  vortexSources: [],
  beamSources: [],
};

const IGNORED_AURA_VARIANTS = new Set([0, 13, 14, 15]);

/** Queries one entity selection across every currently active player dimension. */
const query = profileCallback(
  "clusters/cache/entity-query",
  (dimensions: Dimension[], options: Parameters<Dimension["getEntities"]>[0]): Entity[] => {
    const out: Entity[] = [];
    for (const dimension of dimensions)
      try {
        out.push(...(countRuntimeOperation("entityQueries"), dimension.getEntities(options)));
      } catch (error) {
        reportCaughtError(
          "clusters/cache",
          "out.push(...dimension.getEntities(options)) at source line 45",
          error,
        );
      }
    addRuntimeCounter("clusters/cache/entity-query", "entityCandidates", out.length);
    return out;
  },
);

/** Refreshes players and every vanilla/custom dimension currently discoverable. */
const refreshDimensionsAndPlayers = (): Dimension[] => {
  try {
    cache.players = (countRuntimeOperation("entityQueries"), world.getAllPlayers());
  } catch (error) {
    reportCaughtError("clusters/cache", "cache.players=world.getAllPlayers() at source line 51", error);
    cache.players = [];
  }
  try {
    cache.dimensions = discoverDimensions();
  } catch (error) {
    reportCaughtError("clusters/cache", "cache.dimensions=discoverDimensions()", error);
    cache.dimensions = [];
  }
  setRuntimeGauge("clusters/cache/players", "activeEntities", cache.players.length);
  return cache.dimensions;
};

/** Reads a numeric entity component only once during a core cache refresh. */
const componentValue = (entity: Entity, id: "minecraft:skin_id" | "minecraft:variant"): number => {
  try {
    return entity.getComponent(id)?.value ?? 0;
  } catch (error) {
    reportCaughtError("clusters/cache", "return entity.getComponent(id)?.value??0 at source line 58", error);
    return 0;
  }
};

/** Tests a type family only once while classifying a cached dragon. */
const hasFamily = (entity: Entity, family: string): boolean => {
  try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
  } catch (error) {
    reportCaughtError(
      "clusters/cache",
      'return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family) at source line 63',
      error,
    );
    return false;
  }
};

const hasTag = (entity: Entity, tag: string): boolean => {
  try {
    return entity.hasTag(tag);
  } catch (error) {
    reportCaughtError("clusters/cache", "return entity.hasTag(tag) at source line 66", error);
    return false;
  }
};

/** Converts cached skin/variant values into the music and mechanics phase group. */
const resolveStormGroup = (skinId: number, variant: number): StormGroup | null => {
  if (skinId === 1 && variant >= 1 && variant <= 5) return "classic";
  if (skinId === 1 && variant >= 6 && variant <= 10) return "extra";
  if (skinId === 1 && variant >= 11) return "huge";
  if (skinId === 3 && variant >= 16 && variant <= 22) return "devour";
  return null;
};

/** Classifies each dragon once so consumers never reread skin, variant, or family components. */
const classifyDragon = (entity: Entity): StormDragonData => {
  const skinId = componentValue(entity, "minecraft:skin_id"),
    variant = componentValue(entity, "minecraft:variant");
  const isMainStorm = isStormHostDragon(entity) && !isCatalystState(entity);
  const isHead = skinId === 10 && (isMainStorm || hasFamily(entity, "wither_storm_head"));
  let sideBody = false;
  try {
    sideBody = entity.hasTag("s_l") || entity.hasTag("s_r");
  } catch (error) {
    reportCaughtError(
      "clusters/cache",
      'sideBody=entity.hasTag("s_l")||entity.hasTag("s_r") at source line 83',
      error,
    );
  }
  const isAuraSource = !isHead && !IGNORED_AURA_VARIANTS.has(variant) && isMainStorm;
  return {
    entity,
    skinId,
    variant,
    group: resolveStormGroup(skinId, variant),
    isMainStorm,
    isHead,
    isAuraSource,
  };
};

/** Refreshes core entities and all derived storm classifications in one pass. */
const refreshCore = (): void => {
  const dimensions = refreshDimensionsAndPlayers();
  cache.dragons = query(dimensions, { type: "minecraft:ender_dragon" }).filter(
    (entity) => !isStormRehydrating(entity),
  );
  setRuntimeGauge("clusters/cache/core", "activeEntities", cache.dragons.length);
  cache.commandedWithers = cache.dragons.filter(isCatalystState);
  cache.primedFormidibombs = query(dimensions, { type: "decayed:primed_formidibomb" });
  cache.stormHeads = query(dimensions, { type: "decayed:storm_head" });
  cache.s_r2 = query(dimensions, { tags: ["s_r2"] });
  cache.s_l2 = query(dimensions, { tags: ["s_l2"] });
  cache.directionHelpers = query(dimensions, { tags: ["direction"] });

  cache.stormDragonData = [];
  cache.stormDragonDataById = new Map();
  cache.mainStormDragons = [];
  cache.stormHeadDragons = [];
  cache.auraStormDragons = [];

  for (const dragon of cache.dragons) {
    const data = classifyDragon(dragon);
    cache.stormDragonData.push(data);
    cache.stormDragonDataById.set(dragon.id, data);
    if (data.isMainStorm) cache.mainStormDragons.push(dragon);
    if (data.isHead) cache.stormHeadDragons.push(dragon);
    if (data.isAuraSource) cache.auraStormDragons.push(dragon);
  }

  cache.vortexSources = [
    ...cache.mainStormDragons.filter(isActiveMainStorm),
    ...cache.stormDragonData
      .filter(
        (data) =>
          data.skinId === 3 && [14, 15].includes(data.variant) && isSeveredClusterConsumer(data.entity),
      )
      .map((data) => data.entity),
    ...cache.commandedWithers.filter(isPassiveCommandedStorm),
  ];
  const seen = new Set<string>();
  cache.beamSources = [];
  for (const source of [...cache.stormHeads, ...cache.stormHeadDragons, ...cache.commandedWithers]) {
    if (seen.has(source.id) || !isBeamSource(source)) continue;
    seen.add(source.id);
    cache.beamSources.push(source);
  }
};

/** Refreshes normal cluster collections while excluding renderer-only storm debris. */
const refreshClusters = (): void => {
  const dimensions = refreshDimensionsAndPlayers();
  const clusters = query(dimensions, { type: CLUSTER_ENTITY_TYPE }).filter(
    (entity) => !hasTag(entity, CLUSTER_TAGS.displayOnly),
  );
  const clusterLike: Entity[] = [...clusters];
  for (const type of CLUSTER_LIKE_TYPES) clusterLike.push(...query(dimensions, { type }));
  cache.clusterEntities = clusters;
  setRuntimeGauge("clusters/cache/clusters", "activeEntities", clusters.length);
  cache.shakingClusters = clusters;
  cache.clusterLikeEntities = clusterLike;
};

onStormReloadCleanup((ids) => {
  for (const key of [
    "dragons",
    "mainStormDragons",
    "stormHeadDragons",
    "auraStormDragons",
    "commandedWithers",
    "beamSources",
    "vortexSources",
  ] as const)
    cache[key] = cache[key].filter((entity) => !ids.has(entity.id));
  cache.stormDragonData = cache.stormDragonData.filter((data) => !ids.has(data.entity.id));
  for (const id of ids) cache.stormDragonDataById.delete(id);
});
onStormReloadResume(() => refreshCore());
let started = false,
  nextCoreTick = 0,
  nextClusterTick = 0;

/** Advances the core and cluster caches only when their next refresh tick is reached. */
const tickCoreCache = (): void => {
  const tick = system.currentTick;
  if (tick >= nextCoreTick) {
    nextCoreTick = tick + 20;
    refreshCore();
  }
};
const tickClusterCache = (): void => {
  const tick = system.currentTick;
  if (tick >= nextClusterTick) {
    nextClusterTick = tick + getClusterPullConfig().cacheInterval;
    refreshClusters();
  }
};

/** Starts the single centralized cache scheduler exactly once. */
export const startCacheSystem = (): void => {
  if (started) return;
  started = true;
  // No world-state access occurs in root/early execution. The core snapshot runs
  // before the storm tasks that consume it; the larger cluster query is gameplay work.
  scheduleInterval("clusters/cache/core", "critical", tickCoreCache, 1, 200);
  scheduleInterval("clusters/cache/clusters", "cluster", tickClusterCache, 1, 100);
};

export const getCacheDiagnostics = () => ({
  players: cache.players.length,
  dimensions: cache.dimensions.map((dimension) => dimension.id),
  dragons: cache.dragons.length,
  clusters: cache.clusterEntities.length,
  nextCoreTick,
  nextClusterTick,
});

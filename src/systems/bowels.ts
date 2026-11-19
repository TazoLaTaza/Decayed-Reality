import {
  BlockPermutation,
  EntityDamageCause,
  EntityInitializationCause,
  EquipmentSlot,
  ItemStack,
  MolangVariableMap,
  Player,
  WeatherType,
  system,
  world
} from "@minecraft/server";
import type { Dimension, Entity, EntityDamageSource, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { exposeSickness } from "../biology/sickness.js";
import { SICKNESS_EXPOSURE } from "../biology/rules.js";
import { isCatalystState, isStormBodyDragon, isStormHostDragon } from "../core/stormIdentity.js";
import { isStormRehydrating, onStormReloadRemap, onStormReloadResume } from "../core/stormReloadGuard.js";
import { countRuntimeOperation, profileCallback, setRuntimeGauge } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import {
  clearScheduledRun,
  getSchedulerHealth,
  scheduleInterval,
  scheduleNextTick,
  scheduleTimeout
} from "../core/Scheduler.js";
import { registerKnownDimension } from "../core/world.js";
import { isPermanentMainStormDeath } from "./stormDeathSky.js";
import { playStormDeathSound, STORM_DEATH_SOUND } from "./stormDeathAudio.js";
import { isStormRenderVisit } from "./stormRenderVisit.js";
import {
  COMMANDED_HEAD_OWNER,
  STORM_HEAD_OWNER,
  commandedHeadOwner,
  removeStormOwner,
  stormHeadOwner
} from "../storm_head/commandedHeads.js";
import { headBindings } from "../storm_head/state.js";
import {
  registerBeamMouthSwallow,
  releaseBeamLock,
  releaseBeamLocksForSource
} from "../storm_head/beamController.js";
import { playBowelsCoreHitFeedback } from "../content/bowels.js";
import {
  BOWELS_COMMAND_BLOCK_REL,
  BOWELS_DIMENSION,
  BOWELS_FALL_Y,
  BOWELS_LANDING_REL,
  BOWELS_MAX_EXTENT,
  BOWELS_SPACING,
  MAX_BOWELS_INSTANCES,
  bowelsLevel,
  bowelsMetricsForTier,
  bowelsOrigin,
  bowelsTile,
  computeStormBowelsMetrics,
  parseBowelsReturn
} from "./bowelsLayout.js";
import type { BowelsMetrics, BowelsReturn, BowelsTier } from "./bowelsLayout.js";
import {
  forgetBowelsWorldgenPlayer,
  isFootprintLoaded,
  primeBowelsArrival,
  tickBowelsWorldgen
} from "./bowelsWorldgen.js";
import type { BowelsPlayerGenTarget } from "./bowelsWorldgen.js";
import { setBowelsAuraLightChecker } from "../customComponents/blockComponents.js";

const SCOPE = "systems/bowels";
const INDEX = "decayed:bowels_registry_v1";
const OWNER = "decayed:bowels_instance";
const RETURN = "decayed:bowels_return_v1";
const EXIT = "decayed:bowels_exit_requested";
const FOG = "decayed_bowels";
const AURA_LIGHT_ID = "decayed:bowels_aura_light";
const CORE = "decayed:command_block_bowels";
const VISUALS = "decayed:command_block_visuals";
const CORE_EQUIPPED_TAG = "decayed:cb_equipped";
const BOWELS_VISUALS_TAG = "decayed:bowels_core_visuals";
const CORE_MAX_HP_PROP = "decayed:core_max_hp";
const CORE_SHIELD_HP_PROP = "decayed:core_shield_hp";
const CORE_BASE_ENTITY_MAX_HP = 64;
const EXIT_GRACE_TICKS = 100;
const COLLAPSE_EVACUATION_DELAY_TICKS = 60;
const ARRIVAL_AREA_HOLD_TICKS = 80;
const MAX_TRAVELERS = 256;

interface Instance {
  version: 1;
  id: string;
  index: number;
  owner: string;
  dimension: string;
  fallback: Vector3;
  level: number;
  tier?: BowelsTier;
  maxTier?: BowelsTier;
  scale?: number;
  coreMaxHealth?: number;
  completed: string[];
  protected: string[];
  pending?: string;
  pendingCursor?: number;
  core?: string;
  coreDefeated?: boolean;
  dead?: boolean;
  loot?: string[];
  hazards?: string[];
  hazardModules?: string[];
}

interface TouchdownPending {
  instanceId: string;
  until: number;
}

const instances = new Map<string, Instance>();
const byOwner = new Map<string, Instance>();
const sessions = new Map<string, BowelsReturn>();
const travelers = new Map<string, Entity>();
const retryAt = new Map<string, number>();
const inFlightEntries = new Set<string>();
const exitGraceUntil = new Map<string, number>();
const pendingFallbackTouchdown = new Map<string, TouchdownPending>();
const arrivalAreaTimers = new Map<string, number>();
const returnAreaTimers = new Map<string, number>();
const prewarmCooldownByStorm = new Map<string, number>();
const prewarmInFlight = new Set<string>();
const pendingArrivalAreas = new Map<string, Promise<void>>();
const coreShieldHp = new Map<string, number>();
const evacuateAt = new Map<string, number>();
const nextHazardCheckTick = new Map<string, number>();
const atmosphere = new Map<
  string,
  { sound: number; tremor: number; heartAmbience: number; corePulse: number; ambiencePlaying?: boolean }
>();
const fogApplied = new Map<string, boolean>();
const playerAuraCells = new Map<string, { dimId: string; x: number; y: number; z: number; placed: boolean }>();
const lastCoreHudAt = new Map<string, number>();
const shieldBrokenCores = new Set<string>();
const signals = new Map<string, number>();
const worldgenTargets: BowelsPlayerGenTarget[] = [];

let auraLightPermCache: BlockPermutation | undefined;
let airPermCache: BlockPermutation | undefined;

const getAuraLightPerm = (): BlockPermutation | undefined => {
  if (!auraLightPermCache) {
    try {
      auraLightPermCache = BlockPermutation.resolve(AURA_LIGHT_ID);
    } catch {
      return undefined;
    }
  }
  return auraLightPermCache;
};

const getAirPerm = (): BlockPermutation | undefined => {
  if (!airPermCache) {
    try {
      airPermCache = BlockPermutation.resolve("minecraft:air");
    } catch {
      return undefined;
    }
  }
  return airPermCache;
};

const PASSIVE_TYPES = new Set(
  [
    "cow", "chicken", "pig", "sheep", "mooshroom", "rabbit", "horse", "donkey", "mule",
    "goat", "turtle", "llama", "parrot", "cat", "wolf", "fox", "axolotl", "bee",
    "armadillo", "camel", "ocelot", "panda", "polar_bear", "dolphin", "squid",
    "glow_squid", "cod", "salmon", "tropicalfish", "pufferfish", "frog", "tadpole",
    "sniffer", "bat"
  ].map(type => "minecraft:" + type)
);

const TIER_LOW_HAZARDS = [
  "decayed:sickened_zombie",
  "decayed:sickened_spider",
  "decayed:sickened_skeleton"
] as const;

const TIER_MID_HAZARDS = [
  "decayed:sickened_zombie",
  "decayed:sickened_skeleton",
  "decayed:sickened_spider",
  "decayed:sickened_creeper",
  "decayed:withered_zombie"
] as const;

const TIER_FULL_HAZARDS = [
  "decayed:sickened_zombie",
  "decayed:sickened_skeleton",
  "decayed:sickened_spider",
  "decayed:sickened_creeper",
  "decayed:withered_zombie",
  "decayed:withered_skeleton",
  "decayed:withered_spider"
] as const;

const SANCTUM_HAZARDS = [
  "decayed:withered_zombie",
  "decayed:withered_skeleton",
  "decayed:withered_spider",
  "decayed:sickened_creeper"
] as const;

let ready = false;
let loaded = false;
let nextIndex = 0;
let ownerCursor = 0;
let playerCursor = 0;
let entityCursor = 0;
let travelerCursor = 0;
let nextWeather = 0;
let sharedMolangVars: MolangVariableMap | undefined;

const molangVars = (): MolangVariableMap => (sharedMolangVars ??= new MolangVariableMap());

const get = (entity: Entity, key: string): unknown => {
  countRuntimeOperation("dynamicReads");
  return entity.getDynamicProperty(key);
};

const set = (entity: Entity, key: string, value: string | number | boolean | undefined): void => {
  countRuntimeOperation("dynamicWrites");
  entity.setDynamicProperty(key, value);
};

const save = (instance: Instance): void => {
  countRuntimeOperation("dynamicWrites");
  world.setDynamicProperty("decayed:bowels_" + instance.id, JSON.stringify(instance));
};

const isValidTierField = (value: unknown): value is BowelsTier =>
  value === undefined || (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 8);

const load = (): void => {
  if (loaded) return;
  const raw = world.getDynamicProperty(INDEX);
  const restored = new Map<string, Instance>();
  const owners = new Map<string, Instance>();
  let next = 0;

  if (raw !== undefined) {
    if (typeof raw !== "string") {
      throw new Error("Invalid Bowels registry; existing data preserved.");
    }
    const index = JSON.parse(raw) as { version: number; next: number; ids: string[] };
    if (
      index.version !== 1
      || !Number.isInteger(index.next)
      || index.next < 0
      || index.next > MAX_BOWELS_INSTANCES
      || !Array.isArray(index.ids)
      || index.ids.length > MAX_BOWELS_INSTANCES
      || new Set(index.ids).size !== index.ids.length
    ) {
      throw new Error("Unsupported Bowels registry; existing data preserved.");
    }
    next = index.next;

    for (const id of index.ids) {
      if (typeof id !== "string" || !/^b\d+$/.test(id)) {
        throw new Error("Invalid Bowels instance ID.");
      }
      const saved = world.getDynamicProperty("decayed:bowels_" + id);
      if (typeof saved !== "string") {
        throw new Error("Missing Bowels instance " + id + "; regions cannot be reused.");
      }
      const instance = JSON.parse(saved) as Instance;
      if (
        instance.version !== 1
        || instance.id !== id
        || !Number.isInteger(instance.index)
        || instance.index < 0
        || instance.index >= next
        || id !== "b" + instance.index
        || typeof instance.owner !== "string"
        || !instance.owner
        || typeof instance.dimension !== "string"
        || instance.dimension === BOWELS_DIMENSION
        || !instance.fallback
        || ![instance.fallback.x, instance.fallback.y, instance.fallback.z].every(Number.isFinite)
        || !Number.isInteger(instance.level)
        || instance.level < 0
        || instance.level > 8
        || !isValidTierField(instance.tier)
        || !isValidTierField(instance.maxTier)
        || (instance.scale !== undefined && (typeof instance.scale !== "number" || !Number.isFinite(instance.scale) || instance.scale <= 0 || instance.scale > 32))
        || (instance.coreMaxHealth !== undefined && (typeof instance.coreMaxHealth !== "number" || !Number.isFinite(instance.coreMaxHealth) || instance.coreMaxHealth <= 0 || instance.coreMaxHealth > 100000))
        || !Array.isArray(instance.completed)
        || instance.completed.length > 512
        || !instance.completed.every(tile => typeof tile === "string" && tile.length > 0 && tile.length <= 64)
        || !Array.isArray(instance.protected)
        || instance.protected.length > 4096
        || !instance.protected.every(tile => typeof tile === "string" && /^-?\d+,-?\d+$/.test(tile))
        || (instance.pending !== undefined && typeof instance.pending !== "string")
        || (instance.pendingCursor !== undefined && (!Number.isSafeInteger(instance.pendingCursor) || instance.pendingCursor < 0 || instance.pendingCursor > 65536))
      ) {
        throw new Error("Invalid Bowels instance " + id + "; data preserved.");
      }

      for (const [key, limit] of [["loot", 512], ["hazards", 128], ["hazardModules", 512]] as const) {
        if (
          instance[key] !== undefined
          && (!Array.isArray(instance[key]) || instance[key]!.length > limit || !instance[key]!.every(value => typeof value === "string"))
        ) {
          throw new Error("Invalid Bowels " + key + " data.");
        }
      }

      delete instance.pending;
      delete instance.pendingCursor;

      if (owners.has(instance.owner)) {
        throw new Error("Duplicate Bowels ownership; data preserved.");
      }
      restored.set(id, instance);
      owners.set(instance.owner, instance);
    }
  }

  for (const [id, instance] of restored) instances.set(id, instance);
  for (const [owner, instance] of owners) byOwner.set(owner, instance);
  nextIndex = next;
  loaded = true;
};

const tryLoad = (): boolean => {
  try {
    load();
    return true;
  } catch (error) {
    reportCaughtError(SCOPE, "load owned registry; recorded exits remain available", error, {
      level: "error",
      cooldownTicks: 200
    });
    return false;
  }
};

export const ensureBowelsDimension = (): Dimension | undefined => {
  try {
    const dim = world.getDimension(BOWELS_DIMENSION);
    registerKnownDimension(BOWELS_DIMENSION);
    ready = true;
    tryLoad();
    return dim;
  } catch {
    return undefined;
  }
};

onStormReloadRemap(ids => {
  if (ready || ensureBowelsDimension()) tryLoad();
  for (const instance of instances.values()) {
    const owner = ids.get(instance.owner);
    if (owner) {
      byOwner.delete(instance.owner);
      instance.owner = owner;
      byOwner.set(owner, instance);
      save(instance);
    }
  }
  for (const session of sessions.values()) {
    session.owner = ids.get(session.owner) ?? session.owner;
  }
});

const originOf = (instance: Instance): Vector3 => bowelsOrigin(instance.index);

const isPlayDeadStorm = (entity: Entity): boolean => {
  try {
    const skin = entity.getComponent("minecraft:skin_id")?.value ?? 0;
    const cycle = entity.getProperty("decayed:storm_cycles");
    return skin === 2 || cycle === "play_dead";
  } catch {
    return false;
  }
};

export const resolveBowelsTarget = (candidate: Entity | undefined | null): Entity | undefined => {
  if (!candidate) return undefined;
  let validCandidate = false;
  try {
    validCandidate = candidate.isValid;
  } catch {
    return undefined;
  }
  if (!validCandidate) return undefined;

  if (candidate.typeId === "decayed:commanded_wither") {
    countRuntimeOperation("dynamicReads");
    const migratedId = world.getDynamicProperty("decayed:legacy_catalyst_" + candidate.id);
    if (typeof migratedId === "string") {
      const migrated = world.getEntity(migratedId);
      if (migrated?.isValid && isStormBodyDragon(migrated)) return migrated;
    }
    try {
      countRuntimeOperation("entityQueries");
      const nearby = candidate.dimension.getEntities({
        type: "minecraft:ender_dragon",
        location: candidate.location,
        maxDistance: 16,
        closest: 4
      });
      for (const dragon of nearby) {
        if (isStormBodyDragon(dragon) && get(dragon, "decayed:previous_commanded") === candidate.id) {
          return dragon;
        }
      }
    } catch {}
    return undefined;
  }

  if (candidate.typeId === "decayed:procedural_shell") {
    const shellOwnerId = get(candidate, "decayed:native_shell_owner") ?? get(candidate, STORM_HEAD_OWNER);
    if (typeof shellOwnerId === "string") {
      const owner = world.getEntity(shellOwnerId);
      if (owner?.isValid && isStormBodyDragon(owner)) return owner;
    }
    return undefined;
  }

  const cmdOwner = commandedHeadOwner(candidate);
  if (cmdOwner?.isValid && isStormBodyDragon(cmdOwner)) return cmdOwner;

  const bodyOwner = stormHeadOwner(candidate);
  if (bodyOwner?.isValid && isStormBodyDragon(bodyOwner)) return bodyOwner;

  const propOwnerId = get(candidate, COMMANDED_HEAD_OWNER)
    ?? get(candidate, STORM_HEAD_OWNER)
    ?? headBindings.get(candidate.id);
  if (typeof propOwnerId === "string") {
    let owner = world.getEntity(propOwnerId);
    if (!owner?.isValid) {
      countRuntimeOperation("dynamicReads");
      const migratedId = world.getDynamicProperty("decayed:legacy_catalyst_" + propOwnerId);
      if (typeof migratedId === "string") owner = world.getEntity(migratedId);
    }
    if (owner?.isValid && isStormBodyDragon(owner)) return owner;
  }

  if (isStormBodyDragon(candidate)) return candidate;
  return undefined;
};

const isFluidSurfaceEntity = (entity: Entity): boolean => {
  if (entity.typeId.startsWith("decayed:fluid_")) return true;
  try {
    return entity.matches({ families: ["fluid_surface"] });
  } catch {
    return false;
  }
};

const isPermanentlyRetiredStorm = (entity: Entity): boolean => {
  countRuntimeOperation("dynamicReads");
  if (world.getDynamicProperty("decayed:removed_storm_" + entity.id) === true) return true;
  const deathProp = Number(entity.getProperty("decayed:death") ?? 0);
  if (deathProp >= 2) return true;
  if (!isPlayDeadStorm(entity) && (entity.getComponent("minecraft:health")?.currentValue ?? 0) <= 0) {
    return true;
  }
  const ownedInstance = byOwner.get(entity.id);
  if (ownedInstance?.dead) return true;
  return false;
};

export const isBowelsParent = (rawEntity: Entity): boolean => {
  const entity = resolveBowelsTarget(rawEntity);
  if (!entity || !isStormBodyDragon(entity)) return false;
  if (isPermanentlyRetiredStorm(entity)) return false;

  const skin = entity.getComponent("minecraft:skin_id")?.value ?? 0;
  const variant = entity.getComponent("minecraft:variant")?.value ?? 0;
  const playDead = isPlayDeadStorm(entity);
  const procActive = entity.getProperty("decayed:proc_active") === true
    || get(entity, "decayed:native_shell_enabled") === true;

  return (
    isCatalystState(entity)
    || skin === 4
    || skin === 1
    || skin === 2
    || skin === 3
    || playDead
    || variant === 13
    || variant === 14
    || variant === 15
    || (variant >= 16 && variant <= 22)
    || procActive
  );
};

const resolveParent = (instance: Instance): Entity | undefined => {
  let parent = world.getEntity(instance.owner);
  if (!parent?.isValid) {
    countRuntimeOperation("dynamicReads");
    const migratedId = world.getDynamicProperty("decayed:legacy_catalyst_" + instance.owner);
    if (typeof migratedId === "string") {
      parent = world.getEntity(migratedId);
      if (parent?.isValid && isStormBodyDragon(parent) && !byOwner.has(parent.id)) {
        byOwner.delete(instance.owner);
        instance.owner = parent.id;
        byOwner.set(parent.id, instance);
        save(instance);
      }
    }
  }
  if (!parent?.isValid || !isStormBodyDragon(parent)) return undefined;
  if (isPermanentlyRetiredStorm(parent)) return undefined;
  return parent;
};

const levelOf = (parent: Entity): number =>
  bowelsLevel(
    parent.getComponent("minecraft:skin_id")?.value ?? 0,
    parent.getComponent("minecraft:variant")?.value ?? 0,
    isCatalystState(parent)
  );

const inferredSavedTier = (instance: Instance): BowelsTier => {
  if (instance.maxTier !== undefined) return instance.maxTier;
  if (instance.tier !== undefined) return instance.tier;
  if (instance.completed.includes("tile_1") || instance.completed.includes("c_7_2")) return 5;
  const lvl = Math.max(0, Math.min(8, instance.level));
  if (lvl === 0) return 1;
  if (lvl <= 2) return 4;
  if (lvl <= 4) return 5;
  return 6;
};

const syncInstanceMetrics = (instance: Instance, parent?: Entity): BowelsMetrics => {
  const prevMax = instance.maxTier ?? instance.tier;
  const resolvedParent = parent ?? resolveParent(instance);
  if (resolvedParent) {
    const metrics = computeStormBowelsMetrics(resolvedParent, prevMax);
    const nextMax = Math.max(metrics.tier, prevMax ?? 0) as BowelsTier;
    const nextLevel = Math.max(instance.level, levelOf(resolvedParent), metrics.tier);
    const changed =
      instance.tier !== metrics.tier
      || instance.maxTier !== nextMax
      || instance.scale !== metrics.scale
      || instance.coreMaxHealth !== metrics.coreMaxHealth
      || instance.level !== nextLevel;
    if (changed) {
      const upgraded = prevMax !== undefined && metrics.tier > prevMax;
      instance.tier = metrics.tier;
      instance.maxTier = nextMax;
      instance.scale = metrics.scale;
      instance.coreMaxHealth = metrics.coreMaxHealth;
      instance.level = nextLevel;
      if (upgraded) signals.set(instance.owner, 1);
      save(instance);
    }
    return metrics;
  }
  return bowelsMetricsForTier(inferredSavedTier(instance), instance.scale);
};

const instanceAt = (position: Vector3): Instance | undefined => {
  const x = Math.floor(position.x / BOWELS_SPACING);
  const z = Math.floor(position.z / BOWELS_SPACING);
  if (x < 0 || x >= 16 || z < 0 || z >= 16) return undefined;
  const instance = instances.get("b" + (z * 16 + x));
  if (!instance) return undefined;
  const origin = originOf(instance);
  return Math.abs(position.x - origin.x) < BOWELS_MAX_EXTENT && Math.abs(position.z - origin.z) < BOWELS_MAX_EXTENT
    ? instance
    : undefined;
};

const floorSupports = (id: string): boolean => {
  if (
    /(?:magma|cactus|campfire|fire|phlegm|powder_snow|lava|water|acid|stormed_blood|liquified_decadence|concentrated_decay|tendril|stalagmite|vine|banner|potion|button|lever|torch|lantern|carpet|pane|bars|door|trapdoor|sign)/.test(id)
  ) {
    return false;
  }
  return (
    /(?:_block|_planks|_log|_wood|_ore|_terracotta|_concrete|_leaves|_tiles|_sand|_stone|_bricks|_slab|_stairs)$/.test(id)
    || /^minecraft:(?:stone|cobblestone|mossy_cobblestone|deepslate|cobbled_deepslate|polished_deepslate|blackstone|polished_blackstone|basalt|smooth_basalt|tuff|calcite|andesite|diorite|granite|dirt|coarse_dirt|rooted_dirt|grass_block|podzol|mycelium|sand|red_sand|gravel|clay|netherrack|crimson_nylium|warped_nylium|end_stone|bedrock|obsidian|crying_obsidian|glass|tinted_glass|packed_ice|blue_ice|ice|terracotta|bricks|stone_bricks|mud_bricks|packed_mud|barrier|snow|soul_sand|soul_soil|amethyst_block|quartz_block|smooth_stone)$/.test(id)
    || /^decayed:(?:.*flesh.*|meat_pillar.*|wither_slime|withered_.*|decayed_.*|cooled_cube|asphalt|sidewalk|redstone_heart)$/.test(id)
  );
};

const blockSafe = (dimension: Dimension, position: Vector3): boolean => {
  const p = { x: Math.floor(position.x), y: Math.floor(position.y), z: Math.floor(position.z) };
  if (p.y <= dimension.heightRange.min || p.y + 1 >= dimension.heightRange.max || !dimension.isChunkLoaded(p)) {
    return false;
  }
  countRuntimeOperation("blockQueries");
  const foot = dimension.getBlock(p);
  countRuntimeOperation("blockQueries");
  const head = dimension.getBlock({ ...p, y: p.y + 1 });
  countRuntimeOperation("blockQueries");
  const floor = dimension.getBlock({ ...p, y: p.y - 1 });
  return !!foot?.isAir && !!head?.isAir && !!floor && !floor.isLiquid && floorSupports(floor.typeId);
};

const findSafe = (
  dimension: Dimension,
  center: Vector3,
  budget = { remaining: 16 },
  limit = 16
): Vector3 | undefined => {
  let visited = 0;
  for (const [dx, dz] of [
    [0, 0], [2, 0], [-2, 0], [0, 2], [0, -2],
    [4, 4], [-4, -4], [8, 0], [-8, 0], [0, 8], [0, -8],
    [12, 12], [-12, -12], [20, 0], [-20, 0], [32, 0], [-32, 0]
  ]) {
    if (visited++ >= limit || budget.remaining-- <= 0) return undefined;
    const candidate = {
      x: Math.floor(center.x + dx) + 0.5,
      y: Math.floor(center.y),
      z: Math.floor(center.z + dz) + 0.5
    };
    if (!dimension.isChunkLoaded(candidate)) continue;
    if (blockSafe(dimension, candidate)) return candidate;
    countRuntimeOperation("blockQueries");
    const top = dimension.getTopmostBlock(
      candidate,
      Math.min(dimension.heightRange.max - 2, Math.max(candidate.y, dimension.heightRange.min + 1))
    );
    if (top) {
      const above = { x: candidate.x, y: top.location.y + 1, z: candidate.z };
      if (blockSafe(dimension, above)) return above;
    }
    countRuntimeOperation("blockQueries");
    const fullTop = dimension.getTopmostBlock({ x: candidate.x, z: candidate.z });
    if (fullTop) {
      const aboveFull = { x: candidate.x, y: fullTop.location.y + 1, z: candidate.z };
      if (blockSafe(dimension, aboveFull)) return aboveFull;
    }
  }
  return undefined;
};

const computeSafeGroundFallback = (dimension: Dimension, hint: Vector3, stormCenter?: Vector3): Vector3 => {
  const searchOrigin = stormCenter
    ? { x: stormCenter.x + 48, y: Math.min(hint.y, 120), z: stormCenter.z }
    : hint;
  const safe = findSafe(dimension, searchOrigin, { remaining: 10 }, 10);
  if (safe) return safe;

  if (dimension.isChunkLoaded(searchOrigin)) {
    try {
      countRuntimeOperation("blockQueries");
      const top = dimension.getTopmostBlock({ x: searchOrigin.x, z: searchOrigin.z });
      if (top) {
        return {
          x: Math.floor(searchOrigin.x) + 0.5,
          y: Math.min(dimension.heightRange.max - 2, top.location.y + 1),
          z: Math.floor(searchOrigin.z) + 0.5
        };
      }
    } catch {}
  }

  if (dimension.id === "minecraft:overworld" || dimension.id === "overworld") {
    try {
      const spawn = world.getDefaultSpawnLocation();
      if (Number.isFinite(spawn.x) && Number.isFinite(spawn.z)) {
        const safeSpawn = findSafe(dimension, spawn, { remaining: 4 }, 4);
        if (safeSpawn) return safeSpawn;
        if (Number.isFinite(spawn.y) && spawn.y < 320) {
          return {
            x: Math.floor(searchOrigin.x) + 0.5,
            y: Math.max(64, Math.min(128, Math.floor(spawn.y))),
            z: Math.floor(searchOrigin.z) + 0.5
          };
        }
      }
    } catch {}
  }

  return {
    x: Math.floor(searchOrigin.x) + 0.5,
    y: Math.max(dimension.heightRange.min + 8, Math.min(96, Math.floor(hint.y))),
    z: Math.floor(searchOrigin.z) + 0.5
  };
};

const computeSafePlayerReturnPosition = (entity: Entity, parent: Entity): Vector3 => {
  const dim = entity.dimension;
  const distFromStorm = Math.hypot(entity.location.x - parent.location.x, entity.location.z - parent.location.z);
  if (distFromStorm >= 16 && blockSafe(dim, entity.location)) {
    return { ...entity.location };
  }
  const dx = entity.location.x - parent.location.x;
  const dz = entity.location.z - parent.location.z;
  const len = Math.hypot(dx, dz);
  const dirX = len > 0.1 ? dx / len : 1;
  const dirZ = len > 0.1 ? dz / len : 0;
  const outwardHint = {
    x: parent.location.x + dirX * 48,
    y: entity.location.y,
    z: parent.location.z + dirZ * 48
  };
  return computeSafeGroundFallback(dim, outwardHint, parent.location);
};

const ensure = (parent: Entity, entrant?: Entity): Instance => {
  load();
  let instance = byOwner.get(parent.id);
  if (!instance) {
    const owned = get(parent, OWNER);
    if (typeof owned === "string") {
      const existing = instances.get(owned);
      if (existing && (existing.owner === parent.id || !world.getEntity(existing.owner)?.isValid)) {
        byOwner.delete(existing.owner);
        existing.owner = parent.id;
        byOwner.set(parent.id, existing);
        save(existing);
        instance = existing;
      } else {
        throw new Error("Saved Bowels ownership is awaiting reload reconciliation; existing interior preserved.");
      }
    }
  }

  if (instance) {
    if (instance.dead) throw new Error("This Storm's Bowels are retired.");
    syncInstanceMetrics(instance, parent);
    return instance;
  }

  if (nextIndex >= MAX_BOWELS_INSTANCES) {
    throw new Error("Bowels registry full. Existing interiors remain preserved.");
  }

  const metrics = computeStormBowelsMetrics(parent);
  const fallback = entrant && entrant.id !== parent.id && entrant.dimension.id === parent.dimension.id
    ? computeSafePlayerReturnPosition(entrant, parent)
    : computeSafeGroundFallback(parent.dimension, { x: parent.location.x + 48, y: parent.location.y, z: parent.location.z }, parent.location);

  const index = nextIndex;
  const id = "b" + index;
  instance = {
    version: 1,
    id,
    index,
    owner: parent.id,
    dimension: parent.dimension.id,
    fallback,
    level: Math.max(levelOf(parent), metrics.tier),
    tier: metrics.tier,
    maxTier: metrics.tier,
    scale: metrics.scale,
    coreMaxHealth: metrics.coreMaxHealth,
    completed: [],
    protected: []
  };
  save(instance);
  countRuntimeOperation("dynamicWrites");
  world.setDynamicProperty(INDEX, JSON.stringify({ version: 1, next: index + 1, ids: [...instances.keys(), id] }));
  nextIndex = index + 1;
  instances.set(id, instance);
  byOwner.set(parent.id, instance);
  set(parent, OWNER, id);
  return instance;
};

const retireStormCheckpoint = (stormId: string): void => {
  try {
    countRuntimeOperation("dynamicReads");
    const rawCheckpoint = world.getDynamicProperty("decayed:storm_checkpoint_v1_" + stormId);
    if (typeof rawCheckpoint === "string" && rawCheckpoint.length > 0) {
      const parsed = JSON.parse(rawCheckpoint) as { severed_left?: unknown; severed_right?: unknown };
      for (const segId of [parsed.severed_left, parsed.severed_right]) {
        if (typeof segId !== "string" || !segId) continue;
        countRuntimeOperation("dynamicWrites");
        world.setDynamicProperty("decayed:removed_storm_" + segId, true);
        const seg = world.getEntity(segId);
        if (seg?.isValid && isStormBodyDragon(seg)) {
          try {
            removeStormOwner(seg);
          } catch {}
        }
      }
      countRuntimeOperation("dynamicWrites");
      world.setDynamicProperty("decayed:storm_checkpoint_v1_" + stormId, undefined);
    }
  } catch {}
};

const cleanupLoadedParentStorm = (parent: Entity, withDeathEffects: boolean): void => {
  if (!parent.isValid) return;

  countRuntimeOperation("dynamicWrites");
  world.setDynamicProperty("decayed:removed_storm_" + parent.id, true);
  retireStormCheckpoint(parent.id);

  try {
    const shellId = get(parent, "decayed:native_shell_visual");
    if (typeof shellId === "string") {
      const shell = world.getEntity(shellId);
      if (shell?.isValid) shell.remove();
    }
  } catch {}

  if (isStormHostDragon(parent)) {
    try {
      const rawLayout = get(parent, "decayed:revive_layout");
      if (typeof rawLayout === "string") {
        const parsed = JSON.parse(rawLayout) as { left?: { id?: string }; right?: { id?: string } };
        for (const segRef of [parsed.left, parsed.right]) {
          const segId = segRef?.id;
          if (typeof segId !== "string" || !segId) continue;
          countRuntimeOperation("dynamicWrites");
          world.setDynamicProperty("decayed:removed_storm_" + segId, true);
          retireStormCheckpoint(segId);
          const seg = world.getEntity(segId);
          if (seg?.isValid && isStormBodyDragon(seg)) {
            const segInstance = byOwner.get(seg.id);
            if (segInstance && !segInstance.dead) {
              segInstance.coreDefeated = true;
              segInstance.dead = true;
              save(segInstance);
              evacuateAt.set(segInstance.id, system.currentTick + COLLAPSE_EVACUATION_DELAY_TICKS);
            }
            try {
              removeStormOwner(seg);
            } catch {}
          }
        }
      }
    } catch {}
  }

  if (withDeathEffects) {
    try {
      playStormDeathSound(parent);
      if (parent.dimension.isChunkLoaded(parent.location)) {
        parent.dimension.playSound("random.explode", parent.location, { volume: 3.0, pitch: 0.7 });
        parent.dimension.playSound("mob.wither.death", parent.location, { volume: 3.0, pitch: 0.75 });
        parent.dimension.spawnParticle("minecraft:huge_explosion_emitter", parent.location, molangVars());
        try {
          parent.runCommand("scriptevent decayed:storm_death_deposits");
        } catch {}
      }
    } catch {}
  }

  try {
    releaseBeamLocksForSource(parent);
    removeStormOwner(parent);
  } catch (error) {
    reportCaughtError(SCOPE, "defeat parent storm after core destruction", error, { cooldownTicks: 100 });
  }
};

const prepareParent = (rawParent: Entity): void => {
  if (!rawParent.isValid || rawParent.typeId !== "minecraft:ender_dragon") return;
  if (!ready && !ensureBowelsDimension()) return;
  try {
    if (isStormRehydrating(rawParent)) return;
    if ((countRuntimeOperation("dynamicReads"), world.getDynamicProperty("decayed:removed_storm_" + rawParent.id)) === true && isStormBodyDragon(rawParent)) {
      cleanupLoadedParentStorm(rawParent, false);
      return;
    }
    if (!isBowelsParent(rawParent)) return;
    load();
    const existing = byOwner.get(rawParent.id);
    if (existing) {
      if (!existing.dead) syncInstanceMetrics(existing, rawParent);
      return;
    }
    ensure(rawParent);
  } catch (error) {
    reportCaughtError(SCOPE, "prepare owned interior", error, { cooldownTicks: 200 });
  }
};

onStormReloadResume(entities => {
  for (const entity of entities) prepareParent(entity);
});

const scheduleArrivalAreaCleanup = (areaId: string, delayTicks: number): void => {
  const prev = arrivalAreaTimers.get(areaId);
  if (prev !== undefined) clearScheduledRun(prev);
  const handle = scheduleTimeout(
    SCOPE + "/arrival-area-cleanup",
    "background",
    () => {
      arrivalAreaTimers.delete(areaId);
      try {
        if (world.tickingAreaManager.hasTickingArea(areaId)) {
          world.tickingAreaManager.removeTickingArea(areaId);
        }
      } catch (error) {
        reportCaughtError(SCOPE, "remove bowels arrival ticking area", error, { cooldownTicks: 200 });
      }
    },
    delayTicks
  );
  arrivalAreaTimers.set(areaId, handle);
};

const requestReturnArea = (dimension: Dimension, center: Vector3, entityId: string): void => {
  const clean = entityId.replace(/[^a-zA-Z0-9_]/g, "n").slice(0, 20);
  const areaId = "bwl_ret_" + clean;
  const prev = returnAreaTimers.get(areaId);
  if (prev !== undefined) clearScheduledRun(prev);

  try {
    if (!world.tickingAreaManager.hasTickingArea(areaId)) {
      const cx = Math.floor(center.x / 16);
      const cz = Math.floor(center.z / 16);
      void world.tickingAreaManager.createTickingArea(areaId, {
        dimension,
        from: { x: (cx - 1) * 16, y: dimension.heightRange.min, z: (cz - 1) * 16 },
        to: { x: (cx + 1) * 16 + 15, y: Math.min(dimension.heightRange.max - 1, 256), z: (cz + 1) * 16 + 15 }
      }).catch(() => {});
    }
    const handle = scheduleTimeout(
      SCOPE + "/return-area-cleanup",
      "background",
      () => {
        returnAreaTimers.delete(areaId);
        try {
          if (world.tickingAreaManager.hasTickingArea(areaId)) {
            world.tickingAreaManager.removeTickingArea(areaId);
          }
        } catch {}
      },
      120
    );
    returnAreaTimers.set(areaId, handle);
  } catch {}
};

const isTrackedAuraLightCell = (dimId: string, x: number, y: number, z: number): boolean => {
  if (dimId !== BOWELS_DIMENSION) return false;
  for (const cell of playerAuraCells.values()) {
    if (cell.placed && cell.dimId === dimId && cell.x === x && cell.y === y && cell.z === z) {
      return true;
    }
  }
  return false;
};

setBowelsAuraLightChecker(isTrackedAuraLightCell);

const syncBowelsFog = (player: Player, force = false): void => {
  if (!player?.isValid) return;
  if (player.dimension.id === BOWELS_DIMENSION) {
    if (!force && fogApplied.get(player.id) === true) return;
    try {
      player.runCommand("fog @s remove " + FOG);
      const res = player.runCommand("fog @s push decayed:bowels_fog " + FOG);
      if (res.successCount > 0) {
        fogApplied.set(player.id, true);
      } else {
        fogApplied.delete(player.id);
      }
    } catch {
      fogApplied.delete(player.id);
    }
    return;
  }

  if (!force && fogApplied.get(player.id) === false) return;
  try {
    player.runCommand("fog @s remove " + FOG);
    fogApplied.set(player.id, false);
  } catch {
    fogApplied.delete(player.id);
  }
};

const ensureAtmosphereState = (
  player: Player
): { sound: number; tremor: number; heartAmbience: number; corePulse: number; ambiencePlaying?: boolean } => {
  let state = atmosphere.get(player.id);
  if (!state) {
    const tick = system.currentTick;
    state = {
      sound: 0,
      tremor: tick + 90,
      heartAmbience: tick + 800,
      corePulse: tick + 220
    };
    atmosphere.set(player.id, state);
  }
  return state;
};

const clearAtmosphere = (player: Player, forceFog = false): void => {
  syncBowelsFog(player, forceFog);
  const hadAtmosphere = atmosphere.delete(player.id);
  if (!hadAtmosphere && !forceFog) return;
  try {
    player.runCommand("stopsound @s decayed:bowels.loop");
    player.runCommand("camerashake stop @s");
  } catch {}
};

const restoreAuraCellBlock = (dimId: string, x: number, y: number, z: number): void => {
  if (isTrackedAuraLightCell(dimId, x, y, z)) return;
  try {
    const dim = world.getDimension(dimId);
    const pos = { x, y, z };
    if (!dim.isChunkLoaded(pos)) return;
    countRuntimeOperation("blockQueries");
    const block = dim.getBlock(pos);
    if (block?.typeId !== AURA_LIGHT_ID) return;
    const airPerm = getAirPerm();
    if (airPerm) {
      block.setPermutation(airPerm);
    } else {
      block.setType("minecraft:air");
    }
  } catch {}
};

const clearPlayerAuraLight = (playerId: string): void => {
  const prev = playerAuraCells.get(playerId);
  if (!prev) return;
  playerAuraCells.delete(playerId);
  if (prev.placed) {
    restoreAuraCellBlock(prev.dimId, prev.x, prev.y, prev.z);
  }
};

const updatePlayerAuraLight = (player: Player): void => {
  if (!player?.isValid || player.dimension.id !== BOWELS_DIMENSION) {
    if (player?.id) clearPlayerAuraLight(player.id);
    return;
  }

  const health = player.getComponent("minecraft:health")?.currentValue ?? 1;
  if (health <= 0 || isStormRenderVisit(player)) {
    clearPlayerAuraLight(player.id);
    return;
  }

  const dim = player.dimension;
  const range = dim.heightRange;
  const minY = range.min + 1;
  const maxY = range.max - 1;
  const x = Math.floor(player.location.x);
  const y = Math.min(maxY, Math.max(minY, Math.floor(player.location.y) + 1));
  const z = Math.floor(player.location.z);

  const prev = playerAuraCells.get(player.id);
  if (prev && prev.dimId === dim.id && prev.x === x && prev.y === y && prev.z === z) {
    if (prev.placed || system.currentTick % 10 !== 0) return;
  }

  if (prev && (prev.dimId !== dim.id || prev.x !== x || prev.y !== y || prev.z !== z)) {
    playerAuraCells.delete(player.id);
    if (prev.placed) {
      restoreAuraCellBlock(prev.dimId, prev.x, prev.y, prev.z);
    }
  }

  const lightPerm = getAuraLightPerm();
  if (!lightPerm) return;

  const targetPos = { x, y, z };
  try {
    if (!dim.isChunkLoaded(targetPos)) return;
    countRuntimeOperation("blockQueries");
    const targetBlock = dim.getBlock(targetPos);
    if (!targetBlock) return;
    if (targetBlock.typeId === AURA_LIGHT_ID) {
      playerAuraCells.set(player.id, { dimId: dim.id, x, y, z, placed: true });
      return;
    }
    if (targetBlock.typeId === "minecraft:air") {
      targetBlock.setPermutation(lightPerm);
      playerAuraCells.set(player.id, { dimId: dim.id, x, y, z, placed: true });
    } else {
      playerAuraCells.set(player.id, { dimId: dim.id, x, y, z, placed: false });
    }
  } catch {}
};

const ensureCoreEquipped = (core: Entity): void => {
  if (!core.isValid || core.typeId !== CORE) return;
  try {
    const equippable = core.getComponent("minecraft:equippable");
    const held = equippable?.getEquipment(EquipmentSlot.Mainhand);
    if (held?.typeId === "decayed:command_block") {
      if (!core.hasTag(CORE_EQUIPPED_TAG)) {
        core.addTag(CORE_EQUIPPED_TAG);
      }
      return;
    }
    if (equippable?.setEquipment(EquipmentSlot.Mainhand, new ItemStack("decayed:command_block", 1))) {
      core.addTag(CORE_EQUIPPED_TAG);
      return;
    }
    const res = core.runCommand("replaceitem entity @s slot.weapon.mainhand 0 decayed:command_block");
    if (res.successCount > 0) {
      core.addTag(CORE_EQUIPPED_TAG);
    }
  } catch {}
};

const resolveCoreAttacker = (source: EntityDamageSource): { allowed: boolean; player?: Player } => {
  if (source.damagingEntity instanceof Player) {
    return { allowed: true, player: source.damagingEntity };
  }
  const projectileOwner = source.damagingProjectile?.getComponent("minecraft:projectile")?.owner;
  if (projectileOwner instanceof Player) {
    return { allowed: true, player: projectileOwner };
  }
  if (
    source.cause === EntityDamageCause.entityExplosion
    || source.cause === EntityDamageCause.blockExplosion
  ) {
    return { allowed: true };
  }
  return { allowed: false };
};

const showCoreStatusActionBar = (
  core: Entity,
  attacker?: Player,
  shieldBroken = false,
  destroyed = false
): void => {
  if (!destroyed && !core.isValid) return;

  let text: string;
  if (destroyed) {
    text = "§5Command Block Core §7— §cDESTROYED! Escape the Bowels!";
  } else {
    const healthComp = core.getComponent("minecraft:health");
    const curHp = Math.max(0, Math.ceil(healthComp?.currentValue ?? 0));
    const maxHp = Math.max(1, Math.ceil(healthComp?.effectiveMax ?? CORE_BASE_ENTITY_MAX_HP));
    const curShield = Math.max(0, Math.ceil(coreShieldHp.get(core.id) ?? 0));
    const totalMax = Number(get(core, CORE_MAX_HP_PROP) ?? maxHp);
    const shieldMax = Math.max(curShield, Math.max(0, Math.ceil(totalMax - CORE_BASE_ENTITY_MAX_HP)));
    if (shieldBroken) {
      text = "§5Command Block Core §7— §eSHIELD BROKEN! §cHP: §f" + curHp + "§7/" + maxHp;
    } else if (curShield > 0) {
      text =
        "§5Command Block Core §7— §dShield: §f" +
        curShield +
        "§7/" +
        Math.max(1, shieldMax) +
        " §8| §cHP: §f" +
        curHp +
        "§7/" +
        maxHp;
    } else {
      text = "§5Command Block Core §7— §cHP: §f" + curHp + "§7/" + maxHp;
    }
  }

  const now = system.currentTick;
  const force = shieldBroken || destroyed;
  const recipients: Player[] = [];
  const seenIds = new Set<string>();

  if (attacker?.isValid) {
    recipients.push(attacker);
    seenIds.add(attacker.id);
  }

  try {
    if (core.isValid) {
      const loc = core.location;
      const dimId = core.dimension.id;
      const pool = cache.players.length ? cache.players : world.getAllPlayers();
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p?.isValid || seenIds.has(p.id) || p.dimension.id !== dimId) continue;
        const dx = p.location.x - loc.x;
        const dy = p.location.y - loc.y;
        const dz = p.location.z - loc.z;
        if (dx * dx + dy * dy + dz * dz <= 36 * 36) {
          recipients.push(p);
          seenIds.add(p.id);
        }
      }
    }
  } catch {}

  for (let i = 0; i < recipients.length; i++) {
    const player = recipients[i];
    const nextAllowed = lastCoreHudAt.get(player.id) ?? 0;
    if (!force && now < nextAllowed) continue;
    lastCoreHudAt.set(player.id, now + 4);
    try {
      player.onScreenDisplay.setActionBar(text);
    } catch {}
  }
};

const recordFor = (entity: Entity): BowelsReturn | undefined =>
  sessions.get(entity.id) ?? parseBowelsReturn(get(entity, RETURN));

const forgetTravel = (entity: Entity): void => {
  try {
    set(entity, RETURN, undefined);
    set(entity, EXIT, undefined);
  } catch {}
  sessions.delete(entity.id);
  travelers.delete(entity.id);
  retryAt.delete(entity.id);
  inFlightEntries.delete(entity.id);
  pendingFallbackTouchdown.delete(entity.id);
};

export const clearBowelsExitGrace = (entity: Entity): void => {
  exitGraceUntil.delete(entity.id);
};

export const isInBowelsExitGrace = (entity: Entity): boolean =>
  (exitGraceUntil.get(entity.id) ?? 0) > system.currentTick;

const holdFromVoid = (entity: Entity, instance: Instance | undefined): void => {
  if (entity.dimension.id !== BOWELS_DIMENSION) return;
  if (instance) {
    const origin = originOf(instance);
    const metrics = syncInstanceMetrics(instance);
    const landing = {
      x: origin.x + metrics.arrivalRel.x,
      y: origin.y + metrics.arrivalRel.y,
      z: origin.z + metrics.arrivalRel.z
    };
    const target = findSafe(entity.dimension, landing, { remaining: 6 }, 6);
    if (target && entity.tryTeleport(target, { checkForBlocks: true })) {
      entity.clearVelocity();
      return;
    }
  }
  try {
    entity.addEffect("slow_falling", 100, { showParticles: false });
    entity.addEffect("levitation", 60, { showParticles: false });
    entity.addEffect("resistance", 80, { amplifier: 4, showParticles: false });
  } catch (error) {
    reportCaughtError(SCOPE, "protect waiting entity from falling", error, { cooldownTicks: 200 });
  }
  entity.clearVelocity();
  entity.applyImpulse({ x: 0, y: 0.25, z: 0 });
};

export const exitBowels = (entity: Entity): string => {
  if (!ready && !ensureBowelsDimension()) {
    throw new Error("Bowels world is not ready.");
  }
  tryLoad();
  let record = recordFor(entity);
  if (inFlightEntries.has(entity.id) && entity.dimension.id !== BOWELS_DIMENSION) {
    forgetTravel(entity);
    return "Bowels entry canceled.";
  }

  const owned = get(entity, OWNER);
  const instance = record
    ? instances.get(record.instance)
    : typeof owned === "string"
      ? instances.get(owned)
      : instanceAt(entity.location);

  if (!record && !instance && entity.dimension.id !== BOWELS_DIMENSION) {
    throw new Error("No Bowels return record or owned interior was found.");
  }

  if (!record && instance) {
    if (travelers.size >= MAX_TRAVELERS && !travelers.has(entity.id)) {
      holdFromVoid(entity, instance);
      throw new Error("Bowels transport queue is full; entity remains protected.");
    }
    record = {
      version: 1,
      instance: instance.id,
      owner: instance.owner,
      dimension: instance.dimension,
      position: { ...instance.fallback }
    };
    set(entity, RETURN, JSON.stringify(record));
    sessions.set(entity.id, record);
    travelers.set(entity.id, entity);
  }

  if (record && instance && record.owner !== instance.owner) {
    record.owner = instance.owner;
    set(entity, RETURN, JSON.stringify(record));
    sessions.set(entity.id, record);
  }

  set(entity, EXIT, true);
  retryAt.set(entity.id, system.currentTick + 20);
  if (!travelers.has(entity.id) && travelers.size < MAX_TRAVELERS) {
    travelers.set(entity.id, entity);
  }

  const parent = instance && !instance.dead ? resolveParent(instance) : undefined;
  const dimension = world.getDimension(parent?.dimension.id ?? record?.dimension ?? instance?.dimension ?? "overworld");
  const centers: Vector3[] = [];
  if (parent && parent.dimension.id === dimension.id) {
    const p = parent.location;
    centers[centers.length] = { x: p.x + 48, y: p.y, z: p.z };
    centers[centers.length] = { x: p.x - 48, y: p.y, z: p.z };
    centers[centers.length] = { x: p.x, y: p.y, z: p.z + 48 };
  }
  if (record && record.dimension === dimension.id) {
    centers[centers.length] = record.position;
  }
  if (instance?.dimension === dimension.id) {
    centers[centers.length] = instance.fallback;
  }

  const unique = centers.filter(
    (center, index) =>
      centers.findIndex(other => other.x === center.x && other.y === center.y && other.z === center.z) === index
  );
  const budget = { remaining: 32 };
  let target: Vector3 | undefined;
  let destination = dimension;

  for (const center of unique) {
    target = findSafe(dimension, center, budget, 6);
    if (target) break;
  }
  if (!target && entity instanceof Player) {
    const spawn = entity.getSpawnPoint();
    if (spawn) {
      target = findSafe(spawn.dimension, spawn, budget, 4);
      if (target) destination = spawn.dimension;
    }
  }
  if (!target) {
    const overworld = world.getDimension("overworld");
    const spawn = world.getDefaultSpawnLocation();
    target = findSafe(overworld, spawn, budget, 4);
    if (target) destination = overworld;
  }
  if (!target) {
    requestReturnArea(dimension, centers[0] ?? world.getDefaultSpawnLocation(), entity.id);
    holdFromVoid(entity, instance);
    throw new Error("Loading a safe return location. Return record preserved; transport retries automatically.");
  }

  if (!entity.tryTeleport(target, { dimension: destination, checkForBlocks: true })) {
    throw new Error("Safe return teleport was rejected; return record preserved.");
  }

  exitGraceUntil.set(entity.id, system.currentTick + EXIT_GRACE_TICKS);
  entity.clearVelocity();
  try {
    entity.removeEffect("levitation");
    entity.removeEffect("slow_falling");
  } catch {}
  forgetTravel(entity);

  if (entity instanceof Player) {
    clearPlayerAuraLight(entity.id);
    forgetBowelsWorldgenPlayer(entity.id);
    clearAtmosphere(entity, true);
    try {
      entity.playSound("decayed:bowels.transport");
    } catch {}
  }

  return "Returned from Bowels" + (instance || record ? " " + (instance?.id ?? record!.instance) : "") + ".";
};

const syncCoreHealthPool = (core: Entity, targetMaxHp: number): void => {
  const prevMax = Number(get(core, CORE_MAX_HP_PROP) ?? 0);
  const healthComp = core.getComponent("minecraft:health");
  if (prevMax <= 0) {
    set(core, CORE_MAX_HP_PROP, targetMaxHp);
    if (targetMaxHp <= CORE_BASE_ENTITY_MAX_HP) {
      try {
        healthComp?.setCurrentValue(targetMaxHp);
      } catch {}
      set(core, CORE_SHIELD_HP_PROP, 0);
      coreShieldHp.set(core.id, 0);
    } else {
      const shield = targetMaxHp - CORE_BASE_ENTITY_MAX_HP;
      try {
        healthComp?.setCurrentValue(CORE_BASE_ENTITY_MAX_HP);
      } catch {}
      set(core, CORE_SHIELD_HP_PROP, shield);
      coreShieldHp.set(core.id, shield);
    }
    return;
  }

  const savedShield = Number(get(core, CORE_SHIELD_HP_PROP) ?? 0);
  const currentShield = coreShieldHp.get(core.id) ?? (Number.isFinite(savedShield) ? Math.max(0, savedShield) : 0);

  if (targetMaxHp > prevMax) {
    const delta = targetMaxHp - prevMax;
    set(core, CORE_MAX_HP_PROP, targetMaxHp);
    if (targetMaxHp <= CORE_BASE_ENTITY_MAX_HP && healthComp) {
      const nextHp = Math.min(CORE_BASE_ENTITY_MAX_HP, healthComp.currentValue + delta);
      try {
        healthComp.setCurrentValue(nextHp);
      } catch {}
      coreShieldHp.set(core.id, 0);
    } else {
      const nextShield = currentShield + delta;
      set(core, CORE_SHIELD_HP_PROP, nextShield);
      coreShieldHp.set(core.id, nextShield);
    }
  } else {
    coreShieldHp.set(core.id, currentShield);
  }
};

const pruneLiveHazards = (instance: Instance): string[] => {
  const raw = instance.hazards;
  if (!raw || raw.length === 0) return [];
  const kept: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const id = raw[i];
    const entity = world.getEntity(id);
    if (
      entity?.isValid
      && entity.dimension.id === BOWELS_DIMENSION
      && (entity.getComponent("minecraft:health")?.currentValue ?? 1) > 0
    ) {
      kept[kept.length] = id;
    }
  }
  if (kept.length !== raw.length) {
    instance.hazards = kept;
    save(instance);
  }
  return kept;
};

const chooseHazardType = (tier: BowelsTier, distToCore: number, seedIdx: number): string => {
  if (tier <= 1) {
    return TIER_LOW_HAZARDS[seedIdx % TIER_LOW_HAZARDS.length];
  }
  if (tier <= 3) {
    return TIER_MID_HAZARDS[seedIdx % TIER_MID_HAZARDS.length];
  }
  if (distToCore < 36) {
    return SANCTUM_HAZARDS[seedIdx % SANCTUM_HAZARDS.length];
  }
  return TIER_FULL_HAZARDS[seedIdx % TIER_FULL_HAZARDS.length];
};

const spawnChamberHazards = (
  instance: Instance,
  dimension: Dimension,
  metrics: BowelsMetrics,
  explorerPos: Vector3,
  avoidPos?: Vector3
): void => {
  if (instance.dead || instance.coreDefeated) return;
  const tick = system.currentTick;
  if (tick < (nextHazardCheckTick.get(instance.id) ?? 0)) return;
  nextHazardCheckTick.set(instance.id, tick + 60);

  const liveHazards = pruneLiveHazards(instance);
  if (liveHazards.length >= metrics.hazardCap) return;

  const origin = originOf(instance);
  const coreX = origin.x + BOWELS_COMMAND_BLOCK_REL.x + 0.5;
  const coreZ = origin.z + BOWELS_COMMAND_BLOCK_REL.z + 0.5;
  const maxSpawnRadius = Math.max(8, metrics.activeRadius - 4);

  const toSpawn = Math.min(2, metrics.hazardCap - liveHazards.length);
  let spawned = 0;

  for (let attempt = 0; attempt < 8 && spawned < toSpawn; attempt++) {
    const angle = ((tick * 0.37) + attempt * 0.7853981633974483) % (Math.PI * 2);
    const minRing = metrics.tier === 0 ? 5 : 10;
    const maxRing = Math.min(26, maxSpawnRadius);
    const dist = minRing + ((attempt * 5 + (tick & 7)) % Math.max(1, maxRing - minRing + 1));
    const candX = Math.floor(explorerPos.x + Math.cos(angle) * dist) + 0.5;
    const candZ = Math.floor(explorerPos.z + Math.sin(angle) * dist) + 0.5;

    const distToCore = Math.hypot(candX - coreX, candZ - coreZ);
    if (distToCore > maxSpawnRadius || distToCore < 4.5) continue;
    if (avoidPos && Math.hypot(candX - avoidPos.x, candZ - avoidPos.z) < 6.5) continue;

    let spawnPoint: Vector3 | undefined;
    for (const yCandidate of [71, 72, 70, 73, Math.floor(explorerPos.y)]) {
      const p = { x: candX, y: yCandidate, z: candZ };
      if (blockSafe(dimension, p)) {
        spawnPoint = p;
        break;
      }
    }
    if (!spawnPoint) continue;

    try {
      const mobType = chooseHazardType(metrics.tier, distToCore, liveHazards.length + attempt);
      const mob = dimension.spawnEntity(mobType, spawnPoint);
      set(mob, OWNER, instance.id);
      set(mob, "decayed:bowels_owner", instance.owner);
      liveHazards[liveHazards.length] = mob.id;
      instance.hazards = liveHazards;
      spawned++;
    } catch (error) {
      reportCaughtError(SCOPE, "spawn bowels chamber hazard", error, { cooldownTicks: 200 });
    }
  }

  if (spawned > 0) save(instance);
};

const coreAndHazards = (
  instance: Instance,
  dimension: Dimension,
  metrics: BowelsMetrics,
  explorerPos?: Vector3,
  avoidPos?: Vector3
): void => {
  if (instance.dead) return;
  const origin = originOf(instance);
  const coreBlockPos = {
    x: origin.x + BOWELS_COMMAND_BLOCK_REL.x,
    y: 74,
    z: origin.z + BOWELS_COMMAND_BLOCK_REL.z
  };
  const coreEntityPos = {
    x: coreBlockPos.x + 0.5,
    y: 74,
    z: coreBlockPos.z + 0.5
  };

  if (dimension.isChunkLoaded(coreEntityPos) && !instance.coreDefeated) {
    try {
      countRuntimeOperation("blockQueries");
      const voxel = dimension.getBlock(coreBlockPos);
      if (voxel && !voxel.isAir && voxel.typeId !== AURA_LIGHT_ID) {
        voxel.setType("minecraft:air");
      }
    } catch {}

    const savedCore = instance.core ? world.getEntity(instance.core) : undefined;
    let liveCore =
      savedCore?.isValid && savedCore.typeId === CORE && get(savedCore, OWNER) === instance.id
        ? savedCore
        : undefined;

    if (!liveCore) {
      countRuntimeOperation("entityQueries");
      const existing = dimension.getEntities({ type: CORE, location: coreEntityPos, maxDistance: 8, closest: 8 });
      liveCore = existing.find(entity => get(entity, OWNER) === instance.id)
        ?? existing[0]
        ?? dimension.spawnEntity(CORE, coreEntityPos);
      set(liveCore, OWNER, instance.id);
      set(liveCore, "decayed:bowels_owner", instance.owner);
      instance.core = liveCore.id;
      save(instance);
    }

    try {
      const dx = liveCore.location.x - coreEntityPos.x;
      const dy = liveCore.location.y - coreEntityPos.y;
      const dz = liveCore.location.z - coreEntityPos.z;
      if (dx * dx + dy * dy + dz * dz > 0.04) {
        liveCore.teleport(coreEntityPos, { dimension, keepVelocity: false });
        liveCore.clearVelocity();
      }
    } catch {}

    ensureCoreEquipped(liveCore);
    syncCoreHealthPool(liveCore, metrics.coreMaxHealth);

    countRuntimeOperation("entityQueries");
    const existingVisuals = dimension.getEntities({
      type: VISUALS,
      location: coreEntityPos,
      maxDistance: 6,
      closest: 8
    });
    if (existingVisuals.length === 0) {
      try {
        const vis = dimension.spawnEntity(VISUALS, coreEntityPos);
        vis.triggerEvent("BowelsCore");
        vis.triggerEvent("ParticleAwake");
        vis.addTag(BOWELS_VISUALS_TAG);
      } catch {}
    } else {
      const primary = existingVisuals[0];
      if (primary?.isValid) {
        try {
          const dx = primary.location.x - coreEntityPos.x;
          const dy = primary.location.y - coreEntityPos.y;
          const dz = primary.location.z - coreEntityPos.z;
          if (dx * dx + dy * dy + dz * dz > 0.04) {
            primary.teleport(coreEntityPos, { dimension, keepVelocity: false });
          }
          if (!primary.hasTag(BOWELS_VISUALS_TAG)) {
            primary.triggerEvent("BowelsCore");
            primary.triggerEvent("ParticleAwake");
            primary.addTag(BOWELS_VISUALS_TAG);
          }
        } catch {}
      }
      for (let i = 1; i < existingVisuals.length; i++) {
        try {
          if (existingVisuals[i]?.isValid) existingVisuals[i].remove();
        } catch {}
      }
    }
  }

  if (explorerPos) {
    spawnChamberHazards(instance, dimension, metrics, explorerPos, avoidPos);
  }
};

const areArrivalChunksLoaded = (
  dim: Dimension,
  _origin: Vector3,
  _metrics: BowelsMetrics,
  _instance: Instance,
  arrivalPos: Vector3
): boolean => {
  const from = { x: arrivalPos.x - 16, y: 64, z: arrivalPos.z - 16 };
  const to = { x: arrivalPos.x + 16, y: 64, z: arrivalPos.z + 16 };
  return isFootprintLoaded(dim, from, to);
};

const computeArrivalAreaChunks = (
  arrivalPos: Vector3
): { minCx: number; maxCx: number; minCz: number; maxCz: number } => {
  const arrivalCx = Math.floor(arrivalPos.x / 16);
  const arrivalCz = Math.floor(arrivalPos.z / 16);
  return {
    minCx: arrivalCx - 1,
    maxCx: arrivalCx + 1,
    minCz: arrivalCz - 1,
    maxCz: arrivalCz + 1
  };
};

const ensureArrivalTickingArea = (
  areaId: string,
  bowelsDim: Dimension,
  arrivalPos: Vector3
): Promise<void> => {
  const existing = pendingArrivalAreas.get(areaId);
  if (existing) return existing;

  const prevTimer = arrivalAreaTimers.get(areaId);
  if (prevTimer !== undefined) {
    clearScheduledRun(prevTimer);
    arrivalAreaTimers.delete(areaId);
  }

  const chunkBounds = computeArrivalAreaChunks(arrivalPos);
  if (world.tickingAreaManager.hasTickingArea(areaId)) {
    const resolved = Promise.resolve();
    scheduleArrivalAreaCleanup(areaId, ARRIVAL_AREA_HOLD_TICKS);
    return resolved;
  }

  const promise = world.tickingAreaManager.createTickingArea(areaId, {
    dimension: bowelsDim,
    from: { x: chunkBounds.minCx * 16, y: 0, z: chunkBounds.minCz * 16 },
    to: { x: chunkBounds.maxCx * 16 + 15, y: 240, z: chunkBounds.maxCz * 16 + 15 }
  }).then(() => {
    pendingArrivalAreas.delete(areaId);
    scheduleArrivalAreaCleanup(areaId, ARRIVAL_AREA_HOLD_TICKS);
  }, error => {
    pendingArrivalAreas.delete(areaId);
    throw error;
  });

  pendingArrivalAreas.set(areaId, promise);
  return promise;
};

export const prewarmBowelsForStorm = (rawParent: Entity, entrant?: Entity): void => {
  const bowelsDim = ensureBowelsDimension();
  if (!bowelsDim) return;
  const parent = resolveBowelsTarget(rawParent);
  if (!parent || !isBowelsParent(parent)) return;

  const tick = system.currentTick;
  if ((prewarmCooldownByStorm.get(parent.id) ?? 0) > tick || prewarmInFlight.has(parent.id)) return;
  prewarmCooldownByStorm.set(parent.id, tick + 80);

  let instance: Instance;
  try {
    instance = ensure(parent, entrant);
  } catch {
    return;
  }

  const metrics = syncInstanceMetrics(instance, parent);
  const origin = originOf(instance);
  const arrivalPos: Vector3 = {
    x: origin.x + metrics.arrivalRel.x,
    y: origin.y + metrics.arrivalRel.y,
    z: origin.z + metrics.arrivalRel.z
  };

  if (areArrivalChunksLoaded(bowelsDim, origin, metrics, instance, arrivalPos)) {
    primeBowelsArrival(bowelsDim, origin, metrics, instance, () => save(instance));
    return;
  }

  const areaId = "bwl_in_" + instance.id;
  if (pendingArrivalAreas.has(areaId) || world.tickingAreaManager.hasTickingArea(areaId)) return;

  try {
    const maxChunks = world.tickingAreaManager.maxChunkCount;
    const usedChunks = world.tickingAreaManager.chunkCount;
    if (typeof maxChunks === "number" && typeof usedChunks === "number" && maxChunks - usedChunks < 9) {
      return;
    }
  } catch {}

  prewarmInFlight.add(parent.id);
  try {
    ensureArrivalTickingArea(areaId, bowelsDim, arrivalPos).then(() => {
      prewarmInFlight.delete(parent.id);
      if (instance.dead) return;
      const freshMetrics = syncInstanceMetrics(instance);
      const readyArrivalPos: Vector3 = {
        x: origin.x + freshMetrics.arrivalRel.x,
        y: origin.y + freshMetrics.arrivalRel.y,
        z: origin.z + freshMetrics.arrivalRel.z
      };
      primeBowelsArrival(bowelsDim, origin, freshMetrics, instance, () => save(instance));
    }).catch(() => {
      prewarmInFlight.delete(parent.id);
    });
  } catch {
    prewarmInFlight.delete(parent.id);
  }
};

const completeArrivalTeleport = (
  entity: Entity,
  bowelsDim: Dimension,
  arrivalPos: Vector3,
  coreFocus: Vector3
): void => {
  if(!retainBowelsEntry(entity))return;
  try {
    entity.clearVelocity();
  } catch {}
  try {
    entity.addEffect("resistance", 40, { amplifier: 4, showParticles: false });
  } catch {}

  entity.teleport(arrivalPos, {
    dimension: bowelsDim,
    facingLocation: coreFocus,
    checkForBlocks: false,
    keepVelocity: false
  });

  try {
    entity.clearVelocity();
  } catch {}

  if (entity instanceof Player) {
    syncBowelsFog(entity, true);
    ensureAtmosphereState(entity);
    updatePlayerAuraLight(entity);
    try {
      entity.playSound("decayed:bowels.transport");
    } catch {}
  }
};

const fallbackImmediateTouchdownEntry = (
  entity: Entity,
  instance: Instance,
  bowelsDim: Dimension,
  arrivalPos: Vector3,
  coreFocus: Vector3
): void => {
  if(!retainBowelsEntry(entity))return;
  try {
    entity.clearVelocity();
  } catch {}
  try {
    entity.addEffect("slow_falling", 160, { showParticles: false });
    entity.addEffect("resistance", 80, { amplifier: 4, showParticles: false });
  } catch {}

  pendingFallbackTouchdown.set(entity.id, {
    instanceId: instance.id,
    until: system.currentTick + 160
  });

  entity.teleport(
    { x: arrivalPos.x, y: arrivalPos.y + 0.25, z: arrivalPos.z },
    {
      dimension: bowelsDim,
      facingLocation: coreFocus,
      checkForBlocks: false,
      keepVelocity: false
    }
  );

  try {
    entity.clearVelocity();
  } catch {}

  if (entity instanceof Player) {
    syncBowelsFog(entity, true);
    ensureAtmosphereState(entity);
    updatePlayerAuraLight(entity);
    try {
      entity.playSound("decayed:bowels.transport");
    } catch {}
  }
};

const bowelsEntryPhaseAllowed=(parent:Entity):boolean=>parent.getComponent("minecraft:skin_id")?.value!==4&&!isCatalystState(parent);
const bowelsEntryHealthAllowed=(rawParent:Entity):boolean=>{
 const parent=resolveBowelsTarget(rawParent),health=parent?.getComponent("minecraft:health")?.currentValue;
 return !!parent&&bowelsEntryPhaseAllowed(parent)&&typeof health==="number"&&Number.isFinite(health)&&health<600;
};
const retainBowelsEntry=(entity:Entity):boolean=>{
 if(!(entity instanceof Player)||entity.dimension.id===BOWELS_DIMENSION)return true;
 const record=recordFor(entity),parent=record?resolveBowelsTarget(world.getEntity(record.owner)):undefined;
 if(parent&&isBowelsParent(parent)&&parent.dimension.id===entity.dimension.id&&bowelsEntryHealthAllowed(parent))return true;
 forgetTravel(entity);return false;
};
export const enterBowels = (entity: Entity, targetParent: Entity): void => {
  const bowelsDim = ensureBowelsDimension();
  if (!bowelsDim) {
    throw new Error("Bowels dimension is unavailable. Leave and reopen the world after installation.");
  }
  if (!entity?.isValid || isFluidSurfaceEntity(entity)) return;
  if (entity.dimension.id === BOWELS_DIMENSION) {
    throw new Error("Already inside Bowels. Use bowels exit.");
  }
  if (inFlightEntries.has(entity.id) || isInBowelsExitGrace(entity)) return;
  if (travelers.size >= MAX_TRAVELERS && !travelers.has(entity.id)) {
    throw new Error("Bowels transport queue is full. Retry after another transport completes.");
  }

  const parent = resolveBowelsTarget(targetParent);
  if (!parent || !isBowelsParent(parent) || parent.dimension.id !== entity.dimension.id) {
    throw new Error("Choose an active main Storm or Catalyst in your dimension.");
  }

  if(!bowelsEntryPhaseAllowed(parent))throw new Error("Bowels entry is unavailable during the Commanded Wither stage.");
  if(entity instanceof Player&&!bowelsEntryHealthAllowed(parent))throw new Error("Bowels entry requires main Storm health strictly below 600.");

  releaseBeamLock(entity, false);

  const instance = ensure(parent, entity);
  const metrics = syncInstanceMetrics(instance, parent);
  const returnPosition = computeSafePlayerReturnPosition(entity, parent);
  const record: BowelsReturn = {
    version: 1,
    instance: instance.id,
    owner: instance.owner,
    dimension: entity.dimension.id,
    position: returnPosition
  };

  set(entity, RETURN, JSON.stringify(record));
  set(entity, EXIT, undefined);
  sessions.set(entity.id, record);
  travelers.set(entity.id, entity);

  const origin = originOf(instance);
  const arrivalPos: Vector3 = {
    x: origin.x + metrics.arrivalRel.x,
    y: origin.y + metrics.arrivalRel.y,
    z: origin.z + metrics.arrivalRel.z
  };
  const coreFocus: Vector3 = {
    x: origin.x + BOWELS_COMMAND_BLOCK_REL.x + 0.5,
    y: 74,
    z: origin.z + BOWELS_COMMAND_BLOCK_REL.z + 0.5
  };

  if (areArrivalChunksLoaded(bowelsDim, origin, metrics, instance, arrivalPos)) {
    primeBowelsArrival(bowelsDim, origin, metrics, instance, () => save(instance));
    coreAndHazards(instance, bowelsDim, metrics, arrivalPos, arrivalPos);
    completeArrivalTeleport(entity, bowelsDim, arrivalPos, coreFocus);
    return;
  }

  inFlightEntries.add(entity.id);
  const areaId = "bwl_in_" + instance.id;

  try {
    ensureArrivalTickingArea(areaId, bowelsDim, arrivalPos).then(() => {
      inFlightEntries.delete(entity.id);

      if (
        !entity.isValid
        || instance.dead
        || entity.dimension.id === BOWELS_DIMENSION
        || (entity.getComponent("minecraft:health")?.currentValue ?? 1) <= 0
      ) {
        if (!entity.isValid || instance.dead || (entity.getComponent("minecraft:health")?.currentValue ?? 1) <= 0) {
          forgetTravel(entity);
        }
        return;
      }

      const freshMetrics = syncInstanceMetrics(instance);
      const readyArrivalPos: Vector3 = {
        x: origin.x + freshMetrics.arrivalRel.x,
        y: origin.y + freshMetrics.arrivalRel.y,
        z: origin.z + freshMetrics.arrivalRel.z
      };
      primeBowelsArrival(bowelsDim, origin, freshMetrics, instance, () => save(instance));
      coreAndHazards(instance, bowelsDim, freshMetrics, readyArrivalPos, readyArrivalPos);
      completeArrivalTeleport(entity, bowelsDim, readyArrivalPos, coreFocus);
    }).catch(error => {
      inFlightEntries.delete(entity.id);
      reportCaughtError(SCOPE, "async arrival ticking area fallback", error, { cooldownTicks: 100 });
      if (!entity.isValid || instance.dead || entity.dimension.id === BOWELS_DIMENSION) return;
      fallbackImmediateTouchdownEntry(entity, instance, bowelsDim, arrivalPos, coreFocus);
    });
  } catch (error) {
    inFlightEntries.delete(entity.id);
    reportCaughtError(SCOPE, "create arrival ticking area fallback", error, { cooldownTicks: 100 });
    fallbackImmediateTouchdownEntry(entity, instance, bowelsDim, arrivalPos, coreFocus);
  }
};

const defeatParentStormFromCore = (instance: Instance): void => {
  let parent = world.getEntity(instance.owner);

  countRuntimeOperation("dynamicReads");
  const migratedId = world.getDynamicProperty("decayed:legacy_catalyst_" + instance.owner);
  if (typeof migratedId === "string" && migratedId.length > 0) {
    countRuntimeOperation("dynamicWrites");
    world.setDynamicProperty("decayed:removed_storm_" + migratedId, true);
    retireStormCheckpoint(migratedId);
    if (!parent?.isValid) {
      parent = world.getEntity(migratedId);
    }
  }

  countRuntimeOperation("dynamicWrites");
  world.setDynamicProperty("decayed:removed_storm_" + instance.owner, true);
  retireStormCheckpoint(instance.owner);

  if (!parent?.isValid) return;
  cleanupLoadedParentStorm(parent, true);
};

const evacuateInstanceTravelers = (instance: Instance): void => {
  const players = cache.players.length ? cache.players : world.getAllPlayers();
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    if (!player?.isValid || player.dimension.id !== BOWELS_DIMENSION) continue;
    const owned = recordFor(player)?.instance ?? instanceAt(player.location)?.id;
    if (owned !== instance.id) continue;
    try {
      exitBowels(player);
    } catch (error) {
      reportCaughtError(SCOPE, "evacuate player after bowels collapse", error, { cooldownTicks: 60 });
    }
  }

  for (const entity of travelers.values()) {
    if (!entity?.isValid || entity instanceof Player || entity.dimension.id !== BOWELS_DIMENSION) continue;
    const owned = recordFor(entity)?.instance ?? instanceAt(entity.location)?.id;
    if (owned !== instance.id) continue;
    try {
      exitBowels(entity);
    } catch {}
  }

  if (instance.hazards) {
    for (let i = 0; i < instance.hazards.length; i++) {
      const hazard = world.getEntity(instance.hazards[i]);
      if (hazard?.isValid) {
        try {
          hazard.remove();
        } catch {}
      }
    }
    instance.hazards = [];
    save(instance);
  }
};

const atmosphereFor = (player: Player, instance: Instance): void => {
  const tick = system.currentTick;
  syncBowelsFog(player);
  const state = ensureAtmosphereState(player);

  if (instance.dead && tick < (evacuateAt.get(instance.id) ?? 0)) {
    if (tick % 10 === 0) {
      try {
        player.runCommand("camerashake add @s 0.350 0.8 positional");
        player.playSound("decayed:bowels.tremble", { volume: 0.9, pitch: 0.75 });
      } catch {}
    }
    return;
  }

  const intensity = Math.min(2, Math.max(0.25, Number(Config.get("bowels.intensity", 1)) || 1));
  if (Config.get("bowels.sickness", true) === true) {
    exposeSickness(player, SICKNESS_EXPOSURE, world.getEntity(instance.owner));
  }

  const ambience = Config.get("bowels.ambience", true) === true;
  if (!ambience && state.ambiencePlaying) {
    player.runCommand("stopsound @s decayed:bowels.loop");
    state.ambiencePlaying = false;
    state.sound = 0;
  }
  if (ambience && tick >= state.sound) {
    if (state.ambiencePlaying) player.runCommand("stopsound @s decayed:bowels.loop");
    player.playSound("decayed:bowels.loop", { volume: 0.55, pitch: 0.78 });
    state.ambiencePlaying = true;
    state.sound = tick + 800 + Math.floor(Math.random() * 400);
  }
  if (Config.get("bowels.tremors", true) === true && tick >= state.tremor) {
    const strength = Math.min(0.3, (0.025 + Math.random() * 0.07 + (signals.get(instance.owner) ?? 0) * 0.09) * intensity);
    player.runCommand("camerashake add @s " + strength.toFixed(3) + " 1 positional");
    player.playSound("bowels.ambient", { volume: 0.65, pitch: 0.8 + Math.random() * 0.3 });
    state.tremor = tick + 90;
  }
  if (tick >= state.heartAmbience) {
    try {
      for (let i = 0; i < 3; i++) {
        player.spawnParticle(
          "decayed:withered_wire_dust_particle",
          {
            x: player.location.x + (Math.random() - 0.5) * 2.4,
            y: player.location.y + 0.6 + Math.random() * 1.4,
            z: player.location.z + (Math.random() - 0.5) * 2.4
          },
          molangVars()
        );
      }
      player.playSound("mob.wither_storm.bowels_ambience", { volume: 1.0, pitch: 1.0 });
    } catch {}
    state.heartAmbience = tick + 800;
  }
  if (tick >= state.corePulse && !instance.coreDefeated) {
    const origin = originOf(instance);
    const corePos = {
      x: origin.x + BOWELS_COMMAND_BLOCK_REL.x + 0.5,
      y: 74.5,
      z: origin.z + BOWELS_COMMAND_BLOCK_REL.z + 0.5
    };
    try {
      if (player.dimension.isChunkLoaded(corePos)) {
        player.dimension.spawnParticle("decayed:elixir", corePos, molangVars());
        player.dimension.playSound("block.command_block_pulse", corePos, { volume: 1.0, pitch: 1.0 });
      }
      player.spawnParticle(
        "decayed:withered_wire_dust_particle",
        { x: player.location.x, y: player.location.y + 1.0, z: player.location.z },
        molangVars()
      );
    } catch {}
    state.corePulse = tick + 220;
  }
  if (getSchedulerHealth().pressure < 2 && tick % 40 < 5) {
    try {
      player.spawnParticle("decayed:wither_sickness", { ...player.location, y: player.location.y + 1 }, molangVars());
    } catch {}
  }
};

const tickTraveler = (entity: Entity): void => {
  if (isFluidSurfaceEntity(entity)) return;
  if (entity instanceof Player && isStormRenderVisit(entity)) return;
  if (inFlightEntries.has(entity.id) && entity.dimension.id !== BOWELS_DIMENSION) return;

  const record = recordFor(entity);
  if (record) {
    if (travelers.size >= MAX_TRAVELERS && !travelers.has(entity.id)) {
      if (entity.dimension.id === BOWELS_DIMENSION) holdFromVoid(entity, instances.get(record.instance));
      return;
    }
    sessions.set(entity.id, record);
    travelers.set(entity.id, entity);
  }

  if (entity.dimension.id !== BOWELS_DIMENSION) {
    if (record) forgetTravel(entity);
    if (entity instanceof Player) clearAtmosphere(entity);
    return;
  }

  const instance = record ? instances.get(record.instance) : instanceAt(entity.location);
  const origin = instance ? originOf(instance) : undefined;

  if (
    instance
    && !instance.dead
    && (countRuntimeOperation("dynamicReads"), world.getDynamicProperty("decayed:removed_storm_" + instance.owner)) === true
  ) {
    instance.dead = true;
    save(instance);
  }

  const collapseDeadline = instance ? evacuateAt.get(instance.id) : undefined;
  const collapseFinished = instance?.dead === true && (collapseDeadline === undefined || system.currentTick >= collapseDeadline);
  const outOfBounds =
    !!origin
    && (
      Math.abs(entity.location.x - origin.x) > BOWELS_MAX_EXTENT - 32
      || Math.abs(entity.location.z - origin.z) > BOWELS_MAX_EXTENT - 32
    );

  if (
    !instance
    || entity.location.y < BOWELS_FALL_Y
    || collapseFinished
    || outOfBounds
    || get(entity, EXIT) === true
  ) {
    if (system.currentTick >= (retryAt.get(entity.id) ?? 0)) {
      exitBowels(entity);
    } else if (entity.location.y < BOWELS_FALL_Y) {
      holdFromVoid(entity, instance);
    }
    return;
  }

  if (entity instanceof Player) {
    const metrics = syncInstanceMetrics(instance);
    atmosphereFor(entity, instance);
    if (system.currentTick % 40 < 5) {
      coreAndHazards(instance, entity.dimension, metrics, entity.location);
    }
  }
};

const runWorldgenCoordinator = (): void => {
  const players = cache.players;
  let hasBowelsPlayer = false;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p?.isValid && p.dimension.id === BOWELS_DIMENSION) {
      hasBowelsPlayer = true;
      break;
    }
  }
  if (!hasBowelsPlayer) return;

  if (!ready && !ensureBowelsDimension()) return;
  tryLoad();

  worldgenTargets.length = 0;
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    if (!player?.isValid || player.dimension.id !== BOWELS_DIMENSION) continue;
    const record = recordFor(player);
    const instance = (record ? instances.get(record.instance) : undefined) ?? instanceAt(player.location);
    if (!instance || instance.dead) continue;

    const metrics = syncInstanceMetrics(instance);
    const pendingTouchdown = pendingFallbackTouchdown.get(player.id);
    if (pendingTouchdown && system.currentTick > pendingTouchdown.until) {
      pendingFallbackTouchdown.delete(player.id);
    }

    const onRingZeroReady =
      pendingTouchdown && pendingTouchdown.instanceId === instance.id
        ? (readyPlayer: Player, readyArrivalPos: Vector3): void => {
            pendingFallbackTouchdown.delete(readyPlayer.id);
            try {
              readyPlayer.teleport(readyArrivalPos, {
                dimension: readyPlayer.dimension,
                checkForBlocks: false,
                keepVelocity: false
              });
              readyPlayer.clearVelocity();
              readyPlayer.removeEffect("slow_falling");
              syncBowelsFog(readyPlayer);
              updatePlayerAuraLight(readyPlayer);
            } catch {}
            coreAndHazards(instance, readyPlayer.dimension, metrics, readyArrivalPos, readyArrivalPos);
          }
        : undefined;

    worldgenTargets[worldgenTargets.length] = {
      player,
      instance,
      metrics,
      saveInstance: () => save(instance),
      onRingZeroReady
    };
  }

  if (worldgenTargets.length > 0) {
    tickBowelsWorldgen(worldgenTargets);
  }
};

const tickNaturalBowelsEntry = (): void => {
  const players = cache.players;
  if (players.length === 0) return;

  const dragons = cache.dragons;
  const commanded = cache.commandedWithers;
  if (dragons.length === 0 && commanded.length === 0) return;

  if (!ready && !ensureBowelsDimension()) return;

  for (let pIdx = 0; pIdx < players.length; pIdx++) {
    const player = players[pIdx];
    if (!player?.isValid) continue;
    if (player.dimension.id === BOWELS_DIMENSION) continue;
    if (isStormRenderVisit(player) || inFlightEntries.has(player.id) || isInBowelsExitGrace(player)) continue;
    if ((player.getComponent("minecraft:health")?.currentValue ?? 0) <= 0) continue;
    if (player.getGameMode()?.toLowerCase() === "spectator") continue;

    const px = player.location.x;
    const py = player.location.y;
    const pz = player.location.z;
    const pDim = player.dimension.id;

    let matchedStorm: Entity | undefined;
    let prewarmStorm: Entity | undefined;

    for (const pool of [dragons, commanded]) {
      if (matchedStorm) break;
      for (let dIdx = 0; dIdx < pool.length; dIdx++) {
        const cand = pool[dIdx];
        if (!cand?.isValid || cand.dimension.id !== pDim || !isStormBodyDragon(cand)) continue;
        const dy = py - cand.location.y;
        if (dy < -4 || dy > 12) continue;
        const dx = px - cand.location.x;
        const dz = pz - cand.location.z;
        const horizSq = dx * dx + dz * dz;
        if (horizSq > 14.0 * 14.0) continue;

        if (!isBowelsParent(cand)||!bowelsEntryHealthAllowed(cand)) continue;
        const playDead = isPlayDeadStorm(cand);
        if (playDead) {
          if (horizSq <= 7.5 * 7.5 && dy >= -3 && dy <= 9) {
            matchedStorm = cand;
            break;
          }
          prewarmStorm ??= cand;
        } else if (horizSq <= 4.2 * 4.2 && dy >= -2 && dy <= 5) {
          matchedStorm = cand;
          break;
        } else if (horizSq <= 12.0 * 12.0 && dy >= -3 && dy <= 9) {
          prewarmStorm ??= cand;
        }
      }
    }

    if (matchedStorm) {
      try {
        enterBowels(player, matchedStorm);
      } catch (error) {
        reportCaughtError(SCOPE, "natural bowels breach or maw entry", error, { cooldownTicks: 60 });
      }
    } else if (prewarmStorm) {
      prewarmBowelsForStorm(prewarmStorm, player);
    }
  }
};

const tickPlayers = (): void => {
  if (!ready && !ensureBowelsDimension()) return;
  tryLoad();

  const owners = cache.dragons;
  if (owners.length) prepareParent(owners[ownerCursor++ % owners.length]);

  const visited = new Set<string>();
  const players = cache.players;
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    if (!player?.isValid) continue;
    if (player.dimension.id === BOWELS_DIMENSION) {
      syncBowelsFog(player);
      updatePlayerAuraLight(player);
    } else {
      if (playerAuraCells.has(player.id)) {
        clearPlayerAuraLight(player.id);
      }
      if (atmosphere.has(player.id)) {
        clearAtmosphere(player, true);
      } else {
        syncBowelsFog(player);
      }
    }
  }

  for (let i = 0; i < Math.min(8, players.length); i++) {
    const player = players[playerCursor++ % players.length];
    if (!player?.isValid) continue;
    visited.add(player.id);
    try {
      tickTraveler(player);
    } catch (error) {
      reportCaughtError(SCOPE, "update owned player", error, { cooldownTicks: 200 });
    }
  }

  const entities = [...travelers.values()].filter(entity => !visited.has(entity.id));
  for (let i = 0; i < Math.min(8, entities.length); i++) {
    const entity = entities[travelerCursor++ % entities.length];
    try {
      if (entity.isValid) {
        tickTraveler(entity);
      } else {
        travelers.delete(entity.id);
        sessions.delete(entity.id);
        inFlightEntries.delete(entity.id);
        pendingFallbackTouchdown.delete(entity.id);
      }
    } catch (error) {
      reportCaughtError(SCOPE, "update transported entity", error, { cooldownTicks: 200 });
    }
  }

  setRuntimeGauge(SCOPE, "activeEntities", sessions.size);
};

const fallEntities = (): void => {
  if (!ready || !loaded) return;
  const occupied = [
    ...new Set(
      cache.players
        .filter(player => player.isValid && player.dimension.id === BOWELS_DIMENSION)
        .map(player => recordFor(player)?.instance ?? instanceAt(player.location)?.id)
        .filter((id): id is string => !!id)
    )
  ];
  if (!occupied.length) return;
  const instance = instances.get(occupied[entityCursor++ % occupied.length]);
  if (!instance) return;
  const origin = originOf(instance);
  const dimension = world.getDimension(BOWELS_DIMENSION);
  countRuntimeOperation("entityQueries");
  const entities = dimension.getEntities({
    location: { x: origin.x - BOWELS_MAX_EXTENT, y: dimension.heightRange.min, z: origin.z - BOWELS_MAX_EXTENT },
    volume: {
      x: BOWELS_MAX_EXTENT * 2,
      y: BOWELS_FALL_Y - dimension.heightRange.min,
      z: BOWELS_MAX_EXTENT * 2
    },
    closest: 64,
    excludeTypes: ["minecraft:player", CORE, VISUALS],
    excludeFamilies: ["fluid_surface"]
  });

  let handled = 0;
  for (const entity of entities) {
    if (handled >= 16) break;
    if (isFluidSurfaceEntity(entity) || entity.location.y >= BOWELS_FALL_Y || instanceAt(entity.location)?.id !== instance.id) continue;
    handled++;
    try {
      if (get(entity, OWNER) === instance.id) {
        entity.remove();
      } else if (system.currentTick >= (retryAt.get(entity.id) ?? 0)) {
        exitBowels(entity);
      } else {
        holdFromVoid(entity, instance);
      }
    } catch (error) {
      reportCaughtError(SCOPE, "recover falling entity", error, { cooldownTicks: 200 });
    }
  }
};

const protect = (block: { dimension: Dimension; location: Vector3 }): void => {
  if (!ready || block.dimension.id !== BOWELS_DIMENSION) return;
  const instance = instanceAt(block.location);
  if (!instance) return;
  const tile = bowelsTile(originOf(instance), block.location);
  if (!instance.protected.includes(tile) && instance.protected.length < 4096) {
    instance.protected[instance.protected.length] = tile;
    save(instance);
  }
};

const clearWeather = (): void => {
  nextWeather = system.currentTick + 12000;
  try {
    world.getDimension(BOWELS_DIMENSION).setWeather(WeatherType.Clear, 1_000_000);
  } catch (error) {
    reportCaughtError(SCOPE, "clear custom dimension weather", error, { cooldownTicks: 12000 });
  }
};

registerBeamMouthSwallow({
  canSwallow: (player, owner) =>
    !inFlightEntries.has(player.id)
    && !isInBowelsExitGrace(player)
    && player.dimension.id !== BOWELS_DIMENSION
    && player.dimension.id === owner.dimension.id
    && isBowelsParent(owner)
    && bowelsEntryHealthAllowed(owner),
  onApproach: (player, owner) => {
    try {
      prewarmBowelsForStorm(owner, player);
    } catch {}
  },
  swallow: (player, owner) => {
    try {
      enterBowels(player, owner);
    } catch (error) {
      reportCaughtError(SCOPE, "tractor beam mouth swallow", error, { cooldownTicks: 60 });
    }
  }
});

system.beforeEvents.startup.subscribe(
  profileCallback(SCOPE + "/register", ({ dimensionRegistry }) => {
    try {
      dimensionRegistry.registerCustomDimension(BOWELS_DIMENSION);
    } catch (error) {
      reportCaughtError(SCOPE, "register custom dimension; first installation needs world re-entry", error, {
        level: "error"
      });
    }
  })
);

world.afterEvents.worldLoad.subscribe(
  profileCallback(SCOPE + "/load", () => {
    if (!ensureBowelsDimension()) {
      reportCaughtError(SCOPE, "load custom dimension", new Error("Bowels dimension unavailable on worldLoad"), {
        level: "error"
      });
      return;
    }
    clearWeather();
  })
);

world.afterEvents.playerDimensionChange.subscribe(
  profileCallback(SCOPE + "/dim-change", ({ player, fromDimension, toDimension }) => {
    if (toDimension.id === BOWELS_DIMENSION) {
      syncBowelsFog(player, true);
      ensureAtmosphereState(player);
      updatePlayerAuraLight(player);
      scheduleNextTick(SCOPE + "/fog-entry-retry", "visual", () => {
        if (player.isValid && player.dimension.id === BOWELS_DIMENSION) {
          syncBowelsFog(player);
        }
      });
    } else if (fromDimension.id === BOWELS_DIMENSION) {
      clearPlayerAuraLight(player.id);
      forgetBowelsWorldgenPlayer(player.id);
      clearAtmosphere(player, true);
      scheduleNextTick(SCOPE + "/fog-exit-retry", "visual", () => {
        if (player.isValid && player.dimension.id !== BOWELS_DIMENSION) {
          syncBowelsFog(player, true);
        }
      });
    }
  })
);

world.afterEvents.playerLeave.subscribe(
  profileCallback(SCOPE + "/leave", ({ playerId }) => {
    inFlightEntries.delete(playerId);
    exitGraceUntil.delete(playerId);
    pendingFallbackTouchdown.delete(playerId);
    sessions.delete(playerId);
    travelers.delete(playerId);
    retryAt.delete(playerId);
    atmosphere.delete(playerId);
    fogApplied.delete(playerId);
    lastCoreHudAt.delete(playerId);
    clearPlayerAuraLight(playerId);
    forgetBowelsWorldgenPlayer(playerId);
  })
);

world.afterEvents.playerSpawn.subscribe(
  profileCallback(SCOPE + "/respawn", ({ player, initialSpawn }) => {
    if (!ready && !ensureBowelsDimension()) return;
    if (!player.isValid) return;

    if (player.dimension.id === BOWELS_DIMENSION) {
      syncBowelsFog(player, true);
      ensureAtmosphereState(player);
      updatePlayerAuraLight(player);
      if (initialSpawn) {
        scheduleNextTick(SCOPE + "/fog-spawn-retry", "visual", () => {
          if (player.isValid && player.dimension.id === BOWELS_DIMENSION) {
            syncBowelsFog(player, true);
          }
        });
      }
      return;
    }

    clearPlayerAuraLight(player.id);
    forgetBowelsWorldgenPlayer(player.id);
    if (!initialSpawn && parseBowelsReturn(get(player, RETURN))) {
      forgetTravel(player);
    }
    clearAtmosphere(player, true);
  })
);

world.afterEvents.entityLoad.subscribe(
  profileCallback(SCOPE + "/entity-load", ({ entity }) => {
    prepareParent(entity);
    if (!ready && !ensureBowelsDimension()) return;
    if (!entity.isValid) return;

    if (entity.typeId === CORE) {
      ensureCoreEquipped(entity);
      const savedShield = Number(get(entity, CORE_SHIELD_HP_PROP) ?? 0);
      if (Number.isFinite(savedShield) && savedShield > 0) {
        coreShieldHp.set(entity.id, savedShield);
      }
    }

    if (travelers.size >= MAX_TRAVELERS && !travelers.has(entity.id)) return;
    const record = parseBowelsReturn(get(entity, RETURN));
    if (record) {
      sessions.set(entity.id, record);
      travelers.set(entity.id, entity);
    }
  })
);

world.afterEvents.entitySpawn.subscribe(
  profileCallback(SCOPE + "/natural-spawn", ({ entity, cause }) => {
    prepareParent(entity);
    if (
      ready
      && entity.isValid
      && cause === EntityInitializationCause.Spawned
      && entity.dimension.id === BOWELS_DIMENSION
      && PASSIVE_TYPES.has(entity.typeId)
      && !get(entity, RETURN)
    ) {
      entity.remove();
    }
  })
);

world.afterEvents.playerPlaceBlock.subscribe(profileCallback(SCOPE + "/protect-place", ({ block }) => protect(block)));
world.afterEvents.playerBreakBlock.subscribe(profileCallback(SCOPE + "/protect-break", ({ block }) => protect(block)));

world.beforeEvents.entityHurt.subscribe(
  profileCallback(SCOPE + "/core-shield-before-hurt", event => {
    const core = event.hurtEntity;
    if (core.typeId !== CORE || event.damage <= 0) return;
    const attacker = resolveCoreAttacker(event.damageSource);
    if (!attacker.allowed) return;

    let shield = coreShieldHp.get(core.id);
    if (shield === undefined) {
      try {
        const raw = core.getDynamicProperty(CORE_SHIELD_HP_PROP);
        shield = typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, raw) : 0;
        coreShieldHp.set(core.id, shield);
      } catch {
        shield = 0;
      }
    }
    if (shield <= 0) return;

    const attackerPlayer = attacker.player;
    if (shield >= event.damage) {
      const nextShield = shield - event.damage;
      coreShieldHp.set(core.id, nextShield);
      event.cancel = true;
      const shieldBrokeNow = nextShield <= 0;
      scheduleNextTick(SCOPE + "/core-shield-feedback", "critical", () => {
        if (!core.isValid) return;
        set(core, CORE_SHIELD_HP_PROP, nextShield);
        playBowelsCoreHitFeedback(core);
        showCoreStatusActionBar(core, attackerPlayer, shieldBrokeNow, false);
        const owned = instances.get(String(get(core, OWNER)));
        if (owned) signals.set(owned.owner, 0.75);
      });
    } else {
      coreShieldHp.set(core.id, 0);
      shieldBrokenCores.add(core.id);
      event.damage = event.damage - shield;
      scheduleNextTick(SCOPE + "/core-shield-depleted", "critical", () => {
        shieldBrokenCores.delete(core.id);
        if (!core.isValid) return;
        set(core, CORE_SHIELD_HP_PROP, 0);
        const owned = instances.get(String(get(core, OWNER)));
        if (owned) signals.set(owned.owner, 0.85);
      });
    }
  }),
  { entityFilter: { type: CORE } }
);

world.afterEvents.entityHurt.subscribe(
  profileCallback(SCOPE + "/hurt", ({ hurtEntity, damage, damageSource }) => {
    if (!ready) return;
    const instance = byOwner.get(hurtEntity.id);
    if (instance) signals.set(instance.owner, Math.min(1, damage / 40));

    if (hurtEntity.typeId === CORE && damage > 0) {
      const shieldJustBroke = shieldBrokenCores.delete(hurtEntity.id);
      const attacker = resolveCoreAttacker(damageSource);
      const curHp = hurtEntity.getComponent("minecraft:health")?.currentValue ?? 0;
      if (curHp > 0 && (attacker.allowed || shieldJustBroke)) {
        showCoreStatusActionBar(hurtEntity, attacker.player, shieldJustBroke, false);
      }
      const owned = instances.get(String(get(hurtEntity, OWNER)));
      if (owned) signals.set(owned.owner, Math.min(1, Math.max(0.4, damage / 30)));
    }
  })
);

world.afterEvents.entityDie.subscribe(
  profileCallback(SCOPE + "/death", ({ deadEntity }) => {
    if (deadEntity instanceof Player) {
      clearPlayerAuraLight(deadEntity.id);
    }

    if (!ready && !ensureBowelsDimension()) return;

    const stormInstance = byOwner.get(deadEntity.id);
    if (stormInstance && (isPermanentMainStormDeath(deadEntity) || isCatalystState(deadEntity))) {
      stormInstance.dead = true;
      save(stormInstance);
      evacuateAt.set(stormInstance.id, system.currentTick + COLLAPSE_EVACUATION_DELAY_TICKS);
    }

    if (deadEntity.typeId === CORE) {
      coreShieldHp.delete(deadEntity.id);
      shieldBrokenCores.delete(deadEntity.id);
      showCoreStatusActionBar(deadEntity, undefined, false, true);
      try {
        countRuntimeOperation("entityQueries");
        const visuals = deadEntity.dimension.getEntities({
          type: VISUALS,
          location: deadEntity.location,
          maxDistance: 8,
          closest: 8
        });
        for (const vis of visuals) {
          if (vis.isValid) vis.remove();
        }
      } catch {}

      const owned = instances.get(String(get(deadEntity, OWNER))) ?? instanceAt(deadEntity.location);
      if (owned) {
        owned.coreDefeated = true;
        owned.dead = true;
        save(owned);
        signals.set(owned.owner, 1);
        evacuateAt.set(owned.id, system.currentTick + COLLAPSE_EVACUATION_DELAY_TICKS);

        const collapsedInstance = owned;
        scheduleTimeout(
          SCOPE + "/core-collapse-evacuate",
          "critical",
          () => evacuateInstanceTravelers(collapsedInstance),
          COLLAPSE_EVACUATION_DELAY_TICKS
        );

        const players = cache.players.length ? cache.players : world.getAllPlayers();
        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          if (!p?.isValid || p.dimension.id !== BOWELS_DIMENSION) continue;
          const pInst = recordFor(p)?.instance ?? instanceAt(p.location)?.id;
          if (pInst !== owned.id) continue;
          try {
            p.playSound(STORM_DEATH_SOUND, { volume: 1, pitch: 1 });
          } catch (error) {
            reportCaughtError(SCOPE, "play core death sound for interior player", error, { cooldownTicks: 20 });
          }
          try {
            p.runCommand("camerashake add @s 0.450 3.0 positional");
            p.playSound("decayed:bowels.tremble", { volume: 1.0, pitch: 0.7 });
          } catch {}
        }

        try {
          defeatParentStormFromCore(owned);
        } catch (error) {
          reportCaughtError(SCOPE, "defeat parent storm on core death", error, { cooldownTicks: 100 });
        }
      }
    }

    if (inFlightEntries.has(deadEntity.id)) {
      forgetTravel(deadEntity);
    }
  })
);

world.afterEvents.entityRemove.subscribe(
  profileCallback(SCOPE + "/remove", ({ removedEntityId }) => {
    if (!ready) return;
    inFlightEntries.delete(removedEntityId);
    pendingFallbackTouchdown.delete(removedEntityId);
    coreShieldHp.delete(removedEntityId);
    shieldBrokenCores.delete(removedEntityId);
    sessions.delete(removedEntityId);
    travelers.delete(removedEntityId);
    retryAt.delete(removedEntityId);
    const instance = byOwner.get(removedEntityId);
    if (
      instance
      && !instance.dead
      && (countRuntimeOperation("dynamicReads"), world.getDynamicProperty("decayed:removed_storm_" + removedEntityId)) === true
    ) {
      instance.dead = true;
      save(instance);
      evacuateAt.set(instance.id, system.currentTick + COLLAPSE_EVACUATION_DELAY_TICKS);
    }
  })
);

scheduleInterval(SCOPE + "/worldgen", "critical", runWorldgenCoordinator, 2, 95);
scheduleInterval(SCOPE + "/natural-entry", "gameplay", tickNaturalBowelsEntry, 4, 60);
scheduleInterval(SCOPE + "/transport", "critical", tickPlayers, 5, 100);
scheduleInterval(SCOPE + "/fall", "critical", fallEntities, 20, 40);
scheduleInterval(
  SCOPE + "/signals",
  "background",
  () => {
    signals.clear();
    if (ready && system.currentTick >= nextWeather) clearWeather();
  },
  1200,
  10
);

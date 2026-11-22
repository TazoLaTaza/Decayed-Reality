import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { isCatalystState } from "../core/stormIdentity.js";
import { removeCommandedHeads } from "../storm_head/commandedHeads.js";
import { commandedDashes } from "../ticking/commandedDash.js";
import { isCrumblingBlock,landCrumblingBlock } from "../biology/crumbling.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { EquipmentSlot, ItemStack, system, world } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector2, Vector3 } from "@minecraft/server";
import { cache } from "./cache.js";
import {clearModelHand} from "./modelEquipment.js";
import { getComponentValue, hasFamily, isReplaceableBlock, validEntity } from "./clusterUtils.js";

/** CWSBP-style native-physics debris. This system never enrolls debris into decayed:cluster mechanics. */
export const STORM_DEATH_SCATTER_CONFIG = {
  entityType: "decayed:falling_block",
  tickInterval: 1,
  playDeadChance: 0.3,
  playDeadBurst: 3,
  playDeadInitialBurst: 15,
  playDeadDurationTicks: 80,
  playDeadMinGroundDistance: 10,
  lowHealthThreshold: 500,
  lowHealthChance: 0.25,
  lowHealthBurst: 3,
  lowHealthInitialBurst: 5,
  deathBurstTicks: 140,
  deathChance: 0.4,
  deathBurst: 5,
  deathInitialBurst: 4,
  deathBigChance: 0.4,
  severedDeathBurstTicks: 100,
  severedDeathChance: 0.4,
  severedDeathBurst: 4,
  severedDeathInitialBurst: 12,
  severedDeathBigChance: 0.25,
  devourChance: 0.15,
  devourBurst: 2,
  devourInitialBurst: 4,
  devourBigChance: 0.2,
  spawnSpread: 2.5,
  smallHorizontalImpulse: 8,
  bigHorizontalImpulse: 6.5,
  verticalImpulseMin: 1,
  verticalImpulseMax: 2,
  maxLiveFallingBlocks: 320,
  bigLandingExtraMin: 2,
  bigLandingExtraMax: 4,
} as const;

/** Script-editable developer switches. Devour emission can also be toggled with `scriptevent decayed:storm_falling_blocks devour on|off|toggle`. */
export const STORM_FALLING_BLOCK_DEV = { devourEnabled: false, log: false };

export const STORM_FLESH_BLOCK_IDS = [
  "decayed:bleeding_storm_flesh",
  "decayed:burned_storm_flesh",
  "decayed:hardened_storm_flesh",
  "decayed:storm_flesh_a",
  "decayed:storm_flesh_b",
  "decayed:storm_flesh_c",
  "decayed:storm_flesh_d",
  "decayed:storm_flesh_e",
  "decayed:storm_flesh_f",
  "decayed:storm_flesh_g",
] as const;

export const STORM_WITHERED_BLOCK_IDS = [
  "decayed:withered_bone_block",
  "decayed:withered_dirt",
  "decayed:withered_tiles",
  "decayed:withered_stone",
  "decayed:withered_planks",
  "decayed:withered_leaves",
  "decayed:withered_grass",
  "decayed:withered_bush_top",
  "decayed:withered_bush_middle",
  "decayed:withered_bush_bottom",
  "decayed:withered_mud",
  "decayed:withered_log",
  "decayed:withered_clay",
  "decayed:withered_wood",
  "decayed:withered_cobblestone",
  "decayed:withered_vine",
  "decayed:withered_gravel",
  "decayed:runic_withered_brick",
  "decayed:withered_sandstone",
  "decayed:withered_sandstone_slab",
  "decayed:withered_sandstone_stairs",
  "decayed:withered_sandstone_wall",
  "decayed:withered_smooth_sandstone",
  "decayed:withered_smooth_sandstone_slab",
  "decayed:withered_smooth_sandstone_stairs",
  "decayed:withered_mushroom",
  "decayed:withered_mushroom_model",
  "decayed:withered_mushroom_block",
  "decayed:twisted_withered_mushroom",
  "decayed:withered_compressed_sand",
  "decayed:withered_compressed_wood",
  "decayed:withered_compressed_cobblestone",
  "decayed:withered_dust",
  "decayed:withered_moss_block",
  "decayed:withered_moss_carpet",
  "decayed:withered_stalagmite",
  "decayed:withered_stone_slab",
  "decayed:decayed_stone_stair",
  "decayed:decayed_plank_slab",
  "decayed:decayed_plank_fence",
  "decayed:decayed_wood_stairs",
  "decayed:withered_tile_slab",
  "decayed:withered_tile_stairs",
  "decayed:withered_tile_wall",
  "decayed:chiseled_withered_tiles",
  "decayed:chiseled_withered_tile_slab",
  "decayed:chiseled_withered_tile_stairs",
  "decayed:chiseled_withered_tile_wall",
  "decayed:withered_cobblestone_slab",
  "decayed:withered_cobblestone_stairs",
  "decayed:withered_cobblestone_wall",
  "decayed:withered_jukebox",
  "decayed:withered_roots",
  "decayed:withered_sand_block",
] as const;

const BLOCK_PROPERTY = "decayed:storm_falling_block_type";
const CONFIGURED_TAG = "storm_falling_configured";
const LANDED_TAG = "storm_falling_landed";
const DEV_EVENT = "decayed:storm_falling_blocks";
const LAND_EVENT = "decayed:storm_falling_block_land";
const LANDING_OFFSETS: readonly Vector3[] = [
  { x: 0, y: 0, z: 0 },
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
  { x: 1, y: 0, z: 1 },
  { x: 1, y: 0, z: -1 },
  { x: -1, y: 0, z: 1 },
  { x: -1, y: 0, z: -1 },
  { x: 2, y: 0, z: 0 },
  { x: -2, y: 0, z: 0 },
  { x: 0, y: 0, z: 2 },
  { x: 0, y: 0, z: -2 },
];

type PayloadMode = "mixed" | "flesh";
type KnownBody = {
  dimension: Dimension;
  location: Vector3;
  skin: number;
  health: number;
  playDead: boolean;
  devour: boolean;
};
type KnownSevered = {
  dimension: Dimension;
  location: Vector3;
  health: number;
  rotation: Vector2;
  pitch: number;
  roll: number;
};
type DeathEmitter = {
  storm?: Entity;
  dimension: Dimension;
  location: Vector3;
  remaining: number;
  chance: number;
  burst: number;
  bigChance: number;
  payloadMode: PayloadMode;
  severed: boolean;
};

const knownBodies = new Map<string, KnownBody>();
const knownSevereds = new Map<string, KnownSevered>();
const playDeadEmitters = new Map<string, number>();
const deathEmitters = new Map<string, DeathEmitter>();
const liveFallingBlocks = new Map<string, Entity>();
let payloadPool: string[] = [...STORM_FLESH_BLOCK_IDS, ...STORM_WITHERED_BLOCK_IDS],
  started = false,
  lastPruneTick = 0;

const random = (min: number, max: number): number => min + Math.random() * (max - min);
const randomInt = (min: number, max: number): number => min + Math.floor(Math.random() * (max - min + 1));
const health = (entity: Entity): number => {
  if (!validEntity(entity)) return Infinity;
  try {
    return entity.getComponent("minecraft:health")?.currentValue ?? Infinity;
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      'return entity.getComponent("minecraft:health")?.currentValue??Infinity at source line 142',
      error,
    );
    return Infinity;
  }
};
const stringProperty = (entity: Entity, id: string): string => {
  if (!validEntity(entity)) return "";
  try {
    return String(entity.getProperty(id) ?? "").toLowerCase();
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      'return String(entity.getProperty(id)??"").toLowerCase() at source line 143',
      error,
    );
    return "";
  }
};
const isSolid = (block: Block | undefined): boolean => {
  try {
    return !!block && !block.isAir && !block.isLiquid;
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "return !!block&&!block.isAir&&!block.isLiquid at source line 144",
      error,
    );
    return false;
  }
};
const hasTag = (entity: Entity, tag: string): boolean => {
  if (!validEntity(entity)) return false;
  try {
    return entity.hasTag(tag);
  } catch (error) {
    reportCaughtError("clusters/stormDeathScatter", "return entity.hasTag(tag) at source line 145", error);
    return false;
  }
};

/** Finds only the real main body, excluding skin-10 head dragons. */
const isMainStormBodyIdentity = (entity: Entity): boolean => {
  if (!validEntity(entity)) return false;
  try {
    if (entity.typeId !== "minecraft:ender_dragon") return false;
    const cached = cache.stormDragonDataById?.get(entity.id),
      skin = cached?.skinId ?? getComponentValue(entity, "minecraft:skin_id", -1);
    return (
      skin !== 10 &&
      !isCatalystState(entity) &&
      (cached?.isMainStorm === true || hasFamily(entity, "main_wither_storm"))
    );
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      'if(entity.typeId!=="minecraft:ender_dragon")return false; const cached=cache.stormDragonDataById?.get(entity.id),skin=cached?.skinId??getCom at source line 153',
      error,
    );
    return false;
  }
};

const isSeveredBodyIdentity = (entity: Entity): boolean => {
  if (!validEntity(entity)) return false;
  try {
    if (
      entity.typeId !== "minecraft:ender_dragon" ||
      getComponentValue(entity, "minecraft:skin_id", -1) === 10
    )
      return false;
    const variant = getComponentValue(entity, "minecraft:variant", -1),
      phase = stringProperty(entity, "decayed:storm_phases");
    return (
      variant === 14 ||
      variant === 15 ||
      phase === "severed_left" ||
      phase === "severed_right" ||
      hasTag(entity, "s_l") ||
      hasTag(entity, "s_r")
    );
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      'if(entity.typeId!=="minecraft:ender_dragon"||getComponentValue(entity,"minecraft:skin_id",-1)===10)return false; const variant=getComponentV at source line 161',
      error,
    );
    return false;
  }
};

const isKnownBody = (entity: Entity): boolean =>
  knownBodies.has(entity.id) || isMainStormBodyIdentity(entity);
const isKnownSevered = (entity: Entity): boolean =>
  knownSevereds.has(entity.id) || isSeveredBodyIdentity(entity);
const isPlayDead = (entity: Entity, skin = getComponentValue(entity, "minecraft:skin_id", -1)): boolean =>
  stringProperty(entity, "decayed:storm_cycles") === "play_dead" || skin === 2;
const isDevour = (entity: Entity, skin = getComponentValue(entity, "minecraft:skin_id", -1)): boolean =>
  stringProperty(entity, "decayed:storm_cycles") === "devour" ||
  stringProperty(entity, "decayed:storm_phases") === "phase_devour" ||
  skin === 3;

export const refreshStormFallingBlockPayloads = (): readonly string[] =>
  (payloadPool = [...STORM_FLESH_BLOCK_IDS, ...STORM_WITHERED_BLOCK_IDS]);
const payloads = (): string[] => payloadPool;
const randomPayload = (mode: PayloadMode = "mixed"): string => {
  const blocks = mode === "flesh" ? STORM_FLESH_BLOCK_IDS : payloadPool;
  return blocks[Math.floor(Math.random() * blocks.length)];
};

const rememberBody = (entity: Entity, currentHealth = health(entity)): KnownBody | undefined => {
  if (!entity.isValid) return knownBodies.get(entity.id);
  if (!isMainStormBodyIdentity(entity) && !knownBodies.has(entity.id)) return undefined;
  const previous = knownBodies.get(entity.id);
  try {
    const skin = getComponentValue(entity, "minecraft:skin_id", previous?.skin ?? -1),
      snapshot: KnownBody = {
        dimension: entity.dimension,
        location: { ...entity.location },
        skin,
        health: Number.isFinite(currentHealth) ? currentHealth : (previous?.health ?? Infinity),
        playDead: isPlayDead(entity, skin),
        devour: isDevour(entity, skin),
      };
    knownBodies.set(entity.id, snapshot);
    return snapshot;
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      'const skin=getComponentValue(entity,"minecraft:skin_id",previous?.skin??-1),snapshot:KnownBody={ dimension:entity.dimension,location:{...ent at source line 183',
      error,
    );
    return previous;
  }
};

const rememberSevered= (entity: Entity, currentHealth = health(entity)): KnownSevered | undefined => {
  if (!entity.isValid) return knownSevereds.get(entity.id);
  if (!isSeveredBodyIdentity(entity) && !knownSevereds.has(entity.id)) return undefined;
  const previous = knownSevereds.get(entity.id);
  try {
    const snapshot: KnownSevered = {
      dimension: entity.dimension,
      location: { ...entity.location },
      health: Number.isFinite(currentHealth) ? currentHealth : (previous?.health ?? Infinity),
      rotation: currentHealth <= 0 && previous ? previous.rotation : entity.getRotation(),
      pitch:
        currentHealth <= 0 && previous
          ? previous.pitch
          : Number(entity.getProperty("decayed:head_aim_pitch") ?? 0),
      roll:
        currentHealth <= 0 && previous
          ? previous.roll
          : Number(entity.getProperty("decayed:head_aim_yaw") ?? 0),
    };
    knownSevereds.set(entity.id, snapshot);
    return snapshot;
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "const snapshot:KnownSevered={dimension:entity.dimension,location:{...entity.location},health:Number.isFinite(currentHealth)?currentHealth:pr at source line 192",
      error,
    );
    return previous;
  }
};

const groundDistance= (storm: Entity, maxDistance = 160): number | undefined => {
  try {
    const hit =
      (countRuntimeOperation("raycasts"),
      storm.dimension.getBlockFromRay(
        storm.location,
        { x: 0, y: -1, z: 0 },
        { maxDistance, includeLiquidBlocks: false, includePassableBlocks: false },
      ));
    if (!hit?.block || hit.block.isLiquid) return undefined;
    return Math.max(0, storm.location.y - (hit.block.y + 1));
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "const hit=storm.dimension.getBlockFromRay(storm.location,{x:0,y:-1,z:0},{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false}) at source line 200",
      error,
    );
    return undefined;
  }
};

const scatterLocation = (origin: Vector3): Vector3 => ({
  x: origin.x + random(-STORM_DEATH_SCATTER_CONFIG.spawnSpread, STORM_DEATH_SCATTER_CONFIG.spawnSpread),
  y: origin.y + random(-1, 1.5),
  z: origin.z + random(-STORM_DEATH_SCATTER_CONFIG.spawnSpread, STORM_DEATH_SCATTER_CONFIG.spawnSpread),
});

const pruneFallingBlocks = (): void => {
  if (system.currentTick - lastPruneTick < 20) return;
  lastPruneTick = system.currentTick;
  for (const [id, entity] of liveFallingBlocks) if (!validEntity(entity)) liveFallingBlocks.delete(id);
};

/** Mirrors CWSBP's entitySpawn setup: choose corrupted payload, equip it, then apply one native impulse. */
const configureFallingBlock = (entity: Entity, forcedBlockType?: string): void => {
  if (!validEntity(entity) || entity.typeId !== STORM_DEATH_SCATTER_CONFIG.entityType) return;
  if (getComponentValue(entity, "minecraft:mark_variant", 0) === 4) return;
  const model = getComponentValue(entity, "minecraft:mark_variant", 0) === 5;
  if (model) clearModelHand(entity);
  let configured = false;
  try {
    configured = entity.hasTag(CONFIGURED_TAG);
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "configured=entity.hasTag(CONFIGURED_TAG) at source line 217",
      error,
    );
    return;
  }
  const stored = String(
      (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(BLOCK_PROPERTY)) ?? "",
    ),
    blockType = forcedBlockType || stored || randomPayload();
  if (forcedBlockType || !stored) {
    try {
      (countRuntimeOperation("dynamicWrites"), entity.setDynamicProperty(BLOCK_PROPERTY, blockType));
    } catch (error) {
      reportCaughtError(
        "clusters/stormDeathScatter",
        "entity.setDynamicProperty(BLOCK_PROPERTY,blockType) at source line 220",
        error,
      );
    }
    let equipped = model;
    if (!equipped)
      try {
        equipped =
          entity
            .getComponent("minecraft:equippable")
            ?.setEquipment(EquipmentSlot.Mainhand, new ItemStack(blockType)) === true;
      } catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "equip single-block debris", error);
      }
    if (!equipped)
      deferNextTick("clusters/stormDeathScatter", "cluster", () => {
        try {
          if (validEntity(entity)) {
            if (getComponentValue(entity, "minecraft:mark_variant", 0) === 5) clearModelHand(entity);
            else entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${blockType}`);
          }
        } catch (error) {
          reportCaughtError("clusters/stormDeathScatter", "equip single debris after spawn", error);
        }
      });
  }
  liveFallingBlocks.set(entity.id, entity);
  if (configured) return;
  try {
    entity.addTag(CONFIGURED_TAG);
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "entity.addTag(CONFIGURED_TAG) at source line 227",
      error,
    );
    return;
  }
  const mark = getComponentValue(entity, "minecraft:mark_variant", 0),
    horizontal =
      mark === 5
        ? STORM_DEATH_SCATTER_CONFIG.bigHorizontalImpulse
        : STORM_DEATH_SCATTER_CONFIG.smallHorizontalImpulse;
  try {
    entity.applyImpulse({
      x: random(-horizontal, horizontal),
      y: random(STORM_DEATH_SCATTER_CONFIG.verticalImpulseMin, STORM_DEATH_SCATTER_CONFIG.verticalImpulseMax),
      z: random(-horizontal, horizontal),
    });
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "entity.applyImpulse({x:random(-horizontal,horizontal),y:random(STORM_DEATH_SCATTER_CONFIG.verticalImpulseMin,STORM_DEATH_SCATTER_CONFIG.vert at source line 229",
      error,
    );
  }
  if (STORM_FALLING_BLOCK_DEV.log)
    console.warn(`[StormFallingBlock] ${mark === 5 ? "big" : "small"} ${blockType}`);
};

/** Spawns the CWS-style native falling entity. The entity's BP owns gravity, collision, ground detection and timeout. */
export const spawnStormFallingBlock = (
  dimension: Dimension,
  origin: Vector3,
  big = false,
  payloadMode: PayloadMode = "mixed",
): Entity | undefined => {
  pruneFallingBlocks();
  if (liveFallingBlocks.size >= STORM_DEATH_SCATTER_CONFIG.maxLiveFallingBlocks) return undefined;
  let entity: Entity;
  try {
    entity = dimension.spawnEntity(STORM_DEATH_SCATTER_CONFIG.entityType, scatterLocation(origin), {
      spawnEvent: big ? "big_cluster" : "minecraft:entity_spawned",
    });
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      'entity=dimension.spawnEntity(STORM_DEATH_SCATTER_CONFIG.entityType,scatterLocation(origin),{spawnEvent:big?"big_cluster":"minecraft:entity_s at source line 237',
      error,
    );
    return undefined;
  }
  configureFallingBlock(entity, randomPayload(payloadMode));
  return entity;
};

/** Compatibility export retained for callers of the old scatter API. */
export const launchStormDeathCluster = (dimension: Dimension, origin: Vector3): Entity | undefined =>
  spawnStormFallingBlock(dimension, origin, false);

const spawnBurst = (
  dimension: Dimension,
  origin: Vector3,
  count: number,
  bigChance = 0,
  payloadMode: PayloadMode = "mixed",
): number => {
  let spawned = 0;
  for (let index = 0; index < count; index++)
    if (spawnStormFallingBlock(dimension, origin, Math.random() < bigChance, payloadMode)) spawned++;
  return spawned;
};

export const catalystDeathScatterCount = (stage: number): number =>
  stage >= 30 && stage < 40 ? 2 + Math.floor((stage - 30) / 3) : 0;
export const handleCatalystDeath = (storm: Entity): void => {
  if (
    !isCatalystState(storm) ||
    (countRuntimeOperation("dynamicReads"), storm.getDynamicProperty("decayed:catalyst_death_handled")) ===
      true
  )
    return;
  const location = { ...storm.location },
    stage = getComponentValue(storm, "minecraft:mark_variant");
  storm.dimension.spawnItem(new ItemStack("decayed:command_star", 1), location);
  (countRuntimeOperation("dynamicWrites"), storm.setDynamicProperty("decayed:catalyst_death_handled", true));
  commandedDashes.delete(storm.id);
  (countRuntimeOperation("propertyWrites"), storm.setProperty("decayed:dash", "none"));
  storm.clearVelocity();
  for (const tag of ["lefty", "righty"]) if (storm.hasTag(tag)) storm.removeTag(tag);
  removeCommandedHeads(storm);
  spawnBurst(storm.dimension, location, catalystDeathScatterCount(stage), 0, "flesh");
};
const findLandingTarget = (
  dimension: Dimension,
  location: Vector3,
  blockType: string,
  offsetStart = 0,
): Block | undefined => {
  const baseY = Math.floor(location.y + 0.05),
    ys = [baseY, baseY + 1, baseY - 1, baseY + 2];
  for (let index = 0; index < LANDING_OFFSETS.length; index++) {
    const offset = LANDING_OFFSETS[(offsetStart + index) % LANDING_OFFSETS.length];
    for (const y of ys)
      try {
        const target =
          (countRuntimeOperation("blockQueries"),
          dimension.getBlock({
            x: Math.floor(location.x) + offset.x,
            y,
            z: Math.floor(location.z) + offset.z,
          }));
        if (!isReplaceableBlock(target) || !isSolid(target?.below())) continue;
        target.setType(blockType);
        return target;
      } catch (error) {
        reportCaughtError(
          "clusters/stormDeathScatter",
          "const target=dimension.getBlock({x:Math.floor(location.x)+offset.x,y,z:Math.floor(location.z)+offset.z}); if(!isReplaceableBlock(target)||!i at source line 259",
          error,
        );
      }
  }
  try {
    const hit = (countRuntimeOperation("raycasts"),
    dimension.getBlockFromRay(
      { x: location.x, y: location.y + 1.5, z: location.z },
      { x: 0, y: -1, z: 0 },
      { maxDistance: 4, includeLiquidBlocks: false, includePassableBlocks: false },
    ))?.block;
    const target = hit?.above();
    if (target && isReplaceableBlock(target) && isSolid(target.below())) {
      target.setType(blockType);
      return target;
    }
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "const hit=dimension.getBlockFromRay({x:location.x,y:location.y+1.5,z:location.z},{x:0,y:-1,z:0},{maxDistance:4,includeLiquidBlocks:false,inc at source line 265",
      error,
    );
  }
  return undefined;
};

/** Recreates CWSBP's revert_tainted_blocks behavior using the exact stored Decayed payload. */
const landFallingBlock = (entity: Entity): void => {
  if (!validEntity(entity) || entity.typeId !== STORM_DEATH_SCATTER_CONFIG.entityType) return;
  if (isCrumblingBlock(entity)) {
    landCrumblingBlock(entity);
    return;
  }
  try {
    if (entity.hasTag(LANDED_TAG)) return;
    entity.addTag(LANDED_TAG);
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "if(entity.hasTag(LANDED_TAG))return;entity.addTag(LANDED_TAG) at source line 272",
      error,
    );
    return;
  }
  const blockType = String(
    (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(BLOCK_PROPERTY)) ?? "",
  );
  if (blockType) {
    findLandingTarget(
      entity.dimension,
      entity.location,
      blockType,
      Math.floor(Math.random() * LANDING_OFFSETS.length),
    );
    if (getComponentValue(entity, "minecraft:mark_variant", 0) === 5) {
      const extras = randomInt(
        STORM_DEATH_SCATTER_CONFIG.bigLandingExtraMin,
        STORM_DEATH_SCATTER_CONFIG.bigLandingExtraMax,
      );
      for (let index = 0; index < extras; index++)
        findLandingTarget(
          entity.dimension,
          entity.location,
          randomPayload(),
          Math.floor(Math.random() * LANDING_OFFSETS.length),
        );
    }
  }
  liveFallingBlocks.delete(entity.id);
  try {
    entity.remove();
  } catch (error) {
    reportCaughtError("clusters/stormDeathScatter", "entity.remove() at source line 282", error);
  }
};

const startDeathEmitter = (entity: Entity, reason = "death"): void => {
  const id = entity.id,
    remembered = rememberBody(entity),
    known = remembered ?? knownBodies.get(id),
    existing = deathEmitters.get(id);
  let dimension: Dimension | undefined, location: Vector3 | undefined;
  try {
    if (validEntity(entity)) {
      dimension = entity.dimension;
      location = { ...entity.location };
    }
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "dimension=entity.dimension;location={...entity.location} at source line 288",
      error,
    );
  }
  dimension ??= known?.dimension;
  location ??= known?.location;
  if (!dimension || !location) return;
  playDeadEmitters.delete(id);
  if (existing) {
    existing.storm = validEntity(entity) ? entity : existing.storm;
    existing.dimension = dimension;
    existing.location = location;
    return;
  }
  deathEmitters.set(id, {
    storm: validEntity(entity) ? entity : undefined,
    dimension,
    location,
    remaining: STORM_DEATH_SCATTER_CONFIG.deathBurstTicks,
    chance: STORM_DEATH_SCATTER_CONFIG.deathChance,
    burst: STORM_DEATH_SCATTER_CONFIG.deathBurst,
    bigChance: STORM_DEATH_SCATTER_CONFIG.deathBigChance,
    payloadMode: "mixed",
    severed: false,
  });
  spawnBurst(
    dimension,
    location,
    STORM_DEATH_SCATTER_CONFIG.deathInitialBurst,
    STORM_DEATH_SCATTER_CONFIG.deathBigChance,
    "mixed",
  );
  if (STORM_FALLING_BLOCK_DEV.log)
    console.warn(`[StormFallingBlock] death emitter ${id.slice(0, 8)} reason=${reason}`);
};

const startSeveredDeathEmitter= (entity: Entity, reason = "severed_death"): void => {
  if (validEntity(entity) && hasFamily(entity, "severed_death_visual")) return;
  const id = entity.id,
    remembered = rememberSevered(entity),
    known = remembered ?? knownSevereds.get(id),
    existing = deathEmitters.get(id);
  let dimension: Dimension | undefined, location: Vector3 | undefined;
  try {
    if (validEntity(entity)) {
      dimension = entity.dimension;
      location = { ...entity.location };
    }
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "dimension=entity.dimension;location={...entity.location} at source line 300",
      error,
    );
  }
  dimension ??= known?.dimension;
  location ??= known?.location;
  if (!dimension || !location) return;
  if (existing) {
    existing.storm = validEntity(entity) ? entity : existing.storm;
    existing.dimension = dimension;
    existing.location = location;
    return;
  }
  deathEmitters.set(id, {
    storm: validEntity(entity) ? entity : undefined,
    dimension,
    location,
    remaining: STORM_DEATH_SCATTER_CONFIG.severedDeathBurstTicks,
    chance: STORM_DEATH_SCATTER_CONFIG.severedDeathChance,
    burst: STORM_DEATH_SCATTER_CONFIG.severedDeathBurst,
    bigChance: STORM_DEATH_SCATTER_CONFIG.severedDeathBigChance,
    payloadMode: "flesh",
    severed: true,
  });
  if (validEntity(entity))
    try {
      const lane = getComponentValue(entity, "minecraft:variant") === 15 ? "right" : "left",
        visual = dimension.spawnEntity("minecraft:ender_dragon", location, {
          spawnEvent: "decayed:severed_death_" + lane + "_visual",
        });
      visual.setRotation(known?.rotation ?? entity.getRotation());
      visual.setProperty("decayed:head_aim_pitch", known?.pitch ?? 0);
      visual.setProperty("decayed:head_aim_yaw", known?.roll ?? 0);
      entity.remove();
    } catch (error) {
      reportCaughtError("clusters/stormDeathScatter", "start native Severed death visual", error);
    }
  spawnBurst(
    dimension,
    location,
    STORM_DEATH_SCATTER_CONFIG.severedDeathInitialBurst,
    STORM_DEATH_SCATTER_CONFIG.severedDeathBigChance,
    "flesh",
  );
  if (STORM_FALLING_BLOCK_DEV.log)
    console.warn(`[StormFallingBlock] severed death emitter ${id.slice(0, 8)} reason=${reason}`);
};

const routeDeathEmitter= (entity: Entity, reason: string): void => {
  if (isCatalystState(entity)) {
    handleCatalystDeath(entity);
    return;
  }
  if (isKnownSevered(entity)) {
    startSeveredDeathEmitter(entity, reason);
    return;
  }
  if (isKnownBody(entity)) startDeathEmitter(entity, reason);
};

/** Live-state emission: Play Dead, <500 HP, and optional Devour are independent CWS-style entry points. */
const tickLiveStorms = (): void => {
  for (const storm of cache.commandedWithers ?? [])
    if (isCatalystState(storm) && health(storm) <= 1) handleCatalystDeath(storm);
  const seen = new Set<string>();
  for (const storm of cache.mainStormDragons ?? []) {
    if (!validEntity(storm) || !isMainStormBodyIdentity(storm)) continue;
    seen.add(storm.id);
    const before = knownBodies.get(storm.id),
      currentHealth = health(storm),
      skin = getComponentValue(storm, "minecraft:skin_id", -1),
      playDead = isPlayDead(storm, skin),
      devour = isDevour(storm, skin);
    rememberBody(storm, currentHealth);
    if (currentHealth <= 0) {
      startDeathEmitter(storm, "health_zero");
      continue;
    }
    if (deathEmitters.has(storm.id)) continue;

    if (playDead) {
      if (before?.playDead !== true) {
        playDeadEmitters.set(storm.id, STORM_DEATH_SCATTER_CONFIG.playDeadDurationTicks);
        spawnBurst(
          storm.dimension,
          storm.location,
          STORM_DEATH_SCATTER_CONFIG.playDeadInitialBurst,
          0,
          "flesh",
        );
      }
      const remaining = playDeadEmitters.get(storm.id) ?? 0;
      if (remaining > 0) {
        const distance = groundDistance(storm);
        if (
          (distance === undefined || distance >= STORM_DEATH_SCATTER_CONFIG.playDeadMinGroundDistance) &&
          Math.random() < STORM_DEATH_SCATTER_CONFIG.playDeadChance
        )
          spawnBurst(storm.dimension, storm.location, STORM_DEATH_SCATTER_CONFIG.playDeadBurst, 0, "flesh");
        if (remaining <= 1) playDeadEmitters.delete(storm.id);
        else playDeadEmitters.set(storm.id, remaining - 1);
      }
      continue;
    }

    playDeadEmitters.delete(storm.id);

    if (Number.isFinite(currentHealth) && currentHealth < STORM_DEATH_SCATTER_CONFIG.lowHealthThreshold) {
      if (!before || before.health >= STORM_DEATH_SCATTER_CONFIG.lowHealthThreshold)
        spawnBurst(
          storm.dimension,
          storm.location,
          STORM_DEATH_SCATTER_CONFIG.lowHealthInitialBurst,
          STORM_DEATH_SCATTER_CONFIG.deathBigChance * 0.5,
        );
      if (Math.random() < STORM_DEATH_SCATTER_CONFIG.lowHealthChance)
        spawnBurst(
          storm.dimension,
          storm.location,
          STORM_DEATH_SCATTER_CONFIG.lowHealthBurst,
          STORM_DEATH_SCATTER_CONFIG.deathBigChance * 0.5,
        );
      continue;
    }

    if (STORM_FALLING_BLOCK_DEV.devourEnabled && devour) {
      if (before?.devour !== true)
        spawnBurst(
          storm.dimension,
          storm.location,
          STORM_DEATH_SCATTER_CONFIG.devourInitialBurst,
          STORM_DEATH_SCATTER_CONFIG.devourBigChance,
        );
      if (Math.random() < STORM_DEATH_SCATTER_CONFIG.devourChance)
        spawnBurst(
          storm.dimension,
          storm.location,
          STORM_DEATH_SCATTER_CONFIG.devourBurst,
          STORM_DEATH_SCATTER_CONFIG.devourBigChance,
        );
    }
  }
  for (const id of [...knownBodies.keys()])
    if (!seen.has(id) && !deathEmitters.has(id)) knownBodies.delete(id);
};

const tickSevereds = (): void => {
  const seen = new Set<string>();
  for (const severed of cache.dragons ?? []) {
    if (
      !validEntity(severed) ||
      !isSeveredBodyIdentity(severed) ||
      hasFamily(severed, "severed_death_visual")
    )
      continue;
    seen.add(severed.id);
    const currentHealth = health(severed);
    rememberSevered(severed, currentHealth);
    if (currentHealth <= 0) startSeveredDeathEmitter(severed, "health_zero");
  }
  for (const id of [...knownSevereds.keys()])
    if (!seen.has(id) && !deathEmitters.has(id)) knownSevereds.delete(id);
};

const tickDeathEmitters = (): void => {
  for (const [id, state] of [...deathEmitters]) {
    if (state.remaining-- <= 0) {
      deathEmitters.delete(id);
      knownBodies.delete(id);
      knownSevereds.delete(id);
      continue;
    }
    if (state.storm && validEntity(state.storm))
      try {
        state.dimension = state.storm.dimension;
        state.location = { ...state.storm.location };
        if (state.severed) rememberSevered(state.storm);
        else rememberBody(state.storm);
      } catch (error) {
        reportCaughtError(
          "clusters/stormDeathScatter",
          "state.dimension=state.storm.dimension;state.location={...state.storm.location}; if(state.severed)rememberSevered(state.storm);else rememberB at source line 372",
          error,
        );
      }
    if (Math.random() < state.chance)
      spawnBurst(state.dimension, state.location, state.burst, state.bigChance, state.payloadMode);
  }
};

export const setStormFallingDevourEnabled = (enabled: boolean): boolean =>
  (STORM_FALLING_BLOCK_DEV.devourEnabled = enabled);

const handleDeveloperEvent = (message: string): void => {
  const value = message.trim().toLowerCase().replace(/\s+/g, " ");
  if (value === "devour on") setStormFallingDevourEnabled(true);
  else if (value === "devour off") setStormFallingDevourEnabled(false);
  else if (value === "devour toggle") setStormFallingDevourEnabled(!STORM_FALLING_BLOCK_DEV.devourEnabled);
  else if (value === "payload refresh") refreshStormFallingBlockPayloads();
  if (STORM_FALLING_BLOCK_DEV.log)
    console.warn(
      `[StormFallingBlock] devour=${STORM_FALLING_BLOCK_DEV.devourEnabled} payloads=${payloads().length}`,
    );
};

export const startStormDeathScatterSystem = (): void => {
  if (started) return;
  started = true;
  refreshStormFallingBlockPayloads();
  world.afterEvents.entitySpawn.subscribe(
    profileCallback("clusters/stormDeathScatter/event:EntitySpawnAfterEventSignal", ({ entity }) => {
      if (entity.typeId === STORM_DEATH_SCATTER_CONFIG.entityType) configureFallingBlock(entity);
    }),
  );
  try {
    world.afterEvents.entityHealthChanged.subscribe(
      profileCallback(
        "clusters/stormDeathScatter/event:EntityHealthChangedAfterEventSignal",
        ({ entity, newValue }) => {
          if (isKnownBody(entity)) rememberBody(entity, newValue);
          if (isKnownSevered(entity)) rememberSevered(entity, newValue);
          if (newValue <= 1 && isCatalystState(entity)) handleCatalystDeath(entity);
          if (newValue <= 0) routeDeathEmitter(entity, "health_changed");
        },
      ),
    );
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "world.afterEvents.entityHealthChanged.subscribe(({entity,newValue})=>{ if(isKnownBody(entity))rememberBody(entity,newValue); if(isKnownSever at source line 395",
      error,
    );
  }
  try {
    world.afterEvents.entityHurt.subscribe(
      profileCallback("clusters/stormDeathScatter/event:EntityHurtAfterEventSignal", ({ hurtEntity }) => {
        const currentHealth = health(hurtEntity);
        if (isKnownBody(hurtEntity)) rememberBody(hurtEntity, currentHealth);
        if (isKnownSevered(hurtEntity)) rememberSevered(hurtEntity, currentHealth);
        if (currentHealth <= 0) routeDeathEmitter(hurtEntity, "entity_hurt");
      }),
    );
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "world.afterEvents.entityHurt.subscribe(({hurtEntity})=>{ const currentHealth=health(hurtEntity); if(isKnownBody(hurtEntity))rememberBody(hur at source line 401",
      error,
    );
  }
  world.afterEvents.entityDie.subscribe(
    profileCallback("clusters/stormDeathScatter/event:EntityDieAfterEventSignal", ({ deadEntity }) =>
      routeDeathEmitter(deadEntity, "entity_die"),
    ),
  );
  try {
    world.afterEvents.dataDrivenEntityTrigger.subscribe(
      profileCallback(
        "clusters/stormDeathScatter/event:DataDrivenEntityTriggerAfterEventSignal",
        ({ entity, eventId }) => {
          if (/(^|:)death$/.test(String(eventId).toLowerCase()))
            routeDeathEmitter(entity, "data_driven_death");
        },
      ),
    );
  } catch (error) {
    reportCaughtError(
      "clusters/stormDeathScatter",
      "world.afterEvents.dataDrivenEntityTrigger.subscribe(({entity,eventId})=>{if((/(^|:)death$/).test(String(eventId).toLowerCase()))routeDeathEm at source line 403",
      error,
    );
  }
  system.afterEvents.scriptEventReceive.subscribe(
    profileCallback(
      "clusters/stormDeathScatter/event:ScriptEventCommandMessageAfterEventSignal",
      ({ id, message, sourceEntity }) => {
        if (id === "decayed:catalyst_death" && sourceEntity?.isValid) {
          handleCatalystDeath(sourceEntity);
          return;
        }
        if (id === LAND_EVENT && sourceEntity?.typeId === STORM_DEATH_SCATTER_CONFIG.entityType) {
          landFallingBlock(sourceEntity);
          return;
        }
        if (id === DEV_EVENT) handleDeveloperEvent(message);
      },
    ),
  );
  scheduleInterval(
    "clusters/stormDeathScatter",
    "cluster",
    () => {
      pruneFallingBlocks();
      tickLiveStorms();
      tickSevereds();
      tickDeathEmitters();
    },
    STORM_DEATH_SCATTER_CONFIG.tickInterval,
    60,
  );
};

export const getStormDeathScatterState = () => ({
  deathEmitters: deathEmitters.size,
  playDeadEmitters: playDeadEmitters.size,
  severeds: knownSevereds.size,
  fallingBlocks: liveFallingBlocks.size,
  payloadBlocks: payloads().length,
  devourEnabled: STORM_FALLING_BLOCK_DEV.devourEnabled,
  lowHealthThreshold: STORM_DEATH_SCATTER_CONFIG.lowHealthThreshold,
});

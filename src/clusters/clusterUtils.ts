import { isCatalystState, isActiveStormBody } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import type { Block, Entity, Vector3 } from "@minecraft/server";
import { isClusterSourceBlockType } from "./sourceEligibility.js";

export const clamp = (value: number, min: number, max: number): number =>
  value < min ? min : value > max ? max : value;
export const lerp = (from: number, to: number, amount: number): number =>
  from + (to - from) * amount;
export const distanceSquared = (a: Vector3, b: Vector3): number =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
export const magnitude = (vector: Vector3): number =>
  Math.hypot(vector.x, vector.y, vector.z);
export const normalize = (vector: Vector3): Vector3 => {
  const length = magnitude(vector);
  return length
    ? { x: vector.x / length, y: vector.y / length, z: vector.z / length }
    : { x: 0, y: 0, z: 0 };
};

export const validEntity = (
  entity: Entity | undefined | null,
): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError(
      "clusters/clusterUtils",
      "return !!entity?.isValid at source line 9",
      error,
    );
    return false;
  }
};
export const hasFamily = (entity: Entity, family: string): boolean => {
  try {
    return !!entity
      .getComponent("minecraft:type_family")
      ?.hasTypeFamily(family);
  } catch (error) {
    reportCaughtError(
      "clusters/clusterUtils",
      'return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family) at source line 10',
      error,
    );
    return false;
  }
};
export const getComponentValue = (
  entity: Entity,
  id: string,
  fallback = 0,
): number => {
  if (!validEntity(entity)) return fallback;
  try {
    const value = (
      entity as unknown as {
        getComponent: (componentId: string) => { value?: number } | undefined;
      }
    ).getComponent(id)?.value;
    return typeof value === "number" ? value : fallback;
  } catch (error) {
    reportCaughtError(
      "clusters/clusterUtils",
      "const value=(entity as unknown as {getComponent:(componentId:string)=>{value?:number}|undefined}).getComponent(id)?.value; return typeof val at source line 14",
      error,
    );
    return fallback;
  }
};

const health = (entity: Entity): number => {
  try {
    return entity.getComponent("minecraft:health")?.currentValue ?? 0;
  } catch (error) {
    reportCaughtError(
      "clusters/clusterUtils",
      'return entity.getComponent("minecraft:health")?.currentValue??0 at source line 16',
      error,
    );
    return 0;
  }
};
const livingMainStormDragon = (
  entity: Entity | undefined | null,
): entity is Entity =>
  !!entity &&
  validEntity(entity) &&
  isActiveStormBody(entity) &&
  health(entity) > 0;

/** True only for the actual active Wither Storm body. Skin 2 is Play Dead and never generates body terrain clusters. */
export const isBodyClusterStorm = (
  entity: Entity | undefined | null,
): boolean => {
  if (!livingMainStormDragon(entity)) return false;
  const skin = getComponentValue(entity, "minecraft:skin_id", -1);
  return skin === 1 || skin === 3;
};

export const isActiveMainStorm = (
  entity: Entity | undefined | null,
): boolean => {
  if (!isBodyClusterStorm(entity)) return false;
  const skin = getComponentValue(entity!, "minecraft:skin_id"),
    variant = getComponentValue(entity!, "minecraft:variant");
  return (
    (skin === 1 && variant >= 1 && variant <= 12) ||
    (skin === 3 && variant >= 16 && variant <= 22)
  );
};

export const isSeveredClusterConsumer = (
  entity: Entity | undefined | null,
): boolean =>
  isBodyClusterStorm(entity) &&
  getComponentValue(entity!, "minecraft:skin_id") === 3 &&
  [14, 15].includes(getComponentValue(entity!, "minecraft:variant")) &&
  !entity!.getComponent("minecraft:is_chested") &&
  Number(entity!.getProperty("decayed:death") ?? 0) === 0 &&
  ["severed_left", "severed_right"].includes(
    String(entity!.getProperty("decayed:storm_phases")),
  );
export const isActiveClusterConsumer = (
  entity: Entity | undefined | null,
): boolean => isActiveMainStorm(entity) || isSeveredClusterConsumer(entity);

export const normalizeCommandedStage = (mark: number): number =>
  mark >= 101 && mark <= 104 ? 10 : mark;

export const isPassiveCommandedStorm = (
  entity: Entity | undefined | null,
): boolean => {
  if (!validEntity(entity) || !isCatalystState(entity) || health(entity) <= 1)
    return false;
  try {
    if (entity.hasComponent("minecraft:explode")) return false;
  } catch (error) {
    reportCaughtError(
      "clusters/clusterUtils",
      'if(entity.hasComponent("minecraft:explode"))return false at source line 36',
      error,
    );
  }
  const stage = normalizeCommandedStage(
      getComponentValue(entity, "minecraft:mark_variant"),
    ),
    aggressive = getComponentValue(entity, "minecraft:variant", -1) === 1;
  return stage >= 0 && stage < 40 && (aggressive || stage >= 1);
};

export const isActiveCommandedStorm = (
  entity: Entity | undefined | null,
): boolean =>
  isPassiveCommandedStorm(entity) &&
  normalizeCommandedStage(
    getComponentValue(entity!, "minecraft:mark_variant"),
  ) > 10;

const ignoredTerrain = new Set([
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
  "minecraft:end_portal_frame",
  "minecraft:structure_void",
  "minecraft:short_grass",
  "minecraft:tall_grass",
  "minecraft:fern",
  "minecraft:large_fern",
  "minecraft:vines",
  "minecraft:weeping_vines",
  "minecraft:twisting_vines",
  "minecraft:cave_vines",
  "minecraft:cave_vines_plant",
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
  "minecraft:sunflower",
  "minecraft:lilac",
  "minecraft:rose_bush",
  "minecraft:peony",
  "minecraft:red_mushroom",
  "minecraft:brown_mushroom",
  "minecraft:red_mushroom_block",
  "minecraft:brown_mushroom_block",
  "minecraft:mushroom_stem",
  "minecraft:sugar_cane",
  "minecraft:bamboo",
  "minecraft:cactus",
  "minecraft:kelp",
  "minecraft:seagrass",
  "minecraft:tall_seagrass",
  "minecraft:nether_sprouts",
  "minecraft:crimson_roots",
  "minecraft:warped_roots",
  "minecraft:chorus_flower",
  "minecraft:chorus_plant",
  "minecraft:oak_sapling",
  "minecraft:spruce_sapling",
  "minecraft:birch_sapling",
  "minecraft:jungle_sapling",
  "minecraft:acacia_sapling",
  "minecraft:dark_oak_sapling",
  "minecraft:mangrove_propagule",
  "minecraft:cherry_sapling",
  "minecraft:dead_bush",
  "minecraft:spore_blossom",
  "minecraft:hanging_roots",
  "minecraft:tube_coral",
  "minecraft:brain_coral",
  "minecraft:bubble_coral",
  "minecraft:fire_coral",
  "minecraft:horn_coral",
  "minecraft:dead_tube_coral",
  "minecraft:dead_brain_coral",
  "minecraft:dead_bubble_coral",
  "minecraft:dead_fire_coral",
  "minecraft:dead_horn_coral",
  "minecraft:tube_coral_fan",
  "minecraft:brain_coral_fan",
  "minecraft:bubble_coral_fan",
  "minecraft:fire_coral_fan",
  "minecraft:horn_coral_fan",
  "minecraft:dead_tube_coral_fan",
  "minecraft:dead_brain_coral_fan",
  "minecraft:dead_bubble_coral_fan",
  "minecraft:dead_fire_coral_fan",
  "minecraft:dead_horn_coral_fan",
  "minecraft:light_block_0",
  "minecraft:light_block_1",
  "minecraft:light_block_2",
  "minecraft:light_block_3",
  "minecraft:light_block_4",
  "minecraft:light_block_5",
  "minecraft:light_block_6",
  "minecraft:light_block_7",
  "minecraft:light_block_8",
  "minecraft:light_block_9",
  "minecraft:light_block_10",
  "minecraft:light_block_11",
  "minecraft:light_block_12",
  "minecraft:light_block_13",
  "minecraft:light_block_14",
  "minecraft:light_block_15",
]);
const replaceable = new Set([
  "minecraft:air",
  "minecraft:cave_air",
  "minecraft:void_air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
]);

export const isValidTerrainBlock = (
  block: Block | undefined,
): block is Block => {
  try {
    return (
      !!block?.isValid &&
      isClusterSourceBlockType(block.typeId) &&
      !ignoredTerrain.has(block.typeId)
    );
  } catch (error) {
    reportCaughtError(
      "clusters/clusterUtils",
      "validate terrain source",
      error,
    );
    return false;
  }
};
export const isReplaceableBlock = (
  block: Block | undefined,
): block is Block => {
  try {
    return !!block?.isValid && replaceable.has(block.typeId);
  } catch (error) {
    reportCaughtError(
      "clusters/clusterUtils",
      "return !!block?.isValid&&replaceable.has(block.typeId) at source line 72",
      error,
    );
    return false;
  }
};
export const isSolidBlock = (block: Block | undefined): block is Block =>
  !!block && !isReplaceableBlock(block);

export const uniformDiskOffset = (radius: number): { x: number; z: number } => {
  const angle = Math.random() * Math.PI * 2,
    distance = Math.sqrt(Math.random()) * radius;
  return { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance };
};

export const isChunkError = (error: unknown): boolean => {
  const text = String(error).toLowerCase();
  return text.includes("chunk") && text.includes("load");
};

export const hashAngle = (id: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index++) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) / 4294967296) * Math.PI * 2;
};

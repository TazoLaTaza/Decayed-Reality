import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { EquipmentSlot, ItemStack, system } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector3 } from "@minecraft/server";
import { CLUSTER_ENTITY_TYPE, CLUSTER_PROPERTIES, CLUSTER_TAGS, LIFECYCLE_CONFIG } from "./clusterConfig.js";
import { markClusterManaged, primeClusterState } from "./clusterData.js";
import { setStoredBlockData } from "./blockConversion.js";
import { isClusterSourceBlockType } from "./sourceEligibility.js";

export type BlockStateData = Record<string, boolean | number | string>;

const valid = (entity: Entity): boolean => {
  try {
    return entity.isValid;
  } catch (error) {
    reportCaughtError("clusters/displayEntity", "return entity.isValid at source line 9", error);
    return false;
  }
};

const equipBlock = (entity: Entity, typeId: string, itemStack?: ItemStack): void => {
  if (entity.getProperty?.(CLUSTER_PROPERTIES.terrain) === true) return;
  let stack = itemStack;
  if (!stack)
    try {
      stack = new ItemStack(typeId);
    } catch (error) {
      reportCaughtError("clusters/displayEntity", "stack=new ItemStack(typeId) at source line 13", error);
    }
  if (stack)
    try {
      const equippable = entity.getComponent("minecraft:equippable");
      if (equippable?.setEquipment(EquipmentSlot.Mainhand, stack)) return;
    } catch (error) {
      reportCaughtError(
        "clusters/displayEntity",
        'const equippable=entity.getComponent("minecraft:equippable"); if(equippable?.setEquipment(EquipmentSlot.Mainhand,stack))return; at source line 17',
        error,
      );
    }
  deferNextTick("clusters/displayEntity", "cluster", () => {
    try {
      if (valid(entity) && entity.getProperty?.(CLUSTER_PROPERTIES.terrain) !== true)
        entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${typeId}`);
    } catch (error) {
      reportCaughtError("clusters/displayEntity", "equip single-block display", error);
    }
  });
};

const configureVisual = (
  entity: Entity,
  typeId: string,
  itemStack?: ItemStack,
  states?: BlockStateData,
): Entity => {
  markClusterManaged(entity);
  try {
    (countRuntimeOperation("propertyWrites"), entity.setProperty(CLUSTER_PROPERTIES.pullable, false));
  } catch (error) {
    reportCaughtError(
      "clusters/displayEntity",
      "entity.setProperty(CLUSTER_PROPERTIES.pullable,false) at source line 23",
      error,
    );
  }
  setStoredBlockData(entity, typeId, states);
  equipBlock(entity, typeId, itemStack);
  return entity;
};

export const configureDisplayEntity = (
  entity: Entity,
  typeId: string,
  itemStack?: ItemStack,
  states?: BlockStateData,
  activationTicks: number = LIFECYCLE_CONFIG.activationTicks,
): Entity => {
  configureVisual(entity, typeId, itemStack, states);
  primeClusterState(entity, system.currentTick + Math.max(1, Math.floor(activationTicks)));
  return entity;
};

/** Creates a cluster-rendered block that is never enrolled into cluster pull/fall/restoration mechanics. */
export const configureDisplayOnlyEntity = (
  entity: Entity,
  typeId: string,
  itemStack?: ItemStack,
  states?: BlockStateData,
): Entity => {
  configureVisual(entity, typeId, itemStack, states);
  try {
    if (!entity.hasTag(CLUSTER_TAGS.displayOnly)) entity.addTag(CLUSTER_TAGS.displayOnly);
  } catch (error) {
    reportCaughtError(
      "clusters/displayEntity",
      "if(!entity.hasTag(CLUSTER_TAGS.displayOnly))entity.addTag(CLUSTER_TAGS.displayOnly) at source line 38",
      error,
    );
  }
  return entity;
};

export const createDisplayEntity = (
  dimension: Dimension,
  location: Vector3,
  itemTypeId: string,
  itemStack?: ItemStack,
  states?: BlockStateData,
): Entity => {
  const entity = dimension.spawnEntity(CLUSTER_ENTITY_TYPE, location);
  return configureDisplayEntity(entity, itemTypeId, itemStack, states);
};

export const createDisplayOnlyEntity = (
  dimension: Dimension,
  location: Vector3,
  itemTypeId: string,
  itemStack?: ItemStack,
  states?: BlockStateData,
): Entity => {
  const entity = dimension.spawnEntity(CLUSTER_ENTITY_TYPE, location);
  return configureDisplayOnlyEntity(entity, itemTypeId, itemStack, states);
};

export const claimBlockForEntity = (
  entity: Entity,
  block: Block,
  activationTicks: number = LIFECYCLE_CONFIG.activationTicks,
): boolean => {
  if (!valid(entity) || !block?.isValid || !isClusterSourceBlockType(block.typeId)) return false;
  const typeId = block.typeId;
  let states: BlockStateData | undefined, itemStack: ItemStack | undefined;
  try {
    states = block.permutation.getAllStates() as BlockStateData;
  } catch (error) {
    reportCaughtError(
      "clusters/displayEntity",
      "states=block.permutation.getAllStates() as BlockStateData at source line 56",
      error,
    );
  }
  try {
    itemStack = block.permutation.getItemStack(1);
  } catch (error) {
    reportCaughtError(
      "clusters/displayEntity",
      "itemStack=block.permutation.getItemStack(1) at source line 57",
      error,
    );
  }
  configureDisplayEntity(entity, typeId, itemStack, states, activationTicks);
  try {
    block.setType("minecraft:air");
    return true;
  } catch (error) {
    reportCaughtError(
      "clusters/displayEntity",
      'block.setType("minecraft:air");return true at source line 59',
      error,
    );
    try {
      entity.remove();
    } catch (error) {
      reportCaughtError("clusters/displayEntity", "entity.remove() at source line 60", error);
    }
    return false;
  }
};

export const createClusterFromBlock= (
  block: Block,
  location: Vector3 = { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 },
  activationTicks: number = LIFECYCLE_CONFIG.activationTicks,
): Entity | undefined => {
  if (!block?.isValid || block.isAir || block.isLiquid || !isClusterSourceBlockType(block.typeId))
    return undefined;
  let entity: Entity;
  try {
    entity = block.dimension.spawnEntity(CLUSTER_ENTITY_TYPE, location);
  } catch (error) {
    reportCaughtError(
      "clusters/displayEntity",
      "entity=block.dimension.spawnEntity(CLUSTER_ENTITY_TYPE,location) at source line 68",
      error,
    );
    return undefined;
  }
  return claimBlockForEntity(entity, block, activationTicks) ? entity : undefined;
};

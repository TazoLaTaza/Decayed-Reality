import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { ItemStack } from "@minecraft/server";
import type { Block, Container, Entity, Vector3 } from "@minecraft/server";
export const center = (p: Vector3): Vector3 => ({
  x: Math.floor(p.x) + 0.5,
  y: Math.floor(p.y),
  z: Math.floor(p.z) + 0.5,
});
export const containerOf = (entity: Entity): Container | undefined =>
  entity.getComponent("minecraft:inventory")?.container;
export const fits = (container: Container, item: ItemStack): boolean => {
  let space = 0;
  for (let i = 0; i < container.size; i++) {
    const slot = container.getItem(i);
    space += !slot ? item.maxAmount : slot.isStackableWith(item) ? slot.maxAmount - slot.amount : 0;
    if (space >= item.amount) return true;
  }
  return false;
};
export const dropInventory = (entity: Entity): void => {
  const inventory = containerOf(entity);
  if (!inventory) return;
  for (let i = 0; i < inventory.size; i++) {
    const item = inventory.getItem(i);
    if (!item) continue;
    entity.dimension.spawnItem(item, entity.location);
    inventory.setItem(i);
  }
};
export const ensureInventory = (block: Block, type: string): Entity => {
  const location = center(block.location),
    existing = (countRuntimeOperation("entityQueries"),
    block.dimension.getEntities({ type, location, maxDistance: 0.2 }))[0];
  return existing ?? block.dimension.spawnEntity(type, location);
};
export const takeOne = (container: Container, slot: number): ItemStack | undefined => {
  const item = container.getItem(slot);
  if (!item) return;
  const one = item.clone();
  one.amount = 1;
  if (item.amount === 1) container.setItem(slot);
  else {
    item.amount--;
    container.setItem(slot, item);
  }
  return one;
};

import {BlockPermutation,ItemStack} from "@minecraft/server";
import type {Block,Dimension,Entity,Vector3} from "@minecraft/server";
import {countRuntimeOperation} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {removeStormCatalyst} from "../systems/stormCatalystAttraction.js";
import {center,containerOf} from "./inventory.js";
import {state,withState} from "./blockState.js";
import {CATALYST_BLOCK,CATALYST_COLLISION,CATALYST_CELLS,catalystPartStates} from "./stormCatalystLayout.js";
const REMOVING = "decayed:catalyst_removing",
  REFUNDED = "decayed:catalyst_refunded";
const at = (dimension: Dimension, pos: Vector3): Block | undefined => {
  const height = dimension.heightRange;
  if (pos.y < height.min || pos.y >= height.max || !dimension.isChunkLoaded(pos)) return;
  countRuntimeOperation("blockQueries");
  return dimension.getBlock(pos);
};
const position = (root: Vector3, index: number) => {
  const cell = CATALYST_CELLS[index];
  return { x: root.x + cell.x, y: root.y + cell.y, z: root.z + cell.z };
};
const part = (permutation: BlockPermutation) =>
  Number(state(permutation, "decayed:part")) + (state(permutation, "decayed:upper_part") === true ? 16 : 0);
const member = (block: Block, index: number) =>
  block.typeId === CATALYST_COLLISION && part(block.permutation) === index;
export const catalystRoot = (block: Block, permutation = block.permutation): Vector3 | undefined => {
  if (permutation.type.id === CATALYST_BLOCK) return { ...block.location };
  if (permutation.type.id !== CATALYST_COLLISION) return;
  const index = part(permutation),
    cell = CATALYST_CELLS[index];
  if (!Number.isInteger(index) || index < 1 || !cell) return;
  return { x: block.x - cell.x, y: block.y - cell.y, z: block.z - cell.z };
};
export const catalystPlacementClear = (block: Block): boolean =>
  CATALYST_CELLS.slice(1).every(
    (_cell, n) => at(block.dimension, position(block.location, n + 1))?.isAir === true,
  );
export const assembleCatalyst = (block: Block): boolean => {
  const cells = CATALYST_CELLS.slice(1).map((_cell, n) => ({
    index: n + 1,
    block: at(block.dimension, position(block.location, n + 1)),
  }));
  if (cells.some((cell) => !cell.block || (!cell.block.isAir && !member(cell.block, cell.index))))
    return false;
  const written: { block: Block; previous: BlockPermutation }[] = [];
  try {
    for (const cell of cells) {
      const target = cell.block!;
      if (member(target, cell.index)) continue;
      written.push({ block: target, previous: target.permutation });
      target.setPermutation(BlockPermutation.resolve(CATALYST_COLLISION, catalystPartStates(cell.index)));
    }
    block.setPermutation(withState(block.permutation, "decayed:assembled", true));
    return true;
  } catch (error) {
    for (const cell of written.reverse())
      try {
        cell.block.setPermutation(cell.previous);
      } catch (rollback) {
        reportCaughtError("content/beacon", "restore collision cell", rollback);
      }
    throw error;
  }
};
export const catalystIntegrity = (block: Block): "complete" | "missing" | "defer" => {
  let deferred = false;
  for (let index = 1; index < CATALYST_CELLS.length; index++) {
    const b = at(block.dimension, position(block.location, index));
    if (!b) deferred = true;
    else if (!member(b, index)) return "missing";
  }
  return deferred ? "defer" : "complete";
};
export const catalystFoundation = (block: Block): boolean => {
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++) {
      const b = at(block.dimension, { x: block.x + x, y: block.y - 1, z: block.z + z });
      if (
        !b ||
        (!x && !z
          ? b.typeId !== "minecraft:gold_block"
          : !["minecraft:stonebrick", "minecraft:stone_bricks"].includes(b.typeId))
      )
        return false;
    }
  return true;
};
export const catalystRemoving = (entity: Entity) => entity.getDynamicProperty(REMOVING) === true;
export const dismantleCatalyst = (entity: Entity, refund = true): boolean => {
  if (!entity.isValid) return true;
  if (!refund) entity.setDynamicProperty(REFUNDED, true);
  const root = {
      x: Math.floor(entity.location.x),
      y: Math.floor(entity.location.y),
      z: Math.floor(entity.location.z),
    },
    dimension = entity.dimension;
  entity.setDynamicProperty(REMOVING, true);
  removeStormCatalyst(entity.id);
  if (entity.getProperty("decayed:active") !== false) entity.setProperty("decayed:active", false);
  if (entity.getProperty("decayed:removed") !== true) entity.setProperty("decayed:removed", true);
  let deferred = false;
  for (let index = 0; index < CATALYST_CELLS.length; index++) {
    const block = at(dimension, position(root, index));
    if (!block) {
      deferred = true;
      continue;
    }
    if (index ? member(block, index) : block.typeId === CATALYST_BLOCK) block.setType("minecraft:air");
  }
  const inventory = containerOf(entity);
  if (inventory)
    for (let slot = 0; slot < inventory.size; slot++) {
      const item = inventory.getItem(slot);
      if (!item) continue;
      const drop = dimension.spawnItem(item, center(root));
      try {
        inventory.setItem(slot);
      } catch (error) {
        if (drop.isValid) drop.remove();
        throw error;
      }
    }
  if (entity.getDynamicProperty(REFUNDED) !== true) {
    const drop = dimension.spawnItem(new ItemStack(CATALYST_BLOCK), center(root));
    try {
      entity.setDynamicProperty(REFUNDED, true);
    } catch (error) {
      if (drop.isValid) drop.remove();
      throw error;
    }
  }
  if (!deferred) entity.remove();
  return !deferred;
};

import type {Block,Dimension,Entity,Vector3} from "@minecraft/server";
import {countRuntimeOperation} from "../core/RuntimePerformance.js";
import {isTerrainClusterSourceBlock,isTerrainTreeBlock} from "../systems/constructionBlocks.js";
export type PreparedFootprint = {
  blocks: Block[];
  permutations: Block["permutation"][];
  waterlogged: boolean[];
};
export const prepareClusterFootprint = (
  dimension: Dimension,
  center: Vector3,
  offsets: readonly Vector3[],
  maxBlocks: number,
  allowTrees: boolean,
): PreparedFootprint | undefined => {
  if (!Number.isInteger(maxBlocks) || maxBlocks < 1 || maxBlocks > 64) return;
  const blocks: Block[] = [],
    permutations: Block["permutation"][] = [],
    waterlogged: boolean[] = [],
    seen = new Set<string>();
  for (const offset of offsets) {
    const point = { x: center.x + offset.x, y: center.y + offset.y, z: center.z + offset.z },
      key = point.x + "," + point.y + "," + point.z;
    if (seen.has(key)) continue;
    seen.add(key);
    if (
      seen.size > 64 ||
      point.y < dimension.heightRange.min ||
      point.y >= dimension.heightRange.max ||
      !dimension.isChunkLoaded(point)
    )
      return;
    countRuntimeOperation("blockQueries");
    const block = dimension.getBlock(point);
    if (!block) return;
    if (block.isAir) continue;
    if (
      !isTerrainClusterSourceBlock(block.typeId) ||
      (!allowTrees && isTerrainTreeBlock(block.typeId)) ||
      block.getComponent("minecraft:inventory")
    )
      continue;
    blocks.push(block);
    permutations.push(block.permutation);
    waterlogged.push(block.isWaterlogged);
    if (blocks.length > maxBlocks) return;
  }
  return { blocks, permutations, waterlogged };
};
export const commitClusterFootprint = (
  prepared: PreparedFootprint,
  create: () => Entity | undefined,
  activate: (entity: Entity, removed: number) => void,
  removeOnFailure = true,
): Entity | undefined => {
  let entity: Entity | undefined;
  const restore = () => {
    const failures: unknown[] = [];
    for (let i = 0; i < prepared.blocks.length; i++)
      try {
        prepared.blocks[i].setPermutation(prepared.permutations[i]);
        if (prepared.waterlogged[i]) prepared.blocks[i].setWaterlogged(true);
      } catch (rollback) {
        failures.push(rollback);
      }
    try {
      if (removeOnFailure && entity?.isValid) entity.remove();
    } catch (rollback) {
      failures.push(rollback);
    }
    return failures;
  };
  try {
    entity = create();
    if (!entity) {
      if (prepared.blocks.some((block) => block.isAir)) {
        const failures = restore();
        if (failures.length) throw new Error("Failed creation rollback: " + failures.map(String).join("; "));
      }
      return;
    }
    for (const block of prepared.blocks) if (!block.isAir) block.setType("minecraft:air");
    activate(entity, prepared.blocks.length);
    return entity;
  } catch (error) {
    const failures = restore();
    if (failures.length)
      throw new Error(String(error) + "; footprint rollback failed: " + failures.map(String).join("; "));
    throw error;
  }
};

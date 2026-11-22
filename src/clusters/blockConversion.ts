import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { BlockPermutation } from "@minecraft/server";
import type { Block, Entity, Vector3 } from "@minecraft/server";
import { CLUSTER_DYNAMIC, LIFECYCLE_CONFIG } from "./clusterConfig.js";
import { forgetClusterGroup, getClusterMembers } from "./clusterData.js";
import { isReplaceableBlock, isSolidBlock, validEntity } from "./clusterUtils.js";

type BlockStates = Record<string, boolean | number | string>;
export type ClusterGroundContact = { block: Block; offset: Vector3 };
type PlacementPlan = {
  anchor: Vector3;
  targets: (Block | undefined)[];
  placeable: number;
  supported: number;
  score: number;
};

const anchorOffsets: Vector3[] = [];
for (let x = -LIFECYCLE_CONFIG.placementRadius; x <= LIFECYCLE_CONFIG.placementRadius; x++)
  for (let y = -LIFECYCLE_CONFIG.placementRadius; y <= LIFECYCLE_CONFIG.placementRadius; y++)
    for (let z = -LIFECYCLE_CONFIG.placementRadius; z <= LIFECYCLE_CONFIG.placementRadius; z++)
      anchorOffsets.push({ x, y, z });
anchorOffsets.sort((a, b) => {
  const score = (v: Vector3) => v.x * v.x + v.z * v.z + v.y * v.y * 1.2 + (v.y < 0 ? 1.4 : 0);
  return score(a) - score(b);
});

/** Persists the source block type and permutation states on a display entity. */
export const setStoredBlockData = (entity: Entity, typeId: string, states?: BlockStates): void => {
  try {
    (countRuntimeOperation("dynamicWrites"), entity.setDynamicProperty(CLUSTER_DYNAMIC.blockType, typeId));
  } catch (error) {
    reportCaughtError(
      "clusters/blockConversion",
      "entity.setDynamicProperty(CLUSTER_DYNAMIC.blockType,typeId) at source line 22",
      error,
    );
  }
  try {
    if (states && Object.keys(states).length)
      (countRuntimeOperation("dynamicWrites"),
        entity.setDynamicProperty(CLUSTER_DYNAMIC.blockStates, JSON.stringify(states)));
    else
      (countRuntimeOperation("dynamicWrites"),
        entity.setDynamicProperty(CLUSTER_DYNAMIC.blockStates, undefined));
  } catch (error) {
    reportCaughtError(
      "clusters/blockConversion",
      "if(states&&Object.keys(states).length)entity.setDynamicProperty(CLUSTER_DYNAMIC.blockStates,JSON.stringify(states)); else entity.setDynamicP at source line 26",
      error,
    );
  }
};

/** Returns the block type represented by a cluster entity. */
export const getStoredBlockType = (entity: Entity): string | undefined => {
  try {
    const value =
      (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(CLUSTER_DYNAMIC.blockType));
    return typeof value === "string" && value ? value : undefined;
  } catch (error) {
    reportCaughtError(
      "clusters/blockConversion",
      'const value=entity.getDynamicProperty(CLUSTER_DYNAMIC.blockType); return typeof value==="string"&&value?value:undefined; at source line 33',
      error,
    );
    return undefined;
  }
};

const getStoredStates = (entity: Entity): BlockStates | undefined => {
  try {
    const raw =
      (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(CLUSTER_DYNAMIC.blockStates));
    if (typeof raw !== "string" || !raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, unknown>,
      states: BlockStates = {};
    for (const [key, value] of Object.entries(parsed))
      if (typeof value === "boolean" || typeof value === "number" || typeof value === "string")
        states[key] = value;
    return states;
  } catch (error) {
    reportCaughtError(
      "clusters/blockConversion",
      'const raw=entity.getDynamicProperty(CLUSTER_DYNAMIC.blockStates); if(typeof raw!=="string"||!raw)return undefined; const parsed=JSON.parse(r at source line 41',
      error,
    );
    return undefined;
  }
};

/** Finds the first solid ground contact made by any rigid group member. */
export const findClusterGroundContact = (leader: Entity): ClusterGroundContact | undefined => {
  if (!validEntity(leader)) return undefined;
  const base = leader.location,
    dimension = leader.dimension;
  for (const member of getClusterMembers(leader)) {
    const origin = {
      x: base.x + member.offset.x,
      y: base.y + member.offset.y + 0.2,
      z: base.z + member.offset.z,
    };
    const range = dimension.heightRange;
    if (origin.y < range.min || origin.y >= range.max || !dimension.isChunkLoaded(origin)) continue;
    try {
      const hit =
        (countRuntimeOperation("raycasts"),
        dimension.getBlockFromRay(
          origin,
          { x: 0, y: -1, z: 0 },
          {
            maxDistance: Math.min(0.95, origin.y - range.min),
            includeLiquidBlocks: false,
            includePassableBlocks: false,
          },
        ));
      if (hit?.block && isSolidBlock(hit.block)) return { block: hit.block, offset: member.offset };
    } catch (error) {
      reportCaughtError(
        "clusters/blockConversion",
        "const hit=dimension.getBlockFromRay(origin,{x:0,y:-1,z:0},{maxDistance:0.95,includeLiquidBlocks:false,includePassableBlocks:false}); if(hit? at source line 52",
        error,
      );
    }
    try {
      if (Math.floor(origin.y - 0.25) < range.min) continue;
      const block =
        (countRuntimeOperation("blockQueries"),
        dimension.getBlock({
          x: Math.floor(origin.x),
          y: Math.floor(origin.y - 0.25),
          z: Math.floor(origin.z),
        }));
      if (block && isSolidBlock(block)) return { block, offset: member.offset };
    } catch (error) {
      reportCaughtError(
        "clusters/blockConversion",
        "const block=dimension.getBlock({x:Math.floor(origin.x),y:Math.floor(origin.y-0.25),z:Math.floor(origin.z)}); if(block&&isSolidBlock(block))r at source line 56",
        error,
      );
    }
  }
  return undefined;
};

const permutationFor = (entity: Entity, typeId: string): BlockPermutation | undefined => {
  const states = getStoredStates(entity);
  if (states)
    try {
      return BlockPermutation.resolve(typeId, states);
    } catch (error) {
      reportCaughtError(
        "clusters/blockConversion",
        "return BlockPermutation.resolve(typeId,states) at source line 63",
        error,
      );
    }
  try {
    return BlockPermutation.resolve(typeId);
  } catch (error) {
    reportCaughtError(
      "clusters/blockConversion",
      "return BlockPermutation.resolve(typeId) at source line 64",
      error,
    );
    return undefined;
  }
};

const removeSafe = (entity: Entity): void => {
  try {
    if (entity.isValid) entity.remove();
  } catch (error) {
    reportCaughtError(
      "clusters/blockConversion",
      "if(entity.isValid)entity.remove() at source line 67",
      error,
    );
    try {
      entity.runCommand("kill @s");
    } catch (error) {
      reportCaughtError("clusters/blockConversion", 'entity.runCommand("kill @s") at source line 67', error);
    }
  }
};

/** Evaluates one whole-group anchor without independently shifting any member. */
const evaluateAnchor = (
  leader: Entity,
  members: ReturnType<typeof getClusterMembers>,
  baseAnchor: Vector3,
  shift: Vector3,
): PlacementPlan => {
  const anchor = { x: baseAnchor.x + shift.x, y: baseAnchor.y + shift.y, z: baseAnchor.z + shift.z };
  const targets: (Block | undefined)[] = [];
  let placeable = 0,
    supported = 0;
  for (const member of members) {
    const location = {
      x: anchor.x + Math.round(member.offset.x),
      y: anchor.y + Math.round(member.offset.y),
      z: anchor.z + Math.round(member.offset.z),
    };
    const range = leader.dimension.heightRange;
    if (location.y < range.min || location.y >= range.max || !leader.dimension.isChunkLoaded(location)) {
      targets.push(undefined);
      continue;
    }
    let target: Block | undefined, below: Block | undefined;
    try {
      target = (countRuntimeOperation("blockQueries"), leader.dimension.getBlock(location));
      if (location.y > range.min)
        below =
          (countRuntimeOperation("blockQueries"),
          leader.dimension.getBlock({ x: location.x, y: location.y - 1, z: location.z }));
    } catch (error) {
      reportCaughtError("clusters/blockConversion", "evaluate loaded cluster placement", error);
    }
    if (target && isReplaceableBlock(target)) {
      placeable++;
      if (below && isSolidBlock(below)) supported++;
    }
    targets.push(target && isReplaceableBlock(target) ? target : undefined);
  }
  const distancePenalty = shift.x * shift.x + shift.z * shift.z + shift.y * shift.y * 1.2;
  return { anchor, targets, placeable, supported, score: placeable * 100 + supported * 4 - distancePenalty };
};

/** Finds the best rigid anchor, preferring full placement and terrain support. */
const findPlacementPlan = (
  leader: Entity,
  members: ReturnType<typeof getClusterMembers>,
  baseAnchor: Vector3,
): PlacementPlan | undefined => {
  const total = members.length;
  let best: PlacementPlan | undefined;
  for (const shift of anchorOffsets) {
    const plan = evaluateAnchor(leader, members, baseAnchor, shift);
    if (plan.placeable === total) return plan;
    if (!best || plan.score > best.score) best = plan;
  }
  return best?.placeable ? best : undefined;
};

/**
 * Restores a rigid cluster using one shared anchor. Blocks only replace air, water or lava;
 * uneven terrain may move the entire formation, but never deforms individual offsets.
 */
export const restoreClusterGroup = (leader: Entity, contact: ClusterGroundContact): number => {
  if (!validEntity(leader) || !contact?.block) return 0;
  const members = getClusterMembers(leader);
  const baseAnchor = {
    x: contact.block.x - Math.round(contact.offset.x),
    y: contact.block.y + 1 - Math.round(contact.offset.y),
    z: contact.block.z - Math.round(contact.offset.z),
  };
  const plan = findPlacementPlan(leader, members, baseAnchor);
  if (!plan) return 0;
  forgetClusterGroup(leader);
  let placed = 0;
  for (let index = 0; index < members.length; index++) {
    const member = members[index],
      target = plan.targets[index],
      typeId = getStoredBlockType(member.entity);
    if (target && typeId) {
      const permutation = permutationFor(member.entity, typeId);
      if (permutation)
        try {
          target.setPermutation(permutation);
          placed++;
        } catch (error) {
          reportCaughtError(
            "clusters/blockConversion",
            "target.setPermutation(permutation);placed++ at source line 117",
            error,
          );
        }
    }
    removeSafe(member.entity);
  }
  return placed;
};

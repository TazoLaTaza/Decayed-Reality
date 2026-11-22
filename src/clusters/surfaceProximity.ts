import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import type { Block, Entity, Vector3 } from "@minecraft/server";

export type AxisSurfaceHit = { block: Block; direction: Vector3; distance: number };

const AXES: readonly Vector3[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
];

const valid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("clusters/surfaceProximity", "return !!entity?.isValid at source line 11", error);
    return false;
  }
};
const axisDistance = (origin: Vector3, block: Block, direction: Vector3): number => {
  if (direction.x > 0) return Math.max(0, block.x - origin.x);
  if (direction.x < 0) return Math.max(0, origin.x - (block.x + 1));
  if (direction.y > 0) return Math.max(0, block.y - origin.y);
  if (direction.y < 0) return Math.max(0, origin.y - (block.y + 1));
  if (direction.z > 0) return Math.max(0, block.z - origin.z);
  return Math.max(0, origin.z - (block.z + 1));
};

/** Finds the nearest solid, non-liquid surface on the six world axes around an entity. */
export const findNearestAxisSurface = (entity: Entity, maxDistance: number): AxisSurfaceHit | undefined => {
  if (!valid(entity) || maxDistance <= 0) return undefined;
  const origin = { ...entity.location };
  let nearest: AxisSurfaceHit | undefined;
  for (const direction of AXES)
    try {
      const hit =
        (countRuntimeOperation("raycasts"),
        entity.dimension.getBlockFromRay(origin, direction, {
          maxDistance,
          includeLiquidBlocks: false,
          includePassableBlocks: false,
        }));
      const block = hit?.block;
      if (!block || block.isAir || block.isLiquid) continue;
      const distance = axisDistance(origin, block, direction);
      if (distance <= maxDistance && (!nearest || distance < nearest.distance))
        nearest = { block, direction, distance };
    } catch (error) {
      reportCaughtError(
        "clusters/surfaceProximity",
        "const hit=entity.dimension.getBlockFromRay(origin,direction,{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false}); const bloc at source line 30",
        error,
      );
    }
  return nearest;
};

export const hasAxisSurfaceWithin = (entity: Entity, maxDistance: number): boolean =>
  !!findNearestAxisSurface(entity, maxDistance);
export const pointWithinRadius = (origin: Vector3, point: Vector3, radius: number): boolean =>
  (origin.x - point.x) ** 2 + (origin.y - point.y) ** 2 + (origin.z - point.z) ** 2 <= radius * radius;

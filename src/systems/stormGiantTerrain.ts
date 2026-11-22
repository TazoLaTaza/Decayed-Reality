import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { LocationInUnloadedChunkError,LocationOutOfWorldBoundariesError } from "@minecraft/server";
import type { Dimension,Entity,Vector3 } from "@minecraft/server";
import { findStormAttackSurface,safeStormAttackBlock,stormSurfaceNormal } from "./stormTentacleCombat.js";
import type { StormAttackSurface } from "./stormTentacleCombat.js";
import { closestTentacleDistalContact,tentacleDistance } from "./proceduralTentacleMath.js";
const dot = (a: Vector3, b: Vector3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const giantOffset = (point: Vector3, normal: Vector3, n: number) => ({
  x: point.x + normal.x * n,
  y: point.y + normal.y * n,
  z: point.z + normal.z * n,
});
export const giantLocationUnavailable = (error: unknown) =>
  error instanceof LocationInUnloadedChunkError || error instanceof LocationOutOfWorldBoundariesError;
export const giantLoaded = (entity: Entity, p: Vector3) => {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return false;
  try {
    const dimension = entity.dimension,
      range = dimension.heightRange;
    return p.y >= range.min && p.y < range.max && dimension.isChunkLoaded(p);
  } catch (error) {
    if (giantLocationUnavailable(error)) return false;
    throw error;
  }
};
export const giantSurfaceValid = (storm: Entity, surface: StormAttackSurface) =>
  giantLoaded(storm, surface.block) &&
  safeStormAttackBlock((countRuntimeOperation("blockQueries"), storm.dimension.getBlock(surface.block)));
export const fitGiantSurface = (storm: Entity, surface: StormAttackSurface) => {
  const n = surface.normal,
    u = Math.abs(n.y) > 0.8 ? { x: 1, y: 0, z: 0 } : { x: n.z, y: 0, z: -n.x },
    v = { x: n.y * u.z - n.z * u.y, y: n.z * u.x - n.x * u.z, z: n.x * u.y - n.y * u.x },
    points: Vector3[] = [];
  let rays = 0;
  let dimension: Dimension | undefined, range: Dimension["heightRange"] | undefined;
  const loaded = (p: Vector3) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return false;
    try {
      dimension ??= storm.dimension;
      range ??= dimension.heightRange;
      return p.y >= range.min && p.y < range.max && dimension.isChunkLoaded(p);
    } catch (error) {
      if (giantLocationUnavailable(error)) return false;
      throw error;
    }
  };
  for (const tangent of [u, v]) {
    const from = giantOffset(giantOffset(surface.point, tangent, 2), n, 3),
      to = giantOffset(from, n, -6);
    if (!loaded(from) || !loaded(to)) return { surface, rays };
    rays++;
    const hit =
      (countRuntimeOperation("raycasts"),
      dimension!.getBlockFromRay(
        from,
        { x: -n.x, y: -n.y, z: -n.z },
        { maxDistance: 6, includeLiquidBlocks: false, includePassableBlocks: false },
      ));
    if (!hit || !safeStormAttackBlock(hit.block) || !stormSurfaceNormal(hit.face)) return { surface, rays };
    points.push({
      x: hit.block.location.x + hit.faceLocation.x,
      y: hit.block.location.y + hit.faceLocation.y,
      z: hit.block.location.z + hit.faceLocation.z,
    });
  }
  const a = {
      x: points[0].x - surface.point.x,
      y: points[0].y - surface.point.y,
      z: points[0].z - surface.point.z,
    },
    b = {
      x: points[1].x - surface.point.x,
      y: points[1].y - surface.point.y,
      z: points[1].z - surface.point.z,
    },
    normal = { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x },
    length = Math.hypot(normal.x, normal.y, normal.z),
    sign = dot(normal, n) >= 0 ? 1 : -1;
  if (length > 0.001) {
    normal.x *= sign / length;
    normal.y *= sign / length;
    normal.z *= sign / length;
    if (dot(normal, n) > 0.5) return { surface: { ...surface, normal }, rays };
  }
  return { surface, rays };
};
export const detectGiantSurface = (
  storm: Entity,
  points: Vector3[],
  previous: StormAttackSurface | undefined,
  tipOnly: boolean,
  hysteresis: number,
  range = 15,
  origins?: Vector3[],
  paths?: [Vector3, Vector3][],
) => {
  const result = findStormAttackSurface(storm, points, {
      range,
      segmentStart: Math.max(2, points.length - 5),
      origins,
      paths,
      ...(paths
        ? {
            root: points[0],
            reach: points.slice(1).reduce((sum, p, i) => sum + tentacleDistance(p, points[i]), 0),
          }
        : {}),
    }),
    candidate = tipOnly ? result.stabSurface : result.surface;
  if (previous && giantSurfaceValid(storm, previous)) {
    previous.distance = closestTentacleDistalContact(
      points,
      previous.point,
      Math.max(2, points.length - 5),
    ).distance;
    const oldDistance = tipOnly
        ? tentacleDistance(points[points.length - 1], previous.point)
        : previous.distance,
      newDistance = candidate
        ? tipOnly
          ? tentacleDistance(points[points.length - 1], candidate.point)
          : candidate.distance
        : Infinity;
    if (previous.distance <= range && newDistance + hysteresis >= oldDistance)
      return { surface: previous, stabSurface: result.stabSurface, rays: result.rays };
  }
  if (!candidate) return { surface: undefined, stabSurface: result.stabSurface, rays: result.rays };
  const fitted = fitGiantSurface(storm, candidate);
  return { surface: fitted.surface, stabSurface: result.stabSurface, rays: result.rays + fitted.rays };
};
export const giantSweepClear = (
  storm: Entity,
  previous: Vector3[],
  next: Vector3[],
  surface?: StormAttackSurface,
  penetration = 0,
  radii: readonly number[] = [],
  contactWidth = 2,
  smackStage?: "windup" | "strike",
) => {
  if (previous.length !== next.length) return { clear: false, rays: 0, reason: "chain changed" };
  let rays = 0,
    ignoredWindupSamples = 0,
    ignoredShaftSamples = 0;
  let dimension: Dimension | undefined, range: Dimension["heightRange"] | undefined;
  const loaded = (p: Vector3) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return false;
    try {
      dimension ??= storm.dimension;
      range ??= dimension.heightRange;
      return p.y >= range.min && p.y < range.max && dimension.isChunkLoaded(p);
    } catch (error) {
      if (giantLocationUnavailable(error)) return false;
      throw error;
    }
  };
  for (let i = 2; i < next.length; i++)
    for (const fraction of [0, 0.5, 1]) {
      if (i < next.length - 1 && fraction === 1) continue;
      const from = {
          x: previous[i - 1].x + (previous[i].x - previous[i - 1].x) * fraction,
          y: previous[i - 1].y + (previous[i].y - previous[i - 1].y) * fraction,
          z: previous[i - 1].z + (previous[i].z - previous[i - 1].z) * fraction,
        },
        to = {
          x: next[i - 1].x + (next[i].x - next[i - 1].x) * fraction,
          y: next[i - 1].y + (next[i].y - next[i - 1].y) * fraction,
          z: next[i - 1].z + (next[i].z - next[i - 1].z) * fraction,
        };
      if (!loaded(from) || !loaded(to))
        return {
          clear: false,
          rays,
          reason: "unloaded swept chain",
          ignoredWindupSamples,
          ignoredShaftSamples,
        };
      const distance = tentacleDistance(from, to);
      if (distance < 0.02) continue;
      rays++;
      const hit =
        (countRuntimeOperation("raycasts"),
        dimension!.getBlockFromRay(
          from,
          { x: (to.x - from.x) / distance, y: (to.y - from.y) / distance, z: (to.z - from.z) / distance },
          { maxDistance: distance, includeLiquidBlocks: false, includePassableBlocks: false },
        ));
      if (!hit) continue;
      const p = {
        x: hit.block.location.x + hit.faceLocation.x,
        y: hit.block.location.y + hit.faceLocation.y,
        z: hit.block.location.z + hit.faceLocation.z,
      };
      const destructible = safeStormAttackBlock(hit.block);
      if (smackStage && destructible && (smackStage === "windup" || i < next.length - 5)) {
        if (smackStage === "windup") ignoredWindupSamples++;
        else ignoredShaftSamples++;
        continue;
      }
      if (surface && destructible) {
        const motion = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z },
          before = { x: from.x - surface.point.x, y: from.y - surface.point.y, z: from.z - surface.point.z },
          at = { x: p.x - surface.point.x, y: p.y - surface.point.y, z: p.z - surface.point.z },
          normal = stormSurfaceNormal(hit.face);
        if (
          normal &&
          dot(normal, surface.normal) > 0.9 &&
          dot(before, surface.normal) < 0 &&
          dot(motion, surface.normal) > 0 &&
          Math.abs(dot(at, surface.normal)) < 0.25
        )
          continue;
      }
      if (surface && i >= next.length - 4 && destructible) {
        const delta = { x: p.x - surface.point.x, y: p.y - surface.point.y, z: p.z - surface.point.z },
          signed = dot(delta, surface.normal),
          width = Math.max(2, radii[i - 1] ?? 0),
          lateral = Math.sqrt(Math.max(0, dot(delta, delta) - signed * signed));
        if (signed >= -penetration - width && signed <= width && lateral <= Math.max(width + 2, contactWidth))
          continue;
      }
      return {
        clear: false,
        rays,
        ignoredWindupSamples,
        ignoredShaftSamples,
        reason: destructible ? "premature terrain intersection" : "protected terrain intersection",
        contact: {
          point: p,
          segment: i,
          from,
          to,
          block: { ...hit.block.location },
          normal: stormSurfaceNormal(hit.face),
          destructible: safeStormAttackBlock(hit.block),
        },
      };
    }
  return { clear: true, rays, reason: "clear", ignoredWindupSamples, ignoredShaftSamples };
};
export const giantPenetration = (tip: Vector3, surface: StormAttackSurface) => {
  const delta = { x: tip.x - surface.point.x, y: tip.y - surface.point.y, z: tip.z - surface.point.z },
    signed = dot(delta, surface.normal);
  return { depth: -signed, lateral: Math.sqrt(Math.max(0, dot(delta, delta) - signed * signed)) };
};
export const devourStabTerrainContact = (
  storm: Entity,
  previous: Vector3,
  tip: Vector3,
  normal: Vector3,
  radius: number,
) => {
  const length = tentacleDistance(previous, tip);
  if (length < 0.001 || length > 32) return;
  const direction = {
    x: (tip.x - previous.x) / length,
    y: (tip.y - previous.y) / length,
    z: (tip.z - previous.z) / length,
  };
  if (dot(direction, normal) >= 0) return;
  let first: (StormAttackSurface & { destructible: boolean; blockType: string; speed: number }) | undefined,
    nearest = Infinity;
  for (const offset of [0, -radius]) {
    const from = giantOffset(previous, normal, offset),
      to = giantOffset(tip, normal, offset);
    if (!giantLoaded(storm, from) || !giantLoaded(storm, to)) return;
    const hit =
      (countRuntimeOperation("raycasts"),
      storm.dimension.getBlockFromRay(from, direction, {
        maxDistance: length,
        includeLiquidBlocks: false,
        includePassableBlocks: false,
      }));
    if (!hit) continue;
    const face = stormSurfaceNormal(hit.face);
    if (!face || dot(direction, face) >= 0) continue;
    const location = { ...hit.faceLocation };
    // Native ray hits wrap positive integer faces to zero.
    for (const axis of ["x", "y", "z"] as const)
      if (face[axis] > 0 && location[axis] === 0) location[axis] = 1;
    const point = {
        x: hit.block.location.x + location.x,
        y: hit.block.location.y + location.y,
        z: hit.block.location.z + location.z,
      },
      distance = dot({ x: point.x - from.x, y: point.y - from.y, z: point.z - from.z }, direction);
    if (distance < nearest) {
      nearest = distance;
      first = {
        point,
        normal: face,
        block: { ...hit.block.location },
        distance: 0,
        destructible: safeStormAttackBlock(hit.block),
        blockType: hit.block.typeId,
        speed: length,
      };
    }
  }
  return first;
};

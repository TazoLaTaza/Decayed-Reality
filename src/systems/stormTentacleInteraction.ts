import type { Vector3 } from "@minecraft/server";
import { stormA1SurfaceContact } from "./stormTentacleRig.js";
import { tentacleDistance } from "./proceduralTentacleMath.js";
export const STORM_VISUAL_BLEND_TICKS = 60;
export const advanceStormBlend = (progress: number, goal: number, ticks: number) => {
  const next = Math.max(
    0,
    Math.min(
      1,
      progress +
        Math.sign(goal - progress) *
          Math.min(Math.abs(goal - progress), Math.max(0, ticks) / STORM_VISUAL_BLEND_TICKS),
    ),
  );
  return Math.abs(next - goal) < 1e-9 ? goal : next;
};
export const stormBlendWeight = (progress: number) => progress * progress * (3 - 2 * progress);
export type StormBounds = { center: Vector3; extent: Vector3 };
export const stormCaptureSpan = (length: number, gripIndex: number) => ({
  start: Math.max(1, gripIndex),
  end: Math.min(length - 1, gripIndex + 2),
});
export const stormCaptureContact = (
  points: Vector3[],
  bounds: StormBounds,
  gripIndex: number,
  previous?: { points: Vector3[]; bounds: StormBounds },
  maxSweep = 8,
) => {
  const span = stormCaptureSpan(points.length, gripIndex),
    current = stormA1SurfaceContact(points, bounds, span.start, span.end);
  let best = { ...current, swept: false, segment: span.start };
  if (
    !previous ||
    previous.points.length !== points.length ||
    tentacleDistance(previous.bounds.center, bounds.center) > maxSweep
  )
    return best;
  const delta = {
    x: bounds.center.x - previous.bounds.center.x,
    y: bounds.center.y - previous.bounds.center.y,
    z: bounds.center.z - previous.bounds.center.z,
  };
  for (let i = span.start; i <= span.end; i++) {
    if (
      tentacleDistance(previous.points[i], points[i]) > maxSweep ||
      tentacleDistance(previous.points[i - 1], points[i - 1]) > maxSweep
    )
      continue;
    const previousStart = previous.points[i - 1];
    const previousEnd = previous.points[i];
    const start = points[i - 1];
    const end = points[i];
    for (let n = 0; n <= 4; n++) {
      const t = n / 4,
        from = {
          x: previousStart.x + (previousEnd.x - previousStart.x) * t + delta.x,
          y: previousStart.y + (previousEnd.y - previousStart.y) * t + delta.y,
          z: previousStart.z + (previousEnd.z - previousStart.z) * t + delta.z,
        },
        to = {
          x: start.x + (end.x - start.x) * t,
          y: start.y + (end.y - start.y) * t,
          z: start.z + (end.z - start.z) * t,
        },
        hit = stormA1SurfaceContact([from, to], bounds, 1, 1);
      if (hit.distance < best.distance) best = { ...hit, swept: true, segment: i };
    }
  }
  return best;
};
export const stormSphereMarkers = (center: Vector3, radius: number, count = 24) =>
  Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count,
      r = Math.sqrt(1 - y * y),
      a = i * Math.PI * (3 - Math.sqrt(5));
    return {
      x: center.x + radius * r * Math.cos(a),
      y: center.y + radius * y,
      z: center.z + radius * r * Math.sin(a),
    };
  });
export const stormCapsuleMarkers = (from: Vector3, to: Vector3, radius: number) => {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z },
    length = Math.hypot(d.x, d.y, d.z) || 1,
    n = { x: d.x / length, y: d.y / length, z: d.z / length },
    a = Math.abs(n.y) < 0.9 ? { x: -n.z, y: 0, z: n.x } : { x: 0, y: n.z, z: -n.y },
    size = Math.hypot(a.x, a.y, a.z) || 1,
    u = { x: a.x / size, y: a.y / size, z: a.z / size },
    v = { x: n.y * u.z - n.z * u.y, y: n.z * u.x - n.x * u.z, z: n.x * u.y - n.y * u.x };
  const rings = Array.from({ length: 18 }, (_, i) => {
    const t = Math.floor(i / 6) / 2,
      angle = ((i % 6) * Math.PI) / 3;
    return {
      x: from.x + d.x * t + radius * (u.x * Math.cos(angle) + v.x * Math.sin(angle)),
      y: from.y + d.y * t + radius * (u.y * Math.cos(angle) + v.y * Math.sin(angle)),
      z: from.z + d.z * t + radius * (u.z * Math.cos(angle) + v.z * Math.sin(angle)),
    };
  });
  return [
    ...rings,
    { x: from.x - n.x * radius, y: from.y - n.y * radius, z: from.z - n.z * radius },
    { x: to.x + n.x * radius, y: to.y + n.y * radius, z: to.z + n.z * radius },
  ];
};

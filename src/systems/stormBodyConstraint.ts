import type { Vector3 } from "@minecraft/server";
import type { stormA1Articulation } from "./stormTentacleRig.js";
import { clamp } from "./proceduralTentacleMath.js";

type Chain = ReturnType<typeof stormA1Articulation>;
// Mesh-derived phase-4 core; attachment overlap remains authored animation owned.
export const STORM_BODY_CONSTRAINT = { enabled: true, coreScale: 0.5, tolerance: 0.02 };
const dot = (a: Vector3, b: Vector3) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a: Vector3, b: Vector3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const normalized = (chain: Chain, p: Vector3) =>
  chain.body.axes.map(
    (axis) => dot(sub(p, chain.body.center), axis) / (dot(axis, axis) * STORM_BODY_CONSTRAINT.coreScale),
  );
type Clearance = { normalizedClearance: number; segments: number[]; outward: Vector3 };
const clearances = new WeakMap<Chain, Clearance>();
export const stormBodyClearance = (chain: Chain) => {
  const cached = clearances.get(chain);
  if (cached) return cached;
  const values: number[] = [];
  for (let i = 1; i < chain.points.length; i++) {
    const a = normalized(chain, chain.points[i - 1]),
      b = normalized(chain, chain.points[i]),
      d = b.map((v, k) => v - a[k]),
      length = d.reduce((sum, v) => sum + v * v, 0),
      t = length ? clamp(-a.reduce((sum, v, k) => sum + v * d[k], 0) / length, 0, 1) : 0;
    values.push(Math.hypot(...a.map((v, k) => v + d[k] * t)) - 1);
  }
  const delta = sub(chain.root, chain.body.center),
    length = Math.hypot(delta.x, delta.y, delta.z) || 1,
    outward = { x: delta.x / length, y: delta.y / length, z: delta.z / length };
  const value = { normalizedClearance: Math.min(...values), segments: values, outward };
  clearances.set(chain, value);
  return value;
};
export const stormBodyPenalty = (chain: Chain, authored: Chain) => {
  if (!STORM_BODY_CONSTRAINT.enabled) return 0;
  const current = stormBodyClearance(chain),
    base = stormBodyClearance(authored);
  let penalty = 0;
  for (let i = 0; i < current.segments.length; i++)
    penalty = Math.max(
      penalty,
      Math.min(0, base.segments[i]) - current.segments[i] - STORM_BODY_CONSTRAINT.tolerance,
    );

  return Math.max(0, penalty);
};
export const stormBodyMarkers = (chain: Chain) => {
  const points: Vector3[] = [];
  for (let plane = 0; plane < 3; plane++)
    for (let step = 0; step < 12; step++) {
      const a = chain.body.axes[plane],
        b = chain.body.axes[(plane + 1) % 3],
        angle = (step * Math.PI) / 6,
        c = Math.cos(angle) * STORM_BODY_CONSTRAINT.coreScale,
        s = Math.sin(angle) * STORM_BODY_CONSTRAINT.coreScale;
      points.push({
        x: chain.body.center.x + a.x * c + b.x * s,
        y: chain.body.center.y + a.y * c + b.y * s,
        z: chain.body.center.z + a.z * c + b.z * s,
      });
    }
  return points;
};

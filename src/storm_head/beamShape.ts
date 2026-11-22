import { BEAM_VISUAL_CFG } from "./config.js";
import type { Vector3 } from "@minecraft/server";
export type ConeShape = {
  origin: Vector3;
  direction: Vector3;
  length: number;
  radius: number;
  endRadius: number;
  height?: number;
  endHeight?: number;
};
type Bounds = { center: Vector3; extent: Vector3 };
const dot = (a: Vector3, b: Vector3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vector3, b: Vector3): Vector3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const unit = (v: Vector3): Vector3 => {
  const n = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / n, y: v.y / n, z: v.z / n };
};
export const beamBasis = (direction: Vector3): { u: Vector3; v: Vector3 } => {
  const u = unit(
    cross(Math.abs(direction.y) > 0.999 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 }, direction),
  );
  return { u, v: unit(cross(direction, u)) };
};
export const playerBeamIntersectsBounds = (s: ConeShape, b: Bounds, retaining = false): boolean => {
  if (s.length <= 0) return false;
  const { u, v } = beamBasis(s.direction),
    delta = { x: b.center.x - s.origin.x, y: b.center.y - s.origin.y, z: b.center.z - s.origin.z },
    t = dot(delta, s.direction),
    fraction = Math.max(0, Math.min(1, t / s.length)),
    scale = retaining ? 1.8 : 1.4,
    margin = retaining ? 3 : 1.2,
    support = (axis: Vector3) =>
      Math.abs(axis.x) * b.extent.x + Math.abs(axis.y) * b.extent.y + Math.abs(axis.z) * b.extent.z;
  const width = (s.radius + (s.endRadius - s.radius) * fraction) * scale + margin + support(u),
    height =
      ((s.height ?? s.radius) + ((s.endHeight ?? s.endRadius) - (s.height ?? s.radius)) * fraction) * scale +
      margin +
      support(v),
    extension = Math.min(retaining ? 12 : 8, Math.max(retaining ? 5 : 3, s.length * 0.12)),
    axial =
      t < 0
        ? -t / (2 + support(s.direction))
        : t > s.length
          ? (t - s.length) / (extension + support(s.direction))
          : 0;
  return (dot(delta, u) / width) ** 2 + (dot(delta, v) / height) ** 2 + axial ** 2 <= 1;
};
export const beamIntersectsBounds = (s: ConeShape, b: Bounds, scale = 1): boolean => {
  if (s.length <= 0) return false;
  const { u, v } = beamBasis(s.direction),
    d = s.direction,
    h = (s.height ?? s.radius) * scale,
    H = (s.endHeight ?? s.endRadius) * scale,
    w = s.radius * scale,
    W = s.endRadius * scale;
  const verts: Vector3[] = [];
  for (const t of [0, 1])
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        verts.push({
          x: s.origin.x + d.x * s.length * t + u.x * x * (t ? W : w) + v.x * y * (t ? H : h),
          y: s.origin.y + d.y * s.length * t + u.y * x * (t ? W : w) + v.y * y * (t ? H : h),
          z: s.origin.z + d.z * s.length * t + u.z * x * (t ? W : w) + v.z * y * (t ? H : h),
        });
  const world = [
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 0, z: 1 },
    ],
    axes = [...world, d];
  for (const sign of [-1, 1]) {
    axes.push({
      x: u.x * sign - (d.x * (W - w)) / s.length,
      y: u.y * sign - (d.y * (W - w)) / s.length,
      z: u.z * sign - (d.z * (W - w)) / s.length,
    });
    axes.push({
      x: v.x * sign - (d.x * (H - h)) / s.length,
      y: v.y * sign - (d.y * (H - h)) / s.length,
      z: v.z * sign - (d.z * (H - h)) / s.length,
    });
  }
  const edges = [u, v];
  for (let i = 0; i < 4; i++)
    edges.push({
      x: verts[i + 4].x - verts[i].x,
      y: verts[i + 4].y - verts[i].y,
      z: verts[i + 4].z - verts[i].z,
    });
  for (const edge of edges) for (const axis of world) axes.push(cross(edge, axis));
  for (const axis of axes) {
    if (dot(axis, axis) < 1e-12) continue;
    let low = Infinity,
      high = -Infinity;
    for (const p of verts) {
      const q = dot(axis, p);
      low = Math.min(low, q);
      high = Math.max(high, q);
    }
    const c = dot(axis, b.center),
      r = Math.abs(axis.x) * b.extent.x + Math.abs(axis.y) * b.extent.y + Math.abs(axis.z) * b.extent.z;
    if (c + r < low - 1e-6 || c - r > high + 1e-6) return false;
  }
  return true;
};
export const dragonBeamProfile = (
  small: boolean | number,
): { radius: number; endRadius: number; height: number; endHeight: number } => {
  const scale = (typeof small === "number" ? small : small ? 0.4 : 1) * BEAM_VISUAL_CFG.radiusScale;
  return {
    radius: 0.080614625 * scale,
    endRadius: 5.159375 * scale,
    height: 0.086328125 * scale,
    endHeight: 5.525 * scale,
  };
};

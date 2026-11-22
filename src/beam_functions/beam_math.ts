import type { Vector3 } from "@minecraft/server";
import { norm } from "./beam_loc.js";

export const sub= (a: Vector3, b: Vector3): Vector3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const add = (a: Vector3, b: Vector3): Vector3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const mul = (v: Vector3, s: number): Vector3 => ({ x: v.x * s, y: v.y * s, z: v.z * s });
export const dot = (a: Vector3, b: Vector3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const mag = (v: Vector3): number => Math.hypot(v.x, v.y, v.z);
export const dist = (a: Vector3, b: Vector3): number => mag(sub(a, b));
export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export const calculateAngle = (from: Vector3, to: Vector3): number =>
  (Math.atan2(to.z - from.z, to.x - from.x) * 180) / Math.PI;
export const wrapDegrees = (degrees: number): number => {
  let wrapped = degrees % 360;
  if (wrapped >= 180) wrapped -= 360;
  if (wrapped < -180) wrapped += 360;
  return wrapped;
};
export const adjustAngle = (
  current: { x: number; y: number },
  targetAngle: number,
  lerpFactor: number,
): number => {
  const targetYaw = targetAngle - 90;
  return current.y + wrapDegrees(targetYaw - current.y) * lerpFactor;
};

export const isInsideTractorBeam = (
  entityLoc: Vector3,
  headLoc: Vector3,
  viewDir: Vector3,
  radius: number,
  cutoff = 300,
): boolean => {
  const dir = norm(viewDir);
  const dx = entityLoc.x - headLoc.x,
    dy = entityLoc.y - headLoc.y,
    dz = entityLoc.z - headLoc.z;
  let t = dx * dir.x + dy * dir.y + dz * dir.z;
  t = clamp(t, 0, cutoff);

  const closestX = headLoc.x + dir.x * t,
    closestY = headLoc.y + dir.y * t,
    closestZ = headLoc.z + dir.z * t;
  const distanceToRay = Math.sqrt(
    (entityLoc.x - closestX) ** 2 + (entityLoc.y - closestY) ** 2 + (entityLoc.z - closestZ) ** 2,
  );
  const distanceFromHead = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const threshold = radius * ((distanceFromHead + 30) * 0.014);

  return distanceToRay <= threshold;
};

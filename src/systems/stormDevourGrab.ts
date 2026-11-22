import type { Vector3 } from "@minecraft/server";
import { quantizeGiantPose } from "./stormGiantFrame.js";

const steeringStep = 360 / 126;
export const DEVOUR_GRAB = {
  owner: 1,
  angle: steeringStep,
  limit: 6 * steeringStep,
  volume: 16,
  poseTicks: 4,
  liftTicks: 12,
  curls: [1, 5 / 6, 2 / 3],
};
export type DevourGrabBasis = { key: string; bend: number; center: Vector3; yaw: Vector3; pitch: Vector3 };
export const devourGrabPose = (point: Vector3, basis: DevourGrabBasis) => {
  const delta = { x: point.x - basis.center.x, y: point.y - basis.center.y, z: point.z - basis.center.z };
  if (Math.hypot(delta.x, delta.y, delta.z) > DEVOUR_GRAB.volume) return;
  const dot = (a: Vector3, b: Vector3) => a.x * b.x + a.y * b.y + a.z * b.z,
    a = basis.yaw,
    b = basis.pitch,
    aa = dot(a, a),
    ab = dot(a, b),
    bb = dot(b, b),
    det = aa * bb - ab * ab;
  if (!Number.isFinite(det) || det < 1e-8) return;
  const da = dot(delta, a),
    db = dot(delta, b),
    yaw = ((da * bb - db * ab) / det) * DEVOUR_GRAB.angle,
    pitch = ((db * aa - da * ab) / det) * DEVOUR_GRAB.angle;
  if (!Number.isFinite(yaw + pitch) || Math.max(Math.abs(yaw), Math.abs(pitch)) > DEVOUR_GRAB.limit) return;
  return quantizeGiantPose({ yaw, pitch, bend: basis.bend });
};
export const devourGripClearance = (point: Vector3, bounds: { center: Vector3; extent: Vector3 }) =>
  Math.hypot(
    ...(["x", "y", "z"] as const).map((axis) =>
      Math.max(0, Math.abs(point[axis] - bounds.center[axis]) - bounds.extent[axis]),
    ),
  );

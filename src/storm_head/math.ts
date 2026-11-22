import type { Vector2, Vector3 } from "@minecraft/server";

export const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const wrap180 = (v: number): number => {
  v %= 360;
  if (v > 180) v -= 360;
  else if (v < -180) v += 360;
  return v;
};
export const lerpAngle = (a: number, b: number, t: number): number => wrap180(a + wrap180(b - a) * t);
export const halfLifeAlpha = (halfLife: number, deltaTicks = 1): number =>
  1 - Math.pow(0.5, deltaTicks / Math.max(0.001, halfLife));
export const easedAngularStep = (
  error: number,
  velocity: number,
  alpha: number,
  maxStep: number,
  acceleration: number,
): number => {
  const desired = clamp(error * alpha, -maxStep, maxStep),
    step = clamp(velocity + clamp(desired - velocity, -acceleration, acceleration), -maxStep, maxStep);
  return error * step >= 0 && Math.abs(step) > Math.abs(error) ? error : step;
};
export const add = (a: Vector3, b: Vector3): Vector3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub= (a: Vector3, b: Vector3): Vector3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul = (v: Vector3, s: number): Vector3 => ({ x: v.x * s, y: v.y * s, z: v.z * s });
export const dot = (a: Vector3, b: Vector3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const mag = (v: Vector3): number => Math.hypot(v.x, v.y, v.z);
export const dist = (a: Vector3, b: Vector3): number => mag(sub(a, b));
export const distSq = (a: Vector3, b: Vector3): number => {
  const d = sub(a, b);
  return dot(d, d);
};
export const normalize= (v: Vector3): Vector3 => {
  const m = mag(v);
  return !m || !Number.isFinite(m) ? { x: 0, y: 0, z: 1 } : mul(v, 1 / m);
};
export const cross = (a: Vector3, b: Vector3): Vector3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const hash = (id: string): number => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
export const randomInt = (min: number, max: number): number =>
  min + Math.floor(Math.random() * (max - min + 1));

export const directionFromRotation = (rotation: Partial<Vector2>): Vector3 => {
  const yaw = ((rotation.y ?? 0) * Math.PI) / 180,
    pitch = ((rotation.x ?? 0) * Math.PI) / 180,
    cp = Math.cos(pitch);
  return normalize({ x: -Math.sin(yaw) * cp, y: -Math.sin(pitch), z: Math.cos(yaw) * cp });
};

export const rotationFromDirection = (direction: Vector3): Vector2 => {
  const d = normalize(direction);
  return { x: (Math.asin(-clamp(d.y, -1, 1)) * 180) / Math.PI, y: (Math.atan2(-d.x, d.z) * 180) / Math.PI };
};

export const basis = (rotation: Vector2): { forward: Vector3; up: Vector3; left: Vector3 } => {
  const forward = directionFromRotation(rotation),
    upRef = Math.abs(forward.y) > 0.99 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
  const right = normalize(cross(upRef, forward)),
    up = normalize(cross(forward, right));
  return { forward, up, left: { x: -right.x, y: -right.y, z: -right.z } };
};

export const localToWorld = (
  origin: Vector3,
  rotation: Vector2,
  offset: readonly [number, number, number],
): Vector3 => {
  const b = basis(rotation);
  return {
    x: origin.x + b.left.x * offset[0] + b.up.x * offset[1] + b.forward.x * offset[2],
    y: origin.y + b.left.y * offset[0] + b.up.y * offset[1] + b.forward.y * offset[2],
    z: origin.z + b.left.z * offset[0] + b.up.z * offset[1] + b.forward.z * offset[2],
  };
};

export const lookRotation = (from: Vector3, to: Vector3): Vector2 => {
  const d = sub(to, from),
    horizontal = Math.hypot(d.x, d.z) || 0.001;
  return { x: (-Math.atan2(d.y, horizontal) * 180) / Math.PI, y: (Math.atan2(-d.x, d.z) * 180) / Math.PI };
};

export const clampMagnitude = (v: Vector3, max: number): Vector3 => {
  const m = mag(v);
  return m > max && m > 0 ? mul(v, max / m) : v;
};
export const closestRayT = (point: Vector3, origin: Vector3, direction: Vector3): number =>
  dot(sub(point, origin), normalize(direction));
export const pointOnRay = (origin: Vector3, direction: Vector3, t: number): Vector3 =>
  add(origin, mul(normalize(direction), t));

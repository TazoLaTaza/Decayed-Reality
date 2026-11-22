import type { Vector2, Vector3 } from "@minecraft/server";
import { basis, clamp, dot, easedAngularStep, halfLifeAlpha, lerp, wrap180,rotationFromDirection } from "./math.js";
import { STORM_TILT_PIVOT } from "./orientationConfig.js";
import type { TiltConfig } from "./orientationConfig.js";
export { STORM_TILT_PIVOT, STORM_TILT_DEFAULTS } from "./orientationConfig.js";
export type { TiltConfig } from "./orientationConfig.js";

export type OrientationBasis = { left: Vector3; up: Vector3; forward: Vector3 };
export type AttachmentFrame = {
  basis: OrientationBasis;
  pivot: Vector3;
  localPivot: readonly [number, number, number];
  active: boolean;
};
export type TiltInput = {
  pitch: number;
  roll: number;
  balance: number;
  pitchMultiplier?: number;
  intensity?: number;
};
export type TiltMotion = {
  yaw: number;
  pitch: number;
  roll: number;
  targetPitch: number;
  targetRoll: number;
  pitchVelocity: number;
  rollVelocity: number;
  speed: number;
  filteredSpeed: number;
  normalizedSpeed: number;
  moving: boolean;
  speedPitch: number;
  desiredSpeedPitch: number;
  targetLeanPitch: number;
  targetLeanRoll: number;
  directionalBank: number;
  phaseBalance: number;
  discontinuous: boolean;
  pitchMultiplier: number;
  intensity: number;
  heading: number;
  lastTick: number;
  lastPosition: Vector3;
  previous: { yaw: number; pitch: number; roll: number };
};
const radians = Math.PI / 180;

// World axes are X east, Y up, Z south. R = Ry(-yaw) Rx(pitch) Rz(roll).
export const orientationBasis = (rotation: Vector2, roll = 0): OrientationBasis => {
  const y = -rotation.y * radians,
    p = rotation.x * radians,
    r = roll * radians,
    cy = Math.cos(y),
    sy = Math.sin(y),
    cp = Math.cos(p),
    sp = Math.sin(p),
    cr = Math.cos(r),
    sr = Math.sin(r);
  const right = { x: cy * cr + sy * sp * sr, y: cp * sr, z: -sy * cr + cy * sp * sr };
  return {
    left: { x: -right.x, y: -right.y, z: -right.z },
    up: { x: -cy * sr + sy * sp * cr, y: cp * cr, z: sy * sr + cy * sp * cr },
    forward: { x: sy * cp, y: -sp, z: cy * cp },
  };
};
export const basisOffset = (b: OrientationBasis, offset: readonly [number, number, number]): Vector3 => ({
  x: b.left.x * offset[0] + b.up.x * offset[1] + b.forward.x * offset[2],
  y: b.left.y * offset[0] + b.up.y * offset[1] + b.forward.y * offset[2],
  z: b.left.z * offset[0] + b.up.z * offset[1] + b.forward.z * offset[2],
});
export const attachmentFrame = (
  origin: Vector3,
  rotation: Vector2,
  pitch = 0,
  roll = 0,
  active = false,
): AttachmentFrame => {
  const localPivot = active ? STORM_TILT_PIVOT : ([0, 0, 0] as const),
    offset = basisOffset(orientationBasis(rotation), localPivot);
  return {
    basis: active ? orientationBasis({ x: rotation.x + pitch, y: rotation.y }, roll) : basis(rotation),
    pivot: { x: origin.x + offset.x, y: origin.y + offset.y, z: origin.z + offset.z },
    localPivot,
    active,
  };
};
export const attachmentPoint = (
  frame: AttachmentFrame,
  offset: readonly [number, number, number],
): Vector3 => {
  const delta = basisOffset(frame.basis, [
    offset[0] - frame.localPivot[0],
    offset[1] - frame.localPivot[1],
    offset[2] - frame.localPivot[2],
  ]);
  return { x: frame.pivot.x + delta.x, y: frame.pivot.y + delta.y, z: frame.pivot.z + delta.z };
};
export const clampHeadLook = (
  rotation: Vector2,
  frame: AttachmentFrame,
  yawLimit: number,
  pitchMin: number,
  pitchMax: number,
): Vector2 => {
  const direction = orientationBasis(rotation).forward,
    left = dot(direction, frame.basis.left),
    up = dot(direction, frame.basis.up),
    forward = dot(direction, frame.basis.forward),
    yaw = clamp(Math.atan2(left, forward) / radians, -yawLimit, yawLimit) * radians,
    pitch = clamp(-Math.atan2(up, Math.hypot(left, forward)) / radians, pitchMin, pitchMax) * radians;
  return rotationFromDirection(
    basisOffset(frame.basis, [
      Math.sin(yaw) * Math.cos(pitch),
      -Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    ]),
  );
};
export const carryAttachment = (
  position: Vector3,
  previous: AttachmentFrame,
  current: AttachmentFrame,
): void => {
  const delta = {
      x: position.x - previous.pivot.x,
      y: position.y - previous.pivot.y,
      z: position.z - previous.pivot.z,
    },
    local: [number, number, number] = [
      dot(delta, previous.basis.left) + previous.localPivot[0],
      dot(delta, previous.basis.up) + previous.localPivot[1],
      dot(delta, previous.basis.forward) + previous.localPivot[2],
    ],
    next = attachmentPoint(current, local);
  position.x = next.x;
  position.y = next.y;
  position.z = next.z;
};
export const inheritedHeadRoll = (parent: OrientationBasis, aim: Vector2): number => {
  const b = orientationBasis(aim),
    right = -dot(parent.up, b.left),
    up = dot(parent.up, b.up);
  return Math.hypot(right, up) < 0.001 ? 0 : Math.atan2(-right, up) / radians;
};
export const encodeHeadRoll = (roll: number): number =>
  ((Math.round(clamp(roll, -180, 180) * 100) % 65536) + 65536) % 65536;
export const decodeHeadRoll = (code: number): number => (code >= 32768 ? code - 65536 : code) / 100;
export const makeTiltMotion = (rotation: Vector2, position: Vector3, tick: number): TiltMotion => ({
  yaw: rotation.y,
  pitch: 0,
  roll: 0,
  targetPitch: 0,
  targetRoll: 0,
  pitchVelocity: 0,
  rollVelocity: 0,
  speed: 0,
  filteredSpeed: 0,
  normalizedSpeed: 0,
  moving: false,
  speedPitch: 0,
  desiredSpeedPitch: 0,
  targetLeanPitch: 0,
  targetLeanRoll: 0,
  directionalBank: 0,
  phaseBalance: 0,
  discontinuous: false,
  pitchMultiplier: 1,
  intensity: 1,
  heading: rotation.y,
  lastTick: tick,
  lastPosition: { ...position },
  previous: { yaw: rotation.y, pitch: 0, roll: 0 },
});
export const targetLeanAngles = (origin: Vector3, rotation: Vector2, point: Vector3) => {
  const b = orientationBasis(rotation),
    delta = { x: point.x - origin.x, y: point.y - origin.y, z: point.z - origin.z },
    left = dot(delta, b.left),
    up = dot(delta, b.up),
    forward = dot(delta, b.forward);
  return {
    horizontal: Math.atan2(left, forward) / radians,
    vertical: Math.atan2(-up, Math.hypot(left, forward)) / radians,
  };
};
export const advanceTiltMotion = (
  state: TiltMotion,
  rotation: Vector2,
  position: Vector3,
  tick: number,
  config: TiltConfig,
  input: TiltInput = { pitch: 0, roll: 0, balance: 0 },
): void => {
  if (tick <= state.lastTick) return;
  const dt = tick - state.lastTick,
    dx = position.x - state.lastPosition.x,
    dy = position.y - state.lastPosition.y,
    dz = position.z - state.lastPosition.z,
    distance = Math.hypot(dx, dy, dz),
    discontinuous = dt > 4 || distance > config.teleportDistance || distance / dt > config.maxMeasuredSpeed,
    speed = discontinuous ? 0 : distance / dt,
    horizontalSpeed = discontinuous ? 0 : Math.hypot(dx, dz) / dt,
    heading = horizontalSpeed > config.minSpeed ? Math.atan2(-dx, dz) / radians : state.heading;
  const turn =
      discontinuous || state.speed <= config.minSpeed || horizontalSpeed <= config.minSpeed
        ? 0
        : wrap180(heading - state.heading) / dt,
    acceleration = discontinuous ? 0 : (speed - state.speed) / dt,
    weight = clamp(horizontalSpeed / config.referenceSpeed, 0, 1),
    alpha = halfLifeAlpha(config.targetHalfLife);
  state.previous = { yaw: state.yaw, pitch: state.pitch, roll: state.roll };
  state.yaw = rotation.y;
  state.discontinuous = discontinuous;
  if (!discontinuous)
    state.filteredSpeed = lerp(state.filteredSpeed, speed, halfLifeAlpha(config.speedHalfLife));
  state.moving = state.filteredSpeed > (state.moving ? config.minSpeed * 0.4 : config.minSpeed);
  const slow = Math.max(config.slowSpeed, config.minSpeed * 2),
    maximum = Math.max(config.referenceSpeed, slow + 0.001),
    minimum = Math.min(config.minMovingPitch, config.maxMovingPitch),
    ramp = clamp((state.filteredSpeed - config.minSpeed * 0.4) / (slow - config.minSpeed * 0.4), 0, 1);
  state.normalizedSpeed = clamp(state.filteredSpeed / maximum, 0, 1);
  state.desiredSpeedPitch =
    !config.enabled || !state.moving
      ? 0
      : state.filteredSpeed < slow
        ? minimum * ramp * ramp * (3 - 2 * ramp)
        : minimum +
          (config.maxMovingPitch - minimum) * clamp((state.filteredSpeed - slow) / (maximum - slow), 0, 1);
  state.speedPitch = lerp(state.speedPitch, state.desiredSpeedPitch, alpha);
  state.targetLeanPitch = lerp(
    state.targetLeanPitch,
    config.enabled && config.targetEnabled ? input.pitch * config.targetWeight : 0,
    alpha,
  );
  state.targetLeanRoll = lerp(
    state.targetLeanRoll,
    config.enabled && config.targetEnabled ? input.roll * config.targetWeight : 0,
    alpha,
  );
  state.directionalBank = lerp(
    state.directionalBank,
    config.enabled
      ? clamp(turn * config.turnGain * weight, -config.maxRoll, config.maxRoll) * config.bankWeight
      : 0,
    alpha,
  );
  state.phaseBalance = lerp(
    state.phaseBalance,
    config.enabled ? input.balance * config.balanceWeight : 0,
    alpha,
  );
  state.pitchMultiplier = lerp(state.pitchMultiplier, input.pitchMultiplier ?? 1, alpha);
  state.intensity = lerp(state.intensity, input.intensity ?? 1, alpha);
  const targetRoll =
      config.manual?.roll ??
      clamp(
        clamp(
          state.directionalBank + state.targetLeanRoll + state.phaseBalance,
          -config.maxRoll,
          config.maxRoll,
        ) * state.intensity,
        -60,
        60,
      ),
    targetPitch =
      config.manual?.pitch ??
      clamp(
        state.speedPitch +
          state.targetLeanPitch +
          (config.enabled ? clamp(acceleration * config.accelerationGain, -2, 2) : 0),
        -config.maxPitch,
        config.maxPitch,
      ) *
        state.pitchMultiplier *
        state.intensity;
  state.targetRoll = config.manual
    ? wrap180(state.targetRoll + wrap180(targetRoll - state.targetRoll) * alpha)
    : targetRoll;
  state.targetPitch = config.manual
    ? wrap180(state.targetPitch + wrap180(targetPitch - state.targetPitch) * alpha)
    : clamp(targetPitch, -60, 60);
  const response = halfLifeAlpha(config.responseHalfLife);
  for (const axis of ["pitch", "roll"] as const) {
    const velocity = axis === "pitch" ? "pitchVelocity" : "rollVelocity",
      target = axis === "pitch" ? state.targetPitch : state.targetRoll;
    state[velocity] = easedAngularStep(
      wrap180(target - state[axis]),
      state[velocity],
      response,
      config.maxAngularVelocity,
      config.maxAngularAcceleration,
    );
    state[axis] = wrap180(state[axis] + state[velocity]);
    if (!config.enabled && Math.abs(state[axis]) < 0.005 && Math.abs(target) < 0.005) {
      state[axis] = 0;
      state[velocity] = 0;
    }
  }
  state.speed = speed;
  state.heading = heading;
  state.lastPosition.x = position.x;
  state.lastPosition.y = position.y;
  state.lastPosition.z = position.z;
  state.lastTick = tick;
};

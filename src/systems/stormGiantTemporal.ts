import type { GiantPose } from "./stormGiantFrame.js";
export const GIANT_MOTION = {
  velocity: { yaw: 6, pitch: 6, bend: 0.06 },
  acceleration: { yaw: 1.5, pitch: 1.5, bend: 0.015 },
  maxJointStep: 8,
};
export const stepGiantMotion = (pose: GiantPose, velocity: GiantPose, target: GiantPose, alpha = 0.42) => {
  for (const key of ["yaw", "pitch", "bend"] as const) {
    const delta = target[key] - pose[key],
      limit = GIANT_MOTION.velocity[key],
      acceleration = GIANT_MOTION.acceleration[key];
    if (!Number.isFinite(delta)) {
      velocity[key] = 0;
      continue;
    }
    const desired = Math.max(-limit, Math.min(limit, delta * alpha));
    velocity[key] += Math.max(-acceleration, Math.min(acceleration, desired - velocity[key]));
    const step =
      delta * velocity[key] >= 0
        ? Math.sign(delta) * Math.min(Math.abs(delta), Math.abs(velocity[key]))
        : velocity[key];
    pose[key] += step;
    if (step === delta) velocity[key] = 0;
  }
  return pose;
};
export type GiantClock = { sample: number; target: number; time: number };
export const stepGiantClock = (clock: GiantClock, sample: number, delta: number, period = 14) => {
  if (clock.sample < 0) {
    clock.sample = sample;
    clock.target = sample;
    clock.time = sample;
    return 0;
  }
  const forward = (sample - clock.sample + period) % period;
  if (forward > 0 && forward < period / 2) {
    clock.target += forward;
    clock.sample = sample;
  }
  const step = Math.min(Math.max(0, Math.min(0.05, delta)), Math.max(0, clock.target + 0.05 - clock.time));
  clock.time += step;
  return step;
};

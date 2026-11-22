import { system } from "@minecraft/server";
import type { Entity,Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { commandedDashes } from "./commandedDash.js";
import { STORM_MOTION_OWNER,claimStormMotionOwner } from "../systems/stormMotionOwnership.js";
import { clamp,wrap180 } from "../storm_head/math.js";
import { steerStormCatalyst,stormMovementMultiplier } from "../systems/stormCatalystAttraction.js";
type Motion = {
  velocity: Vector3;
  yawVelocity: number;
  lastTick: number;
  lastPosition: Vector3;
  targetId?: string;
  chasing: boolean;
};
const states = new Map<string, Motion>();
const number = (key: string, fallback: number, min: number, max: number): number => {
  const n = Number(Config.get("stormBehavior.commandedMovement." + key, fallback));
  return Number.isFinite(n) ? clamp(n, min, max) : fallback;
};
const commandedStage = (entity: Entity): number => {
  const raw = Number(entity.getComponent("minecraft:mark_variant")?.value ?? 0);
  return raw >= 101 && raw <= 104 ? 10 : raw;
};
export const commandedHoverGain= (stage: number): number =>
  stage >= 39 ? 30 : Math.max(0, Math.min(15, ((stage - 25) * 15) / 13));
export const commandedMotionStep= (
  position: Vector3,
  target: Vector3,
  yaw: number,
  state: Motion,
  dt: number,
  settings: {
    stop: number;
    resume: number;
    speed: number;
    hover: number;
    heightMin: number;
    heightMax: number;
  },
): { position: Vector3; yaw: number } => {
  const dx = target.x - position.x,
    dz = target.z - position.z,
    distance = Math.hypot(dx, dz);
  if (distance > settings.resume) state.chasing = true;
  else if (distance < settings.stop) state.chasing = false;
  const desiredSpeed = state.chasing ? settings.speed * clamp((distance - settings.stop) / 28, 0, 1) : 0;
  const goal = {
    x: distance > 0.001 ? (dx / distance) * desiredSpeed : 0,
    y: clamp((target.y + settings.hover - position.y) * 0.02, -0.1, 0.1),
    z: distance > 0.001 ? (dz / distance) * desiredSpeed : 0,
  };
  const acceleration = 0.015 * dt,
    blend = 1 - Math.pow(0.85, dt);
  for (const axis of ["x", "y", "z"] as const)
    state.velocity[axis] += clamp((goal[axis] - state.velocity[axis]) * blend, -acceleration, acceleration);
  const wanted = distance > 0.01 ? (Math.atan2(-dx, dz) * 180) / Math.PI : yaw,
    delta = wrap180(wanted - yaw);
  state.yawVelocity += clamp(clamp(delta * 0.04, -1.2, 1.2) - state.yawVelocity, -0.08 * dt, 0.08 * dt);
  const turn = Math.abs(delta) < Math.abs(state.yawVelocity * dt) ? delta : state.yawVelocity * dt;
  const next = {
    x: position.x + state.velocity.x * dt,
    y: clamp(position.y + state.velocity.y * dt, settings.heightMin, settings.heightMax),
    z: position.z + state.velocity.z * dt,
  };
  return { position: next, yaw: wrap180(yaw + turn) };
};
export const moveCommandedWither = (owner: Entity, target: Entity | undefined, interval: number): void => {
  if (steerStormCatalyst(owner, commandedHoverGain(commandedStage(owner)))) {
    states.delete(owner.id);
    return;
  }
  if (commandedDashes.has(owner.id)) {
    states.delete(owner.id);
    return;
  }
  if (
    !target?.isValid ||
    target.dimension.id !== owner.dimension.id ||
    !claimStormMotionOwner(owner, STORM_MOTION_OWNER.COMMANDED, system.currentTick)
  )
    return;
  const tick = system.currentTick,
    position = owner.location;
  let state = states.get(owner.id);
  if (
    !state ||
    Math.hypot(
      position.x - state.lastPosition.x,
      position.y - state.lastPosition.y,
      position.z - state.lastPosition.z,
    ) > 16
  ) {
    state = {
      velocity: { x: 0, y: 0, z: 0 },
      yawVelocity: 0,
      lastTick: tick - interval,
      lastPosition: { ...position },
      chasing: false,
    };
    states.set(owner.id, state);
  }
  const dt = clamp(tick - state.lastTick, 0, 4);
  if (dt === 0) return;
  const range = owner.dimension.heightRange,
    stop = number("stop_distance", 16, 4, 64),
    stage = commandedStage(owner),
    baseHover = number("hover_height", 8, 2, 48),
    hover = stage <= 10 ? Math.min(baseHover, 2.5) : stage < 16 ? Math.min(baseHover, 4) : baseHover;
  const next = commandedMotionStep(position, target.location, owner.getRotation().y, state, dt, {
    stop,
    resume: stop + number("chase_hysteresis", 8, 2, 32),
    speed: number("speed", 0.16, 0.02, 0.4) * stormMovementMultiplier(),
    hover: hover + commandedHoverGain(stage),
    heightMin: range.min + 4,
    heightMax: range.max - 8,
  });
  owner.teleport(next.position, {
    rotation: { x: owner.getRotation().x, y: next.yaw },
    keepVelocity: false,
    checkForBlocks: false,
  });
  state.lastTick = tick;
  state.lastPosition = { ...next.position };
  state.targetId = target.id;
};
export const clearCommandedMotion = (id: string): void => {
  states.delete(id);
};
export const pruneCommandedMotion = (active: Set<string>): void => {
  for (const id of states.keys()) if (!active.has(id)) states.delete(id);
};

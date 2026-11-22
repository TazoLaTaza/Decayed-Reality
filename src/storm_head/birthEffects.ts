import type {Entity} from "@minecraft/server";
import {countRuntimeOperation} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
export const STORM_BIRTH_PARTICLES = [
  [0, "decayed:storm_shockwave"],
  [0, "decayed:storm_fog"],
  [5.375, "decayed:storm_shockwave_explosion"],
  [5.5, "decayed:spawn_shockwave_distant"],
  [5.5, "decayed:spawn_shockwave_initial"],
  [5.5, "decayed:storm_shockwave_area"],
] as const;
const progress = new WeakMap<Entity, number>(),
  key = "decayed:birth_particles";
export const forgetStormBirthEffects = (body: Entity): void => {
  progress.delete(body);
};
export const resetStormBirthEffects = (body: Entity): void => {
  progress.set(body, 0);
  countRuntimeOperation("dynamicWrites");
  body.setDynamicProperty(key);
};
export const tickStormBirthEffects = (body: Entity, time: number): void => {
  if (
    !body.isValid ||
    !Number.isFinite(time) ||
    time < 0 ||
    body.getProperty("decayed:storm_birth_complete") !== false ||
    body.getProperty("decayed:death") ||
    body.getComponent("minecraft:skin_id")?.value !== 1
  )
    return;
  let mask = progress.get(body);
  if (mask === undefined) {
    countRuntimeOperation("dynamicReads");
    const saved = body.getDynamicProperty(key);
    mask = typeof saved === "number" && Number.isInteger(saved) && saved >= 0 && saved < 64 ? saved : 0;
    progress.set(body, mask);
  }
  if (mask === 63) return;
  const origin = body.location,
    yaw = (body.getRotation().y * Math.PI) / 180;
  const pos = { x: origin.x + Math.sin(yaw) * 4, y: origin.y + 5, z: origin.z - Math.cos(yaw) * 4 },
    dimension = body.dimension,
    range = dimension.heightRange;
  if (
    ![pos.x, pos.y, pos.z].every(Number.isFinite) ||
    pos.y < range.min ||
    pos.y >= range.max ||
    !dimension.isChunkLoaded(pos)
  )
    return;
  const before = mask;
  for (const [index, [at, effect]] of STORM_BIRTH_PARTICLES.entries()) {
    const bit = 1 << index;
    if (mask & bit || time < at) continue;
    if (time - at > 1) {
      mask |= bit;
      reportCaughtError(
        "stormBirthEffects",
        "missed " + effect,
        new Error("Birth particle deadline passed"),
        { cooldownTicks: 100 },
      );
      continue;
    }
    try {
      dimension.spawnParticle(effect, pos);
      countRuntimeOperation("particleSpawns");
      mask |= bit;
    } catch (error) {
      reportCaughtError("stormBirthEffects", "spawn " + effect, error, { cooldownTicks: 100 });
    }
  }
  if (mask !== before) {
    progress.set(body, mask);
    countRuntimeOperation("dynamicWrites");
    body.setDynamicProperty(key, mask);
  }
};

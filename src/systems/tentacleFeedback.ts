import { Player, system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
const shakes = new WeakMap<Player, number>(),
  particles = new WeakMap<Entity, number>();
export const renewTentacleGrabShake = (victim: Entity) => {
  if (!(victim instanceof Player) || !victim.isValid || system.currentTick < (shakes.get(victim) ?? -1))
    return;
  shakes.set(victim, system.currentTick + 100);
  try {
    victim.runCommand("camerashake add @s 0.03 5 rotational");
  } catch (error) {
    reportCaughtError("systems/tentacleFeedback", "grab camera shake", error, { cooldownTicks: 100 });
  }
};
export const tentacleHitParticle = (entity: Entity, point: Vector3) => {
  if (!entity.isValid || particles.get(entity) === system.currentTick) return;
  particles.set(entity, system.currentTick);
  try {
    entity.dimension.spawnParticle("decayed:flesh_break", { x: point.x, y: point.y - 0.8, z: point.z });
  } catch (error) {
    reportCaughtError("systems/tentacleFeedback", "hit particle", error, { cooldownTicks: 40 });
  }
};

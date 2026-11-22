import {EntityDamageCause,GameMode,Player} from "@minecraft/server";
import type {Position} from "./network.js";
import {addSicknessExposure} from "../biology/sickness.js";
import {reportCaughtError} from "../core/diagnostics.js";
export const eligibleBlockTendrilPlayer = (player: Player): boolean => {
  try {
    return (
      player instanceof Player &&
      player.isValid &&
      (player.getGameMode() === GameMode.Survival || player.getGameMode() === GameMode.Adventure) &&
      (player.getComponent("minecraft:health")?.currentValue ?? 0) > 0
    );
  } catch {
    return false;
  }
};
export const strikeBlockTendrilPlayer = (
  player: Player,
  dimension: string,
  origin: Position,
  tip: Position,
  damage: number,
): boolean => {
  let damaged = false;
  try {
    if (
      !eligibleBlockTendrilPlayer(player) ||
      player.dimension.id !== dimension ||
      !Number.isFinite(damage) ||
      damage <= 0 ||
      ![origin.x, origin.y, origin.z, tip.x, tip.y, tip.z].every(Number.isFinite)
    )
      return false;
    const bounds = player.getAABB(),
      p = bounds.center,
      h = bounds.extent,
      dx = Math.max(0, Math.abs(tip.x - p.x) - h.x),
      dy = Math.max(0, Math.abs(tip.y - p.y) - h.y),
      dz = Math.max(0, Math.abs(tip.z - p.z) - h.z);
    if (dx * dx + dy * dy + dz * dz > 1 || !player.dimension.isChunkLoaded(tip)) return false;
    if (!player.applyDamage(Math.min(20, damage), { cause: EntityDamageCause.entityAttack })) return false;
    damaged = true;
    const x = player.location.x - origin.x,
      z = player.location.z - origin.z,
      length = Math.max(0.01, Math.hypot(x, z));
    try {
      player.applyKnockback({ x: (x / length) * 0.6, z: (z / length) * 0.6 }, 0.2);
    } catch (error) {
      reportCaughtError("decadence/tendrils", "player knockback", error);
    }
    addSicknessExposure(player, 20, "block-tendril");
    try {
      player.playSound("random.explode", { volume: 0.6, pitch: 0.7 });
      player.spawnParticle("decayed:attack_explosion", tip);
    } catch (error) {
      reportCaughtError("decadence/tendrils", "impact cue", error);
    }
    return true;
  } catch (error) {
    reportCaughtError("decadence/tendrils", "validated player strike", error);
    return damaged;
  }
};

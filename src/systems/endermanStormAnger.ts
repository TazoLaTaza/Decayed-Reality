import {EntityDamageCause,world} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {isActiveStormBody,isCatalystState} from "../core/stormIdentity.js";
export const ENDERMAN_STORM_ANGER = "decayed:storm_angered",
  ENDERMAN_STORM_OWNER = "decayed:storm_anger_owner",
  ENDERMAN_STORM_HEALTH_FLOOR = 100;
export const angerEndermanAtStorm = (enderman: Entity, storm: Entity | undefined): void => {
  if (
    !enderman.isValid ||
    enderman.typeId !== "minecraft:enderman" ||
    !storm?.isValid ||
    !(isActiveStormBody(storm) || isCatalystState(storm)) ||
    enderman.dimension.id !== storm.dimension.id
  )
    return;
  if (enderman.getDynamicProperty(ENDERMAN_STORM_OWNER) === storm.id && enderman.hasTag(ENDERMAN_STORM_ANGER))
    return;
  enderman.setDynamicProperty(ENDERMAN_STORM_OWNER, storm.id);
  enderman.addTag(ENDERMAN_STORM_ANGER);
  enderman.triggerEvent("enderman_hatred");
};
export const angeredStormFor = (enderman: Entity): Entity | undefined => {
  if (!enderman.isValid || enderman.typeId !== "minecraft:enderman" || !enderman.hasTag(ENDERMAN_STORM_ANGER))
    return;
  const id = enderman.getDynamicProperty(ENDERMAN_STORM_OWNER),
    storm = typeof id === "string" ? world.getEntity(id) : undefined;
  if (
    !storm?.isValid ||
    !(isActiveStormBody(storm) || isCatalystState(storm)) ||
    storm.dimension.id !== enderman.dimension.id ||
    Number(storm.getProperty("decayed:death") ?? 0) !== 0 ||
    storm.getComponent("minecraft:is_chested")
  )
    return;
  const health = storm.getComponent("minecraft:health")?.currentValue;
  return typeof health === "number" && Number.isFinite(health) && health > ENDERMAN_STORM_HEALTH_FLOOR
    ? storm
    : undefined;
};
export const damageAngeredStorm = (enderman: Entity, storm: Entity): boolean => {
  if (angeredStormFor(enderman)?.id !== storm.id) return false;
  const health = storm.getComponent("minecraft:health");
  if (!health) return false;
  return storm.applyDamage(Math.min(6, health.currentValue - ENDERMAN_STORM_HEALTH_FLOOR), {
    cause: EntityDamageCause.entityAttack,
    damagingEntity: enderman,
  });
};

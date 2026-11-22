import type { Entity } from "@minecraft/server";
import { isStormRehydrating } from "./stormReloadGuard.js";

export const isStormBodyDragon = (entity: Entity | null | undefined): entity is Entity => {
  try {
    if (
      !entity?.isValid ||
      isStormRehydrating(entity) ||
      entity.typeId !== "minecraft:ender_dragon" ||
      entity.getComponent("minecraft:skin_id")?.value === 10
    )
      return false;
    const family = entity.getComponent("minecraft:type_family");
    return (
      !!family &&
      (family.hasTypeFamily("main_wither_storm") || family.hasTypeFamily("wither_storm_body")) &&
      !family.hasTypeFamily("wither_storm_head")
    );
  } catch {
    return false;
  }
};
const hasSegmentIdentity = (entity: Entity): boolean => {
  const variant = entity.getComponent("minecraft:variant")?.value;
  return variant === 14 || variant === 15 || entity.hasTag("s_l") || entity.hasTag("s_r");
};
export const isStormSegment = (entity: Entity | null | undefined): boolean =>
  isStormBodyDragon(entity) && hasSegmentIdentity(entity);
export const isStormHostDragon = (entity: Entity | null | undefined): entity is Entity =>
  isStormBodyDragon(entity) && !hasSegmentIdentity(entity);
export const isCatalystState = (entity: Entity | null | undefined): boolean =>
  isStormHostDragon(entity) &&
  entity.getComponent("minecraft:skin_id")?.value === 4 &&
  entity.getProperty("decayed:catalyst") === true;
export const isActiveStormBody = (entity: Entity | null | undefined): boolean =>
  isStormBodyDragon(entity) && [1, 3].includes(entity.getComponent("minecraft:skin_id")?.value ?? 0);

export const isWitherStormFamily = (entity: Entity | undefined | null) => {
  try {
    return !!entity?.getComponent("minecraft:type_family")?.hasTypeFamily("wither_storm");
  } catch {
    return true;
  }
};

import { isActiveStormBody } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";

const SEVERED_VARIANTS = new Set([14, 15]);
const DISABLED_CYCLES = new Set(["play_dead", "severed"]);
const DISABLED_PHASES = new Set(["dead_body_center", "severed_left", "severed_right"]);

const valid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("systems/stormHuntEligibility", "return !!entity?.isValid at source line 8", error);
    return false;
  }
};
const componentNumber = (entity: Entity, id: "minecraft:skin_id" | "minecraft:variant"): number => {
  try {
    return Number(entity.getComponent(id)?.value ?? 0);
  } catch (error) {
    reportCaughtError(
      "systems/stormHuntEligibility",
      "return Number(entity.getComponent(id)?.value??0) at source line 9",
      error,
    );
    return 0;
  }
};
const propertyString = (entity: Entity, id: string): string => {
  try {
    const value = entity.getProperty(id as never);
    return typeof value === "string" ? value : "";
  } catch (error) {
    reportCaughtError(
      "systems/stormHuntEligibility",
      'const value=entity.getProperty(id as never);return typeof value==="string"?value:"" at source line 10',
      error,
    );
    return "";
  }
};
const hasFamily = (entity: Entity, family: string): boolean => {
  try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
  } catch (error) {
    reportCaughtError(
      "systems/stormHuntEligibility",
      'return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family) at source line 11',
      error,
    );
    return false;
  }
};
const hasTag = (entity: Entity, tag: string): boolean => {
  try {
    return entity.hasTag(tag);
  } catch (error) {
    reportCaughtError("systems/stormHuntEligibility", "return entity.hasTag(tag) at source line 12", error);
    return false;
  }
};

export const isStormHuntEligible = (entity: Entity | undefined | null): entity is Entity => {
  if (!valid(entity) || !isActiveStormBody(entity)) return false;
  if (hasTag(entity, "s_l") || hasTag(entity, "s_r")) return false;

  const cached = cache.stormDragonDataById?.get(entity.id);
  if (
    cached &&
    (!cached.isMainStorm || cached.isHead || cached.skinId === 2 || SEVERED_VARIANTS.has(cached.variant))
  )
    return false;
  if (!cached && !hasFamily(entity, "main_wither_storm")) return false;

  // Live checks are intentional: cache refreshes less often than hunt movement.
  const skinId = componentNumber(entity, "minecraft:skin_id"),
    variant = componentNumber(entity, "minecraft:variant");
  if (skinId === 2 || SEVERED_VARIANTS.has(variant)) return false;
  if (!hasFamily(entity, "main_wither_storm")) return false;

  const cycle = propertyString(entity, "decayed:storm_cycles");
  if (DISABLED_CYCLES.has(cycle)) return false;
  const phase = propertyString(entity, "decayed:storm_phases");
  if (DISABLED_PHASES.has(phase)) return false;
  return true;
};

import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import type { Entity } from "@minecraft/server";

export const STORM_INTERNAL_FAMILIES = [
  "wither_storm",
  "wither_storm_head",
  "wither_storm_body",
  "main_wither_storm",
  "inanimate",
] as const;
export const STORM_INTERNAL_TYPES = [
  "decayed:cluster",
  "decayed:storm_head",
  "decayed:commanded_wither",
  "decayed:wither_storm",
  "decayed:storm_tentacle_hitbox",
  "decayed:tentacle",
  "minecraft:ender_dragon",
] as const;
export const stormInternalTargetReason = (target: Entity | undefined, storm: Entity): string | undefined => {
  if (!target?.isValid) return;
  if (target.id === storm.id) return "storm_self";
  if ((STORM_INTERNAL_TYPES as readonly string[]).includes(target.typeId)) return "storm_internal_type";
  if (target.getComponent("minecraft:projectile")) return "projectile";
  const family = target.getComponent("minecraft:type_family");
  if (STORM_INTERNAL_FAMILIES.some((f) => family?.hasTypeFamily(f))) return "storm_internal_family";
  for (const key of ["decayed:storm_owner", "decayed:commanded_owner", "decayed:beam_body_owner"])
    if (typeof (countRuntimeOperation("dynamicReads"), target.getDynamicProperty(key)) === "string")
      return "storm_owned_helper";
};

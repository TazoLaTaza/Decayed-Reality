import {world} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";

export const STORM_SKULL_PLAYER_DAMAGE = { multiplier: 0.25, maximum: 6 };
const skull = (entity: Entity | undefined) =>
  !!entity && /^decayed:flaming_wither_skull(?:_\w+)?$/.test(entity.typeId);
world.beforeEvents.entityHurt.subscribe(
  profileCallback("stormSkullDamage/player", (event) => {
    if (
      event.cancel ||
      event.hurtEntity.typeId !== "minecraft:player" ||
      !Number.isFinite(event.damage) ||
      event.damage <= 0
    )
      return;
    try {
      const source = event.damageSource;
      if (skull(source.damagingProjectile) || skull(source.damagingEntity))
        event.damage = Math.min(
          STORM_SKULL_PLAYER_DAMAGE.maximum,
          event.damage * STORM_SKULL_PLAYER_DAMAGE.multiplier,
        );
    } catch (error) {
      reportCaughtError("stormSkullDamage", "reduce attributed player damage", error, { cooldownTicks: 100 });
    }
  }),
  { entityFilter: { type: "minecraft:player" } },
);

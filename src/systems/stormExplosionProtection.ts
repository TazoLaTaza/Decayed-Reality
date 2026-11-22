import {world} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {isStormBodyDragon} from "../core/stormIdentity.js";
import {isDecadenceCorruptionBlock} from "../decadence/palette.js";
import {isStormTerrainException} from "../clusters/sourceEligibility.js";
import {profileCallback,countRuntimeOperation} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
export const isStormExplosionSource = (entity: Entity | undefined): boolean => {
  if (!entity) return false;
  if (
    /^decayed:(?:storm_explosion(?:_mini)?|tentacle_explosion|flaming_wither_skull(?:_\w+)?)$/.test(
      entity.typeId,
    )
  )
    return true;
  if (!entity.isValid) return false;
  if (
    isStormBodyDragon(entity as Entity | undefined) ||
    entity.getComponent("minecraft:type_family")?.hasTypeFamily("wither_storm_head")
  )
    return true;
  const owner = entity.getComponent("minecraft:projectile")?.owner;
  return (
    !!owner &&
    (isStormBodyDragon(owner as Entity | undefined) ||
      !!owner.getComponent("minecraft:type_family")?.hasTypeFamily("wither_storm_head"))
  );
};
world.beforeEvents.explosion.subscribe(
  profileCallback("systems/stormExplosionProtection/explosion", (event) => {
    try {
      if (isStormExplosionSource(event.source))
        event.setImpactedBlocks(
          event.getImpactedBlocks().filter((block) => {
            try {
              if (!event.dimension.isChunkLoaded(block.location)) return false;
              return !isDecadenceCorruptionBlock(block.typeId) || isStormTerrainException(block.typeId);
            } catch {
              countRuntimeOperation("failedOperations");
              return false;
            }
          }),
        );
    } catch (error) {
      event.cancel = true;
      reportCaughtError("systems/stormExplosionProtection", "preserve corrupted terrain", error);
    }
  }),
);

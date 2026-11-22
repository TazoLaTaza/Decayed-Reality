import {world} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {profileCallback} from "../core/RuntimePerformance.js";
import {scheduleNextTick} from "../core/Scheduler.js";
import {reportCaughtError} from "../core/diagnostics.js";
export const removeSkySkull = (entity: Entity): boolean => {
  if (!entity.isValid || !/^minecraft:wither_skull(?:_dangerous)?$/.test(entity.typeId)) return false;
  const owner = entity.getComponent("minecraft:projectile")?.owner;
  if (!owner?.isValid || (owner.typeId !== "misc:dark_sky" && owner.typeId !== "misc:sky")) return false;
  entity.remove();
  return true;
};
world.afterEvents.entitySpawn.subscribe(
  profileCallback("systems/skyProjectileGuard/spawn", ({ entity }) => {
    if (!/^minecraft:wither_skull(?:_dangerous)?$/.test(entity.typeId)) return;
    try {
      if (!removeSkySkull(entity) && !entity.getComponent("minecraft:projectile")?.owner)
        scheduleNextTick("systems/skyProjectileGuard", "critical", () => {
          try {
            removeSkySkull(entity);
          } catch (error) {
            reportCaughtError("systems/skyProjectileGuard", "remove delayed sky skull", error);
          }
        });
    } catch (error) {
      reportCaughtError("systems/skyProjectileGuard", "remove sky skull on spawn", error);
    }
  }),
);

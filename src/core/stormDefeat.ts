import {reportCaughtError} from "./diagnostics.js";
import type {Entity} from "@minecraft/server";
import {isStormHostDragon} from "./stormIdentity.js";
export const STORM_CORRUPTION_ID = "decayed:decadence_storm_id";
export const isPermanentMainStormDeath = (entity: Entity): boolean => {
  if (!isStormHostDragon(entity)) return false;
  try {
    const skin = entity.getComponent("minecraft:skin_id")?.value,
      cycle = entity.getProperty("decayed:storm_cycles");
    return (
      (skin === 1 || skin === 3) &&
      entity.getProperty("decayed:catalyst") !== true &&
      cycle !== "play_dead" &&
      cycle !== "severed" &&
      !!entity.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm")
    );
  } catch (error) {
    reportCaughtError("systems/stormDeathSky", "identify permanently defeated main Storm", error);
    return false;
  }
};

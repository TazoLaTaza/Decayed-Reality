import type {Entity} from "@minecraft/server";
import {isStormHostDragon} from "../core/stormIdentity.js";
export const earlyDestroyerLowFlight = (storm: Entity, tick: number): number => {
  if (
    !isStormHostDragon(storm) ||
    storm.getComponent("minecraft:skin_id")?.value !== 1 ||
    storm.getProperty("decayed:storm_cycles") !== "destroyer" ||
    storm.getProperty("decayed:death") ||
    storm.getComponent("minecraft:is_chested")
  )
    return 0;
  const variant = storm.getComponent("minecraft:variant")?.value ?? 0;
  if (variant < 1 || variant > 4) return 0;
  let seed = 0;
  for (const c of storm.id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  const cycle = (tick + (seed % 1200)) % 1200;
  return cycle < 600 ? Math.sin((Math.PI * cycle) / 600) ** 2 : 0;
};

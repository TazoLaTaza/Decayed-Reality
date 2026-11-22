import type {Entity} from "@minecraft/server";

export const isDevourTentacleForm = (storm: Entity) =>
  storm.getComponent("minecraft:skin_id")?.value === 3 &&
  (storm.getComponent("minecraft:variant")?.value ?? 0) >= 16 &&
  (storm.getComponent("minecraft:variant")?.value ?? 0) <= 22 &&
  storm.getProperty("decayed:storm_phases") === "phase_devour" &&
  storm.getProperty("decayed:storm_cycles") === "devour";
export const severedTentacleLane = (storm: Entity) => {
  if (!storm.isValid) return undefined;
  const variant = storm.getComponent("minecraft:variant")?.value,
    lane = variant === 14 ? "left" : variant === 15 ? "right" : undefined;
  return lane &&
    storm.getComponent("minecraft:skin_id")?.value === 3 &&
    storm.getProperty("decayed:storm_phases") === "severed_" + lane &&
    storm.getProperty("decayed:storm_cycles") === "severed"
    ? lane
    : undefined;
};
export const usesGiantTentacleFrame = (storm: Entity) =>
  isDevourTentacleForm(storm) ||
  !!severedTentacleLane(storm) ||
  (storm.getComponent("minecraft:skin_id")?.value === 1 &&
    (storm.getComponent("minecraft:variant")?.value ?? 0) >= 7 &&
    (storm.getComponent("minecraft:variant")?.value ?? 0) <= 12);

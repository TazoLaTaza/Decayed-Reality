import type {Entity} from "@minecraft/server";
import {isStormHostDragon} from "../core/stormIdentity.js";

const axis = (storm: Entity, id: string): number => {
  const value = storm.getProperty(id);
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
};
export const proceduralAttachmentGrowth = (storm: Entity): { clearance: number; forward: number } => {
  if (!isStormHostDragon(storm) || storm.getProperty("decayed:proc_active") !== true)
    return { clearance: 0, forward: 0 };
  return {
    clearance: Math.min(192, axis(storm, "decayed:proc_scale_y") * 0.002),
    forward: Math.min(4, axis(storm, "decayed:proc_scale_z") * 0.0001),
  };
};

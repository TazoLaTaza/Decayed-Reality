import { isCatalystState,isStormBodyDragon } from "../core/stormIdentity.js";
import type { Entity } from "@minecraft/server";
import { sbGet } from "../core/world.js";
export const stormState = (entity: Entity): string => {
  if (isCatalystState(entity)) {
    const mark = entity.getComponent("minecraft:mark_variant")?.value ?? 0;
    const stage =
      mark >= 101 && mark <= 104 ? "1.0" : mark >= 0 && mark <= 39 ? (mark / 10).toFixed(1) : "transition";
    return "Commanded Wither | Stage " + stage;
  }
  if (!isStormBodyDragon(entity)) return "Not a storm body";
  const cycle = String(entity.getProperty("decayed:storm_cycles") ?? "unknown");
  const phase = String(entity.getProperty("decayed:storm_phases") ?? "unknown");
  const variant = entity.getComponent("minecraft:variant")?.value ?? 0;
  if (cycle === "play_dead") return "Play Dead | " + phase.replace(/_/g, " ");
  if (cycle === "severed") return "Severed | " + phase.replace(/_/g, " ");
  if (cycle === "devour")
    return "Devour | Stage " + (variant >= 16 && variant <= 22 ? variant - 15 : "unknown");
  const numeric =
    variant >= 1 && variant <= 6
      ? (4 + (variant - 1) / 10).toFixed(1)
      : variant >= 7 && variant <= 12
        ? (5 + (variant - 7) / 10).toFixed(1)
        : phase.replace(/_/g, " ");
  return cycle.replace(/_/g, " ") + " | Phase " + numeric;
};
export const stormDetails = (entity: Entity): string => {
  const yaw = ((entity.getRotation().y % 360) + 360) % 360,
    direction = ["South", "West", "North", "East"][Math.round(yaw / 90) % 4];
  return "Growth points: " + sbGet(entity, "ws_pts") + " | Heading: " + direction;
};

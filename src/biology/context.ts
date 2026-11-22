import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { activeCycle,distanceSquared } from "./rules.js";
export const nearbyStorm = (entity: Entity, radius: number, devour = false): Entity | undefined =>
  (cache.mainStormDragons ?? [])
    .slice(0, 16)
    .find(
      (storm) =>
        storm.isValid &&
        storm.dimension.id === entity.dimension.id &&
        activeCycle(String(storm.getProperty("decayed:storm_cycles"))) &&
        (!devour || storm.getProperty("decayed:storm_cycles") === "devour") &&
        (storm.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
        distanceSquared(entity.location, storm.location) <= radius * radius,
    );

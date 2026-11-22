import {world} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {isStormSegment} from "../core/stormIdentity.js";
import {validEntity,isActiveMainStorm,getComponentValue} from "./clusterUtils.js";
export const clusterVortexOwner = (body: Entity): Entity | undefined => {
  if (!validEntity(body)) return;
  if (!isStormSegment(body)) return body;
  const id = body.getDynamicProperty("decayed:revive_owner"),
    parent = typeof id === "string" ? world.getEntity(id) : undefined;
  return validEntity(parent) &&
    isActiveMainStorm(parent) &&
    getComponentValue(parent, "minecraft:skin_id") === 3 &&
    parent.getProperty("decayed:storm_phases") === "phase_devour" &&
    Number(parent.getProperty("decayed:death") ?? 0) === 0 &&
    !parent.getComponent("minecraft:is_chested") &&
    parent.dimension.id === body.dimension.id
    ? parent
    : undefined;
};

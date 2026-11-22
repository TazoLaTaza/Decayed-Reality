import { isDecadenceCorruptionBlock } from "../decadence/palette.js";
import type {Entity} from "@minecraft/server";

export const isStormAbsorptionProtectedBlock = (typeId: string): boolean =>
  typeId === "decayed:super_beacon" ||
  typeId === "decayed:storm_catalyst_collision" ||
  /^minecraft:light_block(?:_\d+)?$/.test(typeId);
export const isStormAbsorptionProtectedEntity = (entity: Entity): boolean =>
  isStormAbsorptionProtectedBlock(entity.typeId) ||
  entity.typeId === "decayed:procedural_shell" ||
  entity.typeId === "decayed:super_beacon_inventory" ||
  (entity.typeId === "decayed:cluster" && entity.hasTag("decayed:rumble_debris")) ||
  (entity.typeId === "decayed:falling_block" &&
    typeof entity.getDynamicProperty("decayed:cave_payload") === "string") ||
  (entity.typeId === "minecraft:item" &&
    isStormAbsorptionProtectedBlock(entity.getComponent("minecraft:item")?.itemStack.typeId ?? ""));
export const isStormTerrainException = (typeId: string): boolean =>
  typeId === "decayed:withering_grass_block";
export const isClusterSourceBlockType = (typeId: string): boolean =>
  !isStormAbsorptionProtectedBlock(typeId) &&
  (!isDecadenceCorruptionBlock(typeId) || isStormTerrainException(typeId));

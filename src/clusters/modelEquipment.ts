import {EquipmentSlot} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {reportCaughtError} from "../core/diagnostics.js";

export const clearModelHand = (entity: Entity): void => {
  try {
    if (entity.getComponent("minecraft:equippable")?.setEquipment(EquipmentSlot.Mainhand)) return;
  } catch (error) {
    reportCaughtError("clusters/modelEquipment", "clear model hand", error);
  }
  try {
    entity.runCommand("replaceitem entity @s slot.weapon.mainhand 0 minecraft:air");
  } catch (error) {
    reportCaughtError("clusters/modelEquipment", "clear model hand fallback", error);
  }
};

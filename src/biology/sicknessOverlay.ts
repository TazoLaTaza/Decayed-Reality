import {system} from "@minecraft/server";
import type {Entity,Player} from "@minecraft/server";
import {playSicknessReaction,resetSicknessReaction} from "./sicknessReactions.js";
import {clearScreenRadiation,recordScreenRadiation,updateSicknessScreen} from "./sicknessScreen.js";

const radiationUntil = new WeakMap<Entity, number>(),
  variants = new WeakMap<Player, number>();
export const recordSicknessRadiation = (entity: Entity, holdTicks: number, strength = 1): void => {
  radiationUntil.set(entity, system.currentTick + Math.max(40, holdTicks));
  if (entity.typeId === "minecraft:player") recordScreenRadiation(entity as Player, strength, holdTicks);
};
export const resetSicknessOverlay = (player: Player, preserveForced = false): void => {
  radiationUntil.delete(player);
  variants.delete(player);
  updateSicknessScreen(player, 0, 0);
  clearScreenRadiation(player);
  resetSicknessReaction(player, preserveForced);
};
export const updateSicknessOverlay = (
  player: Player,
  stage: number,
  nearStorm: boolean,
  progress = 0,
): void => {
  const active =
    player.isValid &&
    ["Survival", "Adventure"].includes(player.getGameMode()) &&
    (player.getComponent("minecraft:health")?.currentValue ?? 0) > 0;
  const variant = !active
    ? 0
    : nearStorm && stage >= 5
      ? 3
      : nearStorm && stage >= 3
        ? 2
        : stage > 0 || (radiationUntil.get(player) ?? 0) > system.currentTick
          ? 1
          : 0;
  updateSicknessScreen(player, active ? stage : 0, progress);
  if (variant) {
    if (!variants.has(player)) playSicknessReaction(player, 1, false, stage, false);
    variants.set(player, variant);
  } else {
    if (variants.has(player)) resetSicknessReaction(player, true);
    variants.delete(player);
  }
};
export const withSicknessOverlay = (player: Player, text: string): string => {
  const variant = variants.get(player);
  return text + (variant ? "!so." + variant : "");
};

import {system} from "@minecraft/server";
import type {Player} from "@minecraft/server";
import {Config} from "../customComponents/config.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {configBookOpen,standaloneTentacleVictims} from "../core/HudPriority.js";
import {stormTentacleVictims} from "../systems/stormTentacleReservations.js";
import {shiftSicknessInventory} from "./sicknessInventory.js";
import {shedSicknessVein} from "../decadence/microColonies.js";
import {playSicknessReaction,resetSicknessReaction,tickSicknessReaction} from "./sicknessReactions.js";
const episodes = new WeakMap<Player, { stage: number; next: number }>();
const interval = (key: string, fallback: number) => {
  const value = Config.get(key, fallback);
  return typeof value === "number" && Number.isInteger(value) && value >= 40 && value <= 12000
    ? value
    : fallback;
};
export const sicknessEpisodeDelay = (stage: number): number => {
  let min = interval("sickness.episode_min_ticks", 120),
    max = interval("sickness.episode_max_ticks", 2400);
  if (max < min) {
    min = 120;
    max = 2400;
  }
  const band = (max - min) / 5;
  return Math.round(min + band * (5 - Math.max(1, Math.min(5, stage)) + Math.random()));
};
export const resetSicknessEpisodes = (player: Player, preserveForced = false) => {
  episodes.delete(player);
  resetSicknessReaction(player, preserveForced);
};
export const tickSicknessEpisode = (player: Player, stage: number): boolean => {
  if (
    !player.isValid ||
    !["Survival", "Adventure"].includes(player.getGameMode()) ||
    (player.getComponent("minecraft:health")?.currentValue ?? 0) <= 0
  ) {
    resetSicknessEpisodes(
      player,
      player.isValid && (player.getComponent("minecraft:health")?.currentValue ?? 0) > 0,
    );
    return false;
  }
  tickSicknessReaction(player);
  if (stage < 1) {
    resetSicknessEpisodes(player, true);
    return false;
  }
  let episode = episodes.get(player);
  if (!episode) {
    episodes.set(player, { stage, next: system.currentTick + sicknessEpisodeDelay(stage) });
    return false;
  }
  if (episode.stage !== stage) {
    episode.next = Math.min(episode.next, system.currentTick + sicknessEpisodeDelay(stage));
    episode.stage = stage;
  }
  if (system.currentTick < episode.next) return false;
  episode.next = system.currentTick + sicknessEpisodeDelay(stage);
  try {
    shiftSicknessInventory(player, stage);
  } catch (error) {
    reportCaughtError("biology/sickness", "shift inventory episode", error);
    return false;
  }
  playSicknessReaction(player, stage >= 5 ? 3 : stage >= 3 ? 2 : 1, false, stage);
  try {
    shedSicknessVein(player);
  } catch (error) {
    reportCaughtError("biology/sickness", "shed infection seed", error, { cooldownTicks: 100 });
  }
  return true;
};

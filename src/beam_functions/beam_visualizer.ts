import type { Player } from "@minecraft/server";
import { setStormSystemDebug, tickStormSystemDebug } from "../storm_head/debug.js";

export const setBeamVisualizer = (player: Player, value: boolean): boolean =>
  setStormSystemDebug(player, value);
export const startBeamVisualizer = (): void => tickStormSystemDebug();

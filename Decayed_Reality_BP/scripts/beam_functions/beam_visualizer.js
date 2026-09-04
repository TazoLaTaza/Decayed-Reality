import { setStormSystemDebug, tickStormSystemDebug } from "../storm_head/debug.js";
export const setBeamVisualizer = (player, value) => setStormSystemDebug(player, value);
export const startBeamVisualizer = () => tickStormSystemDebug();

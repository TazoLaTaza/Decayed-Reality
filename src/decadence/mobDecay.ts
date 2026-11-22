import type {Dimension,Vector3} from "@minecraft/server";
import type {MobTerrainCue} from "../content/tainted.js";
type Handler = (
  dimension: Dimension,
  position: Vector3,
  radius: number,
  cue: MobTerrainCue,
) => boolean | undefined;
let handler: Handler | undefined;
export const registerOwnedMobDecay = (value: Handler): void => {
  handler = value;
};
export const routeOwnedMobDecay = (
  dimension: Dimension,
  position: Vector3,
  radius: number,
  cue: MobTerrainCue,
): boolean | undefined => handler?.(dimension, position, radius, cue);

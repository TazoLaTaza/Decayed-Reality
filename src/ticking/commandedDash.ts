import type { Entity,Vector3 } from "@minecraft/server";
import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
export type CommandedDash = {
  w: Entity;
  st: number;
  dur: number;
  type: string;
  direction: Vector3;
  lastTick: number;
};
export const commandedDashes = new Map<string, CommandedDash>();
onStormReloadCleanup((ids) => {
  for (const id of ids) commandedDashes.delete(id);
});

import {world} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {gameplayTick} from "../core/GameplayClock.js";
export const STORM_HEAD_PROGRESS_AT = "decayed:storm_head_progress_at",
  STORM_HEAD_PROGRESS_CLOCK = "decayed:storm_head_progress_clock";
export const setStormHeadProgressionDeadline = (body: Entity, due: number): void => {
  body.setDynamicProperty(STORM_HEAD_PROGRESS_AT, due);
  body.setDynamicProperty(STORM_HEAD_PROGRESS_CLOCK, "gameplay_v1");
};
export const migrateStormHeadProgression = (body: Entity): void => {
  const due = body.getDynamicProperty(STORM_HEAD_PROGRESS_AT);
  if (typeof due !== "number" || body.getDynamicProperty(STORM_HEAD_PROGRESS_CLOCK) === "gameplay_v1") return;
  setStormHeadProgressionDeadline(body, gameplayTick() + Math.max(0, due - world.getAbsoluteTime()));
  const raw = body.getDynamicProperty("decayed:revive_layout");
  if (typeof raw === "string") {
    const layout = JSON.parse(raw);
    if (typeof layout.progressAt === "number" && layout.progressClock !== "gameplay_v1") {
      layout.progressAt = gameplayTick() + Math.max(0, layout.progressAt - world.getAbsoluteTime());
      layout.progressClock = "gameplay_v1";
      body.setDynamicProperty("decayed:revive_layout", JSON.stringify(layout));
    }
  }
};
export const beginStormHeadProgression = (body: Entity): void =>
  setStormHeadProgressionDeadline(body, gameplayTick() + 800);
export const stormHeadProgressionRemaining = (body: Entity): number => {
  migrateStormHeadProgression(body);
  const due = body.getDynamicProperty(STORM_HEAD_PROGRESS_AT);
  return typeof due === "number" ? Math.max(0, due - gameplayTick()) : 0;
};

import {system,world} from "@minecraft/server";
import {countRuntimeOperation} from "./RuntimePerformance.js";
import {reportCaughtError} from "./diagnostics.js";
import {scheduleInterval,scheduleNextTick} from "./Scheduler.js";
const STORE = "decayed:gameplay_clock_v1";
let initialized = false,
  tick = 0,
  lastNativeTick = 0,
  savedTick = 0,
  nextCheckpoint = 0,
  paused = false;
export const gameplayTick = (): number => {
  const nativeTick = system.currentTick;
  if (!initialized) {
    countRuntimeOperation("dynamicReads");
    const saved = world.getDynamicProperty(STORE),
      seed = saved === undefined ? world.getAbsoluteTime() : saved;
    if (typeof seed !== "number" || !Number.isSafeInteger(seed) || seed < 0)
      throw new Error("Invalid persisted gameplay clock; saved value retained.");
    tick = savedTick = seed;
    lastNativeTick = nativeTick;
    initialized = true;
  }
  if (!paused) tick += Math.max(0, nativeTick - lastNativeTick);
  lastNativeTick = nativeTick;
  return tick;
};
export const gameplayClockPaused = (): boolean => paused;
export const gameplayClockDiagnostics = () => ({
  tick,
  savedTick,
  unsavedTicks: tick - savedTick,
  saveFailed: paused,
});
const checkpoint = (): void => {
  const nativeTick = system.currentTick;
  if (nativeTick < nextCheckpoint) return;
  try {
    const current = gameplayTick();
    countRuntimeOperation("dynamicWrites");
    world.setDynamicProperty(STORE, current);
    savedTick = current;
    paused = false;
    nextCheckpoint = nativeTick + 100;
  } catch (error) {
    paused = true;
    nextCheckpoint = nativeTick + 20;
    reportCaughtError("core/gameplay-clock", "checkpoint gameplay time", error, {
      level: "error",
      cooldownTicks: 100,
      details: gameplayClockDiagnostics(),
    });
  }
};
scheduleNextTick("core/gameplay-clock/load", "background", checkpoint);
scheduleInterval("core/gameplay-clock/persist", "background", checkpoint, 20);
world.afterEvents.playerLeave.subscribe(() => {
  nextCheckpoint = 0;
  checkpoint();
});

import { CLUSTER_WATCHDOG_LIMITS_ENABLED } from "../core/Scheduler.js";

export const CONSTRUCTION_SLICE_MS = 10,
  CONSTRUCTION_SLICE_OPERATIONS = 32;
export const runConstructionSlice = (
  step: () => boolean,
  pressure = 0,
  now: () => number = () => Date.now(),
): number => {
  if (CLUSTER_WATCHDOG_LIMITS_ENABLED && pressure >= 2) return 0;
  const deadline = CLUSTER_WATCHDOG_LIMITS_ENABLED ? now() + CONSTRUCTION_SLICE_MS : Infinity,
    limit = CLUSTER_WATCHDOG_LIMITS_ENABLED ? CONSTRUCTION_SLICE_OPERATIONS : Number.MAX_SAFE_INTEGER;
  let operations = 0;
  while (operations < limit && now() < deadline) {
    if (!step()) break;
    operations++;
  }
  return operations;
};

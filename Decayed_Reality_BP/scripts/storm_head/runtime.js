import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import { tickBeamAvailability } from "./availability.js";
import { getBeamLockCount, getClusterBeamLockCount, tickBeamController } from "./beamController.js";
import { tickBeamClusters } from "./beamClusters.js";
import { DEBUG_CFG } from "./config.js";
import { tickStormSystemDebug } from "./debug.js";
import { tickHeadController } from "./headController.js";
import { metrics, pruneRuntimeState } from "./state.js";
import { collectBeamSources, currentHeads } from "./source.js";
let started = false;
const run = (name, fn) => { try {
    fn();
}
catch (error) {
    reportCaughtError("storm_head/runtime", "fn() at source line 14", error);
    metrics.lastError = `${name}: ${String(error?.message ?? error)}`;
} };
const tick = () => {
    const now = system.currentTick;
    metrics.lastTick = now;
    metrics.tickCount++;
    run("availability", tickBeamAvailability);
    run("heads", tickHeadController);
    run("beam", tickBeamController);
    run("groundClusters", tickBeamClusters);
    if (now % DEBUG_CFG.tickInterval === 0)
        run("debug", tickStormSystemDebug);
    if (now % 40 === 0)
        run("cleanup", () => pruneRuntimeState(now));
    metrics.headCount = currentHeads().length;
    metrics.sourceCount = collectBeamSources().length;
    metrics.lockCount = getBeamLockCount();
    metrics.clusterLockCount = getClusterBeamLockCount();
};
export const resetStormHeadRuntimeError = () => { metrics.lastError = undefined; };
export const startStormHeadRuntime = () => {
    if (started)
        return;
    started = true;
    metrics.startedTick = system.currentTick;
    scheduleInterval("storm_head/runtime", "visual", tick, 1);
};

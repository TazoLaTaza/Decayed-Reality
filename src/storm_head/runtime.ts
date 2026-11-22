import { tickHeadTerrain } from "./terrain.js";
import { startCommandedHeadSystem,tickCommandedHeads } from "./commandedHeads.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { registerScheduledTask } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import { tickBeamAvailability } from "./availability.js";
import { getBeamLockCount, getClusterBeamLockCount, tickBeamAcquisition, tickBeamEntityLocks, tickClusterBeamLocks } from "./beamController.js";
import { tickBeamClusters, tickBeamVisualContacts, tickBeamVisualContinuity } from "./beamClusters.js";
import { BEAM_VISUAL_CFG, DEBUG_CFG, GROUND_BEAM_CFG, OUTAGE_CFG } from "./config.js";
import { tickStormSystemDebug } from "./debug.js";
import { tickHeadController } from "./headController.js";
import { metrics, pruneRuntimeState } from "./state.js";
import { collectBeamSources } from "./source.js";
import { STRUCTURE_SCAN_INTERVAL, tickHeadStructureTargets } from "./structureTargets.js";
import { startStormTiltControls } from "./orientation.js";

let started = false;

const run = (name: string, fn: () => void): void => {
  try {
    fn();
  } catch (error) {
    reportCaughtError("storm_head/runtime", "fn() at source line 14", error);
    metrics.lastError = `${name}: ${String((error as { message?: unknown })?.message ?? error)}`;
  }
};

const stage = (
  id: string,
  lane: "critical" | "gameplay" | "cluster" | "visual" | "background",
  priority: number,
  interval: number,
  offset: number,
  fn: () => void,
  budgetExempt = false,
): void => {
  registerScheduledTask({
    id: `storm-head:${id}`,
    scope: `storm_head/${id}`,
    lane,
    priority,
    interval,
    offset,
    budgetExempt,
    run: () => run(id, fn),
  });
};

export const resetStormHeadRuntimeError = (): void => {
  metrics.lastError = undefined;
};
export const startStormHeadRuntime = (): void => {
  if (started) return;
  started = true;
  startCommandedHeadSystem();
  startStormTiltControls();
  metrics.startedTick = system.currentTick;
  // Movement runs before head transforms. Expensive beam acquisition is isolated so it
  // cannot starve the Storm's pursuit or the heads' stable physical seats.
  stage("heads", "critical", 80, 1, 1, () => {
    metrics.lastTick = system.currentTick;
    metrics.tickCount++;
    metrics.headCount = tickHeadController();
  });
  // Beam availability must run before lock work because skin-10 heads default to
  // has_beam=false in the entity definition. It is small gameplay work, not optional
  // background work, and therefore cannot be starved while the scheduler is pressured.
  stage("reconcile", "gameplay", 100, 10, 0, tickCommandedHeads);
  stage("availability", "gameplay", 95, OUTAGE_CFG.tickInterval, 2, tickBeamAvailability);
  stage("beam-locks", "gameplay", 90, 1, 1, () => {
    tickBeamEntityLocks();
    metrics.lockCount = getBeamLockCount();
    metrics.clusterLockCount = getClusterBeamLockCount();
  });
  stage("cluster-beam-locks", "cluster", 90, 1, 1, tickClusterBeamLocks);
  stage("beam-contact", "visual", 60, BEAM_VISUAL_CFG.contactRefreshInterval, 1, () =>
    tickBeamVisualContacts(1),
  );
  stage("beam-length", "visual", 55, BEAM_VISUAL_CFG.interval, 1, tickBeamVisualContinuity, true);
  stage("beam-acquire", "gameplay", 30, 2, 2, () => tickBeamAcquisition(1));
  stage("ground-clusters", "cluster", 85, GROUND_BEAM_CFG.interval, 1, tickBeamClusters);
  stage("terrain-shots", "gameplay", 25, 20, 11, tickHeadTerrain);
  stage("structure-targets", "background", 35, STRUCTURE_SCAN_INTERVAL, 3, tickHeadStructureTargets);
  stage("debug", "visual", 20, DEBUG_CFG.tickInterval, 3, tickStormSystemDebug);
  stage("metrics", "background", 15, 10, 7, () => {
    metrics.sourceCount = collectBeamSources().length;
  });
  stage("cleanup", "background", 10, 40, 17, () => pruneRuntimeState(system.currentTick));
};

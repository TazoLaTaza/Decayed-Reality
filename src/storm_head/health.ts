import { profileCallback } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { system } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getSchedulerHealth } from "../core/Scheduler.js";
import { getBeamLockCount, getClusterBeamLockCount } from "./beamController.js";
import { getBeamClusterWorkload } from "./beamClusters.js";
import { metrics } from "./state.js";
import { collectBeamSources, currentHeads, currentStormBodies } from "./source.js";

export type StormSystemHealth = {
  status: "ok" | "degraded";
  system: "decayed:storm_head_beam";
  version: "2.5";
  route: "/" | "/health";
  tick: number;
  startedTick: number;
  ticks: number;
  storms: number;
  heads: number;
  beamSources: number;
  locks: number;
  clusterLocks: number;
  cachedClusters: number;
  clusterJobs: number;
  pendingClusterCaptures: number;
  beamAttempts: number;
  beamSucceeded: number;
  beamRejects: Record<string, number>;
  beamLastSuccessTick: number;
  beamSweepSources: number;
  beamRecentContacts: number;
  schedulerPressure: number;
  schedulerTickMs: number;
  lastError?: string;
};

export const getStormSystemHealth = (route: "/" | "/health" = "/health"): StormSystemHealth => {
  const workload = getBeamClusterWorkload(),
    scheduler = getSchedulerHealth();
  return {
    status: metrics.lastError ? "degraded" : "ok",
    system: "decayed:storm_head_beam",
    version: "2.5",
    route,
    tick: system.currentTick,
    startedTick: metrics.startedTick,
    ticks: metrics.tickCount,
    storms: currentStormBodies().length,
    heads: currentHeads().length,
    beamSources: collectBeamSources().length,
    locks: getBeamLockCount(),
    clusterLocks: getClusterBeamLockCount(),
    cachedClusters: cache.clusterEntities?.length ?? 0,
    clusterJobs: workload.jobs,
    pendingClusterCaptures: workload.pendingCaptures,
    beamAttempts: workload.attempts,
    beamSucceeded: workload.succeeded,
    beamRejects: workload.rejected,
    beamLastSuccessTick: workload.lastSuccessTick,
    beamSweepSources: workload.sweepSources,
    beamRecentContacts: workload.recentContacts,
    schedulerPressure: scheduler.pressure,
    schedulerTickMs: scheduler.lastTickDurationMs,
    lastError: metrics.lastError,
  };
};

export const getStormSystemRoute = (path: string): StormSystemHealth | undefined =>
  path === "/" ? getStormSystemHealth("/") : path === "/health" ? getStormSystemHealth("/health") : undefined;

export const formatStormSystemHealth = (health = getStormSystemHealth()): string => {
  const rejects =
    Object.entries(health.beamRejects)
      .filter(([, value]) => value > 0)
      .map(([key, value]) => `${key}:${value}`)
      .join(",") || "none";
  return `§7[StormSystem] ${health.status} v${health.version} tick=${health.tick} storms=${health.storms} heads=${health.heads} sources=${health.beamSources} locks=${health.locks} clusters=${health.clusterLocks} jobs=${health.clusterJobs}/${health.pendingClusterCaptures} beam=${health.beamSucceeded}/${health.beamAttempts} rejects=${rejects} last=${health.beamLastSuccessTick} sweep=${health.beamSweepSources}/${health.beamRecentContacts} scheduler=${health.schedulerTickMs.toFixed(2)}ms p${health.schedulerPressure}${health.lastError ? ` error=${health.lastError}` : ""}`;
};

const reply = (source: unknown, text: string): void => {
  const entity = source as
    | { sendMessage?: (message: string) => void; runCommand?: (command: string) => unknown }
    | undefined;
  try {
    if (typeof entity?.sendMessage === "function") {
      entity.sendMessage(text);
      return;
    }
  } catch (error) {
    reportCaughtError(
      "storm_head/health",
      'if(typeof entity?.sendMessage==="function"){entity.sendMessage(text);return} at source line 48',
      error,
    );
  }
  try {
    entity?.runCommand?.(`tellraw @s {"rawtext":[{"text":${JSON.stringify(text)}}]}`);
  } catch (error) {
    reportCaughtError(
      "storm_head/health",
      'entity?.runCommand?.(`tellraw @s {"rawtext":[{"text":${JSON.stringify(text)}}]}`) at source line 49',
      error,
    );
  }
};

try {
  system.afterEvents.scriptEventReceive.subscribe(
    profileCallback("storm_head/health/event:ScriptEventCommandMessageAfterEventSignal", (event) => {
      if (event.id !== "decayed:storm_system" && event.id !== "decayed:storm_system_health") return;
      const message = String(event.message ?? "health")
          .trim()
          .toLowerCase(),
        path = message === "root" || message === "/" ? "/" : "/health",
        health = getStormSystemRoute(path);
      if (health) reply(event.sourceEntity, formatStormSystemHealth(health));
    }),
  );
} catch (error) {
  reportCaughtError(
    "storm_head/health",
    'system.afterEvents.scriptEventReceive.subscribe(event=>{ if(event.id!=="decayed:storm_system"&&event.id!=="decayed:storm_system_health")retu at source line 56',
    error,
  );
}

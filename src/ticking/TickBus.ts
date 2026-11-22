import { system } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { CLUSTER_WATCHDOG_LIMITS_ENABLED, getSchedulerDiagnostics, getSchedulerHealth, registerScheduledTask, startScheduler, stopScheduler } from "../core/Scheduler.js";
import type { ScheduledInterval, SchedulerContext, SchedulerLane, SchedulerTaskDiagnostics } from "../core/Scheduler.js";
import { logDiagnostic, reportCaughtError, setDiagnosticLevel } from "../core/diagnostics.js";
import { getRuntimeProfileReport, profileCallback, startRuntimeProfile, stopRuntimeProfile,setRuntimeLive } from "../core/RuntimePerformance.js";

export type RuntimeLogLevel = "debug" | "info" | "warn" | "error";
export type StormTriggerKind =
  | "procedural_weather"
  | "procedural_destruction"
  | "procedural_difficulty"
  | "procedural_reset";
export type TickInterval = ScheduledInterval;
export type TickContext = SchedulerContext;

export interface StormTriggerEvent {
  storm: Entity;
  kind: StormTriggerKind;
  level: number;
  intensity: number;
  active: boolean;
  tick: number;
}
export interface TickTaskOptions {
  id: string;
  interval: TickInterval;
  offset?: number;
  enabled?: () => boolean;
  run: (context: TickContext) => void | Promise<void>;
  lane?: SchedulerLane;
  priority?: number;
  scope?: string;
}
export type TickTaskDiagnostics = SchedulerTaskDiagnostics;

type StormTriggerHandler = (event: StormTriggerEvent) => void;

const stormHandlers = new Set<StormTriggerHandler>();
let debugEventsStarted = false;
let logRefreshTick = -1;
let logEnabled = false;
let logLevel: RuntimeLogLevel = "warn";

const levels: Record<RuntimeLogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

const refreshLogging = (): void => {
  if (system.currentTick < logRefreshTick) return;
  logRefreshTick = system.currentTick + 40;
  logEnabled = Config.get<boolean>("runtime.debug.enabled", false) === true;
  const raw = String(Config.get("runtime.debug.level", "warn") ?? "warn").toLowerCase() as RuntimeLogLevel;
  logLevel = raw in levels ? raw : "warn";
  setDiagnosticLevel(logEnabled ? logLevel : "warn");
};

export const runtimeLog = (
  scope: string,
  level: RuntimeLogLevel,
  message: string,
  data?: Record<string, unknown>,
): void => {
  refreshLogging();
  if (!logEnabled && level !== "error") return;
  if (levels[level] < levels[logLevel]) return;
  logDiagnostic(scope, level, message, data);
};

export const registerTickTask = (options: TickTaskOptions): (() => void) =>
  registerScheduledTask({
    ...options,
    scope: options.scope ?? "TickBus",
    lane: options.lane ?? "gameplay",
    priority: options.priority ?? 50,
  });

export const onTick = registerTickTask;
export const onStormTrigger = (handler: StormTriggerHandler): (() => void) => {
  stormHandlers.add(handler);
  return () => stormHandlers.delete(handler);
};

export const emitStormTrigger = (event: Omit<StormTriggerEvent, "tick">): void => {
  const payload: StormTriggerEvent = { ...event, tick: system.currentTick };
  for (const handler of [...stormHandlers]) {
    try {
      handler(payload);
    } catch (error) {
      reportCaughtError("TickBus", "storm trigger handler", error, {
        level: "error",
        details: { kind: event.kind },
      });
    }
  }
};

const startDebugEvents = (): void => {
  if (debugEventsStarted) return;
  debugEventsStarted = true;
  system.afterEvents.scriptEventReceive.subscribe(
    profileCallback("TickBus/runtime_debug", (event) => {
      if (event.id !== "decayed:runtime_debug" && event.id !== "decayed:runtime_profile") return;
      const source = event.sourceEntity as unknown as { sendMessage?: (message: string) => void } | undefined;
      if (event.id === "decayed:runtime_debug" && !source?.sendMessage) return;
      const reply = (message: string): void => {
        if (source?.sendMessage) source.sendMessage(message);
        else console.info(`[DecayedReality:RuntimeProfileCommand] ${message}`);
      };
      try {
        if (event.id === "decayed:runtime_profile") {
          if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return;
          const [action, ...words] = event.message.trim().split(/\s+/);
          if (action === "live") {
            startRuntimeProfile(words.join(" ") || "live");
            setRuntimeLive(true);
            reply(
              "Runtime live diagnostics enabled: one record per 20 measured ticks. Native profiler still required.",
            );
            return;
          }
          if (action === "start") {
            startRuntimeProfile(words.join(" ") || "capture");
            reply(
              "§bRuntime capture starts next tick. Native profiler still required for full CPU coverage.",
            );
            return;
          }
          if (!["stop", "read", "export"].includes(action)) {
            reply("§7runtime_profile: start [label], live [label], stop, read [scope prefix], export");
            return;
          }
          const report = action === "read" ? getRuntimeProfileReport() : stopRuntimeProfile(),
            total = report.coveredSynchronous;
          reply(
            `§bCovered synchronous ticks=${total.samples} retained=${total.retainedSamples} p50=${total.p50Ms.toFixed(2)} p95=${total.p95Ms.toFixed(2)} p99=${total.p99Ms.toFixed(2)} max=${total.maxMs.toFixed(2)} ms | ${report.clock}`,
          );
          reply(
            `§7Capture=${report.label} active=${report.enabled} scopes=${report.systems.length} dropped=${report.droppedScopes} componentGaps=${report.unwrappedComponentCallbacks} | drift p95=${report.tickDrift.p95Ms.toFixed(2)}ms. Async continuations excluded.`,
          );
          const prefix = action === "read" ? words.join(" ") : "",
            selected = report.systems.filter((item) => item.scope.startsWith(prefix));
          if (prefix && !selected.length) reply(`§7No captured scopes match ${prefix}.`);
          for (const item of selected
            .sort((a, b) => b.perTick.p95Ms - a.perTick.p95Ms)
            .slice(0, prefix ? 12 : 6)) {
            reply(
              `§7${item.scope} calls=${item.execution.samples} tick p95=${item.perTick.p95Ms.toFixed(2)}ms self total=${item.self.totalMs.toFixed(2)}ms errors=${item.errors} async=${item.asyncCallbacks}`,
            );
            if (prefix)
              reply(`§7attempts=${JSON.stringify(item.counters)} latest=${JSON.stringify(item.gauges)}`);
          }
          if (action === "export") {
            const { systems, ...header } = report;
            console.info(`[DecayedReality:RuntimeProfile] ${JSON.stringify(header)}`);
            for (const item of systems)
              console.info(`[DecayedReality:RuntimeProfileSystem] ${JSON.stringify(item)}`);
          }
          return;
        }
        const diagnostics = getSchedulerDiagnostics(),
          health = getSchedulerHealth();
        reply(
          `§bRuntime tasks: ${diagnostics.length} | pressure=${health.pressure} | tick=${health.lastTickDurationMs.toFixed(2)}ms | deferred=${health.deferredLastTick} | quarantined=${health.quarantinedTasks}`,
        );
        reply(
          `§7Budgets: critical=${health.laneDurationMs.critical.toFixed(2)} gameplay=${health.laneDurationMs.gameplay.toFixed(2)} cluster=${health.laneDurationMs.cluster.toFixed(2)} small=${health.laneDurationMs.clusterSmall.toFixed(2)} visual=${health.laneDurationMs.visual.toFixed(2)} background=${health.laneDurationMs.background.toFixed(2)} ms | clusterWatchdog=${CLUSTER_WATCHDOG_LIMITS_ENABLED ? "ON" : "OFF"}`,
        );
        const noteworthy = diagnostics
          .filter((task) => task.errors > 0 || task.suspended || task.running)
          .sort((a, b) => Number(b.suspended) - Number(a.suspended) || b.errors - a.errors)
          .slice(0, 10);
        for (const task of noteworthy)
          reply(
            `§7${task.id} §f${task.lane}${task.suspended ? " §cQUARANTINED" : ""} runs=${task.runs} errors=${task.errors} avg=${task.averageDurationMs.toFixed(2)}ms async=${task.lastAsyncDurationTicks}t`,
          );
        if (diagnostics.length > noteworthy.length)
          reply(
            `§8Showing ${noteworthy.length} noteworthy tasks. Full details remain in scheduler diagnostics.`,
          );
      } catch (error) {
        reportCaughtError("TickBus", "send runtime debug report", error, {
          level: "error",
          cooldownTicks: 40,
        });
      }
    }),
  );
};

export const startTickBus = (): void => {
  startDebugEvents();
  startScheduler();
};
export const stopTickBus = (): void => stopScheduler();
export const getTickBusDiagnostics = (): TickTaskDiagnostics[] => getSchedulerDiagnostics();

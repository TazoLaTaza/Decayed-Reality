import { system } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { getSchedulerDiagnostics, getSchedulerHealth, registerScheduledTask, startScheduler, stopScheduler } from "../core/Scheduler.js";
import { logDiagnostic, setDiagnosticLevel } from "../core/diagnostics.js";
const stormHandlers = new Set();
let debugEventsStarted = false;
let logRefreshTick = -1;
let logEnabled = false;
let logLevel = "warn";
const levels = { debug: 0, info: 1, warn: 2, error: 3 };
const refreshLogging = () => {
    if (system.currentTick < logRefreshTick)
        return;
    logRefreshTick = system.currentTick + 40;
    logEnabled = Config.get("runtime.debug.enabled", false) === true;
    const raw = String(Config.get("runtime.debug.level", "warn") ?? "warn").toLowerCase();
    logLevel = raw in levels ? raw : "warn";
    setDiagnosticLevel(logEnabled ? logLevel : "warn");
};
export const runtimeLog = (scope, level, message, data) => {
    refreshLogging();
    if (!logEnabled && level !== "error")
        return;
    if (levels[level] < levels[logLevel])
        return;
    logDiagnostic(scope, level, message, data);
};
export const registerTickTask = (options) => registerScheduledTask({
    ...options,
    scope: options.scope ?? "TickBus",
    lane: options.lane ?? "gameplay",
    priority: options.priority ?? 50
});
export const onTick = registerTickTask;
export const onStormTrigger = (handler) => { stormHandlers.add(handler); return () => stormHandlers.delete(handler); };
export const emitStormTrigger = (event) => {
    const payload = { ...event, tick: system.currentTick };
    for (const handler of [...stormHandlers]) {
        try {
            handler(payload);
        }
        catch (error) {
            logDiagnostic("TickBus", "error", "storm trigger handler failed", { kind: event.kind, error: String(error) });
        }
    }
};
const startDebugEvents = () => {
    if (debugEventsStarted)
        return;
    debugEventsStarted = true;
    system.afterEvents.scriptEventReceive.subscribe(event => {
        if (event.id !== "decayed:runtime_debug")
            return;
        const source = event.sourceEntity;
        if (!source?.sendMessage)
            return;
        const diagnostics = getSchedulerDiagnostics(), health = getSchedulerHealth();
        source.sendMessage(`§bRuntime tasks: ${diagnostics.length} | pressure=${health.pressure.toFixed(2)} | tick=${health.lastTickDurationMs}ms | deferred=${health.deferredLastTick}`);
        source.sendMessage(`§7Budgets used: critical=${health.laneDurationMs.critical}ms gameplay=${health.laneDurationMs.gameplay}ms visual=${health.laneDurationMs.visual}ms background=${health.laneDurationMs.background}ms`);
        for (const task of diagnostics)
            source.sendMessage(`§7${task.id} §f${task.lane} next=${Math.max(0, task.nextTick - system.currentTick)} runs=${task.runs} errors=${task.errors} deferred=${task.deferrals} avg=${task.averageDurationMs.toFixed(2)}ms max=${task.maxDurationMs}ms`);
    });
};
export const startTickBus = () => { startDebugEvents(); startScheduler(); };
export const stopTickBus = () => stopScheduler();
export const getTickBusDiagnostics = () => getSchedulerDiagnostics();

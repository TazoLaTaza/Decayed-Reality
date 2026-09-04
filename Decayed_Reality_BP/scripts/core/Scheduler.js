import { system } from "@minecraft/server";
import { logDiagnostic, reportCaughtError } from "./diagnostics.js";
const LANE_ORDER = ["critical", "gameplay", "visual", "background"];
const LANE_BUDGET_MS = { critical: 3, gameplay: 3, visual: 1.5, background: 0.75 };
const PRESSURE_MULTIPLIER = { critical: 1, gameplay: 0.75, visual: 0.35, background: 0 };
const HARD_TICK_BUDGET_MS = 9;
const EXPECTED_TICK_MS = 50;
const tasks = new Map();
const handles = new Map();
const laneTasks = { critical: new Set(), gameplay: new Set(), visual: new Set(), background: new Set() };
const health = { tick: 0, pressure: 0, lastTickDurationMs: 0, maxTickDurationMs: 0, lastDriftMs: 0, deferredLastTick: 0, laneDurationMs: { critical: 0, gameplay: 0, visual: 0, background: 0 } };
let nextHandle = -1;
let nativeRunId;
let lastWallTime = Date.now();
const clampInterval = (value) => Math.max(1, Math.min(1200, Math.floor(Number.isFinite(value) ? value : 1)));
const resolveInterval = (value) => clampInterval(typeof value === "function" ? Number(value()) : Number(value));
const effectivePriority = (task) => task.priority + Math.min(100, task.deferrals);
const budgetFor = (lane) => LANE_BUDGET_MS[lane] * (health.pressure > 0 ? PRESSURE_MULTIPLIER[lane] : 1);
const updatePressure = (elapsed, drift) => {
    const overloaded = elapsed >= HARD_TICK_BUDGET_MS || drift >= 20;
    health.pressure = overloaded ? Math.min(3, health.pressure + 1) : Math.max(0, health.pressure - 0.1);
};
const recordFailure = (task, operation, error) => {
    task.errors++;
    reportCaughtError("Scheduler", `${task.scope}/${task.id} ${operation}`, error, { level: "error", cooldownTicks: 100, details: { lane: task.lane } });
};
const removeTask = (task) => {
    if (tasks.get(task.id) === task)
        tasks.delete(task.id);
    handles.delete(task.handle);
    laneTasks[task.lane].delete(task);
};
const runTask = (task, tick) => {
    let interval;
    try {
        interval = resolveInterval(task.interval);
    }
    catch (error) {
        recordFailure(task, "interval resolution", error);
        interval = 20;
    }
    task.nextTick = tick + interval;
    if (task.enabled) {
        try {
            if (!task.enabled())
                return;
        }
        catch (error) {
            recordFailure(task, "enabled check", error);
            return;
        }
    }
    const started = Date.now();
    task.running = true;
    try {
        const result = task.run({ tick, lane: task.lane, pressure: health.pressure });
        task.runs++;
        if (result && typeof result.then === "function") {
            result.catch(error => recordFailure(task, "asynchronous callback", error)).finally(() => { task.running = false; });
        }
        else
            task.running = false;
    }
    catch (error) {
        task.running = false;
        recordFailure(task, "callback", error);
    }
    const elapsed = Math.max(0, Date.now() - started);
    task.lastTick = tick;
    task.lastDurationMs = elapsed;
    task.totalDurationMs += elapsed;
    task.averageDurationMs = task.runs ? task.totalDurationMs / task.runs : 0;
    task.maxDurationMs = Math.max(task.maxDurationMs, elapsed);
    task.deferrals = 0;
    if (elapsed >= 10)
        logDiagnostic("Scheduler", "warn", "slow scheduled task", { id: task.id, scope: task.scope, lane: task.lane, elapsedMs: elapsed });
};
const defer = (task) => { task.deferrals++; health.deferredLastTick++; };
const runLane = (lane, tick, tickStarted) => {
    const laneStarted = Date.now(), budget = budgetFor(lane);
    const due = [...laneTasks[lane]].filter(task => !task.running && tick >= task.nextTick)
        .sort((a, b) => effectivePriority(b) - effectivePriority(a) || a.lastTick - b.lastTick);
    for (const task of due) {
        const laneElapsed = Date.now() - laneStarted, totalElapsed = Date.now() - tickStarted;
        if (laneElapsed >= budget || totalElapsed >= HARD_TICK_BUDGET_MS) {
            defer(task);
            continue;
        }
        runTask(task, tick);
    }
    health.laneDurationMs[lane] = Math.max(0, Date.now() - laneStarted);
};
const schedulerTick = () => {
    const started = Date.now(), tick = system.currentTick, wall = started;
    health.tick = tick;
    health.deferredLastTick = 0;
    health.lastDriftMs = Math.max(0, wall - lastWallTime - EXPECTED_TICK_MS);
    lastWallTime = wall;
    for (const lane of LANE_ORDER)
        runLane(lane, tick, started);
    const elapsed = Math.max(0, Date.now() - started);
    health.lastTickDurationMs = elapsed;
    health.maxTickDurationMs = Math.max(health.maxTickDurationMs, elapsed);
    updatePressure(elapsed, health.lastDriftMs);
};
export const startScheduler = () => { if (nativeRunId === undefined) {
    lastWallTime = Date.now();
    nativeRunId = system.runInterval(schedulerTick, 1);
} };
export const stopScheduler = () => { if (nativeRunId !== undefined) {
    system.clearRun(nativeRunId);
    nativeRunId = undefined;
} };
export const registerScheduledTask = (options) => {
    const previous = tasks.get(options.id);
    if (previous) {
        removeTask(previous);
        logDiagnostic("Scheduler", "warn", "replaced duplicate task registration", { id: options.id });
    }
    const interval = resolveInterval(options.interval), handle = nextHandle--;
    const task = { ...options, scope: options.scope ?? "runtime", lane: options.lane ?? "gameplay", priority: options.priority ?? 50, handle, runs: 0, errors: 0, deferrals: 0, lastTick: -1, nextTick: system.currentTick + Math.max(0, options.offset ?? interval), lastDurationMs: 0, maxDurationMs: 0, averageDurationMs: 0, running: false, totalDurationMs: 0 };
    tasks.set(task.id, task);
    handles.set(handle, task);
    laneTasks[task.lane].add(task);
    startScheduler();
    return () => { removeTask(task); if (tasks.size === 0)
        stopScheduler(); };
};
export const scheduleInterval = (scope, lane, callback, interval = 1, priority = 50) => {
    const handle = nextHandle, id = `${scope}#${handle}`;
    registerScheduledTask({ id, scope, lane, priority, interval, run: callback });
    return handle;
};
export const clearScheduledRun = (handle) => {
    const task = handles.get(handle);
    if (task) {
        removeTask(task);
        if (tasks.size === 0)
            stopScheduler();
        return;
    }
    system.clearRun(handle);
};
export const createSchedulerScope = (scope, lane = "gameplay", priority = 50) => ({
    runInterval: (callback, interval = 1) => scheduleInterval(scope, lane, callback, interval, priority),
    clearRun: clearScheduledRun
});
export const getSchedulerDiagnostics = () => [...tasks.values()].map(({ id, scope, lane, priority, runs, errors, deferrals, lastTick, nextTick, lastDurationMs, maxDurationMs, averageDurationMs, running }) => ({ id, scope, lane, priority, runs, errors, deferrals, lastTick, nextTick, lastDurationMs, maxDurationMs, averageDurationMs, running }));
export const getSchedulerHealth = () => ({ ...health, laneDurationMs: { ...health.laneDurationMs } });

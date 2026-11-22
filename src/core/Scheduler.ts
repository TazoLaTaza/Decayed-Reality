import { system } from "@minecraft/server";
import { logDiagnostic, reportCaughtError } from "./diagnostics.js";
import { addRuntimeCounter, profileCallback,setRuntimeGauge } from "./RuntimePerformance.js";

// Dev test: false bypasses Decayed's cluster scheduler/time/count watchdog throttles. Bedrock's engine watchdog still applies.
export const CLUSTER_WATCHDOG_LIMITS_ENABLED = true;

export type SchedulerLane = "critical" | "gameplay" | "cluster" | "clusterSmall" | "visual" | "background";
export type ScheduledInterval = number | (() => number);
export type ScheduledCallback = (context: SchedulerContext) => void | Promise<void>;
export type SchedulerFailurePolicy = "backoff" | "disable" | "remove";

export interface SchedulerContext {
  tick: number;
  lane: SchedulerLane;
  pressure: number;
}
export interface SchedulerTaskOptions {
  id: string;
  scope?: string;
  lane?: SchedulerLane;
  priority?: number;
  interval: ScheduledInterval;
  offset?: number;
  enabled?: () => boolean;
  run: ScheduledCallback;
  repeat?: boolean;
  replaceExisting?: boolean;
  failurePolicy?: SchedulerFailurePolicy;
  maxConsecutiveErrors?: number;
  maxAsyncTicks?: number;
  budgetExempt?: boolean;
}
export interface SchedulerTaskDiagnostics {
  id: string;
  scope: string;
  lane: SchedulerLane;
  priority: number;
  runs: number;
  errors: number;
  consecutiveErrors: number;
  deferrals: number;
  lastTick: number;
  nextTick: number;
  lastDurationMs: number;
  lastAsyncDurationTicks: number;
  maxDurationMs: number;
  averageDurationMs: number;
  running: boolean;
  suspended: boolean;
}
export interface SchedulerHealth {
  tick: number;
  pressure: number;
  lastTickDurationMs: number;
  maxTickDurationMs: number;
  lastDriftMs: number;
  deferredLastTick: number;
  quarantinedTasks: number;
  laneDurationMs: Record<SchedulerLane, number>;
}

interface SchedulerTask
  extends Omit<
      SchedulerTaskOptions,
      "scope" | "lane" | "priority" | "repeat" | "failurePolicy" | "maxConsecutiveErrors" | "maxAsyncTicks"
    >,
    SchedulerTaskDiagnostics {
  handle: number;
  repeat: boolean;
  failurePolicy: SchedulerFailurePolicy;
  maxConsecutiveErrors: number;
  maxAsyncTicks: number;
  totalDurationMs: number;
  runningSinceTick: number;
  generation: number;
}

const LANE_ORDER: SchedulerLane[] = [
  "critical",
  "gameplay",
  "cluster",
  "clusterSmall",
  "visual",
  "background",
];
const LANE_SET = new Set<string>(LANE_ORDER);
const CLUSTER_TICK_BUDGET_MS = 7,
  SMALL_CLUSTER_TICK_BUDGET_MS = 7;
const LANE_BUDGET_MS: Record<SchedulerLane, number> = {
  critical: 3,
  gameplay: 3,
  cluster: CLUSTER_TICK_BUDGET_MS,
  clusterSmall: SMALL_CLUSTER_TICK_BUDGET_MS,
  visual: 1.5,
  background: 0.75,
};
const PRESSURE_MULTIPLIERS: Record<SchedulerLane, readonly number[]> = {
  critical: [1, 1, 0.9, 0.8],
  gameplay: [1, 0.85, 0.7, 0.55],
  cluster: [1, 0.9, 0.75, 0.6],
  clusterSmall: [1, 0.9, 0.75, 0.6],
  visual: [1, 0.7, 0.5, 0.35],
  background: [1, 0.6, 0.4, 0.25],
};
const HARD_TICK_BUDGET_MS = 9,
  EXPECTED_TICK_MS = 50,
  SEVERE_DRIFT_MS = 75,
  MAX_INTERVAL_TICKS = 1_000_000,
  MAX_PRIORITY = 1_000_000;
const DEFAULT_MAX_ERRORS = 5,
  DEFAULT_MAX_ASYNC_TICKS = 1200;
const tasks = new Map<string, SchedulerTask>(),
  handles = new Map<number, SchedulerTask>();
const laneTasks: Record<SchedulerLane, Set<SchedulerTask>> = {
  critical: new Set(),
  gameplay: new Set(),
  cluster: new Set(),
  clusterSmall: new Set(),
  visual: new Set(),
  background: new Set(),
};
const health: SchedulerHealth = {
  tick: 0,
  pressure: 0,
  lastTickDurationMs: 0,
  maxTickDurationMs: 0,
  lastDriftMs: 0,
  deferredLastTick: 0,
  quarantinedTasks: 0,
  laneDurationMs: { critical: 0, gameplay: 0, cluster: 0, clusterSmall: 0, visual: 0, background: 0 },
};
let nextHandle = -1,
  nativeRunId: number | undefined,
  lastWallTime = Date.now(),
  healthyTicks = 0,
  severeDriftTicks = 0,
  generation = 0;

const clockNow = (): number => {
  try {
    const perf = (globalThis as typeof globalThis & { performance?: { now?: () => number } }).performance;
    if (typeof perf?.now === "function") return perf.now();
  } catch {
    /* Date.now is the compatibility fallback. */
  }
  return Date.now();
};
const integerInRange = (name: string, value: unknown, min: number, max: number): number => {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    throw new RangeError(`${name} must be an integer between ${min} and ${max}; received ${String(value)}`);
  return value;
};
const resolveInterval = (value: ScheduledInterval): number =>
  integerInRange("interval", typeof value === "function" ? value() : value, 1, MAX_INTERVAL_TICKS);
const effectivePriority = (task: SchedulerTask, tick: number): number =>
  task.priority + task.deferrals + Math.max(0, tick - task.nextTick);
const isClusterLane = (lane: SchedulerLane): boolean => lane === "cluster" || lane === "clusterSmall";
const budgetFor = (lane: SchedulerLane): number =>
  !CLUSTER_WATCHDOG_LIMITS_ENABLED && isClusterLane(lane)
    ? Infinity
    : LANE_BUDGET_MS[lane] * PRESSURE_MULTIPLIERS[lane][health.pressure];
const isCurrent = (task: SchedulerTask): boolean =>
  tasks.get(task.id) === task && handles.get(task.handle) === task;

const updatePressure = (elapsed: number, drift: number): void => {
  severeDriftTicks = drift >= SEVERE_DRIFT_MS ? severeDriftTicks + 1 : 0;
  const overloaded = elapsed >= HARD_TICK_BUDGET_MS || severeDriftTicks >= 3;
  if (overloaded) {
    health.pressure = Math.min(3, health.pressure + 1);
    healthyTicks = 0;
    return;
  }
  healthyTicks++;
  if (healthyTicks >= 10 && health.pressure > 0) {
    health.pressure--;
    healthyTicks = 0;
  }
};
const removeTask = (task: SchedulerTask): void => {
  const wasCurrent = isCurrent(task);
  if (tasks.get(task.id) === task) tasks.delete(task.id);
  if (handles.get(task.handle) === task) handles.delete(task.handle);
  laneTasks[task.lane].delete(task);
  if (wasCurrent && task.suspended) health.quarantinedTasks = Math.max(0, health.quarantinedTasks - 1);
};
const stopIfIdle = (): void => {
  if (tasks.size === 0) stopScheduler();
};
const suspendTask = (task: SchedulerTask, reason: string): void => {
  if (task.suspended) return;
  task.suspended = true;
  health.quarantinedTasks++;
  logDiagnostic("Scheduler", "error", "scheduled task quarantined", {
    id: task.id,
    scope: task.scope,
    lane: task.lane,
    reason,
    errors: task.errors,
  });
};
const handleTerminalFailure = (task: SchedulerTask): void => {
  if (task.consecutiveErrors < task.maxConsecutiveErrors) return;
  if (task.failurePolicy === "remove") {
    removeTask(task);
    stopIfIdle();
    return;
  }
  suspendTask(task, `${task.consecutiveErrors} consecutive failures`);
};
const recordFailure = (
  task: SchedulerTask,
  operation: string,
  error: unknown,
  tick = system.currentTick,
): void => {
  task.errors++;
  task.consecutiveErrors++;
  const backoff = Math.min(1200, Math.max(1, 2 ** Math.min(10, task.consecutiveErrors - 1)));
  task.nextTick = Math.max(task.nextTick, tick + backoff);
  reportCaughtError("Scheduler", `${task.scope}/${task.id} ${operation}`, error, {
    level: "error",
    cooldownTicks: 100,
    details: { lane: task.lane, consecutiveErrors: task.consecutiveErrors },
  });
  handleTerminalFailure(task);
};
const completeOneShot = (task: SchedulerTask): void => {
  if (!task.repeat && isCurrent(task)) {
    removeTask(task);
    stopIfIdle();
  }
};
const settleAsync = (
  task: SchedulerTask,
  startedTick: number,
  taskGeneration: number,
  error?: unknown,
): void => {
  if (task.generation !== taskGeneration || !isCurrent(task)) return;
  task.running = false;
  task.lastAsyncDurationTicks = Math.max(0, system.currentTick - startedTick);
  if (error !== undefined) recordFailure(task, "asynchronous callback", error);
  else {
    task.consecutiveErrors = 0;
    completeOneShot(task);
  }
};

const runTask = (task: SchedulerTask, tick: number): void => {
  let interval: number;
  try {
    interval = resolveInterval(task.interval);
  } catch (error) {
    recordFailure(task, "interval resolution", error, tick);
    return;
  }
  setRuntimeGauge(task.scope, "queueDelayTicks", Math.max(0, tick - task.nextTick));
  task.nextTick = tick + interval;
  if (task.enabled) {
    try {
      if (!task.enabled()) return;
    } catch (error) {
      recordFailure(task, "enabled check", error, tick);
      return;
    }
  }
  const started = clockNow(),
    taskGeneration = task.generation;
  task.running = true;
  task.runningSinceTick = tick;
  let asyncResult = false;
  try {
    const result = task.run({ tick, lane: task.lane, pressure: health.pressure });
    task.runs++;
    if (result && typeof result.then === "function") {
      asyncResult = true;
      Promise.resolve(result)
        .then(
          profileCallback("Scheduler/settlement", () => settleAsync(task, tick, taskGeneration)),
          profileCallback("Scheduler/settlement", (error) => settleAsync(task, tick, taskGeneration, error)),
        )
        .catch(
          profileCallback("Scheduler/settlement", (error) => {
            task.running = false;
            reportCaughtError("Scheduler", `${task.scope}/${task.id} promise settlement`, error, {
              level: "error",
              cooldownTicks: 100,
            });
          }),
        );
    } else {
      task.running = false;
      task.consecutiveErrors = 0;
      completeOneShot(task);
    }
  } catch (error) {
    task.running = false;
    recordFailure(task, "callback", error, tick);
  }
  const elapsed = Math.max(0, clockNow() - started);
  task.lastTick = tick;
  task.lastDurationMs = elapsed;
  task.totalDurationMs += elapsed;
  task.averageDurationMs = task.runs ? task.totalDurationMs / task.runs : 0;
  task.maxDurationMs = Math.max(task.maxDurationMs, elapsed);
  task.deferrals = 0;
  if (elapsed >= 10)
    logDiagnostic("Scheduler", "debug", "slow scheduled task", {
      id: task.id,
      scope: task.scope,
      lane: task.lane,
      elapsedMs: elapsed,
      async: asyncResult,
    });
};
const defer = (task: SchedulerTask): void => {
  task.deferrals++;
  health.deferredLastTick++;
  addRuntimeCounter(task.scope, "deferredJobs");
};
const inspectRunningTasks = (tick: number): void => {
  for (const task of tasks.values())
    if (task.running && !task.suspended && tick - task.runningSinceTick >= task.maxAsyncTicks) {
      recordFailure(
        task,
        "asynchronous callback timeout",
        new Error(`Promise did not settle within ${task.maxAsyncTicks} ticks`),
        tick,
      );
      if (isCurrent(task)) suspendTask(task, "asynchronous callback timed out");
    }
};
const runLane = (lane: SchedulerLane, tick: number, tickStarted: number): void => {
  const laneStarted = clockNow(),
    budget = budgetFor(lane);
  const due = [...laneTasks[lane]]
    .filter((task) => !task.running && !task.suspended && tick >= task.nextTick)
    .sort(
      (a, b) =>
        effectivePriority(b, tick) - effectivePriority(a, tick) ||
        a.lastTick - b.lastTick ||
        a.generation - b.generation,
    );
  for (const task of due) {
    if (!isCurrent(task) || task.running || task.suspended || tick < task.nextTick) continue;
    if (
      !task.budgetExempt &&
      (clockNow() - laneStarted >= budget ||
        (lane !== "cluster" && lane !== "clusterSmall" && clockNow() - tickStarted >= HARD_TICK_BUDGET_MS))
    ) {
      defer(task);
      continue;
    }
    runTask(task, tick);
  }
  health.laneDurationMs[lane] = Math.max(0, clockNow() - laneStarted);
};
const schedulerTick = (): void => {
  const started = clockNow(),
    wall = Date.now();
  let tick = health.tick + 1;
  try {
    tick = system.currentTick;
    health.tick = tick;
    health.deferredLastTick = 0;
    health.lastDriftMs = Math.max(0, wall - lastWallTime - EXPECTED_TICK_MS);
    lastWallTime = wall;
    inspectRunningTasks(tick);
    for (const lane of LANE_ORDER) runLane(lane, tick, started);
  } catch (error) {
    reportCaughtError("Scheduler", "scheduler tick", error, { level: "error", cooldownTicks: 20 });
  } finally {
    const elapsed = Math.max(0, clockNow() - started),
      ignoredClusterElapsed =
        health.laneDurationMs.cluster +
        (!CLUSTER_WATCHDOG_LIMITS_ENABLED ? health.laneDurationMs.clusterSmall : 0),
      generalElapsed = Math.max(0, elapsed - ignoredClusterElapsed);
    health.lastTickDurationMs = elapsed;
    health.maxTickDurationMs = Math.max(health.maxTickDurationMs, elapsed);
    updatePressure(generalElapsed, health.lastDriftMs);
  }
};

export const startScheduler = (): void => {
  if (nativeRunId !== undefined) return;
  lastWallTime = Date.now();
  try {
    nativeRunId = system.runInterval(profileCallback("Scheduler/tick", schedulerTick), 1);
  } catch (error) {
    nativeRunId = undefined;
    reportCaughtError("Scheduler", "start native ticker", error, { level: "error", cooldownTicks: 20 });
    throw error;
  }
};
export const stopScheduler = (): void => {
  if (nativeRunId === undefined) return;
  const id = nativeRunId;
  nativeRunId = undefined;
  try {
    system.clearRun(id);
  } catch (error) {
    reportCaughtError("Scheduler", "stop native ticker", error, { level: "error", cooldownTicks: 20 });
  }
};
interface ValidatedOptions {
  scope: string;
  lane: SchedulerLane;
  priority: number;
  offset: number;
  failurePolicy: SchedulerFailurePolicy;
  maxConsecutiveErrors: number;
  maxAsyncTicks: number;
  repeat: boolean;
}
const validateOptions = (options: SchedulerTaskOptions): ValidatedOptions => {
  if (!options || typeof options !== "object") throw new TypeError("scheduler options are required");
  if (typeof options.id !== "string" || !options.id.trim())
    throw new TypeError("task id must be a non-empty string");
  if (options.id.length > 160) throw new RangeError("task id cannot exceed 160 characters");
  if (typeof options.run !== "function") throw new TypeError(`task ${options.id} requires a callback`);
  if (typeof options.interval !== "number" && typeof options.interval !== "function")
    throw new TypeError(`task ${options.id} requires a numeric or callback interval`);
  if (options.enabled !== undefined && typeof options.enabled !== "function")
    throw new TypeError(`task ${options.id} enabled must be a callback`);
  if (options.repeat !== undefined && typeof options.repeat !== "boolean")
    throw new TypeError(`task ${options.id} repeat must be boolean`);
  if (options.replaceExisting !== undefined && typeof options.replaceExisting !== "boolean")
    throw new TypeError(`task ${options.id} replaceExisting must be boolean`);
  const lane = options.lane ?? "gameplay";
  if (!LANE_SET.has(lane)) throw new RangeError(`task ${options.id} has invalid lane ${String(lane)}`);
  if (options.budgetExempt !== undefined && typeof options.budgetExempt !== "boolean")
    throw new TypeError(`task ${options.id} budgetExempt must be boolean`);
  if (
    options.budgetExempt &&
    lane !== "visual" &&
    !(
      lane === "background" &&
      options.scope === "decadence/simulation" &&
      options.id === "decadence/simulation"
    )
  )
    throw new RangeError(
      `task ${options.id} budgetExempt is restricted to visual continuity or bounded Decadence simulation`,
    );
  const priority = integerInRange("priority", options.priority ?? 50, -MAX_PRIORITY, MAX_PRIORITY),
    interval = resolveInterval(options.interval);
  const offset = integerInRange("offset", options.offset ?? interval, 0, MAX_INTERVAL_TICKS);
  if (
    options.failurePolicy !== undefined &&
    !(["backoff", "disable", "remove"] as const).includes(options.failurePolicy)
  )
    throw new RangeError(`task ${options.id} has invalid failure policy ${String(options.failurePolicy)}`);
  if (options.scope !== undefined && (typeof options.scope !== "string" || !options.scope.trim()))
    throw new TypeError(`task ${options.id} scope must be a non-empty string`);
  const scope = options.scope?.trim() ?? "runtime";
  if (scope.length > 160) throw new RangeError(`task ${options.id} scope cannot exceed 160 characters`);
  return {
    scope,
    lane,
    priority,
    offset,
    failurePolicy: options.failurePolicy ?? "backoff",
    maxConsecutiveErrors: integerInRange(
      "maxConsecutiveErrors",
      options.maxConsecutiveErrors ?? DEFAULT_MAX_ERRORS,
      1,
      1000,
    ),
    maxAsyncTicks: integerInRange(
      "maxAsyncTicks",
      options.maxAsyncTicks ?? DEFAULT_MAX_ASYNC_TICKS,
      1,
      MAX_INTERVAL_TICKS,
    ),
    repeat: options.repeat ?? true,
  };
};
const registerInternal = (options: SchedulerTaskOptions): SchedulerTask => {
  const validated = validateOptions(options),
    previous = tasks.get(options.id);
  if (previous && !options.replaceExisting)
    throw new Error(`scheduled task id already exists: ${options.id}`);
  const registeredTick = system.currentTick;
  const handle = nextHandle--;
  const task: SchedulerTask = {
    ...options,
    run: profileCallback(validated.scope, options.run),
    enabled: options.enabled ? profileCallback("Scheduler/enabled", options.enabled) : undefined,
    interval:
      typeof options.interval === "function"
        ? profileCallback("Scheduler/interval", options.interval)
        : options.interval,
    scope: validated.scope,
    lane: validated.lane,
    priority: validated.priority,
    handle,
    repeat: validated.repeat,
    failurePolicy: validated.failurePolicy,
    maxConsecutiveErrors: validated.maxConsecutiveErrors,
    maxAsyncTicks: validated.maxAsyncTicks,
    runs: 0,
    errors: 0,
    consecutiveErrors: 0,
    deferrals: 0,
    lastTick: -1,
    nextTick: registeredTick + validated.offset,
    lastDurationMs: 0,
    lastAsyncDurationTicks: 0,
    maxDurationMs: 0,
    averageDurationMs: 0,
    running: false,
    suspended: false,
    totalDurationMs: 0,
    runningSinceTick: -1,
    generation: ++generation,
  };
  if (previous) {
    removeTask(previous);
    previous.suspended = true;
    logDiagnostic("Scheduler", "warn", "replaced duplicate task registration", { id: options.id });
  }
  tasks.set(task.id, task);
  handles.set(handle, task);
  laneTasks[task.lane].add(task);
  try {
    startScheduler();
  } catch (error) {
    removeTask(task);
    throw error;
  }
  return task;
};
export const registerScheduledTask = (options: SchedulerTaskOptions): (() => void) => {
  const task = registerInternal(options);
  return () => {
    if (isCurrent(task)) {
      removeTask(task);
      stopIfIdle();
    }
  };
};
export const scheduleInterval = (
  scope: string,
  lane: SchedulerLane,
  callback: () => void | Promise<void>,
  interval = 1,
  priority = 50,
): number =>
  registerInternal({ id: `${scope}#${nextHandle}`, scope, lane, priority, interval, run: callback }).handle;
export const scheduleVisualContinuity = (
  scope: string,
  callback: () => void | Promise<void>,
  interval = 1,
  priority = 90,
): number =>
  registerInternal({
    id: `${scope}#${nextHandle}`,
    scope,
    lane: "visual",
    priority,
    interval,
    budgetExempt: true,
    run: callback,
  }).handle;
export const scheduleTimeout = (
  scope: string,
  lane: SchedulerLane,
  callback: () => void | Promise<void>,
  delay = 1,
  priority = 50,
): number => {
  const ticks = integerInRange("delay", delay, 0, MAX_INTERVAL_TICKS);
  return registerInternal({
    id: `${scope}:timeout#${nextHandle}`,
    scope,
    lane,
    priority,
    interval: Math.max(1, ticks),
    offset: ticks,
    repeat: false,
    failurePolicy: "remove",
    maxConsecutiveErrors: 1,
    run: callback,
  }).handle;
};
export const scheduleNextTick = (
  scope: string,
  lane: SchedulerLane,
  callback: () => void | Promise<void>,
  priority = 50,
): number => scheduleTimeout(scope, lane, callback, 1, priority);
export const clearScheduledRun = (handle: number): boolean => {
  const task = handles.get(handle);
  if (!task) return false;
  removeTask(task);
  stopIfIdle();
  return true;
};
export const resumeScheduledTask = (id: string): boolean => {
  const task = tasks.get(id);
  if (!task || !task.suspended || task.running) return false;
  task.suspended = false;
  task.consecutiveErrors = 0;
  task.nextTick = system.currentTick + 1;
  health.quarantinedTasks = Math.max(0, health.quarantinedTasks - 1);
  return true;
};
export const createSchedulerScope = (scope: string, lane: SchedulerLane = "gameplay", priority = 50) => ({
  runInterval: (callback: () => void | Promise<void>, interval = 1): number =>
    scheduleInterval(scope, lane, callback, interval, priority),
  runTimeout: (callback: () => void | Promise<void>, delay = 1): number =>
    scheduleTimeout(scope, lane, callback, delay, priority),
  run: (callback: () => void | Promise<void>): number => scheduleNextTick(scope, lane, callback, priority),
  clearRun: clearScheduledRun,
});
export const getSchedulerDiagnostics = (): SchedulerTaskDiagnostics[] =>
  [...tasks.values()].map(
    ({
      id,
      scope,
      lane,
      priority,
      runs,
      errors,
      consecutiveErrors,
      deferrals,
      lastTick,
      nextTick,
      lastDurationMs,
      lastAsyncDurationTicks,
      maxDurationMs,
      averageDurationMs,
      running,
      suspended,
    }) => ({
      id,
      scope,
      lane,
      priority,
      runs,
      errors,
      consecutiveErrors,
      deferrals,
      lastTick,
      nextTick,
      lastDurationMs,
      lastAsyncDurationTicks,
      maxDurationMs,
      averageDurationMs,
      running,
      suspended,
    }),
  );
export const getSchedulerHealth = (): SchedulerHealth => ({
  ...health,
  laneDurationMs: { ...health.laneDurationMs },
});
/** Used only by the opt-in in-game regression harness; never call from gameplay code. */
export const setSchedulerPressureForTesting = (pressure: number): void => {
  health.pressure = integerInRange("test pressure", pressure, 0, 3);
  healthyTicks = 0;
  severeDriftTicks = 0;
};

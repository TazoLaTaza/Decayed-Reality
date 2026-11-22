import { system } from "@minecraft/server";
import type { BlockCustomComponent, ItemCustomComponent } from "@minecraft/server";
declare global {
  const __DECAYED_DEVELOPMENT__: boolean;
}

export type RuntimeCounter =
  | "entityQueries"
  | "blockQueries"
  | "blockWrites"
  | "raycasts"
  | "dynamicReads"
  | "dynamicWrites"
  | "propertyWrites"
  | "deferredJobs"
  | "failedOperations"
  | "allocatedObjects"
  | "entityCandidates"
  | "cacheHits"
  | "cacheMisses"
  | "entityEvents"
  | "inventoryReads"
  | "particleSpawns"
  | "explosions";
export type RuntimeGauge = "activeEntities" | "queueDepth" | "queueDelayTicks" | "retainedEntries";
export interface RuntimeDistribution {
  samples: number;
  retainedSamples: number;
  totalMs: number;
  averageMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}
interface DistributionState {
  values: number[];
  cursor: number;
  count: number;
  total: number;
  max: number;
}
interface ScopeState {
  duration: DistributionState;
  self: DistributionState;
  errors: number;
  asyncCallbacks: number;
  counters: Partial<Record<RuntimeCounter, number>>;
  gauges: Partial<Record<RuntimeGauge, number>>;
}
interface TickSample {
  tick: number;
  totalMs: number;
  driftMs: number;
  scopes: Record<string, number>;
}
interface Span {
  scope: string;
  state: ScopeState | undefined;
  started: number;
  childrenMs: number;
  generation: number;
}
export interface RuntimeProfileScope {
  scope: string;
  execution: RuntimeDistribution;
  self: RuntimeDistribution;
  perTick: RuntimeDistribution;
  errors: number;
  asyncCallbacks: number;
  executionsPerSecond: number;
  counters: Partial<Record<RuntimeCounter, number>>;
  gauges: Partial<Record<RuntimeGauge, number>>;
}
export interface RuntimeProfileReport {
  enabled: boolean;
  label: string;
  clock: "performance.now" | "Date.now";
  startedTick: number;
  completedTicks: number;
  retainedTicks: number;
  durationSeconds: number;
  droppedScopes: number;
  unwrappedComponentCallbacks: number;
  coveredSynchronous: RuntimeDistribution;
  coveredSpikes: { thresholdMs: number; overBudgetTicks: number; runCount: number; longestRunTicks: number };
  tickDrift: RuntimeDistribution;
  systems: RuntimeProfileScope[];
  limitations: string[];
}

const TICK_CAPACITY = 1200,
  EXECUTION_CAPACITY = 256,
  SCOPE_CAPACITY = 256;
const SPIKE_THRESHOLD_MS = 45;
const scopes = new Map<string, ScopeState>(),
  spans: Span[] = [],
  profiledCallbacks = new WeakSet<Function>();
let live = false;
let liveTicks: TickSample[] = [];
export const setRuntimeLive = (value: boolean): void => {
  live = value;
  liveTicks = [];
};
let enabled = false,
  generation = 0,
  label = "",
  startedTick = -1,
  startedWall = 0,
  stoppedWall = 0,
  current: TickSample | undefined,
  lastWall = 0,
  lastSampleTick = -1;
let unwrappedComponentCallbacks = 0;
let ticks: TickSample[] = [],
  tickCursor = 0,
  completedTicks = 0,
  droppedScopes = 0,
  totalMs = 0,
  maxMs = 0,
  driftTotal = 0,
  driftMax = 0;
let overBudgetTicks = 0,
  spikeRunCount = 0,
  spikeRun = 0,
  longestSpikeRun = 0,
  lastCompletedTick = -1;
const clockKind = (): "performance.now" | "Date.now" => {
  try {
    if (
      typeof (globalThis as typeof globalThis & { performance?: { now?: unknown } }).performance?.now ===
      "function"
    )
      return "performance.now";
  } catch {}
  return "Date.now";
};
const clockNow = (): number => {
  try {
    const performance = (globalThis as typeof globalThis & { performance?: { now?: () => number } })
      .performance;
    if (typeof performance?.now === "function") return performance.now();
  } catch {}
  return Date.now();
};
const createDistribution = (): DistributionState => ({ values: [], cursor: 0, count: 0, total: 0, max: 0 });
const record = (state: DistributionState, value: number): void => {
  state.count++;
  state.total += value;
  state.max = Math.max(state.max, value);
  state.values[state.cursor] = value;
  state.cursor = (state.cursor + 1) % EXECUTION_CAPACITY;
};
const summarize = (
  values: number[],
  count = values.length,
  total = values.reduce((a, b) => a + b, 0),
  maximum = Math.max(0, ...values),
): RuntimeDistribution => {
  const sorted = [...values].sort((a, b) => a - b),
    quantile = (percent: number): number => sorted[Math.max(0, Math.ceil(sorted.length * percent) - 1)] ?? 0;
  return {
    samples: count,
    retainedSamples: values.length,
    totalMs: total,
    averageMs: count ? total / count : 0,
    p50Ms: quantile(0.5),
    p95Ms: quantile(0.95),
    p99Ms: quantile(0.99),
    maxMs: maximum,
  };
};
const summarizeState = (state: DistributionState): RuntimeDistribution =>
  summarize(state.values, state.count, state.total, state.max);
const scopeState = (scope: string): ScopeState | undefined => {
  let state = scopes.get(scope);
  if (state) return state;
  if (scopes.size >= SCOPE_CAPACITY) {
    droppedScopes++;
    return undefined;
  }
  state = {
    duration: createDistribution(),
    self: createDistribution(),
    errors: 0,
    asyncCallbacks: 0,
    counters: {},
    gauges: {},
  };
  scopes.set(scope, state);
  return state;
};
const flush = (): void => {
  if (!current) return;
  if (current.totalMs > SPIKE_THRESHOLD_MS) {
    overBudgetTicks++;
    if (!spikeRun || current.tick !== lastCompletedTick + 1) {
      spikeRun = 0;
      spikeRunCount++;
    }
    longestSpikeRun = Math.max(longestSpikeRun, ++spikeRun);
  } else spikeRun = 0;
  lastCompletedTick = current.tick;
  if (live) {
    liveTicks.push(current);
    if (liveTicks.length >= 20) {
      const costs = new Map<string, number>();
      for (const tick of liveTicks)
        for (const [scope, ms] of Object.entries(tick.scopes)) costs.set(scope, (costs.get(scope) ?? 0) + ms);
      const spike = liveTicks.reduce((a, b) => (a.totalMs > b.totalMs ? a : b)),
        top = [...costs]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([scope, ms]) => ({
            scope,
            ms,
            calls: scopes.get(scope)?.duration.count ?? 0,
            operations: scopes.get(scope)?.counters,
            gauges: scopes.get(scope)?.gauges,
          }));
      console.info(
        "[DecayedReality:RuntimeLive] " +
          JSON.stringify({
            tick: current.tick,
            label,
            clock: clockKind(),
            ticks: liveTicks.length,
            coveredMs: liveTicks.reduce((n, t) => n + t.totalMs, 0),
            spike: {
              tick: spike.tick,
              ms: spike.totalMs,
              scopes: Object.entries(spike.scopes)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 8),
            },
            top,
            operations: "cumulative instrumented attempts; nested durations overlap",
          }),
      );
      liveTicks = [];
    }
  }
  ticks[tickCursor] = current;
  tickCursor = (tickCursor + 1) % TICK_CAPACITY;
  completedTicks++;
  totalMs += current.totalMs;
  maxMs = Math.max(maxMs, current.totalMs);
  driftTotal += current.driftMs;
  driftMax = Math.max(driftMax, current.driftMs);
  current = undefined;
};
const advanceTick = (): boolean => {
  const tick = system.currentTick;
  if (tick < startedTick) return false;
  if (current?.tick === tick) return true;
  const wall = Date.now();
  flush();
  current = {
    tick,
    totalMs: 0,
    driftMs: lastSampleTick < 0 ? 0 : Math.max(0, wall - lastWall - (tick - lastSampleTick) * 50),
    scopes: Object.create(null) as Record<string, number>,
  };
  lastWall = wall;
  lastSampleTick = tick;
  return true;
};
export const isRuntimeProfileEnabled = (): boolean =>
  (typeof __DECAYED_DEVELOPMENT__ === "undefined" || __DECAYED_DEVELOPMENT__) && enabled;
export const startRuntimeProfile = (name = "capture"): void => {
  if (typeof name !== "string" || name.length > 160)
    throw new RangeError("profile label must be at most 160 characters");
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return;
  enabled = true;
  generation++;
  label = name;
  startedTick = system.currentTick + 1;
  startedWall = Date.now();
  stoppedWall = 0;
  lastWall = startedWall;
  lastSampleTick = -1;
  liveTicks = [];
  scopes.clear();
  spans.length = 0;
  ticks = [];
  tickCursor = 0;
  current = undefined;
  completedTicks = 0;
  droppedScopes = 0;
  totalMs = 0;
  maxMs = 0;
  driftTotal = 0;
  driftMax = 0;
  overBudgetTicks = 0;
  spikeRunCount = 0;
  spikeRun = 0;
  longestSpikeRun = 0;
  lastCompletedTick = -1;
};
export const getRuntimeProfileReport = (): RuntimeProfileReport => {
  if (enabled && current && current.tick < system.currentTick) flush();
  const durationSeconds =
    startedTick < 0 ? 0 : Math.max(0, (enabled ? Date.now() : stoppedWall) - startedWall) / 1000;
  return {
    enabled,
    label,
    clock: clockKind(),
    startedTick,
    completedTicks,
    retainedTicks: ticks.length,
    durationSeconds,
    droppedScopes,
    unwrappedComponentCallbacks,
    coveredSynchronous: summarize(
      ticks.map((tick) => tick.totalMs),
      completedTicks,
      totalMs,
      maxMs,
    ),
    coveredSpikes: {
      thresholdMs: SPIKE_THRESHOLD_MS,
      overBudgetTicks,
      runCount: spikeRunCount,
      longestRunTicks: longestSpikeRun,
    },
    tickDrift: summarize(
      ticks.map((tick) => tick.driftMs),
      completedTicks,
      driftTotal,
      driftMax,
    ),
    systems: [...scopes].map(([scope, state]) => ({
      scope,
      execution: summarizeState(state.duration),
      self: summarizeState(state.self),
      perTick: summarize(ticks.map((tick) => tick.scopes[scope] ?? 0)),
      errors: state.errors,
      asyncCallbacks: state.asyncCallbacks,
      executionsPerSecond: durationSeconds ? state.duration.count / durationSeconds : 0,
      counters: { ...state.counters },
      gauges: { ...state.gauges },
    })),
    limitations: [
      "Covered synchronous callback wall time only; CPU after await and unwrapped callbacks are excluded. Explicit Promise handlers are measured synchronously.",
      "Nested system times overlap; never sum their percentiles. Gauges are the latest value at an instrumented owner update, not a tick average or peak.",
      "Current incomplete tick is excluded from tick distributions. Invocation metrics include completed callbacks in that tick. Quantiles use retained bounded windows; totals and maxima cover the capture.",
      "Covered spikes count completed observed ticks strictly above 45 ms across the capture; missing ticks break runs. This project threshold is not a watchdog threshold or native aggregate acceptance.",
      "Date.now fallback has millisecond precision. Tick drift also includes engine and other-pack time.",
      "API counters count attempts at instrumented source calls. Counters outside wrapped spans are attributed to unwrapped/counter. Allocations and watchdog warnings require native diagnostics; allocatedObjects counts only explicitly instrumented objects.",
    ],
  };
};
export const stopRuntimeProfile = (): RuntimeProfileReport => {
  if (current && current.tick < system.currentTick) flush();
  enabled = false;
  live = false;
  liveTicks = [];
  stoppedWall = Date.now();
  generation++;
  spans.length = 0;
  current = undefined;
  return getRuntimeProfileReport();
};
export const addRuntimeCounter = (scope: string, counter: RuntimeCounter, amount = 1): void => {
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return;
  if (!enabled || system.currentTick < startedTick || !Number.isFinite(amount)) return;
  const state = scopeState(scope);
  if (state) state.counters[counter] = (state.counters[counter] ?? 0) + amount;
};
export const countRuntimeOperation = (counter: RuntimeCounter): void => {
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return;
  if (!enabled) return;
  const span = spans[spans.length - 1];
  if (span?.generation !== generation && system.currentTick < startedTick) return;
  const state = span?.generation === generation ? span.state : scopeState("unwrapped/counter");
  if (state) state.counters[counter] = (state.counters[counter] ?? 0) + 1;
};
export const setRuntimeGauge = (scope: string, gauge: RuntimeGauge, value: number): void => {
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return;
  if (!enabled || system.currentTick < startedTick || !Number.isFinite(value)) return;
  const state = scopeState(scope);
  if (state) state.gauges[gauge] = value;
};
export const profileCallback = <A extends unknown[], R>(
  scope: string,
  callback: (...args: A) => R,
): ((...args: A) => R) => {
  if (typeof scope !== "string" || !scope.trim() || scope.length > 160)
    throw new RangeError("profile scope must contain 1 to 160 characters");
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return callback;
  const wrapped = function (this: unknown, ...args: A): R {
    if (!enabled || !advanceTick()) return callback.apply(this, args);
    const span: Span = { scope, state: scopeState(scope), started: clockNow(), childrenMs: 0, generation };
    spans.push(span);
    try {
      const result = callback.apply(this, args);
      try {
        if (result && typeof (result as { then?: unknown }).then === "function" && span.state)
          span.state.asyncCallbacks++;
      } catch {}
      return result;
    } catch (error) {
      if (span.state) span.state.errors++;
      throw error;
    } finally {
      if (span.generation === generation) {
        const elapsed = Math.max(0, clockNow() - span.started);
        spans.pop();
        const parent = spans[spans.length - 1];
        if (parent) parent.childrenMs += elapsed;
        else if (current) current.totalMs += elapsed;
        if (current && span.state) current.scopes[scope] = (current.scopes[scope] ?? 0) + elapsed;
        if (span.state) {
          record(span.state.duration, elapsed);
          record(span.state.self, Math.max(0, elapsed - span.childrenMs));
        }
      }
    }
  };
  profiledCallbacks.add(wrapped);
  return wrapped;
};

const profileComponent = <T extends object>(scope: string, component: T, keys: readonly string[]): T => {
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return component;
  for (const key of keys) {
    let owner: object | null = component,
      descriptor: PropertyDescriptor | undefined;
    while (owner && !descriptor) {
      descriptor = Object.getOwnPropertyDescriptor(owner, key);
      owner = Object.getPrototypeOf(owner);
    }
    if (!descriptor) continue;
    if (!("value" in descriptor)) {
      unwrappedComponentCallbacks++;
      continue;
    }
    const callback = descriptor.value;
    if (typeof callback !== "function" || profiledCallbacks.has(callback)) continue;
    const own = Object.getOwnPropertyDescriptor(component, key);
    if ((own && !own.configurable && !own.writable) || (!own && !Object.isExtensible(component))) {
      unwrappedComponentCallbacks++;
      continue;
    }
    try {
      Object.defineProperty(component, key, {
        ...own,
        configurable: own?.configurable ?? true,
        enumerable: own?.enumerable ?? false,
        writable: own?.writable ?? true,
        value: profileCallback(
          (scope + "/" + key).slice(0, 160),
          callback as (...args: unknown[]) => unknown,
        ),
      });
    } catch {
      unwrappedComponentCallbacks++;
    }
  }
  return component;
};
export const profileBlockComponent = <T extends BlockCustomComponent>(scope: string, component: T): T =>
  profileComponent(scope, component, [
    "beforeOnPlayerPlace",
    "onBlockStateChange",
    "onBreak",
    "onEntity",
    "onEntityFallOn",
    "onPlace",
    "onPlayerBreak",
    "onPlayerInteract",
    "onRandomTick",
    "onRedstoneUpdate",
    "onStepOff",
    "onStepOn",
    "onTick",
  ]);
export const profileItemComponent = <T extends ItemCustomComponent>(scope: string, component: T): T =>
  profileComponent(scope, component, [
    "onBeforeDurabilityDamage",
    "onCompleteUse",
    "onConsume",
    "onHitEntity",
    "onMineBlock",
    "onUse",
    "onUseOn",
  ]);

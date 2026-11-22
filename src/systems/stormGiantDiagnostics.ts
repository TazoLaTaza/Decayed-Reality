import { isRuntimeProfileEnabled,profileCallback } from "../core/RuntimePerformance.js";
import { GIANT_MOTION } from "./stormGiantTemporal.js";
export const GIANT_DIAGNOSTIC_VERSION = "giant-stability-2";
type Frame = {
  selfCosts?: Record<string, number>;
  destructionMs?: number;
  effects?: unknown;
  collisionContact?: unknown;
  totalExecutionMs: number;
  tick: number;
  mode: string;
  stage?: string;
  stageTicks: number;
  tickGap: number;
  updates: number;
  executionMs: number;
  pose: unknown;
  previousPose: unknown;
  jointAngles: number[][];
  previousJointAngles: number[][];
  jointVelocity: number[][];
  tip: unknown;
  surface: unknown;
  collision: string;
  command: unknown;
  velocity: unknown;
  largestJointDelta: number;
  animationTime: number;
  idlePhase: number;
  weight: number;
  ikError: number;
  reason: string;
  counts: Record<string, number>;
  costs: Record<string, number>;
};
type Trace = {
  tick: number;
  stack: { children: number }[];
  selfCosts: Record<string, number>;
  callbacks?: Map<string, (run: () => unknown) => unknown>;
  labels: string[];
  enabled: boolean;
  until: number;
  threshold: number;
  counts: Record<string, number>;
  costs: Record<string, number>;
  history: Frame[];
  spike?: { at: number; until: number; frames: Frame[] };
  lastSpike?: { at: number; frames: Frame[] };
  peakMs: number;
  last?: Frame;
};
const traces = new Map<string, Trace>();
let lastLog = -Infinity;
export const giantProfile = (key: string, tick: number, on: boolean, threshold = 50) => {
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return;
  if (on)
    traces.set(key, {
      tick: -1,
      stack: [],
      selfCosts: {},
      enabled: true,
      until: tick + 600,
      threshold,
      labels: [],
      counts: {},
      costs: {},
      history: [],
      peakMs: 0,
    });
  else traces.delete(key);
};
export const giantProfileActive = (key: string, tick: number) => {
  const t = traces.get(key);
  if (t && t.until < tick) t.enabled = false;
  return !!t?.enabled;
};
export const beginGiantProfile = (key: string, tick: number) => {
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return;
  if (!traces.has(key))
    traces.set(key, {
      tick: -1,
      stack: [],
      selfCosts: {},
      enabled: false,
      until: tick,
      threshold: 50,
      labels: [],
      counts: {},
      costs: {},
      history: [],
      peakMs: 0,
    });
  giantProfileActive(key, tick);
  const t = traces.get(key)!;
  if (t.tick === tick) return;
  t.tick = tick;
  if (t.enabled) t.counts = {};
  for (const label of t.labels) {
    t.costs[label] = 0;
    t.selfCosts[label] = 0;
  }
};
export const giantCount = (key: string, label: string, n = 1) => {
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return;
  const t = traces.get(key);
  if (t?.enabled) t.counts[label] = (t.counts[label] ?? 0) + n;
};
export const measureGiant = <T,>(key: string, label: string, run: () => T): T => {
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return run();
  const t = traces.get(key),
    runtime = isRuntimeProfileEnabled();
  if (!t) return run();
  if (!runtime && !t.enabled) {
    if (t.costs[label] === undefined) {
      t.labels.push(label);
      t.costs[label] = t.selfCosts[label] = 0;
    }
    return run();
  }
  const at = Date.now(),
    scope = { children: 0 };
  t.stack.push(scope);
  try {
    if (!runtime) return run();
    t.callbacks ??= new Map();
    let callback = t.callbacks.get(label);
    if (!callback) {
      callback = profileCallback("giant/" + key.split("/").pop() + "/" + label, (work: () => unknown) =>
        work(),
      );
      t.callbacks.set(label, callback);
    }
    return callback(run) as T;
  } finally {
    const elapsed = Date.now() - at;
    t.stack.pop();
    const parent = t.stack[t.stack.length - 1];
    if (parent) parent.children += elapsed;
    if (!t.labels.includes(label)) t.labels.push(label);
    t.costs[label] = (t.costs[label] ?? 0) + elapsed;
    t.selfCosts[label] = (t.selfCosts[label] ?? 0) + Math.max(0, elapsed - scope.children);
    if (t.enabled) t.counts[label + "Calls"] = (t.counts[label + "Calls"] ?? 0) + 1;
  }
};
export const endGiantProfile = (key: string, frame: Omit<Frame, "counts" | "costs">) => {
  if (typeof __DECAYED_DEVELOPMENT__ !== "undefined" && !__DECAYED_DEVELOPMENT__) return;
  const t = traces.get(key);
  if (!t?.enabled) return;
  t.peakMs = Math.max(t.peakMs, frame.executionMs);
  const row = { ...frame, counts: { ...t.counts }, costs: { ...t.costs }, selfCosts: { ...t.selfCosts } };
  t.last = row;
  if (
    !t.spike &&
    (frame.executionMs >= t.threshold ||
      frame.totalExecutionMs >= t.threshold ||
      frame.largestJointDelta > GIANT_MOTION.maxJointStep)
  )
    t.spike = { at: frame.tick, until: frame.tick + 8, frames: [...t.history] };
  if (t.spike) {
    t.spike.frames.push(row);
    if (frame.tick >= t.spike.until || t.spike.frames.length >= 21) {
      t.lastSpike = { at: t.spike.at, frames: t.spike.frames };
      t.spike = undefined;
      if (frame.tick - lastLog >= 100) {
        lastLog = frame.tick;
        console.warn(
          "[storm-giant-spike] " +
            JSON.stringify({
              version: GIANT_DIAGNOSTIC_VERSION,
              key,
              at: t.lastSpike.at,
              peakMs: Math.max(...t.lastSpike.frames.map((f) => f.executionMs)),
              frame: row,
            }),
        );
      }
    }
  }
  t.history.push(row);
  if (t.history.length > 12) t.history.shift();
};
export const readGiantProfile = (key: string) => {
  const t = traces.get(key);
  return t
    ? {
        enabled: t.enabled,
        until: t.until,
        tick: t.tick,
        thresholdMs: t.threshold,
        peakMs: t.peakMs,
        counts: t.enabled ? { ...t.counts } : undefined,
        costs: t.enabled ? { ...t.costs } : undefined,
        selfCosts: t.enabled ? { ...t.selfCosts } : undefined,
        last: t.last,
        spike: t.spike ?? t.lastSpike,
        history: t.history,
      }
    : undefined;
};
export const readGiantCosts = (key: string) => traces.get(key)?.costs ?? {};
export const clearGiantProfile = (key: string) => traces.delete(key);
export const readGiantSpikes = () =>
  [...traces]
    .filter(([, t]) => t.lastSpike || t.spike)
    .map(([key, t]) => ({ key, peakMs: t.peakMs, at: (t.spike ?? t.lastSpike)?.at }));

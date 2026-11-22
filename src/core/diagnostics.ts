import { system } from "@minecraft/server";
import { countRuntimeOperation } from "./RuntimePerformance.js";

export type DiagnosticLevel = "debug" | "info" | "warn" | "error";
export interface DiagnosticOptions {
  level?: DiagnosticLevel;
  cooldownTicks?: number;
  details?: Record<string, unknown>;
}
export interface DiagnosticStats {
  tick: number;
  writtenThisTick: number;
  suppressedThisTick: number;
  suppressedPending: number;
  stateEntries: number;
}
interface DiagnosticState {
  lastTick: number;
  suppressed: number;
}

const levels: Record<DiagnosticLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };
const states = new Map<string, DiagnosticState>();
const MAX_LOGS_PER_TICK = 8,
  PRUNE_INTERVAL_TICKS = 1200,
  MAX_STATE_AGE_TICKS = 12000,
  MAX_STATE_ENTRIES = 2048;
let minimumLevel: DiagnosticLevel = "warn",
  outputTick = -1,
  outputCount = 0,
  globallySuppressed = 0,
  lastPruneTick = 0,
  suppressedThisTick = 0;

const tickNow = (): number => {
  try {
    return system.currentTick;
  } catch {
    return outputTick >= 0 ? outputTick : 0;
  }
};
const safeWrite = (level: DiagnosticLevel, message: string): boolean => {
  try {
    if (level === "error") console.error(message);
    else if (level === "warn") console.warn(message);
    else console.info(message);
    return true;
  } catch {
    return false;
  }
};
const normalize = (value: unknown): string => {
  try {
    if (value instanceof Error) {
      const stack = value.stack?.split("\n").slice(0, 3).join(" | ");
      return `${value.name}: ${value.message}${stack ? ` | ${stack}` : ""}`;
    }
    if (typeof value === "string") return value;
    if (value && typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch {
        /* Fall through to String. */
      }
    }
    return String(value);
  } catch {
    return "[unprintable error]";
  }
};
const serialize = (details: Record<string, unknown> | undefined): string => {
  if (!details) return "";
  const seen = new WeakSet<object>();
  try {
    return ` | ${JSON.stringify(details, (_key, value) => {
      if (typeof value === "bigint") return `${value.toString()}n`;
      if (typeof value === "function") return `[Function ${value.name || "anonymous"}]`;
      if (typeof value === "symbol") return value.toString();
      if (typeof value === "object" && value !== null) {
        if (seen.has(value)) return "[Circular]";
        seen.add(value);
      }
      return value;
    })}`;
  } catch (error) {
    return ` | [diagnostic context unavailable: ${normalize(error)}]`;
  }
};
const sanitizeOperation = (operation: string): string =>
  operation
    .replace(/\s+at source line \d+\s*$/, " ")
    .trim()
    .slice(0, 360) || "unknown operation";
const pruneIfDue = (tick: number): void => {
  if (tick - lastPruneTick < PRUNE_INTERVAL_TICKS) return;
  lastPruneTick = tick;
  const cutoff = tick - MAX_STATE_AGE_TICKS;
  for (const [key, state] of states) if (state.lastTick < cutoff) states.delete(key);
};
const beginTick = (tick: number): void => {
  if (tick === outputTick) return;
  outputTick = tick;
  outputCount = 0;
  suppressedThisTick = 0;
  pruneIfDue(tick);
  if (globallySuppressed > 0 && levels.warn >= levels[minimumLevel] && outputCount < MAX_LOGS_PER_TICK) {
    const count = globallySuppressed;
    globallySuppressed = 0;
    if (
      safeWrite(
        "warn",
        `[DecayedReality:Diagnostics] ${count} messages were suppressed by the per-tick log limit`,
      )
    )
      outputCount++;
    else globallySuppressed += count;
  }
};
const rememberState = (key: string, state: DiagnosticState): void => {
  states.delete(key);
  while (states.size >= MAX_STATE_ENTRIES) {
    const oldest = states.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    states.delete(oldest);
  }
  states.set(key, state);
};

export const setDiagnosticLevel = (level: DiagnosticLevel): void => {
  if (level in levels) minimumLevel = level;
};
export const logDiagnostic = (
  scope: string,
  level: DiagnosticLevel,
  message: string,
  details?: Record<string, unknown>,
): boolean => {
  try {
    if (!(level in levels) || levels[level] < levels[minimumLevel]) return false;
    const tick = tickNow();
    beginTick(tick);
    if (outputCount >= MAX_LOGS_PER_TICK) {
      globallySuppressed++;
      suppressedThisTick++;
      return false;
    }
    const text = `[DecayedReality:${scope || "Runtime"}:${level.toUpperCase()}] ${message}${serialize(details)}`;
    if (!safeWrite(level, text)) return false;
    outputCount++;
    return true;
  } catch {
    return false;
  }
};
export const reportCaughtError = (
  scope: string,
  operation: string,
  error: unknown,
  options: DiagnosticOptions = {},
): void => {
  try {
    countRuntimeOperation("failedOperations");
    const level = options.level ?? "warn",
      requestedCooldown = options.cooldownTicks ?? 200,
      cooldown = Number.isFinite(requestedCooldown) ? Math.max(1, Math.floor(requestedCooldown)) : 200;
    if (!(level in levels) || levels[level] < levels[minimumLevel]) return;
    const cleanOperation = sanitizeOperation(operation),
      key = `${scope}|${cleanOperation}|${level}`,
      tick = tickNow(),
      state = states.get(key);
    if (state && tick - state.lastTick < cooldown) {
      state.suppressed++;
      return;
    }
    const suppressed = state?.suppressed ?? 0;
    const written = logDiagnostic(
      scope,
      level,
      `${cleanOperation} failed: ${normalize(error)}`,
      suppressed ? { ...options.details, suppressed } : options.details,
    );
    if (written) rememberState(key, { lastTick: tick, suppressed: 0 });
    else if (state) state.suppressed++;
  } catch {
    /* Diagnostics must never become a second failure path. */
  }
};
export const pruneDiagnosticState = (maxAgeTicks = MAX_STATE_AGE_TICKS): void => {
  const cutoff = tickNow() - Math.max(200, Math.floor(maxAgeTicks));
  for (const [key, state] of states) if (state.lastTick < cutoff) states.delete(key);
};
export const getDiagnosticStats = (): DiagnosticStats => ({
  tick: outputTick,
  writtenThisTick: outputCount,
  suppressedThisTick,
  suppressedPending: globallySuppressed,
  stateEntries: states.size,
});

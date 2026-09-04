import { system } from "@minecraft/server";
const levels = { debug: 0, info: 1, warn: 2, error: 3 };
const states = new Map();
const MAX_LOGS_PER_TICK = 8;
let minimumLevel = "warn";
let outputTick = -1;
let outputCount = 0;
let globallySuppressed = 0;
const tickNow = () => system.currentTick;
const normalize = (value) => {
    if (value instanceof Error) {
        const stack = value.stack?.split("\n").slice(0, 3).join(" | ");
        return `${value.name}: ${value.message}${stack ? ` | ${stack}` : ""}`;
    }
    return typeof value === "string" ? value : String(value);
};
const serialize = (details) => {
    if (!details)
        return "";
    const seen = new WeakSet();
    try {
        return ` | ${JSON.stringify(details, (_key, value) => {
            if (typeof value === "object" && value !== null) {
                if (seen.has(value))
                    return "[Circular]";
                seen.add(value);
            }
            return value;
        })}`;
    }
    catch (error) {
        const reason = normalize(error);
        write("warn", `[DecayedReality:Diagnostics:WARN] diagnostic context serialization failed: ${reason}`);
        return ` | [diagnostic context serialization failed: ${reason}]`;
    }
};
const write = (level, message) => {
    if (level === "error")
        console.error(message);
    else if (level === "warn")
        console.warn(message);
    else
        console.info(message);
};
export const setDiagnosticLevel = (level) => { minimumLevel = level; };
export const logDiagnostic = (scope, level, message, details) => {
    if (levels[level] < levels[minimumLevel])
        return;
    const tick = tickNow();
    if (tick !== outputTick) {
        outputTick = tick;
        outputCount = 0;
        if (globallySuppressed > 0) {
            write("warn", `[DecayedReality:Diagnostics] ${globallySuppressed} messages were suppressed by the per-tick log limit`);
            globallySuppressed = 0;
        }
    }
    if (outputCount >= MAX_LOGS_PER_TICK) {
        globallySuppressed++;
        return;
    }
    outputCount++;
    write(level, `[DecayedReality:${scope}:${level.toUpperCase()}] ${message}${serialize(details)}`);
};
export const reportCaughtError = (scope, operation, error, options = {}) => {
    const level = options.level ?? "warn", cooldown = Math.max(1, options.cooldownTicks ?? 200);
    if (levels[level] < levels[minimumLevel])
        return;
    const key = `${scope}|${operation}|${level}`, tick = tickNow(), state = states.get(key);
    if (state && tick - state.lastTick < cooldown) {
        state.suppressed++;
        return;
    }
    const suppressed = state?.suppressed ?? 0;
    states.set(key, { lastTick: tick, suppressed: 0 });
    logDiagnostic(scope, level, `${operation} failed: ${normalize(error)}`, suppressed ? { ...options.details, suppressed } : options.details);
};
export const pruneDiagnosticState = (maxAgeTicks = 12000) => {
    const cutoff = tickNow() - Math.max(200, maxAgeTicks);
    for (const [key, state] of states)
        if (state.lastTick < cutoff)
            states.delete(key);
};

import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { system, world } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";

type ConfigValue = unknown;
type ConfigRecord = Record<string, ConfigValue>;
type SlotName = "a" | "b";
interface ConfigEnvelope {
  version: 2;
  revision: number;
  checksum: string;
  payload: string;
}
interface StoreKeys {
  slots: Record<SlotName, string>;
  head: string;
}
export interface ConfigDiagnostics {
  loaded: boolean;
  dirty: boolean;
  revision: number;
  activeSlot: SlotName | null;
  keys: number;
  lastSaveError: string | null;
  legacyMigrated: boolean;
}

const LEGACY_OWNER_TAG = "decayed:config_owner",
  LEGACY_PREFIX = "dr_cfg",
  LEGACY_META = "dr_cfgn:";
const SLOT_KEYS: Record<SlotName, string> = { a: "decayed:config_store_a", b: "decayed:config_store_b" };
const HEAD_KEY = "decayed:config_store_head",
  MAX_SERIALIZED_LENGTH = 30_000;
const STORE_KEYS: StoreKeys = { slots: SLOT_KEYS, head: HEAD_KEY };
let worldReady = false;
let mem: ConfigRecord = {},
  loaded = false,
  dirty = false,
  revision = 0,
  activeSlot: SlotName | null = null,
  lastSaveError: string | null = null,
  legacyMigrated = false,
  lastLegacyScan = -999999;
const changeHandlers = new Set<(keys: readonly string[]) => void>();
const changed = (keys: readonly string[]): void => {
  for (const handler of changeHandlers)
    try {
      handler(keys);
    } catch (error) {
      reportCaughtError("Config", "invalidate configuration consumer", error);
    }
};

const validPlayer = (player: Player | undefined | null): player is Player => {
  try {
    return !!player?.isValid;
  } catch {
    return false;
  }
};
const playerHasTag = (player: Player | undefined | null, tag: string): player is Player => {
  try {
    return validPlayer(player) && player.hasTag(tag);
  } catch (error) {
    reportCaughtError("Config", "inspect legacy configuration candidate", error, { cooldownTicks: 200 });
    return false;
  }
};
const hash = (text: string): string => {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(16).padStart(8, "0");
};
const parseRecord = (payload: string): ConfigRecord | null => {
  try {
    const parsed: unknown = JSON.parse(payload);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as ConfigRecord)
      : null;
  } catch {
    return null;
  }
};
const assertJsonSafe = (value: unknown, path: string, seen: WeakSet<object>): void => {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError(`${path} must be a finite number`);
    return;
  }
  if (typeof value !== "object") throw new TypeError(`${path} contains unsupported ${typeof value}`);
  if (seen.has(value)) throw new TypeError(`${path} contains a circular reference`);
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index++) {
        if (!Object.prototype.hasOwnProperty.call(value, index))
          throw new TypeError(`${path}[${index}] is an array hole`);
        assertJsonSafe(value[index], `${path}[${index}]`, seen);
      }
      return;
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null)
      throw new TypeError(`${path} must be a plain object or array`);
    for (const [key, entry] of Object.entries(value)) assertJsonSafe(entry, `${path}.${key}`, seen);
  } finally {
    seen.delete(value);
  }
};
const readEnvelope = (slot: SlotName, keys: StoreKeys = STORE_KEYS): ConfigEnvelope | null => {
  try {
    const raw = (countRuntimeOperation("dynamicReads"), world.getDynamicProperty(keys.slots[slot]));
    if (typeof raw !== "string") return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const value = parsed as Partial<ConfigEnvelope>;
    if (
      value.version !== 2 ||
      !Number.isSafeInteger(value.revision) ||
      Number(value.revision) < 0 ||
      typeof value.payload !== "string" ||
      typeof value.checksum !== "string"
    )
      return null;
    if (hash(value.payload) !== value.checksum || !parseRecord(value.payload)) return null;
    return value as ConfigEnvelope;
  } catch (error) {
    reportCaughtError("Config", `read persistent slot ${slot}`, error, { cooldownTicks: 200 });
    return null;
  }
};
const selectEnvelope = (
  keys: StoreKeys = STORE_KEYS,
): { slot: SlotName; envelope: ConfigEnvelope } | undefined => {
  const requested = (countRuntimeOperation("dynamicReads"), world.getDynamicProperty(keys.head)),
    a = readEnvelope("a", keys),
    b = readEnvelope("b", keys);
  const candidates: Array<{ slot: SlotName; envelope: ConfigEnvelope }> = [];
  if (a) candidates.push({ slot: "a", envelope: a });
  if (b) candidates.push({ slot: "b", envelope: b });
  candidates.sort((left, right) => right.envelope.revision - left.envelope.revision);
  return (
    (typeof requested === "string"
      ? candidates.find((candidate) => candidate.slot === requested)
      : undefined) ?? candidates[0]
  );
};
const writeEnvelope = (
  slot: SlotName,
  revisionValue: number,
  payload: string,
  keys: StoreKeys = STORE_KEYS,
): void => {
  const envelope: ConfigEnvelope = { version: 2, revision: revisionValue, checksum: hash(payload), payload };
  (countRuntimeOperation("dynamicWrites"),
    world.setDynamicProperty(keys.slots[slot], JSON.stringify(envelope)));
  const verified = readEnvelope(slot, keys);
  if (!verified || verified.revision !== revisionValue)
    throw new Error(`verification failed for configuration slot ${slot}`);
  (countRuntimeOperation("dynamicWrites"), world.setDynamicProperty(keys.head, slot));
};
const initialize = (): boolean => {
  if (loaded) return true;
  if (!worldReady) return false;
  try {
    const selected = selectEnvelope();
    if (selected) {
      mem = parseRecord(selected.envelope.payload) ?? {};
      revision = selected.envelope.revision;
      activeSlot = selected.slot;
    } else {
      mem = {};
      revision = 0;
      activeSlot = null;
    }
    loaded = true;
    dirty = false;
    lastSaveError = null;
    changed(Object.keys(mem));
    return true;
  } catch (error) {
    lastSaveError = String(error);
    reportCaughtError("Config", "initialize world configuration", error, {
      level: "error",
      cooldownTicks: 100,
    });
    return false;
  }
};
const serializeRecord = (record: ConfigRecord): string => {
  assertJsonSafe(record, "configuration", new WeakSet());
  const payload = JSON.stringify(record);
  if (payload.length > MAX_SERIALIZED_LENGTH)
    throw new RangeError(`configuration is ${payload.length} characters; limit is ${MAX_SERIALIZED_LENGTH}`);
  return payload;
};
const save = (): boolean => {
  if (!loaded || !dirty) return loaded;
  try {
    if (revision >= Number.MAX_SAFE_INTEGER)
      throw new RangeError("configuration revision exhausted the safe integer range");
    const payload = serializeRecord(mem),
      nextSlot: SlotName = activeSlot === "a" ? "b" : "a",
      nextRevision = revision + 1;
    writeEnvelope(nextSlot, nextRevision, payload);
    activeSlot = nextSlot;
    revision = nextRevision;
    dirty = false;
    lastSaveError = null;
    return true;
  } catch (error) {
    lastSaveError = String(error);
    reportCaughtError("Config", "save world configuration", error, { level: "error", cooldownTicks: 100 });
    return false;
  }
};
const getPlayers = (): Player[] => {
  try {
    return (countRuntimeOperation("entityQueries"), world.getAllPlayers());
  } catch {
    return [];
  }
};
const readLegacy = (owner: Player): ConfigRecord | null => {
  try {
    const tags = owner.getTags();
    let expected = 0;
    for (const tag of tags)
      if (tag.startsWith(LEGACY_META)) {
        const value = Number(tag.slice(LEGACY_META.length));
        if (Number.isInteger(value) && value > 0) expected = value;
        break;
      }
    const parts: Array<[number, string]> = [];
    for (const tag of tags) {
      if (!tag.startsWith(LEGACY_PREFIX) || tag.startsWith(LEGACY_META)) continue;
      const separator = tag.indexOf(":");
      if (separator < 0) continue;
      const index = Number(tag.slice(LEGACY_PREFIX.length, separator));
      if (Number.isInteger(index) && index >= 0) parts.push([index, tag.slice(separator + 1)]);
    }
    if (parts.length === 0) return null;
    parts.sort((left, right) => left[0] - right[0]);
    if (
      expected > 0 &&
      (parts.length < expected || parts.slice(0, expected).some(([index], position) => index !== position))
    )
      throw new Error(`legacy configuration is missing one or more of ${expected} chunks`);
    const payload = parts
      .slice(0, expected || parts.length)
      .map(([, part]) => part)
      .join("");
    const parsed = parseRecord(payload);
    if (!parsed) throw new Error("legacy configuration JSON is invalid");
    return parsed;
  } catch (error) {
    reportCaughtError("Config", "migrate legacy player-tag configuration", error, {
      level: "error",
      cooldownTicks: 200,
    });
    return null;
  }
};
const findLegacyOwner = (): Player | undefined => {
  for (const player of getPlayers())
    try {
      if (player.hasTag(LEGACY_OWNER_TAG)) return player;
    } catch (error) {
      reportCaughtError("Config", "inspect legacy configuration owner", error);
    }
  return undefined;
};
const migrateLegacy = (candidate?: Player): boolean => {
  if (legacyMigrated || !initialize()) return legacyMigrated;
  const owner = playerHasTag(candidate, LEGACY_OWNER_TAG) ? candidate : findLegacyOwner();
  if (!owner) return false;
  legacyMigrated = true;
  if (revision > 0 || Object.keys(mem).length > 0) return true;
  const legacy = readLegacy(owner);
  if (!legacy) return true;
  mem = legacy;
  dirty = true;
  changed(Object.keys(mem));
  if (save())
    console.info(
      "[DecayedReality:Config] Migrated legacy player-tag configuration to transactional world storage",
    );
  return true;
};

try {
  world.afterEvents.worldLoad.subscribe(
    profileCallback("customComponents/config/event:WorldLoadAfterEventSignal", () => {
      worldReady = true;
      initialize();
      migrateLegacy();
    }),
  );
} catch (error) {
  reportCaughtError("Config", "subscribe to worldLoad", error, { level: "error" });
}
scheduleInterval(
  "customComponents/config",
  "critical",
  () => {
    worldReady = true;
    if (!initialize()) return;
    if (system.currentTick - lastLegacyScan >= 40 && !legacyMigrated) {
      lastLegacyScan = system.currentTick;
      migrateLegacy();
    }
    save();
  },
  20,
  140,
);

export const Config = {
  ensureOwner(player: Player): Player | null {
    initialize();
    migrateLegacy(player);
    return validPlayer(player) ? player : null;
  },
  isOwner(player: Player | undefined | null): boolean {
    try {
      return !!player?.hasTag(LEGACY_OWNER_TAG);
    } catch {
      return false;
    }
  },
  isLoaded(): boolean {
    return loaded;
  },
  onChange(handler: (keys: readonly string[]) => void): () => void {
    changeHandlers.add(handler);
    return () => {
      changeHandlers.delete(handler);
    };
  },
  get<T>(key: string, fallback: T): T {
    if (!loaded && !initialize()) return fallback;
    return Object.prototype.hasOwnProperty.call(mem, key) ? (mem[key] as T) : fallback;
  },
  has(key: string): boolean {
    return (loaded || initialize()) && Object.prototype.hasOwnProperty.call(mem, key);
  },
  set(key: string, value: ConfigValue): boolean {
    if (typeof key !== "string" || !key.trim()) {
      reportCaughtError(
        "Config",
        "set configuration value",
        new TypeError("configuration key must be non-empty"),
      );
      return false;
    }
    if (["__proto__", "prototype", "constructor"].includes(key)) {
      reportCaughtError("Config", `set ${key}`, new TypeError("reserved configuration key"));
      return false;
    }
    if (!loaded && !initialize()) return false;
    try {
      const next = { ...mem, [key]: value };
      serializeRecord(next);
      mem = next;
      dirty = true;
      changed([key]);
      return true;
    } catch (error) {
      reportCaughtError("Config", `set ${key}`, error, { level: "error" });
      return false;
    }
  },
  apply(values: Readonly<ConfigRecord>): boolean {
    if (!loaded && !initialize()) return false;
    const keys = Object.keys(values);
    if (!keys.length) return true;
    const previous = mem,
      wasDirty = dirty;
    try {
      for (const key of keys)
        if (!key.trim() || ["__proto__", "prototype", "constructor"].includes(key))
          throw new TypeError("invalid configuration key");
      const next = { ...mem, ...values };
      serializeRecord(next);
      const nextSlot: SlotName = activeSlot === "a" ? "b" : "a",
        slotValue = (countRuntimeOperation("dynamicReads"), world.getDynamicProperty(SLOT_KEYS[nextSlot])),
        headValue = (countRuntimeOperation("dynamicReads"), world.getDynamicProperty(HEAD_KEY));
      mem = next;
      dirty = true;
      if (!save()) {
        mem = previous;
        dirty = wasDirty;
        (countRuntimeOperation("dynamicWrites"), world.setDynamicProperty(SLOT_KEYS[nextSlot], slotValue));
        (countRuntimeOperation("dynamicWrites"), world.setDynamicProperty(HEAD_KEY, headValue));
        return false;
      }
      changed(keys);
      return true;
    } catch (error) {
      mem = previous;
      dirty = wasDirty;
      reportCaughtError("Config", "apply configuration transaction", error, { level: "error" });
      return false;
    }
  },
  delete(key: string): boolean {
    if (!loaded && !initialize()) return false;
    if (!Object.prototype.hasOwnProperty.call(mem, key)) return true;
    const next = { ...mem };
    delete next[key];
    mem = next;
    dirty = true;
    changed([key]);
    return true;
  },
  flush(): boolean {
    return save();
  },
  reload(): ConfigRecord {
    if (dirty && !save()) return mem;
    const keys = Object.keys(mem);
    loaded = false;
    mem = {};
    revision = 0;
    activeSlot = null;
    initialize();
    changed(keys);
    return mem;
  },
  keys(): string[] {
    return loaded || initialize() ? Object.keys(mem) : [];
  },
  entries(): Array<[string, ConfigValue]> {
    return loaded || initialize() ? Object.entries(mem) : [];
  },
  resetPrefix(prefix: string): boolean {
    if (!loaded && !initialize()) return false;
    let changed = false;
    const next = { ...mem };
    for (const key of Object.keys(next))
      if (key.startsWith(prefix)) {
        delete next[key];
        changed = true;
      }
    if (changed) {
      const removed = Object.keys(mem).filter((key) => key.startsWith(prefix));
      mem = next;
      dirty = true;
      for (const handler of changeHandlers)
        try {
          handler(removed);
        } catch (error) {
          reportCaughtError("Config", "invalidate reset configuration", error);
        }
    }
    return changed;
  },
  diagnostics(): ConfigDiagnostics {
    return {
      loaded,
      dirty,
      revision,
      activeSlot,
      keys: Object.keys(mem).length,
      lastSaveError,
      legacyMigrated,
    };
  },
};

/** Exercises the transactional codec against isolated world properties. */
export const testConfigTransactionFallback = (): boolean => {
  const keys: StoreKeys = {
    slots: { a: "decayed:test_config_a", b: "decayed:test_config_b" },
    head: "decayed:test_config_head",
  };
  try {
    const first = JSON.stringify({ probe: "first" }),
      second = JSON.stringify({ probe: "second" });
    writeEnvelope("a", 1, first, keys);
    writeEnvelope("b", 2, second, keys);
    (countRuntimeOperation("dynamicWrites"), world.setDynamicProperty(keys.slots.b, "{corrupt"));
    const selected = selectEnvelope(keys);
    return selected?.slot === "a" && parseRecord(selected.envelope.payload)?.probe === "first";
  } finally {
    (countRuntimeOperation("dynamicWrites"), world.setDynamicProperty(keys.slots.a, undefined));
    (countRuntimeOperation("dynamicWrites"), world.setDynamicProperty(keys.slots.b, undefined));
    (countRuntimeOperation("dynamicWrites"), world.setDynamicProperty(keys.head, undefined));
  }
};

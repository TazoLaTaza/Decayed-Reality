import { world } from "@minecraft/server";

const STORE_KEY = "decayed_cfg_v1";

let _cfg = null;      // object cache
let _lastRaw = null;  // to avoid needless re-parse

function safeGetRaw() {
  try {
    return world.getDynamicProperty(STORE_KEY);
  } catch {
    return undefined;
  }
}

function safeSetRaw(raw) {
  try {
    world.setDynamicProperty(STORE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

function ensureLoaded() {
  if (_cfg !== null) return;

  const raw = safeGetRaw();
  _lastRaw = typeof raw === "string" ? raw : null;

  if (typeof raw !== "string" || !raw.trim()) {
    _cfg = {};
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    _cfg = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    _cfg = {};
  }
}

function persist() {
  if (_cfg === null) _cfg = {};
  const raw = JSON.stringify(_cfg);

  // Try write; if it fails, we still keep it in memory (session-only).
  safeSetRaw(raw);
  _lastRaw = raw;
}

export const Config = {
  /** Returns override if present, else defaultValue. */
  get(key, defaultValue) {
    ensureLoaded();
    const v = _cfg[key];
    return v === undefined ? defaultValue : v;
  },

  has(key) {
    ensureLoaded();
    return _cfg[key] !== undefined;
  },

  set(key, value) {
    ensureLoaded();
    _cfg[key] = value;
    persist();
  },

  reset(key) {
    ensureLoaded();
    delete _cfg[key];
    persist();
  },

  resetPrefix(prefix) {
    ensureLoaded();
    for (const k of Object.keys(_cfg)) {
      if (k.startsWith(prefix)) delete _cfg[k];
    }
    persist();
  },

  /** Optional: forces re-read next access (useful if something else edits STORE_KEY). */
  refresh() {
    _cfg = null;
    _lastRaw = null;
  }
};

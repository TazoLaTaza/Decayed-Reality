
import { world } from "@minecraft/server";

const KEY = "decayed:config_json";
let cacheObj = null;

function load() {
  if (cacheObj) return cacheObj;
  try {
    const raw = world.getDynamicProperty(KEY);
    if (typeof raw === "string" && raw.length) {
      cacheObj = JSON.parse(raw);
      if (cacheObj && typeof cacheObj === "object") return cacheObj;
    }
  } catch {}
  cacheObj = {};
  return cacheObj;
}

function save(obj) {
  cacheObj = obj;
  try {
    world.setDynamicProperty(KEY, JSON.stringify(obj));
  } catch {
    // If this fails, your dynamic property is not registered or size is too small.
  }
}

export const Config = {
  get(key, fallback) {
    const obj = load();
    return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : fallback;
  },

  set(key, value) {
    const obj = load();
    obj[key] = value;
    save(obj);
  },

  has(key) {
    const obj = load();
    return Object.prototype.hasOwnProperty.call(obj, key);
  },

  resetPrefix(prefix) {
    const obj = load();
    let changed = false;
    for (const k of Object.keys(obj)) {
      if (k.startsWith(prefix)) {
        delete obj[k];
        changed = true;
      }
    }
    if (changed) save(obj);
  }
};

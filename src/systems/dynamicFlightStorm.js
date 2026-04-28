import { system } from "@minecraft/server";
import { cache } from "./cache";

const TICK_INTERVAL = 2;
const GROUND_SCAN_TICKS = 80;
const GROUND_RADIUS = 5;
const BASE_HEIGHT = 10;
const HIGH_HEIGHT = 20;
const SKIN_EXCLUDE = 2;
const DEBUG_TAG = "storm_dynamicflight_debug";

const MAX_UP_IMPULSE = 0.14;
const MAX_DOWN_IMPULSE = 0;
const IMPULSE_GAIN = 0.015;
const IMPULSE_DAMP = 0.4;
const MIN_DELTA = 0.12;

const states = new Map();

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function hasFamily(entity, family) {
  try {
    return !!entity?.getComponent("minecraft:type_family")?.hasTypeFamily?.(family);
  } catch {
    return false;
  }
}

function getSkinId(entity) {
  try {
    return entity.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
}

function getVariant(entity) {
  try {
    return entity.getComponent("minecraft:variant")?.value ?? 0;
  } catch {
    return 0;
  }
}

function isSolidGround(block) {
  const id = block?.typeId ?? "";
  if (!id || id === "minecraft:air" || id === "minecraft:water" || id === "minecraft:flowing_water" || id === "minecraft:lava" || id === "minecraft:flowing_lava") return false;
  return true;
}

function scanGroundY(dragon) {
  const dim = dragon.dimension;
  const base = dragon.location;
  const x0 = Math.floor(base.x);
  const z0 = Math.floor(base.z);
  const yTop = Math.floor(base.y);
  const yMin = Math.max(dim.heightRange?.min ?? -64, yTop - 96);
  let bestY = yMin;
  let found = false;
  for (let dx = -GROUND_RADIUS; dx <= GROUND_RADIUS; dx++) {
    for (let dz = -GROUND_RADIUS; dz <= GROUND_RADIUS; dz++) {
      if (dx * dx + dz * dz > GROUND_RADIUS * GROUND_RADIUS) continue;
      for (let y = yTop; y >= yMin; y--) {
        let b;
        try {
          b = dim.getBlock({ x: x0 + dx, y, z: z0 + dz });
        } catch {
          continue;
        }
        if (!isSolidGround(b)) continue;
        if (y > bestY) bestY = y;
        found = true;
        break;
      }
    }
  }
  return found ? bestY : Math.floor(base.y) - BASE_HEIGHT;
}

function getState(dragon) {
  let st = states.get(dragon.id);
  if (st) return st;
  st = {
    lastScanTick: -99999,
    groundY: Math.floor(dragon.location.y) - BASE_HEIGHT,
    targetY: dragon.location.y,
    impulseY: 0,
    active: false,
  };
  states.set(dragon.id, st);
  return st;
}

function debugLine(dragon, st) {
  try {
    const tags = dragon.getTags?.() ?? [];
    let enabled = false;
    for (let i = 0; i < tags.length; i++) if (tags[i] === DEBUG_TAG) enabled = true;
    if (!enabled) return;
    const msg = `DF active:${st.active ? "true" : "false"} gY:${st.groundY.toFixed(1)} tY:${st.targetY.toFixed(1)} cY:${dragon.location.y.toFixed(1)}`;
    for (const p of cache.players || []) {
      if (!p?.isValid?.() || p.dimension.id !== dragon.dimension.id) continue;
      const dx = p.location.x - dragon.location.x;
      const dz = p.location.z - dragon.location.z;
      if (dx * dx + dz * dz > 220 * 220) continue;
      try { p.onScreenDisplay?.setActionBar?.(msg); } catch {}
    }
  } catch {}
}

system.runInterval(() => {
  const now = system.currentTick;
  const seen = new Set();
  for (const dragon of cache.dragons || []) {
    if (!dragon?.isValid?.() || dragon.typeId !== "minecraft:ender_dragon") continue;
    if (!hasFamily(dragon, "main_wither_storm")) continue;
    if (getSkinId(dragon) === SKIN_EXCLUDE) continue;
    seen.add(dragon.id);
    const st = getState(dragon);
    if (now - st.lastScanTick >= GROUND_SCAN_TICKS) {
      st.groundY = scanGroundY(dragon);
      st.lastScanTick = now;
    }
    const variant = getVariant(dragon);
    st.targetY = st.groundY + (variant > 20 ? HIGH_HEIGHT : BASE_HEIGHT);
    const dy = st.targetY - dragon.location.y;
    st.active = Math.abs(dy) > MIN_DELTA;
    if (!st.active) {
      st.impulseY *= 0.7;
      debugLine(dragon, st);
      continue;
    }
    const desired = clamp(dy * IMPULSE_GAIN, MAX_DOWN_IMPULSE, MAX_UP_IMPULSE);
    st.impulseY = lerp(st.impulseY, desired, IMPULSE_DAMP);
    st.impulseY = clamp(st.impulseY, MAX_DOWN_IMPULSE, MAX_UP_IMPULSE);
    try {
      dragon.applyImpulse({ x: 0, y: st.impulseY, z: 0 });
    } catch {}
    debugLine(dragon, st);
  }
  if (states.size > 256 || now % 400 === 0) {
    for (const id of states.keys()) if (!seen.has(id)) states.delete(id);
  }
}, TICK_INTERVAL);

function lerp(a, b, t) {
  return a + (b - a) * t;
}


/**
 * core/world.js — Centralized World Access Layer
 * 
 * Single source of truth for lazy-initialized world resources.
 * All scoreboard and dimension lookups go through here.
 * Every getter is safe to call at any time — returns null/0 if
 * the world isn't ready yet, then caches on first success.
 */
import { world, system } from "@minecraft/server";

// ─── Scoreboard ──────────────────────────────────────────
let _sb = null;

/** Lazily resolve and cache the world scoreboard. */
export function scoreboard() {
  if (!_sb) try { _sb = world.scoreboard; } catch {}
  return _sb;
}

/** Get or create a scoreboard objective by name. */
export function sbObj(name) {
  const sb = scoreboard();
  if (!sb) return null;
  let o = sb.getObjective(name);
  if (!o) try { o = sb.addObjective(name, name); } catch {}
  return o;
}

/** Read a score. Returns 0 on any failure. */
export function sbGet(entity, name) {
  const o = sbObj(name);
  if (!o || !entity) return 0;
  try { return (o.getScore(entity) ?? 0) | 0; } catch { return 0; }
}

/** Write a score. Silently fails if unavailable. */
export function sbSet(entity, name, value) {
  const o = sbObj(name);
  if (!o || !entity) return;
  try { o.setScore(entity, value | 0); } catch {}
}

/** Increment a score by delta. */
export function sbAdd(entity, name, delta) {
  sbSet(entity, name, sbGet(entity, name) + (delta | 0));
}

// ─── Dimensions ──────────────────────────────────────────

/**
 * Returns all loaded dimensions: the three vanilla ones plus any custom
 * dimensions discovered dynamically from where players currently are.
 * Works with ANY mod's custom dimensions — no hardcoded custom IDs needed.
 */
let _dimsCache = null;
let _dimsCacheTick = -1;

export function dimensions() {
  const tick = system.currentTick;
  if (_dimsCache && tick - _dimsCacheTick < 40) return _dimsCache;
  
  const seen = new Set();
  const dims = [];
  // Always include vanilla three
  for (const id of ["overworld", "nether", "the_end"]) {
    try {
      const d = world.getDimension(id);
      if (d) { seen.add(d.id); dims.push(d); }
    } catch {}
  }
  // Discover any custom dimensions dynamically from players
  try {
    for (const p of world.getAllPlayers()) {
      try {
        const d = p.dimension;
        if (d && !seen.has(d.id)) { seen.add(d.id); dims.push(d); }
      } catch {}
    }
  } catch {}
  
  _dimsCache = dims;
  _dimsCacheTick = tick;
  return dims;
}

let _playerDimsCache = null;
let _playerDimsCacheTick = -1;

export function playerDimensions() {
  const tick = system.currentTick;
  if (_playerDimsCache && tick - _playerDimsCacheTick < 20) return _playerDimsCache;
  
  const seen = new Set();
  const dims = [];
  try {
    for (const p of world.getAllPlayers()) {
      try {
        const d = p.dimension;
        if (d && !seen.has(d.id)) { seen.add(d.id); dims.push(d); }
      } catch {}
    }
  } catch {}
  
  _playerDimsCache = dims;
  _playerDimsCacheTick = tick;
  return dims;
}

let _ow = null;

/** Lazily resolve the overworld dimension. */
export function overworld() {
  if (!_ow) try { _ow = world.getDimension("overworld"); } catch {}
  return _ow;
}

import { system, world } from "@minecraft/server";
import { cache } from "./cache.js";
import { Config } from "../customComponents/config.js";
import { stepTerrainImpulse, TERRAIN_FLIGHT_DEFAULTS } from "./stormHuntFlight.js";

const DEF = {
  enabled: true,
  tickInterval: 2,
  configRefreshInterval: 40,
  fallbackRefreshInterval: 60,
  cleanupInterval: 240,
  maxEntitiesPerTick: 10,
};

const states = new Map();
const fallback = { tick: -999999, list: [] };
let cfgTick = -999999, cfgMemo = null, cursor = 0;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const num = (v, d) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : d;
};
const int = (v, d) => Math.floor(num(v, d));

function cfg() {
  const tick = system.currentTick;
  if (cfgMemo && tick - cfgTick < cfgMemo.configRefreshInterval) return cfgMemo;
  cfgTick = tick;
  const f = TERRAIN_FLIGHT_DEFAULTS;
  cfgMemo = {
    enabled: Config.get("flight.enabled", DEF.enabled) !== false,
    tickInterval: clamp(int(Config.get("flight.tick_interval", DEF.tickInterval), DEF.tickInterval), 1, 40),
    configRefreshInterval: clamp(int(Config.get("flight.config_refresh_interval", DEF.configRefreshInterval), DEF.configRefreshInterval), 10, 400),
    fallbackRefreshInterval: clamp(int(Config.get("flight.fallback_refresh_interval", DEF.fallbackRefreshInterval), DEF.fallbackRefreshInterval), 20, 600),
    cleanupInterval: clamp(int(Config.get("flight.cleanup_interval", DEF.cleanupInterval), DEF.cleanupInterval), 60, 1200),
    maxEntitiesPerTick: clamp(int(Config.get("flight.max_entities_per_tick", DEF.maxEntitiesPerTick), DEF.maxEntitiesPerTick), 1, 40),
    terrain: {
      minClearance: Math.max(8, num(Config.get("flight.min_clearance", f.minClearance), f.minClearance)),
      closeClearance: Math.max(8, num(Config.get("flight.close_clearance", f.closeClearance), f.closeClearance)),
      midClearance: Math.max(8, num(Config.get("flight.mid_clearance", f.midClearance), f.midClearance)),
      farClearance: Math.max(8, num(Config.get("flight.far_clearance", f.farClearance), f.farClearance)),
      roamClearance: Math.max(8, num(Config.get("flight.roam_clearance", f.roamClearance), f.roamClearance)),
      closeDistance: num(Config.get("flight.close_distance", f.closeDistance), f.closeDistance),
      midDistance: num(Config.get("flight.mid_distance", f.midDistance), f.midDistance),
      farDistance: num(Config.get("flight.far_distance", f.farDistance), f.farDistance),
      scanRadius: num(Config.get("flight.scan_radius", f.scanRadius), f.scanRadius),
      scanDepth: num(Config.get("flight.scan_depth", f.scanDepth), f.scanDepth),
      scanUp: num(Config.get("flight.scan_up", f.scanUp), f.scanUp),
      scanInterval: int(Config.get("flight.scan_interval", f.scanInterval), f.scanInterval),
      hoverAmplitude: num(Config.get("flight.hover_amplitude", f.hoverAmplitude), f.hoverAmplitude),
      hoverPeriod: num(Config.get("flight.hover_period", f.hoverPeriod), f.hoverPeriod),
      swayAmplitude: num(Config.get("flight.sway_amplitude", f.swayAmplitude), f.swayAmplitude),
      climbSpeed: num(Config.get("flight.max_climb_speed", f.climbSpeed), f.climbSpeed),
      fallSpeed: num(Config.get("flight.max_fall_speed", f.fallSpeed), f.fallSpeed),
      aggressiveBonus: num(Config.get("flight.ai.aggressive_bonus", f.aggressiveBonus), f.aggressiveBonus),
      defensiveBonus: num(Config.get("flight.ai.defensive_bonus", f.defensiveBonus), f.defensiveBonus),
      siegeBonus: num(Config.get("flight.ai.siege_bonus", f.siegeBonus), f.siegeBonus),
      commandedBonus: num(Config.get("flight.phase.commanded_bonus", f.commandedBonus), f.commandedBonus),
      hugeBonus: num(Config.get("flight.phase.huge_bonus", f.hugeBonus), f.hugeBonus),
      devourBonus: num(Config.get("flight.phase.devour_bonus", f.devourBonus), f.devourBonus),
      emergencyTeleport: Config.get("flight.emergency_teleport.enabled", f.emergencyTeleport) === true,
      emergencyTeleportCooldown: int(Config.get("flight.emergency_teleport.cooldown", f.emergencyTeleportCooldown), f.emergencyTeleportCooldown),
      emergencyClearance: num(Config.get("flight.emergency_clearance", f.emergencyClearance), f.emergencyClearance),
      emergencyLiftSpeed: num(Config.get("flight.emergency_lift_speed", f.emergencyLiftSpeed), f.emergencyLiftSpeed),
    },
  };
  return cfgMemo;
}

function valid(e) {
  try {
    const v = e?.isValid;
    return typeof v === "function" ? !!v.call(e) : v !== false && !!e;
  } catch {
    return false;
  }
}

function hasFamily(e, family) {
  try { return !!e.getComponent("minecraft:type_family")?.hasTypeFamily?.(family); } catch { return false; }
}

function getDims() {
  const dims = [], seen = new Set();
  const add = (d) => {
    if (!d || seen.has(d.id)) return;
    seen.add(d.id);
    dims.push(d);
  };
  for (const p of cache.players || []) {
    try { add(p.dimension); } catch {}
  }
  try {
    for (const p of world.getAllPlayers()) add(p.dimension);
  } catch {}
  for (const id of ["overworld", "nether", "the_end"]) {
    try { add(world.getDimension(id)); } catch {}
  }
  return dims;
}

function includeEntity(e) {
  if (!valid(e)) return false;
  if (e.typeId === "decayed:commanded_wither") return true;
  if (e.typeId === "decayed:wither_storm") return true;
  if (e.typeId === "minecraft:ender_dragon") return false;
  return hasFamily(e, "wither_storm") && e.typeId !== "minecraft:ender_dragon";
}

function collectFallback(c) {
  const tick = system.currentTick;
  if (tick - fallback.tick < c.fallbackRefreshInterval) return fallback.list;
  fallback.tick = tick;
  const out = [], used = new Set();
  for (const dim of getDims()) {
    for (const type of ["decayed:commanded_wither", "decayed:wither_storm"]) {
      let list = [];
      try { list = dim.getEntities({ type }); } catch { list = []; }
      for (const e of list) {
        if (!includeEntity(e) || used.has(e.id)) continue;
        used.add(e.id);
        out.push(e);
      }
    }
  }
  fallback.list = out;
  return out;
}

function collect(c) {
  const out = [], used = new Set();
  for (const e of cache.commandedWithers || []) {
    if (!includeEntity(e) || used.has(e.id)) continue;
    used.add(e.id);
    out.push(e);
  }
  for (const e of collectFallback(c)) {
    if (!includeEntity(e) || used.has(e.id)) continue;
    used.add(e.id);
    out.push(e);
  }
  return out;
}

function nearestTarget(e) {
  let best = null, bestD2 = Infinity;
  for (const p of cache.players || []) {
    if (!valid(p) || p.dimension.id !== e.dimension.id) continue;
    const dx = p.location.x - e.location.x, dz = p.location.z - e.location.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = p;
    }
  }
  return best ? { entity: best, anchor: best.location, distance: Math.sqrt(bestD2) } : null;
}

function modeFor(e, target) {
  try {
    const a = Number(e.getDynamicProperty("q_last_action") ?? -1);
    if (a === 1) return "defensive";
    if (a === 2) return "siege";
    if (a === 0) return "aggressive";
  } catch {}
  if (!target) return "roam";
  if (target.distance <= 90) return "aggressive";
  if (target.distance > 700) return "travel";
  return "siege";
}

function stateFor(e) {
  let st = states.get(e.id);
  if (st) return st;
  st = { flight: null, lastSeenTick: system.currentTick };
  states.set(e.id, st);
  return st;
}

function cleanup(seen, c) {
  const tick = system.currentTick;
  if (tick % c.cleanupInterval !== 0 && states.size < 320) return;
  for (const [id, st] of states) {
    if (!seen.has(id) && tick - st.lastSeenTick > c.cleanupInterval) states.delete(id);
  }
}

system.runInterval(() => {
  const c = cfg();
  if (!c.enabled) return;
  const tick = system.currentTick;
  if (tick % c.tickInterval !== 0) return;
  const ents = collect(c);
  if (!ents.length) {
    cleanup(new Set(), c);
    cursor = 0;
    return;
  }
  if (cursor >= ents.length) cursor = 0;
  const seen = new Set();
  const budget = Math.min(c.maxEntitiesPerTick, ents.length);
  for (let i = 0; i < budget; i++) {
    const e = ents[(cursor + i) % ents.length];
    if (!includeEntity(e)) continue;
    const st = stateFor(e);
    st.lastSeenTick = tick;
    seen.add(e.id);
    const target = nearestTarget(e);
    const mode = modeFor(e, target);
    const loc = e.location;
    const anchor = target?.anchor ?? { x: loc.x, y: loc.y, z: loc.z + 1 };
    const dir = { x: anchor.x - loc.x, z: anchor.z - loc.z };
    try {
      stepTerrainImpulse(e, st, {
        tick,
        mode,
        target,
        anchor,
        distance: target?.distance ?? Infinity,
        dir,
        config: c.terrain,
      });
    } catch {}
  }
  cursor = (cursor + budget) % ents.length;
  cleanup(seen, c);
}, 1);

import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isWitherStormFamily } from "../core/stormIdentity.js";
import { stormA1CombatDisabled } from "./stormTentacleCondition.js";
import { scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system, type Entity, type Vector3, type BlockRaycastHit } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { TENTACLE_CHANNELS, isTentacleDebugActive, isTentacleManaged, setTentacleActions } from "./tentacleControl.js";

import { queueTentacleObstruction, selectContactOwner } from "./tentacleContact.js";
import { requestLegacyTentacleExplosion } from "./legacyTentacleExplosion.js";

const PROP = "decayed:tentacle_attack",
  SHOCK = "decayed:shockwave",
  DISABLE_EV = "decayed:tentacle_attack_disable";
let sourceCursor=0,commandedCursor=0;
const obsCache = new Map<string, { t: number; o: boolean }>(),
  nextOk = new Map<string, Map<number, number>>(),
  disH = new Map<string, number>(),
  rep = new Map<string, { last: number; streak: number }>(),
  underOk = new Map<string, number>(),
  cmdOk = new Map<string, number>(),
  bigPhaseOk = new Map<string, number>();
const abs = (n: number): number => (n < 0 ? -n : n),
  clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v),
  sq = (n: number): number => n * n;
const num = (v: unknown, f: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : f;
};
const gN = (k: string, f: number, a = -1e9, b = 1e9): number => clamp(num(Config.get(k, f), f), a, b);
const gI = (k: string, f: number, a = -1e9, b = 1e9): number => Math.floor(gN(k, f, a, b));
const gB = (k: string, f: boolean): boolean => {
  const v: unknown = Config.get(k, f);
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v.toLowerCase() === "true";
  return f;
};

const DEF = {
  check_interval: 6,
  player_outer_radius: 60,
  player_inner_radius: 15,
  player_inner_below_radius: 2,
  allow_mobs: false,
  mob_outer_radius: 70,
  mob_inner_radius: 18,
  max_below_hard: 40,
  max_above: 60,
  below_bias_start: 4,
  below_bias_strong: 10,
  shockwave_ring_radius: 22, // used as A-center radius (old feel)
  reset_ticks: 20 * 4,
  cooldown_a12: 20 * 4,
  cooldown_a_other: 20 * 6,
  cooldown_b: 20 * 15,
  cooldown_cmd: 20 * 10,
  max_repeat: 2,
  near_player_nudge: 2.5,
  cmd_max_y_offset: -1.2,
  cmd_min_mark: 20,
  big_phase_enabled: true,
  big_phase_close_radius: 46,
  big_phase_tentacle_cooldown: 20 * 15,
  a_variant_min: 1,
  a_variant_max: 5,
  b_variant_min: 7,
  b_variant_max: 12,
  siege_selfdefense_radius: 10,
  expl_aggressive: 2,
  expl_defensive: 4,
  expl_siege: 3,
  expl_breaks_blocks: true,
};
const cfg = { ...DEF, r2: {} as Record<string, number> };

function reload() {
  cfg.check_interval = gI(
    "tentacles.check_interval",
    DEF.check_interval,
    1,
    80
  );
  cfg.player_outer_radius = gN(
    "tentacles.player_outer_radius",
    DEF.player_outer_radius,
    8,
    500
  );
  cfg.player_inner_radius = gN(
    "tentacles.player_inner_radius",
    DEF.player_inner_radius,
    0,
    200
  );
  cfg.player_inner_below_radius = gN(
    "tentacles.player_inner_below_radius",
    DEF.player_inner_below_radius,
    0,
    200
  );
  cfg.allow_mobs = gB("tentacles.allow_mobs", DEF.allow_mobs);
  cfg.mob_outer_radius = gN(
    "tentacles.mob_outer_radius",
    DEF.mob_outer_radius,
    4,
    400
  );
  cfg.mob_inner_radius = gN(
    "tentacles.mob_inner_radius",
    DEF.mob_inner_radius,
    0,
    200
  );
  cfg.max_below_hard = gN(
    "tentacles.max_below_hard",
    DEF.max_below_hard,
    8,
    600
  );
  cfg.max_above = gN("tentacles.max_above", DEF.max_above, 8, 600);
  cfg.below_bias_start = gN(
    "tentacles.below_bias_start",
    DEF.below_bias_start,
    0,
    200
  );
  cfg.below_bias_strong = gN(
    "tentacles.below_bias_strong",
    DEF.below_bias_strong,
    0,
    300
  );
  cfg.shockwave_ring_radius = gN(
    "tentacles.shockwave_ring_radius",
    DEF.shockwave_ring_radius,
    2,
    120
  );
  cfg.reset_ticks = gI("tentacles.reset_ticks", DEF.reset_ticks, 1, 4000);
  cfg.cooldown_a12 = gI("tentacles.cooldown_a12", DEF.cooldown_a12, 0, 4000);
  cfg.cooldown_a_other = gI(
    "tentacles.cooldown_a_other",
    DEF.cooldown_a_other,
    0,
    4000
  );
  cfg.cooldown_b = gI("tentacles.cooldown_b", DEF.cooldown_b, 0, 8000);
  cfg.cooldown_cmd = gI("tentacles.cooldown_cmd", DEF.cooldown_cmd, 0, 8000);
  cfg.max_repeat = gI("tentacles.max_repeat", DEF.max_repeat, 1, 10);
  cfg.near_player_nudge = gN(
    "tentacles.near_player_nudge",
    DEF.near_player_nudge,
    0,
    30
  );
  cfg.cmd_max_y_offset = gN(
    "tentacles.cmd_max_y_offset",
    DEF.cmd_max_y_offset,
    -60,
    20
  );
  cfg.cmd_min_mark = gI("tentacles.cmd_min_mark", DEF.cmd_min_mark, 0, 200);
  cfg.big_phase_enabled = gB(
    "tentacles.big_phase_enabled",
    DEF.big_phase_enabled
  );
  cfg.big_phase_close_radius = gN(
    "tentacles.big_phase_close_radius",
    DEF.big_phase_close_radius,
    2,
    100
  );
  cfg.big_phase_tentacle_cooldown = gI(
    "tentacles.big_phase_tentacle_cooldown",
    DEF.big_phase_tentacle_cooldown,
    20,
    8000
  );
  cfg.a_variant_min = gI("tentacles.a_variant_min", DEF.a_variant_min, 0, 100);
  cfg.a_variant_max = gI("tentacles.a_variant_max", DEF.a_variant_max, 0, 100);
  cfg.b_variant_min = gI("tentacles.b_variant_min", DEF.b_variant_min, 0, 100);
  cfg.b_variant_max = gI("tentacles.b_variant_max", DEF.b_variant_max, 0, 100);
  cfg.siege_selfdefense_radius = gN(
    "tentacles.siege_selfdefense_radius",
    DEF.siege_selfdefense_radius,
    1,
    80
  );
  cfg.expl_aggressive = gI(
    "tentacles.expl_aggressive",
    DEF.expl_aggressive,
    0,
    12
  );
  cfg.expl_defensive = gI(
    "tentacles.expl_defensive",
    DEF.expl_defensive,
    0,
    12
  );
  cfg.expl_siege = gI("tentacles.expl_siege", DEF.expl_siege, 0, 12);
  cfg.expl_breaks_blocks = gB(
    "tentacles.expl_breaks_blocks",
    DEF.expl_breaks_blocks
  );

  cfg.r2.po = sq(cfg.player_outer_radius);
  cfg.r2.pi = sq(cfg.player_inner_radius);
  cfg.r2.pib = sq(cfg.player_inner_below_radius);
  cfg.r2.mo = sq(cfg.mob_outer_radius);
  cfg.r2.mi = sq(cfg.mob_inner_radius);
  cfg.r2.siege = sq(cfg.siege_selfdefense_radius);
}
reload();
scheduleInterval("systems/tentacleattacks","gameplay",reload, 40);

const deg2rad = (d: number): number => d * (Math.PI / 180);
function getYaw(st: Entity): number {
  // rotation.y if present; else view dir
  try {
    const r = st.getRotation?.();
    if (r && typeof r.y === "number") return deg2rad(r.y);
  } catch(error){reportCaughtError("systems/tentacleattacks","const r = st.getRotation?.(); if (r && typeof r.y === \"number\") return deg2rad(r.y); at source line 232",error);}
  try {
    const v = st.getViewDirection();
    const l = Math.hypot(v.x, v.z) || 1;
    return Math.atan2(v.z / l, v.x / l);
  } catch(error){reportCaughtError("systems/tentacleattacks","const v = st.getViewDirection(); const l = Math.hypot(v.x, v.z) || 1; return Math.atan2(v.z / l, v.x / l); at source line 237",error);}
  return 0;
}
function dirLocal(yaw: number, deg: number, off = 0): { x: number; z: number } {
  const fx = Math.cos(yaw),
    fz = Math.sin(yaw),
    rx = -fz,
    rz = fx;
  const a = deg2rad((deg + off) % 360),
    c = Math.cos(a),
    s = Math.sin(a);
  return { x: fx * c + rx * s, z: fz * c + rz * s };
}
interface AttackArea {
  val: number;
  ev: string;
  c: Vector3;
  r: number;
  r2: number;
}
function makeArea(stLoc: Vector3, yaw: number, deg: number, cR: number, r: number, val: number, ev: string, off = 0): AttackArea {
  const d = dirLocal(yaw, deg, off);
  return {
    val,
    ev,
    c: { x: stLoc.x + d.x * cR, y: stLoc.y, z: stLoc.z + d.z * cR },
    r,
    r2: r * r,
  };
}
function dist2xz(a: Vector3, b: Vector3): number {
  const dx = a.x - b.x,
    dz = a.z - b.z;
  return dx * dx + dz * dz;
}
function passY(pY: number, sY: number): boolean {
  const dy = pY - sY;
  return !(dy < -cfg.max_below_hard || dy > cfg.max_above);
}

const setTent = (st: Entity, v: number, ev: string): boolean => {
  if (isTentacleDebugActive(st) || (v === 1 && stormA1CombatDisabled(st))) return false;
  if (!isSkin1(st) || (st as any).getProperty?.(PROP) === undefined) return false;
  if (isTentacleManaged(st, "destroyer_a1")) {
    const owner = TENTACLE_CHANNELS[v - 1];
    if (!owner || isTentacleManaged(st, owner)) return false;
    setTentacleActions(st, { [owner]: "attack" }, cfg.reset_ticks);
    return true;
  }
  if (ev) st.triggerEvent(ev);
  else if ((st as any).getProperty?.(PROP) !== v) (st as any).setProperty?.(PROP, v);
  return true;
};

const scheduleDisable = (st: Entity): void => {
  if (isTentacleManaged(st, "destroyer_a1")) return;
  const id = st.id, prev = disH.get(id);
  if (prev !== undefined) clearScheduledRun(prev);
  disH.set(id, deferTimeout("systems/tentacleattacks", "gameplay", () => {
    if (st?.isValid && isSkin1(st) && !isTentacleManaged(st, "destroyer_a1") && !isTentacleDebugActive(st) && (st as any).getProperty?.(PROP) !== undefined) {
      st.triggerEvent(DISABLE_EV);
    }
    disH.delete(id);
  }, cfg.reset_ticks));
};

function pickShock(pLoc: Vector3, c: Vector3, r: number): Vector3 {
  const dx = pLoc.x - c.x,
    dz = pLoc.z - c.z,
    d = Math.hypot(dx, dz);
  const maxR = Math.max(0.5, r - 0.7);
  let ux = 1,
    uz = 0,
    dist = d;
  if (d > 1e-4) {
    ux = dx / d;
    uz = dz / d;
  } else {
    const a = Math.random() * Math.PI * 2;
    ux = Math.cos(a);
    uz = Math.sin(a);
    dist = 0;
  }
  let desired = Math.min(maxR, Math.max(0.5, dist - cfg.near_player_nudge));
  if (desired < 0.75) desired = Math.min(0.75, maxR);
  return { x: c.x + ux * desired, y: pLoc.y, z: c.z + uz * desired };
}

function isSkin1(d: Entity | undefined): boolean {
  try {
    if (!d?.isValid || d.typeId !== "minecraft:ender_dragon") return false;
    return ((d.getComponent("minecraft:skin_id") as any)?.value ?? 0) === 1;
  } catch(error){reportCaughtError("systems/tentacleattacks","if (!d?.isValid || d.typeId !== \"minecraft:ender_dragon\") return false; return (d.getComponent(\"minecraft:skin_id\")?.value ?? 0) === 1; at source line 346",error);
    return false;
  }
}

function getVar(d: Entity | undefined): number {
  try {
    return (d?.getComponent("minecraft:variant") as any)?.value ?? 0;
  } catch(error){reportCaughtError("systems/tentacleattacks","return d.getComponent(\"minecraft:variant\")?.value ?? 0; at source line 353",error);
    return 0;
  }
}

function getMark(w: Entity | undefined): number {
  try {
    return (w?.getComponent("minecraft:mark_variant") as any)?.value ?? 0;
  } catch(error){reportCaughtError("systems/tentacleattacks","return w.getComponent(\"minecraft:mark_variant\")?.value ?? 0; at source line 360",error);
    return 0;
  }
}

function getHitResult(st: Entity, p: Entity): BlockRaycastHit | undefined | null {
  const k = `${st.id}_${p.id}`,
    now = system.currentTick,
    c = obsCache.get(k);
    
  // Recheck blocked rays so queued contact follows the remaining obstruction.
  if (c && now - c.t < 10 && !c.o) return null;

  try {
    const tp = p.location,
      s = { x: st.location.x, y: st.location.y + 2, z: st.location.z };
    const dx = tp.x - s.x,
      dy = tp.y - s.y,
      dz = tp.z - s.z,
      dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist >= 1) {
      const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
      const hit = st.dimension.getBlockFromRay(s, dir, {
          maxDistance: dist,
          includeLiquidBlocks: false,
          includePassableBlocks: false,
        });
      
      obsCache.set(k, { t: now, o: !!hit });
      return hit;
    }
  } catch(error){reportCaughtError("systems/tentacleattacks","const tp = p.location, s = { x: st.location.x, y: st.location.y + 2, z: st.location.z }; const dx = tp.x - s.x, dy = tp.y - s.y, dz = tp.z - at source line 392",error);}
  obsCache.set(k, { t: now, o: false });
  return null;
}

const requestIntegratedStrike = (storm: Entity, target: Vector3, ticks = cfg.reset_ticks, owner = selectContactOwner(storm, target)): string | undefined => {
  if (!owner || isTentacleManaged(storm, owner) || isTentacleDebugActive(storm)) return;
  setTentacleActions(storm, { [owner]: "attack" }, ticks);
  return owner;
};

const scheduleStrikeImpact = (storm: Entity, position: Vector3, target = position): void => {
  requestIntegratedStrike(storm, target);
  const dimension = storm.dimension, point = { ...position };
  deferTimeout("systems/tentacleattacks", "gameplay", () => {
    try {
      if (storm.isValid && storm.dimension.id === dimension.id && (dimension as any).isChunkLoaded?.(point) !== false) {
        dimension.spawnEntity(SHOCK, point);
      }
    } catch(error) { reportCaughtError("systems/tentacleattacks", "spawn delayed strike shockwave", error); }
  }, 8);
};

const queueStrikeObstruction = (storm: Entity, start: Vector3, target: Vector3, owner = selectContactOwner(storm, target)): void => {
  if (storm.typeId === "minecraft:ender_dragon") {
    if (!requestIntegratedStrike(storm, target, 40, owner)) return;
  }
  if (!queueTentacleObstruction(storm, start, target, owner)) return;
  const length = Math.hypot(target.x - start.x, target.y - start.y, target.z - start.z);
  if (length < 1.5) return;
  const point = { x: start.x + (target.x - start.x) * 1.5 / length, y: start.y + (target.y - start.y) * 1.5 / length, z: start.z + (target.z - start.z) * 1.5 / length };
  deferTimeout("systems/tentacleattacks", "gameplay", () => {
    try {
      if (storm.isValid && (storm.dimension as any).isChunkLoaded?.(point) !== false) {
        requestLegacyTentacleExplosion(storm, point, 3, false);
      }
    } catch(error) { reportCaughtError("systems/tentacleattacks", "obstruction strike feedback", error); }
  }, 2);
};

interface TargetEntry {
  e: Entity;
  loc: Vector3;
  isP: boolean;
  dy: number;
  r2: number;
}

function targetsFor(st: Entity): TargetEntry[] {
  const out: TargetEntry[] = [],
    stLoc = st.location,
    dimId = st.dimension?.id;
  const pls = cache.players || [];
  for (const p of pls) {
    if (!p?.isValid || p.dimension?.id !== dimId || isWitherStormFamily(p)) continue;
    const pl = p.location;
    if (!passY(pl.y, stLoc.y)) continue;
    const r2 = dist2xz(pl, stLoc);
    const dy = pl.y - stLoc.y;
    if (r2 > cfg.r2.po) continue;
    if (dy < -1 ? r2 < cfg.r2.pib : r2 < cfg.r2.pi) continue;
    out.push({ e: p, loc: pl, isP: true, dy, r2 });
  }
  if (cfg.allow_mobs) {
    let ents: Entity[] = [];
    try {
      ents = st.dimension.getEntities({
        location: stLoc,
        maxDistance: cfg.mob_outer_radius,
        closest: 24,
        excludeTypes: ["minecraft:ender_dragon", SHOCK],
        excludeFamilies: ["wither_storm"],
      });
    } catch(error) { reportCaughtError("systems/tentacleattacks", "ents = st.dimension.getEntities({ location: stLoc, maxDistance: cfg.mob_outer_radius, excludeTypes: [\"minecraft:ender_dragon\", SHOCK], }); at source line 431", error); }
    for (const e of ents) {
      if (!e?.isValid || e.typeId === "item" || isWitherStormFamily(e)) continue;
      const l = e.location;
      if (!passY(l.y, stLoc.y)) continue;
      const r2 = dist2xz(l, stLoc),
        dy = l.y - stLoc.y;
      if (r2 > cfg.r2.mo) continue;
      if (dy < -1 ? r2 < cfg.r2.mi : r2 < cfg.r2.mi) continue;
      out.push({ e, loc: l, isP: false, dy, r2 });
    }
  }
  return out;
}

// -------- areas (same old behavior) --------
const OFF = 0;
const A_RADIUS_MAIN = 26,
  A_RADIUS_BOTTOM = 25,
  A_BELOW_BONUS = 14,
  B_RADIUS = 90;
const A_DEFS = [
  { deg: 45, r: A_RADIUS_MAIN, val: 5, ev: "decayed:tentacle_attack_a5" },
  { deg: 315, r: A_RADIUS_MAIN, val: 3, ev: "decayed:tentacle_attack_a3" },
  { deg: 270, r: A_RADIUS_MAIN, val: 4, ev: "decayed:tentacle_attack_a4" },
  { deg: 135, r: A_RADIUS_BOTTOM, val: 1, ev: "decayed:tentacle_attack_a1" },
  { deg: 225, r: A_RADIUS_BOTTOM, val: 2, ev: "decayed:tentacle_attack_a2" },
];
const B_DEFS = [
  { deg: 135, r: B_RADIUS, val: 6, ev: "decayed:tentacle_attack_b1" },
  { deg: 225, r: B_RADIUS, val: 7, ev: "decayed:tentacle_attack_b2" },
];

// -------- underbody slam (kept old values) --------
const UNDER_XZ = 8,
  UNDER_MIN_BELOW = 4,
  UNDER_MAX_BELOW = 180,
  UNDER_CD = 20 * 8;

function underSlam(st: Entity, tick: number): void {
  const id = st.id,
    ok = underOk.get(id) || 0;
  if (tick < ok) return;
  const pls = cache.players || [];
  if (!pls.length) return;
  const s = st.location,
    dimId = st.dimension?.id;
  for (const p of pls) {
    if (!p?.isValid || p.dimension?.id !== dimId) continue;
    const l = p.location;
    if (abs(l.x - s.x) > UNDER_XZ || abs(l.z - s.z) > UNDER_XZ) continue;
    const dy = l.y - s.y;
    if (dy > -UNDER_MIN_BELOW || dy < -UNDER_MAX_BELOW) continue;
    
    const hit = getHitResult(st, p);
    if (hit) {
        if (hit.block) {
            queueStrikeObstruction(st, hit.block.location, p.location);
            underOk.set(id, tick + 40);
            return;
        }
        continue; 
    }

    const pos = { x: l.x, y: l.y, z: l.z };
    scheduleStrikeImpact(st,pos);
    try {
      requestLegacyTentacleExplosion(st,pos,2,false);
    } catch(error){reportCaughtError("systems/tentacleattacks","st.dimension.createExplosion(pos, 2, { breaksBlocks: false, source: st }); at source line 546",error);}
    underOk.set(id, tick + UNDER_CD);
    return;
  }
}

scheduleInterval("systems/tentacleattacks","gameplay",() => {
  const tick = system.currentTick;
  if (tick % 100 === 0) obsCache.clear();

  const dragons = (cache.dragons || []).filter(isSkin1),
    cws = cache.commandedWithers || [],
    pls = cache.players || [];
  if ((!dragons.length && !cws.length) || !pls.length) return;
  if (tick % cfg.check_interval !== 0) return;
  const d=dragons.length?dragons[(sourceCursor++)%dragons.length]:undefined,w=cws.length?cws[(commandedCursor++)%cws.length]:undefined;
  dragons.splice(0,dragons.length,...(d?[d]:[]));
  const selectedWithers=w?[w]:[];

  // 1) underbody slam (dragon skin1 + late commanded)
  for (const d of dragons) if (isSkin1(d)) underSlam(d, tick);
  for (const w of selectedWithers)
    if (w?.isValid && getMark(w) > Math.max(23, cfg.cmd_min_mark - 1)) underSlam(w, tick);

  // Commanded point strikes retain their own effects and cooldowns.
  for (const w of selectedWithers) {
    if (!w?.isValid) continue;
    const mark = getMark(w);
    if (mark < cfg.cmd_min_mark) continue;
    if (mark < 30) continue;
    const id = w.id,
      ok = cmdOk.get(id) || 0;
    if (tick < ok) continue;

    const a = (Number((countRuntimeOperation("dynamicReads"), w.getDynamicProperty("q_last_action"))) || 0) | 0;
    const base = cfg.cooldown_cmd;
    const cd =
      a === 0
        ? Math.max(20, Math.floor(base * 0.5))
        : a === 1
        ? base
        : Math.floor(base * 1.5);
    const maxDist = a === 0 ? 15 : a === 1 ? 10 : cfg.siege_selfdefense_radius;
    const max2 = maxDist * maxDist;

    const wLoc = w.location,
      dimId = w.dimension?.id;
    let best: Entity | null = null, best2 = 1e30;
    let drillTarget: Entity | null = null, drill2 = 1e30, drillHit: BlockRaycastHit | undefined | null = null;

    for (const p of pls) {
      if (!p?.isValid || p.dimension?.id !== dimId) continue;
      const l = p.location,
        dy = l.y - wLoc.y;
      if (dy < -cfg.max_below_hard || dy > cfg.max_above) continue;
      
      const d2 = dist2xz(l, wLoc);
      if (d2 > max2) continue;

      const hit = getHitResult(w, p);
      
      if (hit) {
          // Track closest obstruction for potential drilling
          if (d2 < drill2) {
              drill2 = d2;
              drillTarget = p;
              drillHit = hit;
          }
      } else {
          // Track closest clear target
          if (d2 < best2) {
              best2 = d2;
              best = p;
          }
      }
    }

    // Prioritize clear shot
    if (best) {
        let pos = { ...best.location };
        const maxY = wLoc.y + cfg.cmd_max_y_offset;
        if (pos.y > maxY) pos.y = maxY;

        scheduleStrikeImpact(w, pos);
        try {
          const pwr =
            a === 0
              ? cfg.expl_aggressive
              : a === 1
              ? cfg.expl_defensive
              : cfg.expl_siege;
          if (pwr > 0)
            requestLegacyTentacleExplosion(w,pos,pwr,cfg.expl_breaks_blocks);
        } catch(error){reportCaughtError("systems/tentacleattacks","const pwr = a === 0 ? cfg.expl_aggressive : a === 1 ? cfg.expl_defensive : cfg.expl_siege; if (pwr > 0) w.dimension.createExplosion(pos, pwr at source line 639",error);}
        cmdOk.set(id, tick + cd);
    } 
    else if (drillHit && drillHit.block && drillTarget) {
        // Drill mode
        queueStrikeObstruction(w, drillHit.block.location, drillTarget.location);
        cmdOk.set(id, tick + 30); 
    }
  }
  // Close-proximity strikes.
  if (cfg.big_phase_enabled) {
    const _bigSrcs = [dragons, selectedWithers];
    for (let _bi = 0; _bi < _bigSrcs.length; _bi++) {
    for (const st of _bigSrcs[_bi]) {
      if (!st?.isValid) continue;
      
      // Skip if it's a dragon but not skin 1 (already handled above)
      if (st.typeId === "minecraft:ender_dragon" && !isSkin1(st)) continue;
      if (st.typeId !== "minecraft:ender_dragon" && getMark(st) < cfg.cmd_min_mark) continue;
      
      const id = st.id;
      const ok = bigPhaseOk.get(id) || 0;
      if (tick < ok) continue;

      const stLoc = st.location;
      const dimId = st.dimension?.id;
      let foundClose = false;
      let closeTarget = stLoc;

      // Check if any player is really close
      const closeRadius2 = cfg.big_phase_close_radius * cfg.big_phase_close_radius;
      for (const p of pls) {
        if (!p?.isValid || p.dimension?.id !== dimId) continue;
        const pLoc = p.location;
        const dx = pLoc.x - stLoc.x;
        const dz = pLoc.z - stLoc.z;
        const d2 = dx * dx + dz * dz;

        if (d2 < closeRadius2) {
          foundClose = true;
          closeTarget = pLoc;
          break;
        }
      }

      if (!foundClose) continue;

      scheduleStrikeImpact(st,stLoc,closeTarget);

      // Explosion effect
      try {
        requestLegacyTentacleExplosion(st,stLoc,3,cfg.expl_breaks_blocks);
      } catch(error){reportCaughtError("systems/tentacleattacks","st.dimension.createExplosion(stLoc, 3, { breaksBlocks: cfg.expl_breaks_blocks, source: st }); at source line 698",error);}

      bigPhaseOk.set(id, tick + cfg.big_phase_tentacle_cooldown);
    }
  }}
  // 3) dragon A/B area tentacles
  for (const st of dragons) {
    if (!isSkin1(st)) continue;
    const v = getVar(st);
    const isA = v >= cfg.a_variant_min && v <= cfg.a_variant_max,
      isB = v >= cfg.b_variant_min && v <= cfg.b_variant_max;
    if (!isA && !isB) continue;

    const id = st.id,
      stLoc = st.location,
      yaw = getYaw(st);
    const ai = (Number((countRuntimeOperation("dynamicReads"),st.getDynamicProperty("q_last_action"))) || 0) | 0,
      siege = ai === 2;

    const cR_A = cfg.shockwave_ring_radius; // A center radius
    const cR_B = cfg.shockwave_ring_radius * 1.75; // B center radius (matches old 28-ish when base ~16)
    const defs = (isB ? B_DEFS : A_DEFS).filter(d=>!isTentacleManaged(st,TENTACLE_CHANNELS[d.val-1]));

    const areas: AttackArea[] = new Array(defs.length);
    for (let k = 0; k < defs.length; k++) {
      const d = defs[k];
      areas[k] = makeArea(
        stLoc,
        yaw,
        d.deg,
        isB ? cR_B : cR_A,
        d.r,
        d.val,
        d.ev,
        OFF
      );
    }

    const list = targetsFor(st);
    let bestP: Entity | null = null,
      bestIdx = -1,
      bestScore = 1e30,
      altIdx = -1,
      altScore = 1e30;
      
    let bestDrillHit: BlockRaycastHit | undefined | null = null;
    let bestDrillScore = 1e30;
    let bestDrillTarget: Entity | null = null;
    let bestDrillIdx = -1;

    const rs = rep.get(id) || { last: -1, streak: 0 };
    for (const t of list) {
      const e = t.e;
      
      let hit: BlockRaycastHit | undefined | null = null;
      if (t.isP) {
           hit = getHitResult(st, e);
      }
      // If obstructed, we consider it for drilling later, but continue looking for clear shots
      
      if (siege && t.r2 > cfg.r2.siege) continue;
      const isBelow = t.dy < -cfg.below_bias_start,
        isBelowStrong = t.dy < -cfg.below_bias_strong;

      for (let a = 0; a < areas.length; a++) {
        const ar = areas[a];

        // --- height-based tentacle filtering ---
        if (!isB) {
          const isBottomTentacle = ar.val === 1 || ar.val === 2;
          const isTopTentacle = ar.val === 3 || ar.val === 4 || ar.val === 5;

          // Player is clearly below storm → only bottom tentacles allowed
          if (t.dy < -cfg.below_bias_start && !isBottomTentacle) continue;

          // Player is above or same level → only top tentacles allowed
          if (t.dy >= -cfg.below_bias_start && !isTopTentacle) continue;
        }

        let per = nextOk.get(id);
        if (!per || typeof per.get !== "function") {
          per = new Map();
          nextOk.set(id, per);
        }
        if (tick < (per.get(ar.val) || 0)) continue;

        let r2 = ar.r2;
        if (!isB && isBelow && (ar.val === 1 || ar.val === 2)) {
          const rr =
            ar.r + (isBelowStrong ? A_BELOW_BONUS * 1.35 : A_BELOW_BONUS);
          r2 = rr * rr;
        }

        const dx = t.loc.x - ar.c.x,
          dz = t.loc.z - ar.c.z,
          d2 = dx * dx + dz * dz;
        if (d2 > r2) continue;

        let score = d2 + t.r2 * 0.15;
        if (!isB && isBelow && (ar.val === 1 || ar.val === 2))
          score *= isBelowStrong ? 0.18 : 0.25;

        // If obstructed, track for drilling
        if (hit) {
            if (score < bestDrillScore) {
                bestDrillScore = score;
                bestDrillHit = hit;
                bestDrillTarget = e;
                bestDrillIdx = a;
            }
        } else {
            // Clear shot
            if (score < bestScore) {
              bestScore = score;
              bestP = e;
              bestIdx = a;
            }
            // Track closest different area (for forced switching on repeat)
            if (ar.val !== rs.last && score < altScore) {
              altScore = score;
              altIdx = a;
            }
        }
      }
    }

    // Drill fallback
    if ((!bestP || bestIdx < 0) && bestDrillHit && bestDrillHit.block && bestDrillTarget) {
        queueStrikeObstruction(st, bestDrillHit.block.location, bestDrillTarget.location, TENTACLE_CHANNELS[areas[bestDrillIdx].val-1]);
        continue;
    }

    if (!bestP || bestIdx < 0) continue;

    let idx = bestIdx,
      val = areas[idx].val;
    
    // Force switch to closest different area if repeating same attack too much
    if (rs.last === val && rs.streak >= cfg.max_repeat) {
      if (altIdx >= 0) {
        // Use closest different area
        idx = altIdx;
        val = areas[idx].val;
      } else {
        // No clear different area available - find ANY different area, even if on cooldown
        let closestDiffIdx = -1;
        let closestDiffScore = 1e30;
        for (let a = 0; a < areas.length; a++) {
          if (areas[a].val === rs.last) continue; // Skip same as last
          // Recalculate score with current best target
          if (bestP) {
            const ar = areas[a];
            const dx = bestP.location.x - ar.c.x,
              dz = bestP.location.z - ar.c.z,
              d2 = dx * dx + dz * dz;
            let score = d2 + dist2xz(bestP.location, st.location) * 0.15;
            if (score < closestDiffScore) {
              closestDiffScore = score;
              closestDiffIdx = a;
            }
          }
        }
        if (closestDiffIdx >= 0) {
          idx = closestDiffIdx;
          val = areas[idx].val;
        }
      }
    }
    
    const area = areas[idx];

    if(!setTent(st, val, area.ev))continue;

    try {
      const pos = pickShock(bestP.location, area.c, area.r);
      st.dimension.spawnEntity(SHOCK, pos);
      const pwr =
        ai === 0
          ? cfg.expl_aggressive
          : ai === 1
          ? cfg.expl_defensive
          : cfg.expl_siege;
      if (pwr > 0)
        requestLegacyTentacleExplosion(st,pos,pwr,cfg.expl_breaks_blocks);
    } catch(error){reportCaughtError("systems/tentacleattacks","const pos = pickShock(bestP.location, area.c, area.r); st.dimension.spawnEntity(SHOCK, pos); const pwr = ai === 0 ? cfg.expl_aggressive : ai at source line 883",error);}

    scheduleDisable(st);

    if (rs.last === val) rs.streak++;
    else {
      rs.last = val;
      rs.streak = 1;
    }
    rep.set(id, rs);

    let cd = isB
      ? cfg.cooldown_b
      : val === 1 || val === 2
      ? cfg.cooldown_a12
      : cfg.cooldown_a_other;
    let per = nextOk.get(id);
    if (!per || typeof per.get !== "function") {
      per = new Map();
      nextOk.set(id, per);
    }
    per.set(val, tick + cd);
  }
}, 2);

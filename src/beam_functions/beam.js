import { world, system, GameMode } from "@minecraft/server";
import { cache } from "../systems/cache.js";
import { Config } from "../customComponents/config.js";
import { createDisplayEntity } from "../clusters/displayEntity.js";
import { clusterHierarchy } from "../systems/clusterData.js";
import { StormAI } from "../systems/stormAI.js";
import { getBeamLoc, getBeamDir, isSkin10Dragon, AIM_STORM_HEAD, AIM_DRAGON10 } from "./beam_loc.js";

// ---------------- defaults (code truth) ----------------
const DEF = {
  shortTicks: 15, longTicks: 20, maxDistance: 130, tickInterval: 2, coneDeg: 9,
  baseRadius: 0.5, soundRadius: 40, coneRadiusScale: 0.6,
  pullMul: 0.9, raycastBack: 5,
  pullAggressive: 0.7, pullDefensive: 0.5, pullSiege: 0.4, siegeRadius: 2,
  cmdMinMark: 21, cmdMaxMark: 999
};


const IGNORED = new Set([
  "minecraft:air", "minecraft:water", "minecraft:flowing_water", "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire",
  "minecraft:bedrock", "minecraft:barrier", "minecraft:end_portal_frame"
]);

// Soft-slow pull:
const BEAM_PULL_SLOW_TAGS = ["no_suck_slow"];
const BEAM_PULL_PLAYER_SLOW_FACTOR = 0.8;
const BEAM_PULL_BOMB_SLOW_TYPES = ["decayed:primed_formidibomb"];
const BEAM_PULL_BOMB_SLOW_FACTOR = 0.6;
function beamEntitySlowFactor(ent) {
  if (!ent) return 1;
  try {
    if (ent.typeId === "minecraft:player") return BEAM_PULL_PLAYER_SLOW_FACTOR;
    for (const t of BEAM_PULL_SLOW_TAGS) if (t && ent.hasTag?.(t)) return BEAM_PULL_PLAYER_SLOW_FACTOR;
    for (const ty of BEAM_PULL_BOMB_SLOW_TYPES) if (ty && ent.typeId === ty) return BEAM_PULL_BOMB_SLOW_FACTOR;
  } catch { }
  return 1;
}

// precomputed sphere offsets (max radius 8), center-out
const MAX_PRECOMP_RADIUS = 8, SPHERE_OFFSETS = [];
for (let x = -MAX_PRECOMP_RADIUS; x <= MAX_PRECOMP_RADIUS; x++)
  for (let y = -MAX_PRECOMP_RADIUS; y <= MAX_PRECOMP_RADIUS; y++)
    for (let z = -MAX_PRECOMP_RADIUS; z <= MAX_PRECOMP_RADIUS; z++) {
      const d2 = x * x + y * y + z * z;
      if (d2 <= MAX_PRECOMP_RADIUS * MAX_PRECOMP_RADIUS) SPHERE_OFFSETS.push({ x, y, z, d2 });
    }
SPHERE_OFFSETS.sort((a, b) => a.d2 - b.d2);

// headId -> { pos, duration, offsetIndex }
const targetedBlocks = new Map();
const triggeredBeams = new Set();
const tractorSoundCooldown = new Map();
const beamActive = new Map(); // headId -> {e,until}
function markBeamActive(h, tick) {
  if (!h || !h.isValid) return;
  const id = h.id, until = tick + 20;
  const rec = beamActive.get(id);
  if (rec) { rec.e = h; rec.until = until; }
  else beamActive.set(id, { e: h, until });
  try { if (!h.hasTag?.("ws_beam_active")) h.addTag("ws_beam_active"); } catch { }
}
function cleanupBeamActive(tick) {
  for (const [id, rec] of beamActive) {
    const e = rec.e;
    if (tick < rec.until && e?.isValid) continue;
    try { if (e?.isValid) e.removeTag("ws_beam_active"); } catch { }
    beamActive.delete(id);
  }
}

function canPlayTractorSound(player, tick) {
  const last = tractorSoundCooldown.get(player.id) ?? -99999;
  if (tick - last < 40) return false;
  tractorSoundCooldown.set(player.id, tick);
  return true;
}


let wasAllBlind = false;

// sticky pull helpers/constants
const PULL_STICK_TICKS = 15; // increased forgiveness so players don't drop on brief edge jitter
const pulledByHead = new Map(); // hid -> Map(eid -> {e,until,t})
const getPullMap = hid => { let m = pulledByHead.get(hid); if (!m) { m = new Map(); pulledByHead.set(hid, m); } return m; };
const cleanupPulled = (tick) => {
  for (const [hid, m] of pulledByHead) {
    for (const [eid, rec] of m) {
      if (tick < rec.until && rec.e?.isValid) continue;
      m.delete(eid);
    }
    if (!m.size) pulledByHead.delete(hid);
  }
};

// ---------------- config cache ----------------
const DEF_EXT = { maxClusterEntities: 1 };

const cfg = {
  shortTicks: DEF.shortTicks, longTicks: DEF.longTicks, maxDistance: DEF.maxDistance, tickInterval: DEF.tickInterval,
  coneDeg: DEF.coneDeg, cosThreshold: Math.cos((DEF.coneDeg * Math.PI) / 180),
  baseRadius: DEF.baseRadius, soundRadius: DEF.soundRadius, soundRadiusSq: DEF.soundRadius * DEF.soundRadius,
  coneRadiusScale: DEF.coneRadiusScale,
  pullMul: 1.0, raycastBack: 3,
  pullAggressive: DEF.pullAggressive, pullDefensive: DEF.pullDefensive, pullSiege: DEF.pullSiege, siegeRadius: DEF.siegeRadius,
  cmdMinMark: DEF.cmdMinMark, cmdMaxMark: DEF.cmdMaxMark,
  maxClusterEntities: DEF_EXT.maxClusterEntities
  , // max beams that actively apply physics to a single player
  maxActiveBeamsPerPlayer: 4
};

const clamp = (n, a, b) => n < a ? a : n > b ? b : n, clampInt = (n, a, b) => Math.floor(clamp(n, a, b));

// respawn immunity: players get short immunity after spawning
const RESPAWN_IMMUNITY_TICKS = 40;
const playerRespawnTick = new Map();
try {
  if (world && world.afterEvents && world.afterEvents.playerSpawn && typeof world.afterEvents.playerSpawn.subscribe === 'function') {
    world.afterEvents.playerSpawn.subscribe(ev => {
      try { playerRespawnTick.set(ev.player.id, system.currentTick); } catch { }
    });
  }
} catch { }

// hysteresis capture: remember which beam captured a player
const beamCaptured = new Map(); // player.id -> beam.id

function reloadCfg() {
  cfg.maxDistance = clampInt(Config.get("beam.max_distance", DEF.maxDistance), 10, 140);
  cfg.tickInterval = clampInt(Config.get("beam.tick_interval", DEF.tickInterval), 1, 10);

  cfg.coneDeg = clampInt(Config.get("beam.cone_deg", DEF.coneDeg), 5, 60);
  cfg.cosThreshold = Math.cos((cfg.coneDeg * Math.PI) / 180);

  // Raycast aim offsets (degrees). Positive pitch looks down (like your distant head).
  AIM_STORM_HEAD.pitch = clamp(Config.get("beam.raycast_pitch_storm_head", AIM_STORM_HEAD.pitch), -89, 89);
  AIM_STORM_HEAD.yaw = clamp(Config.get("beam.raycast_yaw_storm_head", AIM_STORM_HEAD.yaw), -180, 180);
  AIM_DRAGON10.pitch = clamp(Config.get("beam.raycast_pitch_dragon10", AIM_DRAGON10.pitch), -89, 89);
  AIM_DRAGON10.yaw = clamp(Config.get("beam.raycast_yaw_dragon10", AIM_DRAGON10.yaw), -180, 180);

  cfg.shortTicks = clampInt(Config.get("beam.short_ticks", DEF.shortTicks), 1, 40);
  cfg.longTicks = clampInt(Config.get("beam.long_ticks", DEF.longTicks), 2, 80);
  if (cfg.longTicks <= cfg.shortTicks) cfg.longTicks = cfg.shortTicks + 1;

  cfg.baseRadius = clampInt(Config.get("beam.base_radius", DEF.baseRadius), 0, 6);

  cfg.coneRadiusScale = clamp(Config.get("beam.cone_radius_scale", DEF.coneRadiusScale), 0.0, 2.0);

  cfg.pullMul = clamp(Config.get("beam.pull_mul", cfg.pullMul ?? 1.0), 0.05, 5.0);
  cfg.raycastBack = clamp(Config.get("beam.raycast_back", cfg.raycastBack ?? 3), 0, 16);

  cfg.soundRadius = clampInt(Config.get("beam.sound_radius", DEF.soundRadius), 1, 200);
  cfg.soundRadiusSq = cfg.soundRadius * cfg.soundRadius;

  cfg.pullAggressive = clamp(Config.get("beam.pull_aggressive", DEF.pullAggressive), 0.05, 2.0);
  cfg.pullDefensive = clamp(Config.get("beam.pull_defensive", DEF.pullDefensive), -2.0, -0.05);
  cfg.pullSiege = clamp(Config.get("beam.pull_siege", DEF.pullSiege), 0.05, 2.0);
  cfg.siegeRadius = clampInt(Config.get("beam.siege_radius", DEF.siegeRadius), 1, 10);

  cfg.maxClusterEntities = clampInt(Config.get("beam.max_cluster_entities", DEF_EXT.maxClusterEntities), 1, 120);

  // commanded wither phase gate (mark_variant)
  cfg.cmdMinMark = clampInt(Config.get("beam.cmd_min_mark", DEF.cmdMinMark), 0, 999);
  cfg.cmdMaxMark = clampInt(Config.get("beam.cmd_max_mark", DEF.cmdMaxMark), 0, 999);
  if (cfg.cmdMaxMark < cfg.cmdMinMark) cfg.cmdMaxMark = cfg.cmdMinMark;
}
reloadCfg();
system.runInterval(reloadCfg, 40);

// cached players (refreshed every N ticks to avoid frequent world queries)
let cachedPlayers = [];
const PLAYER_CACHE_TICKS = 5;
let lastPlayerCacheTick = 0;

const isUnloaded = (e) => !!e && (e.name === "LocationInUnloadedChunkError" || ((e.toString?.() ?? "").includes("LocationInUnloadedChunkError")));
function hashId(id) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return h >>> 0; }

const getSkinId = e => { try { return e.getComponent("minecraft:skin_id")?.value ?? 0 } catch { return 0 } };
const dirFromRot = r => { const yaw = ((r?.y ?? 0) * Math.PI) / 180, pitch = ((r?.x ?? 0) * Math.PI) / 180, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw); return { x: -sy * cp, y: -sp, z: cy * cp } };
// math & ray helpers for sticky pulling
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
function rayClosest(origin, dir, pos, minT, maxT, prevT = null) {
  const v = { x: pos.x - origin.x, y: pos.y - origin.y, z: pos.z - origin.z };
  let t = dot(v, dir);
  if (prevT != null) t = 0.85 * t + 0.15 * prevT; // smooth along-ray progress
  if (t < minT) t = minT; else if (t > maxT) t = maxT;
  return { t, p: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t } };
}

// helper: determine if a beam/head is disabled (sheared or explicitly disabled)
function isBeamDisabled(head) {
  try {
    if (!head || !head.isValid) return true;
    if (head.hasComponent && head.hasComponent("minecraft:is_sheared")) return true;
    if (head.hasTag && head.hasTag("disabled_beam")) return true;
  } catch { }
  return false;
}

function closestPointOnSegment(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz || 1e-6;
  const dot = apx * abx + apy * aby + apz * abz;
  const t = Math.max(0, Math.min(1, dot / abLenSq));
  return { x: a.x + abx * t, y: a.y + aby * t, z: a.z + abz * t };
}

function hasLineOfSight(player, targetVec, dimension) {
  try {
    let origin;
    if (typeof player.getHeadLocation === 'function') {
      origin = player.getHeadLocation();
    } else {
      const pl = player.location; origin = { x: pl.x, y: pl.y + 1.6, z: pl.z };
    }

    const dx = targetVec.x - origin.x;
    const dy = targetVec.y - origin.y;
    const dz = targetVec.z - origin.z;

    const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (length < 0.01) return true;

    const stepSize = 0.5; // resolution of scan
    const steps = Math.floor(length / stepSize);

    const dir = { x: dx / length, y: dy / length, z: dz / length };

    let solidHits = 0;

    for (let i = 1; i < steps; i++) {
      const px = origin.x + dir.x * (i * stepSize);
      const py = origin.y + dir.y * (i * stepSize);
      const pz = origin.z + dir.z * (i * stepSize);

      const block = dimension.getBlock({ x: Math.floor(px), y: Math.floor(py), z: Math.floor(pz) });
      if (!block) continue;

      if (block.isSolid) {
        solidHits++;
        // Only block if we hit more than 2 solid steps in a row
        if (solidHits >= 3) {
          return false;
        }
      } else {
        solidHits = 0; // reset streak
      }
    }

    return true;
  } catch { return true; }
}

function ungluePlayer(playerId) {
  try {
    for (const [hid, m] of pulledByHead) {
      if (m && m.has(playerId)) {
        m.delete(playerId);
      }
      if (m && !m.size) pulledByHead.delete(hid);
    }
  } catch { }
}
function pullToRay(ent, rayOrigin, dir, headLoc, maxD, strength, prevT) {
  const l = ent.location, c = rayClosest(rayOrigin, dir, l, 1.2, maxD, prevT);
  let s = strength; try { s *= beamEntitySlowFactor(ent); } catch { }
  const px = c.p.x - l.x, py = c.p.y - l.y, pz = c.p.z - l.z;
  const pd = Math.hypot(px, py, pz) || 0.000001;

  const hx = headLoc.x - l.x, hy = headLoc.y - l.y, hz = headLoc.z - l.z;
  const hd = Math.hypot(hx, hy, hz) || 0.000001;

  const isP = ent.typeId === "minecraft:player";
  // tuned for stronger player pull
  const spring = isP ? 0.82 : 0.45;           // how fast we recenter when off-ray
  const maxPerp = isP ? 1.60 : 1.0;          // cap of recenter speed
  const yBoost = isP ? 2.10 : 1.35;            // vertical recenter boost (fixes "dropping")
  const reel = isP ? 0.42 : 1.05;           // pull along -dir toward head
  const headMul = isP ? 0.36 : 0.55;          // pull straight to head (stability)
  const headLift = isP ? 1.25 : 1.2;          // extra vertical bias toward head

  const perpSp = Math.min(maxPerp, pd * spring) * s;
  const vx = (px / pd) * perpSp - dir.x * s * reel + (hx / hd) * s * headMul;
  const vy = (py / pd) * perpSp * yBoost - dir.y * s * reel + (hy / hd) * s * headMul * headLift;
  const vz = (pz / pd) * perpSp - dir.z * s * reel + (hz / hd) * s * headMul;

  let cv = { x: 0, y: 0, z: 0 }; try { cv = ent.getVelocity?.() ?? cv } catch { }
  const gain = isP ? 0.52 : 0.55;             // lower = less jitter
  let imp = { x: (vx - cv.x) * gain, y: (vy - cv.y) * gain, z: (vz - cv.z) * gain };

  const maxI = isP ? 0.55 : 0.85;             // allow stronger correction without oscillation
  const im = Math.hypot(imp.x, imp.y, imp.z) || 0;
  if (im > maxI) { const k = maxI / im; imp.x *= k; imp.y *= k; imp.z *= k; }

  try { ent.applyImpulse(imp); } catch { }
  return c.t;
}

// compute impulse vector and ray progress t without applying impulse
function computePullImpulse(ent, rayOrigin, dir, headLoc, maxD, strength, prevT) {
  const l = ent.location;
  const c = rayClosest(rayOrigin, dir, l, 1.2, maxD, prevT);
  let s = strength; try { s *= beamEntitySlowFactor(ent); } catch { }
  const px = c.p.x - l.x, py = c.p.y - l.y, pz = c.p.z - l.z;
  const pd = Math.hypot(px, py, pz) || 0.000001;

  const hx = headLoc.x - l.x, hy = headLoc.y - l.y, hz = headLoc.z - l.z;
  const hd = Math.hypot(hx, hy, hz) || 0.000001;

  const isP = ent.typeId === "minecraft:player";
  // much smoother, gentler player pull (less lateral snap and re-centering)
  const spring = isP ? 0.28 : 0.78;
  const maxPerp = isP ? 0.55 : 1.35;
  const yBoost = isP ? 1.15 : 1.65;

  const reel = isP ? 0.85 : 0.36;
  const headMul = isP ? 0.55 : 0.40;
  const headLift = isP ? 1.15 : 1.45;

  const perpSp = Math.min(maxPerp, pd * spring) * s;
  const vx = (px / pd) * perpSp - dir.x * s * reel + (hx / hd) * s * headMul;
  const vy = (py / pd) * perpSp * yBoost - dir.y * s * reel + (hy / hd) * s * headMul * headLift;
  const vz = (pz / pd) * perpSp - dir.z * s * reel + (hz / hd) * s * headMul;

  let cv = { x: 0, y: 0, z: 0 }; try { cv = ent.getVelocity?.() ?? cv } catch { }
  const gain = isP ? 0.25 : 0.64;
  let imp = { x: (vx - cv.x) * gain, y: (vy - cv.y) * gain, z: (vz - cv.z) * gain };
  const maxI = isP ? 1.35 : 1.6;
  const im = Math.hypot(imp.x, imp.y, imp.z) || 0;
  if (im > maxI) { const k = maxI / im; imp.x *= k; imp.y *= k; imp.z *= k; }
  return { imp, t: c.t };
}

function pull(ent, target, strength) {
  const l = ent.location, dx = target.x - l.x, dy = target.y - l.y, dz = target.z - l.z;
  const mag = Math.hypot(dx, dy, dz) || 1;
  // apply slow factor for matching entities
  try { strength *= beamEntitySlowFactor(ent); } catch { }
  const imp = { x: (dx / mag) * strength, y: (dy / mag) * strength * 1.2, z: (dz / mag) * strength };
  try { ent.clearVelocity(); ent.applyImpulse(imp); } catch (e) { }
}

function runVortex(dimension, center, vortexRate, vortexRadius, focusTarget = null) {
  for (let i = 0; i < vortexRate; i++) {
    // 1. Target Selection Strategy
    // We will pick 2 candidates and choose the one with higher terrain (smart targeting)
    // If a focusTarget (entity cluster) exists, we bias heavily towards it.

    let bestCand = null;
    let bestY = -999;

    // "Smart" sampling: try 2 spots, pick highest
    for (let k = 0; k < 2; k++) {
      let tx, tz;

      // 50% chance to target entity cluster if it exists
      if (focusTarget && Math.random() < 0.5) {
        const ang = Math.random() * Math.PI * 2;
        const r = Math.random() * 8; // Tighter radius around target
        tx = focusTarget.x + Math.cos(ang) * r;
        tz = focusTarget.z + Math.sin(ang) * r;
      } else {
        // Standard vortex: Bias closer to storm center (squared random)
        const ang = Math.random() * Math.PI * 2;
        const r = (Math.random() * Math.random()) * vortexRadius;
        tx = center.x + Math.cos(ang) * r;
        tz = center.z + Math.sin(ang) * r;
      }

      const rayStart = { x: tx, y: center.y + 20, z: tz };
      const rayDir = { x: 0, y: -1, z: 0 };

      try {
        const hit = dimension.getBlockFromRay(rayStart, rayDir, {
          maxDistance: 60,
          includeLiquidBlocks: false,
          includePassableBlocks: false
        });

        if (hit && hit.block && !IGNORED.has(hit.block.typeId)) {
          if (hit.block.location.y > bestY) {
            bestY = hit.block.location.y;
            bestCand = hit.block;
          }
        }
      } catch { }
    }

    // Execute on best candidate
    if (bestCand) {
      const blk = bestCand;
      const typeId = blk.typeId;
      const bLoc = blk.location;

      try {
        blk.setType("minecraft:air");

        // Spawn cluster
        if (Math.random() < 0.15) {
          createDisplayEntity(dimension, { x: bLoc.x + 0.5, y: bLoc.y + 0.5, z: bLoc.z + 0.5 }, typeId);
        }
      } catch { }
    }
  }
}

// ---------------- main loop ----------------
system.runInterval(() => {
  // refresh cached players periodically
  const tick = system.currentTick;
  if ((tick - lastPlayerCacheTick) >= PLAYER_CACHE_TICKS) {
    try { cachedPlayers = world.getAllPlayers(); } catch { cachedPlayers = []; }
    lastPlayerCacheTick = tick;
  }
  const players = cache.players || cachedPlayers || world.getPlayers();
  // Commanded Wither beam is handled by commanded_wither_beam.js (avoid double-processing)
  const stormHeads = [...(cache.stormHeads ?? [])];
  const ds = cache.dragons ?? [], dl = ds?.flat ? ds.flat() : [].concat(...ds);
  for (const d of dl) if (d?.isValid && isSkin10Dragon(d)) stormHeads.push(d);
  if (!stormHeads.length) return;

  cleanupBeamActive(tick);
  cleanupPulled(tick);

  // simple leak guard
  if (tick % 200 === 0) {
    if (targetedBlocks.size > 512) targetedBlocks.clear();
    if (triggeredBeams.size > 512) triggeredBeams.clear();
    for (const [id, last] of tractorSoundCooldown) if (tick - last > 200) tractorSoundCooldown.delete(id);
  }

  // --- GLOBAL VORTEX CHECK ---
  const mainHeads = stormHeads.filter(h => h.typeId === "decayed:storm_head");
  if (mainHeads.length > 0) {
    // We group heads by dimension to support multi-dimension vortices
    const headsByDim = new Map();
    for (const h of mainHeads) {
      if (!h.isValid) continue;
      const dimId = h.dimension.id;
      if (!headsByDim.has(dimId)) headsByDim.set(dimId, []);
      headsByDim.get(dimId).push(h);
    }

    for (const [dimId, heads] of headsByDim) {
      const allBlind = heads.every(h => h.hasComponent("minecraft:is_sheared"));
      const dimension = heads[0].dimension;

      // Check for "Rage Lite" from StormAI
      let isRageLite = false;
      let mainStorm = null;

      // Find dragon in THIS dimension
      if (cache.dragons) {
        mainStorm = cache.dragons.find(d => d.isValid && d.dimension.id === dimId);
      }

      if (mainStorm) {
        try { isRageLite = mainStorm.getDynamicProperty("rage_lite_active") === true; } catch { }
      }

      if (allBlind || isRageLite) {
        if (allBlind && !wasAllBlind) {
          wasAllBlind = true;
          for (const p of world.getAllPlayers()) {
            try { p.playSound("mob.wither_storm.evolve_important"); } catch { }
          }
        } else if (!allBlind) {
          wasAllBlind = false;
        }

        let center = mainStorm ? mainStorm.location : null;
        if (!center) {
          let sx = 0, sy = 0, sz = 0;
          for (const h of heads) { const l = h.location; sx += l.x; sy += l.y; sz += l.z; }
          center = { x: sx / heads.length, y: sy / heads.length, z: sz / heads.length };
        }

        if (center) {
          const vRate = allBlind ? 8 : 4;
          const vRad = allBlind ? 40 : 30;

          let focusTarget = null;
          let pCount = 0;
          let accX = 0, accZ = 0;

          // Focus on players in THIS dimension
          for (const p of players) {
            if (!p || !p.isValid || p.dimension.id !== dimId) continue;
            const pl = p.location;
            const dx = pl.x - center.x;
            const dz = pl.z - center.z;
            if (dx * dx + dz * dz < vRad * vRad) {
              accX += pl.x;
              accZ += pl.z;
              pCount++;
            }
          }

          if (pCount > 0) {
            focusTarget = { x: accX / pCount, y: center.y, z: accZ / pCount };
          }

          runVortex(dimension, center, vRate, vRad, focusTarget);
        }
      } else {
        wasAllBlind = false;
      }
    }
  }

  // adaptive throttle: increase throttle when many beams exist
  let BEAM_THROTTLE = stormHeads.length > 3 ? 3 : 1;
  if (stormHeads.length > 8) {
    BEAM_THROTTLE = Math.max(BEAM_THROTTLE, 3);
  }

  // hard cleanup of sheared heads
  for (const head of stormHeads) {
    if (!head?.isValid) continue;
    if (head.hasComponent && head.hasComponent("minecraft:is_sheared")) {
      const id = head.id;
      try { targetedBlocks.delete(id); } catch { }
      try { triggeredBeams.delete(id); } catch { }
      try { beamActive.delete(id); } catch { }
      try { pulledByHead.delete(id); } catch { }
      continue;
    }
  }

  // Build active beams list for player-centric processing (avoid per-beam player scans)
  const activeBeams = [];
  for (const head of stormHeads) {
    if (!head || !head.isValid) continue;
    try {
      // hard disable if sheared
      if (head.hasComponent && head.hasComponent("minecraft:is_sheared")) {
        try { targetedBlocks.delete(head.id); } catch { }
        try { triggeredBeams.delete(head.id); } catch { }
        try { pulledByHead.delete(head.id); } catch { }
        continue;
      }
      const beamLoc = getBeamLoc(head);
      const view = getBeamDir(head);
      const dim = head.dimension;
      const back = cfg.raycastBack || 0;
      const rayOrigin = back ? { x: beamLoc.x - view.x * back, y: beamLoc.y - view.y * back, z: beamLoc.z - view.z * back } : beamLoc;
      let pullStrength = cfg.pullAggressive;
      const ai = head.getDynamicProperty("q_last_action") ?? 0;
      const fr = head.getDynamicProperty("storm_frustration") ?? 0;
      if (ai === 0) pullStrength = cfg.pullAggressive;
      else if (ai === 1) pullStrength = cfg.pullDefensive;
      else if (ai === 2) pullStrength = cfg.pullSiege;
      pullStrength += fr * 0.05;
      pullStrength *= cfg.pullMul;
      const end = { x: rayOrigin.x + view.x * cfg.maxDistance, y: rayOrigin.y + view.y * cfg.maxDistance, z: rayOrigin.z + view.z * cfg.maxDistance };
      activeBeams.push({ id: head.id, head, origin: beamLoc, rayOrigin, view, start: rayOrigin, end, dimId: dim.id, pullStrength, radiusSq: cfg.maxDistance * cfg.maxDistance });
    } catch { }
  }

  // player-centric aggregated processing
  // Always process players every tick to avoid pulsing/jitter from throttled physics
  const throttle = 1; // always process players every tick
  if (activeBeams.length > 0 && (system.currentTick % throttle) === 0) {
    const MAX_ACTIVE = cfg.maxActiveBeamsPerPlayer || 4;
    const playersList = cachedPlayers || world.getAllPlayers();
    for (const p of playersList) {
      if (!p || !p.isValid) continue;
      // ignore creative & spectator players and flying players
      try {
        const gm = p.getGameMode?.();
        if (gm === GameMode.creative) continue;
        if (gm === GameMode.spectator) continue;
      } catch { }
      try { if (p.isFlying) continue; } catch { }
      // respawn immunity
      try {
        const spawnTick = playerRespawnTick.get(p.id);
        if (spawnTick && (system.currentTick - spawnTick) < RESPAWN_IMMUNITY_TICKS) continue;
      } catch { }
      try {
        const pdim = p.dimension?.id;
        const ploc = p.location; if (!ploc) continue;

        // filter to valid beams in this dimension
        const validBeams = activeBeams.filter(b => b.dimId === pdim && b.head?.isValid && !isBeamDisabled(b.head));
        if (!validBeams.length) { ungluePlayer(p.id); continue; }

        let nearby = [];
        for (const b of validBeams) {
          // find closest point on the beam segment
          const closest = closestPointOnSegment(ploc, b.start, b.end);
          const dx = ploc.x - closest.x, dy = ploc.y - closest.y, dz = ploc.z - closest.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          // hysteresis capture: enter at 3, release at 5 blocks to avoid edge flicker
          const CAPTURE_RADIUS = 3;
          const RELEASE_RADIUS = 5;
          const existing = beamCaptured.get(p.id);
          if (existing === b.id) {
            if (d2 > RELEASE_RADIUS * RELEASE_RADIUS) {
              beamCaptured.delete(p.id);
              continue;
            }
          } else {
            if (d2 > CAPTURE_RADIUS * CAPTURE_RADIUS) continue;
            beamCaptured.set(p.id, b.id);
          }

          // prevent pulling if player is inside a block
          try {
            const blk = p.dimension.getBlock(p.location);
            if (blk && blk.typeId && blk.typeId !== "minecraft:air") continue;
          } catch { }

          // line of sight check to closest point
          try {
            if (!hasLineOfSight(p, closest, p.dimension)) continue;
          } catch { }

          nearby.push({ beam: b, d2 });
        }
        if (!nearby.length) continue;
        nearby.sort((a, b) => a.d2 - b.d2);
        const slice = nearby.slice(0, MAX_ACTIVE);
        let totalImp = { x: 0, y: 0, z: 0 };
        let any = false;
        for (const it of slice) {
          const b = it.beam;
          const m = getPullMap(b.id);
          const rec = m.get(p.id);
          // compute impulse for this beam (no apply)
          // hard reject if beam became disabled
          if (isBeamDisabled(b.head)) { ungluePlayer(p.id); continue; }
          const res = computePullImpulse(p, b.rayOrigin, b.view, b.origin, cfg.maxDistance, b.pullStrength, rec?.t ?? null);
          if (!res) continue;
          totalImp.x += res.imp.x; totalImp.y += res.imp.y; totalImp.z += res.imp.z;
          m.set(p.id, { e: p, until: system.currentTick + PULL_STICK_TICKS, t: res.t });
          any = true;
        }
        if (any) {
          // cap combined impulse to avoid violent jumps
          try {
            const mag = Math.hypot(totalImp.x, totalImp.y, totalImp.z) || 0;
            const maxTotal = 1.2; // allow stronger consistent pulls against friction
            if (mag > maxTotal) {
              const k = maxTotal / mag;
              totalImp.x *= k; totalImp.y *= k; totalImp.z *= k;
            }
          } catch { }
          try { p.applyImpulse(totalImp); } catch { }
          // mark beams active for visuals
          for (const it of slice) markBeamActive(it.beam.head, system.currentTick);
        }
      } catch { }
    }
  }

  // after building activeBeams and player-pass, continue per-head processing for world effects
  for (const head of stormHeads) {
    if (!head || !head.isValid) continue;
    const id = head.id;

    // deterministic staggering: keeps load spread, doesn't depend on array order
    const ti = cfg.tickInterval;
    const baseScheduled = ti <= 1 || (((tick + (hashId(id) % ti)) % ti) === 0);
    const heavyScheduled = baseScheduled && ((tick % BEAM_THROTTLE) === 0);
    const scheduled = baseScheduled;

    try {
      const isCmd = head.typeId === "decayed:commanded_wither";

      // keep mark_variant check for commanded wither
      if (isCmd) {
        let mark = 0;
        try { mark = head.getComponent("minecraft:mark_variant")?.value ?? 0; } catch { }
        if (mark < cfg.cmdMinMark || mark > cfg.cmdMaxMark) {
          targetedBlocks.delete(id); triggeredBeams.delete(id);
          continue;
        }
      }

      // disabled states
      if (head.hasComponent("minecraft:is_sheared") || (isCmd && head.hasTag("disabled_beam"))) {
        targetedBlocks.delete(id); triggeredBeams.delete(id);
        continue;
      }

      const isD = isSkin10Dragon(head);
      const beamLoc = getBeamLoc(head);
      const view = getBeamDir(head);
      const dim = head.dimension;

      const back = cfg.raycastBack || 0;
      const rayOrigin = back ? { x: beamLoc.x - view.x * back, y: beamLoc.y - view.y * back, z: beamLoc.z - view.z * back } : beamLoc;

      // AI
      const ai = head.getDynamicProperty("q_last_action") ?? 0;
      const fr = head.getDynamicProperty("storm_frustration") ?? 0;

      let pullStrength = 0.4;
      let destroyRadius = Math.max(3, cfg.baseRadius);
      if (ai === 0) pullStrength = cfg.pullAggressive;
      else if (ai === 1) pullStrength = cfg.pullDefensive;
      else if (ai === 2) { pullStrength = cfg.pullSiege; destroyRadius = cfg.siegeRadius; }
      pullStrength += fr * 0.05;
      pullStrength *= cfg.pullMul;

      // cone pull: only run heavy entity scan on heavyScheduled
      let nearby = [];
      if (heavyScheduled) {
        // early culling: skip scanning if no players are nearby in this dimension
        let hasNearbyPlayer = false;
        try {
          const maxD2 = cfg.maxDistance * cfg.maxDistance;
          for (const p of players) {
            if (!p || !p.isValid || p.dimension.id !== dim.id) continue;
            const pl = p.location; const dx = pl.x - rayOrigin.x, dz = pl.z - rayOrigin.z;
            if (dx * dx + dz * dz <= maxD2) { hasNearbyPlayer = true; break; }
          }
        } catch { }
        if (hasNearbyPlayer) {
          try { nearby = dim.getEntities({ location: rayOrigin, maxDistance: cfg.maxDistance }); } catch { nearby = []; }
        } else nearby = [];
      } else nearby = [];

      let didPull = false; const pulledTick = scheduled ? new Set() : null;

      for (const e of nearby) {
        if (!e || !e.isValid) continue;

        // skip obvious stuff
        try { if (e.hasComponent("projectile")) continue; } catch { }
        const tid = e.typeId;
        if (tid === "minecraft:ender_dragon" || tid === "decayed:storm_head" || tid === "decayed:commanded_wither" || tid === "minecraft:enderman" || tid === "minecraft:falling_block" || tid === "minecraft:item" || tid === "minecraft:display") continue;
        if (tid === "decayed:cluster") {
          try { if (!e.getComponent("minecraft:is_sheared")) continue; } catch { continue; }
        }

        const el = e.location;
        const dx = el.x - rayOrigin.x, dy = el.y - rayOrigin.y, dz = el.z - rayOrigin.z;
        const mag = Math.hypot(dx, dy, dz);
        if (!mag) continue;

        const dot = (dx * view.x + dy * view.y + dz * view.z) / mag;
        if (dot <= cfg.cosThreshold) continue;

        // clamp lateral distance so the cone doesn't grow too wide at long range
        const proj = dot * mag;
        const lateral = Math.sqrt(Math.max(0, mag * mag - proj * proj));
        const maxLateral = cfg.baseRadius + Math.tan((cfg.coneDeg * Math.PI) / 180) * mag * (cfg.coneRadiusScale ?? 0.6);
        if (lateral > maxLateral) continue;

        // player handling is done in the aggregated player-pass below
        if (tid === "minecraft:player") continue;
        // sticky pull: pull to ray and remember for a few ticks
        const m = getPullMap(id);
        const rec = m.get(e.id);
        const newT = pullToRay(e, rayOrigin, view, beamLoc, cfg.maxDistance, pullStrength, rec?.t ?? null);
        m.set(e.id, { e, until: tick + PULL_STICK_TICKS, t: newT });
        pulledTick && pulledTick.add(e.id);
        didPull = true;
      }
      if (didPull) markBeamActive(head, tick);

      // keep pulled entities glued to the current ray for a short window
      const m = pulledByHead.get(id);
      if (m) {
        for (const [eid, rec] of m) {
          const e = rec.e;
          if (!e?.isValid) { m.delete(eid); continue; }

          // don't glue players (players handled in aggregated pass)
          if (e.typeId === "minecraft:player") { m.delete(eid); continue; }

          if (tick >= rec.until) { m.delete(eid); continue; }
          if (e.dimension.id !== dim.id) { m.delete(eid); continue; }

          // distance from ray check
          const el = e.location;
          const dx = el.x - rayOrigin.x;
          const dy = el.y - rayOrigin.y;
          const dz = el.z - rayOrigin.z;
          const proj = dx * view.x + dy * view.y + dz * view.z;

          if (proj < 0 || proj > cfg.maxDistance) { m.delete(eid); continue; }

          const closest = {
            x: rayOrigin.x + view.x * proj,
            y: rayOrigin.y + view.y * proj,
            z: rayOrigin.z + view.z * proj
          };

          const offX = el.x - closest.x;
          const offY = el.y - closest.y;
          const offZ = el.z - closest.z;
          const distToBeam = Math.hypot(offX, offY, offZ);

          // ONLY glue if within 3 blocks of the beam line
          if (distToBeam > 3) { m.delete(eid); continue; }

          rec.t = pullToRay(e, rayOrigin, view, beamLoc, cfg.maxDistance, pullStrength * 0.6, rec.t);
          rec.until = tick + PULL_STICK_TICKS;
        }

        if (!m.size) pulledByHead.delete(id);
      }

      if (!scheduled) continue;

      // raycast for world-eater + sound
      let hit = null;
      try { hit = dim.getBlockFromRay(rayOrigin, view, { maxDistance: cfg.maxDistance }); }
      catch (e) { if (isUnloaded(e)) { targetedBlocks.delete(id); continue; } }

      const block = hit?.block;

      // activation sound (cooldown per head)
      if (hit && !triggeredBeams.has(id)) {
        triggeredBeams.add(id);
        for (const p of players) {
          if (!p || !p.isValid) continue;
          const pl = p.location, ddx = pl.x - beamLoc.x, ddy = pl.y - beamLoc.y, ddz = pl.z - beamLoc.z;
          if (ddx * ddx + ddy * ddy + ddz * ddz < cfg.soundRadiusSq) {
            if (!canPlayTractorSound(p, tick)) continue;
            try { p.playSound("mob.wither_storm.tractor_beam.activate", { location: beamLoc, volume: 1, pitch: 1 }); } catch { }
          }
        }
        system.runTimeout(() => triggeredBeams.delete(id), 80);
      }

      // target block pos (only if loaded)
      let blockPos = null;
      if (block && !IGNORED.has(block.typeId)) {
        try { const l = block.location; blockPos = { x: l.x, y: l.y, z: l.z }; }
        catch (e) { if (isUnloaded(e)) { targetedBlocks.delete(id); continue; } }
      }
      if (!blockPos) { targetedBlocks.delete(id); continue; }

      const track = targetedBlocks.get(id);
      let newDuration = 1, newOffsetIndex = 0;

      // in siege or aggressive: skip warmup
      if (ai === StormAI.ACTION_SIEGE || ai === StormAI.ACTION_AGGRESSIVE) newDuration = cfg.shortTicks + 1;

      if (track) {
        const dx = track.pos.x - blockPos.x, dy = track.pos.y - blockPos.y, dz = track.pos.z - blockPos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= 100 || ai === StormAI.ACTION_SIEGE) {
          newDuration = Math.min(track.duration + 1, cfg.longTicks + 5);
          newOffsetIndex = track.offsetIndex;
        }
      }

      targetedBlocks.set(id, { pos: blockPos, duration: newDuration, offsetIndex: newOffsetIndex });
      const cur = targetedBlocks.get(id);
      const duration = cur.duration;

      // destruction rate (per tick) + frustration boost
      let rate = 0;
      if (ai === StormAI.ACTION_AGGRESSIVE) rate = 60;
      else if (ai === StormAI.ACTION_DEFENSIVE) rate = 10;
      else if (ai === StormAI.ACTION_SIEGE) rate = 120;
      rate += fr * 10;

      if (duration >= cfg.shortTicks) {
        let leader = null, leaderRel = null, processed = 0;

        const actualR = (ai === StormAI.ACTION_SIEGE) ? (destroyRadius + 2) : (destroyRadius + 1);
        const actualR2 = actualR * actualR;

        let idx = cur.offsetIndex;

        while (idx < SPHERE_OFFSETS.length && processed < rate) {
          const off = SPHERE_OFFSETS[idx++];

          if (off.d2 > actualR2) continue;

          const tp = { x: blockPos.x + off.x, y: blockPos.y + off.y, z: blockPos.z + off.z };
          try {
            const blk = dim.getBlock(tp);
            if (!blk || IGNORED.has(blk.typeId)) continue;

            const typeId = blk.typeId;
            blk.setType("minecraft:air");

            if (processed < cfg.maxClusterEntities) {
              const ent = createDisplayEntity(dim, { x: tp.x + 0.5, y: tp.y + 0.5, z: tp.z + 0.5 }, typeId);
              if (!leader) { leader = ent; leaderRel = { x: off.x, y: off.y, z: off.z }; }
              else if (ent?.id) {
                ent.addTag("cluster_child");
                clusterHierarchy.set(ent.id, { leader, offset: { x: off.x - leaderRel.x, y: off.y - leaderRel.y, z: off.z - leaderRel.z } });
              }
            }
            processed++;
          } catch (e) { if (!isUnloaded(e)) { } }
        }

        cur.offsetIndex = idx;
      } else if (duration === cfg.shortTicks) {
        try {
          const blk = dim.getBlock(blockPos);
          if (blk && !IGNORED.has(blk.typeId)) {
            const typeId = blk.typeId;
            blk.setType("minecraft:air");
            createDisplayEntity(dim, { x: blockPos.x + 0.5, y: blockPos.y + 0.5, z: blockPos.z + 0.5 }, typeId);
          }
        } catch (e) { if (isUnloaded(e)) targetedBlocks.delete(id); }
      }
    } catch (e) {
      if (isUnloaded(e)) { targetedBlocks.delete(id); triggeredBeams.delete(id); }
    }
  }
}, 1);
// use this to display the beam overlay
system.afterEvents.scriptEventReceive.subscribe(({ sourceEntity, id, message }) => {
  if (sourceEntity instanceof Player) {
    const beamTick = sourceEntity.getDynamicProperty("beamTicks")
    if (id == "decayed:beam") {
      switch (message) {
        case "on_exit": {
          const asyncFunction = async () => {
            sourceEntity.onScreenDisplay.setTitle("§")
            sourceEntity.setDynamicProperty("beamTicks", undefined)
          }
          asyncFunction()
        }
          break
        case "on_entry": {
          if (beamTick) return
          sourceEntity.onScreenDisplay.setTitle("§o§u§t§l§i§n§e")
        }
          break
        case "debug": {
          console.warn(beamTick, system.currentTick, system.currentTick - beamTick)
        }
          break
      }
    }
  }
})
import { system, world } from "@minecraft/server";
import { cache } from "./cache";
import { clusterHierarchy } from "./clusterData.js";
import { Config } from "../customComponents/config.js";
import { feedStorm } from "../WitherStormTick.js";

// ---------------- Vector helpers ----------------
function len(v) { return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); }
function norm(v) {
  const L = len(v);
  if (L === 0) return { x: 0, y: 0, z: 0 };
  return { x: v.x / L, y: v.y / L, z: v.z / L };
}
function scale(v, s) { return { x: v.x * s, y: v.y * s, z: v.z * s }; }
function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
function lerp(a, b, t) { return a + (b - a) * t; }

// Pseudo-random but deterministic value per entity
function pseudoAngleFromId(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return ((hash >>> 0) / 0xffffffff) * Math.PI * 2;
}

function hasSheared(ent) {
  try {
    if (ent.hasComponent?.("minecraft:is_sheared")) return true;
    return !!ent.getComponent?.("minecraft:is_sheared");
  } catch {
    return false;
  }
}

// unsupported methods are missing.

// ---------------- DEFAULTS (code truth) ----------------
const DEF = {
  cacheInterval: 8,      // ticks
  mainInterval: 4,       // ticks

  maxPullDistance: 120,
  basePull: 0.5,
  maxPull: 0.6,
  beamPull: 0.09,

  farRadius: 5,
  innerRadius: 4,

  collapseRadius: 3,
  collapseRange: 4,

  childSpring: 0.09,
  childDamp: 0.65,
  childMaxImpulse: 0.25,
  childMinK: 0.12,
  verticalBase: 0.05,
  verticalMaxUp: 0.03,
  verticalMaxDown: -0.22,
  verticalSmooth: 0.12,

  // Storm multiplier (dragon skin 1/3 gets boost)
  dragonMult: 4.0,
  defaultMult: 1.0,

  // Singularity logic
  eventHorizon: 2.5,       // dist < 2.5 => consume
  hyperStart: 8.0,
  hyperOrbitKill: 5.0,
  hyperPullMult: 1.5,
  hyperVertMult: 1.5,
  hyperExtraPullMult: 1.8
};

// ---------------- CONFIG SNAPSHOT ----------------
const cfg = { ...DEF };

function toNum(v, fallback) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function getNum(key, fallback, min, max) {
  return clamp(toNum(Config.get(key, fallback), fallback), min, max);
}
function reloadCfg() {
  cfg.cacheInterval = Math.floor(getNum("clusterPull.cache_interval", DEF.cacheInterval, 1, 80));
  cfg.mainInterval  = Math.floor(getNum("clusterPull.main_interval",  DEF.mainInterval,  1, 20));

  cfg.maxPullDistance = getNum("clusterPull.max_distance", DEF.maxPullDistance, 16, 400);
  cfg.basePull        = getNum("clusterPull.base_pull", DEF.basePull, 0.01, 3.0);
  cfg.maxPull         = getNum("clusterPull.max_pull",  DEF.maxPull,  0.01, 4.0);
  cfg.beamPull        = getNum("clusterPull.beam_pull", DEF.beamPull, 0.0,  4.0);

  cfg.farRadius      = getNum("clusterPull.far_radius", DEF.farRadius, 1, 60);
  cfg.innerRadius    = getNum("clusterPull.inner_radius", DEF.innerRadius, 0.5, 40);
  cfg.collapseRadius = getNum("clusterPull.collapse_radius", DEF.collapseRadius, 0.5, 40);
  cfg.collapseRange  = getNum("clusterPull.collapse_range", DEF.collapseRange, 1, 120);
  cfg.childSpring     = getNum("clusterPull.child_spring", DEF.childSpring, 0.01, 1.5);
  cfg.childDamp       = getNum("clusterPull.child_damp", DEF.childDamp, 0.0, 3.0);
  cfg.childMaxImpulse = getNum("clusterPull.child_max_impulse", DEF.childMaxImpulse, 0.01, 2.0);
  cfg.childMinK       = getNum("clusterPull.child_min_k", DEF.childMinK, 0.0, 0.9);

  cfg.verticalBase    = getNum("clusterPull.vertical_base", DEF.verticalBase, 0.0, 1.0);
  cfg.verticalMaxUp   = getNum("clusterPull.vert_max_up", DEF.verticalMaxUp, -2.0, 2.0);
  cfg.verticalMaxDown = getNum("clusterPull.vert_max_down", DEF.verticalMaxDown, -6.0, 1.0);
  cfg.verticalSmooth  = getNum("clusterPull.vert_smooth", DEF.verticalSmooth, 0.0, 1.0);

  cfg.dragonMult  = getNum("clusterPull.dragon_mult", DEF.dragonMult, 0.1, 10.0);
  cfg.defaultMult = getNum("clusterPull.default_mult", DEF.defaultMult, 0.1, 10.0);

  cfg.eventHorizon       = getNum("clusterPull.event_horizon", DEF.eventHorizon, 0.5, 10);
  cfg.hyperStart         = getNum("clusterPull.hyper_start", DEF.hyperStart, 1, 40);
  cfg.hyperOrbitKill     = getNum("clusterPull.hyper_orbit_kill", DEF.hyperOrbitKill, 0.5, 30);
  cfg.hyperPullMult      = getNum("clusterPull.hyper_pull_mult", DEF.hyperPullMult, 0.1, 10);
  cfg.hyperVertMult      = getNum("clusterPull.hyper_vert_mult", DEF.hyperVertMult, 0.1, 10);
  cfg.hyperExtraPullMult = getNum("clusterPull.hyper_extra_pull_mult", DEF.hyperExtraPullMult, 0.1, 12);

  if (cfg.verticalMaxDown > cfg.verticalMaxUp) {
    const mid = (cfg.verticalMaxDown + cfg.verticalMaxUp) * 0.5;
    cfg.verticalMaxDown = mid - 0.01;
    cfg.verticalMaxUp = mid + 0.01;
  }
  if (cfg.maxPull < cfg.basePull * 0.25) cfg.maxPull = cfg.basePull * 0.25;
}
reloadCfg();
system.runInterval(reloadCfg, 40);

// Temps to reduce GC churn
const TMP_RAW = { x: 0, y: 0, z: 0 };
const TMP_HORIZ = { x: 0, y: 0, z: 0 };

// Per-cluster state
const clusterState = new WeakMap();

// ---------------- CACHED CLUSTERS ----------------
system.runInterval(() => {
  if (system.currentTick % cfg.cacheInterval !== 0) return;
  const dim = world.getDimension("overworld");

  // Find a storm to use as location for item search
  const stormsForItems = dim.getEntities({ families: ["wither_storm"] });
  let itemEntities = [];
  if (stormsForItems.length > 0) {
      const mainStorm = stormsForItems[0]; // Use first storm found for location
      itemEntities = dim.getEntities({ type: "item", location: mainStorm.location, maxDistance: 120 });
  }

  try { 
    const clusters = dim.getEntities({ type: "decayed:cluster" });
    cache.shakingClusters = [...clusters, ...itemEntities]; 
  }
  catch { cache.shakingClusters = []; }
}, 1);

// ---------------- MAIN VORTEX ----------------
system.runInterval(() => {
  if (system.currentTick % cfg.mainInterval !== 0) return;

  const overworld = world.getDimension("overworld");
  if (!overworld) return;

  const mainStorm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  if (!mainStorm || !mainStorm.isValid?.()) return;

  const sLoc = mainStorm.location;
  const clusters = cache.shakingClusters;
  if (!clusters || clusters.length === 0) return;

  // Storm multiplier
  let stormMult = cfg.defaultMult;
  try {
    if (mainStorm.typeId === "minecraft:ender_dragon") {
      const skin = mainStorm.getComponent("minecraft:skin_id")?.value ?? 0;
      if (skin === 1 || skin === 3) stormMult = cfg.dragonMult;
    } else if (mainStorm.typeId === "decayed:commanded_wither") {
      stormMult = 2.5; // Buff commanded wither pull (was 1.0)
    }
  } catch {}

  // Vortex Y core
  let vortexY = sLoc.y;
  try {
    if (mainStorm.typeId === "minecraft:ender_dragon") vortexY = sLoc.y + 1;
    else if (mainStorm.typeId === "decayed:commanded_wither") vortexY = sLoc.y - 0.5;
  } catch {}

  const collapseStart = cfg.farRadius + cfg.collapseRange;

  // Build quick lookup maps once per tick
  const byId = new Map();
  for (const e of clusters) if (e && e.isValid?.()) byId.set(e.id, e);

  const childrenByLeader = new Map();
  try {
    for (const [cid, rel] of clusterHierarchy) {
      const lid = rel?.leaderId ?? rel?.leader?.id;
      if (!lid) continue;
      let arr = childrenByLeader.get(lid);
      if (!arr) childrenByLeader.set(lid, (arr = []));
      arr.push(cid);
    }
  } catch {}

  const consumedLeaderIds = new Set();

  for (const c of clusters) {
    if (!c || !c.isValid?.()) continue;

    const isItem = c.typeId === "minecraft:item"; // Identify item entities

    try {
      const reqShear = !!Config.get("clusterPull.require_sheared", false);
      if (reqShear && !isItem && !hasSheared(c)) {
        continue;
      }
    } catch {}

// ===== CHILD FOLLOW + COMPRESSION (IMPULSE SPRING; requires sheared) =====
if (c.hasTag?.("cluster_child")) {
  const rel = clusterHierarchy?.get?.(c.id);
  const leader = rel?.leader;
  if (leader && leader.isValid?.()) {
    const lLoc = leader.location, off = rel?.offset ?? { x: 0, y: 0, z: 0 };

    const dx = sLoc.x - lLoc.x, dy = vortexY - lLoc.y, dz = sLoc.z - lLoc.z;
    const lDist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const start = Math.max(collapseStart, 30), end = cfg.collapseRadius;
    const den = (start - end) || 1;
    let k = clamp((lDist - end) / den, 0, 1);
    k = k * k * (3 - 2 * k); // smoothstep
    if (k < cfg.childMinK) k = cfg.childMinK;

    const p = c.location;
    const target = { x: lLoc.x + off.x * k, y: lLoc.y + off.y * k, z: lLoc.z + off.z * k };
    const v = c.getVelocity?.() ?? { x: 0, y: 0, z: 0 };

    let ix = (target.x - p.x) * cfg.childSpring - v.x * cfg.childDamp;
    let iy = (target.y - p.y) * cfg.childSpring - v.y * cfg.childDamp;
    let iz = (target.z - p.z) * cfg.childSpring - v.z * cfg.childDamp;

    const mag = Math.sqrt(ix * ix + iy * iy + iz * iz);
    if (mag > cfg.childMaxImpulse) { const s = cfg.childMaxImpulse / (mag || 1); ix *= s; iy *= s; iz *= s; }
    iy = clamp(iy, cfg.verticalMaxDown, cfg.verticalMaxUp);

    try { c.applyImpulse({ x: ix, y: iy, z: iz }); } catch {}
    continue;
  } else {
    try { clusterHierarchy?.delete?.(c.id); } catch {}
    try { c.removeTag?.("cluster_child"); } catch {}
  }
}

    const cLoc = c.location;

    // RAW VECTOR
    TMP_RAW.x = sLoc.x - cLoc.x;
    TMP_RAW.y = vortexY - cLoc.y;
    TMP_RAW.z = sLoc.z - cLoc.z;

    const dist = len(TMP_RAW);
    if (!dist || dist > cfg.maxPullDistance) continue;

    // EVENT HORIZON (consume + CREDIT GROWTH)
    // ITEMS get a larger hitboz (6.0) to ensure they are cleaned up fast.
    const killDist = isItem ? 6.0 : 4.0; // Cluster kill radius now 4.0 (was 2.5)

    if (dist < killDist) {
      const lid = c.id;
      const kids = childrenByLeader.get(lid);
      const feedN = 1 + (kids?.length ?? 0);

      try { feedStorm(mainStorm, feedN); } catch {}

      consumedLeaderIds.add(lid);
      try { c.remove(); } catch {}
      if (kids?.length) {
        for (const cid of kids) {
          const child = byId.get(cid);
          try { child?.remove(); } catch {}
          try { clusterHierarchy?.delete?.(cid); } catch {}
        }
      }
      continue;
    }

    const fullDir = norm(TMP_RAW);

    // HORIZONTAL VECTOR
    TMP_HORIZ.x = sLoc.x - cLoc.x;
    TMP_HORIZ.y = 0;
    TMP_HORIZ.z = sLoc.z - cLoc.z;

    let horizDist = len(TMP_HORIZ);

    // Cluster state
    let state = clusterState.get(c);
    if (!state) {
      state = { nearTicks: 0, mustMove: false, lastVy: 0 };
      clusterState.set(c, state);
    }

    if (dist < 6) state.nearTicks++;
    else state.nearTicks = 0;

    // RADIAL DIR
    let radialDir;
    if (horizDist < 0.05) {
      const baseAngle = pseudoAngleFromId(c.id);
      const t = system.currentTick * 0.05;
      const angle = baseAngle + t;
      radialDir = { x: Math.cos(angle), y: 0, z: Math.sin(angle) };
      horizDist = 1;
    } else {
      radialDir = { x: TMP_HORIZ.x / horizDist, y: 0, z: TMP_HORIZ.z / horizDist };
    }
    const tangentDir = norm({ x: -radialDir.z, y: 0, z: radialDir.x });

    // BASE PHASE
    let orbitW, radialW, pullMag, vertScale;
    if (dist > cfg.farRadius) {
      orbitW = 1.0; radialW = 0.35;
      pullMag = cfg.basePull * 0.7 * stormMult;
      vertScale = 0.2;
    } else if (dist > cfg.innerRadius) {
      orbitW = 0.7; radialW = 0.8;
      pullMag = cfg.basePull * 1.0 * stormMult;
      vertScale = 0.7;
    } else {
      orbitW = 0.1; radialW = 1.1;
      pullMag = cfg.basePull * 1.3 * stormMult;
      vertScale = 1.4;
    }

    // HYPER-GRAVITY
    if (dist < cfg.hyperStart) {
      pullMag *= cfg.hyperPullMult;
      vertScale *= cfg.hyperVertMult;
      if (dist < cfg.hyperOrbitKill) {
        orbitW = 0; radialW = 1.0;
        pullMag *= cfg.hyperExtraPullMult;
      }
    }
    
    // ITEM OVERRIDE: INSTANT SUCTION
    if (isItem) {
        orbitW = 0;        // No orbit, straight line
        radialW = 1.0;     // Pure radial pull
        pullMag *= 1.5;    // 3x speed
        vertScale *= 3.0;  // Lift fast
    }

    // COLLAPSE CURVE
    let collapse = 0;
    if (dist < collapseStart) {
      const t = clamp((collapseStart - dist) / (collapseStart - cfg.collapseRadius), 0, 1);
      collapse = t * t * (3 - 2 * t);
    }
    const collapseBoost = 0.9 * collapse;
    radialW *= 1 + 1.8 * collapseBoost;
    orbitW *= 1 - 0.85 * collapseBoost;
    if (orbitW < 0) orbitW = 0;

    // UNSTUCK BOOST
    if (state.nearTicks > 40) { radialW *= 1.3; orbitW *= 0.8; vertScale *= 1.25; }
    if (state.nearTicks > 80) { radialW *= 1.7; orbitW *= 0.4; vertScale *= 1.6; }

    if (pullMag > cfg.maxPull) pullMag = cfg.maxPull;

    // BLENDED DIR
    const mixDir = norm({
      x: radialDir.x * radialW + tangentDir.x * orbitW,
      y: 0,
      z: radialDir.z * radialW + tangentDir.z * orbitW
    });

    // VERTICAL
    const dyToCore = vortexY - cLoc.y;
    let vy = dyToCore * (cfg.verticalBase * 1.2) * vertScale;
    vy = clamp(vy, cfg.verticalMaxDown, cfg.verticalMaxUp);

    let impulse = { x: mixDir.x * pullMag, y: vy, z: mixDir.z * pullMag };

    // BEAM BOOST
    if (c.hasTag("beam")) {
      let b = cfg.beamPull * stormMult;
      if (dist < cfg.farRadius) b *= 1.3;
      const cap = cfg.maxPull * 1.6;
      if (b > cap) b = cap;
      impulse = scale(fullDir, b);
      impulse.y = clamp(impulse.y, cfg.verticalMaxDown, cfg.verticalMaxUp);
    }

    // ANTI-STALLED
    if (Math.abs(impulse.x) < 0.01 && Math.abs(impulse.z) < 0.01) {
      const angle = pseudoAngleFromId(c.id);
      const n = 0.08;
      impulse.x = Math.cos(angle) * n;
      impulse.z = Math.sin(angle) * n;
      const signY = Math.sign(dyToCore || fullDir.y || 1);
      impulse.y += 0.008 * signY;
      state.mustMove = true;
    }

    if (state.mustMove) {
      impulse.x *= 1.15; impulse.z *= 1.15;
      const signY = Math.sign(dyToCore || fullDir.y || 1);
      impulse.y += 0.006 * signY;
    }

    // HARD COLLAPSE VERY CLOSE
    if (dist < cfg.collapseRadius * 0.8) {
      const minCorePull = Math.max(pullMag, 0.32 * stormMult);
      impulse.x = fullDir.x * minCorePull;
      impulse.z = fullDir.z * minCorePull;
      let snapVy = dyToCore * 0.18;
      snapVy = clamp(snapVy, cfg.verticalMaxDown, cfg.verticalMaxUp);
      impulse.y = snapVy;
    }

    // VERTICAL SMOOTHING
    const blendedY = lerp(state.lastVy ?? 0, impulse.y, cfg.verticalSmooth);
    impulse.y = clamp(blendedY, cfg.verticalMaxDown, cfg.verticalMaxUp);
    state.lastVy = impulse.y;

    // APPLY
    const before = c.location;
    try { c.applyImpulse(impulse); } catch {}
    const after = c.location;
    const moved =
      Math.abs(after.x - before.x) +
      Math.abs(after.y - before.y) +
      Math.abs(after.z - before.z) > 0.001;

    state.mustMove = !moved;
  }
}, 1);
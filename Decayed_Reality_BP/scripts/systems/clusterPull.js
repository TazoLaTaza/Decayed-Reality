// clusterPull (merged) — old behavior prioritized, new upgrades integrated

import { system, world } from "@minecraft/server";
import { cache } from "./cache";
import { clusterHierarchy } from "./clusterData.js";
import { Config } from "../customComponents/config.js";
import { feedStorm } from "../WitherStormTick.js";

// ---------- small vec helpers ----------
const len = (v) => Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z);
const norm = (v) => { const L = len(v); return L ? { x:v.x/L, y:v.y/L, z:v.z/L } : {x:0,y:0,z:0}; };
const scale = (v,s) => ({ x:v.x*s, y:v.y*s, z:v.z*s });
const clamp = (n,a,b) => (n<a? a : n>b? b : n);
const lerp = (a,b,t) => a + (b-a)*t;

function pseudoAngleFromId(id){
  let h = 0; for (let i=0;i<id.length;i++) h = (h*31 + id.charCodeAt(i))|0;
  return ((h>>>0)/0xffffffff) * Math.PI * 2;
}
function hasSheared(ent){
  try{
    if (ent.hasComponent?.("minecraft:is_sheared")) return true;
    return !!ent.getComponent?.("minecraft:is_sheared");
  } catch { return false; }
}

// ---------- defaults (match OLD) ----------
const DEF = {
  cacheInterval: 8,   // ticks
  mainInterval: 3,    // ticks

  clusterType: "decayed:cluster",
  includeItems: true,
  itemSearchRadius: 120,
  itemStormFamily: "wither_storm",

  requireSheared: true, // OLD priority: only pull "active/sheared" clusters (children always follow)

  maxDistance: 140,
  basePull: 0.6,
  maxPull: 0.8,
  beamPull: 0.09,

  farRadius: 5,
  innerRadius: 2,

  collapseRadius: 3,
  collapseRange: 10,

  verticalBase: 0.05,
  vertMaxUp: 0.05,
  vertMaxDown: -0.22,
  vertSmooth: 0.12,

  // storm multipliers
  defaultMult: 1.0,
  dragonMult: 4.0,
  commandedMult: 2.5,

  // consume radius (OLD values)
  killDistCluster: 4.0,
  killDistItem: 6.0,

  // hyper-gravity (OLD values)
  hyperStart: 8.0,
  hyperOrbitKill: 5.0,
  hyperPullMult: 1.5,
  hyperVertMult: 1.5,
  hyperExtraPullMult: 1.8,

  // new upgrades
  childCompress: true,          // shrink child offsets near the core
  childCompressStart: 30,       // dist where tightening begins (clamped vs collapseStart)
  childCompressEnd: 2.5,        // dist where offsets are basically 0
  creditChildrenOnConsume: true,// if leader eaten, count children too
  creditItemsOnConsume: false   // OLD priority: items do NOT feed growth (prevents exploits)
};

const cfg = { ...DEF };

const cfgGet = (k, fb) => { try { return Config?.get?.(k, fb) ?? fb; } catch { return fb; } };
const getNum = (k, fb, a, b) => clamp(Number(cfgGet(k, fb)), a, b);
const getInt = (k, fb, a, b) => Math.floor(getNum(k, fb, a, b));
const getBool = (k, fb) => {
  const v = cfgGet(k, fb);
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (["1","true","yes","y","on"].includes(s)) return true;
    if (["0","false","no","n","off"].includes(s)) return false;
  }
  return fb;
};

function reloadCfg(){
  cfg.cacheInterval = getInt("clusterPull.cache_interval", DEF.cacheInterval, 1, 80);
  cfg.mainInterval  = getInt("clusterPull.main_interval",  DEF.mainInterval,  1, 20);

  cfg.maxDistance = getNum("clusterPull.max_distance", DEF.maxDistance, 16, 500);
  cfg.basePull    = getNum("clusterPull.base_pull",    DEF.basePull,    0.01, 5);
  cfg.maxPull     = getNum("clusterPull.max_pull",     DEF.maxPull,     0.01, 8);
  cfg.beamPull    = getNum("clusterPull.beam_pull",    DEF.beamPull,    0, 8);

  cfg.farRadius      = getNum("clusterPull.far_radius",      DEF.farRadius,      1, 80);
  cfg.innerRadius    = getNum("clusterPull.inner_radius",    DEF.innerRadius,    0.25, 80);
  cfg.collapseRadius = getNum("clusterPull.collapse_radius", DEF.collapseRadius, 0.25, 80);
  cfg.collapseRange  = getNum("clusterPull.collapse_range",  DEF.collapseRange,  1, 200);

  cfg.verticalBase = getNum("clusterPull.vertical_base", DEF.verticalBase, 0, 2);
  cfg.vertMaxUp    = getNum("clusterPull.vert_max_up",   DEF.vertMaxUp,   -2, 2);
  cfg.vertMaxDown  = getNum("clusterPull.vert_max_down", DEF.vertMaxDown, -8, 2);
  cfg.vertSmooth   = getNum("clusterPull.vert_smooth",   DEF.vertSmooth,   0, 1);

  cfg.defaultMult   = getNum("clusterPull.default_mult",   DEF.defaultMult,   0.1, 20);
  cfg.dragonMult    = getNum("clusterPull.dragon_mult",    DEF.dragonMult,    0.1, 20);
  cfg.commandedMult = getNum("clusterPull.commanded_mult", DEF.commandedMult, 0.1, 20);

  // NOTE: new file had event_horizon but didn't actually use it; here it DOES.
  cfg.killDistCluster = getNum("clusterPull.event_horizon", DEF.killDistCluster, 0.5, 12);
  cfg.killDistItem    = getNum("clusterPull.item_horizon",  DEF.killDistItem,    0.5, 20);

  cfg.hyperStart         = getNum("clusterPull.hyper_start",          DEF.hyperStart,         1, 60);
  cfg.hyperOrbitKill     = getNum("clusterPull.hyper_orbit_kill",     DEF.hyperOrbitKill,     0.5, 40);
  cfg.hyperPullMult      = getNum("clusterPull.hyper_pull_mult",      DEF.hyperPullMult,      0.1, 20);
  cfg.hyperVertMult      = getNum("clusterPull.hyper_vert_mult",      DEF.hyperVertMult,      0.1, 20);
  cfg.hyperExtraPullMult = getNum("clusterPull.hyper_extra_pull_mult",DEF.hyperExtraPullMult, 0.1, 30);

  cfg.requireSheared = getBool("clusterPull.require_sheared", DEF.requireSheared);

  cfg.includeItems     = getBool("clusterPull.include_items", DEF.includeItems);
  cfg.itemSearchRadius = getNum("clusterPull.item_radius", DEF.itemSearchRadius, 8, 512);

  cfg.childCompress      = getBool("clusterPull.child_compress", DEF.childCompress);
  cfg.childCompressStart = getNum("clusterPull.child_compress_start", DEF.childCompressStart, 5, 200);
  cfg.childCompressEnd   = getNum("clusterPull.child_compress_end",   DEF.childCompressEnd,   0.5, 50);

  cfg.creditChildrenOnConsume = getBool("clusterPull.credit_children", DEF.creditChildrenOnConsume);
  cfg.creditItemsOnConsume    = getBool("clusterPull.credit_items",    DEF.creditItemsOnConsume);

  // sanity
  if (cfg.vertMaxDown > cfg.vertMaxUp) { const m = (cfg.vertMaxDown + cfg.vertMaxUp) * 0.5; cfg.vertMaxDown = m - 0.01; cfg.vertMaxUp = m + 0.01; }
  if (cfg.maxPull < cfg.basePull * 0.25) cfg.maxPull = cfg.basePull * 0.25;
}
reloadCfg();
system.runInterval(reloadCfg, 40);

// temps
const TMP_RAW = { x:0,y:0,z:0 };
const TMP_H   = { x:0,y:0,z:0 };
const stateByEnt = new WeakMap();

// ---------- cache clusters + nearby items ----------
system.runInterval(() => {
  if (system.currentTick % cfg.cacheInterval) return;
  const dim = world.getDimension("overworld"); if (!dim) return;

  let clusters = [];
  let items = [];

  try { clusters = dim.getEntities({ type: cfg.clusterType }); } catch {}

  if (cfg.includeItems) {
    try {
      const storms = dim.getEntities({ families: [cfg.itemStormFamily] });
      if (storms.length) items = dim.getEntities({ type:"item", location: storms[0].location, maxDistance: cfg.itemSearchRadius });
    } catch {}
  }

  cache.shakingClusters = clusters.length || items.length ? [...clusters, ...items] : [];
}, 1);

// ---------- main vortex ----------
system.runInterval(() => {
  if (system.currentTick % cfg.mainInterval) return;

  const dim = world.getDimension("overworld"); if (!dim) return;
  const mainStorm = dim.getEntities({ families: ["main_wither_storm"] })[0];
  if (!mainStorm || !mainStorm.isValid?.()) return;

  const sLoc = mainStorm.location;
  const ents = cache.shakingClusters;
  if (!ents?.length) return;

  // storm mult (old behavior)
  let stormMult = cfg.defaultMult;
  try{
    if (mainStorm.typeId === "minecraft:ender_dragon") {
      const skin = mainStorm.getComponent("minecraft:skin_id")?.value ?? 0;
      if (skin === 1 || skin === 3) stormMult = cfg.dragonMult;
    } else if (mainStorm.typeId === "decayed:commanded_wither") {
      stormMult = cfg.commandedMult;
    }
  } catch {}

  // vortex Y (old behavior)
  let vortexY = sLoc.y;
  try{
    if (mainStorm.typeId === "minecraft:ender_dragon") vortexY = sLoc.y + 1;
    else if (mainStorm.typeId === "decayed:commanded_wither") vortexY = sLoc.y - 0.5;
  } catch {}

  const collapseStart = cfg.farRadius + cfg.collapseRange;

  // build maps only if we might credit children on consume
  let byId = null, kidsByLeader = null;
  if (cfg.creditChildrenOnConsume) {
    byId = new Map();
    for (const e of ents) if (e && e.isValid?.()) byId.set(e.id, e);

    try {
      if (clusterHierarchy && typeof clusterHierarchy[Symbol.iterator] === "function") {
        kidsByLeader = new Map();
        for (const [cid, rel] of clusterHierarchy) {
          const lid = rel?.leaderId ?? rel?.leader?.id;
          if (!lid) continue;
          let arr = kidsByLeader.get(lid);
          if (!arr) kidsByLeader.set(lid, (arr = []));
          arr.push(cid);
        }
      }
    } catch {}
  }

  for (const e of ents) {
    if (!e || !e.isValid?.()) continue;

    const isItem = e.typeId === "minecraft:item";
    const isCluster = e.typeId === cfg.clusterType;

    // ---- child follow (always, even if not sheared) ----
    if (!isItem && e.hasTag?.("cluster_child")) {
      const rel = clusterHierarchy?.get?.(e.id);
      if (rel) {
        const leader = rel.leader;
        if (leader && leader.isValid?.()) {
          const lLoc = leader.location;
          const off = rel.offset ?? {x:0,y:0,z:0};

          let k = 1;
          if (cfg.childCompress) {
            const dx = sLoc.x - lLoc.x, dy = vortexY - lLoc.y, dz = sLoc.z - lLoc.z;
            const lDist = Math.sqrt(dx*dx + dy*dy + dz*dz);

            const start = Math.max(collapseStart, cfg.childCompressStart);
            const end = cfg.childCompressEnd;

            k = clamp((lDist - end) / (start - end), 0, 1);
            k = k*k*(3 - 2*k); // smoothstep
          }

          try {
            e.teleport({ x: lLoc.x + off.x*k, y: lLoc.y + off.y*k, z: lLoc.z + off.z*k });
            e.clearVelocity?.();
          } catch {}
          continue;
        } else {
          try { clusterHierarchy?.delete?.(e.id); } catch {}
          try { e.removeTag?.("cluster_child"); } catch {}
        }
      }
    }

    // ---- OLD priority: only pull sheared clusters (items always) ----
    if (isCluster && cfg.requireSheared && !hasSheared(e)) continue;

    const loc = e.location;

    // raw vector to core
    TMP_RAW.x = sLoc.x - loc.x;
    TMP_RAW.y = vortexY - loc.y;
    TMP_RAW.z = sLoc.z - loc.z;

    const dist = len(TMP_RAW);
    if (!dist || dist > cfg.maxDistance) continue;

    // ---- consume ----
    const killDist = isItem ? cfg.killDistItem : cfg.killDistCluster;
    if (dist < killDist) {
      // old priority: items don't feed growth unless explicitly enabled
      const shouldFeed = (!isItem) || cfg.creditItemsOnConsume;
      if (shouldFeed) {
        let feedN = 1;

        if (!isItem && cfg.creditChildrenOnConsume && kidsByLeader) {
          const kids = kidsByLeader.get(e.id);
          if (kids?.length) {
            feedN += kids.length;
            for (const cid of kids) {
              const child = byId?.get(cid);
              try { child?.remove?.(); } catch {}
              try { clusterHierarchy?.delete?.(cid); } catch {}
            }
          }
        }

        try { feedStorm?.(mainStorm, feedN); } catch {}
      }

      try { e.remove?.(); } catch {}
      try { clusterHierarchy?.delete?.(e.id); } catch {}
      continue;
    }

    const fullDir = norm(TMP_RAW);

    // horizontal to center
    TMP_H.x = sLoc.x - loc.x;
    TMP_H.y = 0;
    TMP_H.z = sLoc.z - loc.z;

    let hDist = len(TMP_H);

    let st = stateByEnt.get(e);
    if (!st) { st = { near: 0, must: false, lastVy: 0 }; stateByEnt.set(e, st); }
    st.near = dist < 6 ? (st.near + 1) : 0;

    // radial/tangent
    let radial;
    if (hDist < 0.05) {
      const a = pseudoAngleFromId(e.id) + system.currentTick * 0.05;
      radial = { x: Math.cos(a), y: 0, z: Math.sin(a) };
      hDist = 1;
    } else radial = { x: TMP_H.x / hDist, y: 0, z: TMP_H.z / hDist };

    const tang = norm({ x: -radial.z, y: 0, z: radial.x });

    // phase weights (OLD)
    let orbitW, radialW, pullMag, vertScale;
    if (dist > cfg.farRadius) {
      orbitW=1.0; radialW=0.35; pullMag=cfg.basePull*0.7*stormMult; vertScale=0.2;
    } else if (dist > cfg.innerRadius) {
      orbitW=0.7; radialW=0.8;  pullMag=cfg.basePull*1.0*stormMult; vertScale=0.7;
    } else {
      orbitW=0.1; radialW=1.1;  pullMag=cfg.basePull*1.3*stormMult; vertScale=1.4;
    }

    // hyper gravity (OLD)
    if (dist < cfg.hyperStart) {
      pullMag *= cfg.hyperPullMult;
      vertScale *= cfg.hyperVertMult;
      if (dist < cfg.hyperOrbitKill) {
        orbitW = 0; radialW = 1.0;
        pullMag *= cfg.hyperExtraPullMult;
      }
    }

    // item override (OLD)
    if (isItem) { orbitW = 0; radialW = 1.0; pullMag *= 3.0; vertScale *= 3.0; }

    // collapse curve (OLD)
    let collapse = 0;
    if (dist < collapseStart) {
      const t = clamp((collapseStart - dist) / (collapseStart - cfg.collapseRadius), 0, 1);
      collapse = t*t*(3 - 2*t);
    }
    const boost = 0.9 * collapse;
    radialW *= 1 + 1.8 * boost;
    orbitW *= 1 - 0.85 * boost;
    if (orbitW < 0) orbitW = 0;

    // near-core unstuck (OLD)
    if (st.near > 40) { radialW *= 1.3; orbitW *= 0.8; vertScale *= 1.25; }
    if (st.near > 80) { radialW *= 1.7; orbitW *= 0.4; vertScale *= 1.6; }

    if (pullMag > cfg.maxPull) pullMag = cfg.maxPull;

    const mix = norm({
      x: radial.x*radialW + tang.x*orbitW,
      y: 0,
      z: radial.z*radialW + tang.z*orbitW
    });

    const dy = vortexY - loc.y;
    let vy = dy * (cfg.verticalBase * 1.2) * vertScale;
    vy = clamp(vy, cfg.vertMaxDown, cfg.vertMaxUp);

    let imp = { x: mix.x * pullMag, y: vy, z: mix.z * pullMag };

    // beam boost (OLD)
    if (e.hasTag?.("beam")) {
      let b = cfg.beamPull * stormMult;
      if (dist < cfg.farRadius) b *= 1.3;
      const cap = cfg.maxPull * 1.6;
      if (b > cap) b = cap;
      imp = scale(fullDir, b);
      imp.y = clamp(imp.y, cfg.vertMaxDown, cfg.vertMaxUp);
    }

    // anti-stall (OLD)
    if (Math.abs(imp.x) < 0.01 && Math.abs(imp.z) < 0.01) {
      const a = pseudoAngleFromId(e.id);
      imp.x = Math.cos(a) * 0.08;
      imp.z = Math.sin(a) * 0.08;
      imp.y += 0.008 * Math.sign(dy || fullDir.y || 1);
      st.must = true;
    }
    if (st.must) {
      imp.x *= 1.15; imp.z *= 1.15;
      imp.y += 0.006 * Math.sign(dy || fullDir.y || 1);
    }

    // hard collapse very close (OLD)
    if (dist < cfg.collapseRadius * 0.8) {
      const minPull = Math.max(pullMag, 0.32 * stormMult);
      imp.x = fullDir.x * minPull;
      imp.z = fullDir.z * minPull;
      let snap = clamp(dy * 0.18, cfg.vertMaxDown, cfg.vertMaxUp);
      imp.y = snap;
    }

    // smooth vertical
    imp.y = clamp(lerp(st.lastVy || 0, imp.y, cfg.vertSmooth), cfg.vertMaxDown, cfg.vertMaxUp);
    st.lastVy = imp.y;

    // apply impulse + smarter moved test (still keeps old "mustMove" intent)
    let moved = false;
    try {
      e.applyImpulse(imp);
      const v = e.getVelocity?.();
      if (v) moved = (Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z)) > 0.001;
    } catch {}

    if (!moved) {
      // fallback (API implementations vary)
      try {
        const a = e.location;
        moved = (Math.abs(a.x - loc.x) + Math.abs(a.y - loc.y) + Math.abs(a.z - loc.z)) > 0.001;
      } catch {}
    }

    st.must = !moved;
  }
}, 1);

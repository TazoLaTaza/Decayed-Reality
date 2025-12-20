import { system, world } from "@minecraft/server";
import { cache } from "./systems/cache.js";
import { StormAI } from "./systems/stormAI.js";

const overworld = world.getDimension("overworld");
const TICK_INTERVAL = 3; // ~0.15s

const LAG_MS_THRESHOLD = 25;
const LAG_FUNCTION_COOLDOWN_TICKS = 20 * 5; // 5s cooldown @ 20 TPS
let lastLagFunctionTick = -999999;

function runLagFunction() {
  const now = system.currentTick;
  if (now - lastLagFunctionTick < LAG_FUNCTION_COOLDOWN_TICKS) return;
  lastLagFunctionTick = now;
  try { overworld.runCommandAsync("function lag"); } catch {}
}

// ---------- time ----------
const TPS = 20;
const CMD_STAGE_INTERVAL_TICKS = 2 * 60 * TPS;     // 2 min -> next stage
const DRAGON_STAGE_INTERVAL_TICKS = 20 * 60 * TPS; // 20 min -> next stage

// ---------- light vector helpers ----------
const norm = v => { const l = Math.hypot(v.x, v.y, v.z); return l ? ({ x: v.x / l, y: v.y / l, z: v.z / l }) : ({ x: 0, y: 0, z: 0 }); };
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (v, s) => ({ x: v.x * s, y: v.y * s, z: v.z * s });

function caretAxesFromForward(forwardDir) {
  const forward = norm(forwardDir);
  const pitch = -Math.asin(forward.y);
  const yaw = Math.atan2(forward.x, forward.z);

  const f = norm({ x: Math.cos(pitch) * Math.sin(yaw), y: -Math.sin(pitch), z: Math.cos(pitch) * Math.cos(yaw) });

  let r = norm({ x: Math.sin(yaw - Math.PI / 2), y: 0, z: Math.cos(yaw - Math.PI / 2) });
  if (Math.abs(r.x) < 1e-6 && Math.abs(r.y) < 1e-6 && Math.abs(r.z) < 1e-6) r = { x: 1, y: 0, z: 0 };

  const u = norm({ x: -Math.sin(pitch) * Math.sin(yaw), y: Math.cos(pitch), z: -Math.sin(pitch) * Math.cos(yaw) });
  return { forward: f, right: r, up: u };
}

// ---------------- Storm growth stages (NEW) ----------------
const STAGES = [
  [2, "decayed:stage0.1"],
  [4, "decayed:stage0.2"],
  [6, "decayed:stage0.3"],
  [8, "decayed:stage0.4"],
  [12, "decayed:stage0.5"],
  [36, "decayed:stage0.6"],
  [40, "decayed:stage0.7"],
  [44, "decayed:stage0.8"],
  [48, "decayed:stage0.9"],
  [60, "decayed:stage1.0"],
  [104, "decayed:stage1.0_covered1"],
  [106, "decayed:stage1.0_covered2"],
  [108, "decayed:stage1.0_covered3"],
  [110, "decayed:stage1.0_covered4"],
  [114, "decayed:stage1.1"],
  [124, "decayed:stage1.2"],
  [148, "decayed:stage1.3"],
  [168, "decayed:stage1.4"],
  [198, "decayed:stage1.5"],
  [210, "decayed:stage1.6"],
  [220, "decayed:stage1.7"],
  [240, "decayed:stage1.8"],
  [250, "decayed:stage1.9"],
  [270, "decayed:stage2.0"],
  [280, "decayed:stage2.1"],
  [288, "decayed:stage2.2"],
  [296, "decayed:stage2.3"],
  [302, "decayed:stage2.4"],
  [308, "decayed:stage2.5"],
  [314, "decayed:stage2.6"],
  [320, "decayed:stage2.7"],
  [326, "decayed:stage2.8"],
  [332, "decayed:stage2.8"],
  [338, "decayed:stage2.9"],
  [344, "decayed:stage3.0"],
  [348, "decayed:stage3.1"],
  [352, "decayed:stage3.2"],
  [358, "decayed:stage3.3"],
  [364, "decayed:stage3.4"],
  [368, "decayed:stage3.5"],
  [372, "decayed:stage3.6"],
  [376, "decayed:stage3.7"],
  [380, "decayed:stage3.8"],
  [384, "decayed:stage3.8"],
  [390, "decayed:stage3.9"],
  [396, "decayed:destroyer_stage"]
];

const DRAGON_STAGES = [
  [1255, "decayed:phase4.1"],
  [1405, "decayed:phase4.2"],
  [1655, "decayed:phase4.3"],
  [1805, "decayed:phase4.4"],
  [2055, "decayed:phase4.5"],
  [2500, "decayed:phase5"],
  [2955, "decayed:phase5.1"],
  [3055, "decayed:phase5.2"],
  [3555, "decayed:phase5.3"],
  [3900, "decayed:phase5.4"],
  [4250, "decayed:phase5.5"]
];
// ---------------- Devour Storm Stages (skin_id 3) ----------------
const DEVOUR_STAGES = [
  [1200, "decayed:devour_phase2"],
  [1805, "devour:vortex_ring_level1"],
  [2400, "decayed:devour_phase3"],
  [2800, "decayed:devour_phase4"],
  [3305, "devour:vortex_ring_level2"],
  [3700, "decayed:devour_phase5"],
  [4400, "decayed:devour_phase6"],
  [4705, "devour:vortex_ring_level3"],
  [5400, "decayed:devour_phase7"],
  [5906, "devour:vortex_ring_level4"],
  [6400, "devour:vortex_ring_level5"]
];

// ---------------- CLUSTER ABSORB RADII ----------------
const CMD_CLUSTER_ABSORB_RADIUS = 5.0;
const DRAGON_CLUSTER_ABSORB_RADIUS = 7;
const DEFAULT_CLUSTER_ABSORB_RADIUS = 1.5;

// ---------------- Commanded Wither chase ----------------
const CHASE_DISTANCE = 30;

// ---------------- ENTITY HELPERS ----------------
const hasFamily = (e, fam) => { try { return !!e.getComponent("minecraft:type_family")?.hasTypeFamily?.(fam); } catch { return false; } };
const getSkinId = e => { try { return e.getComponent("minecraft:skin_id")?.value ?? 0; } catch { return 0; } };

function getAbsorbCenter(storm) {
  const l = storm.location;
  let y = l.y;
  if (storm.typeId === "minecraft:ender_dragon") y = l.y + 1;
  else if (storm.typeId === "decayed:commanded_wither") y = l.y - 0.5;
  return { x: l.x, y, z: l.z };
}
function getAbsorbRadius(storm) {
  if (!storm?.isValid?.()) return DEFAULT_CLUSTER_ABSORB_RADIUS;
  if (storm.typeId === "minecraft:ender_dragon" && hasFamily(storm, "main_wither_storm")) return DRAGON_CLUSTER_ABSORB_RADIUS;
  if (storm.typeId === "decayed:commanded_wither") return CMD_CLUSTER_ABSORB_RADIUS;
  return DEFAULT_CLUSTER_ABSORB_RADIUS;
}

function applyClusterGrowthAndStages(storm) {
  const isDragon = storm.typeId === "minecraft:ender_dragon" && hasFamily(storm, "main_wither_storm");
  const skinId = isDragon ? getSkinId(storm) : 0;
  const isDragonSkin1 = isDragon && skinId === 1;
  const isDragonSkin3 = isDragon && skinId === 3;

  try { StormAI.onFed(storm); } catch {}

  // 1) Generic storms / commanded wither
  if (!isDragonSkin1 && !isDragonSkin3) {
    let g = storm.getDynamicProperty("smallWitherGrowth") ?? 0;
    g++;
    storm.setDynamicProperty("smallWitherGrowth", g);

    const hit = STAGES.find(([limit]) => g === limit);
    if (hit) {
      const ev = hit[1];
      try { storm.triggerEvent(ev); } catch {}

      if (ev === "decayed:destroyer_stage") {
        try { storm.dimension.spawnEntity("decayed:wither_storm", storm.location); } catch (e) { console.warn("Failed to spawn decayed:wither_storm:", e); }
      }
    }
    return;
  }

  // 2) Dragon Storm (skin 1)
  if (isDragonSkin1) {
    let g = storm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
    g++;
    storm.setDynamicProperty("destroyerWitherGrowth", g);

    const hit = DRAGON_STAGES.find(([limit]) => g === limit);
    if (hit) { try { storm.triggerEvent(hit[1]); } catch {} }
    return;
  }

  // 3) Devour Storm (skin 3)
  if (isDragonSkin3) {
    let g = storm.getDynamicProperty("DevourWitherGrowth") ?? 0;
    g++;
    storm.setDynamicProperty("DevourWitherGrowth", g);

    const hit = DEVOUR_STAGES.find(([limit]) => g === limit);
    if (hit) { try { storm.triggerEvent(hit[1]); } catch {} }
  }
}

export function feedStorm(storm, amount = 1) {
  if (!storm?.isValid?.()) return;
  amount = Math.max(1, amount | 0);
  for (let i = 0; i < amount; i++) { try { applyClusterGrowthAndStages(storm); } catch {} }
}

// Passive evolution: *advance to the next stage* on a real-time schedule
function advanceToNextStage(storm, propName, stageList) {
  let g = storm.getDynamicProperty(propName) ?? 0;
  const next = stageList.find(([limit]) => limit > g);
  if (!next) return false;

  const [limit, ev] = next;
  storm.setDynamicProperty(propName, limit);
  try { storm.triggerEvent(ev); } catch {}

  if (ev === "decayed:destroyer_stage") {
    try { storm.dimension.spawnEntity("decayed:wither_storm", storm.location); } catch {}
  }
  return true;
}
function passiveStageTick(storm, key, intervalTicks, propName, stageList) {
  if (!storm?.isValid?.()) return false;
  const now = system.currentTick;
  const last = storm.getDynamicProperty(key);
  // Important: don't evolve immediately when an entity first spawns.
  // If the timer was never initialized, start it now and wait a full interval.
  if (typeof last !== "number") {
    try { storm.setDynamicProperty(key, now); } catch {}
    return false;
  }
  if (now - last < intervalTicks) return false;

  // Only stamp time if there is actually a stage to advance to
  let g = storm.getDynamicProperty(propName) ?? 0;
  if (!stageList.some(([limit]) => limit > g)) return false;

  storm.setDynamicProperty(key, now);
  return advanceToNextStage(storm, propName, stageList);
}

// Cache for the main storm entity
let cachedMainStorm = null;

// =======================================================
// MAIN LOOP
// =======================================================
system.runInterval(() => {
  const __startMs = Date.now();
  try {
  // 1) Main storm
  if (!cachedMainStorm || !cachedMainStorm.isValid?.()) cachedMainStorm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  const mainStorm = cachedMainStorm;
  if (!mainStorm) return;

  try { StormAI.update(mainStorm); } catch {}

  // 2) Commanded Withers (AI + particles + passive stage progress + optional erasure)
  let commandedWithers = [];
  try { commandedWithers = overworld.getEntities({ type: "decayed:commanded_wither" }) || []; } catch {}

  const players = cache.players || [];

  if (commandedWithers.length) {
    for (const w of commandedWithers) {
      if (!w?.isValid?.()) continue;

      try { StormAI.update(w); } catch {}

      const wLoc = w.location;
      let variant = 0;
      try {
        variant = w.getComponent("minecraft:mark_variant")?.value ?? w.getComponent("minecraft:variant")?.value ?? 0;
      } catch {}

      // Particles / aura by variant
      try {
        if (variant > 2 && system.currentTick % 15 === 0) overworld.spawnParticle("decayed:decay_aura_commanded", { x: wLoc.x, y: wLoc.y + 0.5, z: wLoc.z });
        if (variant > 12 && system.currentTick % 40 === 0) overworld.spawnParticle("decayed:commanded_wither_detectorB", { x: wLoc.x, y: wLoc.y - 3.5, z: wLoc.z });
      } catch {}

      // Passive evolution: commanded -> next stage every 2 minutes
      try { passiveStageTick(w, "passive_cmd_stage_tick", CMD_STAGE_INTERVAL_TICKS, "smallWitherGrowth", STAGES); } catch {}

      // Optional Matter-Erasure (kept from old, but throttled + capped to avoid lag spikes)
      // Only when it is "strong" (variant > 12), and only every 10 ticks.
      if (variant > 12 && system.currentTick % 10 === 0) {
        const r = 4; // 9x9x9
        const bx = Math.floor(wLoc.x), by = Math.floor(wLoc.y + 1), bz = Math.floor(wLoc.z);
        let eaten = 0;

        for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
          const p = { x: bx + x, y: by + y, z: bz + z };
          try {
            const b = w.dimension.getBlock(p);
            if (!b || b.isAir || b.typeId === "minecraft:bedrock") continue;
            b.setType("minecraft:air");
            eaten++;
            if (Math.random() < 0.25) w.dimension.spawnParticle("decayed:cluster_break", { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 });
          } catch {}
        }

        // Cap feeding so it doesn't rocket to endgame by shaving one hill
        if (eaten) feedStorm(w, Math.min(eaten, 10));
      }

      // (Chase logic intentionally left disabled in your original for dragonBehavior.js compatibility.)
      // But we still compute nearest player if you later re-enable the block.
      if (players.length) {
        let nearest = null, best = Infinity;
        for (const pl of players) {
          if (!pl?.isValid?.()) continue;
          const dx = pl.location.x - wLoc.x, dy = pl.location.y - wLoc.y, dz = pl.location.z - wLoc.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < best) { best = d2; nearest = pl; }
        }
        if (nearest) {
          const dist = Math.sqrt(best);
          if (dist >= CHASE_DISTANCE) {
            /* movement disabled (unchanged) */
          }
        }
      }
    }
  }

  // 3) ABSORB clusters & GROW storm
  let storms = [];
  try { storms = overworld.getEntities({ families: ["wither_storm"] }) || []; } catch {}

  // Merge commanded withers in (unique by id)
  if (commandedWithers.length) {
    const seen = new Set(storms.map(e => e?.id).filter(Boolean));
    for (const w of commandedWithers) if (w?.isValid?.() && !seen.has(w.id)) { seen.add(w.id); storms.push(w); }
  }

  let clusters = [];
  try { clusters = overworld.getEntities({ type: "decayed:cluster" }) || []; } catch {}

  if (storms.length && clusters.length) {
    const consumed = new WeakSet();

    for (const storm of storms) {
      if (!storm?.isValid?.()) continue;
      const c = getAbsorbCenter(storm);
      const r2 = Math.pow(getAbsorbRadius(storm), 2);

      for (const cl of clusters) {
        if (!cl?.isValid?.() || consumed.has(cl)) continue;
        const l = cl.location;
        const dx = l.x - c.x, dy = l.y - c.y, dz = l.z - c.z;
        if (dx * dx + dy * dy + dz * dz > r2) continue;

        consumed.add(cl);
        try { applyClusterGrowthAndStages(storm); } catch {}
        try { cl.remove(); } catch {}
      }
    }
  }

  // 4) Passive evolution for the MAIN dragon body: next stage every 20 minutes (skin 1 or 3)
  if (mainStorm.typeId === "minecraft:ender_dragon") {
    try {
      const skinId = getSkinId(mainStorm);
      if (skinId === 1) passiveStageTick(mainStorm, "passive_dragon_stage_tick", DRAGON_STAGE_INTERVAL_TICKS, "destroyerWitherGrowth", DRAGON_STAGES);
      else if (skinId === 3) passiveStageTick(mainStorm, "passive_devour_stage_tick", DRAGON_STAGE_INTERVAL_TICKS, "DevourWitherGrowth", DEVOUR_STAGES);
    } catch (e) {
      console.warn("Passive evolution error:", e);
    }
  }

  // 5) Riding setup (kept from old, with teleport_rider added for stability)
  if (system.currentTick % 10 === 0) {
    try {
      const rc = overworld.runCommandAsync.bind(overworld);
      rc("ride @e[type=decayed:storm_head] start_riding @e[type=minecraft:ender_dragon,c=1] teleport_rider");
      rc("execute as @e[type=decayed:storm_head] run ride @s start_riding @e[type=ender_dragon,family=!main_wither_storm,c=1] teleport_rider until_full");
    } catch {}
  }

  // 6) Splitted dragon caret teleports (heads & direction helpers)
  try {
    const splitted = overworld.getEntities({ type: "ender_dragon", tags: ["splitted"] }) || [];
    const devour = overworld.getEntities({ type: "ender_dragon", tags: ["devour"] }) || [];
    // Merge lists (unique entities)
    const seen = new Set();
    const sources = [];
    for (const d of splitted) { if (!seen.has(d.id)) { seen.add(d.id); sources.push(d); } }
    for (const d of devour) { if (!seen.has(d.id)) { seen.add(d.id); sources.push(d); } }

    const helpersLeft = cache.s_l2 || [], helpersRight = cache.s_r2 || [], dirHelpers = cache.directionHelpers || [];

    for (const dragon of sources) {
      if (!dragon?.isValid?.()) continue;

      const axes = caretAxesFromForward(dragon.getViewDirection());
      const loc = dragon.location;
      const faceFar = add(loc, scale(axes.forward, 500));

      const s_l2 = add(loc, add(scale(axes.right, -25), scale(axes.up, -13)));
      const s_r2 = add(loc, add(scale(axes.right, 25), scale(axes.up, -13)));
      const dir = add(loc, add(scale(axes.up, 90), scale(axes.forward, 50)));

      for (const e of helpersLeft) if (e?.isValid?.()) e.teleport(s_l2, { facingLocation: faceFar });
      for (const e of helpersRight) if (e?.isValid?.()) e.teleport(s_r2, { facingLocation: faceFar });
      for (const e of dirHelpers) if (e?.isValid?.()) e.teleport(dir, { facingLocation: faceFar });
    }
  } catch {}
  } finally {
    const __dt = Date.now() - __startMs;
    if (__dt >= LAG_MS_THRESHOLD) runLagFunction();
  }
}, TICK_INTERVAL);


system.afterEvents.scriptEventReceive.subscribe(ev => {
  const storm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  if (!storm) return;

  const skinId = getSkinId(storm);

  // Dragon (skin 1): simulate absorbing 1 cluster
  if (ev.id === "decayed:storm_cluster_absorb" && skinId === 1) {
    let g = storm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
    g += 1;
    storm.setDynamicProperty("destroyerWitherGrowth", g);

    // catch-up so nothing is skipped (even if something jumps the number)
    for (const [limit, eventName] of DRAGON_STAGES) {
      const key = "phase_reached_" + eventName;
      const already = storm.getDynamicProperty(key) ?? false;
      if (g >= limit && !already) {
        try { storm.triggerEvent(eventName); } catch {}
        storm.setDynamicProperty(key, true);
      }
    }
  }

  // Devour (skin 3): simulate absorbing 1 cluster
  if (ev.id === "decayed:devour_cluster_absorb" && skinId === 3) {
    let g = storm.getDynamicProperty("DevourWitherGrowth") ?? 0;
    g += 1;
    storm.setDynamicProperty("DevourWitherGrowth", g);

    for (const [limit, eventName] of DEVOUR_STAGES) {
      const key = "phase_reached_" + eventName;
      const already = storm.getDynamicProperty(key) ?? false;
      if (g >= limit && !already) {
        try { storm.triggerEvent(eventName); } catch {}
        storm.setDynamicProperty(key, true);
      }
    }
  }
});
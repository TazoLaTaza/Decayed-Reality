import { system, world } from "@minecraft/server";
import { cache } from "./systems/cache.js";
import { StormAI } from "./systems/stormAI.js";

const overworld = world.getDimension("overworld");
const TICK_INTERVAL = 3; // ~0.15s
let dragonPassiveTimer = 0;

// ---------------------- DEVOLVE (COMMANDED WITHER) ----------------------
// The commanded wither should regress ("devolve") if it stops absorbing clusters.
// These are intentionally easy to tune.
const CMD_DEVOLVE_DELAY_TICKS = 20 * 30; // 30s after last feed before devolve starts
const CMD_DEVOLVE_STEP_TICKS = 20 * 15;  // then drop one stage every 15s
const DP_CMD_LAST_FED = "ws_cmd_last_fed_tick";
const DP_CMD_LAST_DEVOLVE = "ws_cmd_last_devolve_tick";
const DP_STAGE_CMD_IDX = "ws_cmd_stage_idx";
const DP_STAGE_DRAGON_IDX = "ws_dragon_stage_idx";
const DP_STAGE_DEVOUR_IDX = "ws_devour_stage_idx";
const clamp = (n, a, b) => (n < a ? a : n > b ? b : n);
// Cache for the main storm entity
let cachedMainStorm = null;

// ---------------------- VECTOR HELPERS ----------------------
function norm(v) {
  const len = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  return len === 0 ? { x: 0, y: 0, z: 0 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}
function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
function scale(v, s) {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

// Build caret axes (^X ^Y ^Z) from a forward direction vector.
function caretAxesFromForward(forwardDir) {
  const forward = norm(forwardDir);
  const pitch = -Math.asin(forward.y);
  const yaw = Math.atan2(forward.x, forward.z);

  const forwardAxis = norm({
    x: Math.cos(pitch) * Math.sin(yaw),
    y: -Math.sin(pitch),
    z: Math.cos(pitch) * Math.cos(yaw)
  });

  let rightAxis = norm({
    x: Math.sin(yaw - Math.PI / 2),
    y: 0,
    z: Math.cos(yaw - Math.PI / 2)
  });

  // Fallback if rightAxis degenerates
  if (
    Math.abs(rightAxis.x) < 1e-6 &&
    Math.abs(rightAxis.y) < 1e-6 &&
    Math.abs(rightAxis.z) < 1e-6
  ) {
    rightAxis = { x: 1, y: 0, z: 0 };
  }

  const upAxis = norm({
    x: -Math.sin(pitch) * Math.sin(yaw),
    y: Math.cos(pitch),
    z: -Math.sin(pitch) * Math.cos(yaw)
  });

  return { forward: forwardAxis, right: rightAxis, up: upAxis };
}

// ---------------- Storm growth stages ----------------
const STAGES = [
  [2, "decayed:stage0.1"],
  [4, "decayed:stage0.2"],
  [6, "decayed:stage0.3"],
  [8, "decayed:stage0.4"],
  [12, "decayed:stage0.5"],
  [18, "decayed:stage0.6"],
  [20, "decayed:stage0.7"],
  [22, "decayed:stage0.8"],
  [24, "decayed:stage0.9"],
  [30, "decayed:stage1.0"],
  [52, "decayed:stage1.0_covered1"],
  [53, "decayed:stage1.0_covered2"],
  [54, "decayed:stage1.0_covered3"],
  [55, "decayed:stage1.0_covered4"],
  [57, "decayed:stage1.1"],
  [62, "decayed:stage1.2"],
  [74, "decayed:stage1.3"],
  [84, "decayed:stage1.4"],
  [99, "decayed:stage1.5"],
  [113, "decayed:stage1.6"],
  [118, "decayed:stage1.7"],
  [132, "decayed:stage1.8"],
  [136, "decayed:stage1.9"],
  [152, "decayed:stage2.0"],
  [156, "decayed:stage2.1"],
  [159, "decayed:stage2.2"],
  [165, "decayed:stage2.3"],
  [174, "decayed:stage2.4"],
  [184, "decayed:stage2.5"],
  [196, "decayed:stage2.6"],
  [210, "decayed:stage2.7"],
  [215, "decayed:stage2.8"],
  [219, "decayed:stage2.8"],
  [223, "decayed:stage2.9"],
  [229, "decayed:stage3.0"],
  [233, "decayed:stage3.1"],
  [236, "decayed:stage3.2"],
  [239, "decayed:stage3.3"],
  [241, "decayed:stage3.4"],
  [245, "decayed:stage3.5"],
  [248, "decayed:stage3.6"],
  [253, "decayed:stage3.7"],
  [265, "decayed:stage3.8"],
  [269, "decayed:stage3.8"],
  [273, "decayed:stage3.9"],
  [301, "decayed:destroyer_stage"]
];

// Triggered ONLY when entity is main_wither_storm AND skin_id = 1
const DRAGON_STAGES = [
  [205, "decayed:phase4.1"],
  [305, "decayed:phase4.2"],
  [405, "decayed:phase4.3"],
  [505, "decayed:phase4.4"],
  [605, "decayed:phase4.5"],
  [700, "decayed:phase5"],
  [805, "decayed:phase5.1"],
  [905, "decayed:phase5.2"],
  [1005, "decayed:phase5.3"],
  [1100, "decayed:phase5.4"],
  [1200, "decayed:phase5.5"]
];
const DRAGON_PASSIVE_INTERVAL = 400;

// ---------------- Devour Storm Stages (skin_id 3) ----------------
const DEVOUR_STAGES = [
  [200, "decayed:devour_phase1"],
  [300, "decayed:devour_phase2"],
  [305, "devour:vortex_ring_level_1"],
  [400, "decayed:devour_phase3"],
  [500, "decayed:devour_phase4"],
  [505, "devour:vortex_ring_level_2"],
  [600, "decayed:devour_phase5"],
  [700, "decayed:devour_phase6"],
  [705, "devour:vortex_ring_level_3"],
  [800, "decayed:devour_phase7"],
  [906, "devour:vortex_ring_level_4"],
  [1000, "devour:vortex_ring_level_5"]
];

const dpFallback = new Map(); // entityId -> Map(key->number)

function getNumDP(entity, key, def = 0) {
  if (!entity || !entity.isValid?.()) return def;

  try {
    const v = entity.getDynamicProperty(key);
    if (typeof v === "number") return v;
  } catch {}

  const id = entity.id;
  const map = id ? dpFallback.get(id) : null;
  if (map && typeof map.get(key) === "number") return map.get(key);
  return def;
}

function setNumDP(entity, key, value) {
  if (!entity || !entity.isValid?.()) return;
  const num = Number.isFinite(value) ? value : 0;

  try {
    entity.setDynamicProperty(key, num);
    return;
  } catch {}

  const id = entity.id;
  if (!id) return;
  let map = dpFallback.get(id);
  if (!map) {
    map = new Map();
    dpFallback.set(id, map);
  }
  map.set(key, num);
}

// Returns stage index based on thresholds. Can be -1 if growth is below first threshold.
function idxFromGrowth(growth, stageList) {
  let idx = -1;
  for (let i = 0; i < stageList.length; i++) {
    if (growth >= stageList[i][0]) idx = i;
    else break;
  }
  return idx;
}

// Stage "setter": optional reset event then exactly one stage event.
// resetEvent should remove any previous stage state if your BP uses component groups.
function syncStageFromGrowth(storm, growth, stageList, idxKey, options = {}) {
  const {
    resetEvent = null,
    spawnDestroyerBody = false,
    destroyerSpawnKey = "ws_destroyer_body_spawned"
  } = options;

  const want = idxFromGrowth(growth, stageList);
  const cur = getNumDP(storm, idxKey, -999);

  // First time: initialize without spamming multiple events.
  if (cur === -999) {
    setNumDP(storm, idxKey, want);
    if (resetEvent) {
      try { storm.triggerEvent(resetEvent); } catch {}
    }
    if (want >= 0) {
      try { storm.triggerEvent(stageList[want][1]); } catch {}
    }
    return;
  }

  if (want === cur) return;

  // Optional reset to make the stage behave like a true "set".
  if (resetEvent) {
    try { storm.triggerEvent(resetEvent); } catch {}
  }

  if (want >= 0) {
    const eventName = stageList[want][1];
    try { storm.triggerEvent(eventName); } catch {}

    // Only spawn destroyer body the first time we ever reach destroyer stage on forward progress.
    if (spawnDestroyerBody && eventName === "decayed:destroyer_stage" && want > cur) {
      const already = getNumDP(storm, destroyerSpawnKey, 0);
      if (!already) {
        try {
          storm.dimension.spawnEntity("decayed:wither_storm", storm.location);
          setNumDP(storm, destroyerSpawnKey, 1);
        } catch (e) {
          console.warn("Failed to spawn decayed:wither_storm:", e);
        }
      }
    }
  }

  setNumDP(storm, idxKey, want);
}

function feedStorm(storm, points = 1, opts = {}) {
  const { touchCmdFed = false, notifyAI = true } = opts;

  // Only treat it as "fed" when it was actually fed by a cluster (or you explicitly want it).
  if (notifyAI) {
    try { StormAI.onFed(storm); } catch {}
  }

  const isDragon = storm.typeId === "minecraft:ender_dragon" && hasFamily(storm, "main_wither_storm");
  const skinId = isDragon ? getStormSkinIdIfDragon(storm) : 0;
  const isDragonSkin1 = isDragon && skinId === 1;
  const isDragonSkin3 = isDragon && skinId === 3;

  // 1) Generic storms / commanded wither
  if (!isDragonSkin1 && !isDragonSkin3) {
    // Use safe DP access (falls back to in-script memory if the DP isn't registered)
    let growth = getNumDP(storm, "smallWitherGrowth", 0);
    growth = Math.max(0, growth + points);
    setNumDP(storm, "smallWitherGrowth", growth);

    // "Setter" stage sync: ONE event for the resulting stage.
    // If you create these reset events in BP, stages become fully reversible.
    syncStageFromGrowth(storm, growth, STAGES, DP_STAGE_CMD_IDX, {
      resetEvent: "decayed:stage_reset",
      spawnDestroyerBody: true
    });

    // Commanded-withers specifically reset their starve timer when they absorb.
    if (touchCmdFed && storm.typeId === "decayed:commanded_wither") {
      const t = system.currentTick;
      setNumDP(storm, DP_CMD_LAST_FED, t);
      setNumDP(storm, DP_CMD_LAST_DEVOLVE, t);
    }
    return;
  }

  // 2) Dragon Storm (skin_id = 1)
  if (isDragonSkin1) {
    let growth = getNumDP(storm, "destroyerWitherGrowth", 0);
    growth = Math.max(0, growth + points);
    setNumDP(storm, "destroyerWitherGrowth", growth);

    syncStageFromGrowth(storm, growth, DRAGON_STAGES, DP_STAGE_DRAGON_IDX, {
      resetEvent: "decayed:phase_reset",
      spawnDestroyerBody: false
    });
    return;
  }

  // 3) Devour Storm (skin_id = 3)
  if (isDragonSkin3) {
    let growth = getNumDP(storm, "DevourWitherGrowth", 0);
    growth = Math.max(0, growth + points);
    setNumDP(storm, "DevourWitherGrowth", growth);

    syncStageFromGrowth(storm, growth, DEVOUR_STAGES, DP_STAGE_DEVOUR_IDX, {
      resetEvent: "decayed:devour_reset",
      spawnDestroyerBody: false
    });
  }
}

function devolveCommanded(w) {
  if (!w || !w.isValid?.()) return;
  if (w.typeId !== "decayed:commanded_wither") return;

  const tick = system.currentTick;

  let lastFed = getNumDP(w, DP_CMD_LAST_FED, tick);
  // If the DP isn't registered, keep state in memory.
  if (!Number.isFinite(lastFed)) lastFed = tick;
  setNumDP(w, DP_CMD_LAST_FED, lastFed);

  // Not starving yet.
  if (tick - lastFed < CMD_DEVOLVE_DELAY_TICKS) return;

  let lastStep = getNumDP(w, DP_CMD_LAST_DEVOLVE, lastFed);
  if (!Number.isFinite(lastStep)) lastStep = lastFed;
  setNumDP(w, DP_CMD_LAST_DEVOLVE, lastStep);
  if (tick - lastStep < CMD_DEVOLVE_STEP_TICKS) return;

  // Devolve by *points* (not snapping to threshold). This makes regression feel correct.
  let g = getNumDP(w, "smallWitherGrowth", 0);
  if (!Number.isFinite(g)) g = 0;

  if (g <= 0) {
    setNumDP(w, DP_CMD_LAST_DEVOLVE, tick);
    return;
  }

  g = Math.max(0, g - 1);
  setNumDP(w, "smallWitherGrowth", g);

  syncStageFromGrowth(w, g, STAGES, DP_STAGE_CMD_IDX, {
    resetEvent: "decayed:stage_reset",
    spawnDestroyerBody: false
  });

  setNumDP(w, DP_CMD_LAST_DEVOLVE, tick);
}

// ---------------- CLUSTER ABSORB RADII ----------------
// Keep commanded wither radius at 1.5
const CMD_CLUSTER_ABSORB_RADIUS = 1.5;
// Wither Storm (ender dragon) radius is 7
const DRAGON_CLUSTER_ABSORB_RADIUS = 7;
// Any other storm bodies keep 1.5 (same as commanded)
const DEFAULT_CLUSTER_ABSORB_RADIUS = 1.5;

// ---------------- Commanded Wither chase ----------------
const CHASE_DISTANCE = 30;
const CMD_BASE_SPEED = 0.1;
const CMD_MAX_SPEED = 0.10;
const CMD_FAR_DISTANCE = 45;

// ---------------- FAMILY HELPERS ----------------
function hasFamily(entity, familyName) {
  try {
    const fam = entity.getComponent("minecraft:type_family");
    return !!fam?.hasTypeFamily?.(familyName);
  } catch {
    return false;
  }
}

function getStormSkinIdIfDragon(storm) {
  try {
    return storm.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
}

// Use the same “core Y” offsets as your vortex logic
function getAbsorbCenter(storm) {
  const loc = storm.location;
  let y = loc.y;

  // Match your clusterPull behavior
  if (storm.typeId === "minecraft:ender_dragon") y = loc.y + 1;
  else if (storm.typeId === "decayed:commanded_wither") y = loc.y - 0.5;

  return { x: loc.x, y, z: loc.z };
}

function getAbsorbRadius(storm) {
  if (!storm || !storm.isValid?.()) return DEFAULT_CLUSTER_ABSORB_RADIUS;

  if (storm.typeId === "minecraft:ender_dragon" && hasFamily(storm, "main_wither_storm")) {
    return DRAGON_CLUSTER_ABSORB_RADIUS;
  }
  if (storm.typeId === "decayed:commanded_wither") {
    return CMD_CLUSTER_ABSORB_RADIUS;
  }
  return DEFAULT_CLUSTER_ABSORB_RADIUS;
}

function applyClusterGrowthAndStages(storm) {
  const isCmd = storm?.typeId === "decayed:commanded_wither";
  feedStorm(storm, 1, { touchCmdFed: isCmd });
}

// =======================================================
// MAIN LOOP
// =======================================================
system.runInterval(() => {
  // 1) Main storm & storm family
  if (!cachedMainStorm || !cachedMainStorm.isValid?.()) {
    // Pick the real core storm body (avoid severeds/dead forms).
    try {
      const candidates = overworld.getEntities({
        type: "minecraft:ender_dragon",
        families: ["main_wither_storm"]
      }) || [];

      let best = null;
      let bestHp = -1;
      for (const e of candidates) {
        if (!e || !e.isValid?.()) continue;

        // Exclude severeds & death.
        try {
          if (e.hasTag?.("s_l") || e.hasTag?.("s_r")) continue;
        } catch {}

        let v = 0;
        try { v = e.getComponent("minecraft:variant")?.value ?? 0; } catch {}
        if (v === 13 || v === 14 || v === 15) continue;

        const nt = e.nameTag ?? "";
        if (nt === "s_l" || nt === "s_r" || nt === "s_l2" || nt === "s_r2") continue;

        let hp = 0;
        try { hp = e.getComponent("minecraft:health")?.currentValue ?? 0; } catch {}

        if (hp > bestHp) {
          bestHp = hp;
          best = e;
        }
      }
      cachedMainStorm = best;
    } catch {
      cachedMainStorm = null;
    }
  }
  const mainStorm = cachedMainStorm;
  if (!mainStorm) return;

  // Run AI for main storm
  try { StormAI.update(mainStorm); } catch {}

  // Cache players list (used for commanded chasing)
  const players = cache.players || [];

  // 2) Commanded Wither logic (chase + particles)
  let commandedWithers = [];
  try {
    commandedWithers = overworld.getEntities({ type: "decayed:commanded_wither" });
  } catch {
    commandedWithers = [];
  }

  if (players.length && commandedWithers.length) {
    for (const w of commandedWithers) {
      if (!w || !w.isValid?.()) continue;

      // AI updates (enrage/defense etc)
      try { StormAI.update(w); } catch {}

      const wLoc = w.location;

      // --- find nearest player ---
      let nearest = null;
      let nearestDistSq = Infinity;

      for (const pl of players) {
        if (!pl || !pl.isValid?.()) continue;
        const dx = pl.location.x - wLoc.x;
        const dy = pl.location.y - wLoc.y;
        const dz = pl.location.z - wLoc.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < nearestDistSq) {
          nearestDistSq = distSq;
          nearest = pl;
        }
      }

      if (nearest) {
        const pLoc = nearest.location;
        const dist = Math.sqrt(nearestDistSq);

        if (dist >= CHASE_DISTANCE) {
          let vx = pLoc.x - wLoc.x;
          let vy = pLoc.y - wLoc.y;
          let vz = pLoc.z - wLoc.z;

          if (dist > 0.0001) {
            vx /= dist;
            vy /= dist;
            vz /= dist;
          }

          let speed =
            CMD_BASE_SPEED +
            (dist / CMD_FAR_DISTANCE) * (CMD_MAX_SPEED - CMD_BASE_SPEED);
          if (speed > CMD_MAX_SPEED) speed = CMD_MAX_SPEED;

try {
  const vel = w.getVelocity?.() ?? { x: 0, y: 0, z: 0 };


  const desiredVX = vx * speed;
  const desiredVZ = vz * speed;

  // Error 
  let ix = desiredVX - vel.x;
  let iz = desiredVZ - vel.z;


  const IMPULSE_CAP = 0.08; 
  const mag = Math.hypot(ix, iz) || 1;
  if (mag > IMPULSE_CAP) {
    ix = (ix / mag) * IMPULSE_CAP;
    iz = (iz / mag) * IMPULSE_CAP;
  }

  // Keep Y gentle (or 0 if you want it to not “fly up”)
  const iy = clamp(vy * 0.02, -0.03, 0.03);

  w.applyImpulse({ x: ix, y: iy, z: iz });
} catch {}

          // Face the player
          try {
            const yaw = Math.atan2(-vx, vz) * (180 / Math.PI);
            const rot = w.getRotation();
            w.setRotation({ x: rot.x, y: yaw });
          } catch {}
        }
      }

      // --- particles / aura by variant ---
      try {
        const variant =
          w.getComponent("minecraft:mark_variant")?.value ??
          w.getComponent("minecraft:variant")?.value ??
          0;

        if (variant > 2 && system.currentTick % 15 === 0) {
          overworld.spawnParticle("decayed:decay_aura_commanded", {
            x: wLoc.x,
            y: wLoc.y + 0.5,
            z: wLoc.z
          });
        }

        if (variant > 12 && system.currentTick % 40 === 0) {
          overworld.spawnParticle("decayed:commanded_wither_detectorB", {
            x: wLoc.x,
            y: wLoc.y - 3.5,
            z: wLoc.z
          });
        }
      } catch {}
    }
  }

  // 2.5) Commanded Wither devolve/starve (runs even if no players)
  if (commandedWithers.length) {
    for (const w of commandedWithers) {
      try { devolveCommanded(w); } catch {}
    }
  }

  // 3) ABSORB clusters & GROW storm
  // IMPORTANT: do NOT rely on families:["wither_storm"] (some builds don't set it).
  // Always include the real main storm body + commanded withers.
  const storms = [];
  if (mainStorm?.isValid?.()) storms.push(mainStorm);

  if (commandedWithers.length) {
    const seen = new Set(storms.map(e => e?.id).filter(Boolean));
    for (const w of commandedWithers) {
      if (w && w.isValid?.() && !seen.has(w.id)) { seen.add(w.id); storms.push(w); }
    }
  }

  // Scan clusters once, then do fast distance checks per storm
  let clusters = [];
  try { clusters = overworld.getEntities({ type: "decayed:cluster" }) || []; } catch { clusters = []; }

  if (storms.length && clusters.length) {
    const consumed = new WeakSet();
    for (const storm of storms) {
      if (!storm || !storm.isValid?.()) continue;

      const center = getAbsorbCenter(storm);
      const r = getAbsorbRadius(storm);
      const r2 = r * r;

      for (const cl of clusters) {
        if (!cl || !cl.isValid?.() || consumed.has(cl)) continue;

        const l = cl.location;
        const dx = l.x - center.x, dy = l.y - center.y, dz = l.z - center.z;
        if (dx * dx + dy * dy + dz * dz > r2) continue;

        consumed.add(cl);

        try { applyClusterGrowthAndStages(storm); } catch {}

        // Prefer breaking/removing over kill() (kill can fail silently on custom entities)
        try { cl.triggerEvent("decayed:cluster_break"); } catch {}
        try { cl.remove(); } catch {}
      }
    }
  }

  // 4) PASSIVE EVOLUTION FOR WITHER STORM (dragon forms)
  dragonPassiveTimer++;

  if (mainStorm && mainStorm.typeId === "minecraft:ender_dragon") {
    try {
      const skinId = mainStorm.getComponent("minecraft:skin_id")?.value ?? 0;

      // Passive growth for skin 1
      if (skinId === 1) {
        if (dragonPassiveTimer >= DRAGON_PASSIVE_INTERVAL) {
          dragonPassiveTimer = 0;

          // Use catch-up stage sync (prevents skipping when adding +2).
          feedStorm(mainStorm, 2, { notifyAI: false });
        }
      }

      // Passive growth for skin 3 (devour form)
      else if (skinId === 3) {
        if (dragonPassiveTimer >= DRAGON_PASSIVE_INTERVAL) {
          dragonPassiveTimer = 0;

          // Use catch-up stage sync (prevents skipping when adding +2).
          feedStorm(mainStorm, 2, { notifyAI: false });
        }
      }
    } catch (e) {
      console.warn("Passive evolution error:", e);
    }
  }

  // 5) Riding setup (throttled to cut command spam)
  if (system.currentTick % 10 === 0) {
    try {
      const rc = overworld.runCommandAsync.bind(overworld);
      rc("execute as @e[type=decayed:storm_head] run ride @s start_riding @e[type=ender_dragon,family=!main_wither_storm,c=1] teleport_rider until_full");
      rc("execute as @e[type=decayed:storm_head] run ride @s start_riding @e[family=main_wither_storm,c=1] teleport_rider until_full");

    } catch {}
  }

  // 6) Splitted dragon caret teleports (heads & direction helpers)
  try {
    const splitted = overworld.getEntities({
      type: "ender_dragon",
      tags: ["splitted"]
    });

    const helpersLeft = cache.s_l2 || [];
    const helpersRight = cache.s_r2 || [];
    const dirHelpers = cache.directionHelpers || [];

    for (const dragon of splitted) {
      if (!dragon || !dragon.isValid?.()) continue;

      const forward = dragon.getViewDirection();
      const axes = caretAxesFromForward(forward);
      const loc = dragon.location;

      const faceFar = add(loc, scale(axes.forward, 500));

      const s_l2_dest = add(loc, add(scale(axes.right, -25), scale(axes.up, -13)));
      const s_r2_dest = add(loc, add(scale(axes.right, 25), scale(axes.up, -13)));
      const dir_dest = add(loc, add(scale(axes.up, 90), scale(axes.forward, 50)));

      for (const e of helpersLeft) {
        if (!e || !e.isValid?.()) continue;
        e.teleport(s_l2_dest, { facingLocation: faceFar });
      }
      for (const e of helpersRight) {
        if (!e || !e.isValid?.()) continue;
        e.teleport(s_r2_dest, { facingLocation: faceFar });
      }
      for (const e of dirHelpers) {
        if (!e || !e.isValid?.()) continue;
        e.teleport(dir_dest, { facingLocation: faceFar });
      }
    }
  } catch {}
}, TICK_INTERVAL);

// ----------------------------------------------------------
// SCRIPT EVENTS TO MANUALLY SIMULATE CLUSTER ABSORPTION (+1)
// ----------------------------------------------------------
system.afterEvents.scriptEventReceive.subscribe(ev => {
  const overworld = world.getDimension("overworld");

  // Find the active main Wither Storm body (dragon)
  const storm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  const skinId = storm?.getComponent("minecraft:skin_id")?.value ?? 0;

  // 1) DRAGON (skin 1): simulate absorbing 1 cluster
  if (ev.id === "decayed:storm_cluster_absorb" && storm && skinId === 1) {
    feedStorm(storm, 1, { notifyAI: true });
  }

  // 2) DEVOUR FORM (skin 3): simulate absorbing 1 cluster
  if (ev.id === "decayed:devour_cluster_absorb" && storm && skinId === 3) {
    feedStorm(storm, 1, { notifyAI: true });
  }

  // 3) COMMANDED WITHER: simulate absorbing 1 cluster
  if (ev.id === "decayed:commanded_cluster_absorb") {
    let commanded = [];
    try { commanded = overworld.getEntities({ type: "decayed:commanded_wither" }); } catch { commanded = []; }
    for (const w of commanded) {
      if (!w || !w.isValid?.()) continue;
      feedStorm(w, 1, { touchCmdFed: true, notifyAI: true });
    }
  }
});

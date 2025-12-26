import { system, world } from "@minecraft/server";
import { cache } from "./systems/cache.js";
import { StormAI } from "./systems/stormAI.js";

const overworld = world.getDimension("overworld");
const TICK_INTERVAL = 3; // ~0.15s
let dragonPassiveTimer = 0;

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
  [105, "decayed:stage1.6"],
  [110, "decayed:stage1.7"],
  [120, "decayed:stage1.8"],
  [125, "decayed:stage1.9"],
  [135, "decayed:stage2.0"],
  [140, "decayed:stage2.1"],
  [144, "decayed:stage2.2"],
  [148, "decayed:stage2.3"],
  [151, "decayed:stage2.4"],
  [154, "decayed:stage2.5"],
  [157, "decayed:stage2.6"],
  [160, "decayed:stage2.7"],
  [163, "decayed:stage2.8"],
  [166, "decayed:stage2.8"],
  [169, "decayed:stage2.9"],
  [172, "decayed:stage3.0"],
  [174, "decayed:stage3.1"],
  [176, "decayed:stage3.2"],
  [179, "decayed:stage3.3"],
  [182, "decayed:stage3.4"],
  [184, "decayed:stage3.5"],
  [186, "decayed:stage3.6"],
  [188, "decayed:stage3.7"],
  [190, "decayed:stage3.8"],
  [192, "decayed:stage3.8"],
  [195, "decayed:stage3.9"],
  [198, "decayed:destroyer_stage"]
];

// Triggered ONLY when entity is main_wither_storm AND skin_id = 1
const DRAGON_STAGES = [
  [855, "decayed:phase4.1"],
  [1405, "decayed:phase4.2"],
  [2055, "decayed:phase4.3"],
  [2705, "decayed:phase4.4"],
  [3455, "decayed:phase4.5"],
  [4000, "decayed:phase5"],
  [5055, "decayed:phase5.1"],
  [5755, "decayed:phase5.2"],
  [6055, "decayed:phase5.3"],
  [6700, "decayed:phase5.4"],
  [7050, "decayed:phase5.5"]
];
const DRAGON_PASSIVE_INTERVAL = 400;

// ---------------- Devour Storm Stages (skin_id 3) ----------------
const DEVOUR_STAGES = [
  [700, "decayed:devour_phase2"],
  [1305, "devour:debris_vortex_level1"],
  [1800, "decayed:devour_phase3"],
  [2400, "decayed:devour_phase4"],
  [2905, "devour:debris_vortex_level2"],
  [3500, "decayed:devour_phase5"],
  [4000, "decayed:devour_phase6"],
 [4705, "devour:debris_vortex_level3"],
  [5300, "decayed:devour_phase7"],
  [5906, "devour:debris_vortex_level4"],
  [6500, "devour:debris_vortex_level5"]
];

// ---------------- CLUSTER ABSORB RADII ----------------
// Keep commanded wither radius at 4.0 (Buffed from 1.5)
const CMD_CLUSTER_ABSORB_RADIUS = 4.0;
// Wither Storm (ender dragon) radius is 7
const DRAGON_CLUSTER_ABSORB_RADIUS = 9;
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
  // Determine storm growth profile
  const isDragon = storm.typeId === "minecraft:ender_dragon" && hasFamily(storm, "main_wither_storm");
  const skinId = isDragon ? getStormSkinIdIfDragon(storm) : 0;

  const isDragonSkin1 = isDragon && skinId === 1;
  const isDragonSkin3 = isDragon && skinId === 3;

  // Notify AI that it got fed
  try { StormAI.onFed(storm); } catch {}

  // 1) Generic storms / commanded wither: smallWitherGrowth + STAGES
  if (!isDragonSkin1 && !isDragonSkin3) {
    let growth = storm.getDynamicProperty("smallWitherGrowth") ?? 0;
    growth++;
    storm.setDynamicProperty("smallWitherGrowth", growth);

    const stageHit = STAGES.find(([limit]) => growth === limit);
    if (stageHit) {
      const eventName = stageHit[1];
      try { storm.triggerEvent(eventName); } catch {}

      // If it becomes the destroyer stage, spawn the big storm body
      if (eventName === "decayed:destroyer_stage") {
        try {
          storm.dimension.spawnEntity("decayed:wither_storm", {
            x: storm.location.x,
            y: storm.location.y,
            z: storm.location.z
          });
        } catch (e) {
          console.warn("Failed to spawn decayed:wither_storm:", e);
        }
      }
    }
    return;
  }

  // 2) Dragon Storm (skin_id = 1)
  if (isDragonSkin1) {
    let growth = storm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
    growth++;
    storm.setDynamicProperty("destroyerWitherGrowth", growth);

    const stageHit = DRAGON_STAGES.find(([limit]) => growth === limit);
    if (stageHit) {
      try { storm.triggerEvent(stageHit[1]); } catch {}
    }
    return;
  }

  // 3) Devour Storm (skin_id = 3)
  if (isDragonSkin3) {
    let growth = storm.getDynamicProperty("DevourWitherGrowth") ?? 0;
    growth++;
    storm.setDynamicProperty("DevourWitherGrowth", growth);

    const stageHit = DEVOUR_STAGES.find(([limit]) => growth === limit);
    if (stageHit) {
      try { storm.triggerEvent(stageHit[1]); } catch {}
    }
  }
}
export function feedStorm(storm, amount = 1) {
  if (!storm || !storm.isValid?.()) return;
  amount = Math.max(1, amount | 0);
  for (let i = 0; i < amount; i++) {
    try { applyClusterGrowthAndStages(storm); } catch {}
  }
}

// ---------------- LAG WATCHDOG ----------------
const EXPECTED_INTERVAL_MS = TICK_INTERVAL * 50; // 3 ticks ≈ 150ms
const LAG_THRESHOLD_MS = EXPECTED_INTERVAL_MS + 25;

const TEN_MINUTES_MS = 10 * 60 * 1000;

let lastTickTime = Date.now();
let lastLagFunctionTime = 0;

function runLagFunction(reason) {
  const now = Date.now();

  // Cooldown: mínimo 30s entre ejecuciones
  if (now - lastLagFunctionTime < 30_000) return;

  lastLagFunctionTime = now;

  try {
    overworld.runCommandAsync("function lag");
    // Debug opcional:
    // console.warn(`[LAG] function lag executed (${reason})`);
  } catch {}
}


// =======================================================
// MAIN LOOP
// =======================================================
system.runInterval(() => {

  const now = Date.now();
const delta = now - lastTickTime;
lastTickTime = now;

// 1) Lag detectado
if (delta > LAG_THRESHOLD_MS) {
  runLagFunction(`tick_delay_${delta}ms`);
}

// 2) Cada 10 minutos
if (now - lastLagFunctionTime >= TEN_MINUTES_MS) {
  runLagFunction("periodic_10min");
}

  // 1) Main storm & storm family
  if (!cachedMainStorm || !cachedMainStorm.isValid?.()) {
    // Search cache for main storm in ANY dimension
    cachedMainStorm = (cache.dragons || []).find(d => hasFamily(d, "main_wither_storm"));
  }
  const mainStorm = cachedMainStorm;
  
  if (!mainStorm) {
     // Debug: No storm found
     if (system.currentTick % 100 === 0) console.warn("[WitherStormTick] No main_wither_storm found.");
     return;
  }

  const dimension = mainStorm.dimension;

  // Run AI for main storm
  try { 
      StormAI.update(mainStorm); 
  } catch (e) {
      console.warn(`[WitherStormTick] StormAI.update error: ${e}\n${e.stack}`);
  }

  // Cache players list (used for commanded chasing)
  const players = cache.players || [];

  // 2) Commanded Wither logic (chase + particles)
  let commandedWithers = cache.commandedWithers || [];

  if (players.length && commandedWithers.length) {
    for (const w of commandedWithers) {
      if (!w || !w.isValid?.()) continue;
      const wDim = w.dimension;

      // AI updates (enrage/defense etc)
      try { StormAI.update(w); } catch {}

      const wLoc = w.location;

      // --- find nearest player in SAME dimension ---
      let nearest = null;
      let nearestDistSq = Infinity;

      for (const pl of players) {
        if (!pl || !pl.isValid?.() || pl.dimension.id !== wDim.id) continue;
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
            w.applyImpulse({
              x: vx * speed,
              y: vy * 0.14,
              z: vz * speed
            });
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
          wDim.spawnParticle("decayed:decay_aura_commanded", {
            x: wLoc.x,
            y: wLoc.y + 0.5,
            z: wLoc.z
          });
        }

        if (variant > 12 && system.currentTick % 40 === 0) {
          wDim.spawnParticle("decayed:commanded_wither_detectorB", {
            x: wLoc.x,
            y: wLoc.y - 3.5,
            z: wLoc.z
          });
        }
      } catch {}
    }
  }


  let storms = [];
  try {
    // Scan all dimensions for wither_storm family
    // For efficiency, we can reuse DIMENSIONS from cache if we exported it, 
    // but we can just use cache.dragons and commandedWithers which already filtered
    storms = (cache.dragons || []).filter(d => hasFamily(d, "wither_storm"));
  } catch {
    storms = [];
  }

  // Merge commanded withers in (unique by id)
  if (commandedWithers.length) {
    const seen = new Set(storms.map(e => e?.id).filter(Boolean));
    for (const w of commandedWithers) {
      if (w && w.isValid?.() && !seen.has(w.id)) {
        seen.add(w.id);
        storms.push(w);
      }
    }
  }

  // Scan clusters across dimensions (cache currently doesn't cache clusters due to volume, but we can do it per dimension of the storm)
  if (storms.length) {
    const consumed = new WeakSet();

    for (const storm of storms) {
      if (!storm || !storm.isValid?.()) continue;
      const sDim = storm.dimension;

      const center = getAbsorbCenter(storm);
      const r = getAbsorbRadius(storm);
      const r2 = r * r;

      let clusters = [];
      try {
        clusters = sDim.getEntities({ type: "decayed:cluster", location: center, maxDistance: r + 5 }) || [];
      } catch { continue; }

      for (const cl of clusters) {
        if (!cl || !cl.isValid?.()) continue;
        if (consumed.has(cl)) continue;

        const cLoc = cl.location;

        const dx = cLoc.x - center.x;
        const dy = cLoc.y - center.y;
        const dz = cLoc.z - center.z;

        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) continue;

        consumed.add(cl);

        try {
          applyClusterGrowthAndStages(storm);
        } catch {}

        try {
          cl.remove(); 
        } catch {}
      }
    }
  }

  // 4) PASSIVE EVOLUTION FOR WITHER STORM (dragon forms)
  dragonPassiveTimer++;

  if (mainStorm && mainStorm.typeId === "minecraft:ender_dragon") {
    try {
      const skinId = mainStorm.getComponent("minecraft:skin_id")?.value ?? 0;

      if (skinId === 1) {
        if (dragonPassiveTimer >= DRAGON_PASSIVE_INTERVAL) {
          dragonPassiveTimer = 0;

          let growth = mainStorm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
          growth += 2;
          mainStorm.setDynamicProperty("destroyerWitherGrowth", growth);

          const stageHit = DRAGON_STAGES.find(([limit]) => growth === limit);
          if (stageHit) {
            mainStorm.triggerEvent(stageHit[1]);
          }
        }
      }

      else if (skinId === 3) {
        if (dragonPassiveTimer >= DRAGON_PASSIVE_INTERVAL) {
          dragonPassiveTimer = 0;

          let growth = mainStorm.getDynamicProperty("DevourWitherGrowth") ?? 0;
          growth += 2;
          mainStorm.setDynamicProperty("DevourWitherGrowth", growth);

          const stageHit = DEVOUR_STAGES.find(([limit]) => growth === limit);
          if (stageHit) {
            mainStorm.triggerEvent(stageHit[1]);
          }
        }
      }
    } catch (e) {
      console.warn("Passive evolution error:", e);
    }
  }

  // 5) Riding setup (throttled to cut command spam)
  if (system.currentTick % 10 === 0) {
    try {
        // We use runCommand on the dimension of the main storm
        dimension.runCommandAsync("ride @e[type=decayed:storm_head,c=1] start_riding @e[type=minecraft:ender_dragon,family=main_wither_storm,c=1] teleport_rider");
        dimension.runCommandAsync("execute as @e[type=decayed:storm_head] run ride @s start_riding @e[type=minecraft:ender_dragon,family=!main_wither_storm,c=1] teleport_rider until_full");
    } catch {}
  }

  // 6) Splitted dragon caret teleports (heads & direction helpers)
  try {
    const splitted = (cache.dragons || []).filter(d => d.isValid?.() && d.hasTag("splitted"));

    const helpersLeft = cache.s_l2 || [];
    const helpersRight = cache.s_r2 || [];
    const dirHelpers = cache.directionHelpers || [];

    for (const dragon of splitted) {
      if (!dragon || !dragon.isValid?.()) continue;
      const dDim = dragon.dimension;

      const forward = dragon.getViewDirection();
      const axes = caretAxesFromForward(forward);
      const loc = dragon.location;

      const faceFar = add(loc, scale(axes.forward, 500));

      const s_l2_dest = add(loc, add(scale(axes.right, -25), scale(axes.up, -13)));
      const s_r2_dest = add(loc, add(scale(axes.right, 25), scale(axes.up, -13)));
      const dir_dest = add(loc, add(scale(axes.up, 90), scale(axes.forward, 50)));

      for (const e of helpersLeft) {
        if (!e || !e.isValid?.() || e.dimension.id !== dDim.id) continue;
        e.teleport(s_l2_dest, { facingLocation: faceFar });
      }
      for (const e of helpersRight) {
        if (!e || !e.isValid?.() || e.dimension.id !== dDim.id) continue;
        e.teleport(s_r2_dest, { facingLocation: faceFar });
      }
      for (const e of dirHelpers) {
        if (!e || !e.isValid?.() || e.dimension.id !== dDim.id) continue;
        e.teleport(dir_dest, { facingLocation: faceFar });
      }
    }
  } catch {}
}, TICK_INTERVAL);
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
  [150, "decayed:stage1.6"],
  [157, "decayed:stage1.7"],
  [171, "decayed:stage1.8"],
  [179, "decayed:stage1.9"],
  [193, "decayed:stage2.0"],
  [200, "decayed:stage2.1"],
  [206, "decayed:stage2.2"],
  [211, "decayed:stage2.3"],
  [216, "decayed:stage2.4"],
  [220, "decayed:stage2.5"],
  [224, "decayed:stage2.6"],
  [229, "decayed:stage2.7"],
  [233, "decayed:stage2.8"],
  [237, "decayed:stage2.8"],
  [241, "decayed:stage2.9"],
  [246, "decayed:stage3.0"],
  [249, "decayed:stage3.1"],
  [251, "decayed:stage3.2"],
  [256, "decayed:stage3.3"],
  [260, "decayed:stage3.4"],
  [263, "decayed:stage3.5"],
  [266, "decayed:stage3.6"],
  [269, "decayed:stage3.7"],
  [271, "decayed:stage3.8"],
  [274, "decayed:stage3.8"],
  [279, "decayed:stage3.9"],
  [283, "decayed:destroyer_stage"]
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
  [1800, "decayed:devour_phase3"],
  [2400, "decayed:devour_phase4"],
  [3500, "decayed:devour_phase5"],
  [4000, "decayed:devour_phase6"],
  [5300, "decayed:devour_phase7"]
];

// ---------------- Devour debris vortex evolution (damage-based) ----------------
// These events behave like an "evolution track" driven by damage taken (HP lost) instead of clusters.
// Tune the thresholds to match your boss HP and how fast you want vortex escalation.
const DEVOUR_VORTEX_DAMAGE_STAGES = [
  [80,  "devour:debris_vortex_level1"],
  [220, "devour:debris_vortex_level2"],
  [420, "devour:debris_vortex_level3"],
  [700, "devour:debris_vortex_level4"],
  [1050,"devour:debris_vortex_level5"]
];

// Optional: if your debris levels spawn entities (typeIds) and you want manual changes to be detected,
// we can scan nearby to infer the highest active level. Safe even if they don't exist.
const DEVOUR_VORTEX_TYPE_IDS = [
  "devour:debris_vortex_level1",
  "devour:debris_vortex_level2",
  "devour:debris_vortex_level3",
  "devour:debris_vortex_level4",
  "devour:debris_vortex_level5"
];
const DEVOUR_VORTEX_SCAN_INTERVAL = 40; // ticks
const DEVOUR_VORTEX_SCAN_RADIUS = 96;


// ---------------- EVOLUTION STATE SYNC ----------------
// Goal: keep growth (internal evolution state) synced with whatever phase the entity is *currently* in,
// even if that phase was forced via /event (custom commands).
//
// We do this by reading the dragon's current variant (visual phase marker in your pack) and
// snapping the corresponding growth dynamic property to the matching threshold.
// This prevents "visual rollback" when passive evolution keeps incrementing an outdated growth value.

const DESTROYER_VARIANT_TO_EVENT = Object.freeze({
  1: "decayed:phase4",
  2: "decayed:phase4.1",
  3: "decayed:phase4.2",
  4: "decayed:phase4.3",
  5: "decayed:phase4.4",
  6: "decayed:phase4.5",
  7: "decayed:phase5",
  8: "decayed:phase5.1",
  9: "decayed:phase5.2",
  10: "decayed:phase5.3",
  11: "decayed:phase5.4",
  12: "decayed:phase5.5"
});

const DEVOUR_VARIANT_TO_EVENT = Object.freeze({
  16: "decayed:devour_phase1",
  17: "decayed:devour_phase2",
  18: "decayed:devour_phase3",
  19: "decayed:devour_phase4",
  20: "decayed:devour_phase5",
  21: "decayed:devour_phase6",
  22: "decayed:devour_phase7"
});

function getVariantSafe(entity) {
  try {
    return entity.getComponent("minecraft:variant")?.value ??
      entity.getComponent("minecraft:mark_variant")?.value ??
      0;
  } catch {
    return 0;
  }
}

function lastEventFromGrowth(table, growth) {
  let last = null;
  for (const [limit, ev] of table) {
    if (growth >= limit) last = ev;
    else break;
  }
  return last;
}

function growthLimitForEvent(table, eventName) {
  for (const [limit, ev] of table) {
    if (ev === eventName) return limit;
  }
  return null;
}

// Small hysteresis so we don't fight one-tick delays where variant updates slightly after an event.
const _phaseSyncState = new Map(); // id -> { v, mode, ev, mismatch }

function inferDragonMode(skinId, variant) {
  if (variant >= 16 && variant <= 22) return "devour";
  if (variant >= 1 && variant <= 12) return "destroyer";
  if (skinId === 3) return "devour";
  if (skinId === 1) return "destroyer";
  return null;
}

function getVisualPhaseEvent(mode, variant) {
  if (mode === "destroyer") return DESTROYER_VARIANT_TO_EVENT[variant] ?? null;
  if (mode === "devour") return DEVOUR_VARIANT_TO_EVENT[variant] ?? null;
  return null;
}

function syncDragonEvolutionToVisual(dragon) {
  if (!dragon || !dragon.isValid?.()) return;

  // Only meaningful for the storm dragon.
  if (dragon.typeId !== "minecraft:ender_dragon") return;
  if (!hasFamily(dragon, "main_wither_storm")) return;

  const variant = getVariantSafe(dragon);
  if (!variant) return;

  let skinId = 0;
  try { skinId = dragon.getComponent("minecraft:skin_id")?.value ?? 0; } catch { skinId = 0; }

  const mode = inferDragonMode(skinId, variant);
  if (!mode) return;

  const visualEvent = getVisualPhaseEvent(mode, variant);
  if (!visualEvent) return;

  const table = mode === "destroyer" ? DRAGON_STAGES : DEVOUR_STAGES;
  const growthProp = mode === "destroyer" ? "destroyerWitherGrowth" : "DevourWitherGrowth";
  const baseEvent = mode === "destroyer" ? "decayed:phase4" : "decayed:devour_phase1";

  let growth = 0;
  try { growth = (dragon.getDynamicProperty(growthProp) ?? 0) | 0; } catch { growth = 0; }
  if (growth < 0) growth = 0;

  const internalEvent = lastEventFromGrowth(table, growth) ?? baseEvent;

  // Match => already synced.
  if (internalEvent === visualEvent) {
    _phaseSyncState.delete(dragon.id);
    return;
  }

  // Track mismatch across calls.
  const prev = _phaseSyncState.get(dragon.id);
  if (!prev || prev.v !== variant || prev.mode !== mode || prev.ev !== visualEvent) {
    _phaseSyncState.set(dragon.id, { v: variant, mode, ev: visualEvent, mismatch: 1 });
    return;
  }

  prev.mismatch++;
  if (prev.mismatch < 2) return; // require persistence (2 checks)

  const desired = growthLimitForEvent(table, visualEvent) ?? 0;

  // Snap growth to the threshold of the *current* visual phase, so evolution continues forward from here.
  if (desired !== growth) {
    try { dragon.setDynamicProperty(growthProp, desired); } catch {}
  }

  _phaseSyncState.delete(dragon.id);
}


// ---------------- SMALL (commanded) WITHER EVOLUTION STATE SYNC ----------------
// Goal: keep smallWitherGrowth synced with the commanded wither's current "decayed:stage..." visual state.
// In your pack, commanded wither stages are typically reflected via minecraft:mark_variant.
// If a user forces a stage via /event, mark_variant changes but smallWitherGrowth would otherwise stay outdated,
// causing evolution to "snap back" on the next cluster feed. This keeps them aligned.

const _smallPhaseSyncState = new Map(); // id -> { mv, desired, mismatch }

function getMarkVariantSafe(entity) {
  try {
    return entity.getComponent("minecraft:mark_variant")?.value ??
      entity.getComponent("minecraft:variant")?.value ??
      0;
  } catch {
    return 0;
  }
}

function desiredSmallStageFromMarkVariant(markVariant) {
  if (!markVariant || markVariant <= 0) return null;

  // Heuristic #1 (most common in your setup):
  // mark_variant is a 1-based index into STAGES (stage ordinal).
  if (markVariant >= 1 && markVariant <= STAGES.length) {
    const [limit, ev] = STAGES[markVariant - 1];
    return { desiredGrowth: limit, desiredEvent: ev };
  }

  // Heuristic #2:
  // mark_variant is a "growth-like" number. Snap to the last stage threshold <= it.
  const maxLimit = STAGES[STAGES.length - 1]?.[0] ?? 0;
  if (markVariant > 0 && markVariant <= maxLimit) {
    let last = null;
    for (const [limit, ev] of STAGES) {
      if (markVariant >= limit) last = { desiredGrowth: limit, desiredEvent: ev };
      else break;
    }
    return last;
  }

  // Otherwise: treat as "final stage" (safe clamp).
  const lastStage = STAGES[STAGES.length - 1];
  return lastStage ? { desiredGrowth: lastStage[0], desiredEvent: lastStage[1] } : null;
}

function syncSmallWitherEvolutionToVisual(entity) {
  if (!entity || !entity.isValid?.()) return;
  if (entity.typeId === "minecraft:ender_dragon") return; // dragons use syncDragonEvolutionToVisual

  // Only sync entities that are expected to use smallWitherGrowth, primarily the commanded wither.
  if (entity.typeId !== "decayed:commanded_wither") return;

  const mv = getMarkVariantSafe(entity);
  const desired = desiredSmallStageFromMarkVariant(mv);
  if (!desired) return;

  let growth = 0;
  try { growth = (entity.getDynamicProperty("smallWitherGrowth") ?? 0) | 0; } catch { growth = 0; }
  if (growth < 0) growth = 0;

  const internalEvent = lastEventFromGrowth(STAGES, growth) ?? null;
  const desiredEvent = desired.desiredEvent ?? null;

  // Already synced.
  if (internalEvent === desiredEvent) {
    _smallPhaseSyncState.delete(entity.id);
    return;
  }

  // Two-tick persistence to avoid fighting one-tick delays after /event.
  const prev = _smallPhaseSyncState.get(entity.id);
  if (!prev || prev.mv !== mv || prev.desired !== desiredEvent) {
    _smallPhaseSyncState.set(entity.id, { mv, desired: desiredEvent, mismatch: 1 });
    return;
  }

  prev.mismatch++;
  if (prev.mismatch < 2) return;

  // Snap the internal growth to the threshold of the current visual stage.
  if (desired.desiredGrowth !== growth) {
    try { entity.setDynamicProperty("smallWitherGrowth", desired.desiredGrowth); } catch {}
  }

  _smallPhaseSyncState.delete(entity.id);
}

// ---------------- CLUSTER ABSORB RADII ----------------
// Keep commanded wither radius at 4.0 
const CMD_CLUSTER_ABSORB_RADIUS = 2;
// Wither Storm (ender dragon) radius is 7
const DRAGON_CLUSTER_ABSORB_RADIUS = 9;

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

  // Keep internal growth synced if the phase was manually forced via /event
  if (isDragon) syncDragonEvolutionToVisual(storm);

  // Notify AI that it got fed
  try { StormAI.onFed(storm); } catch {}

  // 1) Generic storms / commanded wither: smallWitherGrowth + STAGES
  if (!isDragonSkin1 && !isDragonSkin3) {
    // Keep smallWitherGrowth synced if a stage was forced via /event (mark_variant changes)
    syncSmallWitherEvolutionToVisual(storm);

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


// ---------------- DEVOUR DAMAGE-DRIVEN VORTEX EVOLUTION ----------------
// This track is driven by HP lost (damage taken), not by clusters.
// It is intentionally separate from DEVOUR_STAGES so you can tune vortex escalation independently.

function inferDevourVortexLevelNearby(storm) {
  if (!storm || !storm.isValid?.()) return 0;
  const dim = storm.dimension;
  if (!dim) return 0;

  let best = 0;
  const loc = storm.location;

  for (let i = 0; i < DEVOUR_VORTEX_TYPE_IDS.length; i++) {
    const typeId = DEVOUR_VORTEX_TYPE_IDS[i];
    try {
      const found = dim.getEntities({ type: typeId, location: loc, maxDistance: DEVOUR_VORTEX_SCAN_RADIUS });
      if (found && found.length) best = Math.max(best, i + 1);
    } catch {}
  }

  return best;
}

function updateDevourDamageVortexEvolution(storm) {
  if (!storm || !storm.isValid?.()) return;
  if (storm.typeId !== "minecraft:ender_dragon") return;
  if (!hasFamily(storm, "main_wither_storm")) return;

  let skinId = 0;
  try { skinId = storm.getComponent("minecraft:skin_id")?.value ?? 0; } catch { skinId = 0; }

  // Track skin transitions so we can reset the damage track when Devour begins.
  let prevSkin = 0;
  try { prevSkin = (storm.getDynamicProperty("stormPrevSkinId") ?? 0) | 0; } catch { prevSkin = 0; }

  // Update prev skin at the end of this function.
  const isDevour = (skinId === 3);

  // If we are not devour, just store prev and bail.
  if (!isDevour) {
    if (prevSkin !== skinId) {
      try { storm.setDynamicProperty("stormPrevSkinId", skinId); } catch {}
    }
    return;
  }

  // Devour just started -> reset track (once)
  if (prevSkin !== 3) {
    try { storm.setDynamicProperty("devourDamageTaken", 0); } catch {}
    try { storm.setDynamicProperty("devourVortexLevel", 0); } catch {}
    // devourLastHp will be set below from current HP
  }

  // Read health
  const health = storm.getComponent("minecraft:health");
  if (!health) {
    try { storm.setDynamicProperty("stormPrevSkinId", skinId); } catch {}
    return;
  }

  const currentHp = Number(health.currentValue ?? 0);

  let lastHp = currentHp;
  try {
    const stored = storm.getDynamicProperty("devourLastHp");
    if (typeof stored === "number") lastHp = stored;
  } catch {}

  // Init lastHp on first seen / reset
  if (prevSkin !== 3) lastHp = currentHp;

  // Accumulate damage (only when HP decreases)
  let damageTaken = 0;
  try { damageTaken = Number(storm.getDynamicProperty("devourDamageTaken") ?? 0); } catch { damageTaken = 0; }
  if (!Number.isFinite(damageTaken) || damageTaken < 0) damageTaken = 0;

  const delta = lastHp - currentHp;
  if (delta > 0.001) {
    damageTaken += delta;
  }

  // Always update baseline HP (heals shouldn't reduce damageTaken)
  lastHp = currentHp;

  // Current vortex level (internal)
  let level = 0;
  try { level = (storm.getDynamicProperty("devourVortexLevel") ?? 0) | 0; } catch { level = 0; }
  if (level < 0) level = 0;
  if (level > DEVOUR_VORTEX_DAMAGE_STAGES.length) level = DEVOUR_VORTEX_DAMAGE_STAGES.length;

  // Optional sync: infer highest existing debris level in the world (manual commands / external systems).
  if (system.currentTick % DEVOUR_VORTEX_SCAN_INTERVAL === 0) {
    const found = inferDevourVortexLevelNearby(storm);
    if (found > level) level = found;
  }

  // Compute desired level from damage thresholds
  let desiredLevel = 0;
  for (let i = 0; i < DEVOUR_VORTEX_DAMAGE_STAGES.length; i++) {
    if (damageTaken >= DEVOUR_VORTEX_DAMAGE_STAGES[i][0]) desiredLevel = i + 1;
  }

  // Never go backwards automatically (prevents visual rollback)
  if (desiredLevel < level) desiredLevel = level;

  // Apply missing levels in order
  if (desiredLevel > level) {
    for (let l = level + 1; l <= desiredLevel; l++) {
      const ev = DEVOUR_VORTEX_DAMAGE_STAGES[l - 1]?.[1];
      if (!ev) continue;
      try { storm.triggerEvent(ev); } catch {}
    }
    level = desiredLevel;
  }

  // Persist
  try { storm.setDynamicProperty("devourDamageTaken", damageTaken); } catch {}
  try { storm.setDynamicProperty("devourLastHp", lastHp); } catch {}
  try { storm.setDynamicProperty("devourVortexLevel", level); } catch {}

  // Update prev skin
  try { storm.setDynamicProperty("stormPrevSkinId", skinId); } catch {}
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
  } catch {}
}


// =======================================================
// MAIN LOOP
// =======================================================
system.runInterval(() => {

  const now = Date.now();
const delta = now - lastTickTime;
lastTickTime = now;


if (delta > LAG_THRESHOLD_MS) {
  runLagFunction(`tick_delay_${delta}ms`);
}

if (now - lastLagFunctionTime >= TEN_MINUTES_MS) {
  runLagFunction("periodic_10min");
}

  // 1) Main storm & storm family
  if (!cachedMainStorm || !cachedMainStorm.isValid?.()) {
    // Search cache for main storm in ANY dimension
    cachedMainStorm = (cache.dragons || []).find(d => hasFamily(d, "main_wither_storm"));
  }
  const mainStorm = cachedMainStorm;
  
  const dimension = mainStorm?.dimension;

  // Run AI for main storm (if it exists)
  if (mainStorm) {
    try { 
        StormAI.update(mainStorm); 
    } catch (e) {
        console.warn(`[WitherStormTick] StormAI.update error: ${e}\n${e.stack}`);
    }
  }

  // Cache players list (used for commanded chasing)
  const players = cache.players || [];

  // 2) Commanded Wither logic (chase + particles)
  let commandedWithers = cache.commandedWithers || [];


  if (commandedWithers.length) {
    for (const w of commandedWithers) {
      if (!w || !w.isValid?.()) continue;
      const wDim = w.dimension;

      // Keep commanded wither evolution synced with its mark_variant (manual /event stage changes)
      syncSmallWitherEvolutionToVisual(w);

      // AI updates (enrage/defense etc)
      try { StormAI.update(w); } catch {}

      const wLoc = w.location;

  // --- find nearest player in SAME dimension ---
let nearest = null;
let nearestDistSq = Infinity;

if (players.length) {
  for (const pl of players) {
    if (!pl || !pl.isValid?.()) continue;
    if (pl.dimension.id !== w.dimension.id) continue;

    const dx = pl.location.x - wLoc.x;
    const dy = pl.location.y - wLoc.y;
    const dz = pl.location.z - wLoc.z;
    const d2 = dx * dx + dy * dy + dz * dz;

    if (d2 < nearestDistSq) {
      nearestDistSq = d2;
      nearest = pl;
    }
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


    try {
      const yaw = Math.atan2(-vx, vz) * (180 / Math.PI);
      const rot = w.getRotation();
      w.setRotation({ x: rot.x, y: yaw });
    } catch {}
  }
}

      // --- particles / aura by variant (ALWAYS run, don't depend on players) ---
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
    storms = (cache.dragons || []).filter(d => hasFamily(d, "main_wither_storm"));
  } catch {
    storms = [];
  }

  // Explicitly add all commanded withers for cluster absorption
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

      // If a command forced a phase change, resync growth BEFORE passive evolution ticks.
      syncDragonEvolutionToVisual(mainStorm);

      // Damage-driven vortex evolution (Devour only). Never overrides manual changes, never rolls back.
      updateDevourDamageVortexEvolution(mainStorm);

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
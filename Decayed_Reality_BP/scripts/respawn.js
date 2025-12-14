import { system, world } from "@minecraft/server";

const overworld = world.getDimension("overworld");

// We only want to run the repair logic once per world load.
let stormRespawnHandled = false;

// Same stage tables you use in WitherStormTick.js
const DRAGON_STAGES = [
  [10, "decayed:phase4.1"],
  [20, "decayed:phase4.2"],
  [30, "decayed:phase4.3"],
  [40, "decayed:phase4.4"],
  [50, "decayed:phase4.5"],
  [60, "decayed:phase5"],
  [70, "decayed:phase5.1"],
  [80, "decayed:phase5.2"],
  [90, "decayed:phase5.3"],
  [100, "decayed:phase5.4"],
  [110, "decayed:phase5.5"]
];

const DEVOUR_STAGES = [
  [10, "decayed:devour_phase1"],
  [20, "decayed:devour_phase2"],
  [30, "decayed:devour_phase3"],
  [40, "decayed:devour_phase4"],
  [50, "decayed:devour_phase5"],
  [60, "decayed:devour_phase6"],
  [70, "decayed:devour_phase7"],
  [74, "devour:vortex_ring_level1"],
  [78, "devour:vortex_ring_level2"],
  [82, "devour:vortex_ring_level3"],
  [86, "devour:vortex_ring_level4"],
  [90, "devour:vortex_ring_level5"]
];

/**
 * Infer the last phase event name from stored growth.
 * If no threshold has been reached, returns null.
 */
function inferPhaseEventFromGrowth(skinId, storm) {
  let growth = 0;
  let table = null;

  if (skinId === 1) {
    table = DRAGON_STAGES;
    try {
      growth = storm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
    } catch {
      growth = 0;
    }
  } else if (skinId === 3) {
    table = DEVOUR_STAGES;
    try {
      growth = storm.getDynamicProperty("DevourWitherGrowth") ?? 0;
    } catch {
      growth = 0;
    }
  } else {
    return null;
  }

  if (!table) return null;

  let lastEvent = null;
  for (const [limit, eventName] of table) {
    if (growth >= limit) {
      lastEvent = eventName;
    } else {
      break;
    }
  }
  return lastEvent;
}

/**
 * Core respawn logic. Takes the currently loaded main storm and:
 * - clones it (same typeId) at same location/rotation,
 * - re-applies growth + phase,
 * - spawns 3 or 9 heads,
 * - then kills the old body.
 */
function respawnStorm(oldStorm) {
  if (!oldStorm || !oldStorm.isValid?.()) return;

  let skinId = 0;
  try {
    skinId = oldStorm.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    skinId = 0;
  }

  // If skin 2, we leave it alone entirely.
  if (skinId === 2) return;

  const loc = oldStorm.location;
  let rot;
  try {
    rot = oldStorm.getRotation();
  } catch {
    rot = { x: 0, y: 0 };
  }

  const typeId = oldStorm.typeId;

  // Snapshot growth values
  let destroyerGrowth = 0;
  let devourGrowth = 0;
  try {
    destroyerGrowth = oldStorm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
  } catch {}
  try {
    devourGrowth = oldStorm.getDynamicProperty("DevourWitherGrowth") ?? 0;
  } catch {}

  const inferredEvent = inferPhaseEventFromGrowth(skinId, oldStorm);
  const isDevour = skinId === 3;

  // Clean up old heads BEFORE we spawn new ones
  try {
    const heads = overworld.getEntities({ type: "decayed:storm_head" });
    for (const h of heads) {
      if (!h || !h.isValid?.()) continue;
      h.kill();
    }
  } catch {}

  // Spawn replacement body FIRST; if this fails we do NOT kill the old one.
  let newStorm;
  try {
    newStorm = overworld.spawnEntity(typeId, loc);
  } catch (e) {
    console.warn("Failed to respawn Wither Storm body:", e);
    return;
  }

  if (!newStorm || !newStorm.isValid?.()) {
    // Spawn completely failed; do not touch the old storm.
    return;
  }

  // Copy rotation
  try {
    newStorm.setRotation(rot);
  } catch {}

  // Base respawn event (your JSON should define this on the dragon entity)
  try {
    newStorm.triggerEvent("wither_storm_entity_respawn");
  } catch {}

  if (isDevour) {
    // Reapply devour growth so future evolution keeps working
    try {
      newStorm.setDynamicProperty("DevourWitherGrowth", devourGrowth);
    } catch {}

    // Always enter devour phase 1 first
    try {
      newStorm.triggerEvent("decayed:devour_phase1");
    } catch {}

    // Then apply inferred devour phase if any (and not phase1 again)
    const finalEvent =
      inferredEvent && inferredEvent !== "decayed:devour_phase1"
        ? inferredEvent
        : null;

    if (finalEvent) {
      try {
        newStorm.triggerEvent(finalEvent);
      } catch {}
    }
  } else {
    // Normal / huge destroyer (skin 1)
    try {
      newStorm.setDynamicProperty("destroyerWitherGrowth", destroyerGrowth);
    } catch {}

    if (inferredEvent) {
      try {
        newStorm.triggerEvent(inferredEvent);
      } catch {}
    }
  }

  // Spawn heads around the new storm
  const headCount = isDevour ? 9 : 3;
  for (let i = 0; i < headCount; i++) {
    try {
      overworld.spawnEntity("decayed:storm_head", {
        x: loc.x,
        y: loc.y,
        z: loc.z
      });
    } catch {}
  }

  // Only once the new storm is confirmed alive do we kill the old one.
  try {
    oldStorm.kill();
  } catch {}
}

// ------------------------------------------------------------------
// POLLING LOOP: run until we see a main_wither_storm loaded once.
// This avoids running too early when its chunk isn't loaded yet.
// ------------------------------------------------------------------
system.runInterval(() => {
  if (stormRespawnHandled) return;

  // Look for the current main storm; if it's not loaded yet, do nothing.
  const storms = overworld.getEntities({ families: ["main_wither_storm"] });
  if (!storms.length) return;

  const mainStorm = storms[0];
  if (!mainStorm || !mainStorm.isValid?.()) return;

  stormRespawnHandled = true;

  // Defer actual work to a normal tick (out of read-only phase)
  system.run(() => {
    respawnStorm(mainStorm);
  });
}, 20); // check roughly once per second

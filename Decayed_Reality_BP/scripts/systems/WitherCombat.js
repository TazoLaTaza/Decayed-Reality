// -------------------- Commanded Wither Dash + Combat --------------------
import { system, world } from "@minecraft/server";
import { cache } from "./cache.js";
<<<<<<< Updated upstream
import { Vec3 } from "../utils/Vec3.js";
import { StormAI } from "./stormAI.js";
=======
>>>>>>> Stashed changes

// =====================================================================
//                         DASH CONFIG
// =====================================================================

// Run dash update every tick for smooth per-tick motion
const DASH_TICK_INTERVAL = 1; // every tick (~0.05s)

// Automatic dash cooldown range
const DASH_MIN_DELAY = 20;
const DASH_MAX_DELAY = 70;

// Make dashes longer so movement eases in/out and feels smoother
// Duration range (ticks)
const DASH_MIN_DURATION = 18;
const DASH_MAX_DURATION = 28;

// Forward dash longer for smooth glide
const FORWARD_DASH_MIN_DURATION = 30;
const FORWARD_DASH_MAX_DURATION = 45;

// Reduce per-tick step magnitudes and rely on per-tick updates + easing
// to make dashes noticeable but smooth.
// Dash movement tuning
const DASH_STEP_FORWARD = 0.6;
const DASH_STEP_SIDE = 0.9;

// Upward movement during dash (smaller for smoother arcs)
const UP_STEP_FORWARD = 0.06;
const UP_STEP_SIDE = 0.06;

// Sense cache (avoid scanning too often)
const SENSE_REUSE_TICKS = 10;

// =====================================================================
//                         STATE + HELPERS
// =====================================================================

const dashState = new Map();          // witherId -> { entity, startTick, duration, type }
const activeWithers = new Set();      // witherId -> has target (from Molang/script events)
const dashSenseCache = new Map();     // witherId -> { tick, result }
const nextDashTickById = new Map();   // witherId -> next dash tick

function easeInOut(t) {
  return t * t * (3 - 2 * t); // smoothstep
}

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

// ---------------- DASH PROPERTY HELPERS ----------------
const DASH_PROP = "decayed:dash";

function dashTypeToPropValue(dashType) {
  if (dashType === "forward") return "front";
  if (dashType === "left") return "left";
  if (dashType === "right") return "right";
  return "none";
}

// Your events that set the property (fallback)
function dashPropValueToEvent(val) {
  switch (val) {
    case "front": return "decayed:storm_dash_front";
    case "left":  return "decayed:storm_dash_left";
    case "right": return "decayed:storm_dash_right";
    default:      return "decayed:storm_dash_none";
  }
}

function setDashMode(w, val) {
  if (!w || !w.isValid?.()) return;

  // Prefer direct property
  try {
    w.setProperty(DASH_PROP, val);
    return;
  } catch {}

  // Fallback: events
  try {
    w.triggerEvent(dashPropValueToEvent(val));
  } catch {}
}

function ensureDashNone(w) {
  setDashMode(w, "none");
}

// IMPORTANT: user asked "has the component", not "is currently sheared"
function hasDashGateComponent(w) {
  try {
    return !!w.getComponent("minecraft:is_sheared");
  } catch {
    return false;
  }
}

// Minimal vec distance helper
function distSq(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Choose dash type based on nearest target relative to wither facing.
 * Returns { dashType } or null.
 */
function chooseDashTypeForWither(w) {
  if (!w || !w.isValid?.()) return null;
  const dim = w.dimension;
  if (!dim) return null;

  const now = system.currentTick;
  const cached = dashSenseCache.get(w.id);
  if (cached && now - cached.tick < SENSE_REUSE_TICKS) return cached.result;

  let candidates = [];
  try {
    candidates = dim.getEntities({
      location: w.location,
      maxDistance: 20,
      excludeTypes: ["decayed:commanded_wither"]
    });
  } catch {
    candidates = [];
  }

  // prefer players first, otherwise mobs
  let best = null;
  let bestD2 = Infinity;

  for (const e of candidates) {
    if (!e || !e.isValid?.()) continue;

    const isPlayer = e.typeId === "minecraft:player";
    if (!isPlayer) {
      // Keep only mobs-ish entities
      try {
        const fam = e.getComponent("minecraft:type_family");
        if (!fam || !fam.hasTypeFamily("mob")) continue;
      } catch {
        continue;
      }
    }

    const d2 = distSq(e.location, w.location);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = e;
    }
  }

  if (!best) return null;

  const view = w.getViewDirection();
  const relX = best.location.x - w.location.x;
  const relZ = best.location.z - w.location.z;

  const dot = view.x * relX + view.z * relZ;
  const cross = view.x * relZ - view.z * relX;

  let dashType = "forward";
  if (dot < 0.2) dashType = cross > 0 ? "left" : "right";

  const result = { dashType };
  dashSenseCache.set(w.id, { tick: now, result });
  return result;
}

/**
 * Start a dash immediately.
 */
function startDash(w, dashType, force = false) {
  if (!w || !w.isValid?.()) return;

  // Gate by component presence unless force=true
  if (!force && !hasDashGateComponent(w)) {
    ensureDashNone(w);
    return;
  }
  if (force && !hasDashGateComponent(w)) {
    // Even debug dash won't run if you truly want the component gate
    // (this is consistent with "only if has component")
    ensureDashNone(w);
    return;
  }

  const id = w.id;

  let minDur = DASH_MIN_DURATION;
  let maxDur = DASH_MAX_DURATION;
  if (dashType === "forward") {
    minDur = FORWARD_DASH_MIN_DURATION;
    maxDur = FORWARD_DASH_MAX_DURATION;
  }

  const duration = randomInt(minDur, maxDur);

  dashState.set(id, {
    entity: w,
    startTick: system.currentTick,
    duration,
    type: dashType
  });

  // Set dash property for animations
  setDashMode(w, dashTypeToPropValue(dashType));

  // Schedule next dash time
  nextDashTickById.set(id, system.currentTick + randomInt(DASH_MIN_DELAY, DASH_MAX_DELAY));
}

/**
 * Debug dash: always tries to dash forward even with no target.
 */
function forceDebugDash(w) {
  let dashType = "forward";
  const choice = chooseDashTypeForWither(w);
  if (choice?.dashType) dashType = choice.dashType;

  startDash(w, dashType, true);
}

// ---------------------------------------------------------------------
// SCRIPT EVENTS: TARGET / DEBUG
// ---------------------------------------------------------------------

system.afterEvents.scriptEventReceive.subscribe(ev => {
  const src = ev.sourceEntity;
  if (!src || !src.isValid?.()) return;

  if (ev.id === "decayed:wither_has_target") {
    if (src.typeId === "decayed:commanded_wither") {
      activeWithers.add(src.id);
      if (!nextDashTickById.has(src.id)) {
        nextDashTickById.set(src.id, system.currentTick + randomInt(DASH_MIN_DELAY, DASH_MAX_DELAY));
      }
    }
    return;
  }

  if (ev.id === "decayed:wither_lost_target") {
    if (src.typeId === "decayed:commanded_wither") {
      activeWithers.delete(src.id);

      // Cancel dash & reset property
      dashState.delete(src.id);
      ensureDashNone(src);

      // Push next dash further away (avoids immediate re-dash)
      nextDashTickById.set(src.id, system.currentTick + 60);
    }
    return;
  }

  // Debug trigger: execute as @e[type=decayed:commanded_wither,c=1] run scriptevent decayed:debug_dash
  if (ev.id === "decayed:debug_dash" && src.typeId === "decayed:commanded_wither") {
    forceDebugDash(src);
  }
});

// ---------------------------------------------------------------------
// DASH UPDATE LOOP
// ---------------------------------------------------------------------

system.runInterval(() => {
  // 1) Update active dashes
  for (const [id, st] of dashState) {
    const w = st.entity;
    if (!w || !w.isValid?.()) {
      dashState.delete(id);
      dashSenseCache.delete(id);
      nextDashTickById.delete(id);
      activeWithers.delete(id);
      continue;
    }

    // If component removed mid-dash, cancel cleanly
    if (!hasDashGateComponent(w)) {
      ensureDashNone(w);
      dashState.delete(id);
      continue;
    }

    const elapsed = system.currentTick - st.startTick;
    const t = elapsed / st.duration;

    if (t >= 1) {
      // Dash finished -> reset property to none
      ensureDashNone(w);
      dashState.delete(id);
      continue;
    }

    const eased = easeInOut(t);

    const fwd = w.getViewDirection();
    const loc = w.location;

    // Normalize horizontal forward
    const L = Math.hypot(fwd.x, fwd.z) || 1;
    const baseX = fwd.x / L;
    const baseZ = fwd.z / L;

    let dirX = baseX;
    let dirZ = baseZ;
    let upStep = UP_STEP_FORWARD;
    let stepBase = DASH_STEP_FORWARD;

    if (st.type === "left") {
      dirX = -baseZ;
      dirZ = baseX;
      upStep = UP_STEP_SIDE;
      stepBase = DASH_STEP_SIDE;
    } else if (st.type === "right") {
      dirX = baseZ;
      dirZ = -baseX;
      upStep = UP_STEP_SIDE;
      stepBase = DASH_STEP_SIDE;
    }

    const step = stepBase * eased;

    try {
      w.teleport(
        {
          x: loc.x + dirX * step,
          y: loc.y + upStep * eased,
          z: loc.z + dirZ * step
        },
        { keepVelocity: true }
      );
    } catch {}
  }

  // 2) Auto dash triggers
  const withers = cache.commandedWithers || [];
  if (!withers.length) return;

  const now = system.currentTick;

  for (const w of withers) {
    if (!w || !w.isValid?.()) continue;
<<<<<<< Updated upstream
    const id = w.id;

    // Skip if currently dashing
    if (dashState.has(id)) continue;

    // Need Molang-reported target to dash at all
    if (!activeWithers.has(id)) continue;

    // --- AI INTEGRATION ---
    // 0=Aggressive, 1=Defensive, 2=Siege
    const aiAction = w.getDynamicProperty("q_last_action") ?? 0;

    // Initialize dash timer if needed (AI Influenced Cooldowns)
    if (w.__nextDash === undefined) {
      let minDelay = DASH_MIN_DELAY;
      let maxDelay = DASH_MAX_DELAY;

      // Aggressive: Faster dashes
      if (aiAction === 0) { minDelay = 10; maxDelay = 40; }
      // Siege: Slower dashes (Turret mode)
      if (aiAction === 2) { minDelay = 60; maxDelay = 120; }

      w.__nextDash = system.currentTick + randomInt(minDelay, maxDelay);
=======
    if (dashState.has(w.id)) continue;           // already dashing
    if (!activeWithers.has(w.id)) continue;      // must have target
    if (!hasDashGateComponent(w)) {              // must have component
      ensureDashNone(w);
>>>>>>> Stashed changes
      continue;
    }

    // next dash time stored in Map (NOT on entity object)
    let next = nextDashTickById.get(w.id);
    if (next === undefined) {
      next = now + randomInt(DASH_MIN_DELAY, DASH_MAX_DELAY);
      nextDashTickById.set(w.id, next);
      continue;
    }

    if (now < next) continue;

    let choice = chooseDashTypeForWither(w);
    
    // --- AI TACTICS OVERRIDE ---
    if (choice) {
        if (aiAction === 0) {
            // AGGRESSIVE: 80% chance to force FORWARD charge
            if (Math.random() < 0.8) choice.dashType = "forward";
        }
        else if (aiAction === 1) {
            // DEFENSIVE: Force SIDE strafing only
            if (choice.dashType === "forward") {
                choice.dashType = Math.random() < 0.5 ? "left" : "right";
            }
        }
        else if (aiAction === 2) {
            // SIEGE: Only dash if enemy is very close (Self Defense)
            // choice doesn't give distance, so we check target separately or just rely on rarity.
            // Let's assume if chooseDashType found something, it's < 20 blocks.
            // We'll skip dash 80% of time to simulate "holding ground"
             if (Math.random() < 0.8) {
                w.__nextDash = system.currentTick + 40;
                continue;
             }
        }
    }

    if (!choice) {
      nextDashTickById.set(w.id, now + 40);
      continue;
    }

<<<<<<< Updated upstream
    // (Legacy logic: Make forward dashes less frequent) -> AI Overrides this now
    // Keep it ONLY if no AI override happened (fallback)
    /* 
    if (choice.dashType === "forward" && aiAction !== 0) {
      if (Math.random() < 0.6) {
        w.__nextDash = system.currentTick + 40;
        continue;
      }
=======
    // Make forward dashes less frequent
    if (choice.dashType === "forward" && Math.random() < 0.6) {
      nextDashTickById.set(w.id, now + 40);
      continue;
>>>>>>> Stashed changes
    }
    */

    startDash(w, choice.dashType, false);
  }

  // small cleanup
  if (dashSenseCache.size > 256 && now % 200 === 0) dashSenseCache.clear();
}, DASH_TICK_INTERVAL);

// =====================================================================
//                       WITHER SKULL SHOOTING
// =====================================================================

system.afterEvents.scriptEventReceive.subscribe(ev => {
  const { id, sourceEntity } = ev;
  if (id !== "decayed:wither_hurt_shoot_skull") return;
  if (!sourceEntity || !sourceEntity.isValid?.()) return;
  if (sourceEntity.typeId !== "decayed:storm_head") return;

  const dim = sourceEntity.dimension;
  if (!dim) return;

  const random = Math.random();
  const angle = random * Math.PI * 2;
  const angleY = random * 45 + 45;

  let skull;
  try {
    skull = dim.spawnEntity(
      "decayed:flaming_wither_skull_tormented",
      sourceEntity.getHeadLocation()
    );
  } catch {
    return;
  }

  const projComp = skull.getComponent("projectile");
  if (!projComp) return;

  const shoot = {
    x: Math.cos(angle) * 0.3,
    y: (-angleY * Math.PI) / 180 * 0.3,
    z: Math.sin(angle) * 0.3
  };

  projComp.owner = sourceEntity;

  try {
    projComp.shoot(shoot);
  } catch {}
});

// =====================================================================
//                       SKULL EXPLOSION FIRE
// =====================================================================

world.beforeEvents.explosion.subscribe(({ source }) => {
  if (!source || !source.isValid?.()) return;

  const dimension = source.dimension;
  const location = source.location;
  if (!dimension || !location) return;

  let fireType;

  const id = source.typeId;
  if (id.endsWith("tormented")) {
    fireType = "decayed:stormed_fire";
  } else if (id.endsWith("warrior")) {
    fireType = "decayed:warrior_fire";
  } else if (id.endsWith("rogue")) {
    fireType = "decayed:rogue_fire";
  } else if (id.endsWith("engineer")) {
    fireType = "decayed:engineer_fire";
  } else if (id.endsWith("architect")) {
    fireType = "decayed:architect_fire";
  } else {
    return;
  }

  system.run(() => {
    try {
      dimension.runCommand(
        `fill ${location.x - 6} ${location.y - 6} ${location.z - 6} ` +
          `${location.x + 6} ${location.y + 6} ${location.z + 6} ` +
          `${fireType} replace fire`
      );
    } catch {}
  });
});

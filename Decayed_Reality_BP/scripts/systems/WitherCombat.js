// -------------------- Commanded Wither Dash + Combat --------------------
import { system, world } from "@minecraft/server";
import { cache } from "./cache.js";
import { Vec3 } from "../utils/Vec3.js";
import { StormAI } from "./stormAI.js";

// ---------------------------------------------------------------------
// DASH CONFIG
// ---------------------------------------------------------------------

const DASH_TICK_INTERVAL = 5; // every 2 ticks (~0.1s)

// Base automatic dash cooldowns (all dash types)
const DASH_MIN_DELAY = 20;  // ~1s
const DASH_MAX_DELAY = 80;  // ~4s

// Side dash duration (snappier)
const DASH_MIN_DURATION = 10;
const DASH_MAX_DURATION = 18;

// Forward dash duration (smoother, more glide)
const FORWARD_DASH_MIN_DURATION = 22;
const FORWARD_DASH_MAX_DURATION = 32;

// Movement per tick at peak ease (blocks/tick)
const DASH_STEP_FORWARD = 0.95; // lower → smoother movement, less jerk
const DASH_STEP_SIDE = 1.3;     // sides stay snappy

// Vertical arc per tick at peak ease
const UP_STEP_FORWARD = 0.12;
const UP_STEP_SIDE = 0.12;

// Internal state
const activeWithers = new Set(); // withers that currently have a Molang target
const dashState = new Map();     // id -> { entity, startTick, duration, type }
const dashSenseCache = new Map();

const SENSE_REUSE_TICKS = 6; // reuse nearby scan for a few ticks to avoid spamming getEntities

// ---------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------

function easeInOut(t) {
  // Cubic ease-in-out
  return t < 0.5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function chooseDashTypeForWither(w) {
  if (!w || !w.isValid?.()) return null;
  const dim = w.dimension;
  if (!dim) return null;

  const now = system.currentTick;
  const cached = dashSenseCache.get(w.id);
  if (cached && now - cached.tick < SENSE_REUSE_TICKS) {
    return cached.result;
  }

  let others = [];
  try {
    others = dim
      .getEntities({
        location: w.location,
        maxDistance: 20,
        excludeTypes: ["decayed:commanded_wither"]
      })
      .filter(e => {
        try {
          const fam = e.getComponent("minecraft:type_family");
          return fam && (fam.hasTypeFamily("mob") || fam.hasTypeFamily("player"));
        } catch {
          return false;
        }
      });
  } catch {
    others = [];
  }

  if (!others.length) return null;

  const selfPos = new Vec3(w.location);
  const nearest = others.sort(
    (a, b) => selfPos.distanceTo(a.location) - selfPos.distanceTo(b.location)
  )[0];

  const view = w.getViewDirection();
  const rel = {
    x: nearest.location.x - w.location.x,
    y: nearest.location.y - w.location.y,
    z: nearest.location.z - w.location.z
  };

  const dot = view.x * rel.x + view.z * rel.z;
  const cross = view.x * rel.z - view.z * rel.x;

  let dashType = "forward";
  if (dot < 0.2) {
    dashType = cross > 0 ? "left" : "right";
  }
  const result = { dashType };
  dashSenseCache.set(w.id, { tick: now, result });
  return result;
}

/**
 * Start a dash on this wither (debug or automatic).
 */
function startDash(w, dashType) {
  if (!w || !w.isValid?.()) return;

  try {
    // Check if the entity has the is_sheared component (existence as flag)
    const hasSheared = w.hasComponent?.("minecraft:is_sheared") === true || 
                      !!w.getComponent?.("minecraft:is_sheared");
    if (!hasSheared) {
      return;
    }
  } catch {
    return;
  }
  const id = w.id;

  // Different duration for forward vs side dashes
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

  // Schedule next automatic dash
  w.__nextDash =
    system.currentTick +
    randomInt(DASH_MIN_DELAY, DASH_MAX_DELAY);

  // Play animation that matches the dash type
  try {
    if (dashType === "forward") {
      w.runCommand("playanimation @s animation.wither_admin.glide_forward");
    } else if (dashType === "left") {
      w.runCommand("playanimation @s animation.wither_admin.glide_left");
    } else {
      w.runCommand("playanimation @s animation.wither_admin.glide_right");
    }
  } catch {}
}

/**
 * Force a dash immediately (debug).
 */
function forceDebugDash(w) {
  let dashType = "forward";
  const choice = chooseDashTypeForWither(w);
  if (choice && choice.dashType) {
    dashType = choice.dashType;
  }
  startDash(w, dashType);
}

// ---------------------------------------------------------------------
// SCRIPT EVENTS: TARGET / DEBUG
// ---------------------------------------------------------------------

system.afterEvents.scriptEventReceive.subscribe(ev => {
  const src = ev.sourceEntity;
  if (!src || !src.isValid?.()) return;

  // Molang -> script: wither has target / lost target
  if (ev.id === "decayed:wither_has_target") {
    activeWithers.add(src.id);
    return;
  }

  if (ev.id === "decayed:wither_lost_target") {
    activeWithers.delete(src.id);
    return;
  }

  // Debug dash trigger:
  // execute as @e[type=decayed:commanded_wither,c=1] run scriptevent decayed:debug_dash
  if (ev.id === "decayed:debug_dash" && src.typeId === "decayed:commanded_wither") {
    forceDebugDash(src);
  }
});

// ---------------------------------------------------------------------
// DASH UPDATE LOOP
// ---------------------------------------------------------------------

system.runInterval(() => {
  // 1) Update all active dashes (also covers debug-triggered ones)
  for (const [id, state] of dashState) {
    const w = state.entity;
    if (!w || !w.isValid?.()) {
      dashState.delete(id);
      dashSenseCache.delete(id);
      continue;
    }

    const elapsed = system.currentTick - state.startTick;
    const t = elapsed / state.duration;

    if (t >= 1) {
      dashState.delete(id);
      continue;
    }

    const eased = easeInOut(t);
    const fwd = w.getViewDirection();
    const loc = w.location;

    // Normalize horizontal forward dir
    const len = Math.hypot(fwd.x, fwd.z) || 1;
    const baseX = fwd.x / len;
    const baseZ = fwd.z / len;

    let dirX = baseX;
    let dirZ = baseZ;
    let upStep = UP_STEP_FORWARD;
    let stepBase = DASH_STEP_FORWARD;

    if (state.type === "left") {
      // Left perpendicular
      dirX = -baseZ;
      dirZ = baseX;
      upStep = UP_STEP_SIDE;
      stepBase = DASH_STEP_SIDE;
    } else if (state.type === "right") {
      // Right perpendicular
      dirX = baseZ;
      dirZ = -baseX;
      upStep = UP_STEP_SIDE;
      stepBase = DASH_STEP_SIDE;
    }

    const step = stepBase * eased;

    const newPos = {
      x: loc.x + dirX * step,
      y: loc.y + upStep * eased,
      z: loc.z + dirZ * step
    };

    try {
      w.teleport(newPos, { keepVelocity: true });
    } catch {}
  }

  // 2) Automatic dash triggers for commanded withers
  const withers = cache.commandedWithers || [];
  if (!withers.length) return;

  for (const w of withers) {
    if (!w || !w.isValid?.()) continue;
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
      continue;
    }

    if (system.currentTick < w.__nextDash) continue;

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
      // No valid direction / target -> postpone a bit
      w.__nextDash = system.currentTick + 40;
      continue;
    }

    // (Legacy logic: Make forward dashes less frequent) -> AI Overrides this now
    // Keep it ONLY if no AI override happened (fallback)
    /* 
    if (choice.dashType === "forward" && aiAction !== 0) {
      if (Math.random() < 0.6) {
        w.__nextDash = system.currentTick + 40;
        continue;
      }
    }
    */

    startDash(w, choice.dashType);
  }

  if (dashSenseCache.size > 256 && system.currentTick % 200 === 0) {
    dashSenseCache.clear();
  }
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
    return; // not one of our custom skulls
  }

  system.run(() => {
    try {
      dimension.runCommand(
        `fill ${location.x - 9} ${location.y - 9} ${location.z - 9} ` +
          `${location.x + 9} ${location.y + 9} ${location.z + 9} ` +
          `${fireType} replace fire`
      );
    } catch {}
  });
});

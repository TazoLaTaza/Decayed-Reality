// ----------------------------------------
// Story Mode Tremor System (Pitch + Particles + Shake)
// ----------------------------------------

import { world, system } from "@minecraft/server";

// ----------------------------------------
// CONFIG
// ----------------------------------------

// Tremor loop runs every 10 ticks (0.5s)
const TREMOR_INTERVAL = 160;

// Radius of all effects
const STORM_RADIUS = 120;

// Range thresholds
const STAGE_SLOW = 90;
const STAGE_MED  = 55;
const STAGE_VIOLENT = 28;

// Stage timers
const TIMER_SLOW = 380;      // 9s
const TIMER_MED  = 290;       // 4.5s
const TIMER_VIOLENT = 180;    // 2s

// Shake strengths per stage
const SHAKE_SLOW     = 0.09;
const SHAKE_MED      = 0.17;
const SHAKE_VIOLENT  = 0.28;

// Audio & particles
const PARTICLE_RADIUS = 2.2;
const PARTICLES_PER_TICK = 6;


// ----------------------------------------
// DATA
// ----------------------------------------
const tremorTimers = new Map();

// ----------------------------------------
// UNDERGROUND CHECK
// ----------------------------------------
function isUnderground(player) {
  try {
    const dim = player.dimension;
    if (!dim) return false;

    const px = Math.floor(player.location.x);
    const py = Math.floor(player.location.y);
    const pz = Math.floor(player.location.z);

    // Check up to 32 blocks overhead
    for (let i = 1; i <= 32; i++) {
      const block = dim.getBlock({ x: px, y: py + i, z: pz });
      if (!block) continue;

      if (!block.isAir && !block.isLiquid) {
        return true; // ceiling found
      }
    }

    return false;
  } catch {
    return false;
  }
}

// ----------------------------------------
// TREMOR EFFECT
// ----------------------------------------
function applyTremor(player, intensity, underground) {
  const dim = world.getDimension("overworld");

  // Camera shake
  try {
    player.runCommandAsync(`camerashake add @s ${intensity} 3 positional`);
  } catch {}

  // Sound logic (underground vs above ground)
  try {
    if (underground) {
      // Heavy, deep rumble
      player.runCommandAsync(`playsound ambient.world.rumble @s ~ ~ ~ 1 1`);

      // Extra cave ambience
      player.runCommandAsync(`playsound bowels.ambient @s ~ ~ ~ 0.6 1`);
    } else {
      // Higher pitch rumble
      player.runCommandAsync(`playsound ambient.world.rumble @s ~ ~ ~ 0.1 1.3`);
    }
  } catch {}

  // Underground particles
  if (underground) {
    try {
      for (let i = 0; i < PARTICLES_PER_TICK; i++) {
        const rx = player.location.x + (Math.random() - 0.5) * PARTICLE_RADIUS;
        const ry = player.location.y + 1 + Math.random() * 1.4;
        const rz = player.location.z + (Math.random() - 0.5) * PARTICLE_RADIUS;
        dim.spawnParticle("decayed:falling_ash", { x: rx, y: ry, z: rz });
      }
    } catch {}
  }
}

// ----------------------------------------
// MAIN TREMOR LOOP
// ----------------------------------------
system.runInterval(() => {
  const dim = world.getDimension("overworld");
  const storm = dim.getEntities({ families: ["main_wither_storm"] })[0];
  if (!storm) return;

  const sLoc = storm.location;

  for (const pl of world.getPlayers()) {
    if (!pl.isValid()) continue;

    // Distance check
    const dx = pl.location.x - sLoc.x;
    const dy = pl.location.y - sLoc.y;
    const dz = pl.location.z - sLoc.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (dist > STORM_RADIUS) continue;

    // Stage selection
    let timerMax = TIMER_SLOW;
    let intensity = SHAKE_SLOW;

    if (dist <= STAGE_MED) {
      timerMax = TIMER_MED;
      intensity = SHAKE_MED;
    }
    if (dist <= STAGE_VIOLENT) {
      timerMax = TIMER_VIOLENT;
      intensity = SHAKE_VIOLENT;
    }

    // Underground check
    const underground = isUnderground(pl);

    // Timer per player
    const name = pl.name;
    let timer = tremorTimers.get(name) ?? 0;
    timer += TREMOR_INTERVAL;

    if (timer >= timerMax) {
      applyTremor(pl, intensity, underground);
      timer = 0;
    }

    tremorTimers.set(name, timer);
  }

}, TREMOR_INTERVAL);

import { system } from "@minecraft/server";
import { cache } from "./cache";
import { StormAI } from "./stormAI.js";

const TICK_INTERVAL = 2;
const TERRAIN_SCAN_INTERVAL = 6; // Cache terrain reads to avoid hammering block lookups

// How far around the storm to scan
const GROUND_SCAN_RADIUS = 8;

// Precompute the offsets for the ground scan once to avoid rebuilding arrays each tick
const GROUND_OFFSETS = [];
for (let dx = -GROUND_SCAN_RADIUS; dx <= GROUND_SCAN_RADIUS; dx++) {
  for (let dz = -GROUND_SCAN_RADIUS; dz <= GROUND_SCAN_RADIUS; dz++) {
    GROUND_OFFSETS.push({ dx, dz });
  }
}

const UP_DEPTHS = [
  { dy: -15, lift: 0.5 },
  { dy: -28, lift: 0.3 },
  { dy: -35, lift: 0.1 }
];

const DOWN_DEPTHS = [
  { dy: -55, drop: -0.5 },
  { dy: -48, drop: -0.3 },
  { dy: -35, drop: -0.1 }
];

const HOVER_PERIOD_TICKS = 70;

// Stronger base wobble (you already boosted these values)
const HOVER_VERTICAL_BASE_AMPLITUDE = 1.23;
const HOVER_VERTICAL_EXTRA_SWAY_AMPLITUDE = 0.52;

// Horizontal sway amplitude in blocks (teleport-based)
const SIDE_SWAY_AMPLITUDE = 2.0;

// Per-storm hover state
// dragon.id -> { lastSin: number, lastSideOffset: number }
const flightState = new Map();
const altitudeCache = new Map();

function hasSolidAtDepthArea(dimension, center, yOffset, radius) {
  const baseY = Math.floor(center.y + yOffset);
  const baseX = Math.floor(center.x);
  const baseZ = Math.floor(center.z);

  for (const offset of GROUND_OFFSETS) {
    const dx = offset.dx;
    if (Math.abs(dx) > radius) continue;
    const dz = offset.dz;
    if (Math.abs(dz) > radius) continue;

    const pos = { x: baseX + dx, y: baseY, z: baseZ + dz };
    let block;
    try {
      block = dimension.getBlock(pos);
    } catch {
      continue;
    }
    if (!block) continue;

    const id = block.typeId;
    // Very simple "solid" check: anything that is not air/water/lava counts as solid.
    if (
      id !== "minecraft:air" &&
      id !== "minecraft:water" &&
      id !== "minecraft:lava"
    ) {
      return true;
    }
  }

  return false;
}

function computeDynamicAltitudeDelta(dragon, dim, aiAction = 0) {
  const loc = dragon.location;

  // Precompute solids at the depths we care about
  const solid15 = hasSolidAtDepthArea(dim, loc, UP_DEPTHS[0].dy, GROUND_SCAN_RADIUS); // -15
  const solid28 = hasSolidAtDepthArea(dim, loc, UP_DEPTHS[1].dy, GROUND_SCAN_RADIUS); // -28
  const solid35 = hasSolidAtDepthArea(dim, loc, UP_DEPTHS[2].dy, GROUND_SCAN_RADIUS); // -35

  const solid35Deep = solid35;
  const solid48 = hasSolidAtDepthArea(dim, loc, DOWN_DEPTHS[1].dy, GROUND_SCAN_RADIUS); // -48
  const solid55 = hasSolidAtDepthArea(dim, loc, DOWN_DEPTHS[0].dy, GROUND_SCAN_RADIUS); // -55

  let deltaY = 0;

  // Prefer going UP if we are too close to solid blocks
  if (solid15) {
    deltaY = UP_DEPTHS[0].lift; // +0.5
  } else if (solid28) {
    deltaY = UP_DEPTHS[1].lift; // +0.3
  } else if (solid35) {
    deltaY = UP_DEPTHS[2].lift; // +0.1
  } else {
    // Only consider going DOWN if none of the "too close" depths are solid
    // and deeper layers are basically clear in the scan radius.
    if (!solid55) {
      deltaY = DOWN_DEPTHS[0].drop; // -0.5
    } else if (!solid48) {
      deltaY = DOWN_DEPTHS[1].drop; // -0.3
    } else if (!solid35Deep) {
      deltaY = DOWN_DEPTHS[2].drop; // -0.1
    }
  }

  // Extra height bias for HUGE and DEVOUR modes
  // classic: variants 1–9
  // huge:    variants 10–12
  // devour:  variants 16–22
  let variant = 0;
  try {
    variant = dragon.getComponent("minecraft:variant")?.value ?? 0;
  } catch {}

  if (variant >= 10 && variant <= 12) {
    // HUGE: gently push higher
    deltaY += 0.25;
  } else if (variant >= 16 && variant <= 22) {
    // DEVOUR: even higher bias
    deltaY += 0.25;
  }

  // --- AI INTEGRATION ---
  if (aiAction === 2) deltaY += 0.3; // Siege: Fly High
  if (aiAction === 0) deltaY -= 0.1; // Aggressive: Fly Low

  return deltaY;
}


function computeHoverComponents(dragon, tick) {
  const id = dragon.id;
  let state = flightState.get(id);
  if (!state) {
    state = { lastSin: 0, lastSideOffset: 0 };
    flightState.set(id, state);
  }

  // Phase in [0, 1)
  const phase = (tick % HOVER_PERIOD_TICKS) / HOVER_PERIOD_TICKS;
  const angle = phase * Math.PI * 2;

  // Vertical base sin wave
  const sinVal = Math.sin(angle);

  // Determine variant for sideways motion and extra wobble
  let variant = 0;
  try {
    variant = dragon.getComponent("minecraft:variant")?.value ?? 0;
  } catch {}

  const sideSin = Math.sin(angle + Math.PI / 2);

  let verticalAmplitude = HOVER_VERTICAL_BASE_AMPLITUDE;

  if (variant > 8) {
    const swayFactor = Math.abs(sideSin); // 0..1
    verticalAmplitude += HOVER_VERTICAL_EXTRA_SWAY_AMPLITUDE * swayFactor;
  }

  const dSin = sinVal - state.lastSin;
  state.lastSin = sinVal;

  const dY = dSin * verticalAmplitude;

  // Horizontal sway via teleport offset
  let dX = 0;

  if (variant >= 16 && variant <= 22) {
    const currentOffset = sideSin * SIDE_SWAY_AMPLITUDE;
    dX = currentOffset - state.lastSideOffset;
    state.lastSideOffset = currentOffset;
  } else {
    // Reset side offset when variant drops below threshold
    state.lastSideOffset = 0;
  }

  return { dY, dX };
}

// ---------------- MAIN LOOP ----------------

system.runInterval(() => {
  const dragons = cache.dragons || [];
  const tick = system.currentTick;

  if (!dragons.length) {
    if (flightState.size > 128) {
      flightState.clear();
    }
    if (altitudeCache.size > 256) {
      altitudeCache.clear();
    }
    return;
  }

  for (const dragon of dragons) {
    if (!dragon || !dragon.isValid?.()) continue;

    const id = dragon.id;
    const dim = dragon.dimension;
    if (!dim || dim.id !== "minecraft:overworld") continue;

    // Only apply to main Wither Storm family
    let familyComp;
    try {
      familyComp = dragon.getComponent("minecraft:type_family");
    } catch {
      familyComp = null;
    }
    if (!familyComp || !familyComp.hasTypeFamily("main_wither_storm")) continue;

    // Only apply to skin 1 or 3 (Wither Storm forms)
    let skinId = 0;
    try {
      skinId = dragon.getComponent("minecraft:skin_id")?.value ?? 0;
    } catch {}
    if (skinId !== 1 && skinId !== 3) continue;

    const loc = dragon.location;

    // --- AI INTEGRATION ---
    const aiAction = dragon.getDynamicProperty("q_last_action") ?? 0;

    // 1) Dynamic altitude vs terrain (authoritative vertical correction)
    let deltaY = 0;
    const cached = altitudeCache.get(id);

    if (!cached || tick - cached.tick >= TERRAIN_SCAN_INTERVAL) {
      try {
        deltaY = computeDynamicAltitudeDelta(dragon, dim, aiAction);
      } catch {
        deltaY = 0;
      }
      altitudeCache.set(id, { deltaY, tick });
    } else {
      deltaY = cached.deltaY;
    }

    // 2) Hover bobbing + horizontal sway (all via teleport deltas)
    let hoverDY = 0;
    let hoverDX = 0;
    try {
      const hover = computeHoverComponents(dragon, tick);
      hoverDY = hover.dY;
      hoverDX = hover.dX;
    } catch {}

    // Apply AI Modifiers to Hover
    if (aiAction === 1) { // Defensive: Evasive
        hoverDY *= 1.5;
        hoverDX *= 1.5;
    } else if (aiAction === 2) { // Siege: Steady
        hoverDY *= 0.5;
        hoverDX *= 0.5;
    }

    const finalDY = deltaY + hoverDY;
    const finalDX = hoverDX;
    const finalDZ = 0;

    if (finalDX === 0 && finalDY === 0 && finalDZ === 0) continue;

    try {
      dragon.teleport(
        {
          x: loc.x + finalDX,
          y: loc.y + finalDY,
          z: loc.z + finalDZ
        },
        {
          dimension: dim,
          keepVelocity: false
        }
      );
    } catch {
    }
  }
}, TICK_INTERVAL);

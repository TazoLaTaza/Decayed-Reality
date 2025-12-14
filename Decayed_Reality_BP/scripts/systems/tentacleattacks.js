import { system } from "@minecraft/server";
import { cache } from "./cache.js";
import { StormAI } from "./stormAI.js";

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream

// ---------------------- CONSTANTS ----------------------
const PROP_TENTACLE = "decayed:tentacle_attack";
const SHOCKWAVE_ID = "decayed:shockwave";

// Storm size (given)
const STORM_WIDTH = 16;  // blocks wide
const STORM_HEIGHT = 38; // blocks tall (reference)

// Timings
const DISABLE_TICKS = 20 * 5;      // 5 seconds
const A_COOLDOWN_TICKS = 20 * 6;   // 6 seconds (>= disable window)
const B_COOLDOWN_TICKS = 20 * 15;  // 15 seconds in variants 7..12
const CHECK_INTERVAL = 6;          // ticks

// Vertical gate (allow below; just prevent absurd far vertical)
const MAX_BELOW = 180;
const MAX_ABOVE = 220;

// Siege self-defense: only allow tentacles if player is <= 10 blocks away (XZ)
const SIEGE_SELF_DEFENSE_R2 = 10 * 10;

// Model alignment (if zones look rotated in-game: 0 / 90 / 180 / 270)
=======
// ---------------------- CONSTANTS ----------------------
const PROP_TENTACLE = "decayed:tentacle_attack";
const SHOCKWAVE_ID = "decayed:shockwave";

// Storm size (given)
const STORM_WIDTH = 16;  // blocks wide
const STORM_HEIGHT = 38; // blocks tall (used only as reference)

// Timings
const DISABLE_TICKS = 20 * 5;     // 5 seconds
const A_COOLDOWN_TICKS = 20 * 6;  // 6 seconds (guarantees disable happens)
const B_COOLDOWN_TICKS = 20 * 15; // 15 seconds for variants 7..12
const CHECK_INTERVAL = 6;         // ticks (fast but still light)

// Vertical gate (don’t block “below”; just avoid absurd depths)
const MAX_BELOW = 180;
const MAX_ABOVE = 220;

// Model alignment (if A-zones appear rotated, set 90/180/270)
>>>>>>> Stashed changes
=======
// ---------------------- CONSTANTS ----------------------
const PROP_TENTACLE = "decayed:tentacle_attack";
const SHOCKWAVE_ID = "decayed:shockwave";

// Storm size (given)
const STORM_WIDTH = 16;  // blocks wide
const STORM_HEIGHT = 38; // blocks tall (used only as reference)

// Timings
const DISABLE_TICKS = 20 * 5;     // 5 seconds
const A_COOLDOWN_TICKS = 20 * 6;  // 6 seconds (guarantees disable happens)
const B_COOLDOWN_TICKS = 20 * 15; // 15 seconds for variants 7..12
const CHECK_INTERVAL = 6;         // ticks (fast but still light)

// Vertical gate (don’t block “below”; just avoid absurd depths)
const MAX_BELOW = 180;
const MAX_ABOVE = 220;

// Model alignment (if A-zones appear rotated, set 90/180/270)
>>>>>>> Stashed changes
=======
// ---------------------- CONSTANTS ----------------------
const PROP_TENTACLE = "decayed:tentacle_attack";
const SHOCKWAVE_ID = "decayed:shockwave";

// Storm size (given)
const STORM_WIDTH = 16;  // blocks wide
const STORM_HEIGHT = 38; // blocks tall (used only as reference)

// Timings
const DISABLE_TICKS = 20 * 5;     // 5 seconds
const A_COOLDOWN_TICKS = 20 * 6;  // 6 seconds (guarantees disable happens)
const B_COOLDOWN_TICKS = 20 * 15; // 15 seconds for variants 7..12
const CHECK_INTERVAL = 6;         // ticks (fast but still light)

// Vertical gate (don’t block “below”; just avoid absurd depths)
const MAX_BELOW = 180;
const MAX_ABOVE = 220;

// Model alignment (if A-zones appear rotated, set 90/180/270)
>>>>>>> Stashed changes
const ANCHOR_OFFSET_DEG = 0;

// Base radii for positioning “area centers” around the storm
// (storm half width = 8; these sit outside the body)
const A_CENTER_RADIUS = 22;
const B_CENTER_RADIUS = 28;

// Area sizes (circle radius)
<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
=======
// A1/A2 are big, others medium. Below-player makes A1/A2 even bigger.
>>>>>>> Stashed changes
=======
// A1/A2 are big, others medium. Below-player makes A1/A2 even bigger.
>>>>>>> Stashed changes
=======
// A1/A2 are big, others medium. Below-player makes A1/A2 even bigger.
>>>>>>> Stashed changes
const A_RADIUS_MAIN = 26;    // A3/A4/A5
const A_RADIUS_BOTTOM = 34;  // A1/A2
const A_BELOW_BONUS = 14;    // extra radius for A1/A2 if player is below

// B areas huge (as in image)
const B_RADIUS = 90;

// Spawn shockwave near player but INSIDE the chosen area
<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
const SHOCK_NEAR_PLAYER = 3.5;
const SHOCK_SAFETY_MARGIN = 0.7;

// ---------------------- STATE ----------------------
const nextOkTick = new Map();     // stormId -> tick
const disableHandle = new Map();  // stormId -> runTimeout handle

// ---------------------- HELPERS ----------------------
function clamp(n, a, b) { return n < a ? a : (n > b ? b : n); }
function distSqXZ(a, b) { const dx = a.x - b.x; const dz = a.z - b.z; return dx * dx + dz * dz; }
function degToRad(d) { return d * (Math.PI / 180); }
=======
const SHOCK_NEAR_PLAYER = 3.5; // random offset range
const SHOCK_SAFETY_MARGIN = 0.7;

// ---------------------- STATE ----------------------
const nextOkTick = new Map();        // stormId -> tick
const disableHandle = new Map();     // stormId -> handle id from runTimeout

// ---------------------- HELPERS ----------------------
function clamp(n, a, b) { return n < a ? a : (n > b ? b : n); }
function distSqXZ(a, b) { const dx = a.x - b.x; const dz = a.z - b.z; return dx*dx + dz*dz; }
>>>>>>> Stashed changes

=======
const SHOCK_NEAR_PLAYER = 3.5; // random offset range
const SHOCK_SAFETY_MARGIN = 0.7;

// ---------------------- STATE ----------------------
const nextOkTick = new Map();        // stormId -> tick
const disableHandle = new Map();     // stormId -> handle id from runTimeout

// ---------------------- HELPERS ----------------------
function clamp(n, a, b) { return n < a ? a : (n > b ? b : n); }
function distSqXZ(a, b) { const dx = a.x - b.x; const dz = a.z - b.z; return dx*dx + dz*dz; }

>>>>>>> Stashed changes
=======
const SHOCK_NEAR_PLAYER = 3.5; // random offset range
const SHOCK_SAFETY_MARGIN = 0.7;

// ---------------------- STATE ----------------------
const nextOkTick = new Map();        // stormId -> tick
const disableHandle = new Map();     // stormId -> handle id from runTimeout

// ---------------------- HELPERS ----------------------
function clamp(n, a, b) { return n < a ? a : (n > b ? b : n); }
function distSqXZ(a, b) { const dx = a.x - b.x; const dz = a.z - b.z; return dx*dx + dz*dz; }

>>>>>>> Stashed changes
function passesVerticalGate(pY, sY) {
  const dy = pY - sY;
  if (dy < -MAX_BELOW) return false;
  if (dy > MAX_ABOVE) return false;
  return true;
}

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
// Get yaw in radians (robust)
function getYawRad(storm) {
=======
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
function degToRad(d) { return d * (Math.PI / 180); }

// Get yaw in radians (robust)
function getYawRad(storm) {
  // Prefer explicit rotation if present
<<<<<<< Updated upstream
<<<<<<< Updated upstream
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
  try {
    const rot = storm.getRotation?.();
    if (rot && typeof rot.y === "number") return degToRad(rot.y);
  } catch {}

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
=======
  // Fallback: view direction
>>>>>>> Stashed changes
=======
  // Fallback: view direction
>>>>>>> Stashed changes
=======
  // Fallback: view direction
>>>>>>> Stashed changes
  try {
    const v = storm.getViewDirection();
    const l = Math.hypot(v.x, v.z) || 1;
    const x = v.x / l, z = v.z / l;
    return Math.atan2(z, x); // 0 = +X
  } catch {}

  return 0;
}

// Local unit vectors in XZ from yaw
function getForwardRightXZ(yawRad) {
  const fx = Math.cos(yawRad);
  const fz = Math.sin(yawRad);
  const rx = -fz;
  const rz = fx;
  return { fx, fz, rx, rz };
}

// Local angle (0 = forward, 90 = right) -> world direction (xz)
function dirFromLocalAngle(yawRad, localDeg) {
  const { fx, fz, rx, rz } = getForwardRightXZ(yawRad);
  const a = degToRad((localDeg + ANCHOR_OFFSET_DEG) % 360);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: fx * c + rx * s, z: fz * c + rz * s };
}

// Build a circle area definition -> world-space center
function makeAreaWorld(stormLoc, yawRad, localDeg, centerRadius, areaRadius, value, eventName) {
  const d = dirFromLocalAngle(yawRad, localDeg);
  return {
    localDeg,
    center: {
      x: stormLoc.x + d.x * centerRadius,
      y: stormLoc.y,
      z: stormLoc.z + d.z * centerRadius
    },
    r: areaRadius,
    r2: areaRadius * areaRadius,
    value,
    event: eventName
  };
}

// Property set with fallback to events
function setTentacleValue(storm, value, fallbackEvent) {
  try { storm.setProperty(PROP_TENTACLE, value); return true; } catch {}

  if (fallbackEvent) {
    try { storm.triggerEvent(fallbackEvent); return true; } catch {}
    try { storm.runCommandAsync(`event entity @s ${fallbackEvent}`); return true; } catch {}
  }
  return false;
}

// Disable after 5s (always resets to 0)
function scheduleDisable(storm) {
  const id = storm.id;

  const prev = disableHandle.get(id);
  if (prev !== undefined) {
    try { system.clearRun(prev); } catch {}
  }

  const handle = system.runTimeout(() => {
    try {
      if (!storm || !storm.isValid?.()) return;
      setTentacleValue(storm, 0, "decayed:tentacle_attack_disable");
    } catch {}
  }, DISABLE_TICKS);

  disableHandle.set(id, handle);
}

// Pick a point near the player but clamped inside the area circle
function pickShockwavePosNearPlayer(playerLoc, areaCenter, areaRadius) {
<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
=======
  // Try a few random near points
>>>>>>> Stashed changes
=======
  // Try a few random near points
>>>>>>> Stashed changes
=======
  // Try a few random near points
>>>>>>> Stashed changes
  for (let i = 0; i < 6; i++) {
    const rx = (Math.random() * 2 - 1) * SHOCK_NEAR_PLAYER;
    const rz = (Math.random() * 2 - 1) * SHOCK_NEAR_PLAYER;
    const x = playerLoc.x + rx;
    const z = playerLoc.z + rz;

    const dx = x - areaCenter.x;
    const dz = z - areaCenter.z;
<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
    const rr = (areaRadius - SHOCK_SAFETY_MARGIN);
    if (dx * dx + dz * dz <= rr * rr) {
=======
    if (dx*dx + dz*dz <= (areaRadius - SHOCK_SAFETY_MARGIN) * (areaRadius - SHOCK_SAFETY_MARGIN)) {
>>>>>>> Stashed changes
=======
    if (dx*dx + dz*dz <= (areaRadius - SHOCK_SAFETY_MARGIN) * (areaRadius - SHOCK_SAFETY_MARGIN)) {
>>>>>>> Stashed changes
=======
    if (dx*dx + dz*dz <= (areaRadius - SHOCK_SAFETY_MARGIN) * (areaRadius - SHOCK_SAFETY_MARGIN)) {
>>>>>>> Stashed changes
      return { x, y: playerLoc.y, z };
    }
  }

  // Clamp player position into circle
  const dx = playerLoc.x - areaCenter.x;
  const dz = playerLoc.z - areaCenter.z;
  const d = Math.hypot(dx, dz) || 1;

  const maxR = Math.max(0.5, areaRadius - SHOCK_SAFETY_MARGIN);
  const s = Math.min(1, maxR / d);

  return {
    x: areaCenter.x + dx * s,
    y: playerLoc.y,
    z: areaCenter.z + dz * s
  };
}

function isStormSkin1(storm) {
  try {
    if (!storm || !storm.isValid?.()) return false;
    if (storm.typeId !== "minecraft:ender_dragon") return false;
    const skin = storm.getComponent("minecraft:skin_id")?.value ?? 0;
    return skin === 1;
  } catch {
    return false;
  }
}

function getVariant(storm) {
  try { return storm.getComponent("minecraft:variant")?.value ?? 0; } catch { return 0; }
}

// ---------------------- AREA SETUPS ----------------------
<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
// Local degrees chosen for “storm-local” frame.
// If rotated in-game, adjust ANCHOR_OFFSET_DEG.
const A_DEFS = [
  { deg: 45,  cR: A_CENTER_RADIUS, r: A_RADIUS_MAIN,   value: 5, event: "decayed:tentacle_attack_a5" }, // A5
  { deg: 315, cR: A_CENTER_RADIUS, r: A_RADIUS_MAIN,   value: 3, event: "decayed:tentacle_attack_a3" }, // A3
  { deg: 270, cR: A_CENTER_RADIUS, r: A_RADIUS_MAIN,   value: 4, event: "decayed:tentacle_attack_a4" }, // A4
  { deg: 135, cR: A_CENTER_RADIUS, r: A_RADIUS_BOTTOM, value: 1, event: "decayed:tentacle_attack_a1" }, // A1
  { deg: 225, cR: A_CENTER_RADIUS, r: A_RADIUS_BOTTOM, value: 2, event: "decayed:tentacle_attack_a2" }, // A2
];

const B_DEFS = [
  { deg: 135, cR: B_CENTER_RADIUS, r: B_RADIUS, value: 6, event: "decayed:tentacle_attack_b1" }, // B1 (value 6)
  { deg: 225, cR: B_CENTER_RADIUS, r: B_RADIUS, value: 7, event: "decayed:tentacle_attack_b2" }, // B2 (value 7)
=======
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
// Local degrees chosen to match your drawings in a “storm-local” frame:
// A5 = top-right, A3 = top-left, A4 = left, A1 = bottom-right, A2 = bottom-left.
// (If visually rotated in-game, change ANCHOR_OFFSET_DEG)
const A_DEFS = [
  // localDeg, centerRadius, areaRadius, value, event
  { deg: 45,  cR: A_CENTER_RADIUS, r: A_RADIUS_MAIN,   value: 5, event: "decayed:tentacle_attack_a5" }, // top-right
  { deg: 315, cR: A_CENTER_RADIUS, r: A_RADIUS_MAIN,   value: 3, event: "decayed:tentacle_attack_a3" }, // top-left
  { deg: 270, cR: A_CENTER_RADIUS, r: A_RADIUS_MAIN,   value: 4, event: "decayed:tentacle_attack_a4" }, // left
  { deg: 135, cR: A_CENTER_RADIUS, r: A_RADIUS_BOTTOM, value: 1, event: "decayed:tentacle_attack_a1" }, // bottom-right
  { deg: 225, cR: A_CENTER_RADIUS, r: A_RADIUS_BOTTOM, value: 2, event: "decayed:tentacle_attack_a2" }, // bottom-left
];

const B_DEFS = [
  // B areas replace everything, huge circles, in the “bottom” positions (A1/A2)
  { deg: 135, cR: B_CENTER_RADIUS, r: B_RADIUS, value: 6, event: "decayed:tentacle_attack_b1" }, // right-bottom (value 6)
  { deg: 225, cR: B_CENTER_RADIUS, r: B_RADIUS, value: 7, event: "decayed:tentacle_attack_b2" }, // left-bottom  (value 7)
<<<<<<< Updated upstream
<<<<<<< Updated upstream
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
];

// ---------------------- MAIN LOOP ----------------------
system.runInterval(() => {
  const tick = system.currentTick;

  const dragons = cache.dragons ?? [];
  const players = cache.players ?? [];
  if (!dragons.length || !players.length) return;

  for (let i = 0; i < dragons.length; i++) {
    const storm = dragons[i];
    if (!isStormSkin1(storm)) continue;

    const variant = getVariant(storm);

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
    // Determine mode + cooldown
=======
    // Mode + cooldown
>>>>>>> Stashed changes
=======
    // Mode + cooldown
>>>>>>> Stashed changes
=======
    // Mode + cooldown
>>>>>>> Stashed changes
    let defs = null;
    let cooldown = A_COOLDOWN_TICKS;

    if (variant >= 1 && variant <= 5) {
      defs = A_DEFS;
      cooldown = A_COOLDOWN_TICKS;
    } else if (variant >= 7 && variant <= 12) {
      defs = B_DEFS;
      cooldown = B_COOLDOWN_TICKS;
    } else {
      continue;
    }

    const id = storm.id;
    const okAt = nextOkTick.get(id) ?? 0;
    if (tick < okAt) continue;

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
    // --- AI INTEGRATION (from dev change) ---
    // 0=Aggressive, 1=Defensive, 2=Siege
    const aiAction = storm.getDynamicProperty("q_last_action") ?? 0;

    // Siege => disable tentacles unless self-defense (player very close)
    const siegeSelfDefense = (aiAction === 2);

    const sLoc = storm.location;
    const yaw = getYawRad(storm);

    // Build world areas
=======
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
    const sLoc = storm.location;
    const yaw = getYawRad(storm);

    // Build world areas for this storm
<<<<<<< Updated upstream
<<<<<<< Updated upstream
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
    const areas = new Array(defs.length);
    for (let k = 0; k < defs.length; k++) {
      const d = defs[k];
      areas[k] = makeAreaWorld(sLoc, yaw, d.deg, d.cR, d.r, d.value, d.event);
    }

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
    // Find best player inside at least one area
    let best = null; // { player, areaIndex, score, stormDist2XZ }

=======
    // Find best player INSIDE at least one area
    let best = null; // { player, areaIndex, score }
>>>>>>> Stashed changes
=======
    // Find best player INSIDE at least one area
    let best = null; // { player, areaIndex, score }
>>>>>>> Stashed changes
=======
    // Find best player INSIDE at least one area
    let best = null; // { player, areaIndex, score }
>>>>>>> Stashed changes
    for (let p = 0; p < players.length; p++) {
      const pl = players[p];
      if (!pl || !pl.isValid?.()) continue;
      if (pl.dimension?.id !== storm.dimension?.id) continue;

      const pLoc = pl.location;
      if (!passesVerticalGate(pLoc.y, sLoc.y)) continue;

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
      const stormDist2XZ = distSqXZ(pLoc, sLoc);

      // If Siege mode, enforce strict close-range only (<=10 blocks)
      if (siegeSelfDefense && stormDist2XZ > SIEGE_SELF_DEFENSE_R2) continue;

      const dy = pLoc.y - sLoc.y;
      const isBelow = dy < -1;

=======
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
      const dy = pLoc.y - sLoc.y;
      const isBelow = dy < -1;

      // check which areas contain player, pick best area for this player
<<<<<<< Updated upstream
<<<<<<< Updated upstream
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
      let chosenIdx = -1;
      let chosenScore = 1e30;

      for (let a = 0; a < areas.length; a++) {
        const ar = areas[a];

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
        // If A-mode and player is below: expand A1/A2 radius a lot
        let r2 = ar.r2;
        let r = ar.r;

        if ((variant >= 1 && variant <= 5) && isBelow && (ar.value === 1 || ar.value === 2)) {
=======
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
        // If A-mode and player is below: expand A1/A2 detection radius a lot
        let r2 = ar.r2;
        let r = ar.r;

        if (variant >= 1 && variant <= 5 && isBelow && (ar.value === 1 || ar.value === 2)) {
<<<<<<< Updated upstream
<<<<<<< Updated upstream
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
          const rr = ar.r + A_BELOW_BONUS;
          r = rr;
          r2 = rr * rr;
        }

        const dx = pLoc.x - ar.center.x;
        const dz = pLoc.z - ar.center.z;
<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
        const d2 = dx * dx + dz * dz;

        if (d2 <= r2) {
          let score = d2;

          // Strong bias: below => A1/A2 win most of the time
          if ((variant >= 1 && variant <= 5) && isBelow && (ar.value === 1 || ar.value === 2)) {
            score *= 0.20;
          }

=======
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
        const d2 = dx*dx + dz*dz;

        if (d2 <= r2) {
          // score: prefer closer to area center
          let score = d2;

          // Strong bias: if player is below, A1/A2 should win most of the time
          if (variant >= 1 && variant <= 5 && isBelow && (ar.value === 1 || ar.value === 2)) {
            score *= 0.20; // BIG preference
          }

          // In B-mode, both are below anyway; still slightly prefer closer
<<<<<<< Updated upstream
<<<<<<< Updated upstream
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
          if (score < chosenScore) {
            chosenScore = score;
            chosenIdx = a;
          }
        }
      }

      if (chosenIdx !== -1) {
<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
        const globalScore = chosenScore + stormDist2XZ * 0.15;

        if (!best || globalScore < best.score) {
          best = { player: pl, areaIndex: chosenIdx, score: globalScore, stormDist2XZ };
=======
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
        // prefer nearest “good” player overall
        // mix: closeness to storm (so it targets someone actually near) + area score
        const stormDist2 = distSqXZ(pLoc, sLoc);
        const globalScore = chosenScore + stormDist2 * 0.15;

        if (!best || globalScore < best.score) {
          best = { player: pl, areaIndex: chosenIdx, score: globalScore };
<<<<<<< Updated upstream
<<<<<<< Updated upstream
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
        }
      }
    }

    if (!best) continue;

    const area = areas[best.areaIndex];
    const plLoc = best.player.location;

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
    // Trigger tentacle property
    setTentacleValue(storm, area.value, area.event);

    // Spawn shockwave inside the chosen area, near the player, facing storm
    let shockPos = null;

    try {
      shockPos = pickShockwavePosNearPlayer(plLoc, area.center, area.r);
      const shock = storm.dimension.spawnEntity(SHOCKWAVE_ID, shockPos);

=======
    // Trigger tentacle property (value)
    setTentacleValue(storm, area.value, area.event);

    // Spawn shockwave INSIDE the chosen area, near the player
    try {
=======
    // Trigger tentacle property (value)
    setTentacleValue(storm, area.value, area.event);

    // Spawn shockwave INSIDE the chosen area, near the player
    try {
>>>>>>> Stashed changes
=======
    // Trigger tentacle property (value)
    setTentacleValue(storm, area.value, area.event);

    // Spawn shockwave INSIDE the chosen area, near the player
    try {
>>>>>>> Stashed changes
      const spawnPos = pickShockwavePosNearPlayer(plLoc, area.center, area.r);
      const shock = storm.dimension.spawnEntity(SHOCKWAVE_ID, spawnPos);

      // Facing the storm (nice visual sync)
<<<<<<< Updated upstream
<<<<<<< Updated upstream
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
=======
>>>>>>> Stashed changes
      try {
        shock?.teleport?.(shock.location, { facingLocation: sLoc });
      } catch {}
    } catch {}

<<<<<<< Updated upstream
<<<<<<< Updated upstream
<<<<<<< Updated upstream
    // --- EXPLOSIVE FOLLOW-UP (from dev change) ---
    // Explosion power depends on aiAction:
    // Aggressive(0)=2, Defensive(1)=4, Siege(2)=3
    if (shockPos) {
      try {
        let explPower = 2;
        if (aiAction === 1) explPower = 4;
        if (aiAction === 2) explPower = 3;

        storm.dimension.createExplosion(shockPos, explPower, {
          breaksBlocks: true,
          source: storm
        });
      } catch {}
    }

    // Disable after 5 seconds
    scheduleDisable(storm);

    // Cooldown based on mode (B mode is 15 seconds)
=======
    // Disable after 5 seconds
    scheduleDisable(storm);

    // Cooldown based on variant mode
>>>>>>> Stashed changes
=======
    // Disable after 5 seconds
    scheduleDisable(storm);

    // Cooldown based on variant mode
>>>>>>> Stashed changes
=======
    // Disable after 5 seconds
    scheduleDisable(storm);

    // Cooldown based on variant mode
>>>>>>> Stashed changes
    nextOkTick.set(id, tick + cooldown);
  }
}, CHECK_INTERVAL);

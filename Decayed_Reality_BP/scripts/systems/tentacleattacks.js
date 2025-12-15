import { system } from "@minecraft/server";
import { cache } from "./cache.js";
import { StormAI } from "./stormAI.js";

// -------------------- TUNING --------------------
const PROP_TENTACLE = "decayed:tentacle_attack";

const SHOCKWAVE_ID = "decayed:shockwave";
const ATTACK_TENTACLE_ID = "decayed:attack_tentacle";

// Storm size reference (mostly for vertical gating feel)
const STORM_HEIGHT = 38;

// Timings
const DISABLE_TICKS = 20 * 5;     // property resets after 5s (always)
const COOLDOWN_A12 = 20 * 4;      // A1/A2: 4 seconds
const COOLDOWN_A345 = 20 * 6;     // A3/A4/A5: 6 seconds
const COOLDOWN_A1 = 20 * 8;       // A1: 8 seconds (less frequent)
const COOLDOWN_B = 20 * 15;       // B mode: 15 seconds
const CHECK_INTERVAL = 6;

// Underbody slam (both storm + commanded wither)
const UNDER_XZ = 8;         
const UNDER_MIN_BELOW = 4;     
const UNDER_MAX_BELOW = 180;      
const UNDER_COOLDOWN = 20 * 8;    

// Vertical gates for area system
const MAX_BELOW = 110;
const MAX_ABOVE = 180;

// Model alignment (if areas appear rotated, set 90/180/270)
const ANCHOR_OFFSET_DEG = 0;

// Area ring radii (centers)
const A_CENTER_RADIUS = 22;
const B_CENTER_RADIUS = 28;

// Area circle sizes
const A_RADIUS_MAIN = 26;    // A3/A4/A5
const A_RADIUS_BOTTOM = 25;  // A1/A2
const A_BELOW_BONUS = 14;    // extra radius for A1/A2 if player is below

const B_RADIUS = 90;

// Shockwave spawn: near player but clamped inside chosen area
const SHOCK_SAFETY_MARGIN = 0.7;

// Repetition limiter: allow TWO in a row; force switch on the third
const MAX_SAME_TENTACLE_STREAK = 2;

// ---------------------- STATE ----------------------
const nextOkTick = new Map();        // stormId -> tick (area system cooldown)
const disableHandle = new Map();     // stormId -> timeout handle
const repeatState = new Map();       // stormId -> { lastValue, streak }

const underNextOkTick = new Map();   // stormId -> tick (underbody slam cooldown)
const witherTentacleOkTick = new Map(); // stormId -> tick (commanded wither tentacle cooldown)

// ---------------------- HELPERS ----------------------
function distSqXZ(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

function passesVerticalGate(pY, sY) {
  const dy = pY - sY;
  if (dy < -MAX_BELOW) return false;
  if (dy > MAX_ABOVE) return false;
  return true;
}

function degToRad(d) { return d * (Math.PI / 180); }

// Get yaw in radians (rotation.y preferred)
function getYawRad(storm) {
  try {
    const rot = storm.getRotation?.();
    if (rot && typeof rot.y === "number") return degToRad(rot.y);
  } catch {}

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

// Local angle (0=forward, 90=right) -> world direction (xz)
function dirFromLocalAngle(yawRad, localDeg) {
  const { fx, fz, rx, rz } = getForwardRightXZ(yawRad);
  const a = degToRad((localDeg + ANCHOR_OFFSET_DEG) % 360);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: fx * c + rx * s, z: fz * c + rz * s };
}

// Circle area definition -> world-space center
function makeAreaWorld(stormLoc, yawRad, localDeg, centerRadius, areaRadius, value, eventName) {
  const d = dirFromLocalAngle(yawRad, localDeg);
  return {
    value,
    event: eventName,
    center: {
      x: stormLoc.x + d.x * centerRadius,
      y: stormLoc.y,
      z: stormLoc.z + d.z * centerRadius
    },
    r: areaRadius,
    r2: areaRadius * areaRadius
  };
}

// Property set with fallback to events (safe)
function setTentacleValue(storm, value, fallbackEvent) {
  try { storm.setProperty(PROP_TENTACLE, value); return true; } catch {}

  if (fallbackEvent) {
    try { storm.triggerEvent(fallbackEvent); return true; } catch {}
    try { storm.runCommand(`event entity @s ${fallbackEvent}`); return true; } catch {}
  }
  return false;
}

// Always reset to 0 after DISABLE_TICKS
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
    try { disableHandle.delete(id); } catch {}
  }, DISABLE_TICKS);

  disableHandle.set(id, handle);
}

// Pick a point near the player but clamped inside the area circle
function pickShockwavePosNearPlayer(playerLoc, areaCenter, areaRadius) {
  const dx = playerLoc.x - areaCenter.x;
  const dz = playerLoc.z - areaCenter.z;
  const d = Math.hypot(dx, dz);

  const maxAllowedR = Math.max(0.5, areaRadius - SHOCK_SAFETY_MARGIN);

  let ux = 1, uz = 0, distToPlayer = d;
  if (d > 0.0001) {
    ux = dx / d;
    uz = dz / d;
  } else {
    const a = Math.random() * Math.PI * 2;
    ux = Math.cos(a);
    uz = Math.sin(a);
    distToPlayer = 0;
  }

  const MOVE_CLOSER_BY = 2.5;
  let desiredR = Math.min(maxAllowedR, Math.max(0.5, distToPlayer - MOVE_CLOSER_BY));
  if (desiredR < 0.75) desiredR = Math.min(0.75, maxAllowedR);

  return {
    x: areaCenter.x + ux * desiredR,
    y: playerLoc.y, // IMPORTANT: keep it at the player's level (prevents "above the wither")
    z: areaCenter.z + uz * desiredR
  };
}

function isStormSkin1(storm) {
  try {
    if (!storm || !storm.isValid?.()) return false;
    if (storm.typeId !== "minecraft:ender_dragon") return false;
    const skin = storm.getComponent("minecraft:skin_id")?.value ?? 0;
    return skin === 1;
  } catch { return false; }
}

function getVariant(storm) {
  try { return storm.getComponent("minecraft:variant")?.value ?? 0; } catch { return 0; }
}

function getMarkVariant(wither) {
  try { return wither.getComponent("minecraft:mark_variant")?.value ?? 0; } catch { return 0; }
}

// Spawn attack tentacle with "small" event
function spawnSmallTentacle(dimension, location) {
  try {
    const tentacle = dimension.spawnEntity(ATTACK_TENTACLE_ID, location);
    if (tentacle && tentacle.isValid?.()) {
      tentacle.triggerEvent("small");
    }
  } catch {}
}

// ---------------------- AREA SETUPS (Dragon skin 1) ----------------------
const A_DEFS = [
  { deg: 45,  cR: A_CENTER_RADIUS, r: A_RADIUS_MAIN,   value: 5, event: "decayed:tentacle_attack_a5" },
  { deg: 315, cR: A_CENTER_RADIUS, r: A_RADIUS_MAIN,   value: 3, event: "decayed:tentacle_attack_a3" },
  { deg: 270, cR: A_CENTER_RADIUS, r: A_RADIUS_MAIN,   value: 4, event: "decayed:tentacle_attack_a4" },
  { deg: 135, cR: A_CENTER_RADIUS, r: A_RADIUS_BOTTOM, value: 1, event: "decayed:tentacle_attack_a1" },
  { deg: 225, cR: A_CENTER_RADIUS, r: A_RADIUS_BOTTOM, value: 2, event: "decayed:tentacle_attack_a2" },
];

const B_DEFS = [
  { deg: 135, cR: B_CENTER_RADIUS, r: B_RADIUS, value: 6, event: "decayed:tentacle_attack_b1" },
  { deg: 225, cR: B_CENTER_RADIUS, r: B_RADIUS, value: 7, event: "decayed:tentacle_attack_b2" },
];

// ---------------------- UNDERBODY SLAM (FIXED BELOW) ----------------------
function tryUnderbodySlam(storm, tick, sourceForExplosion) {
  const id = storm.id;
  const okAt = underNextOkTick.get(id) ?? 0;
  if (tick < okAt) return;

  const players = cache.players ?? [];
  if (!players.length) return;

  const sLoc = storm.location;

  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (!p || !p.isValid?.()) continue;
    if (p.dimension?.id !== storm.dimension?.id) continue;

    const pLoc = p.location;

    // Must be "under" in XZ
    const dx = Math.abs(pLoc.x - sLoc.x);
    const dz = Math.abs(pLoc.z - sLoc.z);
    if (dx > UNDER_XZ || dz > UNDER_XZ) continue;

    // Must be BELOW the entity pivot (this is the actual fix vs dy>5)
    const dy = pLoc.y - sLoc.y; // negative if player is below
    if (dy > -UNDER_MIN_BELOW) continue;
    if (dy < -UNDER_MAX_BELOW) continue;

    // Spawn at PLAYER LEVEL (prevents "above the wither" issue)
    const spawnPos = { x: pLoc.x, y: pLoc.y, z: pLoc.z };

    try {
      storm.dimension.spawnEntity(ATTACK_TENTACLE_ID, spawnPos);
    } catch {}

    try {
      storm.dimension.createExplosion(spawnPos, 2, { breaksBlocks: false, source: sourceForExplosion ?? storm });
    } catch {}

    underNextOkTick.set(id, tick + UNDER_COOLDOWN);
    return; // one slam max per check
  }
}

// ---------------------- MAIN LOOP ----------------------
system.runInterval(() => {
  const tick = system.currentTick;

  const dragons = cache.dragons ?? [];
  const commandedWithers = cache.commandedWithers ?? [];
  const players = cache.players ?? [];
  if ((!dragons.length && !commandedWithers.length) || !players.length) return;

  // 1) UNDERBODY SLAM (below the entity) — Storm dragon + commanded wither
  for (const storm of dragons) {
    if (!storm || !storm.isValid?.()) continue;
    if (!isStormSkin1(storm)) continue;
    tryUnderbodySlam(storm, tick, storm);
  }

  for (const w of commandedWithers) {
    if (!w || !w.isValid?.()) continue;
    const mark = getMarkVariant(w);
    if (mark <= 20) continue; // only “late” phases
    tryUnderbodySlam(w, tick, w);
  }

  // 2) COMMANDED WITHER TENTACLE ATTACKS (small event)
  for (const w of commandedWithers) {
    if (!w || !w.isValid?.()) continue;
    const mark = getMarkVariant(w);
    if (mark < 28) continue; // only mark_variant 28+

    const id = w.id;
    const okAt = witherTentacleOkTick.get(id) ?? 0;
    if (tick < okAt) continue;

    const wLoc = w.location;

    // --- AI INTEGRATION ---
    const aiAction = w.getDynamicProperty("q_last_action") ?? 0;
    let maxDist = 10; 
    let cooldown = 20 * 15;
    let explPower = 2;

    if (aiAction === 0) { // Aggressive: Rapid Fire
        maxDist = 15;
        cooldown = 20 * 5;
        explPower = 2;
    } else if (aiAction === 2) { // Siege: Point Defense
        maxDist = 5;
        cooldown = 20 * 15;
        explPower = 3;
    } else if (aiAction === 1) { // Defensive: Nuke
        maxDist = 10;
        cooldown = 20 * 10;
        explPower = 4;
    }
    
    const maxDistSq = maxDist * maxDist;

    const players = cache.players ?? [];
    if (!players.length) continue;

    let bestPlayer = null;
    let bestDistSq = 1e30;

    for (const p of players) {
      if (!p || !p.isValid?.()) continue;
      if (p.dimension?.id !== w.dimension?.id) continue;

      const pLoc = p.location;
      const dy = pLoc.y - wLoc.y;
      if (dy < -MAX_BELOW || dy > MAX_ABOVE) continue;

      const distSq = distSqXZ(pLoc, wLoc);
      if (distSq > maxDistSq) continue; 
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestPlayer = p;
      }
    }

    if (!bestPlayer) continue;

    const plLoc = bestPlayer.location;
    spawnSmallTentacle(w.dimension, plLoc);

    try {
      w.dimension.createExplosion(plLoc, explPower, { breaksBlocks: true, source: w });
    } catch {}

    witherTentacleOkTick.set(id, tick + cooldown); 
  }

  // 3) DRAGON AREA TENTACLES (A/B mode) + shockwave spawn
  for (let i = 0; i < dragons.length; i++) {
    const storm = dragons[i];
    if (!isStormSkin1(storm)) continue;

    const variant = getVariant(storm);

    let defs = null;
    let isBMode = false;

    if (variant >= 1 && variant <= 5) {
      defs = A_DEFS;
      isBMode = false;
    } else if (variant >= 7 && variant <= 12) {
      defs = B_DEFS;
      isBMode = true;
    } else {
      continue;
    }

    const id = storm.id;

    // AI intent
    const aiAction = storm.getDynamicProperty("q_last_action") ?? 0;
    const siegeSelfDefense = (aiAction === 2);

    const sLoc = storm.location;
    const yaw = getYawRad(storm);

    // Precompute areas
    const areas = new Array(defs.length);
    for (let k = 0; k < defs.length; k++) {
      const d = defs[k];
      areas[k] = makeAreaWorld(sLoc, yaw, d.deg, d.cR, d.r, d.value, d.event);
    }

    // Find best player & best area
    let bestPlayer = null;
    let bestAreaIdx = -1;
    let bestScore = 1e30;

    // Also track "best different from last tentacle" to enforce switching
    const rep = repeatState.get(id) ?? { lastValue: -1, streak: 0 };
    let bestAltIdx = -1;
    let bestAltScore = 1e30;

    for (let p = 0; p < players.length; p++) {
      const pl = players[p];
      if (!pl || !pl.isValid?.()) continue;
      if (pl.dimension?.id !== storm.dimension?.id) continue;

      const pLoc = pl.location;
      if (!passesVerticalGate(pLoc.y, sLoc.y)) continue;

      const distSqToStorm = distSqXZ(pLoc, sLoc);
      if (siegeSelfDefense && distSqToStorm > 100) continue; // 10 blocks squared

      const dy = pLoc.y - sLoc.y;
      const isBelow = dy < -1;

      for (let a = 0; a < areas.length; a++) {
        const ar = areas[a];

        // Per-tentacle cooldown check: allow each tentacle value to cooldown independently
        const perMap = nextOkTick.get(id) ?? new Map();
        const tentOkAt = perMap.get(ar.value) ?? 0;
        if (tick < tentOkAt) continue;

        // If A-mode and player is below: expand A1/A2 radius
        let r2 = ar.r2;
        if (!isBMode && isBelow && (ar.value === 1 || ar.value === 2)) {
          const rr = ar.r + A_BELOW_BONUS;
          r2 = rr * rr;
        }

        const dx = pLoc.x - ar.center.x;
        const dz = pLoc.z - ar.center.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > r2) continue;

        // Score = inside distance + slight bias for being near storm
        let score = d2 + distSqToStorm * 0.15;

        // Strong bias: below => A1/A2 win
        if (!isBMode && isBelow && (ar.value === 1 || ar.value === 2)) {
          score *= 0.20;
        }

        // Best overall
        if (score < bestScore) {
          bestScore = score;
          bestPlayer = pl;
          bestAreaIdx = a;
        }

        // Best alternative (different tentacle)
        if (ar.value !== rep.lastValue && score < bestAltScore) {
          bestAltScore = score;
          bestAltIdx = a;
        }
      }
    }

    if (!bestPlayer || bestAreaIdx === -1) continue;

    // repetition limiter: allow two in a row, switch on third
    let chosenIdx = bestAreaIdx;
    let chosenValue = areas[chosenIdx].value;

    if (rep.lastValue === chosenValue && rep.streak >= MAX_SAME_TENTACLE_STREAK) {
      if (bestAltIdx !== -1) {
        chosenIdx = bestAltIdx;
        chosenValue = areas[chosenIdx].value;
      }
    }

    const area = areas[chosenIdx];
    const plLoc = bestPlayer.location;

    // Trigger tentacle property
    setTentacleValue(storm, area.value, area.event);

    // Spawn shockwave inside area near player (at player Y)
    try {
      const spawnPos = pickShockwavePosNearPlayer(plLoc, area.center, area.r);
      storm.dimension.spawnEntity(SHOCKWAVE_ID, spawnPos);

      // Explosion follow-up (AI-scaled)
      let explPower = 2;
      if (aiAction === 1) explPower = 4;
      if (aiAction === 2) explPower = 3;
      storm.dimension.createExplosion(spawnPos, explPower, { breaksBlocks: true, source: storm });
    } catch {}

    // Schedule disable -> 0 after 5s
    scheduleDisable(storm);

    // update repetition state
    if (rep.lastValue === chosenValue) rep.streak++;
    else { rep.lastValue = chosenValue; rep.streak = 1; }
    repeatState.set(id, rep);

    // cooldown (per-tentacle)
    let cooldown = COOLDOWN_B;
    if (!isBMode) {
      if (chosenValue === 1) cooldown = COOLDOWN_A1;
      else if (chosenValue === 2) cooldown = COOLDOWN_A12;
      else cooldown = COOLDOWN_A345;
    }
    // ensure per-storm map exists and set cooldown for this tentacle value
    let perMap = nextOkTick.get(id);
    if (!perMap || typeof perMap.get !== 'function') {
      perMap = new Map();
      nextOkTick.set(id, perMap);
    }
    perMap.set(chosenValue, tick + cooldown);
  }
}, CHECK_INTERVAL);

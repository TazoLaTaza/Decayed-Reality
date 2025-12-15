import { system } from "@minecraft/server";
import { cache } from "./cache.js";
import { StormAI } from "./stormAI.js";

// -------------------- TUNING --------------------
const PROP_TENTACLE = "decayed:tentacle_attack";
const SHOCKWAVE_ID = "decayed:shockwave";

// Storm size (given)
const STORM_WIDTH = 16;  // blocks wide
const STORM_HEIGHT = 38; // blocks tall (used only as reference)

// Timings
const DISABLE_TICKS = 20 * 4;     // 4 seconds (changed per request)
const A_COOLDOWN_TICKS = 20 * 6;  // 6 seconds (all A tentacles now equal)
const B_COOLDOWN_TICKS = 20 * 15; // 15 seconds for variants 7..12
const CHECK_INTERVAL = 6;         // ticks


const MAX_SAME_TENTACLE_STREAK = 1; // only 2 times in a row, then force switch

const MAX_BELOW = 110;
const MAX_ABOVE = 180;

// Model alignment (if A-zones appear rotated, set 90/180/270)
const ANCHOR_OFFSET_DEG = 0;

// Base radii for positioning “area centers” around the storm
const A_CENTER_RADIUS = 22;
const B_CENTER_RADIUS = 28;

// Area sizes (circle radius)
const A_RADIUS_MAIN = 26;    // A3/A4/A5
const A_RADIUS_BOTTOM = 25;  // A1/A2
const A_BELOW_BONUS = 14;    // extra radius for A1/A2 if player is below


const B_RADIUS = 90;

// Spawn shockwave near player but INSIDE the chosen area
const SHOCK_NEAR_PLAYER = 1.5;
const SHOCK_SAFETY_MARGIN = 0.7;

// ---------------------- STATE ----------------------
const nextOkTick = new Map();        // stormId -> tick
const disableHandle = new Map();     // stormId -> handle id from runTimeout
const repeatState = new Map();       // stormId -> { lastValue:number, streak:number }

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

// Get yaw in radians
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
    try { storm.runCommand(`event entity @s ${fallbackEvent}`); return true; } catch {}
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
    // clear stored handle once executed
    try { disableHandle.delete(id); } catch {}
  }, DISABLE_TICKS);

  disableHandle.set(id, handle);
}

// Pick a point near the player but clamped inside the area circle
function pickShockwavePosNearPlayer(playerLoc, areaCenter, areaRadius) {
  // Place shock on the radial line from areaCenter -> player, but closer to
  // the player (so it 'moves toward' them). Always keep the spawn inside
  // the allowed area (areaRadius - SHOCK_SAFETY_MARGIN).
  const dx = playerLoc.x - areaCenter.x;
  const dz = playerLoc.z - areaCenter.z;
  const d = Math.hypot(dx, dz);

  const maxAllowedR = Math.max(0.5, areaRadius - SHOCK_SAFETY_MARGIN);

  // If player is exactly at the center, pick a small random direction
  let ux = 1, uz = 0, distToPlayer = d || 0;
  if (d > 0.0001) {
    ux = dx / d;
    uz = dz / d;
    distToPlayer = d;
  } else {
    const a = Math.random() * Math.PI * 2;
    ux = Math.cos(a);
    uz = Math.sin(a);
    distToPlayer = 0;
  }

  // Move the spawn closer to the player by this offset (so it's not on the
  // player's feet but in front of them toward the storm center)
  const MOVE_CLOSER_BY = 2.5; // blocks closer to player

  // Desired distance from center along the radial line. If player is outside
  // the area, clamp to maxAllowedR; otherwise bring it closer by MOVE_CLOSER_BY
  let desiredR = Math.min(maxAllowedR, Math.max(0.5, distToPlayer - MOVE_CLOSER_BY));

  // If the computed desiredR is very small (player close to center), nudge out
  if (desiredR < 0.75) desiredR = Math.min(0.75, maxAllowedR);

  const x = areaCenter.x + ux * desiredR;
  const z = areaCenter.z + uz * desiredR;

  return { x, y: playerLoc.y, z };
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

// ---------------------- MAIN LOOP ----------------------
system.runInterval(() => {
  const tick = system.currentTick;

  const dragons = cache.dragons ?? [];
  const commandedWithers = cache.commandedWithers ?? [];
  const players = cache.players ?? [];
  if ((!dragons.length && !commandedWithers.length) || !players.length) return;

  // === CHECK FOR PLAYERS DIRECTLY ABOVE (OVERHEAD ATTACK) ===
  for (const player of players) {
    if (!player || !player.isValid?.()) continue;
    const pLoc = player.location;

    // Main storm
    for (const storm of dragons) {
      if (!storm || !storm.isValid?.()) continue;
      if (!isStormSkin1(storm)) continue;

      const sLoc = storm.location;
      const dx = Math.abs(pLoc.x - sLoc.x);
      const dz = Math.abs(pLoc.z - sLoc.z);
      const dy = pLoc.y - sLoc.y;

      // Player is above the storm (within 8 blocks horizontally, 5-180 blocks up)
      if (dx < 8 && dz < 8 && dy > 5 && dy < 180) {
        try {
          storm.dimension.spawnEntity("decayed:attack_tentacle", pLoc);
          storm.dimension.createExplosion(pLoc, 2, { breaksBlocks: false, source: storm });
        } catch {}
      }
    }

    // Commanded withers (mark_variant > 20)
    for (const wither of commandedWithers) {
      if (!wither || !wither.isValid?.()) continue;

      try {
        const mark = wither.getComponent("minecraft:mark_variant")?.value ?? 0;
        if (mark <= 20) continue;

        const sLoc = wither.location;
        const dx = Math.abs(pLoc.x - sLoc.x);
        const dz = Math.abs(pLoc.z - sLoc.z);
        const dy = pLoc.y - sLoc.y;

        if (dx < 8 && dz < 8 && dy > 5 && dy < 180) {
          try {
            wither.dimension.spawnEntity("decayed:attack_tentacle", pLoc);
            wither.dimension.createExplosion(pLoc, 2, { breaksBlocks: false, source: wither });
          } catch {}
        }
      } catch {}
    }
  }

  for (let i = 0; i < dragons.length; i++) {
    const storm = dragons[i];
    if (!isStormSkin1(storm)) continue;

    const variant = getVariant(storm);

    // Mode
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
    const okAt = nextOkTick.get(id) ?? 0;
    if (tick < okAt) continue;

    // --- AI INTEGRATION: Determine AI's current intent ---
    // 0=Aggressive, 1=Defensive, 2=Siege
    const aiAction = storm.getDynamicProperty("q_last_action") ?? 0;

    // Siege => only self-defense (very close)
    const siegeSelfDefense = (aiAction === 2);

    const sLoc = storm.location;
    const yaw = getYawRad(storm);

    // Build world areas for this storm
    const areas = new Array(defs.length);
    for (let k = 0; k < defs.length; k++) {
      const d = defs[k];
      areas[k] = makeAreaWorld(sLoc, yaw, d.deg, d.cR, d.r, d.value, d.event);
    }

    // Find best player INSIDE at least one area
    let bestGlobal = null; // { player, candidates:[{idx,score}], bestIdx, globalScore }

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

      const candidates = [];

      for (let a = 0; a < areas.length; a++) {
        const ar = areas[a];

        // If A-mode and player is below: expand A1/A2 detection radius a lot
        let r = ar.r;
        let r2 = ar.r2;

        if (!isBMode && isBelow && (ar.value === 1 || ar.value === 2)) {
          const rr = ar.r + A_BELOW_BONUS;
          r = rr;
          r2 = rr * rr;
        }

        const dx = pLoc.x - ar.center.x;
        const dz = pLoc.z - ar.center.z;
        const d2 = dx * dx + dz * dz;

        if (d2 <= r2) {
          let score = d2;

          // Strong bias: below => A1/A2 win most of the time
          if (!isBMode && isBelow && (ar.value === 1 || ar.value === 2)) {
            score *= 0.20;
          }

          candidates.push({ idx: a, score });
        }
      }

      if (!candidates.length) continue;

      // pick best inside-candidate for this player
      let bestIdx = candidates[0].idx;
      let bestScore = candidates[0].score;
      for (let c = 1; c < candidates.length; c++) {
        if (candidates[c].score < bestScore) {
          bestScore = candidates[c].score;
          bestIdx = candidates[c].idx;
        }
      }

      const globalScore = bestScore + distSqToStorm * 0.15;

      if (!bestGlobal || globalScore < bestGlobal.globalScore) {
        bestGlobal = { player: pl, candidates, bestIdx, globalScore };
      }
    }

    if (!bestGlobal) continue;

    // --- repetition limiter: only twice in a row per tentacle value ---
    const rep = repeatState.get(id) ?? { lastValue: -1, streak: 0 };

    let chosenIdx = bestGlobal.bestIdx;
    let chosenValue = areas[chosenIdx].value;

    if (rep.lastValue === chosenValue && rep.streak >= MAX_SAME_TENTACLE_STREAK) {
      // Force a switch: prefer other valid inside-zone candidates, else pick
      // the closest different area center, else pick a random different area.
      let altIdx = -1;
      let altScore = 1e30;

      // Try other inside-zone candidates first
      for (let c = 0; c < bestGlobal.candidates.length; c++) {
        const ci = bestGlobal.candidates[c].idx;
        const cv = areas[ci].value;
        if (cv === rep.lastValue) continue;

        const sc = bestGlobal.candidates[c].score;
        if (sc < altScore) {
          altScore = sc;
          altIdx = ci;
        }
      }

      // If none inside, pick closest different area center
      if (altIdx === -1) {
        const pLoc = bestGlobal.player.location;
        let bestD2 = 1e30;
        let bestAlt = -1;

        for (let a = 0; a < areas.length; a++) {
          const v = areas[a].value;
          if (v === rep.lastValue) continue;

          const d2 = distSqXZ(pLoc, areas[a].center);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestAlt = a;
          }
        }

        if (bestAlt !== -1) altIdx = bestAlt;
      }

      // As a final fallback, pick any other area at random
      if (altIdx === -1) {
        const choices = [];
        for (let a = 0; a < areas.length; a++) {
          if (areas[a].value === rep.lastValue) continue;
          choices.push(a);
        }
        if (choices.length) altIdx = choices[Math.floor(Math.random() * choices.length)];
      }

      if (altIdx !== -1) {
        chosenIdx = altIdx;
        chosenValue = areas[chosenIdx].value;
      }
    }

    const area = areas[chosenIdx];
    const plLoc = bestGlobal.player.location;

    // Trigger tentacle property (value)
    setTentacleValue(storm, area.value, area.event);

    // Spawn shockwave INSIDE the chosen area, near the player
    try {
      const spawnPos = pickShockwavePosNearPlayer(plLoc, area.center, area.r);
      const shock = storm.dimension.spawnEntity(SHOCKWAVE_ID, spawnPos);

      // --- EXPLOSIVE FOLLOW-UP ---
      let explPower = 2; // Aggressive default
      if (aiAction === 1) explPower = 4; // Defensive (Big Push)
      if (aiAction === 2) explPower = 3; // Siege (Standard)
      storm.dimension.createExplosion(spawnPos, explPower, { breaksBlocks: true, source: storm });

      // Facing the storm
      try {
        shock?.teleport?.(shock.location, { facingLocation: sLoc });
      } catch {}
    } catch {}

    // Disable after configured timeout (now 4 seconds)
    scheduleDisable(storm);

    // Update repetition state
    if (rep.lastValue === chosenValue) rep.streak++;
    else { rep.lastValue = chosenValue; rep.streak = 1; }
    repeatState.set(id, rep);

    // Cooldown rules:
    // - B mode: 15s always
    // - A mode: all A variants use same cooldown for equal frequency
    let cooldown = B_COOLDOWN_TICKS;
    if (!isBMode) {
      cooldown = A_COOLDOWN_TICKS;
    }

    nextOkTick.set(id, tick + cooldown);
  }
}, CHECK_INTERVAL);

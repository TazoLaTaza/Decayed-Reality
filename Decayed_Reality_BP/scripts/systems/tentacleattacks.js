import { system } from "@minecraft/server";
import { cache } from "./cache.js";
import { StormAI } from "./stormAI.js";

// -------------------- TUNING --------------------

// Players: very easy
const PLAYER_OUTER_RADIUS = 40;
const PLAYER_OUTER_R2 = PLAYER_OUTER_RADIUS * PLAYER_OUTER_RADIUS;

const PLAYER_INNER_RADIUS = 6;
const PLAYER_INNER_R2 = PLAYER_INNER_RADIUS * PLAYER_INNER_RADIUS;

const PLAYER_INNER_BELOW_RADIUS = 20;
const PLAYER_INNER_BELOW_R2 = PLAYER_INNER_BELOW_RADIUS * PLAYER_INNER_BELOW_RADIUS;

// Mobs: allowed, but NOT easy
const MOB_OUTER_RADIUS = 50;
const MOB_OUTER_R2 = MOB_OUTER_RADIUS * MOB_OUTER_RADIUS;

const MOB_INNER_RADIUS = 18;
const MOB_INNER_R2 = MOB_INNER_RADIUS * MOB_INNER_RADIUS;

// Vertical limits
const MAX_BELOW_HARD = 120;
const MAX_ABOVE = 200;

// Below-bias thresholds (players only)
const BELOW_BIAS_START = 4;
const BELOW_BIAS_STRONG = 10;

// Timing
const CHECK_INTERVAL = 8;        // ticks
const RESET_TICKS = 20 * 5;      // 5 seconds
const COOLDOWN_TICKS = RESET_TICKS + 8;  // must be > RESET_TICKS so disable always fires

// Model alignment tweak (0/90/180/270)
const ANCHOR_OFFSET_DEG = 0;

// Shockwave spawns at tentacle position around the storm
// Storm width ~28 => half ~14. Using 16 puts it just outside the body.
const TENTACLE_SHOCKWAVE_RADIUS = 16;

// Events
const DISABLE_EVENT = "decayed:tentacle_attack_disable";
const SHOCKWAVE_ID = "decayed:shockwave";
const TENTACLE_PROP = "decayed:tentacle_attack";

// Local anchors: 0° = dragon forward, 90° = dragon right, etc.
const A_ANCHORS = [
  { name: "A5", deg: 0,   event: "decayed:tentacle_attack_a5", value: 5, belowFav: false },
  { name: "A1", deg: 45,  event: "decayed:tentacle_attack_a1", value: 1, belowFav: true  },
  { name: "A2", deg: 135, event: "decayed:tentacle_attack_a2", value: 2, belowFav: true  },
  { name: "A4", deg: 180, event: "decayed:tentacle_attack_a4", value: 4, belowFav: false },
  { name: "A3", deg: 225, event: "decayed:tentacle_attack_a3", value: 3, belowFav: false },
];

// Variant 8–12 mapping: use only B1/B2 (values 6/7 in your events)
const B_ANCHORS = [
  { name: "B1", deg: 45,  event: "decayed:tentacle_attack_b1", value: 6, belowFav: true },
  { name: "B2", deg: 135, event: "decayed:tentacle_attack_b2", value: 7, belowFav: true },
];

// Per-storm cooldown + disable scheduling (FIXED)
const stormNextOkTick = new Map();      // stormId -> next allowed tick
const stormDisableHandle = new Map();   // stormId -> runTimeout handle
const stormLastMode = new Map();        // stormId -> last mode (A/B), helps cleanup on mode switches

// -------------------- MATH HELPERS --------------------

function abs(n) { return n < 0 ? -n : n; }

function degToRad(d) { return (d * Math.PI) / 180; }

function clamp(n, min, max) {
  return n < min ? min : (n > max ? max : n);
}

// wrap angle to [-PI, PI]
function wrapRad(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Squared distance in XZ only
function distXZ2(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

// -------------------- MODE DETECTION --------------------

function getTentacleMode(storm) {
  // Only on ender dragon skinId=1
  try {
    if (storm.typeId !== "minecraft:ender_dragon") return null;
    const skin = storm.getComponent("minecraft:skin_id")?.value ?? 0;
    if (skin !== 1) return null;

    const variant = storm.getComponent("minecraft:variant")?.value ?? -1;

    // Variants 1-5 => A anchors
    if (variant >= 1 && variant <= 5) return "A";

    // Variants 8-12 => B anchors
    if (variant >= 8 && variant <= 12) return "B";

    return null;
  } catch {
    return null;
  }
}

// -------------------- STORM "FACING" --------------------
// In Bedrock, yaw isn't always directly exposed. We'll approximate from rotation.y if present.
function getYawRadFromFacing(storm) {
  // Many entities expose getRotation() in newer APIs, but keep it defensive.
  try {
    const rot = storm.getRotation?.();
    if (rot && typeof rot.y === "number") {
      // rot.y is degrees
      return degToRad(rot.y);
    }
  } catch {}

  // Fallback: try property 'rotation' if it exists
  try {
    const r = storm.rotation;
    if (r && typeof r.y === "number") return degToRad(r.y);
  } catch {}

  // Last resort: 0
  return 0;
}

// Convert an anchor's local angle to world angle, given yaw
function anchorWorldAngleRad(anchorDeg, yawRad) {
  return yawRad + degToRad(anchorDeg + ANCHOR_OFFSET_DEG);
}

// World position of a tentacle ring point (XZ), with chosen Y
function tentacleWorldPos(stormLoc, yawRad, anchorDeg, y) {
  const a = anchorWorldAngleRad(anchorDeg, yawRad);
  return {
    x: stormLoc.x + Math.cos(a) * TENTACLE_SHOCKWAVE_RADIUS,
    y,
    z: stormLoc.z + Math.sin(a) * TENTACLE_SHOCKWAVE_RADIUS
  };
}

// -------------------- TARGET SELECTION --------------------

function validDy(dy) {
  if (dy < -MAX_BELOW_HARD) return false;
  if (dy > MAX_ABOVE) return false;
  return true;
}

function findBestPlayerTarget(storm) {
  const stormLoc = storm.location;
  let best = null;
  let bestScore = 1e30;

  const players = cache.players ?? [];

  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (!p || !p.isValid?.()) continue;

    const pLoc = p.location;
    const dy = pLoc.y - stormLoc.y;
    if (!validDy(dy)) continue;

    const r2 = distXZ2(pLoc, stormLoc);
    if (r2 > PLAYER_OUTER_R2) continue;

    // Cheesy "easy trigger" bonus if player is below (helps A1/A2)
    // Smaller score = better
    let score = r2;

    const below = -dy;
    if (below > BELOW_BIAS_START) {
      const t = clamp((below - BELOW_BIAS_START) / (BELOW_BIAS_STRONG - BELOW_BIAS_START), 0, 1);
      // reduce score up to ~35% when well below
      score *= (1 - 0.35 * t);
    }

    if (score < bestScore) {
      bestScore = score;
      best = { entity: p, dy, r2, isPlayer: true };
    }
  }

  return best;
}

function findBestMobTarget(storm) {
  const stormLoc = storm.location;
  let best = null;
  let bestScore = 1e30;

  // This should be cached in your cache.js if you want; keeping it light:
  const dim = storm.dimension;
  let mobs = [];
  try {
    mobs = dim.getEntities({ excludeTypes: ["minecraft:ender_dragon"], excludeFamilies: ["main_wither_storm"] });
  } catch {
    mobs = [];
  }

  for (let i = 0; i < mobs.length; i++) {
    const e = mobs[i];
    if (!e || !e.isValid?.()) continue;

    const eLoc = e.location;
    const dy = eLoc.y - stormLoc.y;
    if (!validDy(dy)) continue;

    const r2 = distXZ2(eLoc, stormLoc);
    if (r2 > MOB_OUTER_R2) continue;

    // mobs are "harder": no below bias, and prefer inner radius
    let score = r2;
    if (r2 < MOB_INNER_R2) score *= 0.75;

    if (score < bestScore) {
      bestScore = score;
      best = { entity: e, dy, r2, isPlayer: false };
    }
  }

  return best;
}

// -------------------- ANCHOR CHOICE --------------------

function chooseAnchor(anchors, dx, dz, yawRad, dy, isPlayer) {
  // target angle around storm in world space
  const targetAng = Math.atan2(dz, dx);

  // We want the anchor whose world angle is closest to the target angle
  let best = anchors[0];
  let bestAbs = 1e30;

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const worldAng = anchorWorldAngleRad(a.deg, yawRad);

    let d = abs(wrapRad(targetAng - worldAng));

    // If player is below, strongly prefer belowFav anchors (A1/A2 or B1/B2)
    if (isPlayer && dy < -BELOW_BIAS_START && a.belowFav) {
      d *= 0.55;
    }

    if (d < bestAbs) {
      bestAbs = d;
      best = a;
    }
  }

  return best;
}

// -------------------- PROPERTY SET + DISABLE --------------------

function setTentacleAttackValue(storm, value, fallbackEvent) {
  // Prefer direct property set (fast + reliable), fallback to events if needed.
  try {
    storm.setProperty(TENTACLE_PROP, value);
    return true;
  } catch {}

  if (fallbackEvent) {
    try { storm.triggerEvent(fallbackEvent); return true; } catch {}
    try { storm.runCommandAsync(`event entity @s ${fallbackEvent}`); return true; } catch {}
  }
  return false;
}

function scheduleDisable(storm) {
  const id = storm.id;

  // Keep exactly one pending disable per storm.
  const prev = stormDisableHandle.get(id);
  if (prev !== undefined) {
    try { system.clearRun(prev); } catch {}
  }

  const handle = system.runTimeout(() => {
    try {
      if (!storm || !storm.isValid?.()) return;

      // Hard disable: property -> 0 (event fallback for older content)
      setTentacleAttackValue(storm, 0, DISABLE_EVENT);
    } catch {}
  }, RESET_TICKS);

  stormDisableHandle.set(id, handle);
}

// -------------------- MAIN LOOP --------------------

system.runInterval(() => {
  const tick = system.currentTick;
  const dragons = cache.dragons;
  if (!dragons || dragons.length === 0) return;

  for (let i = 0; i < dragons.length; i++) {
    const storm = dragons[i];
    const id = storm.id;

    const mode = getTentacleMode(storm);
    const lastMode = stormLastMode.get(id);

    // If it left our tentacle modes, clean up so nothing gets stuck on the dragon.
    if (!mode) {
      if (lastMode) {
        stormLastMode.delete(id);
        stormNextOkTick.delete(id);

        const prev = stormDisableHandle.get(id);
        if (prev !== undefined) {
          try { system.clearRun(prev); } catch {}
          stormDisableHandle.delete(id);
        }

        // Force property back to 0.
        setTentacleAttackValue(storm, 0, DISABLE_EVENT);
      }
      continue;
    }

    // Mode switch (A <-> B): reset any old tentacle state immediately.
    if (lastMode !== mode) {
      stormLastMode.set(id, mode);

      const prev = stormDisableHandle.get(id);
      if (prev !== undefined) {
        try { system.clearRun(prev); } catch {}
        stormDisableHandle.delete(id);
      }

      setTentacleAttackValue(storm, 0, DISABLE_EVENT);
      stormNextOkTick.set(id, tick + 2);
      // fall through (can trigger again right away)
    } else if (!lastMode) {
      stormLastMode.set(id, mode);
    }

    const nextOk = stormNextOkTick.get(id) ?? 0;
    if (tick < nextOk) continue;

    // --- AI INTEGRATION ---
    // Check what the Brain wants to do
    // 0=Aggressive, 1=Defensive, 2=Siege
    const aiAction = storm.getDynamicProperty("q_last_action") ?? 0;

    let siegeSelfDefense = false;
    
    // If SIEGE mode, disable tentacles UNLESS player is very close (Self Defense)
    if (aiAction === 2) { 
        siegeSelfDefense = true;
    }

    // Prefer players; mobs only if no player target
    let target = findBestPlayerTarget(storm);
    
    // If Siege Mode, enforce strict close-range only (10 blocks = 100 sq)
    if (siegeSelfDefense) {
        if (target && target.r2 > 100) target = null; // Ignore far targets
    }
    
    if (!target && !siegeSelfDefense) target = findBestMobTarget(storm);
    if (!target) continue;

    const stormLoc = storm.location;
    const tLoc = target.entity.location;

    const dx = tLoc.x - stormLoc.x;
    const dz = tLoc.z - stormLoc.z;

    // Inner radius always triggers; outer radius triggers too (players are easy)
    if (target.isPlayer) {
      if (target.r2 > PLAYER_OUTER_R2) continue;

      // if player is below and close, make it even easier
      if (target.dy < 0 && target.r2 < PLAYER_INNER_BELOW_R2) {
        // ok
      } else if (target.r2 > PLAYER_OUTER_R2) continue;
    } else {
      if (target.r2 > MOB_OUTER_R2) continue;
    }

    const yawRad = getYawRadFromFacing(storm);
    const anchors = (mode === "B") ? B_ANCHORS : A_ANCHORS;

    const chosen = chooseAnchor(anchors, target.dx, target.dz, yawRad, target.dy, target.isPlayer);

    // Trigger the tentacle property (setProperty is the most reliable; event is fallback)
    setTentacleAttackValue(storm, chosen.value, chosen.event);

    // Spawn shockwave at the TENTACLE position (not the player)
    try {
      const yPlane = target.entity.location.y; // use target's Y so it hits their level
      const pos = tentacleWorldPos(stormLoc, yawRad, chosen.deg, yPlane);
      storm.dimension.spawnEntity(SHOCKWAVE_ID, pos);

      // --- EXPLOSIVE FOLLOW-UP ---
      let explPower = 2; // Default (Aggressive)
      if (aiAction === 1) explPower = 4; // Defensive (Big Push)
      if (aiAction === 2) explPower = 3; // Siege (Standard)

      storm.dimension.createExplosion(pos, explPower, { breaksBlocks: true, source: storm });

    } catch {}

    // Cooldown is intentionally > RESET_TICKS so the disable timer always fires
    stormNextOkTick.set(id, tick + COOLDOWN_TICKS);
    scheduleDisable(storm);
  }
}, CHECK_INTERVAL);

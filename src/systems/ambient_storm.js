import { system, world } from "@minecraft/server";
import { cache } from "../clusters/cache";
import { StormAI } from "./stormAI.js";

const CHECK_INTERVAL = 20; // ~1s

// ---- Distance thresholds (squared) ----
const D_0_100_SQ = 100 * 100;       // 10000
const D_0_150_SQ = 150 * 150;       // 22500
const D_0_200_SQ = 200 * 200;       // 40000
const D_0_300_SQ = 300 * 300;       // 90000
const D_0_500_SQ = 500 * 500;       // 250000
const D_0_700_SQ = 700 * 700;       // 490000
const D_0_1200_SQ = 1200 * 1200;    // 1440000

// ---- Durations in ticks (seconds * 20) ----
// 0–100
const T_CLOSING_AMBIENCE = 18 * 20;              // mob.wither_storm.closing_ambience_no3d
const T_VERY_CLOSE_WIND_DESTROYER = 39 * 20;     // ambience.close_wind_very_close_destroyer_no3d
const T_VERY_CLOSE_WIND_DEVOUR = 29 * 20;        // ambience.close_wind_very_close_devour_no3d

// 100–150
const T_CLOSE_AMBIENCE = 15 * 20;                // mob.wither_storm.close_ambience_no3d
const T_CLOSE_WIND_DESTROYER = 55 * 20;          // ambience.close_wind_close_destroyer_no3d
const T_CLOSE_WIND_DEVOUR = 55 * 20;             // ambience.close_wind_close_devour_no3d

// 150–200
const T_MID_WIND = 55 * 20;                      // ambience.mid_wind_no3d

// 200–300 / 200–500
const T_FAR_AMBIENCE = 13 * 20;                  // mob.wither_storm.far_ambience_no3d
const T_FAR_WIND = 65 * 20;                      // ambience.far_wind_no3d

// 300–700
const T_DEVOUR_THUNDER = 9 * 20;                 // ambience.devour_thunder_no3d
const T_STORM_WHISPERS = 49 * 20;                // ambience.storm_whispers_no3d

// bowels.ambient: triggered by random interval, no strict loop
// base interval 1–2 minutes (60–120s)
const BOWELS_BASE_MIN = 60 * 5;                 // 1200 ticks
const BOWELS_BASE_MAX = 120 * 5;                // 2400 ticks

// ---- Per-player sound timers ----
// Map<playerId, Map<soundKey, lastTick>>
const playerSoundTicks = new Map();

// bowels.ambient next scheduled tick per player
// Map<playerId, nextTick>
const bowelsNextTick = new Map();

// ---------------- Storm helpers ----------------

function getStormGroupFromDragon(dragon) {
  try {
    const skin = dragon.getComponent("minecraft:skin_id")?.value ?? 0;
    const variant = dragon.getComponent("minecraft:variant")?.value ?? 0;

    // skin_id = 1, variant 1–9
    if (skin === 1 && variant >= 1 && variant <= 9) return "classic";

    // skin_id = 1, variant 10–12
    if (skin === 1 && variant >= 10 && variant <= 12) return "huge";

    // skin_id = 3, variant 16–22
    if (skin === 3 && variant >= 16 && variant <= 22) return "devour";
  } catch {
    return null;
  }
  return null;
}

/**
 * Pre-filters the dragons list into valid main_wither_storm entries once,
 * avoiding redundant getComponent calls per player.
 * Returns an array of { dragon, group, location } objects.
 */
function preFilterStormDragons(dragons) {
  if (!dragons || dragons.length === 0) return [];

  const result = [];
  for (const d of dragons) {
    if (!d || !d.isValid) continue;

    let familyComp;
    try {
      familyComp = d.getComponent("minecraft:type_family");
    } catch {
      familyComp = null;
    }
    if (!familyComp || !familyComp.hasTypeFamily("main_wither_storm")) continue;

    result.push({ dragon: d, group: getStormGroupFromDragon(d), location: d.location });
  }
  return result;
}

/**
 * Returns the nearest main Wither Storm dragon to this player (horizontal distance only):
 *   - null if none
 *   - { dragon, distSq, group } where group is "classic" | "huge" | "devour" | null
 * Accepts a pre-filtered list from preFilterStormDragons.
 */
function getNearestStormDragon(player, stormDragons) {
  if (stormDragons.length === 0) return null;
  if (player.dimension.id !== "minecraft:overworld") return null;

  const pLoc = player.location;
  let best = null;

  for (const entry of stormDragons) {
    const dLoc = entry.location;
    const dx = pLoc.x - dLoc.x;
    const dz = pLoc.z - dLoc.z;
    const distSq = dx * dx + dz * dz;

    if (best === null || distSq < best.distSq) {
      best = { dragon: entry.dragon, distSq, group: entry.group };
    }
  }

  return best;
}

// ---------------- Sound timing helpers ----------------

/**
 * Returns true if a sound should be played now for this player+key, based on durationTicks.
 * First time it is called for this key, it plays immediately.
 */
function shouldPlaySound(playerId, key, nowTick, durationTicks) {
  let inner = playerSoundTicks.get(playerId);
  if (!inner) {
    inner = new Map();
    playerSoundTicks.set(playerId, inner);
  }

  if (!inner.has(key)) {
    inner.set(key, nowTick);
    return true;
  }

  const lastTick = inner.get(key);
  if (nowTick - lastTick >= durationTicks) {
    inner.set(key, nowTick);
    return true;
  }

  return false;
}

/**
 * Returns a random integer between min and max inclusive.
 */
function randInt(min, max) {
  const r = Math.random();
  return min + Math.floor(r * (max - min + 1));
}

// ---------------- Main ambience logic per player ----------------

function handleStormAmbienceForPlayer(player, tick, dragons) {
  if (!player || !player.isValid) return;
  if (player.dimension.id !== "minecraft:overworld") return;

  const id = player.id;
  const info = getNearestStormDragon(player, dragons);
  if (!info) return;

  const { dragon, distSq, group } = info;

  // --- AI INTEGRATION ---
  const aiAction = dragon.getDynamicProperty("q_last_action") ?? 0;
  let durationMultiplier = 1.0;
  
  if (aiAction === 0) durationMultiplier = 0.6; // Aggressive: Chaotic wind
  if (aiAction === 2) durationMultiplier = 0.8; // Siege: Intense

  // -------------- close / mid / far rings 0–700 --------------

  // 0–100 blocks
  if (distSq <= D_0_100_SQ) {
    // Always:
    if (shouldPlaySound(id, "closing_ambience", tick, T_CLOSING_AMBIENCE * durationMultiplier)) {
      try {
        player.runCommand("playsound mob.wither_storm.closing_ambience_no3d @s");
      } catch {}
    }

    // Extra close wind by mode
    if (group === "devour") {
      if (shouldPlaySound(id, "very_close_wind_devour", tick, T_VERY_CLOSE_WIND_DEVOUR * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.close_wind_very_close_devour_no3d @s");
        } catch {}
      }
    } else {
      // classic or huge (or unknown -> treat as destroyer)
      if (shouldPlaySound(id, "very_close_wind_destroyer", tick, T_VERY_CLOSE_WIND_DESTROYER * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.close_wind_very_close_destroyer_no3d @s");
        } catch {}
      }
    }
  }

  // 100–150 blocks
  if (distSq > D_0_100_SQ && distSq <= D_0_150_SQ) {
    if (shouldPlaySound(id, "close_ambience", tick, T_CLOSE_AMBIENCE * durationMultiplier)) {
      try {
        player.runCommand("playsound mob.wither_storm.close_ambience_no3d @s");
      } catch {}
    }

    if (group === "devour") {
      if (shouldPlaySound(id, "close_wind_devour", tick, T_CLOSE_WIND_DEVOUR * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.close_wind_close_devour_no3d @s");
        } catch {}
      }
    } else {
      // classic or huge
      if (shouldPlaySound(id, "close_wind_destroyer", tick, T_CLOSE_WIND_DESTROYER * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.close_wind_close_destroyer_no3d @s");
        } catch {}
      }
    }
  }

  // 150–200 blocks
  if (distSq > D_0_150_SQ && distSq <= D_0_200_SQ) {
    if (shouldPlaySound(id, "mid_wind", tick, T_MID_WIND * durationMultiplier)) {
      try {
        player.runCommand("playsound ambience.mid_wind_no3d @s");
      } catch {}
    }
  }

  // 200–300 blocks
  if (distSq > D_0_200_SQ && distSq <= D_0_300_SQ) {
    if (shouldPlaySound(id, "far_ambience", tick, T_FAR_AMBIENCE * durationMultiplier)) {
      try {
        player.runCommand("playsound mob.wither_storm.far_ambience_no3d @s");
      } catch {}
    }
  }

  // 200–500 blocks: far wind
  if (distSq > D_0_200_SQ && distSq <= D_0_500_SQ) {
    if (shouldPlaySound(id, "far_wind", tick, T_FAR_WIND * durationMultiplier)) {
      try {
        player.runCommand("playsound ambience.far_wind_no3d @s");
      } catch {}
    }
  }

  // 300–700 blocks: devour thunder + storm whispers (mode-specific)
  if (distSq > D_0_300_SQ && distSq <= D_0_700_SQ) {
    if (group === "devour") {
      if (shouldPlaySound(id, "devour_thunder", tick, T_DEVOUR_THUNDER * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.devour_thunder_no3d @s");
        } catch {}
      }
    }

    // storm_whispers for huge AND devour
    if (group === "huge" || group === "devour") {
      if (shouldPlaySound(id, "storm_whispers", tick, T_STORM_WHISPERS * durationMultiplier)) {
        try {
          player.runCommand("playsound ambience.storm_whispers_no3d @s");
        } catch {}
      }
    }
  }

  // -------------- bowels.ambient (300–1200) --------------

  if (distSq > D_0_300_SQ && distSq <= D_0_1200_SQ) {
    const next = bowelsNextTick.get(id) ?? 0;

    if (tick >= next) {
      // Distance-based frequency: if <=500 blocks, double frequency
      const closeToStorm = distSq <= D_0_500_SQ;

      const minInterval = closeToStorm ? Math.floor(BOWELS_BASE_MIN / 2) : BOWELS_BASE_MIN;
      const maxInterval = closeToStorm ? Math.floor(BOWELS_BASE_MAX / 2) : BOWELS_BASE_MAX;

      // Decide randomly whether to play at this moment or skip this window
      // We already have the "every 1-2 min" frequency baked into the interval,
      // so here we can do a simple 50% chance to add some extra randomness.
      if (Math.random() < 0.5) {
        try {
          player.runCommand("playsound bowels.ambient @s");
        } catch {}
      }

      const interval = randInt(minInterval, maxInterval);
      bowelsNextTick.set(id, tick + interval);
    }
  } else {
    // Player is outside 300–1200 for bowels: we do not reset the timer,
    // but they will only get the sound if they are inside range when the time comes.
  }
}

// ---------------- Main loop ----------------

system.runInterval(() => {
  const players = cache.players || [];
  const dragons = cache.dragons || [];
  const tick = system.currentTick;

  if (!players.length) {
    playerSoundTicks.clear();
    bowelsNextTick.clear();
    return;
  }

  // Pre-filter valid storm dragons once instead of per-player
  const stormDragons = preFilterStormDragons(dragons);

  const alive = new Set();
  for (const player of players) {
    if (!player?.isValid) continue;
    alive.add(player.id);
    handleStormAmbienceForPlayer(player, tick, stormDragons);
  }
  for (const id of playerSoundTicks.keys()) if (!alive.has(id)) playerSoundTicks.delete(id);
  for (const id of bowelsNextTick.keys()) if (!alive.has(id)) bowelsNextTick.delete(id);
}, CHECK_INTERVAL);

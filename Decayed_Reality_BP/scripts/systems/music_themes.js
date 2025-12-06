import { system, world } from "@minecraft/server";
import { cache } from "./cache";

// ---------------------- CONSTANTS ----------------------

// Commanded Wither ellipse (X/Z radii)
const CMD_ELLIPSE_A = 140;
const CMD_ELLIPSE_B = 80;

// Wither Storm music (ender dragon) — ellipse radii
const STORM_NEAR_A = 170;
const STORM_NEAR_B = 110;

const STORM_FAR_A = 300;
const STORM_FAR_B = 180;

// Critical health storm ellipse
const CRITICAL_A = 230;
const CRITICAL_B = 150;

// Far tension ellipse annulus (very far from any storm)
const TENSION_MIN_A = 1200;
const TENSION_MIN_B = 900;

const TENSION_MAX_A = 8600;
const TENSION_MAX_B = 7800;

const CHECK_INTERVAL = 20;              // ticks (~1s)
const REQUEUE_INTERVAL_TICKS = 600;     // 30s for loops (storm/commanded)
const FAR_TENSION_INTERVAL_TICKS = 4600; // 3 minutes

// ---------------------- STATE ----------------------

// Commanded music state
const commandedActivePlayers = new Set();       // player.id
const commandedLastQueueTick = new Map();       // player.id -> tick

// Wither Storm music state (near/far/critical)
// mode examples: "classic_near", "classic_far", "huge_near", "devour_far", "critical"
const stormMusicMode = new Map();               // player.id -> mode string
const stormLastQueueTick = new Map();           // player.id -> tick

// Far tension music (random ambient)
const farLastRollTick = new Map();              // player.id -> tick

// ---------------------- SMALL HELPERS ----------------------

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Ellipse check in X/Z plane.
 * a, b are ellipse radii along X and Z.
 */
function isInsideEllipseXZ(pLoc, cLoc, a, b) {
  const dx = pLoc.x - cLoc.x;
  const dz = pLoc.z - cLoc.z;
  const val = (dx * dx) / (a * a) + (dz * dz) / (b * b);
  return val <= 1;
}

/**
 * Returns the ellipse "value" for convenience:
 * (dx/a)^2 + (dz/b)^2 (<=1 means inside).
 */
function ellipseValueXZ(pLoc, cLoc, a, b) {
  const dx = pLoc.x - cLoc.x;
  const dz = pLoc.z - cLoc.z;
  return (dx * dx) / (a * a) + (dz * dz) / (b * b);
}

// ---------------------- COMMANDed WITHER HELPERS ----------------------

function isPlayerNearCommandedWither(player, withers) {
  if (!withers || withers.length === 0) return false;
  if (player.dimension.id !== "minecraft:overworld") return false;

  const pLoc = player.location;

  for (const w of withers) {
    if (!w || !w.isValid?.()) continue;
    const wLoc = w.location;

    if (isInsideEllipseXZ(pLoc, wLoc, CMD_ELLIPSE_A, CMD_ELLIPSE_B)) {
      return true;
    }
  }
  return false;
}

function handleCommandedMusic(player, id, withers, tick, hasStormMusic) {
  // If storm music (near/far/critical) is active for this player, commanded music is suppressed
  if (hasStormMusic) {
    if (commandedActivePlayers.has(id)) {
      commandedActivePlayers.delete(id);
      commandedLastQueueTick.delete(id);
      try {
        player.runCommandAsync("music stop 5");
      } catch {}
    }
    return;
  }

  if (!withers || withers.length === 0) {
    if (commandedActivePlayers.has(id)) {
      commandedActivePlayers.delete(id);
      commandedLastQueueTick.delete(id);
      try {
        player.runCommandAsync("music stop 5");
      } catch {}
    }
    return;
  }

  const inRange = isPlayerNearCommandedWither(player, withers);

  if (inRange) {
    if (!commandedActivePlayers.has(id)) {
      // Just entered range -> start commanded loop
      commandedActivePlayers.add(id);
      commandedLastQueueTick.set(id, tick);
      try {
        player.runCommandAsync(
          "music queue music.commanded_loop_theme 1 0"
        );
      } catch {}
    } else {
      // Already active -> re-queue every 30 seconds
      const last = commandedLastQueueTick.get(id) ?? 0;
      if (tick - last >= REQUEUE_INTERVAL_TICKS) {
        commandedLastQueueTick.set(id, tick);
        try {
          player.runCommandAsync(
            "music queue music.commanded_loop_theme 1 0"
          );
        } catch {}
      }
    }
  } else {
    // Left commanded wither radius
    if (commandedActivePlayers.has(id)) {
      commandedActivePlayers.delete(id);
      commandedLastQueueTick.delete(id);
      try {
        player.runCommandAsync("music stop 5");
      } catch {}
    }
  }
}

// ---------------------- WITHER STORM HELPERS ----------------------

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


function getNearestStormDragon(player, dragons) {
  if (!dragons || dragons.length === 0) return null;
  if (player.dimension.id !== "minecraft:overworld") return null;

  const pLoc = player.location;
  let best = null;

  for (const d of dragons) {
    if (!d || !d.isValid?.()) continue;

    let familyComp;
    try {
      familyComp = d.getComponent("minecraft:type_family");
    } catch {
      familyComp = null;
    }
    if (!familyComp || !familyComp.hasTypeFamily("main_wither_storm")) continue;

    const dLoc = d.location;
    const dx = pLoc.x - dLoc.x;
    const dz = pLoc.z - dLoc.z;
    const distXZSq = dx * dx + dz * dz;

    const group = getStormGroupFromDragon(d);

    if (best === null || distXZSq < best.distXZSq) {
      best = { dragon: d, distXZSq, group };
    }
  }

  return best;
}

function getStormMusicCommand(mode) {
  switch (mode) {
    // skin_id = 1, variant 1–9
    case "classic_near":
      return "music queue music.wither_storm_theme 1 2";
    case "classic_far":
      return "music queue music.far_wither_storm_theme 1 3";

    // skin_id = 1, variant 10–12
    case "huge_near":
      return "music queue music.huge_wither_storm_theme 1 2";
    case "huge_far":
      return "music queue music.far_huge_wither_storm_theme 1 3";

    // skin_id = 3, variant 16–22
    case "devour_near":
      return "music queue music.devour_wither_storm_theme 1 3";
    case "devour_far":
      return "music queue music.far_devour_wither_storm_theme 1 3";

    // Critical mode (any group)
    case "critical":
      return "music queue music.critical_storm_theme 1 3";

    default:
      return null;
  }
}


function handleStormMusic(player, id, dragons, tick) {
  const info = getNearestStormDragon(player, dragons);
  const previousMode = stormMusicMode.get(id) ?? "none";

  if (!info) {
    // No storm at all for this player
    if (previousMode !== "none") {
      stormMusicMode.delete(id);
      stormLastQueueTick.delete(id);
      try {
        player.runCommandAsync("music stop 3");
      } catch {}
    }
    return { hasStormMusic: false, stormGroup: null };
  }

  const { dragon, distXZSq, group } = info;
  const pLoc = player.location;
  const dLoc = dragon.location;

  // Check for critical health override
  let isCritical = false;
  try {
    if (dragon.hasTag("critical_health")) {
      isCritical = true;
    }
  } catch {}

  // Critical storm: ignore near/far music, use critical ellipse.
  if (isCritical) {
    if (isInsideEllipseXZ(pLoc, dLoc, CRITICAL_A, CRITICAL_B)) {
      const mode = "critical";
      const cmd = getStormMusicCommand(mode);
      if (!cmd) {
        if (previousMode !== "none") {
          stormMusicMode.delete(id);
          stormLastQueueTick.delete(id);
          try {
            player.runCommandAsync("music stop 3");
          } catch {}
        }
        return { hasStormMusic: false, stormGroup: group ?? null };
      }

      if (previousMode !== mode) {
        // Switch to critical mode
        stormMusicMode.set(id, mode);
        stormLastQueueTick.set(id, tick);
        try {
          player.runCommandAsync("music stop 1");
        } catch {}
        try {
          player.runCommandAsync(cmd);
        } catch {}
      } else {
        // Stay in critical mode, requeue every 30 seconds
        const last = stormLastQueueTick.get(id) ?? 0;
        if (tick - last >= REQUEUE_INTERVAL_TICKS) {
          stormLastQueueTick.set(id, tick);
          try {
            player.runCommandAsync(cmd);
          } catch {}
        }
      }

      return { hasStormMusic: true, stormGroup: group ?? null };
    } else {
      // Player is too far from critical ellipse to hear critical theme
      if (previousMode !== "none") {
        stormMusicMode.delete(id);
        stormLastQueueTick.delete(id);
        try {
          player.runCommandAsync("music stop 3");
        } catch {}
      }
      return { hasStormMusic: false, stormGroup: group ?? null };
    }
  }

  // Non-critical storm: apply near/far ellipse modes
  const nearVal = ellipseValueXZ(pLoc, dLoc, STORM_NEAR_A, STORM_NEAR_B);
  const farVal = ellipseValueXZ(pLoc, dLoc, STORM_FAR_A, STORM_FAR_B);

  if (farVal > 1) {
    // Out of range for storm music
    if (previousMode !== "none") {
      stormMusicMode.delete(id);
      stormLastQueueTick.delete(id);
      try {
        player.runCommandAsync("music stop 3");
      } catch {}
    }
    return { hasStormMusic: false, stormGroup: group ?? null };
  }

  const isNear = nearVal <= 1;
  const band = isNear ? "near" : "far";

  let mode;
  switch (group) {
    case "classic":
      mode = band === "near" ? "classic_near" : "classic_far";
      break;
    case "huge":
      mode = band === "near" ? "huge_near" : "huge_far";
      break;
    case "devour":
      mode = band === "near" ? "devour_near" : "devour_far";
      break;
    default:
      if (previousMode !== "none") {
        stormMusicMode.delete(id);
        stormLastQueueTick.delete(id);
        try {
          player.runCommandAsync("music stop 3");
        } catch {}
      }
      return { hasStormMusic: false, stormGroup: null };
  }

  const cmd = getStormMusicCommand(mode);
  if (!cmd) {
    if (previousMode !== "none") {
      stormMusicMode.delete(id);
      stormLastQueueTick.delete(id);
      try {
        player.runCommandAsync("music stop 3");
      } catch {}
    }
    return { hasStormMusic: false, stormGroup: group ?? null };
  }

  if (previousMode !== mode) {
    // Band or storm type changed -> stop current track and start the new one
    stormMusicMode.set(id, mode);
    stormLastQueueTick.set(id, tick);
    try {
      player.runCommandAsync("music stop 1");
    } catch {}
    try {
      player.runCommandAsync(cmd);
    } catch {}
  } else {
    // Same mode as before -> just requeue every 30 seconds to keep looping
    const last = stormLastQueueTick.get(id) ?? 0;
    if (tick - last >= REQUEUE_INTERVAL_TICKS) {
      stormLastQueueTick.set(id, tick);
      try {
        player.runCommandAsync(cmd);
      } catch {}
    }
  }

  return { hasStormMusic: true, stormGroup: group ?? null };
}

// ---------------------- FAR TENSION HELPERS ----------------------

function getTensionInfo(player, dragons, withers) {
  if (player.dimension.id !== "minecraft:overworld") {
    return { inRing: false, stormGroup: null };
  }

  const pLoc = player.location;
  let inRing = false;
  let chosenGroup = null;
  let bestDragonDistSq = Infinity;

  // Check commanded withers for annulus only (no group)
  if (withers && withers.length > 0) {
    for (const w of withers) {
      if (!w || !w.isValid?.()) continue;
      const wLoc = w.location;

      const valMin = ellipseValueXZ(pLoc, wLoc, TENSION_MIN_A, TENSION_MIN_B);
      const valMax = ellipseValueXZ(pLoc, wLoc, TENSION_MAX_A, TENSION_MAX_B);

      if (valMax <= 1 && valMin >= 1) {
        inRing = true;
      }
    }
  }

  // Check main Wither Storm dragons for annulus + nearest group
  if (dragons && dragons.length > 0) {
    for (const d of dragons) {
      if (!d || !d.isValid?.()) continue;

      let familyComp;
      try {
        familyComp = d.getComponent("minecraft:type_family");
      } catch {
        familyComp = null;
      }
      if (!familyComp || !familyComp.hasTypeFamily("main_wither_storm")) continue;

      const dLoc = d.location;

      const valMin = ellipseValueXZ(pLoc, dLoc, TENSION_MIN_A, TENSION_MIN_B);
      const valMax = ellipseValueXZ(pLoc, dLoc, TENSION_MAX_A, TENSION_MAX_B);

      if (valMax <= 1 && valMin >= 1) {
        inRing = true;
      }

      // Track nearest dragon (by horizontal distance) to determine group
      const dx = pLoc.x - dLoc.x;
      const dz = pLoc.z - dLoc.z;
      const distXZSq = dx * dx + dz * dz;

      if (distXZSq < bestDragonDistSq) {
        bestDragonDistSq = distXZSq;
        chosenGroup = getStormGroupFromDragon(d);
      }
    }
  }

  return { inRing, stormGroup: chosenGroup ?? null };
}


function handleFarTensionMusic(player, id, tensionInfo, tick, hasAnyMainMusic) {
  if (hasAnyMainMusic) {
    // Main music active (storm or commanded) -> no far tension
    return;
  }

  if (!tensionInfo.inRing) {
    return;
  }

  const lastRoll = farLastRollTick.get(id) ?? 0;
  if (tick - lastRoll < FAR_TENSION_INTERVAL_TICKS) {
    return;
  }
  farLastRollTick.set(id, tick);

  // Base chance that any tension music will play at this roll
  const baseTriggerChance = 0.4; // 40% chance
  if (Math.random() >= baseTriggerChance) {
    return; // no music this time
  }

  const stormGroup = tensionInfo.stormGroup;
  const options = [];

  function addTrack(cmd, weight) {
    if (weight <= 0) return;
    options.push({ cmd, weight });
  }

  // Base weights for tension tracks
  let wBlackhole = 3;
  let wCave = 3;
  let wNight = 3;
  let wTwisted = 3;

  // Mode-based boosts
  switch (stormGroup) {
    case "huge":
      wBlackhole *= 2; // stronger chance in huge mode
      break;
    case "devour":
      wCave *= 2; // stronger chance in devour mode
      break;
    case "classic":
      wNight *= 2; // stronger chance in classic mode
      break;
    default:
      // no storm group info -> no change
      break;
  }

  // Low priority record tracks (always small weight)
  const wLow = 1;

  addTrack("music queue music.tension_far_blackhole 1 5", wBlackhole);
  addTrack("music queue music.tension_far_cave 1 5", wCave);
  addTrack("music queue music.tension_far_night 1 5", wNight);
  addTrack("music queue music.tension_far_twisted_order 1 5", wTwisted);

  addTrack("music queue record.104_credits 1 5", wLow);
  addTrack("music queue record.order_of_the_stone 1 5", wLow);
  addTrack("music queue record.ocelot 1 5", wLow);
  addTrack("music queue record.command_block 1 5", wLow);

  const totalWeight = options.reduce((sum, o) => sum + o.weight, 0);
  if (totalWeight <= 0) return;

  let pick = Math.random() * totalWeight;
  let chosen = null;

  for (const o of options) {
    if (pick < o.weight) {
      chosen = o;
      break;
    }
    pick -= o.weight;
  }

  if (!chosen) return;

  try {
    player.runCommandAsync(chosen.cmd);
  } catch {}
}

// ---------------------- MAIN LOOP ----------------------

system.runInterval(() => {
  const players = world.getAllPlayers();
  const withers = cache.commandedWithers || [];
  const dragons = cache.dragons || [];
  const tick = system.currentTick;

  // No players at all -> reset state
  if (!players.length) {
    commandedActivePlayers.clear();
    commandedLastQueueTick.clear();
    stormMusicMode.clear();
    stormLastQueueTick.clear();
    farLastRollTick.clear();
    return;
  }

  for (const player of players) {
    if (!player || !player.isValid?.()) continue;
    const id = player.id;

    // Handle Wither Storm music first (highest priority, includes critical mode)
    const stormResult = handleStormMusic(player, id, dragons, tick);
    const stormHasMusic = stormResult.hasStormMusic;
    const stormGroup = stormResult.stormGroup; // classic/huge/devour/null

    // If player is not in overworld, just ensure commanded + far tension are silent
    if (player.dimension.id !== "minecraft:overworld") {
      if (commandedActivePlayers.has(id)) {
        commandedActivePlayers.delete(id);
        commandedLastQueueTick.delete(id);
        try {
          player.runCommandAsync("music stop 5");
        } catch {}
      }
      continue;
    }

    // Then handle commanded wither music (suppressed if storm music is active)
    handleCommandedMusic(player, id, withers, tick, stormHasMusic);

    // Determine if this player has any "main" music active (storm or commanded)
    const hasAnyMainMusic = stormHasMusic || commandedActivePlayers.has(id);

    // Far tension music (only if no main music is playing)
    const tensionInfo = getTensionInfo(player, dragons, withers);
    handleFarTensionMusic(player, id, tensionInfo, tick, hasAnyMainMusic);
  }
}, CHECK_INTERVAL);

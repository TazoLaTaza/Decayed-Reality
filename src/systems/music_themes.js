import { system, world } from "@minecraft/server";
import { cache } from "../clusters/cache";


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

const CHECK_INTERVAL = 40;                // ticks (~1s)
const FAR_TENSION_INTERVAL_TICKS = 4600;  // 3 minutes

// ---------------------- VERTICAL GATE (ANTI-CAVE MUSIC) ----------------------
// If the player is too far below the storm/wither Y, we treat them as out of range
const MUSIC_MAX_BELOW = 80; // set to 30 if you want "30+ blocks below = silent"
const MUSIC_MAX_ABOVE = 120; // optional cap above (usually harmless)

// ---------------------- STATE ----------------------

const playerInitialized = new Set(), currentMode = new Map(), lastTensionRollTick = new Map();
const commandedIntroPlayed = new Set(), commandedIntroStartTick = new Map();

// Intro duration in ticks (adjust based on actual track length)
const COMMANDED_INTRO_DURATION_TICKS = 5300; // ~2.8 seconds

// ---------------------- SMALL HELPERS ----------------------

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function passesVerticalGate(pLoc, cLoc, maxBelow = MUSIC_MAX_BELOW, maxAbove = MUSIC_MAX_ABOVE) {
  const dy = pLoc.y - cLoc.y;
  if (dy < -maxBelow) return false;
  if (dy > maxAbove) return false;
  return true;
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

function isInsideAnnulusXZ(pLoc, cLoc, minA, minB, maxA, maxB) {
  const vMax = ellipseValueXZ(pLoc, cLoc, maxA, maxB);
  if (vMax > 1) return false;
  return ellipseValueXZ(pLoc, cLoc, minA, minB) >= 1;
}

function stopMusic(player, fadeSeconds = 1) {
  const fade = clamp(fadeSeconds, 0, 10);
  try {
    player.runCommand(`music stop ${fade}`);
  } catch {}
}

function playMusic(player, track, volume = 1, fadeSeconds = 0, repeatMode = "play_once") {
  const vol = clamp(volume, 0, 1);
  const fade = clamp(fadeSeconds, 0, 10);
  try {
    player.runCommand(`music play ${track} ${vol} ${fade} ${repeatMode}`);
  } catch {}
}

export function forceStormMusic(players, track, volume = 1, fadeSeconds = 0, repeatMode = "play_once") {
  let count = 0;
  for (const player of players) {
    if (!player?.isValid) continue;
    playMusic(player, track, volume, fadeSeconds, repeatMode);
    currentMode.set(player.id, `forced:${track}`);
    count++;
  }
  return count;
}

export function stopStormMusic(players, fadeSeconds = 1) {
  let count = 0;
  for (const player of players) {
    if (!player?.isValid) continue;
    stopMusic(player, fadeSeconds);
    currentMode.set(player.id, "none");
    count++;
  }
  return count;
}

export function getStormMusicDebug(player = null) {
  if (player?.isValid) return currentMode.get(player.id) ?? "none";
  return `players=${currentMode.size}`;
}

// ---------------------- MODE -> TRACK ----------------------

const MAIN_TRACKS = Object.freeze({
  commanded_intro: { track: "music.commanded_born_theme", fade: 0, loop: false },
  commanded: { track: "music.commanded_loop_theme", fade: 0, loop: true },
  classic_near: { track: "music.wither_storm_theme", fade: 4, loop: true },
  classic_far: { track: "music.far_wither_storm_theme", fade: 3, loop: true },
  extra_near: { track: "music.big_wither_storm_theme", fade: 4, loop: true },
  extra_far: { track: "music.tension_far_blackhole", fade: 3, loop: true },
  huge_near: { track: "music.huge_wither_storm_theme", fade: 2, loop: true },
  huge_far: { track: "music.far_huge_wither_storm_theme", fade: 3, loop: true },
  devour_near: { track: "music.devour_wither_storm_theme", fade: 3, loop: true },
  devour_far: { track: "music.far_devour_wither_storm_theme", fade: 3, loop: true },
  infinite_far: { track: "music.infinite_far_wither_storm_theme", fade: 3, loop: true },
  critical: { track: "music.critical_storm_theme", fade: 3, loop: true }
});

const TENSION_TRACKS = Object.freeze({
  blackhole: "music.tension_far_blackhole",
  cave: "music.tension_far_cave",
  night: "music.tension_far_night",
  twisted: "music.tension_far_twisted_order",
  rec_credits: "record.104_credits",
  rec_oots: "record.order_of_the_stone",
  rec_ocelot: "record.ocelot",
  rec_cmd: "record.command_block"
});

function getTrackForMode(mode) {
  const main = MAIN_TRACKS[mode];
  if (main) return main;
  if (!mode.startsWith("tension:")) return null;
  const track = TENSION_TRACKS[mode.slice(8)];
  return track ? { track, fade: 5, loop: false } : null;
}

function setModeForPlayer(player, id, nextMode) {
  const prev = currentMode.get(id) ?? "none";

  if (prev === "commanded_intro" && nextMode === "none") {
    nextMode = "commanded";
  }

  if (prev === nextMode) return;

  const prevInfo = getTrackForMode(prev);
  const nextInfo = getTrackForMode(nextMode);

  // Only stop music if the TRACK actually changes
  if (!prevInfo || !nextInfo || prevInfo.track !== nextInfo.track) {
    stopMusic(player, prev === "none" ? 0 : 1);
  }

  if (nextMode !== "none") {
    const info = getTrackForMode(nextMode);
    if (info) {
      playMusic(player, info.track, 1, info.fade, info.loop ? "loop" : "play_once");
      currentMode.set(id, nextMode);
      return;
    }
  }

  // Default: silence
  currentMode.set(id, "none");
}

// ---------------------- COMMANDED WITHER HELPERS ----------------------

function isPlayerNearCommandedWither(player, withers) {
  if (!withers || withers.length === 0) return false;
  if (player.dimension.id !== "minecraft:overworld") return false;

  const pLoc = player.location;

  for (const w of withers) {
    if (!w || !w.isValid) continue;
    const wLoc = w.location;
    // Vertical gate first (prevents underground hearing)
    if (!passesVerticalGate(pLoc, wLoc)) continue;

    // Then ellipse in X/Z
    if (isInsideEllipseXZ(pLoc, wLoc, CMD_ELLIPSE_A, CMD_ELLIPSE_B)) {
      return true;
    }
  }
  return false;
}

// ---------------------- WITHER STORM HELPERS ----------------------

function getStormGroupFromDragon(dragon) {
  try {
    let skin = 0, variant = 0;
    try { skin = dragon.getComponent("minecraft:skin_id")?.value ?? 0; } catch {}
    try { variant = dragon.getComponent("minecraft:variant")?.value ?? 0; } catch {}

    if (skin === 1 && variant >= 1 && variant <= 5) return "classic";
    if (skin === 1 && variant >= 6 && variant <= 10) return "extra";
    if (skin === 1 && variant >= 11) return "huge";
    if (skin === 3 && variant >= 16 && variant <= 22) return "devour";
  } catch { return null; }
  return null;
}

function getNearestStormDragon(player, dragons) {
  if (!dragons || dragons.length === 0) return null;
  if (player.dimension.id !== "minecraft:overworld") return null;

  const pLoc = player.location;
  let best = null;

  for (const d of dragons) {
    if (!d || !d.isValid) continue;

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
    if (best === null || distXZSq < best.distXZSq) best = { dragon: d, distXZSq, group };
  }

  return best;
}

function resolveStormMode(player, dragons) {
  const info = getNearestStormDragon(player, dragons);
  if (!info) return "none";

  const { dragon, group } = info;
  let scale = 0;
  try { scale = dragon.getProperty("decayed:proc_scale_x") || 0; } catch {}
  if (!dragon || !dragon.isValid) return "none";

  const pLoc = player.location;
  const dLoc = dragon.location;

if (!passesVerticalGate(pLoc, dLoc)) return "none";

  let isCritical = false;
  try { isCritical = dragon.hasTag("critical_health"); } catch {}

  if (scale >= 5400) isCritical = true;

  // --- AI INTEGRATION: Music Mood ---
  const aiAction = dragon.getDynamicProperty("q_last_action") ?? 0; // 0=Aggressive, 1=Defensive, 2=Siege

  // 1. Defensive Panic: Play critical theme early if hurt & defensive
  if (aiAction === 1) {
      try {
          const hp = dragon.getComponent("minecraft:health");
          if (hp && (hp.currentValue / hp.effectiveMax) < 0.6) {
              isCritical = true;
          }
      } catch {}
  }

  if (isCritical) {
    if (isInsideEllipseXZ(pLoc, dLoc, CRITICAL_A, CRITICAL_B)) {
      return "critical";
    }
    // If critical but player is outside the critical ellipse, allow
    // the normal near/far logic below so far themes (including
    // infinite_far) may play.
  }

  const nearVal = ellipseValueXZ(pLoc, dLoc, STORM_NEAR_A, STORM_NEAR_B);
  const farVal = ellipseValueXZ(pLoc, dLoc, STORM_FAR_A*2, STORM_FAR_B*2);
  if (farVal > 1) return "none";

  let band = nearVal <= 1 ? "near" : "far";

  // 2. Siege Mode: Ominous/Far theme even when near
  if (aiAction === 2 && band === "near") {
      band = "far";
  }

  // If far band: prefer group-specific far theme, otherwise fallback to infinite_far
  if (band === "far") {
    // If the storm is critical (including forced by proc-scale) prefer the
    // infinite, distant theme when the player is far.
    if (isCritical) return "infinite_far";

    if (group === "classic" || group === "extra" || group === "huge" || group === "devour") {
      return `${group}_${band}`;
    }

    return "infinite_far";
  }

  if (group === "classic" || group === "extra" || group === "huge" || group === "devour") {
    return `${group}_${band}`;
  }

  return "none";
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
      if (!w || !w.isValid) continue;
      const wLoc = w.location;

      if (isInsideAnnulusXZ(pLoc, wLoc, TENSION_MIN_A, TENSION_MIN_B, TENSION_MAX_A, TENSION_MAX_B)) inRing = true;
    }
  }

  // Check main Wither Storm dragons for annulus + nearest group
  if (dragons && dragons.length > 0) {
    for (const d of dragons) {
      if (!d || !d.isValid) continue;

      let familyComp;
      try {
        familyComp = d.getComponent("minecraft:type_family");
      } catch {
        familyComp = null;
      }
      if (!familyComp || !familyComp.hasTypeFamily("main_wither_storm")) continue;

      const dLoc = d.location;

      if (isInsideAnnulusXZ(pLoc, dLoc, TENSION_MIN_A, TENSION_MIN_B, TENSION_MAX_A, TENSION_MAX_B)) inRing = true;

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

function pickWeighted(options) {
  const total = options.reduce((sum, o) => sum + o.weight, 0);
  if (total <= 0) return null;

  let pick = Math.random() * total;
  for (const o of options) {
    if (pick < o.weight) return o.key;
    pick -= o.weight;
  }
  return null;
}

function maybeStartTensionMode(playerId, stormGroup, tick) {
  const last = lastTensionRollTick.get(playerId) ?? 0;
  if (tick - last < FAR_TENSION_INTERVAL_TICKS) return null;
  lastTensionRollTick.set(playerId, tick);

  // Base chance that any tension music will play at this roll
  if (Math.random() >= 0.4) return null;

  let wBlackhole = 3;
  let wCave = 3;
  let wNight = 3;
  let wTwisted = 3;

  switch (stormGroup) {
    case "huge":
      wBlackhole *= 2;
      break;
    case "devour":
      wCave *= 2;
      break;
    case "classic":
      wNight *= 2;
      break;
    default:
      break;
  }

  const wLow = 1;

  const options = [
    { key: "blackhole", weight: wBlackhole },
    { key: "cave", weight: wCave },
    { key: "night", weight: wNight },
    { key: "twisted", weight: wTwisted },
    { key: "rec_credits", weight: wLow },
    { key: "rec_oots", weight: wLow },
    { key: "rec_ocelot", weight: wLow },
    { key: "rec_cmd", weight: wLow },
  ];

  const chosen = pickWeighted(options);
  return chosen ? `tension:${chosen}` : null;
}

// ---------------------- MAIN LOOP ----------------------

system.runInterval(() => {
  const players = cache.players || [];
  const withers = cache.commandedWithers || [];
  const dragons = cache.dragons || [];
  const tick = system.currentTick;

  // No players at all -> reset state
  if (!players.length) {
    playerInitialized.clear();
    currentMode.clear();
    lastTensionRollTick.clear();
    return;
  }

  const aliveIds = new Set();

  for (const player of players) {
    if (!player || !player.isValid) continue;
    const id = player.id;
    aliveIds.add(id);

    // One-time init per player (covers script reload / player rejoin)
    if (!playerInitialized.has(id)) {
      playerInitialized.add(id);
      currentMode.set(id, "none");
      // Reset commanded intro state for this player so they can hear the born theme when appropriate
      try { commandedIntroPlayed.delete(id); } catch {}
      try { commandedIntroStartTick.delete(id); } catch {}
      // Kill any stale/queued music that may still be playing on this client.
      stopMusic(player, 0);
    }

    // Non-overworld: force silence (and clear local mode)
    if (player.dimension.id !== "minecraft:overworld") {
      if ((currentMode.get(id) ?? "none") !== "none") {
        setModeForPlayer(player, id, "none");
      }
      continue;
    }

    // 1) Resolve desired MAIN music for this player
    const stormMode = resolveStormMode(player, dragons);
    let desired = stormMode;

    if (desired === "none") {
      if (isPlayerNearCommandedWither(player, withers)) {
        if (!commandedIntroPlayed.has(id)) {
          desired = "commanded_intro";
          commandedIntroPlayed.add(id);
          commandedIntroStartTick.set(id, tick); // Record when intro started
        } else {
          // Check if intro duration has passed before switching to loop
          const introStartTick = commandedIntroStartTick.get(id) ?? 0;
          if (tick - introStartTick >= COMMANDED_INTRO_DURATION_TICKS) {
            desired = "commanded";
          } else {
            // Still in intro duration, keep current mode
            desired = currentMode.get(id) ?? "commanded_intro";
          }
        }
      }
    }

    // 2) Resolve tension ONLY if no main music should be playing
    if (desired === "none") {
      const tInfo = getTensionInfo(player, dragons, withers);
      const cur = currentMode.get(id) ?? "none";

      if (cur.startsWith("tension:")) {
        // Keep tension while the player remains in the ring; stop it if they leave.
        desired = tInfo.inRing ? cur : "none";
      } else {
        if (tInfo.inRing) {
          const tensionMode = maybeStartTensionMode(id, tInfo.stormGroup, tick);
          if (tensionMode) desired = tensionMode;
        }
      }
    }

    // 3) Apply transition for THIS player only
    setModeForPlayer(player, id, desired);
  }

  // Cleanup for players who left (prevents slow leaks)
  for (const id of currentMode.keys()) {
    if (!aliveIds.has(id)) {
      currentMode.delete(id);
      playerInitialized.delete(id);
      lastTensionRollTick.delete(id);
      commandedIntroStartTick.delete(id);
      try { commandedIntroPlayed.delete(id); } catch {}
    }
  }
}, CHECK_INTERVAL);

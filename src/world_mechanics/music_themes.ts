import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import type { Entity, Player, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import type { StormGroup, StormDragonData } from "../clusters/cache.js";

type TensionKey =
  | "blackhole"
  | "cave"
  | "night"
  | "twisted"
  | "rec_credits"
  | "rec_oots"
  | "rec_ocelot"
  | "rec_cmd";
type TrackInfo = { track: string; fade: number; loop: boolean };
type StormEntry = { dragon: Entity; location: Vector3; group: StormGroup | null };
type NearestStorm = { dragon: Entity; location: Vector3; group: StormGroup | null; distXZSq: number };
type TensionInfo = { inRing: boolean; stormGroup: StormGroup | null };
type WeightedOption = { key: TensionKey; weight: number };

const CMD_ELLIPSE_A = 140,
  CMD_ELLIPSE_B = 80;
const STORM_NEAR_A = 170,
  STORM_NEAR_B = 110;
const STORM_FAR_A = 300,
  STORM_FAR_B = 180;
const CRITICAL_A = 230,
  CRITICAL_B = 150;
const TENSION_MIN_A = 1200,
  TENSION_MIN_B = 900;
const TENSION_MAX_A = 8600,
  TENSION_MAX_B = 7800;
const CHECK_INTERVAL = 40,
  FAR_TENSION_INTERVAL_TICKS = 4600;
const MUSIC_MAX_BELOW = 80,
  MUSIC_MAX_ABOVE = 120;
const COMMANDED_INTRO_DURATION_TICKS = 5300;

const playerInitialized = new Set<string>();
const currentMode = new Map<string, string>();
const lastTensionRollTick = new Map<string, number>();
const commandedIntroPlayed = new Set<string>();
const commandedIntroStartTick = new Map<string, number>();
const commandedSourceId = new Map<string, string>();

const MAIN_TRACKS: Readonly<Record<string, TrackInfo>> = Object.freeze({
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
  critical: { track: "music.critical_storm_theme", fade: 3, loop: true },
});

const TENSION_TRACKS: Readonly<Record<TensionKey, string>> = Object.freeze({
  blackhole: "music.tension_far_blackhole",
  cave: "music.tension_far_cave",
  night: "music.tension_far_night",
  twisted: "music.tension_far_twisted_order",
  rec_credits: "record.104_credits",
  rec_oots: "record.order_of_the_stone",
  rec_ocelot: "record.ocelot",
  rec_cmd: "record.command_block",
});

/** Returns true only while an entity reference can safely be used. */
const valid = (entity: Entity | Player | undefined | null): entity is Entity | Player => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("world_mechanics/music_themes", "return !!entity?.isValid at source line 57", error);
    return false;
  }
};

/** Restricts a number to the requested inclusive range. */
const clamp = (value: number, min: number, max: number): number =>
  value < min ? min : value > max ? max : value;

/** Rejects music when a player is too far vertically above or below its source. */
const passesVerticalGate = (
  playerLocation: Vector3,
  sourceLocation: Vector3,
  maxBelow = MUSIC_MAX_BELOW,
  maxAbove = MUSIC_MAX_ABOVE,
): boolean => {
  const dy = playerLocation.y - sourceLocation.y;
  return dy >= -maxBelow && dy <= maxAbove;
};

/** Computes the normalized X/Z ellipse value; values at or below one are inside. */
const ellipseValueXZ = (point: Vector3, center: Vector3, a: number, b: number): number => {
  const dx = point.x - center.x,
    dz = point.z - center.z;
  return (dx * dx) / (a * a) + (dz * dz) / (b * b);
};

/** Tests whether a point is inside an X/Z ellipse. */
const isInsideEllipseXZ = (point: Vector3, center: Vector3, a: number, b: number): boolean =>
  ellipseValueXZ(point, center, a, b) <= 1;

/** Tests whether a point lies between an inner and outer X/Z ellipse. */
const isInsideAnnulusXZ = (
  point: Vector3,
  center: Vector3,
  minA: number,
  minB: number,
  maxA: number,
  maxB: number,
): boolean =>
  ellipseValueXZ(point, center, maxA, maxB) <= 1 && ellipseValueXZ(point, center, minA, minB) >= 1;

/** Stops the current client-side music track for one player. */
const stopMusic = (player: Player, fadeSeconds = 1): void => {
  try {
    player.runCommand(`music stop ${clamp(fadeSeconds, 0, 10)}`);
  } catch (error) {
    reportCaughtError(
      "world_mechanics/music_themes",
      "player.runCommand(`music stop ${clamp(fadeSeconds,0,10)}`) at source line 82",
      error,
    );
  }
};

/** Starts a client-side music track for one player. */
const playMusic = (
  player: Player,
  track: string,
  volume = 1,
  fadeSeconds = 0,
  repeatMode = "play_once",
): void => {
  try {
    player.runCommand(
      `music play ${track} ${clamp(volume, 0, 1)} ${clamp(fadeSeconds, 0, 10)} ${repeatMode}`,
    );
  } catch (error) {
    reportCaughtError(
      "world_mechanics/music_themes",
      "player.runCommand(`music play ${track} ${clamp(volume,0,1)} ${clamp(fadeSeconds,0,10)} ${repeatMode}`) at source line 86",
      error,
    );
  }
};

/** Resolves a stored mode name into its track settings. */
const getTrackForMode = (mode: string): TrackInfo | null => {
  const main = MAIN_TRACKS[mode];
  if (main) return main;
  if (!mode.startsWith("tension:")) return null;
  const key = mode.slice(8) as TensionKey,
    track = TENSION_TRACKS[key];
  return track ? { track, fade: 5, loop: false } : null;
};

/** Applies a mode transition without restarting an unchanged track. */
const setModeForPlayer = (player: Player, id: string, nextMode: string): void => {
  const previous = currentMode.get(id) ?? "none";
  if (previous === nextMode) return;

  const previousInfo = getTrackForMode(previous),
    nextInfo = getTrackForMode(nextMode);
  if (!previousInfo || !nextInfo || previousInfo.track !== nextInfo.track)
    stopMusic(player, previous === "none" ? 0 : 1);

  if (nextMode !== "none" && nextInfo) {
    playMusic(player, nextInfo.track, 1, nextInfo.fade, nextInfo.loop ? "loop" : "play_once");
    currentMode.set(id, nextMode);
    return;
  }
  currentMode.set(id, "none");
};

/** Filters and snapshots main storm dragons once per music update. */
const collectStormEntries = (dragons: StormDragonData[]): StormEntry[] => {
  const entries: StormEntry[] = [];
  for (const data of dragons) {
    const dragon = data.entity;
    if (!data.isMainStorm || !valid(dragon)) continue;
    let location: Vector3;
    try {
      if (!valid(dragon)) continue;
      location = { ...dragon.location };
    } catch (error) {
      reportCaughtError(
        "world_mechanics/music_themes",
        "if(!valid(dragon))continue; location={...dragon.location}; at source line 125",
        error,
      );
      continue;
    }
    entries.push({ dragon, location, group: data.group });
  }
  return entries;
};

/** Finds the nearest main storm dragon to a player using horizontal distance. */
const getNearestStorm = (player: Player, storms: StormEntry[]): NearestStorm | null => {
  if (player.dimension.id !== "minecraft:overworld") return null;
  const point = player.location;
  let best: NearestStorm | null = null;
  for (const entry of storms) {
    if (entry.dragon.dimension.id !== player.dimension.id) continue;
    const dx = point.x - entry.location.x,
      dz = point.z - entry.location.z,
      distXZSq = dx * dx + dz * dz;
    if (!best || distXZSq < best.distXZSq) best = { ...entry, distXZSq };
  }
  return best;
};

/** Checks whether a player is inside the commanded Wither's music ellipse. */
const getCommandedMusicSource = (player: Player, withers: Entity[]): Entity | undefined => {
  if (player.dimension.id !== "minecraft:overworld") return undefined;
  const point = player.location;
  for (const wither of withers) {
    if (!valid(wither) || wither.dimension.id !== player.dimension.id) continue;
    const location = wither.location;
    if (
      passesVerticalGate(point, location) &&
      isInsideEllipseXZ(point, location, CMD_ELLIPSE_A, CMD_ELLIPSE_B)
    )
      return wither;
  }
  return undefined;
};

/** Resolves the main near, far, critical, or silent mode for one player. */
const resolveStormMode = (player: Player, storms: StormEntry[]): string => {
  const info = getNearestStorm(player, storms);
  if (!info || !valid(info.dragon)) return "none";

  const { dragon, group, location } = info,
    point = player.location;
  if (!passesVerticalGate(point, location)) return "none";

  let scale = 0,
    isCritical = false;
  try {
    scale = Number(dragon.getProperty("decayed:proc_scale_x")) || 0;
  } catch (error) {
    reportCaughtError(
      "world_mechanics/music_themes",
      'scale=Number(dragon.getProperty("decayed:proc_scale_x"))||0 at source line 167',
      error,
    );
  }
  try {
    isCritical = dragon.hasTag("critical_health");
  } catch (error) {
    reportCaughtError(
      "world_mechanics/music_themes",
      'isCritical=dragon.hasTag("critical_health") at source line 168',
      error,
    );
  }
  if (scale >= 5400) isCritical = true;

  const aiAction =
    Number((countRuntimeOperation("dynamicReads"), dragon.getDynamicProperty("q_last_action"))) || 0;
  if (aiAction === 1) {
    try {
      const health = dragon.getComponent("minecraft:health");
      if (health && health.effectiveMax > 0 && health.currentValue / health.effectiveMax < 0.6)
        isCritical = true;
    } catch (error) {
      reportCaughtError(
        "world_mechanics/music_themes",
        'const health=dragon.getComponent("minecraft:health"); if(health&&health.effectiveMax>0&&health.currentValue/health.effectiveMax<0.6)isCritic at source line 176',
        error,
      );
    }
  }

  if (isCritical && isInsideEllipseXZ(point, location, CRITICAL_A, CRITICAL_B)) return "critical";

  const nearValue = ellipseValueXZ(point, location, STORM_NEAR_A, STORM_NEAR_B);
  const farValue = ellipseValueXZ(point, location, STORM_FAR_A * 2, STORM_FAR_B * 2);
  if (farValue > 1) return "none";

  let band = nearValue <= 1 ? "near" : "far";
  if (aiAction === 2 && band === "near") band = "far";
  if (band === "far" && isCritical) return "infinite_far";
  return group ? `${group}_${band}` : band === "far" ? "infinite_far" : "none";
};

/** Determines whether a player occupies the distant tension ring and which storm group is nearest. */
const getTensionInfo = (player: Player, storms: StormEntry[], withers: Entity[]): TensionInfo => {
  if (player.dimension.id !== "minecraft:overworld") return { inRing: false, stormGroup: null };
  const point = player.location;
  let inRing = false,
    stormGroup: StormGroup | null = null,
    bestDragonDistance = Infinity;

  for (const wither of withers) {
    if (!valid(wither) || wither.dimension.id !== player.dimension.id) continue;
    if (isInsideAnnulusXZ(point, wither.location, TENSION_MIN_A, TENSION_MIN_B, TENSION_MAX_A, TENSION_MAX_B))
      inRing = true;
  }

  for (const entry of storms) {
    if (entry.dragon.dimension.id !== player.dimension.id) continue;
    if (isInsideAnnulusXZ(point, entry.location, TENSION_MIN_A, TENSION_MIN_B, TENSION_MAX_A, TENSION_MAX_B))
      inRing = true;
    const dx = point.x - entry.location.x,
      dz = point.z - entry.location.z,
      distance = dx * dx + dz * dz;
    if (distance < bestDragonDistance) {
      bestDragonDistance = distance;
      stormGroup = entry.group;
    }
  }
  return { inRing, stormGroup };
};

/** Selects one weighted tension key without allocating an expanded probability list. */
const pickWeighted = (options: WeightedOption[]): TensionKey | null => {
  const total = options.reduce((sum, option) => sum + option.weight, 0);
  if (total <= 0) return null;
  let pick = Math.random() * total;
  for (const option of options) {
    if (pick < option.weight) return option.key;
    pick -= option.weight;
  }
  return null;
};

/** Performs the periodic random roll that may start distant tension music. */
const maybeStartTensionMode = (
  playerId: string,
  stormGroup: StormGroup | null,
  tick: number,
): string | null => {
  const last = lastTensionRollTick.get(playerId) ?? 0;
  if (tick - last < FAR_TENSION_INTERVAL_TICKS) return null;
  lastTensionRollTick.set(playerId, tick);
  if (Math.random() >= 0.4) return null;

  let blackhole = 3,
    cave = 3,
    night = 3;
  if (stormGroup === "huge") blackhole *= 2;
  else if (stormGroup === "devour") cave *= 2;
  else if (stormGroup === "classic") night *= 2;

  const chosen = pickWeighted([
    { key: "blackhole", weight: blackhole },
    { key: "cave", weight: cave },
    { key: "night", weight: night },
    { key: "twisted", weight: 3 },
    { key: "rec_credits", weight: 1 },
    { key: "rec_oots", weight: 1 },
    { key: "rec_ocelot", weight: 1 },
    { key: "rec_cmd", weight: 1 },
  ]);
  return chosen ? `tension:${chosen}` : null;
};

/** Initializes one player's music state and clears stale client music after reload or join. */
const initializePlayer = (player: Player): void => {
  const id = player.id;
  playerInitialized.add(id);
  currentMode.set(id, "none");
  commandedIntroPlayed.delete(id);
  commandedIntroStartTick.delete(id);
  commandedSourceId.delete(id);
  stopMusic(player, 0);
};

/** Removes all per-player music state after that player leaves. */
const cleanupPlayerState = (id: string): void => {
  currentMode.delete(id);
  playerInitialized.delete(id);
  lastTensionRollTick.delete(id);
  commandedIntroPlayed.delete(id);
  commandedIntroStartTick.delete(id);
  commandedSourceId.delete(id);
};

/** Forces the supplied track for a collection of players and returns the successful target count. */
export const forceStormMusic = (
  players: Iterable<Player>,
  track: string,
  volume = 1,
  fadeSeconds = 0,
  repeatMode = "play_once",
): number => {
  let count = 0;
  for (const player of players) {
    if (!valid(player)) continue;
    playMusic(player, track, volume, fadeSeconds, repeatMode);
    currentMode.set(player.id, `forced:${track}`);
    count++;
  }
  return count;
};

/** Stops storm music for a collection of players and returns the successful target count. */
export const stopStormMusic = (players: Iterable<Player>, fadeSeconds = 1): number => {
  let count = 0;
  for (const player of players) {
    if (!valid(player)) continue;
    stopMusic(player, fadeSeconds);
    currentMode.set(player.id, "none");
    count++;
  }
  return count;
};

/** Returns one player's active mode, or a compact global debug count. */
export const getStormMusicDebug = (player: Player | null = null): string =>
  valid(player) ? (currentMode.get(player.id) ?? "none") : `players=${currentMode.size}`;

/** Evaluates music for every cached player while sharing prefiltered storm data. */
scheduleInterval(
  "world_mechanics/music_themes",
  "background",
  () => {
    const players = (cache.players ?? []) as Player[];
    const withers = (cache.commandedWithers ?? []).filter(valid) as Entity[];
    const storms = collectStormEntries(cache.stormDragonData ?? []);
    const tick = system.currentTick;

    if (!players.length) {
      playerInitialized.clear();
      currentMode.clear();
      lastTensionRollTick.clear();
      commandedIntroPlayed.clear();
      commandedIntroStartTick.clear();
      commandedSourceId.clear();
      return;
    }

    const aliveIds = new Set<string>();
    for (const player of players) {
      if (!valid(player)) continue;
      const id = player.id;
      aliveIds.add(id);
      if (!playerInitialized.has(id)) initializePlayer(player);

      if (player.dimension.id !== "minecraft:overworld") {
        commandedSourceId.delete(id);
        commandedIntroPlayed.delete(id);
        commandedIntroStartTick.delete(id);
        if ((currentMode.get(id) ?? "none") !== "none") setModeForPlayer(player, id, "none");
        continue;
      }

      const source = getCommandedMusicSource(player, withers);
      if (!source) {
        commandedSourceId.delete(id);
        commandedIntroPlayed.delete(id);
        commandedIntroStartTick.delete(id);
      } else if (commandedSourceId.get(id) !== source.id) {
        if (commandedSourceId.has(id) && (currentMode.get(id) ?? "none").startsWith("commanded"))
          setModeForPlayer(player, id, "none");
        commandedSourceId.set(id, source.id);
        commandedIntroPlayed.delete(id);
        commandedIntroStartTick.delete(id);
      }
      let desired = resolveStormMode(player, storms);
      if (desired === "none" && source) {
        if (!commandedIntroPlayed.has(id)) {
          desired = "commanded_intro";
          commandedIntroPlayed.add(id);
          commandedIntroStartTick.set(id, tick);
        } else {
          const introStart = commandedIntroStartTick.get(id) ?? 0;
          desired =
            tick - introStart >= COMMANDED_INTRO_DURATION_TICKS
              ? "commanded"
              : (currentMode.get(id) ?? "commanded_intro");
        }
      }

      if (desired === "none") {
        const tension = getTensionInfo(player, storms, withers),
          current = currentMode.get(id) ?? "none";
        if (current.startsWith("tension:")) desired = tension.inRing ? current : "none";
        else if (tension.inRing) desired = maybeStartTensionMode(id, tension.stormGroup, tick) ?? "none";
      }
      setModeForPlayer(player, id, desired);
    }

    for (const id of currentMode.keys()) if (!aliveIds.has(id)) cleanupPlayerState(id);
  },
  CHECK_INTERVAL,
);

import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import type { StormDragonData, StormGroup } from "../clusters/cache.js";

type AmbienceChannel = "body" | "wind" | "whispers" | "thunder";
type LoopSound = { id: string; duration: number; volume?: number; pitch?: number };
type ChannelState = { soundId?: string; nextTick: number };
type PlayerAmbienceState = {
  active: boolean;
  stormId?: string;
  group: StormGroup | null;
  channels: Record<AmbienceChannel, ChannelState>;
  nextTextureTick: number;
  nextBowelsTick: number;
};
type OptionalTexture = {
  id: string;
  minDistance: number;
  maxDistance: number;
  groups?: StormGroup[];
  minInterval: number;
  maxInterval: number;
  minPitch: number;
  maxPitch: number;
  minVolume: number;
  maxVolume: number;
  vanilla?: boolean;
};

const TPS = 20;
const CHECK_INTERVAL = 20;
const sq = (v: number): number => v * v;
const random = (min: number, max: number): number => min + Math.random() * (max - min);
const randomInt = (min: number, max: number): number => Math.floor(random(min, max + 1));
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

export const STORM_AMBIENCE_CONFIG = {
  enabled: true,
  overworldOnly: true,
  stopImmediatelyWhenInactive: true,
  optionalTextures: true,
  vanillaTextures: true,
  textureChance: 0.72,
  bowelsChance: 0.55,
  bowelsMinInterval: 60 * TPS,
  bowelsMaxInterval: 120 * TPS,
  bowelsCloseFrequencyMultiplier: 0.5,
  bowelsCloseDistance: 500,
  maximumDistance: 1200,
  transitionGuardTicks: 4,
};

const DIST = {
  veryClose: sq(100),
  close: sq(150),
  mid: sq(200),
  far: sq(300),
  farWind: sq(500),
  special: sq(700),
  maximum: sq(STORM_AMBIENCE_CONFIG.maximumDistance),
};

/** Clip lengths are deliberately conservative: the scheduler never restarts before these expire. */
const SOUNDS = {
  closing: { id: "mob.wither_storm.closing_ambience_no3d", duration: 18 * TPS, volume: 1, pitch: 1 },
  close: { id: "mob.wither_storm.close_ambience_no3d", duration: 15 * TPS, volume: 1, pitch: 1 },
  near: { id: "mob.wither_storm.near_ambience_no3d", duration: 18 * TPS, volume: 0.95, pitch: 0.96 },
  far: { id: "mob.wither_storm.far_ambience_no3d", duration: 13 * TPS, volume: 0.9, pitch: 0.96 },
  veryCloseDestroyer: {
    id: "ambience.close_wind_very_close_destroyer_no3d",
    duration: 39 * TPS,
    volume: 1,
    pitch: 0.96,
  },
  veryCloseDevour: {
    id: "ambience.close_wind_very_close_devour_no3d",
    duration: 29 * TPS,
    volume: 1,
    pitch: 0.94,
  },
  closeDestroyer: {
    id: "ambience.close_wind_close_destroyer_no3d",
    duration: 55 * TPS,
    volume: 1,
    pitch: 0.97,
  },
  closeDevour: { id: "ambience.close_wind_close_devour_no3d", duration: 55 * TPS, volume: 1, pitch: 0.94 },
  midWind: { id: "ambience.mid_wind_no3d", duration: 55 * TPS, volume: 1, pitch: 0.94 },
  farWind: { id: "ambience.far_wind_no3d", duration: 65 * TPS, volume: 1, pitch: 0.9 },
  whispers: { id: "ambience.storm_whispers_no3d", duration: 49 * TPS, volume: 1, pitch: 0.86 },
  thunder: { id: "ambience.devour_thunder_no3d", duration: 9 * TPS, volume: 1, pitch: 0.82 },
} satisfies Record<string, LoopSound>;

/**
 * Rare one-shots layered on top of the main ambience.
 */
const OPTIONAL_TEXTURES: OptionalTexture[] = [
  {
    id: "ambient.world.rumble",
    minDistance: 80,
    maxDistance: 700,
    minInterval: 28 * TPS,
    maxInterval: 55 * TPS,
    minPitch: 0.58,
    maxPitch: 0.74,
    minVolume: 0.2,
    maxVolume: 0.42,
  },
  {
    id: "ambient.cave.wind",
    minDistance: 140,
    maxDistance: 900,
    minInterval: 40 * TPS,
    maxInterval: 80 * TPS,
    minPitch: 0.52,
    maxPitch: 0.7,
    minVolume: 0.08,
    maxVolume: 0.18,
  },
  {
    id: "ambience.wither_storm_whoosh_warn",
    minDistance: 70,
    maxDistance: 430,
    groups: ["extra", "huge", "devour"],
    minInterval: 34 * TPS,
    maxInterval: 70 * TPS,
    minPitch: 0.62,
    maxPitch: 0.8,
    minVolume: 0.12,
    maxVolume: 0.28,
  },
  {
    id: "ambient.weather.thunder",
    minDistance: 250,
    maxDistance: 900,
    groups: ["huge", "devour"],
    minInterval: 45 * TPS,
    maxInterval: 90 * TPS,
    minPitch: 0.5,
    maxPitch: 0.68,
    minVolume: 0.16,
    maxVolume: 0.32,
    vanilla: true,
  },
];

const ALL_MANAGED_SOUND_IDS = [
  ...new Set([
    ...Object.values(SOUNDS).map((sound) => sound.id),
    ...OPTIONAL_TEXTURES.map((sound) => sound.id),
    "bowels.ambient",
  ]),
];

const states = new Map<string, PlayerAmbienceState>();

const freshChannel = (): ChannelState => ({ nextTick: 0 });
const freshState = (): PlayerAmbienceState => ({
  active: false,
  group: null,
  channels: { body: freshChannel(), wind: freshChannel(), whispers: freshChannel(), thunder: freshChannel() },
  nextTextureTick: 0,
  nextBowelsTick: 0,
});

const getState = (playerId: string): PlayerAmbienceState => {
  let state = states.get(playerId);
  if (!state) {
    state = freshState();
    states.set(playerId, state);
  }
  return state;
};

const play = (player: Player, sound: LoopSound): boolean => {
  try {
    player.playSound(sound.id, { volume: sound.volume ?? 1, pitch: sound.pitch ?? 1 });
    return true;
  } catch (error) {
    reportCaughtError(
      "systems/ambient_storm",
      "player.playSound(sound.id,{volume:sound.volume??1,pitch:sound.pitch??1}); return true; at source line 118",
      error,
    );
    try {
      player.runCommand(
        `playsound ${sound.id} @s ~ ~ ~ ${clamp(sound.volume ?? 1, 0, 1)} ${clamp(sound.pitch ?? 1, 0.01, 10)}`,
      );
      return true;
    } catch (error) {
      reportCaughtError(
        "systems/ambient_storm",
        "player.runCommand(`playsound ${sound.id} @s ~ ~ ~ ${clamp(sound.volume??1,0,1)} ${clamp(sound.pitch??1,0.01,10)}`); return true; at source line 122",
        error,
      );
      return false;
    }
  }
};

const playTexture = (player: Player, texture: OptionalTexture): boolean => {
  const volume = random(texture.minVolume, texture.maxVolume),
    pitch = random(texture.minPitch, texture.maxPitch);
  try {
    player.playSound(texture.id, { volume, pitch });
    return true;
  } catch (error) {
    reportCaughtError(
      "systems/ambient_storm",
      "player.playSound(texture.id,{volume,pitch});return true at source line 129",
      error,
    );
    try {
      player.runCommand(`playsound ${texture.id} @s ~ ~ ~ ${clamp(volume, 0, 1)} ${clamp(pitch, 0.01, 10)}`);
      return true;
    } catch (error) {
      reportCaughtError(
        "systems/ambient_storm",
        "player.runCommand(`playsound ${texture.id} @s ~ ~ ~ ${clamp(volume,0,1)} ${clamp(pitch,0.01,10)}`);return true at source line 131",
        error,
      );
      return false;
    }
  }
};

/** Uses the stable command fallback so currently playing long samples are cut on phase/state changes. */
const stop = (player: Player, soundId: string): void => {
  try {
    player.runCommand(`stopsound @s ${soundId}`);
  } catch (error) {
    reportCaughtError(
      "systems/ambient_storm",
      "player.runCommand(`stopsound @s ${soundId}`) at source line 136",
      error,
    );
  }
};
const stopAllManaged = (player: Player): void => {
  for (const soundId of ALL_MANAGED_SOUND_IDS) stop(player, soundId);
};

const clearChannel = (
  player: Player,
  state: PlayerAmbienceState,
  channel: AmbienceChannel,
  tick: number,
): void => {
  const slot = state.channels[channel];
  if (slot.soundId) stop(player, slot.soundId);
  slot.soundId = undefined;
  slot.nextTick = tick + STORM_AMBIENCE_CONFIG.transitionGuardTicks;
};

const deactivate = (player: Player, state: PlayerAmbienceState, tick: number): void => {
  if (state.active && STORM_AMBIENCE_CONFIG.stopImmediatelyWhenInactive) stopAllManaged(player);
  state.active = false;
  state.stormId = undefined;
  state.group = null;
  state.nextTextureTick = tick + CHECK_INTERVAL;
  state.nextBowelsTick = tick + CHECK_INTERVAL;
  for (const channel of Object.keys(state.channels) as AmbienceChannel[]) {
    state.channels[channel].soundId = undefined;
    state.channels[channel].nextTick = tick + CHECK_INTERVAL;
  }
};

/**
 * Cached dragon data is authoritative here. skinId 2 is Play Dead and is never an ambience source.
 * Requiring a resolved group also prevents skin-10 head sub-entities from being mistaken for storm bodies.
 */
const activeStormData = (): StormDragonData[] => {
  const out: StormDragonData[] = [];
  for (const data of cache.stormDragonData ?? []) {
    const entity = data.entity;
    if (!entity?.isValid || !data.isMainStorm || data.skinId === 2 || !data.group) continue;
    if (data.skinId !== 1 && data.skinId !== 3) continue;
    out.push(data);
  }
  return out;
};

const nearestStorm = (
  player: Player,
  storms: StormDragonData[],
): { data: StormDragonData; distSq: number } | undefined => {
  const dimensionId = player.dimension.id,
    p = player.location;
  let best: StormDragonData | undefined,
    bestDistance = Infinity;
  for (const data of storms) {
    const entity = data.entity;
    if (entity.dimension.id !== dimensionId) continue;
    const s = entity.location,
      dx = p.x - s.x,
      dz = p.z - s.z,
      distance = dx * dx + dz * dz;
    if (distance < bestDistance) {
      best = data;
      bestDistance = distance;
    }
  }
  return best ? { data: best, distSq: bestDistance } : undefined;
};

const actionGap = (storm: StormDragonData): { min: number; max: number; textureScale: number } => {
  let action = 0;
  try {
    const raw = (countRuntimeOperation("dynamicReads"), storm.entity.getDynamicProperty("q_last_action"));
    if (typeof raw === "number") action = raw;
  } catch (error) {
    reportCaughtError(
      "systems/ambient_storm",
      'const raw=storm.entity.getDynamicProperty("q_last_action");if(typeof raw==="number")action=raw at source line 188',
      error,
    );
  }
  if (action === 0) return { min: 4, max: 14, textureScale: 0.68 };
  if (action === 2) return { min: 10, max: 24, textureScale: 0.82 };
  return { min: 22, max: 44, textureScale: 1.12 };
};

const updateLoopChannel = (
  player: Player,
  state: PlayerAmbienceState,
  channel: AmbienceChannel,
  desired: LoopSound | undefined,
  tick: number,
  gap: { min: number; max: number },
): void => {
  const slot = state.channels[channel];
  if (!desired) {
    if (slot.soundId) clearChannel(player, state, channel, tick);
    return;
  }

  if (slot.soundId !== desired.id) {
    if (slot.soundId) stop(player, slot.soundId);
    slot.soundId = desired.id;
    slot.nextTick = tick + STORM_AMBIENCE_CONFIG.transitionGuardTicks;
  }
  if (tick < slot.nextTick) return;

  const played = play(player, desired);
  slot.nextTick = tick + (played ? desired.duration + randomInt(gap.min, gap.max) : 5 * TPS);
};

const desiredBody = (distSq: number): LoopSound | undefined => {
  if (distSq <= DIST.veryClose) return SOUNDS.closing;
  if (distSq <= DIST.close) return SOUNDS.close;
  if (distSq <= DIST.mid) return SOUNDS.near;
  if (distSq <= DIST.far) return SOUNDS.far;
  return undefined;
};

const desiredWind = (distSq: number, group: StormGroup): LoopSound | undefined => {
  if (distSq <= DIST.veryClose)
    return group === "devour" ? SOUNDS.veryCloseDevour : SOUNDS.veryCloseDestroyer;
  if (distSq <= DIST.close) return group === "devour" ? SOUNDS.closeDevour : SOUNDS.closeDestroyer;
  if (distSq <= DIST.mid) return SOUNDS.midWind;
  if (distSq <= DIST.farWind) return SOUNDS.farWind;
  return undefined;
};

const updateTextures = (
  player: Player,
  state: PlayerAmbienceState,
  group: StormGroup,
  distance: number,
  tick: number,
  textureScale: number,
): void => {
  if (!STORM_AMBIENCE_CONFIG.optionalTextures || tick < state.nextTextureTick) return;

  const candidates = OPTIONAL_TEXTURES.filter(
    (texture) =>
      distance >= texture.minDistance &&
      distance <= texture.maxDistance &&
      (!texture.groups || texture.groups.includes(group)) &&
      (!texture.vanilla || STORM_AMBIENCE_CONFIG.vanillaTextures),
  );
  if (!candidates.length) {
    state.nextTextureTick = tick + 10 * TPS;
    return;
  }

  const texture = candidates[randomInt(0, candidates.length - 1)];
  if (Math.random() <= STORM_AMBIENCE_CONFIG.textureChance) playTexture(player, texture);
  state.nextTextureTick =
    tick + Math.max(8 * TPS, Math.floor(randomInt(texture.minInterval, texture.maxInterval) * textureScale));
};

const updateBowels = (player: Player, state: PlayerAmbienceState, distSq: number, tick: number): void => {
  if (distSq <= DIST.far || distSq > DIST.maximum) return;
  if (tick < state.nextBowelsTick) return;

  if (Math.random() <= STORM_AMBIENCE_CONFIG.bowelsChance)
    play(player, { id: "bowels.ambient", duration: 1, volume: 0.85, pitch: random(0.72, 0.92) });
  const close = distSq <= sq(STORM_AMBIENCE_CONFIG.bowelsCloseDistance);
  const scale = close ? STORM_AMBIENCE_CONFIG.bowelsCloseFrequencyMultiplier : 1;
  state.nextBowelsTick =
    tick +
    Math.floor(
      randomInt(STORM_AMBIENCE_CONFIG.bowelsMinInterval, STORM_AMBIENCE_CONFIG.bowelsMaxInterval) * scale,
    );
};

const updatePlayer = (player: Player, storms: StormDragonData[], tick: number): void => {
  if (!player?.isValid) return;
  const state = getState(player.id);
  if (
    !STORM_AMBIENCE_CONFIG.enabled ||
    (STORM_AMBIENCE_CONFIG.overworldOnly && player.dimension.id !== "minecraft:overworld")
  ) {
    deactivate(player, state, tick);
    return;
  }

  const nearest = nearestStorm(player, storms);
  if (!nearest || nearest.distSq > DIST.maximum) {
    deactivate(player, state, tick);
    return;
  }

  const { data, distSq } = nearest,
    group = data.group;
  if (!group) {
    deactivate(player, state, tick);
    return;
  }

  if (!state.active || state.stormId !== data.entity.id || state.group !== group) {
    if (state.active) stopAllManaged(player);
    state.active = true;
    state.stormId = data.entity.id;
    state.group = group;
    state.nextTextureTick = tick + randomInt(2 * TPS, 7 * TPS);
    state.nextBowelsTick = tick + randomInt(20 * TPS, 45 * TPS);
    for (const channel of Object.keys(state.channels) as AmbienceChannel[]) {
      state.channels[channel].soundId = undefined;
      state.channels[channel].nextTick = tick + STORM_AMBIENCE_CONFIG.transitionGuardTicks;
    }
  }

  const intensity = actionGap(data);
  updateLoopChannel(player, state, "body", desiredBody(distSq), tick, intensity);
  updateLoopChannel(player, state, "wind", desiredWind(distSq, group), tick, intensity);
  updateLoopChannel(
    player,
    state,
    "whispers",
    distSq > DIST.far && distSq <= DIST.special && (group === "huge" || group === "devour")
      ? SOUNDS.whispers
      : undefined,
    tick,
    intensity,
  );
  updateLoopChannel(
    player,
    state,
    "thunder",
    distSq > DIST.far && distSq <= DIST.special && group === "devour" ? SOUNDS.thunder : undefined,
    tick,
    { min: 8, max: 24 },
  );

  const distance = Math.sqrt(distSq);
  updateTextures(player, state, group, distance, tick, intensity.textureScale);
  updateBowels(player, state, distSq, tick);
};

scheduleInterval(
  "systems/ambient_storm",
  "visual",
  () => {
    const tick = system.currentTick,
      players = cache.players ?? [],
      storms = activeStormData(),
      alive = new Set<string>();
    for (const player of players) {
      if (!player?.isValid) continue;
      alive.add(player.id);
      updatePlayer(player, storms, tick);
    }
    for (const [id, state] of states) {
      if (alive.has(id)) continue;
      state.active = false;
      states.delete(id);
    }
  },
  CHECK_INTERVAL,
);

import { system, world } from "@minecraft/server";
import type { Entity, Player } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import {isPermanentMainStormDeath} from "../core/stormDefeat.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { countRuntimeOperation, profileCallback, setRuntimeGauge } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";

const SCOPE = "systems/stormDeathSky",
  STORE = "decayed:storm_death_sky_v1",
  PARTICLE = "decayed:storm_death_shooting_star";
const ends = new Map<string, number>(),
  recorded = new WeakSet<Entity>(),
  dyingDimensions = new WeakMap<Entity, string>();
let loaded = false,
  dirty = false,
  playerCursor = 0,
  nextBurst = 0;

const setting = (key: string, fallback: number, min: number, max: number): number => {
  const value = Number(Config.get(key, fallback));
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
};
const load = (): boolean => {
  if (loaded) return true;
  let raw;
  try {
    raw = (countRuntimeOperation("dynamicReads"), world.getDynamicProperty(STORE));
  } catch (error) {
    reportCaughtError(SCOPE, "load aftermath", error, { cooldownTicks: 200 });
    return false;
  }
  if (raw !== undefined)
    try {
      if (typeof raw !== "string") throw new TypeError("aftermath storage must be JSON text");
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new TypeError("aftermath storage must be a dimension record");
      for (const [dimension, end] of Object.entries(value)) {
        if (
          !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(dimension) ||
          typeof end !== "number" ||
          !Number.isSafeInteger(end) ||
          end <= 0
        )
          continue;
        ends.set(dimension, end);
      }
    } catch (error) {
      reportCaughtError(SCOPE, "parse aftermath", error, { cooldownTicks: 200 });
    }
  loaded = true;
  return true;
};
const save = (): void => {
  if (!dirty) return;
  try {
    (countRuntimeOperation("dynamicWrites"),
      world.setDynamicProperty(STORE, ends.size ? JSON.stringify(Object.fromEntries(ends)) : undefined));
    dirty = false;
  } catch (error) {
    reportCaughtError(SCOPE, "persist aftermath", error, { cooldownTicks: 200 });
  }
};

export { isPermanentMainStormDeath } from "../core/stormDefeat.js";
const recordDefeat = (entity: Entity): void => {
  if (recorded.has(entity) || Config.get("storm_death_sky.enabled", true) !== true) return;
  const captured = dyingDimensions.get(entity);
  if (entity.isValid ? !isPermanentMainStormDeath(entity) : !captured) return;
  const dimension = entity.isValid ? entity.dimension.id : captured!;
  if (!load()) return;
  const now = world.getAbsoluteTime(),
    duration = Math.round(setting("storm_death_sky.duration_ticks", 72000, 1200, 720000));
  const end = Math.max(ends.get(dimension) ?? 0, now + duration);
  recorded.add(entity);
  if (end !== (ends.get(dimension) ?? 0)) {
    ends.set(dimension, end);
    dirty = true;
    save();
  }
};

const spawnStar = (player: Player): void => {
  const dimension = player.dimension,
    origin = player.location,
    angle = Math.random() * Math.PI * 2,
    radius = 16 + Math.random() * 24;
  const location = {
    x: origin.x + Math.cos(angle) * radius,
    y: Math.min(dimension.heightRange.max - 8, origin.y + 72 + Math.random() * 24),
    z: origin.z + Math.sin(angle) * radius,
  };
  if (location.y < origin.y + 32 || !dimension.isChunkLoaded(location)) return;
  player.spawnParticle(PARTICLE, location);
};

const update = (): void => {
  if (!load()) return;
  const now = world.getAbsoluteTime();
  for (const [dimension, end] of ends)
    if (end <= now) {
      ends.delete(dimension);
      dirty = true;
    }
  save();
  setRuntimeGauge(SCOPE, "retainedEntries", ends.size);
  if (!ends.size || Config.get("storm_death_sky.enabled", true) !== true || system.currentTick < nextBurst)
    return;
  const time = world.getTimeOfDay();
  if (time < 13000 || time > 23000) return;
  nextBurst = system.currentTick + 20 + Math.floor(Math.random() * 41);
  const density = setting("storm_death_sky.density", 1, 0, 3),
    players = cache.players;
  if (!density || !players.length) return;
  const count = Math.floor(density) + (Math.random() < density % 1 ? 1 : 0);
  for (let visited = 0, remaining = 16; visited < Math.min(players.length, 8) && remaining > 0; visited++) {
    const player = players[playerCursor++ % players.length];
    try {
      if (!player?.isValid || !ends.has(player.dimension.id)) continue;
      for (let i = 0; i < count && remaining > 0; i++, remaining--) spawnStar(player);
    } catch (error) {
      reportCaughtError(SCOPE, "spawn player-local shooting star", error, { cooldownTicks: 200 });
    }
  }
  if (playerCursor > 1_000_000) playerCursor %= players.length;
};

world.afterEvents.entityDie.subscribe(
  profileCallback(`${SCOPE}/permanent-defeat`, ({ deadEntity }) => {
    try {
      recordDefeat(deadEntity);
    } catch (error) {
      reportCaughtError(SCOPE, "record permanent main Storm defeat", error, { level: "error" });
    }
  }),
  { entityTypes: ["minecraft:ender_dragon"] },
);
world.afterEvents.entityHealthChanged.subscribe(
  profileCallback(`${SCOPE}/capture-dying-main`, ({ entity, newValue }) => {
    if (newValue > 0) {
      dyingDimensions.delete(entity);
      return;
    }
    try {
      if (isPermanentMainStormDeath(entity)) dyingDimensions.set(entity, entity.dimension.id);
    } catch (error) {
      reportCaughtError(SCOPE, "capture dying main Storm dimension", error);
    }
  }),
  { entityTypes: ["minecraft:ender_dragon"] },
);
scheduleInterval(SCOPE, "visual", update, 20, 30);

import { countRuntimeOperation } from "./RuntimePerformance.js";
import { Entity, system, world } from "@minecraft/server";
import type { Dimension, Scoreboard, ScoreboardIdentity, ScoreboardObjective } from "@minecraft/server";
import { reportCaughtError } from "./diagnostics.js";

type ScoreParticipant = Entity | ScoreboardIdentity | string;

let scoreboardCache: Scoreboard | null = null;
let dimensionCache: Dimension[] = [];
let dimensionCacheTick = -1;
let playerDimensionCache: Dimension[] = [];
let playerDimensionCacheTick = -1;
let overworldCache: Dimension | null = null;
const knownDimensions = new Set<string>(["overworld", "nether", "the_end"]);
export const registerKnownDimension = (id: string): void => {
  knownDimensions.add(id);
  dimensionCacheTick = -1;
};

const currentTick = (): number => {
  try {
    return system.currentTick;
  } catch {
    return -1;
  }
};

/** Lazily resolves the world scoreboard without touching it during early execution. */
export const scoreboard = (): Scoreboard | null => {
  if (scoreboardCache) return scoreboardCache;
  try {
    scoreboardCache = world.scoreboard;
    return scoreboardCache;
  } catch (error) {
    reportCaughtError("core/world", "resolve scoreboard", error, { cooldownTicks: 200 });
    return null;
  }
};

/** Gets or creates a scoreboard objective. Invalid or empty names are rejected. */
export const sbObj = (name: string): ScoreboardObjective | null => {
  if (typeof name !== "string" || !name.trim()) return null;
  const board = scoreboard();
  if (!board) return null;
  try {
    return board.getObjective(name) ?? board.addObjective(name, name);
  } catch (error) {
    reportCaughtError("core/world", `resolve scoreboard objective ${name}`, error, { cooldownTicks: 200 });
    return null;
  }
};

/** Reads an integer score. Missing objectives, participants, and API failures yield zero. */
export const sbGet = (participant: ScoreParticipant | null | undefined, name: string): number => {
  if (!participant) return 0;
  try {
    if (participant instanceof Entity) {
      if (!participant.isValid) return 0;
      const identity = participant.scoreboardIdentity;
      if (!identity) return 0;
      participant = identity;
    }
    if (typeof participant !== "string" && !participant.isValid) return 0;
    const objective = sbObj(name);
    if (!objective) return 0;
    const value = objective.getScore(participant);
    return Number.isFinite(value) ? Math.trunc(value ?? 0) : 0;
  } catch (error) {
    reportCaughtError("core/world", `read scoreboard objective ${name}`, error, { cooldownTicks: 200 });
    return 0;
  }
};

/** Writes a finite integer score and reports API failures. */
export const sbSet = (
  participant: ScoreParticipant | null | undefined,
  name: string,
  value: number,
): boolean => {
  const objective = sbObj(name);
  if (!objective || !participant || !Number.isFinite(value)) return false;
  try {
    objective.setScore(participant, Math.trunc(value));
    return true;
  } catch (error) {
    reportCaughtError("core/world", `write scoreboard objective ${name}`, error, { cooldownTicks: 200 });
    return false;
  }
};

export const sbAdd = (
  participant: ScoreParticipant | null | undefined,
  name: string,
  delta: number,
): boolean => {
  if (!Number.isFinite(delta)) return false;
  return sbSet(participant, name, sbGet(participant, name) + Math.trunc(delta));
};

const addDimension = (output: Dimension[], seen: Set<string>, dimension: Dimension): void => {
  if (seen.has(dimension.id)) return;
  seen.add(dimension.id);
  output.push(dimension);
};

/** Resolves registered dimensions and custom dimensions occupied by players. */
export const dimensions = (): Dimension[] => {
  const tick = currentTick();
  if (tick >= 0 && dimensionCacheTick >= 0 && tick - dimensionCacheTick < 40) return dimensionCache;
  const seen = new Set<string>(),
    discovered: Dimension[] = [];
  for (const id of knownDimensions) {
    try {
      addDimension(discovered, seen, world.getDimension(id));
    } catch (error) {
      reportCaughtError("core/world", `resolve dimension ${id}`, error, { cooldownTicks: 200 });
    }
  }
  try {
    for (const player of (countRuntimeOperation("entityQueries"), world.getAllPlayers()))
      try {
        addDimension(discovered, seen, player.dimension);
      } catch (error) {
        reportCaughtError("core/world", "inspect player dimension", error, { cooldownTicks: 200 });
      }
  } catch (error) {
    reportCaughtError("core/world", "enumerate players for dimensions", error, { cooldownTicks: 200 });
  }
  if (discovered.length === 0 && dimensionCache.length > 0) return dimensionCache;
  dimensionCache = discovered;
  dimensionCacheTick = tick;
  return dimensionCache;
};

/** Returns only dimensions currently occupied by players. */
export const playerDimensions = (): Dimension[] => {
  const tick = currentTick();
  if (tick >= 0 && playerDimensionCacheTick >= 0 && tick - playerDimensionCacheTick < 20)
    return playerDimensionCache;
  const seen = new Set<string>(),
    discovered: Dimension[] = [];
  try {
    for (const player of (countRuntimeOperation("entityQueries"), world.getAllPlayers()))
      try {
        addDimension(discovered, seen, player.dimension);
      } catch (error) {
        reportCaughtError("core/world", "inspect occupied player dimension", error, { cooldownTicks: 200 });
      }
  } catch (error) {
    reportCaughtError("core/world", "enumerate occupied dimensions", error, { cooldownTicks: 200 });
  }
  playerDimensionCache = discovered;
  playerDimensionCacheTick = tick;
  return playerDimensionCache;
};

export const overworld = (): Dimension | null => {
  if (overworldCache) return overworldCache;
  try {
    overworldCache = world.getDimension("overworld");
    return overworldCache;
  } catch (error) {
    reportCaughtError("core/world", "resolve overworld", error, { cooldownTicks: 200 });
    return null;
  }
};

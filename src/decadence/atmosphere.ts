import {world} from "@minecraft/server";
import type {Player} from "@minecraft/server";
import {scheduleInterval} from "../core/Scheduler.js";
import {profileCallback} from "../core/RuntimePerformance.js";
import {hasStormFogPriority} from "../core/fogPriority.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {Config} from "../customComponents/config.js";
import {cache} from "../clusters/cache.js";
import {corruptionOwnership,decadence} from "./runtime.js";
const layer = "decayed_decadence_fog",
  states = new Map<string, { dimension: string; level: number; ash: number }>();
let cursor = 0,
  clock = 0;
export const decadenceAtmosphereDiagnostics = () => [...states].map(([id, state]) => ({ id, ...state }));
const remove = (player: Player): void => {
  player.runCommand(`fog @s remove ${layer}`);
  states.delete(player.id);
};
export const decadenceAtmosphereStrength = (player: Player): number => {
  if (
    !Config.get<boolean>("decadence.enabled", true) ||
    player.dimension.id === "decayed:bowels" ||
    hasStormFogPriority(player.id) ||
    corruptionOwnership.blocked
  )
    return 0;
  const p = player.location,
    x = Math.floor(p.x),
    z = Math.floor(p.z),
    y = Math.floor(p.y);
  for (let depth = 0; depth < 32; depth++) {
    const cell = corruptionOwnership.get(player.dimension.id, { x, y: y - depth, z });
    if (!cell || cell.kind !== 0) continue;
    const colony = decadence.colonies.get(cell.owner);
    if (!colony || colony.dissipating) return 0;
    return Math.min(1, 0.35 + colony.nodes.length / 80);
  }
  return 0;
};
const update = (player: Player): void => {
  if (!player.isValid) return;
  let state = states.get(player.id);
  if (!state || state.dimension !== player.dimension.id) {
    remove(player);
    state = { dimension: player.dimension.id, level: 0, ash: 0 };
    states.set(player.id, state);
  }
  const strength = decadenceAtmosphereStrength(player),
    target = strength ? Math.max(1, Math.ceil(strength * 3)) : 0;
  // Command fog has no air blend duration; three bounded steps soften entry and exit.
  const level =
    hasStormFogPriority(player.id) || player.dimension.id === "decayed:bowels"
      ? 0
      : state.level + Math.sign(target - state.level);
  if (level !== state.level) {
    player.runCommand(`fog @s remove ${layer}`);
    if (level) player.runCommand(`fog @s push decayed:decadence_fog_${level} ${layer}`);
    state.level = level;
  }
  if (strength && clock - state.ash >= Math.round(80 - 40 * strength)) {
    const p = player.location;
    if (player.dimension.isChunkLoaded(p)) {
      player.dimension.spawnParticle("decayed:decadence_ash", { x: p.x, y: p.y + 3, z: p.z });
      state.ash = clock;
    }
  }
};
world.afterEvents.playerDimensionChange.subscribe(
  profileCallback("decadence/atmosphere-dimension", ({ player }) => {
    try {
      remove(player);
    } catch (error) {
      reportCaughtError("decadence/atmosphere", "clear dimension fog", error);
    }
  }),
);
world.afterEvents.playerLeave.subscribe(
  profileCallback("decadence/atmosphere-leave", ({ playerId }) => states.delete(playerId)),
);
scheduleInterval(
  "decadence/atmosphere",
  "visual",
  () => {
    clock += 5;
    const players = cache.players;
    for (let i = 0; i < Math.min(4, players.length); i++) {
      const player = players[cursor++ % players.length];
      try {
        update(player);
      } catch (error) {
        reportCaughtError("decadence/atmosphere", "update local atmosphere", error, { cooldownTicks: 100 });
      }
    }
  },
  5,
);

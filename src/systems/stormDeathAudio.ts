import {world} from "@minecraft/server";
import type {Dimension,Entity,Vector3} from "@minecraft/server";
import {isPermanentMainStormDeath} from "../core/stormDefeat.js";
import {scheduleTimeout} from "../core/Scheduler.js";
import {profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";

export const STORM_DEATH_SOUND = "mob.wither_storm.storm_death";
const SCOPE = "systems/stormDeathAudio";
const pending = new WeakMap<Entity, { dimension: Dimension; location: Vector3 }>(),
  played = new WeakSet<Entity>();

export const playStormDeathSound = (entity: Entity): void => {
  if (played.has(entity) || pending.has(entity) || !isPermanentMainStormDeath(entity)) return;
  const snapshot = { dimension: entity.dimension, location: { ...entity.location } };
  pending.set(entity, snapshot);
  // Let queued death cleanup finish; retain the origin if core defeat removes the owner.
  scheduleTimeout(
    SCOPE,
    "critical",
    () => {
      if (pending.get(entity) !== snapshot) return;
      pending.delete(entity);
      if (entity.isValid && !isPermanentMainStormDeath(entity)) return;
      played.add(entity);
      try {
        for (const player of snapshot.dimension.getPlayers({
          location: snapshot.location,
          maxDistance: 1060,
        })) {
          try {
            player.playSound(STORM_DEATH_SOUND, { volume: 1, pitch: 1 });
          } catch (error) {
            reportCaughtError(SCOPE, "play death sound for nearby player", error, { cooldownTicks: 20 });
          }
        }
      } catch (error) {
        reportCaughtError(SCOPE, "find death sound listeners", error, { cooldownTicks: 20 });
      }
    },
    2,
  );
};

world.afterEvents.entityHealthChanged.subscribe(
  profileCallback(`${SCOPE}/health`, ({ entity, newValue }) => {
    if (newValue > 0) {
      pending.delete(entity);
      return;
    }
    try {
      playStormDeathSound(entity);
    } catch (error) {
      reportCaughtError(SCOPE, "capture dying Storm sound", error);
    }
  }),
  { entityTypes: ["minecraft:ender_dragon"] },
);
world.afterEvents.entityDie.subscribe(
  profileCallback(`${SCOPE}/death`, ({ deadEntity }) => {
    try {
      playStormDeathSound(deadEntity);
    } catch (error) {
      reportCaughtError(SCOPE, "queue Storm death sound", error);
    }
  }),
  { entityTypes: ["minecraft:ender_dragon"] },
);

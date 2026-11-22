import {EntityDamageCause,system,world} from "@minecraft/server";
import type {Dimension,Entity,Vector3} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {getSchedulerHealth,scheduleInterval} from "../core/Scheduler.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {profileCallback} from "../core/RuntimePerformance.js";
import {queueTerrainCorruption} from "../content/tainted.js";
import type {MobTerrainCue} from "../content/tainted.js";
import {distanceSquared,sicknessMobTypes} from "./rules.js";
import {sickenedMobType} from "./infection.js";

const types = new Set([...sicknessMobTypes.values(), "decayed:withered_human", "decayed:withered_villager"]),
  tracked = new Map<string, Entity>(),
  next = new WeakMap<Entity, number>(),
  hurtAt = new WeakMap<Entity, number>();
const positions = new Map<string, { dimension: Dimension; location: Vector3 }>();
const fatalHits = new WeakMap<Entity, { dimension: Dimension; location: Vector3 }>();
let cursor = 0;
export const enrollWitheredTerrain = (entity: Entity): void => {
  if (entity.isValid && types.has(entity.typeId) && (tracked.has(entity.id) || tracked.size < 256)) {
    tracked.set(entity.id, entity);
    positions.set(entity.id, { dimension: entity.dimension, location: entity.location });
  }
};
const queue = (dimension: Dimension, p: Vector3, radius: number, cue: MobTerrainCue): boolean =>
  queueTerrainCorruption(dimension, { x: p.x, y: Math.floor(p.y) - 1, z: p.z }, radius, true, cue, true);
const blood = (dimension: Dimension, p: Vector3): void => {
  try {
    const location = { x: p.x, y: p.y + 0.5, z: p.z };
    if (dimension.isChunkLoaded(location)) dimension.spawnParticle("decayed:withered_blood", location);
  } catch (error) {
    reportCaughtError("biology/witheredTerrain", "spawn falling blood", error);
  }
};
export const witheredTerrainHurt = (entity: Entity): void => {
  if (
    !entity.isValid ||
    (!types.has(entity.typeId) && !sickenedMobType(entity.typeId)) ||
    (entity.getComponent("minecraft:health")?.currentValue ?? 1) <= 0 ||
    (hurtAt.get(entity) ?? -Infinity) + 40 > system.currentTick
  )
    return;
  if (types.has(entity.typeId)) enrollWitheredTerrain(entity);
  blood(entity.dimension, entity.location);
  hurtAt.set(entity, system.currentTick);
  try {
    queue(entity.dimension, entity.location, 2, "hurt");
  } catch (error) {
    reportCaughtError("biology/witheredTerrain", "queue wounded trail", error);
  }
};
world.beforeEvents.entityHurt?.subscribe(
  profileCallback("biology/witheredTerrain/snapshot", ({ hurtEntity, damageSource, damage }) => {
    try {
      enrollWitheredTerrain(hurtEntity);
      if (
        sickenedMobType(hurtEntity.typeId) &&
        damage > 0 &&
        [EntityDamageCause.entityAttack, EntityDamageCause.projectile].includes(damageSource.cause) &&
        (hurtEntity.getComponent("minecraft:health")?.currentValue ?? Infinity) <= damage
      )
        fatalHits.set(hurtEntity, { dimension: hurtEntity.dimension, location: hurtEntity.location });
    } catch (error) {
      reportCaughtError("biology/witheredTerrain", "remember death position", error);
    }
  }),
);
world.afterEvents.entityDie.subscribe(
  profileCallback("biology/witheredTerrain/death", ({ deadEntity }) => {
    if (sickenedMobType(deadEntity.typeId)) {
      const snapshot = fatalHits.get(deadEntity);
      fatalHits.delete(deadEntity);
      if (snapshot && (hurtAt.get(deadEntity) ?? -Infinity) + 40 <= system.currentTick)
        try {
          blood(snapshot.dimension, snapshot.location);
          queue(snapshot.dimension, snapshot.location, 2, "hurt");
        } catch (error) {
          reportCaughtError("biology/witheredTerrain", "queue fatal hit patch", error);
        }
      return;
    }
    if (!types.has(deadEntity.typeId)) return;
    try {
      let snapshot = positions.get(deadEntity.id);
      if (deadEntity.isValid) snapshot = { dimension: deadEntity.dimension, location: deadEntity.location };
      if (snapshot) {
        blood(snapshot.dimension, snapshot.location);
        queue(snapshot.dimension, snapshot.location, 2, "death");
      }
    } catch (error) {
      reportCaughtError("biology/witheredTerrain", "queue death patch", error);
    } finally {
      tracked.delete(deadEntity.id);
      positions.delete(deadEntity.id);
    }
  }),
);
scheduleInterval(
  "biology/witheredTerrain",
  "background",
  () => {
    if (getSchedulerHealth().pressure >= 2) return;
    const entities = [...tracked.values()];
    for (let i = 0; i < Math.min(8, entities.length); i++) {
      const entity = entities[cursor++ % entities.length];
      try {
        if (!entity.isValid) {
          tracked.delete(entity.id);
          positions.delete(entity.id);
          continue;
        }
        if (
          (next.get(entity) ?? 0) > system.currentTick ||
          !(cache.players ?? []).some(
            (player) =>
              player.isValid &&
              player.dimension.id === entity.dimension.id &&
              distanceSquared(player.location, entity.location) <= 48 * 48,
          )
        )
          continue;
        const velocity = entity.getVelocity(),
          running = entity.isSprinting || Math.hypot(velocity.x, velocity.z) > 0.12,
          moving = Math.hypot(velocity.x, velocity.z) > 0.02;
        enrollWitheredTerrain(entity);
        if (queue(entity.dimension, entity.location, 1, "footstep"))
          next.set(entity, system.currentTick + (running ? 10 : moving ? 40 : 100));
      } catch (error) {
        reportCaughtError("biology/witheredTerrain", "queue movement trail", error, { cooldownTicks: 100 });
      }
    }
  },
  10,
);

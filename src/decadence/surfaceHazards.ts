import {EntityDamageCause,Player} from "@minecraft/server";
import type {BlockCustomComponent,Dimension,Entity,Vector3} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {Config} from "../customComponents/config.js";
import {scheduleInterval,getSchedulerHealth} from "../core/Scheduler.js";
import {gameplayTick,gameplayClockPaused} from "../core/GameplayClock.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {DecadenceContactLimits,SOLIDIFIED_DECADENCE} from "./ecology.js";
const limits = new DecadenceContactLimits(),
  contacts = new Map<string, Entity>();
let playerCursor = 0;
export const conversionParticles = {
  commits: 0,
  attempts: 0,
  emitted: 0,
  distanceCulled: 0,
  budgetSuppressed: 0,
  unavailable: 0,
  nativeFailures: 0,
};
let conversionTick = -1,
  conversionEmitted = 0,
  radiationEmitted = 0,
  emitted = 0;
export const emitDecadenceParticle = (
  dimension: Dimension,
  pos: Vector3,
  id: string,
  committed = true,
): void => {
  const decay = id === "decayed:block_decay",
    conversion = decay && committed;
  if (conversion) {
    conversionParticles.commits++;
    conversionParticles.attempts++;
  }
  try {
    if (
      !cache.players.some(
        (player) =>
          player.isValid &&
          player.dimension.id === dimension.id &&
          (player.location.x - pos.x) ** 2 +
            (player.location.y - pos.y) ** 2 +
            (player.location.z - pos.z) ** 2 <=
            4096,
      )
    ) {
      if (conversion) conversionParticles.distanceCulled++;
      return;
    }
    const tick = gameplayTick(),
      pressure = getSchedulerHealth().pressure,
      limit = Math.max(1, Math.min(16, Number(Config.get("decadence.particle_limit", 4)) || 4));
    if (conversionTick !== tick) {
      conversionTick = tick;
      conversionEmitted = 0;
      radiationEmitted = 0;
      emitted = 0;
    }
    if (
      decay
        ? conversion
          ? conversionEmitted >= limit
          : radiationEmitted >= 8
        : pressure >= 2 || emitted >= limit - 1
    ) {
      if (conversion) conversionParticles.budgetSuppressed++;
      return;
    }
    if (!dimension.isChunkLoaded(pos)) {
      if (conversion) conversionParticles.unavailable++;
      return;
    }
    // The authored block-decay emitter offsets its shape one block downward.
    dimension.spawnParticle(id, decay ? { ...pos, y: pos.y + 1 } : pos);
    emitted++;
    if (decay) {
      if (conversion) conversionEmitted++;
      else radiationEmitted++;
    }
    if (conversion) conversionParticles.emitted++;
  } catch (error) {
    if (conversion) conversionParticles.nativeFailures++;
    reportCaughtError("decadence/feedback", "emit surface effect", error);
  }
};
export const solidifiedDecadenceComponent: BlockCustomComponent = {
  onStepOn: ({ entity }) => {
    if (!entity?.isValid) return;
    contacts.delete(entity.id);
    if (contacts.size >= 128) contacts.delete(contacts.keys().next().value!);
    contacts.set(entity.id, entity);
  },
};
scheduleInterval(
  "decadence/surface-contact",
  "gameplay",
  () => {
    if (gameplayClockPaused()) return;
    const tick = gameplayTick();
    limits.prune(tick);
    for (let n = 0, count = Math.min(32, contacts.size); n < count; n++) {
      const [id, entity] = contacts.entries().next().value!;
      contacts.delete(id);
      try {
        if (
          !entity.isValid ||
          !entity.getComponent("minecraft:health") ||
          (entity instanceof Player &&
            ["creative", "spectator"].includes(String(entity.getGameMode()).toLowerCase()))
        )
          continue;
        const p = entity.location,
          at = { x: Math.floor(p.x), y: Math.floor(p.y - 0.05), z: Math.floor(p.z) };
        if (!entity.dimension.isChunkLoaded(at)) continue;
        if (entity.dimension.getBlock(at)?.typeId !== SOLIDIFIED_DECADENCE) continue;
        contacts.set(id, entity);
        const due = limits.contact(
            id,
            tick,
            Number(Config.get("decadence.solidified_damage_interval", 20)),
            Number(Config.get("decadence.solidified_impact_interval", 10)),
          ),
          surface = { x: at.x + 0.5, y: at.y + 1.05, z: at.z + 0.5 };
        if (due.damage)
          entity.applyDamage(Number(Config.get("decadence.solidified_damage", 2)), {
            cause: EntityDamageCause.wither,
          });
        if (due.impact) {
          const velocity = entity.getVelocity();
          if (velocity.x ** 2 + velocity.z ** 2 > 0.001)
            emitDecadenceParticle(entity.dimension, surface, "decayed:debris_break");
        }
      } catch (error) {
        reportCaughtError("decadence/contact", "check standing entity", error);
      }
    }
    const interval = Math.max(20, Number(Config.get("decadence.solidified_aura_interval", 80)));
    if (tick % interval >= 5 || !cache.players.length) return;
    for (let n = 0; n < Math.min(4, cache.players.length); n++)
      try {
        const player = cache.players[playerCursor++ % cache.players.length];
        if (!player.isValid) continue;
        const p = player.location,
          dimension = player.dimension;
        for (const offset of [0, 2, -2]) {
          const at = { x: Math.floor(p.x) + offset, y: Math.floor(p.y - 0.05), z: Math.floor(p.z) };
          if (dimension.isChunkLoaded(at) && dimension.getBlock(at)?.typeId === SOLIDIFIED_DECADENCE)
            emitDecadenceParticle(
              dimension,
              { x: at.x + 0.5, y: at.y + 1.6, z: at.z + 0.5 },
              "decayed:decay_aura_commanded",
            );
        }
      } catch (error) {
        reportCaughtError("decadence/aura", "sample nearby surface", error);
      }
  },
  5,
);

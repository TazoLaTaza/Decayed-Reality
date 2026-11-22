import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { EquipmentSlot,EntityDamageCause,system,world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getSchedulerHealth,scheduleInterval,scheduleTimeout } from "../core/Scheduler.js";
import { Config } from "../customComponents/config.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { distanceSquared,sicknessMobTypes } from "./rules.js";
import {SICKNESS_OWNER} from "../core/stormEncounterIdentity.js";
import {enrollWitheredTerrain,witheredTerrainHurt} from "./witheredTerrain.js";
import { addSicknessExposure,canSickenMob,sicknessEnabled,updateSickness } from "./sickness.js";
import {infectionProgress,infectionMovement,phaseReplacementChances,sickenedMobType} from "./infection.js";
import {queueTerrainCorruption} from "../content/tainted.js";
const types = sicknessMobTypes;
const witheredMobs = new Set([...types.values(), "decayed:withered_villager"]);
const sick = new Map<string, Entity>();
const sickened = new Map<string, Entity>(),
  infectionLast = new WeakMap<Entity, number>(),
  trailLast = new WeakMap<Entity, { x: number; y: number; z: number }>();
let infectionCursor = 0;
const susceptible = new Map<string, Entity>(),
  lastSickness = new WeakMap<Entity, number>();
const aggressionEntities = new Map<string, Entity>();
let cursor = 0,
  particleCursor = 0,
  mobCursor = 0,
  discoveryCursor = 0;
const enroll = (e: Entity): void => {
  if (!e.isValid) return;
  if (sickenedMobType(e.typeId)) {
    if (sickened.has(e.id) || sickened.size < 256) {
      sickened.set(e.id, e);
      if (!infectionLast.has(e)) infectionLast.set(e, system.currentTick);
    }
    return;
  }
  enrollWitheredTerrain(e);
  if (types.has(e.typeId)) {
    if (susceptible.size >= 256) {
      const oldest = susceptible.keys().next().value;
      if (oldest) susceptible.delete(oldest);
    }
    if (susceptible.size < 256) {
      susceptible.set(e.id, e);
      if (!lastSickness.has(e)) lastSickness.set(e, system.currentTick);
    }
    return;
  }
  if (!witheredMobs.has(e.typeId)) return;
  if (sick.size < 256) sick.set(e.id, e);
  if (aggressionEntities.size < 1024) aggressionEntities.set(e.id, e);
};
world.afterEvents.entitySpawn.subscribe(
  profileCallback("biology/mobs/event:EntitySpawnAfterEventSignal", ({ entity, cause }) => {
    enroll(entity);
    if (String(cause) === "Spawned" && types.has(entity.typeId) && sicknessEnabled()) replaceNatural(entity);
  }),
);
world.afterEvents.entityLoad.subscribe(
  profileCallback("biology/mobs/event:EntityLoadAfterEventSignal", ({ entity }) => enroll(entity)),
);
world.afterEvents.entityRemove.subscribe(
  profileCallback("biology/mobs/event:EntityRemoveAfterEventSignal", ({ removedEntityId }) => {
    const entity = sickened.get(removedEntityId);
    if (entity) infectionLast.delete(entity);
    sickened.delete(removedEntityId);
  }),
);
const sicknessParticle = (entity: Entity): void => {
  try {
    if (!entity.isValid) return;
    const dimension = entity.dimension,
      p = entity.location,
      location = { x: p.x, y: p.y + 0.6, z: p.z };
    if (dimension.isChunkLoaded(location)) dimension.spawnParticle("decayed:wither_sickness", location);
  } catch (error) {
    if (entity.isValid && !(error instanceof Error && error.name === "LocationInUnloadedChunkError"))
      reportCaughtError("biology/mobs", "sickness particle", error);
  }
};
const convert = (entity: Entity, spores = false, fullyWithered = false): boolean => {
  const source = sickenedMobType(entity.typeId) ?? entity.typeId,
    target = fullyWithered
      ? types.get(source)
      : types.has(source)
        ? "decayed:sickened_" + source.slice(10)
        : undefined;
  if (
    !target ||
    !entity.isValid ||
    (!sickenedMobType(entity.typeId) && !canSickenMob(entity)) ||
    entity.hasTag("decayed:protected") ||
    entity.getComponent("minecraft:tameable")?.isTamed ||
    entity.getComponent("minecraft:leashable")?.isLeashed ||
    entity.getComponent("minecraft:rideable")?.getRiders().length
  )
    return false;
  const baby = !!entity.getComponent("minecraft:is_baby");
  const variant = entity.getComponent("minecraft:variant")?.value;
  const health = entity.getComponent("minecraft:health"),
    equipment = entity.getComponent("minecraft:equippable");
  if (health && health.currentValue <= 0) return false;
  const items = Object.values(EquipmentSlot).map((slot) => ({ slot, item: equipment?.getEquipment(slot) }));
  let replacement: Entity | undefined,
    committed = false;
  try {
    replacement = entity.dimension.spawnEntity(target, entity.location);
    replacement.setRotation(entity.getRotation());
    replacement.nameTag = entity.nameTag;
    if (!fullyWithered) {
      if (baby) replacement.triggerEvent("decayed:as_baby");
      if (typeof variant === "number" && variant >= 0 && variant < 32)
        replacement.triggerEvent("decayed:variant_" + variant);
      const color = entity.getComponent("minecraft:color")?.value;
      if (typeof color === "number" && color >= 0 && color < 16)
        replacement.triggerEvent("decayed:color_" + color);
      for (const key of ["minecraft:climate_variant", "minecraft:sound_variant"]) {
        const value = entity.getProperty(key);
        if (value !== undefined && replacement.getProperty(key) !== undefined)
          replacement.setProperty(key, value);
      }
      replacement.setDynamicProperty("decayed:infection_age", 0);
      replacement.setProperty("decayed:infection", 0);
    }
    if (fullyWithered && source === "minecraft:wolf") {
      replacement.triggerEvent(baby ? "minecraft:entity_born" : "minecraft:spawn_adult");
      replacement.setProperty("decayed:appearance", Math.random() < 0.5 ? 0 : 1);
    }
    const babyEvents: Record<string, string> = {
      "minecraft:cat": "minecraft:as_baby",
      "minecraft:chicken": "minecraft:entity_born",
      "minecraft:cow": "minecraft:as_baby",
      "minecraft:pig": "minecraft:entity_born",
      "minecraft:sheep": "minecraft:as_baby",
    };
    const adultEvents: Record<string, string> = {
      "minecraft:cat": "minecraft:as_adult",
      "minecraft:chicken": "minecraft:spawn_adult",
      "minecraft:cow": "minecraft:as_adult",
      "minecraft:pig": "minecraft:spawn_adult",
      "minecraft:sheep": "minecraft:as_adult",
    };
    const animalEvent = fullyWithered ? (baby ? babyEvents : adultEvents)[source] : undefined;
    if (animalEvent) {
      replacement.triggerEvent(animalEvent);
      replacement.setProperty(
        "decayed:appearance",
        typeof variant === "number" && source === "minecraft:cat"
          ? Math.abs(variant) % 2
          : Math.random() < 0.5
            ? 0
            : 1,
      );
      replacement.setProperty("decayed:transform_anim", true);
      const spawned = replacement;
      scheduleTimeout(
        "biology/animal-transform",
        "background",
        () => {
          if (spawned.isValid)
            try {
              spawned.setProperty("decayed:transform_anim", false);
            } catch {}
        },
        16,
      );
    }
    const nextHealth = replacement.getComponent("minecraft:health");
    if (health && nextHealth)
      nextHealth.setCurrentValue(
        Math.max(1, (nextHealth.effectiveMax * health.currentValue) / health.effectiveMax),
      );
    const nextEquipment = replacement.getComponent("minecraft:equippable");
    for (const { slot, item } of items)
      if (item) {
        if (!nextEquipment?.setEquipment(slot, item)) throw new Error("Unable to preserve equipment");
      }
    const owner = entity.getDynamicProperty(SICKNESS_OWNER);
    if (typeof owner === "string") replacement.setDynamicProperty(SICKNESS_OWNER, owner);
    replacement.addTag("decayed:natural_sickness");
    if (spores || entity.hasTag("decayed:spore_origin")) replacement.addTag("decayed:spore_origin");
    entity.remove();
    committed = true;
    susceptible.delete(entity.id);
    sickened.delete(entity.id);
    enroll(replacement);
    replacement.dimension.spawnParticle("decayed:withered_smoke", replacement.location);
    return true;
  } catch (error) {
    if (!committed && replacement?.isValid) replacement.remove();
    reportCaughtError("biology/mobs", "convert eligible wild mob", error);
    return committed;
  }
};
export { convert as convertWitheredMob };
const replaceNatural = (entity: Entity): void => {
  if (!entity.isValid) return;
  try {
    let phase = 0,
      owner: Entity | undefined;
    for (const storm of (cache.mainStormDragons ?? []).slice(0, 16)) {
      if (
        !storm.isValid ||
        storm.dimension.id !== entity.dimension.id ||
        (storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
        distanceSquared(storm.location, entity.location) > 128 * 128
      )
        continue;
      const cycle = storm.getProperty("decayed:storm_cycles"),
        stage = storm.getProperty("decayed:storm_phases");
      if (cycle !== "destroyer" && cycle !== "charged" && cycle !== "devour") continue;
      const variant = storm.getComponent("minecraft:variant")?.value ?? 0,
        value =
          stage === "phase_devour" || stage === "phase5_5"
            ? 5.5
            : variant >= 3 && variant <= 6
              ? 4 + (variant - 1) / 10
              : variant >= 7 && variant <= 12
                ? 5 + (variant - 7) / 10
                : 0;
      if (value > phase) {
        phase = value;
        owner = storm;
      }
    }
    const chance = phaseReplacementChances(phase);
    if (!owner || !chance.withered) return;
    const withered = Math.random() < chance.withered;
    if (withered || Math.random() < chance.sickened) {
      const identity = owner.getDynamicProperty("decayed:decadence_storm_id") ?? owner.id,
        previous = entity.getDynamicProperty(SICKNESS_OWNER);
      if (typeof identity === "string") entity.setDynamicProperty(SICKNESS_OWNER, identity);
      if (!convert(entity, false, withered) && entity.isValid)
        entity.setDynamicProperty(SICKNESS_OWNER, previous);
    }
  } catch (error) {
    reportCaughtError("biology/mobs", "replace natural phase spawn", error);
  }
};
scheduleInterval(
  "biology/sickened",
  "gameplay",
  () => {
    const tracked = [...sickened.values()];
    for (let i = 0; i < Math.min(8, tracked.length); i++) {
      const entity = tracked[infectionCursor++ % tracked.length];
      try {
        if (!entity.isValid) {
          sickened.delete(entity.id);
          continue;
        }
        const last = infectionLast.get(entity) ?? system.currentTick;
        infectionLast.set(entity, system.currentTick);
        if (!sicknessEnabled() || !entity.dimension.isChunkLoaded(entity.location)) continue;
        const raw = entity.getDynamicProperty("decayed:infection_age"),
          age =
            (typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, raw) : 0) +
            Math.min(1200, Math.max(0, system.currentTick - last));
        entity.setDynamicProperty("decayed:infection_age", age);
        const duration = Number(Config.get("sickness.sickened_duration_ticks", 6600)),
          progress = infectionProgress(age, duration);
        if (entity.getProperty("decayed:infection") !== progress)
          entity.setProperty("decayed:infection", progress);
        if (progress >= 1) {
          convert(entity, false, true);
          continue;
        }
        const multiplier = (key: string, fallback: number) => {
          const value = Config.get(key, fallback);
          return typeof value === "number" && Number.isFinite(value)
            ? Math.max(0.05, Math.min(1, value))
            : fallback;
        };
        const movement = entity.getComponent("minecraft:movement");
        const configuredRate = Number(Config.get("sickness.mob_particle_rate", 1)),
          particleRate =
            Math.max(0, Math.min(2, Number.isFinite(configuredRate) ? configuredRate : 1)) *
            Math.min(1, 32 / Math.max(1, sickened.size));
        if (Math.abs(Number(entity.getProperty("decayed:sickness_particle_rate")) - particleRate) > 0.01) {
          countRuntimeOperation("propertyWrites");
          entity.setProperty("decayed:sickness_particle_rate", particleRate);
        }
        if (movement) {
          const early = multiplier("sickness.movement_early", 0.9),
            middle = Math.min(early, multiplier("sickness.movement_middle", 0.6)),
            late = Math.min(middle, multiplier("sickness.movement_late", 0.25)),
            speed = movement.defaultValue * infectionMovement(progress, early, middle, late);
          if (Math.abs(movement.currentValue - speed) > 0.001) movement.setCurrentValue(speed);
        }
        if (getSchedulerHealth().pressure >= 2) continue;
        countRuntimeOperation("entityQueries");
        for (const target of entity.dimension.getEntities({
          location: entity.location,
          maxDistance: 3,
          closest: 4,
          families: ["mob"],
        }))
          if (types.has(target.typeId)) addSicknessExposure(target, 100, "sickened-proximity", entity);
        const previous = trailLast.get(entity),
          p = entity.location;
        if (!previous || distanceSquared(previous, p) >= 9) {
          if (
            queueTerrainCorruption(
              entity.dimension,
              { x: p.x, y: Math.floor(p.y) - 1, z: p.z },
              0,
              true,
              "sickened",
              true,
            )
          )
            trailLast.set(entity, { ...p });
        }
      } catch (error) {
        reportCaughtError("biology/mobs", "advance sickened infection", error);
      }
    }
  },
  20,
);
scheduleInterval(
  "biology/mobs",
  "background",
  () => {
    for (const [id, e] of sick) if (!e.isValid) sick.delete(id);
    if (!sicknessEnabled() || getSchedulerHealth().pressure >= 2) return;
    const tracked = [...sick.values()];
    for (let i = 0; i < Math.min(4, tracked.length); i++) {
      const e = tracked[particleCursor++ % tracked.length];
      sicknessParticle(e);
    }
    const players = cache.players ?? [],
      player = players.length ? players[cursor++ % players.length] : undefined;
    if (!player?.isValid) return;
    try {
      const cell = Math.floor(discoveryCursor++ / Math.max(1, players.length)) % 9,
        location = {
          x: player.location.x + ((cell % 3) - 1) * 16,
          y: player.location.y,
          z: player.location.z + (Math.floor(cell / 3) - 1) * 16,
        };
      const candidates =
        (countRuntimeOperation("entityQueries"),
        player.dimension.getEntities({ location, maxDistance: 14, closest: 16, families: ["mob"] }));
      for (const entity of candidates) enroll(entity);
    } catch (error) {
      reportCaughtError("biology/mobs", "bounded infection", error);
    }
  },
  100,
);
scheduleInterval(
  "biology/mobSickness",
  "gameplay",
  () => {
    if (!sicknessEnabled()) return;
    const tracked = [...susceptible.values()],
      players = cache.players ?? [];
    for (let index = 0; index < Math.min(8, tracked.length); index++) {
      const entity = tracked[mobCursor++ % tracked.length];
      try {
        if (
          !entity.isValid ||
          !canSickenMob(entity) ||
          !players.some(
            (player) =>
              player.isValid &&
              player.dimension.id === entity.dimension.id &&
              distanceSquared(player.location, entity.location) <= 48 * 48,
          )
        ) {
          susceptible.delete(entity.id);
          lastSickness.delete(entity);
          continue;
        }
        const elapsed = Math.min(
          1200,
          Math.max(0, system.currentTick - (lastSickness.get(entity) ?? system.currentTick)),
        );
        lastSickness.set(entity, system.currentTick);
        updateSickness(entity, elapsed);
        const age = entity.getDynamicProperty("decayed:sickness_age");
        const configured = Config.get("sickness.mob_conversion_ticks", 3600);
        const duration =
          typeof configured === "number" && Number.isFinite(configured) && configured > 0 ? configured : 3600;
        if (typeof age === "number" && age >= duration) convert(entity);
        else if (
          typeof age === "number" &&
          age > duration * 0.7 &&
          getSchedulerHealth().pressure < 2 &&
          Math.random() < 0.08
        ) {
          sicknessParticle(entity);
          if (Math.random() < 0.08)
            entity.dimension.playSound("mob.zombie.say", entity.location, { pitch: 0.7, volume: 0.25 });
        }
      } catch (error) {
        reportCaughtError("biology/mobs", "update persistent mob sickness", error);
      }
    }
  },
  20,
);
world.afterEvents.entityHurt.subscribe(
  profileCallback("biology/mobs/event:EntityHurtAfterEventSignal", ({ hurtEntity, damageSource, damage }) => {
    if (
      damage > 0 &&
      [EntityDamageCause.entityAttack, EntityDamageCause.projectile].includes(damageSource.cause)
    )
      witheredTerrainHurt(hurtEntity);
    const attacker = damageSource.damagingEntity;
    if (!attacker || (!witheredMobs.has(attacker.typeId) && !sickenedMobType(attacker.typeId))) return;
    if (hurtEntity.typeId === "minecraft:player" && attacker.hasTag("decayed:spore_origin")) return;
    try {
      addSicknessExposure(hurtEntity, 100, "sickened-attack", attacker);
    } catch (error) {
      reportCaughtError("biology/mobs", "infectious attack", error);
    }
  }),
);
world.afterEvents.entitySpawn.subscribe(
  profileCallback("biology/mobs/event:EntitySpawnAfterEventSignal", ({ entity, cause }) => {
    if (
      String(cause) === "Transformed" &&
      (types.has(entity.typeId) || entity.typeId === "minecraft:villager_v2")
    )
      (countRuntimeOperation("dynamicWrites"), entity.setDynamicProperty("decayed:sickness_cured", true));
  }),
);

const AGGRESSION_BUDGET = 96;
const aggressionMode = new Map<string, boolean>();
let aggressionCursor = 0;
const isControlled = (entity: Entity): boolean =>
  entity.hasTag("controlled") ||
  entity.hasTag("decayed:controlled") ||
  (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty("decayed:controlled")) === true;
scheduleInterval(
  "biology/witheringAggression",
  "gameplay",
  () => {
    const tracked = [...aggressionEntities.values()];
    if (!tracked.length) return;
    for (let i = 0; i < Math.min(AGGRESSION_BUDGET, tracked.length); i++) {
      const entity = tracked[aggressionCursor++ % tracked.length];
      try {
        if (!entity.isValid) {
          aggressionEntities.delete(entity.id);
          aggressionMode.delete(entity.id);
          continue;
        }
        const aggressive = isControlled(entity) || entity.hasTag("decayed:outbreak_encounter");
        if (aggressionMode.get(entity.id) === aggressive) continue;
        entity.triggerEvent(aggressive ? "decayed:storm_aggression_on" : "decayed:storm_aggression_off");
        aggressionMode.set(entity.id, aggressive);
      } catch (error) {
        reportCaughtError("biology/mobs", "update withered aggression", error, { cooldownTicks: 80 });
      }
    }
  },
  20,
);

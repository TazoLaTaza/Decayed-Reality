import { system, world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { distanceSquared } from "./rules.js";
import { canSickenMob, sicknessEnabled, updateSickness } from "./sickness.js";

const HUMAN = "decayed:endertown_human", WITHERED = "decayed:withered_human";
const SICKNESS_AGE = "decayed:sickness_age", DURATION = 3600, SHAKE_START = 3400;
const APPEARANCE = "decayed:human_identity", OUTFIT = "decayed:human_outfit";
const COMMON_VARIANTS = 10, CUSTOM_START = 11;
const NEAR_RADIUS_SQUARED = 3.5 * 3.5, GROUP_ALERT_RADIUS_SQUARED = 12 * 12;
const HUMAN_SKIN_TO_VARIANT = new Map<number, number>([[1,1],[2,2],[3,3],[16,4],[4,5],[5,6],[9,7],[10,8],[17,10]]);
const NAME_TO_VARIANT = new Map<string, number>([["aiden",1],["maya",2],["gill",3],["radar",4],["ivy",5],["lydia",6],["owen",7],["sigge",8],["butcher",9],["fangirl",10]]);
const humans = new Map<string, Entity>(), withered = new Map<string, Entity>();
const last = new WeakMap<Entity, number>(), aggression = new Map<string, number>();
let humanCursor = 0, witheredCursor = 0;

const nearPlayer = (entity: Entity, distance: number): boolean => entity.dimension.getPlayers({ location: entity.location, maxDistance: distance, closest: 1 }).length > 0;
const register = (entity: Entity): void => {
  if (entity.typeId === HUMAN && canSickenMob(entity)) {
    if (humans.size < 256) humans.set(entity.id, entity);
    if (!last.has(entity)) last.set(entity, system.currentTick);
  } else if (entity.typeId === WITHERED) {
    if (withered.size < 256) withered.set(entity.id, entity);
    if (entity.getDynamicProperty("decayed:human_initialized") !== true) {
      if (entity.getProperty("decayed:spawn_variant_ready") === true) entity.setDynamicProperty("decayed:human_initialized", true);
      else initialize(entity);
    }
    if (!aggression.has(entity.id)) entity.triggerEvent("decayed:calm");
  }
};
const randomIdentity = (): number => {
  const roll = Math.random();
  return roll < 0.01 ? CUSTOM_START + Math.floor(Math.random() * 5) : roll < 0.03 ? 0 : 1 + Math.floor(Math.random() * COMMON_VARIANTS);
};
const initialize = (entity: Entity, identity = randomIdentity()): void => {
  entity.setProperty(APPEARANCE, identity);
  entity.setProperty(OUTFIT, identity === 0 ? Math.floor(Math.random() * 3) : identity < CUSTOM_START ? Math.floor(Math.random() * 2) : 0);
  entity.setDynamicProperty("decayed:human_initialized", true);
};
const sourceIdentity = (entity: Entity): number => {
  const tag = entity.nameTag.toLowerCase().replace(/[^a-z]/g, "");
  for (const [name, variant] of NAME_TO_VARIANT) if (tag.includes(name)) return variant;
  const id = entity.getComponent("minecraft:skin_id")?.value;
  return typeof id === "number" ? HUMAN_SKIN_TO_VARIANT.get(id) ?? 0 : 0;
};
const convert = (entity: Entity): void => {
  let spawned: Entity | undefined;
  try {
    const identity = sourceIdentity(entity), location = entity.location, rotation = entity.getRotation();
    const oldHealth = entity.getComponent("minecraft:health");
    spawned = entity.dimension.spawnEntity(WITHERED, location);
    initialize(spawned, identity);
    spawned.setRotation(rotation);
    if (entity.nameTag) spawned.nameTag = entity.nameTag;
    const health = spawned.getComponent("minecraft:health");
    if (health && oldHealth && oldHealth.effectiveMax > 0) health.setCurrentValue(Math.max(1, Math.min(health.effectiveMax, health.effectiveMax * oldHealth.currentValue / oldHealth.effectiveMax)));
    spawned.addTag("decayed:natural_sickness");
    entity.remove();
    humans.delete(entity.id);
    last.delete(entity);
    withered.set(spawned.id, spawned);
    try { spawned.dimension.spawnParticle("decayed:withered_smoke", location); } catch { }
  } catch (error) {
    if (entity.isValid && spawned?.isValid) spawned.remove();
    reportCaughtError("biology/humans", "convert Endertown human", error);
  }
};
const provoke = (entity: Entity, duration = 500): void => {
  const until = system.currentTick + duration;
  if ((aggression.get(entity.id) ?? 0) >= until) return;
  const wasAngry = (aggression.get(entity.id) ?? 0) > system.currentTick;
  aggression.set(entity.id, until);
  if (!wasAngry) entity.triggerEvent("decayed:provoke");
};
const hit = (victim: Entity, attacker: Entity): void => {
  if (victim.typeId !== WITHERED || attacker.typeId === WITHERED || attacker.id === victim.id) return;
  if (attacker.typeId !== "minecraft:player") return;
  provoke(victim);
  for (const other of victim.dimension.getEntities({ type: WITHERED, location: victim.location, maxDistance: 12, closest: 16 })) {
    if (other.id !== victim.id && distanceSquared(other.location, victim.location) <= GROUP_ALERT_RADIUS_SQUARED) provoke(other);
  }
};
for (const signal of [world.afterEvents.entitySpawn, world.afterEvents.entityLoad]) signal.subscribe(profileCallback("biology/humans/register", ({ entity }) => {
  try { register(entity); } catch (error) { reportCaughtError("biology/humans", "register", error); }
}));
world.afterEvents.entityHurt.subscribe(profileCallback("biology/humans/hurt", ({ hurtEntity, damageSource }) => {
  const attacker = damageSource.damagingEntity;
  if (attacker && hurtEntity.isValid) try { hit(hurtEntity, attacker); } catch (error) { reportCaughtError("biology/humans", "provoke after attack", error); }
}));
let discoveryCursor = 0;
scheduleInterval("biology/humanDiscovery", "background", () => {
  const players = world.getPlayers();
  if (!players.length) return;
  const player = players[discoveryCursor++ % players.length];
  for (const entity of player.dimension.getEntities({ type: HUMAN, location: player.location, maxDistance: 48, closest: 24 })) {
    try { register(entity); } catch (error) { reportCaughtError("biology/humans", "discover existing human", error, { cooldownTicks: 100 }); }
  }
}, 100);
scheduleInterval("biology/humanSickness", "gameplay", () => {
  if (!sicknessEnabled()) return;
  const tracked = [...humans.values()];
  for (let i = 0; i < Math.min(12, tracked.length); i++) {
    const entity = tracked[humanCursor++ % tracked.length];
    try {
      if (!entity.isValid || !canSickenMob(entity)) { humans.delete(entity.id); continue; }
      if (!nearPlayer(entity, 48)) { last.set(entity, system.currentTick); continue; }
      const elapsed = Math.min(1200, Math.max(0, system.currentTick - (last.get(entity) ?? system.currentTick)));
      last.set(entity, system.currentTick);
      updateSickness(entity, elapsed);
      const age = entity.getDynamicProperty(SICKNESS_AGE);
      const previous = entity.getDynamicProperty("decayed:human_infected_ticks");
      const elapsedSickness = typeof age === "number" ? (typeof previous === "number" ? previous : 0) + elapsed : 0;
      if (previous !== elapsedSickness) entity.setDynamicProperty("decayed:human_infected_ticks", elapsedSickness);
      const shaking = elapsedSickness >= SHAKE_START;
      if (entity.getProperty("decayed:human_shaking") !== shaking) entity.setProperty("decayed:human_shaking", shaking);
      if (elapsedSickness >= DURATION) convert(entity);
    } catch (error) { reportCaughtError("biology/humans", "advance sickness", error, { cooldownTicks: 100 }); }
  }
}, 20);
scheduleInterval("biology/humanAggression", "gameplay", () => {
  const tracked = [...withered.values()];
  for (let i = 0; i < Math.min(16, tracked.length); i++) {
    const entity = tracked[witheredCursor++ % tracked.length];
    try {
      if (!entity.isValid) { withered.delete(entity.id); aggression.delete(entity.id); continue; }
      const player = entity.dimension.getPlayers({ location: entity.location, maxDistance: 4, closest: 1 })[0];
      if (player && Math.abs(player.location.y - entity.location.y) < 2.5 && distanceSquared(player.location, entity.location) <= NEAR_RADIUS_SQUARED) provoke(entity, 240);
      const until = aggression.get(entity.id);
      if (until !== undefined && until <= system.currentTick) { aggression.delete(entity.id); entity.triggerEvent("decayed:calm"); }
    } catch (error) { reportCaughtError("biology/humans", "update aggression", error, { cooldownTicks: 100 }); }
  }
}, 20);

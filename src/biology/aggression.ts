import { system, world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { Config } from "../customComponents/config.js";
import { nearbyStorm } from "./context.js";
import { distanceSquared } from "./rules.js";

const TARGET_SLOTS = 16;
const alertRadius = (): number => {
  const value = Config.get<number>("biology.aggro_alert_radius", 16);
  return Number.isFinite(value) ? Math.max(2, Math.min(32, value)) : 16;
};
const PROXIMITY_RADIUS = 3.5;
const MAX_DISTANCE = 32;
const TARGET_DURATION = 500;
const PROXIMITY_DURATION = 240;
const MAX_TRACKED = 1024;
const MAX_NEARBY = 32;
const targetTag = (slot: number): string => "decayed:aggro_target_" + slot;
type TargetLease = { entity: Entity; slot: number; until: number };
type MobState = { targetId: string; slot: number; until: number; mode: "target" | "storm" };
const tracked = new Map<string, Entity>();
const states = new Map<string, MobState>();
const targets = new Map<string, TargetLease>();
let cursor = 0;
let discoverCursor = 0;

const withered = (entity: Entity): boolean => entity.getComponent("minecraft:type_family")?.hasTypeFamily("withered") === true;
const controlled = (entity: Entity): boolean =>
  entity.hasTag("controlled") || entity.hasTag("decayed:controlled") || entity.getDynamicProperty("decayed:controlled") === true;
const isEnemy = (victim: Entity, attacker: Entity): boolean => {
  if (!victim.isValid || !attacker.isValid || victim.id === attacker.id || victim.dimension.id !== attacker.dimension.id) return false;
  const family = attacker.getComponent("minecraft:type_family");
  return !family?.hasTypeFamily("withered") && !family?.hasTypeFamily("wither_storm") && !controlled(victim);
};
const reset = (entity: Entity): void => {
  entity.triggerEvent("decayed:group_calm");
  states.delete(entity.id);
};
const acquire = (attacker: Entity, duration: number): TargetLease | undefined => {
  const now = system.currentTick;
  const existing = targets.get(attacker.id);
  if (existing) {
    existing.until = Math.max(existing.until, now + duration);
    return existing;
  }
  const busy = new Set<number>();
  for (const [id, lease] of targets) {
    if (!lease.entity.isValid || lease.until <= now) {
      try { if (lease.entity.isValid) lease.entity.removeTag(targetTag(lease.slot)); } catch { }
      targets.delete(id);
    } else busy.add(lease.slot);
  }
  for (let slot = 0; slot < TARGET_SLOTS; slot++) {
    if (busy.has(slot)) continue;
    attacker.addTag(targetTag(slot));
    const lease = { entity: attacker, slot, until: now + duration };
    targets.set(attacker.id, lease);
    return lease;
  }
  return undefined;
};
const provoke = (victim: Entity, attacker: Entity, duration: number): void => {
  if (!withered(victim) || !isEnemy(victim, attacker)) return;
  const lease = acquire(attacker, duration);
  if (!lease) return;
  const until = system.currentTick + duration;
  const old = states.get(victim.id);
  if (old?.mode === "target" && old.targetId === attacker.id && old.until >= until) return;
  if (old?.mode === "storm") victim.triggerEvent("decayed:storm_aggression_off");
  if (old?.slot !== lease.slot || old.mode !== "target") victim.triggerEvent("decayed:group_target_" + lease.slot);
  states.set(victim.id, { targetId: attacker.id, slot: lease.slot, until, mode: "target" });
};
const enroll = (entity: Entity): void => {
  if (!entity.isValid || !withered(entity)) return;
  if (tracked.size >= MAX_TRACKED && !tracked.has(entity.id)) {
    const oldest = tracked.keys().next().value;
    if (oldest) { tracked.delete(oldest); states.delete(oldest); }
  }
  const firstRegistration = !tracked.has(entity.id);
  tracked.set(entity.id, entity);
  if (firstRegistration && !states.has(entity.id)) entity.triggerEvent("decayed:group_calm");
};
const clearStaleTargetTags = (entity: Entity): void => {
  for (let slot = 0; slot < TARGET_SLOTS; slot++) {
    const tag = targetTag(slot);
    if (entity.hasTag(tag) && targets.get(entity.id)?.slot !== slot) entity.removeTag(tag);
  }
};
for (const signal of [world.afterEvents.entitySpawn, world.afterEvents.entityLoad])
  signal.subscribe(profileCallback("biology/aggression/register", ({ entity }) => {
    try { enroll(entity); if (entity.getTags().some(tag => tag.startsWith("decayed:aggro_target_"))) clearStaleTargetTags(entity); }
    catch (error) { reportCaughtError("biology/aggression", "register", error, { cooldownTicks: 100 }); }
  }));
world.afterEvents.playerSpawn.subscribe(profileCallback("biology/aggression/player", ({ player }) => {
  try { clearStaleTargetTags(player); } catch { }
}));
system.run(() => {
  for (const player of world.getPlayers()) try { clearStaleTargetTags(player); } catch { }
});
world.afterEvents.entityHurt.subscribe(profileCallback("biology/aggression/retaliate", ({ hurtEntity, damageSource }) => {
  const attacker = damageSource.damagingEntity;
  if (!attacker?.isValid || !hurtEntity.isValid) return;
  try {
    if (!withered(hurtEntity) || !isEnemy(hurtEntity, attacker)) return;
    provoke(hurtEntity, attacker, TARGET_DURATION);
    const allies = hurtEntity.dimension.getEntities({ families: ["withered"], location: hurtEntity.location, maxDistance: alertRadius(), closest: MAX_NEARBY });
    for (const ally of allies) if (ally.id !== hurtEntity.id) provoke(ally, attacker, TARGET_DURATION);
  } catch (error) { reportCaughtError("biology/aggression", "retaliate", error, { cooldownTicks: 80 }); }
}));
scheduleInterval("biology/groupAggression", "gameplay", () => {
  const now = system.currentTick;
  for (const [id, lease] of targets) {
    if (lease.until > now && lease.entity.isValid) continue;
    try { if (lease.entity.isValid) lease.entity.removeTag(targetTag(lease.slot)); } catch { }
    targets.delete(id);
  }
  const mobs = [...tracked.values()];
  for (let i = 0; i < Math.min(64, mobs.length); i++) {
    const entity = mobs[cursor++ % mobs.length];
    try {
      if (!entity.isValid) { tracked.delete(entity.id); states.delete(entity.id); continue; }
      const current = states.get(entity.id);
      const hasStormMode = entity.typeId !== "decayed:withered_human";
      const stormMode = hasStormMode && (controlled(entity) || !!nearbyStorm(entity, 96));
      if (stormMode) {
        if (current?.mode !== "storm") {
          entity.triggerEvent("decayed:group_calm");
          entity.triggerEvent("decayed:storm_aggression_on");
          states.set(entity.id, { targetId: "", slot: -1, until: Infinity, mode: "storm" });
        }
        continue;
      }
      if (current?.mode === "storm") { entity.triggerEvent("decayed:storm_aggression_off"); reset(entity); }
      const state = states.get(entity.id);
      if (state?.mode === "target" && state.until > now) {
        const lease = targets.get(state.targetId);
        if (lease?.entity.isValid && lease.entity.dimension.id === entity.dimension.id &&
            distanceSquared(lease.entity.location, entity.location) <= MAX_DISTANCE * MAX_DISTANCE) continue;
      }
      if (state) reset(entity);
      const player = entity.dimension.getPlayers({ location: entity.location, maxDistance: PROXIMITY_RADIUS, closest: 1 })[0];
      if (player && Math.abs(player.location.y - entity.location.y) <= 2.5 &&
          distanceSquared(player.location, entity.location) <= PROXIMITY_RADIUS * PROXIMITY_RADIUS) {
        provoke(entity, player, PROXIMITY_DURATION);
      }
    } catch (error) { reportCaughtError("biology/aggression", "tick", error, { cooldownTicks: 80 }); }
  }
}, 20);
scheduleInterval("biology/aggressionDiscovery", "background", () => {
  const players = world.getPlayers();
  if (!players.length) return;
  const player = players[discoverCursor++ % players.length];
  try {
    for (const entity of player.dimension.getEntities({ location: player.location, maxDistance: 48, closest: 32, families: ["withered"] })) enroll(entity);
  } catch (error) { reportCaughtError("biology/aggression", "discover", error, { cooldownTicks: 100 }); }
}, 100);

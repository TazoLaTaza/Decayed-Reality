import { EntityDamageCause, GameMode, system, world } from "@minecraft/server";
import type { Entity, Player } from "@minecraft/server";
import { profileCallback, countRuntimeOperation } from "../core/RuntimePerformance.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { distanceSquared } from "./rules.js";

const ALERT_RADIUS = 16;
const ALERT_LIMIT = 48;
const ENGAGE_DISTANCE = 3.5;
const CHASE_DISTANCE = 32;
const HOSTILE_TICKS = 500;
const ATTACK_COOLDOWN = 24;
const MAX_ACTIVE = 512;
const MAX_TRACKED = 1024;
const ANIMATED_ANIMALS = new Set(["decayed:withered_cat","decayed:withered_sheep","decayed:withered_chicken","decayed:withered_cow","decayed:withered_pig"]);
const tracked = new Map<string, Entity>();
const active = new Map<string, { entity: Entity; target: Entity; until: number; nextAttack: number }>();
let proximityCursor = 0;
let pursuitCursor = 0;
let discoveryCursor = 0;

const withered = (entity: Entity): boolean =>
  entity.typeId === "decayed:withered_human" || (entity.typeId.startsWith("decayed:withered_") &&
    entity.getComponent("minecraft:type_family")?.hasTypeFamily("withered") === true);

const controlled = (entity: Entity): boolean =>
  entity.hasTag("controlled") || entity.hasTag("decayed:controlled") ||
  entity.getDynamicProperty("decayed:controlled") === true;

const available = (target: Entity, source?: Entity): boolean => {
  if (!target.isValid || withered(target) || source?.id === target.id) return false;
  if (target.typeId === "minecraft:player") {
    const mode = (target as Player).getGameMode();
    return mode !== GameMode.Creative && mode !== GameMode.Spectator;
  }
  return !!target.getComponent("minecraft:health");
};

const setHumanCombat = (entity: Entity, enabled: boolean): void => {
  if (entity.typeId !== "decayed:withered_human") return;
  if (entity.getProperty("decayed:human_combat") !== enabled) entity.setProperty("decayed:human_combat", enabled);
};

const register = (entity: Entity): void => {
  if (!entity.isValid || !withered(entity)) return;
  if (tracked.size >= MAX_TRACKED && !tracked.has(entity.id)) return;
  tracked.set(entity.id, entity);
};

const provoke = (entity: Entity, attacker: Entity, replace = false): void => {
  if (!entity.isValid || !available(attacker, entity) || controlled(entity)) return;
  register(entity);
  const existing = active.get(entity.id);
  if (existing && existing.until > system.currentTick && !replace && existing.target.isValid) return;
  if (!existing && active.size >= MAX_ACTIVE) return;
  active.set(entity.id, { entity, target: attacker, until: system.currentTick + HOSTILE_TICKS, nextAttack: system.currentTick });
  setHumanCombat(entity, true);
};

world.afterEvents.entityHurt.subscribe(profileCallback("biology/groupAggression/hurt", ({ hurtEntity, damageSource }) => {
  const attacker = damageSource.damagingEntity;
  if (!attacker?.isValid || !hurtEntity.isValid) return;
  try {
    if (!withered(hurtEntity) || !available(attacker, hurtEntity)) return;
    provoke(hurtEntity, attacker, true);
    countRuntimeOperation("entityQueries");
    for (const ally of hurtEntity.dimension.getEntities({
      location: hurtEntity.location, maxDistance: ALERT_RADIUS, closest: ALERT_LIMIT, families: ["withered"]
    })) {
      if (ally.id !== hurtEntity.id && withered(ally)) provoke(ally, attacker);
    }
  } catch (error) {
    reportCaughtError("biology/aggression", "alert nearby withered mobs", error, { cooldownTicks: 80 });
  }
}));

for (const event of [world.afterEvents.entitySpawn, world.afterEvents.entityLoad]) {
  event.subscribe(profileCallback("biology/groupAggression/register", ({ entity }) => {
    try { register(entity); } catch (error) { reportCaughtError("biology/aggression", "register withered mob", error); }
  }));
}

const release = (id: string): void => {
  const state = active.get(id);
  active.delete(id);
  if (state?.entity.isValid) setHumanCombat(state.entity, false);
};

const clearLine = (entity: Entity, target: Entity): boolean => {
  const a = entity.location, b = target.location;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (length < 0.001) return true;
  const hit = entity.dimension.getBlockFromRay(
    { x: a.x, y: a.y + 0.9, z: a.z },
    { x: dx / length, y: dy / length, z: dz / length },
    { maxDistance: Math.max(0.1, length - 0.4), includePassableBlocks: false, includeLiquidBlocks: false }
  );
  return !hit;
};

scheduleInterval("biology/groupAggression/discover", "background", () => {
  const players = world.getPlayers();
  if (!players.length) return;
  const player = players[discoveryCursor++ % players.length];
  if (!player?.isValid) return;
  try {
    countRuntimeOperation("entityQueries");
    for (const entity of player.dimension.getEntities({
      location: player.location, maxDistance: 40, closest: 32, families: ["withered"]
    })) register(entity);
  } catch (error) { reportCaughtError("biology/aggression", "discover loaded withered mobs", error, { cooldownTicks: 120 }); }
}, 80);

scheduleInterval("biology/groupAggression/proximity", "gameplay", () => {
  const entities = [...tracked.values()];
  for (let i = 0; i < Math.min(32, entities.length); i++) {
    const entity = entities[proximityCursor++ % entities.length];
    try {
      if (!entity.isValid) { tracked.delete(entity.id); release(entity.id); continue; }
      if (controlled(entity)) { release(entity.id); continue; }
      const players = entity.dimension.getPlayers({
        location: entity.location, maxDistance: ENGAGE_DISTANCE, closest: 2
      });
      for (const player of players) {
        if (!available(player, entity) || Math.abs(player.location.y - entity.location.y) > 2.5 ||
            distanceSquared(player.location, entity.location) > ENGAGE_DISTANCE ** 2) continue;
        if (clearLine(entity, player)) { provoke(entity, player); break; }
      }
    } catch (error) { reportCaughtError("biology/aggression", "proximity target", error, { cooldownTicks: 100 }); }
  }
}, 20);

scheduleInterval("biology/groupAggression/pursuit", "gameplay", () => {
  const states = [...active.values()];
  for (let i = 0; i < Math.min(64, states.length); i++) {
    const { entity, target, until } = states[pursuitCursor++ % states.length];
    try {
      if (!entity.isValid || !available(target, entity) || entity.dimension.id !== target.dimension.id ||
          until <= system.currentTick || controlled(entity)) { release(entity.id); continue; }
      const a = entity.location, b = target.location;
      const dx = b.x - a.x, dz = b.z - a.z;
      const distance = Math.sqrt(distanceSquared(a, b));
      if (distance > CHASE_DISTANCE || Math.abs(a.y - b.y) > 8) { release(entity.id); continue; }
      if (distance > 1.75) {
        const horizontal = Math.hypot(dx, dz);
        if (horizontal > 0.01 && Math.abs(a.y - b.y) < 3)
          entity.applyImpulse({ x: dx / horizontal * 0.11, y: 0, z: dz / horizontal * 0.11 });
      } else {
        const state = active.get(entity.id);
        if (state && system.currentTick >= state.nextAttack && clearLine(entity, target)) {
          state.nextAttack = system.currentTick + ATTACK_COOLDOWN;
          target.applyDamage(2, { cause: EntityDamageCause.entityAttack, damagingEntity: entity });
        }
      }
    } catch (error) { reportCaughtError("biology/aggression", "chase assigned aggressor", error, { cooldownTicks: 100 }); }
  }
}, 5);

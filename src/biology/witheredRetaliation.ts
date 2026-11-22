import {system,world} from "@minecraft/server";
import type {Dimension,Entity,Vector3} from "@minecraft/server";
import {scheduleInterval} from "../core/Scheduler.js";
import {countRuntimeOperation,profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
const scope = "biology/witheredRetaliation",
  tag = (slot: number) => "decayed:aggro_target_" + slot;
type Snapshot = { dimension: Dimension; location: Vector3 };
type Alert = Snapshot & { attacker: Entity };
type Lease = { attacker: Entity; until: number };
type Member = { entity: Entity; slot: number; phase: number };
const snapshots = new WeakMap<Entity, Snapshot>(),
  cooldowns = new WeakMap<Entity, { until: number; attacker: string }>(),
  alerts = new Map<string, Alert>(),
  leases: (Lease | undefined)[] = Array(16),
  members = new Map<string, Member>();
let cursor = 0;
const withered = (entity: Entity): boolean =>
  entity.isValid &&
  entity.typeId.startsWith("decayed:withered_") &&
  !!entity.getComponent("minecraft:health") &&
  !!entity.getComponent("minecraft:type_family")?.hasTypeFamily("withered");
const alive = (entity: Entity): boolean =>
  entity.isValid && (entity.getComponent("minecraft:health")?.currentValue ?? 0) > 0;
const phase = (entity: Entity): number =>
  entity.typeId === "decayed:withered_human"
    ? Number(entity.getProperty("decayed:human_awake"))
    : entity.getProperty("decayed:possesed") === true
      ? 10 + Number(entity.getProperty("decayed:possession_phase") ?? 0)
      : 0;
const clear = (member: Member): void => {
  if (member.entity.isValid) member.entity.triggerEvent("decayed:group_target_clear");
  members.delete(member.entity.id);
};
world.beforeEvents.entityHurt.subscribe(
  profileCallback(scope + "/snapshot", ({ hurtEntity }) => {
    try {
      if (withered(hurtEntity))
        snapshots.set(hurtEntity, { dimension: hurtEntity.dimension, location: { ...hurtEntity.location } });
    } catch (error) {
      reportCaughtError(scope, "remember struck mob", error);
    }
  }),
);
world.afterEvents.entityHurt.subscribe(
  profileCallback(scope + "/hurt", ({ hurtEntity, damageSource }) => {
    try {
      const attacker = damageSource.damagingEntity;
      if (!attacker || attacker.id === hurtEntity.id || !alive(attacker)) return;
      const previous = snapshots.get(hurtEntity),
        snapshot =
          previous ??
          (withered(hurtEntity)
            ? { dimension: hurtEntity.dimension, location: { ...hurtEntity.location } }
            : undefined),
        cooldown = cooldowns.get(hurtEntity);
      if (!snapshot || (cooldown?.attacker === attacker.id && system.currentTick < cooldown.until)) return;
      cooldowns.set(hurtEntity, { until: system.currentTick + 10, attacker: attacker.id });
      if (alerts.size >= 16 && !alerts.has(hurtEntity.id)) return;
      alerts.set(hurtEntity.id, { ...snapshot, attacker });
    } catch (error) {
      reportCaughtError(scope, "queue nearby retaliation", error);
    }
  }),
);
const restore = (entity: Entity): void => {
  try {
    if (!entity.isValid || !entity.getComponent("minecraft:health")) return;
    for (let slot = 0; slot < 16; slot++)
      if (entity.hasTag(tag(slot)) && leases[slot]?.attacker.id !== entity.id) entity.removeTag(tag(slot));
    const member = members.get(entity.id);
    if (member) member.phase = -1;
    else if (withered(entity)) entity.triggerEvent("decayed:group_target_clear");
  } catch (error) {
    reportCaughtError(scope, "clear stale loaded alert", error);
  }
};
world.afterEvents.entityLoad.subscribe(profileCallback(scope + "/load", ({ entity }) => restore(entity)));
world.afterEvents.playerSpawn.subscribe(
  profileCallback(scope + "/player", ({ player, initialSpawn }) => {
    if (initialSpawn) restore(player);
  }),
);
scheduleInterval(
  scope,
  "gameplay",
  () => {
    for (let slot = 0; slot < leases.length; slot++) {
      const lease = leases[slot];
      if (!lease) continue;
      try {
        if (system.currentTick < lease.until && alive(lease.attacker)) continue;
        if (lease.attacker.isValid) lease.attacker.removeTag(tag(slot));
        leases[slot] = undefined;
      } catch (error) {
        leases[slot] = undefined;
        reportCaughtError(scope, "expire attacker lease", error);
      }
    }
    const job = alerts.entries().next().value;
    if (job) {
      alerts.delete(job[0]);
      const alert = job[1];
      try {
        if (alive(alert.attacker)) {
          let slot = leases.findIndex((lease) => lease?.attacker.id === alert.attacker.id);
          if (slot < 0) {
            const occupied = new Set([...members.values()].map((member) => member.slot));
            slot = leases.findIndex((lease, index) => !lease && !occupied.has(index));
          }
          if (slot >= 0) {
            countRuntimeOperation("entityQueries");
            for (const old of alert.dimension.getEntities({
              tags: [tag(slot)],
              location: alert.location,
              closest: 16,
            }))
              if (old.id !== alert.attacker.id) old.removeTag(tag(slot));
            alert.attacker.addTag(tag(slot));
            leases[slot] = { attacker: alert.attacker, until: system.currentTick + 600 };
            countRuntimeOperation("entityQueries");
            const nearby = alert.dimension.getEntities({
              families: ["withered"],
              location: alert.location,
              maxDistance: 50,
              closest: 1024,
            });
            for (const entity of nearby) {
              countRuntimeOperation("entityCandidates");
              if (
                entity.id === alert.attacker.id ||
                !withered(entity) ||
                !alive(entity) ||
                (members.size >= 1024 && !members.has(entity.id))
              )
                continue;
              members.set(entity.id, { entity, slot, phase: -1 });
            }
          }
        }
      } catch (error) {
        reportCaughtError(scope, "enlist nearby withered mobs", error);
      }
    }
    const tracked = [...members.values()];
    for (let i = 0; i < Math.min(32, tracked.length); i++) {
      const member = tracked[cursor++ % tracked.length],
        entity = member.entity;
      try {
        const lease = leases[member.slot];
        if (!alive(entity) || !lease || entity.dimension.id !== lease.attacker.dimension.id) {
          clear(member);
          continue;
        }
        const current = phase(entity);
        if (entity.typeId === "decayed:withered_human" && current !== 2) {
          if (current === 0) entity.triggerEvent("decayed:wake");
          continue;
        }
        if (member.phase !== current) {
          entity.triggerEvent("decayed:group_target_" + member.slot);
          member.phase = current;
        }
      } catch (error) {
        reportCaughtError(scope, "assign retaliation target", error);
      }
    }
  },
  4,
);

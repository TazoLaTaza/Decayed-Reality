import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import "./stormSkullDrops.js";
import "./stormSkullDamage.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { system, world } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { beamOrigin, beamDirection } from "../storm_head/source.js";
import { cache } from "../clusters/cache.js";
import { reportCaughtError } from "../core/diagnostics.js";

type Shot = {
  tick: number;
  head: string;
  target?: Vector3;
  eligible: boolean;
  attempted: boolean;
  success: boolean;
  reason: string;
  type?: string;
  position?: Vector3;
  velocity?: Vector3;
  observedVelocity?: Vector3;
  lifetime?: number;
  removal?: string;
  sounds: number;
  visible: null;
  projectile?: string;
};
const records: Shot[] = [],
  flights = new Map<string, { entity: Entity; shot: Shot }>(),
  nextAttempt = new Map<string, number>();
export const STORM_SKULL_LAUNCH = {
  cooldown: 10,
  failureCooldown: 4,
  earlyTicks: 10,
  maxFlights: 128,
  maxRecords: 64,
};
export const STORM_SKULL_METRICS = {
  attempts: 0,
  successfulSpawns: 0,
  failedSpawns: 0,
  earlyRemovals: 0,
  terrainImpacts: 0,
  sounds: 0,
  duplicatesPrevented: 0,
};
const finite = (p: Vector3) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const loaded = (head: Entity, p: Vector3) =>
  finite(p) &&
  p.y >= head.dimension.heightRange.min &&
  p.y < head.dimension.heightRange.max &&
  head.dimension.isChunkLoaded(p);
const unit = (p: Vector3): Vector3 | undefined => {
  const length = Math.hypot(p.x, p.y, p.z);
  return finite(p) && length > 1e-6 ? { x: p.x / length, y: p.y / length, z: p.z / length } : undefined;
};
const moved = (p: Vector3, d: Vector3, t: number) => ({
  x: p.x + d.x * t,
  y: p.y + d.y * t,
  z: p.z + d.z * t,
});
export const stormSkullDiagnostic = (headId?: string) => ({
  counters: { ...STORM_SKULL_METRICS },
  pendingFlights: flights.size,
  records: records.filter((r) => !headId || r.head === headId).slice(-16),
});
export const tickStormSkullFlights = () => {
  let remaining = 16;
  for (const [id, flight] of flights) {
    if (remaining-- <= 0) break;
    flights.delete(id);
    const age = system.currentTick - flight.shot.tick;
    flight.shot.lifetime = age;
    if (!flight.entity.isValid) {
      flight.shot.removal ??= "removed; cause unavailable";
      if (age <= STORM_SKULL_LAUNCH.earlyTicks) STORM_SKULL_METRICS.earlyRemovals++;
    } else if (age < 1200) {
      try {
        flight.shot.observedVelocity = flight.entity.getVelocity();
      } catch {}
      flights.set(id, flight);
    } else flight.shot.removal = "monitor expired; entity still valid";
  }
  if (system.currentTick % 200 === 0)
    for (const [id, tick] of nextAttempt) if (system.currentTick - tick > 1200) nextAttempt.delete(id);
};
export const recordStormSkullImpact = (entity: Entity | undefined, terrain: boolean) => {
  if (!entity) return;
  const flight = flights.get(entity.id);
  if (!flight) return;
  if (flight.shot.removal) return;
  flight.shot.removal = terrain ? "block impact" : "entity impact";
  if (terrain) STORM_SKULL_METRICS.terrainImpacts++;
};
export const launchStormSkull = (
  head: Entity,
  type: string,
  speed: number,
  target?: Vector3,
  terrain = false,
): boolean => {
  const tick = system.currentTick;
  if (tick < (nextAttempt.get(head.id) ?? -Infinity)) {
    STORM_SKULL_METRICS.duplicatesPrevented++;
    return false;
  }
  if (nextAttempt.size >= 256) nextAttempt.delete(nextAttempt.keys().next().value!);
  nextAttempt.set(head.id, tick + STORM_SKULL_LAUNCH.failureCooldown);
  const shot: Shot = {
    tick,
    head: head.id,
    target: target ? { ...target } : undefined,
    eligible: true,
    attempted: false,
    success: false,
    reason: "preflight",
    type,
    sounds: 0,
    visible: null,
  };
  records.push(shot);
  if (records.length > STORM_SKULL_LAUNCH.maxRecords) records.shift();
  STORM_SKULL_METRICS.attempts++;
  let skull: Entity | undefined;
  try {
    const origin = beamOrigin(head),
      forward = unit(beamDirection(head));
    if (!forward || !loaded(head, origin) || !Number.isFinite(speed) || speed <= 0)
      throw Error("invalid or unloaded launch origin");
    const scale = Math.max(
      0.1,
      Math.min(
        4,
        Number(head.getProperty("decayed:head_scale")) || head.getComponent("minecraft:scale")?.value || 1,
      ),
    );
    // Mouth depth 13.875 model units, plus projectile clearance.
    let position = moved(origin, forward, (13.875 / 16) * scale + 0.5);
    const owner = (countRuntimeOperation("dynamicReads"), head.getDynamicProperty("decayed:storm_owner")),
      parent = cache.mainStormDragons?.find(
        (body: Entity) => body.id === owner && body.isValid && body.dimension.id === head.dimension.id,
      );
    if (parent) {
      const bounds = parent.getAABB();
      let exit = 0;
      for (const axis of ["x", "y", "z"] as const)
        if (Math.abs(forward[axis]) > 1e-6) {
          const t =
            (bounds.center[axis] + Math.sign(forward[axis]) * (bounds.extent[axis] + 0.3) - position[axis]) /
            forward[axis];
          if (t >= 0) exit = exit ? Math.min(exit, t) : t;
        }
      const inside = (p: Vector3) =>
        Math.abs(p.x - bounds.center.x) <= bounds.extent.x + 0.3 &&
        Math.abs(p.y - bounds.center.y) <= bounds.extent.y + 0.3 &&
        Math.abs(p.z - bounds.center.z) <= bounds.extent.z + 0.3;
      if (inside(position)) position = moved(position, forward, exit + 0.1);
    }
    const direction = target
      ? unit({ x: target.x - position.x, y: target.y - position.y, z: target.z - position.z })
      : forward;
    if (
      !direction ||
      (target && !finite(target)) ||
      (target && direction.x * forward.x + direction.y * forward.y + direction.z * forward.z < 0)
    )
      throw Error("invalid or inward launch direction");
    if (!loaded(head, position) || !loaded(head, moved(position, direction, Math.max(1, speed * 4))))
      throw Error("unloaded muzzle or initial flight");
    const distance = Math.hypot(position.x - origin.x, position.y - origin.y, position.z - origin.z);
    if (
      (countRuntimeOperation("raycasts"),
      head.dimension.getBlockFromRay(
        origin,
        unit({ x: position.x - origin.x, y: position.y - origin.y, z: position.z - origin.z })!,
        { maxDistance: distance + 0.2, includePassableBlocks: false, includeLiquidBlocks: false },
      ))
    )
      throw Error("blocked muzzle");
    shot.position = { ...position };
    shot.velocity = { x: direction.x * speed, y: direction.y * speed, z: direction.z * speed };
    shot.attempted = true;
    skull = head.dimension.spawnEntity(type, position);
    shot.projectile = skull.id;
    (countRuntimeOperation("propertyWrites"), skull.setProperty("decayed:script_launch", true));
    if (terrain)
      (countRuntimeOperation("dynamicWrites"), skull.setDynamicProperty("decayed:terrain_shot", true));
    const projectile = skull.getComponent("minecraft:projectile");
    if (!projectile) throw Error("missing projectile component");
    projectile.owner = head;
    projectile.shoot(shot.velocity);
    if (!skull.isValid) throw Error("projectile invalid after shoot");
    shot.success = true;
    shot.reason = "launched";
    STORM_SKULL_METRICS.successfulSpawns++;
    nextAttempt.set(head.id, tick + STORM_SKULL_LAUNCH.cooldown);
    if (flights.size >= STORM_SKULL_LAUNCH.maxFlights) flights.delete(flights.keys().next().value!);
    flights.set(skull.id, { entity: skull, shot });
    try {
      head.dimension.playSound("mob.wither.shoot", position);
      shot.sounds = 1;
      STORM_SKULL_METRICS.sounds++;
    } catch (error) {
      reportCaughtError("stormSkullLaunch", "successful launch sound", error, { cooldownTicks: 100 });
    }
    return true;
  } catch (error) {
    shot.reason = String(error);
    if (!shot.attempted) shot.eligible = false;
    STORM_SKULL_METRICS.failedSpawns++;
    if (skull?.isValid)
      try {
        skull.remove();
        shot.removal = "failed initialization cleanup";
      } catch (cleanup) {
        reportCaughtError("stormSkullLaunch", "remove failed projectile", cleanup, { cooldownTicks: 100 });
      }
    reportCaughtError("stormSkullLaunch", "launch failed", error, { cooldownTicks: 100 });
    return false;
  }
};

world.afterEvents?.projectileHitBlock?.subscribe(
  profileCallback("systems/stormSkullLaunch/event:ProjectileHitBlockAfterEventSignal", ({ projectile }) =>
    recordStormSkullImpact(projectile, true),
  ),
);
world.afterEvents?.projectileHitEntity?.subscribe(
  profileCallback("systems/stormSkullLaunch/event:ProjectileHitEntityAfterEventSignal", ({ projectile }) =>
    recordStormSkullImpact(projectile, false),
  ),
);
world.afterEvents?.entityRemove?.subscribe(
  profileCallback("systems/stormSkullLaunch/event:EntityRemoveAfterEventSignal", ({ removedEntityId }) => {
    const flight = flights.get(removedEntityId);
    if (!flight) return;
    flights.delete(removedEntityId);
    flight.shot.lifetime = system.currentTick - flight.shot.tick;
    flight.shot.removal ??= "removed; cause unavailable";
    if (flight.shot.lifetime <= STORM_SKULL_LAUNCH.earlyTicks) STORM_SKULL_METRICS.earlyRemovals++;
  }),
);

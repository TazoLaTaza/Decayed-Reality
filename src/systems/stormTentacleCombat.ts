import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { system, world } from "@minecraft/server";
import { scheduleNextTick } from "../core/Scheduler.js";
import type { Entity, Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";

import { stormInternalTargetReason } from "./stormTargetEligibility.js";
import { reportCaughtError } from "../core/diagnostics.js";
import type { StormTentaclePose } from "./stormTentaclePose.js";
import { closestTentacleDistalContact, tentacleDistance } from "./proceduralTentacleMath.js";
import { STORM_TENTACLE_COMBAT } from "./stormTentacleCombatConfig.js";
import { safeStormAttackBlock,queueStormTerrainExplosion,queueStormRewardExplosions,queueStormStabContinuation } from "./stormTerrainExplosions.js";
export { safeStormAttackBlock } from "./stormTerrainExplosions.js";
export { STORM_TENTACLE_COMBAT } from "./stormTentacleCombatConfig.js";
export type StormAttack = {
  devourStab?: {
    strength: number;
    speed: number;
    retracted?: boolean;
    recoil: { yaw: number; pitch: number; bend: number };
  };
  terrainExplosionContacts?: Vector3[];
  terrainExplosionNextTick?: number;
  terrainExplosionsRequested?: number;
  terrainExplosionsSpawned?: number;
  terrainExplosionsCompleted?: number;
  sweptTrajectoryLength?: number;
  tipPosition?: Vector3;
  terrainContactCount?: number;
  terrainContactPosition?: Vector3;
  id?: string;
  source?: string;
  animationStarted?: number;
  expectedTicks?: number;
  ended?: number;
  completion?: string;
  cancelReason?: string;
  validSweptFrames?: number;
  collisionSamples?: number;
  smackNextEffectTick?: number;
  smackContacts?: { tick: number; point: Vector3; terrain: boolean }[];
  kind: "smack" | "slam" | "stab";
  stage: "preparing" | "extending" | "impact" | "recovery" | "cancelled";
  started: number;
  dimension: string;
  point: Vector3;
  normal: Vector3;
  block?: Vector3;
  blockType?: string;
  origin: Vector3;
  rotation: { x: number; y: number };
  windup: StormTentaclePose;
  strike: StormTentaclePose;
  solverError: number;
  impactValid: boolean;
  explosionsRequested: number;
  explosionsSpawned: number;
  explosionsCompleted: number;
  growthAwarded: number;
  failure?: string;
  executionMs: number;
  costs?: Record<string, number>;
  totalExecutionMs?: number;
  poseWeight?: number;
  terrainCollisions?: number;
  entityCollisions?: number;
  ignoredWindupSamples?: number;
  ignoredShaftSamples?: number;
  rejections?: Record<string, number>;
  committed: boolean;
  penetration?: number;
  contactTick?: number;
  physicalContacts?: number;
  destroyedBlocks?: number;
  explosionSpawnAttempts?: number;
  explosionsSpawnedTotal?: number;
  explosionsRemovedEarly?: number;
  cancelledBeforeImpact?: number;
  cancelledAfterImpact?: number;
  effectsPending?: number;
  effectsFailure?: string;
  solvePoint?: Vector3;
  solveOrigin?: Vector3;
  solveRotation?: { x: number; y: number };
};
export type StormAttackSurface = { point: Vector3; normal: Vector3; block: Vector3; distance: number };
const surfaceDirections = [
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
  ...[-1, 1].flatMap((x) => [-1, 1].map((z) => ({ x: x / Math.SQRT2, y: 0, z: z / Math.SQRT2 }))),
];
export const findStormAttackSurface = (
  storm: Entity,
  points: Vector3[],
  options?: {
    range: number;
    segmentStart: number;
    origins?: Vector3[];
    root?: Vector3;
    reach?: number;
    paths?: [Vector3, Vector3][];
  },
) => {
  let dimension: Entity["dimension"] | undefined, bounds: Entity["dimension"]["heightRange"] | undefined;
  let best: StormAttackSurface | undefined,
    stabSurface: StormAttackSurface | undefined,
    tipDistance = Infinity,
    rays = 0;
  const range =
    options?.range ?? STORM_TENTACLE_COMBAT.terrainDistance + STORM_TENTACLE_COMBAT.terrainHysteresis;
  for (const from of options?.origins ?? [
    points[points.length - 1],
    points[Math.max(3, points.length - 4)],
    points[Math.floor(points.length / 2)],
  ])
    for (const direction of surfaceDirections) {
      dimension ??= storm.dimension;
      bounds ??= dimension.heightRange;
      const height =
          direction.y > 0 ? bounds!.max - from.y - 0.01 : direction.y < 0 ? from.y - bounds!.min : range,
        distanceLimit = Math.min(range, height),
        end = {
          x: from.x + direction.x * distanceLimit,
          y: from.y + direction.y * distanceLimit,
          z: from.z + direction.z * distanceLimit,
        };
      if (
        from.y < bounds!.min ||
        from.y >= bounds!.max ||
        end.y < bounds!.min ||
        end.y >= bounds!.max ||
        !dimension!.isChunkLoaded(from) ||
        !dimension!.isChunkLoaded(end)
      )
        continue;
      try {
        rays++;
        const hit =
          (countRuntimeOperation("raycasts"),
          dimension!.getBlockFromRay(from, direction, {
            maxDistance: distanceLimit,
            includeLiquidBlocks: false,
            includePassableBlocks: false,
          }));
        if (!hit || !safeStormAttackBlock(hit.block)) continue;
        const normal = stormSurfaceNormal(hit.face),
          point = {
            x: hit.block.location.x + hit.faceLocation.x,
            y: hit.block.location.y + hit.faceLocation.y,
            z: hit.block.location.z + hit.faceLocation.z,
          },
          distance = closestTentacleDistalContact(
            points,
            point,
            options?.segmentStart ?? STORM_TENTACLE_COMBAT.smackSegmentStart,
          ).distance;
        if (
          normal &&
          distance <= range &&
          (!options?.root || tentacleDistance(options.root, point) <= (options.reach ?? range))
        ) {
          const surface = { point, normal, block: { ...hit.block.location }, distance },
            tip = tentacleDistance(points[points.length - 1], point);
          if (!best || distance < best.distance) best = surface;
          if (tip < tipDistance) {
            stabSurface = surface;
            tipDistance = tip;
          }
        }
      } catch (error) {
        reportCaughtError("stormTentacleCombat", "terrain opportunity", error, { cooldownTicks: 200 });
      }
    }
  for (const [from, to] of options?.paths ?? []) {
    const dx = to.x - from.x,
      dy = to.y - from.y,
      dz = to.z - from.z,
      length = Math.hypot(dx, dy, dz);
    if (length < 0.01 || ![from, to].every((p) => Number.isFinite(p.x + p.y + p.z))) continue;
    dimension ??= storm.dimension;
    bounds ??= dimension.heightRange;
    if (
      ![from, to].every((p) => p.y >= bounds!.min && p.y < bounds!.max) ||
      !dimension!.isChunkLoaded(from) ||
      !dimension!.isChunkLoaded(to)
    )
      continue;
    try {
      rays++;
      const hit =
        (countRuntimeOperation("raycasts"),
        dimension!.getBlockFromRay(
          from,
          { x: dx / length, y: dy / length, z: dz / length },
          { maxDistance: length, includeLiquidBlocks: false, includePassableBlocks: false },
        ));
      if (!hit || !safeStormAttackBlock(hit.block)) continue;
      const normal = stormSurfaceNormal(hit.face),
        point = {
          x: hit.block.location.x + hit.faceLocation.x,
          y: hit.block.location.y + hit.faceLocation.y,
          z: hit.block.location.z + hit.faceLocation.z,
        },
        distance = closestTentacleDistalContact(points, point, options?.segmentStart ?? 3).distance;
      if (
        normal &&
        distance <= range &&
        (!options?.root || tentacleDistance(options.root, point) <= (options.reach ?? range))
      ) {
        const surface = { point, normal, block: { ...hit.block.location }, distance };
        best = surface;
        const tip = tentacleDistance(points[points.length - 1], point);
        if (tip < tipDistance) {
          stabSurface = surface;
          tipDistance = tip;
        }
      }
    } catch (error) {
      reportCaughtError("stormTentacleCombat", "workspace terrain opportunity", error, {
        cooldownTicks: 200,
      });
    }
  }
  return { surface: best, stabSurface, rays };
};
export const stormSurfaceNormal = (face: string | undefined): Vector3 | undefined =>
  (
    ({
      Up: { x: 0, y: 1, z: 0 },
      Down: { x: 0, y: -1, z: 0 },
      North: { x: 0, y: 0, z: -1 },
      South: { x: 0, y: 0, z: 1 },
      East: { x: 1, y: 0, z: 0 },
      West: { x: -1, y: 0, z: 0 },
    }) as Record<string, Vector3>
  )[face ?? ""];
export const stormExplosionPositions = (
  point: Vector3,
  normal: Vector3,
  separation = STORM_TENTACLE_COMBAT.explosionSeparation,
  offset = 0.15,
) => {
  const size = Math.hypot(normal.x, normal.y, normal.z);
  if (!Number.isFinite(size) || size < 0.999 || size > 1.001) throw Error("Invalid surface normal");
  if (!Number.isFinite(separation) || separation <= 0) throw Error("Invalid explosion separation");
  const tangent = Math.abs(normal.y) > 0.8 ? { x: 1, y: 0, z: 0 } : { x: normal.z, y: 0, z: -normal.x },
    length = Math.hypot(tangent.x, tangent.y, tangent.z);
  return [-1, 0, 1].map((step) => ({
    x: point.x + normal.x * offset + (tangent.x / length) * step * separation,
    y: point.y + normal.y * offset + (tangent.y / length) * step * separation,
    z: point.z + normal.z * offset + (tangent.z / length) * step * separation,
  }));
};
const impacts = new Map<
  string,
  {
    attack: StormAttack;
    until: number;
    allowed: () => boolean;
    award: () => number;
    protectedTarget: (entity: Entity) => boolean;
    settled: boolean;
  }
>();
const creditedAttacks = new WeakSet<StormAttack>();
export const spawnStormAttackExplosions = (
  storm: Entity,
  attack: StormAttack,
  allowed: () => boolean,
  award: () => number,
  protectedTarget: (entity: Entity) => boolean,
  options?: { settled: boolean; separation: number; offset: number; repeat?: boolean },
) => {
  if (
    (attack.committed && !options?.repeat) ||
    !attack.impactValid ||
    !allowed() ||
    Config.get<boolean>("tentacles.contact.enabled", true) === false
  )
    return false;
  if (attack.kind !== "stab") {
    const accepted =
      (!options?.repeat && !!attack.terrainExplosionContacts?.length) ||
      queueStormTerrainExplosion(storm.id, storm.dimension, attack, attack.point);
    if (!accepted) return false;
    attack.explosionsRequested++;
    attack.committed = true;
    return true;
  }
  const points = stormExplosionPositions(
    attack.point,
    attack.normal,
    attack.devourStab ? 1 : options?.separation,
    attack.devourStab ? 0.2 : options?.offset,
  );
  attack.explosionsRequested = points.length;
  try {
    for (const p of points)
      if (
        !Number.isFinite(p.x + p.y + p.z) ||
        p.y < storm.dimension.heightRange.min ||
        p.y >= storm.dimension.heightRange.max ||
        !storm.dimension.isChunkLoaded(p)
      )
        throw Error("Unloaded explosion position");
    for (const [id, impact] of impacts) if (impact.until < system.currentTick) impacts.delete(id);
    if (impacts.size + points.length > 128) throw Error("Explosion tracking budget exhausted");
    attack.failure = undefined;
    if (
      !queueStormRewardExplosions(storm.id, storm.dimension, attack, points, (entity) => {
        if (impacts.size >= 128) throw Error("Explosion tracking budget exhausted");
        impacts.set(entity.id, {
          attack,
          until: system.currentTick + 100,
          allowed,
          award,
          protectedTarget,
          settled: options?.settled ?? false,
        });
      })
    )
      throw Error("Reward explosion queue unavailable");
    attack.committed = true;
    if (!attack.devourStab && queueStormTerrainExplosion(storm.id, storm.dimension, attack, attack.point))
      queueStormStabContinuation(storm.id, storm.dimension, attack);
    return true;
  } catch (error) {
    attack.failure = String(error);
    reportCaughtError("stormTentacleCombat", "impact explosions", error, { cooldownTicks: 100 });
    return false;
  }
};
world.beforeEvents.explosion.subscribe(
  profileCallback("systems/stormTentacleCombat/event:ExplosionBeforeEventSignal", (event) => {
    const impact = event.source && impacts.get(event.source.id);
    if (!impact) return;
    try {
      if (!impact.settled && !impact.allowed()) {
        event.cancel = true;
        impact.attack.failure = "cancelled before explosion";
        return;
      }
    } catch (error) {
      event.cancel = true;
      impact.attack.failure = "explosion safety check failed";
      reportCaughtError("stormTentacleCombat", "filter explosion", error, { cooldownTicks: 100 });
    }
  }),
);
world.afterEvents.explosion?.subscribe(
  profileCallback("systems/stormTentacleCombat/event:ExplosionAfterEventSignal", (event) => {
    const id = event.source?.id,
      impact = id ? impacts.get(id) : undefined;
    if (!impact) return;
    impacts.delete(id!);
    impact.attack.explosionsCompleted++;
    if (
      impact.attack.kind === "stab" &&
      impact.attack.explosionsCompleted === 3 &&
      impact.attack.explosionsSpawned === 3 &&
      !impact.attack.failure &&
      !creditedAttacks.has(impact.attack) &&
      (impact.settled || impact.allowed())
    )
      try {
        creditedAttacks.add(impact.attack);
        impact.attack.growthAwarded = impact.award();
      } catch (error) {
        impact.attack.failure = "growth award failed";
        reportCaughtError("stormTentacleCombat", "award evolution", error, { cooldownTicks: 100 });
      }
  }),
);
world.beforeEvents.entityHurt.subscribe(
  profileCallback("systems/stormTentacleCombat/event:EntityHurtBeforeEventSignal", (event) => {
    const source = event.damageSource.damagingEntity,
      impact = source && impacts.get(source.id);
    if (
      impact &&
      (stormInternalTargetReason(event.hurtEntity, source!) || impact.protectedTarget(event.hurtEntity))
    )
      event.cancel = true;
  }),
);

world.afterEvents.entityRemove?.subscribe(
  profileCallback("systems/stormTentacleCombat/event:EntityRemoveAfterEventSignal", (event) => {
    const id = event.removedEntityId;
    if (!impacts.has(id)) return;
    scheduleNextTick("systems/stormTentacleCombat", "gameplay", () => {
      const impact = impacts.get(id);
      if (!impact) return;
      impacts.delete(id);
      impact.attack.explosionsRemovedEarly = (impact.attack.explosionsRemovedEarly ?? 0) + 1;
      impact.attack.effectsFailure = "reward explosion removed before completion";
    });
  }),
);
export const expireStormAttackExplosions = () => {
  for (const [id, impact] of impacts)
    if (impact.until < system.currentTick) {
      impacts.delete(id);
      impact.attack.effectsFailure = "reward explosion completion timed out";
    }
};

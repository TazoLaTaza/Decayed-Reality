import { system } from "@minecraft/server";
import type { Entity,Vector3,Dimension } from "@minecraft/server";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { queueStormTerrainExplosion } from "./stormTerrainExplosions.js";
import type { StormAttack } from "./stormTentacleCombat.js";
type Manual = { source: Entity; dimension: Dimension; point: Vector3; radius: number; expires: number };
const manual: Manual[] = [];
export const LEGACY_TENTACLE_EXPLOSIONS = {
  actorRequests: 0,
  actorAccepted: 0,
  manualRequests: 0,
  manualSpawned: 0,
  rejected: 0,
  lastRadius: 0,
  lastMs: 0,
};
export const requestLegacyTentacleExplosion = (
  source: Entity,
  point: Vector3,
  radius: number,
  breaksBlocks: boolean,
): boolean => {
  if (!source.isValid || !Number.isFinite(radius) || radius <= 0 || !source.dimension.isChunkLoaded(point)) {
    LEGACY_TENTACLE_EXPLOSIONS.rejected++;
    return false;
  }
  if (breaksBlocks) {
    LEGACY_TENTACLE_EXPLOSIONS.actorRequests++;
    const attack: StormAttack = {
      kind: "smack",
      stage: "impact",
      started: system.currentTick,
      dimension: source.dimension.id,
      point: { ...point },
      normal: { x: 0, y: 1, z: 0 },
      origin: { ...source.location },
      rotation: source.getRotation(),
      windup: { yaw: 0, pitch: 0, curl: 0, extension: 1 },
      strike: { yaw: 0, pitch: 0, curl: 0, extension: 1 },
      solverError: 0,
      impactValid: true,
      explosionsRequested: 0,
      explosionsSpawned: 0,
      explosionsCompleted: 0,
      growthAwarded: 0,
      executionMs: 0,
      committed: true,
    };
    const accepted = queueStormTerrainExplosion(source.id, source.dimension, attack, point);
    if (accepted) LEGACY_TENTACLE_EXPLOSIONS.actorAccepted++;
    else LEGACY_TENTACLE_EXPLOSIONS.rejected++;
    return accepted;
  }
  if (manual.length >= 16) {
    LEGACY_TENTACLE_EXPLOSIONS.rejected++;
    return false;
  }
  manual.push({
    source,
    dimension: source.dimension,
    point: { ...point },
    radius: Math.min(12, radius) * 3,
    expires: system.currentTick + 20,
  });
  LEGACY_TENTACLE_EXPLOSIONS.manualRequests++;
  return true;
};
export const tickLegacyTentacleExplosions = (): void => {
  const job = manual.shift();
  if (!job) return;
  if (
    !job.source.isValid ||
    system.currentTick > job.expires ||
    job.source.dimension.id !== job.dimension.id ||
    !job.dimension.isChunkLoaded(job.point)
  ) {
    LEGACY_TENTACLE_EXPLOSIONS.rejected++;
    return;
  }
  const start = Date.now();
  try {
    const spawned = job.dimension.createExplosion(job.point, job.radius, {
      breaksBlocks: false,
      source: job.source,
    });
    if (spawned) LEGACY_TENTACLE_EXPLOSIONS.manualSpawned++;
    else LEGACY_TENTACLE_EXPLOSIONS.rejected++;
    LEGACY_TENTACLE_EXPLOSIONS.lastRadius = job.radius;
  } catch (error) {
    LEGACY_TENTACLE_EXPLOSIONS.rejected++;
    reportCaughtError("systems/legacyTentacleExplosion", "bounded non-destructive manual feedback", error);
  } finally {
    LEGACY_TENTACLE_EXPLOSIONS.lastMs = Date.now() - start;
  }
};
scheduleInterval("systems/legacyTentacleExplosion", "gameplay", tickLegacyTentacleExplosions, 1, 65);

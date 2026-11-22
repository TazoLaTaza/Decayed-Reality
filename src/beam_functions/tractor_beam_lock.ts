import type { Entity, Vector3 } from "@minecraft/server";
import { BEAM_CFG } from "../storm_head/config.js";
import { captureBeamLock, isBeamEscapeCooling, isBeamLocked, releaseBeamLock, releaseBeamLocksForSource, tickBeamController } from "../storm_head/beamController.js";

export const TRACTOR_LOCK_CFG = BEAM_CFG;
export const captureTractorBeamLock = (
  entity: Entity,
  source: Entity,
  origin?: Vector3,
  direction?: Vector3,
  endPoint?: Vector3,
): boolean => captureBeamLock(entity, source, origin, direction, endPoint);
export const isTractorBeamLocked = (entity: Entity): boolean => isBeamLocked(entity);
export const isTractorBeamEscapeCooling = (entity: Entity): boolean => isBeamEscapeCooling(entity);
export const releaseTractorBeamLock = (entity: Entity, cooldown = true): void =>
  releaseBeamLock(entity, cooldown);
export const releaseTractorBeamLocksForSource = (source: Entity): void => releaseBeamLocksForSource(source);
export const updateTractorBeamLocks = (_activeIds?: Set<string>): void => tickBeamController();

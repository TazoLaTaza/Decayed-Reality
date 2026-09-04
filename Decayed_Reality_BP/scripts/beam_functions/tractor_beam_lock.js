import { BEAM_CFG } from "../storm_head/config.js";
import { captureBeamLock, isBeamEscapeCooling, isBeamLocked, releaseBeamLock, releaseBeamLocksForSource, tickBeamController } from "../storm_head/beamController.js";
export const TRACTOR_LOCK_CFG = BEAM_CFG;
export const captureTractorBeamLock = (entity, source, origin, direction, endPoint) => captureBeamLock(entity, source, origin, direction, endPoint);
export const isTractorBeamLocked = (entity) => isBeamLocked(entity);
export const isTractorBeamEscapeCooling = (entity) => isBeamEscapeCooling(entity);
export const releaseTractorBeamLock = (entity, cooldown = true) => releaseBeamLock(entity, cooldown);
export const releaseTractorBeamLocksForSource = (source) => releaseBeamLocksForSource(source);
export const updateTractorBeamLocks = (_activeIds) => tickBeamController();

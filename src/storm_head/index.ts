import "./health.js";
import { startStormHeadRuntime } from "./runtime.js";

export { BEAM_CFG, HEAD_CFG, HEAD_SEATS, GROUND_BEAM_CFG, OUTAGE_CFG } from "./config.js";
export {
  captureBeamLock,
  getBeamHits,
  beamRadiusAt,
  isBeamLocked,
  isBeamEscapeCooling,
  releaseBeamLock,
  releaseBeamLocksForSource,
  tickBeamController,
} from "./beamController.js";
export { summonGroundClusters } from "./beamClusters.js";
export { setBeamForceMode, getBeamForceMode } from "./availability.js";
export { setHeadMode, setHeadTarget, clearHeadOverrides, tickHeadController } from "./headController.js";
export { setStormSystemDebug } from "./debug.js";
export { getStormSystemHealth, getStormSystemRoute, formatStormSystemHealth } from "./health.js";
export { startStormHeadRuntime, resetStormHeadRuntimeError } from "./runtime.js";
export { collectBeamSources, makeBeamSource, beamOrigin, beamDirection } from "./source.js";

startStormHeadRuntime();

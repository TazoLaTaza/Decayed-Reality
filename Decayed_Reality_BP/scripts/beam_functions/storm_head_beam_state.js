import { OUTAGE_CFG } from "../storm_head/config.js";
import { getBeamForceMode, setBeamForceMode, tickBeamAvailability } from "../storm_head/availability.js";
export const STORM_HEAD_BEAM_DEFAULTS = OUTAGE_CFG;
export const setStormHeadBeamEnabled = (entity, value) => setBeamForceMode(entity, value ? "on" : "off");
export const resetStormHeadBeamState = (entity) => setBeamForceMode(entity, "auto");
export const getStormHeadBeamMode = (entity) => getBeamForceMode(entity);
export const startStormHeadBeamStateSystem = () => tickBeamAvailability();

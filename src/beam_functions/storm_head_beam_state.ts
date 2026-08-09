import type { Entity } from "@minecraft/server";
import { OUTAGE_CFG } from "../storm_head/config";
import { getBeamForceMode, setBeamForceMode, tickBeamAvailability } from "../storm_head/availability";

export const STORM_HEAD_BEAM_DEFAULTS=OUTAGE_CFG;
export const setStormHeadBeamEnabled=(entity:Entity,value:boolean):void=>setBeamForceMode(entity,value?"on":"off");
export const resetStormHeadBeamState=(entity:Entity):void=>setBeamForceMode(entity,"auto");
export const getStormHeadBeamMode=(entity:Entity)=>getBeamForceMode(entity);
export const startStormHeadBeamStateSystem=():void=>tickBeamAvailability();

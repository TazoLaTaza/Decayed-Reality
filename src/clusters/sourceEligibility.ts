import { isDecadenceCorruptionBlock } from "../decadence/palette.js";

export const isStormAbsorptionProtectedBlock=(typeId:string):boolean=>typeId==="decayed:super_beacon";
export const isClusterSourceBlockType=(typeId:string):boolean=>!isStormAbsorptionProtectedBlock(typeId)&&!isDecadenceCorruptionBlock(typeId);

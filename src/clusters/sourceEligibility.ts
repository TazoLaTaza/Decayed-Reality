import { isDecadenceCorruptionBlock } from "../decadence/palette.js";

export const isStormAbsorptionProtectedBlock=(typeId:string):boolean=>typeId==="decayed:super_beacon"||typeId==="decayed:storm_catalyst_collision"||/^minecraft:light_block(?:_\d+)?$/.test(typeId);
export const isClusterSourceBlockType=(typeId:string):boolean=>!isStormAbsorptionProtectedBlock(typeId)&&!isDecadenceCorruptionBlock(typeId);

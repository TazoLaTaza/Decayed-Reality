import type { Block, Entity, Vector3 } from "@minecraft/server";

export const clamp=(value:number,min:number,max:number):number=>value<min?min:value>max?max:value;
export const lerp=(from:number,to:number,amount:number):number=>from+(to-from)*amount;
export const distanceSquared=(a:Vector3,b:Vector3):number=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
export const magnitude=(vector:Vector3):number=>Math.hypot(vector.x,vector.y,vector.z);
export const normalize=(vector:Vector3):Vector3=>{const length=magnitude(vector);return length?{x:vector.x/length,y:vector.y/length,z:vector.z/length}:{x:0,y:0,z:0}};

export const validEntity=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
export const hasFamily=(entity:Entity,family:string):boolean=>{try{return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch{return false}};
export const getComponentValue=(entity:Entity,id:string,fallback=0):number=>{try{
  const value=(entity as unknown as {getComponent:(componentId:string)=>{value?:number}|undefined}).getComponent(id)?.value;
  return typeof value==="number"?value:fallback;
}catch{return fallback}};

const health=(entity:Entity):number=>{try{return entity.getComponent("minecraft:health")?.currentValue??0}catch{return 0}};

export const isActiveMainStorm=(entity:Entity|undefined|null):boolean=>{
  if(!validEntity(entity)||entity.typeId!=="minecraft:ender_dragon"||health(entity)<=0||!hasFamily(entity,"main_wither_storm"))return false;
  const skin=getComponentValue(entity,"minecraft:skin_id"),variant=getComponentValue(entity,"minecraft:variant");
  return(skin===1&&variant>=1&&variant<=12)||(skin===3&&variant>=16&&variant<=22);
};

export const normalizeCommandedStage=(mark:number):number=>mark>=101&&mark<=104?10:mark;

export const isActiveCommandedStorm=(entity:Entity|undefined|null):boolean=>{
  if(!validEntity(entity)||entity.typeId!=="decayed:commanded_wither"||health(entity)<=1)return false;
  try{if(entity.hasComponent("minecraft:explode"))return false}catch{}
  return normalizeCommandedStage(getComponentValue(entity,"minecraft:mark_variant"))>10;
};

const ignoredTerrain=new Set([
  "minecraft:air","minecraft:cave_air","minecraft:void_air","minecraft:water","minecraft:flowing_water",
  "minecraft:lava","minecraft:flowing_lava","minecraft:fire","minecraft:bedrock","minecraft:barrier",
  "minecraft:end_portal_frame","minecraft:structure_void"
]);
const replaceable=new Set([
  "minecraft:air","minecraft:cave_air","minecraft:void_air","minecraft:water","minecraft:flowing_water",
  "minecraft:lava","minecraft:flowing_lava"
]);

export const isValidTerrainBlock=(block:Block|undefined):block is Block=>{try{return !!block?.isValid&&!ignoredTerrain.has(block.typeId)}catch{return false}};
export const isReplaceableBlock=(block:Block|undefined):block is Block=>{try{return !!block?.isValid&&replaceable.has(block.typeId)}catch{return false}};
export const isSolidBlock=(block:Block|undefined):block is Block=>!!block&&!isReplaceableBlock(block);

export const uniformDiskOffset=(radius:number):{x:number;z:number}=>{
  const angle=Math.random()*Math.PI*2,distance=Math.sqrt(Math.random())*radius;
  return{x:Math.cos(angle)*distance,z:Math.sin(angle)*distance};
};

export const isChunkError=(error:unknown):boolean=>{const text=String(error).toLowerCase();return text.includes("chunk")&&text.includes("load")};

export const hashAngle=(id:string):number=>{
  let hash=2166136261;
  for(let index=0;index<id.length;index++){hash^=id.charCodeAt(index);hash=Math.imul(hash,16777619)}
  return(hash>>>0)/4294967296*Math.PI*2;
};

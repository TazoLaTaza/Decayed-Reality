import { GameMode, Player } from "@minecraft/server";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache";
import { BEAM_AIM, BEAM_CFG } from "./config";
import type { StormGroup } from "./config";
import { directionFromRotation, distSq, normalize, rotationFromDirection } from "./math";

export type BeamSourceKind="storm"|"commanded";
export type BeamSourceData={entity:Entity;kind:BeamSourceKind;origin:Vector3;direction:Vector3;maxDistance:number;radius:number;endRadius:number};

const valid=(e:Entity|undefined|null):e is Entity=>{try{return !!e?.isValid}catch{return false}};
export const hasTag=(e:Entity|undefined|null,tag:string):boolean=>{try{return !!e?.hasTag(tag)}catch{return false}};
export const hasFamily=(e:Entity|undefined|null,family:string):boolean=>{try{return !!e?.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch{return false}};
export const componentValue=(e:Entity,id:string):number=>{try{return Number(e.getComponent(id as never)?.value??0)}catch{return 0}};
export const boolProperty=(e:Entity,id:string,fallback=true):boolean=>{try{const v=e.getProperty(id as never);return typeof v==="boolean"?v:fallback}catch{return fallback}};

export const stormGroup=(storm:Entity):StormGroup|""=>{
  if(!valid(storm)||storm.typeId!=="minecraft:ender_dragon")return"";
  if(hasTag(storm,"s_l"))return"s_l";
  if(hasTag(storm,"s_r"))return"s_r";
  return hasFamily(storm,"main_wither_storm")?"main":"";
};

export const phaseOf=(storm:Entity):string=>{
  if(hasTag(storm,"s_l"))return"severed_left";
  if(hasTag(storm,"s_r"))return"severed_right";
  try{const value=storm.getProperty("decayed:storm_phases" as never);return typeof value==="string"?value:"phase4"}catch{return"phase4"}
};

export const isSeveredPhase=(phase:string):boolean=>phase==="severed_left"||phase==="severed_right";
export const headGroup=(head:Entity):StormGroup=>hasTag(head,"dragon_head_s_l")?"s_l":hasTag(head,"dragon_head_s_r")?"s_r":"main";
export const isSkin10Dragon=(entity:Entity):boolean=>valid(entity)&&entity.typeId==="minecraft:ender_dragon"&&componentValue(entity,"minecraft:skin_id")===10;
export const isHead=(entity:Entity):boolean=>valid(entity)&&(entity.typeId==="decayed:storm_head"||isSkin10Dragon(entity)||hasTag(entity,"dragon_head"));

export const currentStormBodies=():Entity[]=>{
  const out:Entity[]=[];
  for(const dragon of cache.dragons??[]){
    if(!valid(dragon)||!stormGroup(dragon))continue;
    const data=cache.stormDragonDataById?.get(dragon.id);
    if(!data?.isHead)out.push(dragon);
  }
  return out;
};

export const currentHeads=():Entity[]=>{
  const out:Entity[]=[],seen=new Set<string>();
  const add=(entity:Entity|undefined|null):void=>{if(!entity||!isHead(entity)||seen.has(entity.id))return;seen.add(entity.id);out.push(entity)};
  for(const entity of cache.stormHeads??[])add(entity);
  for(const entity of cache.stormHeadDragons??[])add(entity);
  for(const entity of cache.dragons??[])if(valid(entity)&&!stormGroup(entity)&&(isSkin10Dragon(entity)||hasTag(entity,"dragon_head")))add(entity);
  return out;
};

export const nearestHelper=(storm:Entity,left:boolean):Entity|undefined=>{
  const tag=left?"s_l":"s_r",limit=180*180;
  let best:Entity|undefined,bestD=Infinity;
  for(const entity of cache.directionHelpers??[]){
    if(!valid(entity)||entity.dimension.id!==storm.dimension.id||(!hasTag(entity,tag)&&entity.nameTag!==tag))continue;
    const d=distSq(entity.location,storm.location);if(d<bestD){bestD=d;best=entity}
  }
  return bestD<=limit?best:undefined;
};

export const anchorFor=(storm:Entity,phase:string):Entity=>{
  const group=stormGroup(storm);
  if(group==="s_l"||group==="s_r")return storm;
  if(phase==="severed_left")return nearestHelper(storm,true)??storm;
  if(phase==="severed_right")return nearestHelper(storm,false)??storm;
  return storm;
};

const offsetByYaw=(origin:Vector3,direction:Vector3,offset:Vector3):Vector3=>{
  const yaw=Math.atan2(-direction.x,direction.z),sin=Math.sin(yaw),cos=Math.cos(yaw);
  return{x:origin.x+offset.x*cos-offset.z*sin,y:origin.y+offset.y,z:origin.z+offset.x*sin+offset.z*cos};
};

const aimFor=(entity:Entity):{yaw:number;pitch:number;offset:Vector3}=>{
  if(entity.typeId==="decayed:commanded_wither")return{...BEAM_AIM.commanded,offset:BEAM_AIM.commandedOffset};
  if(isSkin10Dragon(entity))return{...BEAM_AIM.dragon10,offset:BEAM_AIM.dragon10Offset};
  return{...BEAM_AIM.stormHead,offset:BEAM_AIM.stormOffset};
};

export const beamOrigin=(entity:Entity):Vector3=>{
  const origin={...entity.location};let direction:Vector3={x:0,y:0,z:1};
  try{direction=normalize(entity.getViewDirection())}catch{try{direction=directionFromRotation(entity.getRotation())}catch{}}
  return offsetByYaw(origin,direction,aimFor(entity).offset);
};

export const beamDirection=(entity:Entity):Vector3=>{
  let base:Vector3|undefined;
  try{base=normalize(entity.getViewDirection())}catch{}
  if(!base)try{base=directionFromRotation(entity.getRotation())}catch{base={x:0,y:0,z:1}}
  const rotation=rotationFromDirection(base),aim=aimFor(entity);
  return directionFromRotation({x:rotation.x+aim.pitch,y:rotation.y+aim.yaw});
};

export const isBeamSource=(entity:Entity):boolean=>{
  if(!valid(entity)||hasTag(entity,"disabled_beam"))return false;
  if(entity.typeId==="decayed:commanded_wither")return boolProperty(entity,"decayed:has_beam",true);
  if(entity.typeId==="decayed:storm_head"||isSkin10Dragon(entity)){
    if(!boolProperty(entity,"decayed:has_beam",true))return false;
    if(entity.typeId==="decayed:storm_head"&&!boolProperty(entity,"decayed:has_target",true))return false;
    try{if(entity.hasComponent("minecraft:is_sheared" as never))return false}catch{}
    return true;
  }
  return false;
};

export const makeBeamSource=(entity:Entity):BeamSourceData|undefined=>{
  if(!isBeamSource(entity))return undefined;
  const kind:BeamSourceKind=entity.typeId==="decayed:commanded_wither"?"commanded":"storm";
  return{
    entity,kind,origin:beamOrigin(entity),direction:beamDirection(entity),
    maxDistance:kind==="commanded"?BEAM_CFG.commandedMaxDistance:BEAM_CFG.stormMaxDistance,
    radius:kind==="commanded"?BEAM_CFG.commandedRadius:BEAM_CFG.stormRadius,
    endRadius:kind==="commanded"?BEAM_CFG.commandedEndRadius:BEAM_CFG.stormEndRadius
  };
};

export const collectBeamSources=():BeamSourceData[]=>{
  const out:BeamSourceData[]=[],seen=new Set<string>();
  const add=(entity:Entity|undefined|null):void=>{if(!entity||seen.has(entity.id))return;const data=makeBeamSource(entity);if(!data)return;seen.add(entity.id);out.push(data)};
  for(const entity of cache.stormHeads??[])add(entity);
  for(const entity of cache.stormHeadDragons??[])add(entity);
  for(const entity of cache.commandedWithers??[])add(entity);
  return out;
};

export const targetPoint=(entity:Entity):Vector3=>{
  if(entity.typeId==="minecraft:ender_dragon")return entity.location;
  try{const fn=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;if(typeof fn==="function")return fn.call(entity)}catch{}
  return entity.location;
};

export const isSurvival=(player:Player):boolean=>{try{const mode=player.getGameMode();return mode===GameMode.Survival||String(mode).toLowerCase().includes("survival")}catch{return false}};

const excludedTypes=new Set(["minecraft:wither","minecraft:falling_block","minecraft:item","minecraft:armor_stand","decayed:storm_head","decayed:commanded_wither","decayed:wither_storm","decayed:skybox","misc:dark_sky","misc:sky","misc:sky_ambient","decayed:firework_bundle","misc:beam","misc:crystal","misc:raycast"]);

export const canBeamTarget=(source:Entity,target:Entity):boolean=>{
  if(!valid(target)||target.id===source.id||excludedTypes.has(target.typeId))return false;
  if(target.typeId==="minecraft:ender_dragon"||hasFamily(target,"wither_storm")||hasFamily(target,"main_wither_storm"))return false;
  try{if(target.hasComponent("projectile" as never))return false}catch{}
  if(target instanceof Player)return isSurvival(target)&&!hasTag(source,"symbiont");
  if(target.typeId==="decayed:cluster"){
    try{return target.getProperty("decayed:pullable" as never)===true&&!hasTag(target,"cluster_child")&&!hasTag(target,"cluster_glued_child")}catch{return false}
  }
  try{const stack=target.getComponent("item" as never)?.itemStack;if(stack?.hasTag("decayed:command_block_tool"))return false}catch{}
  return true;
};

export const sourceRotation=(source:Entity):Vector2=>{try{return source.getRotation()}catch{return{x:0,y:0}}};

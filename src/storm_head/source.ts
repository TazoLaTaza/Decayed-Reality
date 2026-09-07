import { reportCaughtError } from "../core/diagnostics.js";
import { GameMode, Player } from "@minecraft/server";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { BEAM_AIM, BEAM_CFG } from "./config.js";
import type { StormGroup } from "./config.js";
import { directionFromRotation, distSq, lookRotation, normalize, rotationFromDirection, wrap180 } from "./math.js";

export type BeamSourceKind="storm"|"commanded";
export type BeamSourceData={entity:Entity;kind:BeamSourceKind;origin:Vector3;direction:Vector3;maxDistance:number;length:number;radius:number;endRadius:number};

const valid=(e:Entity|undefined|null):e is Entity=>{try{return !!e?.isValid}catch(error){reportCaughtError("storm_head/source","return !!e?.isValid at source line 11",error);return false}};
export const hasTag=(e:Entity|undefined|null,tag:string):boolean=>{try{return !!e?.hasTag(tag)}catch(error){reportCaughtError("storm_head/source","return !!e?.hasTag(tag) at source line 12",error);return false}};
export const hasFamily=(e:Entity|undefined|null,family:string):boolean=>{try{return !!e?.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch(error){reportCaughtError("storm_head/source","return !!e?.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 13",error);return false}};
export const componentValue=(e:Entity,id:string):number=>{try{const component=e.getComponent(id as never) as unknown as {value?:unknown}|undefined;return Number(component?.value??0)}catch(error){reportCaughtError("storm_head/source","read numeric entity component value",error);return 0}};
export const boolProperty=(e:Entity,id:string,fallback=true):boolean=>{try{const v=e.getProperty(id as never);return typeof v==="boolean"?v:fallback}catch(error){reportCaughtError("storm_head/source","const v=e.getProperty(id as never);return typeof v===\"boolean\"?v:fallback at source line 15",error);return fallback}};

export const stormGroup=(storm:Entity):StormGroup|""=>{if(!valid(storm)||storm.typeId!=="minecraft:ender_dragon")return"";if(hasTag(storm,"s_l"))return"s_l";if(hasTag(storm,"s_r"))return"s_r";return hasFamily(storm,"main_wither_storm")?"main":""};
export const phaseOf=(storm:Entity):string=>{if(hasTag(storm,"s_l"))return"severed_left";if(hasTag(storm,"s_r"))return"severed_right";try{const value=storm.getProperty("decayed:storm_phases" as never);return typeof value==="string"?value:"phase4"}catch(error){reportCaughtError("storm_head/source","const value=storm.getProperty(\"decayed:storm_phases\" as never);return typeof value===\"string\"?value:\"phase4\" at source line 18",error);return"phase4"}};
export const isSeveredPhase=(phase:string):boolean=>phase==="severed_left"||phase==="severed_right";
export const headGroup=(head:Entity):StormGroup=>hasTag(head,"dragon_head_s_l")?"s_l":hasTag(head,"dragon_head_s_r")?"s_r":"main";
export const isSkin10Dragon=(entity:Entity):boolean=>valid(entity)&&entity.typeId==="minecraft:ender_dragon"&&componentValue(entity,"minecraft:skin_id")===10;
export const isHead=(entity:Entity):boolean=>valid(entity)&&(entity.typeId==="decayed:storm_head"||isSkin10Dragon(entity)||hasTag(entity,"dragon_head"));

export const currentStormBodies=():Entity[]=>{const out:Entity[]=[];for(const dragon of cache.dragons??[]){if(!valid(dragon)||!stormGroup(dragon))continue;const data=cache.stormDragonDataById?.get(dragon.id);if(!data?.isHead)out.push(dragon)}return out};
export const currentHeads=():Entity[]=>{const out:Entity[]=[],seen=new Set<string>();const add=(entity:Entity|undefined|null):void=>{if(!entity||!isHead(entity)||seen.has(entity.id))return;seen.add(entity.id);out.push(entity)};for(const entity of cache.stormHeads??[])add(entity);for(const entity of cache.stormHeadDragons??[])add(entity);for(const entity of cache.dragons??[])if(valid(entity)&&!stormGroup(entity)&&(isSkin10Dragon(entity)||hasTag(entity,"dragon_head")))add(entity);return out};

export const nearestHelper=(storm:Entity,left:boolean):Entity|undefined=>{const tag=left?"s_l":"s_r",limit=180*180;let best:Entity|undefined,bestD=Infinity;for(const entity of cache.directionHelpers??[]){if(!valid(entity)||entity.dimension.id!==storm.dimension.id||(!hasTag(entity,tag)&&entity.nameTag!==tag))continue;const d=distSq(entity.location,storm.location);if(d<bestD){bestD=d;best=entity}}return bestD<=limit?best:undefined};
export const anchorFor=(storm:Entity,phase:string):Entity=>{const group=stormGroup(storm);if(group==="s_l"||group==="s_r")return storm;if(phase==="severed_left")return nearestHelper(storm,true)??storm;if(phase==="severed_right")return nearestHelper(storm,false)??storm;return storm};

const offsetByYaw=(origin:Vector3,direction:Vector3,offset:Vector3):Vector3=>{const yaw=Math.atan2(-direction.x,direction.z),sin=Math.sin(yaw),cos=Math.cos(yaw);return{x:origin.x+offset.x*cos-offset.z*sin,y:origin.y+offset.y,z:origin.z+offset.x*sin+offset.z*cos}};
const aimFor=(entity:Entity):{yaw:number;pitch:number;offset:Vector3}=>entity.typeId==="decayed:commanded_wither"?{...BEAM_AIM.commanded,offset:BEAM_AIM.commandedOffset}:isSkin10Dragon(entity)?{...BEAM_AIM.dragon10,offset:BEAM_AIM.dragon10Offset}:{...BEAM_AIM.stormHead,offset:BEAM_AIM.stormOffset};
const baseDirection=(entity:Entity):Vector3=>{
  if(entity.typeId==="decayed:storm_head"||isSkin10Dragon(entity))try{return directionFromRotation(entity.getRotation())}catch(error){reportCaughtError("storm_head/source","return directionFromRotation(entity.getRotation()) at source line 33",error);}
  try{return normalize(entity.getViewDirection())}catch(error){reportCaughtError("storm_head/source","return normalize(entity.getViewDirection()) at source line 34",error);}
  try{return directionFromRotation(entity.getRotation())}catch(error){reportCaughtError("storm_head/source","return directionFromRotation(entity.getRotation()) at source line 35",error);return{x:0,y:0,z:1}}
};

export const beamOrigin=(entity:Entity):Vector3=>offsetByYaw({...entity.location},baseDirection(entity),aimFor(entity).offset);
export const beamDirection=(entity:Entity):Vector3=>{const rotation=rotationFromDirection(baseDirection(entity)),aim=aimFor(entity);return directionFromRotation({x:rotation.x+aim.pitch,y:rotation.y+aim.yaw})};
export const beamAimRotation=(entity:Entity,position:Vector3,point:Vector3):Vector2=>{
  const aim=aimFor(entity),raw=lookRotation(offsetByYaw(position,baseDirection(entity),aim.offset),point);
  return{x:raw.x-aim.pitch,y:wrap180(raw.y-aim.yaw)};
};

export const isBeamSource=(entity:Entity):boolean=>{
  if(!valid(entity)||hasTag(entity,"disabled_beam"))return false;
  if(entity.typeId==="decayed:commanded_wither")return boolProperty(entity,"decayed:has_beam",true);
  if(entity.typeId==="decayed:storm_head"||isSkin10Dragon(entity)){
    if(!boolProperty(entity,"decayed:has_beam",true))return false;
    if(entity.typeId==="decayed:storm_head"&&!boolProperty(entity,"decayed:has_target",true))return false;
    try{if(entity.hasComponent("minecraft:is_sheared" as never))return false}catch(error){reportCaughtError("storm_head/source","if(entity.hasComponent(\"minecraft:is_sheared\" as never))return false at source line 47",error);}
    return true;
  }
  return false;
};

const beamLength=(entity:Entity,kind:BeamSourceKind,maxDistance:number):number=>{if(kind==="commanded")return maxDistance;try{const value=Number(entity.getProperty("decayed:beam_distance" as never));return Number.isFinite(value)?Math.max(3,Math.min(maxDistance,value)):maxDistance}catch(error){reportCaughtError("storm_head/source","read beam visual distance",error);return maxDistance}};
export const makeBeamSource=(entity:Entity):BeamSourceData|undefined=>{if(!isBeamSource(entity))return undefined;const kind:BeamSourceKind=entity.typeId==="decayed:commanded_wither"?"commanded":"storm",maxDistance=kind==="commanded"?BEAM_CFG.commandedMaxDistance:BEAM_CFG.stormMaxDistance;return{entity,kind,origin:beamOrigin(entity),direction:beamDirection(entity),maxDistance,length:beamLength(entity,kind,maxDistance),radius:kind==="commanded"?BEAM_CFG.commandedRadius:BEAM_CFG.stormRadius,endRadius:kind==="commanded"?BEAM_CFG.commandedEndRadius:BEAM_CFG.stormEndRadius}};
export const collectBeamSources=():BeamSourceData[]=>{const out:BeamSourceData[]=[],seen=new Set<string>();const add=(entity:Entity|undefined|null):void=>{if(!entity||seen.has(entity.id))return;const data=makeBeamSource(entity);if(!data)return;seen.add(entity.id);out.push(data)};for(const entity of cache.stormHeads??[])add(entity);for(const entity of cache.stormHeadDragons??[])add(entity);for(const entity of cache.commandedWithers??[])add(entity);return out};

export const targetPoint=(entity:Entity):Vector3=>{if(entity.typeId==="minecraft:ender_dragon")return entity.location;try{const fn=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;if(typeof fn==="function")return fn.call(entity)}catch(error){reportCaughtError("storm_head/source","const fn=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;if(typeof fn===\"function\")return fn.call(entity) at source line 56",error);}return entity.location};
export const isSurvival=(player:Player):boolean=>{try{const mode=player.getGameMode();return mode===GameMode.Survival||String(mode).toLowerCase().includes("survival")}catch(error){reportCaughtError("storm_head/source","const mode=player.getGameMode();return mode===GameMode.Survival||String(mode).toLowerCase().includes(\"survival\") at source line 57",error);return false}};
const excludedTypes=new Set(["minecraft:wither","minecraft:falling_block","minecraft:item","minecraft:armor_stand","decayed:storm_head","decayed:commanded_wither","decayed:wither_storm","decayed:primed_formidibomb","decayed:skybox","misc:dark_sky","misc:sky","misc:sky_ambient","decayed:firework_bundle","misc:beam","misc:crystal","misc:raycast"]);
export const canBeamTarget=(source:Entity,target:Entity):boolean=>{if(!valid(target)||target.id===source.id||excludedTypes.has(target.typeId))return false;if(target.typeId==="minecraft:ender_dragon"||hasFamily(target,"wither_storm")||hasFamily(target,"main_wither_storm"))return false;try{if(target.hasComponent("projectile" as never))return false}catch(error){reportCaughtError("storm_head/source","check projectile component while filtering beam target",error);}if(target instanceof Player)return isSurvival(target)&&!hasTag(source,"symbiont");if(target.typeId==="decayed:cluster"){try{return(target.getProperty("decayed:pullable" as never)===true||hasTag(target,"beam_ground_cluster"))&&!hasTag(target,"cluster_child")&&!hasTag(target,"cluster_glued_child")}catch(error){reportCaughtError("storm_head/source","read cluster pullability while filtering beam target",error);return false}}try{const component=target.getComponent("item" as never) as unknown as {itemStack?:{hasTag:(tag:string)=>boolean}}|undefined;if(component?.itemStack?.hasTag("decayed:command_block_tool"))return false}catch(error){reportCaughtError("storm_head/source","inspect item stack while filtering beam target",error);}return true};
export const sourceRotation=(source:Entity):Vector2=>{try{return source.getRotation()}catch(error){reportCaughtError("storm_head/source","return source.getRotation() at source line 60",error);return{x:0,y:0}}};

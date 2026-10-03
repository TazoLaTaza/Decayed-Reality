import { isCatalystState,isStormBodyDragon } from "../core/stormIdentity.js";
import { headStates } from "./state.js";
import { dragonBeamProfile } from "./beamShape.js";
import { ownedStormHeads,ownedStormBodies,commandedHeadOwners,commandedHeadOwner,isCommandedHead,managedCommandedHeads } from "./commandedHeads.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { GameMode, Player } from "@minecraft/server";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { BEAM_AIM, BEAM_CFG } from "./config.js";
import type { StormGroup } from "./config.js";
import { directionFromRotation, distSq, dot, lookRotation, normalize, rotationFromDirection, wrap180 } from "./math.js";
import { basisOffset, orientationBasis } from "./orientationMath.js";

export type BeamSourceKind="storm"|"commanded";
export type BeamSourceData={entity:Entity;kind:BeamSourceKind;origin:Vector3;direction:Vector3;maxDistance:number;length:number;radius:number;endRadius:number;height?:number;endHeight?:number};

const valid=(e:Entity|undefined|null):e is Entity=>{try{return !!e?.isValid}catch(error){reportCaughtError("storm_head/source","return !!e?.isValid at source line 11",error);return false}};
export const hasTag=(e:Entity|undefined|null,tag:string):boolean=>{try{return !!e?.hasTag(tag)}catch(error){reportCaughtError("storm_head/source","return !!e?.hasTag(tag) at source line 12",error);return false}};
export const hasFamily=(e:Entity|undefined|null,family:string):boolean=>{try{return !!e?.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch(error){reportCaughtError("storm_head/source","return !!e?.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 13",error);return false}};
export const componentValue=(e:Entity,id:string):number=>{try{const component=e.getComponent(id as never) as unknown as {value?:unknown}|undefined;return Number(component?.value??0)}catch(error){reportCaughtError("storm_head/source","read numeric entity component value",error);return 0}};
export const boolProperty=(e:Entity,id:string,fallback=true):boolean=>{try{const v=e.getProperty(id as never);return typeof v==="boolean"?v:fallback}catch(error){reportCaughtError("storm_head/source","const v=e.getProperty(id as never);return typeof v===\"boolean\"?v:fallback at source line 15",error);return fallback}};

export const stormGroup=(storm:Entity):StormGroup|""=>{if(!valid(storm))return"";if(isCatalystState(storm))return"commanded";if(!isStormBodyDragon(storm))return"";if(hasTag(storm,"s_l")||componentValue(storm,"minecraft:variant")===14)return"s_l";if(hasTag(storm,"s_r")||componentValue(storm,"minecraft:variant")===15)return"s_r";return hasFamily(storm,"main_wither_storm")?"main":""};
export const phaseOf=(storm:Entity):string=>{if(isCatalystState(storm))return"commanded";if(!stormGroup(storm))return"";if(hasTag(storm,"s_l"))return"severed_left";if(hasTag(storm,"s_r"))return"severed_right";try{const value=storm.getProperty("decayed:storm_phases" as never);return typeof value==="string"?value:"phase4"}catch(error){reportCaughtError("storm_head/source","const value=storm.getProperty(\"decayed:storm_phases\" as never);return typeof value===\"string\"?value:\"phase4\" at source line 18",error);return"phase4"}};
export const isSeveredPhase=(phase:string):boolean=>phase==="severed_left"||phase==="severed_right";
export const headGroup=(head:Entity):StormGroup=>isCommandedHead(head)?"commanded":hasTag(head,"dragon_head_s_l")?"s_l":hasTag(head,"dragon_head_s_r")?"s_r":"main";
export const isSkin10Dragon=(entity:Entity):boolean=>valid(entity)&&entity.typeId==="minecraft:ender_dragon"&&componentValue(entity,"minecraft:skin_id")===10;
export const isHead=(entity:Entity):boolean=>valid(entity)&&(entity.typeId==="decayed:storm_head"||isSkin10Dragon(entity)||hasTag(entity,"dragon_head"));

export const currentStormBodies=():Entity[]=>{const out:Entity[]=[];for(const dragon of cache.dragons??[]){if(!valid(dragon)||!stormGroup(dragon))continue;const data=cache.stormDragonDataById?.get(dragon.id);if(!data?.isHead)out.push(dragon)}for(const owner of [...commandedHeadOwners(),...ownedStormBodies()])if(!out.some(e=>e.id===owner.id))out.push(owner);return out};
export const currentHeads=():Entity[]=>{const out:Entity[]=[],seen=new Set<string>();const add=(entity:Entity|undefined|null):void=>{if(!entity||!isHead(entity)||seen.has(entity.id))return;seen.add(entity.id);out.push(entity)};for(const entity of [...managedCommandedHeads(),...ownedStormHeads()])add(entity);for(const entity of cache.stormHeads??[])add(entity);for(const entity of cache.stormHeadDragons??[])add(entity);for(const entity of cache.dragons??[])if(valid(entity)&&!stormGroup(entity)&&(isSkin10Dragon(entity)||hasTag(entity,"dragon_head")))add(entity);return out};

export const nearestHelper=(storm:Entity,left:boolean):Entity|undefined=>{const tag=left?"s_l":"s_r",limit=180*180;let best:Entity|undefined,bestD=Infinity;for(const entity of cache.directionHelpers??[]){if(!valid(entity)||entity.dimension.id!==storm.dimension.id||(!hasTag(entity,tag)&&entity.nameTag!==tag))continue;const d=distSq(entity.location,storm.location);if(d<bestD){bestD=d;best=entity}}return bestD<=limit?best:undefined};
export const anchorFor=(storm:Entity,phase:string):Entity=>{const group=stormGroup(storm);if(group==="s_l"||group==="s_r")return storm;if(phase==="severed_left")return nearestHelper(storm,true)??storm;if(phase==="severed_right")return nearestHelper(storm,false)??storm;return storm};

const offsetByYaw=(origin:Vector3,direction:Vector3,offset:Vector3):Vector3=>{const yaw=Math.atan2(-direction.x,direction.z),sin=Math.sin(yaw),cos=Math.cos(yaw);return{x:origin.x+offset.x*cos-offset.z*sin,y:origin.y+offset.y,z:origin.z+offset.x*sin+offset.z*cos}};
const headScale=(entity:Entity):number=>isSkin10Dragon(entity)?Math.max(.1,Math.min(4,componentValue(entity,"minecraft:scale")||Number(entity.getProperty("decayed:head_scale"))||(isCommandedHead(entity)?.4:1))):1;
const aimFor=(entity:Entity):{yaw:number;pitch:number;offset:Vector3}=>isCatalystState(entity)?{...BEAM_AIM.commanded,offset:BEAM_AIM.commandedOffset}:isSkin10Dragon(entity)?{...BEAM_AIM.dragon10,offset:BEAM_AIM.dragon10Offset}:{...BEAM_AIM.stormHead,offset:BEAM_AIM.stormOffset};
const baseDirection=(entity:Entity):Vector3=>{
  const controlled=headStates.get(entity.id);if(controlled)return directionFromRotation(controlled.rotation);
  if(entity.typeId==="decayed:storm_head"||isSkin10Dragon(entity))try{return directionFromRotation(entity.getRotation())}catch(error){reportCaughtError("storm_head/source","return directionFromRotation(entity.getRotation()) at source line 33",error);}
  try{return normalize(entity.getViewDirection())}catch(error){reportCaughtError("storm_head/source","return normalize(entity.getViewDirection()) at source line 34",error);}
  try{return directionFromRotation(entity.getRotation())}catch(error){reportCaughtError("storm_head/source","return directionFromRotation(entity.getRotation()) at source line 35",error);return{x:0,y:0,z:1}}
};

const rolledBeamOrigin=(entity:Entity,position:Vector3,offset:Vector3,scale:number):Vector3=>{
 const controlled=headStates.get(entity.id),origin=offsetByYaw(position,baseDirection(entity),{x:offset.x*scale,y:offset.y*scale,z:offset.z*scale});
 if(!controlled?.roll)return origin;
 const dragon=isSkin10Dragon(entity),pivot=offsetByYaw(position,baseDirection(entity),{x:0,y:(dragon?48.2:40.3)/16*scale,z:-(dragon?48:39)/16*scale}),delta={x:origin.x-pivot.x,y:origin.y-pivot.y,z:origin.z-pivot.z},b=orientationBasis(controlled.rotation),rotated=basisOffset(orientationBasis(controlled.rotation,controlled.roll),[dot(delta,b.left),dot(delta,b.up),dot(delta,b.forward)]);
 return{x:pivot.x+rotated.x,y:pivot.y+rotated.y,z:pivot.z+rotated.z};
};
export const beamOrigin=(entity:Entity):Vector3=>{const aim=aimFor(entity);return rolledBeamOrigin(entity,entity.location,aim.offset,headScale(entity));};
export const beamDirection=(entity:Entity):Vector3=>{const rotation=rotationFromDirection(baseDirection(entity)),aim=aimFor(entity);return directionFromRotation({x:rotation.x+aim.pitch,y:rotation.y+aim.yaw})};
export const beamAimRotation=(entity:Entity,position:Vector3,point:Vector3):Vector2=>{
  const aim=aimFor(entity),scale=headScale(entity),raw=lookRotation(rolledBeamOrigin(entity,position,aim.offset,scale),point);
  return{x:raw.x-aim.pitch,y:wrap180(raw.y-aim.yaw)};
};

export const isHeadActive=(entity:Entity):boolean=>valid(entity)&&!entity.getComponent("minecraft:is_chested")&&(entity.getComponent("minecraft:health")?.currentValue??1)>0;

export const isBeamSource=(entity:Entity):boolean=>{
  if(!isHeadActive(entity)||hasTag(entity,"disabled_beam"))return false;
  if(isCatalystState(entity))return false;
  if(entity.typeId==="decayed:storm_head"||isSkin10Dragon(entity)){
    if(isCommandedHead(entity)&&!commandedHeadOwner(entity))return false;
    if(!boolProperty(entity,"decayed:has_beam",false))return false;
    if(entity.typeId==="decayed:storm_head"&&!boolProperty(entity,"decayed:has_target",true))return false;
    try{if(entity.hasComponent("minecraft:is_sheared" as never))return false}catch(error){reportCaughtError("storm_head/source","if(entity.hasComponent(\"minecraft:is_sheared\" as never))return false at source line 47",error);}
    return true;
  }
  return false;
};

const beamLength=(entity:Entity,kind:BeamSourceKind,maxDistance:number):number=>{try{const value=Number(entity.getProperty("decayed:beam_distance" as never));return Number.isFinite(value)?Math.max(3,Math.min(maxDistance,value)):maxDistance}catch(error){reportCaughtError("storm_head/source","read beam visual distance",error);return maxDistance}};
export const makeBeamSource=(entity:Entity):BeamSourceData|undefined=>{if(!isBeamSource(entity))return undefined;const kind:BeamSourceKind=isCatalystState(entity)?"commanded":"storm",maxDistance=kind==="commanded"||isCommandedHead(entity)?BEAM_CFG.commandedMaxDistance:BEAM_CFG.stormMaxDistance;return{entity,kind,origin:beamOrigin(entity),direction:beamDirection(entity),maxDistance,length:beamLength(entity,kind,maxDistance),radius:kind==="commanded"?BEAM_CFG.commandedRadius:BEAM_CFG.stormRadius,endRadius:kind==="commanded"?BEAM_CFG.commandedEndRadius:BEAM_CFG.stormEndRadius,...(isSkin10Dragon(entity)?dragonBeamProfile(headScale(entity)):{})}};
export const collectBeamSources=():BeamSourceData[]=>{const out:BeamSourceData[]=[],seen=new Set<string>();const add=(entity:Entity|undefined|null):void=>{if(!entity||seen.has(entity.id))return;const data=makeBeamSource(entity);if(!data)return;seen.add(entity.id);out.push(data)};for(const entity of [...managedCommandedHeads(),...ownedStormHeads()])add(entity);for(const entity of cache.stormHeads??[])add(entity);for(const entity of cache.stormHeadDragons??[])add(entity);return out};

export const targetPoint=(entity:Entity):Vector3=>{if(entity.typeId==="minecraft:ender_dragon")return entity.location;try{const fn=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;if(typeof fn==="function")return fn.call(entity)}catch(error){reportCaughtError("storm_head/source","const fn=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;if(typeof fn===\"function\")return fn.call(entity) at source line 56",error);}return entity.location};
export const isSurvival=(player:Player):boolean=>{try{const mode=player.getGameMode();return mode===GameMode.Survival||mode===GameMode.Adventure||String(mode).toLowerCase().includes("survival")}catch(error){reportCaughtError("storm_head/source","const mode=player.getGameMode();return mode===GameMode.Survival||String(mode).toLowerCase().includes(\"survival\") at source line 57",error);return false}};
const excludedTypes=new Set(["minecraft:wither","minecraft:falling_block","minecraft:armor_stand","decayed:storm_head","decayed:wither_storm","decayed:primed_formidibomb","decayed:skybox","misc:dark_sky","misc:sky","misc:sky_ambient","decayed:firework_bundle","misc:beam","misc:crystal","misc:raycast"]);
export const canBeamTarget=(source:Entity,target:Entity):boolean=>{if(!valid(target)||target.id===source.id||excludedTypes.has(target.typeId))return false;if(target.typeId==="minecraft:ender_dragon"||hasFamily(target,"wither_storm")||hasFamily(target,"main_wither_storm"))return false;try{if(target.hasComponent("projectile" as never))return false}catch(error){reportCaughtError("storm_head/source","check projectile component while filtering beam target",error);}if(target instanceof Player)return isSurvival(target)&&!hasTag(source,"symbiont");if(target.typeId==="decayed:cluster"){try{return target.getProperty("decayed:pullable" as never)===true&&!hasTag(target,"cluster_child")&&!hasTag(target,"cluster_glued_child")}catch(error){reportCaughtError("storm_head/source","read cluster pullability while filtering beam target",error);return false}}try{const component=target.getComponent("item" as never) as unknown as {itemStack?:{hasTag:(tag:string)=>boolean}}|undefined;if(component?.itemStack?.hasTag("decayed:command_block_tool"))return false}catch(error){reportCaughtError("storm_head/source","inspect item stack while filtering beam target",error);}return true};
export const sourceRotation=(source:Entity):Vector2=>{try{return source.getRotation()}catch(error){reportCaughtError("storm_head/source","return source.getRotation() at source line 60",error);return{x:0,y:0}}};

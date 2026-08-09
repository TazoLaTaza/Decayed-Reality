import { Player, system } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache_bridge";
import { getBeamDir, getBeamLoc, norm } from "./beam_loc";
import { adjustAngle, calculateAngle, clamp, dist, dot } from "./beam_math";
import { isBeamSource, isSurvival, shouldSkipTarget, valid } from "./beam_filters";
import { cleanupAbsorbed, entityMap, markAbsorbed } from "./beam_state";
import { pullEntitySmooth, pullEntityWithVelocity } from "./beam_pull";
import { captureTractorBeamLock, isTractorBeamEscapeCooling, updateTractorBeamLocks } from "./tractor_beam_lock";
import { startStormHeadBeamStateSystem } from "./storm_head_beam_state";

export type BeamSourceKind="storm"|"commanded";
export type BeamSourceData={entity:Entity;kind:BeamSourceKind;loc:Vector3;pullLoc:Vector3;dir:Vector3;maxDistance:number;radius:number;endRadius:number;pull:number;pullY?:number};
type Hit={entity:Entity;t:number};

export const BEAM_CFG={
  tick:1,
  stormMaxDistance:256,
  commandedMaxDistance:128,
  stormRadius:2.25,
  stormEndRadius:11.25,
  commandedRadius:5.5,
  commandedEndRadius:5.5,
  stormPull:0.3,
  stormPullY:undefined as number|undefined,
  commandedPull:0.2,
  commandedPullY:undefined as number|undefined,
  playerPull:0.066,
  playerMaxImpulse:0.054,
  playerVelocityDamp:0.45,
  stormPullForward:0,
  stormPullDown:-2,
  stormPitchForward:3,
  commandedPullForward:2,
  commandedPullDown:2,
  commandedPitchForward:2,
  rotateCommanded:true,
  commandedRotateDistance:7,
  includeSolidBlocks:false
};

const collectBeamSources=(dimension?:Dimension|null):Entity[]=>{
  const out:Entity[]=[],used=new Set<string>();
  const add=(entity:Entity|undefined|null):void=>{
    if(!entity||!isBeamSource(entity))return;
    if(dimension&&entity.dimension.id!==dimension.id)return;
    if(used.has(entity.id))return;
    used.add(entity.id);out.push(entity);
  };
  for(const head of cache.stormHeads??[])add(head);
  for(const dragon of cache.dragons??[])add(dragon);
  for(const commanded of cache.commandedWithers??[])add(commanded);
  return out;
};

const entityLocation=(entity:Entity):Vector3|undefined=>{try{return entity.location}catch{return undefined}};

const getTargetPoint=(entity:Entity):Vector3|undefined=>{
  if(entity.typeId==="minecraft:ender_dragon")return entityLocation(entity);
  try{
    const getHead=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;
    if(typeof getHead==="function")return getHead.call(entity);
  }catch{}
  return entityLocation(entity);
};

export const makeBeamSourceData=(source:Entity):BeamSourceData|null=>{
  if(!isBeamSource(source))return null;
  try{
    const kind:BeamSourceKind=source.typeId==="decayed:commanded_wither"?"commanded":"storm";
    const loc=getBeamLoc(source),dir=norm(getBeamDir(source));
    return{
      entity:source,kind,loc,pullLoc:loc,dir,
      maxDistance:kind==="commanded"?BEAM_CFG.commandedMaxDistance:BEAM_CFG.stormMaxDistance,
      radius:kind==="commanded"?BEAM_CFG.commandedRadius:BEAM_CFG.stormRadius,
      endRadius:kind==="commanded"?BEAM_CFG.commandedEndRadius:BEAM_CFG.stormEndRadius,
      pull:kind==="commanded"?BEAM_CFG.commandedPull:BEAM_CFG.stormPull,
      pullY:kind==="commanded"?BEAM_CFG.commandedPullY:BEAM_CFG.stormPullY
    };
  }catch{return null}
};

export const collectBeamSourceData=(dimension?:Dimension|null):BeamSourceData[]=>{
  const out:BeamSourceData[]=[];
  for(const source of collectBeamSources(dimension)){const data=makeBeamSourceData(source);if(data)out.push(data)}
  return out;
};

export const beamRadiusAt=(source:BeamSourceData,t:number):number=>{
  const distance=clamp(t,0,source.maxDistance);
  return source.maxDistance<=0?source.radius:source.radius+(source.endRadius-source.radius)*(distance/source.maxDistance);
};

const maxRayDistance=(source:BeamSourceData):number=>{
  if(!BEAM_CFG.includeSolidBlocks)return source.maxDistance;
  try{
    const hit=source.entity.dimension.getBlockFromRay(source.loc,source.dir,{maxDistance:source.maxDistance,includeLiquidBlocks:false,includePassableBlocks:false});
    if(!hit?.block)return source.maxDistance;
    const block=hit.block.location;
    return dist(source.loc,{x:block.x+0.5,y:block.y+0.5,z:block.z+0.5});
  }catch{return source.maxDistance}
};

export const getBeamHits=(source:BeamSourceData):Entity[]=>{
  let nearby:Entity[]=[];
  try{nearby=source.entity.dimension.getEntities({location:source.loc,maxDistance:source.maxDistance,excludeTypes:["misc:raycast"]})}catch{return[]}

  const maxDistance=maxRayDistance(source),hits:Hit[]=[];
  for(const target of nearby){
    if(shouldSkipTarget(source.entity,target))continue;
    const position=getTargetPoint(target);
    if(!position)continue;
    const delta={x:position.x-source.loc.x,y:position.y-source.loc.y,z:position.z-source.loc.z};
    const t=dot(delta,source.dir);
    if(t<0||t>maxDistance)continue;
    const closest={x:source.loc.x+source.dir.x*t,y:source.loc.y+source.dir.y*t,z:source.loc.z+source.dir.z*t};
    const dx=position.x-closest.x,dy=position.y-closest.y,dz=position.z-closest.z,radius=beamRadiusAt(source,t);
    if(dx*dx+dy*dy+dz*dz<=radius*radius)hits.push({entity:target,t});
  }
  hits.sort((a,b)=>a.t-b.t);
  return hits.map(hit=>hit.entity);
};

const rotateCommandedToward=(source:Entity,target:Entity):void=>{
  if(!BEAM_CFG.rotateCommanded||source.typeId!=="decayed:commanded_wither"||target.typeId==="decayed:cluster")return;
  const sourceLoc=entityLocation(source),targetLoc=entityLocation(target);
  if(!sourceLoc||!targetLoc||dist(sourceLoc,targetLoc)>=BEAM_CFG.commandedRotateDistance)return;
  try{const angle=calculateAngle(sourceLoc,targetLoc);source.setRotation({x:45,y:adjustAngle(source.getRotation(),angle,0.22)})}catch{}
};

export const beamPullPoint=(source:BeamSourceData):Vector3=>{
  const location=source.pullLoc,direction=source.dir;
  const forward=source.kind==="commanded"?BEAM_CFG.commandedPullForward:BEAM_CFG.stormPullForward;
  const down=source.kind==="commanded"?BEAM_CFG.commandedPullDown:BEAM_CFG.stormPullDown;
  const pitchForward=source.kind==="commanded"?BEAM_CFG.commandedPitchForward:BEAM_CFG.stormPitchForward;
  return{x:location.x+direction.x*forward,y:location.y-down+direction.y*pitchForward,z:location.z+direction.z*forward};
};

const pullTarget=(source:BeamSourceData,target:Entity,activeIds:Set<string>):void=>{
  const owner=entityMap.get(target);
  const activeSource=valid(owner)&&isBeamSource(owner)?makeBeamSourceData(owner)??source:source;
  const pullSource=activeSource.entity,point=beamPullPoint(activeSource);

  if(target instanceof Player&&!isSurvival(target)||isTractorBeamEscapeCooling(target))return;
  if(captureTractorBeamLock(target,pullSource,activeSource.loc,activeSource.dir,point)){
    rotateCommandedToward(pullSource,target);
    markAbsorbed(target,pullSource,activeIds);
    return;
  }

  if(target instanceof Player)pullEntitySmooth(target,point,BEAM_CFG.playerPull,undefined,BEAM_CFG.playerMaxImpulse,BEAM_CFG.playerVelocityDamp);
  else pullEntityWithVelocity(target,point,activeSource.pull,activeSource.pullY,false);
  rotateCommandedToward(pullSource,target);
  markAbsorbed(target,pullSource,activeIds);
};

const processBeamSource=(sourceEntity:Entity,activeIds:Set<string>):void=>{
  const source=makeBeamSourceData(sourceEntity);
  if(!source)return;
  for(const target of getBeamHits(source))pullTarget(source,target,activeIds);
};

export const raycastEntity=(rayEntity:Entity,sourceEntity?:Entity):void=>{
  if(!valid(rayEntity))return;
  const source=sourceEntity?makeBeamSourceData(sourceEntity):null;
  if(!source)return;
  const activeIds=new Set<string>();
  for(const target of getBeamHits(source))pullTarget(source,target,activeIds);
};

export default function beam(dimension?:Dimension|null):void{
  const activeIds=new Set<string>();
  for(const source of collectBeamSources(dimension))processBeamSource(source,activeIds);
  updateTractorBeamLocks(activeIds);
  cleanupAbsorbed(activeIds);
}

startStormHeadBeamStateSystem();
system.runInterval(()=>beam(),BEAM_CFG.tick);

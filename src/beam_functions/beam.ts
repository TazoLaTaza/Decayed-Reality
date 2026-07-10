import { Player, system } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache_bridge";
import { getBeamDir, getBeamLoc, norm } from "./beam_loc";
import { adjustAngle, calculateAngle, clamp, dist, dot } from "./beam_math";
import { creativeOrSpectator, isBeamSource, shouldSkipTarget, valid } from "./beam_filters";
import { cleanupAbsorbed, entityMap, markAbsorbed } from "./beam_state";
import { pullEntitySmooth, pullEntityWithVelocity } from "./beam_pull";
import { captureTractorBeamLock, isTractorBeamEscapeCooling, updateTractorBeamLocks } from "./tractor_beam_lock";

export type BeamSourceKind="storm"|"commanded";
export type BeamSourceData={entity:Entity;kind:BeamSourceKind;loc:Vector3;pullLoc:Vector3;dir:Vector3;maxDistance:number;radius:number;endRadius:number;pull:number;pullY?:number};
type Hit={entity:Entity;t:number};

export const BEAM_CFG={
  tick:1,
  stormMaxDistance:256,
  commandedMaxDistance:128,
  stormRadius:2.25,
  stormEndRadius:15.25,
  commandedRadius:5.5,
  commandedEndRadius:5.5,
  stormPull:0.3,
  stormPullY:undefined as number|undefined,
  commandedPull:0.2,
  commandedPullY:undefined as number|undefined,
  playerPull:0.22,
  playerMaxImpulse:0.18,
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
    used.add(entity.id);
    out.push(entity);
  };

  for(const h of cache.stormHeads??[])add(h);
  for(const d of cache.dragons??[])add(d);
  for(const c of cache.commandedWithers??[])add(c);
  return out;
};

const getHeadPoint=(entity:Entity):Vector3=>{
  try{
    const getHead=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;
    if(typeof getHead==="function")return getHead.call(entity);
  }catch{}
  return getBeamLoc(entity);
};

const getTargetPoint=(entity:Entity):Vector3=>{
  try{
    const getHead=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;
    if(typeof getHead==="function")return getHead.call(entity);
  }catch{}
  return entity.location;
};

export const makeBeamSourceData=(source:Entity):BeamSourceData|null=>{
  try{
    const kind:BeamSourceKind=source.typeId==="decayed:commanded_wither"?"commanded":"storm";
    return{
      entity:source,
      kind,
      loc:getHeadPoint(source),
      pullLoc:getBeamLoc(source),
      dir:norm(getBeamDir(source)),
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
  for(const source of collectBeamSources(dimension)){
    const data=makeBeamSourceData(source);
    if(data)out.push(data);
  }
  return out;
};

export const beamRadiusAt=(source:BeamSourceData,t:number):number=>{
  const d=clamp(t,0,source.maxDistance);
  if(source.maxDistance<=0)return source.radius;
  return source.radius+(source.endRadius-source.radius)*(d/source.maxDistance);
};

const maxRayDistance=(source:BeamSourceData):number=>{
  if(!BEAM_CFG.includeSolidBlocks)return source.maxDistance;
  try{
    const hit=source.entity.dimension.getBlockFromRay(source.loc,source.dir,{maxDistance:source.maxDistance,includeLiquidBlocks:false,includePassableBlocks:false});
    if(!hit?.block)return source.maxDistance;
    const b=hit.block.location;
    return dist(source.loc,{x:b.x+0.5,y:b.y+0.5,z:b.z+0.5});
  }catch{return source.maxDistance}
};

export const getBeamHits=(source:BeamSourceData):Entity[]=>{
  let nearby:Entity[]=[];
  try{nearby=source.entity.dimension.getEntities({location:source.loc,maxDistance:source.maxDistance,excludeTypes:["misc:raycast"]})}
  catch{return[]}

  const maxD=maxRayDistance(source);
  const hits:Hit[]=[];

  for(const target of nearby){
    if(shouldSkipTarget(source.entity,target))continue;
    const pos=getTargetPoint(target);
    const vx=pos.x-source.loc.x,vy=pos.y-source.loc.y,vz=pos.z-source.loc.z;
    const t=dot({x:vx,y:vy,z:vz},source.dir);
    if(t<0||t>maxD)continue;

    const closest={x:source.loc.x+source.dir.x*t,y:source.loc.y+source.dir.y*t,z:source.loc.z+source.dir.z*t};
    const dx=pos.x-closest.x,dy=pos.y-closest.y,dz=pos.z-closest.z;
    const radius=beamRadiusAt(source,t);
    if(dx*dx+dy*dy+dz*dz>radius*radius)continue;

    hits.push({entity:target,t});
  }

  hits.sort((a,b)=>a.t-b.t);
  return hits.map(h=>h.entity);
};

const rotateCommandedToward=(source:Entity,target:Entity):void=>{
  if(!BEAM_CFG.rotateCommanded||source.typeId!=="decayed:commanded_wither")return;
  if(target.typeId==="decayed:cluster")return;
  if(dist(source.location,target.location)>=BEAM_CFG.commandedRotateDistance)return;
  try{
    const targetAngle=calculateAngle(source.location,target.location);
    source.setRotation({x:45,y:adjustAngle(source.getRotation(),targetAngle,0.22)});
  }catch{}
};

export const beamPullPoint=(source:BeamSourceData):Vector3=>{
  const loc=source.pullLoc,dir=source.dir;
  const forward=source.kind==="commanded"?BEAM_CFG.commandedPullForward:BEAM_CFG.stormPullForward;
  const down=source.kind==="commanded"?BEAM_CFG.commandedPullDown:BEAM_CFG.stormPullDown;
  const pitchForward=source.kind==="commanded"?BEAM_CFG.commandedPitchForward:BEAM_CFG.stormPitchForward;

  return{
    x:loc.x+dir.x*forward,
    y:loc.y-down+dir.y*pitchForward,
    z:loc.z+dir.z*forward
  };
};

const pullTarget=(source:BeamSourceData,target:Entity,activeIds:Set<string>):void=>{
  const owner=entityMap.get(target);
  const activeSource=valid(owner)?makeBeamSourceData(owner)??source:source;
  const pullSource=activeSource.entity;
  const point=beamPullPoint(activeSource);

  if(target instanceof Player&&creativeOrSpectator(target))return;
  if(isTractorBeamEscapeCooling(target))return;

  // The lock stores the target in beam-local coordinates. Once captured, the
  // lock module owns movement even if the head turns away from the target.
  if(captureTractorBeamLock(target,pullSource,activeSource.loc,activeSource.dir,point)){
    rotateCommandedToward(pullSource,target);
    markAbsorbed(target,pullSource,activeIds);
    return;
  }

  // Fallback path when TRACTOR_LOCK_CFG.enabled is false or the target is on
  // escape cooldown after a manual movement/teleport override.
  if(target instanceof Player){
    pullEntitySmooth(target,point,BEAM_CFG.playerPull,undefined,BEAM_CFG.playerMaxImpulse,BEAM_CFG.playerVelocityDamp);
  }else{
    pullEntityWithVelocity(target,point,activeSource.pull,activeSource.pullY,false);
  }

  rotateCommandedToward(pullSource,target);
  markAbsorbed(target,pullSource,activeIds);
};

const processBeamSource=(sourceEntity:Entity,activeIds:Set<string>):void=>{
  if(!isBeamSource(sourceEntity))return;
  const source=makeBeamSourceData(sourceEntity);
  if(!source)return;

  for(const target of getBeamHits(source))pullTarget(source,target,activeIds);
};

export const raycastEntity=(rayEntity:Entity,sourceEntity?:Entity):void=>{
  if(!valid(rayEntity))return;
  const source=sourceEntity&&isBeamSource(sourceEntity)?makeBeamSourceData(sourceEntity):null;
  if(!source)return;
  const activeIds=new Set<string>();
  for(const target of getBeamHits(source))pullTarget(source,target,activeIds);
};

export default function beam(dimension?:Dimension|null):void{
  const players=cache.players??[];
  if(!players.length){cleanupAbsorbed(new Set());return}

  const activeIds=new Set<string>();
  for(const source of collectBeamSources(dimension))processBeamSource(source,activeIds);
  updateTractorBeamLocks(activeIds);
  cleanupAbsorbed(activeIds);
}

system.runInterval(()=>beam(),BEAM_CFG.tick);

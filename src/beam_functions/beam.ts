import { Player, system } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache_bridge";
import { getBeamDir, getBeamLoc, norm } from "./beam_loc";
import { adjustAngle, calculateAngle, dist, dot, isInsideTractorBeam } from "./beam_math";
import { creativeOrSpectator, isBeamSource, shouldSkipTarget, valid } from "./beam_filters";
import { cleanupAbsorbed, entityMap, markAbsorbed } from "./beam_state";
import { pullEntityWithVelocity } from "./beam_pull";

type BeamSourceKind="storm"|"commanded";
type BeamSourceData={entity:Entity;kind:BeamSourceKind;loc:Vector3;dir:Vector3;maxDistance:number;radius:number;pull:number;pullY?:number};

type Hit={entity:Entity;t:number};

const CFG={
  tick:2,
  stormMaxDistance:256,
  commandedMaxDistance:128,
  stormRadius:9.25,
  commandedRadius:5.5,
  stormPull:0.3,
  stormPullY:0.185,
  commandedPull:0.2,
  commandedPullY:undefined as number|undefined,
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

const makeSourceData=(source:Entity):BeamSourceData|null=>{
  try{
    const kind:BeamSourceKind=source.typeId==="decayed:commanded_wither"?"commanded":"storm";
    return{
      entity:source,
      kind,
      loc:getHeadPoint(source),
      dir:norm(getBeamDir(source)),
      maxDistance:kind==="commanded"?CFG.commandedMaxDistance:CFG.stormMaxDistance,
      radius:kind==="commanded"?CFG.commandedRadius:CFG.stormRadius,
      pull:kind==="commanded"?CFG.commandedPull:CFG.stormPull,
      pullY:kind==="commanded"?CFG.commandedPullY:CFG.stormPullY
    };
  }catch{return null}
};

const maxRayDistance=(source:BeamSourceData):number=>{
  if(!CFG.includeSolidBlocks)return source.maxDistance;
  try{
    const hit=source.entity.dimension.getBlockFromRay(source.loc,source.dir,{maxDistance:source.maxDistance,includeLiquidBlocks:false,includePassableBlocks:false});
    if(!hit?.block)return source.maxDistance;
    const b=hit.block.location;
    return dist(source.loc,{x:b.x+0.5,y:b.y+0.5,z:b.z+0.5});
  }catch{return source.maxDistance}
};

const getBeamHits=(source:BeamSourceData):Entity[]=>{
  let nearby:Entity[]=[];
  try{nearby=source.entity.dimension.getEntities({location:source.loc,maxDistance:source.maxDistance,excludeTypes:["misc:raycast"]})}
  catch{return[]}

  const maxD=maxRayDistance(source);
  const radiusSq=source.radius*source.radius;
  const hits:Hit[]=[];

  for(const target of nearby){
    if(shouldSkipTarget(source.entity,target))continue;
    const pos=getTargetPoint(target);
    const vx=pos.x-source.loc.x,vy=pos.y-source.loc.y,vz=pos.z-source.loc.z;
    const t=dot({x:vx,y:vy,z:vz},source.dir);
    if(t<0||t>maxD)continue;

    const closest={x:source.loc.x+source.dir.x*t,y:source.loc.y+source.dir.y*t,z:source.loc.z+source.dir.z*t};
    const dx=pos.x-closest.x,dy=pos.y-closest.y,dz=pos.z-closest.z;
    if(dx*dx+dy*dy+dz*dz>radiusSq)continue;

    hits.push({entity:target,t});
  }

  hits.sort((a,b)=>a.t-b.t);
  return hits.map(h=>h.entity);
};

const rotateCommandedToward=(source:Entity,target:Entity):void=>{
  if(!CFG.rotateCommanded||source.typeId!=="decayed:commanded_wither")return;
  if(target.typeId==="decayed:cluster")return;
  if(dist(source.location,target.location)>=CFG.commandedRotateDistance)return;
  try{
    const targetAngle=calculateAngle(source.location,target.location);
    source.setRotation({x:45,y:adjustAngle(source.getRotation(),targetAngle,0.22)});
  }catch{}
};

const pullPoint=(source:BeamSourceData):Vector3=>{
  const loc=source.loc,dir=source.dir;
  const forward=source.kind==="commanded"?5:10;
  const down=source.kind==="commanded"?2:8;

  return{
x:loc.x+dir.x*2,
y:loc.y-15+dir.y*8,
z:loc.z+dir.z*2
  };
};

const pullTarget=(source:BeamSourceData,target:Entity,activeIds:Set<string>):void=>{
  const owner=entityMap.get(target);
  const pullSource=valid(owner)?owner:source.entity;
  const point=pullPoint(source);

  if(target instanceof Player&&creativeOrSpectator(target))return;

  pullEntityWithVelocity(target,point,source.pull,source.pullY,false);
  rotateCommandedToward(pullSource,target);
  markAbsorbed(target,pullSource,activeIds);
};

const processBeamSource=(sourceEntity:Entity,activeIds:Set<string>):void=>{
  if(!isBeamSource(sourceEntity))return;
  const source=makeSourceData(sourceEntity);
  if(!source)return;

  for(const target of getBeamHits(source))pullTarget(source,target,activeIds);
};

// Compatibility hook only. CWSBP's older fake-ray path reads ray velocity, but the normal
// CWSMBP head beam uses a direct raycast from the head. Keep this for experiments/debug.
export const raycastEntity=(rayEntity:Entity,sourceEntity?:Entity):void=>{
  if(!valid(rayEntity))return;
  const source=sourceEntity&&isBeamSource(sourceEntity)?makeSourceData(sourceEntity):null;
  if(!source)return;
  const activeIds=new Set<string>();
  for(const target of getBeamHits(source))pullTarget(source,target,activeIds);
};

export default function beam(dimension?:Dimension|null):void{
  const players=cache.players??[];
  if(!players.length){cleanupAbsorbed(new Set());return}

  const activeIds=new Set<string>();
  for(const source of collectBeamSources(dimension))processBeamSource(source,activeIds);
  cleanupAbsorbed(activeIds);
}

system.runInterval(()=>beam(),CFG.tick);

import { system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache";
import { CLUSTER_ENTITY_TYPE, CLUSTER_TAGS, LIFECYCLE_CONFIG, getClusterPullConfig } from "./clusterConfig";
import { clamp, hashAngle, isActiveCommandedStorm, isActiveMainStorm, isSolidBlock, lerp, normalize, validEntity } from "./clusterUtils";
import { consumeClusterGroup, getClusterMembers, getClusterPullOwner, markClusterPulled, resolveClusterLeader } from "./clusterData";
import { getBeamLoc } from "../beam_functions/beam_loc";
import { isTractorBeamLocked } from "../beam_functions/tractor_beam_lock";

type SourceData={entity:Entity;id:string;dimensionId:string;location:Vector3;vortexY:number;radiusMultiplier:number;pullMultiplier:number;strengthMultiplier:number;beam:boolean};
type AvoidanceState={nextProbe:number;holdUntil:number;side:number;x:number;y:number;z:number;targetX:number;targetY:number;targetZ:number;lastSeen:number};
type MotionState={strength:number;sourceKey:string;nearTicks:number;mustPull:boolean;lastSeen:number};
type SpatialGrid=Map<string,Entity[]>;

const avoidance=new Map<string,AvoidanceState>();
const motion=new Map<string,MotionState>();
let started=false,lastCleanup=0;

const hasTag=(entity:Entity,tag:string):boolean=>{try{return entity.hasTag(tag)}catch{return false}};
const velocityOf=(entity:Entity):Vector3=>{try{return entity.getVelocity()}catch{return{x:0,y:0,z:0}}};

/** Builds body-vortex sources using the source multipliers from the previous Decayed Reality pull system. */
const bodySources=():SourceData[]=>{
  const out:SourceData[]=[];
  for(const entity of cache.vortexSources??[]){
    if(!validEntity(entity))continue;
    const location=entity.location;
    if(isActiveMainStorm(entity))out.push({entity,id:entity.id,dimensionId:entity.dimension.id,location,vortexY:location.y+1,radiusMultiplier:2,pullMultiplier:1.05,strengthMultiplier:4,beam:false});
    else if(isActiveCommandedStorm(entity))out.push({entity,id:entity.id,dimensionId:entity.dimension.id,location,vortexY:location.y-0.5,radiusMultiplier:1.2,pullMultiplier:1.45,strengthMultiplier:2.5,beam:false});
  }
  return out;
};

/** Builds tractor-beam sources. Beam-owned clusters never resolve a body vortex. */
const beamSources=():SourceData[]=>{
  const out:SourceData[]=[];
  for(const entity of cache.beamSources??[])if(validEntity(entity)){
    const location=getBeamLoc(entity);
    out.push({entity,id:entity.id,dimensionId:entity.dimension.id,location,vortexY:location.y,radiusMultiplier:1,pullMultiplier:1,strengthMultiplier:1,beam:true});
  }
  return out;
};

const nearest=(entity:Entity,sources:SourceData[],horizontal=false):SourceData|undefined=>{
  const position=entity.location,dimensionId=entity.dimension.id;
  let best:SourceData|undefined,bestDistance=Infinity;
  for(const source of sources){
    if(source.dimensionId!==dimensionId)continue;
    const dx=source.location.x-position.x,dy=horizontal?0:source.vortexY-position.y,dz=source.location.z-position.z,distance=dx*dx+dy*dy+dz*dz;
    if(distance<bestDistance){bestDistance=distance;best=source}
  }
  return best;
};

/** Uses one exclusive owner. A missing linked beam stops pulling instead of switching beams or falling back to the vortex. */
const sourceFor=(entity:Entity,bodies:SourceData[],beams:SourceData[],bodyById:Map<string,SourceData>,beamById:Map<string,SourceData>):SourceData|undefined=>{
  const owner=getClusterPullOwner(entity);
  if(owner.mode==="beam"){
    if(owner.sourceId){const linked=beamById.get(owner.sourceId);return linked?.dimensionId===entity.dimension.id?linked:undefined}
    return nearest(entity,beams);
  }
  const linked=owner.sourceId?bodyById.get(owner.sourceId):undefined;
  return linked?.dimensionId===entity.dimension.id?linked:nearest(entity,bodies,true);
};

const cellKey=(entity:Entity,location:Vector3,size:number):string=>`${entity.dimension.id}|${Math.floor(location.x/size)}|${Math.floor(location.y/size)}|${Math.floor(location.z/size)}`;

/** Indexes leaders into a compact 3D grid for near-linear separation checks. */
const buildSpatialGrid=(leaders:Entity[],size:number):SpatialGrid=>{
  const grid:SpatialGrid=new Map();
  for(const leader of leaders){
    const key=cellKey(leader,leader.location,size),bucket=grid.get(key);
    if(bucket)bucket.push(leader);else grid.set(key,[leader]);
  }
  return grid;
};

/** Keeps independent leaders and glued formations from converging into one point. */
const separationFor=(entity:Entity,grid:SpatialGrid,radius:number,strength:number):Vector3=>{
  if(strength<=0)return{x:0,y:0,z:0};
  const position=entity.location,size=radius,cx=Math.floor(position.x/size),cy=Math.floor(position.y/size),cz=Math.floor(position.z/size);
  let x=0,y=0,z=0;
  for(let ox=-1;ox<=1;ox++)for(let oy=-1;oy<=1;oy++)for(let oz=-1;oz<=1;oz++){
    const bucket=grid.get(`${entity.dimension.id}|${cx+ox}|${cy+oy}|${cz+oz}`);
    if(!bucket)continue;
    for(const other of bucket){
      if(other.id===entity.id||!validEntity(other))continue;
      let dx=position.x-other.location.x,dy=position.y-other.location.y,dz=position.z-other.location.z,distance=Math.hypot(dx,dy,dz);
      if(distance>=radius)continue;
      if(distance<0.001){const angle=hashAngle(entity.id+other.id);dx=Math.cos(angle);dy=0.15;dz=Math.sin(angle);distance=1}
      const force=(1-distance/radius)*strength;
      x+=dx/distance*force;y+=dy/distance*force*0.4;z+=dz/distance*force;
    }
  }
  return{x,y,z};
};

/** Probes representative group members so avoidance protects the complete glued silhouette. */
const groupBlocked=(leader:Entity,direction:Vector3,distance:number):boolean=>{
  const base=leader.location,members=getClusterMembers(leader).slice(0,LIFECYCLE_CONFIG.collisionProbeMembers);
  for(const member of members){
    const origin={x:base.x+member.offset.x,y:base.y+member.offset.y+0.35,z:base.z+member.offset.z};
    try{
      const hit=leader.dimension.getBlockFromRay(origin,direction,{maxDistance:distance,includeLiquidBlocks:false,includePassableBlocks:false});
      if(hit?.block&&isSolidBlock(hit.block))return true;
    }catch{}
  }
  return false;
};

/** Smooths the side-step response used by the old pull system without lifting children independently. */
const avoidTerrain=(entity:Entity,impulse:Vector3,config:ReturnType<typeof getClusterPullConfig>):Vector3=>{
  const tick=system.currentTick;
  let state=avoidance.get(entity.id);
  if(!state){state={nextProbe:tick+(entity.id.length%7),holdUntil:0,side:hashAngle(entity.id)>Math.PI?1:-1,x:0,y:0,z:0,targetX:0,targetY:0,targetZ:0,lastSeen:tick};avoidance.set(entity.id,state)}
  state.lastSeen=tick;
  const horizontal=Math.hypot(impulse.x,impulse.z);
  if(tick>=state.nextProbe){
    state.nextProbe=tick+9;
    let blocked=false,dir={x:0,y:0,z:0};
    if(horizontal>0.01){dir={x:impulse.x/horizontal,y:0,z:impulse.z/horizontal};blocked=groupBlocked(entity,dir,config.avoidLookahead)}
    if(blocked){
      state.targetX=-dir.z*config.avoidSteer*state.side-impulse.x*0.38;
      state.targetY=config.avoidLift;
      state.targetZ=dir.x*config.avoidSteer*state.side-impulse.z*0.38;
      state.holdUntil=tick+9;
    }else if(tick>=state.holdUntil){state.targetX=0;state.targetY=0;state.targetZ=0}
  }
  const smoothing=tick<state.holdUntil?0.22:0.14;
  state.x=lerp(state.x,state.targetX,smoothing);state.y=lerp(state.y,state.targetY,smoothing);state.z=lerp(state.z,state.targetZ,smoothing);
  return{x:impulse.x+state.x,y:impulse.y+state.y,z:impulse.z+state.z};
};

const slowFactor=(entity:Entity):number=>hasTag(entity,"no_suck_slow")?0.28:1;

/** Converts a target vertical speed into a bounded acceleration, preventing Y-axis overshoot. */
const verticalControl=(currentY:number,targetY:number,currentVelocity:number,config:ReturnType<typeof getClusterPullConfig>,deadband=0):number=>{
  const error=targetY-currentY;
  const desired=Math.abs(error)<=deadband?0:clamp(error*config.verticalGain,config.verticalMaxDown,config.verticalMaxUp);
  return clamp(desired-currentVelocity,-config.verticalMaxAcceleration,config.verticalMaxAcceleration);
};

const motionState=(entity:Entity,source:SourceData):MotionState=>{
  const sourceKey=`${source.beam?"beam":"vortex"}:${source.id}`;
  let state=motion.get(entity.id);
  if(!state||state.sourceKey!==sourceKey){state={strength:0,sourceKey,nearTicks:0,mustPull:false,lastSeen:system.currentTick};motion.set(entity.id,state)}
  state.lastSeen=system.currentTick;
  return state;
};

const rampStrength=(state:MotionState,target:number,acceleration:number,deceleration=acceleration*0.15):number=>{
  const delta=target-state.strength;
  state.strength=Math.max(0,state.strength+clamp(delta,-deceleration,acceleration));
  return state.strength;
};

/** Applies one bounded impulse after rigid-group avoidance and anti-clumping correction. */
const applyImpulse=(entity:Entity,impulse:Vector3,source:SourceData,config:ReturnType<typeof getClusterPullConfig>):void=>{
  const factor=slowFactor(entity);
  impulse={x:impulse.x*factor,y:impulse.y*factor,z:impulse.z*factor};
  impulse=avoidTerrain(entity,impulse,config);
  const limit=source.beam?config.beamImpulseLimit:config.vortexImpulseLimit;
  const horizontal=Math.hypot(impulse.x,impulse.z);
  if(horizontal>limit){const scale=limit/horizontal;impulse.x*=scale;impulse.z*=scale}
  impulse.y=clamp(impulse.y,-config.verticalMaxAcceleration,config.verticalMaxAcceleration);
  try{entity.applyImpulse(impulse)}catch{}
  if(entity.typeId===CLUSTER_ENTITY_TYPE)markClusterPulled(entity);
};

/** Direct beam fallback used only when the beam system has not yet captured the cluster lock. */
const applyBeamPull=(entity:Entity,source:SourceData,separation:Vector3,config:ReturnType<typeof getClusterPullConfig>,state:MotionState):void=>{
  const position=entity.location,velocity=velocityOf(entity),delta={x:source.location.x-position.x,y:source.vortexY-position.y,z:source.location.z-position.z};
  const distance=Math.hypot(delta.x,delta.y,delta.z);
  if(!distance)return;
  const direction=normalize(delta),speed=rampStrength(state,config.beamPull*source.pullMultiplier,config.fastPullAcceleration);
  const impulse={
    x:direction.x*speed-velocity.x*config.velocityDamping+separation.x*0.25,
    y:verticalControl(position.y,source.vortexY,velocity.y,config)+separation.y*0.15,
    z:direction.z*speed-velocity.z*config.velocityDamping+separation.z*0.25
  };
  applyImpulse(entity,impulse,source,config);
};

/** Recreates the previous far/inner/collapse spiral blend while retaining the remake's safety systems. */
const applyVortexPull=(entity:Entity,source:SourceData,separation:Vector3,config:ReturnType<typeof getClusterPullConfig>,state:MotionState):void=>{
  const position=entity.location,velocity=velocityOf(entity);
  const center={x:source.location.x,y:source.vortexY,z:source.location.z};
  const centerDelta={x:center.x-position.x,y:center.y-position.y,z:center.z-position.z};
  const distance=Math.hypot(centerDelta.x,centerDelta.y,centerDelta.z);
  if(!distance)return;

  const fastBoundary=config.fastPullRadius*source.radiusMultiplier;
  const farBoundary=config.farRadius*source.radiusMultiplier;
  const innerBoundary=config.innerRadius*source.radiusMultiplier;
  const collapseBoundary=config.collapseRadius*source.radiusMultiplier;
  const collapseStart=(config.farRadius+config.collapseRange)*source.radiusMultiplier;
  state.nearTicks=distance<fastBoundary?state.nearTicks+1:0;

  if(position.y>source.vortexY+config.directPullHeight&&distance>fastBoundary){
    const direction=normalize(centerDelta);
    const targetSpeed=Math.min(config.fastPullSpeed*0.8,config.directPullSpeed*source.strengthMultiplier*source.pullMultiplier);
    const speed=rampStrength(state,targetSpeed,config.pullAcceleration);
    applyImpulse(entity,{
      x:direction.x*speed-velocity.x*config.directPullDamping+separation.x*0.35,
      y:verticalControl(position.y,source.vortexY,velocity.y,config)+separation.y*0.2,
      z:direction.z*speed-velocity.z*config.directPullDamping+separation.z*0.35
    },source,config);
    return;
  }

  if(distance<=fastBoundary||state.nearTicks>=18){
    const direction=normalize(centerDelta),targetSpeed=config.fastPullSpeed*source.pullMultiplier;
    if(state.strength<targetSpeed)state.strength=Math.min(targetSpeed,state.strength+config.fastPullAcceleration);
    else state.strength=targetSpeed;
    applyImpulse(entity,{
      x:direction.x*state.strength-velocity.x*config.velocityDamping+separation.x*0.22,
      y:verticalControl(position.y,source.vortexY,velocity.y,config)+separation.y*0.12,
      z:direction.z*state.strength-velocity.z*config.velocityDamping+separation.z*0.22
    },source,config);
    return;
  }

  const laneFade=clamp((distance-fastBoundary)/Math.max(1,farBoundary-fastBoundary),0,1);
  const laneAngle=hashAngle(entity.id+source.id),lane=config.laneRadius*laneFade;
  const laneTarget={x:center.x+Math.cos(laneAngle)*lane,y:center.y,z:center.z+Math.sin(laneAngle)*lane};
  const rx=laneTarget.x-position.x,rz=laneTarget.z-position.z,horizontalDistance=Math.hypot(rx,rz);
  const radial=horizontalDistance>0.05?{x:rx/horizontalDistance,y:0,z:rz/horizontalDistance}:{x:Math.cos(laneAngle),y:0,z:Math.sin(laneAngle)};
  const tangent={x:-radial.z,y:0,z:radial.x};

  let orbitWeight:number,radialWeight:number,speedScale:number;
  if(distance>farBoundary){orbitWeight=1;radialWeight=0.35;speedScale=0.7}
  else if(distance>innerBoundary){orbitWeight=0.7;radialWeight=0.8;speedScale=1}
  else{orbitWeight=0.1;radialWeight=1.1;speedScale=1.3}

  if(distance<collapseStart){
    const denominator=Math.max(0.001,collapseStart-collapseBoundary);
    const t=clamp((collapseStart-distance)/denominator,0,1),collapse=t*t*(3-2*t),boost=collapse*0.9;
    radialWeight*=1+1.8*boost;
    orbitWeight=Math.max(0,orbitWeight*(1-0.85*boost));
  }

  const direction=normalize({x:radial.x*radialWeight+tangent.x*orbitWeight,y:0,z:radial.z*radialWeight+tangent.z*orbitWeight});
  const targetSpeed=Math.min(config.maxPull,config.basePull*speedScale*source.strengthMultiplier*source.pullMultiplier);
  const speed=rampStrength(state,targetSpeed,config.pullAcceleration);
  const pullBoost=state.mustPull?1.15:1;
  const orbitY=source.vortexY-config.orbitYOffset;
  const impulse={
    x:direction.x*speed*pullBoost-velocity.x*config.velocityDamping+separation.x,
    y:verticalControl(position.y,orbitY,velocity.y,config,config.verticalDeadband)+separation.y,
    z:direction.z*speed*pullBoost-velocity.z*config.velocityDamping+separation.z
  };
  applyImpulse(entity,impulse,source,config);
  const desired=Math.abs(direction.x*speed)+Math.abs(direction.z*speed),current=Math.abs(velocity.x)+Math.abs(velocity.z);
  state.mustPull=desired>0.035&&current<0.025;
};

/** Applies ownership-aware pulling and consumes the complete glued group at the event horizon. */
const applyPull=(entity:Entity,source:SourceData,separation:Vector3):void=>{
  const config=getClusterPullConfig(),position=entity.location;
  const dx=source.location.x-position.x,dy=source.vortexY-position.y,dz=source.location.z-position.z,distance=Math.hypot(dx,dy,dz);
  if(!distance||distance>config.maxDistance)return;
  if(entity.typeId!==CLUSTER_ENTITY_TYPE&&distance<=config.eventHorizon){try{entity.remove()}catch{}return}
  if(entity.typeId===CLUSTER_ENTITY_TYPE&&distance<=config.eventHorizon){consumeClusterGroup(entity);return}
  const state=motionState(entity,source);
  if(source.beam)applyBeamPull(entity,source,separation,config,state);
  else applyVortexPull(entity,source,separation,config,state);
};

/** Collects unique tagged leaders so glued groups are simulated exactly once. */
const collectLeaders=():Entity[]=>{
  const leaders:Entity[]=[],seen=new Set<string>();
  for(const candidate of cache.clusterEntities??[]){
    if(!validEntity(candidate)||!hasTag(candidate,CLUSTER_TAGS.pullable))continue;
    const leader=resolveClusterLeader(candidate);
    if(!leader||seen.has(leader.id)||!hasTag(leader,CLUSTER_TAGS.pullable))continue;
    seen.add(leader.id);leaders.push(leader);
  }
  return leaders;
};

/** Runs the old-style spiral with strict beam ownership and the remake's rigid-group protections. */
const tickVortex=():void=>{
  const config=getClusterPullConfig();
  if(system.currentTick%config.moveInterval!==0)return;
  const bodies=bodySources(),beams=beamSources();
  if(!bodies.length&&!beams.length)return;
  const bodyById=new Map(bodies.map(source=>[source.id,source])),beamById=new Map(beams.map(source=>[source.id,source]));
  const leaders=collectLeaders(),grid=buildSpatialGrid(leaders,config.separationRadius);

  for(const leader of leaders){
    const separation=separationFor(leader,grid,config.separationRadius,config.separationStrength);
    if(isTractorBeamLocked(leader)){
      try{leader.applyImpulse({x:separation.x*0.35,y:separation.y*0.2,z:separation.z*0.35})}catch{}
      markClusterPulled(leader);
      continue;
    }
    const source=sourceFor(leader,bodies,beams,bodyById,beamById);
    if(source)applyPull(leader,source,separation);
  }

  const processed=new Set(leaders.map(entity=>entity.id));
  for(const candidate of cache.clusterLikeEntities??[]){
    if(!validEntity(candidate)||candidate.typeId===CLUSTER_ENTITY_TYPE||processed.has(candidate.id))continue;
    processed.add(candidate.id);
    const source=nearest(candidate,bodies,true);
    if(source)applyPull(candidate,source,{x:0,y:0,z:0});
  }

  if(system.currentTick-lastCleanup>=200){
    lastCleanup=system.currentTick;
    for(const [id,state] of avoidance)if(system.currentTick-state.lastSeen>400)avoidance.delete(id);
    for(const [id,state] of motion)if(system.currentTick-state.lastSeen>400)motion.delete(id);
  }
};

/** Starts the cluster pull system once. */
export const startClusterPullSystem=():void=>{
  if(started)return;started=true;
  system.runInterval(tickVortex,1);
};

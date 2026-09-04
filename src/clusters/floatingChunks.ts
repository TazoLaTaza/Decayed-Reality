import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache.js";
import { registerGluedChild, setClusterPullOwner } from "./clusterData.js";
import type { ClusterPullMode } from "./clusterData.js";
import { createClusterFromBlock } from "./displayEntity.js";
import { CLUSTER_TAGS, SPAWN_CONFIG } from "./clusterConfig.js";
import { createTerrainClusterShape } from "./clusterShape.js";
import type { ClusterShapeOffset } from "./clusterShape.js";
import { hasAxisSurfaceWithin, pointWithinRadius } from "./surfaceProximity.js";
import { clamp, getComponentValue, isBodyClusterStorm, isChunkError, isReplaceableBlock, isValidTerrainBlock, validEntity } from "./clusterUtils.js";
import { getBeamDir, getBeamLoc } from "../beam_functions/beam_loc.js";
import { isBeamSource } from "../beam_functions/beam_filters.js";
import { BEAM_CFG } from "../storm_head/config.js";

type WaveSpec={interval:number;intervalVariance:number;staggerMin:number;staggerMax:number;groups:number;singles:number;radius:number;minMembers:number;maxMembers:number};
type SpawnKind="group"|"single";
export type ClusterSummonOptions={center?:Vector3;members?:number;radius?:number};

type ClusterJob={
  source:Entity;
  sourceId:string;
  sourceMode:ClusterPullMode;
  dimension:Dimension;
  center:{x:number;y:number;z:number};
  offsets:ClusterShapeOffset[];
  reservationKeys:string[];
  index:number;
  spawned:number;
  leader?:Entity;
  leaderOffset?:ClusterShapeOffset;
};

type SpawnBatch={source:Entity;sourceId:string;spec:WaveSpec;selected:Vector3[];remaining:number};
type ScheduledSpawn={batch:SpawnBatch;kind:SpawnKind;readyTick:number};
type SurfaceState={nextTick:number;near:boolean};

const jobs:ClusterJob[]=[];
const scheduledSpawns:ScheduledSpawn[]=[];
const nextWaveTick=new Map<string,number>();
const surfaceStates=new Map<string,SurfaceState>();
const reservedBlocks=new Set<string>();
let cursor=0,started=false;

const reservationKey=(dimension:Dimension,x:number,y:number,z:number):string=>`${dimension.id}|${x}|${y}|${z}`;
const activeBodySource=(source:Entity):boolean=>isBodyClusterStorm(source);
const nearSurface=(source:Entity):boolean=>{
  const cached=surfaceStates.get(source.id);if(cached&&system.currentTick<cached.nextTick)return cached.near;
  const near=hasAxisSurfaceWithin(source,SPAWN_CONFIG.surfaceRadius);
  surfaceStates.set(source.id,{near,nextTick:system.currentTick+SPAWN_CONFIG.surfaceCheckInterval});
  return near;
};
const validSource=(source:Entity,mode:ClusterPullMode):boolean=>mode==="beam"?validEntity(source)&&isBeamSource(source):activeBodySource(source)&&nearSurface(source);
const withinBodyRadius=(source:Entity,point:Vector3):boolean=>pointWithinRadius(source.location,point,SPAWN_CONFIG.surfaceRadius);
const withinBodyBlock=(source:Entity,block:Block):boolean=>withinBodyRadius(source,{x:block.x+0.5,y:block.y+0.5,z:block.z+0.5});
const randomInt=(min:number,max:number):number=>min+Math.floor(Math.random()*(Math.max(min,max)-min+1));
const randomWaveInterval=(spec:WaveSpec):number=>Math.max(20,spec.interval+randomInt(-spec.intervalVariance,spec.intervalVariance));

const terrainAt=(dimension:Dimension,x:number,y:number,z:number):Block|undefined=>{try{return dimension.getBlock({x,y,z})}catch(error){reportCaughtError("clusters/floatingChunks","return dimension.getBlock({x,y,z}) at source line 60",error);return undefined}};

const memberLimit=(source:Entity,spec:WaveSpec):number=>{
  const skin=getComponentValue(source,"minecraft:skin_id",1),phase=getComponentValue(source,"minecraft:variant",1);
  const progress=skin===3?clamp((phase-16)/6,0,1):clamp((phase-1)/11,0,1);
  const groupChance=0.68+progress*0.22;
  if(Math.random()>groupChance)return 1;
  const high=Math.round(spec.minMembers+(spec.maxMembers-spec.minMembers)*progress);
  return Math.max(spec.minMembers,Math.min(spec.maxMembers,spec.minMembers+Math.floor(Math.random()*(high-spec.minMembers+1))));
};

/** Returns a random horizontal offset. Bias values above one favor the center of the radius. */
const diskOffset=(radius:number,minimumRadius=0,bias=0.5):{x:number;z:number}=>{
  const angle=Math.random()*Math.PI*2,span=Math.max(0,radius-minimumRadius),distance=minimumRadius+Math.pow(Math.random(),bias)*span;
  return{x:Math.cos(angle)*distance,z:Math.sin(angle)*distance};
};

const pickTerrainBlockNear=(dimension:Dimension,origin:Vector3,radius:number,preferCenter=false,minimumRadius=0,accept?:(block:Block)=>boolean):Block|undefined=>{
  for(let attempt=0;attempt<SPAWN_CONFIG.pickAttempts;attempt++){
    const offset=diskOffset(radius,minimumRadius,preferCenter?SPAWN_CONFIG.bodyCenterBias:0.5);
    const x=Math.floor(origin.x+offset.x),z=Math.floor(origin.z+offset.z),y0=Math.floor(origin.y+(Math.random()*12-6));
    let fallback:Block|undefined;
    for(let step=0;step<=SPAWN_CONFIG.verticalScan;step++){
      const ys=step===0?[y0]:[y0-step,y0+step];
      for(const y of ys){
        const block=terrainAt(dimension,x,y,z);
        if(!block||!isValidTerrainBlock(block)||reservedBlocks.has(reservationKey(dimension,x,y,z))||(accept&&!accept(block)))continue;
        const above=terrainAt(dimension,x,y+1,z);
        if(block.typeId.includes("leaves")||(above&&isReplaceableBlock(above)))return block;
        fallback??=block;
      }
    }
    if(fallback)return fallback;
  }
  return undefined;
};

const pickBodyTerrainBlock=(source:Entity,origin:Vector3=source.location,radius:number=SPAWN_CONFIG.radius,preferCenter:boolean=true,minimumRadius:number=SPAWN_CONFIG.minimumRadius):Block|undefined=>
  pickTerrainBlockNear(source.dimension,origin,radius,preferCenter,minimumRadius,block=>withinBodyBlock(source,block));

const pickBeamTerrainBlock=(source:Entity):Block|undefined=>{
  const dimension=source.dimension,origin=getBeamLoc(source),direction=getBeamDir(source);
  const maxDistance=source.typeId==="decayed:commanded_wither"?BEAM_CFG.commandedMaxDistance:BEAM_CFG.stormMaxDistance;
  try{
    const hit=dimension.getBlockFromRay(origin,direction,{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false})?.block;
    if(hit&&isValidTerrainBlock(hit)&&!reservedBlocks.has(reservationKey(dimension,hit.x,hit.y,hit.z)))return hit;
  }catch(error){reportCaughtError("clusters/floatingChunks","const hit=dimension.getBlockFromRay(origin,direction,{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false})?.block; if(hit&&is at source line 106",error);}
  const fallback={x:origin.x+direction.x*Math.min(24,maxDistance),y:origin.y+direction.y*Math.min(24,maxDistance),z:origin.z+direction.z*Math.min(24,maxDistance)};
  return pickTerrainBlockNear(dimension,fallback,10);
};

const reserveShape=(dimension:Dimension,center:Vector3,offsets:ClusterShapeOffset[]):string[]|undefined=>{
  const keys=offsets.map(offset=>reservationKey(dimension,center.x+offset.x,center.y+offset.y,center.z+offset.z));
  if(keys.some(key=>reservedBlocks.has(key)))return undefined;
  for(const key of keys)reservedBlocks.add(key);
  return keys;
};

/** Creates one asynchronous extraction job from an already selected terrain anchor. */
const enqueueAtBlock=(source:Entity,mode:ClusterPullMode,block:Block,members:number,radius:number):boolean=>{
  if(jobs.length>=SPAWN_CONFIG.queueLimit||!validSource(source,mode))return false;
  const center={x:block.x,y:block.y,z:block.z};
  if(mode==="vortex"&&!withinBodyBlock(source,block))return false;
  const seed=((block.x*73856093)^(block.y*19349663)^(block.z*83492791)^system.currentTick^source.id.length*2654435761)|0;
  const requested=Math.max(1,Math.floor(members));
  const rawOffsets=requested===1?[{x:0,y:0,z:0,d2:0}]:createTerrainClusterShape(block.dimension,center,requested,radius,seed);
  const offsets=mode==="vortex"?rawOffsets.filter(offset=>withinBodyRadius(source,{x:center.x+offset.x+0.5,y:center.y+offset.y+0.5,z:center.z+offset.z+0.5})):rawOffsets;
  if(!offsets.length)return false;
  const reservationKeys=reserveShape(block.dimension,center,offsets);
  if(!reservationKeys)return false;
  jobs.push({source,sourceId:source.id,sourceMode:mode,dimension:block.dimension,center,offsets,reservationKeys,index:0,spawned:0});
  return true;
};

export const summonStormCluster=(source:Entity,options:ClusterSummonOptions={}):boolean=>{
  if(!validSource(source,"vortex"))return false;
  const block=options.center?pickBodyTerrainBlock(source,options.center,4,false,0):pickBodyTerrainBlock(source);
  return !!block&&enqueueAtBlock(source,"vortex",block,1,1);
};

export const summonStormGluedCluster=(source:Entity,options:ClusterSummonOptions={}):boolean=>{
  if(!validSource(source,"vortex"))return false;
  const block=options.center?pickBodyTerrainBlock(source,options.center,4,false,0):pickBodyTerrainBlock(source);
  const members=clamp(Math.floor(options.members??SPAWN_CONFIG.body.minMembers),2,SPAWN_CONFIG.body.maxMembers);
  const radius=clamp(Math.floor(options.radius??SPAWN_CONFIG.body.radius),2,SPAWN_CONFIG.shapeProbeRadius);
  return !!block&&enqueueAtBlock(source,"vortex",block,members,radius);
};

/** Queues terrain selected by the beam as a beam-owned single or rigid glued cluster group. */
export const summonBeamCluster=(beamSource:Entity,glued=true,options:ClusterSummonOptions={}):boolean=>{
  if(!validSource(beamSource,"beam"))return false;
  const block=options.center?pickTerrainBlockNear(beamSource.dimension,options.center,4):pickBeamTerrainBlock(beamSource);
  if(!block)return false;
  const members=glued?clamp(Math.floor(options.members??SPAWN_CONFIG.beam.minMembers),2,SPAWN_CONFIG.beam.maxMembers):1;
  const radius=glued?clamp(Math.floor(options.radius??SPAWN_CONFIG.beam.radius),2,SPAWN_CONFIG.shapeProbeRadius):1;
  return enqueueAtBlock(beamSource,"beam",block,members,radius);
};

/** Finds a spaced terrain anchor while retaining the center-weighted storm sampling bias. */
const pickSpacedBlock=(source:Entity,selected:Vector3[],spacingSq:number):Block|undefined=>{
  let fallback:Block|undefined;
  for(let attempt=0;attempt<6;attempt++){
    const candidate=pickBodyTerrainBlock(source);
    if(!candidate)continue;
    fallback??=candidate;
    if(selected.every(other=>(other.x-candidate.x)**2+(other.z-candidate.z)**2>=spacingSq))return candidate;
  }
  return fallback;
};

/** Creates a randomized per-cluster schedule instead of enqueuing the whole wave on one tick. */
const scheduleWave=(source:Entity,spec:WaveSpec):void=>{
  const available=SPAWN_CONFIG.scheduledLimit-scheduledSpawns.length;
  if(available<=0)return;
  const kinds:SpawnKind[]=[];
  for(let index=0;index<spec.groups;index++)kinds.push("group");
  for(let index=0;index<spec.singles;index++)kinds.push("single");
  for(let index=kinds.length-1;index>0;index--){const swap=randomInt(0,index);[kinds[index],kinds[swap]]=[kinds[swap],kinds[index]]}
  for(let index=kinds.length-1;index>=0;index--)if(Math.random()>SPAWN_CONFIG.bodySpawnChance)kinds.splice(index,1);
  kinds.length=Math.min(kinds.length,available);
  const batch:SpawnBatch={source,sourceId:source.id,spec,selected:[],remaining:kinds.length};
  let readyTick=system.currentTick+randomInt(0,spec.staggerMax);
  for(const kind of kinds){
    readyTick+=randomInt(spec.staggerMin,spec.staggerMax);
    scheduledSpawns.push({batch,kind,readyTick});
  }
  scheduledSpawns.sort((a,b)=>a.readyTick-b.readyTick);
};

/** Converts due scheduled entries into extraction jobs under a separate small budget. */
const processScheduledSpawns=():void=>{
  const tick=system.currentTick;
  let processed=0;
  while(scheduledSpawns.length&&scheduledSpawns[0].readyTick<=tick&&processed<SPAWN_CONFIG.scheduledPerTick){
    const request=scheduledSpawns.shift()!,batch=request.batch;
    batch.remaining--;processed++;
    if(batch.source.id!==batch.sourceId||!validSource(batch.source,"vortex"))continue;
    const spacingSq=request.kind==="group"?36:16;
    const block=pickSpacedBlock(batch.source,batch.selected,spacingSq);
    if(!block)continue;
    batch.selected.push(block.location);
    if(request.kind==="single")enqueueAtBlock(batch.source,"vortex",block,1,1);
    else{
      const members=memberLimit(batch.source,batch.spec),radius=members===1?1:batch.spec.radius;
      enqueueAtBlock(batch.source,"vortex",block,members,radius);
    }
  }
};

/** Removes nearby item drops once per completed cluster job. */
const clearNearbyItems=(job:ClusterJob):void=>{
  if(!job.spawned)return;
  const radius=job.spawned>1?SPAWN_CONFIG.itemCleanupGroupRadius:SPAWN_CONFIG.itemCleanupSingleRadius;
  const location=job.leader&&validEntity(job.leader)?job.leader.location:{x:job.center.x+0.5,y:job.center.y+0.5,z:job.center.z+0.5};
  let items:Entity[]=[];
  try{items=job.dimension.getEntities({type:"minecraft:item",location,maxDistance:radius})}catch(error){reportCaughtError("clusters/floatingChunks","items=job.dimension.getEntities({type:\"minecraft:item\",location,maxDistance:radius}) at source line 215",error);}
  for(const item of items.slice(0,48))try{if(item.isValid)item.remove()}catch(error){reportCaughtError("clusters/floatingChunks","if(item.isValid)item.remove() at source line 216",error);}
};

/** Finalizes a job and releases all of its reserved source blocks. */
const finishJob=(index:number):void=>{
  const [job]=jobs.splice(index,1);
  if(job){for(const key of job.reservationKeys)reservedBlocks.delete(key);clearNearbyItems(job)}
  if(cursor>=jobs.length)cursor=0;
};

/** Extracts one block and attaches it to the job's rigid leader. */
const processOperation=(job:ClusterJob):boolean=>{
  if(job.index>=job.offsets.length)return true;
  const offset=job.offsets[job.index++];
  const block=terrainAt(job.dimension,job.center.x+offset.x,job.center.y+offset.y,job.center.z+offset.z);
  if(!block||!isValidTerrainBlock(block))return job.index>=job.offsets.length;
  const location={x:block.x+0.5,y:block.y+0.5,z:block.z+0.5};
  if(job.sourceMode==="vortex"&&!withinBodyRadius(job.source,location))return job.index>=job.offsets.length;
  let entity:Entity|undefined;
  try{entity=createClusterFromBlock(block,location)}catch(error){reportCaughtError("clusters/floatingChunks","entity=createClusterFromBlock(block,location) at source line 235",error);if(isChunkError(error))return true}
  if(!entity)return job.index>=job.offsets.length;
  if(!job.leader){
    job.leader=entity;job.leaderOffset=offset;
    setClusterPullOwner(entity,job.sourceMode,job.sourceId);
    if(job.offsets.length>1)try{entity.addTag(CLUSTER_TAGS.leader)}catch(error){reportCaughtError("clusters/floatingChunks","entity.addTag(CLUSTER_TAGS.leader) at source line 240",error);}
  }else{
    const root=job.leaderOffset!;
    registerGluedChild(job.leader,entity,{x:offset.x-root.x,y:offset.y-root.y,z:offset.z-root.z});
  }
  job.spawned++;
  return job.index>=job.offsets.length;
};

/** Starts randomized autonomous body schedules and removes timers for inactive bodies. */
const scheduleWaves=():void=>{
  const tick=system.currentTick,sources=(cache.mainStormDragons??[]).filter(source=>activeBodySource(source));
  if(!sources.length){nextWaveTick.clear();surfaceStates.clear();return}
  const activeIds=new Set<string>();
  for(const source of sources){
    activeIds.add(source.id);
    if(!nearSurface(source))continue;
    const spec:WaveSpec=SPAWN_CONFIG.body;
    let next=nextWaveTick.get(source.id);
    if(next===undefined){nextWaveTick.set(source.id,tick+randomWaveInterval(spec));continue}
    if(tick<next)continue;
    nextWaveTick.set(source.id,tick+randomWaveInterval(spec));
    scheduleWave(source,spec);
  }
  for(const id of nextWaveTick.keys())if(!activeIds.has(id))nextWaveTick.delete(id);
  for(const id of surfaceStates.keys())if(!activeIds.has(id))surfaceStates.delete(id);
};

/** Processes schedules and extraction jobs under fixed per-tick budgets. */
const processJobs=():void=>{
  scheduleWaves();
  processScheduledSpawns();
  for(let index=jobs.length-1;index>=0;index--){
    const job=jobs[index],center={x:job.center.x+0.5,y:job.center.y+0.5,z:job.center.z+0.5};
    if(job.source.id!==job.sourceId||!validSource(job.source,job.sourceMode)||(job.sourceMode==="vortex"&&!withinBodyRadius(job.source,center)))finishJob(index);
  }
  let operations=SPAWN_CONFIG.operationsPerTick;
  while(operations-->0&&jobs.length){
    if(cursor>=jobs.length)cursor=0;
    if(processOperation(jobs[cursor]))finishJob(cursor);
    else cursor++;
  }
};

/** Starts the terrain-cluster summoning queue once. */
export const startTerrainClusterJobs=():void=>{
  if(started)return;started=true;
  scheduleInterval("clusters/floatingChunks","gameplay",processJobs,SPAWN_CONFIG.jobTickInterval,70);
};

/** Returns extraction jobs plus delayed spawn entries waiting to become jobs. */
export const getPendingClusterJobCount=():number=>jobs.length+scheduledSpawns.length;

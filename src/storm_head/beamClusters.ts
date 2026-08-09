import { system } from "@minecraft/server";
import type { Block, Entity } from "@minecraft/server";
import { createClusterFromBlock } from "../clusters/displayEntity";
import { LIFECYCLE_CONFIG, SPAWN_CONFIG } from "../clusters/clusterConfig";
import { setClusterPullOwner } from "../clusters/clusterData";
import { pointWithinRadius } from "../clusters/surfaceProximity";
import { GROUND_BEAM_CFG } from "./config";
import { captureBeamLock } from "./beamController";
import { collectBeamSources, currentStormBodies } from "./source";
import { headBindings } from "./state";
import type { BeamSourceData } from "./source";

const nextSpawn=new Map<string,number>();
const ignored=new Set(["minecraft:air","minecraft:cave_air","minecraft:void_air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:structure_void","minecraft:short_grass","minecraft:tall_grass","minecraft:fern","minecraft:large_fern","minecraft:vines","minecraft:weeping_vines","minecraft:twisting_vines","minecraft:cave_vines","minecraft:dandelion","minecraft:poppy","minecraft:blue_orchid","minecraft:allium","minecraft:azure_bluet","minecraft:red_tulip","minecraft:orange_tulip","minecraft:white_tulip","minecraft:pink_tulip","minecraft:oxeye_daisy","minecraft:cornflower","minecraft:lily_of_the_valley","minecraft:wither_rose","minecraft:sugar_cane","minecraft:bamboo","minecraft:kelp","minecraft:seagrass"]);
const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
const randomInt=(min:number,max:number):number=>min+Math.floor(Math.random()*(max-min+1));
const solid=(block:Block|undefined):block is Block=>!!block&&!block.isAir&&!block.isLiquid&&!ignored.has(block.typeId);
const clusterBudget=():number=>Math.max(1,Math.round(GROUND_BEAM_CFG.baseClusters*GROUND_BEAM_CFG.outputMultiplier));

const ownerFor=(source:BeamSourceData):Entity|undefined=>{
  if(source.kind==="commanded")return source.entity;
  const bodies=currentStormBodies().filter(storm=>valid(storm)&&storm.dimension.id===source.entity.dimension.id);
  const boundId=headBindings.get(source.entity.id),bound=boundId?bodies.find(storm=>storm.id===boundId):undefined;
  if(bound)return bound;
  let best:Entity|undefined,bestDistance=Infinity;
  for(const storm of bodies){const p=storm.location,q=source.entity.location,d2=(p.x-q.x)**2+(p.y-q.y)**2+(p.z-q.z)**2;if(d2<bestDistance){bestDistance=d2;best=storm}}
  return best;
};

const offsets=():{x:number;z:number}[]=>{
  const out:{x:number;z:number}[]=[];
  for(let x=-GROUND_BEAM_CFG.radius;x<=GROUND_BEAM_CFG.radius;x++)for(let z=-GROUND_BEAM_CFG.radius;z<=GROUND_BEAM_CFG.radius;z++)if(x*x+z*z<=GROUND_BEAM_CFG.radius**2)out.push({x,z});
  for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}
  return out.slice(0,clusterBudget());
};

const findSurface=(source:BeamSourceData,x:number,z:number,startY:number):Block|undefined=>{
  for(let y=startY+GROUND_BEAM_CFG.surfaceScan;y>=startY-GROUND_BEAM_CFG.surfaceScan;y--)try{const block=source.entity.dimension.getBlock({x,y,z});if(solid(block))return block}catch{}
  return undefined;
};

const captureWhenActive=(cluster:Entity,source:Entity,attempt=0):void=>{
  if(!valid(cluster)||!valid(source))return;
  if(captureBeamLock(cluster,source))return;
  if(attempt<3)system.runTimeout(()=>captureWhenActive(cluster,source,attempt+1),4);
};

const spawnOne=(source:BeamSourceData,block:Block):Entity|undefined=>{
  const cluster=createClusterFromBlock(block);if(!cluster)return undefined;
  try{setClusterPullOwner(cluster,"beam",source.entity.id)}catch{}
  for(const tag of ["beam_ground_cluster","beam","sm","non_absorb"])try{if(!cluster.hasTag(tag))cluster.addTag(tag)}catch{}
  try{cluster.setDynamicProperty("headId",source.entity.id);cluster.setDynamicProperty("headAbsorbId",source.entity.id)}catch{}
  system.runTimeout(()=>captureWhenActive(cluster,source.entity),LIFECYCLE_CONFIG.activationTicks+LIFECYCLE_CONFIG.tickInterval+1);
  return cluster;
};

export const summonGroundClusters=(sourceEntity:Entity):number=>{
  const source=collectBeamSources().find(data=>data.entity.id===sourceEntity.id);if(!source)return 0;
  const owner=ownerFor(source);if(!owner)return 0;
  let hit:ReturnType<typeof source.entity.dimension.getBlockFromRay>;
  try{hit=source.entity.dimension.getBlockFromRay(source.origin,source.direction,{maxDistance:Math.min(source.maxDistance,GROUND_BEAM_CFG.maxDistance),includeLiquidBlocks:false,includePassableBlocks:false})}catch{return 0}
  if(!hit?.block)return 0;
  const base=hit.block.location,ownerOrigin=owner.location;
  if(!pointWithinRadius(ownerOrigin,{x:base.x+0.5,y:base.y+0.5,z:base.z+0.5},SPAWN_CONFIG.surfaceRadius))return 0;
  let count=0;
  for(const offset of offsets()){
    const block=findSurface(source,base.x+offset.x,base.z+offset.z,base.y);
    if(!block||!pointWithinRadius(ownerOrigin,{x:block.x+0.5,y:block.y+0.5,z:block.z+0.5},SPAWN_CONFIG.surfaceRadius))continue;
    if(spawnOne(source,block))count++;
  }
  return count;
};

export const tickBeamClusters=():void=>{
  if(!GROUND_BEAM_CFG.enabled||system.currentTick%GROUND_BEAM_CFG.interval!==0)return;
  const sources=collectBeamSources(),alive=new Set(sources.map(source=>source.entity.id));
  for(const source of sources){const next=nextSpawn.get(source.entity.id)??0;if(system.currentTick<next)continue;const spawned=summonGroundClusters(source.entity);if(spawned)nextSpawn.set(source.entity.id,system.currentTick+randomInt(GROUND_BEAM_CFG.cooldownMin,GROUND_BEAM_CFG.cooldownMax))}
  for(const id of [...nextSpawn.keys()])if(!alive.has(id))nextSpawn.delete(id);
};

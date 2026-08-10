import { system, world } from "@minecraft/server";
import type { Block, Entity } from "@minecraft/server";
import { cache } from "./cache";
import { CLUSTER_ENTITY_TYPE, CLUSTER_TAGS, LIFECYCLE_CONFIG } from "./clusterConfig";
import { claimBlockForEntity } from "./displayEntity";
import { findClusterGroundContact, getStoredBlockType, restoreClusterGroup } from "./blockConversion";
import { isValidTerrainBlock, validEntity } from "./clusterUtils";
import { beginClusterFall, getClusterState, isClusterPullable, markClusterActivated, resolveClusterLeader, syncGluedChildren } from "./clusterData";

let started=false;

const hasTag=(entity:Entity,tag:string):boolean=>{try{return entity.hasTag(tag)}catch{return false}};

const targetBlock=(entity:Entity):Block|undefined=>{
  try{
    const x=entity.getDynamicProperty("targetBlockX"),y=entity.getDynamicProperty("targetBlockY"),z=entity.getDynamicProperty("targetBlockZ");
    if(typeof x==="number"&&typeof y==="number"&&typeof z==="number"){
      const block=entity.dimension.getBlock({x:Math.floor(x),y:Math.floor(y),z:Math.floor(z)});
      if(isValidTerrainBlock(block))return block;
    }
  }catch{}
  const location=entity.location,x=Math.floor(location.x),z=Math.floor(location.z),startY=Math.floor(location.y);
  for(let depth=0;depth<=10;depth++)try{
    const block=entity.dimension.getBlock({x,y:startY-depth,z});
    if(isValidTerrainBlock(block))return block;
  }catch{}
  return undefined;
};

const claimExternalCluster=(entity:Entity):void=>{
  if(!validEntity(entity)||entity.typeId!==CLUSTER_ENTITY_TYPE||hasTag(entity,CLUSTER_TAGS.managed)||hasTag(entity,CLUSTER_TAGS.displayOnly))return;
  const block=targetBlock(entity);
  if(block&&claimBlockForEntity(entity,block))return;
  if(getStoredBlockType(entity))return;
  try{entity.remove()}catch{}
};

const ready=(entity:Entity):boolean=>isClusterPullable(entity);
const stopped=(entity:Entity):boolean=>{
  let velocity={x:0,y:0,z:0};
  try{velocity=entity.getVelocity()}catch{}
  const limit=LIFECYCLE_CONFIG.stalledSpeed*LIFECYCLE_CONFIG.stalledSpeed;
  return velocity.x*velocity.x+velocity.y*velocity.y+velocity.z*velocity.z<=limit;
};

const fallCluster=(leader:Entity):void=>{
  const state=getClusterState(leader);
  if(!state)return;
  const contact=findClusterGroundContact(leader);
  if(contact){
    if(restoreClusterGroup(leader,contact)>0)return;
    try{leader.applyImpulse({x:(Math.random()-0.5)*0.025,y:0.08,z:(Math.random()-0.5)*0.025})}catch{}
    return;
  }
  let velocity={x:0,y:0,z:0};
  try{velocity=leader.getVelocity()}catch{}
  state.fallSpeed=Math.min(LIFECYCLE_CONFIG.maxFallSpeed,Math.max(LIFECYCLE_CONFIG.fallSpeed,state.fallSpeed+LIFECYCLE_CONFIG.fallAcceleration));
  const desired=-state.fallSpeed;
  const impulse={
    x:-velocity.x*0.18,
    y:Math.max(-LIFECYCLE_CONFIG.fallAcceleration,Math.min(LIFECYCLE_CONFIG.fallAcceleration,desired-velocity.y*0.72)),
    z:-velocity.z*0.18
  };
  try{leader.applyImpulse(impulse)}catch{}
};

const tickLifecycle=():void=>{
  const tick=system.currentTick,processed=new Set<string>();
  for(const cluster of cache.clusterEntities??[]){
    if(!validEntity(cluster)||hasTag(cluster,CLUSTER_TAGS.displayOnly))continue;
    const leader=resolveClusterLeader(cluster);
    if(!leader||processed.has(leader.id))continue;
    processed.add(leader.id);
    syncGluedChildren(leader);
    const state=getClusterState(leader);
    if(!state)continue;
    if(!state.activated&&tick>=state.activationTick)markClusterActivated(leader);
    if(!ready(leader)||!state.activated||!getStoredBlockType(leader))continue;
    if(!state.falling&&(tick-state.lastPullTick>=LIFECYCLE_CONFIG.inactiveTicks||(tick-state.lastPullTick>=LIFECYCLE_CONFIG.tickInterval&&stopped(leader))))beginClusterFall(leader);
    if(state.falling)fallCluster(leader);
  }
};

export const startClusterLifecycle=():void=>{
  if(started)return;started=true;
  world.afterEvents.entitySpawn.subscribe(({entity})=>{
    if(entity?.typeId===CLUSTER_ENTITY_TYPE)system.run(()=>claimExternalCluster(entity));
  });
  system.runInterval(tickLifecycle,LIFECYCLE_CONFIG.tickInterval);
};
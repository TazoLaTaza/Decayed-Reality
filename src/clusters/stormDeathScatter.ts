import { system, world } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache";
import { beginClusterFall, getClusterMembers, markClusterActivated, registerGluedChild } from "./clusterData";
import { createDisplayEntity } from "./displayEntity";
import { getComponentValue, hasFamily, validEntity } from "./clusterUtils";

/**
 * CWSBP parity notes:
 * - Play Dead emits one debris root with a 30% roll while the body is descending.
 * - Death emits one root with a 40% roll, and 40% of those roots use the larger cluster event.
 * - Each root receives independent randomized X/Z launch impulse plus positive Y impulse.
 *
 * Decayed uses the existing decayed:cluster entity for every root/member. No new debris entity exists.
 */
export const STORM_DEATH_SCATTER_CONFIG={
  tickInterval:1,
  playDeadChance:0.30,
  deathChance:0.40,
  deathGroupChance:0.40,
  playDeadMaxTicks:120,
  deathBurstTicks:140,
  playDeadMinGroundDistance:8,
  spawnSpread:3.5,
  horizontalImpulse:8,
  devourHorizontalImpulse:6.5,
  verticalImpulseMin:1,
  verticalImpulseMax:2,
  settleDelayTicks:10,
  groupMinMembers:3,
  groupMaxMembers:6,
  maxLiveEmitters:12
} as const;

/** Real, item-renderable flesh blocks shipped by Decayed Reality. */
const WITHER_BLOCKS=[
  "decayed:storm_flesh_a",
  "decayed:storm_flesh_b",
  "decayed:storm_flesh_c",
  "decayed:storm_flesh_d",
  "decayed:storm_flesh_e",
  "decayed:storm_flesh_f",
  "decayed:storm_flesh_g",
  "decayed:burned_storm_flesh",
  "decayed:bleeding_storm_flesh",
  "decayed:hardened_storm_flesh"
] as const;

const GROUP_OFFSETS:readonly Vector3[]=[
  {x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:-1,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1},
  {x:1,y:1,z:0},{x:-1,y:1,z:0},{x:0,y:1,z:1},{x:0,y:1,z:-1},{x:1,y:0,z:1},{x:-1,y:0,z:-1}
];

type PlayDeadEmitter={storm:Entity;remaining:number};
type DeathEmitter={dimension:Dimension;location:Vector3;remaining:number;horizontalImpulse:number};
type KnownBody={dimension:Dimension;location:Vector3;skin:number};

const previousSkin=new Map<string,number>();
const knownBodies=new Map<string,KnownBody>();
const playDeadEmitters=new Map<string,PlayDeadEmitter>();
const deathEmitters=new Map<string,DeathEmitter>();
let started=false;

const GLOBAL_GUARD="__decayedStormDeathScatterV25";
const globalState=globalThis as typeof globalThis&Record<string,unknown>;
const random=(min:number,max:number):number=>min+Math.random()*(max-min);
const randomInt=(min:number,max:number):number=>min+Math.floor(Math.random()*(max-min+1));
const randomBlock=():string=>WITHER_BLOCKS[Math.floor(Math.random()*WITHER_BLOCKS.length)];
const shuffle=<T>(values:readonly T[]):T[]=>{
  const out=[...values];
  for(let index=out.length-1;index>0;index--){const swap=Math.floor(Math.random()*(index+1));[out[index],out[swap]]=[out[swap],out[index]]}
  return out;
};

/** Identifies the composite storm's actual dragon body without requiring it to still be alive. */
const isMainStormBodyIdentity=(entity:Entity):boolean=>{
  try{
    if(entity.typeId!=="minecraft:ender_dragon")return false;
    const cached=cache.stormDragonDataById?.get(entity.id),skin=cached?.skinId??getComponentValue(entity,"minecraft:skin_id",-1);
    return skin!==10&&(cached?.isMainStorm===true||hasFamily(entity,"main_wither_storm"));
  }catch{return false}
};

/** Returns vertical distance to solid terrain below the body, matching CWSBP's Play Dead ground gate. */
const groundDistance=(storm:Entity,maxDistance=160):number|undefined=>{
  try{
    const hit=storm.dimension.getBlockFromRay(storm.location,{x:0,y:-1,z:0},{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false});
    if(!hit?.block||hit.block.isLiquid)return undefined;
    return Math.max(0,storm.location.y-(hit.block.y+1));
  }catch{return undefined}
};

const scatterLocation=(origin:Vector3):Vector3=>({
  x:origin.x+random(-STORM_DEATH_SCATTER_CONFIG.spawnSpread,STORM_DEATH_SCATTER_CONFIG.spawnSpread),
  y:origin.y+random(-1.25,2.25),
  z:origin.z+random(-STORM_DEATH_SCATTER_CONFIG.spawnSpread,STORM_DEATH_SCATTER_CONFIG.spawnSpread)
});

/** Copies CWSBP's independent X/Z launch roll while preventing a nearly motionless horizontal result. */
const scatterImpulse=(horizontal:number):Vector3=>{
  let x=random(-horizontal,horizontal),z=random(-horizontal,horizontal);
  if(Math.hypot(x,z)<0.8){const angle=Math.random()*Math.PI*2,magnitude=random(horizontal*0.35,horizontal*0.7);x=Math.cos(angle)*magnitude;z=Math.sin(angle)*magnitude}
  return{x,y:random(STORM_DEATH_SCATTER_CONFIG.verticalImpulseMin,STORM_DEATH_SCATTER_CONFIG.verticalImpulseMax),z};
};

const tagScatterMember=(entity:Entity):void=>{
  for(const tag of ["storm_death_scatter","non_absorb"])try{if(!entity.hasTag(tag))entity.addTag(tag)}catch{}
};

/** Builds one Decayed cluster root, optionally using the canonical glued-child hierarchy for CWSBP big clusters. */
const createScatterCluster=(dimension:Dimension,origin:Vector3,grouped:boolean):Entity|undefined=>{
  let leader:Entity;
  try{leader=createDisplayEntity(dimension,scatterLocation(origin),randomBlock())}catch{return undefined}
  tagScatterMember(leader);
  if(grouped){
    const count=randomInt(STORM_DEATH_SCATTER_CONFIG.groupMinMembers,STORM_DEATH_SCATTER_CONFIG.groupMaxMembers),offsets=shuffle(GROUP_OFFSETS).slice(0,count-1),base=leader.location;
    for(const offset of offsets){
      let child:Entity;try{child=createDisplayEntity(dimension,{x:base.x+offset.x,y:base.y+offset.y,z:base.z+offset.z},randomBlock())}catch{continue}
      tagScatterMember(child);
      if(!registerGluedChild(leader,child,offset))try{child.remove()}catch{}
    }
  }
  return leader;
};

/** Launches one existing cluster root and then hands it back to Decayed's normal falling/restoration lifecycle. */
export const launchStormDeathCluster=(dimension:Dimension,origin:Vector3,horizontalImpulse=STORM_DEATH_SCATTER_CONFIG.horizontalImpulse,grouped=false):Entity|undefined=>{
  const leader=createScatterCluster(dimension,origin,grouped);if(!leader)return undefined;
  try{leader.applyImpulse(scatterImpulse(horizontalImpulse))}catch{}
  try{leader.setRotation({x:random(-35,35),y:random(0,360)})}catch{}
  system.runTimeout(()=>{
    if(!validEntity(leader))return;
    for(const member of getClusterMembers(leader))try{member.entity.removeTag("non_absorb")}catch{}
    markClusterActivated(leader);
    beginClusterFall(leader);
  },STORM_DEATH_SCATTER_CONFIG.settleDelayTicks);
  return leader;
};

const startPlayDeadEmitter=(storm:Entity):void=>{
  if(!isMainStormBodyIdentity(storm)||getComponentValue(storm,"minecraft:skin_id",-1)!==2)return;
  if(playDeadEmitters.size>=STORM_DEATH_SCATTER_CONFIG.maxLiveEmitters&&!playDeadEmitters.has(storm.id))return;
  playDeadEmitters.set(storm.id,{storm,remaining:STORM_DEATH_SCATTER_CONFIG.playDeadMaxTicks});
};

const startDeathEmitter=(entity:Entity):void=>{
  if(deathEmitters.size>=STORM_DEATH_SCATTER_CONFIG.maxLiveEmitters&&!deathEmitters.has(entity.id))return;
  const known=knownBodies.get(entity.id);
  let dimension:Dimension|undefined,location:Vector3|undefined,skin=1;
  try{dimension=entity.dimension;location={...entity.location};skin=getComponentValue(entity,"minecraft:skin_id",known?.skin??1)}catch{}
  dimension??=known?.dimension;location??=known?.location;skin=known?.skin??skin;
  if(!dimension||!location)return;
  const horizontal=skin===3?STORM_DEATH_SCATTER_CONFIG.devourHorizontalImpulse:STORM_DEATH_SCATTER_CONFIG.horizontalImpulse;
  deathEmitters.set(entity.id,{dimension,location,remaining:STORM_DEATH_SCATTER_CONFIG.deathBurstTicks,horizontalImpulse:horizontal});
};

/** Tracks live bodies and detects skin 1/3 -> skin 2 even when the cache first sees Play Dead after the transition tick. */
const discoverPlayDeadTransitions=():void=>{
  const seen=new Set<string>();
  for(const storm of cache.mainStormDragons??[]){
    if(!validEntity(storm)||!isMainStormBodyIdentity(storm))continue;
    seen.add(storm.id);
    const skin=getComponentValue(storm,"minecraft:skin_id",-1),before=previousSkin.get(storm.id);
    try{knownBodies.set(storm.id,{dimension:storm.dimension,location:{...storm.location},skin})}catch{}
    if(skin===2&&(before!==2||!playDeadEmitters.has(storm.id)))startPlayDeadEmitter(storm);
    previousSkin.set(storm.id,skin);
    if(skin!==2)playDeadEmitters.delete(storm.id);
  }
  for(const id of [...previousSkin.keys()])if(!seen.has(id))previousSkin.delete(id);
};

/** Emits CWSBP-equivalent Play Dead debris only while the skin-2 body is still above its landing threshold. */
const tickPlayDeadEmitters=():void=>{
  for(const [id,state] of [...playDeadEmitters]){
    const storm=state.storm;
    if(!validEntity(storm)||getComponentValue(storm,"minecraft:skin_id",-1)!==2||state.remaining--<=0){playDeadEmitters.delete(id);continue}
    try{knownBodies.set(id,{dimension:storm.dimension,location:{...storm.location},skin:2})}catch{}
    const distance=groundDistance(storm);
    if(distance!==undefined&&distance<STORM_DEATH_SCATTER_CONFIG.playDeadMinGroundDistance){playDeadEmitters.delete(id);continue}
    if(Math.random()<STORM_DEATH_SCATTER_CONFIG.playDeadChance)launchStormDeathCluster(storm.dimension,storm.location,STORM_DEATH_SCATTER_CONFIG.horizontalImpulse,false);
  }
};

/** Continues a bounded CWSBP-style 40%-per-tick death shower after the dragon entity itself dies. */
const tickDeathEmitters=():void=>{
  for(const [id,state] of [...deathEmitters]){
    if(state.remaining--<=0){deathEmitters.delete(id);knownBodies.delete(id);continue}
    if(Math.random()>=STORM_DEATH_SCATTER_CONFIG.deathChance)continue;
    launchStormDeathCluster(state.dimension,state.location,state.horizontalImpulse,Math.random()<STORM_DEATH_SCATTER_CONFIG.deathGroupChance);
  }
};

const tickScatter=():void=>{discoverPlayDeadTransitions();tickPlayDeadEmitters();tickDeathEmitters()};

/** Starts CWSBP-style Play Dead/death debris using Decayed's existing cluster entity and lifecycle only. */
export const startStormDeathScatterSystem=():void=>{
  if(started||globalState[GLOBAL_GUARD]===true)return;started=true;globalState[GLOBAL_GUARD]=true;
  world.afterEvents.entityDie.subscribe(({deadEntity})=>{
    if(isMainStormBodyIdentity(deadEntity)||knownBodies.has(deadEntity.id))startDeathEmitter(deadEntity);
  });
  try{world.afterEvents.dataDrivenEntityTrigger.subscribe(({entity,eventId})=>{
    if(!isMainStormBodyIdentity(entity))return;
    const id=eventId.toLowerCase();
    if(id.includes("play_dead"))system.run(()=>{if(validEntity(entity))startPlayDeadEmitter(entity)});
    if(id==="decayed:death"||id.endsWith(":death"))system.run(()=>startDeathEmitter(entity));
  })}catch{}
  system.runInterval(tickScatter,STORM_DEATH_SCATTER_CONFIG.tickInterval);
};

export const getStormDeathScatterState=()=>({playDeadEmitters:playDeadEmitters.size,deathEmitters:deathEmitters.size});

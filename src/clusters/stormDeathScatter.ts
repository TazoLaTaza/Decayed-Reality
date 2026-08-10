import { system, world } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache";
import { CLUSTER_PROPERTIES, CLUSTER_TAGS } from "./clusterConfig";
import { createDisplayOnlyEntity } from "./displayEntity";
import { getComponentValue, hasFamily, validEntity } from "./clusterUtils";

/**
 * CWSBP-inspired storm debris adapted as short-lived visual-only Decayed clusters.
 * The normal cluster pull/fall/restoration stack never owns these entities.
 */
export const STORM_DEATH_SCATTER_CONFIG={
  tickInterval:1,
  playDeadChance:0.7,
  playDeadBurst:25,
  playDeadMaxTicks:120,
  playDeadMinGroundDistance:18,
  deathHealthThreshold:5,
  deathBurstTicks:140,
  deathRootsPerTick:2,
  deathInitialBurst:28,
  spawnSpread:3.5,
  horizontalSpeedMin:0.48,
  horizontalSpeedMax:1.05,
  devourSpeedScale:0.82,
  verticalSpeedMin:-0.05,
  verticalSpeedMax:0.35,
  gravity:0.065,
  horizontalDrag:1.985,
  lifetimeMin:38,
  lifetimeMax:54,
  maxDisplayDebris:180,
  maxLiveEmitters:12
} as const;

/** Real item-renderable flesh blocks shipped by Decayed Reality. */
const WITHER_BLOCKS=[
  "decayed:storm_flesh_a","decayed:storm_flesh_b","decayed:storm_flesh_c","decayed:storm_flesh_d",
  "decayed:storm_flesh_e","decayed:storm_flesh_f","decayed:storm_flesh_g","decayed:burned_storm_flesh",
  "decayed:bleeding_storm_flesh","decayed:hardened_storm_flesh"
] as const;

type PlayDeadEmitter={storm:Entity;remaining:number};
type DeathEmitter={storm?:Entity;dimension:Dimension;location:Vector3;remaining:number;speedScale:number};
type KnownBody={dimension:Dimension;location:Vector3;skin:number};
type DisplayDebris={entity:Entity;position:Vector3;velocity:Vector3;age:number;lifetime:number;rotation:Vector3;spin:Vector3};

const previousSkin=new Map<string,number>();
const knownBodies=new Map<string,KnownBody>();
const playDeadEmitters=new Map<string,PlayDeadEmitter>();
const deathEmitters=new Map<string,DeathEmitter>();
const displayDebris=new Map<string,DisplayDebris>();
let started=false;

const GLOBAL_GUARD="__decayedStormDeathScatterV25";
const globalState=globalThis as typeof globalThis&Record<string,unknown>;
const random=(min:number,max:number):number=>min+Math.random()*(max-min);
const randomInt=(min:number,max:number):number=>min+Math.floor(Math.random()*(max-min+1));
const randomBlock=():string=>WITHER_BLOCKS[Math.floor(Math.random()*WITHER_BLOCKS.length)];
const health=(entity:Entity):number=>{try{return entity.getComponent("minecraft:health")?.currentValue??Infinity}catch{return Infinity}};

/** Identifies only the real main Wither Storm dragon body, never skin-10 heads. */
const isMainStormBodyIdentity=(entity:Entity):boolean=>{
  try{
    if(entity.typeId!=="minecraft:ender_dragon")return false;
    const cached=cache.stormDragonDataById?.get(entity.id),skin=cached?.skinId??getComponentValue(entity,"minecraft:skin_id",-1);
    return skin!==10&&(cached?.isMainStorm===true||hasFamily(entity,"main_wither_storm"));
  }catch{return false}
};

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

/** Uniform horizontal direction plus a deliberately small Y component so gravity wins almost immediately. */
const scatterVelocity=(speedScale:number):Vector3=>{
  const angle=Math.random()*Math.PI*2,speed=random(STORM_DEATH_SCATTER_CONFIG.horizontalSpeedMin,STORM_DEATH_SCATTER_CONFIG.horizontalSpeedMax)*speedScale;
  return{x:Math.cos(angle)*speed,y:random(STORM_DEATH_SCATTER_CONFIG.verticalSpeedMin,STORM_DEATH_SCATTER_CONFIG.verticalSpeedMax),z:Math.sin(angle)*speed};
};

const removeDebris=(state:DisplayDebris):void=>{
  displayDebris.delete(state.entity.id);
  try{if(validEntity(state.entity))state.entity.remove()}catch{}
};

const hitsSolid=(entity:Entity,position:Vector3):boolean=>{
  try{
    const block=entity.dimension.getBlock({x:Math.floor(position.x),y:Math.floor(position.y),z:Math.floor(position.z)});
    return !!block&&!block.isAir&&!block.isLiquid;
  }catch{return false}
};

/** Spawns one existing decayed:cluster strictly as a block renderer and registers custom ballistic motion. */
export const launchStormDeathCluster=(dimension:Dimension,origin:Vector3,speedScale=1):Entity|undefined=>{
  if(displayDebris.size>=STORM_DEATH_SCATTER_CONFIG.maxDisplayDebris)return undefined;
  let entity:Entity;
  try{entity=createDisplayOnlyEntity(dimension,scatterLocation(origin),randomBlock())}catch{return undefined}
  try{entity.addTag("storm_death_scatter");entity.addTag("non_absorb");entity.addTag(CLUSTER_TAGS.displayOnly);entity.setProperty(CLUSTER_PROPERTIES.pullable,false)}catch{}
  const position={...entity.location},state:DisplayDebris={
    entity,position,velocity:scatterVelocity(speedScale),age:0,
    lifetime:randomInt(STORM_DEATH_SCATTER_CONFIG.lifetimeMin,STORM_DEATH_SCATTER_CONFIG.lifetimeMax),
    rotation:{x:random(-35,35),y:random(0,360),z:0},spin:{x:random(-5,5),y:random(-12,12),z:0}
  };
  displayDebris.set(entity.id,state);
  return entity;
};

/** Fully owns display debris motion and continuously suppresses stale bundled cluster physics. */
const tickDisplayDebris=():void=>{
  for(const state of [...displayDebris.values()]){
    const entity=state.entity;if(!validEntity(entity)){displayDebris.delete(entity.id);continue}
    if(++state.age>=state.lifetime){removeDebris(state);continue}
    state.velocity.x*=STORM_DEATH_SCATTER_CONFIG.horizontalDrag;
    state.velocity.z*=STORM_DEATH_SCATTER_CONFIG.horizontalDrag;
    state.velocity.y-=STORM_DEATH_SCATTER_CONFIG.gravity;
    const next={x:state.position.x+state.velocity.x,y:state.position.y+state.velocity.y,z:state.position.z+state.velocity.z};
    if(state.age>2&&hitsSolid(entity,next)){removeDebris(state);continue}
    state.position=next;
    state.rotation.x+=state.spin.x;state.rotation.y+=state.spin.y;
    try{
      entity.clearVelocity();
      entity.setProperty(CLUSTER_PROPERTIES.pullable,false);
      if(entity.hasTag(CLUSTER_TAGS.falling))entity.removeTag(CLUSTER_TAGS.falling);
      if(entity.hasTag(CLUSTER_TAGS.beamOwned))entity.removeTag(CLUSTER_TAGS.beamOwned);
      if(entity.hasTag(CLUSTER_TAGS.vortexOwned))entity.removeTag(CLUSTER_TAGS.vortexOwned);
      entity.teleport(next,{keepVelocity:false});
      entity.setRotation({x:state.rotation.x,y:state.rotation.y});
    }catch{removeDebris(state)}
  }
};

const startPlayDeadEmitter=(storm:Entity):void=>{
  if(!isMainStormBodyIdentity(storm)||getComponentValue(storm,"minecraft:skin_id",-1)!==2)return;
  if(playDeadEmitters.size>=STORM_DEATH_SCATTER_CONFIG.maxLiveEmitters&&!playDeadEmitters.has(storm.id))return;
  playDeadEmitters.set(storm.id,{storm,remaining:STORM_DEATH_SCATTER_CONFIG.playDeadMaxTicks});
};

const startDeathEmitter=(entity:Entity):void=>{
  const known=knownBodies.get(entity.id),existing=deathEmitters.get(entity.id);
  let dimension:Dimension|undefined,location:Vector3|undefined,skin=known?.skin??1;
  try{dimension=entity.dimension;location={...entity.location};skin=getComponentValue(entity,"minecraft:skin_id",skin)}catch{}
  dimension??=known?.dimension;location??=known?.location;
  if(!dimension||!location)return;
  if(existing){existing.storm=validEntity(entity)?entity:existing.storm;existing.dimension=dimension;existing.location=location;return}
  if(deathEmitters.size>=STORM_DEATH_SCATTER_CONFIG.maxLiveEmitters)return;
  const speedScale=skin===3?STORM_DEATH_SCATTER_CONFIG.devourSpeedScale:1;
  deathEmitters.set(entity.id,{storm:validEntity(entity)?entity:undefined,dimension,location,remaining:STORM_DEATH_SCATTER_CONFIG.deathBurstTicks,speedScale});
  for(let i=0;i<STORM_DEATH_SCATTER_CONFIG.deathInitialBurst;i++)launchStormDeathCluster(dimension,location,speedScale);
};

const discoverPlayDeadTransitions=():void=>{
  const seen=new Set<string>();
  for(const storm of cache.mainStormDragons??[]){
    if(!validEntity(storm)||!isMainStormBodyIdentity(storm))continue;
    seen.add(storm.id);
    const skin=getComponentValue(storm,"minecraft:skin_id",-1),before=previousSkin.get(storm.id),currentHealth=health(storm);
    try{knownBodies.set(storm.id,{dimension:storm.dimension,location:{...storm.location},skin})}catch{}
    // Pre-death fallback: begin the flesh shower before Bedrock invalidates the body.
    if(skin!==2&&currentHealth<STORM_DEATH_SCATTER_CONFIG.deathHealthThreshold)startDeathEmitter(storm);
    if(skin===2&&(before!==2||!playDeadEmitters.has(storm.id)))startPlayDeadEmitter(storm);
    previousSkin.set(storm.id,skin);
    if(skin!==2)playDeadEmitters.delete(storm.id);
  }
  for(const id of [...previousSkin.keys()])if(!seen.has(id))previousSkin.delete(id);
};

/** A successful Play Dead emission now creates exactly five roots: 5x the previous amount. */
const tickPlayDeadEmitters=():void=>{
  for(const [id,state] of [...playDeadEmitters]){
    const storm=state.storm;
    if(!validEntity(storm)||getComponentValue(storm,"minecraft:skin_id",-1)!==2||state.remaining--<=0){playDeadEmitters.delete(id);continue}
    try{knownBodies.set(id,{dimension:storm.dimension,location:{...storm.location},skin:2})}catch{}
    const distance=groundDistance(storm);
    if(distance!==undefined&&distance<STORM_DEATH_SCATTER_CONFIG.playDeadMinGroundDistance){playDeadEmitters.delete(id);continue}
    if(Math.random()>=STORM_DEATH_SCATTER_CONFIG.playDeadChance)continue;
    for(let root=0;root<STORM_DEATH_SCATTER_CONFIG.playDeadBurst;root++)launchStormDeathCluster(storm.dimension,storm.location,1);
  }
};

/** Death is intentionally continuous: flesh display roots spawn every tick for the full death emitter window. */
const tickDeathEmitters=():void=>{
  for(const [id,state] of [...deathEmitters]){
    if(state.remaining--<=0){deathEmitters.delete(id);knownBodies.delete(id);continue}
    if(state.storm&&validEntity(state.storm))try{state.dimension=state.storm.dimension;state.location={...state.storm.location}}catch{}
    for(let root=0;root<STORM_DEATH_SCATTER_CONFIG.deathRootsPerTick;root++)launchStormDeathCluster(state.dimension,state.location,state.speedScale);
  }
};

const tickScatter=():void=>{discoverPlayDeadTransitions();tickPlayDeadEmitters();tickDeathEmitters();tickDisplayDebris()};

export const startStormDeathScatterSystem=():void=>{
  if(started||globalState[GLOBAL_GUARD]===true)return;started=true;globalState[GLOBAL_GUARD]=true;
  world.afterEvents.entityDie.subscribe(({deadEntity})=>{if(isMainStormBodyIdentity(deadEntity)||knownBodies.has(deadEntity.id))startDeathEmitter(deadEntity)});
  try{world.afterEvents.dataDrivenEntityTrigger.subscribe(({entity,eventId})=>{
    if(!isMainStormBodyIdentity(entity)&&!knownBodies.has(entity.id))return;
    const id=eventId.toLowerCase();
    if(id.includes("play_dead"))system.run(()=>{if(validEntity(entity))startPlayDeadEmitter(entity)});
    if(id==="decayed:death"||id.endsWith(":death"))startDeathEmitter(entity);
  })}catch{}
  system.runInterval(tickScatter,STORM_DEATH_SCATTER_CONFIG.tickInterval);
};

export const getStormDeathScatterState=()=>({playDeadEmitters:playDeadEmitters.size,deathEmitters:deathEmitters.size,displayDebris:displayDebris.size});
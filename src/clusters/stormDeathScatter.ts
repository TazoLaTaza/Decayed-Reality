import { system, world } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache";
import { CLUSTER_PROPERTIES, CLUSTER_TAGS } from "./clusterConfig";
import { createDisplayOnlyEntity } from "./displayEntity";
import { getComponentValue, hasFamily, isReplaceableBlock, validEntity } from "./clusterUtils";

/**
 * CWSBP-inspired storm debris rendered with Decayed's existing cluster entity.
 * Play Dead debris is visual-only. Death debris becomes its represented flesh block on impact.
 */
export const STORM_DEATH_SCATTER_CONFIG={
  tickInterval:1,
  playDeadChance:0.9,
  playDeadBurst:3,
  playDeadMaxTicks:120,
  playDeadMinGroundDistance:8,
  deathHealthThreshold:5,
  deathBurstTicks:140,
  deathRootsPerTick:16,
  deathInitialBurst:8,
  spawnSpread:3.5,
  horizontalSpeedMin:0.48,
  horizontalSpeedMax:1.05,
  devourSpeedScale:0.82,
  verticalSpeedMin:-0.05,
  verticalSpeedMax:0.35,
  gravity:0.065,
  horizontalDrag:0.985,
  lifetimeMin:38,
  lifetimeMax:54,
  maxDisplayDebris:180,
  maxLiveEmitters:12
} as const;

const WITHER_BLOCKS=[
  "decayed:storm_flesh_a","decayed:storm_flesh_b","decayed:storm_flesh_c","decayed:storm_flesh_d",
  "decayed:storm_flesh_e","decayed:storm_flesh_f","decayed:storm_flesh_g","decayed:burned_storm_flesh",
  "decayed:bleeding_storm_flesh","decayed:hardened_storm_flesh"
] as const;

type PlayDeadEmitter={storm:Entity;remaining:number};
type DeathEmitter={storm?:Entity;dimension:Dimension;location:Vector3;remaining:number;speedScale:number};
type KnownBody={dimension:Dimension;location:Vector3;skin:number};
type DisplayDebris={
  entity:Entity;
  blockType:string;
  placeOnLand:boolean;
  position:Vector3;
  velocity:Vector3;
  age:number;
  lifetime:number;
  rotation:Vector3;
  spin:Vector3;
};

const previousSkin=new Map<string,number>();
const knownBodies=new Map<string,KnownBody>();
const playDeadEmitters=new Map<string,PlayDeadEmitter>();
const deathEmitters=new Map<string,DeathEmitter>();
const displayDebris=new Map<string,DisplayDebris>();
let started=false;

const GLOBAL_GUARD="__decayedStormDeathScatterV25";
const PACKAGED_GUARD="__decayedStormDeathScatterPackagedV26";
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

const isKnownBody=(entity:Entity):boolean=>knownBodies.has(entity.id)||isMainStormBodyIdentity(entity);
const isDeathHealthState=(entity:Entity,value=health(entity)):boolean=>{
  if(!isKnownBody(entity))return false;
  const skin=getComponentValue(entity,"minecraft:skin_id",knownBodies.get(entity.id)?.skin??-1);
  return skin!==2&&value<=STORM_DEATH_SCATTER_CONFIG.deathHealthThreshold;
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

/** Small initial Y velocity plus immediate scripted gravity prevents the old upward-float behavior. */
const scatterVelocity=(speedScale:number):Vector3=>{
  const angle=Math.random()*Math.PI*2,speed=random(STORM_DEATH_SCATTER_CONFIG.horizontalSpeedMin,STORM_DEATH_SCATTER_CONFIG.horizontalSpeedMax)*speedScale;
  return{x:Math.cos(angle)*speed,y:random(STORM_DEATH_SCATTER_CONFIG.verticalSpeedMin,STORM_DEATH_SCATTER_CONFIG.verticalSpeedMax),z:Math.sin(angle)*speed};
};

const removeDebris=(state:DisplayDebris):void=>{
  displayDebris.delete(state.entity.id);
  try{if(validEntity(state.entity))state.entity.remove()}catch{}
};

const solidBlockAt=(entity:Entity,position:Vector3):Block|undefined=>{
  try{
    const block=entity.dimension.getBlock({x:Math.floor(position.x),y:Math.floor(position.y),z:Math.floor(position.z)});
    return block&&!block.isAir&&!block.isLiquid?block:undefined;
  }catch{return undefined}
};

/** Places the exact rendered death-flesh payload above the collision surface without overwriting solids. */
const placeDeathBlock=(state:DisplayDebris,hit:Block):boolean=>{
  if(!state.placeOnLand)return false;
  const dimension=state.entity.dimension,candidates=[
    {x:hit.x,y:hit.y+1,z:hit.z},
    {x:Math.floor(state.position.x),y:Math.floor(state.position.y),z:Math.floor(state.position.z)}
  ];
  for(const location of candidates)try{
    const target=dimension.getBlock(location);
    if(!isReplaceableBlock(target))continue;
    target.setType(state.blockType);
    return true;
  }catch{}
  return false;
};

/** Spawns one existing decayed:cluster strictly as a renderer and registers custom ballistic motion. */
export const launchStormDeathCluster=(dimension:Dimension,origin:Vector3,speedScale=1,placeOnLand=false):Entity|undefined=>{
  if(displayDebris.size>=STORM_DEATH_SCATTER_CONFIG.maxDisplayDebris)return undefined;
  const blockType=randomBlock();
  let entity:Entity;
  try{entity=createDisplayOnlyEntity(dimension,scatterLocation(origin),blockType)}catch{return undefined}
  try{entity.addTag("storm_death_scatter");entity.addTag("non_absorb");entity.addTag(CLUSTER_TAGS.displayOnly);entity.setProperty(CLUSTER_PROPERTIES.pullable,false)}catch{}
  const position={...entity.location},state:DisplayDebris={
    entity,blockType,placeOnLand,position,velocity:scatterVelocity(speedScale),age:0,
    lifetime:randomInt(STORM_DEATH_SCATTER_CONFIG.lifetimeMin,STORM_DEATH_SCATTER_CONFIG.lifetimeMax),
    rotation:{x:random(-35,35),y:random(0,360),z:0},spin:{x:random(-5,5),y:random(-12,12),z:0}
  };
  displayDebris.set(entity.id,state);
  return entity;
};

/** Fully owns display debris motion. Death debris deposits its flesh block on terrain contact. */
const tickDisplayDebris=():void=>{
  for(const state of [...displayDebris.values()]){
    const entity=state.entity;if(!validEntity(entity)){displayDebris.delete(entity.id);continue}
    if(++state.age>=state.lifetime){removeDebris(state);continue}
    state.velocity.x*=STORM_DEATH_SCATTER_CONFIG.horizontalDrag;
    state.velocity.z*=STORM_DEATH_SCATTER_CONFIG.horizontalDrag;
    state.velocity.y-=STORM_DEATH_SCATTER_CONFIG.gravity;
    const next={x:state.position.x+state.velocity.x,y:state.position.y+state.velocity.y,z:state.position.z+state.velocity.z},hit=solidBlockAt(entity,next);
    if(state.age>2&&hit){placeDeathBlock(state,hit);removeDebris(state);continue}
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

/** Starts once per body. Later health/death callbacks only refresh its last valid body reference/location. */
const startDeathEmitter=(entity:Entity,reason="death"):void=>{
  const known=knownBodies.get(entity.id),existing=deathEmitters.get(entity.id);
  let dimension:Dimension|undefined,location:Vector3|undefined,skin=known?.skin??1;
  try{dimension=entity.dimension;location={...entity.location};skin=getComponentValue(entity,"minecraft:skin_id",skin)}catch{}
  dimension??=known?.dimension;location??=known?.location;
  if(!dimension||!location)return;
  if(existing){existing.storm=validEntity(entity)?entity:existing.storm;existing.dimension=dimension;existing.location=location;return}
  if(deathEmitters.size>=STORM_DEATH_SCATTER_CONFIG.maxLiveEmitters)return;
  const speedScale=skin===3?STORM_DEATH_SCATTER_CONFIG.devourSpeedScale:1;
  deathEmitters.set(entity.id,{storm:validEntity(entity)?entity:undefined,dimension,location,remaining:STORM_DEATH_SCATTER_CONFIG.deathBurstTicks,speedScale});
  console.warn(`[StormDeathScatter] death emitter ${entity.id.slice(0,8)} reason=${reason} hp=${health(entity)}`);
  for(let i=0;i<STORM_DEATH_SCATTER_CONFIG.deathInitialBurst;i++)launchStormDeathCluster(dimension,location,speedScale,true);
};

/** Tracks live bodies, Play Dead transitions, and a polling fallback for critical/dead health. */
const discoverStormTransitions=():void=>{
  const seen=new Set<string>();
  for(const storm of cache.mainStormDragons??[]){
    if(!validEntity(storm)||!isMainStormBodyIdentity(storm))continue;
    seen.add(storm.id);
    const skin=getComponentValue(storm,"minecraft:skin_id",-1),before=previousSkin.get(storm.id),currentHealth=health(storm);
    try{knownBodies.set(storm.id,{dimension:storm.dimension,location:{...storm.location},skin})}catch{}
    if(skin!==2&&currentHealth<=STORM_DEATH_SCATTER_CONFIG.deathHealthThreshold)startDeathEmitter(storm,"health_poll");
    if(skin===2&&(before!==2||!playDeadEmitters.has(storm.id)))startPlayDeadEmitter(storm);
    previousSkin.set(storm.id,skin);
    if(skin!==2)playDeadEmitters.delete(storm.id);
  }
  for(const id of [...previousSkin.keys()])if(!seen.has(id))previousSkin.delete(id);
};

const tickPlayDeadEmitters=():void=>{
  for(const [id,state] of [...playDeadEmitters]){
    const storm=state.storm;
    if(!validEntity(storm)||getComponentValue(storm,"minecraft:skin_id",-1)!==2||state.remaining--<=0){playDeadEmitters.delete(id);continue}
    try{knownBodies.set(id,{dimension:storm.dimension,location:{...storm.location},skin:2})}catch{}
    const distance=groundDistance(storm);
    if(distance!==undefined&&distance<STORM_DEATH_SCATTER_CONFIG.playDeadMinGroundDistance){playDeadEmitters.delete(id);continue}
    if(Math.random()>=STORM_DEATH_SCATTER_CONFIG.playDeadChance)continue;
    for(let root=0;root<STORM_DEATH_SCATTER_CONFIG.playDeadBurst;root++)launchStormDeathCluster(storm.dimension,storm.location,1,false);
  }
};

/** Death roots continuously spawn and deposit their represented flesh block when they land. */
const tickDeathEmitters=():void=>{
  for(const [id,state] of [...deathEmitters]){
    if(state.remaining--<=0){deathEmitters.delete(id);knownBodies.delete(id);continue}
    if(state.storm&&validEntity(state.storm))try{state.dimension=state.storm.dimension;state.location={...state.storm.location}}catch{}
    for(let root=0;root<STORM_DEATH_SCATTER_CONFIG.deathRootsPerTick;root++)launchStormDeathCluster(state.dimension,state.location,state.speedScale,true);
  }
};

const tickScatter=():void=>{discoverStormTransitions();tickPlayDeadEmitters();tickDeathEmitters();tickDisplayDebris()};

export const startStormDeathScatterSystem=():void=>{
  if(started||globalState[GLOBAL_GUARD]===true)return;
  started=true;globalState[GLOBAL_GUARD]=true;globalState[PACKAGED_GUARD]=true;
  // Health changes are the strongest death trigger: they fire before entity invalidation and catch fatal damage that skips a polling tick.
  try{world.afterEvents.entityHealthChanged.subscribe(({entity,newValue})=>{if(isDeathHealthState(entity,newValue))startDeathEmitter(entity,"health_changed")})}catch{}
  world.afterEvents.entityDie.subscribe(({deadEntity})=>{if(isKnownBody(deadEntity))startDeathEmitter(deadEntity,"entity_die")});
  try{world.afterEvents.dataDrivenEntityTrigger.subscribe(({entity,eventId})=>{
    if(!isKnownBody(entity))return;
    const id=eventId.toLowerCase();
    if(id.includes("play_dead"))system.run(()=>{if(validEntity(entity))startPlayDeadEmitter(entity)});
    if(id==="decayed:death"||id.endsWith(":death"))startDeathEmitter(entity,"data_driven_death");
  })}catch{}
  system.runInterval(tickScatter,STORM_DEATH_SCATTER_CONFIG.tickInterval);
};

export const getStormDeathScatterState=()=>({playDeadEmitters:playDeadEmitters.size,deathEmitters:deathEmitters.size,displayDebris:displayDebris.size});

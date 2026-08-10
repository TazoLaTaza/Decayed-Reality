import { system, world } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache";
import { CLUSTER_PROPERTIES, CLUSTER_TAGS } from "./clusterConfig";
import { createDisplayOnlyEntity } from "./displayEntity";
import { getComponentValue, hasFamily, isReplaceableBlock, validEntity } from "./clusterUtils";

/**
 * CWSBP-inspired storm debris rendered with Decayed's existing decayed:cluster entity.
 * Play Dead debris is transient. Actual death debris deposits its represented flesh block on landing.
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
  playDeadLifetimeMin:38,
  playDeadLifetimeMax:54,
  deathLifetimeTicks:240,
  maxDisplayDebris:180,
  maxLiveEmitters:12
} as const;

const WITHER_BLOCKS=[
  "decayed:storm_flesh_a","decayed:storm_flesh_b","decayed:storm_flesh_c","decayed:storm_flesh_d",
  "decayed:storm_flesh_e","decayed:storm_flesh_f","decayed:storm_flesh_g","decayed:burned_storm_flesh",
  "decayed:bleeding_storm_flesh","decayed:hardened_storm_flesh"
] as const;

const LANDING_OFFSETS:readonly Vector3[]=[
  {x:0,y:0,z:0},{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1},
  {x:1,y:0,z:1},{x:1,y:0,z:-1},{x:-1,y:0,z:1},{x:-1,y:0,z:-1}
];

type PlayDeadEmitter={storm:Entity;remaining:number};
type DeathEmitter={storm?:Entity;dimension:Dimension;location:Vector3;remaining:number;speedScale:number};
type KnownBody={dimension:Dimension;location:Vector3;skin:number;health:number};
type DisplayDebris={entity:Entity;blockType:string;placeOnLand:boolean;position:Vector3;velocity:Vector3;age:number;lifetime:number;rotation:Vector3;spin:Vector3};

const previousSkin=new Map<string,number>();
const knownBodies=new Map<string,KnownBody>();
const playDeadEmitters=new Map<string,PlayDeadEmitter>();
const deathEmitters=new Map<string,DeathEmitter>();
const displayDebris=new Map<string,DisplayDebris>();
let started=false;

const random=(min:number,max:number):number=>min+Math.random()*(max-min);
const randomInt=(min:number,max:number):number=>min+Math.floor(Math.random()*(max-min+1));
const randomBlock=():string=>WITHER_BLOCKS[Math.floor(Math.random()*WITHER_BLOCKS.length)];
const health=(entity:Entity):number=>{try{return entity.getComponent("minecraft:health")?.currentValue??Infinity}catch{return Infinity}};

/** Identifies the composite storm's real body and excludes skin-10 head dragons. */
const isMainStormBodyIdentity=(entity:Entity):boolean=>{
  try{
    if(entity.typeId!=="minecraft:ender_dragon")return false;
    const cached=cache.stormDragonDataById?.get(entity.id),skin=cached?.skinId??getComponentValue(entity,"minecraft:skin_id",-1);
    return skin!==10&&(cached?.isMainStorm===true||hasFamily(entity,"main_wither_storm"));
  }catch{return false}
};

const isKnownBody=(entity:Entity):boolean=>knownBodies.has(entity.id)||isMainStormBodyIdentity(entity);

/** Saves a last-valid body snapshot so death callbacks can still emit after entity invalidation/component teardown. */
const rememberBody=(entity:Entity,healthValue=health(entity)):KnownBody|undefined=>{
  if(!isMainStormBodyIdentity(entity)&&!knownBodies.has(entity.id))return undefined;
  const previous=knownBodies.get(entity.id);
  try{
    const snapshot={
      dimension:entity.dimension,
      location:{...entity.location},
      skin:getComponentValue(entity,"minecraft:skin_id",previous?.skin??-1),
      health:Number.isFinite(healthValue)?healthValue:previous?.health??Infinity
    };
    knownBodies.set(entity.id,snapshot);
    return snapshot;
  }catch{return previous}
};

/** Health is authoritative for death; Play Dead skin must never suppress a genuine <=5 HP death state. */
const isDeathHealthState=(entity:Entity,value=health(entity)):boolean=>isKnownBody(entity)&&Number.isFinite(value)&&value<=STORM_DEATH_SCATTER_CONFIG.deathHealthThreshold;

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

const scatterVelocity=(speedScale:number):Vector3=>{
  const angle=Math.random()*Math.PI*2,speed=random(STORM_DEATH_SCATTER_CONFIG.horizontalSpeedMin,STORM_DEATH_SCATTER_CONFIG.horizontalSpeedMax)*speedScale;
  return{x:Math.cos(angle)*speed,y:random(STORM_DEATH_SCATTER_CONFIG.verticalSpeedMin,STORM_DEATH_SCATTER_CONFIG.verticalSpeedMax),z:Math.sin(angle)*speed};
};

const removeDebris=(state:DisplayDebris):void=>{displayDebris.delete(state.entity.id);try{if(validEntity(state.entity))state.entity.remove()}catch{}};
const solid=(block:Block|undefined):block is Block=>{try{return !!block&&!block.isAir&&!block.isLiquid}catch{return false}};

/** Normal Play Dead visuals disappear on any solid collision. */
const collisionBlock=(entity:Entity,from:Vector3,to:Vector3):Block|undefined=>{
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z,length=Math.hypot(dx,dy,dz);
  if(length>0.001)try{
    const hit=entity.dimension.getBlockFromRay(from,{x:dx/length,y:dy/length,z:dz/length},{maxDistance:length+0.15,includeLiquidBlocks:false,includePassableBlocks:false})?.block;
    if(solid(hit))return hit;
  }catch{}
  try{const block=entity.dimension.getBlock({x:Math.floor(to.x),y:Math.floor(to.y),z:Math.floor(to.z)});return solid(block)?block:undefined}catch{return undefined}
};

/** Detects only downward ground contact for death debris so side walls do not become fake landing surfaces. */
const landingBlock=(entity:Entity,from:Vector3,to:Vector3,velocityY:number):Block|undefined=>{
  if(velocityY>0)return undefined;
  const probeStart={x:to.x,y:Math.max(from.y,to.y)+0.35,z:to.z};
  const probeDistance=Math.max(1.5,Math.abs(from.y-to.y)+1.35);
  try{
    const hit=entity.dimension.getBlockFromRay(probeStart,{x:0,y:-1,z:0},{maxDistance:probeDistance,includeLiquidBlocks:false,includePassableBlocks:false})?.block;
    if(solid(hit)&&to.y<=hit.y+1.15)return hit;
  }catch{}
  try{
    const below=entity.dimension.getBlock({x:Math.floor(to.x),y:Math.floor(to.y-0.05),z:Math.floor(to.z)});
    return solid(below)?below:undefined;
  }catch{return undefined}
};

/** Places the exact rendered death-flesh payload near its landing cell without overwriting solid terrain. */
const placeDeathBlock=(state:DisplayDebris,hit:Block):boolean=>{
  if(!state.placeOnLand)return false;
  const dimension=state.entity.dimension,start=Math.floor(Math.random()*LANDING_OFFSETS.length);
  for(let index=0;index<LANDING_OFFSETS.length;index++){
    const offset=LANDING_OFFSETS[(start+index)%LANDING_OFFSETS.length],location={x:hit.x+offset.x,y:hit.y+1,z:hit.z+offset.z};
    try{
      const target=dimension.getBlock(location);
      if(!isReplaceableBlock(target))continue;
      target.setType(state.blockType);
      return true;
    }catch{}
  }
  return false;
};

/** Spawns one existing decayed:cluster strictly as the visual carrier for a scatter block. */
export const launchStormDeathCluster=(dimension:Dimension,origin:Vector3,speedScale=1,placeOnLand=false):Entity|undefined=>{
  if(displayDebris.size>=STORM_DEATH_SCATTER_CONFIG.maxDisplayDebris)return undefined;
  const blockType=randomBlock();let entity:Entity;
  try{entity=createDisplayOnlyEntity(dimension,scatterLocation(origin),blockType)}catch{return undefined}
  try{entity.addTag("storm_death_scatter");entity.addTag("non_absorb");entity.addTag(CLUSTER_TAGS.displayOnly);entity.setProperty(CLUSTER_PROPERTIES.pullable,false)}catch{}
  const position={...entity.location},lifetime=placeOnLand?STORM_DEATH_SCATTER_CONFIG.deathLifetimeTicks:randomInt(STORM_DEATH_SCATTER_CONFIG.playDeadLifetimeMin,STORM_DEATH_SCATTER_CONFIG.playDeadLifetimeMax);
  displayDebris.set(entity.id,{entity,blockType,placeOnLand,position,velocity:scatterVelocity(speedScale),age:0,lifetime,rotation:{x:random(-35,35),y:random(0,360),z:0},spin:{x:random(-5,5),y:random(-12,12),z:0}});
  return entity;
};

/** Owns display-debris ballistics; only actual-death debris deposits terrain on downward landing. */
const tickDisplayDebris=():void=>{
  for(const state of [...displayDebris.values()]){
    const entity=state.entity;if(!validEntity(entity)){displayDebris.delete(entity.id);continue}
    if(++state.age>=state.lifetime){removeDebris(state);continue}
    state.velocity.x*=STORM_DEATH_SCATTER_CONFIG.horizontalDrag;
    state.velocity.z*=STORM_DEATH_SCATTER_CONFIG.horizontalDrag;
    state.velocity.y-=STORM_DEATH_SCATTER_CONFIG.gravity;
    const next={x:state.position.x+state.velocity.x,y:state.position.y+state.velocity.y,z:state.position.z+state.velocity.z};
    const hit=state.age>2?(state.placeOnLand?landingBlock(entity,state.position,next,state.velocity.y):collisionBlock(entity,state.position,next)):undefined;
    if(hit){if(state.placeOnLand)placeDeathBlock(state,hit);removeDebris(state);continue}
    state.position=next;state.rotation.x+=state.spin.x;state.rotation.y+=state.spin.y;
    try{
      entity.clearVelocity();entity.setProperty(CLUSTER_PROPERTIES.pullable,false);
      if(entity.hasTag(CLUSTER_TAGS.falling))entity.removeTag(CLUSTER_TAGS.falling);
      if(entity.hasTag(CLUSTER_TAGS.beamOwned))entity.removeTag(CLUSTER_TAGS.beamOwned);
      if(entity.hasTag(CLUSTER_TAGS.vortexOwned))entity.removeTag(CLUSTER_TAGS.vortexOwned);
      entity.teleport(next,{keepVelocity:false});entity.setRotation({x:state.rotation.x,y:state.rotation.y});
    }catch{removeDebris(state)}
  }
};

const startPlayDeadEmitter=(storm:Entity):void=>{
  if(!isMainStormBodyIdentity(storm)||getComponentValue(storm,"minecraft:skin_id",-1)!==2||deathEmitters.has(storm.id))return;
  if(playDeadEmitters.size>=STORM_DEATH_SCATTER_CONFIG.maxLiveEmitters&&!playDeadEmitters.has(storm.id))return;
  rememberBody(storm);
  playDeadEmitters.set(storm.id,{storm,remaining:STORM_DEATH_SCATTER_CONFIG.playDeadMaxTicks});
};

/** Starts exactly one death shower and gives death state precedence over Play Dead. */
const startDeathEmitter=(entity:Entity,reason="death"):void=>{
  const remembered=rememberBody(entity),known=remembered??knownBodies.get(entity.id),existing=deathEmitters.get(entity.id);
  let dimension:Dimension|undefined,location:Vector3|undefined,skin=known?.skin??1;
  try{dimension=entity.dimension;location={...entity.location};skin=getComponentValue(entity,"minecraft:skin_id",skin)}catch{}
  dimension??=known?.dimension;location??=known?.location;if(!dimension||!location)return;
  playDeadEmitters.delete(entity.id);
  if(existing){existing.storm=validEntity(entity)?entity:existing.storm;existing.dimension=dimension;existing.location=location;return}
  if(deathEmitters.size>=STORM_DEATH_SCATTER_CONFIG.maxLiveEmitters)return;
  const speedScale=skin===3?STORM_DEATH_SCATTER_CONFIG.devourSpeedScale:1;
  deathEmitters.set(entity.id,{storm:validEntity(entity)?entity:undefined,dimension,location,remaining:STORM_DEATH_SCATTER_CONFIG.deathBurstTicks,speedScale});
  console.warn(`[StormDeathScatter] death emitter ${entity.id.slice(0,8)} reason=${reason} hp=${health(entity)}`);
  for(let index=0;index<STORM_DEATH_SCATTER_CONFIG.deathInitialBurst;index++)launchStormDeathCluster(dimension,location,speedScale,true);
};

/** Polls current main bodies directly from the shared cache and keeps last-valid death snapshots current. */
const discoverStormTransitions=():void=>{
  const seen=new Set<string>();
  for(const storm of cache.mainStormDragons??[]){
    if(!validEntity(storm)||!isMainStormBodyIdentity(storm))continue;
    seen.add(storm.id);
    const skin=getComponentValue(storm,"minecraft:skin_id",-1),before=previousSkin.get(storm.id),currentHealth=health(storm);
    rememberBody(storm,currentHealth);
    if(currentHealth<=STORM_DEATH_SCATTER_CONFIG.deathHealthThreshold)startDeathEmitter(storm,"health_poll");
    else if(skin===2&&(before!==2||!playDeadEmitters.has(storm.id)))startPlayDeadEmitter(storm);
    previousSkin.set(storm.id,skin);
    if(skin!==2)playDeadEmitters.delete(storm.id);
  }
  for(const id of [...previousSkin.keys()])if(!seen.has(id))previousSkin.delete(id);
};

const tickPlayDeadEmitters=():void=>{
  for(const [id,state] of [...playDeadEmitters]){
    const storm=state.storm;
    if(deathEmitters.has(id)||!validEntity(storm)||getComponentValue(storm,"minecraft:skin_id",-1)!==2||state.remaining--<=0){playDeadEmitters.delete(id);continue}
    const currentHealth=health(storm);rememberBody(storm,currentHealth);
    if(currentHealth<=STORM_DEATH_SCATTER_CONFIG.deathHealthThreshold){startDeathEmitter(storm,"play_dead_health");continue}
    const distance=groundDistance(storm);if(distance!==undefined&&distance<STORM_DEATH_SCATTER_CONFIG.playDeadMinGroundDistance){playDeadEmitters.delete(id);continue}
    if(Math.random()>=STORM_DEATH_SCATTER_CONFIG.playDeadChance)continue;
    for(let root=0;root<STORM_DEATH_SCATTER_CONFIG.playDeadBurst;root++)launchStormDeathCluster(storm.dimension,storm.location,1,false);
  }
};

const tickDeathEmitters=():void=>{
  for(const [id,state] of [...deathEmitters]){
    if(state.remaining--<=0){deathEmitters.delete(id);knownBodies.delete(id);continue}
    if(state.storm&&validEntity(state.storm))try{state.dimension=state.storm.dimension;state.location={...state.storm.location};rememberBody(state.storm)}catch{}
    for(let root=0;root<STORM_DEATH_SCATTER_CONFIG.deathRootsPerTick;root++)launchStormDeathCluster(state.dimension,state.location,state.speedScale,true);
  }
};

const tickScatter=():void=>{discoverStormTransitions();tickPlayDeadEmitters();tickDeathEmitters();tickDisplayDebris()};

/** Source-only startup; no generated-main/runtime ordering or cross-bundle guard is required. */
export const startStormDeathScatterSystem=():void=>{
  if(started)return;started=true;
  try{world.afterEvents.entityHealthChanged.subscribe(({entity,newValue})=>{
    if(!isKnownBody(entity))return;
    rememberBody(entity,newValue);
    if(isDeathHealthState(entity,newValue))startDeathEmitter(entity,"health_changed");
  })}catch{}
  try{world.afterEvents.entityHurt.subscribe(({hurtEntity})=>{
    if(!isKnownBody(hurtEntity))return;
    const currentHealth=health(hurtEntity);rememberBody(hurtEntity,currentHealth);
    if(isDeathHealthState(hurtEntity,currentHealth))startDeathEmitter(hurtEntity,"entity_hurt");
  })}catch{}
  world.afterEvents.entityDie.subscribe(({deadEntity})=>{if(isKnownBody(deadEntity))startDeathEmitter(deadEntity,"entity_die")});
  try{world.afterEvents.dataDrivenEntityTrigger.subscribe(({entity,eventId})=>{
    if(!isKnownBody(entity))return;
    const id=eventId.toLowerCase();
    if(id.includes("play_dead"))system.run(()=>{if(validEntity(entity)&&health(entity)>STORM_DEATH_SCATTER_CONFIG.deathHealthThreshold)startPlayDeadEmitter(entity)});
    if(id==="death"||id.endsWith(":death"))startDeathEmitter(entity,"data_driven_death");
  })}catch{}
  system.runInterval(tickScatter,STORM_DEATH_SCATTER_CONFIG.tickInterval);
};

export const getStormDeathScatterState=()=>({playDeadEmitters:playDeadEmitters.size,deathEmitters:deathEmitters.size,displayDebris:displayDebris.size,knownBodies:knownBodies.size});

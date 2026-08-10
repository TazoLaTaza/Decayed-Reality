import { BlockTypes, EquipmentSlot, ItemStack, system, world } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache";
import { getComponentValue, hasFamily, isReplaceableBlock, validEntity } from "./clusterUtils";

/** CWSBP-style native-physics debris. This system never enrolls debris into decayed:cluster mechanics. */
export const STORM_DEATH_SCATTER_CONFIG={
  entityType:"decayed:falling_block",
  tickInterval:1,
  playDeadChance:0.30,
  playDeadBurst:5,
  playDeadInitialBurst:5,
  playDeadMinGroundDistance:8,
  lowHealthThreshold:500,
  lowHealthChance:0.25,
  lowHealthBurst:3,
  lowHealthInitialBurst:5,
  deathBurstTicks:140,
  deathChance:0.40,
  deathBurst:5,
  deathInitialBurst:20,
  deathBigChance:0.40,
  devourChance:0.15,
  devourBurst:2,
  devourInitialBurst:4,
  devourBigChance:0.20,
  spawnSpread:2.5,
  smallHorizontalImpulse:8,
  bigHorizontalImpulse:6.5,
  verticalImpulseMin:1,
  verticalImpulseMax:2,
  maxLiveFallingBlocks:320,
  bigLandingExtraMin:2,
  bigLandingExtraMax:4
} as const;

/** Script-editable developer switches. Devour emission can also be toggled with `scriptevent decayed:storm_falling_blocks devour on|off|toggle`. */
export const STORM_FALLING_BLOCK_DEV={devourEnabled:true,log:false};

const BLOCK_PROPERTY="decayed:storm_falling_block_type";
const CONFIGURED_TAG="storm_falling_configured";
const LANDED_TAG="storm_falling_landed";
const DEV_EVENT="decayed:storm_falling_blocks";
const LAND_EVENT="decayed:storm_falling_block_land";
const LANDING_OFFSETS:readonly Vector3[]=[
  {x:0,y:0,z:0},{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1},
  {x:1,y:0,z:1},{x:1,y:0,z:-1},{x:-1,y:0,z:1},{x:-1,y:0,z:-1},
  {x:2,y:0,z:0},{x:-2,y:0,z:0},{x:0,y:0,z:2},{x:0,y:0,z:-2}
];

type KnownBody={dimension:Dimension;location:Vector3;skin:number;health:number;playDead:boolean;devour:boolean};
type DeathEmitter={storm?:Entity;dimension:Dimension;location:Vector3;remaining:number};

const knownBodies=new Map<string,KnownBody>();
const deathEmitters=new Map<string,DeathEmitter>();
const liveFallingBlocks=new Map<string,Entity>();
let payloadPool:string[]|undefined,started=false,lastPruneTick=0;

const random=(min:number,max:number):number=>min+Math.random()*(max-min);
const randomInt=(min:number,max:number):number=>min+Math.floor(Math.random()*(max-min+1));
const health=(entity:Entity):number=>{try{return entity.getComponent("minecraft:health")?.currentValue??Infinity}catch{return Infinity}};
const stringProperty=(entity:Entity,id:string):string=>{try{return String(entity.getProperty(id)??"").toLowerCase()}catch{return""}};
const isSolid=(block:Block|undefined):boolean=>{try{return !!block&&!block.isAir&&!block.isLiquid}catch{return false}};

/** Finds only the real main body, excluding skin-10 head dragons. */
const isMainStormBodyIdentity=(entity:Entity):boolean=>{
  try{
    if(entity.typeId!=="minecraft:ender_dragon")return false;
    const cached=cache.stormDragonDataById?.get(entity.id),skin=cached?.skinId??getComponentValue(entity,"minecraft:skin_id",-1);
    return skin!==10&&(cached?.isMainStorm===true||hasFamily(entity,"main_wither_storm"));
  }catch{return false}
};

const isKnownBody=(entity:Entity):boolean=>knownBodies.has(entity.id)||isMainStormBodyIdentity(entity);
const isPlayDead=(entity:Entity,skin=getComponentValue(entity,"minecraft:skin_id",-1)):boolean=>stringProperty(entity,"decayed:storm_cycles")==="play_dead"||skin===2;
const isDevour=(entity:Entity,skin=getComponentValue(entity,"minecraft:skin_id",-1)):boolean=>stringProperty(entity,"decayed:storm_cycles")==="devour"||stringProperty(entity,"decayed:storm_phases")==="phase_devour"||skin===3;

/** Uses the blocks actually registered by Decayed Reality, so future withered/storm-flesh blocks join automatically. */
export const refreshStormFallingBlockPayloads=():readonly string[]=>{
  const found:string[]=[];
  try{
    for(const blockType of BlockTypes.getAll()){
      const id=blockType.id;
      if(!id.startsWith("decayed:")||(!id.includes("withered")&&!id.includes("storm_flesh")))continue;
      try{new ItemStack(id);found.push(id)}catch{}
    }
  }catch{}
  payloadPool=found.length?found:["decayed:storm_flesh_a"];
  return payloadPool;
};

const payloads=():string[]=>payloadPool??[...refreshStormFallingBlockPayloads()];
const randomPayload=():string=>{const blocks=payloads();return blocks[Math.floor(Math.random()*blocks.length)]??"decayed:storm_flesh_a"};

const rememberBody=(entity:Entity,currentHealth=health(entity)):KnownBody|undefined=>{
  if(!isMainStormBodyIdentity(entity)&&!knownBodies.has(entity.id))return undefined;
  const previous=knownBodies.get(entity.id);
  try{
    const skin=getComponentValue(entity,"minecraft:skin_id",previous?.skin??-1),snapshot:KnownBody={
      dimension:entity.dimension,location:{...entity.location},skin,
      health:Number.isFinite(currentHealth)?currentHealth:previous?.health??Infinity,
      playDead:isPlayDead(entity,skin),devour:isDevour(entity,skin)
    };
    knownBodies.set(entity.id,snapshot);return snapshot;
  }catch{return previous}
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
  y:origin.y+random(-1,1.5),
  z:origin.z+random(-STORM_DEATH_SCATTER_CONFIG.spawnSpread,STORM_DEATH_SCATTER_CONFIG.spawnSpread)
});

const pruneFallingBlocks=():void=>{
  if(system.currentTick-lastPruneTick<20)return;lastPruneTick=system.currentTick;
  for(const [id,entity] of liveFallingBlocks)if(!validEntity(entity))liveFallingBlocks.delete(id);
};

/** Mirrors CWSBP's entitySpawn setup: choose corrupted payload, equip it, then apply one native impulse. */
const configureFallingBlock=(entity:Entity):void=>{
  if(!validEntity(entity)||entity.typeId!==STORM_DEATH_SCATTER_CONFIG.entityType)return;
  try{if(entity.hasTag(CONFIGURED_TAG))return;entity.addTag(CONFIGURED_TAG)}catch{return}
  const blockType=randomPayload(),mark=getComponentValue(entity,"minecraft:mark_variant",0),horizontal=mark===5?STORM_DEATH_SCATTER_CONFIG.bigHorizontalImpulse:STORM_DEATH_SCATTER_CONFIG.smallHorizontalImpulse;
  try{entity.setDynamicProperty(BLOCK_PROPERTY,blockType)}catch{}
  try{entity.getComponent("minecraft:equippable")?.setEquipment(EquipmentSlot.Mainhand,new ItemStack(blockType))}catch{try{entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${blockType}`)}catch{}}
  try{entity.applyImpulse({x:random(-horizontal,horizontal),y:random(STORM_DEATH_SCATTER_CONFIG.verticalImpulseMin,STORM_DEATH_SCATTER_CONFIG.verticalImpulseMax),z:random(-horizontal,horizontal)})}catch{}
  liveFallingBlocks.set(entity.id,entity);
  if(STORM_FALLING_BLOCK_DEV.log)console.warn(`[StormFallingBlock] ${mark===5?"big":"small"} ${blockType}`);
};

/** Spawns the CWS-style native falling entity. The entity's BP owns gravity, collision, ground detection and timeout. */
export const spawnStormFallingBlock=(dimension:Dimension,origin:Vector3,big=false):Entity|undefined=>{
  pruneFallingBlocks();if(liveFallingBlocks.size>=STORM_DEATH_SCATTER_CONFIG.maxLiveFallingBlocks)return undefined;
  let entity:Entity;
  try{entity=dimension.spawnEntity(STORM_DEATH_SCATTER_CONFIG.entityType,scatterLocation(origin),{spawnEvent:big?"big_cluster":"minecraft:entity_spawned"})}catch{return undefined}
  system.run(()=>configureFallingBlock(entity));
  return entity;
};

/** Compatibility export retained for callers of the old scatter API. */
export const launchStormDeathCluster=(dimension:Dimension,origin:Vector3):Entity|undefined=>spawnStormFallingBlock(dimension,origin,false);

const spawnBurst=(dimension:Dimension,origin:Vector3,count:number,bigChance=0):number=>{
  let spawned=0;
  for(let index=0;index<count;index++)if(spawnStormFallingBlock(dimension,origin,Math.random()<bigChance))spawned++;
  return spawned;
};

const findLandingTarget=(dimension:Dimension,location:Vector3,blockType:string,offsetStart=0):Block|undefined=>{
  const baseY=Math.floor(location.y+0.05);
  for(let index=0;index<LANDING_OFFSETS.length;index++){
    const offset=LANDING_OFFSETS[(offsetStart+index)%LANDING_OFFSETS.length];
    for(const y of[baseY,baseY+1])try{
      const target=dimension.getBlock({x:Math.floor(location.x)+offset.x,y,z:Math.floor(location.z)+offset.z});
      if(!isReplaceableBlock(target)||!isSolid(target?.below()))continue;
      target.setType(blockType);return target;
    }catch{}
  }
  return undefined;
};

/** Recreates CWSBP's revert_tainted_blocks behavior using the exact stored Decayed payload. */
const landFallingBlock=(entity:Entity):void=>{
  if(!validEntity(entity)||entity.typeId!==STORM_DEATH_SCATTER_CONFIG.entityType)return;
  try{if(entity.hasTag(LANDED_TAG))return;entity.addTag(LANDED_TAG)}catch{return}
  const blockType=String(entity.getDynamicProperty(BLOCK_PROPERTY)??"");
  if(blockType){
    findLandingTarget(entity.dimension,entity.location,blockType,Math.floor(Math.random()*LANDING_OFFSETS.length));
    if(getComponentValue(entity,"minecraft:mark_variant",0)===5){
      const extras=randomInt(STORM_DEATH_SCATTER_CONFIG.bigLandingExtraMin,STORM_DEATH_SCATTER_CONFIG.bigLandingExtraMax);
      for(let index=0;index<extras;index++)findLandingTarget(entity.dimension,entity.location,randomPayload(),Math.floor(Math.random()*LANDING_OFFSETS.length));
    }
  }
  liveFallingBlocks.delete(entity.id);
  try{entity.remove()}catch{}
};

const startDeathEmitter=(entity:Entity,reason="death"):void=>{
  const id=entity.id,remembered=rememberBody(entity),known=remembered??knownBodies.get(id),existing=deathEmitters.get(id);
  let dimension:Dimension|undefined,location:Vector3|undefined;
  try{dimension=entity.dimension;location={...entity.location}}catch{}
  dimension??=known?.dimension;location??=known?.location;if(!dimension||!location)return;
  if(existing){existing.storm=validEntity(entity)?entity:existing.storm;existing.dimension=dimension;existing.location=location;return}
  deathEmitters.set(id,{storm:validEntity(entity)?entity:undefined,dimension,location,remaining:STORM_DEATH_SCATTER_CONFIG.deathBurstTicks});
  spawnBurst(dimension,location,STORM_DEATH_SCATTER_CONFIG.deathInitialBurst,STORM_DEATH_SCATTER_CONFIG.deathBigChance);
  if(STORM_FALLING_BLOCK_DEV.log)console.warn(`[StormFallingBlock] death emitter ${id.slice(0,8)} reason=${reason}`);
};

/** Live-state emission: Play Dead, <500 HP, and optional Devour are independent CWS-style entry points. */
const tickLiveStorms=():void=>{
  const seen=new Set<string>();
  for(const storm of cache.mainStormDragons??[]){
    if(!validEntity(storm)||!isMainStormBodyIdentity(storm))continue;
    seen.add(storm.id);
    const before=knownBodies.get(storm.id),currentHealth=health(storm),skin=getComponentValue(storm,"minecraft:skin_id",-1),playDead=isPlayDead(storm,skin),devour=isDevour(storm,skin);
    rememberBody(storm,currentHealth);
    if(currentHealth<=0){startDeathEmitter(storm,"health_zero");continue}
    if(deathEmitters.has(storm.id))continue;

    if(playDead){
      if(before?.playDead!==true)spawnBurst(storm.dimension,storm.location,STORM_DEATH_SCATTER_CONFIG.playDeadInitialBurst,0);
      const distance=groundDistance(storm);
      if((distance===undefined||distance>=STORM_DEATH_SCATTER_CONFIG.playDeadMinGroundDistance)&&Math.random()<STORM_DEATH_SCATTER_CONFIG.playDeadChance)
        spawnBurst(storm.dimension,storm.location,STORM_DEATH_SCATTER_CONFIG.playDeadBurst,0);
      continue;
    }

    if(Number.isFinite(currentHealth)&&currentHealth<STORM_DEATH_SCATTER_CONFIG.lowHealthThreshold){
      if(!before||before.health>=STORM_DEATH_SCATTER_CONFIG.lowHealthThreshold)spawnBurst(storm.dimension,storm.location,STORM_DEATH_SCATTER_CONFIG.lowHealthInitialBurst,STORM_DEATH_SCATTER_CONFIG.deathBigChance*0.5);
      if(Math.random()<STORM_DEATH_SCATTER_CONFIG.lowHealthChance)spawnBurst(storm.dimension,storm.location,STORM_DEATH_SCATTER_CONFIG.lowHealthBurst,STORM_DEATH_SCATTER_CONFIG.deathBigChance*0.5);
      continue;
    }

    if(STORM_FALLING_BLOCK_DEV.devourEnabled&&devour){
      if(before?.devour!==true)spawnBurst(storm.dimension,storm.location,STORM_DEATH_SCATTER_CONFIG.devourInitialBurst,STORM_DEATH_SCATTER_CONFIG.devourBigChance);
      if(Math.random()<STORM_DEATH_SCATTER_CONFIG.devourChance)spawnBurst(storm.dimension,storm.location,STORM_DEATH_SCATTER_CONFIG.devourBurst,STORM_DEATH_SCATTER_CONFIG.devourBigChance);
    }
  }
  for(const id of [...knownBodies.keys()])if(!seen.has(id)&&!deathEmitters.has(id))knownBodies.delete(id);
};

const tickDeathEmitters=():void=>{
  for(const [id,state] of [...deathEmitters]){
    if(state.remaining--<=0){deathEmitters.delete(id);knownBodies.delete(id);continue}
    if(state.storm&&validEntity(state.storm))try{state.dimension=state.storm.dimension;state.location={...state.storm.location};rememberBody(state.storm)}catch{}
    if(Math.random()<STORM_DEATH_SCATTER_CONFIG.deathChance)spawnBurst(state.dimension,state.location,STORM_DEATH_SCATTER_CONFIG.deathBurst,STORM_DEATH_SCATTER_CONFIG.deathBigChance);
  }
};

export const setStormFallingDevourEnabled=(enabled:boolean):boolean=>(STORM_FALLING_BLOCK_DEV.devourEnabled=enabled);

const handleDeveloperEvent=(message:string):void=>{
  const value=message.trim().toLowerCase().replace(/\s+/g," ");
  if(value==="devour on")setStormFallingDevourEnabled(true);
  else if(value==="devour off")setStormFallingDevourEnabled(false);
  else if(value==="devour toggle")setStormFallingDevourEnabled(!STORM_FALLING_BLOCK_DEV.devourEnabled);
  else if(value==="payload refresh")refreshStormFallingBlockPayloads();
  if(STORM_FALLING_BLOCK_DEV.log)console.warn(`[StormFallingBlock] devour=${STORM_FALLING_BLOCK_DEV.devourEnabled} payloads=${payloads().length}`);
};

export const startStormDeathScatterSystem=():void=>{
  if(started)return;started=true;refreshStormFallingBlockPayloads();
  world.afterEvents.entitySpawn.subscribe(({entity})=>{if(entity.typeId===STORM_DEATH_SCATTER_CONFIG.entityType)configureFallingBlock(entity)});
  try{world.afterEvents.entityHealthChanged.subscribe(({entity,newValue})=>{if(isKnownBody(entity)){rememberBody(entity,newValue);if(newValue<=0)startDeathEmitter(entity,"health_changed")}})}catch{}
  try{world.afterEvents.entityHurt.subscribe(({hurtEntity})=>{if(isKnownBody(hurtEntity)){const currentHealth=health(hurtEntity);rememberBody(hurtEntity,currentHealth);if(currentHealth<=0)startDeathEmitter(hurtEntity,"entity_hurt")}})}catch{}
  world.afterEvents.entityDie.subscribe(({deadEntity})=>{if(isKnownBody(deadEntity))startDeathEmitter(deadEntity,"entity_die")});
  try{world.afterEvents.dataDrivenEntityTrigger.subscribe(({entity,eventId})=>{if(isKnownBody(entity)&&(/(^|:)death$/).test(String(eventId).toLowerCase()))startDeathEmitter(entity,"data_driven_death")})}catch{}
  system.afterEvents.scriptEventReceive.subscribe(({id,message,sourceEntity})=>{
    if(id===LAND_EVENT&&sourceEntity?.typeId===STORM_DEATH_SCATTER_CONFIG.entityType){landFallingBlock(sourceEntity);return}
    if(id===DEV_EVENT)handleDeveloperEvent(message);
  });
  system.runInterval(()=>{pruneFallingBlocks();tickLiveStorms();tickDeathEmitters()},STORM_DEATH_SCATTER_CONFIG.tickInterval);
};

export const getStormDeathScatterState=()=>({
  deathEmitters:deathEmitters.size,fallingBlocks:liveFallingBlocks.size,payloadBlocks:payloads().length,
  devourEnabled:STORM_FALLING_BLOCK_DEV.devourEnabled,lowHealthThreshold:STORM_DEATH_SCATTER_CONFIG.lowHealthThreshold
});

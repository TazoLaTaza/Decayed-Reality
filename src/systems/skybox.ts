import { Player, system, world } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getSkyboxEnabled, getStormFogEnabled, getSkyboxRenderDistance } from "../customComponents/guidebook.js";

const UPDATE_INTERVAL=2;
const FOG_MAX_DISTANCE=330;
const LATE_FOG_DISTANCE=256;
const SKY_AMBIENT_DISTANCE=300;
const ALPHA_STEP=0.02; // CWSBP uses ~0.01/tick; this system updates every 2 ticks.
const DARK_SKY_ALPHA_THRESHOLD=0.251;
const AMBIENT_LIFETIME=3;

const FOG_LAYER="decayed_stormfog";
const LEGACY_AWARENESS_LAYER="decayed_storm_awareness";
const SKYBOX_ENTITY="decayed:skybox";
const SKYBOX_OWNER_DP="playerId";
const PLAYER_DOME_STATE="decayed:storm_skybox";
const DARK_SKY_ENTITY="misc:dark_sky";
const DARK_SKY_EVENT="dark_sky_ambient";
const SKY_AMBIENT_ENTITY="misc:sky_ambient";
const DEBUG=false;

export const STORM_FOG={
  phase4:"decayed:phase4fog",
  phase525:"decayed:phase5.25fog",
  phase55:"decayed:phase5.5fog"
} as const;

type SkyboxMode="phase5.25"|"phase5.5";
type StormRef={location:Vector3;variant:number;skin:number;commanded:boolean;procedural:boolean};

const fogState=new Map<string,string>();
const skyboxModeState=new Map<string,SkyboxMode|"none">();
const warnedFogIds=new Set<string>();
let lastLegacyCleanup=-1;

const valid=(entity:Entity|Player|undefined|null):entity is Entity|Player=>{try{return !!entity?.isValid}catch{return false}};
const copy=(v:Vector3):Vector3=>({x:v.x,y:v.y,z:v.z});
const clamp=(v:number,min:number,max:number):number=>v<min?min:v>max?max:v;
const approach=(value:number,target:number,step:number):number=>value<target?Math.min(target,value+step):value>target?Math.max(target,value-step):value;
const distSq=(a:Vector3,b:Vector3):number=>{const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;return x*x+y*y+z*z};
const distance=(a:Vector3,b:Vector3):number=>Math.sqrt(distSq(a,b));
const componentValue=(entity:Entity,id:string,fallback=0):number=>{try{const v=(entity.getComponent(id as never) as {value?:number}|undefined)?.value;return typeof v==="number"?v:fallback}catch{return fallback}};
const propertyNumber=(entity:Entity,id:string,fallback:number):number=>{try{const v=entity.getProperty(id as never);return typeof v==="number"&&Number.isFinite(v)?v:fallback}catch{return fallback}};
const hasFamily=(entity:Entity,family:string):boolean=>{try{return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch{return false}};
const hasTag=(entity:Entity,tag:string):boolean=>{try{return entity.hasTag(tag)}catch{return false}};

/** Only the real Storm body may drive skybox/fog state. */
const isMainStormBody=(entity:Entity):boolean=>{
  if(!valid(entity))return false;
  try{
    if(entity.typeId!=="minecraft:ender_dragon"||!hasFamily(entity,"main_wither_storm"))return false;
    if(hasTag(entity,"s_l")||hasTag(entity,"s_r"))return false;
    const skin=componentValue(entity,"minecraft:skin_id",0),variant=componentValue(entity,"minecraft:variant",0);
    if(skin===10)return false;
    return variant>0&&(skin===1||skin===2||skin===3);
  }catch{return false}
};

const isProceduralEntity=(entity:Entity,variant:number):boolean=>{
  if(variant!==12&&variant<22)return false;
  try{if(entity.hasComponent("minecraft:is_stunned" as never))return true}catch{}
  try{if(entity.hasTag("procedural_evolve")||entity.hasTag("procedural")||entity.hasTag("infinite_growth"))return true}catch{}
  return false;
};

/** Copies all volatile entity data now; no later code retains the Storm entity handle. */
const snapshot=(entity:Entity,commanded:boolean):StormRef|undefined=>{
  if(!valid(entity))return undefined;
  try{
    const location=copy(entity.location);
    const variant=componentValue(entity,commanded?"minecraft:mark_variant":"minecraft:variant",0);
    const skin=componentValue(entity,"minecraft:skin_id",0);
    return{location,variant,skin,commanded,procedural:!commanded&&isProceduralEntity(entity,variant)};
  }catch{return undefined}
};

const nearestSnapshot=(player:Player,entities:Entity[],filter?:(entity:Entity)=>boolean):StormRef|undefined=>{
  let playerLocation:Vector3,dimensionId:string;
  try{playerLocation=copy(player.location);dimensionId=player.dimension.id}catch{return undefined}
  let best:StormRef|undefined,bestDistance=Infinity;
  for(const entity of entities){
    if(!valid(entity))continue;
    try{
      if(entity.dimension.id!==dimensionId||filter&&!filter(entity))continue;
      const ref=snapshot(entity,entity.typeId==="decayed:commanded_wither");
      if(!ref)continue;
      const d=distSq(playerLocation,ref.location);
      if(d<bestDistance){bestDistance=d;best=ref}
    }catch{}
  }
  return best;
};

const getStormForPlayer=(player:Player):StormRef|undefined=>{
  const body=nearestSnapshot(player,cache.dragons??[],isMainStormBody);
  return body??nearestSnapshot(player,cache.commandedWithers??[]);
};

/** Decayed 5.0-5.5 (variants 7-12) intentionally use CWSBP's phase5.25 sky. */
export const resolveSkyboxMode=(storm:StormRef):SkyboxMode|undefined=>{
  if(storm.commanded)return undefined;
  if(storm.procedural||storm.skin===2||storm.skin===3||storm.variant>=13)return "phase5.5";
  return storm.variant>=7&&storm.variant<=12?"phase5.25":undefined;
};

export const resolveFogId=(storm:StormRef,stormDistance:number):string|undefined=>{
  if(stormDistance>FOG_MAX_DISTANCE)return undefined;
  if(storm.commanded)return STORM_FOG.phase4;
  if(storm.procedural||storm.skin===2||storm.skin===3||storm.variant>=13)return stormDistance<LATE_FOG_DISTANCE?STORM_FOG.phase55:STORM_FOG.phase525;
  return storm.variant>=7&&storm.variant<=12?STORM_FOG.phase525:STORM_FOG.phase4;
};

/** CWSBP getDistance(): normalized distance raised to the eighth power. */
const distanceAlpha=(stormDistance:number):number=>clamp(Math.pow(clamp(stormDistance/FOG_MAX_DISTANCE,0,1),8),0,0.75);

/** CWSBP's progression floor, adapted to Decayed phases instead of consumed_objects. */
const targetAlpha=(mode:SkyboxMode,stormDistance:number):number=>{
  const phaseFloor=mode==="phase5.25"?0.25:0;
  return clamp(Math.max(phaseFloor,distanceAlpha(stormDistance)),0,0.75);
};

const ownedSkyboxes=(player:Player):Entity[]=>{
  try{return player.dimension.getEntities({type:SKYBOX_ENTITY}).filter(entity=>{try{return valid(entity)&&entity.getDynamicProperty(SKYBOX_OWNER_DP)===player.id}catch{return false}})}catch{return[]}
};

const removeEntity=(entity:Entity|undefined):void=>{
  if(!valid(entity))return;
  try{entity.remove()}catch{try{entity.triggerEvent("despawn")}catch{}}
};

const setEntityProperty=(entity:Entity,id:string,value:number):void=>{
  if(!valid(entity))return;
  try{if(entity.getProperty(id as never)!==value)entity.setProperty(id as never,value as never)}catch{}
};

/** Reconciles the render-controller variant after spawn or a phase transition. */
const setSkyboxMode=(entity:Entity,mode:SkyboxMode,force=false):void=>{
  if(!valid(entity))return;
  const expected=mode==="phase5.5"?1:0;
  const current=componentValue(entity,"minecraft:variant",-999);
  if(!force&&current===expected)return;
  try{entity.triggerEvent(mode)}catch{}
};

type SkyboxSync={entity?:Entity;alpha:number};

const syncSkybox=(player:Player,mode:SkyboxMode|undefined,stormDistance:number,enabled:boolean):SkyboxSync=>{
  const skyboxes=ownedSkyboxes(player);
  if(!mode||!enabled){
    for(const skybox of skyboxes)removeEntity(skybox);
    skyboxModeState.set(player.id,"none");
    return{alpha:mode?targetAlpha(mode,stormDistance):0.75};
  }

  let skybox=skyboxes[0];
  for(const duplicate of skyboxes.slice(1))removeEntity(duplicate);

  let playerLocation:Vector3;
  try{playerLocation=copy(player.location)}catch{return{alpha:targetAlpha(mode,stormDistance)}}

  if(!valid(skybox)){
    try{
      // Important: apply the phase event at spawn, just like CWSBP, so the first rendered frame has the right texture.
      skybox=player.dimension.spawnEntity(SKYBOX_ENTITY,{x:playerLocation.x,y:playerLocation.y+1,z:playerLocation.z},{spawnEvent:mode});
      skybox.setDynamicProperty(SKYBOX_OWNER_DP,player.id);
      setSkyboxMode(skybox,mode,true);
      setEntityProperty(skybox,"decayed:alpha",0.75);
    }catch(error){
      if(DEBUG)console.warn(`[Decayed Skybox] spawn failed for ${player.name}: ${String(error)}`);
      return{alpha:targetAlpha(mode,stormDistance)};
    }
  }

  if(!valid(skybox))return{alpha:targetAlpha(mode,stormDistance)};
  setSkyboxMode(skybox,mode);
  setEntityProperty(skybox,"decayed:render_distance",getSkyboxRenderDistance(player));

  const wanted=targetAlpha(mode,stormDistance),current=propertyNumber(skybox,"decayed:alpha",0.75),next=approach(current,wanted,ALPHA_STEP);
  setEntityProperty(skybox,"decayed:alpha",next);

  try{skybox.teleport({x:playerLocation.x,y:playerLocation.y+1,z:playerLocation.z},{keepVelocity:false})}catch{}

  if(skyboxModeState.get(player.id)!==mode){
    skyboxModeState.set(player.id,mode);
    if(DEBUG)console.info(`[Decayed Skybox] ${player.name} -> ${mode}, alpha=${next.toFixed(3)}`);
  }
  return{entity:skybox,alpha:next};
};

/**
 * CWSBP uses misc:dark_sky_ambient. Decayed's equivalent is misc:dark_sky
 * spawned with the dark_sky_ambient event. Far-edge ambience uses misc:sky_ambient.
 */
const pulseAmbientSky=(player:Player,mode:SkyboxMode|undefined,alpha:number,stormDistance:number,skyboxEnabled:boolean):void=>{
  if(!mode||stormDistance>FOG_MAX_DISTANCE)return;
  if(skyboxEnabled&&alpha>DARK_SKY_ALPHA_THRESHOLD)return;

  let location:Vector3,dimension:Dimension;
  try{location=copy(player.location);dimension=player.dimension}catch{return}
  const pos={x:location.x,y:location.y+10,z:location.z};
  let ambient:Entity|undefined;
  try{
    ambient=stormDistance>SKY_AMBIENT_DISTANCE
      ?dimension.spawnEntity(SKY_AMBIENT_ENTITY,pos)
      :dimension.spawnEntity(DARK_SKY_ENTITY,pos,{spawnEvent:DARK_SKY_EVENT});
  }catch{return}

  system.runTimeout(()=>{
    if(!valid(ambient))return;
    try{ambient.remove()}catch{try{ambient.triggerEvent("despawn")}catch{}}
  },AMBIENT_LIFETIME);
};

const applyFog=(player:Player,fogId:string|undefined):void=>{
  const desired=fogId??"";
  if(fogState.get(player.id)===desired)return;
  try{player.runCommand(`fog @s remove ${FOG_LAYER}`)}catch{}
  if(!fogId){fogState.set(player.id,"");return}
  try{
    player.runCommand(`fog @s push ${fogId} ${FOG_LAYER}`);
    fogState.set(player.id,fogId);
    if(DEBUG)console.info(`[Decayed Fog] ${player.name} -> ${fogId}`);
  }catch(error){
    fogState.delete(player.id);
    if(!warnedFogIds.has(fogId)){warnedFogIds.add(fogId);console.warn(`[Decayed Skybox] Fog '${fogId}' could not be applied.`,error)}
  }
};

const clearLegacyFog=():void=>{
  if(system.currentTick-lastLegacyCleanup<20)return;
  lastLegacyCleanup=system.currentTick;
  for(const player of cache.players??[]){if(!player?.isValid)continue;try{player.runCommand(`fog @s remove ${LEGACY_AWARENESS_LAYER}`)}catch{}}
};

/** Legacy player dome is explicitly disabled; RP patch also prevents its render controller from drawing at state 0. */
const clearPlayerDome=(player:Player):void=>{try{if(player.getProperty(PLAYER_DOME_STATE as never)!==0)player.setProperty(PLAYER_DOME_STATE as never,0 as never)}catch{}};

const updatePlayer=(player:Player):void=>{
  if(!valid(player))return;
  clearPlayerDome(player);

  const storm=getStormForPlayer(player);
  if(!storm){syncSkybox(player,undefined,Infinity,getSkyboxEnabled(player));applyFog(player,undefined);return}

  let playerLocation:Vector3;
  try{playerLocation=copy(player.location)}catch{return}
  const stormDistance=distance(playerLocation,storm.location),mode=resolveSkyboxMode(storm),skyboxEnabled=getSkyboxEnabled(player);
  const synced=syncSkybox(player,mode,stormDistance,skyboxEnabled);
  pulseAmbientSky(player,mode,synced.alpha,stormDistance,skyboxEnabled);
  applyFog(player,getStormFogEnabled(player)?resolveFogId(storm,stormDistance):undefined);
};

const cleanupOwnedSkyboxes=(dimension:Dimension,playerId:string):void=>{
  try{for(const entity of dimension.getEntities({type:SKYBOX_ENTITY}))try{if(entity.getDynamicProperty(SKYBOX_OWNER_DP)===playerId)removeEntity(entity)}catch{}}catch{}
};

world.afterEvents.playerDimensionChange.subscribe(({player,fromDimension})=>{
  try{cleanupOwnedSkyboxes(fromDimension,player.id)}catch{}
  fogState.delete(player.id);skyboxModeState.delete(player.id);
});

world.afterEvents.entityDie.subscribe(({deadEntity})=>{
  if(!(deadEntity instanceof Player))return;
  try{cleanupOwnedSkyboxes(deadEntity.dimension,deadEntity.id)}catch{}
  fogState.delete(deadEntity.id);skyboxModeState.delete(deadEntity.id);
});

system.runInterval(()=>{
  clearLegacyFog();
  const alive=new Set<string>();
  for(const player of cache.players??[]){
    if(!valid(player))continue;
    alive.add(player.id);
    try{updatePlayer(player)}catch(error){if(DEBUG)console.warn(`[Decayed Skybox] update failed for ${player.name}: ${String(error)}`)}
  }
  for(const id of [...fogState.keys()])if(!alive.has(id))fogState.delete(id);
  for(const id of [...skyboxModeState.keys()])if(!alive.has(id))skyboxModeState.delete(id);
},UPDATE_INTERVAL);

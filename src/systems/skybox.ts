import { Player, system, world } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import {
  getSkyboxEnabled,
  getStormFogEnabled,
  getSkyboxRenderDistance
} from "../customComponents/guidebook.js";

const UPDATE_INTERVAL=2;
const FOG_MAX_DISTANCE=330;
const LATE_FOG_DISTANCE=256;
const FOG_LAYER="decayed_stormfog";
const LEGACY_AWARENESS_LAYER="decayed_storm_awareness";
const SKYBOX_ENTITY="decayed:skybox";
const SKYBOX_OWNER_DP="playerId";
const PLAYER_DOME_STATE="decayed:storm_skybox";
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
const distSq=(a:Vector3,b:Vector3):number=>{const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;return x*x+y*y+z*z};
const distance=(a:Vector3,b:Vector3):number=>Math.sqrt(distSq(a,b));
const componentValue=(entity:Entity,id:string,fallback=0):number=>{try{const v=(entity.getComponent(id as never) as {value?:number}|undefined)?.value;return typeof v==="number"?v:fallback}catch{return fallback}};
const hasFamily=(entity:Entity,family:string):boolean=>{try{return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch{return false}};
const hasTag=(entity:Entity,tag:string):boolean=>{try{return entity.hasTag(tag)}catch{return false}};

/** Only accepts the actual Storm body. Heads and side bodies must never drive player visuals. */
const isMainStormBody=(entity:Entity):boolean=>{
  if(!valid(entity))return false;
  try{
    if(entity.typeId!=="minecraft:ender_dragon"||!hasFamily(entity,"main_wither_storm"))return false;
    if(hasTag(entity,"s_l")||hasTag(entity,"s_r"))return false;
    const skin=componentValue(entity,"minecraft:skin_id",0);
    if(skin===10)return false; // Wither Storm head sub-entity
    const variant=componentValue(entity,"minecraft:variant",0);
    return variant>0&&(skin===1||skin===2||skin===3);
  }catch{return false}
};

const isProceduralEntity=(entity:Entity,variant:number):boolean=>{
  if(variant!==12&&variant<22)return false;
  try{if(entity.hasComponent("minecraft:is_stunned" as never))return true}catch{}
  try{if(entity.hasTag("procedural_evolve")||entity.hasTag("procedural")||entity.hasTag("infinite_growth"))return true}catch{}
  return false;
};

/** Snapshot an entity while it is valid so evolution/removal cannot leave later .location reads behind. */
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

/** Prefer the real body. Commanded Wither is only the pre-dragon fallback. */
const getStormForPlayer=(player:Player):StormRef|undefined=>{
  const body=nearestSnapshot(player,cache.dragons??[],isMainStormBody);
  if(body)return body;
  return nearestSnapshot(player,cache.commandedWithers??[]);
};

/** CWSBP-style entity skybox: Decayed 5.0-5.5 => phase5.25; later states => phase5.5. */
export const resolveSkyboxMode=(storm:StormRef):SkyboxMode|undefined=>{
  if(storm.commanded)return undefined;
  if(storm.procedural||storm.skin===2||storm.skin===3||storm.variant>=13)return "phase5.5";
  if(storm.variant>=7&&storm.variant<=12)return "phase5.25";
  return undefined;
};

/** Decayed phases 5.0-5.5 intentionally occupy CWSBP's 5.25 fog band. */
export const resolveFogId=(storm:StormRef,stormDistance:number):string|undefined=>{
  if(stormDistance>FOG_MAX_DISTANCE)return undefined;
  if(storm.commanded)return STORM_FOG.phase4;
  if(storm.procedural||storm.skin===2||storm.skin===3||storm.variant>=13){
    return stormDistance<LATE_FOG_DISTANCE?STORM_FOG.phase55:STORM_FOG.phase525;
  }
  if(storm.variant>=7&&storm.variant<=12)return STORM_FOG.phase525;
  return STORM_FOG.phase4;
};

const ownedSkyboxes=(player:Player):Entity[]=>{
  try{
    return player.dimension.getEntities({type:SKYBOX_ENTITY}).filter(entity=>{
      try{return valid(entity)&&entity.getDynamicProperty(SKYBOX_OWNER_DP)===player.id}catch{return false}
    });
  }catch{return[]}
};

const removeSkybox=(entity:Entity):void=>{
  if(!valid(entity))return;
  try{entity.triggerEvent("despawn")}catch{try{entity.remove()}catch{}}
};

const setEntityProperty=(entity:Entity,id:string,value:number):void=>{
  if(!valid(entity))return;
  try{if(entity.getProperty(id as never)!==value)entity.setProperty(id as never,value as never)}catch{}
};

const setSkyboxMode=(entity:Entity,mode:SkyboxMode):void=>{
  if(!valid(entity))return;
  const expected=mode==="phase5.5"?1:0;
  try{
    const variant=componentValue(entity,"minecraft:variant",-1);
    if(variant!==expected)entity.triggerEvent(mode);
  }catch{}
};

const syncSkybox=(player:Player,mode:SkyboxMode|undefined):void=>{
  const skyboxes=ownedSkyboxes(player);
  if(!mode||!getSkyboxEnabled(player)){
    for(const skybox of skyboxes)removeSkybox(skybox);
    if(skyboxModeState.get(player.id)!=="none")skyboxModeState.set(player.id,"none");
    return;
  }

  let skybox=skyboxes[0];
  for(const duplicate of skyboxes.slice(1))removeSkybox(duplicate);

  let playerLocation:Vector3;
  try{playerLocation=copy(player.location)}catch{return}

  if(!valid(skybox)){
    try{
      skybox=player.dimension.spawnEntity(SKYBOX_ENTITY,{x:playerLocation.x,y:playerLocation.y+1,z:playerLocation.z});
      skybox.setDynamicProperty(SKYBOX_OWNER_DP,player.id);
      setSkyboxMode(skybox,mode);
      setEntityProperty(skybox,"decayed:alpha",0.75);
    }catch(error){
      if(DEBUG)console.warn(`[Decayed Skybox] Failed to spawn for ${player.name}: ${String(error)}`);
      return;
    }
  }

  if(!valid(skybox))return;
  setSkyboxMode(skybox,mode);
  setEntityProperty(skybox,"decayed:render_distance",getSkyboxRenderDistance(player));
  setEntityProperty(skybox,"decayed:alpha",0.75);

  // Keep the dome centered on its owner. This is cheaper and more stable than destroy/re-spawn churn.
  try{skybox.teleport({x:playerLocation.x,y:playerLocation.y+1,z:playerLocation.z},{keepVelocity:false})}catch{}

  if(skyboxModeState.get(player.id)!==mode){
    skyboxModeState.set(player.id,mode);
    if(DEBUG)console.info(`[Decayed Skybox] ${player.name} -> ${mode}`);
  }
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
    fogState.delete(player.id); // retry next update instead of permanently caching a failed command
    if(!warnedFogIds.has(fogId)){
      warnedFogIds.add(fogId);
      console.warn(`[Decayed Skybox] Fog '${fogId}' could not be applied.`,error);
    }
  }
};

const clearLegacyFog=():void=>{
  if(system.currentTick-lastLegacyCleanup<20)return;
  lastLegacyCleanup=system.currentTick;
  for(const player of cache.players??[]){
    if(!player?.isValid)continue;
    try{player.runCommand(`fog @s remove ${LEGACY_AWARENESS_LAYER}`)}catch{}
  }
};

const clearPlayerDome=(player:Player):void=>{
  // Current RP contains both the old player-dome implementation and the CWSBP-style entity dome.
  // Force the old one off so only decayed:skybox renders.
  try{if(player.getProperty(PLAYER_DOME_STATE as never)!==0)player.setProperty(PLAYER_DOME_STATE as never,0 as never)}catch{}
};

const updatePlayer=(player:Player):void=>{
  if(!player?.isValid)return;
  clearPlayerDome(player);

  const storm=getStormForPlayer(player);
  if(!storm){syncSkybox(player,undefined);applyFog(player,undefined);return}

  let playerLocation:Vector3;
  try{playerLocation=copy(player.location)}catch{return}
  syncSkybox(player,resolveSkyboxMode(storm));
  applyFog(player,getStormFogEnabled(player)?resolveFogId(storm,distance(playerLocation,storm.location)):undefined);
};

const cleanupOwnedSkyboxes=(dimension:Dimension,playerId:string):void=>{
  try{
    for(const entity of dimension.getEntities({type:SKYBOX_ENTITY})){
      try{if(entity.getDynamicProperty(SKYBOX_OWNER_DP)===playerId)removeSkybox(entity)}catch{}
    }
  }catch{}
};

world.afterEvents.playerDimensionChange.subscribe(({player,fromDimension})=>{
  try{cleanupOwnedSkyboxes(fromDimension,player.id)}catch{}
  fogState.delete(player.id);
  skyboxModeState.delete(player.id);
});

world.afterEvents.entityDie.subscribe(({deadEntity})=>{
  if(!(deadEntity instanceof Player))return;
  try{cleanupOwnedSkyboxes(deadEntity.dimension,deadEntity.id)}catch{}
  fogState.delete(deadEntity.id);
  skyboxModeState.delete(deadEntity.id);
});

system.runInterval(()=>{
  clearLegacyFog();
  const alive=new Set<string>();
  for(const player of cache.players??[]){
    if(!player?.isValid)continue;
    alive.add(player.id);
    try{updatePlayer(player)}catch(error){if(DEBUG)console.warn(`[Decayed Skybox] update failed for ${player.name}: ${String(error)}`)}
  }
  for(const id of [...fogState.keys()])if(!alive.has(id))fogState.delete(id);
  for(const id of [...skyboxModeState.keys()])if(!alive.has(id))skyboxModeState.delete(id);
},UPDATE_INTERVAL);

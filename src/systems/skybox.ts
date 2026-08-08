import { Player, system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import {
  getSkyboxEnabled,
  getStormFogEnabled,
  getSkyboxRenderDistance,
  setSkyboxRenderDistance
} from "../customComponents/guidebook.js";


const UPDATE_INTERVAL=2;
const FOG_MAX_DISTANCE=330;
const LATE_FOG_DISTANCE=256;
const FOG_LAYER="decayed_stormfog";
const LEGACY_AWARENESS_LAYER="decayed_storm_awareness";

export const SKYBOX_STATE_PROPERTY="decayed:storm_skybox" as const;

/**
 */
export const STORM_FOG={
  phase4:"decayed:phase4fog",
  phase525:"decayed:phase5.25fog",
  phase55:"decayed:phase5.5fog"
} as const;

export enum StormSkyboxState{
  Disabled=0,
  Phase4=1,
  Phase45=2,
  Phase50=3,
  Phase53=4,
  Phase55=5,
  FakeDeath=6,
  Devour1=7,
  Devour7=8,
  Procedural55=9
}

type StormRef={entity:Entity;location:Vector3;variant:number;skin:number;commanded:boolean};
const skyboxState=new Map<string,StormSkyboxState>();
const fogState=new Map<string,string>();
const warnedFogIds=new Set<string>();
let lastLegacyCleanup=-1;

const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
const componentValue=(entity:Entity,id:string,fallback=0):number=>{
  try{
    const value=(entity.getComponent(id as never) as {value?:number}|undefined)?.value;
    return typeof value==="number"?value:fallback;
  }catch{return fallback}
};
const hasFamily=(entity:Entity,family:string):boolean=>{try{return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch{return false}};
const distSq=(a:Vector3,b:Vector3):number=>{const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;return x*x+y*y+z*z};
const distance=(a:Vector3,b:Vector3):number=>Math.sqrt(distSq(a,b));

const isMainStormDragon=(entity:Entity):boolean=>{
  if(!valid(entity)||entity.typeId!=="minecraft:ender_dragon")return false;
  return hasFamily(entity,"main_wither_storm")||hasFamily(entity,"wither_storm");
};

const nearest=(player:Player,entities:Entity[]):Entity|undefined=>{
  let best:Entity|undefined,bestDistance=Infinity;
  for(const entity of entities){
    if(!valid(entity)||entity.dimension.id!==player.dimension.id)continue;
    const d=distSq(player.location,entity.location);
    if(d<bestDistance){best=entity;bestDistance=d}
  }
  return best;
};

/** Prefer the main dragon body once it exists; commanded_wither is the early fallback. */
const getStormForPlayer=(player:Player):StormRef|undefined=>{
  const dragon=nearest(player,(cache.dragons??[]).filter(isMainStormDragon));
  if(dragon){
    return{
      entity:dragon,
      location:dragon.location,
      variant:componentValue(dragon,"minecraft:variant",0),
      skin:componentValue(dragon,"minecraft:skin_id",0),
      commanded:false
    };
  }

  const commanded=nearest(player,cache.commandedWithers??[]);
  if(!commanded)return undefined;
  return{
    entity:commanded,
    location:commanded.location,
    variant:componentValue(commanded,"minecraft:mark_variant",0),
    skin:componentValue(commanded,"minecraft:skin_id",0),
    commanded:true
  };
};

const isProcedural=(storm:StormRef):boolean=>{
  if(storm.commanded)return false;
  if(storm.variant!==12&&storm.variant<22)return false;
  try{if(storm.entity.hasComponent("minecraft:is_stunned" as never))return true}catch{}
  try{if(storm.entity.hasTag("procedural_evolve")||storm.entity.hasTag("procedural"))return true}catch{}
  return false;
};

/** Maps Decayed's finer phase ladder to the skybox textures already present in the RP. */
export const resolveSkyboxState=(storm:StormRef):StormSkyboxState=>{
  if(storm.commanded)return StormSkyboxState.Phase4;
  if(isProcedural(storm))return StormSkyboxState.Procedural55;

  const variant=storm.variant;
  if(variant>=13&&variant<=15)return StormSkyboxState.FakeDeath;
  if(storm.skin===3||variant>=16){
    return variant>=22?StormSkyboxState.Devour7:StormSkyboxState.Devour1;
  }
  if(variant<=5)return StormSkyboxState.Phase4;
  if(variant===6)return StormSkyboxState.Phase45;
  if(variant<=9)return StormSkyboxState.Phase50;
  if(variant===10)return StormSkyboxState.Phase53;
  return StormSkyboxState.Phase55;
};

/**
 * CWSBP 5.25 is intentionally expanded over Decayed phases 5.0, 5.1, 5.2, 5.3, 5.4 and 5.5.
 * Later/fake-death/devour states use the stronger 5.5 fog nearby and fall back to 5.25 at long range.
 */
export const resolveFogId=(storm:StormRef,stormDistance:number):string|undefined=>{
  if(stormDistance>FOG_MAX_DISTANCE)return undefined;
  if(storm.commanded)return STORM_FOG.phase4;

  const variant=storm.variant;
  const late=variant>=13||storm.skin===3||isProcedural(storm);
  if(late)return stormDistance<LATE_FOG_DISTANCE?STORM_FOG.phase55:STORM_FOG.phase525;
  if(variant>=7&&variant<=12)return STORM_FOG.phase525;
  return STORM_FOG.phase4;
};

const applySkyboxState=(player:Player,state:StormSkyboxState):void=>{
  if(skyboxState.get(player.id)===state)return;
  skyboxState.set(player.id,state);
  try{player.setProperty(SKYBOX_STATE_PROPERTY,state)}catch(error){
    console.warn(`[Decayed Skybox] Missing/invalid player property '${SKYBOX_STATE_PROPERTY}'.`,error);
  }
};

const applyFog=(player:Player,fogId:string|undefined):void=>{
  const desired=fogId??"";
  if(fogState.get(player.id)===desired)return;
  fogState.set(player.id,desired);

  try{player.runCommand(`fog @s pop ${FOG_LAYER}`)}catch{}
  if(!fogId)return;

  try{player.runCommand(`fog @s push ${fogId} ${FOG_LAYER}`)}catch(error){
    if(!warnedFogIds.has(fogId)){
      warnedFogIds.add(fogId);
      console.warn(`[Decayed Skybox] Fog '${fogId}' could not be applied. Confirm the RP identifier.`,error);
    }
  }
};

/** Removes the obsolete stormHunt awareness fog during migration. */
const clearLegacyFog=():void=>{
  if(system.currentTick-lastLegacyCleanup<20)return;
  lastLegacyCleanup=system.currentTick;
  for(const player of cache.players??[]){
    if(!player?.isValid)continue;
    try{player.runCommand(`fog @s pop ${LEGACY_AWARENESS_LAYER}`)}catch{}
  }
};

const updatePlayer=(player:Player):void=>{
  if(!player?.isValid)return;

  // Re-apply the registered property value if an older save only has the fallback DP.
  setSkyboxRenderDistance(player,getSkyboxRenderDistance(player));

  const storm=getStormForPlayer(player);
  if(!storm){
    applySkyboxState(player,StormSkyboxState.Disabled);
    applyFog(player,undefined);
    return;
  }

  applySkyboxState(player,getSkyboxEnabled(player)?resolveSkyboxState(storm):StormSkyboxState.Disabled);
  applyFog(player,getStormFogEnabled(player)?resolveFogId(storm,distance(player.location,storm.location)):undefined);
};

system.runInterval(()=>{
  clearLegacyFog();
  const alive=new Set<string>();
  for(const player of cache.players??[]){
    if(!player?.isValid)continue;
    alive.add(player.id);
    updatePlayer(player);
  }
  for(const id of [...skyboxState.keys()])if(!alive.has(id))skyboxState.delete(id);
  for(const id of [...fogState.keys()])if(!alive.has(id))fogState.delete(id);
},UPDATE_INTERVAL);

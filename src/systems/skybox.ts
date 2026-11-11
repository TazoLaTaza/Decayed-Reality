import {setStormFogPriority} from "../core/fogPriority.js";
import { addRuntimeCounter, countRuntimeOperation, setRuntimeGauge } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { isCatalystState } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval, scheduleVisualContinuity } from "../core/Scheduler.js";
import { Player, system, world } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getSkyboxEnabled, getStormFogEnabled, getSkyboxRenderDistance } from "../customComponents/guidebook.js";
import {skyboxFollowPosition} from "./skyboxMotion.js";

const UPDATE_INTERVAL=2;
const FOG_MAX_DISTANCE=290;
const ALPHA_STEP=0.02;
const DARK_SKY_ALPHA_THRESHOLD=0.251;
const AMBIENT_LIFETIME=3;

const FOG_LAYER="decayed_stormfog";
const LEGACY_AWARENESS_LAYER="decayed_storm_awareness";
const SKYBOX_ENTITY="decayed:skybox";
const SKYBOX_OWNER_DP="playerId";
const PLAYER_DOME_STATE="decayed:storm_skybox";
const DARK_SKY_ENTITY="misc:dark_sky";
const DARK_SKY_EVENT="dark_sky_ambient";
const DEBUG=false;
const followSamples=new Map<string,{position:Vector3;tick:number;entity:string}>();
const followSkybox=(player:Player,skybox:Entity):void=>{
 const position=copy(player.location),sample=followSamples.get(player.id),target=skyboxFollowPosition(position,sample?.entity===skybox.id?sample.position:undefined,system.currentTick-(sample?.tick??system.currentTick));
 followSamples.set(player.id,{position,tick:system.currentTick,entity:skybox.id});
 const current=skybox.location;if(Math.hypot(current.x-target.x,current.y-target.y,current.z-target.z)<.02)return;
 skybox.teleport(target,{keepVelocity:false});
};

export const STORM_FOG={
  commanded:"decayed:phase4_fog",
  phase4Day:"decayed:phase4_fog",
  phase4Night:"decayed:phase4fog_night",
  phase43Day:"decayed:phase4_3fog_day",
  phase5Day:"decayed:phase5fog_day",
  phase52Day:"decayed:phase5_2fog_day",
  phase55Day:"decayed:phase5_5fog_day",
  deadbodyDay:"decayed:deadbodyfog_day",
  deadbodyNight:"decayed:deadbodyfog_night",
  devourDay:"decayed:devourfog_day",
  devourNight:"decayed:devourfog_night"
} as const;

export type SkyboxMode="phase4"|"phase4_3"|"phase4_late"|"phase5"|"phase5_2"|"phase5_5"|"deadbody"|"devour";
type StormRef={location:Vector3;variant:number;skin:number;commanded:boolean;procedural:boolean};
type SkyboxSync={entity?:Entity;alpha:number};
type SkyboxModeState=SkyboxMode|"none"|"exiting";

const SKYBOX_VARIANT:Record<SkyboxMode,number>={phase4:0,phase4_3:1,phase4_late:2,phase5:3,phase5_2:4,phase5_5:5,deadbody:6,devour:7};
const SKYBOX_EVENT:Record<SkyboxMode,string>={phase4:"sky_phase4",phase4_3:"sky_phase4_3",phase4_late:"sky_phase4_late",phase5:"sky_phase5",phase5_2:"sky_phase5_2",phase5_5:"sky_phase5_5",deadbody:"sky_deadbody",devour:"sky_devour"};

const fogState=new Map<string,string>();
const skyboxModeState=new Map<string,SkyboxModeState>();
const trackedSkyboxes=new Map<string,Entity>();
let ownerIndexes:Map<string,Map<string,Entity[]>>|undefined;
const trackedDarkSkies=new Map<string,{entity:Entity;expiresTick:number}>();
const warnedFogIds=new Set<string>();
let lastLegacyCleanup=-1,lastDuplicateCleanup=-1,lastFullUpdateTick=-1;

const valid=(entity:Entity|Player|undefined|null):entity is Entity|Player=>{try{return !!entity?.isValid}catch(error){reportCaughtError("systems/skybox","return !!entity?.isValid at source line 52",error);return false}};
const copy=(v:Vector3):Vector3=>({x:v.x,y:v.y,z:v.z});
const clamp=(v:number,min:number,max:number):number=>v<min?min:v>max?max:v;
const approach=(value:number,target:number,step:number):number=>value<target?Math.min(target,value+step):value>target?Math.max(target,value-step):value;
const distSq=(a:Vector3,b:Vector3):number=>{const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;return x*x+y*y+z*z};
const distance=(a:Vector3,b:Vector3):number=>Math.sqrt(distSq(a,b));
const componentValue=(entity:Entity,id:string,fallback=0):number=>{try{const v=(entity.getComponent(id as never) as {value?:number}|undefined)?.value;return typeof v==="number"?v:fallback}catch(error){reportCaughtError("systems/skybox","const v=(entity.getComponent(id as never) as {value?:number}|undefined)?.value;return typeof v===\"number\"?v:fallback at source line 58",error);return fallback}};
const propertyNumber=(entity:Entity,id:string,fallback:number):number=>{try{const v=entity.getProperty(id as never);return typeof v==="number"&&Number.isFinite(v)?v:fallback}catch(error){reportCaughtError("systems/skybox","const v=entity.getProperty(id as never);return typeof v===\"number\"&&Number.isFinite(v)?v:fallback at source line 59",error);return fallback}};
const hasFamily=(entity:Entity,family:string):boolean=>{try{return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch(error){reportCaughtError("systems/skybox","return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 60",error);return false}};
const hasTag=(entity:Entity,tag:string):boolean=>{try{return entity.hasTag(tag)}catch(error){reportCaughtError("systems/skybox","return entity.hasTag(tag) at source line 61",error);return false}};

/** Only the actual body can drive skybox/fog state. Heads and side bodies are excluded. */
const isMainStormBody=(entity:Entity):boolean=>{
  if(!valid(entity))return false;
  try{
    if(entity.typeId!=="minecraft:ender_dragon"||!hasFamily(entity,"main_wither_storm"))return false;
    if(hasTag(entity,"s_l")||hasTag(entity,"s_r"))return false;
    const data=cache.stormDragonDataById?.get(entity.id);
    if(data?.isHead)return false;
    const skin=data?.skinId??componentValue(entity,"minecraft:skin_id",0);
    const variant=data?.variant??componentValue(entity,"minecraft:variant",0);
    return skin!==10&&variant>0&&(skin===1||skin===2||skin===3);
  }catch(error){reportCaughtError("systems/skybox","if(entity.typeId!==\"minecraft:ender_dragon\"||!hasFamily(entity,\"main_wither_storm\"))return false; if(hasTag(entity,\"s_l\")||hasTag(entity,\"s_ at source line 74",error);return false}
};

const isProceduralEntity=(entity:Entity,variant:number):boolean=>{
  if(variant!==12&&variant<22)return false;
  try{if(entity.getProperty("decayed:proc_active")===true)return true}catch(error){reportCaughtError("systems/skybox","read procedural property",error);}
  try{if(entity.hasTag("procedural_evolve")||entity.hasTag("procedural")||entity.hasTag("infinite_growth"))return true}catch(error){reportCaughtError("systems/skybox","if(entity.hasTag(\"procedural_evolve\")||entity.hasTag(\"procedural\")||entity.hasTag(\"infinite_growth\"))return true at source line 80",error);}
  return false;
};

/** Snapshot volatile entity data once; phase replacement/removal cannot invalidate later location reads. */
const snapshot=(entity:Entity,commanded:boolean):StormRef|undefined=>{
  if(!valid(entity))return undefined;
  try{
    const location=copy(entity.location);
    if(commanded){
      return{location,variant:componentValue(entity,"minecraft:mark_variant",0),skin:componentValue(entity,"minecraft:skin_id",0),commanded:true,procedural:false};
    }
    const data=cache.stormDragonDataById?.get(entity.id);
    const variant=data?.variant??componentValue(entity,"minecraft:variant",0);
    const skin=data?.skinId??componentValue(entity,"minecraft:skin_id",0);
    return{location,variant,skin,commanded:false,procedural:isProceduralEntity(entity,variant)};
  }catch(error){reportCaughtError("systems/skybox","const location=copy(entity.location); if(commanded){ return{location,variant:componentValue(entity,\"minecraft:mark_variant\",0),skin:componen at source line 96",error);return undefined}
};

const nearestSnapshot=(player:Player,entities:Entity[],filter?:(entity:Entity)=>boolean):StormRef|undefined=>{
  let playerLocation:Vector3,dimensionId:string;
  try{playerLocation=copy(player.location);dimensionId=player.dimension.id}catch(error){reportCaughtError("systems/skybox","playerLocation=copy(player.location);dimensionId=player.dimension.id at source line 101",error);return undefined}
  let best:StormRef|undefined,bestDistance=Infinity;
  for(const entity of entities){
    countRuntimeOperation("entityCandidates");
    if(!valid(entity))continue;
    try{
      if(entity.dimension.id!==dimensionId||filter&&!filter(entity))continue;
      const ref=snapshot(entity,isCatalystState(entity));
      if(!ref)continue;
      const d=distSq(playerLocation,ref.location);
      if(d<bestDistance){bestDistance=d;best=ref}
    }catch(error){reportCaughtError("systems/skybox","snapshot a filtered storm source",error);}
  }
  return best;
};

const getStormForPlayer=profileCallback("systems/skybox/storm-selection",(player:Player):StormRef|undefined=>{
  const body=nearestSnapshot(player,cache.mainStormDragons??[],isMainStormBody);
  return body??nearestSnapshot(player,cache.commandedWithers??[]);
});

/**
 * Skybox phases:
 * 1-3  -> phase4 (4.0/4.1/4.2, day/night)
 * 4-6  -> phase4.3 (4.3/4.4/4.5; phase4 night remains through this band)
 * 7-8  -> phase5 (5.0/5.1)
 * 9-11 -> phase5.2 (5.2/5.3/5.4)
 * 12   -> phase5.5
 */
export const resolveSkyboxMode=(storm:StormRef):SkyboxMode|undefined=>{
  if(storm.commanded)return undefined;
  if(storm.skin===2)return "deadbody";
  if(storm.skin===3)return "devour";
  const v=storm.variant;
  if(v>=1&&v<=3)return "phase4";
  if(v>=4&&v<=6)return "phase4_3";
  if(v===7||v===8)return "phase5";
  if(v>=9&&v<=11)return "phase5_2";
  if(v===12||storm.procedural)return "phase5_5";
  return undefined;
};

/**
 * Converts server time to the same normalized clock used by the RP skybox controller.
 * The +6000 shift aligns server ticks (0=sunrise) with query.time_of_day (0=midnight).
 */
const isSkyboxNight=():boolean=>{
  try{
    const normalized=((world.getTimeOfDay()+6000)%24000)/24000;
    return normalized<=0.24||normalized>=0.76;
  }catch(error){reportCaughtError("systems/skybox","const normalized=((world.getTimeOfDay()+6000)%24000)/24000; return normalized<=0.24||normalized>=0.76; at source line 150",error);return false}
};

/**
 * Resolves fog from the exact skybox visual band, so fog and sky texture cannot drift apart.
 * Modes without a night sky intentionally keep their day fog at night as well.
 */
export const resolveFogId=(storm:StormRef,stormDistance:number,night:boolean,mode:SkyboxMode|undefined=resolveSkyboxMode(storm)):string|undefined=>{
  if(stormDistance>FOG_MAX_DISTANCE)return undefined;
  if(storm.commanded)return STORM_FOG.commanded;
  if(!mode)return undefined;
  switch(mode){
    case "phase4":return night?STORM_FOG.phase4Night:STORM_FOG.phase4Day;
    case "phase4_3":return night?STORM_FOG.phase4Night:STORM_FOG.phase43Day;
    case "phase4_late":return STORM_FOG.phase43Day;
    case "phase5":return STORM_FOG.phase5Day;
    case "phase5_2":return STORM_FOG.phase52Day;
    case "phase5_5":return STORM_FOG.phase55Day;
    case "deadbody":return night?STORM_FOG.deadbodyNight:STORM_FOG.deadbodyDay;
    case "devour":return night?STORM_FOG.devourNight:STORM_FOG.devourDay;
  }
};

/** CWSBP distance curve: the blue transition overlay is strongest at the edge and disappears near the Storm. */
const distanceAlpha=(stormDistance:number):number=>clamp(Math.pow(clamp(stormDistance/FOG_MAX_DISTANCE,0,1),8),0,0.75);
const targetAlpha=(stormDistance:number):number=>distanceAlpha(stormDistance);

const removeEntity=(entity:Entity|undefined):void=>{
  if(!valid(entity))return;
  try{entity.remove()}catch(error){reportCaughtError("systems/skybox","entity.remove() at source line 179",error);try{entity.triggerEvent("despawn")}catch(error){reportCaughtError("systems/skybox","entity.triggerEvent(\"despawn\") at source line 179",error);}}
};

const setEntityProperty=(entity:Entity,id:string,value:number):void=>{
  if(!valid(entity))return;
  try{if(entity.getProperty(id as never)!==value)(countRuntimeOperation("propertyWrites"),entity.setProperty(id as never,value as never))}catch(error){reportCaughtError("systems/skybox","if(entity.getProperty(id as never)!==value)entity.setProperty(id as never,value as never) at source line 184",error);}
};

const ownerMatches=(entity:Entity,playerId:string):boolean=>{try{return valid(entity)&&(countRuntimeOperation("dynamicReads"),entity.getDynamicProperty(SKYBOX_OWNER_DP))===playerId}catch(error){reportCaughtError("systems/skybox","return valid(entity)&&entity.getDynamicProperty(SKYBOX_OWNER_DP)===playerId at source line 187",error);return false}};

const querySkyboxes=profileCallback("systems/skybox/owner-query",(dimension:Dimension):Entity[]=>(countRuntimeOperation("entityQueries"),dimension.getEntities({type:SKYBOX_ENTITY})));
const queryOwners=profileCallback("systems/skybox/owner-index",(dimension:Dimension):Map<string,Entity[]>=>{
  const owners=new Map<string,Entity[]>(),entities=querySkyboxes(dimension);
  addRuntimeCounter("systems/skybox/owner-index","entityCandidates",entities.length);
  for(const entity of entities){
    if(!valid(entity))continue;
    try{
      const owner=(countRuntimeOperation("dynamicReads"),entity.getDynamicProperty(SKYBOX_OWNER_DP));
      if(typeof owner!=="string")continue;
      const owned=owners.get(owner)??[];owned.push(entity);owners.set(owner,owned);
    }catch(error){reportCaughtError("systems/skybox","index skybox owner",error)}
  }
  return owners;
});
const ownedEntities=(dimension:Dimension,playerId:string):Entity[]=>{
  let owners=ownerIndexes?.get(dimension.id);
  countRuntimeOperation(owners?"cacheHits":"cacheMisses");
  if(!owners){owners=queryOwners(dimension);ownerIndexes?.set(dimension.id,owners)}
  return (owners.get(playerId)??[]).filter(entity=>ownerMatches(entity,playerId));
};

/** Recover a tracked dome once, instead of querying all skybox entities every two ticks. */
const getOwnedSkybox=(player:Player):Entity|undefined=>{
  const tracked=trackedSkyboxes.get(player.id);
  if(valid(tracked)){
    try{if(tracked.dimension.id===player.dimension.id&&ownerMatches(tracked,player.id))return tracked}catch(error){reportCaughtError("systems/skybox","if(tracked.dimension.id===player.dimension.id&&ownerMatches(tracked,player.id))return tracked at source line 193",error);}
  }
  trackedSkyboxes.delete(player.id);
  try{
    const owned=ownedEntities(player.dimension,player.id);
    const first=owned[0];
    if(valid(first))trackedSkyboxes.set(player.id,first);
    for(const duplicate of owned.slice(1))removeEntity(duplicate);
    return valid(first)?first:undefined;
  }catch(error){reportCaughtError("systems/skybox","const owned=player.dimension.getEntities({type:SKYBOX_ENTITY}).filter(entity=>ownerMatches(entity,player.id)); const first=owned[0]; if(vali at source line 202",error);return undefined}
};

const removeOwnedSkybox=(player:Player):void=>{
  const tracked=trackedSkyboxes.get(player.id);
  if(valid(tracked))removeEntity(tracked);
  trackedSkyboxes.delete(player.id);
  try{for(const entity of ownedEntities(player.dimension,player.id))removeEntity(entity)}catch(error){reportCaughtError("systems/skybox","remove owned skyboxes",error);}
};

/** Starts animation.skybox.exit once and keeps the expanding dome centered on its owner until its entity timer despawns it. */
const exitOwnedSkybox=(player:Player):void=>{
  const skybox=getOwnedSkybox(player);
  if(!valid(skybox)){skyboxModeState.set(player.id,"none");return}

  if(skyboxModeState.get(player.id)!=="exiting"){
    try{
      (countRuntimeOperation("entityEvents"),skybox.triggerEvent("exit"));
      skyboxModeState.set(player.id,"exiting");
      if(DEBUG)console.info(`[Decayed Skybox] ${player.name} -> exit`);
    }catch(error){reportCaughtError("systems/skybox","skybox.triggerEvent(\"exit\"); skyboxModeState.set(player.id,\"exiting\"); if(DEBUG)console.info(`[Decayed Skybox] ${player.name} -> exit`); at source line 222",error);
      removeOwnedSkybox(player);
      skyboxModeState.set(player.id,"none");
      return;
    }
  }

  const current=propertyNumber(skybox,"decayed:alpha",0.75);
  setEntityProperty(skybox,"decayed:alpha",approach(current,0.75,ALPHA_STEP));
};

/** Reconcile render-controller variant only when the actual phase band changes. */
const setSkyboxMode=(entity:Entity,mode:SkyboxMode,force=false):void=>{
  if(!valid(entity))return;
  const expected=SKYBOX_VARIANT[mode],current=componentValue(entity,"minecraft:variant",-999);
  if(!force&&current===expected)return;
  try{(countRuntimeOperation("entityEvents"),entity.triggerEvent(SKYBOX_EVENT[mode]))}catch(error){reportCaughtError("systems/skybox","entity.triggerEvent(SKYBOX_EVENT[mode]) at source line 242",error);}
};

const syncSkybox=(player:Player,mode:SkyboxMode|undefined,stormDistance:number,enabled:boolean):SkyboxSync=>{
  if(!mode||!enabled){
    removeOwnedSkybox(player);
    skyboxModeState.set(player.id,"none");
    return{alpha:0.75};
  }

  let playerLocation:Vector3;
  try{playerLocation=copy(player.location)}catch(error){reportCaughtError("systems/skybox","playerLocation=copy(player.location) at source line 253",error);return{alpha:targetAlpha(stormDistance)}}

  let skybox=getOwnedSkybox(player);
  if(!valid(skybox)){
    try{
      skybox=player.dimension.spawnEntity(SKYBOX_ENTITY,{x:playerLocation.x,y:playerLocation.y+1,z:playerLocation.z},{spawnEvent:SKYBOX_EVENT[mode]});
      (countRuntimeOperation("dynamicWrites"),skybox.setDynamicProperty(SKYBOX_OWNER_DP,player.id));
      trackedSkyboxes.set(player.id,skybox);
      const owners=ownerIndexes?.get(player.dimension.id);
      if(owners){const owned=owners.get(player.id)??[];owned.push(skybox);owners.set(player.id,owned)}
      setSkyboxMode(skybox,mode,true);
      setEntityProperty(skybox,"decayed:alpha",0.75);
    }catch(error){
      if(DEBUG)console.warn(`[Decayed Skybox] spawn failed for ${player.name}: ${String(error)}`);
      return{alpha:targetAlpha(stormDistance)};
    }
  }

  if(!valid(skybox))return{alpha:targetAlpha(stormDistance)};
  const wasExiting=skyboxModeState.get(player.id)==="exiting";
  setSkyboxMode(skybox,mode,wasExiting);
  setEntityProperty(skybox,"decayed:render_distance",getSkyboxRenderDistance(player));

  const wanted=targetAlpha(stormDistance),current=propertyNumber(skybox,"decayed:alpha",0.75),next=approach(current,wanted,ALPHA_STEP);
  setEntityProperty(skybox,"decayed:alpha",next);

  if(skyboxModeState.get(player.id)!==mode){
    skyboxModeState.set(player.id,mode);
    if(DEBUG)console.info(`[Decayed Skybox] ${player.name} -> ${mode}, alpha=${next.toFixed(3)}`);
  }
  return{entity:skybox,alpha:next};
};

const darkSkyEligible=(mode:SkyboxMode):boolean=>mode==="phase4_3"||mode==="phase5"||mode==="phase5_2"||mode==="phase5_5"||mode==="deadbody"||mode==="devour";

const cleanupDarkSkies=():void=>{
  const tick=system.currentTick;
  for(const [id,state] of trackedDarkSkies){
    if(!valid(state.entity)){trackedDarkSkies.delete(id);continue}
    if(tick<state.expiresTick)continue;
    removeEntity(state.entity);trackedDarkSkies.delete(id);
  }
};

const pulseDarkSky=(player:Player,mode:SkyboxMode|undefined,alpha:number,stormDistance:number,skyboxEnabled:boolean):void=>{
  if(!mode||!darkSkyEligible(mode)||stormDistance>FOG_MAX_DISTANCE)return;
  if(skyboxEnabled&&alpha>DARK_SKY_ALPHA_THRESHOLD)return;
  let location:Vector3;
  try{location=copy(player.location)}catch(error){reportCaughtError("systems/skybox","snapshot dark sky player location",error);return}
  try{
    const entity=player.dimension.spawnEntity(DARK_SKY_ENTITY,{x:location.x,y:location.y+10,z:location.z},{spawnEvent:DARK_SKY_EVENT});
    trackedDarkSkies.set(entity.id,{entity,expiresTick:system.currentTick+AMBIENT_LIFETIME});
  }catch(error){reportCaughtError("systems/skybox","spawn dark sky continuity entity",error)}
};

const tickDarkSkyContinuity=():void=>{
  cleanupDarkSkies();
  for(const player of cache.players??[]){
    if(!valid(player))continue;
    const storm=getStormForPlayer(player);if(!storm)continue;
    let location:Vector3;try{location=copy(player.location)}catch(error){reportCaughtError("systems/skybox","snapshot dark sky continuity location",error);continue}
    const stormDistance=distance(location,storm.location),mode=resolveSkyboxMode(storm),enabled=getSkyboxEnabled(player),skybox=trackedSkyboxes.get(player.id);
    const alpha=valid(skybox)?propertyNumber(skybox,"decayed:alpha",targetAlpha(stormDistance)):targetAlpha(stormDistance);
    pulseDarkSky(player,mode,alpha,stormDistance,enabled);
  }
};

const applyFog=(player:Player,fogId:string|undefined):void=>{
  setStormFogPriority(player.id,!!fogId);
  const desired=fogId??"";
  if(fogState.get(player.id)===desired)return;
  try{player.runCommand(`fog @s remove ${FOG_LAYER}`)}catch(error){reportCaughtError("systems/skybox","player.runCommand(`fog @s remove ${FOG_LAYER}`) at source line 311",error);}
  if(!fogId){fogState.set(player.id,"");return}
  try{
    player.runCommand(`fog @s push ${fogId} ${FOG_LAYER}`);
    fogState.set(player.id,fogId);
    if(DEBUG)console.info(`[Decayed Fog] ${player.name} -> ${fogId}`);
  }catch(error){
    fogState.delete(player.id);
    setStormFogPriority(player.id,false);
    if(!warnedFogIds.has(fogId)){warnedFogIds.add(fogId);console.warn(`[Decayed Skybox] Fog '${fogId}' could not be applied.`,error)}
  }
};

const clearLegacyFog=():void=>{
  if(system.currentTick-lastLegacyCleanup<20)return;
  lastLegacyCleanup=system.currentTick;
  for(const player of cache.players??[]){if(!player?.isValid)continue;try{player.runCommand(`fog @s remove ${LEGACY_AWARENESS_LAYER}`)}catch(error){reportCaughtError("systems/skybox","player.runCommand(`fog @s remove ${LEGACY_AWARENESS_LAYER}`) at source line 326",error);}}
};

/** Old player-rendered dome stays hard-disabled; the standalone entity owns all storm skyboxes now. */
const clearPlayerDome=(player:Player):void=>{try{if(player.getProperty(PLAYER_DOME_STATE as never)!==0)(countRuntimeOperation("propertyWrites"),player.setProperty(PLAYER_DOME_STATE as never,0 as never))}catch(error){reportCaughtError("systems/skybox","if(player.getProperty(PLAYER_DOME_STATE as never)!==0)player.setProperty(PLAYER_DOME_STATE as never,0 as never) at source line 330",error);}};

const updatePlayer=(player:Player,night:boolean):void=>{
  if(!valid(player))return;
  clearPlayerDome(player);
  if(player.dimension.id==="decayed:bowels"){
    removeOwnedSkybox(player);
    skyboxModeState.set(player.id,"none");
    applyFog(player,undefined);
    return;
  }

  const storm=getStormForPlayer(player);
  if(!storm){removeOwnedSkybox(player);skyboxModeState.set(player.id,"none");applyFog(player,undefined);return}

  let playerLocation:Vector3;
  try{playerLocation=copy(player.location)}catch(error){reportCaughtError("systems/skybox","playerLocation=copy(player.location) at source line 340",error);return}
  const stormDistance=distance(playerLocation,storm.location),skyboxEnabled=getSkyboxEnabled(player),resolvedMode=resolveSkyboxMode(storm);
  const insideRenderZone=stormDistance<=FOG_MAX_DISTANCE;

  // Crossing out of the Storm's visual radius now expands the existing dome with animation.skybox.exit instead of deleting it instantly.
  if(!insideRenderZone){
    if(skyboxEnabled&&resolvedMode)exitOwnedSkybox(player);
    else{removeOwnedSkybox(player);skyboxModeState.set(player.id,"none")}
    applyFog(player,undefined);
    return;
  }

  syncSkybox(player,resolvedMode,stormDistance,skyboxEnabled);
  applyFog(player,getStormFogEnabled(player)?resolveFogId(storm,stormDistance,night,resolvedMode):undefined);
};

const cleanupOwnedSkyboxes=(dimension:Dimension,playerId:string):void=>{
  trackedSkyboxes.delete(playerId);
  try{for(const entity of ownedEntities(dimension,playerId))removeEntity(entity)}catch(error){reportCaughtError("systems/skybox","cleanup owned skyboxes",error);}
};


const cleanupDuplicates=():void=>{
  if(system.currentTick-lastDuplicateCleanup<40)return;
  lastDuplicateCleanup=system.currentTick;
  for(const player of cache.players??[]){
    if(!valid(player))continue;
    try{
      const owned=ownedEntities(player.dimension,player.id);
      const tracked=trackedSkyboxes.get(player.id),keep=valid(tracked)&&owned.some(entity=>entity.id===tracked.id)?tracked:owned[0];
      if(valid(keep))trackedSkyboxes.set(player.id,keep);
      for(const entity of owned)if(!keep||entity.id!==keep.id)removeEntity(entity);
    }catch(error){reportCaughtError("systems/skybox","const owned=player.dimension.getEntities({type:SKYBOX_ENTITY}).filter(entity=>ownerMatches(entity,player.id)); const tracked=trackedSkyboxes at source line 373",error);}
  }
};

const tickSkyboxVisualContinuity=():void=>{
  for(const player of cache.players??[]){const skybox=trackedSkyboxes.get(player.id);if(!valid(player)||!valid(skybox))continue;try{if(skybox.dimension.id===player.dimension.id)followSkybox(player,skybox)}catch(error){reportCaughtError("systems/skybox","follow owner position",error,{cooldownTicks:100})}}
  if(system.currentTick%UPDATE_INTERVAL!==0||lastFullUpdateTick===system.currentTick)return;
  for(const player of cache.players??[]){
    if(!valid(player))continue;clearPlayerDome(player);
    const skybox=trackedSkyboxes.get(player.id);if(!valid(skybox)){trackedSkyboxes.delete(player.id);continue}
    try{if(skybox.dimension.id!==player.dimension.id){trackedSkyboxes.delete(player.id);continue}}catch(error){reportCaughtError("systems/skybox","validate continuity skybox dimension",error);trackedSkyboxes.delete(player.id);continue}
    const storm=getStormForPlayer(player);if(!storm){removeEntity(skybox);trackedSkyboxes.delete(player.id);skyboxModeState.set(player.id,"none");continue}
    let location:Vector3;try{location=copy(player.location)}catch(error){reportCaughtError("systems/skybox","snapshot continuity player location",error);continue}
    const stormDistance=distance(location,storm.location),mode=resolveSkyboxMode(storm),enabled=getSkyboxEnabled(player);
    if(stormDistance>FOG_MAX_DISTANCE){
      if(!enabled||!mode){removeEntity(skybox);trackedSkyboxes.delete(player.id);skyboxModeState.set(player.id,"none");continue}
      if(skyboxModeState.get(player.id)!=="exiting")try{(countRuntimeOperation("entityEvents"),skybox.triggerEvent("exit"));skyboxModeState.set(player.id,"exiting")}catch(error){reportCaughtError("systems/skybox","start continuity skybox exit",error);continue}
      const current=propertyNumber(skybox,"decayed:alpha",0.75);setEntityProperty(skybox,"decayed:alpha",approach(current,0.75,ALPHA_STEP));
    }else{
      if(!enabled||!mode){removeEntity(skybox);trackedSkyboxes.delete(player.id);skyboxModeState.set(player.id,"none");continue}
      const wasExiting=skyboxModeState.get(player.id)==="exiting";setSkyboxMode(skybox,mode,wasExiting);setEntityProperty(skybox,"decayed:render_distance",getSkyboxRenderDistance(player));
      const current=propertyNumber(skybox,"decayed:alpha",0.75);setEntityProperty(skybox,"decayed:alpha",approach(current,targetAlpha(stormDistance),ALPHA_STEP));skyboxModeState.set(player.id,mode);
    }
  }
};

world.afterEvents.playerDimensionChange.subscribe(profileCallback("systems/skybox/event:PlayerDimensionChangeAfterEventSignal",({player,fromDimension})=>{
  try{cleanupOwnedSkyboxes(fromDimension,player.id)}catch(error){reportCaughtError("systems/skybox","cleanupOwnedSkyboxes(fromDimension,player.id) at source line 378",error);}
  applyFog(player,undefined);fogState.delete(player.id);skyboxModeState.delete(player.id);
}));

world.afterEvents.entityDie.subscribe(profileCallback("systems/skybox/event:EntityDieAfterEventSignal",({deadEntity})=>{
  if(!(deadEntity instanceof Player))return;
  try{cleanupOwnedSkyboxes(deadEntity.dimension,deadEntity.id)}catch(error){reportCaughtError("systems/skybox","cleanupOwnedSkyboxes(deadEntity.dimension,deadEntity.id) at source line 384",error);}
  fogState.delete(deadEntity.id);skyboxModeState.delete(deadEntity.id);
}));

scheduleInterval("systems/skybox","visual",()=>{
  ownerIndexes=new Map();
  try{
  lastFullUpdateTick=system.currentTick;clearLegacyFog();cleanupDuplicates();
  const alive=new Set<string>(),night=isSkyboxNight();
  for(const player of cache.players??[]){
    if(!valid(player))continue;
    alive.add(player.id);
    try{updatePlayer(player,night)}catch(error){reportCaughtError("systems/skybox",`update player ${player.name} skybox`,error,{level:DEBUG?"error":"warn",cooldownTicks:100})}
  }
  for(const id of [...fogState.keys()])if(!alive.has(id)){fogState.delete(id);setStormFogPriority(id,false)}
  for(const id of [...skyboxModeState.keys()])if(!alive.has(id))skyboxModeState.delete(id);
  for(const id of [...trackedSkyboxes.keys()])if(!alive.has(id))trackedSkyboxes.delete(id);
  for(const id of followSamples.keys())if(!alive.has(id)||!trackedSkyboxes.has(id))followSamples.delete(id);
  setRuntimeGauge("systems/skybox","activeEntities",trackedSkyboxes.size);
  }finally{ownerIndexes=undefined}
},UPDATE_INTERVAL);
scheduleVisualContinuity("systems/skybox/continuity",tickSkyboxVisualContinuity,1,-100);
scheduleVisualContinuity("systems/skybox/dark-sky",tickDarkSkyContinuity,UPDATE_INTERVAL,-110);

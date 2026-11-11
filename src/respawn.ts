import { countRuntimeOperation } from "./core/RuntimePerformance.js";
import { isStormBodyDragon } from "./core/stormIdentity.js";
import { system } from "@minecraft/server";
import type { Dimension, Entity, Player } from "@minecraft/server";
import { clearScheduledRun, scheduleInterval } from "./core/Scheduler.js";
import { reportCaughtError } from "./core/diagnostics.js";
import { repairLoadedStormEncounters,stormRenderCheckpointTargets } from "./systems/stormReload.js";
import {cache} from "./clusters/cache.js";
import {dimensions} from "./core/world.js";
import {isStormRenderVisit,restoreStormRenderVisit,visitStormBody} from "./systems/stormRenderVisit.js";

const BOWELS_DIMENSION_ID="decayed:bowels";

interface RepairRequest{player:Player;dimension:Dimension;shouldRespawn:boolean;}
const pendingRepairs=new Map<string,RepairRequest>();
const activeRepairs=new Map<string,Promise<void>>();
const initialized=new WeakMap<Player,Set<string>>();
const valid=(entity:Entity|Player|undefined|null):boolean=>{try{return !!entity?.isValid}catch{return false}};

const clearCameraFor=(player:Player):void=>{
  let attempts=0,handle=0;
  handle=scheduleInterval("respawn/camera-clear","critical",()=>{
    try{
      if(!valid(player)){clearScheduledRun(handle);return}
      player.camera.clear();attempts++;
      if(attempts>=40)clearScheduledRun(handle);
    }catch(error){clearScheduledRun(handle);reportCaughtError("respawn",`clear camera for player ${player.id}`,error,{level:"error",cooldownTicks:40})}
  },1,150);
};

const repairOnce=async({player,dimension,shouldRespawn}:RepairRequest):Promise<void>=>{
  if(!valid(player)||dimension.id===BOWELS_DIMENSION_ID||player.dimension.id===BOWELS_DIMENSION_ID)return;
  if(!restoreStormRenderVisit(player))return;
  if(player.dimension.id===BOWELS_DIMENSION_ID)return;
  if(shouldRespawn)await repairLoadedStormEncounters(dimension);
  if(!valid(player)||player.dimension.id===BOWELS_DIMENSION_ID)return;
  const targets=new Map((cache.dragons??[]).filter(isStormBodyDragon).map(entity=>[entity.id,entity]));
  for(const target of new Set([dimension,...dimensions()]))try{for(const entity of (countRuntimeOperation("entityQueries"),target.getEntities({type:"minecraft:ender_dragon"})))if(isStormBodyDragon(entity))targets.set(entity.id,entity)}catch(error){reportCaughtError("respawn","discover loaded Storm bodies",error)}
  const storms=[...targets.values()];
  const seen=initialized.get(player)??new Set<string>();initialized.set(player,seen);
  try{for(const original of storms){
    if(!valid(player)||player.dimension.id===BOWELS_DIMENSION_ID)return;
    if(!isStormBodyDragon(original)||seen.has(original.id))continue;
    const location=original.location,near=player.dimension.id===original.dimension.id&&(player.location.x-location.x)**2+(player.location.y-location.y)**2+(player.location.z-location.z)**2<=64*64;
    let complete=true;
    if(near){player.camera.setCamera("minecraft:free",{location});await system.waitTicks(20);player.camera.clear()}
    else complete=await visitStormBody(player,{id:original.id,dimension:original.dimension.id,location});
    if(complete&&valid(player)&&valid(original))seen.add(original.id);
  }
  if(shouldRespawn)for(const target of stormRenderCheckpointTargets()){
    if(!valid(player)||player.dimension.id===BOWELS_DIMENSION_ID)return;
    if(seen.has(target.id)||targets.has(target.id))continue;
    if(await visitStormBody(player,target))seen.add(target.id);
  }}finally{if(valid(player)&&player.dimension.id!==BOWELS_DIMENSION_ID)clearCameraFor(player)}
};

const runRepairQueue=async(playerId:string):Promise<void>=>{
  try{
    while(pendingRepairs.has(playerId)){
      const request=pendingRepairs.get(playerId);pendingRepairs.delete(playerId);
      if(request)await repairOnce(request);
    }
  }finally{activeRepairs.delete(playerId)}
};

export const fixStormDistance=(player:Player,dimension:Dimension,shouldRespawn=false):Promise<void>=>{
  if(!player||!dimension)return Promise.reject(new TypeError("fixStormDistance requires a valid Player and Dimension"));
  if(dimension.id===BOWELS_DIMENSION_ID||player.dimension.id===BOWELS_DIMENSION_ID||isStormRenderVisit(player))return Promise.resolve();
  const playerId=player.id;
  pendingRepairs.set(playerId,{player,dimension,shouldRespawn});
  const active=activeRepairs.get(playerId);if(active)return active;
  const runner=runRepairQueue(playerId);activeRepairs.set(playerId,runner);return runner;
};

export const getStormRepairDiagnostics=()=>({active:activeRepairs.size,pending:pendingRepairs.size});

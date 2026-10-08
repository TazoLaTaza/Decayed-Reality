import { countRuntimeOperation } from "./core/RuntimePerformance.js";
import { isStormBodyDragon } from "./core/stormIdentity.js";
import { system } from "@minecraft/server";
import type { Dimension, Entity, Player } from "@minecraft/server";
import { clearScheduledRun, scheduleInterval } from "./core/Scheduler.js";
import { reportCaughtError } from "./core/diagnostics.js";

interface RepairRequest{player:Player;dimension:Dimension;shouldRespawn:boolean;}
const pendingRepairs=new Map<string,RepairRequest>();
const activeRepairs=new Map<string,Promise<void>>();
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

const refreshStorm=(entity:Entity):void=>{
  entity.teleport(entity.location,{rotation:entity.getRotation(),keepVelocity:true});
};

const repairOnce=async({player,dimension,shouldRespawn}:RepairRequest):Promise<void>=>{
  if(!valid(player))return;
  const storms=(countRuntimeOperation("entityQueries"),dimension.getEntities({type:"minecraft:ender_dragon",families:["main_wither_storm"]}));
  if(storms.length===0)return;
  for(let index=0;index<storms.length;index++){
    const original=storms[index];if(!isStormBodyDragon(original)||!valid(player))continue;
    const cameraLocation=original.location;
    if(shouldRespawn){refreshStorm(original);await system.waitTicks(3);if(!valid(player))return}
    player.camera.setCamera("minecraft:free",{location:cameraLocation});
    if(index===storms.length-1)clearCameraFor(player);else await system.waitTicks(1);
  }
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
  const playerId=player.id;
  pendingRepairs.set(playerId,{player,dimension,shouldRespawn});
  const active=activeRepairs.get(playerId);if(active)return active;
  const runner=runRepairQueue(playerId);activeRepairs.set(playerId,runner);return runner;
};

export const getStormRepairDiagnostics=()=>({active:activeRepairs.size,pending:pendingRepairs.size});

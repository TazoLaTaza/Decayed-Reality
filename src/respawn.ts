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

const respawnStorm=(entity:Entity):Entity=>{
  const location=entity.location,dimension=entity.dimension;
  const procedural=entity.hasComponent("minecraft:is_stunned");
  const scaleX=entity.getProperty("decayed:proc_scale_x"),scaleY=entity.getProperty("decayed:proc_scale_y"),scaleZ=entity.getProperty("decayed:proc_scale_z");
  const skinId=entity.getComponent("minecraft:skin_id")?.value??1;
  const variant=entity.getComponent("minecraft:variant")?.value??1;
  const markVariant=entity.getComponent("minecraft:mark_variant")?.value??0;
  const replacement=dimension.spawnEntity("minecraft:ender_dragon",location);
  try{
    const eventId=skinId===1?"wither_storm_entity_respawn":skinId===2?"play_dead":"devour_phase1";
    replacement.triggerEvent(`decayed:${eventId}`);
    if(variant!==1&&variant<13)replacement.triggerEvent(`decayed:phase${(variant-1)/10+4+(variant>6?0.4:0)}`);
    if(variant>16)replacement.triggerEvent(`decayed:respawn_devour_phase${variant-15}`);
    replacement.triggerEvent(`devour:debris_vortex_level${markVariant}`);
    if(procedural){
      replacement.triggerEvent("decayed:procedural_evolve_on");
      if(typeof scaleX==="number")replacement.setProperty("decayed:proc_scale_x",scaleX);
      if(typeof scaleY==="number")replacement.setProperty("decayed:proc_scale_y",scaleY);
      if(typeof scaleZ==="number")replacement.setProperty("decayed:proc_scale_z",scaleZ);
    }
  }catch(error){try{if(valid(replacement))replacement.remove()}catch(cleanupError){reportCaughtError("respawn","rollback incomplete replacement storm",cleanupError,{level:"error"})}throw error}
  // Only destroy the original after its replacement is completely configured.
  if(valid(entity)){try{entity.kill()}finally{if(valid(entity))entity.remove()}}
  return replacement;
};

const repairOnce=async({player,dimension,shouldRespawn}:RepairRequest):Promise<void>=>{
  if(!valid(player))return;
  const severed=dimension.getEntities({type:"minecraft:ender_dragon",families:["wither_storm_body"]}).filter(entity=>[14,15].includes(entity.getComponent("minecraft:variant")?.value??0));
  const storms=dimension.getEntities({type:"minecraft:ender_dragon",families:["main_wither_storm"]});
  if(storms.length===0)return;
  for(const entity of severed)if(valid(entity)){try{entity.kill()}finally{if(valid(entity))entity.remove()}}
  for(let index=0;index<storms.length;index++){
    const original=storms[index];if(!valid(original)||!valid(player))continue;
    const cameraLocation=original.location;
    if(shouldRespawn){respawnStorm(original);await system.waitTicks(3);if(!valid(player))return}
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

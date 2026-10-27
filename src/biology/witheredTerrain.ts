import {system} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {getSchedulerHealth,scheduleInterval} from "../core/Scheduler.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {queueTerrainCorruption} from "../content/tainted.js";
import {distanceSquared,sicknessMobTypes} from "./rules.js";

const types=new Set([...sicknessMobTypes.values(),"decayed:withered_human"]),tracked=new Map<string,Entity>(),next=new WeakMap<Entity,number>(),hurtAt=new WeakMap<Entity,number>();
let cursor=0;
export const enrollWitheredTerrain=(entity:Entity):void=>{if(entity.isValid&&types.has(entity.typeId)&&tracked.size<256)tracked.set(entity.id,entity);};
const queue=(entity:Entity,radius:number):boolean=>{const p=entity.location;return queueTerrainCorruption(entity.dimension,{x:p.x,y:Math.floor(p.y)-1,z:p.z},radius,true);};
export const witheredTerrainHurt=(entity:Entity):void=>{
 if(!entity.isValid||!types.has(entity.typeId)||getSchedulerHealth().pressure>=2||(hurtAt.get(entity)??-Infinity)+40>system.currentTick)return;
 enrollWitheredTerrain(entity);
 try{if(queue(entity,2))hurtAt.set(entity,system.currentTick);}catch(error){reportCaughtError("biology/witheredTerrain","queue wounded trail",error);}
};
scheduleInterval("biology/witheredTerrain","background",()=>{
 if(getSchedulerHealth().pressure>=2)return;
 const entities=[...tracked.values()];
 for(let i=0;i<Math.min(8,entities.length);i++){
  const entity=entities[cursor++%entities.length];
  try{
   if(!entity.isValid){tracked.delete(entity.id);continue;}
   if((next.get(entity)??0)>system.currentTick||!(cache.players??[]).some(player=>player.isValid&&player.dimension.id===entity.dimension.id&&distanceSquared(player.location,entity.location)<=48*48))continue;
   const velocity=entity.getVelocity(),running=entity.isSprinting||Math.hypot(velocity.x,velocity.z)>.12,moving=Math.hypot(velocity.x,velocity.z)>.02;
   if(queue(entity,running?1:0))next.set(entity,system.currentTick+(running?10:moving?40:100));
  }catch(error){reportCaughtError("biology/witheredTerrain","queue movement trail",error,{cooldownTicks:100});}
 }
},10);

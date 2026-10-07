import { BlockPermutation,system } from "@minecraft/server";
import type { Dimension,Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { safeStormAttackBlock } from "./stormTentacleCombat.js";
import type { StormAttack } from "./stormTentacleCombat.js";
type Volume={point:Vector3;normal:Vector3;radius:number;depth:number};
type Job={stormId:string;dimension:Dimension;attack:StormAttack;volumes:Volume[];volume:number;cursor:number;seen:Set<string>;removed:number;limit:number;until:number};
const jobs:Job[]=[];let air:BlockPermutation|undefined,cursor=0,lastTick=-1;
export const STORM_GIANT_EFFECTS={contacts:0,destroyedBlocks:0,queued:0,completed:0,expired:0,probes:0,pending:0};
export const queueGiantDestruction=(stormId:string,dimension:Dimension,attack:StormAttack,point:Vector3,normal:Vector3,radius:number,depth:number,limit:number,sweep:Vector3[]=[])=>{
 if(jobs.length>=128||!Number.isFinite(radius+depth)||radius<=0||depth<=0){attack.effectsFailure="destruction queue unavailable";return false;}
 const volumes=[point,...sweep.slice(-5)].map(p=>({point:{x:p.x-normal.x*.5,y:p.y-normal.y*.5,z:p.z-normal.z*.5},normal:{...normal},radius:Math.min(10,radius),depth:Math.min(8,depth)}));
 jobs.push({stormId,dimension,attack,volumes,volume:0,cursor:0,seen:new Set(),removed:0,limit:Math.min(512,Math.max(0,limit)),until:system.currentTick+600});attack.effectsPending=(attack.effectsPending??0)+1;STORM_GIANT_EFFECTS.queued++;STORM_GIANT_EFFECTS.pending=jobs.length;return true;
};
const setting=(key:string,fallback:number,max:number)=>{const value=Number(Config.get("tentacles.contact."+key,fallback));return Number.isFinite(value)?Math.max(0,Math.min(max,value)):fallback;};
export const runGiantDestruction=()=>{
 if(lastTick===system.currentTick)return;lastTick=system.currentTick;let writes=Math.floor(setting("blocks_per_tick",24,64)),probes=256,scans=1024;const perStorm=new Map<string,number>(),stormLimit=Math.floor(setting("blocks_per_storm",8,64));
 while(jobs.length&&scans-->0&&probes>0&&writes>0){
  cursor%=jobs.length;const job=jobs[cursor++];if(job.until<system.currentTick||job.volume>=job.volumes.length||job.removed>=job.limit||(job.attack.destroyedBlocks??0)>=job.limit){
   jobs.splice(jobs.indexOf(job),1);job.attack.effectsPending=Math.max(0,(job.attack.effectsPending??1)-1);if(job.until<system.currentTick){job.attack.effectsFailure="destruction completion timed out";STORM_GIANT_EFFECTS.expired++;}else STORM_GIANT_EFFECTS.completed++;continue;
  }
  if((perStorm.get(job.stormId)??0)>=stormLimit){if(jobs.every(j=>(perStorm.get(j.stormId)??0)>=stormLimit))break;continue;}
  const v=job.volumes[job.volume],extent=Math.ceil(Math.max(v.radius,v.depth)),side=extent*2+1,n=job.cursor++;if(n>=side**3){job.volume++;job.cursor=0;continue;}
  const p={x:Math.floor(v.point.x)+n%side-extent,y:Math.floor(v.point.y)+Math.floor(n/side)%side-extent,z:Math.floor(v.point.z)+Math.floor(n/(side*side))-extent},dx=p.x+.5-v.point.x,dy=p.y+.5-v.point.y,dz=p.z+.5-v.point.z,signed=dx*v.normal.x+dy*v.normal.y+dz*v.normal.z,lateral=Math.max(0,dx*dx+dy*dy+dz*dz-signed*signed);
  if(lateral/(v.radius*v.radius)+signed*signed/(v.depth*v.depth)>1)continue;const key=p.x+","+p.y+","+p.z;if(job.seen.has(key))continue;job.seen.add(key);probes--;STORM_GIANT_EFFECTS.probes++;
  try{if(p.y<job.dimension.heightRange.min||p.y>=job.dimension.heightRange.max||!job.dimension.isChunkLoaded(p))continue;const block=job.dimension.getBlock(p);if(Config.get<boolean>("tentacles.contact.enabled",true)===false||!safeStormAttackBlock(block))continue;air??=BlockPermutation.resolve("minecraft:air");block!.setPermutation(air);writes--;job.removed++;job.attack.destroyedBlocks=(job.attack.destroyedBlocks??0)+1;STORM_GIANT_EFFECTS.destroyedBlocks++;perStorm.set(job.stormId,(perStorm.get(job.stormId)??0)+1);}catch(error){job.attack.effectsFailure=String(error);reportCaughtError("stormGiantImpact","destroy committed impact block",error,{cooldownTicks:100});}
 }
 STORM_GIANT_EFFECTS.pending=jobs.length;
};

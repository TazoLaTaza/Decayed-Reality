import { system,world } from "@minecraft/server";
import type { Block,Dimension,Entity,Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { canStormDestroy } from "./stormBlockRules.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleNextTick } from "../core/Scheduler.js";
import type { StormAttack } from "./stormTentacleCombat.js";
import { FALLING_EXPLOSION_STATS } from "../falling_block/explosionDiagnostics.js";
export const safeStormAttackBlock=(block:Block|undefined)=>{
 if(!block||block.isValid===false||block.isAir||block.typeId==="minecraft:air"||block.isLiquid||!canStormDestroy(block)||block.typeId==="minecraft:bedrock")return false;
 return !/chest|barrel|shulker|furnace|hopper|dispenser|dropper|sign|spawner|command_block|structure_block/.test(block.typeId)&&!block.getComponent?.("minecraft:inventory");
};
export const STORM_TERRAIN_EFFECTS={contacts:0,tipContacts:0,distalContacts:0,destroyedBlocks:null as number|null,affectedBlocks:0,candidateBlocks:0,queued:0,completed:0,expired:0,probes:0,pending:0,peakPending:0,pendingTrajectories:0,active:0,peakActive:0,attempts:0,fullAttempts:0,miniAttempts:0,spawned:0,miniSpawned:0,miniCompleted:0,failures:0,fullFailures:0,miniFailures:0,lastError:"",impacts:0,rejected:0,probeMs:0,peakProbeMs:0,processingMs:0,peakProcessingMs:0};
type Job={stormId:string;dimension:Dimension;attack:StormAttack;point:Vector3;until:number;reward?:(entity:Entity)=>void};
const jobs:Job[]=[],active=new Map<string,Job>();
const completedSources=new Map<string,number>();
const miniSources=new Map<string,number>(),nextStormSpawn=new Map<string,number>();
type Body={center:Vector3;axes:Vector3[]};
type Sweep={stormId:string;dimension:Dimension;attack:StormAttack;previous:Vector3[];next:Vector3[];radius:number;body?:Body;indices:number[];index:number;step:number;offset:number;until:number;blocked?:boolean};
const sweeps:Sweep[]=[],offsets=[{x:0,y:0,z:0},{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:-1,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}];
let tick=-1,spawns=0,probes=0;
const setting=(key:string,fallback:number,max:number)=>{const value=Number(Config.get("tentacles.explosions."+key,fallback));return Number.isFinite(value)?Math.max(0,Math.min(max,value)):fallback;};
const enabled=()=>Config.get<boolean>("tentacles.contact.enabled",true)!==false;
const loaded=(dimension:Dimension,p:Vector3)=>{try{return Number.isFinite(p.x+p.y+p.z)&&p.y>=dimension.heightRange.min&&p.y<dimension.heightRange.max&&dimension.isChunkLoaded(p);}catch{return false;}};
const distance=(a:Vector3,b:Vector3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const begin=()=>{if(tick!==system.currentTick){tick=system.currentTick;spawns=probes=0;STORM_TERRAIN_EFFECTS.probeMs=0;}};
export const queueStormTerrainExplosion=(stormId:string,dimension:Dimension,attack:StormAttack,point:Vector3)=>{
 if(!enabled()||!loaded(dimension,point)||attack.stage==="cancelled"&&!attack.committed)return false;
 const contacts=attack.terrainExplosionContacts??=[],spacing=Math.max(.5,setting("spacing",6,12)),length=Number.isFinite(attack.sweptTrajectoryLength)?attack.sweptTrajectoryLength!:0;
 const limit=Math.min(setting("max_per_attack",12,64),Math.max(1,Math.ceil(length/spacing)+({smack:4,slam:1,stab:3}[attack.kind])));
 const reason=contacts.length>=limit?"explosion attack limit":contacts.some(p=>distance(p,point)<spacing)?"explosion spacing":system.currentTick<(attack.terrainExplosionNextTick??0)?"explosion cooldown":jobs.filter(j=>j.stormId===stormId&&!j.reward).length>=setting("pending_per_storm",16,64)?"explosion storm queue limit":jobs.length>=128?"explosion queue limit":undefined;
 if(reason){attack.rejections??={};attack.rejections[reason]=(attack.rejections[reason]??0)+1;STORM_TERRAIN_EFFECTS.rejected++;return false;}
 attack.terrainExplosionContacts??=[];attack.terrainExplosionContacts.push({...point});attack.terrainExplosionNextTick=system.currentTick+Math.floor(setting("cooldown_ticks",0,40));attack.terrainExplosionsRequested=(attack.terrainExplosionsRequested??0)+1;
 attack.effectsPending=(attack.effectsPending??0)+1;jobs.push({stormId,dimension,attack,point:{...point},until:system.currentTick+100});STORM_TERRAIN_EFFECTS.queued++;STORM_TERRAIN_EFFECTS.pending=jobs.length;STORM_TERRAIN_EFFECTS.peakPending=Math.max(STORM_TERRAIN_EFFECTS.peakPending,jobs.length);return true;
};
export const queueStormContactExplosion=(stormId:string,dimension:Dimension,point:Vector3)=>{
 const pose={yaw:0,pitch:0,curl:0,extension:1};
 const attack:StormAttack={source:"procedural contact",kind:"smack",stage:"impact",started:system.currentTick,dimension:dimension.id,point:{...point},normal:{x:0,y:1,z:0},origin:{...point},rotation:{x:0,y:0},windup:pose,strike:pose,solverError:0,impactValid:true,committed:true,explosionsRequested:1,explosionsSpawned:0,explosionsCompleted:0,growthAwarded:0,executionMs:0};
 return queueStormTerrainExplosion(stormId,dimension,attack,point);
};
export const queueStormRewardExplosions=(stormId:string,dimension:Dimension,attack:StormAttack,points:Vector3[],reward:(entity:Entity)=>void)=>{
 if(jobs.length+points.length>128||points.length!==3||!points.every(p=>loaded(dimension,p)))return false;
 for(const point of points)jobs.push({stormId,dimension,attack,point:{...point},until:system.currentTick+100,reward});
 attack.effectsPending=(attack.effectsPending??0)+points.length;STORM_TERRAIN_EFFECTS.pending=jobs.length;return true;
};
export const runStormTerrainExplosions=()=>{
 begin();const at=Date.now(),budget=Math.floor(setting("per_tick",2,8));
 for(let i=jobs.length-1;i>=0;i--)if(jobs[i].until<system.currentTick||!enabled()){const job=jobs.splice(i,1)[0];job.attack.effectsPending=Math.max(0,(job.attack.effectsPending??1)-1);job.attack.effectsFailure="queued explosion expired or disabled";if(job.reward)job.attack.failure="mini explosion expired or disabled";STORM_TERRAIN_EFFECTS.expired++;}
 for(let i=sweeps.length-1;i>=0;i--)if(sweeps[i].until<system.currentTick||!enabled())sweeps.splice(i,1);
 processSweeps();
 for(const[id,until]of completedSources)if(until<system.currentTick)completedSources.delete(id);
 for(const[id,until]of miniSources)if(until<system.currentTick)miniSources.delete(id);
 for(const[id,until]of nextStormSpawn)if(until<system.currentTick)nextStormSpawn.delete(id);
 for(const[id,job]of active)if(job.until<system.currentTick){active.delete(id);job.attack.effectsFailure="terrain explosion completion timed out";STORM_TERRAIN_EFFECTS.expired++;}
 while(jobs.length&&spawns<budget){
  const index=jobs.findIndex(j=>j.reward?miniSources.size<128:active.size<setting("active_global",16,64)&&system.currentTick>=(nextStormSpawn.get(j.stormId)??0)&&Array.from(active.values()).filter(a=>a.stormId===j.stormId).length<setting("active_per_storm",4,16));
  if(index<0)break;
  const job=jobs.splice(index,1)[0],a=job.attack;a.effectsPending=Math.max(0,(a.effectsPending??1)-1);
  if(job.until<system.currentTick||!enabled()||!loaded(job.dimension,job.point)||a.stage==="cancelled"&&!a.committed){STORM_TERRAIN_EFFECTS.expired++;a.effectsFailure="terrain explosion expired, disabled or unloaded";continue;}
  spawns++;STORM_TERRAIN_EFFECTS.attempts++;a.explosionSpawnAttempts=(a.explosionSpawnAttempts??0)+1;
  if(job.reward)STORM_TERRAIN_EFFECTS.miniAttempts++;else{STORM_TERRAIN_EFFECTS.fullAttempts++;nextStormSpawn.set(job.stormId,system.currentTick+Math.floor(setting("storm_interval_ticks",4,40)));}
  try{
   const entity=job.dimension.spawnEntity(job.reward?"decayed:storm_explosion_mini":"decayed:storm_explosion",job.point,{spawnEvent:job.reward?"decayed:tentacle_reward":"decayed:tentacle_impact"});
   if(job.reward){try{job.reward(entity);}catch(error){entity.remove();throw error;}miniSources.set(entity.id,system.currentTick+100);STORM_TERRAIN_EFFECTS.miniSpawned++;a.explosionsSpawned++;a.explosionsSpawnedTotal=(a.explosionsSpawnedTotal??0)+1;}
   else{active.set(entity.id,job);STORM_TERRAIN_EFFECTS.spawned++;a.terrainExplosionsSpawned=(a.terrainExplosionsSpawned??0)+1;if(a.kind!=="stab"){a.explosionsSpawned++;a.explosionsSpawnedTotal=(a.explosionsSpawnedTotal??0)+1;}}
  }catch(error){a.effectsFailure=String(error);STORM_TERRAIN_EFFECTS.failures++;if(job.reward)STORM_TERRAIN_EFFECTS.miniFailures++;else STORM_TERRAIN_EFFECTS.fullFailures++;STORM_TERRAIN_EFFECTS.lastError=String(error);if(job.reward)a.failure="mini explosion spawn failed";reportCaughtError("stormTerrainExplosions","spawn terrain impact",error,{cooldownTicks:100});}
 }
 STORM_TERRAIN_EFFECTS.pending=jobs.length;STORM_TERRAIN_EFFECTS.active=active.size;STORM_TERRAIN_EFFECTS.peakActive=Math.max(STORM_TERRAIN_EFFECTS.peakActive,active.size);STORM_TERRAIN_EFFECTS.processingMs=Date.now()-at;STORM_TERRAIN_EFFECTS.peakProcessingMs=Math.max(STORM_TERRAIN_EFFECTS.peakProcessingMs,STORM_TERRAIN_EFFECTS.processingMs);
};
world.beforeEvents.explosion.subscribe(event=>{const job=event.source&&active.get(event.source.id);if(!job)return;try{if(!enabled()){event.cancel=true;return;}const blocks=event.getImpactedBlocks();STORM_TERRAIN_EFFECTS.candidateBlocks+=blocks.length;event.setImpactedBlocks(blocks.slice(0,256).filter(safeStormAttackBlock).slice(0,128));}catch(error){event.cancel=true;job.attack.effectsFailure="terrain explosion safety failed";reportCaughtError("stormTerrainExplosions","filter terrain impact",error,{cooldownTicks:100});}});
world.afterEvents.explosion.subscribe(event=>{const id=event.source?.id;if(id&&miniSources.delete(id))STORM_TERRAIN_EFFECTS.miniCompleted++;const job=id&&active.get(id);if(!job)return;STORM_TERRAIN_EFFECTS.affectedBlocks+=event.getImpactedBlocks().length;job.attack.terrainExplosionsCompleted=(job.attack.terrainExplosionsCompleted??0)+1;if(job.attack.kind!=="stab")job.attack.explosionsCompleted++;STORM_TERRAIN_EFFECTS.impacts++;STORM_TERRAIN_EFFECTS.completed++;active.delete(id!);completedSources.set(id!,system.currentTick+2);});
world.beforeEvents.entityHurt.subscribe(event=>{const id=event.damageSource.damagingEntity?.id??event.damageSource.damagingProjectile?.id;if(id&&(active.has(id)||completedSources.has(id)))event.cancel=true;});
world.afterEvents.entityRemove.subscribe(event=>{const id=event.removedEntityId;if(!active.has(id))return;scheduleNextTick("systems/stormTerrainExplosions","gameplay",()=>{const job=active.get(id);if(!job)return;active.delete(id);job.attack.effectsFailure="terrain explosion removed before impact";job.attack.explosionsRemovedEarly=(job.attack.explosionsRemovedEarly??0)+1;});});
const contact=(s:Sweep,from:Vector3,to:Vector3)=>{
 if(!loaded(s.dimension,from)||!loaded(s.dimension,to))return;probes++;STORM_TERRAIN_EFFECTS.probes++;const at=Date.now();
 try{
  const span=distance(from,to),hit=span>.02?s.dimension.getBlockFromRay(from,{x:(to.x-from.x)/span,y:(to.y-from.y)/span,z:(to.z-from.z)/span},{maxDistance:span,includeLiquidBlocks:false,includePassableBlocks:false}):undefined;
  const block=hit?.block??s.dimension.getBlock(to);if(!safeStormAttackBlock(block)){if(hit)s.blocked=true;return;}
  const p=hit?{x:hit.block.location.x+hit.faceLocation.x,y:hit.block.location.y+hit.faceLocation.y,z:hit.block.location.z+hit.faceLocation.z}:to;
  if(s.body&&Math.hypot(...s.body.axes.map(axis=>((p.x-s.body!.center.x)*axis.x+(p.y-s.body!.center.y)*axis.y+(p.z-s.body!.center.z)*axis.z)/(axis.x**2+axis.y**2+axis.z**2)/.5))<1)return;
  s.attack.terrainContactCount=(s.attack.terrainContactCount??0)+1;STORM_TERRAIN_EFFECTS.contacts++;if(s.indices[s.index]===s.next.length-1)STORM_TERRAIN_EFFECTS.tipContacts++;else STORM_TERRAIN_EFFECTS.distalContacts++;
  if(queueStormTerrainExplosion(s.stormId,s.dimension,s.attack,p)){s.attack.terrainContactPosition={...p};return p;}
 }catch(error){s.attack.effectsFailure=String(error);reportCaughtError("stormTerrainExplosions","sample terrain trajectory",error,{cooldownTicks:100});}finally{STORM_TERRAIN_EFFECTS.probeMs+=Date.now()-at;STORM_TERRAIN_EFFECTS.peakProbeMs=Math.max(STORM_TERRAIN_EFFECTS.peakProbeMs,STORM_TERRAIN_EFFECTS.probeMs);}
};
const processSweeps=()=>{
 const budget=Math.floor(setting("probes_per_tick",64,128));let scans=128;
 while(sweeps.length&&probes<budget&&scans-->0){
  const s=sweeps.shift()!;if(s.blocked||s.until<system.currentTick||!enabled()||s.attack.stage==="cancelled"&&!s.attack.committed)continue;
  const i=s.indices[s.index],a=s.previous[i],b=s.next[i],steps=Math.min(64,Math.max(1,Math.ceil(distance(a,b)/Math.max(.5,setting("spacing",4,12))))),offset=offsets[s.offset];
  const point=(t:number)=>({x:a.x+(b.x-a.x)*t+offset.x*s.radius,y:a.y+(b.y-a.y)*t+offset.y*s.radius,z:a.z+(b.z-a.z)*t+offset.z*s.radius});
  contact(s,point(s.step/steps),point((s.step+1)/steps));
  if(++s.step>=steps){s.step=0;if(++s.offset>=offsets.length){s.offset=0;s.index++;}}
  if(!s.blocked&&s.index<s.indices.length)sweeps.push(s);
 }
 STORM_TERRAIN_EFFECTS.pendingTrajectories=sweeps.length;
};
export const sampleStormTerrainTrajectory=(stormId:string,dimension:Dimension,attack:StormAttack,previous:Vector3[]|undefined,next:Vector3[],radius:number,body?:Body)=>{
 begin();if(!enabled()||!previous||previous.length!==next.length||next.length<2||![...previous,...next].every(p=>Number.isFinite(p.x+p.y+p.z))||!Number.isFinite(radius)||radius<0||attack.stage==="preparing"||attack.stage==="cancelled"||attack.kind==="stab"&&!attack.committed)return;
 const start=attack.kind==="smack"?Math.min(next.length-1,Math.max(3,next.length-4)):next.length-1,tip=next.length-1;
 attack.tipPosition={...next[tip]};attack.sweptTrajectoryLength=(attack.sweptTrajectoryLength??0)+Math.max(...next.slice(start).map((p,i)=>distance(previous[start+i],p)));
 const sweep:Sweep={stormId,dimension,attack,previous:previous.map(p=>({...p})),next:next.map(p=>({...p})),radius,body,indices:[tip,...Array.from({length:next.length-start-1},(_,i)=>start+i)],index:0,step:0,offset:0,until:system.currentTick+100};
 if(sweeps.length<64&&sweeps.filter(s=>s.attack===attack).length<2)sweeps.push(sweep);else{attack.rejections??={};attack.rejections["trajectory queue limit"]=(attack.rejections["trajectory queue limit"]??0)+1;}
 STORM_TERRAIN_EFFECTS.pendingTrajectories=sweeps.length;
 return probes<Math.floor(setting("probes_per_tick",64,128))?contact(sweep,previous[tip],next[tip]):undefined;
};
export const stormTerrainExplosionDiagnostic=(attack:StormAttack|undefined)=>({kind:attack?.kind??null,tip:attack?.tipPosition??null,contact:attack?.terrainContactPosition??null,sweptLength:attack?.sweptTrajectoryLength??0,contacts:attack?.terrainContactCount??0,requested:attack?.terrainExplosionsRequested??0,attempts:attack?.explosionSpawnAttempts??0,spawned:attack?.terrainExplosionsSpawned??0,impacts:attack?.terrainExplosionsCompleted??0,rejections:attack?.rejections??{},pending:attack?.effectsPending??0,active:STORM_TERRAIN_EFFECTS.active,pendingTrajectories:STORM_TERRAIN_EFFECTS.pendingTrajectories,blocksDestroyed:null,lastSpawnError:attack?.effectsFailure??null,shared:STORM_TERRAIN_EFFECTS,falling:FALLING_EXPLOSION_STATS,processingMs:STORM_TERRAIN_EFFECTS.processingMs});

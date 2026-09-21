import { BlockPermutation, system } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { registerTickTask } from "../ticking/TickBus.js";
import { Config } from "../customComponents/config.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { canStormDestroy, getStormBlockFilters } from "./stormBlockRules.js";
import { getTentacleActionValues } from "./tentacleControl.js";
import type { TentacleChannel } from "./tentacleControl.js";
import { contactForm, contactPoint, contactProfiles, ownerIsAttacking } from "./tentacleContactProfiles.js";
import type { ContactProfile } from "./tentacleContactProfiles.js";

type OwnerState={mode:number;start:number;sample:number;last:number};
type StormState={owners:Map<string,OwnerState>;idleCursor:number;attackCursor:number;seen:number};
type Obstruction={storm:Entity;owner?:TentacleChannel;start:Vector3;target:Vector3;expires:number;step:number};
type Frame={storm:Entity;state:StormState;profiles:ContactProfile[];modes:number[]};
type ContactConfig=ReturnType<typeof readConfig>;
export type ContactStats={owners:number;attackOwners:number;idleOwners:number;probes:number;reads:number;removed:number;perStorm:Record<string,number>};
const states=new Map<string,StormState>(),obstructions=new Map<string,Obstruction>(),recent=new Map<string,number>();
let stormCursor=0,obstructionCursor=0,lastTick=-1,air:BlockPermutation|undefined,nextConfig=-1,config:ContactConfig;
const number=(key:string,fallback:number,min:number,max:number)=>{const value=Number(Config.get(`tentacles.contact.${key}`,fallback));return Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;};
const readConfig=()=>({enabled:Config.get<boolean>("tentacles.contact.enabled",true)!==false,idle:Math.floor(number("idle_probes_per_tick",2,0,4)),attack:Math.floor(number("attack_probes_per_tick",4,0,8)),blocks:Math.floor(number("blocks_per_tick",24,0,64)),perStorm:Math.floor(number("blocks_per_storm",8,0,16)),idleRadius:number("idle_radius_scale",1,0.25,2),attackRadius:number("attack_radius_scale",2,0.25,2),pressureScale:number("pressure_scale",0.5,0.1,0.75),distance:number("player_distance",256,0,1024)});
const settings=()=>{if(!config||system.currentTick>=nextConfig){config=readConfig();nextConfig=system.currentTick+40;}return config;};
const distance=(a:Vector3,b:Vector3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const loaded=(dimension:Dimension,p:Vector3)=>{
 if(p.y<dimension.heightRange.min||p.y>=dimension.heightRange.max)return false;
 const key=`unloaded:${dimension.id}:${Math.floor(p.x/16)}:${Math.floor(p.z/16)}`;
 if((recent.get(key)??-1)>system.currentTick)return false;
 if(dimension.isChunkLoaded(p))return true;
 recent.set(key,system.currentTick+20);return false;
};
const nearPlayer=(storm:Entity,cutoff:number)=>!cutoff||(cache.players??[]).some(p=>p.isValid&&p.dimension.id===storm.dimension.id&&distance(p.location,storm.location)<=cutoff);

export const selectContactOwner=(storm:Entity,target:Vector3):TentacleChannel|undefined=>{
 const form=contactForm(storm);if(!form)return;
 const profiles=contactProfiles(form).filter(p=>p.slot<7),yaw=storm.getRotation().y;
 return profiles.sort((a,b)=>distance(contactPoint(storm.location,yaw,a,system.currentTick,30,0.65),target)-distance(contactPoint(storm.location,yaw,b,system.currentTick,30,0.65),target))[0]?.owner;
};
export const queueTentacleObstruction=(storm:Entity,start:Vector3,target:Vector3,owner?:TentacleChannel):boolean=>{
 if(![start.x,start.y,start.z,target.x,target.y,target.z].every(Number.isFinite))return false;
 if(storm.typeId==="minecraft:ender_dragon"&&!owner)return false;
 const key=`${storm.id}:${owner??"commanded"}`;
 if(obstructions.has(key)||obstructions.size>=64)return false;
 obstructions.set(key,{storm,owner,start:{...start},target:{...target},expires:system.currentTick+40,step:0});
 return true;
};
const emptyStats=():ContactStats=>({owners:0,attackOwners:0,idleOwners:0,probes:0,reads:0,removed:0,perStorm:{}});
export const runTentacleContact=(tick:number,pressure:number):ContactStats=>{
 const stats=emptyStats(),cfg=settings();
 if(lastTick===tick)return stats;lastTick=tick;
 if(!cfg.enabled){obstructions.clear();return stats;}
 const level=Math.max(0,Math.min(3,pressure)),scale=level?cfg.pressureScale**level:1;
 const blockLimit=Math.floor(cfg.blocks*scale),stormLimit=Math.min(cfg.perStorm,blockLimit),attackLimit=Math.max(cfg.attack?1:0,Math.floor(cfg.attack*scale));
 const idleLimit=level>=2?0:Math.floor(cfg.idle*scale),probeLimit=12,readLimit=96,filters=getStormBlockFilters();
 if(!blockLimit||!stormLimit)return stats;
 const perStormProbes=new Map<string,number>();
 let effects=0;
 const canProbe=(storm:Entity)=>stats.probes<probeLimit&&stats.reads<readLimit&&stats.removed<blockLimit&&(stats.perStorm[storm.id]??0)<stormLimit&&(perStormProbes.get(storm.id)??0)<6;
 const removeContact=(storm:Entity,point:Vector3,radius:number)=>{
  let effect:Vector3|undefined;
  const offsets:Vector3[]=[{x:0,y:0,z:0},{x:radius,y:0,z:0},{x:-radius,y:0,z:0},{x:0,y:radius,z:0},{x:0,y:-radius,z:0},{x:0,y:0,z:radius},{x:0,y:0,z:-radius}];
  for(const offset of offsets){
   if(stats.reads>=readLimit||stats.removed>=blockLimit||(stats.perStorm[storm.id]??0)>=stormLimit)break;
   const p={x:Math.floor(point.x+offset.x),y:Math.floor(point.y+offset.y),z:Math.floor(point.z+offset.z)},key=`${storm.dimension.id}:${p.x}:${p.y}:${p.z}`;
   if((recent.get(key)??-1)>tick)continue;
   recent.set(key,tick+10);
   if(!loaded(storm.dimension,p))continue;
   stats.reads++;
   const block=storm.dimension.getBlock(p);if(!canStormDestroy(block,filters))continue;
   air??=BlockPermutation.resolve("minecraft:air");block!.setPermutation(air);stats.removed++;stats.perStorm[storm.id]=(stats.perStorm[storm.id]??0)+1;
   effect??={x:p.x+0.5,y:p.y+0.5,z:p.z+0.5};
  }
  const key=`effect:${storm.id}`;
  if(effect&&effects<4&&(recent.get(key)??-1)<=tick){
   recent.set(key,tick+10);effects++;
   try{storm.dimension.spawnEntity("decayed:storm_explosion",effect,{spawnEvent:"decayed:contact_effect"});}catch(error){reportCaughtError("systems/tentacleContact","spawn contact explosion effect",error,{cooldownTicks:100});}
  }
 };
 const probe=(storm:Entity,from:Vector3,to:Vector3,radius:number)=>{
  if(!canProbe(storm))return;
  stats.probes++;perStormProbes.set(storm.id,(perStormProbes.get(storm.id)??0)+1);
  const length=distance(from,to);if(!Number.isFinite(length)||length>8||length<0.01)return;
  const midpoint={x:(from.x+to.x)/2,y:(from.y+to.y)/2,z:(from.z+to.z)/2};
  // Short segments plus three chunk guards avoid repeatedly probing unloaded terrain.
  if(!loaded(storm.dimension,from)||!loaded(storm.dimension,midpoint)||!loaded(storm.dimension,to))return;
  const key=`ray:${storm.dimension.id}:${Math.floor(from.x)}:${Math.floor(from.y)}:${Math.floor(from.z)}:${Math.floor(to.x)}:${Math.floor(to.y)}:${Math.floor(to.z)}`;
  if((recent.get(key)??-1)>tick)return;recent.set(key,tick+4);
  const direction={x:(to.x-from.x)/length,y:(to.y-from.y)/length,z:(to.z-from.z)/length};
  const hit=storm.dimension.getBlockFromRay(from,direction,{maxDistance:length,includeLiquidBlocks:filters.eatLiquids,includePassableBlocks:true});
  if(hit)removeContact(storm,hit.block.location,radius);
 };
 const frames:Frame[]=[],dragons=cache.dragons??[];
 for(let i=0;i<Math.min(dragons.length,8);i++){
  const storm=dragons[(stormCursor+i)%dragons.length];
  try{
   const form=contactForm(storm);if(!form||!nearPlayer(storm,cfg.distance))continue;
   let state=states.get(storm.id);if(!state){state={owners:new Map(),idleCursor:0,attackCursor:0,seen:tick};states.set(storm.id,state);}
   state.seen=tick;
   const profiles=contactProfiles(form),modes=getTentacleActionValues(storm);
   for(const p of profiles){const mode=modes[p.slot],old=state.owners.get(p.owner);if(!old||old.mode!==mode)state.owners.set(p.owner,{mode,start:tick,sample:0,last:-1000});}
   frames.push({storm,state,profiles,modes});
  }catch(error){reportCaughtError("systems/tentacleContact","read Storm contact state",error,{cooldownTicks:100});}
 }
 if(dragons.length)stormCursor=(stormCursor+1)%dragons.length;
 const sampleOwner=(frame:Frame,p:ContactProfile,attack:boolean)=>{
  const {storm,state}=frame,owner=state.owners.get(p.owner)!;
  if(tick-owner.last<(attack?2:10)||!canProbe(storm))return false;
  owner.last=tick;stats.owners++;if(attack)stats.attackOwners++;else stats.idleOwners++;
  const yaw=storm.getRotation().y,age=attack?tick-owner.start:undefined;
  for(let i=0;i<(attack?3:p.large?2:1)&&canProbe(storm);i++){
   const fraction=[0.4,0.65,0.9][owner.sample++%3],point=contactPoint(storm.location,yaw,p,tick,age,fraction),angle=(yaw+p.sector)*Math.PI/180;
   const half=attack?3:2,from={x:point.x-Math.cos(angle)*half,y:point.y,z:point.z-Math.sin(angle)*half},to={x:point.x+Math.cos(angle)*half,y:point.y,z:point.z+Math.sin(angle)*half};
   probe(storm,from,to,p.radius*(attack?cfg.attackRadius:cfg.idleRadius));
  }
  return true;
 };
 for(let round=0;round<attackLimit&&stats.attackOwners<attackLimit;round++)for(const frame of frames){
  if(stats.attackOwners>=attackLimit)break;
  const attacks=frame.profiles.filter(p=>ownerIsAttacking(p,frame.modes[p.slot]));if(!attacks.length)continue;
  const p=attacks[frame.state.attackCursor++%attacks.length];
  try{sampleOwner(frame,p,true);}catch(error){reportCaughtError("systems/tentacleContact","sample attacking owner",error,{cooldownTicks:100});}
 }
 const jobs=[...obstructions.entries()];
 for(let i=0;i<Math.min(jobs.length,4)&&stats.probes<probeLimit;i++){
  const [key,job]=jobs[(obstructionCursor+i)%jobs.length],storm=job.storm;
  try{
   if(!storm.isValid||tick>=job.expires||!nearPlayer(storm,cfg.distance)){obstructions.delete(key);continue;}
   let profile:ContactProfile|undefined;
   if(job.owner){const form=contactForm(storm);profile=form&&contactProfiles(form).find(p=>p.owner===job.owner);if(!profile||!ownerIsAttacking(profile,getTentacleActionValues(storm)[profile.slot])){obstructions.delete(key);continue;}}
   else if(storm.typeId!=="decayed:commanded_wither"){obstructions.delete(key);continue;}
   if(!canProbe(storm))continue;
   const length=distance(job.start,job.target),travel=Math.min(12,length),step=job.step++*1.5;
   if(step>=travel){obstructions.delete(key);continue;}
   const fraction=step/Math.max(0.01,length),point={x:job.start.x+(job.target.x-job.start.x)*fraction,y:job.start.y+(job.target.y-job.start.y)*fraction,z:job.start.z+(job.target.z-job.start.z)*fraction};
   if(profile){const angle=(storm.getRotation().y+profile.sector)*Math.PI/180,dx=point.x-storm.location.x,dz=point.z-storm.location.z,forward=dx*Math.cos(angle)+dz*Math.sin(angle),side=Math.abs(-dx*Math.sin(angle)+dz*Math.cos(angle));if(forward< -profile.radius||forward>profile.root+profile.reach+4||side>Math.max(profile.root,forward)*0.8+profile.radius||Math.abs(point.y-storm.location.y-profile.height)>profile.drop+4)continue;}
   probe(storm,{x:point.x,y:point.y+1,z:point.z},{x:point.x,y:point.y-1,z:point.z},(profile?.radius??1)*cfg.attackRadius);
  }catch(error){obstructions.delete(key);reportCaughtError("systems/tentacleContact","clear attack obstruction",error,{cooldownTicks:100});}
 }
 if(jobs.length)obstructionCursor=(obstructionCursor+1)%jobs.length;
 for(const large of [true,false])for(const frame of frames){
  if(stats.idleOwners>=idleLimit)break;
  const idle=frame.profiles.filter(p=>p.large===large&&!ownerIsAttacking(p,frame.modes[p.slot]));
  for(let i=0;i<idle.length&&stats.idleOwners<idleLimit;i++){
   const p=idle[frame.state.idleCursor++%idle.length];
   try{if(sampleOwner(frame,p,false))break;}catch(error){reportCaughtError("systems/tentacleContact","sample idle owner",error,{cooldownTicks:100});}
  }
 }
 if(tick%20===0){for(const[key,until]of recent)if(until<=tick)recent.delete(key);for(const[id,state]of states)if(tick-state.seen>200)states.delete(id);}
 while(recent.size>2048)recent.delete(recent.keys().next().value!);
 while(states.size>128)states.delete(states.keys().next().value!);
 return stats;
};

registerTickTask({id:"tentacle-contact",scope:"TentacleContact",lane:"gameplay",priority:75,interval:1,run:({tick,pressure})=>{runTentacleContact(tick,pressure);}});

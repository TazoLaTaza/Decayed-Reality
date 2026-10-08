import {system} from "@minecraft/server";
import type {Dimension,Vector3} from "@minecraft/server";
import type {StormAttack} from "./stormTentacleCombat.js";
import {Config} from "../customComponents/config.js";
import {reportCaughtError} from "../core/diagnostics.js";
type Role="tip"|"previous"|"node"|"sweep"|"radius"|"contact"|"rejected"|"request"|"spawn"|"raw-contact"|"surface"|"prediction-direction"|"prediction-raw"|"prediction-surface"|"prediction-spawn"|"prediction-rejected";
type Debug={until:number;tick:number;particles:number;frameParticles:number;dropped:number;trace:{tick:number;role:Role;point:Vector3;reason?:string}[]};
type Stats={sweptFrames:number;trackedNodes:number[];nodeNames:string[];radius:number;sampleOffsets:number[];sweepSamples:number;blockQueries:number;terrainIntersections:number;contactEnters:number;sameRegionRejections:number;spatialRejections:number;queueRejections:number;timeCooldownRejections:number;droppedFrames:number;closed:boolean};
const contacts=new WeakMap<StormAttack,{owner:string;names:readonly string[];regions:Set<string>;stats:Stats}>(),debugs=new Map<string,Map<string,Debug>>();
let particleTick=-1,particles=0,frameParticles=0;
const numberSetting=(key:string,fallback:number,min:number,max:number)=>{const value=Number(Config.get("tentacles.giant.contact_debug."+key,fallback));return Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;};
export const configureGiantContact=(attack:StormAttack,owner:string,names:readonly string[])=>{
 if(attack.kind!=="smack"||!/^giant_(left|right)$/.test(owner))return;
 contacts.set(attack,{owner,names,regions:new Set(),stats:{sweptFrames:0,trackedNodes:[],nodeNames:[],radius:0,sampleOffsets:[],sweepSamples:0,blockQueries:0,terrainIntersections:0,contactEnters:0,sameRegionRejections:0,spatialRejections:0,queueRejections:0,timeCooldownRejections:0,droppedFrames:0,closed:false}});
};
export const giantContactState=(attack:StormAttack)=>contacts.get(attack);
export const finishGiantContact=(attack:StormAttack)=>{const state=contacts.get(attack);if(state){state.regions.clear();state.stats.closed=true;}};
export const giantContactNodes=(previous:Vector3[],next:Vector3[])=>{
 const tip=next.length-1,start=Math.max(3,tip-4),indices=[tip,...Array.from({length:tip-start},(_,i)=>start+i)];
 let leading=start-1,speed=-1;
 for(let i=Math.max(3,Math.floor(next.length/2));i<start;i++){const p=previous[i],n=next[i],travel=(n.x-p.x)**2+(n.y-p.y)**2+(n.z-p.z)**2;if(travel>speed){speed=travel;leading=i;}}
 if(leading>=3)indices.push(leading);return indices;
};
export const setGiantContactDebug=(stormId:string,owner:string,on:boolean)=>{
 if(!/^giant_(left|right)$/.test(owner))return false;
 if(!on){const owners=debugs.get(stormId);owners?.delete(owner);if(!owners?.size)debugs.delete(stormId);return true;}
 let owners=debugs.get(stormId);if(!owners){owners=new Map();debugs.set(stormId,owners);}
 owners.set(owner,{until:system.currentTick+1200,tick:-1,particles:0,frameParticles:0,dropped:0,trace:[]});return true;
};
export const clearGiantContactDebug=(stormId:string)=>debugs.delete(stormId);
const debugFor=(stormId:string,owner:string)=>{const owners=debugs.get(stormId),debug=owners?.get(owner);if(debug&&debug.until<system.currentTick){owners!.delete(owner);if(!owners!.size)debugs.delete(stormId);return;}return debug;};
export const giantContactDebugEnabled=(stormId:string,owner:string)=>!!debugFor(stormId,owner);
export const readGiantContactDebug=(stormId:string,owner:string)=>debugFor(stormId,owner)??null;
const colors:Record<Role,string>={tip:"yellow",previous:"blue",node:"yellow",sweep:"blue",radius:"blue",contact:"green",rejected:"red",request:"yellow",spawn:"green","raw-contact":"red",surface:"green","prediction-direction":"blue","prediction-raw":"yellow","prediction-surface":"green","prediction-spawn":"green","prediction-rejected":"red"};
export const giantContactMarker=(stormId:string,dimension:Dimension,attack:StormAttack,role:Role,point:Vector3,reason?:string)=>{
 const state=contacts.get(attack),debug=state&&debugFor(stormId,state.owner);if(!debug)return;
 if(particleTick!==system.currentTick){particleTick=system.currentTick;particles=frameParticles=0;}
 if(debug.tick!==system.currentTick){debug.tick=system.currentTick;debug.particles=debug.frameParticles=0;}
 const frame=role==="tip"||role==="previous"||role==="node"||role==="sweep"||role==="radius",limit=Math.floor(numberSetting("max_particles_per_tick",80,8,128));
 const critical=role==="spawn"||role==="raw-contact"||role==="surface"||role.startsWith("prediction");
 if(particles>=(critical?limit:Math.max(0,limit-24))||frame&&(frameParticles>=Math.max(0,limit-32)||debug.frameParticles>=Math.max(0,Math.floor((limit-32)/2)))){debug.dropped++;return;}
 try{
  if(!dimension.isChunkLoaded(point))return;
  dimension.spawnParticle("decayed_debug:storm_"+colors[role],point);particles++;debug.particles++;if(frame){frameParticles++;debug.frameParticles++;}
  debug.trace.push({tick:system.currentTick,role,point:{...point},...(reason?{reason}:{})});if(debug.trace.length>128)debug.trace.shift();
  if(role==="request"||role==="spawn")for(let i=1;i<=(role==="spawn"?2:1)&&particles<limit;i++){dimension.spawnParticle("decayed_debug:storm_"+colors[role],{x:point.x+i*.18,y:point.y,z:point.z});particles++;debug.particles++;}
 }catch(error){reportCaughtError("stormGiantContact","debug particle",error,{cooldownTicks:100});}
};
export const giantContactPath=(stormId:string,dimension:Dimension,attack:StormAttack,from:Vector3,to:Vector3)=>{
 const state=contacts.get(attack);if(!state||!debugFor(stormId,state.owner))return;
 const spacing=numberSetting("spacing",1.5,.5,4),length=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z),steps=Math.min(1+Math.floor(numberSetting("path_points_per_track",1,1,8)),Math.max(1,Math.ceil(length/spacing)));
 for(let i=1;i<steps;i++){if(frameParticles>=Math.floor(numberSetting("max_particles_per_tick",80,8,128))-16)break;const t=i/steps;giantContactMarker(stormId,dimension,attack,"sweep",{x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t,z:from.z+(to.z-from.z)*t});}
};
export const giantContactDiagnostic=(attack:StormAttack|undefined)=>{const state=attack&&contacts.get(attack);return state?{owner:state.owner,...state.stats,retainedRegions:state.regions.size,temporalDelayTicks:0}:null;};

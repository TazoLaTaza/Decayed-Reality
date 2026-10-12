import { isRuntimeProfileEnabled,profileCallback } from "../core/RuntimePerformance.js";
import { GIANT_MOTION } from "./stormGiantTemporal.js";
export const GIANT_DIAGNOSTIC_VERSION="giant-stability-2";
type Frame={destructionMs?:number;effects?:unknown;collisionContact?:unknown;totalExecutionMs:number;tick:number;mode:string;stage?:string;stageTicks:number;tickGap:number;updates:number;executionMs:number;pose:unknown;previousPose:unknown;jointAngles:number[][];previousJointAngles:number[][];jointVelocity:number[][];tip:unknown;surface:unknown;collision:string;command:unknown;velocity:unknown;largestJointDelta:number;animationTime:number;idlePhase:number;weight:number;ikError:number;reason:string;counts:Record<string,number>;costs:Record<string,number>};
type Trace={callbacks?:Map<string,(run:()=>unknown)=>unknown>;labels:string[];enabled:boolean;until:number;threshold:number;counts:Record<string,number>;costs:Record<string,number>;history:Frame[];spike?:{at:number;until:number;frames:Frame[]};lastSpike?:{at:number;frames:Frame[]};peakMs:number;last?:Frame};
const traces=new Map<string,Trace>();
let lastLog=-Infinity;
export const giantProfile=(key:string,tick:number,on:boolean,threshold=50)=>{if(on)traces.set(key,{enabled:true,until:tick+600,threshold,labels:[],counts:{},costs:{},history:[],peakMs:0});else traces.delete(key);};
export const giantProfileActive=(key:string,tick:number)=>{const t=traces.get(key);if(t&&t.until<tick)t.enabled=false;return!!t?.enabled;};
export const beginGiantProfile=(key:string,tick:number)=>{if(!traces.has(key))traces.set(key,{enabled:false,until:tick,threshold:50,labels:[],counts:{},costs:{},history:[],peakMs:0});giantProfileActive(key,tick);const t=traces.get(key)!;if(t.enabled){t.counts={};t.costs={};}else for(const label of t.labels)t.costs[label]=0;};
export const giantCount=(key:string,label:string,n=1)=>{const t=traces.get(key);if(t?.enabled)t.counts[label]=(t.counts[label]??0)+n;};
export const measureGiant=<T>(key:string,label:string,run:()=>T):T=>{const t=traces.get(key);if(!t||!isRuntimeProfileEnabled()&&!t.enabled&&(label==="fk"||label==="idleFk"||label==="activeFk"||label==="constraints"||label==="hitbox"||label.startsWith("contact/")))return run();const at=Date.now();try{if(!isRuntimeProfileEnabled())return run();t.callbacks??=new Map();let callback=t.callbacks.get(label);if(!callback){callback=profileCallback("giant/"+key.split("/").pop()+"/"+label,(work:()=>unknown)=>work());t.callbacks.set(label,callback);}return callback(run) as T;}finally{if(!t.labels.includes(label))t.labels.push(label);t.costs[label]=(t.costs[label]??0)+Date.now()-at;if(t.enabled)t.counts[label+"Calls"]=(t.counts[label+"Calls"]??0)+1;}};
export const endGiantProfile=(key:string,frame:Omit<Frame,"counts"|"costs">)=>{
 const t=traces.get(key);if(!t?.enabled)return;t.peakMs=Math.max(t.peakMs,frame.executionMs);const row={...frame,counts:{...t.counts},costs:{...t.costs}};t.last=row;
 if(!t.spike&&(frame.executionMs>=t.threshold||frame.totalExecutionMs>=t.threshold||frame.largestJointDelta>GIANT_MOTION.maxJointStep))t.spike={at:frame.tick,until:frame.tick+8,frames:[...t.history]};
 if(t.spike){t.spike.frames.push(row);if(frame.tick>=t.spike.until||t.spike.frames.length>=21){t.lastSpike={at:t.spike.at,frames:t.spike.frames};t.spike=undefined;if(frame.tick-lastLog>=100){lastLog=frame.tick;console.warn("[storm-giant-spike] "+JSON.stringify({version:GIANT_DIAGNOSTIC_VERSION,key,at:t.lastSpike.at,peakMs:Math.max(...t.lastSpike.frames.map(f=>f.executionMs)),frame:row}));}}}
 t.history.push(row);if(t.history.length>12)t.history.shift();
};
export const readGiantProfile=(key:string)=>{const t=traces.get(key);return t?{enabled:t.enabled,until:t.until,thresholdMs:t.threshold,peakMs:t.peakMs,last:t.last,spike:t.spike??t.lastSpike,history:t.history}:undefined;};
export const readGiantCosts=(key:string)=>traces.get(key)?.costs??{};
export const clearGiantProfile=(key:string)=>traces.delete(key);
export const readGiantSpikes=()=>[...traces].filter(([,t])=>t.lastSpike||t.spike).map(([key,t])=>({key,peakMs:t.peakMs,at:(t.spike??t.lastSpike)?.at}));

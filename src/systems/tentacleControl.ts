import { system, world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { clearScheduledRun, scheduleTimeout } from "../core/Scheduler.js";

export const TENTACLE_CHANNELS=["destroyer_a1","destroyer_a2","destroyer_a3","destroyer_a4","destroyer_a5","large_right","large_left","lower_1","lower_2","lower_3","lower_4","lower_5","lower_6","procedural_left_1","procedural_left_2","procedural_left_3","procedural_left_4","procedural_left_5","procedural_left_6","procedural_left_7","procedural_left_8","procedural_right_2","procedural_right_3","procedural_right_4","procedural_right_5","procedural_right_6","procedural_right_7","procedural_right_8"] as const;
export type TentacleChannel=typeof TENTACLE_CHANNELS[number];
export type TentacleAction="auto"|"attack"|"agitated";
export const TENTACLE_PROPERTIES=Array.from({length:5},(_,i)=>`decayed:tentacles_${i}`);
const pending=new Map<string,number[]>();
let pendingTick=-1;
const resets=new Map<string,Map<TentacleChannel,number>>();
const actionValue={auto:0,attack:1,agitated:2} as const;
const supportsAgitated=new Set<TentacleChannel>(["large_right","large_left","lower_1","lower_2","lower_3","lower_4","lower_5","lower_6","procedural_left_5","procedural_left_6","procedural_left_7","procedural_left_8","procedural_right_3","procedural_right_4"]);
const writable=(entity:Entity)=>entity.isValid&&entity.typeId==="minecraft:ender_dragon"&&TENTACLE_PROPERTIES.every(p=>typeof entity.getProperty(p)==="number");
const valuesFor=(entity:Entity)=>{
 if(pendingTick!==system.currentTick){pending.clear();pendingTick=system.currentTick;}
 return pending.get(entity.id)?.slice()??TENTACLE_PROPERTIES.map(p=>Number(entity.getProperty(p)));
};

export const getTentacleActionValues=(entity:Entity):number[]=>{
 const values=valuesFor(entity);
 return TENTACLE_CHANNELS.map((_,index)=>Math.floor(values[Math.floor(index/6)]/8**(index%6))%8);
};

export const setTentacleActions=(entity:Entity,actions:Partial<Record<TentacleChannel,TentacleAction>>,ticks=80)=>{
 if(!writable(entity))throw new Error("Expected a Wither Storm with tentacle properties.");
 if(!Number.isInteger(ticks)||ticks<1||ticks>4000)throw new RangeError("Tentacle duration must be 1 through 4000 ticks.");
 const entries=Object.entries(actions) as [TentacleChannel,TentacleAction][];
 for(const[channel,action]of entries){
  const index=TENTACLE_CHANNELS.indexOf(channel);
  if(index<0||typeof actionValue[action]!=="number")throw new Error(`Unknown tentacle action: ${channel}=${action}`);
  if(action==="attack"&&index>6||action==="agitated"&&!supportsAgitated.has(channel))throw new Error(`No existing ${action} animation for ${channel}.`);
 }
 const values=valuesFor(entity),changed=new Set<number>();
 for(const[channel,action]of entries){const index=TENTACLE_CHANNELS.indexOf(channel),bank=Math.floor(index/6),factor=8**(index%6);values[bank]+=(actionValue[action]-Math.floor(values[bank]/factor)%8)*factor;changed.add(bank);}
 for(const bank of changed)entity.setProperty(TENTACLE_PROPERTIES[bank],values[bank]);
 pending.set(entity.id,values);
 let timers=resets.get(entity.id);if(!timers){timers=new Map();resets.set(entity.id,timers);}
 for(const[channel,action]of entries){
  const previous=timers.get(channel);if(previous!==undefined)clearScheduledRun(previous);timers.delete(channel);
  if(action!=="auto"){
   const handle=scheduleTimeout("systems/tentacleControl","gameplay",()=>{
    if(timers!.get(channel)!==handle)return;
    timers!.delete(channel);if(!timers!.size)resets.delete(entity.id);
    if(writable(entity))setTentacleActions(entity,{[channel]:"auto"});
   },ticks);
   timers.set(channel,handle);
  }
 }
 if(!timers.size)resets.delete(entity.id);
};

export const resetTentacleActions=(entity:Entity)=>{
 for(const handle of resets.get(entity.id)?.values()??[])clearScheduledRun(handle);
 resets.get(entity.id)?.clear();resets.delete(entity.id);pending.delete(entity.id);
 if(!writable(entity))return;
 for(const property of TENTACLE_PROPERTIES)entity.setProperty(property,0);
 entity.setProperty("decayed:tentacle_attack",0);
 entity.setDynamicProperty("decayed:tentacle_debug_until",undefined);
 valuesFor(entity);pending.set(entity.id,Array(5).fill(0));
};

export const isTentacleDebugActive=(entity:Entity)=>Number(entity.getDynamicProperty("decayed:tentacle_debug_until")??0)>system.currentTick;

export const previewTentacleIndependence=(entity:Entity,pair=false)=>{
 const skin=entity.getComponent("minecraft:skin_id")?.value,variant=entity.getComponent("minecraft:variant")?.value??0;
 if(skin!==1&&!(skin===3&&variant>=16))throw new Error("Select an active Destroyer or Devour Storm.");
 if(entity.getComponent("minecraft:is_chested"))throw new Error("Wait for Storm birth to finish.");
 resetTentacleActions(entity);
 entity.setDynamicProperty("decayed:tentacle_debug_until",system.currentTick+200);
 const early=skin===1&&variant<7,first=early?"destroyer_a1":"large_right",second=early?"destroyer_a2":"large_left";
 setTentacleActions(entity,{[first]:"attack",...(pair?{[second]:"attack"}:{})},200);
 return pair?`${first} + ${second}`:first;
};

world.afterEvents.entityLoad.subscribe(({entity})=>{
 if(writable(entity))resetTentacleActions(entity);
});

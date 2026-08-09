import { system } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";

const PROPERTY="decayed:vortex_dissolve";
const MIN_VALUE=1;
const MAX_VALUE=9;
const STEP_INTERVAL=10; // 0.5 s at 20 TPS; eight steps = ~4 seconds from 1 -> 9.

const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
const clamp=(v:number,min:number,max:number):number=>v<min?min:v>max?max:v;

const healthValue=(entity:Entity):number|undefined=>{
  try{
    const health=entity.getComponent("minecraft:health");
    return typeof health?.currentValue==="number"?health.currentValue:undefined;
  }catch{return undefined}
};

const skinId=(entity:Entity):number=>{
  // The entity list itself comes from the centralized cache. Read skin directly so fake-death
  // begins dissolving immediately instead of waiting up to one cache refresh for classification.
  try{return entity.getComponent("minecraft:skin_id")?.value??cache.stormDragonDataById?.get(entity.id)?.skinId??0}catch{return cache.stormDragonDataById?.get(entity.id)?.skinId??0}
};

const currentValue=(entity:Entity):number=>{
  try{
    const value=entity.getProperty(PROPERTY as never);
    return typeof value==="number"&&Number.isFinite(value)?clamp(Math.round(value),MIN_VALUE,MAX_VALUE):MIN_VALUE;
  }catch{return MIN_VALUE}
};

const setValue=(entity:Entity,value:number):void=>{
  if(!valid(entity))return;
  try{entity.setProperty(PROPERTY as never,clamp(Math.round(value),MIN_VALUE,MAX_VALUE) as never)}catch{}
};

/** Only the actual cached Storm body is eligible; cached head dragons are explicitly rejected. */
const eligible=(entity:Entity):boolean=>{
  if(!valid(entity))return false;
  const data=cache.stormDragonDataById?.get(entity.id);
  if(data?.isHead)return false;
  try{
    if(entity.typeId!=="minecraft:ender_dragon")return false;
    if(data&&!data.isMainStorm)return false;
    if(!data){
      const family=entity.getComponent("minecraft:type_family");
      if(!family?.hasTypeFamily("main_wither_storm"))return false;
    }
    const skin=skinId(entity);
    return skin===1||skin===2||skin===3;
  }catch{return false}
};

/**
 * Moves one integer level every 10 ticks.
 * - HP < 1 or fake death (skin 2): 1 -> 9 in ~4 seconds.
 * - Recovered/normal state: 9 -> 1 with the same smooth cadence.
 */
export const updateVortexDissolve=(storm:Entity):void=>{
  if(!eligible(storm))return;
  const health=healthValue(storm);
  if(health===undefined)return;
  const target=health<100||skinId(storm)===2?MAX_VALUE:MIN_VALUE;
  const current=currentValue(storm);
  if(current===target)return;
  setValue(storm,current<target?current+1:current-1);
};

system.runInterval(()=>{
  for(const storm of cache.mainStormDragons??[]){
    try{updateVortexDissolve(storm)}catch{}
  }
},STEP_INTERVAL);

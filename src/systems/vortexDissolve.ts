import { system, world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { isSeveredStormBody } from "./stormMotionOwnership.js";

const PROPERTY="decayed:vortex_dissolve";
const MIN_VALUE=1;
const MAX_VALUE=9;
const STEP_INTERVAL=10; // 0.5 s at 20 TPS; 1 -> 9 completes in about four seconds.

const deathDissolving=new WeakSet<Entity>();
const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
const clamp=(v:number,min:number,max:number):number=>v<min?min:v>max?max:v;

const healthValue=(entity:Entity):number|undefined=>{
  try{
    const health=entity.getComponent("minecraft:health");
    return typeof health?.currentValue==="number"?health.currentValue:undefined;
  }catch{return undefined}
};

const componentValue=(entity:Entity,id:"minecraft:skin_id"|"minecraft:variant"):number=>{
  try{return Number(entity.getComponent(id)?.value??0)}catch{return 0}
};

const hasFamily=(entity:Entity,family:string):boolean=>{
  try{return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch{return false}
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

/** Only the central rendered Storm body owns the debris vortex. Heads and severed bodies never dissolve it. */
const eligible=(entity:Entity):boolean=>{
  if(!valid(entity)||entity.typeId!=="minecraft:ender_dragon"||isSeveredStormBody(entity))return false;
  const data=cache.stormDragonDataById?.get(entity.id);
  if(data?.isHead||componentValue(entity,"minecraft:skin_id")===10)return false;
  if(data&&!data.isMainStorm&&!hasFamily(entity,"main_wither_storm"))return false;
  if(!data&&!hasFamily(entity,"main_wither_storm"))return false;
  const skin=componentValue(entity,"minecraft:skin_id");
  return skin===1||skin===2||skin===3;
};

/** Move a living/fake-dead Storm one opacity texture at a time. */
const stepToward=(entity:Entity,target:number):void=>{
  const current=currentValue(entity);
  if(current===target)return;
  setValue(entity,current<target?current+1:current-1);
};

/**
 * Death can remove a Storm from the centralized cache before all fade steps finish.
 * Capture the dying entity once and schedule the remaining property levels directly on it;
 * the Ender Dragon's existing ten-second death animation keeps the rendered body around long
 * enough for vortex_1 -> vortex_9 to complete.
 */
const beginDeathDissolve=(entity:Entity):void=>{
  if(!eligible(entity)||deathDissolving.has(entity))return;
  deathDissolving.add(entity);

  const start=currentValue(entity);
  if(start>=MAX_VALUE){deathDissolving.delete(entity);return}

  for(let value=start+1;value<=MAX_VALUE;value++){
    const delay=(value-start-1)*STEP_INTERVAL;
    system.runTimeout(()=>{
      if(valid(entity))setValue(entity,value);
      if(value===MAX_VALUE)deathDissolving.delete(entity);
    },delay);
  }
};

/**
 * Normal alive Storm: property returns to 1 (fully visible).
 * Fake-dead center (skin 2): fades to 9 and reverses after revival.
 * Actually killed Storm: starts a dedicated scheduled dissolve so cache removal cannot interrupt it.
 */
export const updateVortexDissolve=(storm:Entity):void=>{
  if(!eligible(storm)||deathDissolving.has(storm))return;
  const health=healthValue(storm);
  if(health!==undefined&&health<=0){beginDeathDissolve(storm);return}
  const target=componentValue(storm,"minecraft:skin_id")===2?MAX_VALUE:MIN_VALUE;
  stepToward(storm,target);
};

// Health-change fires as the body reaches zero HP, before relying on the later death callback/cache state.
world.afterEvents.entityHealthChanged.subscribe(({entity,newValue})=>{
  if(newValue>0)return;
  try{beginDeathDissolve(entity)}catch{}
});

// Keep entityDie as a fallback for kill paths that do not produce a normal health transition.
world.afterEvents.entityDie.subscribe(({deadEntity})=>{
  try{beginDeathDissolve(deadEntity)}catch{}
});

system.runInterval(()=>{
  for(const storm of cache.dragons??[]){
    try{updateVortexDissolve(storm)}catch{}
  }
},STEP_INTERVAL);

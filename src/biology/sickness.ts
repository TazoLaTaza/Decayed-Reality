import { EntityDamageCause,system,world } from "@minecraft/server";
import type { Entity,Player } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { getSchedulerHealth,scheduleInterval } from "../core/Scheduler.js";
import { corruptedGround,SICKNESS_EXPOSURE,SICKNESS_STEP,sicknessCap } from "./rules.js";
import { nearbyStorm } from "./context.js";
const AGE="decayed:sickness_age",DOSE="decayed:sickness_exposure",IMMUNE="decayed:sickness_immunity";
const last=new Map<string,number>(),hud=new Set<string>();
let cursor=0;
const number=(e:Entity,key:string):number=>Number(e.getDynamicProperty(key)??0);
export const cureSickness=(player:Player):void=>{
  player.setDynamicProperty(AGE);player.setDynamicProperty(DOSE);player.setDynamicProperty(IMMUNE,world.getAbsoluteTime()+1200);
  if(hud.delete(player.id)&&!player.getDynamicProperty("decayed:phaseometer_active"))player.onScreenDisplay.setActionBar("");
};
export const exposeSickness=(player:Player,amount:number):boolean=>{
  if(!["Survival","Adventure"].includes(player.getGameMode())||number(player,IMMUNE)>world.getAbsoluteTime()||player.getDynamicProperty(AGE)!==undefined)return false;
  const dose=Math.min(SICKNESS_EXPOSURE,number(player,DOSE)+amount);player.setDynamicProperty(DOSE,dose);
  if(dose>=SICKNESS_EXPOSURE){player.setDynamicProperty(AGE,0);player.sendMessage({translate:"decayed.sickness.infected"});player.playSound("mob.zombie.say",{pitch:0.6,volume:0.5})}
  return true;
};
const tickPlayer=(player:Player):void=>{
  const elapsed=Math.min(100,Math.max(0,system.currentTick-(last.get(player.id)??system.currentTick)));last.set(player.id,system.currentTick);
  if(!["Survival","Adventure"].includes(player.getGameMode())){if(hud.delete(player.id))player.onScreenDisplay.setActionBar("");return}
  const health=player.getComponent("minecraft:health");if(!health||health.currentValue<=0)return;
  const infected=player.getDynamicProperty(AGE)!==undefined;
  if(!infected){
    if(getSchedulerHealth().pressure<2){
      const below=player.dimension.getBlock({x:Math.floor(player.location.x),y:Math.floor(player.location.y)-1,z:Math.floor(player.location.z)});
      if(below&&corruptedGround(below.typeId)&&nearbyStorm(player,96))exposeSickness(player,elapsed);
      else if(number(player,DOSE)>0)player.setDynamicProperty(DOSE,Math.max(0,number(player,DOSE)-elapsed));
    }
    return;
  }
  const age=number(player,AGE)+elapsed;player.setDynamicProperty(AGE,age);
  const cap=sicknessCap(age);if(health.currentValue>cap)health.setCurrentValue(cap);
  if(age>=SICKNESS_STEP*19&&Math.floor(age/SICKNESS_STEP)>Math.floor((age-elapsed)/SICKNESS_STEP))player.applyDamage(2,{cause:EntityDamageCause.wither});
  if(age>=SICKNESS_STEP*4)player.addEffect("weakness",60,{amplifier:0,showParticles:false});
  if(age>=SICKNESS_STEP*9)player.addEffect("slowness",60,{amplifier:0,showParticles:false});
  if(!player.getDynamicProperty("decayed:phaseometer_active")&&!player.getEffect("wither")){player.onScreenDisplay.setActionBar("!ds."+Math.ceil(health.currentValue));hud.add(player.id)}
  else if(hud.delete(player.id)&&!player.getDynamicProperty("decayed:phaseometer_active"))player.onScreenDisplay.setActionBar("");
  if(getSchedulerHealth().pressure<2)player.dimension.spawnParticle("decayed:wither_sickness",{x:player.location.x,y:player.location.y+1,z:player.location.z});
};
scheduleInterval("biology/sickness","gameplay",()=>{
  const players=cache.players??[];for(let n=0;n<Math.min(4,players.length);n++){const p=players[cursor++%players.length];if(p?.isValid)try{tickPlayer(p)}catch(error){reportCaughtError("biology/sickness","update player",error)}}
},5);
world.afterEvents.playerLeave.subscribe(({playerId})=>{last.delete(playerId);hud.delete(playerId)});
world.afterEvents.playerSpawn.subscribe(({player,initialSpawn})=>{last.set(player.id,system.currentTick);if(!initialSpawn)cureSickness(player)});
world.afterEvents.itemCompleteUse.subscribe(({source,itemStack})=>{
  try{
    if(itemStack.typeId==="decayed:golden_apple_stew"){cureSickness(source);source.playSound("mob.zombie.remedy");source.addEffect("regeneration",1200,{amplifier:1});source.addEffect("absorption",300,{amplifier:1})}
    if(itemStack.typeId==="decayed:withered_flesh"){if(Math.random()<0.3)source.addEffect("weakness",1300);if(Math.random()<0.8)source.addEffect("wither",300)}
    if(itemStack.typeId==="decayed:withered_spider_eye"){if(Math.random()<0.3)source.addEffect("poison",400);source.addEffect("wither",160)}
  }catch(error){reportCaughtError("biology/sickness","consume food",error)}
});

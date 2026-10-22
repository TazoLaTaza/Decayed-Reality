import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { EquipmentSlot,system,world } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getSchedulerHealth,scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { distanceSquared,sicknessMobTypes } from "./rules.js";
import {SICKNESS_OWNER} from "../core/stormEncounterIdentity.js";
import { addSicknessExposure,canSickenMob,sicknessEnabled,updateSickness } from "./sickness.js";
const types=sicknessMobTypes;
const witheredMobs=new Set(types.values());
const sick=new Map<string,Entity>();
const susceptible=new Map<string,Entity>(),lastSickness=new WeakMap<Entity,number>();
let cursor=0,particleCursor=0,mobCursor=0;
const enroll=(e:Entity):void=>{if(types.has(e.typeId)){if(!susceptible.has(e.id)&&susceptible.size>=512){const oldest=susceptible.keys().next().value;if(oldest)susceptible.delete(oldest)}susceptible.set(e.id,e);if(!lastSickness.has(e))lastSickness.set(e,system.currentTick);return}if(!witheredMobs.has(e.typeId))return;if(sick.size>=256&&!sick.has(e.id)){const oldest=sick.keys().next().value;if(oldest)sick.delete(oldest)}sick.set(e.id,e)};
world.afterEvents.entitySpawn.subscribe(profileCallback("biology/mobs/event:EntitySpawnAfterEventSignal",({entity})=>enroll(entity)));
world.afterEvents.entityLoad.subscribe(profileCallback("biology/mobs/event:EntityLoadAfterEventSignal",({entity})=>enroll(entity)));
const AGE="decayed:sickness_age",INFECTED_TICKS="decayed:mob_infected_ticks";
const infectionDuration=():number=>{const value=Config.get<number>("sickness.mob_conversion_ticks",3600);return Number.isFinite(value)?Math.max(100,value):3600};
const babyEvents:Record<string,{baby:string;adult:string}>={
  "minecraft:cat":{baby:"minecraft:as_baby",adult:"minecraft:as_adult"},
  "minecraft:chicken":{baby:"minecraft:entity_born",adult:"minecraft:spawn_adult"},
  "minecraft:cow":{baby:"minecraft:as_baby",adult:"minecraft:as_adult"},
  "minecraft:pig":{baby:"minecraft:entity_born",adult:"minecraft:spawn_adult"},
  "minecraft:sheep":{baby:"minecraft:as_baby",adult:"minecraft:as_adult"}
};
const convert=(entity:Entity):boolean=>{
  const target=types.get(entity.typeId);
  if(!target||!canSickenMob(entity))return false;
  const health=entity.getComponent("minecraft:health"),equipment=entity.getComponent("minecraft:equippable");
  const items=Object.values(EquipmentSlot).map(slot=>({slot,item:equipment?.getEquipment(slot)}));
  const baby=!!entity.getComponent("minecraft:is_baby");
  const variant=entity.getComponent("minecraft:variant")?.value;
  let replacement:Entity|undefined,committed=false;
  try{
    replacement=entity.dimension.spawnEntity(target,entity.location);
    replacement.setRotation(entity.getRotation());
    if(entity.nameTag)replacement.nameTag=entity.nameTag;
    const events=babyEvents[entity.typeId];
    if(events)replacement.triggerEvent(baby?events.baby:events.adult);
    if(typeof variant==="number"&&events)replacement.triggerEvent("decayed:match_variant_"+variant);
    const nextHealth=replacement.getComponent("minecraft:health");
    if(health&&nextHealth&&health.effectiveMax>0)nextHealth.setCurrentValue(Math.min(nextHealth.effectiveMax,Math.max(1,nextHealth.effectiveMax*health.currentValue/health.effectiveMax)));
    const nextEquipment=replacement.getComponent("minecraft:equippable");
    for(const {slot,item} of items)if(item&&nextEquipment&&!nextEquipment.setEquipment(slot,item))throw new Error("Unable to preserve equipment");
    const owner=entity.getDynamicProperty(SICKNESS_OWNER);if(typeof owner==="string")replacement.setDynamicProperty(SICKNESS_OWNER,owner);
    replacement.addTag("decayed:natural_sickness");entity.remove();committed=true;susceptible.delete(entity.id);lastSickness.delete(entity);enroll(replacement);
    try{replacement.dimension.spawnParticle("decayed:withered_smoke",replacement.location)}catch{}
    return true;
  }catch(error){if(!committed&&replacement?.isValid)replacement.remove();reportCaughtError("biology/mobs","convert eligible wild mob",error);return committed}
};
scheduleInterval("biology/mobs","background",()=>{
  for(const [id,e] of sick)if(!e.isValid)sick.delete(id);
  if(!sicknessEnabled()||getSchedulerHealth().pressure>=2)return;
  const tracked=[...sick.values()];for(let i=0;i<Math.min(4,tracked.length);i++){const e=tracked[particleCursor++%tracked.length];try{e.dimension.spawnParticle("decayed:wither_sickness",{...e.location,y:e.location.y+0.6})}catch(error){reportCaughtError("biology/mobs","sickness particle",error)}}
  const players=cache.players??[],player=players.length?players[cursor++%players.length]:undefined;
  if(!player?.isValid)return;
  try{
    const candidates=(countRuntimeOperation("entityQueries"),player.dimension.getEntities({location:player.location,maxDistance:48,closest:48,families:["mob"]}));
    for(const entity of candidates)enroll(entity);
  }catch(error){reportCaughtError("biology/mobs","bounded infection",error)}
},100);
scheduleInterval("biology/mobSickness","gameplay",()=>{
  if(!sicknessEnabled())return;
  const tracked=[...susceptible.values()],players=cache.players??[];
  for(let index=0;index<Math.min(8,tracked.length);index++){
    const entity=tracked[mobCursor++%tracked.length];
    try{
      if(!entity.isValid||!canSickenMob(entity)||!players.some(player=>player.isValid&&player.dimension.id===entity.dimension.id&&distanceSquared(player.location,entity.location)<=48*48)){susceptible.delete(entity.id);lastSickness.delete(entity);continue}
      const elapsed=Math.min(1200,Math.max(0,system.currentTick-(lastSickness.get(entity)??system.currentTick)));lastSickness.set(entity,system.currentTick);
      updateSickness(entity,elapsed);
      const rawAge=entity.getDynamicProperty(AGE);
      const previous=entity.getDynamicProperty(INFECTED_TICKS);
      const infected=typeof rawAge==="number";
      const ticks=infected?(typeof previous==="number"?previous:0)+elapsed:0;
      if(previous!==ticks)entity.setDynamicProperty(INFECTED_TICKS,ticks);
      if(!infected)continue;
      const remaining=infectionDuration()-ticks;
      if(remaining<=0)convert(entity);
      else if(remaining<=400&&Math.floor(ticks/40)>Math.floor((ticks-elapsed)/40)){
        if(getSchedulerHealth().pressure<2)entity.dimension.spawnParticle("decayed:wither_sickness",{...entity.location,y:entity.location.y+0.6});
        if(Math.floor(ticks/160)>Math.floor((ticks-elapsed)/160)){
          entity.dimension.playSound("mob.zombie.say",entity.location,{pitch:0.6,volume:0.3});
          entity.applyImpulse({x:(Math.random()-.5)*.06,y:0,z:(Math.random()-.5)*.06});
        }
      }
    }catch(error){reportCaughtError("biology/mobs","update persistent mob sickness",error)}
  }
},20);
world.afterEvents.entityHurt.subscribe(profileCallback("biology/mobs/event:EntityHurtAfterEventSignal",({hurtEntity,damageSource})=>{
  const attacker=damageSource.damagingEntity;if(!attacker||!witheredMobs.has(attacker.typeId))return;
  try{addSicknessExposure(hurtEntity,100,"sickened-attack",attacker);if(attacker.typeId==="decayed:withered_phantom")hurtEntity.addEffect("wither",100)}
  catch(error){reportCaughtError("biology/mobs","infectious attack",error)}
}));
world.afterEvents.entitySpawn.subscribe(profileCallback("biology/mobs/event:EntitySpawnAfterEventSignal",({entity,cause})=>{if(String(cause)==="Transformed"&&(types.has(entity.typeId)||entity.typeId==="minecraft:villager_v2"))(countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty("decayed:sickness_cured",true))}));

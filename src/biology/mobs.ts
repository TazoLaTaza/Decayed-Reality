import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { EquipmentSlot,system,world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getSchedulerHealth,scheduleInterval,scheduleTimeout } from "../core/Scheduler.js";
import { Config } from "../customComponents/config.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { distanceSquared,sicknessMobTypes } from "./rules.js";
import {SICKNESS_OWNER} from "../core/stormEncounterIdentity.js";
import {enrollWitheredTerrain,witheredTerrainHurt} from "./witheredTerrain.js";
import { addSicknessExposure,canSickenMob,sicknessEnabled,updateSickness } from "./sickness.js";
const types=sicknessMobTypes;
const witheredMobs=new Set(types.values());
const sick=new Map<string,Entity>();
const susceptible=new Map<string,Entity>(),lastSickness=new WeakMap<Entity,number>();
const aggressionEntities=new Map<string,Entity>();
let cursor=0,particleCursor=0,mobCursor=0,discoveryCursor=0;
const enroll=(e:Entity):void=>{if(!e.isValid)return;enrollWitheredTerrain(e);if(types.has(e.typeId)){if(susceptible.size>=256){const oldest=susceptible.keys().next().value;if(oldest)susceptible.delete(oldest)}if(susceptible.size<256){susceptible.set(e.id,e);if(!lastSickness.has(e))lastSickness.set(e,system.currentTick)}return}if(!witheredMobs.has(e.typeId))return;if(sick.size<256)sick.set(e.id,e);if(aggressionEntities.size<1024)aggressionEntities.set(e.id,e)};
world.afterEvents.entitySpawn.subscribe(profileCallback("biology/mobs/event:EntitySpawnAfterEventSignal",({entity})=>enroll(entity)));
world.afterEvents.entityLoad.subscribe(profileCallback("biology/mobs/event:EntityLoadAfterEventSignal",({entity})=>enroll(entity)));
const sicknessParticle=(entity:Entity):void=>{try{if(!entity.isValid)return;const dimension=entity.dimension,p=entity.location,location={x:p.x,y:p.y+.6,z:p.z};if(dimension.isChunkLoaded(location))dimension.spawnParticle("decayed:wither_sickness",location)}catch(error){if(entity.isValid&&!(error instanceof Error&&error.name==="LocationInUnloadedChunkError"))reportCaughtError("biology/mobs","sickness particle",error)}};
const convert=(entity:Entity,spores=false):boolean=>{
  const target=types.get(entity.typeId);
  if(!target||!canSickenMob(entity))return false;
  const baby=!!entity.getComponent("minecraft:is_baby");
  const variant=entity.getComponent("minecraft:variant")?.value;
  const health=entity.getComponent("minecraft:health"),equipment=entity.getComponent("minecraft:equippable");
  const items=Object.values(EquipmentSlot).map(slot=>({slot,item:equipment?.getEquipment(slot)}));
  let replacement:Entity|undefined,committed=false;
  try{
    replacement=entity.dimension.spawnEntity(target,entity.location);
    replacement.setRotation(entity.getRotation());
    if(entity.typeId==="minecraft:wolf"){
      replacement.triggerEvent(baby?"minecraft:entity_born":"minecraft:spawn_adult");
      replacement.setProperty("decayed:appearance",Math.random()<.5?0:1);
    }
    const babyEvents:Record<string,string>={"minecraft:cat":"minecraft:as_baby","minecraft:chicken":"minecraft:entity_born","minecraft:cow":"minecraft:as_baby","minecraft:pig":"minecraft:entity_born","minecraft:sheep":"minecraft:as_baby"};
    const adultEvents:Record<string,string>={"minecraft:cat":"minecraft:as_adult","minecraft:chicken":"minecraft:spawn_adult","minecraft:cow":"minecraft:as_adult","minecraft:pig":"minecraft:spawn_adult","minecraft:sheep":"minecraft:as_adult"};
    const animalEvent=(baby?babyEvents:adultEvents)[entity.typeId];
    if(animalEvent){
      replacement.triggerEvent(animalEvent);
      replacement.setProperty("decayed:appearance",typeof variant==="number"&&entity.typeId==="minecraft:cat"?Math.abs(variant)%2:Math.random()<0.5?0:1);
      replacement.setProperty("decayed:transform_anim",true);
      const spawned=replacement;
      scheduleTimeout("biology/animal-transform","background",()=>{if(spawned.isValid)try{spawned.setProperty("decayed:transform_anim",false)}catch{}},16);
    }
    const nextHealth=replacement.getComponent("minecraft:health");if(health&&nextHealth)nextHealth.setCurrentValue(Math.max(1,nextHealth.effectiveMax*health.currentValue/health.effectiveMax));
    const nextEquipment=replacement.getComponent("minecraft:equippable");for(const {slot,item} of items)if(item){if(!nextEquipment?.setEquipment(slot,item))throw new Error("Unable to preserve equipment")}
    const owner=entity.getDynamicProperty(SICKNESS_OWNER);if(typeof owner==="string")replacement.setDynamicProperty(SICKNESS_OWNER,owner);
    replacement.addTag("decayed:natural_sickness");if(spores)replacement.addTag("decayed:spore_origin");entity.remove();committed=true;susceptible.delete(entity.id);enroll(replacement);
    replacement.dimension.spawnParticle("decayed:withered_smoke",replacement.location);return true;
  }catch(error){if(!committed&&replacement?.isValid)replacement.remove();reportCaughtError("biology/mobs","convert eligible wild mob",error);return committed}
};
export {convert as convertWitheredMob};
scheduleInterval("biology/mobs","background",()=>{
  for(const [id,e] of sick)if(!e.isValid)sick.delete(id);
  if(!sicknessEnabled()||getSchedulerHealth().pressure>=2)return;
  const tracked=[...sick.values()];for(let i=0;i<Math.min(4,tracked.length);i++){const e=tracked[particleCursor++%tracked.length];sicknessParticle(e)}
  const players=cache.players??[],player=players.length?players[cursor++%players.length]:undefined;
  if(!player?.isValid)return;
  try{
    const cell=Math.floor(discoveryCursor++/Math.max(1,players.length))%9,location={x:player.location.x+(cell%3-1)*16,y:player.location.y,z:player.location.z+(Math.floor(cell/3)-1)*16};
    const candidates=(countRuntimeOperation("entityQueries"),player.dimension.getEntities({location,maxDistance:14,closest:16,families:["mob"]}));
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
      const age=entity.getDynamicProperty("decayed:sickness_age");
      const configured=Config.get("sickness.mob_conversion_ticks",3600);
      const duration=typeof configured==="number"&&Number.isFinite(configured)&&configured>0?configured:3600;
      if(typeof age==="number"&&age>=duration)convert(entity);
      else if(typeof age==="number"&&age>duration*.7&&getSchedulerHealth().pressure<2&&Math.random()<.08){
        sicknessParticle(entity);
        if(Math.random()<.08)entity.dimension.playSound("mob.zombie.say",entity.location,{pitch:.7,volume:.25});
      }
    }catch(error){reportCaughtError("biology/mobs","update persistent mob sickness",error)}
  }
},20);
world.afterEvents.entityHurt.subscribe(profileCallback("biology/mobs/event:EntityHurtAfterEventSignal",({hurtEntity,damageSource})=>{
  witheredTerrainHurt(hurtEntity);
  const attacker=damageSource.damagingEntity;if(!attacker||!witheredMobs.has(attacker.typeId))return;
  if(hurtEntity.typeId==="minecraft:player"&&attacker.hasTag("decayed:spore_origin"))return;
  try{addSicknessExposure(hurtEntity,100,"sickened-attack",attacker);if(attacker.typeId==="decayed:withered_phantom")hurtEntity.addEffect("wither",100)}
  catch(error){reportCaughtError("biology/mobs","infectious attack",error)}
}));
world.afterEvents.entitySpawn.subscribe(profileCallback("biology/mobs/event:EntitySpawnAfterEventSignal",({entity,cause})=>{if(String(cause)==="Transformed"&&(types.has(entity.typeId)||entity.typeId==="minecraft:villager_v2"))(countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty("decayed:sickness_cured",true))}));

const AGGRESSION_BUDGET=96;
const aggressionMode=new Map<string,boolean>();
let aggressionCursor=0;
const isControlled=(entity:Entity):boolean=>entity.hasTag("controlled")||entity.hasTag("decayed:controlled")||(countRuntimeOperation("dynamicReads"),entity.getDynamicProperty("decayed:controlled"))===true;
scheduleInterval("biology/witheringAggression","gameplay",()=>{
  const tracked=[...aggressionEntities.values()];
  if(!tracked.length)return;
  for(let i=0;i<Math.min(AGGRESSION_BUDGET,tracked.length);i++){
    const entity=tracked[aggressionCursor++%tracked.length];
    try{
      if(!entity.isValid){aggressionEntities.delete(entity.id);aggressionMode.delete(entity.id);continue}
      const aggressive=isControlled(entity);
      if(aggressionMode.get(entity.id)===aggressive)continue;
      entity.triggerEvent(aggressive?"decayed:storm_aggression_on":"decayed:storm_aggression_off");
      aggressionMode.set(entity.id,aggressive);
    }catch(error){reportCaughtError("biology/mobs","update withered aggression",error,{cooldownTicks:80})}
  }
},20);

import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { EquipmentSlot,world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getSchedulerHealth,scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { corruptedGround } from "./rules.js";
import { nearbyStorm } from "./context.js";
import { exposeSickness } from "./sickness.js";
const names=["bee","cat","chicken","cow","creeper","iron_golem","mooshroom","parrot","phantom","pig","pillager","skeleton","snow_golem","spider","villager","vindicator","wolf","zombie"];
const types=new Map(names.map(name=>["minecraft:"+name,"decayed:withered_"+name]));
const sick=new Map<string,Entity>();
const aggressionEntities=new Map<string,Entity>();
let cursor=0,particleCursor=0;
const enroll=(e:Entity):void=>{if(!e.typeId.startsWith("decayed:withered_"))return;if(sick.size<256)sick.set(e.id,e);if(aggressionEntities.size<1024)aggressionEntities.set(e.id,e)};
world.afterEvents.entitySpawn.subscribe(profileCallback("biology/mobs/event:EntitySpawnAfterEventSignal",({entity})=>enroll(entity)));
world.afterEvents.entityLoad.subscribe(profileCallback("biology/mobs/event:EntityLoadAfterEventSignal",({entity})=>enroll(entity)));
const convert=(entity:Entity):boolean=>{
  const target=types.get(entity.typeId);
  if(sick.size>=64||!target||entity.nameTag||entity.getComponent("minecraft:is_baby")||entity.getComponent("minecraft:tameable")?.isTamed||entity.getComponent("minecraft:leashable")?.isLeashed||entity.getComponent("minecraft:inventory")||entity.getComponent("minecraft:rideable")?.getRiders().length||entity.typeId==="minecraft:villager"||(countRuntimeOperation("dynamicReads"),entity.getDynamicProperty("decayed:sickness_cured")))return false;
  const health=entity.getComponent("minecraft:health"),equipment=entity.getComponent("minecraft:equippable");
  const items=Object.values(EquipmentSlot).map(slot=>({slot,item:equipment?.getEquipment(slot)}));
  let replacement:Entity|undefined,committed=false;
  try{
    replacement=entity.dimension.spawnEntity(target,entity.location);
    replacement.setRotation(entity.getRotation());
    const nextHealth=replacement.getComponent("minecraft:health");if(health&&nextHealth)nextHealth.setCurrentValue(Math.max(1,nextHealth.effectiveMax*health.currentValue/health.effectiveMax));
    const nextEquipment=replacement.getComponent("minecraft:equippable");for(const {slot,item} of items)if(item){if(!nextEquipment?.setEquipment(slot,item))throw new Error("Unable to preserve equipment")}
    replacement.addTag("decayed:natural_sickness");entity.remove();committed=true;enroll(replacement);
    replacement.dimension.spawnParticle("decayed:withered_smoke",replacement.location);return true;
  }catch(error){if(!committed&&replacement?.isValid)replacement.remove();reportCaughtError("biology/mobs","convert eligible wild mob",error);return committed}
};
scheduleInterval("biology/mobs","background",()=>{
  for(const [id,e] of sick)if(!e.isValid)sick.delete(id);
  if(getSchedulerHealth().pressure>=2)return;
  const tracked=[...sick.values()];for(let i=0;i<Math.min(4,tracked.length);i++){const e=tracked[particleCursor++%tracked.length];try{e.dimension.spawnParticle("decayed:wither_sickness",{...e.location,y:e.location.y+0.6})}catch(error){reportCaughtError("biology/mobs","sickness particle",error)}}
  const players=cache.players??[],player=players.length?players[cursor++%players.length]:undefined;
  if(!player?.isValid||!world.gameRules.mobGriefing||!nearbyStorm(player,96))return;
  try{
    const candidates=(countRuntimeOperation("entityQueries"),player.dimension.getEntities({location:player.location,maxDistance:24,closest:8,families:["mob"]}));
    for(const entity of candidates){enroll(entity);if(!types.has(entity.typeId))continue;
      const b=(countRuntimeOperation("blockQueries"),entity.dimension.getBlock({x:Math.floor(entity.location.x),y:Math.floor(entity.location.y)-1,z:Math.floor(entity.location.z)}));
      if(b&&corruptedGround(b.typeId)&&convert(entity))break;
    }
  }catch(error){reportCaughtError("biology/mobs","bounded infection",error)}
},100);
world.afterEvents.entityHurt.subscribe(profileCallback("biology/mobs/event:EntityHurtAfterEventSignal",({hurtEntity,damageSource})=>{
  const attacker=damageSource.damagingEntity;if(!attacker?.typeId.startsWith("decayed:withered_"))return;
  try{if(hurtEntity.typeId==="minecraft:player")exposeSickness(hurtEntity as import("@minecraft/server").Player,100);if(attacker.typeId==="decayed:withered_phantom")hurtEntity.addEffect("wither",100)}
  catch(error){reportCaughtError("biology/mobs","infectious attack",error)}
}));
world.afterEvents.entitySpawn.subscribe(profileCallback("biology/mobs/event:EntitySpawnAfterEventSignal",({entity,cause})=>{if(String(cause)==="Transformed"&&(types.has(entity.typeId)||entity.typeId==="minecraft:villager_v2"))(countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty("decayed:sickness_cured",true))}));

const AGGRESSION_RADIUS=96,AGGRESSION_BUDGET=96;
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
      const aggressive=isControlled(entity)||!!nearbyStorm(entity,AGGRESSION_RADIUS);
      if(aggressionMode.get(entity.id)===aggressive)continue;
      entity.triggerEvent(aggressive?"decayed:storm_aggression_on":"decayed:storm_aggression_off");
      aggressionMode.set(entity.id,aggressive);
    }catch(error){reportCaughtError("biology/mobs","update withered aggression",error,{cooldownTicks:80})}
  }
},20);

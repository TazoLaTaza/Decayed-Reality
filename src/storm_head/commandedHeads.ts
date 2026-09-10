import { setDeclaredProperty } from "../core/entityProperties.js";
import { system,world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearHeadRuntime,headBindings,headStates } from "./state.js";
export type CommandedSlot="center"|"left"|"right";
export const COMMANDED_SLOTS:readonly CommandedSlot[]=["center","left","right"];
export const COMMANDED_HEAD_OWNER="decayed:commanded_owner",COMMANDED_HEAD_SLOT="decayed:commanded_slot";
const owners=new Map<string,Entity>(),heads=new Map<string,Entity>(),missing=new Set<string>(),restoreAfter=new Map<string,number>(),restoreMisses=new Map<string,number>();
const RESTORE_RETRY_LIMIT=3;
let started=false,ownerCursor=0;
const key=(slot:CommandedSlot):string=>"decayed:commanded_head_"+slot;
export const commandedStage=(owner:Entity):number=>{const mark=owner.getComponent("minecraft:mark_variant")?.value??0;return mark>=101&&mark<=104?10:mark};
export const commandedSlotsForStage=(stage:number):readonly CommandedSlot[]=>stage>=40||stage<16?[]:stage>=30?COMMANDED_SLOTS:stage>=28?["center","right"]:["center"];
export const isCommandedHead=(head:Entity):boolean=>typeof head.getDynamicProperty(COMMANDED_HEAD_OWNER)==="string"||(head.typeId==="minecraft:ender_dragon"&&head.getComponent("minecraft:skin_id")?.value===10&&(head.getProperty("decayed:commanded_head")===true||head.getComponent("minecraft:scale")?.value===.4));
export const commandedHeadSlot=(head:Entity):CommandedSlot|undefined=>{const slot=head.getDynamicProperty(COMMANDED_HEAD_SLOT);return COMMANDED_SLOTS.includes(slot as CommandedSlot)?slot as CommandedSlot:undefined};
export const commandedHeadOwner=(head:Entity):Entity|undefined=>{
  const id=head.getDynamicProperty(COMMANDED_HEAD_OWNER);if(typeof id!=="string")return;
  const owner=owners.get(id)??cache.commandedWithers.find(e=>e.id===id);return owner?.isValid?owner:undefined;
};
export const managedCommandedHeads=():Entity[]=>[...heads.values()].filter(e=>e.isValid);
export const commandedHeadOwners=():Entity[]=>[...owners.values()].filter(e=>e.isValid);
const forget=(head:Entity):void=>{heads.delete(head.id);clearHeadRuntime(head.id);if(head.isValid)head.remove()};
export const removeCommandedHeads=(owner:Entity):void=>{
  for(const head of heads.values())if(head.isValid&&head.getDynamicProperty(COMMANDED_HEAD_OWNER)===owner.id)forget(head);
  for(const slot of COMMANDED_SLOTS){owner.setDynamicProperty(key(slot));setDeclaredProperty(owner,"decayed:separate_"+slot,false)}
};
export const reconcileCommandedHeads=(owner:Entity,stage=commandedStage(owner)):void=>{
  if(!owner.isValid)return;owners.set(owner.id,owner);
  const wanted=(owner.getComponent("minecraft:health")?.currentValue??0)>0?commandedSlotsForStage(stage):[];
  for(const slot of COMMANDED_SLOTS){
    const saved=owner.getDynamicProperty(key(slot)),matches=[...heads.values()].filter(h=>h.isValid&&h.getDynamicProperty(COMMANDED_HEAD_OWNER)===owner.id&&commandedHeadSlot(h)===slot).sort((a,b)=>a.id.localeCompare(b.id));
    let head=matches.find(h=>h.id===saved)??matches[0];
    if(!head&&typeof saved==="string"&&!missing.has(saved)&&system.currentTick>=(restoreAfter.get(saved)??0)){
      const restored=world.getEntity(saved),matchesOwner=restored?.isValid&&restored.getDynamicProperty(COMMANDED_HEAD_OWNER)===owner.id&&commandedHeadSlot(restored)===slot;
      restoreAfter.set(saved,system.currentTick+20);
      if(matchesOwner){heads.set(restored.id,restored);head=restored;restoreMisses.delete(saved)}
      else{const misses=(restoreMisses.get(saved)??0)+1;if(misses>=RESTORE_RETRY_LIMIT){missing.add(saved);restoreAfter.delete(saved);restoreMisses.delete(saved)}else restoreMisses.set(saved,misses)}
    }
    for(const duplicate of matches)if(duplicate!==head)forget(duplicate);
    if(!wanted.includes(slot)){
      if(head)forget(head);owner.setDynamicProperty(key(slot));setDeclaredProperty(owner,"decayed:separate_"+slot,false);continue;
    }
    if(!head&&typeof saved==="string"&&!missing.has(saved)){setDeclaredProperty(owner,"decayed:separate_"+slot,false);continue}
    if(!head){
      let created:Entity|undefined;
      try{
        created=owner.dimension.spawnEntity("minecraft:ender_dragon",owner.location,{spawnEvent:"decayed:storm_head_entity_commanded"});
        created.setDynamicProperty(COMMANDED_HEAD_OWNER,owner.id);created.setDynamicProperty(COMMANDED_HEAD_SLOT,slot);
        created.addTag("decayed:commanded_head");created.addTag(["bm1","bm2","bm3"][COMMANDED_SLOTS.indexOf(slot)]);
        setDeclaredProperty(created,"decayed:head_scale",.4);setDeclaredProperty(created,"decayed:has_beam",true);created.nameTag="Wither Storm Head";
        owner.setDynamicProperty(key(slot),created.id);heads.set(created.id,created);head=created;
      }catch(error){if(created?.isValid)created.remove();reportCaughtError("storm_head/commandedHeads","create owned slot",error);continue}
    }
    if(typeof saved==="string"){missing.delete(saved);restoreAfter.delete(saved)}
    if(head.dimension.id!==owner.dimension.id)head.teleport(owner.location,{dimension:owner.dimension});
    owner.setDynamicProperty(key(slot),head.id);setDeclaredProperty(owner,"decayed:separate_"+slot,true);headBindings.set(head.id,owner.id);
  }
};
const enroll=(entity:Entity):void=>{
  if(entity.typeId==="minecraft:ender_dragon"&&entity.getComponent("minecraft:skin_id")?.value===10)entity.nameTag="Wither Storm Head";
  if(entity.typeId==="minecraft:ender_dragon"&&typeof entity.getDynamicProperty(STORM_HEAD_OWNER)==="string"){bodyHeads.set(entity.id,entity);return}
  if(entity.typeId==="decayed:commanded_wither")owners.set(entity.id,entity);
  else if(entity.typeId==="minecraft:ender_dragon"&&isCommandedHead(entity))heads.set(entity.id,entity);
};
export const tickCommandedHeads=():void=>{
  for(const [id,head] of bodyHeads){if(!head.isValid){bodyHeads.delete(id);clearHeadRuntime(id);continue}const owner=stormHeadOwner(head);if(!owner){head.remove();bodyHeads.delete(id);clearHeadRuntime(id)}else{bodyOwners.set(owner.id,owner);if(head.dimension.id!==owner.dimension.id)head.teleport(owner.location,{dimension:owner.dimension})}}
  for(const [id,owner] of bodyOwners)if(!owner.isValid)bodyOwners.delete(id);
  for(const owner of cache.commandedWithers??[])if(owner.isValid)owners.set(owner.id,owner);
  for(const head of cache.stormHeadDragons??[])if(head.isValid){if(isCommandedHead(head))heads.set(head.id,head);else if(typeof head.getDynamicProperty(STORM_HEAD_OWNER)==="string")bodyHeads.set(head.id,head);const scale=head.getComponent("minecraft:scale")?.value??(isCommandedHead(head)?.4:1);if(head.getProperty("decayed:head_scale")!==scale)setDeclaredProperty(head,"decayed:head_scale",scale)}
  for(const head of heads.values())if(head.isValid&&!commandedHeadSlot(head))forget(head);
  const ownerEntries=[...owners];
  for(let i=0;i<Math.min(4,ownerEntries.length);i++){
    const [id,owner]=ownerEntries[(ownerCursor++)%ownerEntries.length];
    if(!owner.isValid){owners.delete(id);continue}
    try{reconcileCommandedHeads(owner)}catch(error){reportCaughtError("storm_head/commandedHeads","reconcile stage slots",error)}
  }
  for(const [id,head] of heads){
    if(!head.isValid){missing.add(id);heads.delete(id);clearHeadRuntime(id);continue}
    try{
      const ownerId=head.getDynamicProperty(COMMANDED_HEAD_OWNER);
      if(typeof ownerId!=="string"){forget(head);continue}
      const owner=commandedHeadOwner(head)??world.getEntity(ownerId);
      if(owner?.isValid&&owner.typeId==="decayed:commanded_wither"){owners.set(owner.id,owner);continue}
      if(system.currentTick>40)forget(head);
    }catch(error){reportCaughtError("storm_head/commandedHeads","clean orphaned head",error)}
  }
};
export const startCommandedHeadSystem=():void=>{
  if(started)return;started=true;
  world.afterEvents.entitySpawn.subscribe(({entity})=>enroll(entity));
  world.afterEvents.entityLoad.subscribe(({entity})=>enroll(entity));
  system.afterEvents.scriptEventReceive.subscribe(({id,sourceEntity})=>{if(id==="decayed:storm_heads"&&sourceEntity?.isValid)ensureStormBodyHeads(sourceEntity)});
  world.afterEvents.entityDie.subscribe(({deadEntity})=>{if(heads.has(deadEntity.id)||bodyHeads.has(deadEntity.id)){bodyHeads.delete(deadEntity.id);missing.add(deadEntity.id);heads.delete(deadEntity.id);clearHeadRuntime(deadEntity.id)}});
};

export const STORM_HEAD_OWNER="decayed:storm_owner",STORM_HEAD_SLOT="decayed:storm_slot";
const bodyHeads=new Map<string,Entity>(),bodyOwners=new Map<string,Entity>();
export const ownedStormHeads=():Entity[]=>[...bodyHeads.values()].filter(e=>e.isValid);
export const ownedStormBodies=():Entity[]=>[...bodyOwners.values()].filter(e=>e.isValid);
export const stormHeadOwner=(head:Entity):Entity|undefined=>{const id=head.getDynamicProperty(STORM_HEAD_OWNER);if(typeof id!=="string")return;const owner=bodyOwners.get(id)??world.getEntity(id);return owner?.isValid?owner:undefined};
export const ensureStormBodyHeads=(body:Entity):void=>{
  if(!body.isValid||body.typeId!=="minecraft:ender_dragon"||!body.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm"))return;
  bodyOwners.set(body.id,body);
  const candidates=[...new Map([...bodyHeads.values(),...(cache.stormHeadDragons??[])].filter(h=>h.isValid&&!isCommandedHead(h)&&(h.getDynamicProperty(STORM_HEAD_OWNER)===body.id||headBindings.get(h.id)===body.id)).map(h=>[h.id,h])).values()];
  for(let i=0;i<3;i++){
    const slot=COMMANDED_SLOTS[i],key="decayed:storm_head_"+slot,saved=body.getDynamicProperty(key);
    const linked=typeof saved==="string"?world.getEntity(saved):undefined;
    let head=linked?.isValid?linked:candidates.find(h=>h.getDynamicProperty(STORM_HEAD_SLOT)===slot||h.hasTag("bm"+(i+1))||headStates.get(h.id)?.seatIndex===i);
    if(!head&&typeof saved==="string"&&!missing.has(saved))continue;
    if(!head){head=body.dimension.spawnEntity("minecraft:ender_dragon",body.location,{spawnEvent:"decayed:storm_head_entity"});head.addTag("bm"+(i+1))}
    head.setDynamicProperty(STORM_HEAD_OWNER,body.id);head.setDynamicProperty(STORM_HEAD_SLOT,slot);setDeclaredProperty(head,"decayed:has_beam",true);
    body.setDynamicProperty(key,head.id);bodyHeads.set(head.id,head);headBindings.set(head.id,body.id);
    if(head.dimension.id!==body.dimension.id)head.teleport(body.location,{dimension:body.dimension});
    for(const other of candidates)if(other.id!==head.id&&other.getDynamicProperty(STORM_HEAD_SLOT)===slot){bodyHeads.delete(other.id);clearHeadRuntime(other.id);other.remove()}
  }
};

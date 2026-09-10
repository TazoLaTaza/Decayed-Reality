import { system,world } from "@minecraft/server";
import type { Entity,Vector2,Vector3 } from "@minecraft/server";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { ensureStormBodyHeads } from "../storm_head/commandedHeads.js";
export const REVIVE_LAYOUT="decayed:revive_layout",REVIVE_OWNER="decayed:revive_owner";
type Slot="left"|"right";
type Segment={id:string;position:Vector3;rotation:Vector2};
type Layout={dimension:string;center:Segment;left?:Segment;right?:Segment;complete?:boolean};
const snapshot=(entity:Entity):Segment=>({id:entity.id,position:{...entity.location},rotation:{...entity.getRotation()}});
const read=(owner:Entity):Layout|undefined=>{
  const value=owner.getDynamicProperty(REVIVE_LAYOUT);if(typeof value!=="string")return;
  try{return JSON.parse(value) as Layout}catch{return}
};
export const captureReviveLayout=(owner:Entity):Layout=>{
  const previous=read(owner);if(previous&&!previous.complete)return previous;
  const layout:Layout={dimension:owner.dimension.id,center:snapshot(owner)};
  const candidates=owner.dimension.getEntities({type:"minecraft:ender_dragon",location:owner.location,maxDistance:256}).filter(e=>e.isValid&&e.getComponent("minecraft:skin_id")?.value===2);
  const centers=candidates.filter(e=>e.getComponent("minecraft:variant")?.value===13);
  const belongs=(e:Entity)=>e.getDynamicProperty(REVIVE_OWNER)===owner.id||(!e.getDynamicProperty(REVIVE_OWNER)&&centers.sort((a,b)=>Math.hypot(a.location.x-e.location.x,a.location.y-e.location.y,a.location.z-e.location.z)-Math.hypot(b.location.x-e.location.x,b.location.y-e.location.y,b.location.z-e.location.z)||a.id.localeCompare(b.id))[0]?.id===owner.id);
  const distance=(e:Entity)=>Math.hypot(e.location.x-owner.location.x,e.location.y-owner.location.y,e.location.z-owner.location.z);
  for(const [slot,variant] of [["left",14],["right",15]] as const){
    const head=candidates.filter(e=>e.getComponent("minecraft:variant")?.value===variant&&belongs(e)).sort((a,b)=>distance(a)-distance(b))[0];
    if(head){head.setDynamicProperty(REVIVE_OWNER,owner.id);layout[slot]=snapshot(head)}
  }
  owner.setDynamicProperty(REVIVE_LAYOUT,JSON.stringify(layout));return layout;
};
export const transferReviveLayout=(owner:Entity,replacement:Entity):void=>{
  const layout=read(owner);if(!layout)return;
  layout.center=snapshot(replacement);
  for(const slot of ["left","right"] as Slot[]){const saved=layout[slot],entity=saved&&world.getEntity(saved.id);if(entity?.isValid)entity.setDynamicProperty(REVIVE_OWNER,replacement.id)}
  replacement.setDynamicProperty(REVIVE_LAYOUT,JSON.stringify(layout));
  if(pending.delete(owner.id))pending.set(replacement.id,replacement);
};
export const beginReviveLayout=(owner:Entity):void=>{
  const layout=captureReviveLayout(owner);owner.triggerEvent("decayed:play_dead_revive");
  for(const slot of ["left","right"] as Slot[]){const saved=layout[slot],entity=saved&&world.getEntity(saved.id);if(entity?.isValid)entity.triggerEvent("decayed:play_dead_revive")}
};
export const completeReviveLayout=(owner:Entity):boolean=>{
  const layout=read(owner)??captureReviveLayout(owner);if(layout.complete)return true;
  if(layout.dimension!==owner.dimension.id)throw new Error("Revive dimension changed; refusing to stack segments at the body.");
  for(const slot of ["left","right"] as Slot[]){
    const saved=layout[slot];if(!saved)continue;
    const entity=world.getEntity(saved.id);if(entity?.isValid){layout[slot]=snapshot(entity);continue}
    if(!owner.dimension.isChunkLoaded(saved.position))return false;
  }
  owner.setDynamicProperty(REVIVE_LAYOUT,JSON.stringify(layout));
  for(const slot of ["left","right"] as Slot[]){
    const saved=layout[slot];if(!saved)continue;
    let entity=world.getEntity(saved.id);
    if(!entity?.isValid){
      entity=owner.dimension.spawnEntity("minecraft:ender_dragon",saved.position,{spawnEvent:"decayed:phase.severed_"+slot+"_no_commands"});
      entity.setRotation(saved.rotation);entity.setDynamicProperty(REVIVE_OWNER,owner.id);layout[slot]=snapshot(entity);
      owner.setDynamicProperty(REVIVE_LAYOUT,JSON.stringify(layout));
    }else entity.triggerEvent("decayed:phase.severed_"+slot+"_no_commands");
    entity.addTag(slot==="left"?"s_l":"s_r");entity.nameTag=slot==="left"?"s_l":"s_r";
  }
  owner.triggerEvent("decayed:devour_phase1_no_commands");owner.addTag("splitted");owner.addTag("big");
  ensureStormBodyHeads(owner);layout.complete=true;owner.setDynamicProperty(REVIVE_LAYOUT,JSON.stringify(layout));return true;
};
const pending=new Map<string,Entity>();
scheduleInterval("systems/reviveLayout/retry","gameplay",()=>{
  let budget=Math.min(2,pending.size);for(const [id,owner] of pending){if(!budget--)break;pending.delete(id);if(!owner.isValid)continue;try{if(!completeReviveLayout(owner))pending.set(id,owner)}catch(error){reportCaughtError("systems/reviveLayout","retry saved segment layout",error)}}
},20);
system.afterEvents.scriptEventReceive.subscribe(({id,sourceEntity})=>{
  if(!sourceEntity?.isValid||sourceEntity.typeId!=="minecraft:ender_dragon")return;
  try{
    if(id==="decayed:revive_capture")beginReviveLayout(sourceEntity);
    if(id==="decayed:revive_complete"&&!completeReviveLayout(sourceEntity))pending.set(sourceEntity.id,sourceEntity);
  }catch(error){reportCaughtError("systems/reviveLayout","preserve Play Dead segment layout",error)}
});

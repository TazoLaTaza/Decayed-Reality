import {EquipmentSlot,ItemLockMode,ItemStack,world} from "@minecraft/server";
import type {Player} from "@minecraft/server";
import {countRuntimeOperation,profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";

export const WEAKNESS_ITEM="decayed:weakness",BROKEN_MIND_ITEM="decayed:broken_mind";
export const SICKNESS_SLOT_MAP:readonly (readonly number[])[]=[[],[13,31],[12,13,14,30,31,32],[11,12,13,14,15,29,30,31,32,33],[10,11,12,13,14,15,16,28,29,30,31,32,33,34],[9,10,11,12,13,14,15,16,17,27,28,29,30,31,32,33,34,35]];
const OWNER="decayed:sickness_item_owner",SLOT="decayed:sickness_item_slot",states=new WeakMap<Player,{stage:number;cursor:number;dirty:Set<number>}>();
const systemItem=(item:ItemStack|undefined):boolean=>!!item&&[WEAKNESS_ITEM,BROKEN_MIND_ITEM].includes(item.typeId)&&typeof item.getDynamicProperty(OWNER)==="string";
const owned=(item:ItemStack|undefined,player:Player):boolean=>systemItem(item)&&item!.getDynamicProperty(OWNER)===player.id;
const placeholder=(player:Player,slot:number|"head"):ItemStack=>{const item=new ItemStack(slot==="head"?BROKEN_MIND_ITEM:WEAKNESS_ITEM);item.lockMode=ItemLockMode.slot;item.keepOnDeath=true;item.setDynamicProperty(OWNER,player.id);item.setDynamicProperty(SLOT,String(slot));return item};
const replace=(player:Player,item:ItemStack|undefined,write:(item:ItemStack)=>void,next:ItemStack):void=>{
 let dropped:ReturnType<Player["dimension"]["spawnItem"]>|undefined;
 try{if(item&&!systemItem(item)){dropped=player.dimension.spawnItem(item,{...player.location,y:player.location.y+.5});if(!dropped?.isValid)throw new Error("Item ejection returned no valid drop")}write(next)}
 catch(error){if(dropped?.isValid)dropped.remove();throw error}
};
export const maintainSicknessInventory=(player:Player,stage:number,force=false):void=>{
 stage=Math.max(0,Math.min(5,Math.floor(stage)));const inventory=player.getComponent("minecraft:inventory")?.container;if(!inventory)return;
 let state=states.get(player);if(!state){state={stage:-1,cursor:0,dirty:new Set()};states.set(player,state)}
 const changed=state.stage!==stage||force,slots=new Set(SICKNESS_SLOT_MAP[stage]),visit=new Set<number>(changed?Array.from({length:Math.min(36,inventory.size)},(_,i)=>i):[...state.dirty].slice(0,6));state.dirty.clear();
 if(!changed)for(let n=0;n<6;n++)visit.add(state.cursor++%Math.min(36,inventory.size));
 for(const slot of visit){countRuntimeOperation("inventoryReads");const item=inventory.getItem(slot);
  if(slots.has(slot)){
   if(owned(item,player)&&item!.typeId===WEAKNESS_ITEM&&item!.getDynamicProperty(SLOT)===String(slot)&&item!.lockMode===ItemLockMode.slot&&item!.keepOnDeath)continue;
   replace(player,item,next=>inventory.setItem(slot,next),placeholder(player,slot));
  }else if(systemItem(item))inventory.setItem(slot);
 }
 const equipment=player.getComponent("minecraft:equippable"),head=equipment?.getEquipment(EquipmentSlot.Head);
 if(stage===5&&equipment){if(!owned(head,player)||head!.typeId!==BROKEN_MIND_ITEM||head!.lockMode!==ItemLockMode.slot||!head!.keepOnDeath)replace(player,head,item=>{if(!equipment.setEquipment(EquipmentSlot.Head,item))throw new Error("Broken Mind equip rejected")},placeholder(player,"head"))}
 else if(equipment&&systemItem(head)&&head!.typeId===BROKEN_MIND_ITEM)equipment.setEquipment(EquipmentSlot.Head,undefined);
 state.stage=stage;
};
world.afterEvents.playerInventoryItemChange.subscribe(profileCallback("biology/sickness/inventory-change",({player,slot})=>{const state=states.get(player);if(state&&slot>=0&&slot<36)state.dirty.add(slot)}));
world.afterEvents.entitySpawn.subscribe(profileCallback("biology/sickness/stray-drop",({entity})=>{if(entity.typeId!=="minecraft:item")return;try{if(systemItem(entity.getComponent("minecraft:item")?.itemStack))entity.remove()}catch(error){reportCaughtError("biology/sickness","remove stray reserved item",error)}}));

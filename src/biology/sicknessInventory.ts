import {EquipmentSlot,ItemLockMode,ItemStack,world} from "@minecraft/server";
import type {Player} from "@minecraft/server";
import {countRuntimeOperation,profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {BROKEN_MIND_ITEM,brokenMindItemId,isBrokenMindItem} from "./sicknessAppearance.js";

export {BROKEN_MIND_ITEM} from "./sicknessAppearance.js";
export const WEAKNESS_ITEM="decayed:weakness";
const OWNER="decayed:sickness_item_owner",SLOT="decayed:sickness_item_slot",states=new WeakMap<Player,{stage:number;dirty:Set<number>}>();
const systemItem=(item:ItemStack|undefined):boolean=>!!item&&(item.typeId===WEAKNESS_ITEM||isBrokenMindItem(item.typeId))&&typeof item.getDynamicProperty(OWNER)==="string";
const owned=(item:ItemStack|undefined,player:Player):boolean=>systemItem(item)&&item!.getDynamicProperty(OWNER)===player.id;
<<<<<<< HEAD
const slotLockItem=(player:Player,slot:number|"head",id=slot==="head"?BROKEN_MIND_ITEM:WEAKNESS_ITEM):ItemStack=>{const item=new ItemStack(id);item.lockMode=ItemLockMode.slot;item.keepOnDeath=true;item.setDynamicProperty(OWNER,player.id);item.setDynamicProperty(SLOT,String(slot));return item};
=======
const placeholder=(player:Player,slot:number|"head"):ItemStack=>{const item=new ItemStack(slot==="head"?BROKEN_MIND_ITEM:WEAKNESS_ITEM);item.lockMode=ItemLockMode.slot;item.keepOnDeath=true;item.setDynamicProperty(OWNER,player.id);item.setDynamicProperty(SLOT,String(slot));return item};
>>>>>>> parent of 3bf12f08 (e)
const replace=(player:Player,item:ItemStack|undefined,write:(item:ItemStack)=>void,next:ItemStack):void=>{
 let dropped:ReturnType<Player["dimension"]["spawnItem"]>|undefined;
 try{if(item&&!systemItem(item)){dropped=player.dimension.spawnItem(item,{...player.location,y:player.location.y+.5});if(!dropped?.isValid)throw new Error("Item ejection returned no valid drop")}write(next)}
 catch(error){if(dropped?.isValid)dropped.remove();throw error}
};
export const maintainSicknessInventory=(player:Player,stage:number,force=false):void=>{
 stage=Math.max(0,Math.min(5,Math.floor(stage)));const inventory=player.getComponent("minecraft:inventory")?.container;if(!inventory)return;
 let state=states.get(player);if(!state){state={stage:-1,dirty:new Set()};states.set(player,state)}
 const changed=state.stage!==stage||force,visit=new Set<number>(changed?Array.from({length:Math.min(36,inventory.size)},(_,i)=>i):[...state.dirty].slice(0,6));
 if(changed){player.setProperty("decayed:sickness_stage",stage);if(stage===0)player.setProperty("decayed:sickness_texture",0);else if(!Number(player.getProperty("decayed:sickness_texture")))player.setProperty("decayed:sickness_texture",1+Math.floor(Math.random()*3))}
 for(const slot of visit){countRuntimeOperation("inventoryReads");const item=inventory.getItem(slot);
  if(owned(item,player)&&item!.typeId===WEAKNESS_ITEM)inventory.setItem(slot);state.dirty.delete(slot);
 }
 const equipment=player.getComponent("minecraft:equippable"),head=equipment?.getEquipment(EquipmentSlot.Head);
<<<<<<< HEAD
 const appearance=brokenMindItemId(stage,Number(player.getProperty("decayed:sickness_texture")));
 if(stage>=1&&equipment){if(!owned(head,player)||head!.typeId!==appearance||head!.lockMode!==ItemLockMode.slot||!head!.keepOnDeath)replace(player,head,item=>{if(!equipment.setEquipment(EquipmentSlot.Head,item))throw new Error("Broken Mind equip rejected")},slotLockItem(player,"head",appearance))}
 else if(equipment&&systemItem(head)&&isBrokenMindItem(head!.typeId))equipment.setEquipment(EquipmentSlot.Head,undefined);
=======
 if(stage===5&&equipment){if(!owned(head,player)||head!.typeId!==BROKEN_MIND_ITEM||head!.lockMode!==ItemLockMode.slot||!head!.keepOnDeath)replace(player,head,item=>{if(!equipment.setEquipment(EquipmentSlot.Head,item))throw new Error("Broken Mind equip rejected")},placeholder(player,"head"))}
 else if(equipment&&systemItem(head)&&head!.typeId===BROKEN_MIND_ITEM)equipment.setEquipment(EquipmentSlot.Head,undefined);
>>>>>>> parent of 3bf12f08 (e)
 state.stage=stage;
};
export const shiftSicknessInventory=(player:Player,stage:number):number=>{
 if(!Number.isInteger(stage)||stage<1||stage>5||!player.isValid||(player.getComponent("minecraft:health")?.currentValue??0)<=0)return 0;
 const inventory=player.getComponent("minecraft:inventory")?.container;if(!inventory)return 0;
 const slots:number[]=[],occupied:number[]=[];
 for(let slot=0;slot<Math.min(36,inventory.size);slot++){countRuntimeOperation("inventoryReads");const item=inventory.getItem(slot);if(item&&(systemItem(item)||item.lockMode!==ItemLockMode.none))continue;slots.push(slot);if(item)occupied.push(slot);}
 let swaps=0;for(let n=0;n<Math.min(3,Math.max(1,Math.ceil(stage/2)))&&occupied.length&&slots.length>1;n++){
  const a=occupied[Math.floor(Math.random()*occupied.length)],others=slots.filter(slot=>slot!==a),b=others[Math.floor(Math.random()*others.length)];inventory.swapItems(a,b,inventory);swaps++;slots.splice(slots.indexOf(a),1);slots.splice(slots.indexOf(b),1);for(let i=occupied.length-1;i>=0;i--)if(occupied[i]===a||occupied[i]===b)occupied.splice(i,1);
 }return swaps;
};
world.afterEvents.playerInventoryItemChange.subscribe(profileCallback("biology/sickness/inventory-change",({player,slot})=>{const state=states.get(player);if(state&&slot>=0&&slot<36)state.dirty.add(slot)}));
world.afterEvents.entitySpawn.subscribe(profileCallback("biology/sickness/stray-drop",({entity})=>{if(entity.typeId!=="minecraft:item")return;try{if(systemItem(entity.getComponent("minecraft:item")?.itemStack))entity.remove()}catch(error){reportCaughtError("biology/sickness","remove stray reserved item",error)}}));

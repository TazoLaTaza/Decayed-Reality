import {system,world,GameMode} from "@minecraft/server";
import {profileBlockComponent,profileCallback} from "../core/RuntimePerformance.js";
system.beforeEvents.startup.subscribe(profileCallback("witheringGrass/startup",({blockComponentRegistry})=>blockComponentRegistry.registerCustomComponent("decayed:withering_grass",profileBlockComponent("witheringGrass/interact",{
 onPlayerInteract:({block,player})=>{
  if(!player)return;const inventory=player.getComponent("minecraft:inventory")?.container,slot=player.selectedSlotIndex,item=inventory?.getItem(slot);if(!item)return;
  if(item.typeId==="minecraft:bone_meal"){
   const above=block.above();if(!above?.isAir)return;above.setType("minecraft:short_grass");block.dimension.playSound("item.bone_meal.use",above.location);
   if(player.getGameMode()!==GameMode.Creative){if(item.amount===1)inventory!.setItem(slot);else{item.amount--;inventory!.setItem(slot,item)}}
  }else if(/_hoe$/.test(item.typeId)&&block.above()?.isAir)block.setType("minecraft:farmland");
  else if(/_shovel$/.test(item.typeId)&&block.above()?.isAir)block.setType("minecraft:grass_path");
  else return;
  if(item.typeId!=="minecraft:bone_meal"&&player.getGameMode()!==GameMode.Creative){const durability=item.getComponent("minecraft:durability"),level=item.getComponent("minecraft:enchantable")?.getEnchantment("unbreaking")?.level??0;if(durability&&Math.random()*100<durability.getDamageChance(level)){if(durability.damage+1>=durability.maxDurability){inventory!.setItem(slot);block.dimension.playSound("random.break",player.location)}else{durability.damage++;inventory!.setItem(slot,item)}}}
 }
}))));

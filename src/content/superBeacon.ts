import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { state, withState } from "./blockState.js";
import { GameMode, ItemStack, system, world } from "@minecraft/server";
import type { Block, Player } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { center, containerOf, dropInventory, ensureInventory, takeOne } from "./inventory.js";
import { reconcileStormCatalysts,removeStormCatalyst,updateStormCatalyst } from "../systems/stormCatalystAttraction.js";
import {useStormCatalystControls} from "./stormCatalystControls.js";
const BLOCK="decayed:super_beacon",ENTITY="decayed:super_beacon_inventory";
const recipes:Readonly<Record<string,readonly [number,string]>>={
  "minecraft:sand":[6,"decayed:decayed_sand"],"minecraft:torch":[3,"decayed:withered_torch"],"minecraft:redstone":[6,"decayed:withered_dust"],"minecraft:cobblestone":[6,"decayed:withered_cobblestone"],"minecraft:dirt":[6,"decayed:withered_dirt"]
};
const active=(block:Block):boolean=>{
  const minerals=new Set(["minecraft:lapis_block","minecraft:iron_block","minecraft:gold_block","minecraft:diamond_block","minecraft:emerald_block","minecraft:netherite_block"]);
  for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){const b=block.offset({x,y:-1,z});if(!b||!minerals.has(b.typeId))return false}
  return true;
};
const interact=(block:Block,player:Player):void=>{
  const entity=ensureInventory(block,ENTITY),stored=containerOf(entity),inventory=player.getComponent("minecraft:inventory")?.container;
  if(!stored||!inventory)return;
  const slot=player.selectedSlotIndex,item=inventory.getItem(slot);
  if(!player.isSneaking&&!item){useStormCatalystControls(block,entity,player,"power");return}
  if(!player.isSneaking&&(item?.typeId==="minecraft:compass"||item?.typeId==="minecraft:clock")){useStormCatalystControls(block,entity,player,item.typeId==="minecraft:compass"?"mode":"range");return}
  if(player.isSneaking){
    for(let i=stored.size-1;i>=0;i--){const value=stored.getItem(i);if(!value)continue;block.dimension.spawnItem(value,{...center(block.location),y:block.location.y+1});stored.setItem(i);return}
    if(!item){useStormCatalystControls(block,entity,player,"lock");return}
    player.onScreenDisplay.setActionBar("Storm Catalyst Beacon: deposit 6 sand, redstone, cobblestone or dirt; 3 torches. Use a 3×3 lapis or mineral-block base.");return;
  }
  if(!item)return;
  const recipe=recipes[item.typeId];
  if(!recipe){player.onScreenDisplay.setActionBar("This item has no Storm Catalyst Beacon recipe.");return}
  const first=stored.getItem(0);if(first&&!first.isStackableWith(item)){player.onScreenDisplay.setActionBar("Sneak-use to retrieve the previous ingredients.");return}
  if(first&&first.amount>=recipe[0]){player.onScreenDisplay.setActionBar("Complete the 3×3 lapis or mineral-block base to activate.");return}
  const one=item.clone();one.amount=1;stored.addItem(one);
  if(player.getGameMode()!==GameMode.Creative)takeOne(inventory,slot);
  player.playSound("random.pop");
  player.onScreenDisplay.setActionBar("Storm Catalyst Beacon: "+(stored.getItem(0)?.amount??0)+"/"+recipe[0]);
};
system.beforeEvents.startup.subscribe(profileCallback("content/superBeacon/event:StartupBeforeEventSignal",({blockComponentRegistry:r})=>r.registerCustomComponent(BLOCK,profileBlockComponent("content/superBeacon/block",{
  onPlayerInteract:({block,player})=>{if(player)interact(block,player)},
  onTick:({block})=>{
    const entity=ensureInventory(block,ENTITY),enabled=active(block),was=state(block.permutation,"decayed:active")===true;
    (countRuntimeOperation("propertyWrites"),entity.setProperty("decayed:active",enabled));
    updateStormCatalyst(entity,center(block.location),enabled);
    if(enabled!==was){block.setPermutation(withState(block.permutation,"decayed:active",enabled));block.dimension.playSound("decayed:ambient.super_beacon."+(enabled?"activate":"deactivate"),block.location)}
    if(!enabled)return;
    const inventory=containerOf(entity),item=inventory?.getItem(0),recipe=item&&recipes[item.typeId];
    if(inventory&&item&&recipe&&item.amount>=recipe[0]){
      block.dimension.spawnItem(new ItemStack(recipe[1]),{...center(block.location),y:block.location.y+1.5});
      if(item.amount===recipe[0])inventory.setItem(0);else{item.amount-=recipe[0];inventory.setItem(0,item)}
      block.dimension.playSound("decayed:ambient.super_beacon.activate",block.location);
    }
  }
}))));
world.afterEvents.playerBreakBlock.subscribe(profileCallback("content/superBeacon/event:PlayerBreakBlockAfterEventSignal",({block,brokenBlockPermutation})=>{
  if(brokenBlockPermutation.type.id!==BLOCK)return;
  for(const entity of (countRuntimeOperation("entityQueries"),block.dimension.getEntities({type:ENTITY,location:center(block.location),maxDistance:0.2}))){removeStormCatalyst(entity.id);dropInventory(entity);entity.remove()}
}));
scheduleInterval("content/beacon","gameplay",()=>{
  const loaded=new Set<string>();
  for(const dimension of cache.dimensions)for(const entity of (countRuntimeOperation("entityQueries"),dimension.getEntities({type:ENTITY})))try{
    const block=(countRuntimeOperation("blockQueries"),dimension.getBlock(entity.location));if(!block)continue;
    if(block.typeId!==BLOCK){removeStormCatalyst(entity.id);dropInventory(entity);entity.remove();continue}
    loaded.add(entity.id);updateStormCatalyst(entity,center(block.location),state(block.permutation,"decayed:active")===true);
  }catch(error){reportCaughtError("content/beacon","maintain inventory",error)}
  reconcileStormCatalysts(loaded);
},20);

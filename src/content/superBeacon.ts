import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { state, withState } from "./blockState.js";
import { GameMode, ItemStack, system, world } from "@minecraft/server";
import type { Block, Player } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { center, containerOf, dropInventory, ensureInventory, takeOne } from "./inventory.js";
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
  if(player.isSneaking||!item){
    for(let i=stored.size-1;i>=0;i--){const value=stored.getItem(i);if(!value)continue;block.dimension.spawnItem(value,{...center(block.location),y:block.location.y+1});stored.setItem(i);return}
    player.onScreenDisplay.setActionBar("Super Beacon: deposit 6 sand, redstone, cobblestone or dirt; 3 torches. Use a 3×3 lapis or mineral-block base.");return;
  }
  const recipe=recipes[item.typeId];
  if(!recipe){player.onScreenDisplay.setActionBar("This item has no Super Beacon recipe.");return}
  const first=stored.getItem(0);if(first&&!first.isStackableWith(item)){player.onScreenDisplay.setActionBar("Sneak-use to retrieve the previous ingredients.");return}
  if(first&&first.amount>=recipe[0]){player.onScreenDisplay.setActionBar("Complete the 3×3 lapis or mineral-block base to activate.");return}
  const one=item.clone();one.amount=1;stored.addItem(one);
  if(player.getGameMode()!==GameMode.Creative)takeOne(inventory,slot);
  player.playSound("random.pop");
  player.onScreenDisplay.setActionBar("Super Beacon: "+(stored.getItem(0)?.amount??0)+"/"+recipe[0]);
};
system.beforeEvents.startup.subscribe(profileCallback("content/superBeacon/event:StartupBeforeEventSignal",({blockComponentRegistry:r})=>r.registerCustomComponent(BLOCK,profileBlockComponent("content/superBeacon/block",{
  onPlayerInteract:({block,player})=>{if(player)interact(block,player)},
  onTick:({block})=>{
    const entity=ensureInventory(block,ENTITY),enabled=active(block),was=state(block.permutation,"decayed:active")===true;
    (countRuntimeOperation("propertyWrites"),entity.setProperty("decayed:active",enabled));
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
  for(const entity of (countRuntimeOperation("entityQueries"),block.dimension.getEntities({type:ENTITY,location:center(block.location),maxDistance:0.2}))){dropInventory(entity);entity.remove()}
}));
scheduleInterval("content/beacon","gameplay",()=>{
  for(const dimension of cache.dimensions)for(const entity of (countRuntimeOperation("entityQueries"),dimension.getEntities({type:ENTITY})))try{
    const block=(countRuntimeOperation("blockQueries"),dimension.getBlock(entity.location));if(!block)continue;
    if(block.typeId!==BLOCK){dropInventory(entity);entity.remove();continue}
  }catch(error){reportCaughtError("content/beacon","maintain inventory",error)}
},20);

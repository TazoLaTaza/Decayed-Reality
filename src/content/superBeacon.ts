import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { state, withState } from "./blockState.js";
import { GameMode, ItemStack, system, world } from "@minecraft/server";
import type { Block, Entity, Player } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { scheduleInterval,scheduleNextTick } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { center, containerOf, ensureInventory, takeOne } from "./inventory.js";
import { reconcileStormCatalysts,updateStormCatalyst,stormCatalystStatus } from "../systems/stormCatalystAttraction.js";
import {useStormCatalystControls} from "./stormCatalystControls.js";
import {CATALYST_COLLISION} from "./stormCatalystLayout.js";
import {assembleCatalyst,catalystFoundation,catalystIntegrity,catalystPlacementClear,catalystRemoving,catalystRoot,dismantleCatalyst} from "./stormCatalystStructure.js";
const BLOCK="decayed:super_beacon",ENTITY="decayed:super_beacon_inventory";
const recipes:Readonly<Record<string,readonly [number,string]>>={
  "minecraft:sand":[6,"decayed:decayed_sand"],"minecraft:torch":[3,"decayed:withered_torch"],"minecraft:redstone":[6,"decayed:withered_dust"],"minecraft:cobblestone":[6,"decayed:withered_cobblestone"],"minecraft:dirt":[6,"decayed:withered_dirt"]
};
const lever=(entity:Entity):void=>{const enabled=stormCatalystStatus(entity).active;for(const property of ["decayed:lever_on","decayed:powered"])if(entity.getProperty(property)!==enabled){countRuntimeOperation("propertyWrites");entity.setProperty(property,enabled);}};
const control=(block:Block,entity:Entity,player:Player,action:Parameters<typeof useStormCatalystControls>[3]):void=>{useStormCatalystControls(block,entity,player,action);lever(entity);};
const interact=(block:Block,player:Player):void=>{
  const entity=ensureInventory(block,ENTITY),stored=containerOf(entity),inventory=player.getComponent("minecraft:inventory")?.container;
  if(!stored||!inventory||catalystRemoving(entity))return;
  const slot=player.selectedSlotIndex,item=inventory.getItem(slot);
  if(!player.isSneaking&&!item){control(block,entity,player,"power");return}
  if(!player.isSneaking&&(item?.typeId==="minecraft:compass"||item?.typeId==="minecraft:clock")){control(block,entity,player,item.typeId==="minecraft:compass"?"mode":"range");return}
  if(player.isSneaking){
    for(let i=stored.size-1;i>=0;i--){const value=stored.getItem(i);if(!value)continue;block.dimension.spawnItem(value,{...center(block.location),y:block.location.y+1});stored.setItem(i);return}
    if(!item){control(block,entity,player,"lock");return}
    player.onScreenDisplay.setActionBar("Storm Catalyst Beacon: deposit 6 sand, redstone, cobblestone or dirt; 3 torches. Use eight stone bricks around a central gold block.");return;
  }
  if(!item)return;
  const recipe=recipes[item.typeId];
  if(!recipe){player.onScreenDisplay.setActionBar("This item has no Storm Catalyst Beacon recipe.");return}
  const first=stored.getItem(0);if(first&&!first.isStackableWith(item)){player.onScreenDisplay.setActionBar("Sneak-use to retrieve the previous ingredients.");return}
  if(first&&first.amount>=recipe[0]){player.onScreenDisplay.setActionBar("Complete the stone-brick base with a central gold block to activate.");return}
  const one=item.clone();one.amount=1;stored.addItem(one);
  if(player.getGameMode()!==GameMode.Creative)takeOne(inventory,slot);
  player.playSound("random.pop");
  player.onScreenDisplay.setActionBar("Storm Catalyst Beacon: "+(stored.getItem(0)?.amount??0)+"/"+recipe[0]);
};
const tick=(block:Block):void=>{
    const entity=ensureInventory(block,ENTITY);if(catalystRemoving(entity)){dismantleCatalyst(entity);return;}
    const integrity=state(block.permutation,"decayed:assembled")!==true&&!assembleCatalyst(block)?"defer":catalystIntegrity(block);if(integrity==="missing"){dismantleCatalyst(entity);return;}
    const enabled=integrity==="complete"&&catalystFoundation(block),was=state(block.permutation,"decayed:active")===true;
    if(entity.getProperty("decayed:active")!==enabled){countRuntimeOperation("propertyWrites");entity.setProperty("decayed:active",enabled);}
    updateStormCatalyst(entity,center(block.location),enabled);
    lever(entity);
    if(enabled!==was){block.setPermutation(withState(block.permutation,"decayed:active",enabled));block.dimension.playSound("decayed:ambient.super_beacon."+(enabled?"activate":"deactivate"),block.location)}
    if(!enabled)return;
    const inventory=containerOf(entity),item=inventory?.getItem(0),recipe=item&&recipes[item.typeId];
    if(inventory&&item&&recipe&&item.amount>=recipe[0]){
      block.dimension.spawnItem(new ItemStack(recipe[1]),{...center(block.location),y:block.location.y+1.5});
      if(item.amount===recipe[0])inventory.setItem(0);else{item.amount-=recipe[0];inventory.setItem(0,item)}
      block.dimension.playSound("decayed:ambient.super_beacon.activate",block.location);
    }
};
const safelyTick=(block:Block):void=>{try{tick(block);}catch(error){reportCaughtError("content/beacon","update catalyst entity",error,{cooldownTicks:100});}};
const foundationMaterials=new Set(["minecraft:gold_block","minecraft:stonebrick","minecraft:stone_bricks"]);
const foundationChanged=(block:Block):void=>{const dimension=block.dimension,y=block.y+1;if(y>=dimension.heightRange.max)return;for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){const pos={x:block.x+x,y,z:block.z+z};if(!dimension.isChunkLoaded(pos))continue;countRuntimeOperation("blockQueries");const root=dimension.getBlock(pos);if(root?.typeId===BLOCK)safelyTick(root);}};
world.afterEvents.playerPlaceBlock.subscribe(profileCallback("content/beacon/foundation",({block})=>{if(foundationMaterials.has(block.typeId))foundationChanged(block);}));
system.beforeEvents.startup.subscribe(profileCallback("content/superBeacon/event:StartupBeforeEventSignal",({blockComponentRegistry:r})=>{
 r.registerCustomComponent(BLOCK,profileBlockComponent("content/superBeacon/block",{
  beforeOnPlayerPlace:event=>{if(catalystPlacementClear(event.block))return;event.cancel=true;const player=event.player;scheduleNextTick("content/beacon/placement","gameplay",()=>{if(player?.isValid)player.onScreenDisplay.setActionBar("Storm Catalyst Beacon needs clear space around its body and above its piston.");});},
  onPlace:({block})=>safelyTick(block),onPlayerInteract:({block,player})=>{if(player)interact(block,player);},onTick:({block})=>safelyTick(block)
 }));
 r.registerCustomComponent(CATALYST_COLLISION,profileBlockComponent("content/superBeacon/collision",{onPlayerInteract:({block,player})=>{const root=catalystRoot(block);if(!root||!player||!block.dimension.isChunkLoaded(root))return;const anchor=block.dimension.getBlock(root);if(anchor?.typeId===BLOCK)interact(anchor,player);}}));
}));
world.afterEvents.playerBreakBlock.subscribe(profileCallback("content/superBeacon/event:PlayerBreakBlockAfterEventSignal",({block,brokenBlockPermutation})=>{
  if(foundationMaterials.has(brokenBlockPermutation.type.id))foundationChanged(block);
  const root=catalystRoot(block,brokenBlockPermutation);if(!root)return;
  try{const entities=(countRuntimeOperation("entityQueries"),block.dimension.getEntities({type:ENTITY,location:center(root),maxDistance:0.2}));for(let i=0;i<entities.length;i++)dismantleCatalyst(entities[i],i===0);if(!entities.length&&brokenBlockPermutation.type.id===BLOCK)block.dimension.spawnItem(new ItemStack(BLOCK),center(root));}catch(error){reportCaughtError("content/beacon","dismantle catalyst entity",error);}
}));
scheduleInterval("content/beacon","gameplay",()=>{
  const loaded=new Set<string>(),seen=new Set<string>();
  for(const dimension of cache.dimensions)for(const entity of (countRuntimeOperation("entityQueries"),dimension.getEntities({type:ENTITY})))try{
    const location={x:Math.floor(entity.location.x),y:Math.floor(entity.location.y),z:Math.floor(entity.location.z)},key=dimension.id+":"+location.x+","+location.y+","+location.z,refund=!seen.has(key);seen.add(key);
    if(catalystRemoving(entity)){dismantleCatalyst(entity,refund);continue;}
    if(!dimension.isChunkLoaded(location))continue;const block=(countRuntimeOperation("blockQueries"),dimension.getBlock(location));if(!block)continue;
    if(block.typeId!==BLOCK){dismantleCatalyst(entity,refund);continue}
    loaded.add(entity.id);updateStormCatalyst(entity,center(block.location),state(block.permutation,"decayed:active")===true);lever(entity);
  }catch(error){reportCaughtError("content/beacon","maintain inventory",error)}
  reconcileStormCatalysts(loaded);
},20);

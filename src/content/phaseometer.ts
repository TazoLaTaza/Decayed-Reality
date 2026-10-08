import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { EasingType, Player, world } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { stormDetails, stormState } from "./stormState.js";
const ids=new Set(["decayed:phaseometer","decayed:phaseometer_upgrade"]),active=new Map<string,{player:Player;dimension:string;slot:number;item:string}>();
const marker="§d§e§c§a§y§e§d§p§h";
const stop=(player:Player):void=>{
  const tracked=active.delete(player.id);
  if(!player.isValid)return;
  if(!tracked&&(countRuntimeOperation("dynamicReads"),player.getDynamicProperty("decayed:phaseometer_active"))!==true)return;
  (countRuntimeOperation("dynamicWrites"),player.setDynamicProperty("decayed:phaseometer_active",false));
  player.camera.setFov();
  player.onScreenDisplay.setTitle("",{stayDuration:0,fadeInDuration:0,fadeOutDuration:0});
  player.onScreenDisplay.setActionBar("");
  player.playSound("item.spyglass.stop_using");
};
world.afterEvents.itemStartUse.subscribe(profileCallback("content/phaseometer/event:ItemStartUseAfterEventSignal",({source,itemStack})=>{
  if(!ids.has(itemStack.typeId)||active.has(source.id))return;
  active.set(source.id,{player:source,dimension:source.dimension.id,slot:source.selectedSlotIndex,item:itemStack.typeId});
  (countRuntimeOperation("dynamicWrites"),source.setDynamicProperty("decayed:phaseometer_active",true));
  source.camera.setFov({fov:30,easeOptions:{easeType:EasingType.InOutCubic,easeTime:0.25}});
  source.playSound("item.spyglass.use");
}));
world.afterEvents.itemStopUse.subscribe(profileCallback("content/phaseometer/event:ItemStopUseAfterEventSignal",({source,itemStack})=>{if(itemStack&&ids.has(itemStack.typeId))stop(source)}));
world.afterEvents.itemCompleteUse.subscribe(profileCallback("content/phaseometer/event:ItemCompleteUseAfterEventSignal",({source,itemStack})=>{if(itemStack&&ids.has(itemStack.typeId))stop(source)}));
world.afterEvents.playerDimensionChange.subscribe(profileCallback("content/phaseometer/event:PlayerDimensionChangeAfterEventSignal",({player})=>stop(player)));
world.afterEvents.entityDie.subscribe(profileCallback("content/phaseometer/event:EntityDieAfterEventSignal",({deadEntity})=>{if(deadEntity instanceof Player)stop(deadEntity)}));
world.afterEvents.playerLeave.subscribe(profileCallback("content/phaseometer/event:PlayerLeaveAfterEventSignal",({playerId})=>active.delete(playerId)));
world.afterEvents.playerSpawn.subscribe(profileCallback("content/phaseometer/event:PlayerSpawnAfterEventSignal",({player})=>stop(player)));
scheduleInterval("content/phaseometer","visual",()=>{
  for(const player of cache.players)if(!active.has(player.id)&&(countRuntimeOperation("dynamicReads"),player.getDynamicProperty("decayed:phaseometer_active"))===true)stop(player);
  for(const entry of active.values())try{
    const {player}=entry;
    if(!player.isValid){active.delete(player.id);continue}
    const item=player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
    if(player.dimension.id!==entry.dimension||player.selectedSlotIndex!==entry.slot||item?.typeId!==entry.item){stop(player);continue}
    const origin=player.getHeadLocation(),view=player.getViewDirection();
    let best:typeof cache.dragons[number]|undefined,bestDistance=Infinity;
    for(const entity of [...cache.commandedWithers,...cache.stormDragonData.filter(d=>!d.isHead&&(d.isMainStorm||d.isAuraSource)).map(d=>d.entity)]){
      if(!entity.isValid||entity.dimension.id!==player.dimension.id)continue;
      const p=entity.location,dx=p.x-origin.x,dy=p.y-origin.y,dz=p.z-origin.z,distance=Math.hypot(dx,dy,dz);
      if(distance>5000||distance>=bestDistance||distance>0&&(dx*view.x+dy*view.y+dz*view.z)/distance<Math.cos(Math.PI/12))continue;
      best=entity;bestDistance=distance;
    }
    player.onScreenDisplay.setTitle(marker,{stayDuration:12,fadeInDuration:0,fadeOutDuration:0});
    player.onScreenDisplay.setActionBar(best?stormState(best)+(entry.item.endsWith("_upgrade")?"\n"+stormDetails(best)+" | Distance: "+Math.round(bestDistance)+"m":""):"Searching for a loaded storm...");
  }catch(error){reportCaughtError("content/phaseometer","update scope",error);stop(entry.player)}
},5);

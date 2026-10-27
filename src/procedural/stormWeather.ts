import {MolangVariableMap,system,world} from "@minecraft/server";
import type {Entity,Vector3} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {isActiveStormBody} from "../core/stormIdentity.js";
import {scheduleInterval,getSchedulerHealth} from "../core/Scheduler.js";
import {onStormReloadCleanup} from "../core/stormReloadGuard.js";
import {Config} from "../customComponents/config.js";
import {canStormDestroy} from "../systems/stormBlockRules.js";
import {safeStormAttackBlock} from "../systems/stormTerrainExplosions.js";
import {countRuntimeOperation,setRuntimeGauge,profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
type Weather={next:number;recent:Vector3[]};
type Impact={storm:Entity;dimension:string;point:Vector3;expires:number};
const states=new Map<string,Weather>(),impacts:Impact[]=[],explosions=new Map<string,{point:Vector3;until:number}>();
export const STORM_WEATHER={cloudEmitters:0,bolts:0,impacts:0,affectedBlocks:0,rejected:0};
let cursor=0;
const enabled=()=>Config.get<boolean>("procedural.enabled",true)!==false&&Config.get<boolean>("procedural.environment.enabled",true)!==false;
const active=(storm:Entity)=>isActiveStormBody(storm)&&storm.getProperty("decayed:proc_active")===true&&!storm.getComponent("minecraft:is_chested")&&Number(storm.getProperty("decayed:death")??0)===0&&(storm.getComponent("minecraft:health")?.currentValue??0)>0;
const near=(storm:Entity)=>cache.players.some(player=>player.isValid&&player.dimension.id===storm.dimension.id&&Math.hypot(player.location.x-storm.location.x,player.location.y-storm.location.y,player.location.z-storm.location.z)<=256);
const visuals=():void=>{
 if(!enabled()||getSchedulerHealth().pressure>=2)return;
 const storms=cache.mainStormDragons.filter(storm=>active(storm)&&near(storm)),alive=new Set(storms.map(storm=>storm.id));
 for(const id of states.keys())if(!alive.has(id))states.delete(id);
 for(let i=0;i<Math.min(2,storms.length);i++){
  const storm=storms[cursor++%storms.length],dimension=storm.dimension,origin=storm.location,state=states.get(storm.id)??{next:system.currentTick+140+Math.random()*260,recent:[]};states.set(storm.id,state);
  try{
   const angle=Math.random()*Math.PI*2,distance=24+Math.random()*72,cloud={x:origin.x+Math.cos(angle)*distance,y:Math.min(dimension.heightRange.max-2,origin.y+24+Math.random()*24),z:origin.z+Math.sin(angle)*distance};
   if(cloud.y<dimension.heightRange.min||!dimension.isChunkLoaded(cloud))continue;
   countRuntimeOperation("particleSpawns");dimension.spawnParticle("decayed:storm_dark_cloud",cloud);STORM_WEATHER.cloudEmitters++;
   if(system.currentTick<state.next||impacts.length>=4)continue;state.next=system.currentTick+140+Math.random()*260;
   countRuntimeOperation("raycasts");const hit=dimension.getBlockFromRay(cloud,{x:0,y:-1,z:0},{maxDistance:Math.min(128,cloud.y-dimension.heightRange.min-1),includeLiquidBlocks:false,includePassableBlocks:false});
   if(!hit||!canStormDestroy(hit.block)||!safeStormAttackBlock(hit.block))continue;
   const point={x:hit.block.x+.5,y:hit.block.y+1,z:hit.block.z+.5};if(state.recent.some(p=>Math.hypot(p.x-point.x,p.z-point.z)<8))continue;
   state.recent.push(point);if(state.recent.length>8)state.recent.shift();
   const map=new MolangVariableMap();map.setVector3("variable.bolt",{x:point.x-cloud.x,y:point.y-cloud.y,z:point.z-cloud.z});
   countRuntimeOperation("particleSpawns");dimension.spawnParticle("decayed:storm_purple_lightning",cloud,map);STORM_WEATHER.bolts++;
   impacts.push({storm,dimension:dimension.id,point,expires:system.currentTick+20});
  }catch(error){reportCaughtError("procedural/stormWeather","bounded cloud and lightning cue",error,{cooldownTicks:200})}
 }
 setRuntimeGauge("procedural/stormWeather","retainedEntries",states.size);setRuntimeGauge("procedural/stormWeather","queueDepth",impacts.length);
};
export const tickStormWeatherImpact=():void=>{
 for(const[id,event]of explosions)if(system.currentTick>event.until)explosions.delete(id);
 const job=impacts.shift();if(!job)return;
 const {storm,point}=job;
 if(!enabled()||!active(storm)||storm.dimension.id!==job.dimension||system.currentTick>job.expires||!near(storm)||!storm.dimension.isChunkLoaded(point)){STORM_WEATHER.rejected++;return}
 try{
  const breaksBlocks=world.gameRules.mobGriefing&&Config.get<boolean>("procedural.destruction.enabled",true)!==false&&storm.getDynamicProperty("decayed:procedural_destruction")===true;
  explosions.set(storm.id,{point,until:system.currentTick+2});
  countRuntimeOperation("explosions");if(storm.dimension.createExplosion(point,2,{source:storm,breaksBlocks,causesFire:false})){storm.dimension.playSound("ambience.devour_thunder",point,{volume:1,pitch:.8+Math.random()*.2});STORM_WEATHER.impacts++}
 }catch(error){STORM_WEATHER.rejected++;reportCaughtError("procedural/stormWeather","localized lightning impact",error,{cooldownTicks:100})}
};
world.beforeEvents.explosion.subscribe(profileCallback("procedural/stormWeather/explosion",event=>{
 const impact=event.source&&explosions.get(event.source.id);if(!impact||system.currentTick>impact.until)return;
 const blocks=event.getImpactedBlocks();if(!blocks.every(block=>Math.hypot(block.x+.5-impact.point.x,block.y+.5-impact.point.y,block.z+.5-impact.point.z)<=4))return;
 const kept=blocks.filter(safeStormAttackBlock).slice(0,12);event.setImpactedBlocks(kept);STORM_WEATHER.affectedBlocks+=kept.length;
}));
scheduleInterval("procedural/stormWeather/visuals","visual",visuals,20);
scheduleInterval("procedural/stormWeather/impact","background",tickStormWeatherImpact,2);
onStormReloadCleanup(ids=>{for(const id of ids){states.delete(id);explosions.delete(id)}for(let i=impacts.length-1;i>=0;i--)if(ids.has(impacts[i].storm.id))impacts.splice(i,1)});

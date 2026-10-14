import {BlockPermutation,EntityDamageCause,MolangVariableMap,Player,world} from "@minecraft/server";
import type {Block,Dimension,Entity} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {countRuntimeOperation,getRuntimeProfileReport,profileCallback,setRuntimeGauge} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {getSchedulerHealth,scheduleInterval,scheduleNextTick} from "../core/Scheduler.js";
import {DECADENCE_CONFIG as C,DECADENCE_STARTER} from "./config.js";
import {planDecadenceConversion} from "./conversion.js";
import {DECADENCE_CORRUPTED_IDS} from "./palette.js";
import {DecadenceNetwork,distanceSquared} from "./network.js";
import type {DecadenceEnvironment,Position,Sample} from "./network.js";
import {DecadencePersistence} from "./persistence.js";
import {findDecadenceAnchor} from "./bootstrap.js";
import {decadenceVegetationFor} from "./vegetationPlacement.js";
export const decadence=new DecadenceNetwork();
export let decadenceDebug=false;
export const setDecadenceDebug=(value:boolean):void=>{decadenceDebug=value};
let loaded=false,huntCursor=0,visualCursor=0,probes=0,nextSave=0,terrainWrites=0;
let convertedSample=0,blocksPerSecond=0,lastSampleTick=0;
const blockCache=new Map<string,Block|"unloaded"|"budget"|"obstacle">();
const dimensions=new Map<string,Dimension>();
const vegetation:{dimension:string;pos:Position;strength:number}[]=[];
let pulseVariables:MolangVariableMap|undefined;
const getPulseVariables=():MolangVariableMap=>{if(!pulseVariables){const variables=new MolangVariableMap();variables.setFloat("variable.decadence_pulse",1);pulseVariables=variables}return pulseVariables};
const getDimension=(id:string):Dimension=>{let dimension=dimensions.get(id);if(!dimension){dimension=world.getDimension(id);dimensions.set(id,dimension)}return dimension};
const now=():number=>world.getAbsoluteTime();
const persistence=new DecadencePersistence({get:key=>(countRuntimeOperation("dynamicReads"),world.getDynamicProperty(key)),set:(key,value)=>{countRuntimeOperation("dynamicWrites");world.setDynamicProperty(key,value)}},decadence);
export const decadenceReady=():void=>{if(!loaded)throw new Error("Decadence is still loading.");if(persistence.blocked)throw new Error("Decadence saved data is invalid; writes are disabled. Saved data retained.")};
const blockAt=(dimensionId:string,pos:Position):Block|"unloaded"|"budget"|"obstacle"=>{
 const key=dimensionId+":"+pos.x+","+pos.y+","+pos.z,cached=blockCache.get(key);if(cached)return cached;
 if(probes>=C.blockProbesPerTick)return "budget";probes++;
 try{const dimension=getDimension(dimensionId);if(pos.y<dimension.heightRange.min||pos.y>=dimension.heightRange.max)return "obstacle";if(!dimension.isChunkLoaded(pos)){blockCache.set(key,"unloaded");return "unloaded"}countRuntimeOperation("blockQueries");const block=dimension.getBlock(pos);const result=block??"unloaded";blockCache.set(key,result);return result}catch(error){reportCaughtError("decadence","read loaded surface",error);return "unloaded"}
};
const axial:Position[]=[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:-1,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}];
const nearPlayer=(dimension:string,pos:Position):boolean=>cache.players.some(p=>p.isValid&&p.dimension.id===dimension&&distanceSquared(p.location,pos)<=C.visualDistance**2);
const sample=(dimension:string,pos:Position,exposed=false):Sample=>{
 const block=blockAt(dimension,pos);if(typeof block==="string")return block;
 if(block.isAir||block.isLiquid||block.typeId===DECADENCE_STARTER)return "obstacle";
 if(!DECADENCE_CORRUPTED_IDS.has(block.typeId)&&!planDecadenceConversion(block.typeId,block.permutation.getAllStates(),block.isWaterlogged))return "obstacle";
 let unknown:Sample="interior",side=false,ceiling=false;
 for(const offset of [{x:0,y:1,z:0},...axial.filter(p=>p.y!==1)]){const neighbor=blockAt(dimension,{x:pos.x+offset.x,y:pos.y+offset.y,z:pos.z+offset.z});if(typeof neighbor==="string"){if(neighbor!=="obstacle")unknown=neighbor;continue}if(!neighbor.isAir)continue;if(exposed)return "surface";if(offset.y===1)return "top";if(offset.y===-1)ceiling=true;else side=true}
 if(!exposed&&(side||ceiling))return side?"side":"ceiling";
 if(exposed&&unknown==="interior")return "obstacle";
 return unknown;
};
const environment:DecadenceEnvironment={sample,nearPlayer,infected:(dimension,pos)=>{const block=blockAt(dimension,pos);return typeof block==="string"?block==="obstacle"?false:block:DECADENCE_CORRUPTED_IDS.has(block.typeId)},anchor:(dimension,origin,cursor)=>findDecadenceAnchor(origin,cursor,pos=>sample(dimension,pos,true)),decorate:(dimension,pos,strength)=>{if(vegetation.length<C.vegetationJobs)vegetation.push({dimension,pos:{...pos},strength})},enabled:()=>world.gameRules.mobGriefing,convert:(dimension,pos)=>{
 if(terrainWrites>=(vegetation.length?2:3))return "budget";
 const block=blockAt(dimension,pos);if(typeof block==="string")return block==="obstacle"?"blocked":block;
 if(block.typeId===DECADENCE_STARTER||block.getComponent("minecraft:inventory"))return "blocked";
 if(DECADENCE_CORRUPTED_IDS.has(block.typeId))return "existing";
 const plan=planDecadenceConversion(block.typeId,block.permutation.getAllStates(),block.isWaterlogged);if(!plan)return "blocked";
 const original=block.permutation,waterlogged=block.isWaterlogged;
 try{const target=BlockPermutation.resolve(plan.type,plan.states);block.setPermutation(target);terrainWrites++;if(waterlogged)block.setWaterlogged(true);return "converted"}catch(error){try{block.setPermutation(original);if(waterlogged)block.setWaterlogged(true)}catch(rollback){reportCaughtError("decadence","restore conversion after failure",rollback,{level:"error"})}reportCaughtError("decadence","convert block",error);return "blocked"}
}};
const decorate=():void=>{
 if(terrainWrites>=3)return;
 for(let i=0;i<C.vegetationPerTick&&vegetation.length;i++){
  const job=vegetation.shift()!,hash=(Math.imul(job.pos.x,73856093)^Math.imul(job.pos.y,19349663)^Math.imul(job.pos.z,83492791))>>>0;
  if((hash%1000)/1000>C.vegetationChance*(job.strength>=C.huntMinStrength?2:1))continue;
  const support=blockAt(job.dimension,job.pos);if(typeof support==="string"||!DECADENCE_CORRUPTED_IDS.has(support.typeId)||support.isWaterlogged)continue;
  for(const [index,offset]of axial.entries()){
   const point={x:job.pos.x+offset.x,y:job.pos.y+offset.y,z:job.pos.z+offset.z},target=blockAt(job.dimension,point);
   if(typeof target==="string"||!target.isAir)continue;
   const face=["east","west","up","down","south","north"][index],entry=decadenceVegetationFor(support.typeId,face,support.isWaterlogged);if(!entry)continue;
   try{target.setPermutation(BlockPermutation.resolve(entry.id,{"minecraft:block_face":face}));break}catch(error){reportCaughtError("decadence","place supported vegetation",error)}
  }
 }
};
const validPrey=(entity:Entity):boolean=>{
 if(!entity.isValid||entity instanceof Player||entity.typeId.startsWith("decayed:")||entity.typeId==="minecraft:ender_dragon"||entity.typeId==="minecraft:wither")return false;
 return (entity.getComponent("minecraft:health")?.currentValue??0)>0&&!entity.getComponent("minecraft:type_family")?.hasTypeFamily("inanimate");
};
const hunt=(tick:number):void=>{
 if(!world.gameRules.mobGriefing||getSchedulerHealth().pressure>=2)return;
 const candidates=[...decadence.colonies.values()].filter(c=>!c.paused).flatMap(colony=>colony.nodes.filter(n=>!n.dormant&&n.strength>=C.huntMinStrength).map(node=>({colony,node})));if(!candidates.length)return;
 const {colony,node}=candidates[huntCursor++%candidates.length];if(!nearPlayer(colony.dimension,node.pos))return;
 const dimension=getDimension(colony.dimension);if(!dimension.isChunkLoaded(node.pos))return;
 countRuntimeOperation("entityQueries");const prey=dimension.getEntities({location:node.pos,maxDistance:C.huntRadius,closest:C.maxPreyChecks});
 for(const entity of prey)try{if(!validPrey(entity))continue;
  const pos={x:Math.floor(entity.location.x),y:Math.floor(entity.location.y),z:Math.floor(entity.location.z)};
  decadence.resource(colony.dimension,pos,1,"prey",tick);
  if(distanceSquared(entity.location,node.pos)<=C.attackRadius**2){
   const block=dimension.getBlock(node.pos),origin={x:node.pos.x+0.5,y:node.pos.y+1,z:node.pos.z+0.5},delta={x:entity.location.x-origin.x,y:entity.location.y+0.5-origin.y,z:entity.location.z-origin.z},length=Math.sqrt(delta.x**2+delta.y**2+delta.z**2);
   if(!block||!DECADENCE_CORRUPTED_IDS.has(block.typeId))continue;
   const obstruction=length>0?(countRuntimeOperation("raycasts"),dimension.getBlockFromRay(origin,{x:delta.x/length,y:delta.y/length,z:delta.z/length},{maxDistance:length,includeLiquidBlocks:false,includePassableBlocks:false})):undefined;
   if(!obstruction)entity.applyDamage(C.attackDamage,{cause:EntityDamageCause.wither});
  }
  break;
 }catch(error){reportCaughtError("decadence","process prey",error)}
};
world.afterEvents.entityDie.subscribe(profileCallback("decadence/death",({deadEntity})=>{
 if(!loaded||persistence.blocked||!decadence.colonies.size)return;
 try{
  if(deadEntity instanceof Player||deadEntity.typeId.startsWith("decayed:")||["minecraft:ender_dragon","minecraft:wither","minecraft:item","minecraft:xp_orb"].includes(deadEntity.typeId))return;
  const health=deadEntity.getComponent("minecraft:health");if(!health)return;
  const family=deadEntity.getComponent("minecraft:type_family");if(family?.hasTypeFamily("inanimate"))return;
  const reward=family?.hasTypeFamily("monster")?C.monsterXp:family?.hasTypeFamily("animal")?C.animalXp:Math.max(C.fallbackMobXp,Math.min(C.maxMobXp,Math.ceil(health.effectiveMax/C.healthPerXp)));
  const pos=deadEntity.location;decadence.resource(deadEntity.dimension.id,{x:Math.floor(pos.x),y:Math.floor(pos.y),z:Math.floor(pos.z)},reward,"death",now());
 }catch(error){reportCaughtError("decadence","capture mob death",error)}
}));
world.afterEvents.playerPlaceBlock.subscribe(profileCallback("decadence/starter",({block,player})=>{
 if(block.typeId!==DECADENCE_STARTER)return;
 try{decadenceReady();const colony=decadence.start(block.dimension.id,block.location);nextSave=0;player.sendMessage("The Decadence colony "+colony.id+" registered.")}catch(error){player.sendMessage(String(error));reportCaughtError("decadence","register starter",error)}
}));
scheduleNextTick("decadence/load","background",()=>{try{persistence.load();loaded=true;if(persistence.warning)console.warn(persistence.warning)}catch(error){loaded=true;reportCaughtError("decadence","load colonies",error,{level:"error"})}});
scheduleInterval("decadence/simulation","background",()=>{
 if(!loaded||persistence.blocked)return;
 const tick=now();probes=0;terrainWrites=0;blockCache.clear();decadence.tick(tick,environment,getSchedulerHealth().pressure);
 if(world.gameRules.mobGriefing&&getSchedulerHealth().pressure<2)decorate();
 if(tick-lastSampleTick>=20){blocksPerSecond=(decadence.metrics.converted-convertedSample)*20/(tick-lastSampleTick);convertedSample=decadence.metrics.converted;lastSampleTick=tick}
 if(tick%C.huntInterval===0)hunt(tick);
 setRuntimeGauge("decadence","queueDepth",decadence.jobs.length);setRuntimeGauge("decadence","activeEntities",[...decadence.colonies.values()].reduce((n,c)=>n+c.fronts.filter(f=>f.status!=="dormant").length,0));
},1);
scheduleInterval("decadence/persistence","background",()=>{
 if(!loaded||persistence.blocked)return;const tick=now();if(!persistence.saving&&tick<nextSave)return;try{persistence.step();if(!persistence.saving)nextSave=tick+C.persistenceInterval}catch(error){nextSave=tick+C.persistenceInterval;reportCaughtError("decadence","persist colonies",error,{level:"error"})}
},1);
scheduleInterval("decadence/visual","visual",()=>{
 if(!loaded||!decadence.colonies.size||getSchedulerHealth().pressure>=2)return;
 const emitters:{dimension:string;pos:Position;particle:string}[]=[];
 for(const colony of decadence.colonies.values()){
  if(colony.paused)continue;
  if(decadenceDebug){emitters.push({dimension:colony.dimension,pos:colony.origin,particle:"decayed_debug:storm_yellow"});for(const front of colony.fronts){emitters.push({dimension:colony.dimension,pos:front.pos,particle:front.status==="dormant"?"decayed_debug:storm_red":"decayed_debug:storm_green"});for(const pos of [front.planned,front.target])if(pos)emitters.push({dimension:colony.dimension,pos,particle:"decayed_debug:storm_yellow"})}}
  for(const node of colony.nodes)if(decadenceDebug||!node.dormant&&node.strength>=C.huntMinStrength){const parent=colony.nodes.find(n=>n.id===node.parent);const phase=now()%80/80,pos=parent&&!decadenceDebug?{x:node.pos.x+(parent.pos.x-node.pos.x)*phase,y:node.pos.y+(parent.pos.y-node.pos.y)*phase,z:node.pos.z+(parent.pos.z-node.pos.z)*phase}:node.pos;emitters.push({dimension:colony.dimension,pos,particle:decadenceDebug?node.dormant?"decayed_debug:storm_red":"decayed_debug:storm_blue":"decayed:withered_bee_particle"})}
  for(const signal of colony.signals)if(decadenceDebug||signal.kind!=="prey")emitters.push({dimension:colony.dimension,pos:signal.pos,particle:decadenceDebug?"decayed_debug:storm_yellow":"decayed:withered_bee_particle"});
 }
 for(let i=0;i<Math.min(C.visualsPerUpdate,emitters.length);i++){const emitter=emitters[visualCursor++%emitters.length];if(!nearPlayer(emitter.dimension,emitter.pos))continue;try{const dimension=getDimension(emitter.dimension);if(dimension.isChunkLoaded(emitter.pos))dimension.spawnParticle(emitter.particle,{x:emitter.pos.x+0.5,y:emitter.pos.y+1,z:emitter.pos.z+0.5},emitter.particle==="decayed:withered_bee_particle"?getPulseVariables():undefined)}catch(error){reportCaughtError("decadence","emit network pulse",error)}}
},C.visualInterval);
export const decadenceDiagnostics=():string=>{
 const colonies=[...decadence.colonies.values()],fronts=colonies.flatMap(c=>c.fronts);
 const profile=getRuntimeProfileReport(),timings=profile.systems.filter(s=>s.scope.startsWith("decadence/")).map(s=>({scope:s.scope,perTick:s.perTick}));
 return JSON.stringify({colonies:colonies.length,nodes:colonies.reduce((n,c)=>n+c.nodes.length,0),activeFronts:fronts.filter(f=>f.status==="active"||f.status==="queued").length,dormantFronts:fronts.filter(f=>f.status==="dormant").length,unloadedFronts:fronts.filter(f=>f.status==="unloaded").length,loadedFronts:fronts.filter(f=>f.status!=="unloaded").length,pendingConversions:decadence.jobs.length,blocksPerSecond,signals:colonies.reduce((n,c)=>n+c.signals.length,0),energy:colonies.reduce((n,c)=>n+c.energy,0),...decadence.metrics,...decadence.massDiagnostics(),saveBlocked:persistence.blocked,debug:decadenceDebug,clock:profile.clock,timings,profiling:profile.enabled});
};

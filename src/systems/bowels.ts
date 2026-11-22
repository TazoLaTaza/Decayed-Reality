import { BlockPermutation,EntityInitializationCause,ItemStack,Player,WeatherType,system,world } from "@minecraft/server";
import type { Dimension,Entity,Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { exposeSickness } from "../biology/sickness.js";
import { SICKNESS_EXPOSURE } from "../biology/rules.js";
import { isStormHostDragon,isCatalystState } from "../core/stormIdentity.js";
import { isStormRehydrating,onStormReloadRemap,onStormReloadResume } from "../core/stormReloadGuard.js";
import { countRuntimeOperation,profileCallback,setRuntimeGauge } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { getSchedulerHealth,scheduleInterval } from "../core/Scheduler.js";
import {gameplayTick} from "../core/GameplayClock.js";
import { registerKnownDimension } from "../core/world.js";
import { isPermanentMainStormDeath } from "./stormDeathSky.js";
import { BOWELS_DIMENSION,BOWELS_Y,BOWELS_FALL_Y,BOWELS_SPACING,MAX_BOWELS_INSTANCES,bowelsLevel,bowelsModules,bowelsOrigin,bowelsTile,parseBowelsReturn } from "./bowelsLayout.js";
import type { BowelsModule,BowelsReturn } from "./bowelsLayout.js";
import { BOWELS_TEMPLATE_PALETTE,BOWELS_TEMPLATE_CELLS } from "./bowelsTemplates.generated.js";

const SCOPE="systems/bowels",INDEX="decayed:bowels_registry_v1",OWNER="decayed:bowels_instance",RETURN="decayed:bowels_return_v1",EXIT="decayed:bowels_exit_requested",FOG="decayed_bowels",CORE="decayed:command_block_bowels",AREA="decayed_bowels_work",AREA_STORE="decayed:bowels_work_dimension";
interface Instance{version:1;id:string;index:number;owner:string;dimension:string;fallback:Vector3;level:number;completed:string[];protected:string[];pending?:string;pendingCursor?:number;core?:string;coreDefeated?:boolean;dead?:boolean;loot?:string[];hazards?:string[];hazardModules?:string[];}
<<<<<<< HEAD
interface WorkArea{dimension:Dimension;job:string;until:number;priority:number;bounds?:string;}
const instances=new Map<string,Instance>(),byOwner=new Map<string,Instance>(),sessions=new Map<string,BowelsReturn>(),travelers=new Map<string,Entity>(),retryAt=new Map<string,number>(),atmosphere=new Map<string,{sound:number;tremor:number;heartAmbience:number;corePulse:number;ambiencePlaying?:boolean}>(),signals=new Map<string,number>(),permutations=new Map<number,BlockPermutation>();
=======
interface WorkArea{dimension:Dimension;job:string;until:number;priority:number;}
const instances=new Map<string,Instance>(),byOwner=new Map<string,Instance>(),sessions=new Map<string,BowelsReturn>(),travelers=new Map<string,Entity>(),retryAt=new Map<string,number>(),atmosphere=new Map<string,{sound:number;tremor:number;ambiencePlaying?:boolean}>(),signals=new Map<string,number>(),permutations=new Map<number,BlockPermutation>();
>>>>>>> parent of 3bf12f08 (e)
onStormReloadRemap(ids=>{
 if(ready)load();
 for(const instance of instances.values()){const owner=ids.get(instance.owner);if(owner){byOwner.delete(instance.owner);instance.owner=owner;byOwner.set(owner,instance);save(instance)}}
 for(const session of sessions.values())session.owner=ids.get(session.owner)??session.owner;
});
const MAX_TRAVELERS=256;
const entryStarted=new Map<string,number>();
const preparation=new Map<string,{reason:string;failure?:string}>();
const preparationWait=(id:string,reason:string,failed=false):void=>{preparation.set(id,{reason,failure:failed?reason:preparation.get(id)?.failure})};
let entryCursor=0;
let generationTick=-1;
const PASSIVE_TYPES=new Set(["cow","chicken","pig","sheep","mooshroom","rabbit","horse","donkey","mule","goat","turtle","llama","parrot","cat","wolf","fox","axolotl","bee","armadillo","camel","ocelot","panda","polar_bear","dolphin","squid","glow_squid","cod","salmon","tropicalfish","pufferfish","frog","tadpole","sniffer","bat"].map(type=>"minecraft:"+type));
let ready=false,loaded=false,nextIndex=0,instanceCursor=0,ownerCursor=0,playerCursor=0,entityCursor=0,travelerCursor=0,nextWeather=0,nextAreaAttempt=0,workArea:WorkArea|undefined;
const get=(entity:Entity,key:string):unknown=>(countRuntimeOperation("dynamicReads"),entity.getDynamicProperty(key));
const set=(entity:Entity,key:string,value:string|number|boolean|undefined):void=>{countRuntimeOperation("dynamicWrites");entity.setDynamicProperty(key,value)};
const save=(instance:Instance):void=>{countRuntimeOperation("dynamicWrites");world.setDynamicProperty("decayed:bowels_"+instance.id,JSON.stringify(instance))};
const load=():void=>{
 if(loaded)return;
 const raw=world.getDynamicProperty(INDEX),restored=new Map<string,Instance>(),owners=new Map<string,Instance>();let next=0;
 if(raw!==undefined){
  if(typeof raw!=="string")throw new Error("Invalid Bowels registry; existing data preserved.");
  const index=JSON.parse(raw) as {version:number;next:number;ids:string[]};
  if(index.version!==1||!Number.isInteger(index.next)||index.next<0||index.next>MAX_BOWELS_INSTANCES||!Array.isArray(index.ids)||index.ids.length>MAX_BOWELS_INSTANCES||new Set(index.ids).size!==index.ids.length)throw new Error("Unsupported Bowels registry; existing data preserved.");
  next=index.next;const moduleIds=new Set(bowelsModules(5).map(module=>module.id));
  for(const id of index.ids){
   if(typeof id!=="string"||!/^b\d+$/.test(id))throw new Error("Invalid Bowels instance ID.");
   const saved=world.getDynamicProperty("decayed:bowels_"+id);if(typeof saved!=="string")throw new Error("Missing Bowels instance "+id+"; regions cannot be reused.");
   const instance=JSON.parse(saved) as Instance;
   if(instance.version!==1||instance.id!==id||!Number.isInteger(instance.index)||instance.index<0||instance.index>=next||id!=="b"+instance.index||typeof instance.owner!=="string"||!instance.owner||typeof instance.dimension!=="string"||instance.dimension===BOWELS_DIMENSION||!instance.fallback||![instance.fallback.x,instance.fallback.y,instance.fallback.z].every(Number.isFinite)||!Number.isInteger(instance.level)||instance.level<0||instance.level>5||!Array.isArray(instance.completed)||instance.completed.length>85||!instance.completed.every(tile=>moduleIds.has(tile))||!Array.isArray(instance.protected)||instance.protected.length>2048||!instance.protected.every(tile=>typeof tile==="string"&&/^-?\d+,-?\d+$/.test(tile))||instance.pending!==undefined&&!moduleIds.has(instance.pending)||instance.pendingCursor!==undefined&&(!Number.isSafeInteger(instance.pendingCursor)||instance.pendingCursor<0||instance.pendingCursor>24576))throw new Error("Invalid Bowels instance "+id+"; data preserved.");
   for(const [key,limit] of [["loot",85],["hazards",6],["hazardModules",6]] as const)if(instance[key]!==undefined&&(!Array.isArray(instance[key])||instance[key]!.length>limit||!instance[key]!.every(value=>typeof value==="string")))throw new Error("Invalid Bowels "+key+" data.");
   if(instance.pendingCursor!==undefined){const module=bowelsModules(5).find(module=>module.id===instance.pending);if(!module||instance.pendingCursor>BOWELS_TEMPLATE_CELLS[module.kind].length)throw new Error("Invalid Bowels generation cursor.")}
   if(owners.has(instance.owner))throw new Error("Duplicate Bowels ownership; data preserved.");restored.set(id,instance);owners.set(instance.owner,instance);
  }
 }
 for(const [id,instance] of restored)instances.set(id,instance);for(const [owner,instance] of owners)byOwner.set(owner,instance);nextIndex=next;loaded=true;
};
const tryLoad=():boolean=>{try{load();return true}catch(error){reportCaughtError(SCOPE,"load owned registry; recorded exits remain available",error,{level:"error",cooldownTicks:200});return false}};
const originOf=(instance:Instance):Vector3=>bowelsOrigin(instance.index);
const resolveParent=(instance:Instance):Entity|undefined=>{const parent=world.getEntity(instance.owner);return parent?.isValid&&isStormHostDragon(parent)?parent:undefined};
const levelOf=(parent:Entity):number=>bowelsLevel(parent.getComponent("minecraft:skin_id")?.value??0,parent.getComponent("minecraft:variant")?.value??0,isCatalystState(parent));
export const isBowelsParent=(entity:Entity):boolean=>{
 if(!isStormHostDragon(entity)||(entity.getComponent("minecraft:health")?.currentValue??0)<=0||Number(entity.getProperty("decayed:death")??0)>0||entity.getProperty("decayed:storm_cycles")==="play_dead"||world.getDynamicProperty("decayed:removed_storm_"+entity.id)===true)return false;
 return isCatalystState(entity)||[1,3].includes(entity.getComponent("minecraft:skin_id")?.value??0);
};
const instanceAt=(position:Vector3):Instance|undefined=>{
 const x=Math.floor(position.x/BOWELS_SPACING),z=Math.floor(position.z/BOWELS_SPACING);if(x<0||x>=16||z<0||z>=16)return;
 const instance=instances.get("b"+(z*16+x));if(!instance)return;const origin=originOf(instance);return Math.abs(position.x-origin.x)<512&&Math.abs(position.z-origin.z)<512?instance:undefined;
};
const ensure=(parent:Entity,entity:Entity):Instance=>{
 load();let instance=byOwner.get(parent.id);if(instance){if(instance.dead)throw new Error("This Storm's Bowels are retired.");return instance}
 const owned=get(parent,OWNER);if(typeof owned==="string")throw new Error("Saved Bowels ownership is awaiting reload reconciliation; existing interior preserved.");
 if(nextIndex>=MAX_BOWELS_INSTANCES)throw new Error("Bowels registry full. Existing interiors remain preserved.");
 const index=nextIndex,id="b"+index;instance={version:1,id,index,owner:parent.id,dimension:parent.dimension.id,fallback:{...entity.location},level:levelOf(parent),completed:[],protected:[]};save(instance);
 world.setDynamicProperty(INDEX,JSON.stringify({version:1,next:index+1,ids:[...instances.keys(),id]}));nextIndex=index+1;instances.set(id,instance);byOwner.set(parent.id,instance);set(parent,OWNER,id);return instance;
};
const prepareParent=(parent:Entity):void=>{
 if(!ready||!parent.isValid||parent.typeId!=="minecraft:ender_dragon")return;
 try{if(isStormRehydrating(parent)||!isBowelsParent(parent))return;load();if(!byOwner.has(parent.id))ensure(parent,parent)}catch(error){reportCaughtError(SCOPE,"prepare owned interior",error,{cooldownTicks:200})}
};
onStormReloadResume(entities=>{for(const entity of entities)prepareParent(entity)});
const releaseArea=():void=>{if(!workArea)return;workArea.dimension.runCommand("tickingarea remove "+AREA);workArea=undefined;world.setDynamicProperty(AREA_STORE,undefined)};
const requestArea=(dimension:Dimension,position:Vector3,job:string,priority=0,end?:Vector3):void=>{
 const bounds=[position.x,position.y,position.z,...(end?[end.x,end.y,end.z]:[])].map(Math.floor).join(",");
 if(workArea&&workArea.job===job&&workArea.bounds===bounds&&system.currentTick<workArea.until)return;
 if(workArea&&system.currentTick<workArea.until&&(workArea.job!==job?workArea.priority>=priority:workArea.bounds!==bounds&&workArea.priority>priority)||system.currentTick<nextAreaAttempt)return;
 try{
  releaseArea();nextAreaAttempt=system.currentTick+20;world.setDynamicProperty(AREA_STORE,dimension.id);
  const coordinates=(p:Vector3)=>[p.x,p.y,p.z].map(Math.floor).join(" ");
  const result=dimension.runCommand("tickingarea add "+(end?coordinates(position)+" "+coordinates(end):"circle "+coordinates(position)+" 2")+" "+AREA+" true");if(!result.successCount)throw new Error("Temporary Bowels ticking area was not accepted.");
  workArea={dimension,job,priority,bounds,until:system.currentTick+200};
 }catch(error){if(job.startsWith("generation:"))preparationWait(job.slice(11),"Chunk loading failed: "+String(error).slice(0,160),true);reportCaughtError(SCOPE,"load bounded transport or generation area",error,{cooldownTicks:200})}
};
const footprintLoaded=(dimension:Dimension,from:Vector3,to:Vector3):boolean=>{
 for(let x=Math.floor(from.x/16);x<=Math.floor(to.x/16);x++)for(let z=Math.floor(from.z/16);z<=Math.floor(to.z/16);z++)if(!dimension.isChunkLoaded({x:x*16,y:from.y,z:z*16}))return false;
 return true;
};
const floorSupports=(id:string):boolean=>!/(?:magma|cactus|campfire|fire|phlegm|powder_snow)/.test(id)&&(/(?:_block|_planks|_log|_wood|_ore|_terracotta|_concrete|_leaves)$/.test(id)||/^minecraft:(?:stone|cobblestone|mossy_cobblestone|deepslate|cobbled_deepslate|dirt|grass_block|podzol|mycelium|sand|red_sand|gravel|clay|netherrack|end_stone|bedrock|obsidian|crying_obsidian|glass|tinted_glass|packed_ice|blue_ice|ice|terracotta|bricks|stone_bricks|barrier|snow|soul_sand|soul_soil)$/.test(id)||/^decayed:(?:hardened_storm_flesh|burned_storm_flesh|withered_cobblestone|withered_dirt|decayed_sand)$/.test(id));
const blockSafe=(dimension:Dimension,position:Vector3):boolean=>{
 const p={x:Math.floor(position.x),y:Math.floor(position.y),z:Math.floor(position.z)};if(p.y<=dimension.heightRange.min||p.y+1>=dimension.heightRange.max||!dimension.isChunkLoaded(p))return false;
 countRuntimeOperation("blockQueries");const foot=dimension.getBlock(p);countRuntimeOperation("blockQueries");const head=dimension.getBlock({...p,y:p.y+1});countRuntimeOperation("blockQueries");const floor=dimension.getBlock({...p,y:p.y-1});
 return !!foot?.isAir&&!!head?.isAir&&!!floor&&!floor.isLiquid&&floorSupports(floor.typeId);
};
const findLanding=(dimension:Dimension,instance:Instance):Vector3|undefined=>{
 const origin=originOf(instance),relative=instance.completed.includes("tile_1")?BOWELS_LANDING_REL:{x:.5,y:1,z:4.5};
 for(const [x,y,z]of [[0,0,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,1,0],[0,-1,0],[2,0,0],[-2,0,0]]){const point={x:origin.x+relative.x+x,y:origin.y+relative.y+y,z:origin.z+relative.z+z};if(blockSafe(dimension,point))return point;}
};
const findSafe=(dimension:Dimension,center:Vector3,budget={remaining:16},limit=16):Vector3|undefined=>{
 let visited=0;
 for(const [dx,dz] of [[0,0],[2,0],[-2,0],[0,2],[0,-2],[4,4],[-4,-4],[8,0],[-8,0],[0,8],[0,-8],[12,12],[-12,-12],[20,0],[-20,0]]){
  if(visited++>=limit||budget.remaining--<=0)return;const candidate={x:Math.floor(center.x+dx)+.5,y:Math.floor(center.y),z:Math.floor(center.z+dz)+.5};if(!dimension.isChunkLoaded(candidate))continue;
  if(blockSafe(dimension,candidate))return candidate;
  countRuntimeOperation("blockQueries");const top=dimension.getTopmostBlock(candidate,Math.min(dimension.heightRange.max-2,Math.max(candidate.y,dimension.heightRange.min+1)));
  if(top){const above={x:candidate.x,y:top.location.y+1,z:candidate.z};if(blockSafe(dimension,above))return above}
 }
};
const clearAtmosphere=(player:Player):void=>{if(!atmosphere.has(player.id))return;player.runCommand("fog @s remove "+FOG);player.runCommand("stopsound @s decayed:bowels.loop");atmosphere.delete(player.id)};
const recordFor=(entity:Entity):BowelsReturn|undefined=>sessions.get(entity.id)??parseBowelsReturn(get(entity,RETURN));
const forgetTravel=(entity:Entity):void=>{set(entity,RETURN,undefined);set(entity,EXIT,undefined);sessions.delete(entity.id);travelers.delete(entity.id);retryAt.delete(entity.id);entryStarted.delete(entity.id)};
const holdFromVoid=(entity:Entity,instance:Instance|undefined):void=>{
 if(entity.dimension.id!==BOWELS_DIMENSION)return;
 if(instance){const origin=originOf(instance),target=findSafe(entity.dimension,{x:origin.x+.5,y:BOWELS_Y+1,z:origin.z+4.5},{remaining:4});if(target&&entity.tryTeleport(target,{checkForBlocks:true})){entity.clearVelocity();return}}
 try{entity.addEffect("slow_falling",100,{showParticles:false});entity.addEffect("levitation",60,{showParticles:false})}catch(error){reportCaughtError(SCOPE,"protect waiting entity from falling",error,{cooldownTicks:200})}entity.clearVelocity();entity.applyImpulse({x:0,y:.25,z:0});
};
export const exitBowels=(entity:Entity):string=>{
 if(!ready)throw new Error("Bowels world is not ready.");tryLoad();let record=recordFor(entity);
 if(record?.pending!==undefined&&entity.dimension.id!==BOWELS_DIMENSION){forgetTravel(entity);return "Bowels entry canceled."}
 const owned=get(entity,OWNER),instance=record?instances.get(record.instance):typeof owned==="string"?instances.get(owned):instanceAt(entity.location);if(!record&&!instance&&entity.dimension.id!==BOWELS_DIMENSION)throw new Error("No Bowels return record or owned interior was found.");
 if(!record&&instance){if(travelers.size>=MAX_TRAVELERS&&!travelers.has(entity.id)){holdFromVoid(entity,instance);throw new Error("Bowels transport queue is full; entity remains protected.")}record={version:1,instance:instance.id,owner:instance.owner,dimension:instance.dimension,position:{...instance.fallback}};set(entity,RETURN,JSON.stringify(record));sessions.set(entity.id,record);travelers.set(entity.id,entity)}
 if(record&&instance&&record.owner!==instance.owner)throw new Error("Bowels return ownership mismatch; record preserved.");set(entity,EXIT,true);retryAt.set(entity.id,system.currentTick+20);
 if(!travelers.has(entity.id)&&travelers.size<MAX_TRAVELERS)travelers.set(entity.id,entity);
 const parent=instance&&!instance.dead?resolveParent(instance):undefined,dimension=world.getDimension(parent?.dimension.id??record?.dimension??instance?.dimension??"overworld"),centers:Vector3[]=[];
 if(parent&&parent.dimension.id===dimension.id){const p=parent.location;centers.push({...p,x:p.x+48},{...p,x:p.x-48})}if(record&&record.dimension===dimension.id)centers.push(record.position);if(instance?.dimension===dimension.id)centers.push(instance.fallback);
 const unique=centers.filter((center,index)=>centers.findIndex(other=>other.x===center.x&&other.y===center.y&&other.z===center.z)===index),budget={remaining:32};let target:Vector3|undefined,destination=dimension;for(const center of unique){target=findSafe(dimension,center,budget,6);if(target)break}
 if(!target&&entity instanceof Player){const spawn=entity.getSpawnPoint();if(spawn){target=findSafe(spawn.dimension,spawn,budget,4);if(target)destination=spawn.dimension}}
 if(!target){const overworld=world.getDimension("overworld"),spawn=world.getDefaultSpawnLocation();target=findSafe(overworld,spawn,budget,4);if(target)destination=overworld}
 if(!target){requestArea(dimension,centers[0]??world.getDefaultSpawnLocation(),"return:"+entity.id,1);holdFromVoid(entity,instance);throw new Error("Loading a safe return location. Return record preserved; transport retries automatically.")}
 if(!entity.tryTeleport(target,{dimension:destination,checkForBlocks:true}))throw new Error("Safe return teleport was rejected; return record preserved.");entity.clearVelocity();entity.removeEffect("levitation");forgetTravel(entity);if(workArea?.job==="return:"+entity.id)releaseArea();
 if(entity instanceof Player){clearAtmosphere(entity);entity.playSound("decayed:bowels.transport")}return "Returned from Bowels"+(instance||record?" "+(instance?.id??record!.instance):"")+".";
};
export const enterBowels=(entity:Entity,parent:Entity):string=>{
 if(!ready)throw new Error("Bowels dimension is unavailable. Leave and reopen the world after installation.");if(entity.dimension.id===BOWELS_DIMENSION)throw new Error("Already inside Bowels. Use bowels exit.");
 if(travelers.size>=MAX_TRAVELERS&&!travelers.has(entity.id))throw new Error("Bowels transport queue is full. Retry after another transport completes.");
 if(!isBowelsParent(parent)||parent.dimension.id!==entity.dimension.id)throw new Error("Choose an active main Storm or Catalyst in your dimension.");
 const instance=ensure(parent,entity),record:BowelsReturn={version:1,instance:instance.id,owner:instance.owner,dimension:entity.dimension.id,position:{...entity.location},pending:world.getAbsoluteTime()};set(entity,RETURN,JSON.stringify(record));set(entity,EXIT,undefined);sessions.set(entity.id,record);travelers.set(entity.id,entity);
 entryStarted.set(entity.id,gameplayTick());
 return "Preparing Bowels "+instance.id+" for Storm "+parent.id+". Transport begins when its landing is ready.";
};
const completeEntry=(entity:Entity,record:BowelsReturn):void=>{
 const instance=instances.get(record.instance);if(!instance||instance.owner!==record.owner)throw new Error("Missing owned Bowels instance; return record preserved.");if(instance.dead||entity.dimension.id!==record.dimension||(entity.getComponent("minecraft:health")?.currentValue??1)<=0){forgetTravel(entity);return}
<<<<<<< HEAD
 const origin=originOf(instance),dimension=world.getDimension(BOWELS_DIMENSION),relative=!instance.completed.includes("tile_1")&&instance.completed.includes("0,0")?{x:.5,y:1,z:4.5}:BOWELS_LANDING_REL,landing={x:origin.x+relative.x,y:origin.y+relative.y,z:origin.z+relative.z};
 const started=entryStarted.get(entity.id)??gameplayTick();entryStarted.set(entity.id,started);
 if(gameplayTick()-started>1200){const state=preparation.get(instance.id),reason=state?.failure??state?.reason??"No safe loaded landing was found.";forgetTravel(entity);if(entity instanceof Player)entity.sendMessage("Bowels entry canceled: "+reason+" You were not teleported.");return}
 if(!instance.completed.includes("tile_1")&&!instance.completed.includes("0,0"))return;
 if((retryAt.get(entity.id)??0)>system.currentTick)return;
 const target=findLanding(dimension,instance);
 if(!target){preparationWait(instance.id,"Landing floor or headroom is unavailable or obstructed.");retryAt.set(entity.id,system.currentTick+20);requestArea(dimension,{x:landing.x-3,y:landing.y,z:landing.z-3},"generation:"+instance.id,1,{x:landing.x+3,y:landing.y,z:landing.z+3});return}
=======
 const origin=originOf(instance),dimension=world.getDimension(BOWELS_DIMENSION),landing={x:origin.x+.5,y:BOWELS_Y+1,z:origin.z+4.5};
 const started=entryStarted.get(entity.id)??gameplayTick();entryStarted.set(entity.id,started);
 if(gameplayTick()-started>1200){forgetTravel(entity);if(entity instanceof Player)entity.sendMessage("Bowels landing unavailable. Entry canceled; retry after chunks load.");return}
 if(!instance.completed.includes("0,0"))return;
 if(!blockSafe(dimension,landing)){requestArea(dimension,landing,"generation:"+instance.id,1);return}
>>>>>>> parent of 3bf12f08 (e)
 const committed={...record};delete committed.pending;set(entity,RETURN,JSON.stringify(committed));
 try{if(!entity.tryTeleport(target,{dimension,checkForBlocks:true}))throw new Error("Bowels landing teleport was rejected.");entity.clearVelocity();sessions.set(entity.id,committed);entryStarted.delete(entity.id);retryAt.delete(entity.id);preparation.delete(instance.id);if(workArea?.job==="generation:"+instance.id){workArea.job="transport:"+instance.id;workArea.priority=0;workArea.until=system.currentTick+20}if(entity instanceof Player)entity.playSound("decayed:bowels.transport")}
 catch(error){set(entity,RETURN,JSON.stringify(record));throw error}
};
const modulePosition=(instance:Instance,module:BowelsModule):Vector3=>{const origin=originOf(instance);return{x:origin.x+module.x-16,y:origin.y,z:origin.z+module.z-16}};
const populateModule=(instance:Instance,module:BowelsModule,dimension:Dimension):void=>{
 if(module.kind!=="cavern"&&module.kind!=="lobe")return;const origin=originOf(instance),position={x:origin.x+module.x+5,y:origin.y+1,z:origin.z+module.z+5};if(!dimension.isChunkLoaded(position))return;
 if(!instance.loot?.includes(module.id)){
  countRuntimeOperation("blockQueries");const block=dimension.getBlock(position),container=block?.typeId==="minecraft:barrel"?block.getComponent("minecraft:inventory")?.container:undefined;(instance.loot??=[]).push(module.id);save(instance);
  if(container&&container.emptySlotsCount===container.size){container.addItem(new ItemStack("minecraft:rotten_flesh",4));container.addItem(new ItemStack("minecraft:iron_nugget",3));container.addItem(new ItemStack("minecraft:coal",2))}
 }
 if((instance.hazardModules?.length??0)>=Math.min(6,instance.level+1)||instance.hazardModules?.includes(module.id)||!cache.players.some(player=>player.isValid&&player.dimension.id===BOWELS_DIMENSION&&Math.hypot(player.location.x-position.x,player.location.z-position.z)<48))return;
 const spawn=findSafe(dimension,{x:origin.x+module.x+.5,y:origin.y+1,z:origin.z+module.z+.5},{remaining:4});if(!spawn)return;(instance.hazardModules??=[]).push(module.id);save(instance);
 const types=["decayed:withered_zombie","decayed:withered_skeleton","decayed:withered_spider"],mob=dimension.spawnEntity(types[(instance.hazardModules.length-1)%types.length],spawn);set(mob,OWNER,instance.id);set(mob,"decayed:bowels_owner",instance.owner);(instance.hazards??=[]).push(mob.id);save(instance);
};
const generate=(entry?:Instance):void=>{
 if(!ready||!loaded||!instances.size||generationTick===system.currentTick)return;const values=[...instances.values()],dimension=world.getDimension(BOWELS_DIMENSION),preferred=entry??(workArea?.job.startsWith("generation:")?instances.get(workArea.job.slice(11)):undefined);
 for(let n=0;n<Math.min(4,values.length);n++){
  const instance=n===0&&preferred?preferred:values[instanceCursor++%values.length];if(instance.dead)continue;if(world.getDynamicProperty("decayed:removed_storm_"+instance.owner)===true){instance.dead=true;save(instance);continue}
  const parent=resolveParent(instance);if(parent&&parent.getComponent("minecraft:skin_id")?.value!==2&&parent.getProperty("decayed:storm_cycles")!=="play_dead"){const level=levelOf(parent);if(level>instance.level){instance.level=level;signals.set(instance.owner,1);save(instance)}}
<<<<<<< HEAD
  const unplaced=!instance.completed.includes("tile_1")&&!instance.completed.includes("0,0")?BOWELS_CAVERN_TILES.find(tile=>tile.name==="tile_1"):BOWELS_CAVERN_TILES.find(tile=>!instance.completed.includes(tile.name));
  if(!unplaced)continue;
  const origin=originOf(instance),slicePos={x:origin.x+unplaced.offset[0],y:origin.y+unplaced.offset[1],z:origin.z+unplaced.offset[2]};
  const cornerA=slicePos,cornerD={x:slicePos.x+unplaced.size[0]-1,y:slicePos.y,z:slicePos.z+unplaced.size[2]-1};
  if(!footprintLoaded(dimension,cornerA,cornerD)){
    preparationWait(instance.id,"Waiting for all chunks of "+unplaced.name+" to load.");
    requestArea(dimension,cornerA,"generation:"+instance.id,entry?1:0,cornerD);
    continue;
  }
  generationTick=system.currentTick;
  try{
    world.structureManager.place(unplaced.id,dimension,slicePos,{waterlogged:false,includeEntities:true});
    const completed=[...instance.completed];
    instance.completed.push(unplaced.name);
    if(unplaced.name==="tile_1"&&!instance.completed.includes("0,0")){
      instance.completed.push("0,0");
    }
    try{save(instance)}catch(error){instance.completed=completed;throw error}
    preparation.delete(instance.id);
    for(const [id,record]of sessions)if(record.instance===instance.id&&record.pending!==undefined)entryStarted.set(id,gameplayTick());
    if(unplaced.name==="tile_1")try{coreAndLoot(instance,dimension)}catch(error){reportCaughtError(SCOPE,"populate prepared landing",error,{cooldownTicks:200})}
    if(BOWELS_CAVERN_TILES.every(tile=>instance.completed.includes(tile.name))){
      if(workArea?.job==="generation:"+instance.id&&![...sessions.values()].some(record=>record.instance===instance.id&&record.pending!==undefined))releaseArea();
    }
    return;
  }catch(err){
    preparationWait(instance.id,"Structure "+unplaced.id+" failed: "+String(err).slice(0,160),true);
    reportCaughtError(SCOPE,"place bowels structure "+unplaced.id,err,{cooldownTicks:40});
=======
  const modules=bowelsModules(instance.level),module=instance.pending?modules.find(module=>module.id===instance.pending):modules.find(module=>!instance.completed.includes(module.id)&&!instance.protected.includes(module.id));if(!module)continue;
  if(instance.protected.includes(module.id)){delete instance.pending;delete instance.pendingCursor;save(instance);continue}
  const position=modulePosition(instance,module);if(cache.players.some(player=>player.isValid&&player.dimension.id===BOWELS_DIMENSION&&Math.abs(player.location.x-(position.x+16))<18&&Math.abs(player.location.z-(position.z+16))<18))continue;
   if(![position,{...position,x:position.x+31},{...position,z:position.z+31},{...position,x:position.x+31,z:position.z+31}].every(point=>dimension.isChunkLoaded(point))){requestArea(dimension,{x:position.x+16,y:position.y,z:position.z+16},"generation:"+instance.id,entry?1:0);continue}
   generationTick=system.currentTick;
  if(!instance.pending){instance.pending=module.id;instance.pendingCursor=0;save(instance)}const cells=BOWELS_TEMPLATE_CELLS[module.kind];let cursor=instance.pendingCursor??0,processed=0;
  while(cursor<cells.length&&processed++<48){
   const encoded=cells[cursor],palette=Math.floor(encoded/24576),index=encoded%24576,target={x:position.x+Math.floor(index/768),y:position.y+Math.floor(index/32)%24,z:position.z+index%32};countRuntimeOperation("blockQueries");const block=dimension.getBlock(target);if(!block)break;
   if(block.isAir){let permutation=permutations.get(palette);if(!permutation){permutation=BlockPermutation.resolve(BOWELS_TEMPLATE_PALETTE[palette]);permutations.set(palette,permutation)}block.setPermutation(permutation)}cursor++;
>>>>>>> parent of 3bf12f08 (e)
  }
   instance.pendingCursor=cursor;if(cursor===cells.length){instance.completed.push(module.id);delete instance.pending;delete instance.pendingCursor;save(instance);populateModule(instance,module,dimension);if(workArea?.job==="generation:"+instance.id&&![...sessions.values()].some(record=>record.instance===instance.id&&record.pending!==undefined))releaseArea()}else save(instance);return;
 }
};
const coreAndLoot=(instance:Instance,dimension:Dimension):void=>{
 if(!instance.completed.includes("0,0"))return;const origin=originOf(instance),position={...origin,y:origin.y+2};if(!dimension.isChunkLoaded(position))return;
 const savedCore=instance.core?world.getEntity(instance.core):undefined;
 if(!instance.coreDefeated&&(!savedCore?.isValid||savedCore.typeId!==CORE||get(savedCore,OWNER)!==instance.id)){
  countRuntimeOperation("entityQueries");const existing=dimension.getEntities({type:CORE,location:position,maxDistance:8,closest:8}),core=existing.find(entity=>get(entity,OWNER)===instance.id)??dimension.spawnEntity(CORE,position);set(core,OWNER,instance.id);set(core,"decayed:bowels_owner",instance.owner);instance.core=core.id;save(instance);
 }
 const modules=bowelsModules(instance.level).filter(module=>instance.completed.includes(module.id)&&(module.kind==="cavern"||module.kind==="lobe")),module=modules.find(module=>!instance.loot?.includes(module.id))??modules.find(module=>!instance.hazardModules?.includes(module.id)&&cache.players.some(player=>player.isValid&&player.dimension.id===BOWELS_DIMENSION&&Math.hypot(player.location.x-(origin.x+module.x),player.location.z-(origin.z+module.z))<48));if(module)populateModule(instance,module,dimension);
};
const atmosphereFor=(player:Player,instance:Instance):void=>{
 const tick=system.currentTick;let state=atmosphere.get(player.id);if(!state){player.runCommand("fog @s remove "+FOG);player.runCommand("fog @s push decayed:bowels_fog "+FOG);atmosphere.set(player.id,state={sound:0,tremor:0})}
 const intensity=Math.min(2,Math.max(.25,Number(Config.get("bowels.intensity",1))||1));if(Config.get("bowels.sickness",true)===true)exposeSickness(player,SICKNESS_EXPOSURE,world.getEntity(instance.owner));
 const ambience=Config.get("bowels.ambience",true)===true;if(!ambience&&state.ambiencePlaying){player.runCommand("stopsound @s decayed:bowels.loop");state.ambiencePlaying=false;state.sound=0}
 if(ambience&&tick>=state.sound){if(state.ambiencePlaying)player.runCommand("stopsound @s decayed:bowels.loop");player.playSound("decayed:bowels.loop",{volume:.55,pitch:.78});state.ambiencePlaying=true;player.playSound("decayed:bowels.ambient",{volume:.45,pitch:.7+Math.random()*.3});state.sound=tick+800+Math.floor(Math.random()*400)}
 if(Config.get("bowels.tremors",true)===true&&tick>=state.tremor){const strength=Math.min(.3,(.025+Math.random()*.07+(signals.get(instance.owner)??0)*.09)*intensity);player.runCommand("camerashake add @s "+strength.toFixed(3)+" 1.2 positional");player.playSound("decayed:bowels.tremble",{volume:.35+strength,pitch:.65+Math.random()*.3});state.tremor=tick+160+Math.floor(Math.random()*440/intensity)}
 if(getSchedulerHealth().pressure<2&&tick%40<5)player.spawnParticle("decayed:wither_sickness",{...player.location,y:player.location.y+1});
};
const tickTraveler=(entity:Entity):void=>{
 const record=recordFor(entity);if(record){if(travelers.size>=MAX_TRAVELERS&&!travelers.has(entity.id)){if(entity.dimension.id===BOWELS_DIMENSION)holdFromVoid(entity,instances.get(record.instance));return}sessions.set(entity.id,record);travelers.set(entity.id,entity)}
 if(entity.dimension.id!==BOWELS_DIMENSION){if(record?.pending!==undefined)completeEntry(entity,record);else if(record)forgetTravel(entity);if(entity instanceof Player)clearAtmosphere(entity);return}
 const instance=record?instances.get(record.instance):instanceAt(entity.location),origin=instance&&originOf(instance);
 if(!instance||record&&record.owner!==instance.owner||entity.location.y<BOWELS_FALL_Y||instance.dead||origin&&(Math.abs(entity.location.x-origin.x)>480||Math.abs(entity.location.z-origin.z)>480)||get(entity,EXIT)===true){if(system.currentTick>=(retryAt.get(entity.id)??0))exitBowels(entity);else if(entity.location.y<BOWELS_FALL_Y)holdFromVoid(entity,instance);return}
 if(entity instanceof Player){atmosphereFor(entity,instance);if(system.currentTick%40<5)coreAndLoot(instance,entity.dimension)}
};
const tickPlayers=():void=>{
 if(!ready)return;tryLoad();if(workArea&&system.currentTick>=workArea.until)try{releaseArea()}catch(error){reportCaughtError(SCOPE,"release expired work area",error,{cooldownTicks:200})}
 const owners=cache.dragons;if(owners.length)prepareParent(owners[ownerCursor++%owners.length]);
 const entering=[...sessions.values()].filter(record=>record.pending!==undefined),selected=entering.length?entering[entryCursor++%entering.length]:undefined,entry=selected&&instances.get(selected.instance);if(entry&&!entry.completed.includes("0,0")&&!entry.completed.includes("tile_1"))try{generate(entry)}catch(error){reportCaughtError(SCOPE,"prepare pending landing",error,{cooldownTicks:200})}
 const visited=new Set<string>();
 const players=cache.players;for(let i=0;i<Math.min(8,players.length);i++){const player=players[playerCursor++%players.length];if(!player?.isValid)continue;visited.add(player.id);try{tickTraveler(player)}catch(error){reportCaughtError(SCOPE,"update owned player",error,{cooldownTicks:200})}}
 const entities=[...travelers.values()].filter(entity=>!visited.has(entity.id));for(let i=0;i<Math.min(8,entities.length);i++){const entity=entities[travelerCursor++%entities.length];try{if(entity.isValid)tickTraveler(entity);else{travelers.delete(entity.id);sessions.delete(entity.id);entryStarted.delete(entity.id)}}catch(error){reportCaughtError(SCOPE,"update transported entity",error,{cooldownTicks:200})}}setRuntimeGauge(SCOPE,"activeEntities",sessions.size);
};
const fallEntities=():void=>{
 if(!ready||!loaded)return;const occupied=[...new Set(cache.players.filter(player=>player.isValid&&player.dimension.id===BOWELS_DIMENSION).map(player=>recordFor(player)?.instance??instanceAt(player.location)?.id).filter((id):id is string=>!!id))];if(!occupied.length)return;
 const instance=instances.get(occupied[entityCursor++%occupied.length]);if(!instance)return;const origin=originOf(instance),dimension=world.getDimension(BOWELS_DIMENSION);countRuntimeOperation("entityQueries");const entities=dimension.getEntities({location:{x:origin.x-480,y:dimension.heightRange.min,z:origin.z-480},volume:{x:960,y:BOWELS_FALL_Y-dimension.heightRange.min,z:960},closest:64,excludeTypes:["minecraft:player"]});
 let handled=0;for(const entity of entities){if(handled>=16)break;if(entity.location.y>=BOWELS_FALL_Y||instanceAt(entity.location)?.id!==instance.id)continue;handled++;try{if(system.currentTick>=(retryAt.get(entity.id)??0))exitBowels(entity);else holdFromVoid(entity,instance)}catch(error){reportCaughtError(SCOPE,"recover falling entity",error,{cooldownTicks:200})}}
};
const protect=(block:{dimension:Dimension;location:Vector3}):void=>{
 if(!ready||block.dimension.id!==BOWELS_DIMENSION)return;const instance=instanceAt(block.location);if(!instance)return;const tile=bowelsTile(originOf(instance),block.location);if(!instance.completed.includes(tile)&&!instance.protected.includes(tile)&&bowelsModules(5).some(module=>module.id===tile)){instance.protected.push(tile);save(instance)}
};
const clearWeather=():void=>{nextWeather=system.currentTick+12000;try{world.getDimension(BOWELS_DIMENSION).setWeather(WeatherType.Clear,1_000_000)}catch(error){reportCaughtError(SCOPE,"clear custom dimension weather",error,{cooldownTicks:12000})}};
system.beforeEvents.startup.subscribe(profileCallback(SCOPE+"/register",({dimensionRegistry})=>{try{dimensionRegistry.registerCustomDimension(BOWELS_DIMENSION)}catch(error){reportCaughtError(SCOPE,"register custom dimension; first installation needs world re-entry",error,{level:"error"})}}));
world.afterEvents.worldLoad.subscribe(profileCallback(SCOPE+"/load",()=>{
 try{world.getDimension(BOWELS_DIMENSION);registerKnownDimension(BOWELS_DIMENSION);ready=true}catch(error){reportCaughtError(SCOPE,"load custom dimension",error,{level:"error"});return}tryLoad();
 try{const old=world.getDynamicProperty(AREA_STORE);if(typeof old==="string"){workArea={dimension:world.getDimension(old),job:"recovery",until:0,priority:-1};releaseArea()}}catch(error){reportCaughtError(SCOPE,"remove saved work area",error,{cooldownTicks:200})}clearWeather();
}));
world.afterEvents.playerLeave.subscribe(profileCallback(SCOPE+"/leave",({playerId})=>{entryStarted.delete(playerId);sessions.delete(playerId);travelers.delete(playerId);retryAt.delete(playerId);atmosphere.delete(playerId)}));
world.afterEvents.playerSpawn.subscribe(profileCallback(SCOPE+"/respawn",({player,initialSpawn})=>{if(ready&&!initialSpawn&&parseBowelsReturn(get(player,RETURN))?.pending!==undefined)forgetTravel(player)}));
world.afterEvents.entityLoad.subscribe(profileCallback(SCOPE+"/entity-load",({entity})=>{prepareParent(entity);if(!ready||!entity.isValid||travelers.size>=MAX_TRAVELERS&&!travelers.has(entity.id))return;const record=parseBowelsReturn(get(entity,RETURN));if(record){sessions.set(entity.id,record);travelers.set(entity.id,entity)}}));
world.afterEvents.entitySpawn.subscribe(profileCallback(SCOPE+"/natural-spawn",({entity,cause})=>{prepareParent(entity);if(ready&&entity.isValid&&cause===EntityInitializationCause.Spawned&&entity.dimension.id===BOWELS_DIMENSION&&PASSIVE_TYPES.has(entity.typeId)&&!get(entity,RETURN))entity.remove()}));
world.afterEvents.playerPlaceBlock.subscribe(profileCallback(SCOPE+"/protect-place",({block})=>protect(block)));
world.afterEvents.playerBreakBlock.subscribe(profileCallback(SCOPE+"/protect-break",({block})=>protect(block)));
world.afterEvents.entityHurt.subscribe(profileCallback(SCOPE+"/hurt",({hurtEntity,damage})=>{if(!ready)return;const instance=byOwner.get(hurtEntity.id);if(instance)signals.set(instance.owner,Math.min(1,damage/40))}));
world.afterEvents.entityDie.subscribe(profileCallback(SCOPE+"/death",({deadEntity})=>{
 if(!ready)return;const instance=byOwner.get(deadEntity.id);if(instance&&(isPermanentMainStormDeath(deadEntity)||isCatalystState(deadEntity))){instance.dead=true;save(instance)}if(deadEntity.typeId===CORE){const owned=instances.get(String(get(deadEntity,OWNER)));if(owned){owned.coreDefeated=true;save(owned);signals.set(owned.owner,1)}}if(sessions.get(deadEntity.id)?.pending!==undefined)forgetTravel(deadEntity);
}));
world.afterEvents.entityRemove.subscribe(profileCallback(SCOPE+"/remove",({removedEntityId})=>{
 if(!ready)return;entryStarted.delete(removedEntityId);sessions.delete(removedEntityId);travelers.delete(removedEntityId);retryAt.delete(removedEntityId);const instance=byOwner.get(removedEntityId);if(instance&&world.getDynamicProperty("decayed:removed_storm_"+removedEntityId)===true){instance.dead=true;save(instance)}
}));
scheduleInterval(SCOPE+"/transport","critical",tickPlayers,5,100);
scheduleInterval(SCOPE+"/generation","critical",()=>generate(),5,80);
scheduleInterval(SCOPE+"/fall","critical",fallEntities,20,40);
scheduleInterval(SCOPE+"/signals","background",()=>{signals.clear();if(ready&&system.currentTick>=nextWeather)clearWeather()},1200,10);

import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { EntityTypes, EquipmentSlot, ItemStack, system, world } from "@minecraft/server";
import type { Block, Dimension, Entity, Player, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { overworld as getOverworld } from "../core/world.js";

type BuildPattern={dx:number;dy:number;dz:number;tag:string};
type LocalCache={clusters:Entity[];stormHeads:Entity[];targets:Entity[];commandVisuals:Entity[];items:Entity[]};
type ReviveCleanupJob={dimension:Dimension;center:Vector3;x:number;y:number;z:number;};

const PREFIX="worldtweaks.";
const localCache:LocalCache={clusters:[],stormHeads:[],targets:[],commandVisuals:[],items:[]};
const REVIVE_RADIUS=50,REVIVE_RADIUS_SQ=REVIVE_RADIUS*REVIVE_RADIUS,REVIVE_BLOCK_BUDGET=256,REVIVE_MAX_JOBS=4;
const reviveCleanupJobs=new Map<string,ReviveCleanupJob>();
const REVIVE_EXACT_BLOCKS=new Set(["decayed:burned_storm_flesh","decayed:bleeding_storm_flesh","decayed:hardened_storm_flesh","decayed:runic_withered_brick","decayed:twisted_withered_mushroom","decayed:wither_slime","decayed:withering_root_patch","decayed:meat_pillar_bottom","decayed:meat_pillar_middle","decayed:meat_pillar_top","decayed:rotted_vine"]);

const BUILD_ITEMS=new Set<string>([
  "minecraft:oak_planks","minecraft:spruce_planks","minecraft:birch_planks","minecraft:jungle_planks","minecraft:acacia_planks",
  "minecraft:dark_oak_planks","minecraft:mangrove_planks","minecraft:cherry_planks","minecraft:bamboo_planks","minecraft:crimson_planks","minecraft:warped_planks",
  "minecraft:oak_log","minecraft:spruce_log","minecraft:birch_log","minecraft:jungle_log","minecraft:acacia_log","minecraft:dark_oak_log",
  "minecraft:mangrove_log","minecraft:cherry_log","minecraft:bamboo_block","minecraft:crimson_stem","minecraft:warped_stem",
  "minecraft:cobblestone","minecraft:stone","minecraft:stone_bricks","minecraft:deepslate","minecraft:cobbled_deepslate",
  "minecraft:polished_deepslate","minecraft:deepslate_bricks","minecraft:bricks","minecraft:nether_bricks","minecraft:end_stone",
  "minecraft:end_stone_bricks","minecraft:sandstone","minecraft:red_sandstone","minecraft:quartz_block",
  "minecraft:white_concrete","minecraft:gray_concrete","minecraft:black_concrete","minecraft:red_concrete","minecraft:blue_concrete",
  "minecraft:green_concrete","minecraft:yellow_concrete","minecraft:orange_concrete","minecraft:purple_concrete",
  "minecraft:glass","minecraft:glass_pane","minecraft:iron_bars","minecraft:chest","minecraft:barrel","minecraft:crafting_table",
  "minecraft:furnace","minecraft:blast_furnace","minecraft:smoker","minecraft:cartography_table","minecraft:fletching_table",
  "minecraft:loom","minecraft:grindstone","minecraft:smithing_table","minecraft:stonecutter","minecraft:anvil"
]);

const BUILD_PATTERNS=new Map<number,BuildPattern>([
  [1,{dx:0,dy:1,dz:0,tag:"decayed:beam"}],[2,{dx:1,dy:1,dz:0,tag:"decayed:beam"}],
  [3,{dx:0,dy:2,dz:0,tag:"decayed:beam"}],[4,{dx:-1,dy:1,dz:1,tag:"decayed:beam"}],
  [5,{dx:1,dy:1,dz:-1,tag:"decayed:beam"}],[6,{dx:2,dy:2,dz:1,tag:"decayed:beam"}],
  [7,{dx:-2,dy:2,dz:2,tag:"decayed:beam"}],[8,{dx:-2,dy:1,dz:-1,tag:"decayed:beam"}],
  [9,{dx:0,dy:0,dz:0,tag:"decayed:beam_spread"}],[10,{dx:0,dy:0,dz:0,tag:"decayed:beam_spread"}]
]);

const PISTON_TYPES=new Set(["minecraft:piston","minecraft:sticky_piston"]);
const PISTON_INDEX=new Map<string,Set<string>>();
const PISTON_NEIGHBORS:ReadonlyArray<Vector3>=[
  {x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:-1,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}
];
let lastBuildSpawnTick=0,pistonScanIndex=0;

/** Returns whether a world-tweak feature is enabled in Config. */
const enabled=(key:string,fallback=true):boolean=>Config.get(PREFIX+key,fallback)!==false;

/** Reads and floors a Config number, returning the fallback when invalid. */
const configInt=(key:string,fallback:number):number=>{
  const value=Number(Config.get(PREFIX+key,fallback));
  return Number.isFinite(value)?Math.floor(value):fallback;
};

/** Reads a bounded integer Config value. */
const boundedInt=(key:string,fallback:number,min:number,max:number):number=>Math.min(max,Math.max(min,configInt(key,fallback)));

/** Returns true only while an entity reference can safely be used. */
const valid=(entity:Entity|Player|undefined|null):entity is Entity|Player=>{try{return !!entity?.isValid}catch(error){reportCaughtError("world_mechanics/worldTweaks","return !!entity?.isValid at source line 57",error);return false}};

/** Converts a floating-point location into block coordinates. */
const floorPosition=(position:Vector3):Vector3=>({x:Math.floor(position.x),y:Math.floor(position.y),z:Math.floor(position.z)});

/** Reads one block without propagating unloaded-chunk or boundary errors. */
const getBlockSafe=(dimension:Dimension,position:Vector3):Block|null=>{try{return (countRuntimeOperation("blockQueries"),dimension.getBlock(position))??null}catch(error){reportCaughtError("world_mechanics/worldTweaks","return dimension.getBlock(position)??null at source line 63",error);return null}};

const isReviveCleanupBlock=(typeId:string):boolean=>REVIVE_EXACT_BLOCKS.has(typeId)||typeId.startsWith("decayed:withered_")||typeId.startsWith("decayed:storm_flesh_")||typeId.startsWith("decayed:chiseled_withered_")||typeId.startsWith("decayed:smooth_withered_");

const startReviveCleanup=(storm:Entity):void=>{
  if(!valid(storm))return;
  if(!reviveCleanupJobs.has(storm.id)&&reviveCleanupJobs.size>=REVIVE_MAX_JOBS){const oldest=reviveCleanupJobs.keys().next().value;if(typeof oldest==="string")reviveCleanupJobs.delete(oldest)}
  reviveCleanupJobs.set(storm.id,{dimension:storm.dimension,center:floorPosition(storm.location),x:-REVIVE_RADIUS,y:-REVIVE_RADIUS,z:-REVIVE_RADIUS});
};

const advanceReviveCursor=(job:ReviveCleanupJob):void=>{
  job.z++;
  if(job.z<=REVIVE_RADIUS)return;
  job.z=-REVIVE_RADIUS;job.x++;
  if(job.x<=REVIVE_RADIUS)return;
  job.x=-REVIVE_RADIUS;job.y++;
};

const tickReviveCleanup=():void=>{
  if(!reviveCleanupJobs.size)return;
  const perJob=Math.max(32,Math.floor(REVIVE_BLOCK_BUDGET/reviveCleanupJobs.size));
  for(const[id,job]of [...reviveCleanupJobs]){
    let checked=0;
    while(job.y<=REVIVE_RADIUS&&checked<perJob){
      const dx=job.x,dy=job.y,dz=job.z;advanceReviveCursor(job);
      if(dx*dx+dy*dy+dz*dz>REVIVE_RADIUS_SQ)continue;
      checked++;
      const block=getBlockSafe(job.dimension,{x:job.center.x+dx,y:job.center.y+dy,z:job.center.z+dz});
      if(!block||!isReviveCleanupBlock(block.typeId))continue;
      try{block.setType("minecraft:air")}catch(error){reportCaughtError("world_mechanics/worldTweaks","clear Play Dead flesh block",error,{cooldownTicks:40})}
    }
    if(job.y>REVIVE_RADIUS)reviveCleanupJobs.delete(id);
  }
};

/** Reads a scoreboard value by the entity's displayed participant name. */
const getScore=(entity:Entity,objectiveId:string):number|null=>{
  try{
    const objective=world.scoreboard.getObjective(objectiveId);
    if(!objective||!entity.nameTag)return null;
    const participant=objective.getParticipants().find(entry=>entry.displayName===entity.nameTag);
    if(!participant)return null;
    const score=objective.getScore(participant);
    return typeof score==="number"?score:null;
  }catch(error){reportCaughtError("world_mechanics/worldTweaks","const objective=world.scoreboard.getObjective(objectiveId); if(!objective||!entity.nameTag)return null; const participant=objective.getParti at source line 74",error);return null}
};

/** Checks a cluster's stored block, held equipment, and inventory for any build item. */
const hasItemAnywhere=(entity:Entity,itemSet:ReadonlySet<string>):boolean=>{
  try{
    const stored=(countRuntimeOperation("dynamicReads"),entity.getDynamicProperty("decayed:cluster_block"));
    if(typeof stored==="string"&&itemSet.has(stored))return true;
    const equipped=entity.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
    if(equipped&&itemSet.has(equipped.typeId))return true;
  }catch(error){reportCaughtError("world_mechanics/worldTweaks","const stored=entity.getDynamicProperty(\"decayed:cluster_block\"); if(typeof stored===\"string\"&&itemSet.has(stored))return true; const equippe at source line 84",error);}

  try{
    const container=entity.getComponent("minecraft:inventory")?.container;
    if(!container)return false;
    for(let slot=0;slot<container.size;slot++){
      const item=container.getItem(slot);
      if(item&&itemSet.has(item.typeId))return true;
    }
  }catch(error){reportCaughtError("world_mechanics/worldTweaks","const container=entity.getComponent(\"minecraft:inventory\")?.container; if(!container)return false; for(let slot=0;slot<container.size;slot++ at source line 93",error);}
  return false;
};

/** Refreshes only the entity lists needed by currently enabled world mechanics. */
const refreshLocalCache=():void=>{
  if(!enabled("enabled",true)){
    localCache.clusters=[];localCache.stormHeads=[];localCache.targets=[];localCache.commandVisuals=[];localCache.items=[];
    return;
  }

  const dimension=getOverworld();
  if(!dimension){localCache.clusters=[];localCache.stormHeads=[];localCache.targets=[];localCache.commandVisuals=[];localCache.items=[];return}
  const needsBuild=enabled("build_target.enabled",true);
  localCache.clusters=needsBuild?[...(cache.shakingClusters??[])]:[];
  localCache.stormHeads=needsBuild?[...(cache.stormHeads??[])]:[];

  try{localCache.targets=needsBuild?(EntityTypes.get("misc:target")?(countRuntimeOperation("entityQueries"),dimension.getEntities({type:"misc:target"})):[]):[]}catch(error){reportCaughtError("world_mechanics/worldTweaks","localCache.targets=needsBuild?dimension.getEntities({type:\"misc:target\"}):[] at source line 109",error);localCache.targets=[]}
  try{localCache.commandVisuals=enabled("command_block_visuals.enabled",true)?(countRuntimeOperation("entityQueries"),dimension.getEntities({type:"decayed:command_block_visuals"})):[]}catch(error){reportCaughtError("world_mechanics/worldTweaks","localCache.commandVisuals=enabled(\"command_block_visuals.enabled\",true)?dimension.getEntities({type:\"decayed:command_block_visuals\"}):[] at source line 110",error);localCache.commandVisuals=[]}
  try{localCache.items=enabled("powered_beacon.enabled",true)&&system.currentTick%4===0?(countRuntimeOperation("entityQueries"),dimension.getEntities({type:"minecraft:item"})):system.currentTick%4===0?[]:localCache.items}catch(error){reportCaughtError("world_mechanics/worldTweaks","localCache.items=enabled(\"powered_beacon.enabled\",true)?dimension.getEntities({type:\"minecraft:item\"}):[] at source line 111",error);localCache.items=[]}
};

/** Removes command-block visual entities whose backing custom block no longer exists. */
const cleanupCommandBlockVisuals=():void=>{
  if(!enabled("enabled",true)||!enabled("command_block_visuals.enabled",true))return;
  const dimension=getOverworld();
  if(!dimension)return;
  for(const visual of localCache.commandVisuals){
    if(!valid(visual))continue;
    const block=getBlockSafe(dimension,floorPosition(visual.location));
    if(block?.typeId==="decayed:command_block")continue;
    try{visual.triggerEvent("instant_despawn")}catch(error){reportCaughtError("world_mechanics/worldTweaks","visual.triggerEvent(\"instant_despawn\") at source line 122",error);try{visual.runCommand("event entity @s instant_despawn")}catch(error){reportCaughtError("world_mechanics/worldTweaks","visual.runCommand(\"event entity @s instant_despawn\") at source line 122",error);}}
  }
};

/** Creates a build target when clusters carry building materials and clears stale head distraction. */
const tickBuildTargets=():void=>{
  if(!EntityTypes.get("misc:target"))return;
  if(!enabled("enabled",true)||!enabled("build_target.enabled",true))return;
  const dimension=getOverworld(),clusters=localCache.clusters;
  if(!dimension)return;
  const needsTarget=clusters.some(cluster=>valid(cluster)&&hasItemAnywhere(cluster,BUILD_ITEMS));

  if(needsTarget&&!localCache.targets.length){
    const source=clusters.find(cluster=>valid(cluster)&&hasItemAnywhere(cluster,BUILD_ITEMS));
    if(source)try{dimension.spawnEntity("misc:target",source.location)}catch(error){reportCaughtError("world_mechanics/worldTweaks","dimension.spawnEntity(\"misc:target\",source.location) at source line 134",error);}
  }

  if(!needsTarget||!localCache.targets.length){
    for(const head of localCache.stormHeads){
      if(!valid(head))continue;
      try{if(head.hasTag("distracted"))head.triggerEvent("not_distracted")}catch(error){reportCaughtError("world_mechanics/worldTweaks","if(head.hasTag(\"distracted\"))head.triggerEvent(\"not_distracted\") at source line 140",error);}
    }
    return;
  }

  const tick=system.currentTick,spawnInterval=boundedInt("build_target.spawn_interval",10,1,200);
  if(tick-lastBuildSpawnTick<spawnInterval)return;
  lastBuildSpawnTick=tick;

  for(const target of localCache.targets){
    if(!valid(target))continue;
    const score=getScore(target,"build"),pattern=score===null?undefined:BUILD_PATTERNS.get(score);
    if(!pattern)continue;
    try{
      const spawned=dimension.spawnEntity("decayed:cluster",{
        x:target.location.x+pattern.dx,y:target.location.y+pattern.dy,z:target.location.z+pattern.dz
      });
      if(valid(spawned))spawned.addTag(pattern.tag);
    }catch(error){reportCaughtError("world_mechanics/worldTweaks","const spawned=dimension.spawnEntity(\"decayed:cluster\",{ x:target.location.x+pattern.dx,y:target.location.y+pattern.dy,z:target.location.z+pa at source line 158",error);}
  }
};

/** Verifies the required 3x3, 5x5, and 7x7 iron layers below a beacon. */
const hasCompleteBeaconPyramid=(dimension:Dimension,beaconPosition:Vector3):boolean=>{
  const sizes=[3,5,7];
  for(let layer=0;layer<sizes.length;layer++){
    const size=sizes[layer],half=Math.floor(size/2),y=beaconPosition.y-1-layer;
    for(let dx=-half;dx<=half;dx++)for(let dz=-half;dz<=half;dz++){
      if(getBlockSafe(dimension,{x:beaconPosition.x+dx,y,z:beaconPosition.z+dz})?.typeId!=="minecraft:iron_block")return false;
    }
  }
  return true;
};

/** Spawns a powered-beacon entity when a Wither Star rests above a complete beacon pyramid. */
const tickPoweredBeacons=():void=>{
  if(!enabled("enabled",true)||!enabled("powered_beacon.enabled",true))return;
  const dimension=getOverworld();
  if(!dimension)return;
  for(const itemEntity of localCache.items){
    if(!valid(itemEntity))continue;
    let typeId="";
    try{typeId=itemEntity.getComponent("minecraft:item")?.itemStack.typeId??""}catch(error){reportCaughtError("world_mechanics/worldTweaks","typeId=itemEntity.getComponent(\"minecraft:item\")?.itemStack.typeId??\"\" at source line 181",error);}
    const isWitherStar=typeId==="decayed:wither_star"||typeId==="minecraft:wither_star"||(typeof itemEntity.nameTag==="string"&&itemEntity.nameTag.includes("Wither Star"));
    if(!isWitherStar)continue;

    const itemPosition=floorPosition(itemEntity.location);
    const beaconPosition={x:itemPosition.x,y:itemPosition.y-1,z:itemPosition.z};
    if(getBlockSafe(dimension,beaconPosition)?.typeId!=="minecraft:beacon"||!hasCompleteBeaconPyramid(dimension,beaconPosition))continue;

    const spawnPosition={x:beaconPosition.x+0.5,y:beaconPosition.y+1,z:beaconPosition.z+0.5};
    try{
      if(!(countRuntimeOperation("entityQueries"),dimension.getEntities({type:"decayed:powered_beacon",location:spawnPosition,maxDistance:2})).length){
        dimension.spawnEntity("decayed:powered_beacon",spawnPosition);
        try{itemEntity.kill()}catch{try{itemEntity.remove()}catch{}}
      }
    }catch(error){reportCaughtError("world_mechanics/worldTweaks","spawn powered beacon",error,{level:"error",cooldownTicks:100})}
  }
};

/** Applies the configured randomized launch impulse to a newly spawned flesh deposit. */
const launchFleshDeposit=(entity:Entity):void=>{
  if(!valid(entity))return;
  const angle=Math.random()*Math.PI*2;
  const lateralBase=Number(Config.get(PREFIX+"flesh_deposit_impulse.lateral",1.7));
  const upwardBase=Number(Config.get(PREFIX+"flesh_deposit_impulse.upward",0.6));
  const lateral=(Number.isFinite(lateralBase)?lateralBase:1.7)*(0.7+Math.random()*0.6);
  const upward=(Number.isFinite(upwardBase)?upwardBase:0.6)*(0.8+Math.random()*0.4);
  try{entity.applyImpulse({x:Math.cos(angle)*lateral,y:upward,z:Math.sin(angle)*lateral})}catch(error){reportCaughtError("world_mechanics/worldTweaks","entity.applyImpulse({x:Math.cos(angle)*lateral,y:upward,z:Math.sin(angle)*lateral}) at source line 204",error);}
};

/** Encodes one piston block position for the lightweight per-dimension index. */
const pistonKey=(position:Vector3):string=>`${Math.floor(position.x)}|${Math.floor(position.y)}|${Math.floor(position.z)}`;

/** Adds one piston position to its dimension index. */
const indexPiston=(dimension:Dimension,position:Vector3):void=>{
  try{
    let positions=PISTON_INDEX.get(dimension.id);
    if(!positions){positions=new Set<string>();PISTON_INDEX.set(dimension.id,positions)}
    positions.add(pistonKey(position));
  }catch(error){reportCaughtError("world_mechanics/worldTweaks","let positions=PISTON_INDEX.get(dimension.id); if(!positions){positions=new Set<string>();PISTON_INDEX.set(dimension.id,positions)} positions at source line 216",error);}
};

/** Removes one piston position and drops empty dimension indexes. */
const unindexPiston=(dimension:Dimension,position:Vector3):void=>{
  try{
    const positions=PISTON_INDEX.get(dimension.id);
    if(!positions)return;
    positions.delete(pistonKey(position));
    if(!positions.size)PISTON_INDEX.delete(dimension.id);
  }catch(error){reportCaughtError("world_mechanics/worldTweaks","const positions=PISTON_INDEX.get(dimension.id); if(!positions)return; positions.delete(pistonKey(position)); if(!positions.size)PISTON_INDEX at source line 226",error);}
};

/** Discovers existing pistons near a player and seeds the index when required. */
const discoverNearbyPistons=(dimension:Dimension,center:Vector3,radius:number,yRange:number):Vector3[]=>{
  const found:Vector3[]=[];
  for(let x=-radius;x<=radius;x++)for(let y=-yRange;y<=yRange;y++)for(let z=-radius;z<=radius;z++){
    const location={x:Math.floor(center.x+x),y:Math.floor(center.y+y),z:Math.floor(center.z+z)};
    const block=getBlockSafe(dimension,location);
    if(!block||!PISTON_TYPES.has(block.typeId))continue;
    found.push(location);
    indexPiston(dimension,location);
  }
  return found;
};

/** Returns indexed pistons inside the configured player-centered cuboid. */
const getIndexedNearbyPistons=(dimension:Dimension,center:Vector3,radius:number,yRange:number):Vector3[]=>{
  const found:Vector3[]=[],positions=PISTON_INDEX.get(dimension.id);
  if(!positions)return found;
  for(const key of positions){
    const [x,y,z]=key.split("|").map(Number);
    if(Math.abs(center.x-x)<=radius&&Math.abs(center.y-y)<=yRange&&Math.abs(center.z-z)<=radius)found.push({x,y,z});
  }
  return found;
};

/** Processes one player per interval and removes stone directly adjacent to nearby pistons. */
const tickPistonStoneBreaker=():void=>{
  if(!enabled("enabled",true)||!enabled("piston_stone_breaker.enabled",true))return;
  const players=(cache.players??[]) as Player[];
  if(!players.length)return;
  if(pistonScanIndex>=players.length)pistonScanIndex=0;
  const player=players[pistonScanIndex++];
  if(!valid(player))return;

  const radius=boundedInt("piston_stone_breaker.radius",4,1,16);
  const yRange=boundedInt("piston_stone_breaker.y_range",2,0,16);
  const dimension=player.dimension,center=player.location;
  let pistons=getIndexedNearbyPistons(dimension,center,radius,yRange);
  if(!pistons.length)pistons=discoverNearbyPistons(dimension,center,radius,yRange);

  for(const piston of pistons)for(const offset of PISTON_NEIGHBORS){
    const block=getBlockSafe(dimension,{x:piston.x+offset.x,y:piston.y+offset.y,z:piston.z+offset.z});
    if(block?.typeId==="minecraft:stone")try{block.setType("minecraft:air")}catch(error){reportCaughtError("world_mechanics/worldTweaks","block.setType(\"minecraft:air\") at source line 270",error);}
  }
};

/** Replaces vanilla jukebox inventory stacks with the add-on's custom jukebox item. */
const replaceJukeboxItems=():void=>{
  if(!enabled("enabled",true)||!enabled("jukebox_replace.enabled",true))return;
  for(const player of (cache.players??[]) as Player[]){
    if(!valid(player))continue;
    const container=player.getComponent("minecraft:inventory")?.container;
    if(!container)continue;
    for(let slot=0;slot<container.size;slot++){
      const item=container.getItem(slot);
      if(item?.typeId!=="minecraft:jukebox")continue;
      const replacement=new ItemStack("moremusicdiscs:jukebox",item.amount);
      replacement.nameTag="§r§fJukebox";
      container.setItem(slot,replacement);
    }
  }
};

system.afterEvents.scriptEventReceive.subscribe(profileCallback("world_mechanics/worldTweaks/event:ScriptEventCommandMessageAfterEventSignal",event=>{
  if(event.id!=="decayed:play_dead_revive_cleanup")return;
  const source=event.sourceEntity;
  if(!source?.isValid)return;
  startReviveCleanup(source);
}));

world.afterEvents.entitySpawn.subscribe(profileCallback("world_mechanics/worldTweaks/event:EntitySpawnAfterEventSignal",({entity})=>{
  if(!enabled("enabled",true)||!enabled("flesh_deposit_impulse.enabled",true)||entity.typeId!=="decayed:flesh_deposit")return;
  deferNextTick("world_mechanics/worldTweaks","gameplay",()=>launchFleshDeposit(entity));
}));

world.afterEvents.playerPlaceBlock.subscribe(profileCallback("world_mechanics/worldTweaks/event:PlayerPlaceBlockAfterEventSignal",({block,dimension})=>{
  if(PISTON_TYPES.has(block.typeId))indexPiston(dimension,block.location);
}));

world.afterEvents.playerBreakBlock.subscribe(profileCallback("world_mechanics/worldTweaks/event:PlayerBreakBlockAfterEventSignal",({block,dimension,brokenBlockPermutation})=>{
  if(PISTON_TYPES.has(brokenBlockPermutation.type.id))unindexPiston(dimension,block.location);
}));

world.afterEvents.explosion.subscribe(profileCallback("world_mechanics/worldTweaks/event:ExplosionAfterEventSignal",event=>{
  try{
    for(const block of event.getImpactedBlocks())if(PISTON_TYPES.has(block.typeId))unindexPiston(event.dimension,block.location);
  }catch(error){reportCaughtError("world_mechanics/worldTweaks","for(const block of event.getImpactedBlocks())if(PISTON_TYPES.has(block.typeId))unindexPiston(event.dimension,block.location); at source line 307",error);}
}));

deferNextTick("world_mechanics/worldTweaks","gameplay",()=>{
  refreshLocalCache();
  if(!enabled("enabled",true)||!enabled("jukebox_replace.enabled",true))return;
  try{if((countRuntimeOperation("dynamicReads"),world.getDynamicProperty("jukeboxes"))===undefined)(countRuntimeOperation("dynamicWrites"),world.setDynamicProperty("jukeboxes",JSON.stringify({})))}catch(error){reportCaughtError("world_mechanics/worldTweaks","if(world.getDynamicProperty(\"jukeboxes\")===undefined)world.setDynamicProperty(\"jukeboxes\",JSON.stringify({})) at source line 313",error);}
});

scheduleInterval("world_mechanics/worldTweaks","gameplay",refreshLocalCache,boundedInt("cache_refresh",20,5,200));
scheduleInterval("world_mechanics/worldTweaks","gameplay",tickReviveCleanup,1);
scheduleInterval("world_mechanics/worldTweaks","gameplay",cleanupCommandBlockVisuals,boundedInt("command_block_visuals.interval",10,1,200));
scheduleInterval("world_mechanics/worldTweaks","gameplay",tickBuildTargets,boundedInt("build_target.interval",10,1,200));
scheduleInterval("world_mechanics/worldTweaks","gameplay",tickPoweredBeacons,boundedInt("powered_beacon.interval",20,5,200));
scheduleInterval("world_mechanics/worldTweaks","gameplay",tickPistonStoneBreaker,boundedInt("piston_stone_breaker.interval",10,1,200));
scheduleInterval("world_mechanics/worldTweaks","gameplay",replaceJukeboxItems,boundedInt("jukebox_replace.interval",20,5,200));

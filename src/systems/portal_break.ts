import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system, world, EntityDamageCause, BlockVolume, BlockPermutation } from "@minecraft/server";
import type { Block, Dimension, Vector3 } from "@minecraft/server";

const DP="n:a39ff56c-3488-4ac6-b8c8-85f1eddbda2e";
const PEBBLE_ID="decayed:obsidian_pebbles";
const PEBBLE_RADIUS=6;
const PEBBLE_CHANCE=0.64;
const PEBBLE_LIMIT=16;
const REPLACEABLE=new Set(["minecraft:air","minecraft:cave_air","minecraft:void_air"]);
const LIQUID_BLOCKS=new Set(["minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava"]);
const SUPPORT_BLOCK_SKIP=new Set(["minecraft:air","minecraft:cave_air","minecraft:void_air","minecraft:portal"]);
const DIRS=["north","south","east","west"];

world.afterEvents.playerDimensionChange.subscribe(profileCallback("systems/portal_break/event:PlayerDimensionChangeAfterEventSignal",({player,fromDimension,toDimension})=>{
  if(fromDimension.id!=="minecraft:overworld"||toDimension.id!=="minecraft:nether")return (countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(DP,false));
  let location:Vector3;
  try{location={...player.location}}catch(error){reportCaughtError("systems/portal_break","location={...player.location} at source line 18",error);return (countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(DP,false))}
  for(const entity of (countRuntimeOperation("entityQueries"),fromDimension.getEntities({families:["wither_storm_body"],location:{x:location.x*8,y:location.y,z:location.z*8},maxDistance:256}))){
    try{if(entity.isValid)return (countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(DP,true))}catch(error){reportCaughtError("systems/portal_break","if(entity.isValid)return player.setDynamicProperty(DP,true) at source line 20",error);}
  }
  (countRuntimeOperation("dynamicWrites"),player.setDynamicProperty(DP,false));
}));

world.afterEvents.entityHurt.subscribe(profileCallback("systems/portal_break/event:EntityHurtAfterEventSignal",event=>{
  const entity=event.hurtEntity,player=event.damageSource?.damagingEntity;
  if(!entity?.isValid||entity.typeId!=="minecraft:chicken")return;
  if(!player?.isValid||player.typeId!=="minecraft:player"||!player.hasTag?.("skyexplodingchicken"))return;
  try{entity.dimension.createExplosion(entity.location,8)}catch(error){reportCaughtError("systems/portal_break","entity.dimension.createExplosion(entity.location,8) at source line 29",error);}
}));

world.afterEvents.entityDie.subscribe(profileCallback("systems/portal_break/event:EntityDieAfterEventSignal",({deadEntity})=>{if(deadEntity.typeId==="minecraft:player")try{(countRuntimeOperation("dynamicWrites"),deadEntity.setDynamicProperty(DP,false))}catch(error){reportCaughtError("systems/portal_break","deadEntity.setDynamicProperty(DP,false) at source line 32",error);}}));

type PortalSearch={dimensionId:string;origin:Vector3;points:Generator<Vector3>};
const portalSearches=new Map<string,PortalSearch>(),nextPortalCheck=new Map<string,number>();
let portalPlayerCursor=0;
function* portalPoints(origin:Vector3):Generator<Vector3>{
  const o={x:Math.floor(origin.x),y:Math.floor(origin.y),z:Math.floor(origin.z)};yield o;
  for(let r=1;r<=16;r++){
    for(let x=-r;x<=r;x++)for(let y=-r;y<=r;y++)for(const z of [-r,r])yield{x:o.x+x,y:o.y+y,z:o.z+z};
    for(let z=-r+1;z<r;z++)for(let y=-r;y<=r;y++)for(const x of [-r,r])yield{x:o.x+x,y:o.y+y,z:o.z+z};
    for(let x=-r+1;x<r;x++)for(let z=-r+1;z<r;z++)for(const y of [-r,r])yield{x:o.x+x,y:o.y+y,z:o.z+z};
  }
}
const findPortal=(id:string,dimension:Dimension,origin:Vector3):Vector3|null=>{
  let state=portalSearches.get(id);
  if(!state||state.dimensionId!==dimension.id||Math.hypot(origin.x-state.origin.x,origin.y-state.origin.y,origin.z-state.origin.z)>4){
    state={dimensionId:dimension.id,origin:{...origin},points:portalPoints(origin)};portalSearches.set(id,state);
  }
  for(let i=0;i<96;i++){
    const next=state.points.next();if(next.done){portalSearches.delete(id);nextPortalCheck.set(id,system.currentTick+300);return null}
    const pos=next.value;if(pos.y<dimension.heightRange.min||pos.y>=dimension.heightRange.max)continue;
    const block=(countRuntimeOperation("blockQueries"),dimension.getBlock(pos));if(block?.typeId==="minecraft:portal"){portalSearches.delete(id);return pos}
  }
  return null;
};

scheduleInterval("systems/portal_break","gameplay",()=>{
  const players=(countRuntimeOperation("entityQueries"),world.getPlayers());
  for(const player of players.length?[players[(portalPlayerCursor++)%players.length]]:[]){
    if((countRuntimeOperation("dynamicReads"),player.getDynamicProperty(DP))!==true||player.dimension.id!=="minecraft:nether"){portalSearches.delete(player.id);continue}
    if(system.currentTick<(nextPortalCheck.get(player.id)??0))continue;
    let dimension:Dimension,playerLocation:Vector3;
    try{if(!player.isValid)continue;dimension=player.dimension;playerLocation={...player.location}}catch(error){reportCaughtError("systems/portal_break","if(!player.isValid)continue;dimension=player.dimension;playerLocation={...player.location} at source line 37",error);continue}
    let portal:Vector3|null;
    try{portal=findPortal(player.id,dimension,playerLocation)}catch(error){portalSearches.delete(player.id);nextPortalCheck.set(player.id,system.currentTick+300);reportCaughtError("systems/portal_break","advance portal search",error,{cooldownTicks:300});continue}
    if(!portal)continue;nextPortalCheck.set(player.id,system.currentTick+300);
    if(Math.random()<=0.67)continue;

    const portalBlock=(countRuntimeOperation("blockQueries"),dimension.getBlock(portal)) as Block|undefined;
    if(!portalBlock)continue;
    const axis=portalBlock.permutation.getState("portal_axis");
    let tentacle;
    try{
      tentacle=dimension.spawnEntity("misc:tentacle_break_portal",axis==="z"?{x:portal.x-1,y:portal.y-1,z:portal.z+0.5}:{x:portal.x,y:portal.y-1,z:portal.z+1});
      tentacle.setRotation({x:0,y:axis==="z"?90:0});
    }catch(error){reportCaughtError("systems/portal_break","tentacle=dimension.spawnEntity(\"misc:tentacle_break_portal\",axis===\"z\"?{x:portal.x-1,y:portal.y-1,z:portal.z+0.5}:{x:portal.x,y:portal.y-1,z at source line 48",error);continue}

    if((countRuntimeOperation("entityQueries"),dimension.getEntities({type:"misc:tentacle_break_portal",location:playerLocation,maxDistance:10})).length){
      try{player.applyDamage(7,{cause:EntityDamageCause.wither})}catch(error){reportCaughtError("systems/portal_break","player.applyDamage(7,{cause:EntityDamageCause.wither}) at source line 51",error);}
    }

    // Critical fix: snapshot the tentacle position NOW. The entity can despawn long before the 165-tick callback.
    let tentacleLocation:Vector3;
    try{tentacleLocation={...tentacle.location}}catch(error){reportCaughtError("systems/portal_break","tentacleLocation={...tentacle.location} at source line 56",error);continue}

    deferTimeout("systems/portal_break","gameplay",()=>{
      try{if(player.isValid)player.runCommand("camerashake add @s 1 0.65 positional")}catch(error){reportCaughtError("systems/portal_break","if(player.isValid)player.runCommand(\"camerashake add @s 1 0.65 positional\") at source line 59",error);}
      try{dimension.setBlockType(portal,"minecraft:air")}catch(error){reportCaughtError("systems/portal_break","dimension.setBlockType(portal,\"minecraft:air\") at source line 60",error);}
      try{
        const air=BlockPermutation.resolve("minecraft:air"),{x,y,z}=tentacleLocation;
        const volume=new BlockVolume({x:x+2,y:y+4,z:z+2},{x:x-1,y:y+2,z:z-1});
        dimension.fillBlocks(volume,air);
      }catch(error){reportCaughtError("systems/portal_break","const air=BlockPermutation.resolve(\"minecraft:air\"),{x,y,z}=tentacleLocation; const volume=new BlockVolume({x:x+2,y:y+4,z:z+2},{x:x-1,y:y+2, at source line 65",error);}
      scatterObsidianPebbles(dimension,portal);
    },165);
  }
},1);

const scatterObsidianPebbles=(dimension:Dimension,center:Vector3):void=>{
  const cx=Math.floor(center.x),cy=Math.floor(center.y),cz=Math.floor(center.z);
  let placed=0;
  for(let dx=-PEBBLE_RADIUS;dx<=PEBBLE_RADIUS;dx++)for(let dz=-PEBBLE_RADIUS;dz<=PEBBLE_RADIUS;dz++){
    if(placed>=PEBBLE_LIMIT)return;
    if(dx*dx+dz*dz>PEBBLE_RADIUS*PEBBLE_RADIUS||Math.random()>PEBBLE_CHANCE)continue;
    const x=cx+dx,z=cz+dz;
    for(let y=cy+4;y>=cy-5;y--){
      const base=(countRuntimeOperation("blockQueries"),dimension.getBlock({x,y,z})),top=(countRuntimeOperation("blockQueries"),dimension.getBlock({x,y:y+1,z}));
      if(!base||!top||SUPPORT_BLOCK_SKIP.has(base.typeId)||LIQUID_BLOCKS.has(base.typeId)||!REPLACEABLE.has(top.typeId))continue;
      try{top.setPermutation(BlockPermutation.resolve(PEBBLE_ID,{"minecraft:cardinal_direction":DIRS[(Math.random()*DIRS.length)|0]}));placed++}catch(error){reportCaughtError("systems/portal_break","top.setPermutation(BlockPermutation.resolve(PEBBLE_ID,{\"minecraft:cardinal_direction\":DIRS[(Math.random()*DIRS.length)|0]}));placed++ at source line 81",error);}
      break;
    }
  }
};


world.afterEvents.playerLeave.subscribe(profileCallback("systems/portal_break/event:PlayerLeaveAfterEventSignal",({playerId})=>{portalSearches.delete(playerId);nextPortalCheck.delete(playerId)}));

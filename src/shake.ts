import { countRuntimeOperation } from "./core/RuntimePerformance.js";
import { profileCallback } from "./core/RuntimePerformance.js";
import { system,world } from "@minecraft/server";
import type { Dimension,Vector3,Player,Entity } from "@minecraft/server";
import { cache } from "./clusters/cache.js";
import { getSchedulerHealth,scheduleInterval } from "./core/Scheduler.js";
import { reportCaughtError } from "./core/diagnostics.js";
import { nearbyStorm } from "./biology/context.js";
import { crumblingBlocks,distanceSquared } from "./biology/rules.js";
import { spawnCrumblingBlock } from "./biology/crumbling.js";
import {spawnRumbleCluster} from "./clusters/rumbleClusters.js";
type Candidate={manual?:true;release?:Vector3;dimension:Dimension;location:Vector3;type:string;states:string;ready:number;playerId:string};
const queue:Candidate[]=[],cooldowns=new Map<string,number>();
export const CAVE_RUMBLE_RULES={maxAltitude:40,stormRadius:200} as const;
const caveStorm=(player:Entity)=>player.isValid&&player.location.y<CAVE_RUMBLE_RULES.maxAltitude?nearbyStorm(player,CAVE_RUMBLE_RULES.stormRadius):undefined;
let cursor=0;
export const triggerRumble=(player:Player,intensity=2,radius=16):number=>{
 if(!Number.isInteger(intensity)||intensity<1||intensity>4||!Number.isFinite(radius)||radius<4||radius>32)throw Error("Rumble intensity must be 1..4 and radius 4..32.");
 if(!player.isValid||!world.gameRules.mobGriefing)return 0;
 const origin=player.getHeadLocation();let added=0;
 for(let i=0;i<(getSchedulerHealth().pressure>=2?2:intensity*2)&&queue.length<32;i++){
  const angle=(i+Math.random()*.35)*Math.PI*2/(intensity*2),ray=i%2?{x:Math.cos(angle)*.943858,y:.33035,z:Math.sin(angle)*.943858}:{x:0,y:1,z:0},from=i===0||i%2?origin:{x:origin.x+Math.round(Math.cos(angle)*radius*.35),y:origin.y,z:origin.z+Math.round(Math.sin(angle)*radius*.35)};
  countRuntimeOperation("raycasts");const block=player.dimension.getBlockFromRay(from,ray,{maxDistance:radius,includeLiquidBlocks:true})?.block;
  if(!block||block.isLiquid||block.isWaterlogged||!crumblingBlocks.has(block.typeId)||queue.some(c=>c.dimension.id===block.dimension.id&&distanceSquared(c.location,block.location)===0))continue;
  let release:Vector3|undefined;if(!block.below()?.isAir){for(const offset of [{x:1,z:0},{x:-1,z:0},{x:0,z:1},{x:0,z:-1}]){const p={x:block.x+offset.x,y:block.y,z:block.z+offset.z},opening=block.dimension.getBlock(p);if(opening?.isAir&&opening.below()?.isAir){release=p;break}}if(!release)continue}
  queue.push({manual:true,...release?{release}:{},dimension:block.dimension,location:{...block.location},type:block.typeId,states:JSON.stringify(block.permutation.getAllStates()),ready:system.currentTick+10+i*8,playerId:player.id});added++;
 }
 if(added){player.playSound("decayed.bio.ambient.world.rumble",{volume:1,pitch:.9});player.runCommand("camerashake add @s 0.17 3 positional")}
 return added;
};
scheduleInterval("shake","background",()=>{
  if(getSchedulerHealth().pressure>=2)return;
  const players=cache.players??[],player=players.length?players[cursor++%players.length]:undefined;
  if(!player?.isValid||!["Survival","Adventure"].includes(player.getGameMode()))return;
  if((cooldowns.get(player.id)??0)>system.currentTick)return;
  try{
    const storm=caveStorm(player);if(!storm)return;
    cooldowns.set(player.id,system.currentTick+10);
    const origin=player.getHeadLocation(),ceiling=(countRuntimeOperation("raycasts"),player.dimension.getBlockFromRay(origin,{x:0,y:1,z:0},{maxDistance:6,includeLiquidBlocks:true}))?.block;
    if(ceiling?.isLiquid)return;
    if(!ceiling){
     if(!world.gameRules.mobGriefing)return;
     const angle=Math.random()*Math.PI*2,direction={x:Math.cos(angle),y:.35,z:Math.sin(angle)};
     const ledge=(countRuntimeOperation("raycasts"),player.dimension.getBlockFromRay(origin,direction,{maxDistance:24,includeLiquidBlocks:true}))?.block;
     if(!ledge||ledge.isLiquid||!crumblingBlocks.has(ledge.typeId)||queue.length>=32)return;
     const support=ledge.below();let release:Vector3|undefined;
     if(!support?.isAir){for(const offset of [{x:1,z:0},{x:-1,z:0},{x:0,z:1},{x:0,z:-1}]){const point={x:ledge.x+offset.x,y:ledge.y,z:ledge.z+offset.z},opening=player.dimension.getBlock(point);if(opening?.isAir&&opening.below()?.isAir){release=point;break}}if(!release)return;}
     if(queue.some(c=>c.dimension.id===ledge.dimension.id&&distanceSquared(c.location,ledge.location)===0))return;
     cooldowns.set(player.id,system.currentTick+20+Math.floor(Math.random()*20));
     player.playSound("decayed.bio.ambient.world.rumble",{volume:1,pitch:.9+Math.random()*.2});player.runCommand("camerashake add @s 0.17 3 positional");
     queue.push({...(release?{release}:{}),dimension:ledge.dimension,location:{...ledge.location},type:ledge.typeId,states:JSON.stringify(ledge.permutation.getAllStates()),ready:system.currentTick+10+Math.floor(Math.random()*20),playerId:player.id});return;
    }
    cooldowns.set(player.id,system.currentTick+20+Math.floor(Math.random()*20));
    player.playSound("decayed.bio.ambient.world.rumble",{volume:1,pitch:0.9+Math.random()*0.2});
    player.runCommand("camerashake add @s 0.17 3 positional");
    if(!world.gameRules.mobGriefing)return;
    for(let probe=0;probe<4&&queue.length<32;probe++){
      const ray={x:origin.x+Math.floor(Math.random()*9)-4,y:origin.y,z:origin.z+Math.floor(Math.random()*9)-4};
      const block=(countRuntimeOperation("raycasts"),player.dimension.getBlockFromRay(ray,{x:0,y:1,z:0},{maxDistance:6,includeLiquidBlocks:true}))?.block;
      if(!block||!crumblingBlocks.has(block.typeId)||!block.below()?.isAir||queue.some(c=>c.dimension.id===block.dimension.id&&distanceSquared(c.location,block.location)===0))continue;
      queue.push({dimension:block.dimension,location:{...block.location},type:block.typeId,states:JSON.stringify(block.permutation.getAllStates()),ready:system.currentTick+10+probe*8,playerId:player.id});
      block.dimension.spawnParticle("decayed:falling_ash",{x:block.x+0.5,y:block.y-0.1,z:block.z+0.5});
    }
  }catch(error){reportCaughtError("shake","budgeted cave warning",error)}
},10);
scheduleInterval("biology/crumbling","gameplay",()=>{
  if(!world.gameRules.mobGriefing){queue.length=0;return}
  const pressured=getSchedulerHealth().pressure>=2;
  for(let i=0;i<(pressured?1:2)&&queue.length;i++){
    const index=queue.findIndex(c=>c.ready<=system.currentTick&&(!pressured||c.manual));if(index<0)break;
    const candidate=queue.splice(index,1)[0];
    if(system.currentTick-candidate.ready>200)continue;
    try{
      const player=world.getEntity(candidate.playerId);
      if(!player?.isValid||player.dimension.id!==candidate.dimension.id||distanceSquared(player.location,candidate.location)>40*40||!candidate.manual&&!caveStorm(player))continue;
      const block=(countRuntimeOperation("blockQueries"),candidate.dimension.getBlock(candidate.location));
      if(block?.typeId===candidate.type&&JSON.stringify(block.permutation.getAllStates())===candidate.states)if(!spawnRumbleCluster(block,candidate.release))spawnCrumblingBlock(block,!!candidate.release,undefined,undefined,candidate.release);
    }catch(error){reportCaughtError("biology/crumbling","recheck queued ceiling",error)}
  }
},5);
world.afterEvents.playerLeave.subscribe(profileCallback("shake/event:PlayerLeaveAfterEventSignal",({playerId})=>cooldowns.delete(playerId)));
scheduleInterval("shake/overhead","background",()=>{
  if(!world.gameRules.mobGriefing||getSchedulerHealth().pressure>=2||queue.length>=30)return;
  const players=cache.players??[],player=players.length?players[cursor++%players.length]:undefined;
  if(!player?.isValid||!["Survival","Adventure"].includes(player.getGameMode())||Math.random()>=.75)return;
  try{
    if(!caveStorm(player))return;
    for(let probe=0;probe<2;probe++){
      const p=player.getHeadLocation(),origin={x:p.x+Math.floor(Math.random()*17)-8,y:p.y,z:p.z+Math.floor(Math.random()*17)-8};
      const block=(countRuntimeOperation("raycasts"),player.dimension.getBlockFromRay(origin,{x:0,y:1,z:0},{maxDistance:24,includeLiquidBlocks:true}))?.block;
      if(!block||block.isLiquid||!crumblingBlocks.has(block.typeId)||!block.below()?.isAir||queue.some(c=>c.dimension.id===block.dimension.id&&distanceSquared(c.location,block.location)===0))continue;
      queue.push({dimension:block.dimension,location:{...block.location},type:block.typeId,states:JSON.stringify(block.permutation.getAllStates()),ready:system.currentTick+30,playerId:player.id});
      block.dimension.spawnParticle("decayed:falling_ash",{x:block.x+.5,y:block.y-.1,z:block.z+.5});
    }
  }catch(error){reportCaughtError("shake","sparse overhead debris",error)}
},40);

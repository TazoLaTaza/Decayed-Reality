import { countRuntimeOperation } from "./core/RuntimePerformance.js";
import { profileCallback } from "./core/RuntimePerformance.js";
import { system,world } from "@minecraft/server";
import type { Dimension,Vector3 } from "@minecraft/server";
import { cache } from "./clusters/cache.js";
import { getSchedulerHealth,scheduleInterval } from "./core/Scheduler.js";
import { reportCaughtError } from "./core/diagnostics.js";
import { nearbyStorm } from "./biology/context.js";
import { crumblingBlocks,distanceSquared } from "./biology/rules.js";
import { spawnCrumblingBlock } from "./biology/crumbling.js";
type Candidate={dimension:Dimension;location:Vector3;type:string;states:string;ready:number;playerId:string};
const queue:Candidate[]=[],cooldowns=new Map<string,number>();
let cursor=0;
scheduleInterval("shake","background",()=>{
  if(getSchedulerHealth().pressure>=2)return;
  const players=cache.players??[],player=players.length?players[cursor++%players.length]:undefined;
  if(!player?.isValid||!["Survival","Adventure"].includes(player.getGameMode()))return;
  if((cooldowns.get(player.id)??0)>system.currentTick)return;
  try{
    const storm=nearbyStorm(player,120);if(!storm)return;
    cooldowns.set(player.id,system.currentTick+20);
    const origin=player.getHeadLocation(),ceiling=(countRuntimeOperation("raycasts"),player.dimension.getBlockFromRay(origin,{x:0,y:1,z:0},{maxDistance:6,includeLiquidBlocks:true}))?.block;
    if(!ceiling||ceiling.isLiquid)return;
    cooldowns.set(player.id,system.currentTick+80+Math.floor(Math.random()*80));
    player.playSound("decayed.bio.ambient.world.rumble",{volume:1,pitch:0.9+Math.random()*0.2});
    player.runCommand("camerashake add @s 0.17 3 positional");
    if(!world.gameRules.mobGriefing)return;
    for(let probe=0;probe<4&&queue.length<32;probe++){
      const ray={x:origin.x+Math.floor(Math.random()*9)-4,y:origin.y,z:origin.z+Math.floor(Math.random()*9)-4};
      const block=(countRuntimeOperation("raycasts"),player.dimension.getBlockFromRay(ray,{x:0,y:1,z:0},{maxDistance:6,includeLiquidBlocks:true}))?.block;
      if(!block||!crumblingBlocks.has(block.typeId)||!block.below()?.isAir||queue.some(c=>c.dimension.id===block.dimension.id&&distanceSquared(c.location,block.location)===0))continue;
      queue.push({dimension:block.dimension,location:{...block.location},type:block.typeId,states:JSON.stringify(block.permutation.getAllStates()),ready:system.currentTick+30,playerId:player.id});
      block.dimension.spawnParticle("decayed:falling_ash",{x:block.x+0.5,y:block.y-0.1,z:block.z+0.5});
    }
  }catch(error){reportCaughtError("shake","budgeted cave warning",error)}
},10);
scheduleInterval("biology/crumbling","background",()=>{
  if(!world.gameRules.mobGriefing){queue.length=0;return}
  if(getSchedulerHealth().pressure>=2)return;
  for(let i=0;i<2&&queue.length;i++){
    if(queue[0].ready>system.currentTick)break;
    const candidate=queue.shift()!;
    if(system.currentTick-candidate.ready>200)continue;
    try{
      const player=world.getEntity(candidate.playerId);
      if(!player?.isValid||player.dimension.id!==candidate.dimension.id||distanceSquared(player.location,candidate.location)>32*32||!nearbyStorm(player,120))continue;
      const block=(countRuntimeOperation("blockQueries"),candidate.dimension.getBlock(candidate.location));
      if(block?.typeId===candidate.type&&JSON.stringify(block.permutation.getAllStates())===candidate.states)spawnCrumblingBlock(block);
    }catch(error){reportCaughtError("biology/crumbling","recheck queued ceiling",error)}
  }
},5);
world.afterEvents.playerLeave.subscribe(profileCallback("shake/event:PlayerLeaveAfterEventSignal",({playerId})=>cooldowns.delete(playerId)));
scheduleInterval("shake/overhead","background",()=>{
  if(!world.gameRules.mobGriefing||getSchedulerHealth().pressure>=2||queue.length>=30)return;
  const players=cache.players??[],player=players.length?players[cursor++%players.length]:undefined;
  if(!player?.isValid||!["Survival","Adventure"].includes(player.getGameMode())||Math.random()>.15)return;
  try{
    if(!nearbyStorm(player,120))return;
    for(let probe=0;probe<2;probe++){
      const p=player.getHeadLocation(),origin={x:p.x+Math.floor(Math.random()*17)-8,y:p.y,z:p.z+Math.floor(Math.random()*17)-8};
      const block=(countRuntimeOperation("raycasts"),player.dimension.getBlockFromRay(origin,{x:0,y:1,z:0},{maxDistance:24,includeLiquidBlocks:true}))?.block;
      if(!block||block.isLiquid||!crumblingBlocks.has(block.typeId)||!block.below()?.isAir||queue.some(c=>c.dimension.id===block.dimension.id&&distanceSquared(c.location,block.location)===0))continue;
      queue.push({dimension:block.dimension,location:{...block.location},type:block.typeId,states:JSON.stringify(block.permutation.getAllStates()),ready:system.currentTick+30,playerId:player.id});
      block.dimension.spawnParticle("decayed:falling_ash",{x:block.x+.5,y:block.y-.1,z:block.z+.5});
    }
  }catch(error){reportCaughtError("shake","sparse overhead debris",error)}
},200);

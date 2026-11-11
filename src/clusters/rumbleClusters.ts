import {BlockPermutation,ItemStack,system,world} from "@minecraft/server";
import type {Block,Entity,Vector3} from "@minecraft/server";
import {cache} from "./cache.js";
import {CLUSTER_TUNING} from "./clusterConfig.js";
import {createClusterFromBlock} from "./displayEntity.js";
import {beginClusterFall,claimTerrainClusterSpawnBudget,consumeClusterGroup,markClusterActivated,markTerrainCluster} from "./clusterData.js";
import {commitClusterFootprint,prepareClusterFootprint} from "./atomicFootprint.js";
import {crumblingBlocks} from "../biology/rules.js";
import {countRuntimeOperation,profileCallback,setRuntimeGauge} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
const PAYLOAD="decayed:rumble_payload",active=new Map<string,Entity>();
export const rumbleClusterDiagnostics=()=>({active:[...active.values()].filter(e=>e.isValid).length,limit:8});
export const expireRumbleCluster=(entity:Entity):boolean=>{if(!entity.hasTag("decayed:rumble_debris")||Number(entity.getDynamicProperty("decayed:rumble_expiry"))>=Date.now())return false;try{landRumbleCluster(entity,entity.location)}finally{if(entity.isValid)consumeClusterGroup(entity);active.delete(entity.id)}return true};
export const spawnRumbleCluster=(block:Block,release?:Vector3):boolean=>{
 for(const [id,entity]of active)if(!entity.isValid)active.delete(id);
 if(!world.gameRules.mobGriefing||active.size>=8||cache.clusterEntities.length>=CLUSTER_TUNING.maxActive||!crumblingBlocks.has(block.typeId)||block.isWaterlogged||block.getComponent("minecraft:inventory"))return false;
 if(release){const opening=block.dimension.getBlock(release);if(!opening?.isAir||!opening.below()?.isAir)return false}else if(!block.below()?.isAir)return false;
 const offsets=[{x:0,y:0,z:0},{x:0,y:0,z:1},{x:-1,y:-1,z:0}],prepared=prepareClusterFootprint(block.dimension,block.location,offsets,3,false);if(!prepared?.blocks.length||prepared.blocks.some(b=>!crumblingBlocks.has(b.typeId)||b.isWaterlogged)||!claimTerrainClusterSpawnBudget())return false;
 const sourceType=block.typeId,payload=prepared.blocks.map((b,i)=>({type:b.typeId,states:prepared.permutations[i].getAllStates(),offset:{x:b.x-block.x,y:b.y-block.y,z:b.z-block.z}})),p=release??block.location;
 try{const entity=commitClusterFootprint(prepared,()=>createClusterFromBlock(block,{x:p.x+.5,y:p.y+1,z:p.z+.5},1),(entity)=>{
  entity.addTag("decayed:rumble_debris");entity.setDynamicProperty(PAYLOAD,JSON.stringify(payload));entity.setDynamicProperty("decayed:rumble_expiry",Date.now()+15000);markTerrainCluster(entity,0,sourceType);markClusterActivated(entity);beginClusterFall(entity);entity.clearVelocity();entity.applyImpulse({x:0,y:-.08,z:0});active.set(entity.id,entity);
 });if(entity){setRuntimeGauge("shake/clusters","activeEntities",active.size);countRuntimeOperation("blockWrites");return true}}catch(error){reportCaughtError("shake/clusters","detach small footprint",error)}return false;
};
export const landRumbleCluster=(entity:Entity,ground:Vector3):boolean=>{
 const raw=entity.getDynamicProperty(PAYLOAD);if(typeof raw!=="string")return false;
 try{const payload=JSON.parse(raw);if(!Array.isArray(payload)||payload.length>3)throw Error("Invalid rumble payload");
  for(const cell of payload){if(!crumblingBlocks.has(cell.type))continue;const p={x:Math.floor(ground.x)+cell.offset.x,y:Math.floor(ground.y)+1+cell.offset.y,z:Math.floor(ground.z)+cell.offset.z},block=entity.dimension.getBlock(p);
   if(block?.isAir&&block.below()&&!block.below()!.isAir){countRuntimeOperation("blockWrites");block.setPermutation(BlockPermutation.resolve(cell.type,cell.states))}else entity.dimension.spawnItem(new ItemStack(cell.type),{...ground,y:ground.y+1});
  }
  entity.dimension.playSound("dig.stone",ground,{volume:.6,pitch:.8});entity.dimension.spawnParticle("decayed:falling_ash",{...ground,y:ground.y+1});consumeClusterGroup(entity);active.delete(entity.id);return true;
 }catch(error){reportCaughtError("shake/clusters","land small footprint",error);return false}
};
world.afterEvents.entityLoad.subscribe(profileCallback("shake/clusters/load",({entity})=>{
 if(entity.typeId!=="decayed:cluster"||typeof entity.getDynamicProperty(PAYLOAD)!=="string")return;
 if(Number(entity.getDynamicProperty("decayed:rumble_expiry"))<Date.now()){landRumbleCluster(entity,entity.location);return}active.set(entity.id,entity);markClusterActivated(entity);beginClusterFall(entity);
}));

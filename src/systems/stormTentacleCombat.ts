import { system, world } from "@minecraft/server";
import type { Block, Entity, Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { canStormDestroy } from "./stormBlockRules.js";
import { stormInternalTargetReason } from "./stormTargetEligibility.js";
import { reportCaughtError } from "../core/diagnostics.js";
import type { StormTentaclePose } from "./stormTentaclePose.js";
export const STORM_TENTACLE_COMBAT={enabled:true,smackRange:12,smackSegmentStart:3,grabPreference:2,prepareTicks:12,maxTicks:60,cooldown:80,failedCooldown:40,contactRadius:2.5,impactRadius:4,targetLimit:8,explosionSeparation:1.5,growthReward:100};
export type StormAttack={kind:"smack"|"slam"|"stab";stage:"preparing"|"extending"|"impact"|"recovery"|"cancelled";started:number;dimension:string;point:Vector3;normal:Vector3;block?:Vector3;blockType?:string;origin:Vector3;rotation:{x:number;y:number};windup:StormTentaclePose;strike:StormTentaclePose;solverError:number;impactValid:boolean;explosionsRequested:number;explosionsSpawned:number;explosionsCompleted:number;growthAwarded:number;failure?:string;executionMs:number;committed:boolean};
export const stormSurfaceNormal=(face:string|undefined):Vector3|undefined=>({Up:{x:0,y:1,z:0},Down:{x:0,y:-1,z:0},North:{x:0,y:0,z:-1},South:{x:0,y:0,z:1},East:{x:1,y:0,z:0},West:{x:-1,y:0,z:0}} as Record<string,Vector3>)[face??""];
export const safeStormAttackBlock=(block:Block|undefined)=>{
 if(!block||block.isValid===false||block.isLiquid||!canStormDestroy(block)||block.typeId==="minecraft:bedrock")return false;
 return !/chest|barrel|shulker|furnace|hopper|dispenser|dropper|sign|spawner|command_block|structure_block/.test(block.typeId)&&!block.getComponent?.("minecraft:inventory");
};
export const stormExplosionPositions=(point:Vector3,normal:Vector3)=>{
 const size=Math.hypot(normal.x,normal.y,normal.z);if(!Number.isFinite(size)||size<.999||size>1.001)throw Error("Invalid surface normal");if(!Number.isFinite(STORM_TENTACLE_COMBAT.explosionSeparation)||STORM_TENTACLE_COMBAT.explosionSeparation<=0)throw Error("Invalid explosion separation");
 const tangent=Math.abs(normal.y)>.8?{x:1,y:0,z:0}:{x:normal.z,y:0,z:-normal.x},length=Math.hypot(tangent.x,tangent.y,tangent.z);
 return [-1,0,1].map(step=>({x:point.x+normal.x*.15+tangent.x/length*step*STORM_TENTACLE_COMBAT.explosionSeparation,y:point.y+normal.y*.15+tangent.y/length*step*STORM_TENTACLE_COMBAT.explosionSeparation,z:point.z+normal.z*.15+tangent.z/length*step*STORM_TENTACLE_COMBAT.explosionSeparation}));
};
const impacts=new Map<string,{attack:StormAttack;until:number;allowed:()=>boolean;award:()=>number;protectedTarget:(entity:Entity)=>boolean}>();
export const spawnStormAttackExplosions=(storm:Entity,attack:StormAttack,allowed:()=>boolean,award:()=>number,protectedTarget:(entity:Entity)=>boolean)=>{
 if(attack.committed||!attack.impactValid||!allowed()||Config.get<boolean>("tentacles.contact.enabled",true)===false)return false;
 attack.committed=true;const points=attack.kind==="stab"?stormExplosionPositions(attack.point,attack.normal):[{...attack.point}],spawned:Entity[]=[];attack.explosionsRequested=points.length;
 try{
  for(const p of points)if(!Number.isFinite(p.x+p.y+p.z)||p.y<storm.dimension.heightRange.min||p.y>=storm.dimension.heightRange.max||!storm.dimension.isChunkLoaded(p))throw Error("Unloaded explosion position");
  for(const [id,impact]of impacts)if(impact.until<system.currentTick)impacts.delete(id);
  if(impacts.size+points.length>128)throw Error("Explosion tracking budget exhausted");
  for(const p of points){const entity=storm.dimension.spawnEntity("decayed:storm_explosion_mini",p);spawned.push(entity);attack.explosionsSpawned++;impacts.set(entity.id,{attack,until:system.currentTick+100,allowed,award,protectedTarget});}
  return true;
 }catch(error){attack.failure=String(error);for(const entity of spawned){impacts.delete(entity.id);try{if(entity.isValid)entity.remove();}catch{}}reportCaughtError("stormTentacleCombat","impact explosions",error,{cooldownTicks:100});return false;}
};
world.beforeEvents.explosion.subscribe(event=>{
 const impact=event.source&&impacts.get(event.source.id);if(!impact)return;
 try{if(!impact.allowed()){event.cancel=true;impact.attack.failure="cancelled before explosion";return;}event.setImpactedBlocks(event.getImpactedBlocks().slice(0,256).filter(safeStormAttackBlock));}catch(error){event.cancel=true;impact.attack.failure="explosion safety check failed";reportCaughtError("stormTentacleCombat","filter explosion",error,{cooldownTicks:100});}
});
world.afterEvents.explosion?.subscribe(event=>{
 const id=event.source?.id,impact=id?impacts.get(id):undefined;if(!impact)return;impacts.delete(id!);impact.attack.explosionsCompleted++;
 if(impact.attack.kind==="stab"&&impact.attack.explosionsCompleted===3&&impact.attack.explosionsSpawned===3&&!impact.attack.failure&&impact.allowed())try{impact.attack.growthAwarded=impact.award();}catch(error){impact.attack.failure="growth award failed";reportCaughtError("stormTentacleCombat","award evolution",error,{cooldownTicks:100});}
});
world.beforeEvents.entityHurt.subscribe(event=>{
 const source=event.damageSource.damagingEntity,impact=source&&impacts.get(source.id);
 if(impact&&(stormInternalTargetReason(event.hurtEntity,source!)||impact.protectedTarget(event.hurtEntity)))event.cancel=true;
});

import { system } from "@minecraft/server";
import type { Block, Entity, Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { constructionWeight } from "../systems/constructionBlocks.js";
import { getStormDistractionFocus } from "../systems/stormDistraction.js";
import { BEAM_CFG, HEAD_CFG } from "./config.js";
import { clamp, directionFromRotation, distSq, hash, normalize, sub, wrap180 } from "./math.js";
import { beamAimRotation, beamDirection, beamOrigin, currentStormBodies, isSeveredPhase, phaseOf } from "./source.js";
import { carrierStates, explicitHeadTargets, headModeOverrides, headStates } from "./state.js";
import type { HeadState } from "./state.js";

export const STRUCTURE_SCAN_INTERVAL=4,STRUCTURE_RAYS_PER_STEP=3,STRUCTURE_NEIGHBOR_PROBES=8,STRUCTURE_LOCK_TICKS=160,STRUCTURE_CONTACT_GRACE=40;
const probeOffsets=[[0,1,0],[0,3,0],[2,1,0],[-2,1,0],[0,1,2],[0,1,-2],[4,1,0],[-4,1,0]] as const;
let headCursor=0;
const blockPoint=(block:Block):Vector3=>({x:block.x+0.5,y:block.y+0.5,z:block.z+0.5});
const sameBlock=(a:Vector3|undefined,b:Vector3):boolean=>!!a&&Math.floor(a.x)===Math.floor(b.x)&&Math.floor(a.y)===Math.floor(b.y)&&Math.floor(a.z)===Math.floor(b.z);
const clearFocus=(state:HeadState,nextCheck=system.currentTick+1):void=>{if(!state.structure)return;state.structure.point=undefined;state.structure.block=undefined;state.structure.expires=0;state.structure.acquiredTick=undefined;state.structure.lastContactTick=undefined;state.structure.nextCheck=nextCheck};
export const getHeadStructureTarget=(head:Entity):Vector3|undefined=>{
  const focus=headStates.get(head.id)?.structure;
  return focus&&focus.dimensionId===head.dimension.id&&system.currentTick<focus.expires?focus.point:undefined;
};
export const getHeadStructureBlock=(head:Entity):Vector3|undefined=>{
  const focus=headStates.get(head.id)?.structure;
  return focus&&focus.dimensionId===head.dimension.id&&system.currentTick<focus.expires&&focus.block?{...focus.block}:undefined;
};
export const recordHeadStructureContact=(head:Entity,location:Vector3):void=>{const focus=headStates.get(head.id)?.structure;if(focus?.block&&sameBlock(focus.block,location))focus.lastContactTick=system.currentTick};
export const acknowledgeHeadStructureConversion=(head:Entity,location:Vector3):boolean=>{const state=headStates.get(head.id),focus=state?.structure;if(!state||!focus?.block||!sameBlock(focus.block,location))return false;clearFocus(state);return true};
export const scanHeadStructure=(state:HeadState,tick:number,hint?:Vector3):void=>{
  const head=state.entity;if(!head.isValid)return;
  const source={origin:beamOrigin(head),direction:beamDirection(head),maxDistance:BEAM_CFG.stormMaxDistance};
  const dimension=head.dimension,range=dimension.heightRange,seed=hash(head.id),carrier=state.stormId?carrierStates.get(state.stormId):undefined;
  const storm=currentStormBodies().find(body=>body.id===state.stormId),severed=storm?isSeveredPhase(phaseOf(storm)):false;
  const yaw=carrier?.rotation.y??state.rotation.y,yawLimit=severed?HEAD_CFG.severedYawLimit:HEAD_CFG.yawLimit;
  let focus=state.structure;
  if(!focus||focus.dimensionId!==dimension.id)state.structure=focus={dimensionId:dimension.id,expires:0,nextCheck:0,cursor:seed%7};
  if(tick<focus.nextCheck)return;
  focus.nextCheck=tick+STRUCTURE_SCAN_INTERVAL;
  let rays=0,probes=0,best:Vector3|undefined,bestBlock:Vector3|undefined,bestScore=0;
  const reachable=(point:Vector3):boolean=>{
    const rotation=beamAimRotation(head,state.position,point);
    return distSq(point,source.origin)<=source.maxDistance**2&&Math.abs(wrap180(rotation.y-yaw))<=yawLimit&&rotation.x>=(severed?HEAD_CFG.severedPitchMin:HEAD_CFG.pitchMin)&&rotation.x<=(severed?HEAD_CFG.severedPitchMax:HEAD_CFG.pitchMax);
  };
  const cast=(origin:Vector3,direction:Vector3,maxDistance:number=source.maxDistance):Block|undefined=>{
    if(rays>=STRUCTURE_RAYS_PER_STEP)return;rays++;
    if(origin.y<range.min||origin.y>=range.max||!dimension.isChunkLoaded(origin))return;
    return dimension.getBlockFromRay(origin,direction,{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false})?.block;
  };
  const consider=(block:Block|undefined):void=>{
    if(!block)return;const weight=constructionWeight(block.typeId);if(!weight)return;
    const point=blockPoint(block);if(!reachable(point))return;
    const score=weight/(1+distSq(point,source.origin)/9216);
    if(score>bestScore){best=point;bestBlock={x:block.x,y:block.y,z:block.z};bestScore=score}
  };
  const sample=(block:Block|undefined):void=>{
    consider(block);if(!block||best)return;
    for(const [x,y,z] of probeOffsets){
      if(probes>=STRUCTURE_NEIGHBOR_PROBES)break;probes++;
      const point={x:block.x+x,y:block.y+y,z:block.z+z};
      if(point.y>=range.min&&point.y<range.max&&dimension.isChunkLoaded(point))consider(dimension.getBlock(point));
      if(best)break;
    }
  };
  try{
    if(focus.lastContactTick!==undefined&&tick-focus.lastContactTick>STRUCTURE_CONTACT_GRACE)clearFocus(state,tick+STRUCTURE_SCAN_INTERVAL);
    if(focus.block&&tick<focus.expires&&dimension.isChunkLoaded(focus.block)){
      const locked=dimension.getBlock(focus.block),point=locked?blockPoint(locked):undefined;
      if(locked&&constructionWeight(locked.typeId)>0&&point&&reachable(point)){
        focus.point=point;focus.nextCheck=tick+STRUCTURE_SCAN_INTERVAL;return;
      }
    }
    clearFocus(state,tick+STRUCTURE_SCAN_INTERVAL);
    if(hint&&reachable(hint))sample(cast(source.origin,normalize(sub(hint,source.origin))));
    else sample(cast(source.origin,source.direction));
    while(!best&&rays<STRUCTURE_RAYS_PER_STEP){
      const n=focus.cursor++,slot=n%7,angle=yaw+(slot===0?0:Math.ceil(slot/2)*(slot%2?1:-1)*yawLimit/3);
      const direction=directionFromRotation({x:0,y:angle}),radius=16+(Math.floor(n/7)%6)*16;
      const origin={x:source.origin.x+direction.x*radius,y:clamp(source.origin.y+24,range.min,range.max-1),z:source.origin.z+direction.z*radius};
      sample(cast(origin,{x:0,y:-1,z:0},Math.min(source.maxDistance,origin.y-range.min)));
    }
    if(best&&bestBlock){focus.point=best;focus.block=bestBlock;focus.acquiredTick=tick;focus.lastContactTick=undefined;focus.expires=tick+STRUCTURE_LOCK_TICKS;focus.nextCheck=tick+STRUCTURE_SCAN_INTERVAL}
  }catch(error){
    clearFocus(state,tick+20);
    reportCaughtError("storm_head/structureTargets","sample visible construction target",error,{cooldownTicks:200,details:{headId:head.id,dimensionId:dimension.id}});
  }
};
export const tickHeadStructureTargets=():void=>{
  const heads=[...headStates.values()];if(!heads.length){headCursor=0;return}
  const state=heads[headCursor++%heads.length],head=state.entity;
  if(!head.isValid||headModeOverrides.get(head.id)==="idle"||explicitHeadTargets.has(head.id))return;
  const storm=currentStormBodies().find(body=>body.id===state.stormId),focus=storm?getStormDistractionFocus(storm):undefined;
  scanHeadStructure(state,system.currentTick,focus?.kind==="structure"?focus.anchor:undefined);
};

import { system } from "@minecraft/server";
import type { Block, Entity, Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { constructionWeight } from "../systems/constructionBlocks.js";
import { getStormDistractionFocus } from "../systems/stormDistraction.js";
import { HEAD_CFG } from "./config.js";
import { clamp, directionFromRotation, distSq, hash, normalize, sub, wrap180 } from "./math.js";
import { beamAimRotation, currentStormBodies, isSeveredPhase, makeBeamSource, phaseOf } from "./source.js";
import { carrierStates, explicitHeadTargets, headModeOverrides, headStates } from "./state.js";
import type { HeadState } from "./state.js";

export const STRUCTURE_SCAN_INTERVAL=4,STRUCTURE_RAYS_PER_STEP=3;
let headCursor=0;
export const getHeadStructureTarget=(head:Entity):Vector3|undefined=>{
  const focus=headStates.get(head.id)?.structure;
  return focus&&focus.dimensionId===head.dimension.id&&system.currentTick<focus.expires?focus.point:undefined;
};
export const scanHeadStructure=(state:HeadState,tick:number,hint?:Vector3):void=>{
  const head=state.entity,source=makeBeamSource(head);if(!source)return;
  const dimension=head.dimension,range=dimension.heightRange,seed=hash(head.id),carrier=state.stormId?carrierStates.get(state.stormId):undefined;
  const storm=currentStormBodies().find(body=>body.id===state.stormId),severed=storm?isSeveredPhase(phaseOf(storm)):false;
  const yaw=carrier?.rotation.y??state.rotation.y,yawLimit=severed?HEAD_CFG.severedYawLimit:HEAD_CFG.yawLimit;
  let focus=state.structure;
  if(!focus||focus.dimensionId!==dimension.id)state.structure=focus={dimensionId:dimension.id,expires:0,nextCheck:0,cursor:seed%37};
  if(tick<focus.nextCheck)return;
  focus.nextCheck=tick+STRUCTURE_SCAN_INTERVAL;
  let rays=0,best:Vector3|undefined,bestScore=0;
  const reachable=(point:Vector3):boolean=>{
    const rotation=beamAimRotation(head,state.position,point);
    return distSq(point,source.origin)<=source.maxDistance**2&&Math.abs(wrap180(rotation.y-yaw))<=yawLimit&&rotation.x>=(severed?HEAD_CFG.severedPitchMin:HEAD_CFG.pitchMin)&&rotation.x<=(severed?HEAD_CFG.severedPitchMax:HEAD_CFG.pitchMax);
  };
  const cast=(origin:Vector3,direction:Vector3,maxDistance=source.maxDistance):Block|undefined=>{
    if(rays>=STRUCTURE_RAYS_PER_STEP)return;rays++;
    if(origin.y<range.min||origin.y>=range.max||!dimension.isChunkLoaded(origin))return;
    return dimension.getBlockFromRay(origin,direction,{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false})?.block;
  };
  const consider=(block:Block|undefined):void=>{
    if(!block)return;const weight=constructionWeight(block.typeId);if(!weight)return;
    const point={x:block.x+0.5,y:block.y+0.5,z:block.z+0.5};if(!reachable(point))return;
    const score=weight/(1+distSq(point,source.origin)/9216);
    if(score>bestScore){best=point;bestScore=score}
  };
  try{
    if(focus.point&&reachable(focus.point)&&dimension.isChunkLoaded(focus.point)){
      const block=dimension.getBlock(focus.point);
      if(block&&constructionWeight(block.typeId)>0){
        consider(cast(source.origin,normalize(sub(focus.point,source.origin))));
        if(best){focus.point=best;focus.expires=tick+200;focus.nextCheck=tick+20;return}
      }
    }
    focus.point=undefined;focus.expires=0;
    if(hint&&reachable(hint))consider(cast(source.origin,normalize(sub(hint,source.origin))));
    else consider(cast(source.origin,source.direction));
    while(rays<STRUCTURE_RAYS_PER_STEP){
      const n=focus.cursor++,fraction=(n*0.61803398875+(seed&1023)/1024)%1,angle=yaw+(fraction*2-1)*yawLimit;
      if(n%2===0)consider(cast(source.origin,directionFromRotation({x:8+(Math.floor(n/2)%5)*15,y:angle})));
      else{
        const direction=directionFromRotation({x:0,y:angle}),radius=16+((n*0.38196601125)%1)*112;
        const origin={x:source.origin.x+direction.x*radius,y:clamp(source.origin.y+24,range.min,range.max-1),z:source.origin.z+direction.z*radius};
        const block=cast(origin,{x:0,y:-1,z:0},Math.min(196,origin.y-range.min));
        // Roof samples need a later direct ray before they can become an aim target.
        if(block&&constructionWeight(block.typeId)>0){const point={x:block.x+0.5,y:block.y+0.5,z:block.z+0.5};if(reachable(point)){focus.point=point;focus.expires=0;break}}
      }
    }
    if(best){focus.point=best;focus.expires=tick+200;focus.nextCheck=tick+20}
  }catch(error){
    focus.point=undefined;focus.expires=0;focus.nextCheck=tick+20;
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

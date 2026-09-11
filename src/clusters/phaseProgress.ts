import { isCatalystState } from "../core/stormIdentity.js";
import type { Entity } from "@minecraft/server";
export const clusterPhaseProgress=(entity:Entity):number=>{
  const clamp=(n:number):number=>Math.max(0,Math.min(1,n));
  if(isCatalystState(entity)){
    const raw=entity.getComponent("minecraft:mark_variant")?.value??0,mark=raw>=101&&raw<=104?10:raw;
    return clamp((mark-10)/30)*.4;
  }
  const skin=entity.getComponent("minecraft:skin_id")?.value??0,variant=entity.getComponent("minecraft:variant")?.value??0;
  return skin===3?.8+clamp((variant-16)/6)*.2:.4+clamp((variant-1)/11)*.4;
};

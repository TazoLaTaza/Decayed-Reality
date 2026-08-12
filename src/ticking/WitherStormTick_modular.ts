import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache";
import { isActiveMainStorm } from "../clusters/clusterUtils";
import { StormAI } from "../systems/stormAI.js";
import { registerTickTask, runtimeLog } from "./TickBus";
import { getTickingConfig } from "./TickingConfig";
import { cleanupEvolutionState, consumeClustersForMainStorm, passiveEvolutionTick, syncProceduralEvolutionState, tickDevourDamageVortex } from "./WitherStormTick_evolution";

let unregister:(()=>void)|undefined;
const collectMainStorms=():Entity[]=>{
  const out:Entity[]=[];
  for(const storm of cache.dragons??[])if(isActiveMainStorm(storm))out.push(storm);
  return out;
};

export const startMainStormTick=():void=>{
  if(unregister)return;
  unregister=registerTickTask({id:"main-wither-storm",interval:()=>getTickingConfig().mainInterval,run:({tick})=>{
    for(const storm of cache.mainStormDragons??[])syncProceduralEvolutionState(storm);
    const storms=collectMainStorms(),activeIds=new Set<string>();
    for(const storm of storms){
      activeIds.add(storm.id);
      if(getTickingConfig().stormAIEnabled)try{StormAI.update(storm)}catch(error){runtimeLog("MainTick","warn","StormAI update failed",{storm:storm.id,error:String(error)})}
      tickDevourDamageVortex(storm);
      passiveEvolutionTick(storm,tick);
    }
    consumeClustersForMainStorm(storms);
    cleanupEvolutionState(activeIds);
  }});
};

export const stopMainStormTick=():void=>{unregister?.();unregister=undefined};
export { feedStorm } from "./WitherStormTick_evolution";

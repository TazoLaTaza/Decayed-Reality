import { system } from "@minecraft/server";
import { tickBeamAvailability } from "./availability";
import { getBeamLockCount, getClusterBeamLockCount, tickBeamController } from "./beamController";
import { tickBeamClusters } from "./beamClusters";
import { DEBUG_CFG } from "./config";
import { tickStormSystemDebug } from "./debug";
import { tickHeadController } from "./headController";
import { metrics, pruneRuntimeState } from "./state";
import { collectBeamSources, currentHeads } from "./source";

let started=false;

const run=(name:string,fn:()=>void):void=>{try{fn()}catch(error){metrics.lastError=`${name}: ${String((error as {message?:unknown})?.message??error)}`}};

const tick=():void=>{
  const now=system.currentTick;
  metrics.lastTick=now;metrics.tickCount++;
  run("availability",tickBeamAvailability);
  // Head transforms always resolve before the beam samples origin/direction.
  run("heads",tickHeadController);
  run("beam",tickBeamController);
  run("groundClusters",tickBeamClusters);
  if(now%DEBUG_CFG.tickInterval===0)run("debug",tickStormSystemDebug);
  if(now%40===0)run("cleanup",()=>pruneRuntimeState(now));
  metrics.headCount=currentHeads().length;metrics.sourceCount=collectBeamSources().length;metrics.lockCount=getBeamLockCount();metrics.clusterLockCount=getClusterBeamLockCount();
};

export const resetStormHeadRuntimeError=():void=>{metrics.lastError=undefined};
export const startStormHeadRuntime=():void=>{
  if(started)return;started=true;metrics.startedTick=system.currentTick;system.runInterval(tick,1);
};

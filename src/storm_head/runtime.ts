import { reportCaughtError } from "../core/diagnostics.js";
import { registerScheduledTask } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import { tickBeamAvailability } from "./availability.js";
import { getBeamLockCount, getClusterBeamLockCount, tickBeamAcquisition, tickBeamLocks } from "./beamController.js";
import { tickBeamClusters } from "./beamClusters.js";
import { DEBUG_CFG } from "./config.js";
import { tickStormSystemDebug } from "./debug.js";
import { tickHeadController } from "./headController.js";
import { metrics, pruneRuntimeState } from "./state.js";
import { collectBeamSources, currentHeads } from "./source.js";

let started=false;

const run=(name:string,fn:()=>void):void=>{try{fn()}catch(error){reportCaughtError("storm_head/runtime","fn() at source line 14",error);metrics.lastError=`${name}: ${String((error as {message?:unknown})?.message??error)}`}};

const stage=(id:string,lane:"critical"|"gameplay"|"visual"|"background",priority:number,interval:number,fn:()=>void):void=>{
  registerScheduledTask({id:`storm-head:${id}`,scope:`storm_head/${id}`,lane,priority,interval,run:()=>run(id,fn)});
};

export const resetStormHeadRuntimeError=():void=>{metrics.lastError=undefined};
export const startStormHeadRuntime=():void=>{
  if(started)return;started=true;metrics.startedTick=system.currentTick;
  // Movement runs before head transforms. Expensive beam acquisition is isolated so it
  // cannot starve the Storm's pursuit or the heads' stable physical seats.
  stage("heads","critical",80,1,()=>{metrics.lastTick=system.currentTick;metrics.tickCount++;tickHeadController();metrics.headCount=currentHeads().length});
  stage("beam-locks","gameplay",90,1,()=>{tickBeamLocks();metrics.lockCount=getBeamLockCount();metrics.clusterLockCount=getClusterBeamLockCount()});
  stage("beam-acquire","gameplay",30,2,()=>tickBeamAcquisition(1));
  stage("availability","background",70,1,tickBeamAvailability);
  stage("ground-clusters","background",40,1,tickBeamClusters);
  stage("debug","visual",20,DEBUG_CFG.tickInterval,tickStormSystemDebug);
  stage("metrics","background",15,10,()=>{metrics.sourceCount=collectBeamSources().length});
  stage("cleanup","background",10,40,()=>pruneRuntimeState(system.currentTick));
};

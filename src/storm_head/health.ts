import { system } from "@minecraft/server";
import { cache } from "../clusters/cache";
import { getBeamLockCount, getClusterBeamLockCount } from "./beamController";
import { metrics } from "./state";
import { collectBeamSources, currentHeads, currentStormBodies } from "./source";

export type StormSystemHealth={
  status:"ok"|"degraded";
  system:"decayed:storm_head_beam";
  version:"2.5";
  route:"/"|"/health";
  tick:number;
  startedTick:number;
  ticks:number;
  storms:number;
  heads:number;
  beamSources:number;
  locks:number;
  clusterLocks:number;
  cachedClusters:number;
  lastError?:string;
};

export const getStormSystemHealth=(route:"/"|"/health"="/health"):StormSystemHealth=>({
  status:metrics.lastError?"degraded":"ok",
  system:"decayed:storm_head_beam",
  version:"2.5",
  route,
  tick:system.currentTick,
  startedTick:metrics.startedTick,
  ticks:metrics.tickCount,
  storms:currentStormBodies().length,
  heads:currentHeads().length,
  beamSources:collectBeamSources().length,
  locks:getBeamLockCount(),
  clusterLocks:getClusterBeamLockCount(),
  cachedClusters:cache.clusterEntities?.length??0,
  lastError:metrics.lastError
});

/** Bedrock has no embedded HTTP listener; this is the root/health route adapter for hosts and commands. */
export const getStormSystemRoute=(path:string):StormSystemHealth|undefined=>path==="/"?getStormSystemHealth("/"):path==="/health"?getStormSystemHealth("/health"):undefined;

export const formatStormSystemHealth=(health=getStormSystemHealth()):string=>`§7[StormSystem] ${health.status} v${health.version} tick=${health.tick} storms=${health.storms} heads=${health.heads} sources=${health.beamSources} locks=${health.locks} clusters=${health.clusterLocks}${health.lastError?` error=${health.lastError}`:""}`;

const reply=(source:unknown,text:string):void=>{
  const entity=source as {sendMessage?:(message:string)=>void;runCommand?:(command:string)=>unknown}|undefined;
  try{if(typeof entity?.sendMessage==="function"){entity.sendMessage(text);return}}catch{}
  try{entity?.runCommand?.(`tellraw @s {"rawtext":[{"text":${JSON.stringify(text)}}]}`)}catch{}
};

try{system.afterEvents.scriptEventReceive.subscribe(event=>{
  if(event.id!=="decayed:storm_system"&&event.id!=="decayed:storm_system_health")return;
  const message=String(event.message??"health").trim().toLowerCase(),path=message==="root"||message==="/"?"/":"/health",health=getStormSystemRoute(path);
  if(health)reply(event.sourceEntity,formatStormSystemHealth(health));
})}catch{}

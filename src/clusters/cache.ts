import { system, world } from "@minecraft/server";
import type { Dimension, Entity, Player } from "@minecraft/server";
import { overworld as getOverworld, playerDimensions } from "../core/world.js";
import { CLUSTER_ENTITY_TYPE, CLUSTER_LIKE_TYPES, getClusterPullConfig } from "./clusterConfig";
import { isActiveCommandedStorm, isActiveMainStorm } from "./clusterUtils";
import { isBeamSource } from "../beam_functions/beam_filters";

export { getOverworld };

export type DecayedCache={
  players:Player[];
  dimensions:Dimension[];
  dragons:Entity[];
  commandedWithers:Entity[];
  stormHeads:Entity[];
  s_r2:Entity[];
  s_l2:Entity[];
  directionHelpers:Entity[];
  shakingClusters:Entity[];
  clusterEntities:Entity[];
  clusterLikeEntities:Entity[];
  vortexSources:Entity[];
  beamSources:Entity[];
};

export const cache:DecayedCache={
  players:[],dimensions:[],dragons:[],commandedWithers:[],stormHeads:[],s_r2:[],s_l2:[],directionHelpers:[],
  shakingClusters:[],clusterEntities:[],clusterLikeEntities:[],vortexSources:[],beamSources:[]
};

const query=(dimensions:Dimension[],options:Parameters<Dimension["getEntities"]>[0]):Entity[]=>{
  const out:Entity[]=[];
  for(const dimension of dimensions)try{out.push(...dimension.getEntities(options))}catch{}
  return out;
};

const refreshDimensionsAndPlayers=():Dimension[]=>{
  try{cache.players=world.getAllPlayers()}catch{cache.players=[]}
  try{cache.dimensions=playerDimensions()}catch{cache.dimensions=[]}
  return cache.dimensions;
};

const refreshCore=():void=>{
  const dimensions=refreshDimensionsAndPlayers();
  cache.dragons=query(dimensions,{type:"minecraft:ender_dragon"});
  cache.commandedWithers=query(dimensions,{type:"decayed:commanded_wither"});
  cache.stormHeads=query(dimensions,{type:"decayed:storm_head"});
  cache.s_r2=query(dimensions,{tags:["s_r2"]});
  cache.s_l2=query(dimensions,{tags:["s_l2"]});
  cache.directionHelpers=query(dimensions,{tags:["direction"]});
  cache.vortexSources=[...cache.dragons.filter(isActiveMainStorm),...cache.commandedWithers.filter(isActiveCommandedStorm)];
  const seen=new Set<string>();
  cache.beamSources=[];
  for(const source of [...cache.stormHeads,...cache.dragons,...cache.commandedWithers]){
    if(seen.has(source.id)||!isBeamSource(source))continue;
    seen.add(source.id);cache.beamSources.push(source);
  }
};

const refreshClusters=():void=>{
  const dimensions=refreshDimensionsAndPlayers();
  const clusters=query(dimensions,{type:CLUSTER_ENTITY_TYPE});
  const clusterLike:Entity[]=[...clusters];
  for(const type of CLUSTER_LIKE_TYPES)clusterLike.push(...query(dimensions,{type}));
  cache.clusterEntities=clusters;
  cache.shakingClusters=clusters;
  cache.clusterLikeEntities=clusterLike;
};

let started=false,nextCoreTick=0,nextClusterTick=0;
const tickCache=():void=>{
  const tick=system.currentTick;
  if(tick>=nextCoreTick){nextCoreTick=tick+20;refreshCore()}
  if(tick>=nextClusterTick){const interval=getClusterPullConfig().cacheInterval;nextClusterTick=tick+interval;refreshClusters()}
};

export const startCacheSystem=():void=>{
  if(started)return;started=true;
  tickCache();
  system.runInterval(tickCache,1);
};

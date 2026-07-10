import { system } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache_bridge";
import { getBeamDir, getBeamLoc, norm } from "./beam_loc";
import { isBeamSource, valid } from "./beam_filters";
import { captureTractorBeamLock } from "./tractor_beam_lock";

export type GroundClusterPattern="point"|"cross"|"ring"|"disk"|"scatter";
export type GroundClusterBlockMode="sampled"|"fixed";

/**
 * Ground-cluster beam effect.
 *
 * The source raycasts the block it is looking at, builds a configurable pattern
 * around that hit, and spawns Decayed cluster display entities from those blocks.
 * Importing this module enables the interval; remove the import to disable it.
 */
export const GROUND_CLUSTER_CFG={
  enabled:true,
  requireSourceTag:true,
  sourceTag:"decayed:beam_ground_clusters",
  interval:2,
  cooldownMin:32,
  cooldownMax:52,
  maxDistance:256,
  pattern:"disk" as GroundClusterPattern,
  radius:2,
  maxClusters:7,
  surfaceScan:6,
  clusterEntityType:"decayed:cluster",
  blockMode:"sampled" as GroundClusterBlockMode,
  fixedBlockType:"minecraft:stone",
  spawnHeight:2,
  settleDelayTicks:2,
  removeSourceBlocks:false,
  bindToTractorLock:true,
  tags:["beam_ground_cluster","beam","sm","non_absorb","cluster_child"] as string[]
};

const nextSpawnTick=new Map<string,number>();
const ignoredBlocks=new Set(["minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire","minecraft:bedrock","minecraft:barrier"]);
const key=(x:number,z:number):string=>`${x}|${z}`;
const randomInt=(min:number,max:number):number=>min+Math.floor(Math.random()*(max-min+1));

const getHeadPoint=(entity:Entity):Vector3=>{
  try{
    const fn=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;
    if(typeof fn==="function")return fn.call(entity);
  }catch{}
  return getBeamLoc(entity);
};

const sourceEnabled=(source:Entity):boolean=>{
  if(!GROUND_CLUSTER_CFG.enabled||!isBeamSource(source))return false;
  if(!GROUND_CLUSTER_CFG.requireSourceTag)return true;
  try{return source.hasTag(GROUND_CLUSTER_CFG.sourceTag)}catch{return false}
};

const collectSources=():Entity[]=>{
  const out:Entity[]=[],seen=new Set<string>();
  const add=(source:Entity|undefined|null):void=>{
    if(!source||seen.has(source.id)||!sourceEnabled(source))return;
    seen.add(source.id);out.push(source);
  };
  for(const source of cache.stormHeads??[])add(source);
  for(const source of cache.dragons??[])add(source);
  for(const source of cache.commandedWithers??[])add(source);
  return out;
};

const shuffled=<T>(values:T[]):T[]=>{
  for(let i=values.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[values[i],values[j]]=[values[j],values[i]]}
  return values;
};

const patternOffsets=():{x:number;z:number}[]=>{
  const radius=Math.max(0,Math.floor(GROUND_CLUSTER_CFG.radius));
  const offsets:{x:number;z:number}[]=[],seen=new Set<string>();
  const add=(x:number,z:number):void=>{const id=key(x,z);if(!seen.has(id)){seen.add(id);offsets.push({x,z})}};

  if(GROUND_CLUSTER_CFG.pattern==="point")add(0,0);
  else if(GROUND_CLUSTER_CFG.pattern==="cross"){
    add(0,0);for(let i=1;i<=radius;i++){add(i,0);add(-i,0);add(0,i);add(0,-i)}
  }else if(GROUND_CLUSTER_CFG.pattern==="ring"){
    const points=Math.max(8,radius*10);
    for(let i=0;i<points;i++){const angle=Math.PI*2*i/points;add(Math.round(Math.cos(angle)*radius),Math.round(Math.sin(angle)*radius))}
  }else if(GROUND_CLUSTER_CFG.pattern==="scatter"){
    add(0,0);
    while(offsets.length<GROUND_CLUSTER_CFG.maxClusters){
      const angle=Math.random()*Math.PI*2,distance=Math.sqrt(Math.random())*radius;
      add(Math.round(Math.cos(angle)*distance),Math.round(Math.sin(angle)*distance));
      if(radius===0)break;
    }
  }else{
    for(let x=-radius;x<=radius;x++)for(let z=-radius;z<=radius;z++)if(x*x+z*z<=radius*radius)add(x,z);
    shuffled(offsets);
    const center=offsets.findIndex(offset=>offset.x===0&&offset.z===0);
    if(center>0)[offsets[0],offsets[center]]=[offsets[center],offsets[0]];
  }

  return offsets.slice(0,Math.max(1,GROUND_CLUSTER_CFG.maxClusters));
};

const solid=(block:Block|undefined):block is Block=>!!block&&!block.isAir&&!block.isLiquid&&!ignoredBlocks.has(block.typeId);

const findSurface=(dimension:Dimension,x:number,z:number,startY:number):Block|undefined=>{
  for(let y=startY+GROUND_CLUSTER_CFG.surfaceScan;y>=startY-GROUND_CLUSTER_CFG.surfaceScan;y--){
    try{const block=dimension.getBlock({x,y,z});if(solid(block))return block}catch{}
  }
  return undefined;
};

const setClusterBlock=(cluster:Entity,typeId:string):void=>{
  try{cluster.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${typeId}`)}catch{}
};

const spawnOne=(source:Entity,block:Block,origin:Vector3,dir:Vector3):Entity|undefined=>{
  const typeId=GROUND_CLUSTER_CFG.blockMode==="fixed"?GROUND_CLUSTER_CFG.fixedBlockType:block.typeId;
  const spawnLoc={x:block.location.x,y:block.location.y+GROUND_CLUSTER_CFG.spawnHeight,z:block.location.z};
  let cluster:Entity;
  try{cluster=source.dimension.spawnEntity(GROUND_CLUSTER_CFG.clusterEntityType,spawnLoc)}catch{return undefined}

  for(const tag of GROUND_CLUSTER_CFG.tags)try{if(!cluster.hasTag(tag))cluster.addTag(tag)}catch{}
  try{cluster.setDynamicProperty("headId",source.id)}catch{}
  try{cluster.setDynamicProperty("headAbsorbId",source.id)}catch{}
  try{cluster.setDynamicProperty("targetBlockX",block.location.x);cluster.setDynamicProperty("targetBlockY",block.location.y);cluster.setDynamicProperty("targetBlockZ",block.location.z)}catch{}

  system.runTimeout(()=>{
    if(!valid(cluster)||!valid(source))return;
    // Reposition after Decayed's generic cluster-spawn handler/spread logic has run.
    try{cluster.teleport(spawnLoc,{keepVelocity:false})}catch{}
    setClusterBlock(cluster,typeId);
    if(GROUND_CLUSTER_CFG.removeSourceBlocks)try{block.setType("minecraft:air")}catch{}
    if(GROUND_CLUSTER_CFG.bindToTractorLock){
      const endPoint=getBeamLoc(source);
      captureTractorBeamLock(cluster,source,origin,dir,endPoint);
    }
  },GROUND_CLUSTER_CFG.settleDelayTicks);
  return cluster;
};

/** Spawns one configured pattern for a specific valid beam source. */
export const summonGroundClusters=(source:Entity):number=>{
  if(!sourceEnabled(source))return 0;
  let origin:Vector3,dir:Vector3,hit:ReturnType<Dimension["getBlockFromRay"]>;
  try{
    origin=getHeadPoint(source);dir=norm(getBeamDir(source));
    hit=source.dimension.getBlockFromRay(origin,dir,{maxDistance:GROUND_CLUSTER_CFG.maxDistance,includeLiquidBlocks:false,includePassableBlocks:false});
  }catch{return 0}
  if(!hit?.block)return 0;

  const base=hit.block.location;
  let spawned=0;
  for(const offset of patternOffsets()){
    const surface=findSurface(source.dimension,base.x+offset.x,base.z+offset.z,base.y);
    if(!surface)continue;
    if(spawnOne(source,surface,origin,dir))spawned++;
  }
  return spawned;
};

const run=():void=>{
  const sources=collectSources(),activeIds=new Set(sources.map(source=>source.id));
  for(const source of sources){
    const next=nextSpawnTick.get(source.id)??0;
    if(system.currentTick<next)continue;
    const spawned=summonGroundClusters(source);
    if(!spawned)continue;
    nextSpawnTick.set(source.id,system.currentTick+randomInt(GROUND_CLUSTER_CFG.cooldownMin,GROUND_CLUSTER_CFG.cooldownMax));
  }
  for(const id of [...nextSpawnTick.keys()])if(!activeIds.has(id))nextSpawnTick.delete(id);
};

system.runTimeout(()=>system.runInterval(run,GROUND_CLUSTER_CFG.interval),20);

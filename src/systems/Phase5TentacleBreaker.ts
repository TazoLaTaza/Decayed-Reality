import {system} from "@minecraft/server";
import type {Dimension,Entity,Vector3} from "@minecraft/server";
import {cache} from "../clusters/cache";
import {PHASE5_IDLE_FRAMES,PHASE5_IDLE_FRAME_COUNT} from "./Phase5TentaclePoseData";
import type {TentacleFrame,TentaclePoint} from "./Phase5TentaclePoseData";

/**
 * Phase 5 animated-tentacle terrain interaction capability test.
 *
 * The Script API cannot read live Resource Pack bone matrices. Instead this module
 * replays pre-sampled joint positions generated from the exact Phase 5 idle animation,
 * transforms them with the Wither Storm entity, then voxelizes the swept path between
 * the previous and current pose. Destruction therefore follows the moving tentacles,
 * not a static radius around the storm.
 *
 * Put this file beside systems/cache.ts|js and Phase5TentaclePoseData.ts, then import it
 * once from your main entry point.
 */

type ChainPair={right:Vector3[];left:Vector3[]};
type StormState={animationStartTick:number;previous?:ChainPair};

export const PHASE5_TENTACLE_BREAK_CFG={
  enabled:true,
  tickInterval:1,

  // Centerline collision thickness. Increase only after visual calibration.
  collisionRadiusBlocks:1.0,

  // Sampling density along each tentacle segment and between consecutive poses.
  spatialStepBlocks:0.5,
  temporalStepBlocks:0.5,

  // Hard safety budgets. "checks" limits getBlock calls; "destroyed" limits actual edits.
  maxVoxelChecksPerStormPerTick:1200,
  maxBlocksDestroyedPerStormPerTick:192,

  // Decayed Reality: WitherStormTick_evolution maps skin 1 + variant 7 to decayed:phase5.
  decayedSkinId:1,
  decayedPhase5Variant:7,

  // CWSMBP reference mapping: mark_variant 2 is Phase 5.
  cwsPhase5MarkVariant:2,

  // Optional manual test override.
  forceTag:"decayed:phase5_tentacle_break_test",

  // Geometry convention: Bedrock model +X is visual right; model -Z is visual forward.
  // Keep true if the whole rendered storm follows entity pitch; set false if only yaw
  // should affect the model in your controller.
  useEntityPitch:true
} as const;

const NEVER_BREAK=new Set<string>([
  "minecraft:air","minecraft:cave_air","minecraft:void_air",
  "minecraft:bedrock","minecraft:barrier","minecraft:structure_void",
  "minecraft:structure_block","minecraft:jigsaw","minecraft:end_portal",
  "minecraft:end_portal_frame","minecraft:nether_portal",
  "decayed:command_block"
]);

const states=new Map<string,StormState>();

const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
const num=(value:unknown,fallback=0):number=>typeof value==="number"&&Number.isFinite(value)?value:fallback;
const lerp=(a:number,b:number,t:number):number=>a+(b-a)*t;
const lerpV=(a:Vector3,b:Vector3,t:number):Vector3=>({x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t),z:lerp(a.z,b.z,t)});
const distance=(a:Vector3,b:Vector3):number=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const norm=(v:Vector3):Vector3=>{
  const m=Math.hypot(v.x,v.y,v.z);
  return !m||!Number.isFinite(m)?{x:0,y:0,z:1}:{x:v.x/m,y:v.y/m,z:v.z/m};
};

const hasFamily=(entity:Entity,family:string):boolean=>{try{return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch{return false}};
const componentValue=(entity:Entity,id:"minecraft:skin_id"|"minecraft:variant"|"minecraft:mark_variant"):number=>{
  try{return num(entity.getComponent(id)?.value,0)}catch{return 0}
};

/** Supports the current Decayed Reality phase map and the CWSMBP Phase 5 reference map. */
export const isPhase5IdleStorm=(storm:Entity):boolean=>{
  if(!valid(storm)||storm.typeId!=="minecraft:ender_dragon")return false;
  try{if(storm.hasTag(PHASE5_TENTACLE_BREAK_CFG.forceTag))return true}catch{}

  const skin=componentValue(storm,"minecraft:skin_id");
  const variant=componentValue(storm,"minecraft:variant");
  if(hasFamily(storm,"main_wither_storm")&&skin===PHASE5_TENTACLE_BREAK_CFG.decayedSkinId&&variant===PHASE5_TENTACLE_BREAK_CFG.decayedPhase5Variant)return true;

  const mark=componentValue(storm,"minecraft:mark_variant");
  let cwsStorm=false;
  try{cwsStorm=storm.getProperty("witherstormmod:dragon_or_storm")==="storm"}catch{}
  if((cwsStorm||hasFamily(storm,"wither_storm"))&&mark===PHASE5_TENTACLE_BREAK_CFG.cwsPhase5MarkVariant)return true;

  return false;
};

/**
 * Call this exactly when your Phase 5 idle state starts if you want frame-perfect
 * synchronization. If you do not call it, the first observed Phase 5 tick becomes t=0.
 */
export const notifyPhase5IdleStarted=(storm:Entity,animationTickOffset=0):void=>{
  if(!valid(storm))return;
  states.set(storm.id,{animationStartTick:system.currentTick-Math.floor(animationTickOffset)});
};

const axesFor=(storm:Entity):{forward:Vector3;right:Vector3;up:Vector3}=>{
  let forward:Vector3;
  try{forward=norm(storm.getViewDirection())}catch{
    const yaw=(storm.getRotation().y*Math.PI)/180;
    forward={x:-Math.sin(yaw),y:0,z:Math.cos(yaw)};
  }

  if(!PHASE5_TENTACLE_BREAK_CFG.useEntityPitch)forward=norm({x:forward.x,y:0,z:forward.z});

  const pitch=-Math.asin(Math.max(-1,Math.min(1,forward.y)));
  const yaw=Math.atan2(forward.x,forward.z);
  let right=norm({x:Math.sin(yaw-Math.PI/2),y:0,z:Math.cos(yaw-Math.PI/2)});
  if(Math.hypot(right.x,right.y,right.z)<1e-6)right={x:-1,y:0,z:0};
  const up=norm({x:-Math.sin(pitch)*Math.sin(yaw),y:Math.cos(pitch),z:-Math.sin(pitch)*Math.cos(yaw)});
  return{forward,right,up};
};

/**
 * Pose data is stored in model coordinates:
 *   +X = visual right
 *   +Y = up
 *   -Z = visual forward
 */
const localToWorld=(storm:Entity,p:TentaclePoint,axes=axesFor(storm)):Vector3=>{
  const origin=storm.location;
  const right=p[0],up=p[1],forward=-p[2];
  return{
    x:origin.x+axes.right.x*right+axes.up.x*up+axes.forward.x*forward,
    y:origin.y+axes.right.y*right+axes.up.y*up+axes.forward.y*forward,
    z:origin.z+axes.right.z*right+axes.up.z*up+axes.forward.z*forward
  };
};

const frameToWorld=(storm:Entity,frame:TentacleFrame):ChainPair=>{
  const axes=axesFor(storm);
  return{
    right:frame.right.map(point=>localToWorld(storm,point,axes)),
    left:frame.left.map(point=>localToWorld(storm,point,axes))
  };
};

type Budget={checks:number;destroyed:number};
const key=(x:number,y:number,z:number):string=>`${x}|${y}|${z}`;

const sphereOffsets=(()=>{
  const r=PHASE5_TENTACLE_BREAK_CFG.collisionRadiusBlocks;
  const n=Math.ceil(r),out:{x:number;y:number;z:number}[]=[];
  for(let x=-n;x<=n;x++)for(let y=-n;y<=n;y++)for(let z=-n;z<=n;z++){
    if(x*x+y*y+z*z<=r*r+0.001)out.push({x,y,z});
  }
  return out;
})();

const destroyAt=(dimension:Dimension,point:Vector3,visited:Set<string>,budget:Budget):void=>{
  if(budget.checks<=0||budget.destroyed<=0)return;

  const bx=Math.floor(point.x),by=Math.floor(point.y),bz=Math.floor(point.z);
  for(const off of sphereOffsets){
    if(budget.checks<=0||budget.destroyed<=0)return;
    const x=bx+off.x,y=by+off.y,z=bz+off.z,id=key(x,y,z);
    if(visited.has(id))continue;
    visited.add(id);
    budget.checks--;

    try{
      if(typeof (dimension as Dimension&{isChunkLoaded?:(location:Vector3)=>boolean}).isChunkLoaded==="function"&&
         !(dimension as Dimension&{isChunkLoaded:(location:Vector3)=>boolean}).isChunkLoaded({x,y,z}))continue;
    }catch{}

    let block;
    try{block=dimension.getBlock({x,y,z})}catch{continue}
    if(!block||block.isAir||block.isLiquid||NEVER_BREAK.has(block.typeId))continue;

    try{
      block.setType("minecraft:air");
      budget.destroyed--;
    }catch{}
  }
};

const rasterizeLine=(dimension:Dimension,a:Vector3,b:Vector3,visited:Set<string>,budget:Budget):void=>{
  const d=distance(a,b);
  const steps=Math.max(1,Math.ceil(d/PHASE5_TENTACLE_BREAK_CFG.spatialStepBlocks));
  for(let i=0;i<=steps;i++){
    if(budget.checks<=0||budget.destroyed<=0)return;
    destroyAt(dimension,lerpV(a,b,i/steps),visited,budget);
  }
};

/** Sweeps an animated line segment from last tick's pose to this tick's pose. */
const sweepSegment=(dimension:Dimension,previousA:Vector3,previousB:Vector3,currentA:Vector3,currentB:Vector3,visited:Set<string>,budget:Budget):void=>{
  const motion=Math.max(distance(previousA,currentA),distance(previousB,currentB));
  const timeSteps=Math.max(1,Math.ceil(motion/PHASE5_TENTACLE_BREAK_CFG.temporalStepBlocks));

  for(let step=1;step<=timeSteps;step++){
    if(budget.checks<=0||budget.destroyed<=0)return;
    const t=step/timeSteps;
    rasterizeLine(dimension,lerpV(previousA,currentA,t),lerpV(previousB,currentB,t),visited,budget);
  }
};

const breakChain=(dimension:Dimension,previous:Vector3[],current:Vector3[],visited:Set<string>,budget:Budget):void=>{
  const count=Math.min(previous.length,current.length);
  for(let i=0;i<count-1;i++){
    if(budget.checks<=0||budget.destroyed<=0)return;
    sweepSegment(dimension,previous[i],previous[i+1],current[i],current[i+1],visited,budget);
  }
};

const breakPose=(storm:Entity,previous:ChainPair|undefined,current:ChainPair):void=>{
  const budget:Budget={
    checks:PHASE5_TENTACLE_BREAK_CFG.maxVoxelChecksPerStormPerTick,
    destroyed:PHASE5_TENTACLE_BREAK_CFG.maxBlocksDestroyedPerStormPerTick
  };
  const visited=new Set<string>();
  const old=previous??current;
  breakChain(storm.dimension,old.right,current.right,visited,budget);
  breakChain(storm.dimension,old.left,current.left,visited,budget);
};

export const tickPhase5TentacleBreaker=(storms:readonly Entity[]=cache.dragons??[]):void=>{
  if(!PHASE5_TENTACLE_BREAK_CFG.enabled)return;
  const active=new Set<string>();

  for(const storm of storms){
    if(!isPhase5IdleStorm(storm))continue;
    active.add(storm.id);

    let state=states.get(storm.id);
    if(!state){
      state={animationStartTick:system.currentTick};
      states.set(storm.id,state);
    }

    const elapsed=((system.currentTick-state.animationStartTick)%PHASE5_IDLE_FRAME_COUNT+PHASE5_IDLE_FRAME_COUNT)%PHASE5_IDLE_FRAME_COUNT;
    const current=frameToWorld(storm,PHASE5_IDLE_FRAMES[elapsed]);
    breakPose(storm,state.previous,current);
    state.previous=current;
  }

  for(const id of [...states.keys()])if(!active.has(id))states.delete(id);
};

system.runInterval(()=>tickPhase5TentacleBreaker(),PHASE5_TENTACLE_BREAK_CFG.tickInterval);

import { system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { STORM_MOTION_OWNER, claimStormMotionOwner, isSeveredStormBody } from "./stormMotionOwnership.js";

/**
 * Free-roaming behaviour for the two severed Wither Storm bodies.
 *
 * The previous implementation depended on s_l2/s_r2/direction helper entities and only
 * oscillated a few blocks around those helpers. This version follows the actual central
 * Storm body and lets each severed piece independently investigate an orbital volume.
 */
const TICK_INTERVAL=1;
const MAX_RADIUS=230;
const SOFT_RADIUS=205;
const MIN_ROAM_RADIUS=58;
const MAX_ROAM_RADIUS=190;
const MAX_HEIGHT_OFFSET=64;
const MIN_HEIGHT_OFFSET=-34;
const TARGET_MIN_TICKS=70;
const TARGET_MAX_TICKS=190;
const NORMAL_SPEED_MIN=0.22;
const NORMAL_SPEED_MAX=0.45;
const RETURN_SPEED=0.35;
const TARGET_REACHED=13;
const CENTER_FOLLOW_BIAS=0.35;
const TAU=Math.PI*2;

interface SeveredState{
  seed:number;
  angle:number;
  radius:number;
  height:number;
  orbitDirection:1|-1;
  speed:number;
  nextTargetTick:number;
  wobbleA:number;
  wobbleB:number;
  lastCenter?:Vector3;
}

const states=new WeakMap<Entity,SeveredState>();
const clamp=(value:number,min:number,max:number):number=>value<min?min:value>max?max:value;
const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
const distSq=(a:Vector3,b:Vector3):number=>{const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;return x*x+y*y+z*z};
const distance=(a:Vector3,b:Vector3):number=>Math.sqrt(distSq(a,b));

const componentNumber=(entity:Entity,id:"minecraft:skin_id"|"minecraft:variant"):number=>{
  try{return Number(entity.getComponent(id)?.value??0)}catch{return 0}
};

const propertyString=(entity:Entity,id:string):string=>{
  try{const value=entity.getProperty(id as never);return typeof value==="string"?value:""}catch{return""}
};

const hasFamily=(entity:Entity,family:string):boolean=>{
  try{return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family)}catch{return false}
};

const health=(entity:Entity):number=>{
  try{return entity.getComponent("minecraft:health")?.currentValue??1}catch{return 1}
};

const hash=(text:string):number=>{
  let h=2166136261;
  for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619)}
  return h>>>0;
};

const random=(state:SeveredState):number=>{
  state.seed=(Math.imul(state.seed,1664525)+1013904223)>>>0;
  return state.seed/0x100000000;
};

const makeState=(entity:Entity):SeveredState=>{
  const seed=hash(entity.id||"severed")||1;
  const first=seed/0xffffffff;
  return{
    seed,
    angle:first*TAU,
    radius:95+first*70,
    height:-8+first*36,
    orbitDirection:(seed&1)?1:-1,
    speed:0.9,
    nextTargetTick:0,
    wobbleA:first*TAU,
    wobbleB:((seed>>>8)&0xffff)/0xffff*TAU
  };
};

const stateFor=(entity:Entity):SeveredState=>{
  let state=states.get(entity);
  if(!state){state=makeState(entity);states.set(entity,state)}
  return state;
};

/** Active severeds are variants 14/15 after their phase has actually entered the severed cycle. */
const activeSevered=(entity:Entity):boolean=>{
  if(!isSeveredStormBody(entity)||componentNumber(entity,"minecraft:skin_id")===10)return false;
  const cycle=propertyString(entity,"decayed:storm_cycles");
  if(cycle==="severed")return true;
  // Fallback for older worlds/entities whose cycle property did not sync but whose phase did.
  const phase=propertyString(entity,"decayed:storm_phases");
  const skin=componentNumber(entity,"minecraft:skin_id"),variant=componentNumber(entity,"minecraft:variant");
  return skin===3&&(variant===14||variant===15)&&(phase==="severed_left"||phase==="severed_right");
};

/** The anchor can be the active body or the phase-13 dead center; only detached pieces/heads are rejected. */
const anchorCandidate=(entity:Entity):boolean=>{
  if(!valid(entity)||entity.typeId!=="minecraft:ender_dragon"||isSeveredStormBody(entity))return false;
  const data=cache.stormDragonDataById?.get(entity.id);
  if(data?.isHead||componentNumber(entity,"minecraft:skin_id")===10)return false;
  if(data&&!data.isMainStorm&&!hasFamily(entity,"main_wither_storm"))return false;
  if(!data&&!hasFamily(entity,"main_wither_storm"))return false;
  return health(entity)>0;
};

const nearestAnchor=(severed:Entity,anchors:Entity[]):Entity|undefined=>{
  let best:Entity|undefined,bestD2=Infinity;
  let location:Vector3,dimensionId:string;
  try{location=severed.location;dimensionId=severed.dimension.id}catch{return undefined}
  for(const anchor of anchors){
    if(!anchorCandidate(anchor))continue;
    try{
      if(anchor.dimension.id!==dimensionId)continue;
      const d2=distSq(location,anchor.location);
      if(d2<bestD2){bestD2=d2;best=anchor}
    }catch{}
  }
  return best;
};

/** Pick another point in the orbital volume instead of following a rigid circle. */
const chooseTarget=(state:SeveredState,tick:number):void=>{
  const turn=(0.42+random(state)*1.05)*state.orbitDirection;
  state.angle+=turn;
  state.radius=MIN_ROAM_RADIUS+random(state)*(MAX_ROAM_RADIUS-MIN_ROAM_RADIUS);
  state.height=MIN_HEIGHT_OFFSET+random(state)*(MAX_HEIGHT_OFFSET-MIN_HEIGHT_OFFSET);
  state.speed=NORMAL_SPEED_MIN+random(state)*(NORMAL_SPEED_MAX-NORMAL_SPEED_MIN);
  state.nextTargetTick=tick+Math.round(TARGET_MIN_TICKS+random(state)*(TARGET_MAX_TICKS-TARGET_MIN_TICKS));
  if(random(state)<0.12)state.orbitDirection=state.orbitDirection===1?-1:1;
};

const targetPosition=(center:Vector3,state:SeveredState,tick:number):Vector3=>{
  const wobbleX=Math.sin(tick*0.021+state.wobbleA)*9+Math.sin(tick*0.008+state.wobbleB)*6;
  const wobbleZ=Math.cos(tick*0.018+state.wobbleB)*9+Math.cos(tick*0.006+state.wobbleA)*5;
  const wobbleY=Math.sin(tick*0.014+state.wobbleA)*8;
  return{
    x:center.x+Math.cos(state.angle)*state.radius+wobbleX,
    y:center.y+state.height+wobbleY,
    z:center.z+Math.sin(state.angle)*state.radius+wobbleZ
  };
};

const stepToward=(from:Vector3,to:Vector3,maxStep:number):Vector3=>{
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z;
  const d=Math.hypot(dx,dy,dz);
  if(d<=maxStep||d<0.0001)return{x:to.x,y:to.y,z:to.z};
  const scale=maxStep/d;
  return{x:from.x+dx*scale,y:from.y+dy*scale,z:from.z+dz*scale};
};

/** Hard safety clamp: even a fast-moving anchor cannot leave a severed body beyond 230 blocks. */
const clampToRadius=(position:Vector3,center:Vector3):Vector3=>{
  const dx=position.x-center.x,dy=position.y-center.y,dz=position.z-center.z;
  const d=Math.hypot(dx,dy,dz);
  if(d<=MAX_RADIUS||d<0.0001)return position;
  const scale=(MAX_RADIUS-1)/d;
  return{x:center.x+dx*scale,y:center.y+dy*scale,z:center.z+dz*scale};
};

const moveSevered=(entity:Entity,anchor:Entity,tick:number):void=>{
  let location:Vector3,center:Vector3;
  try{location=entity.location;center=anchor.location}catch{return}
  const state=stateFor(entity),centerDistance=distance(location,center);

  if(tick>=state.nextTargetTick)chooseTarget(state,tick);
  let target=targetPosition(center,state,tick);

  // When it strays near the leash, stop investigating and return toward a comfortable orbit.
  let speed=state.speed;
  if(centerDistance>SOFT_RADIUS){
    const safeRadius=145;
    target={
      x:center.x+Math.cos(state.angle)*safeRadius,
      y:center.y+clamp(state.height,-20,38),
      z:center.z+Math.sin(state.angle)*safeRadius
    };
    speed=RETURN_SPEED;
    state.nextTargetTick=Math.min(state.nextTargetTick,tick+35);
  }else if(distance(location,target)<TARGET_REACHED){
    chooseTarget(state,tick);
    target=targetPosition(center,state,tick);
  }

  // Compensate for the parent Storm moving between ticks so the severed pieces feel attached to its flock.
  if(state.lastCenter){
    target.x+=(center.x-state.lastCenter.x)*CENTER_FOLLOW_BIAS;
    target.y+=(center.y-state.lastCenter.y)*CENTER_FOLLOW_BIAS;
    target.z+=(center.z-state.lastCenter.z)*CENTER_FOLLOW_BIAS;
  }
  state.lastCenter={x:center.x,y:center.y,z:center.z};

  if(!claimStormMotionOwner(entity,STORM_MOTION_OWNER.SIDE,tick))return;
  const next=clampToRadius(stepToward(location,target,speed),center);

  // Face slightly ahead of the movement vector; this gives the bodies visible yaw/pitch while roaming.
  const face={
    x:next.x+(target.x-next.x)*0.75,
    y:next.y+(target.y-next.y)*0.35,
    z:next.z+(target.z-next.z)*0.75
  };
  try{entity.teleport(next,{facingLocation:face,keepVelocity:false,checkForBlocks:false})}catch{}
};

system.runInterval(()=>{
  const tick=system.currentTick;
  if(tick%TICK_INTERVAL!==0)return;

  const dragons=cache.dragons??[];
  if(!dragons.length)return;
  const anchors=dragons.filter(anchorCandidate);
  if(!anchors.length)return;

  for(const severed of dragons){
    if(!valid(severed)||!activeSevered(severed))continue;
    const anchor=nearestAnchor(severed,anchors);
    if(!anchor)continue;
    moveSevered(severed,anchor,tick);
  }
},1);

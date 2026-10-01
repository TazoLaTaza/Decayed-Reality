import { EntityDamageCause, GameMode, Player, system, world } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { clamp, clampTentaclePose, PROCEDURAL_TENTACLE_TEST, punchTentaclePose, reachTentaclePose, smoothTentaclePose, tentacleGrip, TENTACLE_REST, TENTACLE_TIMING, tentacleArticulation, tentacleDistance, tentacleLocalToWorld, tentacleTip } from "./proceduralTentacleMath.js";
import type { TentaclePose } from "./proceduralTentacleMath.js";

import { createTentacleTerrain, resolveTentacleTerrain, searchingTentaclePose, tentacleContactClear, beginTentacleTerrain, probeTentacle, routeTentacle, TENTACLE_TERRAIN } from "./proceduralTentacleTerrain.js";
import type { TentacleTerrainState } from "./proceduralTentacleTerrain.js";

export const TENTACLE_TEST={RETURN_TO_REST:false,PUNCH_YAW_IMPULSE:15,PUNCH_PITCH_IMPULSE:15,CURL_STEP:0.1,EXTENSION_STEP:0.1,WRITE_EPSILON:0.001,MAX_ENTITIES:8,DEBUG_INTERVAL:5,REST_INTERVAL:10,REST_FACTOR:0.1};
export const TENTACLE_GRAB={ENABLED:true,DEBUG:true,DEBUG_DETAILS:false,TARGET_RANGE:14,TARGET_CREATIVE_PLAYERS:true,DAMAGE_CREATIVE_PLAYERS:false,TARGET_HEIGHT:0.9,SCAN_INTERVAL:10,SOLVE_INTERVAL:6,UPDATE_INTERVAL:2,GRAB_RADIUS:1.5,GRAB_DURATION_TICKS:TENTACLE_TIMING.CLOSE,HOLD_DURATION_TICKS:80,RELEASE_DURATION_TICKS:20,GRAB_COOLDOWN_TICKS:60,GRAB_DAMAGE:2,GRAB_DAMAGE_INTERVAL:20,BREAK_DISTANCE:8,MANUAL_OVERRIDE_TICKS:40,ANGLE_STEP:4,BODY_YAW_STEP:8,CONTROL_STEP:0.04,HOLD_RISE:3,HOLD_PULL:0.1,GRAB_TIP_OFFSET:{x:0,y:0,z:0}};
export const TENTACLE_ATTACK={GRAB_WEIGHT:0.35,SLAM_WEIGHT:0.65,SLAM_DAMAGE:6,SLAM_RADIUS:2.5,KNOCKBACK:1.2,LIFT:0.35,ATTACH_STEP:0.25,ATTACH_PROGRESS:0.65,ARRIVAL_ERROR:0.35};
export const chooseTentacleAttack=(random=Math.random())=>random*(Math.max(0,TENTACLE_ATTACK.GRAB_WEIGHT)+Math.max(0,TENTACLE_ATTACK.SLAM_WEIGHT))<Math.max(0,TENTACLE_ATTACK.GRAB_WEIGHT)?"grab":"slam";
export type TentacleState="idle"|"tracking"|"reaching"|"grabbing"|"holding"|"releasing"|"cooldown"|"slam_windup"|"slam_strike"|"slam_follow"|"slam_recover";
type GrabState={slamTrajectory:Vector3[];attack?:"grab"|"slam";progress:number;attached:boolean;slamPoint?:Vector3;slamFrom?:TentaclePose;slamPose?:TentaclePose;lastTip?:Vector3;impact?:Vector3;impactDone:boolean;terrain:TentacleTerrainState;entityId:string;scale:number;idle:number;shakePending:boolean;state:TentacleState;enteredAt:number;targetId?:string;victimId?:string;nextScan:number;nextSolve:number;nextDamage:number;overrideUntil:number;motion:TentaclePose;sampled:TentaclePose;motionTick:number;desired:TentaclePose;grabPose?:TentaclePose;holdPose?:TentaclePose;holdPoint?:Vector3;anchor?:Vector3;lastMoveTick:number;tipError:number;anchorError:number};
const controls=["yaw","pitch","curl","extension"] as const;
const tracked=new Map<string,Entity>(),written=new Map<string,TentaclePose>(),writtenAt=new Map<string,number>(),restAt=new Map<string,number>();
const states=new Map<string,GrabState>(),victimOwners=new Map<string,string>();
let cursor=0;
export const readTentaclePose=(entity:Entity):TentaclePose=>{
 const pending=written.get(entity.id);if(pending&&writtenAt.get(entity.id)===system.currentTick)return{...pending};
 const read=(key:keyof TentaclePose)=>{const value=entity.getProperty(`decayed:tentacle_${key}`);return typeof value==="number"&&Number.isFinite(value)?value:TENTACLE_REST[key];};
 return clampTentaclePose({yaw:read("yaw"),pitch:read("pitch"),curl:read("curl"),extension:read("extension")});
};
export const writeTentaclePose=(entity:Entity,input:TentaclePose):number=>{
 const pose=clampTentaclePose(input),current=readTentaclePose(entity),previous=written.get(entity.id)??{...current};let count=0;
 for(const key of controls){
  if(Math.abs(current[key]-previous[key])>TENTACLE_TEST.WRITE_EPSILON)previous[key]=current[key];
  if(Math.abs(pose[key]-previous[key])>TENTACLE_TEST.WRITE_EPSILON){entity.setProperty(`decayed:tentacle_${key}`,pose[key]);previous[key]=pose[key];count++;}
 }
 written.set(entity.id,{...previous});if(count)writtenAt.set(entity.id,system.currentTick);return count;
};
const stateFor=(entity:Entity):GrabState=>{
 let state=states.get(entity.id);if(!state){const pose=readTentaclePose(entity);state={slamTrajectory:[],progress:0,attached:false,impactDone:false,terrain:createTentacleTerrain(entity.id),entityId:entity.id,scale:scaleOf(entity),idle:entity.getProperty("decayed:tentacle_idle")===0?0:1,shakePending:false,state:"idle",enteredAt:system.currentTick,nextScan:0,nextSolve:0,nextDamage:0,overrideUntil:0,motion:{...pose},sampled:{...pose},motionTick:system.currentTick,desired:{...pose},lastMoveTick:-1,tipError:0,anchorError:0};states.set(entity.id,state);}return state;
};
const setIdle=(state:GrabState,amount:number)=>{
 if(state.idle===amount)return;
 const entity=tracked.get(state.entityId);if(entity?.isValid)entity.setProperty("decayed:tentacle_idle",amount);state.idle=amount;
};
const transition=(state:GrabState,next:TentacleState)=>{state.state=next;state.enteredAt=system.currentTick;state.terrain.avoidPose=undefined;state.terrain.avoidUntil=0;state.terrain.safe=undefined;state.terrain.waypoints=[];state.terrain.routeTarget=undefined;state.progress=0;};
const entityById=(id?:string):Entity|undefined=>{
 if(!id)return;try{return world.getEntity(id)}catch(error){reportCaughtError("systems/proceduralTentacle","resolve runtime entity",error,{cooldownTicks:40});}
};
const alive=(entity?:Entity):entity is Entity=>!!entity?.isValid&&(entity.getComponent("minecraft:health")?.currentValue??0)>0;
const validVictim=(entity:Entity|undefined,tentacle:Entity):entity is Entity=>{
 if(!alive(entity)||entity.id===tentacle.id||entity.dimension.id!==tentacle.dimension.id||entity.getComponent("minecraft:type_family")?.hasTypeFamily("wither_storm"))return false;
 if(!(entity instanceof Player))return true;
 const mode=entity.getGameMode();return mode!==GameMode.Spectator&&(mode!==GameMode.Creative||TENTACLE_GRAB.TARGET_CREATIVE_PLAYERS);
};
const targetHeight=(entity:Entity)=>entity instanceof Player?TENTACLE_GRAB.TARGET_HEIGHT:Math.max(0.1,(entity.getHeadLocation().y-entity.location.y)*0.5);
const targetPoint=(entity:Entity):Vector3=>({x:entity.location.x,y:entity.location.y+targetHeight(entity),z:entity.location.z});
const scaleOf=(entity:Entity)=>entity.getComponent("minecraft:scale")?.value??1;
export const tentaclePhysics=(entity:Entity)=>{
 const scale=scaleOf(entity),response=1+(1-scale)*0.3,offset=TENTACLE_GRAB.GRAB_TIP_OFFSET;
 return{scale,response,range:TENTACLE_GRAB.TARGET_RANGE*scale,radius:TENTACLE_GRAB.GRAB_RADIUS*scale,breakDistance:TENTACLE_GRAB.BREAK_DISTANCE*scale,holdRise:TENTACLE_GRAB.HOLD_RISE*scale,tipOffset:{x:offset.x*scale,y:offset.y*scale,z:offset.z*scale}};
};
const motionTip=(entity:Entity,state:GrabState)=>tentacleTip(entity.location,entity.getRotation(),state.motion,state.scale,0,0,entity.getProperty("decayed:tentacle_idle")===0?0:1);
const pointLoaded=(entity:Entity,point:Vector3)=>point.y>=entity.dimension.heightRange.min&&point.y<entity.dimension.heightRange.max&&entity.dimension.isChunkLoaded(point);
const dropVictim=(entity:Entity|undefined,state:GrabState)=>{
 const id=state.victimId;if(id&&victimOwners.get(id)===entity?.id)victimOwners.delete(id);
 const victim=entityById(id);if(victim?.isValid)try{victim.clearVelocity()}catch(error){reportCaughtError("systems/proceduralTentacle","release velocity",error,{cooldownTicks:40});}
 state.shakePending=false;state.attached=false;state.victimId=undefined;state.targetId=undefined;state.anchor=undefined;state.holdPoint=undefined;
};
export const releaseTentacle=(id:string):boolean=>{
 const state=states.get(id);if(!state)return false;
 dropVictim(tracked.get(id),state);transition(state,"releasing");state.overrideUntil=0;return true;
};
export const readTentacleGrabState=(id:string)=>{
 const state=states.get(id);return state?{attack:state.attack,progress:state.progress,attached:state.attached,impact:state.impact,slamTrajectory:state.slamTrajectory.map(point=>({...point})),slamPoint:state.slamPoint,scale:state.scale,idle:state.idle,terrain:{waypoints:state.terrain.waypoints.map(point=>({...point})),probes:state.terrain.probes.length,blocked:state.terrain.blocked,avoidance:state.terrain.avoidance,joints:state.terrain.joints.map(p=>({...p})),desiredTip:state.terrain.desiredTip,correctedTip:state.terrain.correctedTip,rays:state.terrain.probes.map(ray=>({...ray}))},state:state.state,targetId:state.targetId,victimId:state.victimId,motion:{...state.motion},anchor:state.anchor?{...state.anchor}:undefined,tipError:state.tipError,anchorError:state.anchorError}:undefined;
};
const describeTentacle=(entity:Entity)=>{
 const state=stateFor(entity),pose=readTentaclePose(entity),physical=tentaclePhysics(entity),tip=motionTip(entity,state),target=entityById(state.targetId??state.victimId),distance=target?tentacleDistance(entity.location,targetPoint(target)):undefined;
 return`[TentacleProcedural] scale=${physical.scale.toFixed(2)} state=${state.state} attack=${state.attack??"none"} grabProgress=${state.progress.toFixed(2)} yaw=${pose.yaw.toFixed(1)} pitch=${pose.pitch.toFixed(1)} curl=${pose.curl.toFixed(2)} extension=${pose.extension.toFixed(2)} tip=(${tip.x.toFixed(2)},${tip.y.toFixed(2)},${tip.z.toFixed(2)}) grabRadius=${physical.radius.toFixed(2)} targetDistance=${distance?.toFixed(2)??"none"} target=${state.targetId??"none"} victim=${state.victimId??"none"} targetTipLag=${state.tipError.toFixed(3)} anchorError=${state.anchorError.toFixed(3)} probes=${state.terrain.probes.length} blocked=${Number(state.terrain.blocked)} avoidance=${state.terrain.avoidance}`;
};
const forget=(id:string)=>{
 const state=states.get(id);if(state)dropVictim(tracked.get(id),state);
 tracked.delete(id);written.delete(id);writtenAt.delete(id);restAt.delete(id);states.delete(id);
};
const advanceMotion=(entity:Entity,state:GrabState,pose:TentaclePose)=>{
 const elapsed=Math.max(0,system.currentTick-state.motionTick),first=Math.min(1,elapsed);
 // Properties apply on the next tick; mirror that delay before the shared Molang smoothing.
 state.motion=smoothTentaclePose(state.motion,state.sampled,first/20);
 state.motion=smoothTentaclePose(state.motion,pose,(elapsed-first)/20);state.sampled={...pose};state.motionTick=system.currentTick;
 state.tipError=tentacleDistance(tentacleTip(entity.location,entity.getRotation(),pose,scaleOf(entity)),tentacleTip(entity.location,entity.getRotation(),state.motion,scaleOf(entity)));
};
const stepPose=(current:TentaclePose,target:TentaclePose,response=1)=>{
 const pose={...current};for(const key of controls){const step=key==="yaw"||key==="pitch"?TENTACLE_GRAB.ANGLE_STEP:TENTACLE_GRAB.CONTROL_STEP;pose[key]+=clamp(target[key]-pose[key],-step*response,step*response);}return pose;
};
const applyTentacleIntent=(entity:Entity,state:GrabState,desired:TentaclePose,response:number,search:number,direct=false,rotation=entity.getRotation(),allowAvoidance=true)=>{
 const result=resolveTentacleTerrain(entity,state.terrain,readTentaclePose(entity),desired,state.motion,system.currentTick,response,search,0,direct,rotation,allowAvoidance);
 if(result.rotation.x!==entity.getRotation().x||result.rotation.y!==entity.getRotation().y)entity.setRotation(result.rotation);
 setIdle(state,result.search);writeTentaclePose(entity,result.pose);return result.accepted;
};
const towardRotation=(entity:Entity,point:Vector3,response:number)=>{
 const rotation=entity.getRotation(),dx=point.x-entity.location.x,dz=point.z-entity.location.z;
 if(Math.hypot(dx,dz)<=0.01)return rotation;
 const heading=Math.atan2(-dx,dz)*180/Math.PI,difference=((heading-rotation.y+540)%360+360)%360-180,step=TENTACLE_GRAB.BODY_YAW_STEP*response;
 return{...rotation,y:rotation.y+clamp(difference,-step,step)};
};
const slamImpact=(entity:Entity,state:GrabState,point:Vector3)=>{
 if(state.impactDone)return;
 state.impactDone=true;state.impact={...point};
 const radius=TENTACLE_ATTACK.SLAM_RADIUS*state.scale;
 const victims=entity.dimension.getEntities({location:point,maxDistance:radius,excludeFamilies:["wither_storm"]}).filter(candidate=>validVictim(candidate,entity)).sort((a,b)=>tentacleDistance(a.location,point)-tentacleDistance(b.location,point)).slice(0,12);
 for(const victim of victims){
  if(!tentacleContactClear(entity,state.terrain,point,targetPoint(victim)))continue;
  if(victim instanceof Player&&victim.getGameMode()===GameMode.Creative&&!TENTACLE_GRAB.DAMAGE_CREATIVE_PLAYERS)continue;
  victim.applyDamage(TENTACLE_ATTACK.SLAM_DAMAGE,{cause:EntityDamageCause.entityAttack,damagingEntity:entity});
  const dx=victim.location.x-point.x,dz=victim.location.z-point.z,length=Math.hypot(dx,dz)||1;
  try{victim.applyKnockback({x:dx/length*TENTACLE_ATTACK.KNOCKBACK,z:dz/length*TENTACLE_ATTACK.KNOCKBACK},TENTACLE_ATTACK.LIFT);}catch(error){reportCaughtError("systems/proceduralTentacle","slam knockback",error,{cooldownTicks:40});}
  if(victim instanceof Player)try{victim.runCommand("camerashake add @s 0.35 0.3 positional");}catch(error){reportCaughtError("systems/proceduralTentacle","slam camera shake",error,{cooldownTicks:40});}
 }
 try{entity.dimension.playSound("wither.tentacle_whack",point);}catch(error){reportCaughtError("systems/proceduralTentacle","slam sound",error,{cooldownTicks:40});}
 transition(state,"slam_follow");
};
const updateSlam=(entity:Entity,state:GrabState,physical:ReturnType<typeof tentaclePhysics>,now:number,pose:TentaclePose)=>{
 const elapsed=now-state.enteredAt,tip=motionTip(entity,state);
 beginTentacleTerrain(state.terrain,now,false,0);
 if(state.state==="slam_windup"||state.state==="slam_strike"){state.slamTrajectory.push({...tip});if(state.slamTrajectory.length>12)state.slamTrajectory.shift();}
 if(state.state==="slam_windup"){
  const target=entityById(state.targetId);if(!validVictim(target,entity)||tentacleDistance(target.location,entity.location)>physical.range*1.2){releaseTentacle(entity.id);return;}
  state.slamPoint=targetPoint(target);
  const point={...state.slamPoint,y:state.slamPoint.y+4*state.scale},rotation=towardRotation(entity,state.slamPoint,physical.response);
  if(now>=state.nextSolve){state.nextSolve=now+TENTACLE_GRAB.SOLVE_INTERVAL;state.desired=reachTentaclePose(entity.location,rotation,point,pose,state.scale,0.1);state.desired.extension=Math.max(0,state.desired.extension-0.08);}
  applyTentacleIntent(entity,state,state.desired,physical.response*1.5,0,false,rotation);
  state.progress=clamp(elapsed/TENTACLE_TIMING.WINDUP,0,1);
  if(elapsed>=TENTACLE_TIMING.WINDUP&&(state.tipError<physical.radius||elapsed>=TENTACLE_TIMING.WINDUP+TENTACLE_TIMING.SETTLE)){
   state.slamFrom=readTentaclePose(entity);state.slamPose=reachTentaclePose(entity.location,entity.getRotation(),state.slamPoint,state.slamFrom,state.scale);
   state.lastTip={...tip};transition(state,"slam_strike");
  }return;
 }
 if(state.state==="slam_strike"){
  const previous=state.lastTip??tip;state.lastTip={...tip};
  const swept=probeTentacle(entity,state.terrain,previous,tip,"slam/physical-sweep"),hit=state.terrain.probes[state.terrain.probes.length-1]?.hit;
  if(swept){if(hit){const length=tentacleDistance(previous,hit)||1;slamImpact(entity,state,{x:hit.x+(previous.x-hit.x)/length*0.08,y:hit.y+(previous.y-hit.y)/length*0.08,z:hit.z+(previous.z-hit.z)/length*0.08});}else releaseTentacle(entity.id);return;}
  state.progress=clamp(elapsed/TENTACLE_TIMING.STRIKE,0,1);const acceleration=state.progress*state.progress;
  const desired={...pose};for(const key of controls)desired[key]=state.slamFrom![key]+(state.slamPose![key]-state.slamFrom![key])*acceleration;
  const accepted=applyTentacleIntent(entity,state,desired,physical.response,0,true,entity.getRotation(),false);
  const collision=state.terrain.probes.find(ray=>/^desired\/(tip-sweep|span-[345]|articulation|clearance)/.test(ray.kind)&&ray.hit);
  if(collision?.hit){
   const points=tentacleArticulation(entity.location,entity.getRotation(),state.motion,state.scale),near=points.slice(24).some(point=>tentacleDistance(point,collision.hit!)<physical.radius*0.55);
   if(near){
    const normals:Record<string,Vector3>={Up:{x:0,y:1,z:0},Down:{x:0,y:-1,z:0},North:{x:0,y:0,z:-1},South:{x:0,y:0,z:1},East:{x:1,y:0,z:0},West:{x:-1,y:0,z:0}},normal=normals[collision.face??""]??{x:0,y:0,z:0};
    slamImpact(entity,state,{x:collision.hit.x+normal.x*0.08,y:collision.hit.y+normal.y*0.08,z:collision.hit.z+normal.z*0.08});return;
   }
  }
  if(tentacleDistance(tip,state.slamPoint!)<physical.radius*0.6&&tentacleContactClear(entity,state.terrain,tip,state.slamPoint!)){slamImpact(entity,state,tip);return;}
  if(!accepted&&elapsed>=TENTACLE_TIMING.STRIKE+TENTACLE_TIMING.SETTLE){transition(state,"slam_recover");return;}
  if(elapsed>=TENTACLE_TIMING.STRIKE+TENTACLE_TIMING.SETTLE*2)transition(state,"slam_recover");
  return;
 }
 if(state.state==="slam_follow"){if(elapsed>=TENTACLE_TIMING.FOLLOW)transition(state,"slam_recover");return;}
 applyTentacleIntent(entity,state,stepPose(pose,TENTACLE_REST,physical.response),physical.response,0);
 if(elapsed>=TENTACLE_TIMING.RECOVER){state.targetId=undefined;transition(state,"cooldown");}
};
const updateGrab=(entity:Entity)=>{
 const state=stateFor(entity),now=system.currentTick,pose=readTentaclePose(entity),physical=tentaclePhysics(entity);
 if(state.scale!==physical.scale){state.scale=physical.scale;state.nextSolve=0;state.terrain.safe=undefined;state.terrain.nextIdle=0;if(state.victimId||state.state.startsWith("slam_"))releaseTentacle(entity.id);}
 advanceMotion(entity,state,pose);
 if(!TENTACLE_GRAB.ENABLED){if(state.victimId||state.state.startsWith("slam_"))releaseTentacle(entity.id);return;}
 if(state.state==="grabbing"||state.state==="holding"){
  const victim=entityById(state.victimId);
  const tip=tentacleGrip(entity.location,entity.getRotation(),state.motion,state.scale);
  state.tipError=tentacleDistance(tip,tentacleGrip(entity.location,entity.getRotation(),pose,state.scale));
  if(!validVictim(victim,entity)||tentacleDistance(targetPoint(victim),tip)>physical.breakDistance){releaseTentacle(entity.id);return;}
  if(state.state==="holding"&&now-state.enteredAt>=TENTACLE_GRAB.HOLD_DURATION_TICKS){releaseTentacle(entity.id);return;}
  if(now>=state.overrideUntil){
   const start=state.grabPose!;
   if(state.state==="grabbing"){
    const progress=clamp((now-state.enteredAt)/TENTACLE_GRAB.GRAB_DURATION_TICKS,0,1);
    state.progress=progress;
    const curl=start.curl+(1-start.curl)*progress,point={...state.holdPoint!,y:state.holdPoint!.y+physical.holdRise*progress*0.35};
    if(now>=state.nextSolve){state.nextSolve=now+TENTACLE_GRAB.SOLVE_INTERVAL;state.desired=reachTentaclePose(entity.location,entity.getRotation(),point,pose,scaleOf(entity),curl);}
    if(!applyTentacleIntent(entity,state,state.desired,physical.response,0,true)&&now-state.enteredAt>TENTACLE_GRAB.GRAB_DURATION_TICKS+TENTACLE_TIMING.SETTLE){releaseTentacle(entity.id);return;}
    if(now-state.enteredAt>TENTACLE_GRAB.GRAB_DURATION_TICKS+TENTACLE_TIMING.REACH_TIMEOUT){releaseTentacle(entity.id);return;}
   }else{
    const point={...state.holdPoint!,y:state.holdPoint!.y+physical.holdRise};
    if(now>=state.nextSolve){state.nextSolve=now+TENTACLE_GRAB.SOLVE_INTERVAL;state.desired=reachTentaclePose(entity.location,entity.getRotation(),point,pose,state.scale,1);}
    if(!applyTentacleIntent(entity,state,stepPose(pose,state.desired,physical.response),physical.response,0)){releaseTentacle(entity.id);return;}
   }
  }
  const offset=tentacleLocalToWorld(physical.tipOffset,entity.getRotation()),anchor={x:tip.x+offset.x,y:tip.y+offset.y,z:tip.z+offset.z},feet={...anchor,y:anchor.y-targetHeight(victim)};
  if(!pointLoaded(entity,feet)||!pointLoaded(entity,{...feet,y:feet.y+Math.max(1.8,targetHeight(victim)*2)})){releaseTentacle(entity.id);return;}
  if(state.state==="grabbing"&&state.progress<TENTACLE_ATTACK.ATTACH_PROGRESS)return;
  if(state.lastMoveTick!==now){
   state.lastMoveTick=now;victim.clearVelocity();
   const displacement=tentacleDistance(victim.location,feet),fraction=state.attached?1:Math.min(1,TENTACLE_ATTACK.ATTACH_STEP*state.scale/Math.max(0.001,displacement)),destination={x:victim.location.x+(feet.x-victim.location.x)*fraction,y:victim.location.y+(feet.y-victim.location.y)*fraction,z:victim.location.z+(feet.z-victim.location.z)*fraction};
   if(!tentacleContactClear(entity,state.terrain,targetPoint(victim),anchor)||!victim.tryTeleport(destination,{checkForBlocks:true,keepVelocity:false})){releaseTentacle(entity.id);return;}
   state.anchor=anchor;state.anchorError=tentacleDistance(targetPoint(victim),anchor);
   if(state.state==="grabbing"&&state.progress>=1&&state.anchorError<TENTACLE_ATTACK.ARRIVAL_ERROR*state.scale&&state.tipError<TENTACLE_ATTACK.ARRIVAL_ERROR*state.scale){state.attached=true;transition(state,"holding");state.nextDamage=now+TENTACLE_GRAB.GRAB_DAMAGE_INTERVAL;state.holdPose=readTentaclePose(entity);state.nextSolve=now;}
   if(state.shakePending&&state.attached){state.shakePending=false;if(victim instanceof Player)try{victim.runCommand("camerashake add @s 0.25 0.45 positional");}catch(error){reportCaughtError("systems/proceduralTentacle","initial grab camera shake",error,{cooldownTicks:40});}}
  }
  if(state.state==="holding"&&now>=state.nextDamage){
   state.nextDamage=now+TENTACLE_GRAB.GRAB_DAMAGE_INTERVAL;
   if(!(victim instanceof Player)||victim.getGameMode()!==GameMode.Creative||TENTACLE_GRAB.DAMAGE_CREATIVE_PLAYERS)victim.applyDamage(TENTACLE_GRAB.GRAB_DAMAGE,{cause:EntityDamageCause.entityAttack,damagingEntity:entity});
   if(!alive(victim))releaseTentacle(entity.id);
  }
  return;
 }
 if(state.state==="releasing"||state.state==="cooldown"){
  if(now>=state.overrideUntil)applyTentacleIntent(entity,state,stepPose(pose,TENTACLE_REST,physical.response),physical.response,0);
  const duration=state.state==="releasing"?TENTACLE_GRAB.RELEASE_DURATION_TICKS:TENTACLE_GRAB.GRAB_COOLDOWN_TICKS;
  if(now-state.enteredAt>=duration){transition(state,state.state==="releasing"?"cooldown":"idle");state.nextScan=now;}return;
 }
 if(now<state.overrideUntil)return;
 if(state.state.startsWith("slam_")){updateSlam(entity,state,physical,now,pose);return;}
 if(state.state==="reaching"&&now-state.enteredAt>TENTACLE_TIMING.REACH_TIMEOUT*3){state.targetId=undefined;transition(state,"cooldown");return;}
 let target=entityById(state.targetId);
 if(!validVictim(target,entity)||tentacleDistance(target.location,entity.location)>physical.range*1.2||(victimOwners.has(target.id)&&victimOwners.get(target.id)!==entity.id)){
  state.targetId=undefined;target=undefined;if(state.state!=="idle")transition(state,"idle");
 }
 if(!target&&now>=state.nextScan){
  state.nextScan=now+TENTACLE_GRAB.SCAN_INTERVAL;
  target=entity.dimension.getEntities({location:entity.location,maxDistance:physical.range,excludeFamilies:["wither_storm"]}).filter(candidate=>validVictim(candidate,entity)&&!victimOwners.has(candidate.id)).sort((a,b)=>tentacleDistance(a.location,entity.location)-tentacleDistance(b.location,entity.location))[0];
  if(target){state.targetId=target.id;state.attack=chooseTentacleAttack();state.impact=undefined;state.impactDone=false;state.slamTrajectory=[];state.nextSolve=now;transition(state,state.attack==="slam"?"slam_windup":"tracking");state.slamPoint=targetPoint(target);return;}
 }
 if(!validVictim(target,entity)){
  if(now>=state.terrain.nextIdle){
   state.terrain.nextIdle=now+TENTACLE_TERRAIN.IDLE_INTERVAL;
   state.desired=searchingTentaclePose(entity,state.terrain,pose,now,0);
  }
  applyTentacleIntent(entity,state,state.desired,physical.response,1,false,entity.getRotation());return;
 }
 beginTentacleTerrain(state.terrain,now,false,0);
 const point=targetPoint(target),moving=tentacleArticulation(entity.location,entity.getRotation(),state.motion,state.scale,state.idle),commanded=tentacleArticulation(entity.location,entity.getRotation(),readTentaclePose(entity),state.scale,state.idle);
 const contact=moving.slice(32).findIndex((joint,index)=>joint.y>=point.y-1e-6*state.scale&&commanded[index+32].y>=point.y-1e-6*state.scale&&tentacleDistance(joint,point)<=physical.radius&&tentacleDistance(commanded[index+32],point)<=physical.radius);
 if(state.idle===0&&contact>=0&&!victimOwners.has(target.id)&&tentacleContactClear(entity,state.terrain,moving[contact+32],point)){
  victimOwners.set(target.id,entity.id);state.victimId=target.id;state.shakePending=true;state.grabPose=readTentaclePose(entity);
  const holdPoint=targetPoint(target);state.attached=false;
  state.holdPoint=holdPoint;state.nextSolve=now;transition(state,"grabbing");return;
 }
 const rotation=towardRotation(entity,target.location,physical.response);
 if(now>=state.nextSolve){state.nextSolve=now+TENTACLE_GRAB.SOLVE_INTERVAL;const waypoints=routeTentacle(entity,state.terrain,targetPoint(target),state.motion,now);state.desired=reachTentaclePose(entity.location,rotation,targetPoint(target),pose,scaleOf(entity),undefined,0,waypoints);}
 applyTentacleIntent(entity,state,stepPose(pose,state.desired,physical.response),physical.response,0,false,rotation);
 if(state.state==="tracking")transition(state,"reaching");
};
const enroll=(entity:Entity)=>{
 if(!PROCEDURAL_TENTACLE_TEST.enabled||entity.typeId!=="decayed:tentacle"||!entity.isValid)return;
 if(!tracked.has(entity.id)&&tracked.size>=TENTACLE_TEST.MAX_ENTITIES)return;
 tracked.set(entity.id,entity);stateFor(entity);
};
world.afterEvents.entitySpawn.subscribe(({entity})=>enroll(entity));
world.afterEvents.entityLoad.subscribe(({entity})=>enroll(entity));
system.run(()=>{
 if(!PROCEDURAL_TENTACLE_TEST.enabled)return;
 for(const dimension of ["overworld","nether","the_end"])try{
  for(const entity of world.getDimension(dimension).getEntities({type:"decayed:tentacle"}).slice(0,TENTACLE_TEST.MAX_ENTITIES))enroll(entity);
 }catch(error){reportCaughtError("systems/proceduralTentacle","enroll existing tentacles",error,{cooldownTicks:200});}
});
world.afterEvents.entityRemove.subscribe(({removedEntityId})=>{const owner=victimOwners.get(removedEntityId);if(owner)releaseTentacle(owner);forget(removedEntityId);});
world.afterEvents.entityDie.subscribe(({deadEntity})=>{const owner=victimOwners.get(deadEntity.id);if(owner)releaseTentacle(owner);if(tracked.has(deadEntity.id))forget(deadEntity.id);});
world.afterEvents.entityHurt.subscribe(({hurtEntity,damageSource})=>{
 if(!PROCEDURAL_TENTACLE_TEST.enabled||!hurtEntity.isValid||hurtEntity.typeId!=="decayed:tentacle"||damageSource.cause!==EntityDamageCause.entityAttack||damageSource.damagingProjectile)return;
 const player=damageSource.damagingEntity;if(!(player instanceof Player)||!player.isValid)return;
 try{
  enroll(hurtEntity);if(!tracked.has(hurtEntity.id)){player.sendMessage("[TentacleProcedural] Test limit reached: 8 active tentacles.");return;}
  const pose=readTentaclePose(hurtEntity),sign=player.isOnGround?1:-1;
  if(player.isSneaking)pose.curl+=TENTACLE_TEST.CURL_STEP*sign;
  else if(player.isSprinting)pose.extension+=TENTACLE_TEST.EXTENSION_STEP*sign;
  else Object.assign(pose,punchTentaclePose(pose,hurtEntity.location,hurtEntity.getRotation().y,player.location,player.getViewDirection().y,TENTACLE_TEST.PUNCH_YAW_IMPULSE,TENTACLE_TEST.PUNCH_PITCH_IMPULSE));
  writeTentaclePose(hurtEntity,pose);
  stateFor(hurtEntity).overrideUntil=system.currentTick+TENTACLE_GRAB.MANUAL_OVERRIDE_TICKS;
  const health=hurtEntity.getComponent("minecraft:health");if(health&&health.currentValue>0)health.setCurrentValue(health.effectiveMax);
  player.sendMessage(describeTentacle(hurtEntity));
 }catch(error){reportCaughtError("systems/proceduralTentacle","apply punch",error,{cooldownTicks:40});}
},{entityTypes:["decayed:tentacle"]});
system.runInterval(()=>{
 if(!PROCEDURAL_TENTACLE_TEST.enabled){for(const id of [...tracked.keys()])forget(id);return;}
 for(const[id,entity]of tracked)try{if(!alive(entity)){forget(id);continue;}updateGrab(entity);}catch(error){releaseTentacle(id);reportCaughtError("systems/proceduralTentacle","update grab",error,{cooldownTicks:40});}
},TENTACLE_GRAB.UPDATE_INTERVAL);
system.afterEvents.scriptEventReceive.subscribe(({id,message,sourceEntity})=>{
 if(id==="decayed:tentacle_debug"){TENTACLE_GRAB.DEBUG=message.trim()!=="off";TENTACLE_GRAB.DEBUG_DETAILS=message.trim()==="details";return;}
 if(id==="decayed:tentacle_auto"){TENTACLE_GRAB.ENABLED=message.trim()!=="off";if(!TENTACLE_GRAB.ENABLED)for(const key of tracked.keys())releaseTentacle(key);return;}
 if(id!=="decayed:tentacle_release"&&id!=="decayed:tentacle_read")return;
 const nearby=[...tracked.values()].filter(entity=>entity.isValid&&(!sourceEntity||(entity.dimension.id===sourceEntity.dimension.id&&tentacleDistance(entity.location,sourceEntity.location)<=tentaclePhysics(entity).range))).sort((a,b)=>sourceEntity?tentacleDistance(a.location,sourceEntity.location)-tentacleDistance(b.location,sourceEntity.location):0);
 const selected=sourceEntity?.typeId==="decayed:tentacle"?sourceEntity.id:sourceEntity?victimOwners.get(sourceEntity.id)??nearby[0]?.id:undefined;
 const ids=selected?[selected]:sourceEntity?[]:[...tracked.keys()];
 for(const key of ids){if(id==="decayed:tentacle_release")releaseTentacle(key);else if(sourceEntity instanceof Player){const state=readTentacleGrabState(key);if(state)sourceEntity.sendMessage(describeTentacle(tracked.get(key)!));}}
});
system.runInterval(()=>{
 if(!PROCEDURAL_TENTACLE_TEST.enabled)return;
 for(const[id,entity]of tracked)if(!entity.isValid)forget(id);
 const players=world.getAllPlayers();
 const entities=[...tracked.values()];
 for(let i=0;i<Math.min(4,entities.length);i++){
  const entity=entities[cursor++%entities.length];
  try{
   let pose=readTentaclePose(entity);
   const state=stateFor(entity);
   if(TENTACLE_TEST.RETURN_TO_REST&&state.state==="idle"&&system.currentTick>=(restAt.get(entity.id)??0)){
    restAt.set(entity.id,system.currentTick+TENTACLE_TEST.REST_INTERVAL);
    const next={...pose};for(const key of controls)next[key]+=Math.abs(TENTACLE_REST[key]-pose[key])<TENTACLE_TEST.WRITE_EPSILON?TENTACLE_REST[key]-pose[key]:(TENTACLE_REST[key]-pose[key])*TENTACLE_TEST.REST_FACTOR;
    writeTentaclePose(entity,next);pose=readTentaclePose(entity);
   }
   if(!players.some(player=>player.dimension.id===entity.dimension.id&&Math.hypot(player.location.x-entity.location.x,player.location.y-entity.location.y,player.location.z-entity.location.z)<64))continue;
   if(!TENTACLE_GRAB.DEBUG)continue;
   const tip=motionTip(entity,state);
   if(tip.y<entity.dimension.heightRange.min||tip.y>=entity.dimension.heightRange.max||!entity.dimension.isChunkLoaded(tip))continue;
   entity.dimension.spawnParticle("decayed:tentacle_server_tip",tip);
   if(TENTACLE_GRAB.DEBUG_DETAILS){
    const terrain=state.terrain;
    for(const point of tentacleArticulation(entity.location,entity.getRotation(),state.motion,state.scale,state.idle))if(pointLoaded(entity,point))entity.dimension.spawnParticle("decayed_debug:node",point);
    for(const[point,particle]of [[terrain.desiredTip,"decayed_debug:path"],[terrain.correctedTip,"decayed_debug:node"]] as const)if(point&&pointLoaded(entity,point))entity.dimension.spawnParticle(particle,point);
    for(const ray of terrain.probes){
     for(const fraction of [0,0.5,1]){const point={x:ray.from.x+(ray.to.x-ray.from.x)*fraction,y:ray.from.y+(ray.to.y-ray.from.y)*fraction,z:ray.from.z+(ray.to.z-ray.from.z)*fraction};if(pointLoaded(entity,point))entity.dimension.spawnParticle(ray.hit||ray.unknown?"decayed:tentacle_visual_tip":"decayed_debug:path",point);}
     if(ray.hit&&pointLoaded(entity,ray.hit))entity.dimension.spawnParticle("decayed:tentacle_visual_tip",ray.hit);
    }
    const target=entityById(state.targetId),points=[state.anchor,state.slamPoint,state.impact,...state.slamTrajectory,...terrain.waypoints,...(validVictim(target,entity)?[targetPoint(target)]:[])];
    for(const point of points)if(point&&pointLoaded(entity,point))entity.dimension.spawnParticle("decayed_debug:node",point);
    for(const axis of ["x","y","z"] as const)for(const sign of [-1,1]){const point={...tip,[axis]:tip[axis]+tentaclePhysics(entity).radius*sign};if(pointLoaded(entity,point))entity.dimension.spawnParticle("decayed_debug:path",point);}
   }
  }catch(error){reportCaughtError("systems/proceduralTentacle","draw FK tip",error,{cooldownTicks:40});}
 }
},TENTACLE_TEST.DEBUG_INTERVAL);

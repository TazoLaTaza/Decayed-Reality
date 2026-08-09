import { Player, system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { getBeamDir, getBeamLoc, norm } from "./beam_loc";
import { clamp, dist, dot } from "./beam_math";
import { canTractorPullTarget, isBeamSource, isSurvival, valid } from "./beam_filters";
import { markAbsorbed, releaseAbsorbed } from "./beam_state";

/**
 * CWSBP-style persistent source binding.
 *
 * CWSBP continuously pulls toward the live storm-head entity rather than toward
 * a point captured in world space. This implementation keeps that behavior while
 * retaining Decayed Reality's escape feedback and cooldown handling.
 */
export const TRACTOR_LOCK_CFG={
  enabled:true,
  entityPullSpeed:0.3,
  entityNearPullSpeed:0.2,
  entityNearDistance:4,
  entityMaxImpulse:0.55,
  playerSpring:0.0255,
  playerDamping:0.23,
  playerMaxImpulse:0.087,
  sourceFollowEntity:0.9,
  sourceFollowPlayer:0.165,
  sourceTeleportReleaseDistance:12,
  clearEntityVelocity:true,
  manualEscapeInput:0.78,
  manualEscapeTicks:80,
  manualPullScale:0.58,
  teleportEscapeDistance:15,
  escapeCooldownTicks:35,
  clusterReleaseDistance:8.5,
  clusterReleaseCooldownTicks:80,
  feedbackEnabled:true,
  actionbarEnabled:true,
  actionbarText:"Move:touch_virtual_joystick_left: or jump:tip_virtual_button_fly_up: to escape",
  feedbackIntervalTicks:8,
  cameraShakeEnabled:true,
  cameraShakeBaseIntensity:0.025,
  cameraShakeEscapeIntensity:0.11,
  cameraShakeDuration:2.45,
  lockTag:"decayed:tractor_locked",
  lockSourceProperty:"decayed:tractor_lock_source"
};

type LockState={
  entity:Entity;
  source:Entity;
  pullForward:number;
  pullWorldY:number;
  manualTicks:number;
  lastLocation:Vector3;
  lastOrigin:Vector3;
  lastFeedbackTick:number;
};

const locks=new Map<string,LockState>();
const escapeCooldowns=new Map<string,number>();

const sub=(a:Vector3,b:Vector3):Vector3=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const add=(a:Vector3,b:Vector3):Vector3=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const mul=(vector:Vector3,scale:number):Vector3=>({x:vector.x*scale,y:vector.y*scale,z:vector.z*scale});
const mag=(vector:Vector3):number=>Math.hypot(vector.x,vector.y,vector.z);
const entityLocation=(entity:Entity):Vector3|undefined=>{try{return entity.location}catch{return undefined}};

const sourceCanHold=(source:Entity):boolean=>isBeamSource(source);

const playerOverrides=(player:Player):boolean=>{
  try{const move=player.inputInfo.getMovementVector();if(Math.hypot(move.x,move.y)>=TRACTOR_LOCK_CFG.manualEscapeInput)return true}catch{}
  try{return player.isJumping}catch{return false}
};

const feedbackPlayer=(player:Player,manualTicks:number,lastTick:number):number=>{
  if(!TRACTOR_LOCK_CFG.feedbackEnabled||system.currentTick-lastTick<TRACTOR_LOCK_CFG.feedbackIntervalTicks)return lastTick;
  const progress=clamp(manualTicks/Math.max(1,TRACTOR_LOCK_CFG.manualEscapeTicks),0,1);
  if(TRACTOR_LOCK_CFG.actionbarEnabled)try{player.onScreenDisplay.setActionBar(TRACTOR_LOCK_CFG.actionbarText)}catch{}
  if(TRACTOR_LOCK_CFG.cameraShakeEnabled){
    const intensity=TRACTOR_LOCK_CFG.cameraShakeBaseIntensity+(TRACTOR_LOCK_CFG.cameraShakeEscapeIntensity-TRACTOR_LOCK_CFG.cameraShakeBaseIntensity)*progress;
    try{player.runCommand(`camerashake add @s ${intensity.toFixed(3)} ${TRACTOR_LOCK_CFG.cameraShakeDuration} positional`)}catch{}
  }
  return system.currentTick;
};

const setLockMetadata=(entity:Entity,source:Entity,locked:boolean):void=>{
  try{
    if(locked){
      if(!entity.hasTag(TRACTOR_LOCK_CFG.lockTag))entity.addTag(TRACTOR_LOCK_CFG.lockTag);
      entity.setDynamicProperty(TRACTOR_LOCK_CFG.lockSourceProperty,source.id);
    }else{
      if(entity.hasTag(TRACTOR_LOCK_CFG.lockTag))entity.removeTag(TRACTOR_LOCK_CFG.lockTag);
      entity.setDynamicProperty(TRACTOR_LOCK_CFG.lockSourceProperty,undefined);
    }
  }catch{}
};

const release=(id:string,cooldown:boolean|number):void=>{
  const state=locks.get(id);
  if(!state)return;
  locks.delete(id);
  setLockMetadata(state.entity,state.source,false);
  releaseAbsorbed(state.entity);
  if(state.entity instanceof Player)try{state.entity.runCommand("camerashake stop @s")}catch{}
  const ticks=typeof cooldown==="number"?Math.max(0,cooldown):cooldown?TRACTOR_LOCK_CFG.escapeCooldownTicks:0;
  if(ticks>0)escapeCooldowns.set(id,system.currentTick+ticks);
};

/** Derives beam.ts's forward and world-Y pull offsets without retaining a stale point. */
const pullOffsets=(origin:Vector3,direction:Vector3,endPoint:Vector3):{forward:number;worldY:number}=>{
  const delta=sub(endPoint,origin),horizontalSq=direction.x*direction.x+direction.z*direction.z;
  const forward=horizontalSq>0.0001?(delta.x*direction.x+delta.z*direction.z)/horizontalSq:dot(delta,direction);
  return{forward,worldY:delta.y-direction.y*forward};
};

const livePullPoint=(state:LockState,origin:Vector3,direction:Vector3):Vector3=>{
  const point=add(origin,mul(direction,state.pullForward));
  point.y+=state.pullWorldY;
  return point;
};

/** Captures a target and binds it to the source entity, not a world-space anchor. */
export const captureTractorBeamLock=(entity:Entity,source:Entity,originRaw:Vector3,dirRaw:Vector3,endPoint:Vector3):boolean=>{
  if(!TRACTOR_LOCK_CFG.enabled||!valid(entity)||!sourceCanHold(source)||!canTractorPullTarget(entity))return false;
  const cooldown=escapeCooldowns.get(entity.id)??0;
  if(system.currentTick<cooldown)return false;
  escapeCooldowns.delete(entity.id);

  const existing=locks.get(entity.id);
  if(existing&&sourceCanHold(existing.source))return true;
  if(existing)release(entity.id,false);

  let origin=originRaw,direction=norm(dirRaw);
  try{origin=getBeamLoc(source);direction=norm(getBeamDir(source))}catch{}
  const offsets=pullOffsets(origin,direction,endPoint);
  const lastLocation=entityLocation(entity);
  if(!lastLocation)return false;
  locks.set(entity.id,{
    entity,source,
    pullForward:offsets.forward,
    pullWorldY:offsets.worldY,
    manualTicks:0,
    lastLocation:{...lastLocation},
    lastOrigin:{...origin},
    lastFeedbackTick:0
  });
  setLockMetadata(entity,source,true);
  return true;
};

export const isTractorBeamLocked=(entity:Entity):boolean=>locks.has(entity.id);
export const isTractorBeamEscapeCooling=(entity:Entity):boolean=>(escapeCooldowns.get(entity.id)??0)>system.currentTick;
export const releaseTractorBeamLock=(entity:Entity,cooldown=true):void=>release(entity.id,cooldown);

/** Releases every target held by one head. */
export const releaseTractorBeamLocksForSource=(source:Entity):void=>{
  for(const [id,state] of locks)if(state.source.id===source.id)release(id,false);
};

/** Pulls every lock toward the source's current head location every tick. */
export const updateTractorBeamLocks=(activeIds:Set<string>):void=>{
  if(!TRACTOR_LOCK_CFG.enabled){for(const id of [...locks.keys()])release(id,false);return}

  for(const [id,state] of locks){
    const {entity,source}=state;
    if(!valid(entity)||!sourceCanHold(source)||entity.dimension.id!==source.dimension.id){release(id,false);continue}

    const current=entityLocation(entity);
    if(!current){release(id,false);continue}
    if(dist(current,state.lastLocation)>TRACTOR_LOCK_CFG.teleportEscapeDistance){release(id,true);continue}

    let manual=false;
    if(entity instanceof Player){
      if(!isSurvival(entity)){release(id,false);continue}
      manual=playerOverrides(entity);
      state.manualTicks=manual?state.manualTicks+1:Math.max(0,state.manualTicks-1);
      state.lastFeedbackTick=feedbackPlayer(entity,state.manualTicks,state.lastFeedbackTick);
      if(state.manualTicks>=TRACTOR_LOCK_CFG.manualEscapeTicks){release(id,true);continue}
    }

    let origin:Vector3,direction:Vector3;
    try{origin=getBeamLoc(source);direction=norm(getBeamDir(source))}catch{release(id,false);continue}
    const sourceDelta=sub(origin,state.lastOrigin),sourceStep=mag(sourceDelta);
    if(sourceStep>TRACTOR_LOCK_CFG.sourceTeleportReleaseDistance){release(id,false);continue}

    if(entity.typeId==="decayed:cluster"&&dist(current,origin)<=TRACTOR_LOCK_CFG.clusterReleaseDistance){
      release(id,TRACTOR_LOCK_CFG.clusterReleaseCooldownTicks);
      continue;
    }

    const target=livePullPoint(state,origin,direction),error=sub(target,current),errorLength=mag(error);
    if(errorLength<=0.001){state.lastLocation={...current};state.lastOrigin={...origin};markAbsorbed(entity,source,activeIds);continue}

    let velocity:Vector3={x:0,y:0,z:0};
    try{velocity=entity.getVelocity()}catch{}
    const player=entity instanceof Player,follow=player?TRACTOR_LOCK_CFG.sourceFollowPlayer:TRACTOR_LOCK_CFG.sourceFollowEntity;
    let impulse:Vector3;

    if(player){
      const maxImpulse=TRACTOR_LOCK_CFG.playerMaxImpulse*(manual?TRACTOR_LOCK_CFG.manualPullScale:1);
      impulse={
        x:error.x*TRACTOR_LOCK_CFG.playerSpring-velocity.x*TRACTOR_LOCK_CFG.playerDamping+sourceDelta.x*follow,
        y:error.y*TRACTOR_LOCK_CFG.playerSpring-velocity.y*TRACTOR_LOCK_CFG.playerDamping+sourceDelta.y*follow,
        z:error.z*TRACTOR_LOCK_CFG.playerSpring-velocity.z*TRACTOR_LOCK_CFG.playerDamping+sourceDelta.z*follow
      };
      const length=mag(impulse);
      if(length>maxImpulse){const scale=maxImpulse/length;impulse=mul(impulse,scale)}
    }else{
      if(TRACTOR_LOCK_CFG.clearEntityVelocity)try{entity.clearVelocity()}catch{}
      const speed=Math.min(TRACTOR_LOCK_CFG.entityMaxImpulse,errorLength<=TRACTOR_LOCK_CFG.entityNearDistance?TRACTOR_LOCK_CFG.entityNearPullSpeed:TRACTOR_LOCK_CFG.entityPullSpeed);
      const directionToTarget=mul(error,1/errorLength);
      impulse={
        x:directionToTarget.x*speed+sourceDelta.x*follow,
        y:directionToTarget.y*speed+sourceDelta.y*follow,
        z:directionToTarget.z*speed+sourceDelta.z*follow
      };
      const length=mag(impulse);
      if(length>TRACTOR_LOCK_CFG.entityMaxImpulse){const scale=TRACTOR_LOCK_CFG.entityMaxImpulse/length;impulse=mul(impulse,scale)}
    }

    try{entity.applyImpulse(impulse)}catch{}
    state.lastLocation={...current};
    state.lastOrigin={...origin};
    markAbsorbed(entity,source,activeIds);
  }

  for(const [id,until] of escapeCooldowns)if(system.currentTick>=until)escapeCooldowns.delete(id);
};

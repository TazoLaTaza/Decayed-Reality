import { Player, system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { getBeamDir, getBeamLoc, norm } from "./beam_loc";
import { clamp, dist, dot } from "./beam_math";
import { canTractorPullTarget, getBoolProperty, isSurvival, valid } from "./beam_filters";
import { markAbsorbed, releaseAbsorbed } from "./beam_state";

/**
 * Persistent tractor-beam binding.
 *
 * A target is stored in beam-local coordinates: forward distance plus two radial
 * offsets. When the source turns, those coordinates are rebuilt from the new
 * beam direction, so the target follows the rotating beam instead of falling out.
 */
export const TRACTOR_LOCK_CFG={
  enabled:true,
  reelSpeed:0.34,
  radialCentering:0.105,
  entitySpring:0.095,
  entityDamping:0.38,
  entityMaxImpulse:0.46,
  playerSpring:0.07,
  playerDamping:0.24,
  playerMaxImpulse:0.26,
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
  maxInitialRadial:14,
  lockTag:"decayed:tractor_locked",
  lockSourceProperty:"decayed:tractor_lock_source"
};

type LockState={
  entity:Entity;
  source:Entity;
  axial:number;
  radialRight:number;
  radialUp:number;
  endForward:number;
  endRight:number;
  endUp:number;
  manualTicks:number;
  lastLocation:Vector3;
  lastFeedbackTick:number;
};

const locks=new Map<string,LockState>();
const escapeCooldowns=new Map<string,number>();

const sub=(a:Vector3,b:Vector3):Vector3=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const add=(a:Vector3,b:Vector3):Vector3=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const mul=(v:Vector3,s:number):Vector3=>({x:v.x*s,y:v.y*s,z:v.z*s});
const mag=(v:Vector3):number=>Math.hypot(v.x,v.y,v.z);
const cross=(a:Vector3,b:Vector3):Vector3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const approach=(value:number,target:number,step:number):number=>value<target?Math.min(target,value+step):Math.max(target,value-step);

const getHeadPoint=(entity:Entity):Vector3=>{
  try{
    const fn=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;
    if(typeof fn==="function")return fn.call(entity);
  }catch{}
  return getBeamLoc(entity);
};

const basisFor=(dir:Vector3):[Vector3,Vector3]=>{
  const reference=Math.abs(dir.y)>0.92?{x:1,y:0,z:0}:{x:0,y:1,z:0};
  const right=norm(cross(dir,reference));
  return[right,norm(cross(right,dir))];
};

const sourceCanHold=(source:Entity):boolean=>{
  if(!valid(source))return false;
  try{if(source.hasTag("disabled_beam"))return false}catch{}
  if(source.typeId==="decayed:storm_head"||source.typeId==="decayed:commanded_wither"){
    if(!getBoolProperty(source,"decayed:has_beam",true))return false;
  }
  return true;
};

const playerOverrides=(player:Player):boolean=>{
  try{
    const move=player.inputInfo.getMovementVector();
    if(Math.hypot(move.x,move.y)>=TRACTOR_LOCK_CFG.manualEscapeInput)return true;
  }catch{}
  try{return player.isJumping}catch{return false}
};


const feedbackPlayer=(player:Player,manualTicks:number,lastTick:number):number=>{
  if(!TRACTOR_LOCK_CFG.feedbackEnabled||system.currentTick-lastTick<TRACTOR_LOCK_CFG.feedbackIntervalTicks)return lastTick;
  const progress=clamp(manualTicks/Math.max(1,TRACTOR_LOCK_CFG.manualEscapeTicks),0,1);
  if(TRACTOR_LOCK_CFG.actionbarEnabled){
    try{player.onScreenDisplay.setActionBar(TRACTOR_LOCK_CFG.actionbarText)}catch{}
  }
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
  const cooldownTicks=typeof cooldown==="number"?Math.max(0,cooldown):cooldown?TRACTOR_LOCK_CFG.escapeCooldownTicks:0;
  if(cooldownTicks>0)escapeCooldowns.set(id,system.currentTick+cooldownTicks);
};

/** Returns true when the target is now controlled by the persistent lock. */
export const captureTractorBeamLock=(entity:Entity,source:Entity,origin:Vector3,dirRaw:Vector3,endPoint:Vector3):boolean=>{
  if(!TRACTOR_LOCK_CFG.enabled||!valid(entity)||!sourceCanHold(source)||!canTractorPullTarget(entity))return false;
  const cooldown=escapeCooldowns.get(entity.id)??0;
  if(system.currentTick<cooldown)return false;
  escapeCooldowns.delete(entity.id);

  const existing=locks.get(entity.id);
  if(existing&&valid(existing.source))return true;

  const dir=norm(dirRaw),[right,up]=basisFor(dir);
  const relative=sub(entity.location,origin);
  const endRelative=sub(endPoint,origin);
  const radialRight=clamp(dot(relative,right),-TRACTOR_LOCK_CFG.maxInitialRadial,TRACTOR_LOCK_CFG.maxInitialRadial);
  const radialUp=clamp(dot(relative,up),-TRACTOR_LOCK_CFG.maxInitialRadial,TRACTOR_LOCK_CFG.maxInitialRadial);

  locks.set(entity.id,{
    entity,
    source,
    axial:Math.max(0,dot(relative,dir)),
    radialRight,
    radialUp,
    endForward:dot(endRelative,dir),
    endRight:dot(endRelative,right),
    endUp:dot(endRelative,up),
    manualTicks:0,
    lastLocation:{...entity.location},
    lastFeedbackTick:0
  });
  setLockMetadata(entity,source,true);
  return true;
};

export const isTractorBeamLocked=(entity:Entity):boolean=>locks.has(entity.id);
export const isTractorBeamEscapeCooling=(entity:Entity):boolean=>(escapeCooldowns.get(entity.id)??0)>system.currentTick;

/** Manual/script release. A cooldown prevents immediate recapture by the same beam. */
export const releaseTractorBeamLock=(entity:Entity,cooldown=true):void=>release(entity.id,cooldown);

/**
 * Updates every existing lock and adds locked targets to beam.ts's active set.
 * Call this immediately before cleanupAbsorbed(activeIds).
 */
export const updateTractorBeamLocks=(activeIds:Set<string>):void=>{
  if(!TRACTOR_LOCK_CFG.enabled){
    for(const id of [...locks.keys()])release(id,false);
    return;
  }

  for(const [id,state] of locks){
    const {entity,source}=state;
    if(!valid(entity)||!sourceCanHold(source)||entity.dimension.id!==source.dimension.id){release(id,false);continue}

    const current=entity.location;
    if(dist(current,state.lastLocation)>TRACTOR_LOCK_CFG.teleportEscapeDistance){release(id,true);continue}

    let manual=false;
    if(entity instanceof Player){
      if(!isSurvival(entity)){release(id,false);continue}
      manual=playerOverrides(entity);
      state.manualTicks=manual?state.manualTicks+1:Math.max(0,state.manualTicks-1);
      state.lastFeedbackTick=feedbackPlayer(entity,state.manualTicks,state.lastFeedbackTick);
      if(state.manualTicks>=TRACTOR_LOCK_CFG.manualEscapeTicks){release(id,true);continue}
    }

    let origin:Vector3,dir:Vector3;
    try{origin=getHeadPoint(source);dir=norm(getBeamDir(source))}catch{release(id,false);continue}

    // Clusters only need the persistent lock while travelling through the beam.
    // Near the head, release them so the cluster pull system can complete absorption.
    if(entity.typeId==="decayed:cluster"&&dist(current,origin)<=TRACTOR_LOCK_CFG.clusterReleaseDistance){
      release(id,TRACTOR_LOCK_CFG.clusterReleaseCooldownTicks);
      continue;
    }

    const [right,up]=basisFor(dir);

    state.axial=approach(state.axial,state.endForward,TRACTOR_LOCK_CFG.reelSpeed);
    state.radialRight+=(state.endRight-state.radialRight)*TRACTOR_LOCK_CFG.radialCentering;
    state.radialUp+=(state.endUp-state.radialUp)*TRACTOR_LOCK_CFG.radialCentering;

    const anchor=add(origin,add(mul(dir,state.axial),add(mul(right,state.radialRight),mul(up,state.radialUp))));
    const error=sub(anchor,current);
    let velocity:Vector3={x:0,y:0,z:0};
    try{velocity=entity.getVelocity()}catch{}

    const player=entity instanceof Player;
    const spring=player?TRACTOR_LOCK_CFG.playerSpring:TRACTOR_LOCK_CFG.entitySpring;
    const damping=player?TRACTOR_LOCK_CFG.playerDamping:TRACTOR_LOCK_CFG.entityDamping;
    const maxImpulse=(player?TRACTOR_LOCK_CFG.playerMaxImpulse:TRACTOR_LOCK_CFG.entityMaxImpulse)*(manual?TRACTOR_LOCK_CFG.manualPullScale:1);
    const impulse={x:error.x*spring-velocity.x*damping,y:error.y*spring-velocity.y*damping,z:error.z*spring-velocity.z*damping};
    const length=mag(impulse);
    if(length>maxImpulse&&length>0){const scale=maxImpulse/length;impulse.x*=scale;impulse.y*=scale;impulse.z*=scale}

    try{entity.applyImpulse(impulse)}catch{}
    state.lastLocation={...current};
    markAbsorbed(entity,source,activeIds);
  }

  for(const [id,until] of escapeCooldowns)if(system.currentTick>=until)escapeCooldowns.delete(id);
};

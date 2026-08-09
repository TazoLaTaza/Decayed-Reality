import { Player, system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { consumeClusterGroup, markClusterPulled, setClusterPullOwner, syncGluedChildren } from "../clusters/clusterData";
import { BEAM_CFG } from "./config";
import { add, clamp, clampMagnitude, closestRayT, dist, lerp, mag, mul, normalize, pointOnRay, sub, wrap180 } from "./math";
import { attackTargets, beamLocks, escapeCooldowns } from "./state";
import type { BeamLock } from "./state";
import { canBeamTarget, collectBeamSources, isSurvival, makeBeamSource, targetPoint } from "./source";
import type { BeamSourceData } from "./source";

const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
const setBool=(entity:Entity,id:string,value:boolean):void=>{try{entity.setProperty(id as never,value)}catch{}};

export const beamRadiusAt=(source:BeamSourceData,t:number):number=>{
  const d=clamp(t,0,source.maxDistance);return source.maxDistance<=0?source.radius:source.radius+(source.endRadius-source.radius)*(d/source.maxDistance);
};

const insideBeam=(source:BeamSourceData,entity:Entity,radiusScale=1):{inside:boolean;t:number}=>{
  const point=targetPoint(entity),delta=sub(point,source.origin),t=closestRayT(point,source.origin,source.direction);
  if(t<0||t>source.maxDistance)return{inside:false,t};
  const nearest=pointOnRay(source.origin,source.direction,t),radius=beamRadiusAt(source,t)*radiusScale;
  return{inside:dist(point,nearest)<=radius,t};
};

export const getBeamHits=(source:BeamSourceData):{entity:Entity;t:number}[]=>{
  let entities:Entity[]=[];try{entities=source.entity.dimension.getEntities({location:source.origin,maxDistance:source.maxDistance,excludeTypes:["misc:raycast"]})}catch{return[]}
  const hits:{entity:Entity;t:number}[]=[];
  for(const entity of entities){if(!canBeamTarget(source.entity,entity))continue;const hit=insideBeam(source,entity);if(hit.inside)hits.push({entity,t:hit.t})}
  hits.sort((a,b)=>a.t-b.t);return hits;
};

const setLockMetadata=(entity:Entity,source:Entity,locked:boolean):void=>{
  try{
    if(locked){if(!entity.hasTag("decayed:tractor_locked"))entity.addTag("decayed:tractor_locked");if(!entity.hasTag("absorbed"))entity.addTag("absorbed");entity.setDynamicProperty("decayed:tractor_lock_source",source.id);entity.setDynamicProperty("headAbsorbId",source.id)}
    else{if(entity.hasTag("decayed:tractor_locked"))entity.removeTag("decayed:tractor_locked");if(entity.hasTag("absorbed"))entity.removeTag("absorbed");entity.setDynamicProperty("decayed:tractor_lock_source",undefined);entity.setDynamicProperty("headAbsorbId",undefined)}
  }catch{}
  if(entity instanceof Player){setBool(entity,"decayed:is_on_beam",locked);setBool(entity,"decayed:is_beamed",locked)}
};

const releaseLock=(id:string,cooldown=0):void=>{
  const state=beamLocks.get(id);if(!state)return;beamLocks.delete(id);setLockMetadata(state.entity,state.source,false);
  if(state.entity instanceof Player)try{state.entity.runCommand("camerashake stop @s")}catch{}
  if(valid(state.entity)&&state.entity.typeId==="decayed:cluster")try{setClusterPullOwner(state.entity,"vortex",undefined)}catch{}
  if(cooldown>0)escapeCooldowns.set(id,system.currentTick+cooldown);
};

export const releaseBeamLock=(entity:Entity,cooldown=true):void=>releaseLock(entity.id,cooldown?BEAM_CFG.escapeCooldownTicks:0);
export const releaseBeamLocksForSource=(source:Entity):void=>{for(const [id,state] of beamLocks)if(state.source.id===source.id)releaseLock(id)};
export const isBeamLocked=(entity:Entity):boolean=>beamLocks.has(entity.id);
export const isBeamEscapeCooling=(entity:Entity):boolean=>(escapeCooldowns.get(entity.id)??0)>system.currentTick;

export const captureBeamLock=(entity:Entity,source:Entity,origin?:Vector3,direction?:Vector3,endPoint?:Vector3):boolean=>{
  if(!valid(entity)||!valid(source)||!canBeamTarget(source,entity)||isBeamEscapeCooling(entity))return false;
  const sourceData=makeBeamSource(source);if(!sourceData)return false;
  const existing=beamLocks.get(entity.id);
  if(existing&&valid(existing.source)){existing.lastHitTick=system.currentTick;return existing.source.id===source.id}
  if(existing)releaseLock(entity.id);
  const o=origin??sourceData.origin,d=normalize(direction??sourceData.direction),point=endPoint??targetPoint(entity),t=clamp(closestRayT(point,o,d),0,sourceData.maxDistance),location={...entity.location};
  const state:BeamLock={entity,source,beamT:t,capturedTick:system.currentTick,lastHitTick:system.currentTick,lastLocation:location,lastSource:{...o},manualTicks:0,lastFeedbackTick:0};
  beamLocks.set(entity.id,state);setLockMetadata(entity,source,true);
  if(entity.typeId==="decayed:cluster")try{setClusterPullOwner(entity,"beam",source.id)}catch{}
  return true;
};

const playerOverride=(player:Player):boolean=>{
  try{const move=player.inputInfo.getMovementVector();if(Math.hypot(move.x,move.y)>=BEAM_CFG.manualEscapeInput)return true}catch{}
  try{return player.isJumping}catch{return false}
};

const feedbackPlayer=(player:Player,state:BeamLock):void=>{
  if(system.currentTick-state.lastFeedbackTick<BEAM_CFG.playerFeedbackInterval)return;state.lastFeedbackTick=system.currentTick;
  const progress=clamp(state.manualTicks/Math.max(1,BEAM_CFG.manualEscapeTicks),0,1);
  try{player.onScreenDisplay.setActionBar(BEAM_CFG.playerFeedbackText)}catch{}
  try{player.runCommand(`camerashake add @s ${(0.025+progress*0.085).toFixed(3)} 2.45 positional`)}catch{}
};

const sourceFollow=(sourceDelta:Vector3):Vector3=>clampMagnitude(mul(sourceDelta,BEAM_CFG.sourceFollowPlayer),BEAM_CFG.sourceFollowMaxImpulse);

const applyPlayerPull=(player:Player,state:BeamLock,target:Vector3,sourceDelta:Vector3):boolean=>{
  if(!isSurvival(player))return false;
  const manual=playerOverride(player);state.manualTicks=manual?state.manualTicks+1:Math.max(0,state.manualTicks-1);feedbackPlayer(player,state);
  if(state.manualTicks>=BEAM_CFG.manualEscapeTicks)return false;
  let velocity:Vector3={x:0,y:0,z:0};try{velocity=player.getVelocity()}catch{}
  const error=sub(target,player.location),follow=sourceFollow(sourceDelta),limit=BEAM_CFG.playerMaxImpulse*(manual?BEAM_CFG.playerManualPullScale:1);
  const impulse=clampMagnitude({x:error.x*BEAM_CFG.playerSpring-velocity.x*BEAM_CFG.playerDamping+follow.x,y:error.y*BEAM_CFG.playerSpring-velocity.y*BEAM_CFG.playerDamping+follow.y,z:error.z*BEAM_CFG.playerSpring-velocity.z*BEAM_CFG.playerDamping+follow.z},limit);
  try{player.applyImpulse(impulse)}catch{}return true;
};

const applyEntityPull=(entity:Entity,target:Vector3):void=>{
  let velocity:Vector3={x:0,y:0,z:0};try{velocity=entity.getVelocity()}catch{}
  const error=sub(target,entity.location),length=mag(error);if(length<0.001)return;
  const direction=mul(error,1/length),speed=length<=BEAM_CFG.entityNearDistance?BEAM_CFG.entityNearSpeed:BEAM_CFG.entitySpeed;
  const desired=mul(direction,speed),impulse=clampMagnitude({x:desired.x-velocity.x*BEAM_CFG.entityVelocityDamping,y:desired.y-velocity.y*BEAM_CFG.entityVelocityDamping,z:desired.z-velocity.z*BEAM_CFG.entityVelocityDamping},BEAM_CFG.entityMaxImpulse);
  try{entity.applyImpulse(impulse)}catch{}
};

const applyClusterPull=(cluster:Entity,state:BeamLock,source:BeamSourceData):boolean=>{
  const current=cluster.location,distance=dist(current,source.origin);
  if(distance<=BEAM_CFG.clusterAbsorbDistance){consumeClusterGroup(cluster);return false}
  const near=1-clamp(distance/BEAM_CFG.clusterNearDistance,0,1),shrink=lerp(BEAM_CFG.clusterBeamShrinkFar,BEAM_CFG.clusterBeamShrinkNear,near);
  state.beamT=Math.max(BEAM_CFG.clusterAbsorbDistance,state.beamT-shrink);
  const target=pointOnRay(source.origin,source.direction,state.beamT),error=sub(target,current);
  let velocity:Vector3={x:0,y:0,z:0};try{velocity=cluster.getVelocity()}catch{}
  const impulse=clampMagnitude({x:error.x*BEAM_CFG.clusterSpring-velocity.x*BEAM_CFG.clusterDamping,y:error.y*BEAM_CFG.clusterSpring-velocity.y*BEAM_CFG.clusterDamping,z:error.z*BEAM_CFG.clusterSpring-velocity.z*BEAM_CFG.clusterDamping},BEAM_CFG.clusterMaxImpulse);
  // The body-vortex scheduler runs earlier in the tick. Clear its velocity contribution so beam ownership is exclusive.
  try{cluster.clearVelocity()}catch{}
  try{cluster.applyImpulse(impulse)}catch{}
  try{setClusterPullOwner(cluster,"beam",source.entity.id);markClusterPulled(cluster);syncGluedChildren(cluster)}catch{}
  return true;
};

const rotateCommanded=(source:Entity,target:Entity):void=>{
  if(source.typeId!=="decayed:commanded_wither"||target.typeId==="decayed:cluster"||dist(source.location,target.location)>=BEAM_CFG.commandedRotateDistance)return;
  try{const rotation=source.getRotation(),delta=sub(target.location,source.location),targetYaw=Math.atan2(-delta.x,delta.z)*180/Math.PI;source.setRotation({x:45,y:rotation.y+wrap180(targetYaw-rotation.y)*BEAM_CFG.commandedRotateAlpha})}catch{}
};

const updateAttackTarget=(state:BeamLock):void=>{
  if(!valid(state.source)||!valid(state.entity))return;const current=attackTargets.get(state.source.id);
  if(!valid(current)||dist(state.entity.location,state.source.location)<dist(current.location,state.source.location))attackTargets.set(state.source.id,state.entity);
};

const refreshHits=(sources:BeamSourceData[]):void=>{
  for(const source of sources){
    for(const hit of getBeamHits(source)){
      const lock=beamLocks.get(hit.entity.id);
      if(lock&&lock.source.id!==source.entity.id&&valid(lock.source))continue;
      if(!lock)captureBeamLock(hit.entity,source.entity,source.origin,source.direction,pointOnRay(source.origin,source.direction,hit.t));
      const state=beamLocks.get(hit.entity.id);if(state&&state.source.id===source.entity.id){state.lastHitTick=system.currentTick;if(state.entity.typeId!=="decayed:cluster")state.beamT=hit.t}
    }
  }
};

export const tickBeamController=():void=>{
  const sources=collectBeamSources(),byId=new Map(sources.map(source=>[source.entity.id,source]));attackTargets.clear();refreshHits(sources);
  for(const [id,state] of [...beamLocks]){
    const source=byId.get(state.source.id),entity=state.entity;if(!source||!valid(entity)||entity.dimension.id!==source.entity.dimension.id){releaseLock(id);continue}
    if(system.currentTick-state.lastHitTick>BEAM_CFG.lockGraceTicks){const held=insideBeam(source,entity,BEAM_CFG.releaseRadiusScale);if(!held.inside){releaseLock(id);continue}}
    const current=entity.location;if(dist(current,state.lastLocation)>BEAM_CFG.teleportEscapeDistance){releaseLock(id,BEAM_CFG.escapeCooldownTicks);continue}
    const sourceDelta=sub(source.origin,state.lastSource);if(mag(sourceDelta)>BEAM_CFG.sourceTeleportReleaseDistance){releaseLock(id);continue}
    let alive=true;
    if(entity instanceof Player)alive=applyPlayerPull(entity,state,source.origin,sourceDelta);
    else if(entity.typeId==="decayed:cluster")alive=applyClusterPull(entity,state,source);
    else applyEntityPull(entity,source.origin);
    if(!alive){if(valid(entity)&&entity.typeId==="decayed:cluster")releaseLock(id,BEAM_CFG.clusterReleaseCooldownTicks);else releaseLock(id,BEAM_CFG.escapeCooldownTicks);continue}
    rotateCommanded(source.entity,entity);updateAttackTarget(state);state.lastLocation={...current};state.lastSource={...source.origin};
  }
  for(const [id,until] of escapeCooldowns)if(system.currentTick>=until)escapeCooldowns.delete(id);
};

export const getBeamLockCount=():number=>beamLocks.size;
export const getClusterBeamLockCount=():number=>{let count=0;for(const state of beamLocks.values())if(state.entity.typeId==="decayed:cluster")count++;return count};

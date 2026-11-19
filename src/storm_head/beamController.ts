import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { canPullCatalystCluster } from "../clusters/clusterPull.js";
import {clusterVortexOwner} from "../clusters/clusterConsumer.js";
import { isCatalystState } from "../core/stormIdentity.js";
import { beamIntersectsBounds,playerBeamIntersectsBounds } from "./beamShape.js";
import { STORM_HEAD_OWNER,stormHeadOwner,commandedHeadOwner,isCommandedHead } from "./commandedHeads.js";
import { feedAbsorbedEntity } from "./absorption.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { CLUSTER_WATCHDOG_LIMITS_ENABLED } from "../core/Scheduler.js";
import { Player, system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { markClusterActivated, markClusterPulled, setClusterPullOwner, syncGluedChildren } from "../clusters/clusterData.js";
import { cache } from "../clusters/cache.js";
import { BEAM_CFG,BEAM_RUNTIME_TUNING } from "./config.js";
import { add, clamp, clampMagnitude, closestRayT, cross, dist, dot, lerp, mag, mul, normalize, pointOnRay, sub, wrap180 } from "./math.js";
import { attackTargets, beamLocks, beamForceModes,outageStates,escapeCooldowns, headBindings, headStates } from "./state.js";
import type { BeamLock } from "./state.js";
import { sicknessExposure } from "../biology/exposure.js";
import {angerEndermanAtStorm} from "../systems/endermanStormAnger.js";
import {withSicknessOverlay} from "../biology/sicknessOverlay.js";
import { beamOrigin,beamDirection,isHeadActive,canBeamTarget, collectBeamSources, isSurvival, makeBeamSource, targetPoint } from "./source.js";
import type { BeamSourceData } from "./source.js";

const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch(error){reportCaughtError("storm_head/beamController","return !!entity?.isValid at source line 11",error);return false}};
const setBool=(entity:Entity,id:string,value:boolean):void=>{try{(countRuntimeOperation("propertyWrites"),entity.setProperty(id as never,value))}catch(error){reportCaughtError("storm_head/beamController","entity.setProperty(id as never,value) at source line 12",error);}};
const BEAM_OVERLAY_ENTER="§o§u§t§l§i§n§e",BEAM_OVERLAY_EXIT_LONG="§o§u§t§l§i§n§e§n§d",BEAM_OVERLAY_EXIT_SHORT="§o§u§t§l§i§n§e§n§e§d";
const showBeamOverlay=(player:Player):void=>{if(!BEAM_RUNTIME_TUNING.playerEffects)return;try{player.onScreenDisplay.setTitle(BEAM_OVERLAY_ENTER)}catch(error){reportCaughtError("storm_head/beamController","show player beam overlay",error)}};
const hideBeamOverlay=(player:Player,elapsed:number):void=>{try{player.onScreenDisplay.setTitle(elapsed>100?BEAM_OVERLAY_EXIT_LONG:elapsed>30?BEAM_OVERLAY_EXIT_SHORT:"§")}catch(error){reportCaughtError("storm_head/beamController","hide player beam overlay",error)}};
const sourceSlices=new Map<string,number>();
let sourceScanCursor=0,clusterLockCursor=0,entityLockCursor=0,playerCursor=0;
const ACQUISITION_CANDIDATE_LIMIT=64,CLUSTER_BEAM_LOCKS_PER_TICK=96,ORBIT_COS=Math.cos(0.22),ORBIT_SIN=Math.sin(0.22);
const ACQUISITION_EXCLUDED_TYPES=["minecraft:wither","minecraft:falling_block","minecraft:armor_stand","minecraft:ender_dragon","decayed:storm_head","decayed:wither_storm","decayed:primed_formidibomb","decayed:skybox","misc:dark_sky","misc:sky","misc:sky_ambient","decayed:firework_bundle","misc:beam","misc:crystal","misc:raycast"];
const MOUTH_SWALLOW_DISTANCE=3.8,MOUTH_PREWARM_DISTANCE=14.0,MOUTH_SWALLOW_DWELL_TICKS=10;
type DwellBeamLock=BeamLock&{mouthDwellTicks?:number;prewarmedAt?:number};
export interface BeamMouthSwallowCallbacks{canSwallow:(player:Player,owner:Entity)=>boolean;onApproach?:(player:Player,owner:Entity)=>void;swallow:(player:Player,owner:Entity)=>void;}
let beamMouthSwallowCallbacks:BeamMouthSwallowCallbacks|undefined;
export const registerBeamMouthSwallow=(callbacks:BeamMouthSwallowCallbacks):void=>{beamMouthSwallowCallbacks=callbacks;};

export const beamRadiusAt=(source:BeamSourceData,t:number):number=>{
  const length=Math.max(.001,source.length),d=clamp(t,0,length);return source.radius+(source.endRadius-source.radius)*(d/length);
};

const insideBeam=(source:BeamSourceData,entity:Entity,radiusScale=1,margin=0):{inside:boolean;t:number}=>{
  const point=targetPoint(entity),t=closestRayT(point,source.origin,source.direction),bounds=typeof entity.getAABB==="function"?entity.getAABB():{center:point,extent:{x:0,y:0,z:0}};
  if(entity instanceof Player)return{inside:playerBeamIntersectsBounds(source,bounds,radiusScale>1),t:clamp(t,0,source.length)};
  return{inside:beamIntersectsBounds(source,{center:bounds.center,extent:{x:bounds.extent.x+margin,y:bounds.extent.y+margin,z:bounds.extent.z+margin}},radiusScale),t:clamp(t,0,source.length)};
};

export const getBeamHits=(source:BeamSourceData):{entity:Entity;t:number}[]=>{
  const slice=(sourceSlices.get(source.entity.id)??0)%4;sourceSlices.set(source.entity.id,slice+1);const center=pointOnRay(source.origin,source.direction,source.length*(slice+.5)/4),radius=Math.hypot(source.length/8,source.endRadius,source.endHeight??source.endRadius)+8;
  let entities:Entity[]=[];try{entities=(countRuntimeOperation("entityQueries"),source.entity.dimension.getEntities({location:center,maxDistance:radius,closest:ACQUISITION_CANDIDATE_LIMIT,excludeFamilies:["wither_storm","main_wither_storm"],excludeTypes:ACQUISITION_EXCLUDED_TYPES,excludeTags:["decayed:tractor_locked"]}))}catch(error){reportCaughtError("storm_head/beamController","query bounded beam candidates",error);return[]}
  const hits:{entity:Entity;t:number}[]=[];
  for(const entity of entities){if(!canBeamTarget(source.entity,entity))continue;const hit=insideBeam(source,entity);if(hit.inside)hits.push({entity,t:hit.t})}
  for(const hit of hits)if(hit.entity.typeId==="minecraft:enderman")angerEndermanAtStorm(hit.entity,bodyForBeam(source.entity));
  hits.sort((a,b)=>a.t-b.t);return hits;
};

const setLockMetadata=(entity:Entity,source:Entity,locked:boolean):void=>{
  try{
    if(locked){if(!entity.hasTag("decayed:tractor_locked"))entity.addTag("decayed:tractor_locked");if(!entity.hasTag("absorbed"))entity.addTag("absorbed");(countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty("decayed:tractor_lock_source",source.id));(countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty("headAbsorbId",source.id))}
    else{if(entity.hasTag("decayed:tractor_locked"))entity.removeTag("decayed:tractor_locked");if(entity.hasTag("absorbed"))entity.removeTag("absorbed");(countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty("decayed:tractor_lock_source",undefined));(countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty("headAbsorbId",undefined))}
  }catch(error){reportCaughtError("storm_head/beamController","if(locked){if(!entity.hasTag(\"decayed:tractor_locked\"))entity.addTag(\"decayed:tractor_locked\");if(!entity.hasTag(\"absorbed\"))entity.addTag(\" at source line 36",error);}
  if(entity instanceof Player){setBool(entity,"decayed:is_on_beam",locked);setBool(entity,"decayed:is_beamed",locked)}
};

const playerFalls=new Map<string,{player:Player;until:number;releasedTick?:number;penaltyUntil:number}>();
const protectPlayer=(player:Player):void=>{
  const previous=playerFalls.get(player.id);playerFalls.set(player.id,{player,until:system.currentTick+BEAM_CFG.playerFallProtectionTicks,penaltyUntil:previous?.penaltyUntil??0});
  player.addTag("decayed:beam_no_fall_damage");
};
const releasePlayer=(player:Player,escaped:boolean):void=>{
  const record=playerFalls.get(player.id);if(!record)return;record.releasedTick=system.currentTick;record.until=system.currentTick+BEAM_CFG.playerFallProtectionTicks;
  if(isSurvival(player))try{player.addEffect("wither",60,{amplifier:0,showParticles:false});}catch(error){reportCaughtError("storm_head/beamController","apply beam release Wither",error);}
  if(escaped&&isSurvival(player)&&system.currentTick>=record.penaltyUntil)try{const health=player.getComponent("minecraft:health");if(health&&health.currentValue>0){health.setCurrentValue(health.currentValue*.5);record.penaltyUntil=system.currentTick+BEAM_CFG.playerFallPenaltyCooldown}}catch(error){reportCaughtError("storm_head/beamController","apply one-time beam escape penalty",error,{cooldownTicks:100})}
};
const tickPlayerFalls=():void=>{
  for(const player of (cache.players??[]).slice(0,128))if(valid(player)&&!playerFalls.has(player.id)&&!beamLocks.has(player.id)&&player.hasTag("decayed:beam_no_fall_damage"))player.removeTag("decayed:beam_no_fall_damage");
  for(const [id,record] of playerFalls){if(!valid(record.player)){playerFalls.delete(id);continue}
    if(beamLocks.has(id)){record.until=system.currentTick+BEAM_CFG.playerFallProtectionTicks;continue}
    if(system.currentTick>=record.until||(record.releasedTick!==undefined&&system.currentTick-record.releasedTick>2&&record.player.isOnGround))record.player.removeTag("decayed:beam_no_fall_damage");
    if(system.currentTick>=Math.max(record.until,record.penaltyUntil))playerFalls.delete(id);
  }
};
const releaseLock=(id:string,cooldown=0,escaped=false):void=>{
  const state=beamLocks.get(id);if(!state)return;beamLocks.delete(id);
  // A successful absorption invalidates the entity before the lock is released.
  // Never touch metadata on that stale handle.
  if(valid(state.entity)){
    if(state.entity instanceof Player){releasePlayer(state.entity,escaped);hideBeamOverlay(state.entity,Math.max(0,system.currentTick-state.capturedTick))}
    setLockMetadata(state.entity,state.source,false);
    if(state.entity instanceof Player)try{state.entity.runCommand("camerashake stop @s")}catch(error){reportCaughtError("storm_head/beamController","stop player beam camerashake",error);}
    if(state.entity.typeId==="decayed:cluster")try{const body=valid(state.source)?bodyForBeam(state.source):state.ownerId?cache.stormDragonDataById?.get(state.ownerId)?.entity:undefined,owner=body&&clusterVortexOwner(body);setClusterPullOwner(state.entity,"vortex",owner?.id??state.ownerId)}catch(error){reportCaughtError("storm_head/beamController","clear released cluster beam owner",error);}
  }
  if(cooldown>0)escapeCooldowns.set(id,system.currentTick+cooldown);
};

export const releaseBeamLock=(entity:Entity,cooldown=true):void=>releaseLock(entity.id,cooldown?BEAM_CFG.escapeCooldownTicks:0);
export const releaseBeamLocksForSource=(source:Entity):void=>{for(const [id,state] of beamLocks)if(state.source.id===source.id)releaseLock(id)};
export const isBeamLocked=(entity:Entity):boolean=>beamLocks.has(entity.id);
export const isBeamEscapeCooling=(entity:Entity):boolean=>(escapeCooldowns.get(entity.id)??0)>system.currentTick;

export const captureBeamLock=(entity:Entity,source:Entity,origin?:Vector3,direction?:Vector3,endPoint?:Vector3,clusterMargin:number=BEAM_CFG.clusterCaptureMargin):boolean=>{
  if(beamLocks.size>=BEAM_RUNTIME_TUNING.maxClusters&&!beamLocks.has(entity.id))return false;
  if(!valid(entity)||!valid(source)||!canBeamTarget(source,entity)||isBeamEscapeCooling(entity))return false;
  const sourceData=makeBeamSource(source);if(!sourceData)return false;
  const existing=beamLocks.get(entity.id);
  if(existing&&valid(existing.source)){if(existing.source.id===source.id)existing.lastHitTick=system.currentTick;return existing.source.id===source.id}
  if(existing)releaseLock(entity.id);
  const owner=bodyForBeam(source);if(entity.typeId==="decayed:cluster"&&owner&&!canPullCatalystCluster(entity,owner))return false;
  const o=origin??sourceData.origin,d=normalize(direction??sourceData.direction),point=endPoint??targetPoint(entity),location={...entity.location},lockPoint=entity.typeId==="decayed:cluster"?location:point,rawT=closestRayT(lockPoint,o,d);
  if(entity.typeId==="decayed:cluster"&&!insideBeam(sourceData,entity,1,Math.min(6,Math.max(0,clusterMargin))).inside)return false;
  const t=clamp(rawT,0,sourceData.length);
  if(entity instanceof Player&&rawT>sourceData.length){
    const delta=sub(point,o),distance=mag(delta);
    try{if(distance>.5&&(countRuntimeOperation("raycasts"),source.dimension.getBlockFromRay(o,normalize(delta),{maxDistance:distance-.5,includePassableBlocks:false,includeLiquidBlocks:false})))return false;}catch(error){reportCaughtError("storm_head/beamController","validate player pickup beyond beam endpoint",error);return false;}
  }
  const state:DwellBeamLock={entity,source,beam:entity instanceof Player?sourceData:undefined,ownerId:bodyForBeam(source)?.id,beamT:t,initialBeamT:t,capturedTick:system.currentTick,lastHitTick:system.currentTick,lastMoveTick:system.currentTick,lastLocation:location,lastSource:{...o},manualTicks:0,lastFeedbackTick:0,mouthDwellTicks:0};
  beamLocks.set(entity.id,state);if(entity.typeId==="decayed:cluster")(countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty("decayed:beam_body_owner",state.ownerId));setLockMetadata(entity,source,true);
  if(entity.typeId==="minecraft:enderman")angerEndermanAtStorm(entity,owner);
  sicknessExposure.add(entity,100,"beam",source);
  if(entity instanceof Player&&isSurvival(entity)){protectPlayer(entity);showBeamOverlay(entity);try{entity.playSound("mob.wither_storm.tractor_beam.activate",{volume:.7})}catch(error){reportCaughtError("storm_head/beamController","play capture feedback",error)}}
  if(entity.typeId==="decayed:cluster")try{setClusterPullOwner(entity,"beam",source.id)}catch(error){reportCaughtError("storm_head/beamController","setClusterPullOwner(entity,\"beam\",source.id) at source line 61",error);}
  return true;
};

export const relockGeneratedCluster=(entity:Entity,original:Entity,sources:BeamSourceData[]):boolean=>{
  const existing=beamLocks.get(entity.id);
  if(existing&&valid(existing.source)&&makeBeamSource(existing.source))return true;
  if(existing)releaseLock(entity.id);
  const saved=(countRuntimeOperation("dynamicReads"),entity.getDynamicProperty("decayed:beam_body_owner")),owner=typeof saved==="string"?saved:valid(original)?bodyForBeam(original)?.id:undefined;
  const compatible=(source:BeamSourceData):boolean=>source.entity.dimension.id===entity.dimension.id&&(!owner||bodyForBeam(source.entity)?.id===owner);
  const originalSource=valid(original)?makeBeamSource(original):undefined;
  if(originalSource&&compatible(originalSource)&&captureBeamLock(entity,original,undefined,undefined,undefined,6))return true;
  let best:BeamSourceData|undefined,distance=Infinity;
  for(const source of sources.slice(0,32)){
    if(source.entity.id===original.id||!compatible(source)||!insideBeam(source,entity,1,6).inside)continue;
    const t=clamp(closestRayT(entity.location,source.origin,source.direction),0,source.length),gap=Math.max(0,dist(entity.location,pointOnRay(source.origin,source.direction,t))-beamRadiusAt(source,t));
    if(gap<distance){best=source;distance=gap}
  }
  return !!best&&captureBeamLock(entity,best.entity,undefined,undefined,undefined,6);
};

const playerOverride=(player:Player):boolean=>{
  try{const move=player.inputInfo.getMovementVector();if(Math.hypot(move.x,move.y)>=BEAM_CFG.manualEscapeInput)return true}catch(error){reportCaughtError("storm_head/beamController","const move=player.inputInfo.getMovementVector();if(Math.hypot(move.x,move.y)>=BEAM_CFG.manualEscapeInput)return true at source line 66",error);}
  try{return player.isJumping}catch(error){reportCaughtError("storm_head/beamController","return player.isJumping at source line 67",error);return false}
};

const feedbackPlayer=(player:Player,state:BeamLock):void=>{
  if(system.currentTick-state.lastFeedbackTick<BEAM_CFG.playerFeedbackInterval)return;state.lastFeedbackTick=system.currentTick;
  const progress=clamp(state.manualTicks/Math.max(1,BEAM_CFG.manualEscapeTicks),0,1);
  try{player.onScreenDisplay.setActionBar(withSicknessOverlay(player,BEAM_CFG.playerFeedbackText))}catch(error){reportCaughtError("storm_head/beamController","show beam feedback and sickness overlay",error);}
  try{player.runCommand(`camerashake add @s ${(0.025+progress*0.085).toFixed(3)} 2.45 positional`)}catch(error){reportCaughtError("storm_head/beamController","player.runCommand(`camerashake add @s ${(0.025+progress*0.085).toFixed(3)} 2.45 positional`) at source line 74",error);}
};

const sourceFollow=(sourceDelta:Vector3):Vector3=>clampMagnitude(mul(sourceDelta,BEAM_CFG.sourceFollowPlayer),BEAM_CFG.sourceFollowMaxImpulse);
const orbitBasis=(direction:Vector3,state:BeamLock):{u:Vector3;v:Vector3}=>{
  const previous=state.orbitBasisU,projected=previous?sub(previous,mul(direction,dot(previous,direction))):undefined;
  const ref=Math.abs(direction.y)>.92?{x:1,y:0,z:0}:{x:0,y:1,z:0},u=projected&&mag(projected)>.01?normalize(projected):normalize(cross(ref,direction));
  state.orbitBasisU=u;return{u,v:normalize(cross(direction,u))};
};
const bodyForBeam=(source:Entity):Entity|undefined=>{
  if(isCatalystState(source))return valid(source)?source:undefined;
  if(isCommandedHead(source))return commandedHeadOwner(source);
  if(typeof (countRuntimeOperation("dynamicReads"),source.getDynamicProperty(STORM_HEAD_OWNER))==="string")return stormHeadOwner(source);
  const stormId=headBindings.get(source.id)??headStates.get(source.id)?.stormId,linked=stormId?(cache.stormDragonDataById?.get(stormId)?.entity??(cache.dragons??[]).find(d=>d.id===stormId)):undefined;
  if(valid(linked)&&linked.dimension.id===source.dimension.id)return linked;
  if(stormId)return undefined;const candidates=(cache.mainStormDragons??[]).filter(body=>valid(body)&&body.dimension.id===source.dimension.id);if(candidates.length===1){headBindings.set(source.id,candidates[0].id);return candidates[0]}return undefined;
};

const applyPlayerPull=(player:Player,state:BeamLock,source:BeamSourceData,sourceDelta:Vector3):boolean=>{
  if(!isSurvival(player))return false;
  const manual=playerOverride(player);state.manualTicks=manual?state.manualTicks+1:Math.max(0,state.manualTicks-1);feedbackPlayer(player,state);
  if(state.manualTicks>=BEAM_CFG.manualEscapeTicks)return false;
  let velocity:Vector3={x:0,y:0,z:0};try{velocity=player.getVelocity()}catch(error){reportCaughtError("storm_head/beamController","velocity=player.getVelocity() at source line 83",error);}
  const ramp=clamp((system.currentTick-state.capturedTick)/BEAM_CFG.playerRampTicks,0,1),strength=.25+.75*ramp*ramp*(3-2*ramp);
  const center=source.entity.location,point=typeof player.getAABB==="function"?player.getAABB().center:targetPoint(player),error=sub(center,point),distance=mag(error);
  const direction=distance>.001?mul(error,1/distance):{x:0,y:0,z:0},speed=Math.min(BEAM_CFG.playerMaxSpeed,Math.max(BEAM_CFG.playerNearSpeed,distance*BEAM_CFG.playerSpring))*strength;
  const desired=mul(direction,speed),follow=sourceFollow(sourceDelta),limit=BEAM_CFG.playerMaxImpulse*(manual?BEAM_CFG.playerManualPullScale:1);
  const impulse=clampMagnitude(add({x:(desired.x-velocity.x)*BEAM_CFG.playerDamping,y:(desired.y-velocity.y)*BEAM_CFG.playerDamping+BEAM_CFG.playerGravityCompensation,z:(desired.z-velocity.z)*BEAM_CFG.playerDamping},follow),limit);

  try{player.applyImpulse(impulse)}catch(error){reportCaughtError("storm_head/beamController","player.applyImpulse(impulse) at source line 86",error);}return true;
};

const applyEntityPull=(entity:Entity,target:Vector3,source:Entity):boolean=>{
  let velocity:Vector3={x:0,y:0,z:0};try{velocity=entity.getVelocity()}catch(error){reportCaughtError("storm_head/beamController","velocity=entity.getVelocity() at source line 90",error);}
  const error=sub(target,entity.location),length=mag(error);
  if(length<=BEAM_CFG.entityAbsorbDistance){
    try{const owner=bodyForBeam(source);entity.remove();if(owner?.isValid){feedAbsorbedEntity(owner)}return false}catch(error){reportCaughtError("storm_head/beamController","consume captured non-player entity",error,{cooldownTicks:40,details:{entityId:entity.id,typeId:entity.typeId}});return true}
  }
  if(length<0.001)return true;
  const direction=mul(error,1/length),speed=length<=BEAM_CFG.entityNearDistance?BEAM_CFG.entityNearSpeed:BEAM_CFG.entitySpeed;
  const desired=mul(direction,speed),impulse=clampMagnitude({x:desired.x-velocity.x*BEAM_CFG.entityVelocityDamping,y:desired.y-velocity.y*BEAM_CFG.entityVelocityDamping,z:desired.z-velocity.z*BEAM_CFG.entityVelocityDamping},BEAM_CFG.entityMaxImpulse);
  try{entity.applyImpulse(impulse)}catch(error){reportCaughtError("storm_head/beamController","entity.applyImpulse(impulse) at source line 94",error);}
  return true;
};

type ClusterPullResult={active:boolean;handoff?:Entity};
const applyClusterPull=(cluster:Entity,state:BeamLock,source:BeamSourceData):ClusterPullResult=>{
  const dt=clamp(system.currentTick-state.lastMoveTick,0,4),location=cluster.location,projectedT=closestRayT(location,source.origin,source.direction),currentT=clamp(projectedT,0,source.length);
  if(dist(location,source.origin)<=BEAM_CFG.clusterHandoffDistance){const body=bodyForBeam(source.entity),owner=body&&clusterVortexOwner(body);if(owner)return{active:false,handoff:owner}}
  const currentAxis=pointOnRay(source.origin,source.direction,currentT),radial=sub(location,currentAxis),radialDistance=mag(radial),currentLimit=beamRadiusAt(source,currentT)*.9,outside=projectedT<0||projectedT>source.length||radialDistance>currentLimit;
  const near=1-clamp(state.beamT/BEAM_CFG.clusterNearDistance,0,1),shrink=lerp(BEAM_CFG.clusterBeamShrinkFar,BEAM_CFG.clusterBeamShrinkNear,near)*(outside?BEAM_CFG.clusterOutsideAxialScale:1)*dt;
  state.beamT=Math.max(0,Math.min(state.beamT,currentT,source.length)-shrink);
  const axis=pointOnRay(source.origin,source.direction,state.beamT),basis=orbitBasis(source.direction,state),localRadius=beamRadiusAt(source,state.beamT);
  let target:Vector3;
  if(outside){
    const boundary=Math.max(.08,localRadius*.82),radialDirection=radialDistance>.001?mul(radial,1/radialDistance):basis.u;
    state.orbitX=undefined;state.orbitY=undefined;state.orbitRadius=Math.min(state.orbitRadius??boundary,boundary);target=add(axis,mul(radialDirection,boundary));
  }else{
    const radiusLimit=localRadius*.72,tighten=clamp((state.beamT-BEAM_CFG.clusterHandoffDistance)/Math.max(1,BEAM_CFG.clusterNearDistance-BEAM_CFG.clusterHandoffDistance),.12,1);
    if(state.orbitX===undefined||state.orbitY===undefined){state.orbitX=radialDistance>.05?dot(radial,basis.u)/radialDistance:1;state.orbitY=radialDistance>.05?dot(radial,basis.v)/radialDistance:0;state.orbitRadius=Math.min(radiusLimit,Math.max(.12,radialDistance||.6));state.orbitSign=((cluster.id.length+source.entity.id.length)&1)?1:-1}
    for(let i=0;i<dt;i++){const x:number=state.orbitX!,y:number=state.orbitY!,sign=state.orbitSign??1;state.orbitX=x*ORBIT_COS-y*ORBIT_SIN*sign;state.orbitY=x*ORBIT_SIN*sign+y*ORBIT_COS}
    const wanted=Math.min(radiusLimit,Math.max(.12,radiusLimit*tighten));state.orbitRadius=Math.min(radiusLimit,lerp(state.orbitRadius??wanted,wanted,Math.min(1,.16*Math.max(1,dt))));
    target=add(axis,add(mul(basis.u,state.orbitX!*state.orbitRadius),mul(basis.v,state.orbitY!*state.orbitRadius)));
  }
  const step=clampMagnitude(sub(target,location),BEAM_CFG.clusterBeamMaxStep*Math.max(1,dt)),next=add(location,step);
  cluster.teleport(next,{checkForBlocks:false,keepVelocity:false});cluster.clearVelocity();markClusterPulled(cluster);syncGluedChildren(cluster);
  return{active:true};
};

const updateAttackTarget=(state:BeamLock):void=>{
  if(!valid(state.source)||!valid(state.entity)||state.entity.typeId==="decayed:cluster")return;const current=attackTargets.get(state.source.id),currentLock=current?beamLocks.get(current.id):undefined;
  // Keep the same aim target while its lock is alive. Re-selecting the nearest lock
  // every tick made the rendered head snap between nearby mobs.
  if(valid(current)&&current.typeId!=="decayed:cluster"&&currentLock?.source.id===state.source.id)return;
  attackTargets.set(state.source.id,state.entity);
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

/** Advances existing locks every tick without performing a radius query per beam source. */
const tickBeamLocksFiltered=(clustersOnly:boolean|undefined):void=>{
  const sources=collectBeamSources(),byId=new Map(sources.map(source=>[source.entity.id,source])),entries=[...beamLocks];
  let work=entries;
  if(clustersOnly===true&&entries.length){
    work=[];const start=clusterLockCursor%entries.length;let scanned=0,limit=CLUSTER_WATCHDOG_LIMITS_ENABLED?CLUSTER_BEAM_LOCKS_PER_TICK:entries.length;
    while(scanned<entries.length&&work.length<limit){const entry=entries[(start+scanned)%entries.length];scanned++;if(entry[1].entity.typeId==="decayed:cluster")work.push(entry)}
    clusterLockCursor=(start+scanned)%entries.length;
  }else if(clustersOnly===true)clusterLockCursor=0;
  else if(clustersOnly===false){const nonPlayers=entries.filter(([,s])=>s.entity.typeId!=="decayed:cluster"&&!(s.entity instanceof Player));work=entries.filter(([,s])=>s.entity instanceof Player);for(let i=0,n=Math.min(96,nonPlayers.length);i<n;i++)work.push(nonPlayers[(entityLockCursor++)%nonPlayers.length])}
  for(const [id,state] of work){
    try{
      if(state.lastMoveTick===system.currentTick)continue;
      const entity=state.entity;let source=byId.get(state.source.id);
      if(!valid(entity)||!valid(state.source)||entity.dimension.id!==state.source.dimension.id){releaseLock(id);continue;}
      if(entity instanceof Player){
        const forced=beamForceModes.get(state.source.id),disabled=!BEAM_RUNTIME_TUNING.enabled||!isHeadActive(state.source)||state.source.hasTag("disabled_beam")||state.source.hasComponent("minecraft:is_sheared")||forced==="off"||(forced!=="on"&&(outageStates.get(state.source.id)?.disabledUntil??0)>system.currentTick);
        if(disabled){releaseLock(id,BEAM_CFG.escapeCooldownTicks);continue;}
        source??=makeBeamSource(state.source);
        if(source){state.beam=source;state.missingSince=undefined;}
        else{state.missingSince??=system.currentTick;if(state.beam&&system.currentTick-state.missingSince<8)source={...state.beam,origin:beamOrigin(state.source),direction:beamDirection(state.source)};}
      }
      if(!source){releaseLock(id,entity instanceof Player?BEAM_CFG.escapeCooldownTicks:0);continue;}
      const cluster=entity.typeId==="decayed:cluster";if(clustersOnly!==undefined&&cluster!==clustersOnly)continue;
      if((entity instanceof Player&&(entity.getComponent("minecraft:health")?.currentValue??1)<=0)||!canBeamTarget(source.entity,entity)){releaseLock(id);continue}
      if(entity instanceof Player){
        const held=dist(targetPoint(entity),source.entity.location)<4||insideBeam(source,entity,1.8,BEAM_CFG.playerReleaseMargin).inside;
        if(held)state.outsideSince=undefined;else state.outsideSince??=system.currentTick;
        if(state.outsideSince!==undefined&&system.currentTick-state.outsideSince>=BEAM_CFG.playerEscapeGraceTicks){releaseLock(id,BEAM_CFG.escapeCooldownTicks,true);continue}
      }else if(!cluster&&system.currentTick-state.lastHitTick>BEAM_CFG.lockGraceTicks){const held=insideBeam(source,entity,BEAM_CFG.releaseRadiusScale);if(!held.inside){releaseLock(id);continue}}
      if(!cluster&&dist(entity.location,state.lastLocation)>BEAM_CFG.teleportEscapeDistance){releaseLock(id,BEAM_CFG.escapeCooldownTicks);continue}
      const sourceDelta=sub(source.origin,state.lastSource);if(mag(sourceDelta)>BEAM_CFG.sourceTeleportReleaseDistance){releaseLock(id);continue}
      let alive=true,handoff:Entity|undefined;
      if(entity instanceof Player)alive=applyPlayerPull(entity,state,source,sourceDelta);
      else if(entity.typeId==="decayed:cluster"){const result=applyClusterPull(entity,state,source);alive=result.active;handoff=result.handoff}
      else alive=applyEntityPull(entity,source.origin,source.entity);
      if(handoff){releaseLock(id,80);if(valid(entity)){markClusterActivated(entity);setClusterPullOwner(entity,"vortex",handoff.id)}continue}
      if(!alive){if(valid(entity)&&entity.typeId==="decayed:cluster")releaseLock(id,BEAM_CFG.clusterReleaseCooldownTicks);else releaseLock(id,BEAM_CFG.escapeCooldownTicks,entity instanceof Player&&state.manualTicks>=BEAM_CFG.manualEscapeTicks);continue}
      if(entity instanceof Player){
        const dwellState=state as DwellBeamLock;
        const mouthDist=Math.min(dist(targetPoint(entity),source.entity.location),dist(entity.location,source.entity.location));
        if(mouthDist<=MOUTH_PREWARM_DISTANCE&&beamMouthSwallowCallbacks?.onApproach&&(dwellState.prewarmedAt===undefined||system.currentTick-dwellState.prewarmedAt>=60)){
          const owner=bodyForBeam(source.entity);
          if(owner&&beamMouthSwallowCallbacks.canSwallow(entity,owner)){dwellState.prewarmedAt=system.currentTick;beamMouthSwallowCallbacks.onApproach(entity,owner);}
        }
        if(mouthDist<=MOUTH_SWALLOW_DISTANCE){
          const nextDwell=(dwellState.mouthDwellTicks??0)+1;
          dwellState.mouthDwellTicks=nextDwell;
          if(nextDwell>=MOUTH_SWALLOW_DWELL_TICKS&&beamMouthSwallowCallbacks){
            const owner=bodyForBeam(source.entity);
            if(owner&&beamMouthSwallowCallbacks.canSwallow(entity,owner)){
              dwellState.mouthDwellTicks=0;
              releaseLock(id,0,false);
              beamMouthSwallowCallbacks.swallow(entity,owner);
              continue;
            }
          }
        }else{
          dwellState.mouthDwellTicks=0;
        }
      }
      updateAttackTarget(state);state.lastLocation={...entity.location};state.lastSource={...source.origin};state.lastMoveTick=system.currentTick;
    }catch(error){reportCaughtError("storm_head/beamController","advance beam lock",error,{cooldownTicks:40,details:{entityId:id,sourceId:state.source.id}});if(state.entity instanceof Player&&valid(state.entity)&&valid(state.source)){state.missingSince??=system.currentTick;if(system.currentTick-state.missingSince<8)continue;}releaseLock(id,BEAM_CFG.escapeCooldownTicks)}
  }
  if(clustersOnly!==true){
    tickPlayerFalls();
    for(const [sourceId,target] of attackTargets){const lock=beamLocks.get(target.id);if(!valid(target)||target.typeId==="decayed:cluster"||!lock||lock.source.id!==sourceId)attackTargets.delete(sourceId)}
    for(const [id,until] of escapeCooldowns)if(system.currentTick>=until)escapeCooldowns.delete(id);
  }
};
export const tickBeamLocks=():void=>tickBeamLocksFiltered(undefined);
export const tickBeamEntityLocks=():void=>tickBeamLocksFiltered(false);
export const tickClusterBeamLocks=():void=>tickBeamLocksFiltered(true);

/** Scans a bounded number of sources so acquisition cost is distributed across ticks. */
export const tickBeamAcquisition=(maxSources=1):void=>{
  const sources=collectBeamSources();if(!sources.length){sourceScanCursor=0;sourceSlices.clear();return}
  const live=new Set(sources.map(s=>s.entity.id));for(const id of sourceSlices.keys())if(!live.has(id))sourceSlices.delete(id);
  const players=cache.players??[],pairs=players.length*sources.length;for(let i=0,n=Math.min(128,pairs);i<n;i++){const pair=(playerCursor++)%pairs,player=players[Math.floor(pair/sources.length)],source=sources[pair%sources.length];if(!valid(player)||beamLocks.has(player.id)||isBeamEscapeCooling(player)||player.dimension.id!==source.entity.dimension.id)continue;if(canBeamTarget(source.entity,player)&&insideBeam(source,player).inside)captureBeamLock(player,source.entity)}
  const count=Math.min(sources.length,Math.max(1,Math.floor(maxSources)));
  const selected:BeamSourceData[]=[];for(let i=0;i<count;i++)selected.push(sources[(sourceScanCursor+i)%sources.length]);
  sourceScanCursor=(sourceScanCursor+count)%sources.length;refreshHits(selected);
};

/** Compatibility entry point for commands/tests that explicitly request a full controller tick. */
export const tickBeamController=():void=>{tickBeamAcquisition(Number.MAX_SAFE_INTEGER);tickBeamLocks()};

export const getBeamLockCount=():number=>beamLocks.size;
export const getClusterBeamLockCount=():number=>{let count=0;for(const state of beamLocks.values())if(state.entity.typeId==="decayed:cluster")count++;return count};

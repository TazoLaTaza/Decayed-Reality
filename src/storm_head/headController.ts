import { system, world } from "@minecraft/server";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";
import { getStormDistractionFocus } from "../systems/stormDistraction.js";
import { isStormHuntEligible } from "../systems/stormHuntEligibility.js";
import { HEAD_CFG, HEAD_MODE_OFFSET, HEAD_SEATS } from "./config";
import type { HeadMode, SeatSet, StormGroup } from "./config";
import { clamp, distSq, halfLifeAlpha, hash, lerp, lerpAngle, localToWorld, lookRotation, randomInt, wrap180 } from "./math";
import { attackTargets, carrierStates, explicitHeadTargets, headBindings, headModeOverrides, headStates } from "./state";
import type { HeadState, IdleState } from "./state";
import { anchorFor, currentHeads, currentStormBodies, headGroup, isSeveredPhase, phaseOf, stormGroup } from "./source";

const valid=(entity:Entity|undefined|null):entity is Entity=>{try{return !!entity?.isValid}catch{return false}};
const seatsFor=(phase:string):SeatSet=>phase==="phase5"||phase==="phase5_5"?HEAD_SEATS.hugeDestroyer:phase==="phase_devour"?HEAD_SEATS.devour:isSeveredPhase(phase)?HEAD_SEATS.severed:HEAD_SEATS.destroyer;

const makeIdle=(id:string,tick:number):IdleState=>{const h=hash(id),a=(h&65535)/65535*Math.PI*2,b=((h>>>16)&65535)/65535*Math.PI*2,c=((h>>>8)&65535)/65535*Math.PI*2;return{pitch:HEAD_CFG.idlePitch,yaw:0,targetPitch:HEAD_CFG.idlePitch,targetYaw:0,nextLook:tick,a,b,c}};
const makeHeadState=(head:Entity,target:Vector3,tick:number):HeadState=>{let rotation:Vector2={x:0,y:0};try{rotation=head.getRotation()}catch{}return{entity:head,position:{...target},rotation,idle:makeIdle(head.id,tick),mode:"idle",lastSeen:tick}};

const bindHeads=(heads:Entity[],storms:Entity[]):void=>{
  const grouped:Record<StormGroup,Entity[]>={main:[],s_l:[],s_r:[]},byId=new Map<string,Entity>();
  for(const storm of storms){const group=stormGroup(storm);if(!group)continue;grouped[group].push(storm);byId.set(storm.id,storm)}
  const live=new Set(heads.map(head=>head.id));
  for(const id of [...headBindings.keys()])if(!live.has(id)){headBindings.delete(id);headStates.delete(id);headModeOverrides.delete(id);explicitHeadTargets.delete(id);attackTargets.delete(id)}
  for(const head of heads){
    const group=headGroup(head),existing=headBindings.get(head.id),bound=existing?byId.get(existing):undefined;
    if(bound&&stormGroup(bound)===group&&bound.dimension.id===head.dimension.id&&distSq(bound.location,head.location)<=HEAD_CFG.keepDistance**2)continue;
    let best:Entity|undefined,bestD=Infinity;
    for(const storm of grouped[group]){if(storm.dimension.id!==head.dimension.id)continue;const d=distSq(storm.location,head.location);if(d<bestD){best=storm;bestD=d}}
    if(best&&bestD<=HEAD_CFG.acquireDistance**2)headBindings.set(head.id,best.id);else headBindings.delete(head.id);
  }
};

const carrierFor=(storm:Entity,anchor:Entity,side:boolean,tick:number):{rotation:Vector2;delta:Vector3}=>{
  let raw:Vector2={x:0,y:0};try{raw=storm.getRotation()}catch{}
  let state=carrierStates.get(storm.id);const location=anchor.location;
  if(!state){state={rotation:{...raw},lastAnchor:{...location},lastSeen:tick};carrierStates.set(storm.id,state);return{rotation:state.rotation,delta:{x:0,y:0,z:0}}}
  const delta=state.lastAnchor?{x:location.x-state.lastAnchor.x,y:location.y-state.lastAnchor.y,z:location.z-state.lastAnchor.z}:{x:0,y:0,z:0},alpha=halfLifeAlpha(side?HEAD_CFG.carrierHalfLifeSide:HEAD_CFG.carrierHalfLifeMain);
  state.rotation.y=lerpAngle(state.rotation.y,raw.y,alpha);state.rotation.x=lerp(state.rotation.x,raw.x,alpha);state.lastAnchor={...location};state.lastSeen=tick;return{rotation:state.rotation,delta};
};

const chooseIdleTarget=(state:HeadState,severed:boolean,tick:number):void=>{const idle=state.idle,yawRange=severed?HEAD_CFG.severedYawLimit:HEAD_CFG.idleYawRange;idle.targetYaw=(Math.random()*2-1)*yawRange;idle.targetPitch=severed?28+Math.random()*38:20+Math.random()*48;idle.nextLook=tick+randomInt(severed?HEAD_CFG.severedIdleRethinkMin:HEAD_CFG.idleRethinkMin,severed?HEAD_CFG.severedIdleRethinkMax:HEAD_CFG.idleRethinkMax)};
const idleTarget=(state:HeadState,anchorYaw:number,severed:boolean,tick:number):Vector2=>{const idle=state.idle;if(tick>=idle.nextLook)chooseIdleTarget(state,severed,tick);const alpha=halfLifeAlpha(18);idle.yaw=lerp(idle.yaw,idle.targetYaw,alpha);idle.pitch=lerp(idle.pitch,idle.targetPitch,alpha);const q=tick*(severed?.010:.013),yaw=idle.yaw+Math.sin(q+idle.a)*HEAD_CFG.idleMicroYaw+Math.sin(q*1.61+idle.c)*.8,pitch=idle.pitch+Math.sin(q*1.73+idle.b)*HEAD_CFG.idleMicroPitch,yawLimit=severed?HEAD_CFG.severedYawLimit:HEAD_CFG.yawLimit;return{x:clamp(pitch,severed?HEAD_CFG.severedPitchMin:HEAD_CFG.pitchMin,severed?HEAD_CFG.severedPitchMax:HEAD_CFG.pitchMax),y:wrap180(anchorYaw+clamp(yaw,-yawLimit,yawLimit))}};

const distractionTarget=(head:Entity,storm:Entity):{entity?:Entity;point?:Vector3;fast:boolean}|undefined=>{const explicit=explicitHeadTargets.get(head.id);if(valid(explicit))return{entity:explicit,point:explicit.location,fast:false};if(!isStormHuntEligible(storm))return undefined;const focus=getStormDistractionFocus(storm);if(!focus)return undefined;const h=hash(head.id),spread=focus.kind==="structure"?HEAD_CFG.structureSpread:HEAD_CFG.fireworkSpread,a=(h%6283)/1000;return{point:{x:focus.anchor.x+Math.cos(a)*spread,y:focus.anchor.y+3+((h>>>8)%5),z:focus.anchor.z+Math.sin(a)*spread},fast:focus.kind==="firework"}};
const attackTarget=(head:Entity):{entity?:Entity;point?:Vector3;fast:boolean}|undefined=>{const target=attackTargets.get(head.id);if(!valid(target))return undefined;let fast=false;try{fast=!!target.getComponent("minecraft:type_family")?.hasTypeFamily("rocket")}catch{}let point=target.location;try{const fn=(target as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;if(typeof fn==="function")point=fn.call(target)}catch{}return{entity:target,point,fast}};
const desiredMode=(head:Entity,storm:Entity):{mode:Exclude<HeadMode,"auto">;target?:{entity?:Entity;point?:Vector3;fast:boolean}}=>{const override=headModeOverrides.get(head.id)??"auto",attack=attackTarget(head),tracking=distractionTarget(head,storm);if(override==="attack")return{mode:"attack",target:attack??tracking};if(override==="tracking")return{mode:"tracking",target:tracking??attack};if(override==="idle")return{mode:"idle"};if(attack)return{mode:"attack",target:attack};if(tracking)return{mode:"tracking",target:tracking};return{mode:"idle"}};

const aimTarget=(headPos:Vector3,point:Vector3,anchorYaw:number,severed:boolean):Vector2=>{const raw=lookRotation(headPos,point),yawLimit=severed?HEAD_CFG.severedYawLimit:HEAD_CFG.yawLimit;return{x:clamp(raw.x,severed?HEAD_CFG.severedPitchMin:HEAD_CFG.pitchMin,severed?HEAD_CFG.severedPitchMax:HEAD_CFG.pitchMax),y:wrap180(anchorYaw+clamp(wrap180(raw.y-anchorYaw),-yawLimit,yawLimit))}};
const updateRotation=(state:HeadState,mode:Exclude<HeadMode,"auto">,target:Vector2,fast=false):Vector2=>{const halfLife=mode==="idle"?HEAD_CFG.idleLookHalfLife:fast?HEAD_CFG.fastAttackLookHalfLife:mode==="attack"?HEAD_CFG.attackLookHalfLife:HEAD_CFG.trackingLookHalfLife,alpha=halfLifeAlpha(halfLife);state.rotation.y=lerpAngle(state.rotation.y,target.y,alpha);state.rotation.x=lerp(state.rotation.x,target.x,alpha);state.mode=mode;return state.rotation};
const carryPosition=(state:HeadState,delta:Vector3):void=>{state.position.x+=delta.x;state.position.y+=delta.y;state.position.z+=delta.z};
const updatePosition=(state:HeadState,target:Vector3,side:boolean):Vector3=>{const d2=distSq(state.position,target);if(d2>=HEAD_CFG.positionSnapDistance**2){state.position={...target};return state.position}const alpha=halfLifeAlpha(side?HEAD_CFG.positionHalfLifeSide:HEAD_CFG.positionHalfLifeMain);state.position.x=lerp(state.position.x,target.x,alpha);state.position.y=lerp(state.position.y,target.y,alpha);state.position.z=lerp(state.position.z,target.z,alpha);return state.position};
const seatForMode=(seat:readonly [number,number,number],mode:Exclude<HeadMode,"auto">):readonly [number,number,number]=>{const offset=HEAD_MODE_OFFSET[mode];return[seat[0]+offset[0],seat[1]+offset[1],seat[2]+offset[2]] as const};

export const setHeadMode=(head:Entity,mode:HeadMode):void=>{if(valid(head))headModeOverrides.set(head.id,mode)};
export const setHeadTarget=(head:Entity,target?:Entity):void=>{if(!valid(head))return;if(valid(target))explicitHeadTargets.set(head.id,target);else explicitHeadTargets.delete(head.id)};
export const clearHeadOverrides=():void=>{headModeOverrides.clear();explicitHeadTargets.clear()};

export const tickHeadController=():void=>{
  const storms=currentStormBodies(),heads=currentHeads(),tick=system.currentTick;if(!storms.length||!heads.length)return;bindHeads(heads,storms);
  const headsById=new Map(heads.map(head=>[head.id,head])),byStorm=new Map<string,string[]>();for(const [headId,stormId] of headBindings){if(!headsById.has(headId))continue;const list=byStorm.get(stormId)??[];list.push(headId);byStorm.set(stormId,list)}
  for(const storm of storms){
    const phase=phaseOf(storm),severed=isSeveredPhase(phase),anchor=anchorFor(storm,phase);if(!valid(anchor)||anchor.dimension.id!==storm.dimension.id)continue;
    const side=stormGroup(storm)!=="main",carrier=carrierFor(storm,anchor,side,tick),ids=(byStorm.get(storm.id)??[]).slice().sort(),seats=seatsFor(phase),count=Math.min(HEAD_CFG.maxHeads,ids.length,seats.length);
    for(let index=0;index<count;index++){
      const head=headsById.get(ids[index]);if(!valid(head)||head.dimension.id!==storm.dimension.id)continue;
      const resolved=desiredMode(head,storm),seat=localToWorld(anchor.location,carrier.rotation,seatForMode(seats[index],resolved.mode));let state=headStates.get(head.id);
      if(!state){state=makeHeadState(head,seat,tick);headStates.set(head.id,state)}
      state.entity=head;state.stormId=storm.id;state.lastSeen=tick;carryPosition(state,carrier.delta);
      const position=updatePosition(state,seat,side),desired=resolved.target?.point?aimTarget(position,resolved.target.point,carrier.rotation.y,severed):idleTarget(state,carrier.rotation.y,severed,tick),rotation=updateRotation(state,resolved.mode,desired,resolved.target?.fast??false);
      try{head.teleport(position,{dimension:storm.dimension,checkForBlocks:false,keepVelocity:false,rotation})}catch{}
    }
  }
};

try{world.afterEvents.entitySpawn.subscribe(({entity})=>{if(entity.typeId!=="minecraft:ender_dragon")return;try{if(entity.getComponent("minecraft:skin_id")?.value===10)entity.nameTag="Wither Storm Head"}catch{}})}catch{}

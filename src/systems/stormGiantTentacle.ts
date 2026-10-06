import { ButtonState,EntityDamageCause,GameMode,InputButton,Player,system,world } from "@minecraft/server";
import type { Entity,Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { isStormHostDragon } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleNextTick } from "../core/Scheduler.js";
import { stormTiltFrame } from "../storm_head/orientation.js";
import { awardStormEvolutionPoints } from "../ticking/WitherStormTick_evolution.js";
import { Config } from "../customComponents/config.js";
import { STORM_GIANT } from "./stormGiantConfig.js";
import { GIANT_REST,GIANT_LOWER_BEND_NAMES,encodeGiantFrame,quantizeGiantPose } from "./stormGiantFrame.js";
import type { GiantPose } from "./stormGiantFrame.js";
import { giantArticulation,giantChainVisible,giantDamageStage,giantSelfPenalty,solveGiant } from "./stormGiantRig.js";
import { STORM_GIANT_RIGS } from "./stormGiantRigData.js";
import { stormBodyPenalty } from "./stormBodyConstraint.js";
import { detectGiantSurface,giantLoaded,giantLocationUnavailable,giantOffset,giantPenetration,giantSurfaceValid,giantSweepClear } from "./stormGiantTerrain.js";
import { expireStormAttackExplosions,safeStormAttackBlock,spawnStormAttackExplosions } from "./stormTentacleCombat.js";
import { queueGiantDestruction,runGiantDestruction,STORM_GIANT_EFFECTS } from "./stormGiantImpact.js";
import type { StormAttack,StormAttackSurface } from "./stormTentacleCombat.js";
import { stormCaptureContact,stormSphereMarkers } from "./stormTentacleInteraction.js";
import { clamp,closestTentacleDistalContact,tentacleDistance } from "./proceduralTentacleMath.js";
import { getTentacleActionValues,isTentacleDebugActive,manageTentacle,setTentacleActions,setTentacleFrameBanks,setGiantFramePayload } from "./tentacleControl.js";
import type { TentacleChannel } from "./tentacleControl.js";
import { registerGiantTentacleForce,registerGiantTentacleControl } from "./stormTentacleForce.js";
import { registerStormTentacleReservation,stormTentacleClaimed,stormTentacleMobClaims,stormTentacleVictims } from "./stormTentacleReservations.js";
import { stormInternalTargetReason,STORM_INTERNAL_FAMILIES,STORM_INTERNAL_TYPES } from "./stormTargetEligibility.js";
import { STORM_POSE_PROPERTIES } from "./stormTentaclePose.js";
import { applyTentacleStrike } from "./tentacleStrike.js";
import { renewTentacleGrabShake,tentacleHitParticle } from "./tentacleFeedback.js";
import { TENTACLE_DEFENSE } from "./tentacleDefense.js";
import { GIANT_MOTION,stepGiantMotion } from "./stormGiantTemporal.js";
import { GIANT_DIAGNOSTIC_VERSION,beginGiantProfile,endGiantProfile,giantCount,giantProfile,giantProfileActive,measureGiant,readGiantProfile,readGiantSpikes,clearGiantProfile } from "./stormGiantDiagnostics.js";
import { giantBoneTransform } from "./stormGiantRig.js";
type Chain=ReturnType<typeof giantArticulation>;
type State={collisionContact?:unknown;terrainCache?:{tick:number;surface?:StormAttackSurface;stab?:StormAttackSurface};generation:number;velocity:GiantPose;tickGap:number;updateCount:number;stage?:string;stageSince?:number;solveTick?:number;lastBendDirection?:number;searchAt?:number;failedSince?:number;bestError?:number;retry?:{target?:string;block?:Vector3;until:number};lastAttack?:StormAttack;baseline?:{tick:number;planned?:Chain;live?:Chain};jointAngles?:number[][];previousJointAngles?:number[][];jointVelocity?:number[][];largestJointDelta?:number;previousPose?:GiantPose;key:string;storm:Entity;owner:number;mode:"idle"|"reaching"|"holding"|"attack"|"recovery";entered:number;tick:number;nextScan:number;nextAttack:number;weight:number;extra:number;command:GiantPose;motion:GiantPose;sampled:GiantPose;chain?:Chain;previous?:Vector3[];surface?:StormAttackSurface;target?:Entity;victim?:Entity;attack?:StormAttack;effort:number;struggle:number;jump:boolean;nextDamage:number;lastAnchor?:Vector3;capture?:ReturnType<typeof stormCaptureContact>;capturePrevious?:{points:Vector3[];bounds:ReturnType<Entity["getAABB"]>};closing:number;reason:string;ikError:number;collision:string;executionMs:number;debug:boolean;hitbox?:Entity;hitTick:number;hits:number;damage:number;plans?:Map<string,{tick:number;result:ReturnType<typeof solveGiant>}>;planFrame?:string;poseOrigin?:Vector3;hitEntities:Set<string>};
const states=new Map<string,State>(),hitboxes=new Map<string,State>(),escaped=new Map<string,number>(),contexts=new Map<string,{tick:number;origin:Vector3;rotation:{x:number;y:number};scale:number;tilt:ReturnType<typeof stormTiltFrame>;growth?:[number,number,number];signature:string}>();
export const STORM_GIANT_METRICS={ticks:0,updates:0,solves:0,evaluations:0,rays:0,writes:0,totalMs:0,peakMs:0,duplicateUpdates:0,invalidSolves:0,solverFailures:0,reusedPlans:0,cancellations:0,staleResults:0,discontinuities:0,currentMs:0,maxOwnerMs:0,currentSolvers:0,currentSolverCalls:0,propertySyncMs:0,effectMs:0};
let lastTick=-1,debugRemaining=0;
const rig=(s:State)=>STORM_GIANT_RIGS[s.owner],profile=(s:State)=>rig(s).side?STORM_GIANT.side:STORM_GIANT.lower,channel=(s:State)=>rig(s).channel as TentacleChannel;
export const stormGiantEligible=(storm:Entity)=>{
 if(!STORM_GIANT.enabled||!storm.isValid||!isStormHostDragon(storm)||storm.getProperty("decayed:catalyst")||storm.getComponent("minecraft:skin_id")?.value!==1||storm.getComponent("minecraft:is_chested")||Number(storm.getProperty("decayed:death")??0)>0||(storm.getComponent("minecraft:health")?.currentValue??0)<=0)return false;
 const variant=storm.getComponent("minecraft:variant")?.value??0,phase=storm.getProperty("decayed:storm_phases"),cycle=storm.getProperty("decayed:storm_cycles");return variant>=7&&variant<=12&&(phase==="phase5"||phase==="phase5_5")&&(cycle==="destroyer"||cycle==="charged")&&STORM_POSE_PROPERTIES.every(p=>typeof storm.getProperty(p)==="number")&&giantLoaded(storm,storm.location);
};
const context=(s:State)=>{
 let c=contexts.get(s.storm.id);if(c?.tick===system.currentTick)return c;
 const storm=s.storm,origin=storm.location,rotation=storm.getRotation(),growth=storm.getProperty("decayed:proc_active")?["x","y","z"].map(axis=>1+Number(storm.getProperty("decayed:proc_scale_"+axis)??0)*.1) as [number,number,number]:undefined;c={tick:system.currentTick,origin,rotation,scale:storm.getComponent("minecraft:scale")?.value??1,tilt:stormTiltFrame(storm,origin,rotation),growth,signature:""};c.signature=JSON.stringify([origin,rotation,c.scale,c.tilt,growth]);contexts.set(storm.id,c);return c;
};
const fk=(s:State,pose=s.motion,planned=false):Chain=>{
 const c=context(s),key=planned?"planned":"live";if(pose===GIANT_REST&&s.baseline?.tick===system.currentTick&&s.baseline[key])return s.baseline[key]!;
 const chain=measureGiant(s.key,"fk",()=>giantArticulation(s.owner,c.origin,c.rotation,c.scale,pose,{time:((system.currentTick-1)%140)/20,weight:planned?1:s.weight,extra:s.extra,growth:c.growth,damage:s.damage},c.tilt));
 if(pose===GIANT_REST){if(s.baseline?.tick!==system.currentTick)s.baseline={tick:system.currentTick};s.baseline[key]=chain;}return chain;
};
const radius=(s:State)=>rig(s).radius*context(s).scale;
const gripRange=(s:State,chain:Chain)=>chain.points.slice(-4).reduce((sum,p,i,points)=>sum+(i?tentacleDistance(p,points[i-1]):0),radius(s));
const strikeContact=(s:State,chain:Chain,bounds:ReturnType<Entity["getAABB"]>,priorBounds?:ReturnType<Entity["getAABB"]>)=>{
 let best={swept:false,clearance:Infinity,distance:Infinity,point:chain.tip,surface:bounds.center,segment:chain.points.length-1};
 for(let i=Math.max(2,chain.points.length-5);i<chain.points.length;i++){const points=[chain.points[i-1],chain.points[i]],previous=s.previous?{points:[s.previous[i-1],s.previous[i]],bounds:priorBounds??bounds}:undefined,contact=stormCaptureContact(points,bounds,1,previous,12),clearance=contact.distance-(rig(s).radii[i-1]??rig(s).radius)*context(s).scale;if(clearance<best.clearance)best={...contact,clearance,segment:i};}return best;
};
const validTarget=(s:State,e:Entity|undefined):e is Entity=>!!e?.isValid&&e.dimension.id===s.storm.dimension.id&&giantLoaded(s.storm,e.location)&&!stormInternalTargetReason(e,s.storm)&&(e.getComponent("minecraft:health")?.currentValue??0)>0&&(!(e instanceof Player)||e.getGameMode()!==GameMode.Spectator);
const claimed=(s:State,e:Entity)=>stormTentacleClaimed(stormTentacleVictims,e.id,s.key)||!(e instanceof Player)&&stormTentacleClaimed(stormTentacleMobClaims.get(s.storm.id),e.id,s.key);
const claim=(s:State,e:Entity,holding=false)=>{if(e instanceof Player||holding)stormTentacleVictims.set(e.id,s.key);else{let map=stormTentacleMobClaims.get(s.storm.id);if(!map)stormTentacleMobClaims.set(s.storm.id,map=new Map());map.set(e.id,s.key);}};
const actionFor=(s:State)=>s.mode==="holding"||s.mode==="reaching"?GIANT_LOWER_BEND_NAMES[Math.round(s.command.bend*6)]:s.mode==="attack"?rig(s).side?s.command.bend>=.5?"windup":"combat":GIANT_LOWER_BEND_NAMES[Math.round(s.command.bend*6)]:"auto";
const syncOwners=(storm:Entity,owners:State[])=>{
 const current=getTentacleActionValues(storm),values={holding:7,grab:3,closing:4,windup:6,reaching_mid:1,reaching_curved:5,combat:2,auto:0},changes:Partial<Record<TentacleChannel,ReturnType<typeof actionFor>>>={};
 for(const s of owners){const action=actionFor(s);if(current[rig(s).slot]!==values[action]){changes[channel(s)]=action;giantCount(s.key,"actionChanges");}}if(Object.keys(changes).length){setTentacleActions(storm,changes);STORM_GIANT_METRICS.writes+=new Set(owners.filter(s=>channel(s) in changes).map(s=>Math.floor(rig(s).slot/6))).size;}
};
const sync=(s:State)=>syncOwners(s.storm,[s]);
const dropHitbox=(s:State)=>{if(s.hitbox?.isValid)s.hitbox.remove();if(s.hitbox)hitboxes.delete(s.hitbox.id);s.hitbox=undefined;};
const release=(s:State,reason:string)=>{
 dropHitbox(s);s.terrainCache=undefined;
 if(s.mode==="recovery"&&!s.target&&!s.victim&&!s.attack)return;
 if(s.attack?.committed&&reason!=="strike recovery"){s.attack.cancelledAfterImpact=(s.attack.cancelledAfterImpact??0)+1;giantCount(s.key,"cancelledAfterImpact");}
 const oldTarget=s.target?.id,oldBlock=s.attack?.block;s.generation++;if(s.attack&&!s.attack.committed){s.attack.cancelledBeforeImpact=1;STORM_GIANT_METRICS.cancellations++;giantCount(s.key,"cancelledAttacks");}if(oldTarget||oldBlock)s.retry={target:oldTarget,block:oldBlock&&{...oldBlock},until:system.currentTick+100};
 if(s.victim&&["escaped","hit escape","manual"].includes(reason))escaped.set(s.victim.id,system.currentTick+100);
 for(const e of [s.target,s.victim])if(e){if(stormTentacleVictims.get(e.id)===s.key)stormTentacleVictims.delete(e.id);const map=stormTentacleMobClaims.get(s.storm.id);if(map?.get(e.id)===s.key)map.delete(e.id);if(map?.size===0)stormTentacleMobClaims.delete(s.storm.id);}
 if(s.victim instanceof Player&&s.victim.isValid)s.victim.onScreenDisplay.setActionBar("");
 if(s.attack&&!s.attack.committed){s.attack.stage="cancelled";s.attack.failure=reason;}s.victim=s.target=undefined;s.capture=s.capturePrevious=undefined;s.lastAnchor=undefined;s.effort=s.hits=0;s.struggle=-Infinity;s.jump=false;s.closing=0;s.reason=reason;s.lastAttack=s.attack;s.attack=undefined;s.plans?.clear();s.searchAt=undefined;s.failedSince=undefined;s.bestError=undefined;s.command={...s.motion};s.sampled={...s.motion};s.velocity={...GIANT_REST};s.mode="recovery";s.entered=system.currentTick;s.nextScan=system.currentTick+STORM_GIANT.recoveryTicks;
};
const forget=(s:State,reason:string)=>{
 release(s,reason);if(s.hitbox?.isValid)s.hitbox.remove();if(s.hitbox)hitboxes.delete(s.hitbox.id);registerStormTentacleReservation(s.key);if(s.storm.isValid){if(!isTentacleDebugActive(s.storm))setTentacleActions(s.storm,{[channel(s)]:"auto"});manageTentacle(s.storm,channel(s),false);}states.delete(s.key);clearGiantProfile(s.key);
};
const solve=(s:State,point:Vector3,tipOnly=true,bend?:number,tracking=false)=>{
 const c=context(s),frame=c.signature+"/"+s.damage;if(s.planFrame!==frame){s.planFrame=frame;s.plans=new Map();}
 if(!tipOnly&&bend===undefined&&s.mode==="reaching"){if(s.searchAt===undefined||system.currentTick>=s.searchAt&&s.ikError>radius(s)+1)s.searchAt=system.currentTick+20;else{bend=s.command.bend;tracking=true;}}
 const key=JSON.stringify([point,tipOnly,bend,tracking]),cached=s.plans?.get(key);if(cached&&system.currentTick-cached.tick<(!cached.result.valid?20:cached.result.error<radius(s)+1?Infinity:s.failedSince!==undefined?5:0)){s.ikError=cached.result.error;STORM_GIANT_METRICS.reusedPlans++;giantCount(s.key,"reusedPlans");return cached.result;}
 s.solveTick=system.currentTick;STORM_GIANT_METRICS.solves++;const result=measureGiant(s.key,"ik",()=>solveGiant(s.owner,point,s.command,p=>fk(s,p,true),tipOnly,tracking?STORM_GIANT.trackingSteps:STORM_GIANT.solveSteps,bend));STORM_GIANT_METRICS.evaluations+=result.evaluations;giantCount(s.key,"ikEvaluations",result.evaluations);giantCount(s.key,"ikIterations",result.iterations);s.ikError=result.error;
 if(!Number.isFinite(result.error)||!Object.values(result.pose).every(Number.isFinite)){STORM_GIANT_METRICS.invalidSolves++;giantCount(s.key,"invalidSolves");result.pose={...s.command};result.valid=false;}if(!result.valid){STORM_GIANT_METRICS.solverFailures++;giantCount(s.key,"solverFailures");}
 if((s.plans?.size??0)>=3)s.plans?.clear();s.plans?.set(key,{tick:system.currentTick,result});return result;
};
const surface=(s:State,stab=false)=>{if(s.terrainCache?.tick===system.currentTick)return s.surface=(stab?s.terrainCache.stab:s.terrainCache.surface)??s.terrainCache.surface;const chain=s.chain??fk(s),range=rig(s).side?Math.min(128,chain.points.slice(1).reduce((sum,p,i)=>sum+tentacleDistance(p,chain.points[i]),0)):STORM_GIANT.terrainDistance,workspace=rig(s).side?fk(s,{yaw:s.command.yaw,pitch:s.owner===6?-60:60,bend:0},true):undefined,paths=workspace?workspace.points.slice(-4).slice(1).map((p,i)=>[workspace.points[workspace.points.length-4+i],p] as [Vector3,Vector3]):undefined,probe=workspace?.tip,origins=probe?[chain.tip,{...probe,y:Math.min(s.storm.dimension.heightRange.max-.01,probe.y+range*.25)},chain.points[Math.floor(chain.points.length/2)]]:undefined,result=measureGiant(s.key,"terrain",()=>detectGiantSurface(s.storm,chain.points,s.surface,stab,STORM_GIANT.surfaceHysteresis,range,origins,paths));STORM_GIANT_METRICS.rays+=result.rays;giantCount(s.key,"raycasts",result.rays);s.terrainCache={tick:system.currentTick,surface:result.surface,stab:result.stabSurface};return s.surface=result.surface;};
const freeSurface=(s:State,p:Vector3)=>!rig(s).side||![...states.values()].some(other=>other!==s&&other.storm.id===s.storm.id&&rig(other).side&&other.mode==="attack"&&other.attack&&tentacleDistance(other.attack.point,p)<Math.max(4,radius(s)*4));
const startAttack=(s:State,kind:StormAttack["kind"],hit:StormAttackSurface,forced=false)=>{
 if(!forced&&s.retry?.block&&system.currentTick<s.retry.until&&tentacleDistance(s.retry.block,hit.block)<1||s.victim||s.mode==="attack"||kind==="stab"&&Config.get<boolean>("tentacles.contact.enabled",true)===false||!giantChainVisible(s.owner,s.damage)||!giantSurfaceValid(s.storm,hit)||!freeSurface(s,hit.point)||!forced&&system.currentTick<s.nextAttack)return false;
 const chain=s.chain??fk(s),cfg=profile(s);s.nextAttack=system.currentTick+40;
 const length=chain.points.slice(1).reduce((sum,p,i)=>sum+tentacleDistance(p,chain.points[i]),0);if(tentacleDistance(chain.root,kind==="stab"?giantOffset(hit.point,hit.normal,-cfg.penetration):hit.point)>length+radius(s)){s.reason="terrain beyond physical chain reach";return false;}
 const strikePoint=kind==="stab"?giantOffset(hit.point,hit.normal,-cfg.penetration):giantOffset(hit.point,hit.normal,radius(s)*.5),windupPoint=kind==="smack"?{x:hit.point.x+hit.normal.z*8,y:hit.point.y+4,z:hit.point.z-hit.normal.x*8}:giantOffset(hit.point,hit.normal,rig(s).side?10:5),strike=solve(s,strikePoint,kind==="stab",rig(s).side?0:undefined),windup=solve(s,windupPoint,true,rig(s).side?0:1/3);
 const baseline=fk(s,GIANT_REST,true),windupChain=fk(s,windup.pose,true),strikeChain=fk(s,strike.pose,true);
 if(!strike.valid||!windup.valid||strike.error>radius(s)*2+1||stormBodyPenalty(windupChain,baseline)>.01||stormBodyPenalty(strikeChain,baseline)>.01||giantSelfPenalty(windupChain.points,radius(s))>.01||giantSelfPenalty(strikeChain.points,radius(s))>.01){s.reason="IK target unreachable or constrained";return false;}
 if(s.target)release(s,"environmental attack preempted reach");
 const normal={...hit.normal};s.attack={kind,stage:"preparing",started:system.currentTick,dimension:s.storm.dimension.id,point:{...hit.point},normal,block:{...hit.block},blockType:s.storm.dimension.getBlock(hit.block)?.typeId,origin:{...s.storm.location},rotation:s.storm.getRotation(),windup:{...windup.pose,curl:windup.pose.bend,extension:1},strike:{...strike.pose,curl:strike.pose.bend,extension:1},solverError:strike.error,impactValid:false,explosionsRequested:0,explosionsSpawned:0,explosionsCompleted:0,growthAwarded:0,executionMs:0,committed:false};s.surface=hit;s.target=undefined;s.mode="attack";s.entered=system.currentTick;s.hitEntities.clear();s.reason=(forced?"forced ":"")+kind;s.nextAttack=system.currentTick+cfg.cooldownTicks;return true;
};
const attackPose=(p:StormAttack["windup"]):GiantPose=>({yaw:p.yaw,pitch:p.pitch,bend:p.curl});
const startEntitySmack=(s:State,target:Entity,forced=false)=>{
 if(s.victim||s.mode==="attack"||!giantChainVisible(s.owner,s.damage)||!validTarget(s,target)||claimed(s,target)||!forced&&system.currentTick<s.nextAttack)return false;
 const chain=s.chain??fk(s),point=target.getAABB().center,cfg=profile(s);if(closestTentacleDistalContact(chain.points,point,chain.points.length-5).distance>STORM_GIANT.terrainDistance)return false;
 const result=solve(s,point,false,0);if(!result.valid||result.score>radius(s)*2+1)return false;
 if(s.target)release(s,"smack preempted reach");s.target=target;s.surface=undefined;
 let windup=quantizeGiantPose({yaw:result.pose.yaw+(s.owner%2?15:-15),pitch:result.pose.pitch-12,bend:rig(s).side?1:1/3});const windupChain=fk(s,windup,true);if(stormBodyPenalty(windupChain,fk(s,GIANT_REST,true))>.01||giantSelfPenalty(windupChain.points,radius(s))>.01)windup={...result.pose};
 s.attack={kind:"smack",stage:"preparing",started:system.currentTick,dimension:s.storm.dimension.id,point:{...point},normal:{x:0,y:1,z:0},origin:{...s.storm.location},rotation:s.storm.getRotation(),windup:{...windup,curl:windup.bend,extension:1},strike:{...result.pose,curl:0,extension:1},solverError:result.error,impactValid:false,explosionsRequested:0,explosionsSpawned:0,explosionsCompleted:0,growthAwarded:0,executionMs:0,committed:false};s.hitEntities.clear();s.mode="attack";s.entered=system.currentTick;s.nextAttack=system.currentTick+cfg.cooldownTicks;s.reason="entity smack";return true;
};
const impact=(s:State,chain:Chain)=>{
 const attack=s.attack!,hit=s.surface!,cfg=profile(s),r=radius(s),bounds={center:hit.point,extent:{x:0,y:0,z:0}},contact=strikeContact(s,chain,bounds),depth=giantPenetration(chain.tip,hit);
 if(attack.committed||attack.kind!=="stab"&&contact.clearance>0||attack.kind==="stab"&&(depth.depth<cfg.penetration*.6||depth.lateral>r)||!giantSurfaceValid(s.storm,hit))return false;
 attack.penetration=Math.max(0,depth.depth);attack.impactValid=true;attack.contactTick=system.currentTick;
 const protectedTarget=(entity:Entity)=>stormTentacleVictims.has(entity.id)||stormInternalTargetReason(entity,s.storm)!==undefined;
 if(!attack.physicalContacts){attack.physicalContacts=1;STORM_GIANT_EFFECTS.contacts++;giantCount(s.key,"physicalContacts");}
 const allowed=()=>stormGiantEligible(s.storm)&&s.storm.dimension.id===attack.dimension&&giantChainVisible(s.owner,giantDamageStage(s.storm.getComponent("minecraft:health")?.currentValue??0));
 if(!spawnStormAttackExplosions(s.storm,attack,allowed,()=>awardStormEvolutionPoints(s.storm,100),protectedTarget,{settled:true,separation:cfg.explosionSeparation,offset:cfg.explosionOffset})){s.reason=attack.failure??"impact effect disabled";return false;}
 const contactPoint=attack.kind==="stab"?hit.point:contact.surface;queueGiantDestruction(s.storm.id,s.storm.dimension,attack,contactPoint,hit.normal,cfg.impactRadius*context(s).scale,Math.max(cfg.impactDepth,attack.kind==="stab"?cfg.penetration:0)*context(s).scale,cfg.maxDestroyedBlocks,attack.kind==="smack"||attack.kind==="stab"?chain.points.slice(-4):[]);
 for(const e of s.storm.dimension.getEntities({location:hit.point,maxDistance:r+4,closest:STORM_GIANT.targetLimit,excludeFamilies:[...STORM_INTERNAL_FAMILIES],excludeTypes:[...STORM_INTERNAL_TYPES]}))if(validTarget(s,e)&&!protectedTarget(e)&&strikeContact(s,chain,e.getAABB()).clearance<=0){applyTentacleStrike(s.storm,e,attack.kind==="smack"?cfg.smackDamage:cfg.slamDamage,cfg.knockback,false,hit.point);s.hitEntities.add(e.id);}
 attack.stage="impact";s.reason="validated physical impact";return true;
};
const updateAttack=(s:State)=>{
 const a=s.attack!,cfg=profile(s),age=system.currentTick-a.started,hit=s.surface;
 if(a.block?(!hit||!giantSurfaceValid(s.storm,hit)&&!a.committed):!validTarget(s,s.target)){release(s,"surface or target unavailable");return;}
 if(s.poseOrigin&&tentacleDistance(s.poseOrigin,s.storm.location)>24){release(s,"discontinuous storm movement");return;}
 if(a.block&&!a.committed&&s.chain)impact(s,s.chain);
 if(age<cfg.windupTicks){s.command=attackPose(a.windup);return;}
 if(age<cfg.windupTicks+cfg.strikeTicks+STORM_GIANT.penetrationTicks){
  a.stage=a.committed?"impact":"extending";const target=a.block? a.kind==="stab"?giantOffset(hit!.point,hit!.normal,-cfg.penetration):giantOffset(hit!.point,hit!.normal,radius(s)*.5):s.target!.getAABB().center,result=solve(s,target,a.kind==="stab",a.strike.curl,true);if(!result.valid){release(s,"invalid strike solve");return;}s.command=result.pose;a.solverError=result.error;if(a.block&&!a.committed)impact(s,s.chain??fk(s));
  if(a.kind==="smack"){
   const chain=s.chain??fk(s),bounds={center:chain.tip,extent:{x:0,y:0,z:0}},length=chain.points.slice(-5).reduce((sum,p,i,points)=>sum+(i?tentacleDistance(p,points[i-1]):0),0);
   for(const e of s.storm.dimension.getEntities({location:bounds.center,maxDistance:length+radius(s)+4,closest:STORM_GIANT.targetLimit,excludeFamilies:[...STORM_INTERNAL_FAMILIES],excludeTypes:[...STORM_INTERNAL_TYPES]})){if(!validTarget(s,e)||s.hitEntities.has(e.id)||claimed(s,e))continue;const contact=strikeContact(s,chain,e.getAABB());if(contact.clearance<=0){applyTentacleStrike(s.storm,e,cfg.smackDamage,cfg.knockback,false,contact.point);s.hitEntities.add(e.id);if(!a.block){a.committed=a.impactValid=true;a.contactTick=system.currentTick;a.stage="impact";}}}
  }return;
 }
 if(age<cfg.windupTicks+cfg.strikeTicks+STORM_GIANT.penetrationTicks+cfg.followTicks){a.stage=a.committed?"impact":"cancelled";if(!a.committed)a.failure="physical contact missed";return;}
 a.stage=a.committed?"recovery":"cancelled";release(s,a.committed?"strike recovery":"strike missed");
};
const findTarget=(s:State)=>measureGiant(s.key,"target",()=>{
 const chain=s.chain??fk(s),length=chain.points.slice(1).reduce((sum,p,i)=>sum+tentacleDistance(p,chain.points[i]),0);let best:Entity|undefined,player:Entity|undefined,distance=Infinity,playerDistance=Infinity;
 for(const e of s.storm.dimension.getEntities({location:chain.root,maxDistance:length+8,closest:STORM_GIANT.targetLimit,excludeFamilies:[...STORM_INTERNAL_FAMILIES],excludeTypes:[...STORM_INTERNAL_TYPES]})){if(!validTarget(s,e)||claimed(s,e)||(escaped.get(e.id)??0)>system.currentTick||s.retry?.target===e.id&&system.currentTick<s.retry.until)continue;const d=tentacleDistance(e.getAABB().center,chain.grip);if(e instanceof Player&&d<playerDistance){playerDistance=d;player=e;}if(d<distance){distance=d;best=e;}}return player??best;
});
const acquire=(s:State)=>{
 const hit=surface(s),cfg=profile(s),target=findTarget(s);
 if(rig(s).side&&target&&cfg.terrainPriority<1&&startEntitySmack(s,target))return;
 if(rig(s).side&&hit&&system.currentTick>=s.nextAttack){const cliff=Math.abs(hit.normal.y)<.7,kind=cliff?"stab":Math.random()<cfg.smackWeight/(cfg.smackWeight+cfg.slamWeight+cfg.stabWeight)?"smack":"slam";if(startAttack(s,kind,kind==="stab"?surface(s,true)??hit:hit))return;}
 if(rig(s).side){if(target)startEntitySmack(s,target);return;}
 if(rig(s).side||!target){if(hit&&system.currentTick>=s.nextAttack){const cliff=Math.abs(hit.normal.y)<.7,weights=[cfg.smackWeight,cfg.slamWeight*(cliff?.4:2),cfg.stabWeight*(cliff?2:1)],roll=Math.random()*weights.reduce((a,b)=>a+b,0),kind=roll<weights[0]?"smack":roll<weights[0]+weights[1]?"slam":"stab";startAttack(s,kind,kind==="stab"?surface(s,true)??hit:hit);}return;}
 s.target=target;claim(s,target);s.searchAt=undefined;s.failedSince=undefined;s.bestError=undefined;s.mode="reaching";s.entered=system.currentTick;s.reason="eligible target reserved";s.closing=0;
};
const reach=(s:State)=>{
 const target=s.target;if(!validTarget(s,target)||claimed(s,target)||system.currentTick-s.entered>STORM_GIANT.reachTimeout){release(s,"target invalid or reach timed out");return;}
 const chain=s.chain??fk(s),bounds=target.getAABB(),contact=strikeContact(s,chain,bounds,s.capturePrevious?.bounds);s.capture=contact;s.capturePrevious={points:chain.points,bounds};
 const length=chain.points.slice(1).reduce((sum,p,i)=>sum+tentacleDistance(p,chain.points[i]),0);if(tentacleDistance(chain.root,bounds.center)>length+Math.hypot(bounds.extent.x,bounds.extent.y,bounds.extent.z)+radius(s)){release(s,"target beyond chain length");return;}
 const solvePoint=bounds.center,result=solve(s,solvePoint,false,s.closing?s.command.bend:undefined);if(!result.valid){release(s,"invalid reach solve");return;}if(s.bestError===undefined||result.error<s.bestError-.1){s.bestError=result.error;s.failedSince=undefined;}else if(result.error>radius(s)*2+1){s.failedSince??=system.currentTick;if(system.currentTick-s.failedSince>=40){release(s,"reach made no progress");return;}}s.command=result.pose;
 if(s.weight<.99||contact.clearance>.35){s.closing=0;return;}
 const clear=giantSweepClear(s.storm,[bounds.center,bounds.center,bounds.center],[bounds.center,contact.point,chain.grip]);STORM_GIANT_METRICS.rays+=clear.rays;giantCount(s.key,"raycasts",clear.rays);
 if(!clear.clear||stormBodyPenalty(chain,fk(s,GIANT_REST))>.01){s.closing=0;s.collision=clear.reason;return;}
 if(!s.closing)s.closing=system.currentTick;
 if(system.currentTick-s.closing<12||Math.abs(s.motion.bend-s.command.bend)>.05||tentacleDistance(chain.grip,bounds.center)>gripRange(s,chain))return;
 s.generation++;s.victim=target;claim(s,target,true);s.mode="holding";s.reason="validated capture capsule";s.entered=system.currentTick;s.effort=0;s.nextDamage=system.currentTick+20;renewTentacleGrabShake(target);
};
const hold=(s:State)=>{
 const target=s.victim,chain=s.chain??fk(s);if(!validTarget(s,target)||claimed(s,target)||tentacleDistance(target.getAABB().center,chain.grip)>gripRange(s,chain)){release(s,"attachment invalid");return;}
 if(target instanceof Player){const move=target.inputInfo.getMovementVector(),jump=target.inputInfo.getButtonState(InputButton.Jump)===ButtonState.Pressed,now=system.currentTick;if(now-s.struggle>30)s.effort=0;if(now-s.struggle>=2&&(jump&&!s.jump||Math.hypot(move.x,move.y)>.2&&now-s.struggle>=4)){s.effort+=jump&&!s.jump?2:1;s.struggle=now;}s.jump=jump;if(s.effort>=TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED){release(s,"escaped");return;}if(now%10===0)target.onScreenDisplay.setActionBar(`Move or jump to escape (${s.effort}/${TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED})`);}
 const center=target.getAABB().center,destination={x:chain.grip.x,y:chain.grip.y-center.y+target.location.y,z:chain.grip.z},delta={x:destination.x-target.location.x,y:destination.y-target.location.y,z:destination.z-target.location.z};
 if(!giantLoaded(s.storm,destination)){release(s,"unloaded attachment");return;}
 const clear=giantSweepClear(s.storm,[center,center,center],[center,center,chain.grip]);STORM_GIANT_METRICS.rays+=clear.rays;giantCount(s.key,"raycasts",clear.rays);if(!clear.clear){release(s,"blocked attachment");return;}
 if(target instanceof Player){const previous=s.lastAnchor??chain.grip,velocity=target.getVelocity(),desired={x:chain.grip.x-previous.x+delta.x*.5,y:chain.grip.y-previous.y+delta.y*.5,z:chain.grip.z-previous.z+delta.z*.5},factor=Math.min(1,1.2/Math.max(.001,Math.hypot(desired.x,desired.y,desired.z))),impulse={x:(desired.x*factor-velocity.x)*.8,y:(desired.y*factor+.08-velocity.y)*.8,z:(desired.z*factor-velocity.z)*.8},bound=Math.min(1,.9/Math.max(.001,Math.hypot(impulse.x,impulse.y,impulse.z)));target.applyImpulse({x:impulse.x*bound,y:impulse.y*bound,z:impulse.z*bound});}
 else{const factor=Math.min(1,.25/Math.max(.001,Math.hypot(delta.x,delta.y,delta.z)));target.clearVelocity();if(!target.tryTeleport({x:target.location.x+delta.x*factor,y:target.location.y+delta.y*factor,z:target.location.z+delta.z*factor},{checkForBlocks:true,keepVelocity:false})){release(s,"blocked teleport");return;}}
 s.lastAnchor={...chain.grip};renewTentacleGrabShake(target);if(system.currentTick>=s.nextDamage){s.nextDamage=system.currentTick+20;if(!(target instanceof Player)||target.getGameMode()!==GameMode.Creative)target.applyDamage(2,{cause:EntityDamageCause.entityAttack,damagingEntity:s.storm});}
};
const update=(s:State)=>{
 if(s.tick===system.currentTick){STORM_GIANT_METRICS.duplicateUpdates++;giantCount(s.key,"duplicateUpdates");return;}s.tickGap=s.tick<0?1:system.currentTick-s.tick;s.tick=system.currentTick;s.updateCount=1;STORM_GIANT_METRICS.updates++;s.damage=giantDamageStage(s.storm.getComponent("minecraft:health")?.currentValue??0);
 if(!giantChainVisible(s.owner,s.damage)){if(s.mode!=="idle"||s.target||s.victim)release(s,"damaged attacking segments hidden");s.weight=0;s.mode="idle";if(s.hitbox){if(s.hitbox.isValid)s.hitbox.remove();hitboxes.delete(s.hitbox.id);s.hitbox=undefined;}return;}
 const extra=s.storm.getComponent("minecraft:variant")?.value===12?1:0;s.extra+=clamp(extra-s.extra,-1/60,1/60);
 const active=["reaching","holding","attack"].includes(s.mode);s.weight+=clamp((active?1:0)-s.weight,-1/STORM_GIANT.recoveryTicks,1/STORM_GIANT.idleFadeTicks);
 s.previousPose={...s.motion};if(active)stepGiantMotion(s.motion,s.velocity,s.sampled,STORM_GIANT.movementAlpha);s.sampled={...s.command};
 if(s.tickGap>20&&active)release(s,"large simulation tick gap");
 if(!active&&s.weight<=0&&system.currentTick<s.nextScan)return;
 s.previous=s.chain?.points;s.chain=fk(s);const c=context(s);
 if(s.poseOrigin&&tentacleDistance(s.poseOrigin,c.origin)>24){release(s,"storm teleported");s.previous=undefined;}s.poseOrigin={...c.origin};
 if(s.mode==="recovery"&&s.weight<=0){s.mode="idle";s.command={...GIANT_REST};s.motion={...GIANT_REST};s.sampled={...GIANT_REST};s.velocity={...GIANT_REST};}
 const next=s.chain,baseline=fk(s,GIANT_REST),checks=measureGiant(s.key,"constraints",()=>({body:stormBodyPenalty(next,baseline),self:giantSelfPenalty(next.points,radius(s))})),{body,self}=checks;if((body>.01||self>.01)&&active){s.motion={...s.previousPose!};s.chain=fk(s);release(s,"body or self-intersection constraint");s.collision="body/self";}
 if(s.previous&&active&&s.mode!=="recovery"){const strike=s.attack&&s.mode==="attack"&&!!s.attack.block,clear=measureGiant(s.key,"collision",()=>giantSweepClear(s.storm,s.previous!,s.chain!.points,strike?s.surface:undefined,strike&&s.attack?.kind==="stab"?profile(s).penetration:0,rig(s).radii.map(r=>r*context(s).scale*profile(s).sweepScale),profile(s).impactRadius*context(s).scale+(s.attack?.block?s.chain!.points.slice(-4).reduce((sum,p,i,points)=>sum+(i?tentacleDistance(p,points[i-1]):0),0):0)));STORM_GIANT_METRICS.rays+=clear.rays;giantCount(s.key,"raycasts",clear.rays);s.collision=clear.reason;s.collisionContact="contact" in clear?clear.contact:undefined;if(!clear.clear){s.motion={...s.previousPose!};s.chain=fk(s);release(s,clear.reason);}}
 if(s.mode==="idle"&&system.currentTick>=s.nextScan){s.nextScan=system.currentTick+STORM_GIANT.detectionTicks;measureGiant(s.key,"planning",()=>acquire(s));}
 else if(s.mode==="reaching")reach(s);else if(s.mode==="holding")measureGiant(s.key,"hold",()=>hold(s));else if(s.mode==="attack"){const attack=s.attack!,at=Date.now();measureGiant(s.key,"attack",()=>updateAttack(s));attack.executionMs+=Date.now()-at;}
 if(Object.values(s.command).every(Number.isFinite))s.command=quantizeGiantPose(s.command,rig(s).side);else{STORM_GIANT_METRICS.invalidSolves++;release(s,"non-finite command");}

 const hitboxChain=s.chain;measureGiant(s.key,"hitbox",()=>{if(!rig(s).side&&["reaching","holding","attack"].includes(s.mode)&&giantLoaded(s.storm,hitboxChain.grip)){
  if(!s.hitbox?.isValid){s.hitbox=s.storm.dimension.spawnEntity("decayed:storm_tentacle_hitbox",hitboxChain.grip);s.hitbox.setDynamicProperty("decayed:storm_owner",s.storm.id);s.hitbox.setDynamicProperty("decayed:giant_owner",s.key);giantCount(s.key,"dynamicWrites",2);hitboxes.set(s.hitbox.id,s);}
  const offset=s.hitbox.getAABB().center.y-s.hitbox.location.y,anchor={x:hitboxChain.grip.x,y:hitboxChain.grip.y-offset,z:hitboxChain.grip.z};if(giantLoaded(s.storm,anchor))s.hitbox.teleport(anchor);else dropHitbox(s);
 }else dropHitbox(s);});
 if(s.debug&&debugRemaining>0){const emit=(p:Vector3,color:string)=>{if(debugRemaining<=0||!giantLoaded(s.storm,p))return;debugRemaining--;s.storm.dimension.spawnParticle("decayed_debug:storm_"+color,p);};for(const p of s.chain.points)emit(p,"yellow");if(s.surface)for(const p of stormSphereMarkers(s.surface.point,radius(s),8))emit(p,"red");}
};
const attackEffects=(a:StormAttack|undefined)=>a&&({kind:a.kind,stage:a.stage,committed:a.committed,physicalContacts:a.physicalContacts??0,destroyedBlocks:a.destroyedBlocks??0,spawnAttempts:a.explosionSpawnAttempts??0,spawned:a.explosionsSpawned,spawnedTotal:a.explosionsSpawnedTotal??0,completed:a.explosionsCompleted,removedEarly:a.explosionsRemovedEarly??0,growthAwarded:a.growthAwarded,cancelledBeforeImpact:a.cancelledBeforeImpact??0,cancelledAfterImpact:a.cancelledAfterImpact??0,pending:a.effectsPending??0,failure:a.effectsFailure??a.failure});
const finishProfile=(s:State)=>{
 if(!giantProfileActive(s.key,system.currentTick))return;const c=context(s),time=((system.currentTick-1)%140)/20,angles=rig(s).joints.map(name=>giantBoneTransform(s.owner,name,s.motion,{time,weight:s.weight,extra:s.extra,growth:c.growth,damage:s.damage}).rotation);let largest=0;for(let i=0;i<angles.length;i++)for(let axis=0;axis<3;axis++)largest=Math.max(largest,Math.abs(angles[i][axis]-(s.jointAngles?.[i][axis]??angles[i][axis])));s.previousJointAngles=s.jointAngles??angles;s.jointVelocity=angles.map((values,i)=>values.map((v,axis)=>v-s.previousJointAngles![i][axis]));s.jointAngles=angles;s.largestJointDelta=largest;if(largest>GIANT_MOTION.maxJointStep)STORM_GIANT_METRICS.discontinuities++;
 const stage=s.mode+"/"+(s.attack?.stage??"none");if(stage!==s.stage){if(s.stageSince!==undefined&&system.currentTick-s.stageSince<4)giantCount(s.key,"repeatedTransitions");giantCount(s.key,"transitions");s.stage=stage;s.stageSince=system.currentTick;}const bendDirection=Math.sign(s.velocity.bend);if(bendDirection&&s.lastBendDirection&&bendDirection!==s.lastBendDirection)giantCount(s.key,"bendDirectionChanges");if(bendDirection)s.lastBendDirection=bendDirection;endGiantProfile(s.key,{destructionMs:STORM_GIANT_METRICS.effectMs,effects:attackEffects(s.attack??s.lastAttack),collisionContact:s.collisionContact,totalExecutionMs:STORM_GIANT_METRICS.currentMs,tick:system.currentTick,mode:s.mode,stage:s.attack?.stage,stageTicks:system.currentTick-(s.stageSince??system.currentTick),tickGap:s.tickGap,updates:s.updateCount,executionMs:s.executionMs,pose:{...s.motion},previousPose:s.previousPose,jointAngles:angles,previousJointAngles:s.previousJointAngles,jointVelocity:s.jointVelocity,tip:s.chain?.tip,surface:s.surface,collision:s.collision,command:{...s.command},velocity:{...s.velocity},largestJointDelta:largest,animationTime:(system.currentTick-1)/20,idlePhase:time,weight:s.weight,ikError:s.ikError,reason:s.reason});
};
export const runStormGiantTentacles=()=>{
 if(lastTick===system.currentTick){STORM_GIANT_METRICS.duplicateUpdates++;return;}lastTick=system.currentTick;debugRemaining=system.currentTick%10===0?128:0;const started=Date.now(),solvesBefore=STORM_GIANT_METRICS.solves;STORM_GIANT_METRICS.propertySyncMs=0;STORM_GIANT_METRICS.maxOwnerMs=0;STORM_GIANT_METRICS.ticks++;
 const hosts=cache.mainStormDragons.filter(storm=>stormGiantEligible(storm)&&!isTentacleDebugActive(storm)).slice(0,STORM_GIANT.maxStorms),hostIds=new Set(hosts.map(storm=>storm.id));
 for(const s of [...states.values()])if(!hostIds.has(s.storm.id))forget(s,"phase or host unavailable");
 for(const storm of hosts){
  if(isTentacleDebugActive(storm))continue;
  for(let owner=0;owner<8;owner++){const key=storm.id+"/"+STORM_GIANT_RIGS[owner].id;let s=states.get(key);if(!s){s={generation:0,velocity:{...GIANT_REST},tickGap:1,updateCount:0,key,storm,owner,mode:"idle",entered:system.currentTick,tick:-1,nextScan:system.currentTick+owner*2,nextAttack:system.currentTick+owner*13,weight:0,extra:0,command:{...GIANT_REST},motion:{...GIANT_REST},sampled:{...GIANT_REST},effort:0,struggle:-Infinity,jump:false,nextDamage:0,closing:0,reason:"authored idle",ikError:0,collision:"none",executionMs:0,debug:false,hitTick:-1,hits:0,damage:0,hitEntities:new Set()};states.set(key,s);const state=s;registerStormTentacleReservation(key,id=>state.storm.isValid&&(state.target?.isValid&&state.target.id===id||state.victim?.isValid&&state.victim.id===id)===true);manageTentacle(storm,channel(s),true);}
   beginGiantProfile(s.key,system.currentTick);const at=Date.now();try{update(s);}catch(error){if(giantLocationUnavailable(error)){giantCount(s.key,"unavailableLocations");release(s,"native location unavailable");}else forget(s,"runtime error");reportCaughtError("systems/stormGiantTentacle","update giant",error,{cooldownTicks:100});}finally{s.executionMs=Date.now()-at;STORM_GIANT_METRICS.maxOwnerMs=Math.max(STORM_GIANT_METRICS.maxOwnerMs,s.executionMs);}
  }
  const owners=Array.from({length:8},(_,i)=>states.get(storm.id+"/"+STORM_GIANT_RIGS[i].id));const syncAt=Date.now(),writesBefore=STORM_GIANT_METRICS.writes;syncOwners(storm,owners.filter((s):s is State=>!!s));{const banks=encodeGiantFrame(owners.map(s=>s?.command??GIANT_REST),system.currentTick-1);for(let i=0;i<3;i++)if(storm.getProperty(STORM_POSE_PROPERTIES[i])!==banks[i]){storm.setProperty(STORM_POSE_PROPERTIES[i],banks[i]);STORM_GIANT_METRICS.writes++;}STORM_GIANT_METRICS.writes+=setTentacleFrameBanks(storm,banks.slice(3,8))+setGiantFramePayload(storm,banks[8]);}STORM_GIANT_METRICS.propertySyncMs+=Date.now()-syncAt;for(const s of owners)if(s){giantCount(s.key,"frameSyncs");giantCount(s.key,"sharedPropertyWrites",STORM_GIANT_METRICS.writes-writesBefore);}
 }
 const effectAt=Date.now();runGiantDestruction();STORM_GIANT_METRICS.effectMs=Date.now()-effectAt;if(system.currentTick%20===0)expireStormAttackExplosions();
 for(const id of contexts.keys())if(!hostIds.has(id))contexts.delete(id);for(const [id,until]of escaped)if(until<=system.currentTick)escaped.delete(id);
 const elapsed=Date.now()-started;STORM_GIANT_METRICS.currentMs=elapsed;STORM_GIANT_METRICS.currentSolverCalls=STORM_GIANT_METRICS.solves-solvesBefore;STORM_GIANT_METRICS.currentSolvers=[...states.values()].filter(s=>s.solveTick===system.currentTick).length;STORM_GIANT_METRICS.totalMs+=elapsed;STORM_GIANT_METRICS.peakMs=Math.max(STORM_GIANT_METRICS.peakMs,elapsed);for(const s of states.values())finishProfile(s);
};
export const readStormGiant=(id:string,owner:string)=>{const s=states.get(id+"/"+owner);return s?{owner,phase:s.storm.getProperty("decayed:storm_phases"),variant:s.storm.getComponent("minecraft:variant")?.value,diagnosticVersion:GIANT_DIAGNOSTIC_VERSION,impactVersion:"giant-impact-3",effects:STORM_GIANT_EFFECTS,stateAgeTicks:system.currentTick-s.entered,attackAgeTicks:s.attack?system.currentTick-s.attack.started:undefined,simulationSeconds:(system.currentTick-1)/20,idlePhaseSeconds:((system.currentTick-1)%140)/20,blendProgress:s.weight,tick:system.currentTick,lastProcessedTick:s.tick,tickGap:s.tickGap,updatesThisTick:s.tick===system.currentTick?s.updateCount:0,chain:rig(s).joints,mode:s.mode,target:s.target?.id,victim:s.victim?.id,escapeEffort:s.effort,pose:s.motion,command:s.command,idleWeight:1-s.weight,tip:s.chain?.tip,grip:s.chain?.grip,surface:s.surface,terrainDistance:s.surface?.distance,ikError:s.ikError,collision:s.collision,collisionContact:s.collisionContact,attack:s.attack,lastAttack:s.lastAttack,previousPose:s.previousPose,angularVelocity:s.velocity,largestJointDelta:s.largestJointDelta,jointAngles:s.jointAngles,profile:(()=>{const p=readGiantProfile(s.key);return p&&{enabled:p.enabled,until:p.until,thresholdMs:p.thresholdMs,peakMs:p.peakMs,last:p.last};})(),timingUnits:"synchronous wall ms; attack.executionMs is cumulative attack-handler wall ms",reason:s.reason,executionMs:s.executionMs}:undefined;};
registerGiantTentacleForce((kind,token,source)=>{
 if(!/^(lower[1-6]|giant_left|giant_right)$/.test(token))return false;
 const reply=(text:string)=>source instanceof Player?source.sendMessage(text):console.warn(text),storms=source?.isValid?cache.mainStormDragons.filter(storm=>stormGiantEligible(storm)&&storm.dimension.id===source.dimension.id&&tentacleDistance(storm.location,source.location)<=160):[];
 const storm=storms.find(s=>s.id===source?.id)??storms.sort((a,b)=>tentacleDistance(a.location,source!.location)-tentacleDistance(b.location,source!.location))[0],s=storm&&states.get(storm.id+"/"+token);if(!s){reply(token+": no initialized Phase 5 Destroyer within 160 blocks");return true;}
 try{const hit=surface(s,kind==="stab"),target=!hit&&kind==="smack"?findTarget(s):undefined,ok=hit?startAttack(s,kind,hit,true):!!target&&startEntitySmack(s,target,true);sync(s);reply(token+": "+(ok?"started "+kind:s.reason+"; no valid terrain attack"));}catch(error){reply(token+": unavailable terrain");reportCaughtError("systems/stormGiantTentacle","force giant",error,{cooldownTicks:100});}return true;
});
registerGiantTentacleControl((message,sourceEntity)=>{
 const [owner,command="status",thresholdText]=message.trim().toLowerCase().split(/\s+/),reply=(text:string)=>sourceEntity instanceof Player?sourceEntity.sendMessage(text):console.warn(text),storm=sourceEntity?.isValid&&cache.mainStormDragons.filter(stormGiantEligible).filter(s=>s.dimension.id===sourceEntity.dimension.id&&tentacleDistance(s.location,sourceEntity.location)<=160).sort((a,b)=>tentacleDistance(a.location,sourceEntity.location)-tentacleDistance(b.location,sourceEntity.location))[0];
 if(!storm){reply("No initialized Phase 5 Destroyer within 160 blocks");return;}
 const selected=[...states.values()].filter(s=>s.storm.id===storm.id&&(owner==="all"||rig(s).id===owner));if(!selected.length){reply("Use lower1..lower6, giant_left, giant_right or all");return;}
 if(command==="profile_on"||command==="profile_off"){const threshold=thresholdText===undefined?50:Number(thresholdText);if(!Number.isFinite(threshold)||threshold<1||threshold>1000){reply("Spike threshold must be 1..1000 ms");return;}for(const s of selected)giantProfile(s.key,system.currentTick,command==="profile_on",threshold);reply(GIANT_DIAGNOSTIC_VERSION+": "+owner+" "+command+"; 600 ticks, threshold "+threshold+" ms");return;}
 if(command==="history"||command==="dump"){for(const s of selected){const trace=readGiantProfile(s.key),capture=trace?.spike?.frames??trace?.history??[];reply(rig(s).id+": "+capture.length+" bounded frames");for(let i=0;i<capture.length;i+=3){const text="[storm-giant-history] "+JSON.stringify({version:GIANT_DIAGNOSTIC_VERSION,key:s.key,frames:capture.slice(i,i+3)});if(command==="dump")console.warn(text);else reply(text);}}return;}
 if(command==="summary"||owner==="all"&&command==="status"){reply(JSON.stringify({version:GIANT_DIAGNOSTIC_VERSION,tick:system.currentTick,metrics:STORM_GIANT_METRICS,impactVersion:"giant-impact-3",effects:STORM_GIANT_EFFECTS,recentSpikes:readGiantSpikes(),owners:selected.map(s=>({owner:rig(s).id,mode:s.mode,stage:s.attack?.stage,effectCounts:attackEffects(s.attack??s.lastAttack),executionMs:s.executionMs,profile:!!readGiantProfile(s.key),ikError:s.ikError,reason:s.reason}))}));return;}
 for(const s of selected){if(command==="release")release(s,"manual");else if(command==="debug_on"||command==="debug_off")s.debug=command==="debug_on";reply(JSON.stringify(readStormGiant(storm.id,rig(s).id)));}
});
world.beforeEvents.entityHurt.subscribe(event=>{
 const s=hitboxes.get(event.hurtEntity.id);if(!s)return;event.cancel=true;const source=event.damageSource.damagingEntity;if(!source?.isValid||stormInternalTargetReason(source,s.storm)||s.hitTick===system.currentTick||tentacleDistance(source.location,s.chain?.grip??s.storm.location)>6)return;if(system.currentTick-s.hitTick>TENTACLE_DEFENSE.ESCAPE_COMBO_TIMEOUT)s.hits=0;s.hitTick=system.currentTick;const generation=s.generation,entity=event.hurtEntity,point=s.chain?.grip??entity.location;
 scheduleNextTick("systems/stormGiantTentacle","gameplay",()=>{if(states.get(s.key)!==s||s.generation!==generation||!s.storm.isValid||!entity.isValid){STORM_GIANT_METRICS.staleResults++;giantCount(s.key,"staleResults");return;}s.hits++;tentacleHitParticle(entity,point);if(s.victim&&s.hits>=TENTACLE_DEFENSE.ESCAPE_HITS_REQUIRED)release(s,"hit escape");});
});


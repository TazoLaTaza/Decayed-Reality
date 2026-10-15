import { stormSkeleton } from "./stormSkeleton.js";
import type { Vector3 } from "@minecraft/server";
import { closestTentacleDistalContact, tentacleDistance, clamp } from "./proceduralTentacleMath.js";
import type { StormTentaclePose } from "./stormTentaclePose.js";
import { STORM_A1_RIG, STORM_TENTACLE_RIGS } from "./stormTentacleRigData.js";
import type { AttachmentFrame } from "../storm_head/orientationMath.js";

import {
    sampleStormTrack,
    type XYZ,
    type Keyframe,
    type Track,
    type Transform
} from "./tentacle/index.js";

export {
    sampleStormTrack,
    type XYZ,
    type Keyframe,
    type Track,
    type Transform
};

type Bone={name:string;parent:string|null;pivot:XYZ;rotation:XYZ};
export type StormA1Effects={stretch:number;distalScale:number;time:number;sleep:boolean;influence?:number;sleepAmount?:number;idleTime?:number;idleFrom?:number;idleBlend?:number;idleSuppression?:number};
export type StormTentacleReaction={kind:"hurt_low"|"hurt"|"panic";age:number};
export type StormTentacleRigData={idle:Record<string,{animation_length:number;bones:Record<string,Transform>}>;mainChain:string[];visibleVariants:number[];sleep:{bones:Record<string,{rotation:(number|string)[]}>};midpoint:string;stretchBone:string;bones:Bone[];jointNames:string[];controls:{name:string;yaw:number;pitch:number;attackYaw?:number;attackPitch?:number;curl:XYZ;contract:number}[];rest:Record<string,Record<string,{rotation:XYZ;position:XYZ;scale:Track}>>;layouts:Record<number,Record<string,Transform>>;body:Record<string,Transform>;location:Transform;tip:XYZ;tipBone:string;gripBone:string;attack:{animation_length:number;bones:Record<string,Transform>};reactions:Record<StormTentacleReaction["kind"],{animation_length:number;bones:Record<string,Transform>}>};
export const STORM_A1_BLEND_TICKS=60,STORM_A1_ATTACK_TICKS=Math.ceil(STORM_A1_RIG.attack.animation_length*20)+2;
export const STORM_BODY_SWAY_ERROR=0.65;

class SafeBoneMap extends Map<string, Bone> {
 override get(key: string): Bone {
  const existing = super.get(key);
  if (existing) return existing;
  return { name: key, parent: null, pivot: [0, 0, 0], rotation: [0, 0, 0] };
 }
}

const rigMaps = STORM_TENTACLE_RIGS.map(rig => {
 const bones = new SafeBoneMap();
 for (const b of rig.bones) {
  bones.set(b.name, {
   name: b.name,
   parent: b.parent,
   pivot: b.pivot ? [b.pivot[0], b.pivot[1], b.pivot[2]] : [0, 0, 0],
   rotation: b.rotation ? [b.rotation[0], b.rotation[1], b.rotation[2]] : [0, 0, 0]
  });
 }
 for (const b of bones.values()) {
  if (b.parent && !bones.has(b.parent)) {
   b.parent = null;
  }
 }
 if (!bones.has("storm_tilt_roll")) {
  bones.set("storm_tilt_roll", { name: "storm_tilt_roll", parent: null, pivot: [0, 0, 0], rotation: [0, 0, 0] });
 }
 if (!bones.has("storm_tilt_pitch")) {
  bones.set("storm_tilt_pitch", { name: "storm_tilt_pitch", parent: null, pivot: [0, 0, 0], rotation: [0, 0, 0] });
 }
 if (rig.tipBone && !bones.has(rig.tipBone)) {
  const parentName = rig.jointNames[rig.jointNames.length - 1] ?? null;
  bones.set(rig.tipBone, {
   name: rig.tipBone,
   parent: parentName,
   pivot: rig.tip ? [rig.tip[0], rig.tip[1], rig.tip[2]] : [0, 0, 0],
   rotation: [0, 0, 0]
  });
 }
 return {
  bones,
  controls: new Map(rig.controls.map(c => [c.name, c]))
 };
});

export const stormTentacleAttackTicks=(owner=1)=>Math.ceil(STORM_TENTACLE_RIGS[Math.max(0,Math.min(STORM_TENTACLE_RIGS.length-1,(owner||1)-1))].attack.animation_length*20)+2;
export const stormTentacleVisible=(owner:number,variant:number)=>STORM_TENTACLE_RIGS[Math.max(0,Math.min(STORM_TENTACLE_RIGS.length-1,(owner||1)-1))]?.visibleVariants.includes(variant)??false;

export const stormA1BoneTransform=(name:string,pose:StormTentaclePose,variant:number,phase="phase4",attackAge?:number,phaseMix=phase==="phase4_extras"?1:0,reaction?:StormTentacleReaction,effects?:StormA1Effects,owner=1):{rotation:XYZ;position:XYZ;scale:XYZ}=>{
 const safeOwner=Math.max(1,Math.min(STORM_TENTACLE_RIGS.length,owner||1));
 const rig=STORM_TENTACLE_RIGS[safeOwner-1]??STORM_TENTACLE_RIGS[0];
 const rest=rig.rest?.[phase]??rig.rest?.phase4??{};
 const control=rigMaps[safeOwner-1]?.controls?.get(name);
 const base=rest[name];
 const layout=rig.layouts?.[variant]?.[name]??{};
 let rotation:XYZ=[0,0,0],position:XYZ=[0,0,0],scale:XYZ=[1,1,1];
 if(attackAge!==undefined){
  const b=rig.attack?.bones?.[name];
  rotation=[...sampleStormTrack(b?.rotation,attackAge/20,rotation)];
  position=sampleStormTrack(b?.position,attackAge/20,position);
  scale=sampleStormTrack(b?.scale,attackAge/20,scale);
  if(control){
   rotation[1]+=pose.yaw*(control.attackYaw??control.yaw);
   rotation[2]+=pose.pitch*(control.attackPitch??control.pitch)+(1-pose.extension)*control.contract/3;
  }
 }
 else if(base&&control){
  const a=rig.rest?.phase4?.[name]??base,b=rig.rest?.phase4_extras?.[name]??base;
  const animated=(phaseKey:string,key:"rotation"|"position",fallback:XYZ)=>{
   const clip=rig.idle?.[phaseKey];
   if(!clip)return fallback;
   const track=clip.bones?.[name]?.[key];
   const animLen=clip.animation_length||1;
   const time=((effects?.idleTime??0)%animLen+animLen)%animLen;
   const from=((effects?.idleFrom??effects?.idleTime??0)%animLen+animLen)%animLen;
   const blend=effects?.idleBlend??1;
   const live=sampleStormTrack(track,time,fallback);
   const frozen=sampleStormTrack(track,from,fallback);
   const anim=live.map((v,i)=>frozen[i]+(v-frozen[i])*blend) as XYZ;
   return effects?.idleSuppression?anim.map((v,i)=>fallback[i]+(v-fallback[i])*(1-effects.idleSuppression!)) as XYZ:anim;
  };
  const ar=animated("phase4","rotation",a.rotation??[0,0,0]);
  const br=animated("phase4_extras","rotation",b.rotation??[0,0,0]);
  const r=ar.map((v,i)=>v+(br[i]-v)*phaseMix);
  rotation=[
   r[0]+pose.curl*control.curl[0],
   r[1]+pose.yaw*control.yaw+pose.curl*control.curl[1],
   r[2]+pose.pitch*control.pitch+((1-pose.extension)/3+Math.max(0,6-pose.extension*10)/9)*control.contract+pose.curl*control.curl[2]
  ];
  const ap=animated("phase4","position",a.position??[0,0,0]);
  const bp=animated("phase4_extras","position",b.position??[0,0,0]);
  position=ap.map((v,i)=>v+(bp[i]-v)*phaseMix) as XYZ;
  scale=sampleStormTrack(base.scale,0,scale);
 }
 if(name==="wither_storm"){
  const a=rig.body?.phase4,b=rig.body?.phase4_extras;
  const mix=(key:"rotation"|"position")=>{
   const from=a?sampleStormTrack(a[key],0,[0,0,0]):[0,0,0];
   const to=b?sampleStormTrack(b[key],0,[0,0,0]):from;
   return from.map((v,i)=>v+(to[i]-v)*phaseMix) as XYZ;
  };
  rotation=mix("rotation");
  position=mix("position");
  const loc=rig.location?.position?sampleStormTrack(rig.location.position,0,[0,0,0]):[0,0,0];
  position=position.map((v,i)=>v+loc[i]) as XYZ;
  scale=rig.location?.scale?sampleStormTrack(rig.location.scale,0,[1,1,1]):[1,1,1];
 }
 if(reaction&&rig.reactions?.[reaction.kind]?.bones?.[name]){
  const clip=rig.reactions[reaction.kind];
  const animLen=clip.animation_length||1;
  const time=reaction.kind==="hurt"?Math.min(reaction.age/20,animLen):((reaction.age/20)%animLen+animLen)%animLen;
  const offset=sampleStormTrack(clip.bones[name]?.rotation,time,[0,0,0]);
  const weight=0.25*clamp(reaction.age/4,0,1)*(reaction.kind==="panic"&&pose.curl>0.65?0.2:1);
  rotation=rotation.map((v,i)=>v+offset[i]*weight) as XYZ;
 }
 if(effects){
  const influence=effects.influence??1;
  if(control){
   rotation=rotation.map((value,axis)=>{
    const offset=attackAge!==undefined?
     (axis===1?pose.yaw*(control.attackYaw??control.yaw):axis===2?pose.pitch*(control.attackPitch??control.pitch)+(1-pose.extension)*control.contract/3:0):
     pose.curl*control.curl[axis]+(axis===1?pose.yaw*control.yaw:axis===2?pose.pitch*control.pitch+((1-pose.extension)/3+Math.max(0,6-pose.extension*10)/9)*control.contract:0);
    return value-offset*(1-influence);
   }) as XYZ;
  }
  if(name===rig.stretchBone)scale[0]*=1+(effects.stretch-1)*influence;
  if(name===rig.midpoint)scale=scale.map(v=>v*effects.distalScale) as XYZ;
  if(effects.sleep){
   rotation=rotation.map((v,i)=>{
    const value=rig.sleep?.bones?.[name]?.rotation?.[i];
    if(typeof value==="number")return v+value*0.25*influence*(effects.sleepAmount??1);
    if(!value)return v;
    if(typeof value==="string"){
     const match=value.match(/(-?)math\.(sin|cos)\(query\.life_time\*(\d+)\)\*(-?\d+)/);
     if(match){
      return v+(match[1]?-1:1)*Number(match[4])*Math[match[2] as "sin"|"cos"]((effects.time||0)*Number(match[3])*Math.PI/180)*0.25*influence*(effects.sleepAmount??1);
     }
    }
    return v;
   }) as XYZ;
  }
 }
 const lr=sampleStormTrack(layout.rotation,0,[0,0,0]);
 const lp=sampleStormTrack(layout.position,0,[0,0,0]);
 const ls=sampleStormTrack(layout.scale,0,[1,1,1]);
 return{
  rotation:rotation.map((v,i)=>v+lr[i]) as XYZ,
  position:position.map((v,i)=>v+lp[i]) as XYZ,
  scale:scale.map((v,i)=>v*ls[i]) as XYZ
 };
};

const poseFrames=STORM_TENTACLE_RIGS.map(()=>new Map<string,Map<string,ReturnType<typeof stormA1BoneTransform>>>());
const poseFrame=(pose:StormTentaclePose,variant:number,phase:string,attackAge:number|undefined,phaseMix:number,reaction:StormTentacleReaction|undefined,effects:StormA1Effects|undefined,owner:number)=>{
 const safeOwner=Math.max(1,Math.min(STORM_TENTACLE_RIGS.length,owner||1));
 const high=reaction?.kind==="panic"&&pose.curl>0.65?1:0;
 const key=`${variant}/${phase}/${attackAge}/${phaseMix}/${reaction?.kind}/${reaction?.age}/${effects?.stretch}/${effects?.distalScale}/${effects?.time}/${effects?.sleep}/${effects?.idleTime}/${effects?.idleFrom}/${effects?.idleBlend}/${effects?.idleSuppression}/${effects?.influence}/${effects?.sleepAmount}/${high}`;
 const frames=poseFrames[safeOwner-1]??poseFrames[0];
 let frame=frames.get(key);
 if(!frame){
  if(frames.size>=12)frames.clear();
  frame=new Map();
  frames.set(key,frame);
 }
 return frame;
};

const frameTransform=(frame:Map<string,ReturnType<typeof stormA1BoneTransform>>,name:string,pose:StormTentaclePose,variant:number,phase:string,attackAge:number|undefined,phaseMix:number,reaction:StormTentacleReaction|undefined,effects:StormA1Effects|undefined,owner:number)=>{
 const safeOwner=Math.max(1,Math.min(STORM_TENTACLE_RIGS.length,owner||1));
 const high=reaction?.kind==="panic"&&pose.curl>0.65?1:0;
 let base=frame.get(name);
 if(!base){
  base=stormA1BoneTransform(name,{yaw:0,pitch:0,curl:high,extension:1},variant,phase,attackAge,phaseMix,reaction,effects,safeOwner);
  frame.set(name,base);
 }
 if(!base||!base.rotation||!base.position||!base.scale){
  base={rotation:[0,0,0],position:[0,0,0],scale:[1,1,1]};
 }
 const control=rigMaps[safeOwner-1]?.controls?.get(name);
 const rotation:XYZ=[base.rotation[0],base.rotation[1],base.rotation[2]];
 const influence=effects?.influence??1;
 const rig=STORM_TENTACLE_RIGS[safeOwner-1]??STORM_TENTACLE_RIGS[0];
 const restPhase=rig.rest?.[phase]??rig.rest?.phase4;
 if(control&&attackAge!==undefined){
  rotation[1]+=pose.yaw*(control.attackYaw??control.yaw)*influence;
  rotation[2]+=(pose.pitch*(control.attackPitch??control.pitch)+(1-pose.extension)*control.contract/3)*influence;
 }
 else if(control&&restPhase?.[name]){
  const curl=pose.curl-high;
  rotation[0]+=curl*control.curl[0]*influence;
  rotation[1]+=(pose.yaw*control.yaw+curl*control.curl[1])*influence;
  rotation[2]+=(pose.pitch*control.pitch+((1-pose.extension)/3+Math.max(0,6-pose.extension*10)/9)*control.contract+curl*control.curl[2])*influence;
 }
 return{
  rotation:[rotation[0],rotation[1],rotation[2]] as XYZ,
  position:[base.position[0],base.position[1],base.position[2]] as XYZ,
  scale:[base.scale[0],base.scale[1],base.scale[2]] as XYZ
 };
};

export const stormA1Articulation=(origin:Vector3,orientation:{x:number;y:number},pose:StormTentaclePose,variant=1,phase="phase4",scale=1,attackAge?:number,phaseMix=phase==="phase4_extras"?1:0,reaction?:StormTentacleReaction,effects?:StormA1Effects,owner=1,tilt?:AttachmentFrame)=>{
 const safeOwner=Math.max(1,Math.min(STORM_TENTACLE_RIGS.length,owner||1));
 const rig=STORM_TENTACLE_RIGS[safeOwner-1]??STORM_TENTACLE_RIGS[0];
 const map=rigMaps[safeOwner-1]?.bones??rigMaps[0].bones;
 const frame=poseFrame(pose,variant,phase,attackAge,phaseMix,reaction,effects,safeOwner);
 const point=stormSkeleton(
  map,
  origin,
  orientation,
  scale,
  name=>{
   const t=frameTransform(frame,name,pose,variant,phase,attackAge,phaseMix,reaction,effects,safeOwner);
   return (t&&t.rotation&&t.position&&t.scale)?t:{rotation:[0,0,0],position:[0,0,0],scale:[1,1,1]};
  },
  tilt
 );
 const joints=rig.jointNames.map(name=>{
  const b=map.get(name);
  return point(b?.pivot??[0,0,0],name);
 });
 const tip=point(rig.tip??[0,0,0],rig.tipBone);
 const gripIndex=rig.jointNames.indexOf(rig.gripBone);
 const grip=gripIndex>=0?joints[gripIndex]:(joints[joints.length-1]??tip);
 const points=[...joints.filter((_,i)=>rig.mainChain.includes(rig.jointNames[i])),tip];
 const cutIndex=rig.mainChain.indexOf(rig.midpoint);
 const cut=cutIndex>=0?cutIndex:Math.floor(points.length/2);
 const center=point([-8,385.00001,-48],"wither_storm");
 const axis=(offset:XYZ)=>{const p=point(offset,"wither_storm");return{x:p.x-center.x,y:p.y-center.y,z:p.z-center.z};};
 const axes=[axis([200,385.00001,-48]),axis([-8,577.00002,-48]),axis([-8,385.00001,136])];
 return{
  body:{center,axes},
  joints,
  tip:effects?.distalScale===0?points[cut]:tip,
  grip:effects?.distalScale===0?points[cut]:grip,
  root:joints[0]??center,
  points:effects?.distalScale===0?points.slice(0,cut+1):points
 };
};

export const stormA1SurfaceContact=(points:Vector3[],bounds:{center:Vector3;extent:Vector3},start=8,end=points.length-1)=>{
 let best={point:points[start]??points[0],surface:bounds.center,distance:Infinity};
 for(let i=Math.max(1,start);i<=Math.min(end,points.length-1);i++){
  const from=points[i-1],to=points[i],delta={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z},cuts=[0,1];
  for(const axis of ["x","y","z"] as const)if(Math.abs(delta[axis])>1e-9)for(const sign of [-1,1]){const t=(bounds.center[axis]+sign*bounds.extent[axis]-from[axis])/delta[axis];if(t>0&&t<1)cuts.push(t);}
  cuts.sort((a,b)=>a-b);
  for(let j=1;j<cuts.length;j++){
   const low=cuts[j-1],high=cuts[j],middle=(low+high)/2;let numerator=0,denominator=0;
   for(const axis of ["x","y","z"] as const){const value=from[axis]+delta[axis]*middle,bound=clamp(value,bounds.center[axis]-bounds.extent[axis],bounds.center[axis]+bounds.extent[axis]);if(value!==bound){numerator+=delta[axis]*(from[axis]-bound);denominator+=delta[axis]**2;}}
   const t=denominator?clamp(-numerator/denominator,low,high):middle,point={x:from.x+delta.x*t,y:from.y+delta.y*t,z:from.z+delta.z*t},surface={x:clamp(point.x,bounds.center.x-bounds.extent.x,bounds.center.x+bounds.extent.x),y:clamp(point.y,bounds.center.y-bounds.extent.y,bounds.center.y+bounds.extent.y),z:clamp(point.z,bounds.center.z-bounds.extent.z,bounds.center.z+bounds.extent.z)},distance=tentacleDistance(point,surface);
   if(distance<best.distance)best={point,surface,distance};
  }
 }
 return best;
};

export const solveStormA1=(target:Vector3,current:StormTentaclePose,evaluate:(pose:StormTentaclePose)=>ReturnType<typeof stormA1Articulation>,curl=0,grip=false,curlFloor=0.68,distal=false,holdingEvaluate?:typeof evaluate,steps?:readonly number[],allowCurl=true,constraint?:(chain:ReturnType<typeof stormA1Articulation>)=>number,contactStart=8,tipOnly=false,minimumImprovement=0)=>{
 let pose={...current,curl},evaluations=0;const scores=new Map<string,number>();
 const score=(p:StormTentaclePose)=>{
  evaluations++;
  const key=`${p.yaw}/${p.pitch}/${p.curl}/${p.extension}`,cached=scores.get(key);
  if(cached!==undefined)return cached;
  const chain=evaluate(p);
  if(!chain||!chain.points||chain.points.length<2){
   scores.set(key,Infinity);
   return Infinity;
  }
  const length=chain.points.slice(1).reduce((sum,point,i)=>sum+tentacleDistance(point,chain.points[i]),0),near=!grip&&curl<=0.55&&tentacleDistance(chain.root,target)<length*0.75,error=tipOnly?tentacleDistance(chain.tip,target):distal||near?closestTentacleDistalContact(chain.points,target,contactStart).distance:tentacleDistance(grip||curl>0.55?chain.grip:chain.tip,target);
  const result=(holdingEvaluate&&grip?Math.max(error,tentacleDistance(holdingEvaluate(p).grip,target)):error)+(constraint?.(chain)??0)*1000;
  scores.set(key,result);
  return result;
 };
 let error=score(pose);
 for(const step of (steps??(grip?[15,7.5,3]:[30,15,7.5])))for(const key of (grip&&allowCurl?["yaw","pitch","extension","curl"]:["yaw","pitch","extension"]) as ("yaw"|"pitch"|"extension"|"curl")[])for(const sign of [-1,1]){
  const candidate={...pose,[key]:clamp(pose[key]+sign*(key==="extension"||key==="curl"?step/90:step),key==="curl"?curlFloor:key==="extension"?0:-90,key==="extension"||key==="curl"?1:90)},value=score(candidate);
  if(value<error-minimumImprovement){pose=candidate;error=value;}if(error<0.4)return{pose,error,evaluations};
 }
 return{pose,error,evaluations};
};

import type { Vector3 } from "@minecraft/server";
import type { AttachmentFrame } from "../storm_head/orientationMath.js";
import { stormSkeleton } from "./stormSkeleton.js";
import type { SkeletonBone,SkeletonTransform,SkeletonCache } from "./stormSkeleton.js";
import { sampleStormTrack } from "./stormTentacleRig.js";
import { closestTentacleDistalContact,tentacleDistance } from "./proceduralTentacleMath.js";
import { STORM_BODY_CONSTRAINT } from "./stormBodyConstraint.js";
import { GIANT_REST,quantizeGiantPose } from "./stormGiantFrame.js";
import type { GiantPose } from "./stormGiantFrame.js";
import { STORM_GIANT_RIGS } from "./stormGiantRigData.js";
import { STORM_DEVOUR_RIGS } from "./stormDevourRigData.js";
type XYZ=[number,number,number];
type Clip={animation_length:number;bones:Record<string,{rotation?:Parameters<typeof sampleStormTrack>[0];position?:Parameters<typeof sampleStormTrack>[0];scale?:Parameters<typeof sampleStormTrack>[0]}>};
export type GiantRig={id:string;channel:string;slot:number;side:boolean;joints:string[];controls:{name:string;yaw:number;pitch:number;bend:XYZ;smack?:{yaw:number;pitch:number;bend:XYZ};slam?:{yaw:number;pitch:number;bend:XYZ};stab?:{yaw:number;pitch:number;bend:XYZ}}[];bones:SkeletonBone[];tip:XYZ;tipBone:string;radius:number;radii:number[];idle:Clip;idle55:Clip;damage:Record<number,Clip>;grab?:Clip;smack?:Clip;visibleVariants:number[];terminalGrip?:boolean;idlePhase?:number;attachment?:Clip;body?:{bone:string;bones:SkeletonBone[];center:XYZ;axes:XYZ[]}};
export type GiantPlayback={time:number;weight:number;extra:number;growth?:XYZ;damage?:number;grab?:number;extension?:number;smackTime?:number;smackWeight?:number;attack?:"smack"|"slam"|"stab"};
class SafeBoneMap extends Map<string, SkeletonBone> {
 override get(key: string): SkeletonBone {
  const existing = super.get(key);
  if (existing) return existing;
  return { name: key, parent: null, pivot: [0, 0, 0], rotation: [0, 0, 0] };
 }
}

const rigs=[...STORM_GIANT_RIGS,...STORM_DEVOUR_RIGS];
const maps=rigs.map(r=>{
 const bones=new SafeBoneMap();
 for(const b of r.bones){
  bones.set(b.name,{
   name:b.name,
   parent:b.parent,
   pivot:b.pivot?[b.pivot[0],b.pivot[1],b.pivot[2]]:[0,0,0],
   rotation:b.rotation?[b.rotation[0],b.rotation[1],b.rotation[2]]:[0,0,0]
  });
 }
 for(const b of bones.values()){
  if(b.parent&&!bones.has(b.parent)){
   b.parent=null;
  }
 }
 if(r.tipBone&&!bones.has(r.tipBone)){
  const parentName=r.joints[r.joints.length-1]??null;
  bones.set(r.tipBone,{name:r.tipBone,parent:parentName,pivot:r.tip?[r.tip[0],r.tip[1],r.tip[2]]:[0,0,0],rotation:[0,0,0]});
 }
 if(!bones.has("wither_storm")){
  bones.set("wither_storm",{name:"wither_storm",parent:null,pivot:[-1.677,-34.1472,-2.6],rotation:[0,0,0]});
 }
 return{bones,controls:new Map(r.controls.map(c=>[c.name,c]))};
});

const bodyMaps=rigs.map(r=>{
 if(!r.body)return undefined;
 const bones=new SafeBoneMap();
 for(const b of r.body.bones){
  bones.set(b.name,{
   name:b.name,
   parent:b.parent,
   pivot:b.pivot?[b.pivot[0],b.pivot[1],b.pivot[2]]:[0,0,0],
   rotation:b.rotation?[b.rotation[0],b.rotation[1],b.rotation[2]]:[0,0,0]
  });
 }
 for(const b of bones.values()){
  if(b.parent&&!bones.has(b.parent)){
   b.parent=null;
  }
 }
 return bones;
});

const fixedBones=maps.map(({bones,controls})=>new Set([...bones.keys()].filter(name=>{
 const visited=new Set<string>();
 for(let bone:SkeletonBone|undefined=bones.get(name);bone;bone=(bone.parent&&!visited.has(bone.parent))?bones.get(bone.parent):undefined){
  visited.add(bone.name);
  if(controls.has(bone.name))return false;
 }
 return true;
})));

const skeletonCaches:{key:(number|string|undefined)[];cache:SkeletonCache}[]=[];
const giantSkeletonCache=(owner:number,origin:Vector3,rotation:{x:number;y:number},scale:number,play:GiantPlayback)=>{
 const safeOwner=Math.max(0,Math.min(rigs.length-1,owner||0));
 const key=[origin.x,origin.y,origin.z,rotation.x,rotation.y,scale,play.time,play.weight,play.extra,play.growth?.[0],play.growth?.[1],play.growth?.[2],play.damage,play.grab,play.extension,play.smackTime,play.smackWeight,play.attack];
 const previous=skeletonCaches[safeOwner];
 if(previous&&key.every((value,i)=>Object.is(value,previous.key[i])))return previous.cache;
 const cache={bones:fixedBones[safeOwner]??new Set<string>(),matrices:new Map<string,number[]>()};
 skeletonCaches[safeOwner]={key,cache};
 return cache;
};

type GiantBaseTransform={rotation:XYZ;position:XYZ;scale:XYZ;weight:number};
const giantBaseFrames:Map<string,Map<string,GiantBaseTransform>>[]=rigs.map(()=>new Map());
const getGiantBaseFrame=(owner:number,play:GiantPlayback):Map<string,GiantBaseTransform>=>{
 const safeOwner=Math.max(0,Math.min(rigs.length-1,owner||0));
 const frames=giantBaseFrames[safeOwner]??(giantBaseFrames[0]??new Map());
 const key=`${play.time}/${play.weight}/${play.extra}/${play.growth?.[0]}/${play.growth?.[1]}/${play.growth?.[2]}/${play.damage}/${play.grab}/${play.extension}/${play.smackTime}/${play.smackWeight}/${play.attack}`;
 let frame=frames.get(key);
 if(!frame){if(frames.size>=12)frames.clear();frame=new Map();frames.set(key,frame);}
 return frame;
};

const computeGiantBaseTransform=(owner:number,name:string,play:GiantPlayback):GiantBaseTransform=>{
 const safeOwner=Math.max(0,Math.min(rigs.length-1,owner||0));
 const rig=rigs[safeOwner]??rigs[0];
 const baseControl=maps[safeOwner]?.controls?.get(name);
 const grabWeight=play.grab??0;
 const grab=rig.grab?.bones?.[name];
 const distalGrab=!!grab&&rig.joints.indexOf(name)>=rig.joints.length-4;
 const rotation:XYZ=[0,0,0],position:XYZ=[0,0,0],scale:XYZ=[1,1,1];
 if(play.weight<1){
  for(const [clip,mix]of [[rig.idle,1-play.extra],[rig.idle55,play.extra]] as const){
   if(mix===0||!clip)continue;
   const b=clip.bones?.[name],time=play.time%(clip.animation_length||1);
   for(const [key,out,base]of [["rotation",rotation,0],["position",position,0],["scale",scale,1]] as const){
    const values=sampleStormTrack(b?.[key],time,[base,base,base]);
    for(let axis=0;axis<3;axis++)out[axis]+=(values[axis]-base)*mix*(1-play.weight)*(1-grabWeight);
   }
  }
 }
 if(rig.idlePhase!==undefined&&name===rig.joints[0]){
  rotation[1]+=Math.sin(play.time*21*Math.PI/180+rig.idlePhase)*3*(1-play.weight);
  rotation[2]+=Math.sin(play.time*17*Math.PI/180+rig.idlePhase+43*Math.PI/180)*2*(1-play.weight);
 }
 if(distalGrab&&grabWeight>0&&grab){
  const values=sampleStormTrack(grab.rotation,0,[0,0,0]);
  for(let axis=0;axis<3;axis++)rotation[axis]+=values[axis]*grabWeight;
 }
 if(name===rig.joints[0]&&!rig.side)scale[0]*=play.extension??1;
 if(rig.side&&rig.smack&&(play.smackWeight??0)>0){
  const bone=rig.smack.bones?.[name];
  for(const [key,out,base]of [["rotation",rotation,0],["position",position,0],["scale",scale,1]] as const){
   const values=sampleStormTrack(bone?.[key],play.smackTime??0,[base,base,base]);
   for(let axis=0;axis<3;axis++)out[axis]+=(values[axis]-base)*(play.smackWeight??0);
  }
 }
 const damaged=rig.damage?.[play.damage??0]?.bones?.[name];
 if(damaged){
  for(const [key,out,base]of [["rotation",rotation,0],["position",position,0],["scale",scale,1]] as const){
   const values=sampleStormTrack(damaged[key],0,[base,base,base]);
   for(let axis=0;axis<3;axis++)if(key==="scale")out[axis]*=values[axis];else out[axis]+=values[axis];
  }
 }
 if(rig.attachment){
  const bone=rig.attachment.bones?.[name];
  for(const [key,out,base]of [["rotation",rotation,0],["position",position,0],["scale",scale,1]] as const){
   const values=sampleStormTrack(bone?.[key],play.time,[base,base,base]);
   for(let axis=0;axis<3;axis++)if(key==="scale")out[axis]*=values[axis];else out[axis]+=values[axis];
  }
 }
 else if(name==="wither_storm"){rotation[0]=0;rotation[1]=0;rotation[2]=0;position[0]=20;position[1]=-408;position[2]=33;scale[0]=1.3;scale[1]=1.3;scale[2]=1.3;}
 else{
  if(name==="skM0_witherstormStageC_tentaclesLower")position[1]-=50;
  if(name==="huge_tentacles"&&play.growth){
   position[1]+=1+.001*play.growth[1];
   for(let i=0;i<3;i++)scale[i]*=1+(i===1?.0007:.001)*play.growth[i];
  }
 }
 const weight=baseControl?play.weight*(distalGrab?1-grabWeight:1)*(rig.side&&name!==rig.joints[0]?1-(play.smackWeight??0):1):0;
 return{rotation,position,scale,weight};
};

export const giantBoneTransform=(owner:number,name:string,pose:GiantPose,play:GiantPlayback):SkeletonTransform=>{
 const safeOwner=Math.max(0,Math.min(rigs.length-1,owner||0));
 const rig=rigs[safeOwner]??rigs[0];
 if(name==="wither_storm")return{rotation:[0,0,0],position:[20,-408,33],scale:[1.3,1.3,1.3]};
 const frame=getGiantBaseFrame(safeOwner,play);
 let base=frame.get(name);
 if(!base){base=computeGiantBaseTransform(safeOwner,name,play);frame.set(name,base);}
 if(!base||!base.rotation||!base.position||!base.scale){
  base={rotation:[0,0,0],position:[0,0,0],scale:[1,1,1],weight:0};
 }
 if(rig.attachment)return{rotation:[base.rotation[0],base.rotation[1],base.rotation[2]],position:[base.position[0],base.position[1],base.position[2]],scale:[base.scale[0],base.scale[1],base.scale[2]]};
 const baseControl=maps[safeOwner]?.controls?.get(name);
 const attackControl=play.attack&&baseControl?.[play.attack];
 const control=attackControl&&baseControl?{yaw:baseControl.yaw+(attackControl.yaw-baseControl.yaw)*pose.bend,pitch:baseControl.pitch+(attackControl.pitch-baseControl.pitch)*pose.bend,bend:attackControl.bend}:baseControl;
 const rotation:XYZ=[base.rotation[0],base.rotation[1],base.rotation[2]];
 if(control&&base.weight>0){
  for(let axis=0;axis<3;axis++)rotation[axis]+=pose.bend*control.bend[axis]*base.weight;
  rotation[1]+=pose.yaw*control.yaw*base.weight;
  rotation[2]+=pose.pitch*control.pitch*base.weight;
 }
 return{rotation,position:[base.position[0],base.position[1],base.position[2]],scale:[base.scale[0],base.scale[1],base.scale[2]]};
};

export const giantDamageStage=(health:number)=>health<200?8:health<300?7:health<500?6:health<600?5:health<800?4:health<850?3:health<900?2:health<950?1:0;
export const giantChainVisible=(owner:number,damage:number)=>{
 const safeOwner=Math.max(0,Math.min(rigs.length-1,owner||0));
 return !rigs[safeOwner].joints.some(name=>sampleStormTrack(rigs[safeOwner].damage[damage]?.bones?.[name]?.scale,0,[1,1,1]).some(v=>v<=.001));
};

export const GIANT_BODY_CACHE_METRICS={builds:0,reuses:0};
let sharedBody:{key:number[];shape:{center:Vector3;axes:Vector3[]}}|undefined;

const devourBody=(owner:number,origin:Vector3,rotation:{x:number;y:number},scale:number,transform:(name:string)=>SkeletonTransform,tilt?:AttachmentFrame)=>{
 const safeOwner=Math.max(0,Math.min(rigs.length-1,owner||0));
 const rig=rigs[safeOwner]??rigs[0];
 const body=rig.body!;
 const map=bodyMaps[safeOwner]!;
 const key=[origin.x,origin.y,origin.z,rotation.x,rotation.y,scale,...body.center,...body.axes.flat()];
 for(let bone:SkeletonBone|undefined=map.get(body.bone);bone;bone=bone.parent?map.get(bone.parent):undefined){
  const t=transform(bone.name);
  const r=t?.rotation??[0,0,0],p=t?.position??[0,0,0],s=t?.scale??[1,1,1];
  key.push(...bone.pivot,...bone.rotation,...r,...p,...s);
 }
 if(tilt)key.push(Number(tilt.active),tilt.pivot.x,tilt.pivot.y,tilt.pivot.z,...tilt.localPivot,...[tilt.basis.left,tilt.basis.up,tilt.basis.forward].flatMap(p=>[p.x,p.y,p.z]));
 if(sharedBody&&key.length===sharedBody.key.length&&key.every((v,i)=>Object.is(v,sharedBody!.key[i]))){GIANT_BODY_CACHE_METRICS.reuses++;return sharedBody.shape;}
 const point=stormSkeleton(map,origin,rotation,scale,transform,tilt);
 const center=point(body.center,body.bone);
 const shape={center,axes:body.axes.map(p=>{const end=point(p,body.bone);return{x:end.x-center.x,y:end.y-center.y,z:end.z-center.z};})};
 GIANT_BODY_CACHE_METRICS.builds++;
 sharedBody={key,shape};
 return shape;
};

export const giantArticulation=(owner:number,origin:Vector3,rotation:{x:number;y:number},scale:number,pose:GiantPose,play:GiantPlayback,tilt?:AttachmentFrame)=>{
 const safeOwner=Math.max(0,Math.min(rigs.length-1,owner||0));
 const rig=rigs[safeOwner]??rigs[0];
 const map=maps[safeOwner]?.bones??maps[0].bones;
 const transform=(name:string):SkeletonTransform=>{
  const t=giantBoneTransform(safeOwner,name,pose,play);
  return (t&&t.rotation&&t.position&&t.scale)?t:{rotation:[0,0,0],position:[0,0,0],scale:[1,1,1]};
 };
 const point=stormSkeleton(map,origin,rotation,scale,transform,tilt,giantSkeletonCache(safeOwner,origin,rotation,scale,play));
 const joints=rig.joints.map(name=>{
  const b=map.get(name);
  return point(b?.pivot??[0,0,0],name);
 });
 const tip=point(rig.tip??[0,0,0],rig.tipBone);
 const bodyPoint=point,bodyBone="main_body";
 const center=rig.body?origin:bodyPoint([-924.35534,307.15873,871.7382],bodyBone);
 const axis=(p:XYZ)=>{const end=bodyPoint(p,bodyBone);return{x:end.x-center.x,y:end.y-center.y,z:end.z-center.z};};
 return{
  body:rig.body?devourBody(safeOwner,origin,rotation,scale,transform,tilt):{center,axes:[[-716.35534,307.15873,871.7382],[-924.35534,499.15873,871.7382],[-924.35534,307.15873,1055.7382]].map(p=>axis(p as XYZ))},
  points:[...joints,tip],
  joints,
  root:joints[0]??center,
  tip,
  grip:rig.terminalGrip?tip:joints[Math.max(0,joints.length-3)]
 };
};

export const giantSelfPenalty=(points:Vector3[],radius:number)=>{
 let penalty=0;
 for(let i=4;i<points.length;i++)for(let j=1;j<i-2;j++){
  const p=points[i],a=points[j-1],b=points[j],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,length=dx*dx+dy*dy+dz*dz,t=length?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy+(p.z-a.z)*dz)/length)):0;
  penalty=Math.max(penalty,radius*.6-Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t,p.z-a.z-dz*t));
 }
 return Math.max(0,penalty);
};

const giantClearances=new WeakMap<object,number[]>();
const giantClearance=(chain:ReturnType<typeof giantArticulation>)=>{
 const cached=giantClearances.get(chain);if(cached)return cached;const {center,axes}=chain.body,inverse=axes.map(a=>1/(a.x*a.x+a.y*a.y+a.z*a.z)/STORM_BODY_CONSTRAINT.coreScale),values:number[]=[],a=[0,0,0],d=[0,0,0];
 for(let i=1;i<chain.points.length;i++){const from=chain.points[i-1],to=chain.points[i];for(let k=0;k<3;k++){const axis=axes[k];a[k]=((from.x-center.x)*axis.x+(from.y-center.y)*axis.y+(from.z-center.z)*axis.z)*inverse[k];d[k]=((to.x-from.x)*axis.x+(to.y-from.y)*axis.y+(to.z-from.z)*axis.z)*inverse[k];}const length=d[0]*d[0]+d[1]*d[1]+d[2]*d[2],t=length?Math.max(0,Math.min(1,-(a[0]*d[0]+a[1]*d[1]+a[2]*d[2])/length)):0;values.push(Math.hypot(a[0]+d[0]*t,a[1]+d[1]*t,a[2]+d[2]*t)-1);}
 giantClearances.set(chain,values);return values;
};

export const giantBodyPenalty=(chain:ReturnType<typeof giantArticulation>,authored:ReturnType<typeof giantArticulation>)=>{
 if(!STORM_BODY_CONSTRAINT.enabled)return 0;const current=giantClearance(chain),base=giantClearance(authored);let penalty=0;for(let i=0;i<current.length;i++)penalty=Math.max(penalty,Math.min(0,base[i])-current[i]-STORM_BODY_CONSTRAINT.tolerance);return Math.max(0,penalty);
};

export const solveGiant=(owner:number,target:Vector3,current:GiantPose,evaluate:(p:GiantPose)=>ReturnType<typeof giantArticulation>,tipOnly=true,steps:readonly number[]=[24,12,6,3,360/126],bend?:number)=>{
 const safeOwner=Math.max(0,Math.min(rigs.length-1,owner||0));
 const rig=rigs[safeOwner]??rigs[0];
 const rest=evaluate(GIANT_REST);
 const radius=rig.radius;
 const cache=new Map<number,{score:number;error:number;valid:boolean}>();
 let evaluations=0,iterations=0;
 const restSelf=rig.side?giantSelfPenalty(rest.points,radius):0;
 const score=(pose:GiantPose)=>{
  const key=Math.round(pose.yaw*126/360+63)+Math.round(pose.pitch*126/360+63)*128+Math.round(pose.bend*6)*16384;
  const prior=cache.get(key);
  if(prior)return prior;
  const chain=evaluate(pose);
  evaluations++;
  if(!chain||!chain.points||chain.points.length<2){
   const val={error:Infinity,valid:false,score:Infinity};
   cache.set(key,val);
   return val;
  }
  const error=tipOnly||rig.terminalGrip?tentacleDistance(chain.tip,target):closestTentacleDistalContact(chain.points,target,Math.max(2,chain.points.length-5)).distance;
  const penalty=giantBodyPenalty(chain,rest)+Math.max(0,giantSelfPenalty(chain.points,radius)-restSelf);
  const valid=Number.isFinite(error+penalty)&&penalty<=.01;
  const value={error:Number.isFinite(error)?error:Infinity,valid,score:valid?error+(Math.abs(pose.yaw-current.yaw)+Math.abs(pose.pitch-current.pitch))*.01+Math.abs(pose.bend-current.bend)*(rig.terminalGrip?5:2):Infinity};
  cache.set(key,value);
  return value;
 };
 const improve=(start:GiantPose,search:readonly number[])=>{
  let pose=start,best=score(pose);
  for(const step of search){
   iterations++;
   for(const key of ["yaw","pitch"] as const)for(const sign of [-1,1]){
    const next=quantizeGiantPose({...pose,[key]:pose[key]+step*sign},rig.side);
    const value=score(next);
    if(value.score<best.score-.01){pose=next;best=value;}
   }
  }
  return{pose,best};
 };
 let seed=quantizeGiantPose({...current,bend:bend??current.bend},rig.side);
 if(rig.side&&steps[0]>=24&&score(seed).error>60){
  let best=score(seed);
  for(const yaw of [-90,-45,0,45,90])for(const pitch of [-90,-45,0,45,90]){
   const next=quantizeGiantPose({...seed,yaw,pitch},true);
   const value=score(next);
   if(value.score<best.score-.01){seed=next;best=value;}
  }
 }
 let result=improve(seed,bend===undefined?steps.slice(0,2):steps);
 if(bend===undefined){
  for(const b of rig.side?[0,1]:[0,1/6,1/3,1/2,2/3,5/6,1]){
   const next=improve(quantizeGiantPose({...current,bend:b},rig.side),steps.slice(0,2));
   if(next.best.score<result.best.score-.01)result=next;
  }
  result=improve(result.pose,steps.slice(2));
 }
 return{pose:result.best.valid?result.pose:quantizeGiantPose(current,rig.side),error:result.best.error,score:result.best.score,valid:result.best.valid,evaluations,iterations};
};

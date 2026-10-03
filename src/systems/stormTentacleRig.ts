import type { Vector3 } from "@minecraft/server";
import { rotateXYZ, tentacleLocalToWorld, closestTentacleDistalContact, tentacleDistance, clamp } from "./proceduralTentacleMath.js";
import type { StormTentaclePose } from "./stormTentaclePose.js";
import { STORM_A1_RIG } from "./stormTentacleRigData.js";

type XYZ=[number,number,number];
type Keyframe=XYZ|{pre?:XYZ;post:XYZ;lerp_mode?:string};
type Track=number|XYZ|Record<string,Keyframe>;
type Transform={rotation?:Track;position?:Track;scale?:Track};
type Bone={name:string;parent:string|null;pivot:XYZ;rotation:XYZ};
export type StormA1Effects={stretch:number;distalScale:number;time:number;sleep:boolean};
export type StormTentacleReaction={kind:"hurt_low"|"hurt"|"panic";age:number};
export type StormTentacleRigData={sleep:{bones:Record<string,{rotation:(number|string)[]}>};midpoint:string;stretchBone:string;bones:Bone[];jointNames:string[];controls:{name:string;yaw:number;pitch:number;attackYaw?:number;attackPitch?:number;curl:XYZ;contract:number}[];rest:Record<string,Record<string,{rotation:XYZ;position:XYZ;scale:Track}>>;layouts:Record<number,Record<string,Transform>>;body:Record<string,Transform>;location:Transform;tip:XYZ;tipBone:string;gripBone:string;attack:{animation_length:number;bones:Record<string,Transform>};reactions:Record<StormTentacleReaction["kind"],{animation_length:number;bones:Record<string,Transform>}>};
export const STORM_A1_BLEND_TICKS=40,STORM_A1_ATTACK_TICKS=Math.ceil(STORM_A1_RIG.attack.animation_length*20)+2;
export const STORM_BODY_SWAY_ERROR=0.65;
const boneMap=new Map(STORM_A1_RIG.bones.map(b=>[b.name,b])),controlMap=new Map(STORM_A1_RIG.controls.map(c=>[c.name,c]));
const tracks=new WeakMap<Record<string,Keyframe>,[string,Keyframe][]>();
export const sampleStormTrack=(track:Track|undefined,time:number,fallback:XYZ):XYZ=>{
 if(track===undefined)return fallback;
 if(typeof track==="number")return[track,track,track];
 if(Array.isArray(track))return track;
 let entries=tracks.get(track);if(!entries){entries=Object.entries(track).sort((a,b)=>Number(a[0])-Number(b[0]));tracks.set(track,entries);}
 const keys=entries.map(([key])=>Number(key)),post=(index:number)=>{const v=entries![Math.max(0,Math.min(keys.length-1,index))][1];return Array.isArray(v)?v:v.post;};
 const at=(index:number,side:"pre"|"post")=>{const v=entries![index][1];return Array.isArray(v)?v:v[side]??v.post;};
 if(time<keys[0])return at(0,"pre");if(time===keys[0])return post(0);if(time>=keys[keys.length-1])return post(keys.length-1);
 const right=keys.findIndex(k=>k>time),left=right-1,t=(time-keys[left])/(keys[right]-keys[left]),a=post(left),b=at(right,"pre"),entry=entries[right][1];
 const curved=!Array.isArray(entry)&&entry.lerp_mode==="catmullrom";
 return a.map((v,axis)=>curved?0.5*((2*v)+(-post(left-1)[axis]+b[axis])*t+(2*post(left-1)[axis]-5*v+4*b[axis]-post(right+1)[axis])*t*t+(-post(left-1)[axis]+3*v-3*b[axis]+post(right+1)[axis])*t*t*t):v+(b[axis]-v)*t) as XYZ;
};
export const stormA1BoneTransform=(name:string,pose:StormTentaclePose,variant:number,phase="phase4",attackAge?:number,phaseMix=phase==="phase4_extras"?1:0,reaction?:StormTentacleReaction,effects?:StormA1Effects):{rotation:XYZ;position:XYZ;scale:XYZ}=>{
 const rig=STORM_A1_RIG,rest=rig.rest[phase]??rig.rest.phase4,control=controlMap.get(name),base=rest[name],layout=rig.layouts[variant]?.[name]??{};
 let rotation:XYZ=[0,0,0],position:XYZ=[0,0,0],scale:XYZ=[1,1,1];
 if(attackAge!==undefined){const b=rig.attack.bones[name];rotation=[...sampleStormTrack(b?.rotation,attackAge/20,rotation)];position=sampleStormTrack(b?.position,attackAge/20,position);scale=sampleStormTrack(b?.scale,attackAge/20,scale);if(control){rotation[1]+=pose.yaw*(control.attackYaw??control.yaw);rotation[2]+=pose.pitch*(control.attackPitch??control.pitch)+(1-pose.extension)*control.contract/3;}}
 else if(base&&control){const a=rig.rest.phase4[name],b=rig.rest.phase4_extras[name],r=a.rotation.map((v,i)=>v+(b.rotation[i]-v)*phaseMix);rotation=[r[0]+pose.curl*control.curl[0],r[1]+pose.yaw*control.yaw+pose.curl*control.curl[1],r[2]+pose.pitch*control.pitch+((1-pose.extension)/3+Math.max(0,6-pose.extension*10)/9)*control.contract+pose.curl*control.curl[2]];position=a.position.map((v,i)=>v+(b.position[i]-v)*phaseMix) as XYZ;scale=sampleStormTrack(base.scale,0,scale);}
 if(name==="wither_storm"){
  const a=rig.body.phase4,b=rig.body.phase4_extras,mix=(key:"rotation"|"position")=>{const from=sampleStormTrack(a[key],0,[0,0,0]),to=sampleStormTrack(b[key],0,[0,0,0]);return from.map((v,i)=>v+(to[i]-v)*phaseMix) as XYZ;};
  rotation=mix("rotation");position=mix("position");
  const loc=sampleStormTrack(rig.location.position,0,[0,0,0]);position=position.map((v,i)=>v+loc[i]) as XYZ;scale=sampleStormTrack(rig.location.scale,0,[1,1,1]);
 }
 if(reaction&&rig.reactions[reaction.kind]?.bones[name]){const clip=rig.reactions[reaction.kind],time=reaction.kind==="hurt"?Math.min(reaction.age/20,clip.animation_length):(reaction.age/20)%clip.animation_length,offset=sampleStormTrack(clip.bones[name].rotation,time,[0,0,0]),weight=0.25*clamp(reaction.age/4,0,1)*(reaction.kind==="panic"&&pose.curl>0.65?0.2:1);rotation=rotation.map((v,i)=>v+offset[i]*weight) as XYZ;}
 if(effects){
  if(name===rig.stretchBone)scale[0]*=effects.stretch;
  if(name===rig.midpoint)scale=scale.map(v=>v*effects.distalScale) as XYZ;
  if(effects.sleep)rotation=rotation.map((v,i)=>{const value=rig.sleep.bones[name]?.rotation[i];if(typeof value==="number")return v+value*0.25;if(!value)return v;const match=value.match(/(-?)math\.(sin|cos)\(query\.life_time\*(\d+)\)\*(-?\d+)/);if(!match)throw new Error("Unsupported sleep expression");return v+(match[1]? -1:1)*Number(match[4])*Math[match[2] as "sin"|"cos"](effects.time*Number(match[3])*Math.PI/180)*0.25;}) as XYZ;
 }
 const lr=sampleStormTrack(layout.rotation,0,[0,0,0]),lp=sampleStormTrack(layout.position,0,[0,0,0]),ls=sampleStormTrack(layout.scale,0,[1,1,1]);
 return{rotation:rotation.map((v,i)=>v+lr[i]) as XYZ,position:position.map((v,i)=>v+lp[i]) as XYZ,scale:scale.map((v,i)=>v*ls[i]) as XYZ};
};
const reflected=(v:XYZ):Vector3=>({x:v[0],y:v[1],z:-v[2]});
export const stormA1Articulation=(origin:Vector3,orientation:{x:number;y:number},pose:StormTentaclePose,variant=1,phase="phase4",scale=1,attackAge?:number,phaseMix=phase==="phase4_extras"?1:0,reaction?:StormTentacleReaction,effects?:StormA1Effects)=>{
 const rig=STORM_A1_RIG,map=boneMap,transforms=new Map(rig.bones.map(b=>[b.name,stormA1BoneTransform(b.name,pose,variant,phase,attackAge,phaseMix,reaction,effects)]));
 const point=(source:XYZ,name:string):Vector3=>{
  let p=reflected(source);
  for(let b=map.get(name);b;b=b.parent?map.get(b.parent):undefined){
   const pivot=reflected(b.pivot),t=transforms.get(b.name)!,delta={x:(p.x-pivot.x)*t.scale[0],y:(p.y-pivot.y)*t.scale[1],z:(p.z-pivot.z)*t.scale[2]},rotated=rotateXYZ(delta,{x:b.rotation[0]+t.rotation[0],y:-b.rotation[1]-t.rotation[1],z:-b.rotation[2]-t.rotation[2]});
   p={x:pivot.x+rotated.x+t.position[0],y:pivot.y+rotated.y+t.position[1],z:pivot.z+rotated.z-t.position[2]};
  }
  p=tentacleLocalToWorld(p,orientation);return{x:origin.x+p.x*scale/16,y:origin.y+p.y*scale/16,z:origin.z+p.z*scale/16};
 };
 const joints=rig.jointNames.map(name=>point(map.get(name)!.pivot,name)),tip=point(rig.tip,rig.tipBone),grip=joints[rig.jointNames.indexOf(rig.gripBone)];
 const points=[...joints.filter((_,i)=>rig.jointNames[i]!=="Part66"),tip],cut=rig.jointNames.filter(name=>name!=="Part66").indexOf(rig.midpoint);
 return{joints,tip:effects?.distalScale===0?points[cut]:tip,grip:effects?.distalScale===0?points[cut]:grip,root:joints[0],points:effects?.distalScale===0?points.slice(0,cut+1):points};
};
export const stormA1SurfaceContact=(points:Vector3[],bounds:{center:Vector3;extent:Vector3},start=8)=>{
 let best={point:points[start]??points[0],surface:bounds.center,distance:Infinity};
 for(let i=Math.max(1,start);i<points.length;i++){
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
export const solveStormA1=(target:Vector3,current:StormTentaclePose,evaluate:(pose:StormTentaclePose)=>ReturnType<typeof stormA1Articulation>,curl=0,grip=false,curlFloor=0.68,distal=false,holdingEvaluate?:typeof evaluate)=>{
 let pose={...current,curl},evaluations=0;const scores=new Map<string,number>();
 const score=(p:StormTentaclePose)=>{evaluations++;const key=`${p.yaw}/${p.pitch}/${p.curl}/${p.extension}`,cached=scores.get(key);if(cached!==undefined)return cached;const chain=evaluate(p),length=chain.points.slice(1).reduce((sum,point,i)=>sum+tentacleDistance(point,chain.points[i]),0),near=!grip&&curl<=0.55&&tentacleDistance(chain.root,target)<length*0.75,error=distal||near?closestTentacleDistalContact(chain.points,target,8).distance:tentacleDistance(grip||curl>0.55?chain.grip:chain.tip,target);const result=holdingEvaluate&&grip?Math.max(error,tentacleDistance(holdingEvaluate(p).grip,target)):error;scores.set(key,result);return result;};
 let error=score(pose);
 // ponytail: local bounded solve handles one obstacle detour, not maze navigation.
 for(const step of (grip?[15,7.5,3]:[30,15,7.5]))for(const key of (grip?["yaw","pitch","extension","curl"]:["yaw","pitch","extension"]) as ("yaw"|"pitch"|"extension"|"curl")[])for(const sign of [-1,1]){
  const candidate={...pose,[key]:clamp(pose[key]+sign*(key==="extension"||key==="curl"?step/90:step),key==="curl"?curlFloor:key==="extension"?0:-90,key==="extension"||key==="curl"?1:90)},value=score(candidate);
  if(value<error){pose=candidate;error=value;}if(error<0.4)return{pose,error,evaluations};
 }
 return{pose,error,evaluations};
};

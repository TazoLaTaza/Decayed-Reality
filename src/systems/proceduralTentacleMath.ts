import type { Vector3 } from "@minecraft/server";

export type TentaclePose={yaw:number;pitch:number;curl:number;extension:number};
export const PROCEDURAL_TENTACLE_TEST={enabled:true};
export const TENTACLE_REST:TentaclePose={yaw:0,pitch:0,curl:0,extension:0.8};
export const TENTACLE_PIVOTS:readonly (readonly number[])[]=[
 [2.1925,1.40791,-0.905],
 [-22.9175,-1.02209,2.335],
 [-44.7875,-5.88209,3.145],
 [-51.2675,-8.31209,2.335],
 [-57.7475,-7.50209,-0.095],
 [-60.9875,-7.50209,-0.905],
 [-67.4675,-8.31209,-1.715],
 [-70.7075,-5.88209,-1.715],
 [-80.4275,-4.26209,-1.715],
 [-83.6675,-5.07209,-0.095],
 [-86.9075,-5.07209,-0.905],
 [-90.1475,-7.50209,-0.905],
 [-93.3875,-5.88209,1.525],
 [-96.6275,-5.07209,1.525],
 [-99.8675,-4.26209,1.525],
 [-103.1075,-3.45209,1.525],
 [-106.3475,-4.26209,1.525],
 [-109.5875,-4.26209,1.525],
 [-112.8275,-3.45209,0.715],
 [-116.00702,-4.16104,0.71643],
 [-119.24702,-4.16104,-0.09357],
 [-122.48702,-4.16104,-0.09357],
 [-125.72702,-2.54104,-0.09357],
 [-128.96702,-3.35104,-0.09357],
 [-132.20702,-2.54104,-0.09357],
 [-135.44702,-1.73104,-0.09357],
 [-138.68702,-0.92104,-1.71357],
 [-141.92702,-1.73104,-1.71357],
 [-145.16702,-2.54104,-1.71357],
 [-148.40702,-2.54104,-1.71357],
 [-151.64702,-2.54104,1.52643],
 [-154.88702,-0.92104,1.52643],
 [-158.12702,-0.92104,1.52643],
 [-161.36702,0.69896,1.52643],
 [-164.60702,-0.11104,1.52643],
 [-166.22702,-0.11104,1.52643],
 [-167.84702,-0.11104,1.52643],
 [-169.46702,-0.11104,1.52643],
 [-171.08702,-0.11104,3.14643],
 [-172.70702,-0.11104,3.14643],
 [-174.32702,-0.11104,3.95643],
 [-175.94702,-0.11104,3.95643],
 [-177.56702,-0.11104,3.14643],
 [-179.18702,0.69896,3.14643],
 [-180.80702,0.69896,3.14643],
 [-182.42702,0.69896,2.33643],
 [-184.04702,0.69896,2.33643],
 [-185.66702,0.69896,1.52643],
 [-187.28702,0.69896,1.52643],
 [-188.90702,0.69896,1.52643],
 [-188.52702,0.69896,1.52643],
 [-190.14702,0.69896,1.52643],
 [-192.76702,0.69896,1.52643],
 [-194.38702,0.07896,1.52643],
 [-196.00702,-0.73104,1.52643],
 [-196.62702,-1.73104,1.33643],
 [-199.86702,-1.92104,2.33643],
 [-203.48702,-0.11104,2.33643]
];
export const TENTACLE_SCALES={large:1,medium:0.7,small:0.5};
export const TENTACLE_COLLISION={height:12,width:3};
export const TENTACLE_IDLE={SIDE:1.5,FORWARD:0.9,SIDE_RATE:45,FORWARD_RATE:30,PHASE:3,PERIOD_TICKS:480};
export const tentacleIdleWeight=(index:number)=>index%12===0||index===57?0.25+0.75*index/57:0;
export const TENTACLE_LOCATOR={x:-209,y:0,z:0};
const segmentLengths=TENTACLE_PIVOTS.map((pivot,index)=>{
 const next=TENTACLE_PIVOTS[index+1]??Object.values(TENTACLE_LOCATOR);
 return Math.hypot(...pivot.map((value,axis)=>next[axis]-value));
});
export const TENTACLE_LENGTH=segmentLengths.reduce((sum,length)=>sum+length,0);
const distalLength=segmentLengths.slice(32).reduce((sum,length)=>sum+length,0);
export const TENTACLE_CHAIN=TENTACLE_PIVOTS.map((pivot,index)=>({
 bone:index?`bone${index+1}`:"bone",pivot:{x:pivot[0],y:pivot[1],z:pivot[2]},length:segmentLengths[index],bend:index===0?1:0,curl:index>=32?segmentLengths[index]/distalLength:0,
 contract:index>=1&&index<=12?-270/12:index>=24&&index<=35?270/12:0
}));
export const TENTACLE_MODEL_SCALE=1.7,CURL_DEGREES=300,TENTACLE_SMOOTHING=12,REACH_CURL_LIMIT=0.7;
export const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
export const clampTentaclePose=(pose:TentaclePose):TentaclePose=>{
 if(!Object.values(pose).every(Number.isFinite))throw new RangeError("Tentacle controls must be finite.");
 return{yaw:clamp(pose.yaw,-90,90),pitch:clamp(pose.pitch,-90,90),curl:clamp(pose.curl,0,1),extension:clamp(pose.extension,0,1)};
};
const radians=Math.PI/180;
export const rotateXYZ=(point:Vector3,angles:Vector3):Vector3=>{
 const x=angles.x*radians,y=angles.y*radians,z=angles.z*radians;
 const a={x:point.x,y:point.y*Math.cos(x)-point.z*Math.sin(x),z:point.y*Math.sin(x)+point.z*Math.cos(x)};
 const b={x:a.x*Math.cos(y)+a.z*Math.sin(y),y:a.y,z:-a.x*Math.sin(y)+a.z*Math.cos(y)};
 return{x:b.x*Math.cos(z)-b.y*Math.sin(z),y:b.x*Math.sin(z)+b.y*Math.cos(z),z:b.z};
};
export const tentacleBoneRotation=(pose:TentaclePose,index:number,idleTicks=0,idleAmount=0):Vector3=>{
 const segment=TENTACLE_CHAIN[index],weight=tentacleIdleWeight(index)*idleAmount,time=(idleTicks%TENTACLE_IDLE.PERIOD_TICKS)/20,phase=index*TENTACLE_IDLE.PHASE;
 return{x:0,y:-pose.pitch*segment.bend-pose.curl*CURL_DEGREES*segment.curl+(1-pose.extension)*segment.contract+(weight?Math.sin((time*TENTACLE_IDLE.FORWARD_RATE+phase)*radians)*TENTACLE_IDLE.FORWARD*weight:0),z:pose.yaw*segment.bend+(weight?Math.sin((time*TENTACLE_IDLE.SIDE_RATE+phase)*radians)*TENTACLE_IDLE.SIDE*weight:0)};
};
export const tentacleLocalToWorld=(point:Vector3,rotation:{x:number;y:number}):Vector3=>{
 const pitched=rotateXYZ(point,{x:rotation.x,y:0,z:0}),yaw=rotation.y*radians;
 return{x:pitched.x*Math.cos(yaw)-pitched.z*Math.sin(yaw),y:pitched.y,z:pitched.x*Math.sin(yaw)+pitched.z*Math.cos(yaw)};
};
export const tentacleWorldToLocal=(point:Vector3,rotation:{x:number;y:number}):Vector3=>{
 const yaw=rotation.y*radians;
 return rotateXYZ({x:point.x*Math.cos(yaw)+point.z*Math.sin(yaw),y:point.y,z:-point.x*Math.sin(yaw)+point.z*Math.cos(yaw)},{x:-rotation.x,y:0,z:0});
};
export const tentacleTip=(position:Vector3,rotation:{x:number;y:number},input:TentaclePose,entityScale=1,idleTicks=0,idleAmount=0):Vector3=>{
 const pose=clampTentaclePose(input);
 let point:Vector3={x:TENTACLE_LOCATOR.x,y:TENTACLE_LOCATOR.y,z:-TENTACLE_LOCATOR.z};
 // Geometry pivots reflect Z into entity-local world axes; Bedrock Euler Y/Z then change sign.
 for(let i=TENTACLE_CHAIN.length-1;i>=0;i--){
  const segment=TENTACLE_CHAIN[i],pivot={x:segment.pivot.x,y:segment.pivot.y,z:-segment.pivot.z},bone=tentacleBoneRotation(pose,i,idleTicks,idleAmount);
  const rotated=rotateXYZ({x:point.x-pivot.x,y:point.y-pivot.y,z:point.z-pivot.z},{x:bone.x,y:-bone.y,z:-bone.z-(i===0?90:0)});
  point={x:pivot.x+rotated.x,y:pivot.y+rotated.y,z:pivot.z+rotated.z};
 }
 point=tentacleLocalToWorld(point,rotation);
 const scale=TENTACLE_MODEL_SCALE*entityScale/16;
 return{x:position.x+point.x*scale,y:position.y+point.y*scale,z:position.z+point.z*scale};
};
export const punchTentaclePose=(pose:TentaclePose,position:Vector3,yaw:number,attacker:Vector3,viewY:number,yawImpulse=15,pitchImpulse=15):TentaclePose=>{
 const dx=position.x-attacker.x,dz=position.z-attacker.z,length=Math.hypot(dx,dz),local=tentacleWorldToLocal({x:dx,y:0,z:dz},{x:0,y:yaw});
 const localX=length>0.01?local.x/length:0,localZ=length>0.01?local.z/length:0;
 return clampTentaclePose({...pose,yaw:pose.yaw+localX*yawImpulse,pitch:pose.pitch+localZ*pitchImpulse+clamp(viewY,-1,1)*pitchImpulse*0.5+clamp(attacker.y-position.y,-2,2)*2});
};
export const smoothTentaclePose=(current:TentaclePose,target:TentaclePose,seconds:number):TentaclePose=>{
 const alpha=1-Math.pow(0.5,Math.max(0,seconds)*TENTACLE_SMOOTHING),pose={...current};
 for(const key of ["yaw","pitch","curl","extension"] as const){
  let difference=target[key]-current[key];
  if(key==="yaw"||key==="pitch"){const shortest=((difference+540)%360+360)%360-180;if(Math.abs(shortest)<179.999)difference=shortest;}
  pose[key]+=difference*alpha;
 }
 return clampTentaclePose(pose);
};
export const tentacleDistance=(a:Vector3,b:Vector3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
export const reachTentaclePose=(position:Vector3,rotation:{x:number;y:number},target:Vector3,current:TentaclePose,entityScale=1,lockedCurl?:number):TentaclePose=>{
 const local=tentacleWorldToLocal({x:target.x-position.x,y:target.y-position.y,z:target.z-position.z},rotation);
 const score=(pose:TentaclePose)=>{const tip=tentacleTip(position,rotation,pose,entityScale);return tentacleDistance(tip,target)+Math.max(0,target.y-tip.y)*4;};
 let pose=clampTentaclePose({...current,curl:lockedCurl??Math.min(REACH_CURL_LIMIT,current.curl)}),error=score(pose);
 for(const extension of [0,0.25,0.5,0.75,1]){
  const seed=clampTentaclePose({yaw:0,pitch:0,curl:lockedCurl??0,extension}),tip=tentacleWorldToLocal(tentacleTip(position,rotation,seed,entityScale),rotation),origin=tentacleWorldToLocal(position,rotation);
  seed.yaw=clamp(Math.atan2(local.x,Math.max(0.001,local.y))/radians,-90,90);
  seed.pitch=clamp((Math.atan2(local.z,Math.hypot(local.x,local.y))-Math.atan2(tip.z-origin.z,tip.y-origin.y))/radians,-90,90);
  const seedError=score(seed);if(seedError<error){pose=seed;error=seedError;}
 }
 // ponytail: at most 35 FK evaluations over 58 bones per solve; solve less often instead of adding an unbounded IK loop.
 for(const step of [30,15,7.5])for(const key of ["yaw","pitch","extension","curl"] as const){
  if(key==="curl"&&lockedCurl!==undefined)continue;
  for(const sign of [-1,1]){
   const candidate=clampTentaclePose({...pose,[key]:pose[key]+sign*(key==="yaw"||key==="pitch"?step:step/150)});if(lockedCurl===undefined)candidate.curl=Math.min(REACH_CURL_LIMIT,candidate.curl);
   const candidateError=score(candidate);
   if(candidateError<error){pose=candidate;error=candidateError;}
  }
 }
 return pose;
};

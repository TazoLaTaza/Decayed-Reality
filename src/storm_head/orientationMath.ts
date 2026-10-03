import type { Vector2, Vector3 } from "@minecraft/server";
import { basis, clamp, dot, easedAngularStep, halfLifeAlpha, lerp, wrap180 } from "./math.js";
import { STORM_TILT_PIVOT } from "./orientationConfig.js";
import type { TiltConfig } from "./orientationConfig.js";
export { STORM_TILT_PIVOT, STORM_TILT_DEFAULTS } from "./orientationConfig.js";
export type { TiltConfig } from "./orientationConfig.js";

export type OrientationBasis={left:Vector3;up:Vector3;forward:Vector3};
export type AttachmentFrame={basis:OrientationBasis;pivot:Vector3;localPivot:readonly [number,number,number];active:boolean};
export type TiltMotion={yaw:number;pitch:number;roll:number;targetPitch:number;targetRoll:number;pitchVelocity:number;rollVelocity:number;speed:number;heading:number;lastTick:number;lastPosition:Vector3;previous:{yaw:number;pitch:number;roll:number}};
const radians=Math.PI/180;

// World axes are X east, Y up, Z south. R = Ry(-yaw) Rx(pitch) Rz(roll).
export const orientationBasis=(rotation:Vector2,roll=0):OrientationBasis=>{
 const y=-rotation.y*radians,p=rotation.x*radians,r=roll*radians,cy=Math.cos(y),sy=Math.sin(y),cp=Math.cos(p),sp=Math.sin(p),cr=Math.cos(r),sr=Math.sin(r);
 const right={x:cy*cr+sy*sp*sr,y:cp*sr,z:-sy*cr+cy*sp*sr};
 return{left:{x:-right.x,y:-right.y,z:-right.z},up:{x:-cy*sr+sy*sp*cr,y:cp*cr,z:sy*sr+cy*sp*cr},forward:{x:sy*cp,y:-sp,z:cy*cp}};
};
export const basisOffset=(b:OrientationBasis,offset:readonly [number,number,number]):Vector3=>({x:b.left.x*offset[0]+b.up.x*offset[1]+b.forward.x*offset[2],y:b.left.y*offset[0]+b.up.y*offset[1]+b.forward.y*offset[2],z:b.left.z*offset[0]+b.up.z*offset[1]+b.forward.z*offset[2]});
export const attachmentFrame=(origin:Vector3,rotation:Vector2,pitch=0,roll=0,active=false):AttachmentFrame=>{
 const localPivot=active?STORM_TILT_PIVOT:[0,0,0] as const,offset=basisOffset(orientationBasis(rotation),localPivot);
 return{basis:active?orientationBasis({x:rotation.x+pitch,y:rotation.y},roll):basis(rotation),pivot:{x:origin.x+offset.x,y:origin.y+offset.y,z:origin.z+offset.z},localPivot,active};
};
export const attachmentPoint=(frame:AttachmentFrame,offset:readonly [number,number,number]):Vector3=>{
 const delta=basisOffset(frame.basis,[offset[0]-frame.localPivot[0],offset[1]-frame.localPivot[1],offset[2]-frame.localPivot[2]]);
 return{x:frame.pivot.x+delta.x,y:frame.pivot.y+delta.y,z:frame.pivot.z+delta.z};
};
export const carryAttachment=(position:Vector3,previous:AttachmentFrame,current:AttachmentFrame):void=>{
 const delta={x:position.x-previous.pivot.x,y:position.y-previous.pivot.y,z:position.z-previous.pivot.z},local:[number,number,number]=[dot(delta,previous.basis.left)+previous.localPivot[0],dot(delta,previous.basis.up)+previous.localPivot[1],dot(delta,previous.basis.forward)+previous.localPivot[2]],next=attachmentPoint(current,local);
 position.x=next.x;position.y=next.y;position.z=next.z;
};
export const inheritedHeadRoll=(parent:OrientationBasis,aim:Vector2):number=>{
 const b=orientationBasis(aim),right=-dot(parent.up,b.left),up=dot(parent.up,b.up);
 return Math.hypot(right,up)<.001?0:Math.atan2(-right,up)/radians;
};
export const encodeHeadRoll=(roll:number):number=>((Math.round(clamp(roll,-180,180)*100)%65536)+65536)%65536;
export const decodeHeadRoll=(code:number):number=>(code>=32768?code-65536:code)/100;
export const makeTiltMotion=(rotation:Vector2,position:Vector3,tick:number):TiltMotion=>({yaw:rotation.y,pitch:0,roll:0,targetPitch:0,targetRoll:0,pitchVelocity:0,rollVelocity:0,speed:0,heading:rotation.y,lastTick:tick,lastPosition:{...position},previous:{yaw:rotation.y,pitch:0,roll:0}});
export const advanceTiltMotion=(state:TiltMotion,rotation:Vector2,position:Vector3,tick:number,config:TiltConfig):void=>{
 if(tick<=state.lastTick)return;
 const dt=tick-state.lastTick,dx=position.x-state.lastPosition.x,dy=position.y-state.lastPosition.y,dz=position.z-state.lastPosition.z,discontinuous=dt>4||Math.hypot(dx,dy,dz)>config.teleportDistance,speed=discontinuous?0:Math.hypot(dx,dz)/dt,heading=speed>config.minSpeed?Math.atan2(-dx,dz)/radians:state.heading;
 const turn=discontinuous||state.speed<=config.minSpeed||speed<=config.minSpeed?0:wrap180(heading-state.heading)/dt,acceleration=discontinuous?0:(speed-state.speed)/dt,weight=clamp(speed/config.referenceSpeed,0,1),alpha=halfLifeAlpha(config.targetHalfLife);
 state.previous={yaw:state.yaw,pitch:state.pitch,roll:state.roll};state.yaw=rotation.y;
 const targetRoll=config.enabled?clamp(config.manual?.roll??turn*config.turnGain*weight,-config.maxRoll,config.maxRoll):0,targetPitch=config.enabled?clamp(config.manual?.pitch??acceleration*config.accelerationGain,-config.maxPitch,config.maxPitch):0;
 state.targetRoll=lerp(state.targetRoll,targetRoll,alpha);state.targetPitch=lerp(state.targetPitch,targetPitch,alpha);
 const response=halfLifeAlpha(config.responseHalfLife);
 for(const axis of ["pitch","roll"] as const){
  const velocity=axis==="pitch"?"pitchVelocity":"rollVelocity",target=axis==="pitch"?state.targetPitch:state.targetRoll;
  state[velocity]=easedAngularStep(target-state[axis],state[velocity],response,config.maxAngularVelocity,config.maxAngularAcceleration);
  state[axis]+=state[velocity];
  const limit=axis==="pitch"?config.maxPitch:config.maxRoll;
  if(Math.abs(state[axis])>limit){state[axis]=clamp(state[axis],-limit,limit);state[velocity]=0;}
  if(!config.enabled&&Math.abs(state[axis])<.005&&Math.abs(target)<.005){state[axis]=0;state[velocity]=0;}
 }
 state.speed=speed;state.heading=heading;state.lastPosition.x=position.x;state.lastPosition.y=position.y;state.lastPosition.z=position.z;state.lastTick=tick;
};

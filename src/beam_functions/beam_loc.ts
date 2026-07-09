import type { Entity, Vector2, Vector3 } from "@minecraft/server";

export type BeamAim={yaw:number;pitch:number};

export const OFF_STORM_HEAD:Vector3={x:0,y:0,z:0};
export const OFF_DRAGON10:Vector3={x:0,y:0,z:0};

export const AIM_STORM_HEAD:BeamAim={yaw:0,pitch:0};
export const AIM_DRAGON10:BeamAim={yaw:0,pitch:10};

export const getSkinId=(entity:Entity):number=>{try{return Number(entity.getComponent("minecraft:skin_id")?.value??0)}catch{return 0}};
export const isStormHead=(entity:Entity):boolean=>entity.typeId==="decayed:storm_head";
export const isSkin10Dragon=(entity:Entity):boolean=>entity.typeId==="minecraft:ender_dragon"&&getSkinId(entity)===10;

export const norm=(v:Vector3):Vector3=>{
  const m=Math.hypot(v.x,v.y,v.z);
  return !m||!Number.isFinite(m)?{x:0,y:0,z:1}:{x:v.x/m,y:v.y/m,z:v.z/m};
};

export const dirFromRot=(r:Partial<Vector2>):Vector3=>{
  const yaw=((r.y??0)*Math.PI)/180,pitch=((r.x??0)*Math.PI)/180;
  const cp=Math.cos(pitch),sp=Math.sin(pitch),sy=Math.sin(yaw);
  return norm({x:-sy*cp,y:-sp,z:Math.cos(yaw)*cp});
};

export const rotFromDir=(dir:Vector3):Vector2=>{
  const d=norm(dir);
  return {
    x:Math.asin(-Math.max(-1,Math.min(1,d.y)))*180/Math.PI,
    y:Math.atan2(-d.x,d.z)*180/Math.PI
  };
};

export const getBeamLoc=(entity:Entity):Vector3=>{
  const l=entity.location;
  if(isStormHead(entity))return{x:l.x+OFF_STORM_HEAD.x,y:l.y+OFF_STORM_HEAD.y,z:l.z+OFF_STORM_HEAD.z};
  if(isSkin10Dragon(entity))return{x:l.x+OFF_DRAGON10.x,y:l.y+OFF_DRAGON10.y,z:l.z+OFF_DRAGON10.z};
  return{x:l.x,y:l.y,z:l.z};
};

export const getBeamDir=(entity:Entity):Vector3=>{
  let base:Vector3|undefined;

  if(isStormHead(entity)||isSkin10Dragon(entity)){
    try{base=dirFromRot(entity.getRotation())}catch{}
  }

  if(!base){
    try{base=norm(entity.getViewDirection())}catch{base={x:0,y:0,z:1}}
  }

  const r=rotFromDir(base);
  const aim=isSkin10Dragon(entity)?AIM_DRAGON10:AIM_STORM_HEAD;
  return dirFromRot({x:r.x+aim.pitch,y:r.y+aim.yaw});
};

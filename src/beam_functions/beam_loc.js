const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const norm=v=>{const m=Math.hypot(v.x,v.y,v.z)||0;return (!m||!Number.isFinite(m))?{x:0,y:0,z:1}:{x:v.x/m,y:v.y/m,z:v.z/m};};
const dirFromRot=r=>{const yaw=((r?.y??0)*Math.PI)/180,pitch=((r?.x??0)*Math.PI)/180,cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);return norm({x:-sy*cp,y:-sp,z:cy*cp});};
const rotFromDir=d=>{d=norm(d);const yaw=Math.atan2(-d.x,d.z)*180/Math.PI;const pitch=Math.asin(-Math.max(-1,Math.min(1,d.y)))*180/Math.PI;return {x:pitch,y:yaw};};

export const OFF_STORM_HEAD={x:0,y:0,z:0};
export const OFF_DRAGON10={x:0,y:0,z:0};

export const AIM_STORM_HEAD={yaw:0,pitch:0};
export const AIM_DRAGON10={yaw:0,pitch:10};

export const isStormHead=e=>e?.typeId==="decayed:storm_head";
export const isSkin10Dragon=e=>(e?.typeId==="minecraft:ender_dragon"||e?.typeId==="decayed:wither_storm_entity")&&getSkinId(e)===10;

export function getBeamLoc(e){
  const l=e.location;
  if(isStormHead(e)) return {x:l.x+OFF_STORM_HEAD.x,y:l.y+OFF_STORM_HEAD.y,z:l.z+OFF_STORM_HEAD.z};
  if(isSkin10Dragon(e)) return {x:l.x+OFF_DRAGON10.x,y:l.y+OFF_DRAGON10.y,z:l.z+OFF_DRAGON10.z};
  return l;
}

export function getBeamDir(e){
  let base=null;
  if(isStormHead(e)||isSkin10Dragon(e)){
    try{base=dirFromRot(e.getRotation?.());}catch{}
  }
  if(!base){
    try{base=norm(e.getViewDirection());}catch{base={x:0,y:0,z:1};}
  }
  const r=rotFromDir(base);
  const a=isSkin10Dragon(e)?AIM_DRAGON10:AIM_STORM_HEAD;
  return dirFromRot({x:r.x+(a?.pitch??0),y:r.y+(a?.yaw??0)});
}



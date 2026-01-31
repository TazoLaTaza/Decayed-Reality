import { system } from "@minecraft/server";
import { cache } from "./cache.js";

const CFG={
  MAX_HEADS:3,
  ACQ_D2:1600*1600,
  REBIND_D2:2500*2500,
  REBIND_BIAS:0.55,
  ANCHOR_SCAN:1200,
  ANCHOR_MAX_D2:4000*4000,
  HELP_MAX_D2:1200*1200,
  POS_SMOOTH:0.55,
  SNAP_D2:9*9,
  LOCK_YAW:60,
  ROTATE_BY:0,
  CENTER_PULL:0.18,
  ROT_SMOOTH:0.6,
  PITCH_CLAMP:70
};

const SEATS={
  destroyer:[[-9,5,21.5],[1,-0.5,16],[13,4.5,15]],
  huge_destroyer:[[-9,5,17.5],[1,-0.5,15.5],[12,5,13]],
  devour:[[1,-0.5,13.5]],
  devour_three:[[1,-0.5,13.5],[-9,6,17.5],[12,5,13]],
  severed:[[1,-0.5,10.5]],
  severed_three:[[0.7,-2,8],[-4.4,-1.3,6.1],[6,-0.9,6.1]]
};

let run=-1,probe=-1;
const headToStorm=new Map();
const stormToSlots=new Map();
const stormKey=new Map();
const headState=new Map();
const stormAnchors=new Map();

const ok=e=>{try{return typeof e?.isValid==="function"?e.isValid():!!e?.isValid}catch{return false}};
const d2=(a,b)=>{const dx=a.x-b.x,dy=a.y-b.y,dz=a.z-b.z;return dx*dx+dy*dy+dz*dz};
const wrap180=a=>{a%=360;if(a>180)a-=360;else if(a<-180)a+=360;return a};
const clamp=(v,mi,ma)=>v<mi?mi:v>ma?ma:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const lerpAng=(a,b,t)=>{const d=wrap180(b-a);return wrap180(a+d*t)};

const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const norm=v=>{const l=Math.hypot(v.x,v.y,v.z)||1;return{x:v.x/l,y:v.y/l,z:v.z/l}};

function basisFromRotation(rot){
  const yaw=rot.y*Math.PI/180,pitch=rot.x*Math.PI/180;
  const cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
  const f={x:-sy*cp,y:-sp,z:cy*cp};
  const upRef=Math.abs(f.y)>0.99?{x:0,y:0,z:1}:{x:0,y:1,z:0};
  const r=norm(cross(upRef,f));
  const u=norm(cross(f,r));
  return {f,u,l:{x:-r.x,y:-r.y,z:-r.z}};
}
function localToWorld(origin,rot,off){
  const b=basisFromRotation(rot);
  return{
    x:origin.x+b.l.x*off[0]+b.u.x*off[1]+b.f.x*off[2],
    y:origin.y+b.l.y*off[0]+b.u.y*off[1]+b.f.y*off[2],
    z:origin.z+b.l.z*off[0]+b.u.z*off[1]+b.f.z*off[2]
  };
}

function hasFamily(e,f){
  try{const c=e.getComponent("minecraft:type_family");return !!c&&c.hasTypeFamily(f)}catch{return false}
}
function hasTag(e,t){try{return !!e.hasTag&&e.hasTag(t)}catch{return false}}
function skinId(e){try{const v=e.getProperty("minecraft:skin_id");return typeof v==="number"?v:-1}catch{return -1}}
function phaseOf(storm){try{return storm.getProperty("decayed:storm_phases")||"phase4"}catch{return "phase4"}}

function seatSetFor(phase,headCount){
  if(phase==="phase5"||phase==="phase5_5") return SEATS.huge_destroyer;
  if(phase==="phase_devour") return headCount>=3?SEATS.devour_three:SEATS.devour;
  if(phase==="severed_left"||phase==="severed_right") return headCount>=3?SEATS.severed_three:SEATS.severed;
  return SEATS.destroyer;
}

function isBodyStorm(e){
  return ok(e)&&e.typeId==="minecraft:ender_dragon"&&hasFamily(e,"main_wither_storm")&&!hasTag(e,"dragon_head")&&skinId(e)!==10;
}
function isSideAnchor(e){
  return ok(e)&&e.typeId==="minecraft:ender_dragon"&&!hasTag(e,"dragon_head")&&(hasTag(e,"s_l")||hasTag(e,"s_r"));
}
function isRideHead(e){
  return ok(e)&&(e.typeId==="decayed:storm_head"||(e.typeId==="minecraft:ender_dragon"&&hasTag(e,"dragon_head")));
}

function currentStorms(){
  const out=[];
  for(const d of cache.dragons||[]) if(isBodyStorm(d)) out.push(d);
  return out;
}
function currentAnchors(){
  const out=[];
  for(const d of cache.dragons||[]) if(isSideAnchor(d)) out.push(d);
  return out;
}
function currentHeads(){
  const out=[];
  for(const h of cache.stormHeads||[]) if(ok(h)) out.push(h);
  for(const d of cache.dragons||[]) if(isRideHead(d)&&!isBodyStorm(d)) out.push(d);
  return out;
}

function nearestTaggedDragon(storm,anchors,tag){
  let best=null,bd=Infinity;
  for(const a of anchors){
    if(a.dimension.id!==storm.dimension.id) continue;
    if(!hasTag(a,tag)) continue;
    const dd=d2(a.location,storm.location);
    if(dd<bd){bd=dd;best=a;}
  }
  if(best&&bd<=CFG.ANCHOR_MAX_D2) return best;
  let found=[];
  try{found=storm.dimension.getEntities({type:"minecraft:ender_dragon",tags:[tag],location:storm.location,maxDistance:CFG.ANCHOR_SCAN})}catch{return null}
  best=null;bd=Infinity;
  for(const a of found){
    if(!ok(a)||hasTag(a,"dragon_head")) continue;
    const dd=d2(a.location,storm.location);
    if(dd<bd){bd=dd;best=a;}
  }
  return best&&bd<=CFG.ANCHOR_MAX_D2?best:null;
}

function nearestHelper(storm,isLeft){
  const list=isLeft?(cache.s_l2||[]):(cache.s_r2||[]);
  let best=null,bd=Infinity;
  for(const h of list){
    if(!ok(h)||h.dimension.id!==storm.dimension.id) continue;
    const dd=d2(h.location,storm.location);
    if(dd<bd){bd=dd;best=h;}
  }
  return best&&bd<=CFG.HELP_MAX_D2?best:null;
}

function anchorFor(storm,phase,anchors){
  if(phase!=="severed_left"&&phase!=="severed_right") return storm;
  const isLeft=phase==="severed_left";
  const tag=isLeft?"s_l":"s_r";
  const sid=storm.id;
  const prev=stormAnchors.get(sid);
  if(prev&&prev.tag===tag){
    const a=prev.ent;
    if(ok(a)&&a.dimension.id===storm.dimension.id&&d2(a.location,storm.location)<=CFG.ANCHOR_MAX_D2) return a;
  }
  const a=nearestTaggedDragon(storm,anchors,tag)||nearestHelper(storm,isLeft)||storm;
  stormAnchors.set(sid,{tag,ent:a});
  return a;
}

function bindHeads(heads,storms){
  const stormsById=new Map(storms.map(s=>[s.id,s]));
  const aliveHeads=new Set(heads.map(h=>h.id));
  for(const hid of [...headToStorm.keys()]) if(!aliveHeads.has(hid)) {headToStorm.delete(hid);headState.delete(hid);}
  for(const h of heads){
    const curSid=headToStorm.get(h.id);
    const cur=curSid?stormsById.get(curSid):null;
    if(cur&&ok(cur)&&h.dimension.id===cur.dimension.id){
      let dd=d2(h.location,cur.location);
      if(dd>CFG.REBIND_D2){
        let best=null,bd=Infinity;
        for(const s of storms){
          if(s.dimension.id!==h.dimension.id) continue;
          const d=d2(h.location,s.location);
          if(d<bd){bd=d;best=s;}
        }
        if(best&&bd<dd*CFG.REBIND_BIAS){headToStorm.set(h.id,best.id);headState.delete(h.id);}
      }
      continue;
    }
    let best=null,bd=Infinity;
    for(const s of storms){
      if(s.dimension.id!==h.dimension.id) continue;
      const d=d2(h.location,s.location);
      if(d<bd){bd=d;best=s;}
    }
    if(best&&bd<=CFG.ACQ_D2){headToStorm.set(h.id,best.id);headState.delete(h.id);}
    else {headToStorm.delete(h.id);headState.delete(h.id);}
  }
}

function assignSlots(storms,headsById){
  const boundByStorm=new Map();
  for(const [hid,sid] of headToStorm){
    if(!headsById.has(hid)) continue;
    let a=boundByStorm.get(sid);
    if(!a) boundByStorm.set(sid,a=[]);
    a.push(hid);
  }
  for(const s of storms){
    const sid=s.id;
    const bound=(boundByStorm.get(sid)||[]).slice().sort();
    const phase=phaseOf(s);
    const seats=seatSetFor(phase,bound.length);
    const key=`${phase}:${seats.length}`;
    if(stormKey.get(sid)!==key){stormKey.set(sid,key);stormToSlots.set(sid,new Array(Math.min(CFG.MAX_HEADS,seats.length)).fill(null));}
    const slots=stormToSlots.get(sid);
    for(let i=0;i<slots.length;i++) if(slots[i]&&!bound.includes(slots[i])) slots[i]=null;
    const used=new Set(slots.filter(Boolean));
    for(const hid of bound){
      if(used.has(hid)) continue;
      for(let i=0;i<slots.length;i++) if(!slots[i]){slots[i]=hid;used.add(hid);break;}
    }
  }
  return boundByStorm;
}

function smoothPos(hid,curLoc,target){
  let st=headState.get(hid);
  if(!st){st={x:curLoc.x,y:curLoc.y,z:curLoc.z,yaw:0};headState.set(hid,st)}
  const dx=target.x-st.x,dy=target.y-st.y,dz=target.z-st.z;
  const dd=dx*dx+dy*dy+dz*dz;
  if(dd>=CFG.SNAP_D2){st.x=target.x;st.y=target.y;st.z=target.z;}
  else{st.x=lerp(st.x,target.x,CFG.POS_SMOOTH);st.y=lerp(st.y,target.y,CFG.POS_SMOOTH);st.z=lerp(st.z,target.z,CFG.POS_SMOOTH);}
  return {x:st.x,y:st.y,z:st.z};
}

function lockedYaw(hRotY,bodyYaw){
  const desired=wrap180(bodyYaw+CFG.ROTATE_BY);
  let dy=wrap180(hRotY-desired);
  dy=clamp(dy,-CFG.LOCK_YAW,CFG.LOCK_YAW);
  dy*=1-CFG.CENTER_PULL;
  return wrap180(desired+dy);
}

function tick(){
  const storms=currentStorms();
  if(!storms.length){stop();startProbe();return;}
  const anchors=currentAnchors();
  const heads=currentHeads();
  if(!heads.length) return;

  bindHeads(heads,storms);
  const headsById=new Map(heads.map(h=>[h.id,h]));
  const boundByStorm=assignSlots(storms,headsById);

  for(const s of storms){
    const sid=s.id;
    const phase=phaseOf(s);
    const bound=(boundByStorm.get(sid)||[]);
    const seats=seatSetFor(phase,bound.length);
    const slots=stormToSlots.get(sid)||[];
    const anchor=anchorFor(s,phase,anchors);
    if(!ok(anchor)||anchor.dimension.id!==s.dimension.id) continue;

    let sRot={x:0,y:0}; try{sRot=s.getRotation()}catch{}
    const origin=anchor.location;
    const bodyYaw=sRot.y;

    for(let i=0;i<seats.length&&i<slots.length;i++){
      const hid=slots[i]; if(!hid) continue;
      const h=headsById.get(hid);
      if(!h||!ok(h)||h.dimension.id!==s.dimension.id) continue;

      const target=localToWorld(origin,sRot,seats[i]);
      const sm=smoothPos(hid,h.location,target);

      let hr={x:0,y:0}; try{hr=h.getRotation()}catch{}
      const ny=lockedYaw(hr.y,bodyYaw);
      const np=clamp(hr.x,-CFG.PITCH_CLAMP,CFG.PITCH_CLAMP);

      try{h.teleport(sm,{dimension:s.dimension,checkForBlocks:false,keepVelocity:false,rotation:{x:np,y:ny}})}catch{}
    }
  }
}

function start(){if(run!==-1) return;run=system.runInterval(tick,1);}
function stop(){if(run===-1) return;system.clearRun(run);run=-1;}
function startProbe(){
  if(probe!==-1) return;
  probe=system.runInterval(()=>{
    if((cache.dragons||[]).some(d=>isBodyStorm(d))){system.clearRun(probe);probe=-1;start();}
  },1);
}
startProbe();

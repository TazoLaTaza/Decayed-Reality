import { system } from "@minecraft/server";
import { cache } from "./cache.js";

const CFG={
  MAX_HEADS:3,
  ACQ_D2:2500*2500,
  REBIND_D2:3200*3200,
  REBIND_BIAS:0.55,
  POS_SMOOTH:0.62,
  SNAP_D2:10*10,
  LOCK_YAW:85,
  ROTATE_BY:0,
  CENTER_PULL:0.32,
  ROT_SMOOTH:0.72,
  PITCH_CLAMP:65,
  LOCK_YAW_SEVERED:22,
  CENTER_PULL_SEVERED:0.55,
  PITCH_UP_SEVERED:-6,
  PITCH_DOWN_SEVERED:78
};

const SEATS={
  destroyer:[[-13.5,8,12.5],[-0.9,1,13],[8,8,21]],
  huge_destroyer:[[-13.5,8,10.5],[-1.3,1,11],[8,10,16]],
  devour:[[-2,4,9.5]],
  devour_three:[[-13,9,8.5],[-2,4,9.5],[11,9,9]],
  severed:[[0,2,8]],
  severed_three:[[-4,2,7],[1,2,7],[6,2,5]]
};

let run=-1,probe=-1;
const headToStorm=new Map();
const stormToSlots=new Map();
const stormKey=new Map();
const headState=new Map();

function* flat(v){if(!v)return;if(Array.isArray(v))for(const a of v)yield* flat(a);else yield v}
const ok=e=>{try{return typeof e?.isValid==="function"?e.isValid():!!e?.isValid}catch{return false}};
const d2=(a,b)=>{const dx=a.x-b.x,dy=a.y-b.y,dz=a.z-b.z;return dx*dx+dy*dy+dz*dz};
const wrap180=a=>{a%=360;if(a>180)a-=360;else if(a<-180)a+=360;return a};
const clamp=(v,mi,ma)=>v<mi?mi:v>ma?ma:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const lerpAng=(a,b,t)=>{const d=wrap180(b-a);return wrap180(a+d*t)};
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const norm=v=>{const l=Math.hypot(v.x,v.y,v.z)||1;return{x:v.x/l,y:v.y/l,z:v.z/l}};
const hasTag=(e,t)=>{try{return !!e?.hasTag?.(t)}catch{return false}};
const hasFamily=(e,f)=>{try{return !!e.getComponent("minecraft:type_family")?.hasTypeFamily(f)}catch{return false}};
const phaseOf=s=>{try{return s.getProperty("decayed:storm_phases")||"phase4"}catch{return "phase4"}};

function basisFromRotation(rot){
  const yaw=rot.y*Math.PI/180,pitch=rot.x*Math.PI/180;
  const cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
  const f={x:-sy*cp,y:-sp,z:cy*cp};
  const upRef=Math.abs(f.y)>0.99?{x:0,y:0,z:1}:{x:0,y:1,z:0};
  const r=norm(cross(upRef,f)),u=norm(cross(f,r));
  return {f,u,l:{x:-r.x,y:-r.y,z:-r.z}};
}
function localToWorld(origin,rot,off){
  const b=basisFromRotation(rot);
  return{x:origin.x+b.l.x*off[0]+b.u.x*off[1]+b.f.x*off[2],y:origin.y+b.l.y*off[0]+b.u.y*off[1]+b.f.y*off[2],z:origin.z+b.l.z*off[0]+b.u.z*off[1]+b.f.z*off[2]};
}
function localToWorldYaw(origin,yaw,off){
  const y=yaw*Math.PI/180,sy=Math.sin(y),cy=Math.cos(y);
  const lx=-cy,lz=-sy,fx=-sy,fz=cy;
  return{x:origin.x+lx*off[0]+fx*off[2],y:origin.y+off[1],z:origin.z+lz*off[0]+fz*off[2]};
}

function seatSetFor(phase,headCount){
  if(phase==="phase5"||phase==="phase5_5") return SEATS.huge_destroyer;
  if(phase==="phase_devour") return headCount>=3?SEATS.devour_three:SEATS.devour;
  if(phase==="severed_left"||phase==="severed_right") return headCount>=3?SEATS.severed_three:SEATS.severed;
  return SEATS.destroyer;
}

function seatPrefIdx(seats){
  if(seats.length<=1) return [0];
  let c=0,ca=Math.abs(seats[0][0]);
  for(let i=1;i<seats.length;i++){const a=Math.abs(seats[i][0]);if(a<ca){ca=a;c=i;}}
  let r=c,l=c,rx=-1e9,lx=1e9;
  for(let i=0;i<seats.length;i++){
    if(i===c) continue;
    const x=seats[i][0];
    if(x>rx){rx=x;r=i}
    if(x<lx){lx=x;l=i}
  }
  const out=[c];
  if(r!==c) out.push(r);
  if(l!==c&&l!==r) out.push(l);
  for(let i=0;i<seats.length;i++) if(!out.includes(i)) out.push(i);
  return out;
}
function seatLRIdx(seats,n){
  if(n<=1) return {c:0,l:-1,r:-1};
  let c=0,ca=Math.abs(seats[0][0]);
  for(let i=1;i<n;i++){const a=Math.abs(seats[i][0]);if(a<ca){ca=a;c=i;}}
  let r=-1,l=-1,rx=-1e9,lx=1e9;
  for(let i=0;i<n;i++){
    if(i===c) continue;
    const x=seats[i][0];
    if(x>rx){rx=x;r=i}
    if(x<lx){lx=x;l=i}
  }
  return {c,l,r};
}

function headRoleTag(h){
  if(hasTag(h,"dragon_head_s_l")) return "dragon_head_s_l";
  if(hasTag(h,"dragon_head_s_r")) return "dragon_head_s_r";
  if(hasTag(h,"dragon_head")) return "dragon_head";
  return null;
}
function isRideHead(e){
  if(!ok(e)) return false;
  if(e.typeId!=="decayed:storm_head"&&e.typeId!=="minecraft:ender_dragon") return false;
  return !!headRoleTag(e);
}

function stormRole(s){
  if(!ok(s)||s.typeId!=="minecraft:ender_dragon") return null;
  if(hasTag(s,"dragon_head")||hasTag(s,"dragon_head_s_l")||hasTag(s,"dragon_head_s_r")) return null;
  if(hasTag(s,"s_l")) return {role:"s_l",req:"dragon_head_s_l"};
  if(hasTag(s,"s_r")) return {role:"s_r",req:"dragon_head_s_r"};
  if(hasFamily(s,"main_wither_storm")) return {role:"main",req:"dragon_head"};
  return null;
}

function currentStorms(){
  const out=[];
  for(const d of flat(cache.dragons)){const r=stormRole(d);if(r) out.push({e:d,role:r.role,req:r.req});}
  return out;
}
function currentHeads(){
  const out=[];
  for(const h of flat(cache.stormHeads)) if(isRideHead(h)) out.push(h);
  for(const d of flat(cache.dragons)) if(isRideHead(d)) out.push(d);
  return out;
}

function ensureHeadState(h){
  let st=headState.get(h.id);
  if(!st){st={x:h.location.x,y:h.location.y,z:h.location.z,yaw:null,seat:null};headState.set(h.id,st);}
  return st;
}
function setSeatEvent(h,seat){
  const st=ensureHeadState(h);
  if(st.seat===seat) return;
  st.seat=seat;
  try{
    if(seat==="left") h.triggerEvent("left_head");
    else if(seat==="right") h.triggerEvent("right_head");
    else h.triggerEvent("reset_head");
  }catch{}
}

function bindHeads(heads,storms){
  const stormsById=new Map(storms.map(s=>[s.e.id,s]));
  const alive=new Set(heads.map(h=>h.id));
  for(const hid of [...headToStorm.keys()]) if(!alive.has(hid)){headToStorm.delete(hid);headState.delete(hid);}

  for(const h of heads){
    const req=headRoleTag(h);
    if(!req){headToStorm.delete(h.id);headState.delete(h.id);continue;}

    const curSid=headToStorm.get(h.id);
    const cur=curSid?stormsById.get(curSid):null;

    const candidates=storms.filter(s=>s.req===req&&s.e.dimension.id===h.dimension.id);
    if(!candidates.length){headToStorm.delete(h.id);headState.delete(h.id);continue;}

    if(cur&&cur.req===req&&ok(cur.e)&&cur.e.dimension.id===h.dimension.id){
      const dd=d2(h.location,cur.e.location);
      if(dd>CFG.REBIND_D2){
        let best=cur,bd=dd;
        for(const s of candidates){const d=d2(h.location,s.e.location);if(d<bd){bd=d;best=s;}}
        if(best.e.id!==cur.e.id&&bd<dd*CFG.REBIND_BIAS){headToStorm.set(h.id,best.e.id);headState.delete(h.id);}
      }
      continue;
    }

    let best=null,bd=Infinity;
    for(const s of candidates){const d=d2(h.location,s.e.location);if(d<bd){bd=d;best=s;}}
    if(best&&bd<=CFG.ACQ_D2){headToStorm.set(h.id,best.e.id);headState.delete(h.id);}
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
    const sid=s.e.id;
    const bound=(boundByStorm.get(sid)||[]).slice().sort();
    let phase=phaseOf(s.e);
    if(s.role==="s_l") phase="severed_left";
    else if(s.role==="s_r") phase="severed_right";

    const seats=seatSetFor(phase,bound.length);
    const n=Math.min(CFG.MAX_HEADS,seats.length);
    const key=`${phase}:${n}`;
    if(stormKey.get(sid)!==key){stormKey.set(sid,key);stormToSlots.set(sid,new Array(n).fill(null));}

    const slots=stormToSlots.get(sid);
    const live=new Set(bound);
    for(let i=0;i<slots.length;i++) if(slots[i]&&!live.has(slots[i])) slots[i]=null;

    const pref=seatPrefIdx(seats).filter(i=>i<n);
    const used=new Set(slots.filter(Boolean));
    const rest=bound.filter(hid=>!used.has(hid));
    for(const hid of rest){
      for(const idx of pref){
        if(!slots[idx]){slots[idx]=hid;used.add(hid);break;}
      }
    }

    const lr=seatLRIdx(seats,n);
    for(let i=0;i<n;i++){
      const hid=slots[i]; if(!hid) continue;
      const h=headsById.get(hid); if(!h) continue;
      if(i===lr.l) setSeatEvent(h,"left");
      else if(i===lr.r) setSeatEvent(h,"right");
      else setSeatEvent(h,"center");
    }
  }
  return boundByStorm;
}

function smoothPos(hid,curLoc,target){
  let st=headState.get(hid);
  if(!st){st={x:curLoc.x,y:curLoc.y,z:curLoc.z,yaw:null,seat:null};headState.set(hid,st);}
  const dx=target.x-st.x,dy=target.y-st.y,dz=target.z-st.z;
  const dd=dx*dx+dy*dy+dz*dz;
  if(dd>=CFG.SNAP_D2){st.x=target.x;st.y=target.y;st.z=target.z;}
  else{st.x=lerp(st.x,target.x,CFG.POS_SMOOTH);st.y=lerp(st.y,target.y,CFG.POS_SMOOTH);st.z=lerp(st.z,target.z,CFG.POS_SMOOTH);}
  return {x:st.x,y:st.y,z:st.z};
}

function lockedYaw(hid,curYaw,bodyYaw,lockYaw,centerPull){
  const desired=wrap180(bodyYaw+CFG.ROTATE_BY);
  let dy=wrap180(curYaw-desired);
  dy=clamp(dy,-lockYaw,lockYaw);
  dy*=1-centerPull;
  const tgt=wrap180(desired+dy);
  let st=headState.get(hid);
  if(!st){st={x:0,y:0,z:0,yaw:curYaw,seat:null};headState.set(hid,st);}
  st.yaw=st.yaw==null?tgt:lerpAng(st.yaw,tgt,CFG.ROT_SMOOTH);
  return st.yaw;
}

function tick(){
  const storms=currentStorms();
  if(!storms.length){stop();startProbe();return;}
  const heads=currentHeads();
  if(!heads.length) return;

  bindHeads(heads,storms);
  const headsById=new Map(heads.map(h=>[h.id,h]));
  const boundByStorm=assignSlots(storms,headsById);

  for(const s of storms){
    const sid=s.e.id;
    const bound=(boundByStorm.get(sid)||[]);
    let phase=phaseOf(s.e);
    if(s.role==="s_l") phase="severed_left";
    else if(s.role==="s_r") phase="severed_right";

    const seats=seatSetFor(phase,bound.length);
    const slots=stormToSlots.get(sid)||[];
    if(!seats.length||!slots.length) continue;

    let rot={x:0,y:0}; try{rot=s.e.getRotation();}catch{}
    const origin=s.e.location,bodyYaw=rot.y;
    const isSevered=phase==="severed_left"||phase==="severed_right";

    for(let i=0;i<seats.length&&i<slots.length;i++){
      const hid=slots[i]; if(!hid) continue;
      const h=headsById.get(hid);
      if(!h||!ok(h)||h.dimension.id!==s.e.dimension.id) continue;

      const target=isSevered?localToWorldYaw(origin,rot.y,seats[i]):localToWorld(origin,rot,seats[i]);
      const sm=smoothPos(hid,h.location,target);

      let hr={x:0,y:0}; try{hr=h.getRotation();}catch{}
      const ny=lockedYaw(hid,hr.y,bodyYaw,isSevered?CFG.LOCK_YAW_SEVERED:CFG.LOCK_YAW,isSevered?CFG.CENTER_PULL_SEVERED:CFG.CENTER_PULL);
      const np=isSevered?clamp(hr.x,CFG.PITCH_UP_SEVERED,CFG.PITCH_DOWN_SEVERED):clamp(hr.x,-CFG.PITCH_CLAMP,CFG.PITCH_CLAMP);

      try{h.teleport(sm,{dimension:s.e.dimension,checkForBlocks:false,keepVelocity:false,rotation:{x:np,y:ny}});}catch{}
    }
  }
}

function start(){if(run!==-1)return;run=system.runInterval(tick,1);}
function stop(){if(run===-1)return;system.clearRun(run);run=-1;}
function startProbe(){
  if(probe!==-1)return;
  probe=system.runInterval(()=>{
    let found=false;
    for(const d of flat(cache.dragons)){if(stormRole(d)){found=true;break;}}
    if(found){system.clearRun(probe);probe=-1;start();}
  },1);
}
startProbe();

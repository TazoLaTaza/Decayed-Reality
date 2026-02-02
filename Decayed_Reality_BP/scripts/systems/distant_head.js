import { system } from "@minecraft/server";
import { cache } from "./cache.js";

const SEATS={
destroyer:[[-15,5.5,14.5],[-1.2,-0.5,15],[10,4.5,22]], //right center left

huge_destroyer:[[-15,6,10.5],[-1.2,-0.5,13],[10,5.5,17]], //right center left


devour:[[-1.4,2,12]], // center

devour_three:[[-15,7.5,9],[-1.4,2,12],[11.5,6,11]], //right center left
severed:[[1,-0.5,10.5]],
severed_three:[[0.7,-2,8],[-4.4,-1.3,6.1],[6,-0.9,6.1]]
};

const CFG={MAX_HEADS:3,ACQ_D2:512*512,KEEP_D2:256*256,HELP_D2:180*180,LOCK_YAW:85,LOCK_YAW_SEVERED:22,PITCH_CLAMP:65,PITCH_UP_SEVERED:-6,PITCH_DOWN_SEVERED:78,IDLE_PITCH:55,IDLE_SWAY:35,IDLE_SWAY_SEVERED:14,IDLE_PERIOD:160,ROT_SMOOTH:0.25,POS_SMOOTH:0.55,POS_SNAP_D2:36};
const BEAM_DRAGON_SKIN=10;

const headToStorm=new Map(),stormToSeats=new Map(),stormState=new Map(),rotState=new Map(),posState=new Map();
let run=-1,probe=-1;

const ok=e=>{try{return typeof e?.isValid==="function"?e.isValid():!!e?.isValid}catch{return false}};
const d2=(a,b)=>{const dx=a.x-b.x,dy=a.y-b.y,dz=a.z-b.z;return dx*dx+dy*dy+dz*dz};
const wrap180=a=>{a%=360;if(a>180)a-=360;else if(a<-180)a+=360;return a};
const clamp=(v,mi,ma)=>v<mi?mi:v>ma?ma:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const lerpAng=(a,b,t)=>wrap180(a+wrap180(b-a)*t);

const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const norm=v=>{const l=Math.hypot(v.x,v.y,v.z)||1;return{x:v.x/l,y:v.y/l,z:v.z/l}};
function basisFromRotation(rot){
  const yaw=rot.y*Math.PI/180,pitch=rot.x*Math.PI/180,cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
  const f={x:-sy*cp,y:-sp,z:cy*cp};
  const upRef=Math.abs(f.y)>0.99?{x:0,y:0,z:1}:{x:0,y:1,z:0};
  const r=norm(cross(upRef,f)),u=norm(cross(f,r));
  return {f,u,l:{x:-r.x,y:-r.y,z:-r.z}};
}
function localToWorld(origin,rot,off){
  const b=basisFromRotation(rot);
  return{x:origin.x+b.l.x*off[0]+b.u.x*off[1]+b.f.x*off[2],y:origin.y+b.l.y*off[0]+b.u.y*off[1]+b.f.y*off[2],z:origin.z+b.l.z*off[0]+b.u.z*off[1]+b.f.z*off[2]};
}

function getSkinId(e){try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}}
function hasFamily(e,f){try{const c=e.getComponent("minecraft:type_family");return !!c&&c.hasTypeFamily(f)}catch{return false}}
function isSheared(e){try{return !!e.getComponent("minecraft:is_sheared")}catch{return false}}
function hasTag(e,t){try{return !!e.hasTag?.(t)}catch{return false}}

function phaseOf(storm){try{return storm.getProperty("decayed:storm_phases")}catch{return "phase4"}}
function isSeveredPhase(phase){return phase==="severed_left"||phase==="severed_right"}

function seatSetFor(storm,phase,headCount){
  if(phase==="phase5"||phase==="phase5_5") return SEATS.huge_destroyer;
  if(phase==="phase_devour") return headCount>=3?SEATS.devour_three:SEATS.devour;
  if(phase==="severed_left"||phase==="severed_right") return headCount>=3?SEATS.severed_three:SEATS.severed;
  return SEATS.destroyer;
}

function nearestHelper(storm,isLeft){
  const list=isLeft?(cache.s_l2||[]):(cache.s_r2||[]);
  let best=null,bd=Infinity;
  for(const h of list){if(!ok(h)||h.dimension.id!==storm.dimension.id) continue;const dd=d2(h.location,storm.location);if(dd<bd){bd=dd;best=h;}}
  if(best&&bd<=CFG.HELP_D2) return best;

  let ents=[];try{ents=storm.dimension.getEntities({type:"decayed:direction_helper",location:storm.location,maxDistance:200});}catch{return null}
  const need=isLeft?"s_l":"s_r";
  best=null;bd=Infinity;
  for(const e of ents){
    if(!ok(e)) continue;
    let hit=false;try{hit=e.hasTag?.(need)}catch{}
    if(!hit){try{hit=(e.nameTag===need)}catch{}}
    if(!hit) continue;
    const dd=d2(e.location,storm.location);
    if(dd<bd){bd=dd;best=e;}
  }
  return best&&bd<=CFG.HELP_D2?best:null;
}
function anchorFor(storm,phase){
  if(phase==="severed_left") return nearestHelper(storm,true)||storm;
  if(phase==="severed_right") return nearestHelper(storm,false)||storm;
  return storm;
}

function currentStorms(){
  const out=[];
  for(const s of cache.dragons||[]){if(!ok(s)||s.typeId!=="minecraft:ender_dragon") continue;if(!hasFamily(s,"main_wither_storm")) continue;out.push(s);}
  return out;
}

function isRideHead(e){
  if(!ok(e)) return false;
  if(e.typeId==="decayed:storm_head") return true;
  if(e.typeId!=="minecraft:ender_dragon") return false;
  if(getSkinId(e)===BEAM_DRAGON_SKIN) return true;
  if(hasTag(e,"dragon_head")||hasTag(e,"dragon_head_s_l")||hasTag(e,"dragon_head_s_r")) return true;
  return hasFamily(e,"wither_storm_head");
}

function currentHeads(){
  const out=[];
  for(const h of cache.stormHeads||[]) if(isRideHead(h)) out.push(h);
  for(const d of cache.dragons||[]) if(isRideHead(d)&&!hasFamily(d,"main_wither_storm")) out.push(d);
  return out;
}

function bindHeads(heads,storms){
  const stormsById=new Map(storms.map(s=>[s.id,s]));
  const alive=new Set(heads.map(h=>h.id));
  for(const hid of [...headToStorm.keys()]) if(!alive.has(hid)) headToStorm.delete(hid);

  for(const h of heads){
    let sid=headToStorm.get(h.id),s=sid?stormsById.get(sid):null;
    if(s){if(h.dimension.id!==s.dimension.id||d2(h.location,s.location)>CFG.KEEP_D2) s=null;}
    if(!s){
      let best=null,bd=Infinity;
      for(const st of storms){if(h.dimension.id!==st.dimension.id) continue;const dd=d2(h.location,st.location);if(dd<bd){bd=dd;best=st;}}
      if(best&&bd<=CFG.ACQ_D2) headToStorm.set(h.id,best.id); else headToStorm.delete(h.id);
    }
  }
}

function assignSeats(storms,headsById){
  const boundByStorm=new Map();
  for(const [hid,sid] of headToStorm){
    const h=headsById.get(hid);if(!h) continue;
    let a=boundByStorm.get(sid);if(!a) boundByStorm.set(sid,a=[]);
    a.push(hid);
  }
  for(const s of storms){
    const sid=s.id,phase=phaseOf(s);
    const bound=(boundByStorm.get(sid)||[]).slice().sort();
    const seats=seatSetFor(s,phase,bound.length);
    const key=`${phase}:${seats.length}`;
    const prev=stormState.get(sid);
    if(!prev||prev!==key){stormToSeats.delete(sid);stormState.set(sid,key);}
    let slots=stormToSeats.get(sid)||[];
    for(let i=0;i<slots.length;i++) if(slots[i]&&!bound.includes(slots[i])) slots[i]=null;
    const used=new Set(slots.filter(Boolean));
    for(const hid of bound){
      if(used.has(hid)) continue;
      let placed=false;
      for(let i=0;i<seats.length&&i<CFG.MAX_HEADS;i++) if(!slots[i]){slots[i]=hid;placed=true;break;}
      if(!placed) break;
      used.add(hid);
    }
    stormToSeats.set(sid,slots);
  }
}

function hashId(id){let h=2166136261;for(let i=0;i<id.length;i++){h^=id.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function smoothPos(hid,cur,tgt){
  const st=posState.get(hid)||{x:tgt.x,y:tgt.y,z:tgt.z};
  const sd2=d2(cur,tgt);
  if(sd2>CFG.POS_SNAP_D2){st.x=tgt.x;st.y=tgt.y;st.z=tgt.z;posState.set(hid,st);return{p:tgt,snap:true};}
  st.x=lerp(st.x,tgt.x,CFG.POS_SMOOTH);st.y=lerp(st.y,tgt.y,CFG.POS_SMOOTH);st.z=lerp(st.z,tgt.z,CFG.POS_SMOOTH);
  posState.set(hid,st);
  return{p:st,snap:false};
}
function computeRotation(hid,head,anchorYaw,isSevered,phase,tick,snap){
  let r={x:0,y:0};try{r=head.getRotation()}catch{}
  const lock=isSevered?CFG.LOCK_YAW_SEVERED:CFG.LOCK_YAW;
  const idle=!isSheared(head)&&!hasTag(head,"ws_beam_active");
  let yawT=r.y,pitchT=r.x;
  if(idle){
    const amp=isSevered?CFG.IDLE_SWAY_SEVERED:CFG.IDLE_SWAY;
    const seed=hashId(hid)%CFG.IDLE_PERIOD;
    yawT=wrap180(anchorYaw+Math.sin((tick+seed)*Math.PI*2/CFG.IDLE_PERIOD)*amp);
    pitchT=CFG.IDLE_PITCH;
  }
  let dy=wrap180(yawT-anchorYaw);
  dy=clamp(dy,-lock,lock);
  yawT=wrap180(anchorYaw+dy);
  pitchT=isSevered?clamp(pitchT,CFG.PITCH_UP_SEVERED,CFG.PITCH_DOWN_SEVERED):clamp(pitchT,-CFG.PITCH_CLAMP,CFG.PITCH_CLAMP);

  const st=rotState.get(hid)||{y:yawT,x:pitchT};
  if(snap){st.y=yawT;st.x=pitchT;rotState.set(hid,st);return{x:st.x,y:st.y};}
  st.y=lerpAng(st.y,yawT,CFG.ROT_SMOOTH);
  st.x=lerp(st.x,pitchT,CFG.ROT_SMOOTH);
  rotState.set(hid,st);
  return{x:st.x,y:st.y};
}

function tick(){
  const storms=currentStorms();
  if(!storms.length){stop();startProbe();return;}
  const heads=currentHeads();
  if(!heads.length) return;

  bindHeads(heads,storms);
  const headsById=new Map(heads.map(h=>[h.id,h]));
  assignSeats(storms,headsById);

  const now=system.currentTick;
  for(const s of storms){
    const sid=s.id,phase=phaseOf(s),isSev=isSeveredPhase(phase);
    const anchor=anchorFor(s,phase);
    if(!ok(anchor)||anchor.dimension.id!==s.dimension.id) continue;

    let sRot={x:0,y:0};try{sRot=s.getRotation()}catch{}
    const slots=stormToSeats.get(sid)||[];
    const boundIds=[...headToStorm.entries()].filter(e=>e[1]===sid).map(e=>e[0]);
    const seats=seatSetFor(s,phase,boundIds.length);

    const origin=anchor.location,anchorYaw=sRot.y;
    for(let i=0;i<seats.length&&i<CFG.MAX_HEADS;i++) {
      const hid=slots[i];if(!hid) continue;
      const h=headsById.get(hid);if(!h||!ok(h)||h.dimension.id!==s.dimension.id) continue;

      const target=localToWorld(origin,sRot,seats[i]);
      const sm=smoothPos(hid,h.location,target);
      const rot=computeRotation(hid,h,anchorYaw,isSev,phase,now,sm.snap);
      try{h.teleport(sm.p,{dimension:s.dimension,checkForBlocks:false,keepVelocity:false,rotation:rot});}catch{}
    }
  }
}

function start(){if(run!==-1) return;run=system.runInterval(tick,1);}
function stop(){if(run===-1) return;system.clearRun(run);run=-1;}
function startProbe(){
  if(probe!==-1) return;
  probe=system.runInterval(()=>{
    if((cache.dragons||[]).some(d=>ok(d)&&d.typeId==="minecraft:ender_dragon"&&hasFamily(d,"main_wither_storm"))){
      system.clearRun(probe);probe=-1;start();
    }
  },1);
}
startProbe();

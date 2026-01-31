import { system } from "@minecraft/server";
import { cache } from "./cache.js";

const SEATS={
destroyer:[[-14,6.5,13.5],[-1.2,0,13],[9,8.5,19]],
huge_destroyer:[[-14,7.5,11.5],[-1.2,1,13],[9,9.5,18]],
devour:[[-1.4,2,12]],
devour_three:[[-15,7.5,9],[-1.4,2,12],[11.5,6,11]],
severed:[[1,-0.5,10.5]],
severed_three:[[0.7,-2,8],[-4.4,-1.3,6.1],[6,-0.9,6.1]]
};

const ACQ_D2=512*512,KEEP_D2=256*256,HELP_D2=180*180,BACK_YAW=150;
const headToStorm=new Map(),stormToSeats=new Map(),stormState=new Map();
let run=-1,probe=-1;

const ok=e=>{try{return typeof e?.isValid==="function"?e.isValid():!!e?.isValid}catch{return false}};
const d2=(a,b)=>{const dx=a.x-b.x,dy=a.y-b.y,dz=a.z-b.z;return dx*dx+dy*dy+dz*dz};
const wrap180=a=>{a%=360;if(a>180)a-=360;else if(a<-180)a+=360;return a};
const hasTag=(e,t)=>{try{return !!e?.hasTag?.(t)}catch{return false}};
const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const hasFamily=(e,f)=>{try{return !!e.getComponent("minecraft:type_family")?.hasTypeFamily(f)}catch{return false}};

const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const norm=v=>{const l=Math.hypot(v.x,v.y,v.z)||1;return{x:v.x/l,y:v.y/l,z:v.z/l}};
function basisFromRotation(rot){
  const yaw=rot.y*Math.PI/180,pitch=rot.x*Math.PI/180;
  const cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
  const f={x:-sy*cp,y:-sp,z:cy*cp};
  const upRef=Math.abs(f.y)>0.99?{x:0,y:0,z:1}:{x:0,y:1,z:0};
  const r=norm(cross(upRef,f));
  const u=norm(cross(f,r));
  return{f,u,l:{x:-r.x,y:-r.y,z:-r.z}};
}
function localToWorld(origin,rot,off){
  const b=basisFromRotation(rot);
  return{
    x:origin.x+b.l.x*off[0]+b.u.x*off[1]+b.f.x*off[2],
    y:origin.y+b.l.y*off[0]+b.u.y*off[1]+b.f.y*off[2],
    z:origin.z+b.l.z*off[0]+b.u.z*off[1]+b.f.z*off[2]
  };
}

const isRideHead=e=>e?.typeId==="decayed:storm_head"||(e?.typeId==="minecraft:ender_dragon"&&hasTag(e,"dragon_head"));
const isStormDragon=e=>{
  if(!ok(e)||e.typeId!=="minecraft:ender_dragon")return false;
  if(hasTag(e,"dragon_head"))return false;
  if(hasFamily(e,"main_wither_storm"))return true;
  if(hasTag(e,"s_l")||hasTag(e,"s_r"))return true;
  const sid=getSkinId(e);
  if(sid!==0&&sid!==10)return true;
  try{
    const p=e.getProperty("decayed:storm_phases");
    return p==="severed_left"||p==="severed_right";
  }catch{return false}
};

function phaseOf(storm){
  if(hasTag(storm,"s_l"))return "severed_left";
  if(hasTag(storm,"s_r"))return "severed_right";
  try{return storm.getProperty("decayed:storm_phases")}catch{return "phase4"}
}
function seatSetFor(storm,phase,headCount){
  if(phase==="phase5"||phase==="phase5_5")return SEATS.huge_destroyer;
  if(phase==="phase_devour")return headCount>=3?SEATS.devour_three:SEATS.devour;
  if(phase==="severed_left"||phase==="severed_right")return headCount>=3?SEATS.severed_three:SEATS.severed;
  return SEATS.destroyer;
}

function nearestHelper(storm,isLeft){
  const list=isLeft?(cache.s_l2||[]):(cache.s_r2||[]);
  let best=null,bd=Infinity;
  for(const h of list){
    if(!ok(h)||h.dimension.id!==storm.dimension.id)continue;
    const dd=d2(h.location,storm.location);
    if(dd<bd){bd=dd;best=h;}
  }
  if(best&&bd<=HELP_D2)return best;

  let ents=[];
  try{ents=storm.dimension.getEntities({type:"decayed:direction_helper",location:storm.location,maxDistance:200});}catch{return null}
  const needTag=isLeft?"s_l":"s_r",needName=isLeft?"s_l":"s_r";
  best=null;bd=Infinity;
  for(const e of ents){
    if(!ok(e))continue;
    let hit=false;
    try{hit=e.hasTag?.(needTag)}catch{}
    if(!hit){try{hit=(e.nameTag===needName)}catch{}}
    if(!hit)continue;
    const dd=d2(e.location,storm.location);
    if(dd<bd){bd=dd;best=e;}
  }
  return best&&bd<=HELP_D2?best:null;
}
function anchorFor(storm,phase){
  if(phase==="severed_left")return nearestHelper(storm,true)||storm;
  if(phase==="severed_right")return nearestHelper(storm,false)||storm;
  return storm;
}

function currentStorms(){
  const out=[];
  for(const s of cache.dragons||[])if(isStormDragon(s))out.push(s);
  return out;
}
function currentHeads(){
  const out=[];
  for(const h of cache.stormHeads||[])if(ok(h))out.push(h);
  for(const d of cache.dragons||[])if(ok(d)&&isRideHead(d))out.push(d);
  return out;
}

function bindHeads(heads,storms){
  const stormsById=new Map(storms.map(s=>[s.id,s]));
  const alive=new Set(heads.map(h=>h.id));
  for(const hid of [...headToStorm.keys()])if(!alive.has(hid))headToStorm.delete(hid);

  for(const h of heads){
    let sid=headToStorm.get(h.id),s=sid?stormsById.get(sid):null;
    if(s){
      if(h.dimension.id!==s.dimension.id||d2(h.location,s.location)>KEEP_D2)s=null;
    }
    if(!s){
      let best=null,bd=Infinity;
      for(const st of storms){
        if(st.id===h.id)continue;
        if(h.dimension.id!==st.dimension.id)continue;
        const dd=d2(h.location,st.location);
        if(dd<bd){bd=dd;best=st;}
      }
      if(best&&bd<=ACQ_D2)headToStorm.set(h.id,best.id);
      else headToStorm.delete(h.id);
    }
  }
}

function assignSeats(storms,headsById){
  const boundByStorm=new Map();
  for(const [hid,sid] of headToStorm){
    const h=headsById.get(hid);
    if(!h)continue;
    let a=boundByStorm.get(sid);
    if(!a)boundByStorm.set(sid,a=[]);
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
    for(let i=0;i<slots.length;i++)if(slots[i]&&!bound.includes(slots[i]))slots[i]=null;

    const used=new Set(slots.filter(Boolean));
    for(const hid of bound){
      if(used.has(hid))continue;
      let placed=false;
      for(let i=0;i<seats.length&&i<3;i++){
        if(!slots[i]){slots[i]=hid;placed=true;break;}
      }
      if(!placed)break;
      used.add(hid);
    }
    stormToSeats.set(sid,slots);
  }
}

function clampYawIfNeeded(head,anchorYaw){
  let r;try{r=head.getRotation()}catch{return null}
  const dy=wrap180(r.y-anchorYaw);
  if(Math.abs(dy)<=BACK_YAW)return null;
  return{x:r.x,y:wrap180(anchorYaw+Math.sign(dy)*BACK_YAW)};
}

function tick(){
  const storms=currentStorms();
  if(!storms.length){stop();startProbe();return;}
  const heads=currentHeads();
  if(!heads.length)return;

  bindHeads(heads,storms);
  const headsById=new Map(heads.map(h=>[h.id,h]));
  assignSeats(storms,headsById);

  for(const s of storms){
    const sid=s.id,phase=phaseOf(s);
    const anchor=anchorFor(s,phase);
    if(!ok(anchor)||anchor.dimension.id!==s.dimension.id)continue;

    let sRot={x:0,y:0};try{sRot=s.getRotation()}catch{}
    const slots=stormToSeats.get(sid)||[];
    const headCount=[...headToStorm.values()].filter(v=>v===sid).length;
    const seats=seatSetFor(s,phase,headCount);

    const origin=anchor.location,anchorYaw=sRot.y;
    for(let i=0;i<seats.length&&i<3;i++){
      const hid=slots[i];
      if(!hid)continue;
      const h=headsById.get(hid);
      if(!h||!ok(h)||h.dimension.id!==s.dimension.id)continue;

      const pos=localToWorld(origin,sRot,seats[i]);
      const opt={dimension:s.dimension,checkForBlocks:false,keepVelocity:false};
      const clamped=clampYawIfNeeded(h,anchorYaw);
      if(clamped)opt.rotation=clamped;
      try{h.teleport(pos,opt)}catch{}
    }
  }
}

function start(){if(run!==-1)return;run=system.runInterval(tick,1)}
function stop(){if(run===-1)return;system.clearRun(run);run=-1}
function startProbe(){
  if(probe!==-1)return;
  probe=system.runInterval(()=>{
    if((cache.dragons||[]).some(isStormDragon)){
      system.clearRun(probe);probe=-1;start();
    }
  },1);
}
startProbe();

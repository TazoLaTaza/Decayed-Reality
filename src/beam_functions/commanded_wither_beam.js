import { system, GameMode } from "@minecraft/server";
import { cache } from "../systems/cache.js";
import { Config } from "../customComponents/config.js";

const DEF={maxDistance:130,tickInterval:2,coneDeg:15,pullMul:1.0,raycastBack:1,cmdMinMark:10,cmdMaxMark:999,cmdPitch:15,cmdYOffset:4,cmdForward:0,cmdBack:0,witherTicks:60,witherAmp:0,witherParticles:false,rayRadius:1.35};
const cfg={...DEF,cos:Math.cos((DEF.coneDeg*Math.PI)/180)};
const BEAM_MIN=15,BEAM_MAX=39;

const clamp=(n,a,b)=>n<a?a:n>b?b:n,clampi=(n,a,b)=>Math.floor(clamp(n,a,b));
const ok=e=>e?.isValid;
const hashId=id=>{let h=2166136261;for(let i=0;i<id.length;i++){h^=id.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;};
const dirFromRot=r=>{const yaw=((r?.y??0)*Math.PI)/180,pitch=((r?.x??0)*Math.PI)/180,cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);return{x:-sy*cp,y:-sp,z:cy*cp};};
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;

function reload(){
  cfg.maxDistance=clampi(Config.get("beam.max_distance",cfg.maxDistance),10,140);
  cfg.tickInterval=clampi(Config.get("beam.tick_interval",cfg.tickInterval),1,10);
  cfg.coneDeg=clampi(Config.get("beam.cone_deg",cfg.coneDeg),2,60);
  cfg.cos=Math.cos((cfg.coneDeg*Math.PI)/180);
  cfg.pullMul=clamp(Config.get("beam.pull_mul",cfg.pullMul),0.05,5.0);
  cfg.raycastBack=clampi(Config.get("beam.raycast_back",cfg.raycastBack),0,16);
  cfg.cmdMinMark=clampi(Config.get("beam.cmd_min_mark",cfg.cmdMinMark),0,999);
  cfg.cmdMaxMark=clampi(Config.get("beam.cmd_max_mark",cfg.cmdMaxMark),0,999);
  if(cfg.cmdMaxMark<cfg.cmdMinMark) cfg.cmdMaxMark=cfg.cmdMinMark;
  cfg.cmdPitch=clamp(Config.get("beam.cmd_pitch",cfg.cmdPitch),-89,89);
  cfg.cmdYOffset=clamp(Config.get("beam.cmd_y_offset",cfg.cmdYOffset),-32,32);
  cfg.cmdForward=clamp(Config.get("beam.cmd_forward",cfg.cmdForward),-32,32);
  cfg.cmdBack=clamp(Config.get("beam.cmd_back",cfg.cmdBack),-32,32);
  cfg.witherTicks=clampi(Config.get("beam.cmd_wither_ticks",cfg.witherTicks),1,400);
  cfg.witherAmp=clampi(Config.get("beam.cmd_wither_amp",cfg.witherAmp),0,5);
  cfg.witherParticles=Config.get("beam.cmd_wither_particles",cfg.witherParticles)===true;
  cfg.rayRadius=clamp(Config.get("beam.cmd_ray_radius",cfg.rayRadius),0.3,4);
}
reload();
system.runInterval(reload,40);

const pulledBy=new Map();
const PULL_STICK=12;

function isImmunePlayer(p){
  if(!p||p.typeId!=="minecraft:player") return false;
  try{const gm=p.getGameMode?.();return gm===GameMode.creative||gm===GameMode.spectator;}catch{return false;}
}

function cmdAim(w){
  let yaw=0;try{yaw=w.getRotation?.().y??0;}catch{yaw=0;}
  const dir=dirFromRot({x:cfg.cmdPitch,y:yaw});
  const o=w.location;
  const from={x:o.x+dir.x*cfg.cmdForward,y:o.y+cfg.cmdYOffset,z:o.z+dir.z*cfg.cmdForward};
  const back=(cfg.cmdBack!==0?cfg.cmdBack:cfg.raycastBack)||0;
  const origin=back?{x:from.x-dir.x*back,y:from.y-dir.y*back,z:from.z-dir.z*back}:from;
  return {from,dir,origin};
}

function rayBlockDist(dim,origin,dir,maxD){
  try{
    const hit=dim.getBlockFromRay(origin,dir,{maxDistance:maxD,includeLiquidBlocks:false,includePassableBlocks:true});
    if(hit?.block){
      const b=hit.block.location,cx=b.x+0.5,cy=b.y+0.5,cz=b.z+0.5;
      return Math.min(maxD,Math.hypot(cx-origin.x,cy-origin.y,cz-origin.z));
    }
  }catch{}
  return maxD;
}

function rayEntity(dim,origin,dir,maxD,selfId){
  if(typeof dim.getEntitiesFromRay==="function"){
    try{
      const hits=dim.getEntitiesFromRay(origin,dir,{maxDistance:maxD});
      if(hits?.length){
        for(const h of hits){
          const e=h?.entity;
          if(!ok(e)||e.id===selfId||e.typeId==="minecraft:player") continue;
          if(e.typeId==="minecraft:ender_dragon"||e.typeId==="decayed:wither_storm_entity"||e.typeId==="decayed:storm_head"||e.typeId==="decayed:commanded_wither"||e.typeId==="minecraft:display") continue;
          return e;
        }
      }
    }catch{}
  }
  let best=null,bt=1e9,r2=cfg.rayRadius*cfg.rayRadius,ents=[];
  try{ents=dim.getEntities({location:origin,maxDistance:maxD});}catch{return null;}
  for(const e of ents){
    if(!ok(e)||e.id===selfId||e.typeId==="minecraft:player") continue;
    if(e.typeId==="minecraft:ender_dragon"||e.typeId==="decayed:wither_storm_entity"||e.typeId==="decayed:storm_head"||e.typeId==="decayed:commanded_wither"||e.typeId==="minecraft:display") continue;
    const l=e.location,v={x:l.x-origin.x,y:l.y-origin.y,z:l.z-origin.z};
    const t=dot(v,dir);
    if(t<0.25||t>maxD) continue;
    const d2=dot(v,v)-t*t;
    if(d2>r2||t>=bt) continue;
    bt=t;best=e;
  }
  return best;
}

function pullByBeam(ent,headLoc,rayOrigin,dir,maxD,s,prevT){
  const l=ent.location,v={x:l.x-rayOrigin.x,y:l.y-rayOrigin.y,z:l.z-rayOrigin.z};
  let t=dot(v,dir);if(prevT!=null) t=0.85*t+0.15*prevT;
  if(t<1.2) t=1.2; else if(t>maxD) t=maxD;
  const p={x:rayOrigin.x+dir.x*t,y:rayOrigin.y+dir.y*t,z:rayOrigin.z+dir.z*t};

  const px=p.x-l.x,py=p.y-l.y,pz=p.z-l.z,pd=Math.hypot(px,py,pz)||1e-6;
  const hx=headLoc.x-l.x,hy=headLoc.y-l.y,hz=headLoc.z-l.z,hd=Math.hypot(hx,hy,hz)||1e-6;

  const spring=0.78,maxPerp=1.35,yBoost=1.65,reel=0.36,headMul=0.40,headLift=1.45;
  const perpSp=Math.min(maxPerp,pd*spring)*s;

  const vx=(px/pd)*perpSp - dir.x*s*reel + (hx/hd)*s*headMul;
  const vy=(py/pd)*perpSp*yBoost - dir.y*s*reel + (hy/hd)*s*headMul*headLift;
  const vz=(pz/pd)*perpSp - dir.z*s*reel + (hz/hd)*s*headMul;

  let cv={x:0,y:0,z:0};try{cv=ent.getVelocity?.()??cv}catch{}
  const gain=0.64;
  let imp={x:(vx-cv.x)*gain,y:(vy-cv.y)*gain,z:(vz-cv.z)*gain};
  const maxI=0.92,im=Math.hypot(imp.x,imp.y,imp.z)||0;
  if(im>maxI){const k=maxI/im;imp.x*=k;imp.y*=k;imp.z*=k;}
  try{ent.applyImpulse(imp);}catch{}
  return t;
}

function tick(){
  const withers=cache.commandedWithers||[];
  if(!withers.length) return;
  const tick=system.currentTick;

  for(const w of withers){
    if(!ok(w)||w.hasTag?.("disabled_beam")){pulledBy.delete(w?.id);continue;}

    let hp=1e9;try{hp=w.getComponent("minecraft:health")?.currentValue??hp}catch{}; 
    if(hp<90){pulledBy.delete(w.id);continue;}

    let mark=0;try{mark=w.getComponent("minecraft:mark_variant")?.value??0;}catch{}
    const beamOn=mark>=BEAM_MIN&&mark<=BEAM_MAX;
    if(!beamOn){pulledBy.delete(w.id);continue;}

    const pullOn=mark>=cfg.cmdMinMark&&mark<=cfg.cmdMaxMark;
    const dim=w.dimension;
    const {from,dir,origin}=cmdAim(w);

    const blockD=rayBlockDist(dim,origin,dir,cfg.maxDistance);
    const target=rayEntity(dim,origin,dir,blockD,w.id);
    if(target){
      try{target.addEffect("wither",cfg.witherTicks,{amplifier:cfg.witherAmp,showParticles:cfg.witherParticles});}catch{}
    }

    if(!pullOn) continue;

    const ti=cfg.tickInterval;
    const scheduled=ti<=1||((tick+(hashId(w.id)%ti))%ti)===0;

    const m=pulledBy.get(w.id)||new Map();
    pulledBy.set(w.id,m);

    let strength=0.55*cfg.pullMul;
    try{
      const ai=w.getDynamicProperty("q_last_action")??0;
      const fr=w.getDynamicProperty("storm_frustration")??0;
      if(ai===1) strength*=0.55; else if(ai===2) strength*=0.9;
      strength+=fr*0.02;
    }catch{}
    if(strength<0.05) strength=0.05;

    if(scheduled){
      let ents=[];
      try{ents=dim.getEntities({location:origin,maxDistance:cfg.maxDistance});}catch{ents=[];}
      for(const e of ents){
        if(!ok(e)||e.id===w.id) continue;
        const tid=e.typeId;
        if(tid==="minecraft:ender_dragon"||tid==="decayed:wither_storm_entity"||tid==="decayed:storm_head"||tid==="decayed:commanded_wither"||tid==="minecraft:enderman"||tid==="minecraft:display") continue;
        if(tid==="minecraft:player") continue;

        const l=e.location,dx=l.x-origin.x,dy=l.y-origin.y,dz=l.z-origin.z;
        const mag=Math.hypot(dx,dy,dz); if(!mag||mag>cfg.maxDistance) continue;

        const c=(dx*dir.x+dy*dir.y+dz*dir.z)/mag;
        if(c<=cfg.cos) continue;

        const proj=c*mag,lat=Math.sqrt(Math.max(0,mag*mag-proj*proj));
        const maxLat=Math.tan((cfg.coneDeg*Math.PI)/180)*mag+0.6;
        if(lat>maxLat) continue;

        const rec=m.get(e.id);
        const tNew=pullByBeam(e,from,origin,dir,cfg.maxDistance,strength,rec?.t??null);
        m.set(e.id,{e,t:tNew,until:tick+PULL_STICK});
      }
    }

    for(const [eid,rec] of m){
      if(tick>=rec.until||!ok(rec.e)||rec.e.dimension.id!==dim.id){m.delete(eid);continue;}
      if(rec.e.typeId==="minecraft:player"||isImmunePlayer(rec.e)){m.delete(eid);continue;}
      rec.t=pullByBeam(rec.e,from,origin,dir,cfg.maxDistance,strength*0.92,rec.t);
      rec.until=tick+PULL_STICK;
    }
    if(!m.size) pulledBy.delete(w.id);
  }
}

system.runInterval(tick,1);

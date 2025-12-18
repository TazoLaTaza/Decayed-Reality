import { world, system } from "@minecraft/server";
import { createDisplayEntity } from "./displayEntity.js";
import { clusterHierarchy } from "../systems/clusterData.js";

const O=world.getDimension("overworld"), TAU=Math.PI*2;
const L=v=>Math.sqrt(v.x*v.x+v.y*v.y+v.z*v.z), S=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const N=v=>{const l=L(v);return l?{x:v.x/l,y:v.y/l,z:v.z/l}:{x:0,y:0,z:0};};
const R=(a,b)=>a+Math.floor(Math.random()*(b-a+1)), F=(a,b)=>a+Math.random()*(b-a);
const IGN=new Set(["minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"]);

const CFG={
  T:2,            // loop tick
  EVERY:60,        // 3 seconds
  GROUPS:5,        // 5 multiclusters per wave per storm entity

  SCAN_R:26, SCAN_D:140, TRIES:650,

  ASM_H:42, RISE_H:10,
  RISE_S:0.55, ASM_S:0.45,

  // BIG multiclusters
  CHILD_MIN:12, CHILD_MAX:20,

  // leader ring around center
  LEADER_RING:9.0,


  TORUS_R:6.8,          // major radius (size of circle)
  TORUS_T:2.4,          // tube thickness (3D depth)
  TORUS_J:0.35          // random jitter
};

let tick=0, force=false;
const anim=new Map(); // ent -> {s:0 rising/1 assembling, t:target, r:rise}

system.afterEvents.scriptEventReceive.subscribe(ev=>{
  if(ev.id==="decayed:force_chunks"){force=true; tick=CFG.EVERY;}
});

function getStorms(){
  let list=[];
  try{ list=O.getEntities({ families:["main_wither_storm"] })||[]; }catch{ list=[]; }
  return list.filter(e=>e?.isValid?.());
}

function pickBlocksAround(loc, needed){
  const out=[], y0=Math.floor(loc.y);
  for(let k=0;k<CFG.TRIES && out.length<needed;k++){
    const ang=Math.random()*TAU, r=Math.random()*CFG.SCAN_R;
    const bx=Math.floor(loc.x+Math.cos(ang)*r), bz=Math.floor(loc.z+Math.sin(ang)*r);
    for(let dy=0;dy<CFG.SCAN_D;dy++){
      const y=y0-dy; if(y<-64) break;
      try{
        const b=O.getBlock({x:bx,y,z:bz});
        if(b && !IGN.has(b.typeId)){ out.push(b); break; }
      }catch{}
    }
  }
  return out;
}

function spawnFromBlock(block,typeId,target){
  const o=block.location, rise={x:o.x,y:o.y+CFG.RISE_H,z:o.z};
  try{ block.setType("minecraft:air"); }catch{}
  try{
    const e=createDisplayEntity(O,o,typeId);
    if(!e) return null;
    anim.set(e,{s:0,t:target,r:rise});
    return e;
  }catch{ return null; }
}

// 3D circle offsets: torus (donut) around the leader
function torusOffset(k, total){
  const a=(k/Math.max(1,total))*TAU + F(-CFG.TORUS_J,CFG.TORUS_J); // around ring
  const b=Math.random()*TAU;                                      // around tube
  const Rm=F(0.75,1.0)*CFG.TORUS_R;                               // major radius variance
  const rt=F(0.35,1.0)*CFG.TORUS_T;                               // tube radius variance

  const cosA=Math.cos(a), sinA=Math.sin(a);
  const cosB=Math.cos(b), sinB=Math.sin(b);

  // torus in XZ plane, with real Y thickness:
  // xz distance = (Rm + rt*cosB), y = rt*sinB
  const x = cosA * (Rm + rt*cosB);
  const y = rt * sinB;
  const z = sinA * (Rm + rt*cosB);

  // small extra noise so it doesn’t look “perfect CAD”
  return { x: x + F(-0.25,0.25), y: y + F(-0.20,0.20), z: z + F(-0.25,0.25) };
}

function spawnGroup(potential, center, gi){
  if(!potential.length) return;

  const ang=(gi/CFG.GROUPS)*TAU + F(-0.25,0.25);
  const lt={ x:center.x+Math.cos(ang)*CFG.LEADER_RING, y:center.y+F(-0.6,0.6), z:center.z+Math.sin(ang)*CFG.LEADER_RING };

  const b=potential.pop(); if(!b) return;
  const leader=spawnFromBlock(b,b.typeId,lt);
  if(!leader) return;

  let kids=R(CFG.CHILD_MIN, CFG.CHILD_MAX);
  kids=Math.min(kids, potential.length);

  for(let k=0;k<kids;k++){
    const b2=potential.pop(); if(!b2) break;
    const off=torusOffset(k, kids);
    const ct={ x:lt.x+off.x, y:lt.y+off.y, z:lt.z+off.z };

    const child=spawnFromBlock(b2,b2.typeId,ct);
    if(!child) continue;

    try{ child.addTag("cluster_child"); }catch{}
    try{ clusterHierarchy.set(child.id,{ leader, leaderId: leader.id, offset: off }); }catch{}
  }
}

system.runInterval(()=>{
  tick++;

  const storms=getStorms();
  if(!storms.length && !force) return;

  // spawn wave every 3s
  if(tick>=CFG.EVERY){
    tick=0; force=false;

    const targets=storms.length?storms:[{location:{x:0,y:80,z:0}}];

    for(const st of targets){
      const sLoc=st.location;
      const center={ x:sLoc.x, y:sLoc.y+CFG.ASM_H, z:sLoc.z };

      // enough for 5 groups with max kids
      const need=CFG.GROUPS*(1+CFG.CHILD_MAX);
      const potential=pickBlocksAround(sLoc, need*3);

      // shuffle
      for(let i=potential.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        const tmp=potential[i]; potential[i]=potential[j]; potential[j]=tmp;
      }

      for(let g=0; g<CFG.GROUPS; g++){
        if(potential.length<2) break;
        spawnGroup(potential, center, g);
      }
    }
  }

  // animate rise -> assemble
  if(!anim.size) return;
  for(const [e,d] of anim){
    try{
      if(!e?.isValid?.()){ anim.delete(e); continue; }
      const p=e.location;
      let tgt=null, sp=0;

      if(d.s===0){ tgt=d.r; sp=CFG.RISE_S; if(L(S(p,tgt))<sp) d.s=1; }
      else { tgt=d.t; sp=CFG.ASM_S; if(L(S(p,tgt))<sp){ anim.delete(e); continue; } }

      const dir=N(S(tgt,p));
      e.teleport({ x:p.x+dir.x*sp, y:p.y+dir.y*sp, z:p.z+dir.z*sp });
    }catch{ anim.delete(e); }
  }
}, CFG.T);

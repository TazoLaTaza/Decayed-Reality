import { world, system } from "@minecraft/server";
import { createDisplayEntity } from "./displayEntity.js";
import { clusterHierarchy } from "../systems/clusterData.js";

const O=world.getDimension("overworld"), TAU=Math.PI*2;
const L=v=>Math.sqrt(v.x*v.x+v.y*v.y+v.z*v.z), S=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const N=v=>{const l=L(v);return l?{x:v.x/l,y:v.y/l,z:v.z/l}:{x:0,y:0,z:0};};
const R=(a,b)=>a+Math.floor(Math.random()*(b-a+1)), F=(a,b)=>a+Math.random()*(b-a);
const IGN=new Set(["minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"]);

const CFG={
  T:1,              // tick loop (don’t touch)
  EVERY:60,          // 3 seconds
  GROUPS:5,          // 5 multiclusters per wave

  SCAN_R:26, SCAN_D:140, TRIES:650,

  ASM_H:42, RISE_H:10,
  RISE_S:0.55, ASM_S:0.45,

  // BIG multiclusters:
  CHILD_MIN:10, CHILD_MAX:18,
  GROUP_RADIUS:5.5,          // BIG disk radius
  GROUP_RING:9.0,            // leaders around center
  YJ:0.35
};

let tick=0, force=false;
const anim=new Map(); // ent -> {s:0 rising/1 assembling, t:target, r:rise}

system.afterEvents.scriptEventReceive.subscribe(ev=>{
  if(ev.id==="decayed:force_chunks"){force=true; tick=CFG.EVERY;}
});

function getStorm(){
  let list=[];
  try{ list=O.getEntities({ families:["main_wither_storm"] })||[]; }catch{ list=[]; }
  for(const e of list) if(e?.isValid?.()) return e;
  return null;
}

function pickBlocksAround(stormLoc, needed){
  const out=[], y0=Math.floor(stormLoc.y);
  for(let k=0;k<CFG.TRIES && out.length<needed;k++){
    const ang=Math.random()*TAU, r=Math.random()*CFG.SCAN_R;
    const bx=Math.floor(stormLoc.x+Math.cos(ang)*r), bz=Math.floor(stormLoc.z+Math.sin(ang)*r);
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

function spawnGroup(potential, center, gi){
  if(!potential.length) return;

  // leader target around center
  const ang=(gi/CFG.GROUPS)*TAU + F(-0.25,0.25);
  const lt={ x:center.x+Math.cos(ang)*CFG.GROUP_RING, y:center.y+F(-0.6,0.6), z:center.z+Math.sin(ang)*CFG.GROUP_RING };

  // leader
  const b=potential.pop(); if(!b) return;
  const leader=spawnFromBlock(b,b.typeId,lt);
  if(!leader) return;

  // children
  let kids=R(CFG.CHILD_MIN, CFG.CHILD_MAX);
  kids=Math.min(kids, potential.length);

  for(let k=0;k<kids;k++){
    const b2=potential.pop(); if(!b2) break;

    const a=(k/Math.max(1,kids))*TAU + F(-0.35,0.35);
    const rr=F(0.55,1.0)*CFG.GROUP_RADIUS;
    const off={ x:Math.cos(a)*rr, y:F(-CFG.YJ,CFG.YJ), z:Math.sin(a)*rr };

    const ct={ x:lt.x+off.x, y:lt.y+off.y, z:lt.z+off.z };
    const child=spawnFromBlock(b2,b2.typeId,ct);
    if(!child) continue;

    try{ child.addTag("cluster_child"); }catch{}
    try{ clusterHierarchy.set(child.id,{ leader, leaderId: leader.id, offset: off }); }catch{}
  }
}

// MAIN
system.runInterval(()=>{
  tick++;

  const storm=getStorm();
  if(!storm && !force) return;

  const sLoc=(storm?.location)||{x:0,y:80,z:0};

  // spawn wave every 3s
  if(tick>=CFG.EVERY){
    tick=0; force=false;

    // Center point where chunks assemble
    const center={ x:sLoc.x, y:sLoc.y+CFG.ASM_H, z:sLoc.z };

    // We want 5 groups, each 1 leader + ~10–18 kids.
    const minNeeded=CFG.GROUPS*(1+CFG.CHILD_MIN);
    const maxNeeded=CFG.GROUPS*(1+CFG.CHILD_MAX);

    // Grab enough blocks; if not enough, it’ll just spawn fewer kids.
    const potential=pickBlocksAround(sLoc, maxNeeded*2);
    // randomize by pop order
    for(let i=potential.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      const tmp=potential[i]; potential[i]=potential[j]; potential[j]=tmp;
    }

    // Spawn 5 multiclusters (leaders + children)
    for(let g=0; g<CFG.GROUPS; g++){
      if(potential.length<2) break;
      spawnGroup(potential, center, g);
    }
  }

  // Animate: rise -> assemble -> freeze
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

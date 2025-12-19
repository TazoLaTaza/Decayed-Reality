import { world, system } from "@minecraft/server";
import { createDisplayEntity } from "./displayEntity.js";
import { clusterHierarchy } from "../systems/clusterData.js";
import { cache } from "../systems/cache.js";

const O = world.getDimension("overworld"), TAU = Math.PI * 2;
const clamp = (n,a,b)=>n<a?a:n>b?b:n, lerp=(a,b,t)=>a+(b-a)*t, F=(a,b)=>a+Math.random()*(b-a);

const IGN = new Set([
  "minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire",
  "minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"
]);

// sizes = total blocks/entities in the cluster
const SIZE = { RS:4, S:5, M:6, B:7, RB:8 };

// compact sphere offsets (center-out). we stop after SIZE.RB blocks anyway.
const MAX_R = 5, SPHERE = [];
for(let x=-MAX_R;x<=MAX_R;x++) for(let y=-MAX_R;y<=MAX_R;y++) for(let z=-MAX_R;z<=MAX_R;z++){
  const d2=x*x+y*y+z*z;
  if(d2<=MAX_R*MAX_R) SPHERE.push({x,y,z,d2});
}
SPHERE.sort((a,b)=>a.d2-b.d2);

const CFG = {
  T: 2,                 // main tick interval
  EVERY: 220,           // spawn wave (ticks)
  GROUPS_CMD: 1,
  GROUPS_DRAGON: 2,
  SCAN_R: 26,
  SCAN_D: 140,
  TRIES: 520
};

let t = 0, force = false;
system.afterEvents.scriptEventReceive.subscribe(ev=>{
  if(ev.id==="decayed:force_chunks"){ force=true; t=CFG.EVERY; }
});

const safeArr=v=>Array.isArray(v)?v:[];
const getMark=e=>{ try{ return e.getComponent("minecraft:mark_variant")?.value ?? e.getComponent("minecraft:variant")?.value ?? 0; }catch{ return 0; } };
const getSkin=e=>{ try{ return e.getComponent("minecraft:skin_id")?.value ?? 0; }catch{ return 0; } };

function getTargets(){
  const out=[];
  for(const d of safeArr(cache?.dragons)){
    if(!d?.isValid?.()) continue;
    const s=getSkin(d); if(s!==1 && s!==3) continue;
    out.push({e:d, kind:"dragon"});
  }
  for(const w of safeArr(cache?.commandedWithers)) if(w?.isValid?.()) out.push({e:w, kind:"cmd"});
  if(!out.length){
    try{ for(const d of O.getEntities({type:"minecraft:ender_dragon"})??[]){ const s=getSkin(d); if((s===1||s===3)&&d?.isValid?.()) out.push({e:d,kind:"dragon"}); } }catch{}
    try{ for(const w of O.getEntities({type:"decayed:commanded_wither"})??[]){ if(w?.isValid?.()) out.push({e:w,kind:"cmd"}); } }catch{}
  }
  return out;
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

function pickWeighted(pairs){
  let sum=0; for(const [,w] of pairs) sum += Math.max(0,w);
  if(sum<=0) return pairs[0][0];
  let r=Math.random()*sum;
  for(const [v,w0] of pairs){ const w=Math.max(0,w0); r-=w; if(r<=0) return v; }
  return pairs[pairs.length-1][0];
}

// Commanded Wither: RS -> S -> M only. starts at mark>=6, ends at mark>=39 (always M).
function pickSizeCommanded(mark){
  if(mark<6) return 0;
  if(mark>=39) return SIZE.M;
  const u=clamp((mark-6)/33,0,1);
  const wRS=(1-u)*(1-u), wS=2*(1-u)*u, wM=u*u;
  return pickWeighted([[SIZE.RS,wRS],[SIZE.S,wS],[SIZE.M,wM]]);
}

// Ender Dragon (skin 1 or 3): S+M always. B unlocks at mark>=12, RB rare at high marks.
function pickSizeDragon(mark){
  const u=clamp(mark/40,0,1);
  let wS=lerp(0.68,0.26,u), wM=lerp(0.32,0.44,u);
  let wB=0, wRB=0;
  if(mark>=12){
    const ub=clamp((mark-12)/28,0,1);
    wB=lerp(0.06,0.30,ub);
    wS*=lerp(1.0,0.85,ub); wM*=lerp(1.0,0.92,ub);
  }
  if(mark>=28){
    const ur=clamp((mark-28)/22,0,1);
    wRB=lerp(0.00,0.08,ur);
  }
  const list=[[SIZE.S,wS],[SIZE.M,wM]];
  if(wB>0) list.push([SIZE.B,wB]);
  if(wRB>0) list.push([SIZE.RB,wRB]);
  return pickWeighted(list);
}

// Beam-style cluster creation: destroy nearby blocks and spawn display entities at their positions.
// First spawned piece is the leader; others are children with relative offsets stored in clusterHierarchy.
function spawnClusterFromCenter(centerBlock, total){
  const c=centerBlock?.location; if(!c) return false;
  let leader=null, leaderRel={x:0,y:0,z:0}, spawned=0;

  for(let i=0;i<SPHERE.length && spawned<total;i++){
    const off=SPHERE[i];
    const bp={ x:c.x+off.x, y:c.y+off.y, z:c.z+off.z };
    let blk=null;
    try{ blk=O.getBlock(bp); }catch{ blk=null; }
    if(!blk || IGN.has(blk.typeId)) continue;

    const typeId=blk.typeId;
    try{ blk.setType("minecraft:air"); }catch{}

    let ent=null;
    try{ ent=createDisplayEntity(O, { x:bp.x+0.5, y:bp.y+0.5, z:bp.z+0.5 }, typeId); }catch{ ent=null; }
    if(!ent) continue;

    if(!leader){
      leader=ent;
      leaderRel={x:off.x,y:off.y,z:off.z};
      try{ leader.addTag("cluster_group_leader"); }catch{}
    }else{
      try{ ent.addTag("cluster_child"); ent.addTag("cluster_group_child"); }catch{}
      try{ clusterHierarchy.set(ent.id,{ leader, leaderId: leader.id, offset:{ x:off.x-leaderRel.x, y:off.y-leaderRel.y, z:off.z-leaderRel.z } }); }catch{}
    }
    spawned++;
  }

  return spawned===total;
}

system.runInterval(()=>{
  t++;
  const targets=getTargets();
  if(!targets.length && !force) return;
  if(t<CFG.EVERY) return;
  t=0; force=false;

  for(const src of targets){
    const mark=getMark(src.e);
    const total = (src.kind==="cmd") ? pickSizeCommanded(mark) : pickSizeDragon(mark);
    if(!total) continue;

    const groups = (src.kind==="cmd") ? CFG.GROUPS_CMD : CFG.GROUPS_DRAGON;

    const centers = pickBlocksAround(src.e.location, groups*6);
    if(!centers.length) continue;

    for(let i=centers.length-1;i>0;i--){
      const j=(Math.random()*(i+1))|0; const tmp=centers[i]; centers[i]=centers[j]; centers[j]=tmp;
    }

    for(let g=0; g<groups && centers.length; g++){
      let ok=false;
      for(let tries=0; tries<4 && centers.length; tries++){
        const c=centers.pop();
        if(spawnClusterFromCenter(c,total)){ ok=true; break; }
      }
      if(!ok) break;
    }
  }
}, CFG.T);

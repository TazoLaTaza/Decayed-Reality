import { system, world, BlockPermutation } from "@minecraft/server";
import { cache } from "../systems/cache.js";
import { StormAI } from "../systems/stormAI.js";

const SB=world.scoreboard,O_SG="ws_sg",O_SV="ws_sv";
const obj=n=>{let o=SB.getObjective(n);if(!o)try{o=SB.addObjective(n,n)}catch{}return o};
const get=(e,n)=>{const o=obj(n);if(!o||!e) return 0;try{return (o.getScore(e)??0)|0}catch{return 0}};
const set=(e,n,v)=>{const o=obj(n);if(!o||!e) return;try{o.setScore(e,v|0)}catch{}};

const CFG={
  TICK:2,
  SCAN_R:10,
  ABSORB_R:4,
  ABSORB_Y:14,
  MAX_ABSORB:20,
  REQUIRE_SHEARED:false,
  STRICT_SHEARED_VALUE:true,
  V1:{
    AMULET_ID:"decayed:amulet",
    ITEM_SCAN_D:160,
    TARGET_CACHE:20,
    MAX_D:140,
    STOP_D:16,
    ORBIT_IN:14,
    ORBIT_OUT:20,
    ROAM_R:22,
    MOVE:0.32,
    ROAM_S:0.16,
    RAD_CORR:0.06,
    HOVER_Y:6,
    TURN:0.18,
    VEL_SMOOTH:0.28,
    BLOCK_BREAK_MARK:10,
    BLOCK_BREAK_BUDGET:18,
    BLOCK_BREAK_R:1
  }
};

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const distSq3=(a,b)=>{const dx=a.x-b.x,dy=a.y-b.y,dz=a.z-b.z;return dx*dx+dy*dy+dz*dz};
const distSqXZ=(a,b)=>{const dx=a.x-b.x,dz=a.z-b.z;return dx*dx+dz*dz};
const hash01=s=>{let h=0;for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))|0;return((h>>>0)/0xffffffff)};
const yawTo=(a,b)=>((Math.atan2(-(b.x-a.x),b.z-a.z)*180)/Math.PI);
const yawDiff=(t,c)=>((t-c+540)%360)-180;
const stepYaw=(c,t,s)=>{const d=yawDiff(t,c);return(c+(Math.abs(d)<s?d:Math.sign(d)*s)+360)%360};

const AIR=BlockPermutation.resolve("minecraft:air");
const UNBREAKABLE=new Set([
  "minecraft:air","minecraft:bedrock","minecraft:barrier","minecraft:structure_block","minecraft:jigsaw",
  "minecraft:command_block","minecraft:repeating_command_block","minecraft:chain_command_block",
  "minecraft:end_portal","minecraft:end_gateway","minecraft:nether_portal"
]);
const isBreakable=id=>id&&!UNBREAKABLE.has(id)&&!id.endsWith("_portal");
const playCluster=(dim,loc,n)=>{
  if(n<=0) return;
  const k=Math.min(4,n);
  for(let i=0;i<k;i++){
    try{dim.playSound("block.big_cluster",loc,{volume:0.7,pitch:0.9+i*0.06});}
    catch{try{dim.runCommandAsync?.(`playsound block.big_cluster @a ${loc.x} ${loc.y} ${loc.z} 0.7 ${0.9+i*0.06}`);}catch{}}
  }
};
function breakBetween(w,from,to,budget){
  if(!AIR) return 0;
  const dim=w.dimension; if(!dim) return 0;
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z;
  const len=Math.hypot(dx,dy,dz); if(len<0.01) return 0;
  const steps=clamp(Math.ceil(len/1.5),1,6)|0;
  const inv=len?1/len:0,ux=dx*inv,uy=dy*inv,uz=dz*inv;
  const r=CFG.V1.BLOCK_BREAK_R|0;
  let broke=0;
  for(let s=0;s<=steps;s++){
    const t=s/steps;
    const px=from.x+dx*t,py=from.y+dy*t,pz=from.z+dz*t;
    const bx=Math.floor(px),by=Math.floor(py),bz=Math.floor(pz);
    for(let ox=-r;ox<=r;ox++)for(let oy=-r;oy<=r;oy++)for(let oz=-r;oz<=r;oz++){
      if(broke>=budget) return broke;
      if(ox*ox+oy*oy+oz*oz>r*r+1) continue;
      let b=null;try{b=dim.getBlock({x:bx+ox,y:by+oy,z:bz+oz})}catch{b=null}
      if(!b) continue;
      const id=b.typeId;
      if(!isBreakable(id)) continue;
      try{b.setPermutation(AIR);broke++;}catch{}
    }
    if(broke>=budget) break;
  }
  return broke;
}

const getVariant=e=>{try{return e.getComponent("minecraft:variant")?.value??0}catch{return 0}};
const getMarkOnly=e=>{try{return e.getComponent("minecraft:mark_variant")?.value??0}catch{return 0}};
const isSpec=p=>{try{return p.getGameMode?.()==="spectator"}catch{return false}};

// ---------------- growth/visual sync ----------------

const STAGES=[
  [2,"decayed:stage0.1"],[4,"decayed:stage0.2"],[6,"decayed:stage0.3"],[8,"decayed:stage0.4"],
  [12,"decayed:stage0.5"],[18,"decayed:stage0.6"],[20,"decayed:stage0.7"],[22,"decayed:stage0.8"],
  [24,"decayed:stage0.9"],[30,"decayed:stage1.0"],
  [52,"decayed:stage1.0_covered1"],[53,"decayed:stage1.0_covered2"],[54,"decayed:stage1.0_covered3"],[55,"decayed:stage1.0_covered4"],
  [57,"decayed:stage1.1"],[62,"decayed:stage1.2"],[74,"decayed:stage1.3"],[84,"decayed:stage1.4"],[99,"decayed:stage1.5"],
  [150,"decayed:stage1.6"],[157,"decayed:stage1.7"],[171,"decayed:stage1.8"],[179,"decayed:stage1.9"],
  [193,"decayed:stage2.0"],[200,"decayed:stage2.1"],[206,"decayed:stage2.2"],[211,"decayed:stage2.3"],[216,"decayed:stage2.4"],
  [220,"decayed:stage2.5"],[224,"decayed:stage2.6"],[229,"decayed:stage2.7"],[233,"decayed:stage2.8"],[237,"decayed:stage2.8"],
  [241,"decayed:stage2.9"],[246,"decayed:stage3.0"],[249,"decayed:stage3.1"],[302,"decayed:stage3.2"],[352,"decayed:stage3.3"],
  [420,"decayed:stage3.4"],[476,"decayed:stage3.5"],[532,"decayed:stage3.6"],[588,"decayed:stage3.7"],[642,"decayed:stage3.8"],[698,"decayed:stage3.8"],
  [738,"decayed:stage3.9"],[756,"decayed:destroyer_stage"]
];

const lastEventFromGrowth=g=>{let last=null;for(const [l,ev] of STAGES){if(g>=l) last=ev;else break}return last};
const maxLimitForEvent=ev=>{let best=0;for(const [l,e] of STAGES) if(e===ev&&l>best) best=l;return best||0};

const getMarkVariant=e=>{try{return e.getComponent("minecraft:mark_variant")?.value??e.getComponent("minecraft:variant")?.value??0}catch{return 0}};
const stageIdxFromEvent=ev=>{
  if(!ev) return 0;
  if(ev==="decayed:destroyer_stage") return 40;
  const m=/^decayed:stage(\d+)\.(\d+)$/.exec(ev);
  if(m) return (parseInt(m[1],10)*10+parseInt(m[2],10))|0;
  if(/^decayed:stage1\.0_covered\d+$/.test(ev)) return 10;
  return 0;
};
const stageIdxFromMarkVariant=mv=>{if(mv>=0&&mv<=39) return mv|0;if(mv>=101&&mv<=104) return 10;return 0};
const eventFromMarkVariant=mv=>{
  if(mv>=101&&mv<=104) return `decayed:stage1.0_covered${mv-100}`;
  if(mv>=1&&mv<=39){const major=(mv/10)|0,minor=mv%10;return `decayed:stage${major}.${minor}`;}
  return null;
};
const fireEvent=(e,ev)=>{if(!e||!ev) return;try{e.triggerEvent(ev);return}catch{}try{e.runCommandAsync?.(`event entity @s ${ev}`)}catch{}};

const isSheared=e=>{
  if(!CFG.REQUIRE_SHEARED) return true;
  let c=null;try{c=e.getComponent("minecraft:is_sheared")}catch{}
  if(!c) return false;
  if(typeof c.value==="boolean") return c.value===true;
  if(typeof c.isSheared==="boolean") return c.isSheared===true;
  return CFG.STRICT_SHEARED_VALUE?false:true;
};

const mismatch=new Map();
const stageQ=new Map();
const qState=id=>{let s=stageQ.get(id);if(!s){s={q:[]};stageQ.set(id,s);}return s};
const qPush=(s,ev)=>{if(!ev) return;const q=s.q; if(q.length&&q[q.length-1]===ev) return; q.push(ev)};
const pumpStage=w=>{const s=stageQ.get(w.id);if(!s) return; const ev=s.q.shift(); if(!ev){stageQ.delete(w.id);return;} fireEvent(w,ev); if(!s.q.length) stageQ.delete(w.id)};
function syncVisualAndInternal(w){
  const mv=getMarkVariant(w),prevMv=get(w,O_SV);
  if(mv!==prevMv){
    set(w,O_SV,mv);
    const ev=eventFromMarkVariant(mv);
    const lim=ev?maxLimitForEvent(ev):0;
    const sg=get(w,O_SG);
    if(lim>sg) set(w,O_SG,lim);
    mismatch.delete(w.id);
    return;
  }
  const g=get(w,O_SG),expected=lastEventFromGrowth(g);
  const expectedIdx=stageIdxFromEvent(expected),visualIdx=stageIdxFromMarkVariant(mv);
  if(!expected){mismatch.delete(w.id);return;}
  const diff=expectedIdx-visualIdx;
  if(diff<=0){mismatch.delete(w.id);return;}
  if(diff>1){mismatch.delete(w.id);return;}

  const t=(mismatch.get(w.id)??0)+1;
  if(t>=2){fireEvent(w,expected);mismatch.delete(w.id);}else mismatch.set(w.id,t);
}

function feedCommanded(w,points=1){
  points=Math.max(1,points|0);
  const prev=get(w,O_SG),next=prev+points;
  set(w,O_SG,next);
  const s=qState(w.id);
  for(const [l,ev] of STAGES) if(prev<l&&next>=l) qPush(s,ev);
  if(prev<283&&next>=283) try{w.dimension.spawnEntity("decayed:wither_storm",w.location)}catch{}
}

// ---------------- absorption ----------------

function getNearbyClusters(dim,center){
  const r=CFG.SCAN_R,r2=r*r;
  const cached=cache.shakingClusters;
  if(cached?.length){
    const out=[];
    for(const c of cached){
      if(!c?.isValid?.()) continue;
      if(c.dimension!==dim && c.dimension?.id!==dim.id) continue;
      const p=c.location,dx=p.x-center.x,dy=p.y-center.y,dz=p.z-center.z;
      if(dx*dx+dy*dy+dz*dz<=r2) out.push(c);
    }
    return out;
  }
  try{return dim.getEntities({type:"decayed:cluster",location:center,maxDistance:r})}catch{return []}
}

function absorbClusters(w){
  const dim=w.dimension;
  const c={x:w.location.x,y:w.location.y-0.5,z:w.location.z};
  const r2=CFG.ABSORB_R*CFG.ABSORB_R;
  const list=getNearbyClusters(dim,c);
  if(!list.length) return;
  let eaten=0;
  for(const cl of list){
    if(!cl?.isValid?.()) continue;
    if(!isSheared(cl)) continue;
    const p=cl.location;
    const dx=c.x-p.x,dy=c.y-p.y,dz=c.z-p.z;
    if(dx*dx+dz*dz>r2||Math.abs(dy)>CFG.ABSORB_Y) continue;
    let ok=false;
    try{cl.remove();ok=true}catch{}
    if(!ok) try{cl.runCommandAsync?.("kill @s");ok=true}catch{}
    if(ok){
      feedCommanded(w,1);
      if(++eaten>=CFG.MAX_ABSORB) return;
    }
  }
}

function fallbackCommanded(){
  const out=[];
  for(const id of ["overworld","nether","the_end"]){
    try{out.push(...world.getDimension(id).getEntities({type:"decayed:commanded_wither"}))}catch{}
  }
  return out;
}

// ---------------- dragon-like following (mark_variant>1) ----------------

const targetCache=new Map();
const moveState=new Map();
const mState=id=>{let s=moveState.get(id);if(!s){s={vx:0,vy:0,vz:0,yaw:0,mode:0,cd:0};moveState.set(id,s);}return s};
const playerHasAmulet=p=>{
  try{
    const inv=p.getComponent("inventory")?.container;
    if(!inv) return false;
    for(let i=0,s=inv.size??0;i<s;i++){const it=inv.getItem(i);if(it?.typeId===CFG.V1.AMULET_ID) return true}
  }catch{}
  return false;
};

const isAmuletItemEntity=e=>{
  if(!e?.isValid?.()) return false;
  try{const st=e.getComponent("item")?.itemStack;if(st?.typeId===CFG.V1.AMULET_ID) return true}catch{}
  try{const tag=e.getComponent("nameable")?.nameTag;if(tag&&tag.trim()==="Amulet") return true}catch{}
  try{const st=e.getComponent("minecraft:item")?.itemStack;if(st?.typeId===CFG.V1.AMULET_ID) return true}catch{}
  return false;
};

const resolveCached=(m,resolver)=>{
  const now=system.currentTick,id=m.id,c=targetCache.get(id);
  if(c&&now-c.t<CFG.V1.TARGET_CACHE){const r=c.r; if(r?.entity?.isValid?.()) return r;}
  const r=resolver(m);
  targetCache.set(id,{t:now,r});
  return r;
};

function findNearestPlayer(e){
  let ps=cache.players||[];
  if(!ps.length) try{ps=world.getAllPlayers()}catch{ps=[]}
  if(!ps.length) return null;
  const loc=e.location;
  let best=null,bd=1e30;
  for(const p of ps){
    if(!p?.isValid?.()||isSpec(p)) continue;
    const d2=distSq3(loc,p.location);
    if(d2<bd){bd=d2;best=p}
  }
  return best?{entity:best,distSq:bd}:null;
}

function findStormTarget(w){
  let ps=cache.players||[];
  if(!ps.length) try{ps=world.getAllPlayers()}catch{ps=[]}
  const dim=w.dimension; if(!dim) return null;
  const wl=w.location;
  let best=null;

  for(const p of ps){
    if(!p?.isValid?.()||isSpec(p)) continue;
    if(p.dimension!==dim && p.dimension?.id!==dim.id) continue;
    if(!playerHasAmulet(p)) continue;
    const d2=distSq3(wl,p.location);
    if(!best||d2<best.distSq) best={entity:p,distSq:d2};
  }

  if(!best){
    const md=CFG.V1.ITEM_SCAN_D;
    let items=[];
    try{items=items.concat(dim.getEntities({type:"item",location:wl,maxDistance:md})||[])}catch{}
    try{items=items.concat(dim.getEntities({type:"minecraft:item",location:wl,maxDistance:md})||[])}catch{}
    const seen=new Set();
    for(const it of items){
      if(!it?.isValid?.()||seen.has(it.id)) continue;
      seen.add(it.id);
      if(!isAmuletItemEntity(it)) continue;
      const d2=distSq3(wl,it.location);
      if(!best||d2<best.distSq) best={entity:it,distSq:d2};
    }
  }

  return best||findNearestPlayer(w);
}

function v1Move(w){
  const c=CFG.V1;
  const info=resolveCached(w,findStormTarget);
  if(!info) return;
  const dim=w.dimension; if(!dim) return;
  const st=mState(w.id);
  const target=info.entity;
  const mLoc=w.location,tLoc=target.location;
  const rot=w.getRotation?.()??{x:0,y:0};
  const pitch=rot.x;
  if(!st.yaw) st.yaw=rot.y;

  const d2xz=distSqXZ(mLoc,tLoc),distXZ=Math.sqrt(d2xz);
  let faceYaw=yawTo(mLoc,tLoc);
  faceYaw+=(StormAI.currentRotationBias??0);
  const turn=(c.TURN+((StormAI.alertness??0)*0.12))*CFG.TICK;
  const step=clamp(turn+clamp(distXZ*0.05,0,6),0.8,10);
  st.yaw=stepYaw(st.yaw,faceYaw,step);
  const yaw=st.yaw;

  if(st.mode===0){ if(distXZ<=c.ORBIT_IN) st.mode=1; }
  else if(distXZ>=c.ORBIT_OUT) st.mode=0;

  let dvx=0,dvy=0,dvz=0;
  if(st.mode===0){
    const dx=tLoc.x-mLoc.x,dz=tLoc.z-mLoc.z;
    const ln=Math.hypot(dx,dz)||1;
    const vx=dx/ln,vz=dz/ln,lx=-vz,lz=vx;
    const scale=clamp((distXZ-c.STOP_D)/(c.MAX_D-c.STOP_D),0,1);
    const sp=c.MOVE*CFG.TICK*(0.25+0.75*scale);
    const roam=clamp(1-distXZ/60,0,1);
    const wave=Math.sin(system.currentTick/18+hash01(w.id)*Math.PI*2);
    const lat=wave*roam*0.45;
    dvx=vx*sp+lx*sp*lat;
    dvz=vz*sp+lz*sp*lat;
    const dy=(tLoc.y+c.HOVER_Y)-mLoc.y;
    dvy=clamp(dy*0.04,-0.35,0.35);
  }else{
    let orbitDir=Math.sin(system.currentTick/1800+hash01(w.id+"_orbit")*Math.PI*2)>0?1:-1;
    if(w.hasTag?.("lefty")) orbitDir=1;
    else if(w.hasTag?.("righty")) orbitDir=-1;
    const rx=mLoc.x-tLoc.x,rz=mLoc.z-tLoc.z;
    const rL=Math.hypot(rx,rz)||1,rnx=rx/rL,rnz=rz/rL;
    const tx=-rnz*orbitDir,tz=rnx*orbitDir;
    const radialErr=distXZ-c.ROAM_R;
    const corr=clamp(-radialErr*c.RAD_CORR,-0.22,0.22);
    const sp=c.ROAM_S*CFG.TICK;
    dvx=tx*sp+rnx*corr;
    dvz=tz*sp+rnz*corr;
    dvy=0;
  }

  const a=c.VEL_SMOOTH;
  st.vx=lerp(st.vx,dvx,a);
  st.vy=lerp(st.vy,dvy,a);
  st.vz=lerp(st.vz,dvz,a);
  const to={x:mLoc.x+st.vx,y:mLoc.y+st.vy,z:mLoc.z+st.vz};

  const mark=getMarkOnly(w);
  if(st.mode===0 && mark>c.BLOCK_BREAK_MARK){
    if(st.cd<=0){
      const broke=breakBetween(w,mLoc,to,c.BLOCK_BREAK_BUDGET);
      if(broke) playCluster(dim,mLoc,broke);
      st.cd=1;
    }else st.cd--;
  }else st.cd=0;

  try{w.teleport(to,{rotation:{x:pitch,y:yaw},keepVelocity:false,checkForBlocks:false});}catch{}
}

system.runInterval(()=>{
  let ws=cache.commandedWithers?.length?cache.commandedWithers:fallbackCommanded();
  if(!ws?.length) return;

  for(const w of ws){
    if(!w?.isValid?.()){
      const id=w?.id;
      if(id){targetCache.delete(id);moveState.delete(id);stageQ.delete(id);mismatch.delete(id);}
      continue;
    }
    syncVisualAndInternal(w);
    try{StormAI.update(w)}catch{}
    if(getMarkOnly(w)>1) try{v1Move(w)}catch{}
    absorbClusters(w);
    pumpStage(w);
  }

  if((system.currentTick%200)===0){
    if(targetCache.size>256) targetCache.clear();
    if(moveState.size>256) moveState.clear();
  }
},CFG.TICK);

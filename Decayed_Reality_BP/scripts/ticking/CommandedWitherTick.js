import { system, world } from "@minecraft/server";
import { cache } from "../systems/cache";
import { StormAI } from "../systems/stormAI";

const SB=world.scoreboard,O_SG="ws_sg",O_SV="ws_sv";
const obj=n=>{let o=SB.getObjective(n);if(!o)try{o=SB.addObjective(n,n)}catch{}return o};
const get=(e,n)=>{const o=obj(n);if(!o||!e) return 0;try{return (o.getScore(e)??0)|0}catch{return 0}};
const set=(e,n,v)=>{const o=obj(n);if(!o||!e) return;try{o.setScore(e,v|0)}catch{}};

const CFG={TICK:2,PULL_RANGE:0,ABSORB_R:4,ABSORB_Y:12,PULL_STEP:0.85,PULL_Y_CLAMP:1.1,SWIRL:0.12,SWIRL_SPEED:0.25,MAX_CLUSTERS:18};

const STAGES=[
  [2,"decayed:stage0.1"],[4,"decayed:stage0.2"],[6,"decayed:stage0.3"],[8,"decayed:stage0.4"],
  [12,"decayed:stage0.5"],[18,"decayed:stage0.6"],[20,"decayed:stage0.7"],[22,"decayed:stage0.8"],
  [24,"decayed:stage0.9"],[30,"decayed:stage1.0"],
  [52,"decayed:stage1.0_covered1"],[53,"decayed:stage1.0_covered2"],[54,"decayed:stage1.0_covered3"],[55,"decayed:stage1.0_covered4"],
  [57,"decayed:stage1.1"],[62,"decayed:stage1.2"],[74,"decayed:stage1.3"],[84,"decayed:stage1.4"],[99,"decayed:stage1.5"],
  [150,"decayed:stage1.6"],[157,"decayed:stage1.7"],[171,"decayed:stage1.8"],[179,"decayed:stage1.9"],
  [193,"decayed:stage2.0"],[200,"decayed:stage2.1"],[206,"decayed:stage2.2"],[211,"decayed:stage2.3"],[216,"decayed:stage2.4"],
  [220,"decayed:stage2.5"],[224,"decayed:stage2.6"],[229,"decayed:stage2.7"],[233,"decayed:stage2.8"],[237,"decayed:stage2.8"],
  [241,"decayed:stage2.9"],[246,"decayed:stage3.0"],[249,"decayed:stage3.1"],[251,"decayed:stage3.2"],[256,"decayed:stage3.3"],
  [260,"decayed:stage3.4"],[263,"decayed:stage3.5"],[266,"decayed:stage3.6"],[269,"decayed:stage3.7"],[271,"decayed:stage3.8"],[274,"decayed:stage3.8"],
  [279,"decayed:stage3.9"],[283,"decayed:destroyer_stage"]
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
  let c=null;try{c=e.getComponent("minecraft:is_sheared")}catch{}
  if(!c) return false;
  if(typeof c.value==="boolean") return c.value;
  if(typeof c.isSheared==="boolean") return c.isSheared;
  return true;
};

const mismatch=new Map();

function syncVisualAndInternal(w){
  const mv=getMarkVariant(w),prevMv=get(w,O_SV);
  if(mv!==prevMv){
    set(w,O_SV,mv);
    const ev=eventFromMarkVariant(mv);
    set(w,O_SG,ev?maxLimitForEvent(ev):0);
    mismatch.delete(w.id);
    return;
  }
  const g=get(w,O_SG),expected=lastEventFromGrowth(g);
  const expectedIdx=stageIdxFromEvent(expected),visualIdx=stageIdxFromMarkVariant(mv);
  if(visualIdx>=expectedIdx||!expected){mismatch.delete(w.id);return;}
  const t=(mismatch.get(w.id)??0)+1;
  if(t>=2){fireEvent(w,expected);mismatch.delete(w.id);}else mismatch.set(w.id,t);
}

function feedCommanded(w,points=1){
  points=Math.max(1,points|0);
  const prev=get(w,O_SG),next=prev+points;
  set(w,O_SG,next);
  for(const [l,ev] of STAGES) if(prev<l&&next>=l) fireEvent(w,ev);
  if(prev<283&&next>=283) try{w.dimension.spawnEntity("decayed:wither_storm",w.location)}catch{}
}

function pullAndConsumeClusters(w){
  const dim=w.dimension;
  const c={x:w.location.x,y:w.location.y+1,z:w.location.z};
  const r2=CFG.ABSORB_R*CFG.ABSORB_R;
  let list=[];
  try{list=dim.getEntities({type:"decayed:cluster",location:c,maxDistance:CFG.PULL_RANGE})}catch{return;}
  if(!list?.length) return;

  let n=0,tt=system.currentTick*CFG.SWIRL_SPEED;
  for(const cl of list){
    if(!cl?.isValid?.()||cl.hasTag?.("cluster_child")) continue;
    if(!isSheared(cl)) continue;

    const p=cl.location;
    const dx=c.x-p.x,dy=c.y-p.y,dz=c.z-p.z;
    const d2xz=dx*dx+dz*dz;

    if(d2xz<=r2&&Math.abs(dy)<=CFG.ABSORB_Y){
      try{cl.remove()}catch{}
      feedCommanded(w,1);
      if(++n>=CFG.MAX_CLUSTERS) return;
      continue;
    }

    const d2=d2xz+dy*dy;
    const dist=Math.sqrt(d2);
    if(!dist) continue;

    let step=CFG.PULL_STEP;
    if(Math.sqrt(d2xz)-step<CFG.ABSORB_R) step=Math.max(0,Math.sqrt(d2xz)-CFG.ABSORB_R);
    if(step<=0) continue;

    const nx=dx/dist,ny=dy/dist,nz=dz/dist;
    const sx=-nz,sz=nx;
    const swirl=CFG.SWIRL*Math.sin(tt+(cl.id?.length??0));
    const mx=nx*step+sx*swirl;
    const my=Math.max(-CFG.PULL_Y_CLAMP,Math.min(CFG.PULL_Y_CLAMP,ny*step));
    const mz=nz*step+sz*swirl;
    try{cl.teleport({x:p.x+mx,y:p.y+my,z:p.z+mz},{keepVelocity:false})}catch{}
    if(++n>=CFG.MAX_CLUSTERS) return;
  }
}

function fallbackCommanded(){
  const out=[];
  for(const id of ["overworld","nether","the_end"]){
    try{out.push(...world.getDimension(id).getEntities({type:"decayed:commanded_wither"}))}catch{}
  }
  return out;
}

system.runInterval(()=>{
  const ws=(cache.commandedWithers?.length?cache.commandedWithers:fallbackCommanded());
  if(!ws?.length) return;
  for(const w of ws){
    if(!w?.isValid?.()) continue;
    syncVisualAndInternal(w);
    try{StormAI.update(w)}catch{}
    pullAndConsumeClusters(w);
  }
},CFG.TICK);

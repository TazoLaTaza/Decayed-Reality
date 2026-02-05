import { system, world } from "@minecraft/server";
import { cache } from "../systems/cache.js";
import { StormAI } from "../systems/stormAI.js";

const SB=world.scoreboard,O_SG="ws_sg",O_SV="ws_sv";
const obj=n=>{let o=SB.getObjective(n);if(!o)try{o=SB.addObjective(n,n)}catch{}return o};
const get=(e,n)=>{const o=obj(n);if(!o||!e) return 0;try{return (o.getScore(e)??0)|0}catch{return 0}};
const set=(e,n,v)=>{const o=obj(n);if(!o||!e) return;try{o.setScore(e,v|0)}catch{}};

const CFG={
  TICK:2,
  SCAN_R:10,          // how far we LOOK for clusters near the commanded wither (was 0 indirectly)
  ABSORB_R:4,         // XZ radius for absorption
  ABSORB_Y:14,        // vertical tolerance for absorption
  MAX_ABSORB:20,      // max clusters absorbed per tick
  REQUIRE_SHEARED:false, // set true if you want ONLY sheared clusters to count
  STRICT_SHEARED_VALUE:true
};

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

function getNearbyClusters(dim,center){
  const r=CFG.SCAN_R,r2=r*r;
  const cached=cache.shakingClusters;
  if(cached?.length){
    const out=[];
    for(const c of cached){
      if(!c?.isValid?.()||c.dimension.id!==dim.id) continue;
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

system.runInterval(()=>{
  const ws=(cache.commandedWithers?.length?cache.commandedWithers:fallbackCommanded());
  if(!ws?.length) return;
  for(const w of ws){
    if(!w?.isValid?.()) continue;
    syncVisualAndInternal(w);
    try{StormAI.update(w)}catch{}
    absorbClusters(w);
  }
},CFG.TICK);

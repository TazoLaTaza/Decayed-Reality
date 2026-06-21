import { system, world } from "@minecraft/server";
import { sbGet,sbSet,sbAdd } from "./WitherStormTick_utils.js";

const O_DG="ws_dg",O_DV="ws_dv",O_VG="ws_vg",O_VV="ws_vv";
const O_DL="ws_dl",O_PS="ws_ps";
const O_PP="ws_pp",O_PR="ws_pr",O_PE="ws_pe";

const DRAGON_STAGES=[[1662,"decayed:phase4.1"],[2646,"decayed:phase4.2"],[3718,"decayed:phase4.3"],[4390,"decayed:phase4.4"],[5750,"decayed:phase4.5"],[6520,"decayed:phase5"],[7558,"decayed:phase5.1"],[8574,"decayed:phase5.2"],[9838,"decayed:phase5.3"],[10696,"decayed:phase5.4"],[12304,"decayed:phase5.5"],[14000,"decayed:procedural_evolve_on"],[15000,"devour:debris_vortex_level1"],[15500,"devour:debris_vortex_level2"],[16000,"devour:debris_vortex_level3"],[17000,"devour:debris_vortex_level4"],[18000,"devour:debris_vortex_level5"]];
const PROC_EVOLVE_LIMIT=15000;
const DEVOUR_STAGES=[[1120,"decayed:devour_phase2"],[2880,"decayed:devour_phase3"],[3840,"decayed:devour_phase4"],[5600,"decayed:devour_phase5"],[6400,"decayed:devour_phase6"],[8480,"decayed:devour_phase7"],[10000,"decayed:procedural_evolve_on"]];
const DRAGON_PASSIVE_INTERVAL=1440;

const DESTROYER_VMAP={1:"decayed:phase4",2:"decayed:phase4.1",3:"decayed:phase4.2",4:"decayed:phase4.3",5:"decayed:phase4.4",6:"decayed:phase4.5",7:"decayed:phase5",8:"decayed:phase5.1",9:"decayed:phase5.2",10:"decayed:phase5.3",11:"decayed:phase5.4",12:"decayed:phase5.5"};
const DEVOUR_VMAP={16:"decayed:devour_phase1",17:"decayed:devour_phase2",18:"decayed:devour_phase3",19:"decayed:devour_phase4",20:"decayed:devour_phase5",21:"decayed:devour_phase6",22:"decayed:devour_phase7"};

const VORTEX_PCT=[0.10,0.20,0.30,0.40,0.50];
const VORTEX_EV=["devour:debris_vortex_level1","devour:debris_vortex_level2","devour:debris_vortex_level3","devour:debris_vortex_level4","devour:debris_vortex_level5"];
const clamp01=v=>v<0?0:v>1?1:v;

const BASE=1024,BASE2=BASE*BASE;
const unpack3=v=>{v|=0;return{x:(v%BASE+BASE)%BASE,y:((v/BASE)|0)%BASE,z:((v/BASE2)|0)%BASE}};
const pack3=(x,y,z)=>((x|0)+((y|0)*BASE)+((z|0)*BASE2))|0;
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h|0};
const rng=storm=>{
  let r=sbGet(storm,O_PR)|0;
  if(!r){r=(hash(storm.id)^system.currentTick^((sbGet(storm,O_PP)|0)+1)*1103515245)|0;if(!r) r=123456789;sbSet(storm,O_PR,r)}
  r^=r<<13; r^=r>>>17; r^=r<<5; r|=0; sbSet(storm,O_PR,r); return (r>>>0)/4294967296;
};
const procAdd = (storm, pts) => {
  if (!storm?.isValid || pts <= 0) return;
  if (!storm.hasTag?.("infinite_growth")) return;

  let x = storm.getProperty("decayed:proc_scale_x") ?? 0;
  let y = storm.getProperty("decayed:proc_scale_y") ?? 0;
  let z = storm.getProperty("decayed:proc_scale_z") ?? 0;

  let p = sbGet(storm, O_PP) ?? 0;

  for (let i = 0; i < pts; i++) {
    const a = rng(storm);
    const b = rng(storm);
    const c = rng(storm);

    let mode;
    if (a < 0.55) mode = 1;
    else if (a < 0.9) mode = 2;
    else mode = 3;

    let ax = Math.floor(b * 3);
    let ay = Math.floor(c * 3);

    if (mode === 1) {
      if (ax === 0) x += 1;
      else if (ax === 1) y += 1;
      else z += 1;
    }
    else if (mode === 2) {
      if (ax === ay) ay = (ay + 1) % 3;

      if (ax === 0) x += 1;
      else if (ax === 1) y += 1;
      else z += 1;

      if (ay === 0) x += 1;
      else if (ay === 1) y += 1;
      else z += 1;
    }
    else {
      x += 1;
      y += 1;
      z += 1;
    }

    p++;
  }

  sbSet(storm, O_PP, p);

  storm.setProperty("decayed:proc_scale_x", x);
  storm.setProperty("decayed:proc_scale_y", y);
  storm.setProperty("decayed:proc_scale_z", z);
};


const hasFam=(e,f)=>{try{const c=e.getComponent("minecraft:type_family");return !!c?.hasTypeFamily?.(f)}catch{return false}};
const skin=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const variant=e=>{try{return e.getComponent("minecraft:variant")?.value??e.getComponent("minecraft:mark_variant")?.value??0}catch{return 0}};
const hpCenti=e=>{try{const h=e.getComponent("minecraft:health");if(!h) return 0;return Math.round((h.currentValue??0)*100)}catch{return 0}};

const fire=(e,ev)=>{if(!e||!ev) return;
  if(ev==="decayed:procedural_evolve_on") sbSet(e,O_PE,1);
  else if(ev==="decayed:procedural_evolve_off") sbSet(e,O_PE,0);
  try{e.triggerEvent(ev);return}catch{}
  try{e.runCommand?.(`event entity @s ${ev}`)}catch{}
};

const limitForEvent=(table,ev)=>{if(!ev) return 0;let best=0;for(const [l,e] of table) if(e===ev&&l>best) best=l;return best|0};
const idxFromGrowth=(table,g)=>{let i=-1;for(let k=0;k<table.length;k++) if(g>=table[k][0]) i=k;else break;return i};
const triggerBetween=(e,table,fromIdx,toIdx)=>{for(let i=fromIdx+1;i<=toIdx;i++) fire(e,table[i][1])};

function snapOnVariantChange(storm){
  if(!storm?.isValid||(storm.typeId!=="minecraft:ender_dragon"&&storm.typeId!=="decayed:wither_storm_entity")||!hasFam(storm,"main_wither_storm")) return;
  const s=skin(storm),v=variant(storm);
  if(s!==1&&sbGet(storm,O_PE)) fire(storm,"decayed:procedural_evolve_off");
  if(s===1){
    const prev=sbGet(storm,O_DV);
    if(v!==prev){
      sbSet(storm,O_DV,v);
      const ev=DESTROYER_VMAP[v]??null;
      sbSet(storm,O_DG,limitForEvent(DRAGON_STAGES,ev));
      if(sbGet(storm,O_PE)&&(sbGet(storm,O_DG)|0)<PROC_EVOLVE_LIMIT) fire(storm,"decayed:procedural_evolve_off");
    }
  }else if(s===3){
    const prev=sbGet(storm,O_VV);
    if(v!==prev){sbSet(storm,O_VV,v);const ev=DEVOUR_VMAP[v]??null;sbSet(storm,O_VG,limitForEvent(DEVOUR_STAGES,ev))}
  }
}

function applyGrowth(storm,amount){
  if(amount>0) try{storm.setDynamicProperty("last_fed_tick",system.currentTick)}catch{}
  const s=skin(storm);
  if(s===1){
    const prev=sbGet(storm,O_DG),next=prev+amount;
    sbSet(storm,O_DG,next);
    const from=idxFromGrowth(DRAGON_STAGES,prev),to=idxFromGrowth(DRAGON_STAGES,next);
    if(to>from) triggerBetween(storm,DRAGON_STAGES,from,to);
  }else if(s===3){
    const prev=sbGet(storm,O_VG),next=prev+amount;
    sbSet(storm,O_VG,next);
    const from=idxFromGrowth(DEVOUR_STAGES,prev),to=idxFromGrowth(DEVOUR_STAGES,next);
    if(to>from) triggerBetween(storm,DEVOUR_STAGES,from,to);
  }
}

export const getAbsorbCenter=storm=>{const p=storm.location;return {x:p.x,y:p.y+1,z:p.z}};
export const getAbsorbRadius=()=>9;

export function consumeClustersForMainStorm(storms){
  if(!storms?.length) return;
  const consumed=new WeakSet();
  for(const storm of storms){
    if(!storm?.isValid||(storm.typeId!=="minecraft:ender_dragon"&&storm.typeId!=="decayed:wither_storm_entity")||!hasFam(storm,"main_wither_storm")) continue;
    snapOnVariantChange(storm);
    const s=skin(storm);
    if(s!==1&&s!==3) continue;
    const dim=storm.dimension,r=getAbsorbRadius(),r2=r*r;
    const sources=[];
    {const c=getAbsorbCenter(storm);sources.push(c);}
    let ds=[];
    try{ds=[...dim.getEntities({type:"minecraft:ender_dragon"}),...dim.getEntities({type:"decayed:wither_storm_entity"})];}catch{ds=[]}
    for(const d of ds){
      if(!d?.isValid||d.id===storm.id||skin(d)!==10) continue;
      if(hasFam(d,"main_wither_storm")) continue;
      const p=d.location;
      sources.push({x:p.x,y:p.y+1,z:p.z});
    }
    for(const c of sources){
      let cls=[];
      try{cls=dim.getEntities({type:"decayed:cluster",location:c,maxDistance:r+6})}catch{continue}
      for(const cl of cls){
        if(!cl?.isValid||consumed.has(cl)) continue;
        const p=cl.location,dx=p.x-c.x,dy=p.y-c.y,dz=p.z-c.z;
        if(dx*dx+dy*dy+dz*dz>r2) continue;
        consumed.add(cl);
        applyGrowth(storm,1);
        procAdd(storm,1);
        try{cl.remove()}catch{}
      }
    }
  }
}

let passiveT=0;
export function passiveEvolutionTick(mainStorm){
  if(!mainStorm?.isValid||(mainStorm.typeId!=="minecraft:ender_dragon"&&mainStorm.typeId!=="decayed:wither_storm_entity")||!hasFam(mainStorm,"main_wither_storm")) return;
  snapOnVariantChange(mainStorm);
  const s=skin(mainStorm);
  if(s!==1&&s!==3) return;
  passiveT++;
  if(passiveT<DRAGON_PASSIVE_INTERVAL) return;
  passiveT=0;
  applyGrowth(mainStorm,2);
}

export function tickDevourDamageVortex(storm){
  if(!storm?.isValid||(storm.typeId!=="minecraft:ender_dragon"&&storm.typeId!=="decayed:wither_storm_entity")||!hasFam(storm,"main_wither_storm")) return;
  const s=skin(storm);
  const prevSkin=sbGet(storm,O_PS);
  if(prevSkin!==s){
    sbSet(storm,O_PS,s);
    sbSet(storm,O_DL,0);
  }

  let h;try{h=storm.getComponent("minecraft:health")}catch{return}
  let cur=0,max=0;
  try{cur=h.currentValue??0}catch{cur=0}
  try{max=h.effectiveMax??0}catch{max=0}
  if(!max) try{max=h.defaultValue??0}catch{max=0}
  if(!max) max=1000;

  const dmgPct=clamp01(1-(cur/max));

  let lvl=sbGet(storm,O_DL)|0;
  while(lvl<5 && dmgPct>=VORTEX_PCT[lvl]){
    lvl++;
    sbSet(storm,O_DL,lvl);
    try{storm.addTag(`vortex:l${lvl}`)}catch{}
    fire(storm,VORTEX_EV[lvl-1]);
  }
}

export function feedStorm(storm,amount=1){
  if(!storm?.isValid) return;
  amount=Math.max(1,amount|0);
  snapOnVariantChange(storm);
  applyGrowth(storm,amount);
}

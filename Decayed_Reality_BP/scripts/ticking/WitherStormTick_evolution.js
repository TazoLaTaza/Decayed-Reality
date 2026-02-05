import { system, world } from "@minecraft/server";
import { sbGet,sbSet,sbAdd } from "./WitherStormTick_utils.js";

const O_DG="ws_dg",O_DV="ws_dv",O_VG="ws_vg",O_VV="ws_vv";
const O_DD="ws_dd",O_DL="ws_dl",O_PS="ws_ps",O_LH="ws_lh";

const DRAGON_STAGES=[[855,"decayed:phase4.1"],[1405,"decayed:phase4.2"],[2055,"decayed:phase4.3"],[2705,"decayed:phase4.4"],[3455,"decayed:phase4.5"],[4000,"decayed:phase5"],[5055,"decayed:phase5.1"],[5755,"decayed:phase5.2"],[6055,"decayed:phase5.3"],[6700,"decayed:phase5.4"],[7050,"decayed:phase5.5"]];
const DEVOUR_STAGES=[[700,"decayed:devour_phase2"],[1800,"decayed:devour_phase3"],[2400,"decayed:devour_phase4"],[3500,"decayed:devour_phase5"],[4000,"decayed:devour_phase6"],[5300,"decayed:devour_phase7"]];
const DRAGON_PASSIVE_INTERVAL=400;

const DESTROYER_VMAP={1:"decayed:phase4",2:"decayed:phase4.1",3:"decayed:phase4.2",4:"decayed:phase4.3",5:"decayed:phase4.4",6:"decayed:phase4.5",7:"decayed:phase5",8:"decayed:phase5.1",9:"decayed:phase5.2",10:"decayed:phase5.3",11:"decayed:phase5.4",12:"decayed:phase5.5"};
const DEVOUR_VMAP={16:"decayed:devour_phase1",17:"decayed:devour_phase2",18:"decayed:devour_phase3",19:"decayed:devour_phase4",20:"decayed:devour_phase5",21:"decayed:devour_phase6",22:"decayed:devour_phase7"};

const VORTEX_HP=[[80,"devour:debris_vortex_level1"],[220,"devour:debris_vortex_level2"],[420,"devour:debris_vortex_level3"],[700,"devour:debris_vortex_level4"],[1050,"devour:debris_vortex_level5"]].map(([hp,ev])=>[hp*100|0,ev]);

const hasFam=(e,f)=>{try{const c=e.getComponent("minecraft:type_family");return !!c?.hasTypeFamily?.(f)}catch{return false}};
const skin=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const variant=e=>{try{return e.getComponent("minecraft:variant")?.value??e.getComponent("minecraft:mark_variant")?.value??0}catch{return 0}};
const hpCenti=e=>{try{const h=e.getComponent("minecraft:health");if(!h) return 0;return Math.round((h.currentValue??0)*100)}catch{return 0}};

const fire=(e,ev)=>{if(!e||!ev) return;try{e.triggerEvent(ev);return}catch{}try{e.runCommandAsync?.(`event entity @s ${ev}`)}catch{}};

const limitForEvent=(table,ev)=>{if(!ev) return 0;let best=0;for(const [l,e] of table) if(e===ev&&l>best) best=l;return best|0};
const idxFromGrowth=(table,g)=>{let i=-1;for(let k=0;k<table.length;k++) if(g>=table[k][0]) i=k;else break;return i};
const triggerBetween=(e,table,fromIdx,toIdx)=>{for(let i=fromIdx+1;i<=toIdx;i++) fire(e,table[i][1])};

function snapOnVariantChange(storm){
  if(!storm?.isValid?.()||storm.typeId!=="minecraft:ender_dragon"||!hasFam(storm,"main_wither_storm")) return;
  const s=skin(storm),v=variant(storm);
  if(s===1){
    const prev=sbGet(storm,O_DV);
    if(v!==prev){sbSet(storm,O_DV,v);const ev=DESTROYER_VMAP[v]??null;sbSet(storm,O_DG,limitForEvent(DRAGON_STAGES,ev))}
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
    if(!storm?.isValid?.()||storm.typeId!=="minecraft:ender_dragon"||!hasFam(storm,"main_wither_storm")) continue;
    snapOnVariantChange(storm);
    const s=skin(storm);
    if(s!==1&&s!==3) continue;
    const dim=storm.dimension,r=getAbsorbRadius(),r2=r*r;
    const sources=[];
    {const c=getAbsorbCenter(storm);sources.push(c);}
    let ds=[];
    try{ds=dim.getEntities({type:"minecraft:ender_dragon"})}catch{ds=[]}
    for(const d of ds){
      if(!d?.isValid?.()||d.id===storm.id||skin(d)!==10) continue;
      if(hasFam(d,"main_wither_storm")) continue;
      const p=d.location;
      sources.push({x:p.x,y:p.y+1,z:p.z});
    }
    for(const c of sources){
      let cls=[];
      try{cls=dim.getEntities({type:"decayed:cluster",location:c,maxDistance:r+6})}catch{continue}
      for(const cl of cls){
        if(!cl?.isValid?.()||consumed.has(cl)) continue;
        const p=cl.location,dx=p.x-c.x,dy=p.y-c.y,dz=p.z-c.z;
        if(dx*dx+dy*dy+dz*dz>r2) continue;
        consumed.add(cl);
        applyGrowth(storm,1);
        try{cl.remove()}catch{}
      }
    }
  }
}

let passiveT=0;
export function passiveEvolutionTick(mainStorm){
  if(!mainStorm?.isValid?.()||mainStorm.typeId!=="minecraft:ender_dragon"||!hasFam(mainStorm,"main_wither_storm")) return;
  snapOnVariantChange(mainStorm);
  const s=skin(mainStorm);
  if(s!==1&&s!==3) return;
  passiveT++;
  if(passiveT<DRAGON_PASSIVE_INTERVAL) return;
  passiveT=0;
  applyGrowth(mainStorm,2);
}

function damageHook(){
  try{
    world.afterEvents.entityHurt.subscribe(ev=>{
      const e=ev.hurtEntity;
      if(!e?.isValid?.()||e.typeId!=="minecraft:ender_dragon"||!hasFam(e,"main_wither_storm")||skin(e)!==3) return;
      const d=Math.max(0,Math.round(((ev.damage??0))*100));
      if(d) sbAdd(e,O_DD,d);
    });
  }catch{}
}
let _hooked=false;
export function tickDevourDamageVortex(storm){
  if(!_hooked){_hooked=true;damageHook()}
  if(!storm?.isValid?.()||storm.typeId!=="minecraft:ender_dragon"||!hasFam(storm,"main_wither_storm")) return;
  const s=skin(storm);
  const prevSkin=sbGet(storm,O_PS);
  if(prevSkin!==s){
    sbSet(storm,O_PS,s);
    sbSet(storm,O_LH,0);
    if(s!==3){sbSet(storm,O_DD,0);sbSet(storm,O_DL,0)}
  }
  if(s!==3) return;
  const nowHp=hpCenti(storm),last=sbGet(storm,O_LH);
  if(!last){sbSet(storm,O_LH,nowHp);return}
  if(nowHp<last) sbAdd(storm,O_DD,last-nowHp);
  sbSet(storm,O_LH,nowHp);

  const dmg=sbGet(storm,O_DD);
  let lvl=sbGet(storm,O_DL);
  while(lvl<5){
    const [th,ev]=VORTEX_HP[lvl];
    if(dmg<th) break;
    lvl++;sbSet(storm,O_DL,lvl);
    fire(storm,ev);
  }
}

export function feedStorm(storm,amount=1){
  if(!storm?.isValid?.()) return;
  amount=Math.max(1,amount|0);
  snapOnVariantChange(storm);
  applyGrowth(storm,amount);
}

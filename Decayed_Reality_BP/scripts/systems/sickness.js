import { world, system } from "@minecraft/server";
import { cache } from "./cache.js";
import { Config } from "../customComponents/config.js";
import { createDisplayEntity } from "../clusters/displayEntity.js";

const R=15,INTERVAL=10,DUR=200,REFRESH=80,AMP=2;
const EFFECT="minecraft:health_boost";
const EV_IN="decayed:decay",EV_OUT="decayed:decay_out";
const IGNORE_VARIANTS=new Set([0,13,14,15]);
const inAura=new Map();

const ok=e=>{try{return typeof e?.isValid==="function"?e.isValid():!!e?.isValid}catch{return false}};
const skin=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const variant=e=>{try{return e.getComponent("minecraft:variant")?.value??0}catch{return 0}};
const hasFam=(e,f)=>{try{return !!e.getComponent("minecraft:type_family")?.hasTypeFamily?.(f)}catch{return false}};
const living=e=>{try{return !!e.getComponent("minecraft:health")}catch{return false}};

function isStormDragon(d){
  if(!ok(d)||d.typeId!=="minecraft:ender_dragon") return false;
  const v=variant(d); if(IGNORE_VARIANTS.has(v)) return false;
  const s=skin(d); if(s===10) return false;
  if(d.hasTag?.("s_l")||d.hasTag?.("s_r")) return true;
  if(s===1||s===3) return true;
  return hasFam(d,"main_wither_storm");
}

function storms(){
  const out=[];
  for(const d of (cache.dragons||[])) if(isStormDragon(d)) out.push(d);
  for(const w of (cache.commandedWithers||[])) if(ok(w)) out.push(w);
  return out;
}

function applyIn(e){
  try{e.addEffect(EFFECT,DUR,{amplifier:AMP,showParticles:false});}catch{}
  try{e.triggerEvent(EV_IN);}catch{}
}
function applyRefresh(e){
  try{e.addEffect(EFFECT,DUR,{amplifier:AMP,showParticles:false});}catch{}
}
function applyOut(e){
  try{e.removeEffect(EFFECT);}catch{}
  try{e.triggerEvent(EV_OUT);}catch{}
}

system.runInterval(()=>{
  const ss=storms();
  const now=system.currentTick||0;

  if(!ss.length){
    for(const [id,st] of inAura){ if(ok(st.e)) applyOut(st.e); inAura.delete(id); }
    return;
  }

  const stormIds=new Set(ss.map(s=>s.id));
  const seen=new Map();

  for(const s of ss){
    if(!ok(s)) continue;
    const dim=s.dimension;
    let list=[];
    try{list=dim.getEntities({location:s.location,maxDistance:R,excludeTypes:["minecraft:player"]});}
    catch{try{list=dim.getEntities({location:s.location,maxDistance:R});}catch{continue}}
    for(const e of list){
      if(!ok(e)) continue;
      if(e.typeId==="minecraft:player") continue;
      if(stormIds.has(e.id)) continue;
      if(!living(e)) continue;
      seen.set(e.id,e);
    }
  }

  for(const [id,e] of seen){
    const st=inAura.get(id);
    if(!st){applyIn(e);inAura.set(id,{e,next:now+REFRESH});}
    else{st.e=e;if(now>=st.next){applyRefresh(e);st.next=now+REFRESH;}}
  }

  for(const [id,st] of inAura){
    if(seen.has(id)) continue;
    if(ok(st.e)) applyOut(st.e);
    inAura.delete(id);
  }
},INTERVAL);


/////////////heads vbite detect/////////////

let T=0; system.runInterval(()=>T++,1);

// attackerId -> {e,active,until}
const biteState=new Map();

// area_attack damage_cooldown:2s => 40 ticks; add grace to avoid flicker
const STOP_GRACE_TICKS=55;

const isStormAttacker=a=>{
  if(!ok(a)) return false;
  if(a.typeId==="decayed:storm_head") return true;
  if(a.typeId==="decayed:commanded_wither") return true;
  if(a.typeId==="minecraft:ender_dragon"&&getSkinId(a)===10) return true;
  return false;
};


const fireEvt=(e,name)=>{try{e.triggerEvent(name)}catch{}};

world.afterEvents.entityHurt.subscribe(ev=>{
  const v=ev.hurtEntity; if(!ok(v)) return;
  if(hasFamily(v,"wither_storm")) return;

  const src=ev.damageSource; if(!src) return;
  const cause=String(src.cause);
  if(cause!=="wither") return; // matches your minecraft:area_attack "cause":"wither"

  const a=src.damagingEntity;
  if(!isStormAttacker(a)) return;

  const id=a.id;
  let st=biteState.get(id);
  if(!st){st={e:a,active:false,until:0};biteState.set(id,st);}
  st.e=a;
  st.until=T+STOP_GRACE_TICKS;

  if(!st.active){
    st.active=true;
    fireEvt(a,"storm_bite");
  }
});

// watchdog-safe cleanup + stop detection
system.runInterval(()=>{
  for(const [id,st] of biteState){
    const e=st.e;
    if(!ok(e)){biteState.delete(id);continue;}
    if(st.active && T>st.until){
      st.active=false;
      fireEvt(e,"storm_bite_off");
      // optional: keep entry a bit, or delete immediately
      // biteState.delete(id);
    }
  }
},5);

/////////////heads vortex beam/////////////

const IGNORED=new Set(["minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"]);

const clamp=(n,a,b)=>n<a?a:n>b?b:n,clampInt=(n,a,b)=>Math.floor(clamp(n,a,b));
const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const hasFamily=(e,f)=>{try{return e.getComponent("minecraft:type_family")?.hasTypeFamily(f)}catch{return false}};
const isSheared=e=>{try{const c=e.getComponent?.("minecraft:is_sheared");return !!c&&(c.value===undefined?true:!!c.value)}catch{return false}};

const DEF={rate_blind:8,rad_blind:40,rate_rage:4,rad_rage:30,interval:2,displayChance:0.15,minHeads:3};
const cfg={rb:DEF.rate_blind,ab:DEF.rad_blind,rr:DEF.rate_rage,ar:DEF.rad_rage,iv:DEF.interval,dc:DEF.displayChance,mh:DEF.minHeads};
function reload(){
  cfg.rb=clampInt(Config.get("beam.vortex.rate_blind",DEF.rate_blind),0,160);
  cfg.ab=clampInt(Config.get("beam.vortex.rad_blind",DEF.rad_blind),4,128);
  cfg.rr=clampInt(Config.get("beam.vortex.rate_rage",DEF.rate_rage),0,160);
  cfg.ar=clampInt(Config.get("beam.vortex.rad_rage",DEF.rad_rage),4,128);
  cfg.iv=clampInt(Config.get("beam.vortex.interval",DEF.interval),1,40);
  cfg.dc=clamp(Config.get("beam.vortex.display_chance",DEF.displayChance),0,1);
  cfg.mh=clampInt(Config.get("beam.vortex.min_heads",DEF.minHeads),1,12);
}
reload();system.runInterval(reload,40);

let wasAllBlindByDim=new Map(); // dimId->bool

function runVortex(dim,center,vRate,vRad,focus=null){
  for(let i=0;i<vRate;i++){
    let best=null,bestY=-999;
    for(let k=0;k<2;k++){
      let tx,tz;
      if(focus&&Math.random()<0.5){
        const a=Math.random()*Math.PI*2,r=Math.random()*8;
        tx=focus.x+Math.cos(a)*r;tz=focus.z+Math.sin(a)*r;
      }else{
        const a=Math.random()*Math.PI*2,r=(Math.random()*Math.random())*vRad;
        tx=center.x+Math.cos(a)*r;tz=center.z+Math.sin(a)*r;
      }
      try{
        const hit=dim.getBlockFromRay({x:tx,y:center.y+20,z:tz},{x:0,y:-1,z:0},{maxDistance:60,includeLiquidBlocks:false,includePassableBlocks:false});
        const b=hit?.block;
        if(b&&!IGNORED.has(b.typeId)){
          const y=b.location.y;
          if(y>bestY){bestY=y;best=b;}
        }
      }catch{}
    }
    if(!best) continue;
    const l=best.location,tid=best.typeId;
    try{
      best.setType("minecraft:air");
      if(cfg.dc&&Math.random()<cfg.dc) createDisplayEntity(dim,{x:l.x+0.5,y:l.y+0.5,z:l.z+0.5},tid);
    }catch{}
  }
}

function getBeamHeadsByDim(){
  const byDim=new Map();
  const push=e=>{
    const id=e.dimension.id;
    let a=byDim.get(id);if(!a){a=[];byDim.set(id,a);}
    a.push(e);
  };

  for(const h of (cache.stormHeads??[])) if(h?.isValid?.()&&h.typeId==="decayed:storm_head") push(h);

  const ds=cache.dragons??[];
  const dl=ds?.flat?ds.flat():[].concat(...ds);
  for(const d of dl){
    if(!d?.isValid?.()) continue;
    if(d.typeId==="minecraft:ender_dragon"&&getSkinId(d)===10) push(d);
  }
  return byDim;
}

system.runInterval(()=>{
  const tick=system.currentTick;
  if(cfg.iv>1&&(tick%cfg.iv)) return;

  const players=cache.players||world.getPlayers();
  const byDim=getBeamHeadsByDim();
  if(!byDim.size) return;

  for(const [dimId,heads] of byDim){
    if(heads.length<cfg.mh) {wasAllBlindByDim.delete(dimId);continue;}

    const allBlind=heads.every(isSheared);

    let mainStorm=null,isRage=false;
    const ds=cache.dragons??[];
    const dl=ds?.flat?ds.flat():[].concat(...ds);
    for(const d of dl){
      if(!d?.isValid?.()||d.dimension.id!==dimId) continue;
      if(hasFamily(d,"main_wither_storm")){mainStorm=d;break;}
    }
    if(mainStorm){try{isRage=mainStorm.getDynamicProperty("rage_lite_active")===true}catch{}}

    if(!allBlind&&!isRage){wasAllBlindByDim.delete(dimId);continue;}

    const prev=wasAllBlindByDim.get(dimId)===true;
    if(allBlind&&!prev){
      wasAllBlindByDim.set(dimId,true);
      for(const p of world.getAllPlayers()) try{p.playSound("mob.wither_storm.evolve_important");}catch{}
    }else if(!allBlind&&prev) wasAllBlindByDim.delete(dimId);

    let center=mainStorm?mainStorm.location:null;
    if(!center){
      let sx=0,sy=0,sz=0;
      for(const h of heads){const l=h.location;sx+=l.x;sy+=l.y;sz+=l.z;}
      center={x:sx/heads.length,y:sy/heads.length,z:sz/heads.length};
    }

    const vRate=allBlind?cfg.rb:cfg.rr;
    const vRad=allBlind?cfg.ab:cfg.ar;

    let focus=null,c=0,ax=0,az=0;
    for(const p of players){
      if(!p?.isValid?.()||p.dimension.id!==dimId) continue;
      const pl=p.location,dx=pl.x-center.x,dz=pl.z-center.z;
      if(dx*dx+dz*dz<vRad*vRad){ax+=pl.x;az+=pl.z;c++;}
    }
    if(c) focus={x:ax/c,y:center.y,z:az/c};

    runVortex(heads[0].dimension,center,vRate,vRad,focus);
  }
},1);

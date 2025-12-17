import { system } from "@minecraft/server";
import { cache } from "./cache";
import { StormAI } from "./stormAI.js";
import { Config } from "../customComponents/config.js";

// ---------- tiny utils ----------
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const n=(k,d)=>{const v=Config.get(k,d),x=typeof v==="number"?v:Number(v);return Number.isFinite(x)?x:d;};
const i=(k,d)=>Math.floor(n(k,d));
const b=(k,d)=>Config.get(k,d)!==false;
const distSq3=(a,b)=>{const dx=a.x-b.x,dy=a.y-b.y,dz=a.z-b.z;return dx*dx+dy*dy+dz*dz;};
const distSqXZ=(a,b)=>{const dx=a.x-b.x,dz=a.z-b.z;return dx*dx+dz*dz;};
const hash01=(s)=>{let h=0;for(let k=0;k<s.length;k++)h=(h*31+s.charCodeAt(k))|0;return((h>>>0)/0xffffffff);};
const yawTo=(f,t)=>{const dx=t.x-f.x,dz=t.z-f.z;return (Math.atan2(-dx,dz)*180)/Math.PI;};
const wrapDiff=(t,c)=>((t-c+540)%360)-180;
const stepYaw=(c,t,s)=>{const d=wrapDiff(t,c),k=Math.abs(d)<s?d:Math.sign(d)*s;return (c+k+360)%360;};

// ---------- defaults (code-side) ----------
const DEF={
  enabled:true,

  side:{
    enabled:true,tick:2,
    ax:10,ay:3.5,az:10,
    fxBase:0.006,fxRange:0.006,
    fyBase:0.004,fyRange:0.004, //
    fzBase:0.006,fzRange:0.006
  },

  wave:{
    enabled:true,
    stretch:6,
    timeScale:0.5,
    immuneTicks:20*20,
    yawDriftScale:0.0002
  },

  pursue:{
    enabled:true,
    tick:2,
    targetCacheTicks:20,
groupRadius:120,         
groupNearScale:60,        
groupCohesionWeight:1.5,  
    maxDist:90,
    stopDist:20,           // XZ-only (your fix)
    roamRadius:64,
    roamSpeed:0.22,
    roamRadialCorr:0.03,

    move:0.36,
    rotSpeed:0.7,
    rageStopDist:100,
    forceChaseDist:120,

    cmdMarkMin:29,
    cmdMarkMax:38
  },

  stalk:{
    enabled:true,
    maxCheckDist:80,
    msgDist:60,
    cooldownTicks:80,
    explodePower:3,
    breaksBlocks:true,
    sound:"mob.commanded_wither.transform",
    holdWhileDrilling:true,
    headYOffset:5,
    targetYOffset:1,
    turnSpeed:0.15
  },

  ai:{
    enabled:true,
    rotationBiasScale:1.0,
    alertnessScale:0.5
  }
};

const C=()=>({
  enabled:b("stormBehavior.enabled",DEF.enabled),

  side:{
    enabled:b("stormBehavior.side.enabled",DEF.side.enabled),
    tick:clamp(i("stormBehavior.side.tick_interval",DEF.side.tick),1,80),
    ax:n("stormBehavior.side.amp_x",DEF.side.ax),
    ay:n("stormBehavior.side.amp_y",DEF.side.ay),
    az:n("stormBehavior.side.amp_z",DEF.side.az),
    fxBase:n("stormBehavior.side.fx_base",DEF.side.fxBase),
    fxRange:Math.max(0,n("stormBehavior.side.fx_range",DEF.side.fxRange)),
    fyBase:n("stormBehavior.side.fy_base",DEF.side.fyBase),
    fyRange:Math.max(0,n("stormBehavior.side.fy_range",DEF.side.fyRange)),
    fzBase:n("stormBehavior.side.fz_base",DEF.side.fzBase),
    fzRange:Math.max(0,n("stormBehavior.side.fz_range",DEF.side.fzRange)),
  },

  wave:{
    enabled:b("stormBehavior.wave.enabled",DEF.wave.enabled),
    stretch:clamp(i("stormBehavior.wave.stretch",DEF.wave.stretch),1,40),
    timeScale:n("stormBehavior.wave.time_scale",DEF.wave.timeScale),
    immuneTicks:clamp(i("stormBehavior.wave.immune_ticks",DEF.wave.immuneTicks),0,20*120),
    yawDriftScale:n("stormBehavior.wave.yaw_drift_scale",DEF.wave.yawDriftScale)
  },

  pursue:{
    groupRadius:n("stormBehavior.pursue.group_radius",DEF.pursue.groupRadius),
groupNearScale:n("stormBehavior.pursue.group_near_scale",DEF.pursue.groupNearScale),
groupCohesionWeight:n("stormBehavior.pursue.group_cohesion_weight",DEF.pursue.groupCohesionWeight),
    enabled:b("stormBehavior.pursue.enabled",DEF.pursue.enabled),
    tick:clamp(i("stormBehavior.pursue.tick_interval",DEF.pursue.tick),1,80),
    targetCacheTicks:clamp(i("stormBehavior.pursue.target_cache_ticks",DEF.pursue.targetCacheTicks),1,200),

    maxDist:n("stormBehavior.pursue.max_distance",DEF.pursue.maxDist),
    stopDist:n("stormBehavior.pursue.stop_distance",DEF.pursue.stopDist),
    roamRadius:n("stormBehavior.pursue.roam_radius",DEF.pursue.roamRadius),
    roamSpeed:n("stormBehavior.pursue.roam_speed",DEF.pursue.roamSpeed),
    roamRadialCorr:n("stormBehavior.pursue.roam_radial_corr",DEF.pursue.roamRadialCorr),

    move:n("stormBehavior.pursue.move_amount",DEF.pursue.move),
    rotSpeed:n("stormBehavior.pursue.rotation_speed",DEF.pursue.rotSpeed),
    rageStopDist:n("stormBehavior.pursue.rage_stop_distance",DEF.pursue.rageStopDist),
    forceChaseDist:n("stormBehavior.pursue.force_chase_distance",DEF.pursue.forceChaseDist),

    cmdMarkMin:clamp(i("stormBehavior.pursue.cmd_mark_min",DEF.pursue.cmdMarkMin),0,999),
    cmdMarkMax:clamp(i("stormBehavior.pursue.cmd_mark_max",DEF.pursue.cmdMarkMax),0,999),
  },

  stalk:{
    enabled:b("stormBehavior.stalk.enabled",DEF.stalk.enabled),
    maxCheckDist:n("stormBehavior.stalk.max_check_distance",DEF.stalk.maxCheckDist),
    msgDist:n("stormBehavior.stalk.message_distance",DEF.stalk.msgDist),
    cooldownTicks:clamp(i("stormBehavior.stalk.cooldown_ticks",DEF.stalk.cooldownTicks),0,9999),
    explodePower:n("stormBehavior.stalk.explosion_power",DEF.stalk.explodePower),
    breaksBlocks:b("stormBehavior.stalk.breaks_blocks",DEF.stalk.breaksBlocks),
    sound:String(Config.get("stormBehavior.stalk.sound",DEF.stalk.sound)??DEF.stalk.sound),
    holdWhileDrilling:b("stormBehavior.stalk.hold_while_drilling",DEF.stalk.holdWhileDrilling),
    headYOffset:n("stormBehavior.stalk.head_y_offset",DEF.stalk.headYOffset),
    targetYOffset:n("stormBehavior.stalk.target_y_offset",DEF.stalk.targetYOffset),
    turnSpeed:n("stormBehavior.stalk.turn_speed",DEF.stalk.turnSpeed)
  },

  ai:{
    enabled:b("stormBehavior.ai.enabled",DEF.ai.enabled),
    rotationBiasScale:n("stormBehavior.ai.rotation_bias_scale",DEF.ai.rotationBiasScale),
    alertnessScale:n("stormBehavior.ai.alertness_scale",DEF.ai.alertnessScale)
  }
});

// ---------- side orbit (s_l / s_r) ----------
const sideOrbitState=new WeakMap();
function sideState(d,cfg){
  let st=sideOrbitState.get(d); if(st) return st;
  const r=hash01(d.id+"_side"),r2=hash01(d.id+"_side2"),r3=hash01(d.id+"_side3");
  st={px:r*10,py:r2*10,pz:r3*10,
    fx:cfg.fxBase+r*cfg.fxRange,
    fy:cfg.fyBase+r2*cfg.fyRange,
    fz:cfg.fzBase+r3*cfg.fzRange};
  sideOrbitState.set(d,st); return st;
}

// ---------- targeting + cache ----------
const targetCache=new Map(); // id -> {tick,result}
const stalkCooldowns=new Map(); // id -> nextTick
const spawnTimes=new WeakMap();

function playerHasAmulet(p){
  try{
    const c=p.getComponent("inventory")?.container; if(!c) return false;
    for(let k=0;k<(c.size??0);k++){const it=c.getItem(k); if(it?.typeId==="decayed:amulet") return true;}
  }catch{}
  return false;
}
function isAmuletItemEntity(e){
  if(!e||!e.isValid?.()) return false;
  try{const st=e.getComponent("item")?.itemStack; if(st?.typeId==="decayed:amulet") return true;}catch{}
  try{const tag=e.getComponent("nameable")?.nameTag; if(tag&&tag.trim()==="Amulet") return true;}catch{}
  return false;
}
function resolveCachedTarget(m,cacheTicks,resolver){
  const now=system.currentTick,id=m.id;
  const c=targetCache.get(id);
  if(c&&now-c.tick<cacheTicks){
    const cand=c.result;
    if(cand?.entity?.isValid?.()) return cand;
  }
  const res=resolver(m);
  targetCache.set(id,{tick:now,result:res});
  return res;
}
function findNearestPlayer(ent){
  const ps=cache.players||[]; if(!ps.length) return null;
  const loc=ent.location; let best=null,bestSq=Infinity;
  for(const p of ps){
    if(!p||!p.isValid?.()) continue;
    const d2=distSq3(loc,p.location);
    if(d2<bestSq){bestSq=d2;best=p;}
  }
  return best?{entity:best,distSq:bestSq}:null;
}

function findBestPlayerGroupTarget(storm,cfg){
  const ps=cache.players||[]; if(!ps.length) return null;
  const r=clamp(n("stormBehavior.pursue.group_radius",cfg?.pursue?.groupRadius??120),8,400),r2=r*r;
  const nearScale=Math.max(1,n("stormBehavior.pursue.group_near_scale",cfg?.pursue?.groupNearScale??60));
  const cohW=n("stormBehavior.pursue.group_cohesion_weight",cfg?.pursue?.groupCohesionWeight??1.5);

  const sLoc=storm.location;
  let best=null;

  for(const seed of ps){
    if(!seed||!seed.isValid?.()) continue;
    const s=seed.location;

    // members within r of this seed
    let members=[],cx=0,cy=0,cz=0;
    for(const p of ps){
      if(!p||!p.isValid?.()) continue;
      if(distSq3(s,p.location)<=r2){
        members.push(p);
        const l=p.location; cx+=l.x; cy+=l.y; cz+=l.z;
      }
    }
    const m=members.length; if(!m) continue;
    cx/=m; cy/=m; cz/=m;

    // cohesion = 1 - avgDistToCentroid/r
    let sum=0;
    for(const p of members){
      const l=p.location,dx=l.x-cx,dy=l.y-cy,dz=l.z-cz;
      sum+=Math.sqrt(dx*dx+dy*dy+dz*dz);
    }
    const cohesion=clamp(1-(sum/m)/r,0,1);

    // near storm
    const dx=cx-sLoc.x,dy=cy-sLoc.y,dz=cz-sLoc.z;
    const dStorm=Math.sqrt(dx*dx+dy*dy+dz*dz);
    const near=1/(1+dStorm/nearScale);

    // score: size * (1 + cohesion bonus) * (near bonus)
    const score=m*(1+cohW*cohesion)*near;

    if(!best||score>best.score){
      // representative = closest player to centroid (keeps messaging/drill logic sane)
      let rep=members[0],repD=Infinity;
      for(const p of members){
        const l=p.location;
        const dd=(l.x-cx)*(l.x-cx)+(l.y-cy)*(l.y-cy)+(l.z-cz)*(l.z-cz);
        if(dd<repD){repD=dd;rep=p;}
      }
      best={entity:rep,groupLoc:{x:cx,y:cy,z:cz},distSq:dx*dx+dy*dy+dz*dz,score};
    }
  }
  return best;
}

function findStormTarget(dragon,cfg){
  const ps=cache.players||[]; if(!ps.length) return null;
  const dLoc=dragon.location,dim=dragon.dimension; if(!dim) return null;
  let best=null;


  for(const p of ps){
    if(!p||!p.isValid?.()) continue;
    if(!playerHasAmulet(p)) continue;
    const d2=distSq3(dLoc,p.location);
    if(!best||d2<best.distSq) best={entity:p,distSq:d2};
  }


  if(!best){
    try{
      for(const it of dim.getEntities({type:"item",location:dLoc,maxDistance:160})){
        if(!it||!it.isValid?.()) continue;
        if(!isAmuletItemEntity(it)) continue;
        const d2=distSq3(dLoc,it.location);
        if(!best||d2<best.distSq) best={entity:it,distSq:d2};
      }
    }catch{}
  }

  if(best) return best;


  return findBestPlayerGroupTarget(dragon,cfg) || findNearestPlayer(dragon);
}

// ---------- taunt sets (unchanged vibe) ----------
const MSG={
  A:[
    "§c[STATUS: ENRAGED]","§c[PRIORITY: KILL]","§c[HUNTING]","§c[ROAR]",
    "§c[NO_ESCAPE]","§c[EAT]","§c[DESTROY]","§c[DIE]"
  ],
  D:[
    "§c[STATUS: OBSERVING]","§c[ANALYSIS: PATHETIC]","§c[WAITING]","§c[ACTIVE...HUNGRY]",
    "§c[QUERY: TIRED?]","§c[CALCULATING_ODDS]","§c[PREDICTABLE]"
  ],
  S:[
    "§c[STATUS: CALCULATING]","§c[DETECTED: COWARDICE]","§c[GET_OVER_HERE: TRUE]","§c[ERROR: OBSTRUCTION_FOUND]",
    "§c[EXECUTE: ERASE_COVER]","§c[QUERY: WHY_HIDE?]","§c[SYSTEM: TARGET_LOCKED]","§c[COMMAND: DELETE_BLOCKS]",
    "§c[UPSET]","§c[GLARE]","§c[DISAPPOINTED]","§c[QUERY: IF_ETERNAL_WHY_RUN?]",
    "§c[LOGIC: FUTILITY_DETECTED]","§c[ANALYSIS: RESISTANCE_INEVITABLE]"
  ]
};
const pick=(arr)=>arr[(Math.random()*arr.length)|0];

// ======================================================
//  LOOP 1) SIDE ORBIT (severed s_l / s_r)
// ======================================================
system.runInterval(()=>{
  const cfg=C(); if(!cfg.enabled||!cfg.side.enabled) return;
  const ds=cache.dragons||[]; if(!ds.length) return;

  const rBase=(cache.s_r2&&cache.s_r2[0])?cache.s_r2[0]:null;
  const lBase=(cache.s_l2&&cache.s_l2[0])?cache.s_l2[0]:null;
  const face=(cache.directionHelpers&&cache.directionHelpers[0])?cache.directionHelpers[0]:null;

  for(const d of ds){
    if(!d||!d.isValid?.()) continue;
    const isR=d.hasTag?.("s_r"),isL=d.hasTag?.("s_l");
    if(!isR&&!isL) continue;
    if(d.hasTag("devour")||d.hasTag("splitted")||d.hasTag("rage")) continue;

    const base=isR?rBase:lBase;
    if(!base||!base.isValid?.()) continue;

    const st=sideState(d,cfg.side);
    const o=base.location;
    const pos={x:o.x+Math.sin(st.px)*cfg.side.ax,y:o.y+Math.sin(st.py)*cfg.side.ay,z:o.z+Math.sin(st.pz)*cfg.side.az};

    try{
      if(face&&face.isValid?.()) d.teleport(pos,{facingLocation:face.location,keepVelocity:true});
      else d.teleport(pos,{keepVelocity:true});
    }catch{sideOrbitState.delete(d);continue;}

    st.px+=st.fx; st.py+=st.fy; st.pz+=st.fz;
  }
},DEF.side.tick);

// ======================================================
//  LOOP 2) WAVE + ROAM + PURSUE (+ STALK/DRILL + StormAI)
// ======================================================
let t=0;
system.runInterval(()=>{
  const cfg=C(); if(!cfg.enabled||!cfg.pursue.enabled){ t+=cfg.wave.timeScale; return; }

  const ps=cache.players||[];
  if(!ps.length){ t+=cfg.wave.timeScale; return; }

  const moving=[];

  // main storm dragons (exclude mgmt variants + exclude severed sides)
  for(const e of (cache.dragons||[])){
    if(!e||!e.isValid?.()) continue;
    if(e.hasTag?.("s_l")||e.hasTag?.("s_r")) continue;
    try{
      const v=e.getComponent("minecraft:variant")?.value;
      if(![0,13,14,15].includes(v)) moving.push(e);
    }catch{}
  }

  // commanded withers: apply this behavior to ALL variants now (Unified AI)
  for(const w of (cache.commandedWithers||[])){
    if(!w||!w.isValid?.()) continue;
    moving.push(w);
  }

  if(!moving.length){ t+=cfg.wave.timeScale; return; }

  const S=cfg.wave.stretch,tt=t;
  const wave1=Math.sin(tt/(10*S+Math.sin(tt/(80*S))*(5*S)))*(10+Math.sin(tt/(45*S))*8);
  const wave2=Math.sin(tt/(25*S+Math.sin(tt/(120*S))*(10*S)))*(20+Math.sin(tt/(70*S))*12);
  const wave3=Math.sin(tt/(60*S+Math.sin(tt/(200*S))*(25*S)))*(15+Math.sin(tt/(90*S))*6);
  const wave=wave1+wave2+wave3;

  for(const mover of moving){
    if(!mover||!mover.isValid?.()) continue;

    if(!spawnTimes.has(mover)) spawnTimes.set(mover,system.currentTick);
    const waveAllowed=cfg.wave.enabled && (system.currentTick-spawnTimes.get(mover))>=cfg.wave.immuneTicks;

    const isStormDragon=mover.typeId==="minecraft:ender_dragon";

const info=isStormDragon
  ? resolveCachedTarget(mover,cfg.pursue.targetCacheTicks,(m)=>findStormTarget(m,cfg))
  : resolveCachedTarget(mover,cfg.pursue.targetCacheTicks,findNearestPlayer);


    if(!info) continue;

const tLoc=(info.groupLoc??target.location);

    const d2xz=distSqXZ(mLoc,tLoc);
    const distXZ=Math.sqrt(d2xz);

    const rot=mover.getRotation();
    const curPitch=rot.x;
    const curYaw=rot.y;

    // -------- calculate pitch (look up/down) --------
    const dy=(tLoc.y+cfg.stalk.targetYOffset)-(mLoc.y+cfg.stalk.headYOffset); // Eye to Eye approx
    const dh=distXZ;
    let facePitch=-Math.atan2(dy,dh)*(180/Math.PI);
    facePitch=clamp(facePitch,-90,90);
    const newPitch=curPitch+(facePitch-curPitch)*0.2; // Smooth pitch change

    const aiAction=mover.getDynamicProperty("q_last_action")??0;
    
    // THROLLED OBSTRUCTION CHECK (Optimization)
    // Only raycast every 10 ticks, use cache in between.
    let isStalking = obstructionCache.get(mover.id) ?? false;

    if (system.currentTick % 10 === 0) {
        let newStalking = false;
        // Check for "Hiding" (Obstructed View)
        if (cfg.stalk.enabled && isStormDragon && distXZ<cfg.stalk.maxCheckDist){
          // raycast “hiding” check (unchanged logic)
          try{
            const head={x:mLoc.x,y:mLoc.y+cfg.stalk.headYOffset,z:mLoc.z};
            const tgt={x:tLoc.x,y:tLoc.y+cfg.stalk.targetYOffset,z:tLoc.z};
            const dx=tgt.x-head.x,dy=tgt.y-head.y,dz=tgt.z-head.z;
            const len=Math.sqrt(dx*dx+dy*dy+dz*dz);
            if(len>0){
              const dir={x:dx/len,y:dy/len,z:dz/len};
              const hit=mover.dimension.getBlockFromRay(head,dir,{maxDistance:len,includeLiquidBlocks:false,includePassableBlocks:false});
              if(hit){
                newStalking=true;

                const next=stalkCooldowns.get(mover.id)??0;
                if(system.currentTick>=next){
                  const arr=aiAction===0?MSG.A:(aiAction===1?MSG.D:MSG.S);

                  try{
                    if(target?.typeId==="minecraft:player" && distXZ<cfg.stalk.msgDist){
                      target.sendMessage(pick(arr));
                      if(cfg.stalk.sound) target.playSound(cfg.stalk.sound);
                    }
                  }catch{}

                  try{
                    mover.dimension.createExplosion(hit.block.location,cfg.stalk.explodePower,{breaksBlocks:cfg.stalk.breaksBlocks,source:mover});
                  }catch{}

                  stalkCooldowns.set(mover.id,system.currentTick+cfg.stalk.cooldownTicks);
                }
              }
            }
          }catch{}
        }
        isStalking = newStalking;
        obstructionCache.set(mover.id, isStalking);
    }

    // -------- face yaw + StormAI bias --------
    let faceYaw=yawTo(mLoc,tLoc);
    if(cfg.ai.enabled){
      faceYaw += (StormAI.currentRotationBias ?? 0) * cfg.ai.rotationBiasScale;
    }

    let turnSpeed=cfg.pursue.rotSpeed;
    if(cfg.ai.enabled){
      turnSpeed += (StormAI.alertness ?? 0) * cfg.ai.alertnessScale;
    }
    if(isStalking) turnSpeed=cfg.stalk.turnSpeed;

    const newYaw=stepYaw(curYaw,faceYaw,turnSpeed);
    const yawFinal=waveAllowed ? (newYaw + wave*cfg.wave.yawDriftScale) : newYaw;

    // -------- rage chase (storm dragon only) --------
    const isRaging=isStormDragon && mover.hasTag?.("rage");
    if(isRaging && distXZ>cfg.pursue.rageStopDist){
      const r=(yawFinal*Math.PI)/180,dx=-Math.sin(r),dz=Math.cos(r);
      try{
        mover.teleport({x:mLoc.x+dx*(cfg.pursue.move*1.3),y:mLoc.y,z:mLoc.z+dz*(cfg.pursue.move*1.3)},{rotation:{x:newPitch,y:yawFinal},keepVelocity:true});
      }catch{}
      continue;
    }

    // DYNAMIC STOP DISTANCE
    const isCommanded = mover.typeId === "decayed:commanded_wither";
    const currentStopDist = isCommanded ? 25 : cfg.pursue.stopDist;

    // -------- outside stop distance: approach --------
    if(distXZ>currentStopDist){
      const forceChase=distXZ>cfg.pursue.forceChaseDist;

      if(isStalking && cfg.stalk.holdWhileDrilling && !forceChase){
        try{ mover.teleport(mLoc,{rotation:{x:newPitch,y:yawFinal},keepVelocity:true}); }catch{}
        continue;
      }

      let scale=(distXZ-currentStopDist)/(cfg.pursue.maxDist-currentStopDist);
      scale=clamp(scale,0,1);

      const mv=cfg.pursue.move*scale;
      if(mv>0.001){
        const r=(yawFinal*Math.PI)/180,dx=-Math.sin(r),dz=Math.cos(r);
        try{
          mover.teleport({x:mLoc.x+dx*mv,y:mLoc.y,z:mLoc.z+dz*mv},{rotation:{x:newPitch,y:yawFinal},keepVelocity:true});
        }catch{}
      }else{
        try{ mover.setRotation({x:newPitch,y:yawFinal}); }catch{}
      }
      continue;
    }

    // -------- inside stop distance: roam / orbit --------
    const rx=mLoc.x-tLoc.x,rz=mLoc.z-tLoc.z;
    const rLen=Math.hypot(rx,rz)||1;
    const rnx=rx/rLen,rnz=rz/rLen;

    const orbitDir=(hash01(mover.id+"_orbit")>0.5)?1:-1;
    const tx=-rnz*orbitDir,tz=rnx*orbitDir;

    const radialErr=distXZ-cfg.pursue.roamRadius;
    const corr=clamp(-radialErr*cfg.pursue.roamRadialCorr,-0.25,0.25);

    const stepX=tx*cfg.pursue.roamSpeed + rnx*corr;
    const stepZ=tz*cfg.pursue.roamSpeed + rnz*corr;

    try{
      mover.teleport({x:mLoc.x+stepX,y:mLoc.y,z:mLoc.z+stepZ},{rotation:{x:newPitch,y:yawFinal},keepVelocity:true});
    }catch{}
  }

  if(targetCache.size>256 && system.currentTick%200===0) targetCache.clear();
  t+=cfg.wave.timeScale;
},DEF.pursue.tick);

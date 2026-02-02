
import { world, system, GameMode } from "@minecraft/server";
import { cache } from "./systems/cache.js";
import { Config } from "./customComponents/config.js";
import { createDisplayEntity } from "./clusters/displayEntity.js";
import { clusterHierarchy } from "./systems/clusterData.js";
import { StormAI } from "./systems/stormAI.js";

const DEF={shortTicks:130,longTicks:320,maxDistance:70,tickInterval:2,coneDeg:15,baseRadius:1,soundRadius:40,pullAggressive:0.5,pullDefensive:0.2,pullSiege:0.3,siegeRadius:2,cmdMinMark:21,cmdMaxMark:999};
const IGNORED=new Set(["minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"]);

const BEAM_DRAGON_SKIN=10;
const DRAGON_BEAM={distMul:1,coneAdd:12,radAdd:12,siegeAdd:0.3,rateMul:1.25,soundMul:1.0};
const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const hasFamily=(e,f)=>{try{return e.getComponent("minecraft:type_family")?.hasTypeFamily(f)}catch{return false}};
const hasTag=(e,t)=>{try{return !!e?.hasTag?.(t)}catch{return false}};
const isBeamDragon=e=>!!(e?.isValid?.()&&e.typeId==="minecraft:ender_dragon"&&getSkinId(e)===BEAM_DRAGON_SKIN&&hasFamily(e,"wither_storm_head"));

const BEAM_PULL_SLOW_TAGS=["no_suck_slow"];
const BEAM_PULL_SLOW_TYPES=["decayed:primed_formidibomb"];
const BEAM_PULL_SLOW_FACTOR=0.08;

// Overlay helpers and constants
const OVERLAY_ON = "ws_beam_on", OVERLAY_OFF = "ws_beam_off";
const overlayUntil = new Map(); // pid -> tick
const runAsPlayer = (p, cmd) => {
  cmd = cmd.startsWith("/") ? cmd.slice(1) : cmd;
  try { if (p.runCommandAsync) return p.runCommandAsync(cmd); } catch {}
  try {
    const n = (p.nameTag ?? p.name ?? "").replace(/"/g, '\\"');
    return p.dimension.runCommandAsync(`execute as @a[name="${n}"] at @s run ${cmd}`);
  } catch {}
};
const DEBUG_BEAM_TAG="beam_debug";
const DEBUG_LINE_PARTICLE="minecraft:basic_flame_particle";
const DEBUG_RING_PARTICLE="minecraft:crit_particle";

const setBeamOverlay = (p, on) => {
  runAsPlayer(p, `titleraw @s subtitle {"rawtext":[{"text":"${on ? OVERLAY_ON : OVERLAY_OFF}"}]}`);
  if (!on) system.runTimeout(() => runAsPlayer(p, `titleraw @s subtitle {"rawtext":[{"text":""}]}`), 12);
};

function debugDraw(dim,start,dir,hitDist,endPos,coneTan,baseR,destroyR){
  const step=4;
  const maxSteps=Math.min(48,Math.ceil(hitDist/step));
  for(let i=0;i<=maxSteps;i++){
    const t=Math.min(hitDist,i*step);
    const p={x:start.x+dir.x*t,y:start.y+dir.y*t,z:start.z+dir.z*t};
    try{dim.spawnParticle(DEBUG_LINE_PARTICLE,p);}catch{}
      
  let pullBaseR=Math.min(4,Math.max(0.75,cfg.baseRadius+(isBD?2:0)));
  let pullConeTan=Math.tan((cone*Math.PI)/180);
  for(let i=0;i<ringPts;i++){
    const a=i*(Math.PI*2/ringPts);
    const p={x:endPos.x+Math.cos(a)*rEnd,y:endPos.y+0.25,z:endPos.z+Math.sin(a)*rEnd};
    try{dim.spawnParticle(DEBUG_RING_PARTICLE,p);}catch{}
  }
  if(destroyR){
    const rr=Math.min(24,destroyR);
    for(let i=0;i<ringPts;i++){
      const a=i*(Math.PI*2/ringPts);
      const p={x:endPos.x+Math.cos(a)*rr,y:endPos.y+0.05,z:endPos.z+Math.sin(a)*rr};
      try{dim.spawnParticle(DEBUG_RING_PARTICLE,p);}catch{}
    }
  }
}

function beamEntitySlowFactor(ent){
  if(!ent) return 1;
  try{
    for(const t of BEAM_PULL_SLOW_TAGS) if(t&&ent.hasTag?.(t)) return BEAM_PULL_SLOW_FACTOR;
    for(const ty of BEAM_PULL_SLOW_TYPES) if(ty&&ent.typeId===ty) return BEAM_PULL_SLOW_FACTOR;
  }catch{}
  return 1;
}

const MAX_PRECOMP_RADIUS=12,SPHERE_OFFSETS=[];
for(let x=-MAX_PRECOMP_RADIUS;x<=MAX_PRECOMP_RADIUS;x++)
for(let y=-MAX_PRECOMP_RADIUS;y<=MAX_PRECOMP_RADIUS;y++)
for(let z=-MAX_PRECOMP_RADIUS;z<=MAX_PRECOMP_RADIUS;z++){
  const d2=x*x+y*y+z*z;
  if(d2<=MAX_PRECOMP_RADIUS*MAX_PRECOMP_RADIUS) SPHERE_OFFSETS.push({x,y,z,d2});
}
SPHERE_OFFSETS.sort((a,b)=>a.d2-b.d2);

const targetedBlocks=new Map();
const triggeredBeams=new Set();

const wasAllBlindByDim=new Map();
const headPullRand=new Map(); // headId -> {f,until} 
const playerHeadRand=new Map();
const playerBeamState=new Map(); // playerId -> true (currently being pulled)

const DEF_EXT={maxClusterEntities:1};
const cfg={shortTicks:DEF.shortTicks,longTicks:DEF.longTicks,maxDistance:DEF.maxDistance,tickInterval:DEF.tickInterval,coneDeg:DEF.coneDeg,cosThreshold:Math.cos((DEF.coneDeg*Math.PI)/180),baseRadius:DEF.baseRadius,soundRadius:DEF.soundRadius,soundRadiusSq:DEF.soundRadius*DEF.soundRadius,pullAggressive:DEF.pullAggressive,pullDefensive:DEF.pullDefensive,pullSiege:DEF.pullSiege,siegeRadius:DEF.siegeRadius,cmdMinMark:DEF.cmdMinMark,cmdMaxMark:DEF.cmdMaxMark,maxClusterEntities:DEF_EXT.maxClusterEntities};

const clamp=(n,a,b)=>n<a?a:n>b?b:n, clampInt=(n,a,b)=>Math.floor(clamp(n,a,b));
function reloadCfg(){
  cfg.maxDistance=clampInt(Config.get("beam.max_distance",DEF.maxDistance),10,140);
  cfg.tickInterval=clampInt(Config.get("beam.tick_interval",DEF.tickInterval),1,10);
  cfg.coneDeg=clampInt(Config.get("beam.cone_deg",DEF.coneDeg),5,60);
  cfg.cosThreshold=Math.cos((cfg.coneDeg*Math.PI)/180);
  cfg.shortTicks=clampInt(Config.get("beam.short_ticks",DEF.shortTicks),1,40);
  cfg.longTicks=clampInt(Config.get("beam.long_ticks",DEF.longTicks),2,80);
  if(cfg.longTicks<=cfg.shortTicks) cfg.longTicks=cfg.shortTicks+1;
  cfg.baseRadius=clampInt(Config.get("beam.base_radius",DEF.baseRadius),0,6);
  cfg.soundRadius=clampInt(Config.get("beam.sound_radius",DEF.soundRadius),1,200);
  cfg.soundRadiusSq=cfg.soundRadius*cfg.soundRadius;
  cfg.pullAggressive=clamp(Config.get("beam.pull_aggressive",DEF.pullAggressive),0.05,2.0);
  cfg.pullDefensive=clamp(Config.get("beam.pull_defensive",DEF.pullDefensive),-2.0,-0.05);
  cfg.pullSiege=clamp(Config.get("beam.pull_siege",DEF.pullSiege),0.05,2.0);
  cfg.siegeRadius=clampInt(Config.get("beam.siege_radius",DEF.siegeRadius),1,10);
  cfg.maxClusterEntities=clampInt(Config.get("beam.max_cluster_entities",DEF_EXT.maxClusterEntities),1,120);
  cfg.cmdMinMark=clampInt(Config.get("beam.cmd_min_mark",DEF.cmdMinMark),0,999);
  cfg.cmdMaxMark=clampInt(Config.get("beam.cmd_max_mark",DEF.cmdMaxMark),0,999);
  if(cfg.cmdMaxMark<cfg.cmdMinMark) cfg.cmdMaxMark=cfg.cmdMinMark;
}
reloadCfg();
system.runInterval(reloadCfg,40);

const isUnloaded=e=>!!e&&(e.name==="LocationInUnloadedChunkError"||((e.toString?.()??"").includes("LocationInUnloadedChunkError")));
function hashId(id){let h=0;for(let i=0;i<id.length;i++)h=(h*31+id.charCodeAt(i))|0;return h>>>0;}


function norm(v){
  const m=Math.hypot(v.x,v.y,v.z)||0;
  if(!m||!Number.isFinite(m)) return {x:0,y:0,z:1};
  return {x:v.x/m,y:v.y/m,z:v.z/m};
}
function forwardOf(e){
  let v=null;
  try{v=e.getViewDirection?.();}catch{}
  if(v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)){
    const m=Math.hypot(v.x,v.y,v.z);
    if(m>1e-3) return {x:v.x/m,y:v.y/m,z:v.z/m};
  }
  try{
    const r=e.getRotation?.();
    if(r&&Number.isFinite(r.x)&&Number.isFinite(r.y)){
      const pitch=r.x*Math.PI/180, yaw=r.y*Math.PI/180;
      const cp=Math.cos(pitch), sp=Math.sin(pitch), cy=Math.cos(yaw), sy=Math.sin(yaw);
      return norm({x:-sy*cp,y:-sp,z:cy*cp});
    }
  }catch{}
  return {x:0,y:0,z:1};
}
function coneHit(rel,dir,maxD,baseR,coneTan){
  const t=rel.x*dir.x+rel.y*dir.y+rel.z*dir.z;
  if(!(t>0&&t<=maxD)) return null;
  const rr=rel.x*rel.x+rel.y*rel.y+rel.z*rel.z;
  const perp2=rr-t*t;
  const r=baseR+t*coneTan;
  if(perp2>r*r) return null;
  return {t,perp2,r};
}

function isSheared(e){
  try{
    const c=e.getComponent?.("minecraft:is_sheared");
    if(!c) return false;
    return c.value===undefined?true:!!c.value;
  }catch{}
  return false;
}

const HEAD_TAGS=["dragon_head","dragon_head_s_l","dragon_head_s_r"];
function isHeadProxyDragon(d){
  if(!d?.isValid?.()||d.typeId!=="minecraft:ender_dragon") return false;
  if(getSkinId(d)===BEAM_DRAGON_SKIN) return true;
  for(const t of HEAD_TAGS) if(hasTag(d,t)) return true;
  if(hasFamily(d,"wither_storm_head")) return true;
  return false;
}
function findMainStormInDim(dimId){
  const ds=cache.dragons||[];
  let best=null;
  for(const d of ds){
    if(!d?.isValid?.()||d.typeId!=="minecraft:ender_dragon") continue;
    if(d.dimension.id!==dimId) continue;
    if(!hasFamily(d,"main_wither_storm")) continue;
    if(isHeadProxyDragon(d)) continue;
    best=d; break;
  }
  return best;
}

function headRandFactor(headId,tick){
  const cur=headPullRand.get(headId);
  if(cur&&tick<cur.until) return cur.f;
  const f=0.65+Math.random()*0.45;
  headPullRand.set(headId,{f,until:tick+120+((hashId(headId+tick)%80)|0)});
  return f;
}

function phRandFactor(pid,hid,tick){
  const k=pid+"|"+hid;
  const cur=playerHeadRand.get(k);
  if(cur&&tick<cur.until) return cur.f;
  const f=0.75+Math.random()*0.75;
  playerHeadRand.set(k,{f,until:tick+30+((hashId(k+tick)%50)|0)});
  return f;
}

function pull(ent,target,strength,vMult=1.2,upCap=null){
  const l=ent.location,dx=target.x-l.x,dy=target.y-l.y,dz=target.z-l.z;
  const mag=Math.hypot(dx,dy,dz)||1;
  try{strength*=beamEntitySlowFactor(ent);}catch{}
  let vy=(dy/mag)*strength*vMult;
  if(upCap!=null&&vy>upCap) vy=upCap;
  const imp={x:(dx/mag)*strength,y:vy,z:(dz/mag)*strength};
  try{ent.clearVelocity();ent.applyImpulse(imp);}catch{}
}

function runVortex(dimension,center,vortexRate,vortexRadius,focusTarget=null){
  for(let i=0;i<vortexRate;i++){
    let bestCand=null,bestY=-999;
    for(let k=0;k<2;k++){
      let tx,tz;
      if(focusTarget&&Math.random()<0.5){
        const ang=Math.random()*Math.PI*2,r=Math.random()*8;
        tx=focusTarget.x+Math.cos(ang)*r; tz=focusTarget.z+Math.sin(ang)*r;
      }else{
        const ang=Math.random()*Math.PI*2,r=(Math.random()*Math.random())*vortexRadius;
        tx=center.x+Math.cos(ang)*r; tz=center.z+Math.sin(ang)*r;
      }
      const rayStart={x:tx,y:center.y+20,z:tz},rayDir={x:0,y:-1,z:0};
      try{
        const hit=dimension.getBlockFromRay(rayStart,rayDir,{maxDistance:60,includeLiquidBlocks:false,includePassableBlocks:false});
        if(hit&&hit.block&&!IGNORED.has(hit.block.typeId)){
          if(hit.block.location.y>bestY){bestY=hit.block.location.y;bestCand=hit.block;}
        }
      }catch{}
    }
    if(bestCand){
      const blk=bestCand,typeId=blk.typeId,bLoc=blk.location;
      try{
        blk.setType("minecraft:air");
        if(Math.random()<0.15) createDisplayEntity(dimension,{x:bLoc.x+0.5,y:bLoc.y+0.5,z:bLoc.z+0.5},typeId);
      }catch{}
    }
  }
}

system.runInterval(()=>{
  const players=cache.players||world.getPlayers();
  const playersByDim=new Map();
  for(const p of players){
    if(!p?.isValid?.()) continue;
    const id=p.dimension.id;
    let a=playersByDim.get(id); if(!a) playersByDim.set(id,a=[]);
    a.push(p);
  }

  const stormHeads=[
    ...(cache.stormHeads??[]),
    ...(cache.commandedWithers??[]),
    ...((cache.dragons??[]).filter(isBeamDragon))
  ];
  if(!stormHeads.length) return;

  const tick=system.currentTick;
  if(tick%200===0){
    if(targetedBlocks.size>512) targetedBlocks.clear();
    if(triggeredBeams.size>512) triggeredBeams.clear();
    if(playerHeadRand.size>4096) playerHeadRand.clear();
  }

  const headsForVortex=stormHeads.filter(h=>h?.isValid?.()&&(h.typeId==="decayed:storm_head"||isBeamDragon(h)));
  if(headsForVortex.length){
    const headsByDim=new Map();
    for(const h of headsForVortex){
      const dimId=h.dimension.id;
      let a=headsByDim.get(dimId); if(!a) headsByDim.set(dimId,a=[]);
      a.push(h);
    }
    for(const [dimId,heads] of headsByDim){
      const allBlind=heads.every(isSheared);
      const dimension=heads[0].dimension;

      let isRageLite=false;
      const mainStorm=findMainStormInDim(dimId);
      if(mainStorm){
        try{isRageLite=mainStorm.getDynamicProperty("rage_lite_active")===true;}catch{}
      }

      const prev=wasAllBlindByDim.get(dimId)===true;
      if(allBlind||isRageLite){
        if(allBlind&&!prev){
          wasAllBlindByDim.set(dimId,true);
          for(const p of world.getPlayers()){
            try{if(p.dimension.id===dimId)p.playSound("mob.wither_storm.evolve_important");}catch{}
          }
        }else if(!allBlind){
          wasAllBlindByDim.set(dimId,false);
        }

        let center=mainStorm?mainStorm.location:null;
        if(!center){
          let sx=0,sy=0,sz=0;
          for(const h of heads){const l=h.location;sx+=l.x;sy+=l.y;sz+=l.z;}
          center={x:sx/heads.length,y:sy/heads.length,z:sz/heads.length};
        }

        const vRate=allBlind?8:4,vRad=allBlind?40:30;
        let focusTarget=null,pCount=0,accX=0,accZ=0;
        const pd=playersByDim.get(dimId)||[];
        for(const p of pd){
          const pl=p.location,dx=pl.x-center.x,dz=pl.z-center.z;
          if(dx*dx+dz*dz<vRad*vRad){accX+=pl.x;accZ+=pl.z;pCount++;}
        }
        if(pCount>0) focusTarget={x:accX/pCount,y:center.y,z:accZ/pCount};

        runVortex(dimension,center,vRate,vRad,focusTarget);
      }else{
        wasAllBlindByDim.set(dimId,false);
      }
    }
  }

  const playerCands=new Map(); // pid -> [{hid,loc,score,str}]
  const PLAYER_MULT=0.32;
  const PLAYER_PULL_MUL=3;
  const PLAYER_VMULT=0.55;
  const PLAYER_UPCAP=0.6;

  for(const head of stormHeads){
    if(!head?.isValid?.()) continue;
    const id=head.id;

    const ti=cfg.tickInterval;
    if(ti>1&&((tick+(hashId(id)%ti))%ti)!==0) continue;

    try{
      const isCmd=head.typeId==="decayed:commanded_wither";
      const isBD=isBeamDragon(head);

      if(isCmd){
        let mark=0;
        try{mark=head.getComponent("minecraft:mark_variant")?.value??0;}catch{}
        if(mark<cfg.cmdMinMark||mark>cfg.cmdMaxMark){
          targetedBlocks.delete(id); triggeredBeams.delete(id);
          continue;
        }
      }

      if(isSheared(head)||((isCmd||isBD)&&head.hasTag?.("disabled_beam"))){
        targetedBlocks.delete(id); triggeredBeams.delete(id);
        continue;
      }

      let maxD=cfg.maxDistance,cone=cfg.coneDeg,baseR=cfg.baseRadius,siegeR=cfg.siegeRadius,sndSq=cfg.soundRadiusSq;
      let cosTh=cfg.cosThreshold;
      if(isBD){
        maxD=Math.min(256,Math.floor(cfg.maxDistance*DRAGON_BEAM.distMul));
        cone=Math.min(89,cfg.coneDeg+DRAGON_BEAM.coneAdd);
        baseR=Math.min(12,cfg.baseRadius+DRAGON_BEAM.radAdd);
        siegeR=Math.min(12,cfg.siegeRadius+DRAGON_BEAM.siegeAdd);
        const sr=cfg.soundRadius*DRAGON_BEAM.soundMul; sndSq=sr*sr;
        cosTh=Math.cos((cone*Math.PI)/180);
      }
      
      let pullBaseR=Math.min(4,Math.max(0.75,cfg.baseRadius+(isBD?2:0)));
      let pullConeTan=Math.tan((cone*Math.PI)/180);

      const sLoc=head.location,view=forwardOf(head),dim=head.dimension;
      const ai=head.getDynamicProperty("q_last_action")??0;
      const fr=head.getDynamicProperty("storm_frustration")??0;

      let pullStrength=0.4;
      if(ai===0) pullStrength=cfg.pullAggressive;
      else if(ai===1) pullStrength=cfg.pullDefensive;
      else if(ai===2) pullStrength=cfg.pullSiege;
      pullStrength+=fr*0.05;

      const pd=playersByDim.get(dim.id)||[];
      const maxD2=maxD*maxD;
      const hF=headRandFactor(id,tick);
      for(const p of pd){
        if(!p?.isValid?.()) continue;
        try{
          const gm=p.getGameMode?.();
          if(gm===GameMode.creative||gm===GameMode.spectator) continue;
        }catch{}
        const pl=p.location;
        const rel={x:pl.x-sLoc.x,y:pl.y-sLoc.y,z:pl.z-sLoc.z};
        const rr=rel.x*rel.x+rel.y*rel.y+rel.z*rel.z;
        if(rr>maxD2||rr<=0.0001) continue;
        const mag=Math.sqrt(rr);
        const hitC=coneHit(rel,view,maxD,pullBaseR*1.25,pullConeTan);
        if(!hitC) continue;
        const dot=hitC.t/mag;
        if(!Number.isFinite(dot)||dot<=cosTh) continue;

        const score=dot*(1/(0.35+mag*0.06));
        const phF=phRandFactor(p.id,id,tick);
        const str=pullStrength*PLAYER_MULT*hF*phF*(0.85+Math.random()*0.25);

        let arr=playerCands.get(p.id);
        if(!arr){arr=[]; playerCands.set(p.id,arr);}
        if(arr.length<5) arr.push({hid:id,loc:sLoc,score,str});
        else{
          let wi=0,w=arr[0].score;
          for(let i=1;i<arr.length;i++) if(arr[i].score<w){w=arr[i].score;wi=i;}
          if(score>w) arr[wi]={hid:id,loc:sLoc,score,str};
        }
      }

      let nearby=[];
      try{nearby=dim.getEntities({location:sLoc,maxDistance:maxD});}catch{nearby=[];}
      for(const e of nearby){
        if(!e?.isValid?.()) continue;
        try{if(e.hasComponent("projectile")) continue;}catch{}
        const tid=e.typeId;
        if(tid==="minecraft:player") continue;
        if(tid==="minecraft:ender_dragon"||tid==="decayed:storm_head"||tid==="decayed:commanded_wither"||tid==="minecraft:display") continue;
        if(tid==="decayed:cluster"){try{if(!isSheared(e)) continue;}catch{continue;}}
        const el=e.location;
        const rel={x:el.x-sLoc.x,y:el.y-sLoc.y,z:el.z-sLoc.z};
        const mag=Math.hypot(rel.x,rel.y,rel.z);
        if(!mag) continue;
        const hitC=coneHit(rel,view,maxD,pullBaseR,pullConeTan);
        if(!hitC) continue;
        const dot=hitC.t/mag;
        if(!Number.isFinite(dot)||dot<=cosTh) continue;
        pull(e,sLoc,pullStrength,1.0,null);
      }

      let hit=null;
      try{hit=dim.getBlockFromRay(sLoc,view,{maxDistance:maxD});}
      catch(e){if(isUnloaded(e)){targetedBlocks.delete(id);continue;}}

      const block=hit?.block;

      if(hit&&!triggeredBeams.has(id)){
        triggeredBeams.add(id);
        for(const p of pd){
          const pl=p.location,ddx=pl.x-sLoc.x,ddy=pl.y-sLoc.y,ddz=pl.z-sLoc.z;
          if(ddx*ddx+ddy*ddy+ddz*ddz<sndSq){
            try{p.playSound("mob.wither_storm.tractor_beam.activate",{location:sLoc,volume:1,pitch:1});}catch{}
          }
        }
        system.runTimeout(()=>triggeredBeams.delete(id),80);
      }

      let blockPos=null;
      if(block&&!IGNORED.has(block.typeId)){
        try{const l=block.location;blockPos={x:l.x,y:l.y,z:l.z};}
        catch(e){if(isUnloaded(e)){targetedBlocks.delete(id);continue;}}
      }
      if(!blockPos){targetedBlocks.delete(id);continue;}

      const track=targetedBlocks.get(id);
      let newDuration=1,newOffsetIndex=0;
      let destroyRadius=(ai===StormAI.ACTION_SIEGE)?siegeR:Math.max(3,baseR);
      if(ai===StormAI.ACTION_SIEGE||ai===StormAI.ACTION_AGGRESSIVE) newDuration=cfg.shortTicks+1;

      if(track){
        const dx=track.pos.x-blockPos.x,dy=track.pos.y-blockPos.y,dz=track.pos.z-blockPos.z;
        const dd=dx*dx+dy*dy+dz*dz;
        if(dd<=100||ai===StormAI.ACTION_SIEGE){
          newDuration=Math.min(track.duration+1,cfg.longTicks+5);
          newOffsetIndex=track.offsetIndex;
        }
      }

      targetedBlocks.set(id,{pos:blockPos,duration:newDuration,offsetIndex:newOffsetIndex});
      const cur=targetedBlocks.get(id);
      const duration=cur.duration;

      let rateVal=0;
      if(ai===StormAI.ACTION_AGGRESSIVE) rateVal=isBD?Math.min(16,Math.floor(60*DRAGON_BEAM.rateMul)):60;
      else if(ai===StormAI.ACTION_DEFENSIVE) rateVal=isBD?Math.min(16,Math.floor(10*DRAGON_BEAM.rateMul)):10;
      else if(ai===StormAI.ACTION_SIEGE) rateVal=isBD?Math.min(16,Math.floor(120*DRAGON_BEAM.rateMul)):120;
      rateVal+=fr*10;

      if(duration>=cfg.shortTicks){
        let leader=null,leaderRel=null,processed=0;
        const actualR=(ai===StormAI.ACTION_SIEGE)?(destroyRadius+2):(destroyRadius+1);
        const actualR2=actualR*actualR;
        let idx=cur.offsetIndex;

        while(idx<SPHERE_OFFSETS.length&&processed<rateVal){
          const off=SPHERE_OFFSETS[idx++];
          if(off.d2>actualR2) continue;
          const tp={x:blockPos.x+off.x,y:blockPos.y+off.y,z:blockPos.z+off.z};
          try{
            const blk=dim.getBlock(tp);
            if(!blk||IGNORED.has(blk.typeId)) continue;
            const typeId=blk.typeId;
            blk.setType("minecraft:air");

            if(processed<cfg.maxClusterEntities){
              const ent=createDisplayEntity(dim,{x:tp.x+0.5,y:tp.y+0.5,z:tp.z+0.5},typeId);
              if(!leader){leader=ent;leaderRel={x:off.x,y:off.y,z:off.z};}
              else if(ent?.id){
                ent.addTag("cluster_child");
                clusterHierarchy.set(ent.id,{leader,offset:{x:off.x-leaderRel.x,y:off.y-leaderRel.y,z:off.z-leaderRel.z}});
              }
            }
            processed++;
          }catch(e){if(!isUnloaded(e)){}}
        }
        cur.offsetIndex=idx;
      }else if(duration===cfg.shortTicks){
        try{
          const blk=dim.getBlock(blockPos);
          if(blk&&!IGNORED.has(blk.typeId)){
            const typeId=blk.typeId;
            blk.setType("minecraft:air");
            createDisplayEntity(dim,{x:blockPos.x+0.5,y:blockPos.y+0.5,z:blockPos.z+0.5},typeId);
          }
        }catch(e){if(isUnloaded(e)) targetedBlocks.delete(id);}
      }
    }catch(e){
      if(isUnloaded(e)){targetedBlocks.delete(id);triggeredBeams.delete(id);}
    }
  }

  const currentlyPulled=new Set(playerCands.keys());
  const wasBeingPulled=new Set(playerBeamState.keys());

  for(const [pid,arr] of playerCands){
    const p=players.find(x=>x?.isValid?.()&&x.id===pid);
    if(!p) continue;
    arr.sort((a,b)=>b.score-a.score);
    const top=arr.slice(0,Math.min(3,arr.length));
    let chosen=null;
    let sum=0;
    for(const c of top){
      const w=Math.max(0.001,c.score);
      const phF=phRandFactor(pid,c.hid,tick);
      sum+=w*w*phF;
    }
    let r=Math.random()*sum;
    for(const c of top){
      const w=Math.max(0.001,c.score);
      const phF=phRandFactor(pid,c.hid,tick);
      r-=w*w*phF;
      if(r<=0){chosen=c;break;}
    }
    if(!chosen) chosen=top[0];

    overlayUntil.set(pid, tick + 20); // keep overlay alive 1s-ish (20 ticks)
    if(!wasBeingPulled.has(pid)){
      playerBeamState.set(pid,true);
      setBeamOverlay(p,true);
    }

    pull(p,chosen.loc,chosen.str*PLAYER_PULL_MUL,PLAYER_VMULT,PLAYER_UPCAP);
  }

  for(const pid of wasBeingPulled){
    if(currentlyPulled.has(pid)) continue;
    const until = overlayUntil.get(pid) ?? 0;
    if(tick < until) continue; // hysteresis: don't toggle off yet

    playerBeamState.delete(pid);
    overlayUntil.delete(pid);

    const p = players.find(x=>x?.isValid?.()&&x.id===pid);
    if(p) setBeamOverlay(p,false);
  }
},1);

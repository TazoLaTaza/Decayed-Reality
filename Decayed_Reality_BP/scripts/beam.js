import { world, system, GameMode } from "@minecraft/server";
import { cache } from "./systems/cache.js";
import { Config } from "./customComponents/config.js";
import { createDisplayEntity } from "./clusters/displayEntity.js";
import { clusterHierarchy } from "./systems/clusterData.js";
import { StormAI } from "./systems/stormAI.js";

const DEF={shortTicks:90,longTicks:120,maxDistance:80,tickInterval:2,baseRadius:1,soundRadius:40,pullAggressive:0.7,pullDefensive:-0.8,pullSiege:0.4,siegeRadius:2,cmdMinMark:21,cmdMaxMark:999};
const IGNORED=new Set(["minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"]);

const BEAM_DRAGON_SKIN=10;
const DRAGON_BEAM={distMul:1.4,radAdd:8,pullMul:1.15};

const OVERLAY_ON="ws_beam_on",OVERLAY_OFF="ws_beam_off";
const overlayUntil=new Map(); // pid->tick
const playerBeamState=new Map(); // pid->true
const runAsPlayer=(p,cmd)=>{
  cmd=cmd.startsWith("/")?cmd.slice(1):cmd;
  try{if(p.runCommandAsync) return p.runCommandAsync(cmd);}catch{}
  try{
    const n=(p.nameTag??p.name??"").replace(/"/g,'\\"');
    return p.dimension.runCommandAsync(`execute as @a[name="${n}"] at @s run ${cmd}`);
  }catch{}
};
const setBeamOverlay=(p,on)=>{
  runAsPlayer(p,`titleraw @s subtitle {"rawtext":[{"text":"${on?OVERLAY_ON:OVERLAY_OFF}"}]}`);
  if(!on) system.runTimeout(()=>runAsPlayer(p,`titleraw @s subtitle {"rawtext":[{"text":""}]}`),12);
};

const BEAM_PULL_SLOW_TAGS=["no_suck_slow"];
const BEAM_PULL_SLOW_TYPES=["decayed:primed_formidibomb"];
const BEAM_PULL_SLOW_FACTOR=0.08;

const clamp=(n,a,b)=>n<a?a:n>b?b:n,clampInt=(n,a,b)=>Math.floor(clamp(n,a,b));
const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const hasFamily=(e,f)=>{try{return e.getComponent("minecraft:type_family")?.hasTypeFamily(f)}catch{return false}};
const hasTag=(e,t)=>{try{return !!e?.hasTag?.(t)}catch{return false}};
const isUnloaded=e=>!!e&&(e.name==="LocationInUnloadedChunkError"||((e.toString?.()??"").includes("LocationInUnloadedChunkError")));
const isSheared=e=>{try{const c=e.getComponent?.("minecraft:is_sheared");return !!c&&(c.value===undefined?true:!!c.value)}catch{return false}};
function hashId(id){let h=0;for(let i=0;i<id.length;i++)h=(h*31+id.charCodeAt(i))|0;return h>>>0;}
function norm(v){const m=Math.hypot(v.x,v.y,v.z)||0;return (!m||!Number.isFinite(m))?{x:0,y:0,z:1}:{x:v.x/m,y:v.y/m,z:v.z/m};}

function beamEntitySlowFactor(ent){
  if(!ent) return 1;
  try{
    for(const t of BEAM_PULL_SLOW_TAGS) if(t&&ent.hasTag?.(t)) return BEAM_PULL_SLOW_FACTOR;
    for(const ty of BEAM_PULL_SLOW_TYPES) if(ty&&ent.typeId===ty) return BEAM_PULL_SLOW_FACTOR;
  }catch{}
  return 1;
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

const MAX_PRECOMP_RADIUS=12,SPHERE_OFFSETS=[];
for(let x=-MAX_PRECOMP_RADIUS;x<=MAX_PRECOMP_RADIUS;x++)
for(let y=-MAX_PRECOMP_RADIUS;y<=MAX_PRECOMP_RADIUS;y++)
for(let z=-MAX_PRECOMP_RADIUS;z<=MAX_PRECOMP_RADIUS;z++){
  const d2=x*x+y*y+z*z;
  if(d2<=MAX_PRECOMP_RADIUS*MAX_PRECOMP_RADIUS) SPHERE_OFFSETS.push({x,y,z,d2});
}
SPHERE_OFFSETS.sort((a,b)=>a.d2-b.d2);

const targetedBlocks=new Map(); // hid -> {pos,duration,offsetIndex}
const triggeredBeams=new Set();

const headPullRand=new Map(); // hid -> {f,until}
const playerHeadRand=new Map(); // pid|hid -> {f,until}

function headRandFactor(hid,tick){
  const cur=headPullRand.get(hid);
  if(cur&&tick<cur.until) return cur.f;
  const f=0.65+Math.random()*0.45;
  headPullRand.set(hid,{f,until:tick+120+((hashId(hid+tick)%80)|0)});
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

const DEBUG_LINE_PARTICLE="minecraft:basic_flame_particle";
const DEBUG_RING_PARTICLE="minecraft:basic_flame_particle";
function debugBeam(dim,from,view,dist,endR){
  const step=3;
  for(let d=0;d<=dist;d+=step){
    try{dim.spawnParticle(DEBUG_LINE_PARTICLE,{x:from.x+view.x*d,y:from.y+view.y*d,z:from.z+view.z*d});}catch{}
  }
  const end={x:from.x+view.x*dist,y:from.y+view.y*dist,z:from.z+view.z*dist};
  const n=14;
  for(let i=0;i<n;i++){
    const a=i/n*Math.PI*2;
    try{dim.spawnParticle(DEBUG_RING_PARTICLE,{x:end.x+Math.cos(a)*endR,y:end.y,z:end.z+Math.sin(a)*endR});}catch{}
  }
}

const DBG_LINE="minecraft:basic_flame_particle",DBG_RING="minecraft:basic_flame_particle";
function dbgRay(dim,from,dir,dist,r){
  const step=3;
  for(let d=0;d<=dist;d+=step)try{dim.spawnParticle(DBG_LINE,{x:from.x+dir.x*d,y:from.y+dir.y*d,z:from.z+dir.z*d});}catch{}
  const ex=from.x+dir.x*dist,ey=from.y+dir.y*dist,ez=from.z+dir.z*dist,n=12;
  for(let i=0;i<n;i++){const a=i/n*Math.PI*2;try{dim.spawnParticle(DBG_RING,{x:ex+Math.cos(a)*r,y:ey,z:ez+Math.sin(a)*r});}catch{}}
}

const cfg={shortTicks:DEF.shortTicks,longTicks:DEF.longTicks,maxDistance:DEF.maxDistance,tickInterval:DEF.tickInterval,baseRadius:DEF.baseRadius,soundRadius:DEF.soundRadius,soundRadiusSq:DEF.soundRadius*DEF.soundRadius,pullAggressive:DEF.pullAggressive,pullDefensive:DEF.pullDefensive,pullSiege:DEF.pullSiege,siegeRadius:DEF.siegeRadius,cmdMinMark:DEF.cmdMinMark,cmdMaxMark:DEF.cmdMaxMark,debug:0,raycastYOffset:-2,maxClusterEntities:1};
function reloadCfg(){
  cfg.maxDistance=clampInt(Config.get("beam.max_distance",DEF.maxDistance),10,140);
  cfg.tickInterval=clampInt(Config.get("beam.tick_interval",DEF.tickInterval),1,10);
  cfg.shortTicks=clampInt(Config.get("beam.short_ticks",DEF.shortTicks),1,40);
  cfg.longTicks=clampInt(Config.get("beam.long_ticks",DEF.longTicks),2,80);
  if(cfg.longTicks<=cfg.shortTicks) cfg.longTicks=cfg.shortTicks+1;
  cfg.baseRadius=clampInt(Config.get("beam.base_radius",DEF.baseRadius),0,10);
  cfg.soundRadius=clampInt(Config.get("beam.sound_radius",DEF.soundRadius),1,200);
  cfg.soundRadiusSq=cfg.soundRadius*cfg.soundRadius;
  cfg.pullAggressive=clamp(Config.get("beam.pull_aggressive",DEF.pullAggressive),0.05,3.0);
  cfg.pullDefensive=clamp(Config.get("beam.pull_defensive",DEF.pullDefensive),-3.0,-0.05);
  cfg.pullSiege=clamp(Config.get("beam.pull_siege",DEF.pullSiege),0.05,3.0);
  cfg.siegeRadius=clampInt(Config.get("beam.siege_radius",DEF.siegeRadius),1,12);
  cfg.maxClusterEntities=clampInt(Config.get("beam.max_cluster_entities",1),1,120);
  cfg.cmdMinMark=clampInt(Config.get("beam.cmd_min_mark",DEF.cmdMinMark),0,999);
  cfg.cmdMaxMark=clampInt(Config.get("beam.cmd_max_mark",DEF.cmdMaxMark),0,999);
  cfg.debug=clampInt(Config.get("beam.debug",0),0,1);
  cfg.raycastYOffset=clampInt(Config.get("beam.raycast_y_offset",0),-10,10);
  if(cfg.cmdMaxMark<cfg.cmdMinMark) cfg.cmdMaxMark=cfg.cmdMinMark;
}
reloadCfg();
system.runInterval(reloadCfg,40);

function isBeamDragonHead(e){
  if(!e?.isValid?.()||e.typeId!=="minecraft:ender_dragon") return false;
  if(getSkinId(e)!==BEAM_DRAGON_SKIN) return false;
  return hasTag(e,"dragon_head")||hasFamily(e,"wither_storm_head");
}

function runVortex(dimension,center,vortexRate,vortexRadius,focusTarget=null){
  for(let i=0;i<vortexRate;i++){
    let best=null,bestY=-999;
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
        if(hit?.block&&!IGNORED.has(hit.block.typeId)){
          const by=hit.block.location.y;
          if(by>bestY){bestY=by;best=hit.block;}
        }
      }catch{}
    }
    if(best){
      const bLoc=best.location,typeId=best.typeId;
      try{
        best.setType("minecraft:air");
        if(Math.random()<0.15) createDisplayEntity(dimension,{x:bLoc.x+0.5,y:bLoc.y+0.5,z:bLoc.z+0.5},typeId);
      }catch{}
    }
  }
}

system.runInterval(()=>{
  const players=(cache.players||world.getPlayers()).filter(p=>p?.isValid?.());
  const byDim=new Map();
  for(const p of players){
    const id=p.dimension.id;
    let a=byDim.get(id); if(!a){a=[];byDim.set(id,a);}
    a.push(p);
  }

  const heads=[...(cache.stormHeads??[]),...(cache.commandedWithers??[])];
  const dragons=cache.dragons||[];
  for(const d of dragons) if(isBeamDragonHead(d)) heads.push(d);
  if(!heads.length) return;

  const tick=system.currentTick;
  if(tick%200===0){
    if(targetedBlocks.size>512) targetedBlocks.clear();
    if(triggeredBeams.size>512) triggeredBeams.clear();
    if(headPullRand.size>1024) headPullRand.clear();
    if(playerHeadRand.size>2048) playerHeadRand.clear();
  }

  const playerCands=new Map(); // pid -> [{hid,loc,score,str,endR,dimId}]
  const PLAYER_MULT=0.32,PLAYER_PULL_MUL=3,PLAYER_VMULT=0.55,PLAYER_UPCAP=0.6;

  // global vortex (kept close to your previous behavior)
  const mainHeads=heads.filter(h=>h?.isValid?.()&&h.typeId==="decayed:storm_head");
  if(mainHeads.length){
    const headsByDim=new Map();
    for(const h of mainHeads){
      const dimId=h.dimension.id;
      let a=headsByDim.get(dimId); if(!a){a=[];headsByDim.set(dimId,a);}
      a.push(h);
    }
    for(const [dimId,arr] of headsByDim){
      const allBlind=arr.every(h=>isSheared(h));
      let mainStorm=null,isRageLite=false;
      if(dragons) mainStorm=dragons.find(d=>d?.isValid?.()&&d.dimension.id===dimId&&hasFamily(d,"main_wither_storm"));
      if(mainStorm){try{isRageLite=mainStorm.getDynamicProperty("rage_lite_active")===true}catch{}}
      if(allBlind||isRageLite){
        const dimension=arr[0].dimension;
        const center=arr[0].location;
        runVortex(dimension,center,6,18,null);
      }
    }
  }

  for(const head of heads){
    if(!head?.isValid?.()) continue;
    const id=head.id;
    const ti=cfg.tickInterval;
    if(ti>1&&((tick+(hashId(id)%ti))%ti)!==0) continue;

    try{
      const isCmd=head.typeId==="decayed:commanded_wither";
      const isBD=isBeamDragonHead(head);

      if(isCmd){
        let mark=0; try{mark=head.getComponent("minecraft:mark_variant")?.value??0}catch{}
        if(mark<cfg.cmdMinMark||mark>cfg.cmdMaxMark){targetedBlocks.delete(id);triggeredBeams.delete(id);continue;}
      }

      if(isSheared(head)||(isCmd&&hasTag(head,"disabled_beam"))){targetedBlocks.delete(id);triggeredBeams.delete(id);continue;}

      const sLoc=head.location,dim=head.dimension;
      let view=norm(head.getViewDirection());
      if(!Number.isFinite(view.x)||!Number.isFinite(view.y)||!Number.isFinite(view.z)) view={x:0,y:0,z:1};

      const ai=head.getDynamicProperty("q_last_action")??0;
      const fr=head.getDynamicProperty("storm_frustration")??0;

      let pullStrength=0.4;
      let baseR=Math.max(3,cfg.baseRadius);
      let siegeR=cfg.siegeRadius;
      if(ai===0) pullStrength=cfg.pullAggressive;
      else if(ai===1) pullStrength=cfg.pullDefensive;
      else if(ai===2) pullStrength=cfg.pullSiege;
      pullStrength+=fr*0.05;
      if(isBD) pullStrength*=DRAGON_BEAM.pullMul;

      const maxD=cfg.maxDistance*(isBD?DRAGON_BEAM.distMul:1);
      const maxD2=maxD*maxD;
      const startR=Math.max(0.75,baseR+0.75);
      const endR=Math.max(startR,(ai===StormAI.ACTION_SIEGE?(siegeR+2):(baseR+2))+(isBD?DRAGON_BEAM.radAdd:0));
      const hF=headRandFactor(id,tick);

      let nearby=[];
      try{nearby=dim.getEntities({location:sLoc,maxDistance:maxD});}catch{nearby=[];}

      for(const e of nearby){
        if(!e?.isValid?.()) continue;
        const tid=e.typeId;
        if(tid==="minecraft:ender_dragon"||tid==="decayed:storm_head"||tid==="decayed:commanded_wither"||tid==="minecraft:display") continue;
        if(tid==="decayed:cluster"){try{if(!isSheared(e)) continue;}catch{continue;}}
        try{if(e.hasComponent("projectile")) continue;}catch{}

        const el=e.location;
        const dx=el.x-sLoc.x,dy=el.y-sLoc.y,dz=el.z-sLoc.z;
        const dd=dx*dx+dy*dy+dz*dz;
        if(dd>maxD2||dd<=0.0001) continue;

        const t=(dx*view.x+dy*view.y+dz*view.z);
        if(t<=0||t>maxD) continue;
        const perp2=dd-(t*t);
        const r=startR+(endR-startR)*(t/maxD);
        if(perp2>r*r) continue;

        if(tid==="minecraft:player"){
          let gm=null;
          try{gm=e.getGameMode?.()}catch{}
          if(gm===GameMode.creative||gm===GameMode.spectator) continue;

          let arr=playerCands.get(e.id);
          if(!arr){arr=[];playerCands.set(e.id,arr);}

          const score=(1/(0.35+t*0.06))*(1/(1+perp2*0.35));
          const phF=phRandFactor(e.id,id,tick);
          const str=pullStrength*PLAYER_MULT*hF*phF*(0.85+Math.random()*0.25);
          if(arr.length<6) arr.push({hid:id,loc:sLoc,score,str,endR,dimId:dim.id});
          else{
            let wi=0,w=arr[0].score;
            for(let i=1;i<arr.length;i++) if(arr[i].score<w){w=arr[i].score;wi=i;}
            if(score>w) arr[wi]={hid:id,loc:sLoc,score,str,endR,dimId:dim.id};
          }
          continue;
        }

        pull(e,sLoc,pullStrength,1.0,null);
      }

      // raycast + debug particles (more precise and optional debug draw)
      const sLocRay={x:sLoc.x,y:sLoc.y+cfg.raycastYOffset,z:sLoc.z};
      let hit=null;
      try{hit=dim.getBlockFromRay(sLocRay,view,{maxDistance:cfg.maxDistance,includeLiquidBlocks:false,includePassableBlocks:false});}
      catch(e){if(isUnloaded(e)){targetedBlocks.delete(id);continue;}}
      if((cfg.debug||head.hasTag?.("beam_debug"))){
        let dist=cfg.maxDistance;
        try{
          const b=hit?.block;
          if(b){const l=b.location;dist=Math.min(cfg.maxDistance,Math.hypot((l.x+0.5)-sLocRay.x,(l.y+0.5)-sLocRay.y,(l.z+0.5)-sLocRay.z));}
        }catch{}
        dbgRay(dim,sLocRay,view,dist,Math.max(1.5,endR));
      }

      const pd=byDim.get(dim.id)||[];
      if(hit&&!triggeredBeams.has(id)){
        triggeredBeams.add(id);
        for(const p of pd){
          const pl=p.location,ddx=pl.x-sLoc.x,ddy=pl.y-sLoc.y,ddz=pl.z-sLoc.z;
          if(ddx*ddx+ddy*ddy+ddz*ddz<cfg.soundRadiusSq){
            try{p.playSound("mob.wither_storm.tractor_beam.activate",{location:sLoc,volume:1,pitch:1});}catch{}
          }
        }
        system.runTimeout(()=>triggeredBeams.delete(id),80);
      }

      const block=hit?.block;
      let blockPos=null;
      if(block&&!IGNORED.has(block.typeId)){
        try{const l=block.location;blockPos={x:l.x,y:l.y,z:l.z};}
        catch(e){if(isUnloaded(e)){targetedBlocks.delete(id);continue;}}
      }
      if(!blockPos){targetedBlocks.delete(id);continue;}

      const track=targetedBlocks.get(id);
      let newDuration=1,newOffsetIndex=0;
      let destroyRadius=(ai===StormAI.ACTION_SIEGE)?siegeR:baseR;
      if(ai===StormAI.ACTION_SIEGE||ai===StormAI.ACTION_AGGRESSIVE) newDuration=cfg.shortTicks+1;

      if(track){
        const dx=track.pos.x-blockPos.x,dy=track.pos.y-blockPos.y,dz=track.pos.z-blockPos.z;
        const d2=dx*dx+dy*dy+dz*dz;
        if(d2<=100||ai===StormAI.ACTION_SIEGE){
          newDuration=Math.min(track.duration+1,cfg.longTicks+5);
          newOffsetIndex=track.offsetIndex;
        }
      }

      targetedBlocks.set(id,{pos:blockPos,duration:newDuration,offsetIndex:newOffsetIndex});
      const cur=targetedBlocks.get(id);
      const duration=cur.duration;

      // rates: keep your previous vibe, just bounded
      let rate=10;
      if(ai===StormAI.ACTION_AGGRESSIVE) rate=60;
      else if(ai===StormAI.ACTION_DEFENSIVE) rate=10;
      else if(ai===StormAI.ACTION_SIEGE) rate=120;
      rate+=fr*10;
      if(rate<0) rate=0;
      if(rate>160) rate=160;

      if(duration>=cfg.shortTicks){
        let leader=null,leaderRel=null,processed=0;
        const actualR=(ai===StormAI.ACTION_SIEGE)?(destroyRadius+2):(destroyRadius+1);
        const actualR2=actualR*actualR;
        let idx=cur.offsetIndex;

        while(idx<SPHERE_OFFSETS.length&&processed<rate){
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

  // apply player pulls once per tick (no tug-of-war)
  const currentlyPulled=new Set(playerCands.keys());
  const wasBeingPulled=new Set(playerBeamState.keys());

  for(const [pid,arr] of playerCands){
    const p=players.find(x=>x?.isValid?.()&&x.id===pid);
    if(!p) continue;

    arr.sort((a,b)=>b.score-a.score);
    const top=arr.slice(0,Math.min(3,arr.length));
    let sum=0;
    for(const c of top){
      const w=Math.max(0.001,c.score);
      const phF=phRandFactor(pid,c.hid,tick);
      sum+=w*w*phF;
    }
    let r=Math.random()*sum,chosen=null;
    for(const c of top){
      const w=Math.max(0.001,c.score);
      const phF=phRandFactor(pid,c.hid,tick);
      r-=w*w*phF;
      if(r<=0){chosen=c;break;}
    }
    if(!chosen) chosen=top[0];

    overlayUntil.set(pid,tick+20);
    if(!wasBeingPulled.has(pid)){playerBeamState.set(pid,true);setBeamOverlay(p,true);}
    pull(p,chosen.loc,chosen.str*PLAYER_PULL_MUL,PLAYER_VMULT,PLAYER_UPCAP);
  }

  for(const pid of wasBeingPulled){
    if(currentlyPulled.has(pid)) continue;
    const until=overlayUntil.get(pid)??0;
    if(tick<until) continue;
    playerBeamState.delete(pid);overlayUntil.delete(pid);
    const p=players.find(x=>x?.isValid?.()&&x.id===pid);
    if(p) setBeamOverlay(p,false);
  }
},1);

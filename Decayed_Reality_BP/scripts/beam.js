import { world, system, GameMode } from "@minecraft/server";
import { cache } from "./systems/cache.js";
import { Config } from "./customComponents/config.js";
import { createDisplayEntity } from "./clusters/displayEntity.js";
import { clusterHierarchy } from "./systems/clusterData.js";
import { StormAI } from "./systems/stormAI.js";

// ---------------- defaults (code truth) ----------------
const DEF = {
  shortTicks: 90, longTicks: 120, maxDistance: 130, tickInterval: 2, coneDeg: 15,
  baseRadius: 0.3, soundRadius: 40, coneRadiusScale: 0.6,
  pullAggressive: 0.7, pullDefensive: -0.8, pullSiege: 0.4, siegeRadius: 2,
  cmdMinMark: 21, cmdMaxMark: 999
};


const IGNORED = new Set([
  "minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire",
  "minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"
]);

// Soft-slow pull:
const BEAM_PULL_SLOW_TAGS = ["no_suck_slow"];
const BEAM_PULL_SLOW_TYPES = ["decayed:primed_formidibomb"];
const BEAM_PULL_SLOW_FACTOR = 0.08;
function beamEntitySlowFactor(ent) {
  if (!ent) return 1;
  try {
    for (const t of BEAM_PULL_SLOW_TAGS) if (t && ent.hasTag?.(t)) return BEAM_PULL_SLOW_FACTOR;
    for (const ty of BEAM_PULL_SLOW_TYPES) if (ty && ent.typeId === ty) return BEAM_PULL_SLOW_FACTOR;
  } catch {}
  return 1;
}

// precomputed sphere offsets (max radius 8), center-out
const MAX_PRECOMP_RADIUS = 8, SPHERE_OFFSETS = [];
for (let x=-MAX_PRECOMP_RADIUS;x<=MAX_PRECOMP_RADIUS;x++)
for (let y=-MAX_PRECOMP_RADIUS;y<=MAX_PRECOMP_RADIUS;y++)
for (let z=-MAX_PRECOMP_RADIUS;z<=MAX_PRECOMP_RADIUS;z++){
  const d2=x*x+y*y+z*z;
  if(d2<=MAX_PRECOMP_RADIUS*MAX_PRECOMP_RADIUS) SPHERE_OFFSETS.push({x,y,z,d2});
}
SPHERE_OFFSETS.sort((a,b)=>a.d2-b.d2);

// headId -> { pos, duration, offsetIndex }
const targetedBlocks = new Map();
const triggeredBeams = new Set();
const beamActive=new Map(); // headId -> {e,until}
function markBeamActive(h,tick){
  if(!h||!h.isValid?.()) return;
  const id=h.id,until=tick+20;
  const rec=beamActive.get(id);
  if(rec){rec.e=h;rec.until=until;}
  else beamActive.set(id,{e:h,until});
  try{ if(!h.hasTag?.("ws_beam_active")) h.addTag("ws_beam_active"); }catch{}
}
function cleanupBeamActive(tick){
  for(const [id,rec] of beamActive){
    const e=rec.e;
    if(tick<rec.until&&e?.isValid?.()) continue;
    try{ if(e?.isValid?.()) e.removeTag("ws_beam_active"); }catch{}
    beamActive.delete(id);
  }
}


let wasAllBlind = false;

// sticky pull helpers/constants
const PULL_STICK_TICKS=12;
const pulledByHead=new Map(); // hid -> Map(eid -> {e,until,t})
const getPullMap=hid=>{let m=pulledByHead.get(hid);if(!m){m=new Map();pulledByHead.set(hid,m);}return m;};
const cleanupPulled=(tick)=>{
  for(const [hid,m] of pulledByHead){
    for(const [eid,rec] of m){
      if(tick<rec.until&&rec.e?.isValid?.()) continue;
      m.delete(eid);
    }
    if(!m.size) pulledByHead.delete(hid);
  }
};

// ---------------- config cache ----------------
const DEF_EXT = { maxClusterEntities: 2 };

const cfg = {
  shortTicks: DEF.shortTicks, longTicks: DEF.longTicks, maxDistance: DEF.maxDistance, tickInterval: DEF.tickInterval,
  coneDeg: DEF.coneDeg, cosThreshold: Math.cos((DEF.coneDeg*Math.PI)/180),
  baseRadius: DEF.baseRadius, soundRadius: DEF.soundRadius, soundRadiusSq: DEF.soundRadius*DEF.soundRadius,
  coneRadiusScale: DEF.coneRadiusScale,
  pullAggressive: DEF.pullAggressive, pullDefensive: DEF.pullDefensive, pullSiege: DEF.pullSiege, siegeRadius: DEF.siegeRadius,
  cmdMinMark: DEF.cmdMinMark, cmdMaxMark: DEF.cmdMaxMark,
  maxClusterEntities: DEF_EXT.maxClusterEntities
};

const clamp=(n,a,b)=>n<a?a:n>b?b:n, clampInt=(n,a,b)=>Math.floor(clamp(n,a,b));

function reloadCfg(){
  cfg.maxDistance = clampInt(Config.get("beam.max_distance", DEF.maxDistance), 10, 140);
  cfg.tickInterval = clampInt(Config.get("beam.tick_interval", DEF.tickInterval), 1, 10);

  cfg.coneDeg = clampInt(Config.get("beam.cone_deg", DEF.coneDeg), 5, 60);
  cfg.cosThreshold = Math.cos((cfg.coneDeg*Math.PI)/180);

  cfg.shortTicks = clampInt(Config.get("beam.short_ticks", DEF.shortTicks), 1, 40);
  cfg.longTicks  = clampInt(Config.get("beam.long_ticks",  DEF.longTicks),  2, 80);
  if (cfg.longTicks <= cfg.shortTicks) cfg.longTicks = cfg.shortTicks + 1;

  cfg.baseRadius = clampInt(Config.get("beam.base_radius", DEF.baseRadius), 0, 6);

  cfg.coneRadiusScale = clamp(Config.get("beam.cone_radius_scale", DEF.coneRadiusScale), 0.0, 2.0);

  cfg.soundRadius = clampInt(Config.get("beam.sound_radius", DEF.soundRadius), 1, 200);
  cfg.soundRadiusSq = cfg.soundRadius * cfg.soundRadius;

  cfg.pullAggressive = clamp(Config.get("beam.pull_aggressive", DEF.pullAggressive), 0.05, 2.0);
  cfg.pullDefensive  = clamp(Config.get("beam.pull_defensive",  DEF.pullDefensive), -2.0, -0.05);
  cfg.pullSiege      = clamp(Config.get("beam.pull_siege",      DEF.pullSiege), 0.05, 2.0);
  cfg.siegeRadius    = clampInt(Config.get("beam.siege_radius", DEF.siegeRadius), 1, 10);

  cfg.maxClusterEntities = clampInt(Config.get("beam.max_cluster_entities", DEF_EXT.maxClusterEntities), 1, 120);

  // commanded wither phase gate (mark_variant)
  cfg.cmdMinMark = clampInt(Config.get("beam.cmd_min_mark", DEF.cmdMinMark), 0, 999);
  cfg.cmdMaxMark = clampInt(Config.get("beam.cmd_max_mark", DEF.cmdMaxMark), 0, 999);
  if (cfg.cmdMaxMark < cfg.cmdMinMark) cfg.cmdMaxMark = cfg.cmdMinMark;
}
reloadCfg();
system.runInterval(reloadCfg, 40);

const isUnloaded=(e)=>!!e && (e.name==="LocationInUnloadedChunkError" || ((e.toString?.()??"").includes("LocationInUnloadedChunkError")));
function hashId(id){ let h=0; for(let i=0;i<id.length;i++) h=(h*31 + id.charCodeAt(i))|0; return h>>>0; }

const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const dirFromRot=r=>{const yaw=((r?.y??0)*Math.PI)/180,pitch=((r?.x??0)*Math.PI)/180,cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);return {x:-sy*cp,y:-sp,z:cy*cp}};
// math & ray helpers for sticky pulling
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
function rayClosest(origin,dir,pos,minT,maxT,prevT=null){
  const v={x:pos.x-origin.x,y:pos.y-origin.y,z:pos.z-origin.z};
  let t=dot(v,dir);
  if(prevT!=null) t=0.95*t+0.05*prevT; // smooth along-ray progress
  if(t<minT) t=minT; else if(t>maxT) t=maxT;
  return {t,p:{x:origin.x+dir.x*t,y:origin.y+dir.y*t,z:origin.z+dir.z*t}};
}
function pullToRay(ent,origin,dir,maxD,strength,prevT){
  const l=ent.location,c=rayClosest(origin,dir,l,1.2,maxD,prevT);
  let s=strength;try{s*=beamEntitySlowFactor(ent);}catch{}
  const isP=ent.typeId==="minecraft:player";
  const dx=c.p.x-l.x,dy=c.p.y-l.y,dz=c.p.z-l.z;
  const hx=origin.x-l.x,hy=origin.y-l.y,hz=origin.z-l.z;
  const dmag=Math.hypot(dx,dy,dz)||1,hmag=Math.hypot(hx,hy,hz)||1;
  const toRay={x:dx/dmag,y:dy/dmag,z:dz/dmag},toHead={x:hx/hmag,y:hy/hmag,z:hz/hmag};
  const lateral=isP?0.95:1.18,reel=isP?0.18:0.42,headMul=isP?0.26:0.62,lift=isP?1.05:1.55;
  const snap=clamp(0.55+dmag*0.08,0.55,1.05);
  const des={
    x:(toRay.x*lateral + toHead.x*headMul - dir.x*reel)*s*snap,
    y:(toRay.y*lateral + toHead.y*headMul*lift - dir.y*reel)*s*snap,
    z:(toRay.z*lateral + toHead.z*headMul - dir.z*reel)*s*snap
  };
  let v={x:0,y:0,z:0};try{v=ent.getVelocity();}catch{}
  const gain=isP?0.35:0.55;
  let imp={x:(des.x-v.x)*gain,y:(des.y-v.y)*gain,z:(des.z-v.z)*gain};
  const maxI=isP?0.35:0.9,im=Math.hypot(imp.x,imp.y,imp.z)||0;
  if(im>maxI){const k=maxI/im;imp.x*=k;imp.y*=k;imp.z*=k;}
  try{ent.applyImpulse(imp);}catch{}
  return c.t;
}

function pull(ent, target, strength){
  const l=ent.location, dx=target.x-l.x, dy=target.y-l.y, dz=target.z-l.z;
  const mag = Math.hypot(dx,dy,dz) || 1;
  // apply slow factor for matching entities
  try { strength *= beamEntitySlowFactor(ent); } catch {}
  const imp = { x:(dx/mag)*strength, y:(dy/mag)*strength*1.2, z:(dz/mag)*strength };
  try{ ent.clearVelocity(); ent.applyImpulse(imp); }catch(e){}
}

function runVortex(dimension, center, vortexRate, vortexRadius, focusTarget = null) {
  for(let i=0; i<vortexRate; i++) {
    // 1. Target Selection Strategy
    // We will pick 2 candidates and choose the one with higher terrain (smart targeting)
    // If a focusTarget (entity cluster) exists, we bias heavily towards it.

    let bestCand = null;
    let bestY = -999;

    // "Smart" sampling: try 2 spots, pick highest
    for(let k=0; k<2; k++) {
        let tx, tz;
        
        // 50% chance to target entity cluster if it exists
        if (focusTarget && Math.random() < 0.5) {
            const ang = Math.random() * Math.PI * 2;
            const r = Math.random() * 8; // Tighter radius around target
            tx = focusTarget.x + Math.cos(ang) * r;
            tz = focusTarget.z + Math.sin(ang) * r;
        } else {
            // Standard vortex: Bias closer to storm center (squared random)
            const ang = Math.random() * Math.PI * 2;
            const r = (Math.random() * Math.random()) * vortexRadius; 
            tx = center.x + Math.cos(ang) * r;
            tz = center.z + Math.sin(ang) * r;
        }

        const rayStart = { x: tx, y: center.y + 20, z: tz };
        const rayDir = { x: 0, y: -1, z: 0 };

        try {
            const hit = dimension.getBlockFromRay(rayStart, rayDir, { 
                maxDistance: 60, 
                includeLiquidBlocks: false, 
                includePassableBlocks: false 
            });
            
            if (hit && hit.block && !IGNORED.has(hit.block.typeId)) {
                if (hit.block.location.y > bestY) {
                    bestY = hit.block.location.y;
                    bestCand = hit.block;
                }
            }
        } catch {}
    }

    // Execute on best candidate
    if (bestCand) {
         const blk = bestCand;
         const typeId = blk.typeId;
         const bLoc = blk.location;
         
         try {
             blk.setType("minecraft:air");
             
             // Spawn cluster
             if (Math.random() < 0.15) { 
                 createDisplayEntity(dimension, { x: bLoc.x + 0.5, y: bLoc.y + 0.5, z: bLoc.z + 0.5 }, typeId);
             }
         } catch {}
    }
  }
}

// ---------------- main loop ----------------
system.runInterval(() => {
  const players = cache.players || world.getPlayers();
  const stormHeads=[...(cache.stormHeads??[]),...(cache.commandedWithers??[])];
  const ds=cache.dragons??[],dl=ds?.flat?ds.flat():[].concat(...ds);
  for(const d of dl) if(d?.isValid?.()&&d.typeId==="minecraft:ender_dragon"&&getSkinId(d)===10) stormHeads.push(d);
  if(!stormHeads.length) return;

  const tick = system.currentTick;
  cleanupBeamActive(tick);
  cleanupPulled(tick);

  // simple leak guard
  if (tick % 200 === 0) {
    if (targetedBlocks.size > 512) targetedBlocks.clear();
    if (triggeredBeams.size > 512) triggeredBeams.clear();
  }

  // --- GLOBAL VORTEX CHECK ---
  const mainHeads = stormHeads.filter(h => h.typeId === "decayed:storm_head");
  if (mainHeads.length > 0) {
    // We group heads by dimension to support multi-dimension vortices
    const headsByDim = new Map();
    for (const h of mainHeads) {
        if (!h.isValid?.()) continue;
        const dimId = h.dimension.id;
        if (!headsByDim.has(dimId)) headsByDim.set(dimId, []);
        headsByDim.get(dimId).push(h);
    }

    for (const [dimId, heads] of headsByDim) {
        const allBlind = heads.every(h => h.hasComponent("minecraft:is_sheared"));
        const dimension = heads[0].dimension;

        // Check for "Rage Lite" from StormAI
        let isRageLite = false;
        let mainStorm = null;
        
        // Find dragon in THIS dimension
        if (cache.dragons) {
            mainStorm = cache.dragons.find(d => d.isValid?.() && d.dimension.id === dimId);
        }
        
        if (mainStorm) {
            try { isRageLite = mainStorm.getDynamicProperty("rage_lite_active") === true; } catch {}
        }

        if (allBlind || isRageLite) {
          if (allBlind && !wasAllBlind) {
            wasAllBlind = true;
            for (const p of world.getAllPlayers()) {
              try { p.playSound("mob.wither_storm.evolve_important"); } catch {}
            }
          } else if (!allBlind) {
            wasAllBlind = false;
          }

          let center = mainStorm ? mainStorm.location : null;
          if (!center) {
            let sx=0, sy=0, sz=0;
            for(const h of heads) { const l=h.location; sx+=l.x; sy+=l.y; sz+=l.z; }
            center = { x:sx/heads.length, y:sy/heads.length, z:sz/heads.length };
          }

          if (center) {
            const vRate = allBlind ? 8 : 4;
            const vRad  = allBlind ? 40 : 30;
            
            let focusTarget = null;
            let pCount = 0;
            let accX=0, accZ=0;
            
            // Focus on players in THIS dimension
            for(const p of players) {
                if (!p || !p.isValid?.() || p.dimension.id !== dimId) continue;
                const pl = p.location;
                const dx = pl.x - center.x;
                const dz = pl.z - center.z;
                if (dx*dx + dz*dz < vRad*vRad) {
                    accX += pl.x;
                    accZ += pl.z;
                    pCount++;
                }
            }
            
            if (pCount > 0) {
                focusTarget = { x: accX/pCount, y: center.y, z: accZ/pCount };
            }

            runVortex(dimension, center, vRate, vRad, focusTarget);
          }
        } else {
          wasAllBlind = false;
        }
    }
  }

  for (const head of stormHeads) {
    if (!head || !head.isValid?.()) continue;
    const id = head.id;

    // deterministic staggering: keeps load spread, doesn't depend on array order
    const ti = cfg.tickInterval;
    const scheduled = !(ti > 1 && ((tick + (hashId(id) % ti)) % ti) !== 0);

    try {
      const isCmd = head.typeId === "decayed:commanded_wither";

      // keep mark_variant check for commanded wither
      if (isCmd) {
        let mark = 0;
        try { mark = head.getComponent("minecraft:mark_variant")?.value ?? 0; } catch {}
        if (mark < cfg.cmdMinMark || mark > cfg.cmdMaxMark) {
          targetedBlocks.delete(id); triggeredBeams.delete(id);
          continue;
        }
      }

      // disabled states
      if (head.hasComponent("minecraft:is_sheared") || (isCmd && head.hasTag("disabled_beam"))) {
        targetedBlocks.delete(id); triggeredBeams.delete(id);
        continue;
      }

      let sLoc=head.location;
      const isSkin10Dragon=head.typeId==="minecraft:ender_dragon"&&getSkinId(head)===10;
      if(head.typeId==="decayed:storm_head"||isSkin10Dragon) sLoc={x:sLoc.x,y:sLoc.y-3,z:sLoc.z};
      let view=null;
      try{view=head.getViewDirection();}catch{}
      if(isSkin10Dragon){try{const vr=dirFromRot(head.getRotation?.());if(Number.isFinite(vr.x)&&Number.isFinite(vr.y)&&Number.isFinite(vr.z)) view=vr;}catch{}}
      if(!view||!Number.isFinite(view.x)||!Number.isFinite(view.y)||!Number.isFinite(view.z)) view={x:0,y:0,z:1};
      const dim = head.dimension;

      // AI
      const ai = head.getDynamicProperty("q_last_action") ?? 0;
      const fr = head.getDynamicProperty("storm_frustration") ?? 0;

      let pullStrength = 0.4;
      let destroyRadius = Math.max(3, cfg.baseRadius);
      if (ai === 0) pullStrength = cfg.pullAggressive;
      else if (ai === 1) pullStrength = cfg.pullDefensive;
      else if (ai === 2) { pullStrength = cfg.pullSiege; destroyRadius = cfg.siegeRadius; }
      pullStrength += fr * 0.05;

      // cone pull
      let didPull=false;
      if (scheduled) {
        let nearby = [];
        try { nearby = dim.getEntities({ location: sLoc, maxDistance: cfg.maxDistance }); } catch { nearby = []; }

        for (const e of nearby) {
        if (!e || !e.isValid?.()) continue;

        // skip obvious stuff
        try { if (e.hasComponent("projectile")) continue; } catch {}
        const tid = e.typeId;
        if (tid === "minecraft:ender_dragon" || tid === "decayed:storm_head" || tid === "decayed:commanded_wither" || tid === "minecraft:enderman" ||tid === "minecraft:display") continue;
        if (tid === "decayed:cluster") {
          try { if (!e.getComponent("minecraft:is_sheared")) continue; } catch { continue; }
        }

        const el = e.location;
        const dx = el.x - sLoc.x, dy = el.y - sLoc.y, dz = el.z - sLoc.z;
        const mag = Math.hypot(dx,dy,dz);
        if (!mag) continue;

        const dot = (dx*view.x + dy*view.y + dz*view.z) / mag;
        if (dot <= cfg.cosThreshold) continue;

        // clamp lateral distance so the cone doesn't grow too wide at long range
        const proj = dot * mag;
        const lateral = Math.sqrt(Math.max(0, mag*mag - proj*proj));
        const maxLateral = cfg.baseRadius + Math.tan((cfg.coneDeg*Math.PI)/180) * mag * (cfg.coneRadiusScale ?? 0.6);
        if (lateral > maxLateral) continue;

        if (tid === "minecraft:player") {
          try {
            const gm = e.getGameMode?.();
            if (gm === GameMode.creative || gm === GameMode.spectator) continue;
          } catch {}
        }
        // sticky pull: pull to ray and remember for a few ticks
        const m=getPullMap(id);
        const rec=m.get(e.id);
        const newT=pullToRay(e,sLoc,view,cfg.maxDistance,pullStrength,rec?.t??null);
        m.set(e.id,{e,until:tick+PULL_STICK_TICKS,t:newT});
        didPull=true;
      }
      }
      if(didPull) markBeamActive(head,tick);

      // keep pulled entities glued to the current ray for a short window
      const m=pulledByHead.get(id);
      if(m){
        for(const [eid,rec] of m){
          const e=rec.e;
          if(!e?.isValid?.()) {m.delete(eid);continue;}
          if(tick>=rec.until) {m.delete(eid);continue;}

          if(e.dimension.id!==dim.id){m.delete(eid);continue;}

          const el=e.location,dx=el.x-sLoc.x,dy=el.y-sLoc.y,dz=el.z-sLoc.z;
          if(dx*dx+dy*dy+dz*dz>(cfg.maxDistance*cfg.maxDistance)) {m.delete(eid);continue;}

          rec.t=pullToRay(e,sLoc,view,cfg.maxDistance,pullStrength*0.92,rec.t);
          rec.until=tick+PULL_STICK_TICKS;
          didPull=true;
        }
        if(!m.size) pulledByHead.delete(id);
      }
      if (!scheduled) continue;


      // raycast for world-eater + sound
      let hit = null;
      try { hit = dim.getBlockFromRay(sLoc, view, { maxDistance: cfg.maxDistance }); }
      catch (e) { if (isUnloaded(e)) { targetedBlocks.delete(id); continue; } }

      const block = hit?.block;

      // activation sound (cooldown per head)
      if (hit && !triggeredBeams.has(id)) {
        triggeredBeams.add(id);
        for (const p of players) {
          if (!p || !p.isValid?.()) continue;
          const pl = p.location, ddx = pl.x - sLoc.x, ddy = pl.y - sLoc.y, ddz = pl.z - sLoc.z;
          if (ddx*ddx + ddy*ddy + ddz*ddz < cfg.soundRadiusSq) {
            try { p.playSound("mob.wither_storm.tractor_beam.activate", { location: sLoc, volume: 1, pitch: 1 }); } catch {}
          }
        }
        system.runTimeout(() => triggeredBeams.delete(id), 80);
      }

      // target block pos (only if loaded)
      let blockPos = null;
      if (block && !IGNORED.has(block.typeId)) {
        try { const l = block.location; blockPos = { x: l.x, y: l.y, z: l.z }; }
        catch (e) { if (isUnloaded(e)) { targetedBlocks.delete(id); continue; } }
      }
      if (!blockPos) { targetedBlocks.delete(id); continue; }

      const track = targetedBlocks.get(id);
      let newDuration = 1, newOffsetIndex = 0;

      // in siege or aggressive: skip warmup
      if (ai === StormAI.ACTION_SIEGE || ai === StormAI.ACTION_AGGRESSIVE) newDuration = cfg.shortTicks + 1;

      if (track) {
        const dx = track.pos.x - blockPos.x, dy = track.pos.y - blockPos.y, dz = track.pos.z - blockPos.z;
        const d2 = dx*dx + dy*dy + dz*dz;
        if (d2 <= 100 || ai === StormAI.ACTION_SIEGE) {
          newDuration = Math.min(track.duration + 1, cfg.longTicks + 5);
          newOffsetIndex = track.offsetIndex;
        }
      }

      targetedBlocks.set(id, { pos: blockPos, duration: newDuration, offsetIndex: newOffsetIndex });
      const cur = targetedBlocks.get(id);
      const duration = cur.duration;

      // destruction rate (per tick) + frustration boost
      let rate = 0;
      if (ai === StormAI.ACTION_AGGRESSIVE) rate = 60;
      else if (ai === StormAI.ACTION_DEFENSIVE) rate = 10;
      else if (ai === StormAI.ACTION_SIEGE) rate = 120;
      rate += fr * 10;

      if (duration >= cfg.shortTicks) {
        let leader = null, leaderRel = null, processed = 0;

        const actualR = (ai === StormAI.ACTION_SIEGE) ? (destroyRadius + 2) : (destroyRadius + 1);
        const actualR2 = actualR * actualR;

        let idx = cur.offsetIndex;

        while (idx < SPHERE_OFFSETS.length && processed < rate) {
          const off = SPHERE_OFFSETS[idx++];

          if (off.d2 > actualR2) continue;

          const tp = { x: blockPos.x + off.x, y: blockPos.y + off.y, z: blockPos.z + off.z };
          try {
            const blk = dim.getBlock(tp);
            if (!blk || IGNORED.has(blk.typeId)) continue;

            const typeId = blk.typeId;
            blk.setType("minecraft:air");

            if (processed < cfg.maxClusterEntities) {
              const ent = createDisplayEntity(dim, { x: tp.x + 0.5, y: tp.y + 0.5, z: tp.z + 0.5 }, typeId);
              if (!leader) { leader = ent; leaderRel = { x: off.x, y: off.y, z: off.z }; }
              else if (ent?.id) {
                ent.addTag("cluster_child");
                clusterHierarchy.set(ent.id, { leader, offset: { x: off.x - leaderRel.x, y: off.y - leaderRel.y, z: off.z - leaderRel.z } });
              }
            }
            processed++;
          } catch (e) { if (!isUnloaded(e)) {} }
        }

        cur.offsetIndex = idx;
      } else if (duration === cfg.shortTicks) {
        try {
          const blk = dim.getBlock(blockPos);
          if (blk && !IGNORED.has(blk.typeId)) {
            const typeId = blk.typeId;
            blk.setType("minecraft:air");
            createDisplayEntity(dim, { x: blockPos.x + 0.5, y: blockPos.y + 0.5, z: blockPos.z + 0.5 }, typeId);
          }
        } catch (e) { if (isUnloaded(e)) targetedBlocks.delete(id); }
      }
    } catch (e) {
      if (isUnloaded(e)) { targetedBlocks.delete(id); triggeredBeams.delete(id); }
    }
  }
}, 1);

import { world, system, GameMode } from "@minecraft/server";
import { cache } from "./systems/cache.js";
import { Config } from "./customComponents/config.js";
import { createDisplayEntity } from "./clusters/displayEntity.js";
import { clusterHierarchy } from "./systems/clusterData.js";
import { StormAI } from "./systems/stormAI.js";

// ---------------- defaults (code truth) ----------------
const DEF = {
  shortTicks: 90, longTicks: 120, maxDistance: 80, tickInterval: 2, coneDeg: 15,
  baseRadius: 1, soundRadius: 40,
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

// ---------------- config cache ----------------
const DEF_EXT = { maxClusterEntities: 2 };

const cfg = {
  shortTicks: DEF.shortTicks, longTicks: DEF.longTicks, maxDistance: DEF.maxDistance, tickInterval: DEF.tickInterval,
  coneDeg: DEF.coneDeg, cosThreshold: Math.cos((DEF.coneDeg*Math.PI)/180),
  baseRadius: DEF.baseRadius, soundRadius: DEF.soundRadius, soundRadiusSq: DEF.soundRadius*DEF.soundRadius,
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
const DEBUG_PARTICLE="minecraft:basic_flame_particle";
function debugRay(dim,from,dir,dist){
  for(let d=0;d<=dist;d+=2) try{dim.spawnParticle(DEBUG_PARTICLE,{x:from.x+dir.x*d,y:from.y+dir.y*d,z:from.z+dir.z*d});}catch{}
  const end={x:from.x+dir.x*dist,y:from.y+dir.y*dist,z:from.z+dir.z*dist};
  for(let i=0;i<12;i++){const a=i/12*Math.PI*2;try{dim.spawnParticle(DEBUG_PARTICLE,{x:end.x+Math.cos(a)*1.2,y:end.y,z:end.z+Math.sin(a)*1.2});}catch{}}
}

const viewLock=new Map();
const dot3=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const dirToRot=v=>{const y=Math.max(-1,Math.min(1,v.y));return {x:-Math.asin(y)*57.2957795131,y:Math.atan2(-v.x,v.z)*57.2957795131};};
function applyFacing(e,loc,v){
  const rot=dirToRot(v);
  try{if(e.setRotation){e.setRotation(rot);return;}}catch{}
  try{e.teleport(loc,{rotation:rot,keepVelocity:true,checkForBlocks:false});return;}catch{}
  try{e.teleport(loc,{facingLocation:{x:loc.x+v.x*8,y:loc.y+v.y*8,z:loc.z+v.z*8},keepVelocity:true,checkForBlocks:false});}catch{}
}
function stabilizeView(e,id,view,loc,tick,lock){
  const rec=viewLock.get(id);
  if(!rec){viewLock.set(id,{v:view,t:tick});return view;}
  const dp=dot3(view,rec.v);
  if(dp<0.65){
    if(lock){applyFacing(e,loc,rec.v);return rec.v;}
    rec.v=view;rec.t=tick;return view;
  }
  rec.v=view;rec.t=tick;return view;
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

  // simple leak guard
  if (tick % 200 === 0) {
    if (targetedBlocks.size > 512) targetedBlocks.clear();
    if (triggeredBeams.size > 512) triggeredBeams.clear();
    if(viewLock.size>1024) viewLock.clear();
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
    if (ti > 1 && ((tick + (hashId(id) % ti)) % ti) !== 0) continue;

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

      const hLoc=head.location;let sLoc=hLoc;let view=head.getViewDirection();{const m=Math.hypot(view.x,view.y,view.z)||1;view={x:view.x/m,y:view.y/m,z:view.z/m};}
      const isBD=head.typeId==="minecraft:ender_dragon"&&getSkinId(head)===10;
      view=stabilizeView(head,id,view,hLoc,tick,isBD);
      if(head.typeId==="decayed:storm_head"||(head.typeId==="minecraft:ender_dragon"&&getSkinId(head)===10)) sLoc={x:hLoc.x,y:hLoc.y-3,z:hLoc.z};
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
      let nearby = [];
      try { nearby = dim.getEntities({ location: sLoc, maxDistance: cfg.maxDistance }); } catch { nearby = []; }

      let didPull=false;

      for (const e of nearby) {
        if (!e || !e.isValid?.()) continue;

        // skip obvious stuff
        try { if (e.hasComponent("projectile")) continue; } catch {}
        const tid = e.typeId;
        if (tid === "minecraft:ender_dragon" || tid === "decayed:storm_head" || tid === "decayed:commanded_wither" || tid === "minecraft:display") continue;
        if (tid === "decayed:cluster") {
          try { if (!e.getComponent("minecraft:is_sheared")) continue; } catch { continue; }
        }

        const el = e.location;
        const dx = el.x - sLoc.x, dy = el.y - sLoc.y, dz = el.z - sLoc.z;
        const mag = Math.hypot(dx,dy,dz);
        if (!mag) continue;

        const dot = (dx*view.x + dy*view.y + dz*view.z) / mag;
        if (dot <= cfg.cosThreshold) continue;

        if (tid === "minecraft:player") {
          try {
            const gm = e.getGameMode?.();
            if (gm === GameMode.creative || gm === GameMode.spectator) continue;
          } catch {}
        }
        didPull=true;
        pull(e, sLoc, pullStrength);
      }
      if(didPull) markBeamActive(head,tick);

      // raycast for world-eater + sound
      let hit = null;
      try { hit = dim.getBlockFromRay(sLoc, view, { maxDistance: cfg.maxDistance, includeLiquidBlocks:false, includePassableBlocks:false }); }
      catch (e) { if (isUnloaded(e)) { targetedBlocks.delete(id); continue; } }

      const block = hit?.block;
      if(head.hasTag?.("beam_debug")){
        let dist=cfg.maxDistance;
        try{if(block){const bl=block.location;dist=Math.min(dist,Math.hypot(bl.x+0.5-sLoc.x,bl.y+0.5-sLoc.y,bl.z+0.5-sLoc.z));}}catch{}
        debugRay(dim,sLoc,view,dist);
      }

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
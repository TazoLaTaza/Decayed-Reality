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
  pullAggressive: 0.5, pullDefensive: 0.2, pullSiege: 0.3, siegeRadius: 2,
  cmdMinMark: 21, cmdMaxMark: 999
};


const IGNORED = new Set([
  "minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire",
  "minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"
]);

// Beam dragon config
const BEAM_DRAGON_SKIN=10;
const DRAGON_BEAM={distMul:1.8,coneAdd:12,radAdd:2,siegeAdd:0.3,rateMul:1.25,soundMul:1.0};
const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const hasFamily=(e,f)=>{try{return e.getComponent("minecraft:type_family")?.hasTypeFamily(f)}catch{return false}};
const isBeamDragon=e=>!!(e?.isValid?.()&&e.typeId==="minecraft:ender_dragon"&&getSkinId(e)===BEAM_DRAGON_SKIN&&hasFamily(e,"wither_storm_head"));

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

// precomputed sphere offsets (max radius 12), center-out
const MAX_PRECOMP_RADIUS = 12, SPHERE_OFFSETS = [];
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
  const stormHeads = [
    ...(cache.stormHeads ?? []),
    ...(cache.commandedWithers ?? []),
    ...((cache.dragons??[]).filter(isBeamDragon))
  ];
  if (!stormHeads.length) return;

  const tick = system.currentTick;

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
    if (ti > 1 && ((tick + (hashId(id) % ti)) % ti) !== 0) continue;

    try {
      const isCmd = head.typeId === "decayed:commanded_wither";
      const isBD = isBeamDragon(head);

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
      if (head.hasComponent("minecraft:is_sheared") || ((isCmd || isBD) && head.hasTag?.("disabled_beam"))) {
        targetedBlocks.delete(id); triggeredBeams.delete(id);
        continue;
      }

      // Per-emitter local config (beam dragons get enhanced stats)
      let maxD = cfg.maxDistance, cone = cfg.coneDeg, baseR = cfg.baseRadius, siegeR = cfg.siegeRadius, sndSq = cfg.soundRadiusSq;
      let cosTh = Math.cos((cone*Math.PI)/180);
      if (isBD) {
        maxD = Math.min(256, Math.floor(cfg.maxDistance * DRAGON_BEAM.distMul));
        cone = Math.min(89, cfg.coneDeg + DRAGON_BEAM.coneAdd);
        baseR = Math.min(12, cfg.baseRadius + DRAGON_BEAM.radAdd);
        siegeR = Math.min(12, cfg.siegeRadius + DRAGON_BEAM.siegeAdd);
        const sr = cfg.soundRadius * DRAGON_BEAM.soundMul; sndSq = sr * sr;
        cosTh = Math.cos((cone*Math.PI)/180);
      }

      const sLoc = head.location, view = head.getViewDirection();
      const dim = head.dimension;

      // AI
      const ai = head.getDynamicProperty("q_last_action") ?? 0;
      const fr = head.getDynamicProperty("storm_frustration") ?? 0;

      let pullStrength = 0.4;
      if (ai === 0) pullStrength = cfg.pullAggressive;
      else if (ai === 1) pullStrength = cfg.pullDefensive;
      else if (ai === 2) { pullStrength = cfg.pullSiege; }
      pullStrength += fr * 0.05;

      // cone pull
      let nearby = [];
      try { nearby = dim.getEntities({ location: sLoc, maxDistance: maxD }); } catch { nearby = []; }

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
        if (dot <= cosTh) continue;

        if (tid === "minecraft:player") {
          try {
            const gm = e.getGameMode?.();
            if (gm === GameMode.creative || gm === GameMode.spectator) continue;
          } catch {}
        }
        pull(e, sLoc, pullStrength);
      }

      // raycast for world-eater + sound
      let hit = null;
      try { hit = dim.getBlockFromRay(sLoc, view, { maxDistance: maxD }); }
      catch (e) { if (isUnloaded(e)) { targetedBlocks.delete(id); continue; } }

      const block = hit?.block;

      // activation sound (cooldown per head)
      if (hit && !triggeredBeams.has(id)) {
        triggeredBeams.add(id);
        for (const p of players) {
          if (!p || !p.isValid?.()) continue;
          const pl = p.location, ddx = pl.x - sLoc.x, ddy = pl.y - sLoc.y, ddz = pl.z - sLoc.z;
          if (ddx*ddx + ddy*ddy + ddz*ddz < sndSq) {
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
      const inSiege = ai === StormAI.ACTION_SIEGE;
      let destroyRadius = inSiege ? siegeR : Math.max(3, baseR);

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
      let rateVal = 0;
      if (ai === StormAI.ACTION_AGGRESSIVE) rateVal = isBD ? Math.min(16, Math.floor(60 * DRAGON_BEAM.rateMul)) : 60;
      else if (ai === StormAI.ACTION_DEFENSIVE) rateVal = isBD ? Math.min(16, Math.floor(10 * DRAGON_BEAM.rateMul)) : 10;
      else if (ai === StormAI.ACTION_SIEGE) rateVal = isBD ? Math.min(16, Math.floor(120 * DRAGON_BEAM.rateMul)) : 120;
      rateVal += fr * 10;

      if (duration >= cfg.shortTicks) {
        let leader = null, leaderRel = null, processed = 0;

        const actualR = (ai === StormAI.ACTION_SIEGE) ? (destroyRadius + 2) : (destroyRadius + 1);
        const actualR2 = actualR * actualR;

        let idx = cur.offsetIndex;

        while (idx < SPHERE_OFFSETS.length && processed < rateVal) {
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

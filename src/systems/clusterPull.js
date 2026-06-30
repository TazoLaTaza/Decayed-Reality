// clusterPull — Decayed Reality (compact, commanded-first, strict gating)
// Leaders use applyImpulse; children stay glued to leader+offset.

import { system, world } from "@minecraft/server";
import { playerDimensions as getDimensions } from "../core/world.js";
import { cache } from "./cache";
import { clusterHierarchy } from "./clusterData.js";

const CFG = {
  CLUSTER_CACHE_EVERY: 8,
  VORTEX_EVERY: 3,

  REQUIRE_SHEARED: true,
  // If true: must read boolean value. If false: component presence counts as "sheared".
  STRICT_SHEARED_VALUE: false,

  MAX_DIST: 340,
  PULL_BASE: 0.6,
  PULL_MAX: 0.7,
  BEAM_PULL: 1.4,

  FAR_R: 4,
  INNER_R: 3,
  COLLAPSE_R: 2,
  COLLAPSE_RANGE: 3,
  COLLAPSE_START_OFFSET: 0,
  
  DRAGON_RADIUS_MULT: 2,
  WITHER_RADIUS_MULT: 1.2,
  
  V_BASE: 0.0015,
  V_UP: 0.16,
  V_DOWN: -0.18,

  // Vertical controller: clusters orbit slightly below the source instead of
  // accumulating upward momentum until they overshoot it.
  ORBIT_Y_OFFSET: 3.5,
  ORBIT_Y_DEADBAND: 0.55,
  ORBIT_Y_GAIN: 0.045,
  ORBIT_Y_MAX_SPEED: 0.10,
  DIRECT_Y_GAIN: 0.24,
  DIRECT_Y_MAX_SPEED: 0.16,
  Y_MAX_ACCEL: 0.10,

  SMOOTH_Y: 0.03,

  DIRECT_PULL_HEIGHT: 8,
  DIRECT_PULL_SPEED: 0.22,
  DIRECT_PULL_Y_CLAMP: 0.15,
  DIRECT_APPROACH_RADIUS: 9,
  DIRECT_APPROACH_SPEED: 0.62,
  DIRECT_APPROACH_MAX_STEP: 1.85,
  DIRECT_APPROACH_MIN_STEP: 0.24,
  DIRECT_APPROACH_Y: 0.4,
  DIRECT_APPROACH_Y_RATE: 1.0,
  DIRECT_APPROACH_Y_MAX: 0.24,
  VELOCITY_DAMPING: 0.5,
  TERRAIN_LIFT: 0.08,
  TERRAIN_STEP_LIMIT: 3.5,
  TERRAIN_STEP_UP: 0.5,
  AVOID_LOOKAHEAD: 1.9,
  AVOID_SMOOTH: 0.22,
  AVOID_DECAY: 0.14,
  AVOID_HOLD_TICKS: 9,
  AVOID_PROBE_TICKS: 9,
  AVOID_HEAVY_PROBE_TICKS: 15,
  AVOID_STEER: 0.18,
  AVOID_BRAKE: 0.38,

  AVOID_BLOCKS: true,
  AVOID_RAY_DIST: 1.5,
  AVOID_LIFT: 0.06,
  AVOID_MAX_LIFT: 0.12,
  UNSTUCK_LIFT: 0.08,
  UNSTUCK_SCAN: 0,
  CHILD_SYNC_EPS: 0.035,
  CHILD_SYNC_MAX_TICKS: 12,
};

// Soft-slow pull: tags/types listed here will be pulled at reduced strength
CFG.PULL_SLOW_TAGS = CFG.PULL_SLOW_TAGS || ["no_suck_slow"]; // tags to slow-pull
CFG.PULL_SLOW_TYPES = CFG.PULL_SLOW_TYPES || [];
CFG.PULL_SLOW_FACTOR = CFG.PULL_SLOW_FACTOR ?? 0.28; // multiplier applied to impulse

function entitySlowFactor(ent) {
  if (!ent) return 1;
  try {
    for (const t of (CFG.PULL_SLOW_TAGS || [])) if (t && ent.hasTag?.(t)) return CFG.PULL_SLOW_FACTOR;
    for (const ty of (CFG.PULL_SLOW_TYPES || [])) if (ty && ent.typeId === ty) return CFG.PULL_SLOW_FACTOR;
  } catch {}
  return 1;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const norm3 = (x, y, z) => {
  const L = len3(x, y, z);
  return L ? { x: x / L, y: y / L, z: z / L, L } : { x: 0, y: 0, z: 0, L: 0 };
};
const yControl=(currentY,targetY,currentVelocity,gain,maxSpeed,maxAccel,deadband=0)=>{
  const error=targetY-currentY;
  const desired=Math.abs(error)<=deadband?0:clamp(error*gain,-maxSpeed,maxSpeed);
  return clamp(desired-currentVelocity,-maxAccel,maxAccel);
};

function pseudoAngleFromId(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h >>> 0) / 0xffffffff) * Math.PI * 2;

}


const PASSABLE=new Set(["minecraft:air","minecraft:cave_air","minecraft:void_air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:fire","minecraft:structure_void"]);
const hash32=s=>{let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h>>>0;};
const isSolidAt=(dim,p)=>{try{const b=dim.getBlock({x:Math.floor(p.x),y:Math.floor(p.y),z:Math.floor(p.z)});return !!b&&!PASSABLE.has(b.typeId);}catch{return false;}};
const raySolid=(dim,from,dir,dist)=>{
  try{
    const hit=dim.getBlockFromRay(from,dir,{maxDistance:dist,includeLiquidBlocks:false,includePassableBlocks:false});
    const b=hit?.block;
    return !!b&&!PASSABLE.has(b.typeId);
  }catch{return false;}
};
function avoidBlocks(dim,ent,pos,imp,heavy,st){
  if(!CFG.AVOID_BLOCKS) return imp;
  const tick=system.currentTick;
  const avoid=st.avoid||(st.avoid={x:0,y:0,z:0,tx:0,ty:0,tz:0,side:(hash32(ent.id)&1)?1:-1,nextProbe:tick+(hash32(ent.id)%7),holdUntil:0,blockedProbes:0});
  const hx=imp.x,hz=imp.z,hl=Math.hypot(hx,hz);

  if(tick>=avoid.nextProbe){
    avoid.nextProbe=tick+(heavy?CFG.AVOID_HEAVY_PROBE_TICKS:CFG.AVOID_PROBE_TICKS);
    let blocked=isSolidAt(dim,{x:pos.x,y:pos.y+0.2,z:pos.z});
    let embedded=blocked;
    let hdir=null;
    if(!blocked&&hl>=0.02){
      hdir={x:hx/hl,y:0,z:hz/hl};
      const from={x:pos.x+hdir.x*CFG.AVOID_LOOKAHEAD,y:pos.y+0.6,z:pos.z+hdir.z*CFG.AVOID_LOOKAHEAD};
      const check=Math.min(3.5,Math.max(1.6,CFG.AVOID_RAY_DIST+CFG.AVOID_LOOKAHEAD+hl*3));
      blocked=raySolid(dim,from,hdir,check);
    }
    if(blocked){
      avoid.blockedProbes++;
      if(avoid.blockedProbes>=3){avoid.side=-avoid.side;avoid.blockedProbes=0;}
      if(!hdir){
        const a=pseudoAngleFromId(ent.id);
        hdir={x:Math.cos(a),y:0,z:Math.sin(a)};
      }
      const steer=clamp(hl*1.25,0.06,CFG.AVOID_STEER),sideX=-hdir.z*avoid.side,sideZ=hdir.x*avoid.side;
      avoid.tx=sideX*steer-imp.x*CFG.AVOID_BRAKE;
      avoid.tz=sideZ*steer-imp.z*CFG.AVOID_BRAKE;
      avoid.ty=embedded?CFG.UNSTUCK_LIFT:Math.min(CFG.AVOID_MAX_LIFT,CFG.AVOID_LIFT+Math.abs(imp.y)*0.35);
      avoid.holdUntil=tick+CFG.AVOID_HOLD_TICKS;
    }else if(tick>=avoid.holdUntil){
      avoid.blockedProbes=0;
      avoid.tx=0;avoid.ty=0;avoid.tz=0;
    }
  }

  const response=tick<avoid.holdUntil?CFG.AVOID_SMOOTH:CFG.AVOID_DECAY;
  avoid.x=lerp(avoid.x,avoid.tx,response);
  avoid.y=lerp(avoid.y,avoid.ty,response);
  avoid.z=lerp(avoid.z,avoid.tz,response);
  return {x:imp.x+avoid.x,y:imp.y+avoid.y,z:imp.z+avoid.z};
}

function getVelocity(ent){
  try{
    const v=ent.getVelocity?.();
    if(v) return {x:Number(v.x)||0,y:Number(v.y)||0,z:Number(v.z)||0};
  }catch{}
  return {x:0,y:0,z:0};
}

function clearVelocity(ent){
  try{ent.clearVelocity?.();}catch{}
}

function teleportNoVelocity(ent,pos){
  try{ent.teleport(pos,{keepVelocity:false});}catch{}
  clearVelocity(ent);
}

function stepBlocked(dim,from,to){
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z;
  const dist=len3(dx,dy,dz);
  if(!dist) return false;
  const dir={x:dx/dist,y:dy/dist,z:dz/dist};
  const rayDist=Math.min(CFG.TERRAIN_STEP_LIMIT,dist+0.35);
  if(raySolid(dim,{x:from.x,y:from.y+0.25,z:from.z},dir,rayDist)) return true;
  return isSolidAt(dim,to)||isSolidAt(dim,{x:to.x,y:to.y+1,z:to.z});
}

function liftClearStep(dim,from,target){
  for(let lift=0;lift<=CFG.TERRAIN_STEP_UP;lift+=0.25){
    const out={x:target.x,y:target.y+lift,z:target.z};
    if(!stepBlocked(dim,from,out)) return out;
  }
  return null;
}

function isSheared(ent) {
  if (!ent) return false;
  let c;
  try { c = ent.getComponent("minecraft:is_sheared"); } catch { c = null; }
  if (!c) return false;

  if (typeof c.value === "boolean") return c.value;
  if (typeof c.isSheared === "boolean") return c.isSheared;

  // For custom entities: if the component only exists AFTER shearing, presence == sheared.
  return CFG.STRICT_SHEARED_VALUE ? false : true;
}

function getVortexSources(storms, commanded, heads) {
  const sources = [];
  
  if (storms && storms.length) for (const s of storms) if (s?.isValid) sources.push(s);
  if (commanded && commanded.length) for (const c of commanded) if (c?.isValid) sources.push(c);
  if (heads && heads.length) for (const h of heads) if (h?.isValid) sources.push(h);

  return sources.length > 0 ? sources : null;
}

const stMap = new WeakMap(); // per cluster state: { near, must, vy }

// Cache clusters — scan all loaded dimensions, not just overworld
system.runInterval(() => {
  const dims = getDimensions();
  const all = [];
  for (const dim of dims) {
    try { for (const e of dim.getEntities({ type: "decayed:cluster" })) all.push(e); } catch {}
  }
  cache.shakingClusters = all;
}, CFG.CLUSTER_CACHE_EVERY);

// Vortex
system.runInterval(() => {

  // OPTIMIZATION: Use centralized cache instead of API calls
  const storms = [];
  for (const d of cache.dragons || []) {
    try { if (d?.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm")) storms.push(d); }
    catch {}
  }
  const commanded = cache.commandedWithers || [];

  const sources = getVortexSources(storms, commanded);
  if (!sources) return;

  // Pre-calculate source data to avoid property access in the tight loop
  const sourceData = [];
  for (const storm of sources) {
      const sLoc = storm.location;
      let stormMult = 1;
      let vortexY = sLoc.y;
      let radiusMult = 1;
      let pullMult = 1;
      let liftMult = 1;

      try {
        if (storm.typeId === "minecraft:ender_dragon") {
          const skin = storm.getComponent("minecraft:skin_id")?.value ?? 0;
          if (skin === 1 || skin === 3) stormMult = 4.0;
          pullMult = 1.05;
          liftMult = 1.08;
          vortexY = sLoc.y + 1;
          radiusMult = CFG.DRAGON_RADIUS_MULT;
        } else if (storm.typeId === "decayed:commanded_wither") {
          stormMult = 2.5;
          pullMult = 1.45;
          liftMult = 1.35;
          vortexY = sLoc.y - 0.5;
          radiusMult = CFG.WITHER_RADIUS_MULT;
        }
      } catch {}
      
      sourceData.push({ loc: sLoc, stormMult, vortexY, radiusMult, pullMult, liftMult, entity: storm });
  }

  // --- ITEM SUCTION (Anti-Lag) ---
  // Throttled to every 6 ticks (approx 3 times/sec) to save performance
  if (system.currentTick % 6 === 0) {
      const players = cache.players || [];
      const processedItems = new Set();
      
      for (const src of sourceData) {
          // Only enable item suction if a player is within 5 blocks
          let playerNear = false;
          for (const p of players) {
              const px = src.loc.x - p.location.x;
              const py = src.loc.y - p.location.y;
              const pz = src.loc.z - p.location.z;
              if (px*px + py*py + pz*pz <= 25) { // 5 blocks radius
                  playerNear = true;
                  break;
              }
          }
          if (!playerNear) continue;
          
          let items = [];
          try {
              items = src.entity.dimension.getEntities({ 
                  type: "minecraft:item", 
                  location: src.loc, 
                  maxDistance: 80 
              });
          } catch { continue; }

          for (const item of items) {
              if (!item?.isValid || processedItems.has(item.id)) continue;
              processedItems.add(item.id);

              const iLoc = item.location;
              const dx = src.loc.x - iLoc.x;
              const dy = src.vortexY - iLoc.y;
              const dz = src.loc.z - iLoc.z;
              const distSq = dx*dx + dy*dy + dz*dz;

              if (distSq < 9) { // 3 blocks kill radius
                  try { item.remove(); } catch {}
                  continue;
              }

              const dist = Math.sqrt(distSq);
              const force = 0.6;
              try {
                  item.applyImpulse({
                      x: (dx / dist) * force,
                      y: (dy / dist) * force,
                      z: (dz / dist) * force
                  });
              } catch {}
          }
      }
  }

  // --- CLUSTER PULL ---
  const clusters = cache.shakingClusters;
  if (!clusters?.length) return;

  // Dynamic Suction Acceleration based on cluster count
  const count = clusters.length;
  let densityMultiplier = 1.0;
  if (count > 20) {
      const excess = Math.min(count, 100) - 20;
      densityMultiplier += (excess / 80); 
  }

  for (const c of clusters) {
    if (!c?.isValid) continue;

    if (CFG.REQUIRE_SHEARED && !isSheared(c)) continue;

    // CHILDREN: hard-compressed to leader
    if (c.hasTag?.("cluster_child")) {
      const rel = clusterHierarchy?.get?.(c.id);
      if (rel) {
        const leader = rel.leader;
        if (leader?.isValid) {
          if (CFG.REQUIRE_SHEARED && !isSheared(leader)) continue;
          try {
            const l=leader.location,o=rel.offset;
            const tx=l.x+o.x,ty=l.y+o.y,tz=l.z+o.z;
            const last=rel.lastSync;
            const moved=!last||(tx-last.x)*(tx-last.x)+(ty-last.y)*(ty-last.y)+(tz-last.z)*(tz-last.z)>=CFG.CHILD_SYNC_EPS*CFG.CHILD_SYNC_EPS;
            if(moved||system.currentTick-(rel.lastSyncTick??0)>=CFG.CHILD_SYNC_MAX_TICKS){
              // Children must preserve the group shape. Raising each child to escape
              // terrain turns a single bad collision into a vertical staircase.
              c.teleport({x:tx,y:ty,z:tz},{keepVelocity:false});
              c.clearVelocity?.();
              rel.lastSync={x:tx,y:ty,z:tz};
              rel.lastSyncTick=system.currentTick;
            }
          } catch {}
          continue;
        }
        try { clusterHierarchy.delete(c.id); } catch {}
        try { c.removeTag("cluster_child"); } catch {}
      }
    }

    const p = c.location;

    // FIND NEAREST VORTEX SOURCE
    let bestSource = null;
    let minDistSq = Infinity;
    
    for (const src of sourceData) {
        const dx = src.loc.x - p.x;
        const dz = src.loc.z - p.z; // ignore Y for selection distance to avoid vertical bias
        const d2 = dx*dx + dz*dz;
        if (d2 < minDistSq) {
            minDistSq = d2;
            bestSource = src;
        }
    }

    if (!bestSource) continue;
    
    const { loc: sLoc, vortexY, radiusMult, stormMult: rawStormMult, pullMult, liftMult } = bestSource;
    const finalStormMult = rawStormMult * densityMultiplier;
    const finalPullMult = pullMult || 1;
    const finalLiftMult = liftMult || 1;
    
    const collapseStart = (CFG.FAR_R + CFG.COLLAPSE_RANGE + CFG.COLLAPSE_START_OFFSET) * radiusMult;

    const rx = sLoc.x - p.x, ry = vortexY - p.y, rz = sLoc.z - p.z;
    const full = norm3(rx, ry, rz);
    const dist = full.L;
    if (!dist || dist > CFG.MAX_DIST) continue;
    let st = stMap.get(c);
    if (!st) { st = { near: 0, must: false, vy: 0 }; stMap.set(c, st); }
    st.near = dist < 6 ? (st.near + 1) : 0;
    const closeRange = CFG.DIRECT_APPROACH_RADIUS * radiusMult;
    const directApproach = dist <= closeRange || st.near >= 18;

    if (directApproach) {
      const step = clamp(dist * CFG.DIRECT_APPROACH_SPEED * finalStormMult * finalPullMult, CFG.DIRECT_APPROACH_MIN_STEP, CFG.DIRECT_APPROACH_MAX_STEP * finalPullMult);
      const dyToStorm = (sLoc.y + CFG.DIRECT_APPROACH_Y * finalLiftMult) - p.y;
      const target = {
        x: p.x + (rx / dist) * step,
        y: p.y + clamp(dyToStorm * CFG.DIRECT_APPROACH_Y_RATE, -0.2, CFG.DIRECT_APPROACH_Y_MAX * finalLiftMult),
        z: p.z + (rz / dist) * step
      };
      const safe = liftClearStep(c.dimension, p, target);
      const vel = getVelocity(c);
      if (!safe) {
        let imp={
          x:(target.x-p.x)*0.18-vel.x*CFG.VELOCITY_DAMPING,
          y:yControl(p.y,p.y+CFG.TERRAIN_LIFT,vel.y,0.35,0.08,CFG.Y_MAX_ACCEL),
          z:(target.z-p.z)*0.18-vel.z*CFG.VELOCITY_DAMPING
        };
        imp=avoidBlocks(c.dimension,c,p,imp,count>40,st);
        imp.y=clamp(imp.y,-CFG.Y_MAX_ACCEL,CFG.Y_MAX_ACCEL);
        try{c.applyImpulse(imp)}catch{}
        st.vy=imp.y;
        st.must=false;
        continue;
      }
      let imp = {
        x:(safe.x-p.x)*0.72-vel.x*CFG.VELOCITY_DAMPING,
        y:yControl(p.y,safe.y,vel.y,CFG.DIRECT_Y_GAIN,CFG.DIRECT_Y_MAX_SPEED,CFG.Y_MAX_ACCEL),
        z:(safe.z-p.z)*0.72-vel.z*CFG.VELOCITY_DAMPING
      };
      imp=avoidBlocks(c.dimension,c,p,imp,count>40,st);
      imp.y=clamp(imp.y,-CFG.Y_MAX_ACCEL,CFG.Y_MAX_ACCEL);
      try{c.applyImpulse(imp)}catch{}
      st.vy=imp.y;
      st.must=true;
      continue;
    }

    // ================= DIRECT TOP PULL =================

    if (p.y > vortexY + CFG.DIRECT_PULL_HEIGHT) {
      const speed=CFG.DIRECT_PULL_SPEED*finalStormMult;
      const vel=getVelocity(c);
      let imp={
        x:full.x*speed-vel.x*0.28,
        y:yControl(p.y,vortexY,vel.y,CFG.DIRECT_Y_GAIN,CFG.DIRECT_Y_MAX_SPEED,CFG.Y_MAX_ACCEL),
        z:full.z*speed-vel.z*0.28
      };
      try{
        const sf=entitySlowFactor(c)??1;
        if(sf!==1){imp.x*=sf;imp.y*=sf;imp.z*=sf;}
      }catch{}
      imp=avoidBlocks(c.dimension,c,p,imp,count>40,st);
      imp.y=clamp(imp.y,-CFG.Y_MAX_ACCEL,CFG.Y_MAX_ACCEL);
      try{c.applyImpulse(imp)}catch{}
      st.vy=imp.y;
      continue;
    }

    let hx = rx, hz = rz;
    let hL = len3(hx, 0, hz);

    let rdx, rdz;
    if (hL < 0.05) {
      const a = pseudoAngleFromId(c.id) + system.currentTick * 0.05;
      rdx = Math.cos(a); rdz = Math.sin(a);
      hL = 1;
    } else { rdx = hx / hL; rdz = hz / hL; }
    const tdx = -rdz, tdz = rdx;

    let orbitW, radialW, pullMag, vScale;
    if (dist > CFG.FAR_R * radiusMult) { orbitW = 1.0; radialW = 0.35; pullMag = CFG.PULL_BASE * 0.70 * finalStormMult * finalPullMult; vScale = 0.20 * finalLiftMult; }
    else if (dist > CFG.INNER_R * radiusMult) { orbitW = 0.7; radialW = 0.80; pullMag = CFG.PULL_BASE * 1.00 * finalStormMult * finalPullMult; vScale = 0.70 * finalLiftMult; }
    else { orbitW = 0.1; radialW = 1.10; pullMag = CFG.PULL_BASE * 1.30 * finalStormMult * finalPullMult; vScale = 1.40 * finalLiftMult; }

    let collapse = 0;
    if (dist < collapseStart) {
      const t = clamp((collapseStart - dist) / (collapseStart - CFG.COLLAPSE_R * radiusMult), 0, 1);
      collapse = t * t * (3 - 2 * t);
    }

    const boost = 0.9 * collapse;
    radialW *= 1 + 1.8 * boost;
    orbitW *= 1 - 0.85 * boost;
    if (orbitW < 0) orbitW = 0;

    if (st.near > 40) { radialW *= 1.3; orbitW *= 0.8; vScale *= 1.25; }
    if (st.near > 80) { radialW *= 1.7; orbitW *= 0.4; vScale *= 1.6; }

    pullMag = Math.min(pullMag, CFG.PULL_MAX);

    const mix = norm3(rdx * radialW + tdx * orbitW, 0, rdz * radialW + tdz * orbitW);

    const orbitY=vortexY-CFG.ORBIT_Y_OFFSET;
    const dy=orbitY-p.y;
    const vel=getVelocity(c);
    let imp={
      x:mix.x*pullMag-vel.x*CFG.VELOCITY_DAMPING,
      y:yControl(p.y,orbitY,vel.y,CFG.ORBIT_Y_GAIN,CFG.ORBIT_Y_MAX_SPEED,CFG.Y_MAX_ACCEL,CFG.ORBIT_Y_DEADBAND),
      z:mix.z*pullMag-vel.z*CFG.VELOCITY_DAMPING
    };

    if(c.hasTag?.("beam")){
      let b=CFG.BEAM_PULL*finalStormMult;
      if(dist<CFG.FAR_R) b*=1.3;
      b=Math.min(b,CFG.PULL_MAX*1.6);
      imp={
        x:full.x*b-vel.x*CFG.VELOCITY_DAMPING,
        y:yControl(p.y,vortexY,vel.y,CFG.DIRECT_Y_GAIN,CFG.DIRECT_Y_MAX_SPEED,CFG.Y_MAX_ACCEL),
        z:full.z*b-vel.z*CFG.VELOCITY_DAMPING
      };
    }

    if(Math.abs(imp.x)<0.01&&Math.abs(imp.z)<0.01){
      const a=pseudoAngleFromId(c.id);
      imp.x=Math.cos(a)*0.08;
      imp.z=Math.sin(a)*0.08;
      st.must=true;
    }

    if(st.must){imp.x*=1.15;imp.z*=1.15;}

    if(dist<CFG.COLLAPSE_R*0.8){
      const minPull=Math.max(pullMag,0.32*finalStormMult);
      imp.x=full.x*minPull-vel.x*CFG.VELOCITY_DAMPING;
      imp.z=full.z*minPull-vel.z*CFG.VELOCITY_DAMPING;
      imp.y=yControl(p.y,vortexY,vel.y,CFG.DIRECT_Y_GAIN,CFG.DIRECT_Y_MAX_SPEED,CFG.Y_MAX_ACCEL);
    }

    imp=avoidBlocks(c.dimension,c,p,imp,count>40,st);
    imp.y=clamp(imp.y,-CFG.Y_MAX_ACCEL,CFG.Y_MAX_ACCEL);
    st.vy=imp.y;

    try {
      const sf = entitySlowFactor(c) ?? 1;
      if (sf !== 1) { imp.x *= sf; imp.y *= sf; imp.z *= sf; }
    } catch {}

    try { c.applyImpulse(imp); } catch {}
    const wanted=Math.abs(imp.x)+Math.abs(imp.y)+Math.abs(imp.z);
    const current=Math.abs(vel.x)+Math.abs(vel.y)+Math.abs(vel.z);
    st.must=wanted>0.035&&current<0.025;
  }
}, CFG.VORTEX_EVERY);

import { system } from "@minecraft/server";
import { cache } from "./cache";
import { StormAI } from "./stormAI.js";

const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}}

const STORM_REGEN_INTERVAL=180;
const STORM_REGEN_AMOUNT=5;

system.runInterval(()=>{
  const dragons=cache.dragons||[];
  if(!dragons.length) return;

  for(const e of dragons){
    if(!e?.isValid?.()) continue;
    if(e.typeId!=="minecraft:ender_dragon") continue;

    try{
      const health=e.getComponent("minecraft:health");
      if(!health) continue;

      const cur=health.currentValue;
      const max=health.defaultValue;

      if(cur<=0||cur>=max) continue;

      health.setCurrentValue(Math.min(max,cur+STORM_REGEN_AMOUNT));
    }catch{}
  }
},STORM_REGEN_INTERVAL);


// -------------------- Severed / orbiting side dragons --------------------



function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function distSq3(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function distSqXZ(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  return dx * dx + dz * dz;
}

function hash01(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return ((h >>> 0) / 0xffffffff);
}

function yawToTarget(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return (Math.atan2(-dx, dz) * 180) / Math.PI;
}

function wrapYawDiff(targetYaw, currentYaw) {
  return ((targetYaw - currentYaw + 540) % 360) - 180; // [-180..180]
}

function stepYaw(currentYaw, targetYaw, stepDeg) {
  const diff = wrapYawDiff(targetYaw, currentYaw);
  const s = Math.abs(diff) < stepDeg ? diff : Math.sign(diff) * stepDeg;
  return (currentYaw + s + 360) % 360;
}

function lerpAngle(current, target, t) {
  const diff = wrapYawDiff(target, current);
  return (current + diff * t + 360) % 360;
}

// ======================================================
//         1) s_l / s_r SEVERED DRAGONS ORBIT
// ======================================================

// -------------------- Severed / orbiting side dragons --------------------
const SIDE_TICK_INTERVAL=1;
const SIDE_AMP={x:26,y:12,z:25};
const SIDE_BIAS=-14;

const SIDE_POS_SMOOTH=0.18;   // lower = smoother (try 0.12 for extra buttery)
const SIDE_POS_SNAP_D2=64;    // snap if desynced far away
const SIDE_POS_EPS_D2=0.0002; // ignore micro changes

const sideOrbitState=new WeakMap();
const sidePosState=new WeakMap();

const hasTag=(e,t)=>{
  if(!e?.isValid?.()||!t) return false;
  let a=[]; try{a=e.getTags?.()??[]}catch{}
  for(let i=0;i<a.length;i++) if(a[i]===t) return true;
  return false;
};

function smoothSidePos(d,tgt){
  let st=sidePosState.get(d);
  if(!st){st={x:tgt.x,y:tgt.y,z:tgt.z};sidePosState.set(d,st);return{p:st,snap:true};}
  const dx=tgt.x-st.x,dy=tgt.y-st.y,dz=tgt.z-st.z;
  const dd=dx*dx+dy*dy+dz*dz;
  if(dd>SIDE_POS_SNAP_D2){st.x=tgt.x;st.y=tgt.y;st.z=tgt.z;return{p:st,snap:true};}
  if(dd<SIDE_POS_EPS_D2) return{p:st,snap:false};
  st.x+=dx*SIDE_POS_SMOOTH;st.y+=dy*SIDE_POS_SMOOTH;st.z+=dz*SIDE_POS_SMOOTH;
  return{p:st,snap:false};
}

function getSideOrbitState(dragon){
  let st=sideOrbitState.get(dragon);
  if(st) return st;
  const r=hash01(dragon.id+"_side"),r2=hash01(dragon.id+"_side2"),r3=hash01(dragon.id+"_side3");
const fx=0.0018+r*0.0018,fy=0.0012+r2*0.0012,fz=0.0018+r3*0.0018;


  st={px:r*10,py:r2*10,pz:r3*10,fx,fy,fz};
  sideOrbitState.set(dragon,st);
  return st;
}

system.runInterval(()=>{
  const dragons=cache.dragons||[];
  if(!dragons.length) return;

  const rightBase=(cache.s_r2&&cache.s_r2[0])?cache.s_r2[0]:null;
  const leftBase=(cache.s_l2&&cache.s_l2[0])?cache.s_l2[0]:null;
  const facingEnt=(cache.directionHelpers&&cache.directionHelpers[0])?cache.directionHelpers[0]:null;

  for(const d of dragons){
    if(!d?.isValid?.()||d.typeId!=="minecraft:ender_dragon") continue;
    if(getSkinId(d)===10) continue;

    const isR=hasTag(d,"s_r"),isL=hasTag(d,"s_l");
    if(!isR&&!isL) continue;
    if(hasTag(d,"devour")||hasTag(d,"splitted")||hasTag(d,"rage")) continue;

    const originEnt=isR?leftBase:rightBase;
    if(!originEnt?.isValid?.()) continue;

    const st=getSideOrbitState(d);
    const ox=Math.sin(st.px)*SIDE_AMP.x;
    const oy=Math.sin(st.py)*SIDE_AMP.y;
    const oz=Math.sin(st.pz)*SIDE_AMP.z;

    let lateralX=SIDE_BIAS*(isR?1:-1),lateralZ=0;
    try{
      if(facingEnt?.isValid?.()){
        const fLoc=facingEnt.location,oLoc=originEnt.location;
        const oxF=fLoc.x-oLoc.x,ozF=fLoc.z-oLoc.z;
        const flen=Math.hypot(oxF,ozF)||1;
        const fxn=oxF/flen,fzn=ozF/flen;
        lateralX=-fzn*SIDE_BIAS*(isR?1:-1);
        lateralZ= fxn*SIDE_BIAS*(isR?1:-1);
      }
    }catch{}

    const o=originEnt.location;
    const targetPos={x:o.x+ox+lateralX,y:o.y+oy,z:o.z+oz+lateralZ};

    const sm=smoothSidePos(d,targetPos);

    try{
      if(facingEnt?.isValid?.()){
        d.teleport(sm.p,{facingLocation:facingEnt.location,keepVelocity:false});
      }else{
        d.teleport(sm.p,{keepVelocity:false});
      }
    }catch{
      sideOrbitState.delete(d);
      sidePosState.delete(d);
      continue;
    }

    st.px+=st.fx;st.py+=st.fy;st.pz+=st.fz;
  }
},SIDE_TICK_INTERVAL);

system.runInterval(() => {
  const dragons = cache.dragons || [];
  if (!dragons.length) return;

  const rightBase = (cache.s_r2 && cache.s_r2[0]) ? cache.s_r2[0] : null;
  const leftBase  = (cache.s_l2 && cache.s_l2[0]) ? cache.s_l2[0] : null;
  const facingEnt = (cache.directionHelpers && cache.directionHelpers[0]) ? cache.directionHelpers[0] : null;

  for (const d of dragons) {
    if (!d || !d.isValid?.()) continue;
    if(getSkinId(d)===10) continue;

    // only handle severed side dragons here
    const isR = d.hasTag?.("s_r");
    const isL = d.hasTag?.("s_l");
    if (!isR && !isL) continue;

    // skip states that should not be controlled
    if (d.hasTag("devour") || d.hasTag("splitted") || d.hasTag("rage")) continue;

    const originEnt = isR ? leftBase : rightBase;
    if (!originEnt || !originEnt.isValid?.()) continue;

    const st = getSideOrbitState(d);
    const ox = Math.sin(st.px) * SIDE_AMP.x;
    const oy = Math.sin(st.py) * SIDE_AMP.y;
    const oz = Math.sin(st.pz) * SIDE_AMP.z;

    // Compute lateral offset along local "right" vector so s_r/s_l stay on opposite sides
    let lateralX = SIDE_BIAS * (isR ? 1 : -1);
    let lateralZ = 0;
    try {
      if (facingEnt && facingEnt.isValid?.()) {
        const fLoc = facingEnt.location;
        const oxF = fLoc.x - originEnt.location.x;
        const ozF = fLoc.z - originEnt.location.z;
        const flen = Math.hypot(oxF, ozF) || 1;
        const fxn = oxF / flen,
          fzn = ozF / flen;
        // right vector in XZ = (-fz, fx)
        lateralX = -fzn * SIDE_BIAS * (isR ? 1 : -1);
        lateralZ = fxn * SIDE_BIAS * (isR ? 1 : -1);
      } else {
        lateralX = SIDE_BIAS * (isR ? 1 : -1);
        lateralZ = 0;
      }
    } catch {}

    const origin = originEnt.location;
    const targetPos = { x: origin.x + ox + lateralX, y: origin.y + oy, z: origin.z + oz + lateralZ };

    try {
      // keep them visually “aimed” at the storm direction helper if available
      if (facingEnt && facingEnt.isValid?.()) {
        d.teleport(targetPos, { facingLocation: facingEnt.location, keepVelocity: true });
      } else {
        d.teleport(targetPos, { keepVelocity: true });
      }
    } catch {
      sideOrbitState.delete(d);
      continue;
    }

    st.px += st.fx;
    st.py += st.fy;
    st.pz += st.fz;
  }
}, SIDE_TICK_INTERVAL);

const ROT_FACTOR = 0.07;
const STRETCH = 6;
const TIME_SCALE = 0.5;
const IMMUNE_TICKS = 20 * 20; // keep the “don't distort right after spawn” behavior

let t = 0;
const spawnTimes = new WeakMap();

// ======================================================
//              3) TARGETING + ROAMING LOGIC
// ======================================================

const TARGET_CACHE_TICKS = 20;
const AMULET_SCAN_TICKS = 20;
const targetCache = new Map();
const stalkCooldowns = new Map(); // entityId -> nextTick
const obstructionCache = new Map(); // entityId -> boolean (isStalking)
const amuletPlayers = new Set();

const MAX_DISTANCE = 120;
const STOP_DISTANCE = 50;           // IMPORTANT: now enforced in XZ plane
const ROAM_RADIUS = 125;             // orbit radius inside stop distance
const ROAM_SPEED = 0.0002;           // tangential speed (reduced for slower orbit)
const ROAM_RADIAL_CORR = 0.03;      // how strongly it “snaps” back to ROAM_RADIUS
const MOVE_AMOUNT = 0.26;
const ROTATION_SPEED = 0.015;        // degrees per tick (much slower rotation)
const PURSUE_TICK_INTERVAL = 1;
const RAGE_STOP_DISTANCE = 100;

function playerHasAmulet(player) {
  try {
    const inv = player.getComponent("inventory");
    const container = inv?.container;
    if (!container) return false;
    const size = container.size ?? 0;
    for (let i = 0; i < size; i++) {
      const it = container.getItem(i);
      if (it?.typeId === "decayed:amulet") return true;
    }
  } catch {}
  return false;
}

function isAmuletItemEntity(entity) {
  if (!entity || !entity.isValid?.()) return false;
  try {
    const itemComp = entity.getComponent("item");
    const stack = itemComp?.itemStack;
    if (stack?.typeId === "decayed:amulet") return true;
  } catch {}
  try {
    const nameComp = entity.getComponent("nameable");
    const tag = nameComp?.nameTag;
    if (tag && tag.trim() === "Amulet") return true;
  } catch {}
  return false;
}

function resolveCachedTarget(mover, resolver) {
  const now = system.currentTick;
  const id = mover.id;

  const cached = targetCache.get(id);
  if (cached && now - cached.tick < TARGET_CACHE_TICKS) {
    const cand = cached.result;
    if (cand?.entity?.isValid?.()) return cand;
  }

  const result = resolver(mover);
  targetCache.set(id, { tick: now, result });
  return result;
}

function isSpectator(player) {
  try {
    return player.getGameMode?.() === "spectator";
  } catch {
    return false;
  }
}

function findNearestPlayer(entity) {
  const players = cache.players || [];
  if (!players.length) return null;

  const loc = entity.location;
  let best = null;
  let bestSq = Infinity;

  for (const p of players) {
    if (!p || !p.isValid?.()) continue;
    if (isSpectator(p)) continue;
    const d2 = distSq3(loc, p.location);
    if (d2 < bestSq) { bestSq = d2; best = p; }
  }
  return best ? { entity: best, distSq: bestSq } : null;
}

function findStormTarget(dragon) {
  const players = cache.players || [];
  if (!players.length) return null;

  const dLoc = dragon.location;
  const dim = dragon.dimension;
  if (!dim) return null;

  let best = null;

  for (const p of players) {
    if (!p || !p.isValid?.() || isSpectator(p) || !amuletPlayers.has(p.id)) continue;
    const d2 = distSq3(dLoc, p.location);
    if (!best || d2 < best.distSq) best = { entity: p, distSq: d2 };
  }

  if (!best) {
    try {
      const items = dim.getEntities({ type: "item", location: dLoc, maxDistance: 160 });
      for (const it of items) {
        if (!isAmuletItemEntity(it)) continue;
        const d2 = distSq3(dLoc, it.location);
        if (!best || d2 < best.distSq) best = { entity: it, distSq: d2 };
      }
    } catch {}
  }

  return best || findNearestPlayer(dragon);
}

system.runInterval(() => {
  const players = cache.players || [];
  amuletPlayers.clear();
  for (const p of players) {
    if (!p?.isValid?.() || isSpectator(p)) continue;
    if (playerHasAmulet(p)) amuletPlayers.add(p.id);
  }
}, AMULET_SCAN_TICKS);

// ======================================================
//            4) MAIN LOOP: WAVE + ROAM + PURSUE
// ======================================================

system.runInterval(() => {
  const dragons = cache.dragons || [];
  
  if (dragons.length === 0) {
    if (targetCache.size) targetCache.clear();
    if (stalkCooldowns.size) stalkCooldowns.clear();
    if (obstructionCache.size) obstructionCache.clear();
    return;
  }

  const players = cache.players || [];
  if (!players.length) {
    t += TIME_SCALE;
    return;
  }

  const moving = [];
  const aliveDragonIds = new Set();

  // Main storm dragons (exclude management variants) + exclude s_l/s_r (handled above)
  for (const e of (cache.dragons || [])) {
    if (!e || !e.isValid?.()) continue;
    aliveDragonIds.add(e.id);
    if (e.hasTag?.("s_l") || e.hasTag?.("s_r")) continue;
    if(getSkinId(e)===10) continue;

    try {
      const variant = e.getComponent("minecraft:variant")?.value;
      
      if (![0, 13, 14, 15].includes(variant)) {
        moving.push(e);
      }
    } catch (err) {
        // variant check failed, skip this dragon
    }
  }



  if (!moving.length) {
    t += TIME_SCALE;
    return;
  }

  const tt = t;

  // wave composite (same as your old)
  const wave1 =
    Math.sin(tt / (10 * STRETCH + Math.sin(tt / (80 * STRETCH)) * (5 * STRETCH))) *
    (10 + Math.sin(tt / (45 * STRETCH)) * 8);
  const wave2 =
    Math.sin(tt / (25 * STRETCH + Math.sin(tt / (120 * STRETCH)) * (10 * STRETCH))) *
    (20 + Math.sin(tt / (70 * STRETCH)) * 12);
  const wave3 =
    Math.sin(tt / (60 * STRETCH + Math.sin(tt / (200 * STRETCH)) * (25 * STRETCH))) *
    (15 + Math.sin(tt / (90 * STRETCH)) * 6);

  const waveNumber = wave1 + wave2 + wave3;

  for (const mover of moving) {
    if (!mover || !mover.isValid?.()) continue;
    if(getSkinId(mover)===10) continue;

    if (!spawnTimes.has(mover)) spawnTimes.set(mover, system.currentTick);
    const spawnTick = spawnTimes.get(mover);
    const waveAllowed = (system.currentTick - spawnTick) >= IMMUNE_TICKS;

    const isStormDragon = mover.typeId === "minecraft:ender_dragon";

    // pick target
    const targetInfo = isStormDragon
      ? resolveCachedTarget(mover, findStormTarget)
      : resolveCachedTarget(mover, findNearestPlayer);

    if (!targetInfo) {
         continue;
    }

    const target = targetInfo.entity;
    const mLoc = mover.location;
    const tLoc = target.location;

    // DYNAMIC STOP DISTANCE
    const currentStopDist = STOP_DISTANCE;

    // IMPORTANT FIX: STOP_DISTANCE now works in XZ only 
    const d2xz = distSqXZ(mLoc, tLoc);
    const distXZ = Math.sqrt(d2xz);

    // Orbit direction: changes periodically for unpredictability
    // Define BEFORE the if so it's available for both approach AND roam sections
    // Change direction every 60-120 seconds (1200-2400 ticks) using 1800 ticks as middle ground

    const rot = mover.getRotation();
    const pitch = rot.x;
    const currentYaw = rot.y;

    // --- AI INTEGRATION: THE MOCKING STARE & TACTICAL TAUNTS ---
    const aiAction = mover.getDynamicProperty("q_last_action") ?? 0;
    
    // THROLLED OBSTRUCTION CHECK (Optimization)
    // Only raycast every 10 ticks, use cache in between.
    let isStalking = obstructionCache.get(mover.id) ?? false;

    if (system.currentTick % 10 === 0) {
        let newStalking = false;
        // Check for "Hiding" (Obstructed View)
        if (isStormDragon && distXZ < 80) {
            const headPos = { x: mLoc.x, y: mLoc.y + 5, z: mLoc.z };
            const targetPos = { x: tLoc.x, y: tLoc.y + 1, z: tLoc.z };
            const dx = targetPos.x - headPos.x;
            const dy = targetPos.y - headPos.y;
            const dz = targetPos.z - headPos.z;
            const len = Math.sqrt(dx*dx + dy*dy + dz*dz);
            
            if (len > 0) {
                 const dir = { x: dx/len, y: dy/len, z: dz/len };
                 // Raycast to check for obstruction
                 const hit = mover.dimension.getBlockFromRay(headPos, dir, { maxDistance: len, includeLiquidBlocks: false, includePassableBlocks: false });
                 
                 // If we hit a block, the player is HIDING behind it
                 if (hit) {
                     newStalking = true; // Focus on this spot (Slow turn speed)
                     
                     const nextStalk = stalkCooldowns.get(mover.id) ?? 0;
                     if (system.currentTick >= nextStalk) {
                         try {
                             // Explode the cover!
                             mover.dimension.createExplosion(hit.block.location, 4, { breaksBlocks: true, source: mover });
                         } catch {}
                         stalkCooldowns.set(mover.id, system.currentTick + 80); // 4 seconds cooldown
                     }
                 }
            }
        }
        isStalking = newStalking;
        obstructionCache.set(mover.id, isStalking);
    }

    // face toward target normally + AI Bias
    let faceYaw = yawToTarget(mLoc, tLoc);
    faceYaw += (StormAI.currentRotationBias ?? 0);

    // smooth rotation (mass-aware + AI Alertness)
    let baseRot = ROTATION_SPEED;

    // Step 1 — Compute inertia factor
    let zScale = 0;
    try{
      zScale = (mover.getProperty("decayed:proc_scale_z") ?? 0) | 0;
    }catch{}

    const inertia = 1 / (1 + zScale * 0.001); // 0.04 controls mass growth

    // Step 2 — Apply to turnSpeed (alertness also obeys mass)
    let turnSpeed = (ROTATION_SPEED + ((StormAI.alertness ?? 0) * 0.15)) * inertia;

    const newYaw = stepYaw(currentYaw, faceYaw, turnSpeed);

    // Step 3 — Apply to wave drift (ambient rotational drift slows with mass)
    const wavedYaw = waveAllowed 
      ? (newYaw + waveNumber * 0.0002 * inertia)
      : newYaw;

    // Rage (storm dragon only): hard chase if far
    const isRaging = isStormDragon && mover.hasTag?.("rage");
    if (isRaging && distXZ > RAGE_STOP_DISTANCE) {
      const yawRad = (wavedYaw * Math.PI) / 180;
      const dirX = -Math.sin(yawRad);
      const dirZ = Math.cos(yawRad);

      const rageMove = MOVE_AMOUNT * 1.3;

      try {
        mover.teleport(
          { x: mLoc.x + dirX * rageMove, y: mLoc.y, z: mLoc.z + dirZ * rageMove },
          { rotation: { x: pitch, y: wavedYaw }, keepVelocity: true }
        );
      } catch {}
      continue;
    }

    // Orbit direction: changes periodically for unpredictability
    // DEFINE OUTSIDE the if so it's available for both approach AND roam sections
    // Change direction every 90 seconds (1800 ticks)
    const orbitWave = Math.sin(system.currentTick / 1800 + hash01(mover.id + "_orbit_dir") * Math.PI * 2);
    const orbitDir = orbitWave > 0 ? 1 : -1;

    // ---------------------------------------
    // OUTSIDE STOP_DISTANCE: approach
    // ---------------------------------------
    if (distXZ > currentStopDist) {
      // FORCE CHASE if target is too far, ignoring AI Stalking
      const forceChase = distXZ > 320;

      if (isStalking && !forceChase) {
          // DRILL MODE: If we are stalking (obstructed), STOP moving to drill deep.
          // Only creep if we are just positioning/glaring but not actively drilling cover.
          // For now, let's HOLD POSITION to ensure we breach the cave roof.
          
          try { 
              // Just rotate, don't move position
              mover.teleport(
                mLoc, 
                { rotation: { x: pitch, y: wavedYaw }, keepVelocity: true }
              );
          } catch {}
          continue;
      }

      let scale = (distXZ - currentStopDist) / (MAX_DISTANCE - currentStopDist);
      scale = clamp(scale, 0, 1);

      // Vertical Hover Control (Altimeter)
      // Aim to be ~12 blocks above the target for optimal beam usage
      const targetY = tLoc.y + 12;
      const dy = targetY - mLoc.y;
      // Only move UP, never descend (no negative vertical movement)
      const moveY = Math.max(0, clamp(dy * 0.05, -0.4, 0.4));

      // --- emergent roam + PURSUIT OFFSET (SEPARATED) ---
      // Vector toward target (normalized)
      const dx = tLoc.x - mLoc.x;
      const dz = tLoc.z - mLoc.z;
      const distXZ_roam = Math.hypot(dx, dz) || 1;
      const vx = dx / distXZ_roam;
      const vz = dz / distXZ_roam;

      // Perpendicular (lateral) vector
      const lx = -vz;
      const lz = vx;

      // Roam factor: full range
      const roamFactor = Math.max(0, 1 - distXZ_roam / MAX_DISTANCE);

      // Smooth oscillation with better frequency
      const wave = Math.sin(system.currentTick / 14 + hash01(mover.id) * Math.PI * 2);

      // Blend forward + lateral movement
      const move = MOVE_AMOUNT * scale;
      const forwardWeight = 1 - roamFactor * 0.7;
      const lateralWeight = roamFactor * 1.2 * wave;

      // Forward movement vector
      const fwdX = vx * move * forwardWeight;
      const fwdZ = vz * move * forwardWeight;

      // Lateral movement vector
      const lateralX = lx * move * lateralWeight;
      const lateralZ = lz * move * lateralWeight;

      // Combined movement
      const moveX = fwdX + lateralX;
      const moveZ = fwdZ + lateralZ;

      // PURSUIT OFFSET with counterclockwise support
      // Left/Right offset (lateral)
      // Much slower rotation (6000 ticks = ~5 minutes per full cycle)
      const pursuitWave = Math.sin(system.currentTick / 3000 + hash01(mover.id + "_pursuit") * Math.PI * 2);
      const pursuitOffsetX = lx * 0.12 * pursuitWave * orbitDir;
      const pursuitOffsetZ = lz * 0.12 * pursuitWave * orbitDir;

      const finalMoveX = moveX + pursuitOffsetX;
      const finalMoveZ = moveZ + pursuitOffsetZ;

      if (Math.sqrt(finalMoveX * finalMoveX + finalMoveZ * finalMoveZ) > 0.001 || Math.abs(moveY) > 0.01) {
        try {
          mover.teleport(
            { x: mLoc.x + finalMoveX, y: mLoc.y + moveY, z: mLoc.z + finalMoveZ },
            { rotation: { x: pitch, y: wavedYaw }, keepVelocity: false }
          );
        } catch {}
      } else {
        try { mover.setRotation({ x: pitch, y: wavedYaw }); } catch {}
      }

      continue;
    }

    // ---------------------------------------
    // INSIDE STOP_DISTANCE: ROAM / ORBIT AROUND TARGET
    // ---------------------------------------
    // radial from target -> mover
    const rx = mLoc.x - tLoc.x;
    const rz = mLoc.z - tLoc.z;
    const rLen = Math.hypot(rx, rz) || 1;
    const rnx = rx / rLen;
    const rnz = rz / rLen;

    // tangent (clockwise/counter depends on dynamic wave for unpredictability)
    // Periodically switches direction to make orbiting less predictable
    // Note: orbitWave and orbitDir already defined above in approach section
    const tx = -rnz * orbitDir;
    const tz = rnx * orbitDir;

    // radial correction to keep it near ROAM_RADIUS (prevents “sticking”)
    const radialErr=distXZ-ROAM_RADIUS;
    const corr=radialErr>0?clamp(-radialErr*ROAM_RADIAL_CORR,-0.25,0):0; // only pull inward if too far
    const stepX=tx*ROAM_SPEED+rnx*corr;
    const stepZ=tz*ROAM_SPEED+rnz*corr;

    try {
      // keep facing the target while orbiting
      mover.teleport(
        { x: mLoc.x + stepX, y: mLoc.y, z: mLoc.z + stepZ },
        { rotation: { x: pitch, y: wavedYaw }, keepVelocity: false }
      );
    } catch {}
  }

  // prevent cache ballooning
  if (targetCache.size > 256 && system.currentTick % 200 === 0) targetCache.clear();

  for (const id of targetCache.keys()) if (!aliveDragonIds.has(id)) targetCache.delete(id);
  for (const id of stalkCooldowns.keys()) if (!aliveDragonIds.has(id)) stalkCooldowns.delete(id);
  for (const id of obstructionCache.keys()) if (!aliveDragonIds.has(id)) obstructionCache.delete(id);

  t += TIME_SCALE;
}, PURSUE_TICK_INTERVAL);
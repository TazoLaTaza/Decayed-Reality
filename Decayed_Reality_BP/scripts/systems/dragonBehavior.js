import { system } from "@minecraft/server";
import { cache } from "./cache";
import { StormAI } from "./stormAI.js";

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

// ======================================================
//         1) s_l / s_r SEVERED DRAGONS ORBIT (FIXED)
// ======================================================

const SIDE_TICK_INTERVAL = 2;

// amplitudes are fine; keep “alive” but not chaotic
const SIDE_AMP = { x: 10, y: 3.5, z: 10 };

// IMPORTANT FIX: the old file had a broken Y frequency (way too high).
// These are tuned to be slow/smooth and deterministic per dragon id.
function getSideOrbitState(dragon) {
  let st = sideOrbitState.get(dragon);
  if (st) return st;

  const r = hash01(dragon.id + "_side");
  const r2 = hash01(dragon.id + "_side2");
  const r3 = hash01(dragon.id + "_side3");

  // small frequencies
  const fx = 0.006 + r * 0.006;
  const fy = 0.004 + r2 * 0.004; // FIXED (was crazy fast)
  const fz = 0.006 + r3 * 0.006;

  st = { px: r * 10, py: r2 * 10, pz: r3 * 10, fx, fy, fz };
  sideOrbitState.set(dragon, st);
  return st;
}

const sideOrbitState = new WeakMap();

system.runInterval(() => {
  const dragons = cache.dragons || [];
  if (!dragons.length) return;

  const rightBase = (cache.s_r2 && cache.s_r2[0]) ? cache.s_r2[0] : null;
  const leftBase  = (cache.s_l2 && cache.s_l2[0]) ? cache.s_l2[0] : null;
  const facingEnt = (cache.directionHelpers && cache.directionHelpers[0]) ? cache.directionHelpers[0] : null;

  for (const d of dragons) {
    if (!d || !d.isValid?.()) continue;

    // only handle severed side dragons here
    const isR = d.hasTag?.("s_r");
    const isL = d.hasTag?.("s_l");
    if (!isR && !isL) continue;

    // skip states that should not be controlled
    if (d.hasTag("devour") || d.hasTag("splitted") || d.hasTag("rage")) continue;

    const originEnt = isR ? rightBase : leftBase;
    if (!originEnt || !originEnt.isValid?.()) continue;

    const st = getSideOrbitState(d);
    const ox = Math.sin(st.px) * SIDE_AMP.x;
    const oy = Math.sin(st.py) * SIDE_AMP.y;
    const oz = Math.sin(st.pz) * SIDE_AMP.z;

    const origin = originEnt.location;
    const targetPos = { x: origin.x + ox, y: origin.y + oy, z: origin.z + oz };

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

// ======================================================
//                 2) WAVE MOTION (UNIFIED)
//   (applied only to main storm + commanded w/ marks)
// ======================================================

const ROT_FACTOR = 0.07;
const STRETCH = 6;
const TIME_SCALE = 0.5;
const IMMUNE_TICKS = 20 * 20; // keep the “don’t distort right after spawn” behavior

let t = 0;
const spawnTimes = new WeakMap();

// ======================================================
//              3) TARGETING + ROAMING LOGIC
// ======================================================

const TARGET_CACHE_TICKS = 20;
const targetCache = new Map();
const stalkCooldowns = new Map(); // entityId -> nextTick
const obstructionCache = new Map(); // entityId -> boolean (isStalking)

const MAX_DISTANCE = 90;
const STOP_DISTANCE = 50;           // IMPORTANT: now enforced in XZ plane
const ROAM_RADIUS = 44;             // orbit radius inside stop distance
const ROAM_SPEED = 0.22;            // tangential speed
const ROAM_RADIAL_CORR = 0.03;      // how strongly it “snaps” back to ROAM_RADIUS
const MOVE_AMOUNT = 0.36;
const ROTATION_SPEED = 0.7;         // degrees per tick
const PURSUE_TICK_INTERVAL = 2;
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

function findNearestPlayer(entity) {
  const players = cache.players || [];
  if (!players.length) return null;

  const loc = entity.location;
  let best = null;
  let bestSq = Infinity;

  for (const p of players) {
    if (!p || !p.isValid?.()) continue;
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

  // 1) players holding amulet
  for (const p of players) {
    if (!p || !p.isValid?.()) continue;
    if (!playerHasAmulet(p)) continue;
    const d2 = distSq3(dLoc, p.location);
    if (!best || d2 < best.distSq) best = { entity: p, distSq: d2 };
  }

  // 2) dropped amulet item entities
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

  // 3) fallback: nearest player
  return best || findNearestPlayer(dragon);
}

// ======================================================
//            4) MAIN LOOP: WAVE + ROAM + PURSUE
// ======================================================

system.runInterval(() => {
  const players = cache.players || [];
  if (!players.length) {
    t += TIME_SCALE;
    return;
  }

  const moving = [];

  // Main storm dragons (exclude management variants) + exclude s_l/s_r (handled above)
  for (const e of (cache.dragons || [])) {
    if (!e || !e.isValid?.()) continue;
    if (e.hasTag?.("s_l") || e.hasTag?.("s_r")) continue;

    try {
      const variant = e.getComponent("minecraft:variant")?.value;
      if (![0, 13, 14, 15].includes(variant)) moving.push(e);
    } catch {}
  }

  // Commanded withers: apply this behavior to ALL variants now (Unified AI)
  for (const w of (cache.commandedWithers || [])) {
    if (!w || !w.isValid?.()) continue;
    moving.push(w);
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

    if (!spawnTimes.has(mover)) spawnTimes.set(mover, system.currentTick);
    const spawnTick = spawnTimes.get(mover);
    const waveAllowed = (system.currentTick - spawnTick) >= IMMUNE_TICKS;

    const isStormDragon = mover.typeId === "minecraft:ender_dragon";

    // pick target
    const targetInfo = isStormDragon
      ? resolveCachedTarget(mover, findStormTarget)
      : resolveCachedTarget(mover, findNearestPlayer);

    if (!targetInfo) continue;

    const target = targetInfo.entity;
    const mLoc = mover.location;
    const tLoc = target.location;

    // DYNAMIC STOP DISTANCE
    // Commanded Withers (Lesser) need to get closer to be threatening
    const isCommanded = mover.typeId === "decayed:commanded_wither";
    const currentStopDist = isCommanded ? 25 : STOP_DISTANCE;

    // IMPORTANT FIX: STOP_DISTANCE now works in XZ only (vertical won’t break it)
    const d2xz = distSqXZ(mLoc, tLoc);
    const distXZ = Math.sqrt(d2xz);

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
                         let msgs = [];
                         
                         // MOOD-BASED DIALOGUE
                         if (aiAction === 0) { // AGGRESSIVE (Rage)
                             msgs = [
                                 "§c[STATUS: ENRAGED]",
                                 "§c[PRIORITY: KILL]",
                                 "§c[HUNTING]",
                                 "§c[ROAR]",
                                 "§c[NO_ESCAPE]",
                                 "§c[EAT]",
                                 "§c[DESTROY]",
                                 "§c[DIE]"
                             ];
                         } else if (aiAction === 1) { // DEFENSIVE (Superiority)
                             msgs = [
                                 "§c[STATUS: OBSERVING]",
                                 "§c[ANALYSIS: PATHETIC]",
                                 "§c[WAITING]",
                                 "§c[ACTIVE...HUNGRY]",
                                 "§c[QUERY: TIRED?]",
                                 "§c[CALCULATING_ODDS]",
                                 "§c[PREDICTABLE]"
                             ];
                         } else { // SIEGE (Cold Logic / Default)
                             msgs = [
                                 "§c[STATUS: CALCULATING]",
                                 "§c[DETECTED: COWARDICE]", 
                                 "§c[GET_OVER_HERE: TRUE]",
                                 "§c[ERROR: OBSTRUCTION_FOUND]",
                                 "§c[EXECUTE: ERASE_COVER]",
                                 "§c[QUERY: WHY_HIDE?]",
                                 "§c[SYSTEM: TARGET_LOCKED]",
                                 "§c[COMMAND: DELETE_BLOCKS]",
                                 "§c[UPSET]",
                                 "§c[GLARE]",
                                 "§c[DISAPPOINTED]",
                                 "§c[QUERY: IF_ETERNAL_WHY_RUN?]",
                                 "§c[LOGIC: FUTILITY_DETECTED]",
                                 "§c[ANALYSIS: RESISTANCE_INEVITABLE]"
                             ];
                         }
    
                         const msg = msgs[Math.floor(Math.random() * msgs.length)];
                         try {
                             // Only send message if fairly close, to avoid spamming whole server
                             if (distXZ < 60) {
                                target.sendMessage(msg);
                                target.playSound("mob.wither_storm.state_change_distant");
                             }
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

    // smooth rotation (Slow if Stalking, otherwise AI Alertness)
    let turnSpeed = ROTATION_SPEED + ((StormAI.alertness ?? 0) * 1.5);
    
    if (isStalking) {
        turnSpeed = 0.15;
    }

    const newYaw = stepYaw(currentYaw, faceYaw, turnSpeed);

    // wave adds subtle yaw drift (only after immune period)
    const wavedYaw = waveAllowed ? (newYaw + waveNumber * 0.0002) : newYaw;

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

    // ---------------------------------------
    // OUTSIDE STOP_DISTANCE: approach
    // ---------------------------------------
    if (distXZ > currentStopDist) {
      // FORCE CHASE if target is too far, ignoring AI Stalking
      const forceChase = distXZ > 120;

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
      const moveY = clamp(dy * 0.05, -0.4, 0.4); // Smooth rise/fall

      const move = MOVE_AMOUNT * scale;
      if (move > 0.001 || Math.abs(moveY) > 0.01) {
        const yawRad = (wavedYaw * Math.PI) / 180;
        const dirX = -Math.sin(yawRad);
        const dirZ = Math.cos(yawRad);

        try {
          mover.teleport(
            { x: mLoc.x + dirX * move, y: mLoc.y + moveY, z: mLoc.z + dirZ * move },
            { rotation: { x: pitch, y: wavedYaw }, keepVelocity: true }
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

    // tangent (clockwise/counter depends on id)
    const orbitDir = (hash01(mover.id + "_orbit") > 0.5) ? 1 : -1;
    const tx = -rnz * orbitDir;
    const tz = rnx * orbitDir;

    // radial correction to keep it near ROAM_RADIUS (prevents “sticking”)
    const radialErr = distXZ - ROAM_RADIUS;
    const corr = clamp(-radialErr * ROAM_RADIAL_CORR, -0.25, 0.25);

    const stepX = tx * ROAM_SPEED + rnx * corr;
    const stepZ = tz * ROAM_SPEED + rnz * corr;

    try {
      // keep facing the target while orbiting
      mover.teleport(
        { x: mLoc.x + stepX, y: mLoc.y, z: mLoc.z + stepZ },
        { rotation: { x: pitch, y: wavedYaw }, keepVelocity: true }
      );
    } catch {}
  }

  // prevent cache ballooning
  if (targetCache.size > 256 && system.currentTick % 200 === 0) targetCache.clear();

  t += TIME_SCALE;
}, PURSUE_TICK_INTERVAL);
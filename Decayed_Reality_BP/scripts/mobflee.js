
import { world, system } from "@minecraft/server";

/*
  Optimized & hardened flee system
  - caches threats and mobs every CACHE_TICKS
  - processes only mobs inside a threat radius
  - separates dragon & commanded_wither scaling
  - guards against invalid/despawned entities (no more InvalidActorError)
  - lower tick-rate and per-mob obstacle checks to save CPU
*/

// ---------------------- CONFIG ----------------------
const TICK_RATE = 4; // run every 4 ticks (~0.2s)
const CACHE_TICKS = 50; // refresh caches every 50 ticks (~2.5s)

const BASE_FLEE_STRENGTH = 0.25;
const RANDOM_SWAY = 0.15;
const RANDOM_OFFSET_STRENGTH = 0.25;

const GRAVITY_FIX = -0.20;
const FALL_SPEED = -0.45;

// Base detection radii (scaled by variant)
const BASE_RADIUS_DRAGON = 100;
const BASE_RADIUS_WITHER = 35;

// Base flee distance random range (before variant scaling)
const FLEE_DISTANCE_MIN = 55;
const FLEE_DISTANCE_MAX = 70;

// flying mobs 
const FLYING_MOBS = new Set([
  "minecraft:phantom", "minecraft:bat", "minecraft:allay",
  "minecraft:vex", "minecraft:parrot", "minecraft:bee", "minecraft:ghast"
]);

// immune list 
const IMMUNE_MOBS = new Set([
  "minecraft:enderman", "minecraft:armor_stand",
  "minecraft:iron_golem", "minecraft:wolf", "minecraft:warden"
]);

// blocks to ignore for jump logic
const NON_SOLID = new Set([
  "minecraft:air", "minecraft:water", "minecraft:flowing_water",
  "minecraft:grass", "minecraft:short_grass", "minecraft:tall_grass",
  "minecraft:fern", "minecraft:large_fern", "minecraft:snow_layer",
  "minecraft:carpet", "minecraft:dandelion", "minecraft:poppy",
  "minecraft:red_flower", "minecraft:yellow_flower"
]);

// obstacle check freq
const OBSTACLE_CHECK_INTERVAL = 2; // main ticks

// dragon variants to ignore
const DRAGON_VARIANT_IGNORE = new Set([0, 13, 14, 15]);

// ---------------------- STATE / CACHES ----------------------
const fleeNoise = new Map();        // mobId -> { x, z }
const lastObstacleTick = new Map(); // mobId -> tick number
const lastDir = new Map();          // mobId -> { x, z } prev dir used to reduce clearVelocity calls

let cachedDragons = [];  // list of { id, location, variant, radius, entityRef }
let cachedWithers = [];  // list of { id, location, variant, radius, entityRef }
let cachedMobsAll = [];  // cached full mob list (refreshed every CACHE_TICKS)
let lastCacheTick = -999999;

// ---------------------- HELPERS ----------------------
// safe check for an entity being still valid
function isEntityValid(e) {
  if (!e) return false;
  try {
    // handle callable isValid() or boolean isValid
    if (typeof e.isValid === "function") return !!e.isValid();
    return !!e.isValid;
  } catch (err) {
    return false;
  }
}

// safe getter for location (returns null if invalid)
function tryGetLocation(e) {
  if (!isEntityValid(e)) return null;
  try {
    return e.location;
  } catch (err) {
    return null;
  }
}

// clamp util
function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

// ---------------------- CACHING ----------------------
function refreshThreatCaches(overworld) {
  cachedDragons = [];
  cachedWithers = [];

  try {
    const dragons = overworld.getEntities({ type: "minecraft:ender_dragon" });
    for (const d of dragons) {
      try {
        if (!isEntityValid(d)) continue;
        const variant = d.getComponent("minecraft:variant")?.value ?? 0;
        if (DRAGON_VARIANT_IGNORE.has(variant)) continue;
        const radius = BASE_RADIUS_DRAGON + variant * 3; // strong scaling
        const loc = tryGetLocation(d);
        if (!loc) continue;
        cachedDragons.push({ id: d.id, entityRef: d, location: loc, variant, radius });
      } catch (_) {}
    }
  } catch (_) {}

  try {
    const withers = overworld.getEntities({ type: "decayed:commanded_wither" });
    for (const w of withers) {
      try {
        if (!isEntityValid(w)) continue;
        const variant = w.getComponent("minecraft:mark_variant")?.value ?? 0;
        const radius = BASE_RADIUS_WITHER + variant * 0.5; // mild scaling
        const loc = tryGetLocation(w);
        if (!loc) continue;
        cachedWithers.push({ id: w.id, entityRef: w, location: loc, variant, radius });
      } catch (_) {}
    }
  } catch (_) {}
}

// ---------------------- FIND NEAREST THREAT (to a point) ----------------------
function findNearestThreatToPoint(point) {
  // returns { entityRef, type, radius, variant, location, dist } or null
  let best = null;
  // dragons
  for (const d of cachedDragons) {
    if (!isEntityValid(d.entityRef)) continue;
    const dx = point.x - d.location.x;
    const dy = point.y - d.location.y;
    const dz = point.z - d.location.z;
    const dsq = dx*dx + dy*dy + dz*dz;
    if (dsq <= d.radius * d.radius) {
      const dist = Math.sqrt(dsq);
      if (!best || dist < best.dist) {
        best = { entityRef: d.entityRef, type: "dragon", radius: d.radius, variant: d.variant, location: d.location, dist };
      }
    }
  }
  // withers
  for (const w of cachedWithers) {
    if (!isEntityValid(w.entityRef)) continue;
    const dx = point.x - w.location.x;
    const dy = point.y - w.location.y;
    const dz = point.z - w.location.z;
    const dsq = dx*dx + dy*dy + dz*dz;
    if (dsq <= w.radius * w.radius) {
      const dist = Math.sqrt(dsq);
      if (!best || dist < best.dist) {
        best = { entityRef: w.entityRef, type: "wither", radius: w.radius, variant: w.variant, location: w.location, dist };
      }
    }
  }
  return best;
}

// ---------------------- PROCESS THREAT ----------------------
function processThreat(overworld, threatInfo, tick) {
  if (!threatInfo || !threatInfo.location || !isEntityValid(threatInfo.entityRef)) return;

  const threatLoc = threatInfo.location;
  const threatRadius = Math.max(1, threatInfo.radius | 0);

  // Query only mobs near this threat
  let nearbyMobs = [];
  try {
    nearbyMobs = overworld.getEntities({
      families: ["mob"],
      location: threatLoc,
      maxDistance: Math.floor(threatRadius)
    });
  } catch (_) {
    nearbyMobs = [];
  }

  if (!nearbyMobs || nearbyMobs.length === 0) return;

  for (const mob of nearbyMobs) {
    // Wrap each mob processing to avoid one failure stopping the loop
    try {
      if (!isEntityValid(mob)) continue;
      if (IMMUNE_MOBS.has(mob.typeId)) continue;

      const mLoc = tryGetLocation(mob);
      if (!mLoc) continue;

      // distance to threat
      const dx = mLoc.x - threatLoc.x;
      const dy = mLoc.y - threatLoc.y;
      const dz = mLoc.z - threatLoc.z;
      const distSq = dx*dx + dy*dy + dz*dz;
      const dist = Math.sqrt(distSq);

      if (dist > threatRadius) continue; // safety

      // direction away from threat (horizontal)
      let dirx = (mLoc.x - threatLoc.x) / (dist || 1);
      let dirz = (mLoc.z - threatLoc.z) / (dist || 1);

      // per-mob permanent noise
      let noise = fleeNoise.get(mob.id);
      if (!noise) {
        noise = { x: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH, z: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH };
        fleeNoise.set(mob.id, noise);
      }
      dirx += noise.x; dirz += noise.z;

      // random wiggle
      dirx += (Math.random() - 0.5) * RANDOM_SWAY;
      dirz += (Math.random() - 0.5) * RANDOM_SWAY;

      // normalize
      const norm = Math.sqrt(dirx*dirx + dirz*dirz) || 1;
      dirx /= norm; dirz /= norm;

      // dynamic flee distance scaled by variant
      const baseFlee = FLEE_DISTANCE_MIN + Math.random() * (FLEE_DISTANCE_MAX - FLEE_DISTANCE_MIN);
      let FLEE_DISTANCE = baseFlee;
      if (threatInfo.type === "dragon") {
        const variant = threatInfo.variant ?? 0;
        FLEE_DISTANCE = baseFlee + variant * 2; // strong scaling for dragon
      } else if (threatInfo.type === "wither") {
        const variant = threatInfo.variant ?? 0;
        FLEE_DISTANCE = baseFlee + variant * 0.5; // mild scaling for wither
      }

      if (dist >= FLEE_DISTANCE) continue; // already far enough

      // vertical & obstacle logic
      const isFlying = FLYING_MOBS.has(mob.typeId);
      let vertical = isFlying ? 0 : GRAVITY_FIX;

      // do occasional block checks
      const mobLast = lastObstacleTick.get(mob.id) ?? -999999;
      if (!isFlying && (tick - mobLast) >= OBSTACLE_CHECK_INTERVAL) {
        lastObstacleTick.set(mob.id, tick);
        try {
          const forwardPos = { x: mLoc.x + dirx * 0.6, y: mLoc.y, z: mLoc.z + dirz * 0.6 };
          const frontBlock = overworld.getBlock(forwardPos);
          const frontAbove = overworld.getBlock({ x: forwardPos.x, y: forwardPos.y + 1, z: forwardPos.z });
          const blockBelow = overworld.getBlock({ x: Math.floor(mLoc.x), y: Math.floor(mLoc.y) - 1, z: Math.floor(mLoc.z) });

          const isJumpWorthy = frontBlock && !NON_SOLID.has(frontBlock.typeId) && frontAbove && frontAbove.typeId === "minecraft:air";
          if (isJumpWorthy) vertical = 0.37;
          if (!blockBelow || blockBelow.typeId === "minecraft:air") vertical = FALL_SPEED;
        } catch (_) {}
      } else if (isFlying) {
        // flying mobs move upward a bit to avoid ground threats
        vertical = clamp(0.12 + (Math.random() - 0.5) * 0.05, 0, 0.35);
      }

      // only clear velocity if direction changed a lot
      const prev = lastDir.get(mob.id);
      const requiresClear = !prev || Math.abs(prev.x - dirx) > 0.35 || Math.abs(prev.z - dirz) > 0.35;
      if (requiresClear) {
        try { mob.clearVelocity(); } catch (_) {}
        lastDir.set(mob.id, { x: dirx, z: dirz });
      }

      // apply impulse and rotation, guarded
      try {
        mob.applyImpulse({ x: dirx * BASE_FLEE_STRENGTH, y: vertical, z: dirz * BASE_FLEE_STRENGTH });
        const yaw = Math.atan2(-dirx, dirz) * (180 / Math.PI);
        mob.setRotation({ x: mob.getRotation().x, y: yaw });
      } catch (_) {
        // some entities reject impulses, ignore safely
      }

    } catch (errMob) {
      // don't allow one mob to break the whole process
      try { console.warn("mobflee: mob processing error:", errMob?.message ?? errMob); } catch (_) {}
      continue;
    }
  }
}

// ---------------------- MAIN INTERVAL ----------------------
system.runInterval(() => {
  const overworld = world.getDimension("overworld");
  if (!overworld) return;

  const tick = system.currentTick;

  // refresh caches periodically
  if (tick - lastCacheTick >= CACHE_TICKS) {
    lastCacheTick = tick;
    refreshThreatCaches(overworld);
    // cache mobs list (sample) for center calculation only
    try {
      cachedMobsAll = overworld.getEntities({ families: ["mob"] });
    } catch (_) {
      cachedMobsAll = [];
    }
  }

  // No threats -> nothing to do
  if ((cachedDragons.length === 0) && (cachedWithers.length === 0)) return;

  // compute approximate center of mobs for a stable single threat selection (cheap sample up to 40)
  let worldCenter = null;
  if (cachedMobsAll && cachedMobsAll.length) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let i = 0; i < cachedMobsAll.length && i < 40; i++) {
      const m = cachedMobsAll[i];
      if (!isEntityValid(m)) continue;
      const loc = tryGetLocation(m);
      if (!loc) continue;
      sx += loc.x; sy += loc.y; sz += loc.z; n++;
    }
    if (n) worldCenter = { x: sx / n, y: sy / n, z: sz / n };
  }

  // choose a global threat nearest to worldCenter (fast common-case)
  let globalThreat = null;
  if (worldCenter) {
    // find nearest cached threat to center
    let best = null;
    for (const d of cachedDragons) {
      if (!isEntityValid(d.entityRef)) continue;
      const dx = worldCenter.x - d.location.x;
      const dy = worldCenter.y - d.location.y;
      const dz = worldCenter.z - d.location.z;
      const dsq = dx*dx + dy*dy + dz*dz;
      if (!best || dsq < best.dsq) best = { kind: "dragon", entry: d, dsq };
    }
    for (const w of cachedWithers) {
      if (!isEntityValid(w.entityRef)) continue;
      const dx = worldCenter.x - w.location.x;
      const dy = worldCenter.y - w.location.y;
      const dz = worldCenter.z - w.location.z;
      const dsq = dx*dx + dy*dy + dz*dz;
      if (!best || dsq < best.dsq) best = { kind: "wither", entry: w, dsq };
    }
    if (best) {
      globalThreat = {
        entityRef: best.entry.entityRef,
        type: best.kind,
        radius: best.entry.radius,
        variant: best.entry.variant,
        location: best.entry.location
      };
    }
  }

  // If we have a globalThreat, process it; otherwise fallback to processing each cached threat individually
  if (globalThreat) {
    processThreat(overworld, globalThreat, tick);
  } else {
    for (const d of cachedDragons) {
      if (!isEntityValid(d.entityRef)) continue;
      processThreat(overworld, { entityRef: d.entityRef, type: "dragon", radius: d.radius, variant: d.variant, location: d.location }, tick);
    }
    for (const w of cachedWithers) {
      if (!isEntityValid(w.entityRef)) continue;
      processThreat(overworld, { entityRef: w.entityRef, type: "wither", radius: w.radius, variant: w.variant, location: w.location }, tick);
    }
  }

}, TICK_RATE);

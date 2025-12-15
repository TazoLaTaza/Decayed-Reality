import { world, system } from "@minecraft/server";

// ---------------------- CONFIG ----------------------
const TICK_RATE = 4; // run every 4 ticks (~0.2s)
const CACHE_TICKS = 50; // refresh threat list every 50 ticks (~2.5s)
const CLEANUP_TICKS = 600; // clean up maps every ~30s

const BASE_FLEE_STRENGTH = 0.35;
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


const FLYING_MOBS = new Set([
  "minecraft:phantom", "minecraft:bat", "minecraft:allay",
  "minecraft:vex", "minecraft:parrot", "minecraft:bee", "minecraft:ghast"
]);

 
const IMMUNE_MOBS = new Set([
  "minecraft:enderman", "minecraft:armor_stand", "decayed:thrown_elixir",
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
const OBSTACLE_CHECK_INTERVAL = 10; // check every ~0.5s

// dragon variants to ignore
const DRAGON_VARIANT_IGNORE = new Set([0, 13, 14, 15]);

// ---------------------- STATE / CACHES ----------------------
const fleeNoise = new Map();        // mobId -> { x, z }
const lastObstacleTick = new Map(); // mobId -> tick number
const lastDir = new Map();          // mobId -> { x, z } prev dir used to reduce clearVelocity calls

// Unified cache for threats
// Structure: { id, entityRef, type: "dragon"|"wither", variant, radiusMultiplier, baseRadius }
let cachedThreats = [];  
let lastCacheTick = -999999;
let lastCleanupTick = -999999;

// ---------------------- HELPERS ----------------------
function isEntityValid(e) {
  if (!e) return false;
  try {
    return typeof e.isValid === "function" ? e.isValid() : e.isValid;
  } catch (err) {
    return false;
  }
}

function tryGetLocation(e) {
  if (!isEntityValid(e)) return null;
  try {
    return e.location;
  } catch (err) {
    return null;
  }
}

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

// ---------------------- CACHING ----------------------
function refreshThreatCaches(overworld) {
  cachedThreats = [];

  // Cache Dragons
  try {
    const dragons = overworld.getEntities({ type: "minecraft:ender_dragon" });
    for (const d of dragons) {
      if (!isEntityValid(d)) continue;
      try {
        const variant = d.getComponent("minecraft:variant")?.value ?? 0;
        if (DRAGON_VARIANT_IGNORE.has(variant)) continue;
        
        cachedThreats.push({
          id: d.id,
          entityRef: d,
          type: "dragon",
          variant: variant,
          baseRadius: BASE_RADIUS_DRAGON,
          radiusScale: 3 // scaling factor for radius calculation
        });
      } catch (_) {}
    }
  } catch (_) {}

  // Cache Withers
  try {
    const withers = overworld.getEntities({ type: "decayed:commanded_wither" });
    for (const w of withers) {
      if (!isEntityValid(w)) continue;
      try {
        const variant = w.getComponent("minecraft:mark_variant")?.value ?? 0;
        
        cachedThreats.push({
          id: w.id,
          entityRef: w,
          type: "wither",
          variant: variant,
          baseRadius: BASE_RADIUS_WITHER,
          radiusScale: 0.5
        });
      } catch (_) {}
    }
  } catch (_) {}
}

function cleanupMaps() {
  // Clear data for invalid entities to prevent memory leaks
  for (const [id, _] of lastObstacleTick) {
    // If we can't easily check validity without the entity ref, 
    // we can rely on a simpler heuristic: clear entries older than X ticks?
    // But since we don't store timestamp in key, let's just do a full reset occasionally.
    // It's cheaper than checking world.getEntity(id).
  }
  // Hard reset of maps every cleanup cycle is acceptable for this use case
  fleeNoise.clear();
  lastObstacleTick.clear();
  lastDir.clear();
}

// ---------------------- LOGIC ----------------------
function processThreat(overworld, threat, tick) {
  if (!isEntityValid(threat.entityRef)) return;

  const threatLoc = tryGetLocation(threat.entityRef);
  if (!threatLoc) return;

  // Calculate dynamic radius
  // radius = base + variant * scale
  const threatRadius = threat.baseRadius + (threat.variant * threat.radiusScale);
  const threatRadiusSq = threatRadius * threatRadius;

  // Determine Flee Distance
  const baseFlee = FLEE_DISTANCE_MIN + Math.random() * (FLEE_DISTANCE_MAX - FLEE_DISTANCE_MIN);
  let fleeDistance = baseFlee;

  if (threat.type === "dragon") {
    // Triple the flee distance for the Wither Storm (ender dragon forms)
    fleeDistance = (baseFlee + threat.variant * 2) * 3;
  } else if (threat.type === "wither") {
    fleeDistance = baseFlee + threat.variant * 0.5;
  }

  let nearbyMobs = [];
  try {
    nearbyMobs = overworld.getEntities({
      families: ["mob"],
      location: threatLoc,
      maxDistance: threatRadius
    });
  } catch (_) {
    return;
  }

  for (const mob of nearbyMobs) {
    try {
      if (!isEntityValid(mob)) continue;
      if (IMMUNE_MOBS.has(mob.typeId)) continue;

      const mLoc = tryGetLocation(mob);
      if (!mLoc) continue;

      // Distance check
      const dx = mLoc.x - threatLoc.x;
      const dy = mLoc.y - threatLoc.y;
      const dz = mLoc.z - threatLoc.z;
      const distSq = dx*dx + dy*dy + dz*dz;
      
      if (distSq > threatRadiusSq) continue; // Should be handled by maxDistance, but double check

      const dist = Math.sqrt(distSq);
      if (dist >= fleeDistance) continue; // Already far enough

      // --- MOVEMENT LOGIC ---

      // Direction away
      let dirx = (mLoc.x - threatLoc.x) / (dist || 1);
      let dirz = (mLoc.z - threatLoc.z) / (dist || 1);

      // Noise/Jitter
      let noise = fleeNoise.get(mob.id);
      if (!noise) {
        noise = { 
          x: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH, 
          z: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH 
        };
        fleeNoise.set(mob.id, noise);
      }
      dirx += noise.x; 
      dirz += noise.z;

      // Random Sway
      dirx += (Math.random() - 0.5) * RANDOM_SWAY;
      dirz += (Math.random() - 0.5) * RANDOM_SWAY;

      // Normalize
      const norm = Math.sqrt(dirx*dirx + dirz*dirz) || 1;
      dirx /= norm; 
      dirz /= norm;

      // Vertical & Jump Logic
      const isFlying = FLYING_MOBS.has(mob.typeId);
      let vertical = isFlying ? 0 : GRAVITY_FIX;

      // STAGGERED OBSTACLE CHECK
      // Use mob ID string hash to stagger checks across ticks
      // This prevents all mobs from querying blocks on the exact same tick
      const mobIdHash = mob.id.charCodeAt(mob.id.length - 1); 
      const shouldCheck = !isFlying && ((tick + mobIdHash) % OBSTACLE_CHECK_INTERVAL === 0);
      
      if (shouldCheck) {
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
         vertical = clamp(0.12 + (Math.random() - 0.5) * 0.05, 0, 0.35);
      }

      // Smooth Velocity Updates
      const prev = lastDir.get(mob.id);
      // If direction changed significantly, clear velocity to prevent sliding/drifting issues
      const requiresClear = !prev || Math.abs(prev.x - dirx) > 0.35 || Math.abs(prev.z - dirz) > 0.35;
      
      if (requiresClear) {
        try { mob.clearVelocity(); } catch (_) {}
        lastDir.set(mob.id, { x: dirx, z: dirz });
      }

      // Apply Impulse
      try {
        mob.applyImpulse({ x: dirx * BASE_FLEE_STRENGTH, y: vertical, z: dirz * BASE_FLEE_STRENGTH });
        const yaw = Math.atan2(-dirx, dirz) * (180 / Math.PI);
        mob.setRotation({ x: mob.getRotation().x, y: yaw });
      } catch (_) {}

    } catch (errMob) {
      // safe fail
    }
  }
}

// ---------------------- MAIN INTERVAL ----------------------
system.runInterval(() => {
  const overworld = world.getDimension("overworld");
  if (!overworld) return;

  const tick = system.currentTick;

  // 1. Periodic Cache Refresh
  if (tick - lastCacheTick >= CACHE_TICKS) {
    lastCacheTick = tick;
    refreshThreatCaches(overworld);
  }

  // 2. Periodic Memory Cleanup
  if (tick - lastCleanupTick >= CLEANUP_TICKS) {
    lastCleanupTick = tick;
    cleanupMaps();
  }

  // 3. Early Exit if No Threats
  if (cachedThreats.length === 0) return;

  // 4. Process ONLY the first valid threat (Single Threat Optimization)
  // Since we assume only 1 active Wither Storm, we process index 0.
  // If we wanted to support multiple, we'd loop, but that adds overhead.
  processThreat(overworld, cachedThreats[0], tick);

}, TICK_RATE);
import { system, world } from "@minecraft/server";
import { overworld as getOW } from "./core/world.js";
import { cache } from "./systems/cache.js";

const TICK_RATE = 4;
const CACHE_TICKS = 50;
const CLEANUP_TICKS = 600;
const BASE_FLEE_STRENGTH = 0.35;
const RANDOM_SWAY = 0.15;
const RANDOM_OFFSET_STRENGTH = 0.25;
const GRAVITY_FIX = -0.2;
const FALL_SPEED = -0.45;
const BASE_RADIUS_DRAGON = 100;
const BASE_RADIUS_WITHER = 35;
const FLEE_DISTANCE_MIN = 55;
const FLEE_DISTANCE_MAX = 70;
const OBSTACLE_CHECK_INTERVAL = 20; // ⚡ Was 10 — doubled to halve block probes
const DRAGON_VARIANT_IGNORE = new Set([0, 13, 14, 15]);

const FLYING_MOBS = new Set(["minecraft:phantom", "minecraft:bat", "minecraft:allay", "minecraft:vex", "minecraft:parrot", "minecraft:bee", "minecraft:ghast"]);
const IMMUNE_MOBS = new Set(["minecraft:enderman", "minecraft:armor_stand", "decayed:thrown_elixir", "minecraft:happy_ghast", "minecraft:iron_golem", "minecraft:wolf", "minecraft:warden"]);
const NON_SOLID = new Set(["minecraft:air", "minecraft:water", "minecraft:flowing_water", "minecraft:grass", "minecraft:short_grass", "minecraft:tall_grass", "minecraft:fern", "minecraft:large_fern", "minecraft:snow_layer", "minecraft:carpet", "minecraft:dandelion", "minecraft:poppy", "minecraft:red_flower", "minecraft:yellow_flower"]);

const fleeNoise = new Map();
const lastDir = new Map();
let cachedThreats = [];
let lastCacheTick = -1;
let lastCleanupTick = -1;
// ⚡ Round-robin: process one threat per tick instead of all at once
let threatIndex = 0;

const isValid = e => { try { return !!e?.isValid; } catch { return false; } };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ⚡ Use centralized cache instead of own getEntities calls
function refreshThreatCaches() {
  cachedThreats = [];
  try {
    for (const d of (cache.dragons || [])) {
      if (!isValid(d)) continue;
      const variant = d.getComponent("minecraft:variant")?.value ?? 0;
      if (DRAGON_VARIANT_IGNORE.has(variant)) continue;
      cachedThreats.push({ entityRef: d, type: "dragon", variant, baseRadius: BASE_RADIUS_DRAGON, radiusScale: 3 });
    }
  } catch {}
  try {
    for (const w of (cache.commandedWithers || [])) {
      if (!isValid(w)) continue;
      const variant = w.getComponent("minecraft:mark_variant")?.value ?? 0;
      cachedThreats.push({ entityRef: w, type: "wither", variant, baseRadius: BASE_RADIUS_WITHER, radiusScale: 0.5 });
    }
  } catch {}
}

function cleanupMaps() {
  // ⚡ Simple size-based cleanup — no entity queries needed
  if (fleeNoise.size > 200) fleeNoise.clear();
  if (lastDir.size > 200) lastDir.clear();
}

function processThreat(threat, tick) {
  if (!isValid(threat.entityRef)) return;
  const threatLoc = threat.entityRef.location;
  const threatRadius = threat.baseRadius + (threat.variant * threat.radiusScale);
  const threatRadiusSq = threatRadius * threatRadius;

  const baseFlee = FLEE_DISTANCE_MIN + Math.random() * (FLEE_DISTANCE_MAX - FLEE_DISTANCE_MIN);
  const fleeDistance = threat.type === "dragon" ? (baseFlee + threat.variant * 2) * 3 : baseFlee + threat.variant * 0.5;
  const fleeDistanceSq = fleeDistance * fleeDistance;

  let nearbyMobs = [];
  try { nearbyMobs = getOW().getEntities({ families: ["mob"], location: threatLoc, maxDistance: threatRadius }); } catch { return; }

  for (const mob of nearbyMobs) {
    try {
      if (!isValid(mob) || IMMUNE_MOBS.has(mob.typeId)) continue;
      const mLoc = mob.location;
      const dx = mLoc.x - threatLoc.x, dy = mLoc.y - threatLoc.y, dz = mLoc.z - threatLoc.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > threatRadiusSq || distSq >= fleeDistanceSq) continue;

      const invDist = 1 / Math.sqrt(distSq || 1);
      let dirx = dx * invDist;
      let dirz = dz * invDist;

      let noise = fleeNoise.get(mob.id);
      if (!noise) {
        noise = { x: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH, z: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH };
        fleeNoise.set(mob.id, noise);
      }

      dirx += noise.x + (Math.random() - 0.5) * RANDOM_SWAY;
      dirz += noise.z + (Math.random() - 0.5) * RANDOM_SWAY;
      const inv = 1 / Math.sqrt(dirx * dirx + dirz * dirz || 1);
      dirx *= inv;
      dirz *= inv;

      const isFlying = FLYING_MOBS.has(mob.typeId);
      let vertical = isFlying ? clamp(0.12 + (Math.random() - 0.5) * 0.05, 0, 0.35) : GRAVITY_FIX;
      const hash = mob.id.charCodeAt(mob.id.length - 1) | 0;
      if (!isFlying && ((tick + hash) % OBSTACLE_CHECK_INTERVAL === 0)) {
        try {
          const fx = mLoc.x + dirx * 0.6, fz = mLoc.z + dirz * 0.6;
          const front = getOW().getBlock({ x: fx, y: mLoc.y, z: fz });
          if (front && !NON_SOLID.has(front.typeId)) vertical = 0.5;
        } catch {}
      }

      const prev = lastDir.get(mob.id);
      if (!prev || Math.abs(prev.x - dirx) > 0.35 || Math.abs(prev.z - dirz) > 0.35) {
        try { mob.clearVelocity(); } catch {}
        lastDir.set(mob.id, { x: dirx, z: dirz });
      }

      mob.applyImpulse({ x: dirx * BASE_FLEE_STRENGTH, y: vertical, z: dirz * BASE_FLEE_STRENGTH });
      if ((tick + hash) % 3 === 0) {
        const yaw = Math.atan2(-dirx, dirz) * (180 / Math.PI);
        mob.setRotation({ x: mob.getRotation().x, y: yaw });
      }
    } catch {}
  }
}

system.runInterval(() => {
  const tick = system.currentTick;
  if (tick - lastCacheTick >= CACHE_TICKS) { lastCacheTick = tick; refreshThreatCaches(); }
  if (tick - lastCleanupTick >= CLEANUP_TICKS) { lastCleanupTick = tick; cleanupMaps(); }
  if (!cachedThreats.length) return;

  // ⚡ Round-robin: process ONE threat per tick instead of always [0]
  threatIndex = threatIndex % cachedThreats.length;
  processThreat(cachedThreats[threatIndex], tick);
  threatIndex++;
}, TICK_RATE);

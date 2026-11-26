import { countRuntimeOperation } from "./core/RuntimePerformance.js";
import { reportCaughtError } from "./core/diagnostics.js";
import { scheduleInterval } from "./core/Scheduler.js";
import { system } from "@minecraft/server";
import type { Entity, VectorXZ } from "@minecraft/server";

import { cache } from "./clusters/cache.js";
import {stormTentacleClaimed,stormTentacleVictims} from "./systems/stormTentacleReservations.js";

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
const OBSTACLE_CHECK_INTERVAL = 20; // ticks between "is there a block in front" checks per mob
const DRAGON_VARIANT_IGNORE = new Set([0, 13, 14, 15]);

const FLYING_MOBS = new Set([
  "minecraft:phantom",
  "minecraft:bat",
  "minecraft:allay",
  "minecraft:vex",
  "minecraft:parrot",
  "minecraft:bee",
  "minecraft:ghast",
]);
const IMMUNE_MOBS = new Set([
  "minecraft:enderman",
  "minecraft:armor_stand",
  "decayed:thrown_elixir",
  "minecraft:happy_ghast",
  "minecraft:iron_golem",
  "minecraft:wolf",
  "minecraft:warden",
]);
const PASSIVE_WITHERED = new Set(["bee", "cat", "chicken", "cow", "mooshroom", "parrot", "pig", "villager"]);
export const canWitheredMobFlee = (entity: Entity): boolean =>
  !entity.typeId.startsWith("decayed:withered_") && !entity.typeId.startsWith("decayed:sickened_");
const NON_SOLID = new Set([
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:grass",
  "minecraft:short_grass",
  "minecraft:tall_grass",
  "minecraft:fern",
  "minecraft:large_fern",
  "minecraft:snow_layer",
  "minecraft:carpet",
  "minecraft:dandelion",
  "minecraft:poppy",
  "minecraft:red_flower",
  "minecraft:yellow_flower",
]);

interface Threat {
  entityRef: Entity;
  type: "dragon" | "wither";
  variant: number;
  baseRadius: number;
  radiusScale: number;
}
const fleeNoise = new Map<string, VectorXZ>();
const lastDir = new Map<string, VectorXZ>();
let cachedThreats: Threat[] = [];
let lastCacheTick = -1;
let lastCleanupTick = -1;
// next threat to handle, we only do one per run
let nextThreat = 0;

const isValid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("mobflee", "validate entity reference", error);
    return false;
  }
};
const clamp = (value: number, min: number, max: number): number =>
  value < min ? min : value > max ? max : value;

// build the threat list from the shared entity cache
function refreshThreatCaches(): void {
  cachedThreats = [];
  try {
    for (const d of cache.dragons || []) {
      if (!isValid(d)) continue;
      const variant = d.getComponent("minecraft:variant")?.value ?? 0;
      if (DRAGON_VARIANT_IGNORE.has(variant)) continue;
      cachedThreats.push({
        entityRef: d,
        type: "dragon",
        variant,
        baseRadius: BASE_RADIUS_DRAGON,
        radiusScale: 3,
      });
    }
  } catch (error) {
    reportCaughtError(
      "mobflee",
      'for (const d of (cache.dragons || [])) { if (!isValid(d)) continue; const variant = d.getComponent("minecraft:variant")?.value ?? 0; if (DRA at source line 46',
      error,
    );
  }
  try {
    for (const w of cache.commandedWithers || []) {
      if (!isValid(w)) continue;
      const variant = w.getComponent("minecraft:mark_variant")?.value ?? 0;
      cachedThreats.push({
        entityRef: w,
        type: "wither",
        variant,
        baseRadius: BASE_RADIUS_WITHER,
        radiusScale: 0.5,
      });
    }
  } catch (error) {
    reportCaughtError(
      "mobflee",
      'for (const w of (cache.commandedWithers || [])) { if (!isValid(w)) continue; const variant = w.getComponent("minecraft:mark_variant")?.value at source line 53',
      error,
    );
  }
}

function cleanupMaps(): void {
  // these maps only grow, so just wipe them once they get big
  if (fleeNoise.size > 200) fleeNoise.clear();
  if (lastDir.size > 200) lastDir.clear();
}

function processThreat(threat: Threat, tick: number): void {
  if (!isValid(threat.entityRef)) return;
  const threatLoc = threat.entityRef.location;
  const threatRadius = threat.baseRadius + threat.variant * threat.radiusScale;
  const threatRadiusSq = threatRadius * threatRadius;

  const baseFlee = FLEE_DISTANCE_MIN + Math.random() * (FLEE_DISTANCE_MAX - FLEE_DISTANCE_MIN);
  const fleeDistance =
    threat.type === "dragon" ? (baseFlee + threat.variant * 2) * 3 : baseFlee + threat.variant * 0.5;
  const fleeDistanceSq = fleeDistance * fleeDistance;

  let nearbyMobs: Entity[] = [];
  const dim = threat.entityRef.dimension;
  try {
    nearbyMobs =
      (countRuntimeOperation("entityQueries"),
      dim.getEntities({ families: ["mob"], location: threatLoc, maxDistance: threatRadius }));
  } catch (error) {
    reportCaughtError(
      "mobflee",
      'nearbyMobs = dim.getEntities({ families: ["mob"], location: threatLoc, maxDistance: threatRadius }); at source line 74',
      error,
    );
    return;
  }

  for (const mob of nearbyMobs) {
    try {
      if (
        !isValid(mob) ||
        IMMUNE_MOBS.has(mob.typeId) ||
        !canWitheredMobFlee(mob) ||
        stormTentacleClaimed(stormTentacleVictims, mob.id, "")
      )
        continue;
      const mLoc = mob.location;
      const dx = mLoc.x - threatLoc.x,
        dy = mLoc.y - threatLoc.y,
        dz = mLoc.z - threatLoc.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > threatRadiusSq || distSq >= fleeDistanceSq) continue;

      const invDist = 1 / Math.sqrt(distSq || 1);
      let dirx = dx * invDist;
      let dirz = dz * invDist;

      let noise = fleeNoise.get(mob.id);
      if (!noise) {
        noise = {
          x: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH,
          z: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH,
        };
        fleeNoise.set(mob.id, noise);
      }

      dirx += noise.x + (Math.random() - 0.5) * RANDOM_SWAY;
      dirz += noise.z + (Math.random() - 0.5) * RANDOM_SWAY;
      const inv = 1 / Math.sqrt(dirx * dirx + dirz * dirz || 1);
      dirx *= inv;
      dirz *= inv;

      const isFlying = FLYING_MOBS.has(mob.typeId.replace("decayed:withered_", "minecraft:"));
      let vertical = isFlying ? clamp(0.12 + (Math.random() - 0.5) * 0.05, 0, 0.35) : GRAVITY_FIX;
      const hash = mob.id.charCodeAt(mob.id.length - 1) | 0;
      if (!isFlying && (tick + hash) % OBSTACLE_CHECK_INTERVAL === 0) {
        try {
          const fx = mLoc.x + dirx * 0.6,
            fz = mLoc.z + dirz * 0.6;
          const front = (countRuntimeOperation("blockQueries"), dim.getBlock({ x: fx, y: mLoc.y, z: fz }));
          if (front && !NON_SOLID.has(front.typeId)) vertical = 0.5;
        } catch (error) {
          reportCaughtError(
            "mobflee",
            "const fx = mLoc.x + dirx * 0.6, fz = mLoc.z + dirz * 0.6; const front = dim.getBlock({ x: fx, y: mLoc.y, z: fz }); if (front && !NON_SOLID.h at source line 108",
            error,
          );
        }
      }

      const prev = lastDir.get(mob.id);
      if (!prev || Math.abs(prev.x - dirx) > 0.35 || Math.abs(prev.z - dirz) > 0.35) {
        try {
          mob.clearVelocity();
        } catch (error) {
          reportCaughtError("mobflee", "mob.clearVelocity(); at source line 113", error);
        }
        lastDir.set(mob.id, { x: dirx, z: dirz });
      }

      mob.applyImpulse({ x: dirx * BASE_FLEE_STRENGTH, y: vertical, z: dirz * BASE_FLEE_STRENGTH });
      if ((tick + hash) % 3 === 0) {
        const yaw = Math.atan2(-dirx, dirz) * (180 / Math.PI);
        mob.setRotation({ x: mob.getRotation().x, y: yaw });
      }
    } catch (error) {
      reportCaughtError(
        "mobflee",
        "if (!isValid(mob) || IMMUNE_MOBS.has(mob.typeId)) continue; const mLoc = mob.location; const dx = mLoc.x - threatLoc.x, dy = mLoc.y - threat at source line 122",
        error,
      );
    }
  }
}

scheduleInterval(
  "mobflee",
  "gameplay",
  () => {
    const tick = system.currentTick;
    if (tick - lastCacheTick >= CACHE_TICKS) {
      lastCacheTick = tick;
      refreshThreatCaches();
    }
    if (tick - lastCleanupTick >= CLEANUP_TICKS) {
      lastCleanupTick = tick;
      cleanupMaps();
    }
    if (!cachedThreats.length) return;

    // one threat per run so a lot of storms/withers don't spike the tick
    nextThreat %= cachedThreats.length;
    processThreat(cachedThreats[nextThreat], tick);
    nextThreat++;
  },
  TICK_RATE,
);

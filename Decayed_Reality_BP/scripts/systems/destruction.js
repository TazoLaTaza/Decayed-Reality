import { system, BlockPermutation } from "@minecraft/server";
import { cache } from "./cache";
import { StormAI } from "./stormAI.js";

const AIR_PERM = BlockPermutation.resolve("minecraft:air");

// How often to process destruction (ticks)
const TICK_INTERVAL = 8; // ~0.2s, safe and not too aggressive

// Global scan step (vertical)
const SCAN_STEP = 2;

const STORM_DESTRUCTION_CONFIG = {
  classic: {
    radius: 14,
    maxBites: 4,
    columnHeight: 3,
    scanDepth: 40,
    blobRadius: 1
  },
  huge: {
    radius: 21,
    maxBites: 6,
    columnHeight: 3,
    scanDepth: 48,
    blobRadius: 2
  },
  devour: {
    radius: 28,
    maxBites: 3,
    columnHeight: 3,
    scanDepth: 56,
    blobRadius: 2
  }
};

// Max radius we ever care about (for mask generation)
const MAX_RADIUS = 28;
const DESTRUCTION_PARTICLE_CHANCE = 1 / 4;
// Y offset where scanning starts (relative to storm Y)
const SCAN_START_OFFSET = -10; // start 10 blocks below the storm

// Precomputed circle mask up to MAX_RADIUS
const VOXEL_MASK = buildCircleMask(MAX_RADIUS);

/**
 * Build a simple 2D circular mask centered at (0,0) up to given radius.
 * The mask is sorted by distance so inner points come first.
 */
function buildCircleMask(radius) {
  const result = [];
  const rSq = radius * radius;

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      const distSq = dx * dx + dz * dz;
      if (distSq === 0) continue; // skip center
      if (distSq > rSq) continue;
      result.push({ dx, dz, distSq });
    }
  }

  // Sort by distance from center (inner ring first)
  result.sort((a, b) => a.distSq - b.distSq);
  return result;
}

/**
 * Simple helper for random int in [min, max].
 */
function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Group detection based on skin_id + variant.
 * classic: skin 1, variant 1–9
 * huge:    skin 1, variant 10–12
 * devour:  skin 3, variant 16–22
 */
function getStormGroup(dragon) {
  let skin = 0;
  let variant = 0;

  try {
    skin = dragon.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {}

  try {
    variant = dragon.getComponent("minecraft:variant")?.value ?? 0;
  } catch {}

  if (skin === 1 && variant >= 1 && variant <= 9) return "classic";
  if (skin === 1 && variant >= 10 && variant <= 12) return "huge";
  if (skin === 3 && variant >= 16 && variant <= 22) return "devour";

  return null;
}

/**
 * Very simple destructibility filter.
 * We skip:
 * - air
 * - liquids
 * - core/system blocks
 */
function isDestructible(block) {
  if (!block) return false;

  const id = block.typeId;

  // Air-like
  if (id === "minecraft:air") return false;

  // Fluids
  if (id === "minecraft:water" || id === "minecraft:lava") return false;

  // Hard / system blocks
  if (id === "minecraft:bedrock") return false;
  if (id === "minecraft:command_block" || id === "decayed:command_block") return false;
  if (id === "minecraft:barrier") return false;
  if (id === "minecraft:structure_block") return false;
  if (id === "minecraft:structure_void") return false;

  // Optional: do not eat obsidian to keep terrain more stable
  if (id === "minecraft:obsidian") return false;

  return true;
}


function processStormDestruction(dragon) {
  const dim = dragon.dimension;
  if (!dim || dim.id !== "minecraft:overworld") return;

  const group = getStormGroup(dragon);
  if (!group) return;

  const config = STORM_DESTRUCTION_CONFIG[group];
  if (!config) return;

  // --- AI INTEGRATION ---
  // 0=Aggressive, 1=Defensive, 2=Siege
  const aiAction = dragon.getDynamicProperty("q_last_action") ?? 0;

  let { radius, maxBites, columnHeight, scanDepth, blobRadius } = config;
  
  // Apply AI Modifiers
  if (aiAction === 2) {
      // Siege: World Eater
      radius *= 1.5;
      maxBites *= 1.5;
      blobRadius = (blobRadius ?? 1) + 1;
  }
  else if (aiAction === 0) {
      // Aggressive: Hungry
      maxBites *= 1.3;
  }
  else if (aiAction === 1) {
      // Defensive: Distracted
      maxBites *= 0.5;
  }
  
  // Cap radius
  if (radius > MAX_RADIUS) radius = MAX_RADIUS;
  
  const rSq = radius * radius;

  const loc = dragon.location;
  const baseX = Math.floor(loc.x);
  const baseZ = Math.floor(loc.z);

  const maskLen = VOXEL_MASK.length;
  if (maskLen === 0) return;

  let bites = 0;
  let attempts = 0;

  // Safety: cap attempts so we never loop the whole mask if nothing is hittable
  const maxAttempts = maxBites * 20;

  while (bites < maxBites && attempts < maxAttempts) {
    attempts++;

    // Randomly pick a position from the precomputed circle
    const entry = VOXEL_MASK[randomInt(0, maskLen - 1)];

    // Skip entries outside this storm's current radius
    if (entry.distSq > rSq) continue;

    const x = baseX + entry.dx;
    const z = baseZ + entry.dz;

    // Scan downwards from just below the storm, looking for a solid column
    const startY = Math.floor(loc.y + SCAN_START_OFFSET);
    const minY = Math.max(-64, startY - scanDepth);

    for (let y = startY; y >= minY; y -= SCAN_STEP) {
      let block;
      try {
        block = dim.getBlock({ x, y, z });
      } catch {
        continue;
      }

      if (!block) continue;

      // Skip pure air columns
      if (block.typeId === "minecraft:air") {
        continue;
      }

      // If the first hit is not destructible, stop scanning this column
      if (!isDestructible(block)) {
        break;
      }

      // Destroy a horizontal blob of blocks around the impact point.
      // This is mostly horizontal tearing with some vertical depth,
      // instead of a straight-down column.
      for (let ox = -blobRadius; ox <= blobRadius; ox++) {
        for (let oz = -blobRadius; oz <= blobRadius; oz++) {
          if (ox * ox + oz * oz > blobRadius * blobRadius) continue;

          // Small randomness so the blob is not a perfect disk
          if (Math.random() < 0.25) continue;

          const nx = x + ox;
          const nz = z + oz;

          // Random depth for this (nx, nz) spot (1..columnHeight)
          const depth = randomInt(1, columnHeight);

          for (let dy = 0; dy > -depth; dy--) {
            const ty = y + dy;
            let target;
            try {
              target = dim.getBlock({ x: nx, y: ty, z: nz });
            } catch {
              continue;
            }
            if (!target) continue;
            if (!isDestructible(target)) continue;

            try {
              target.setPermutation(AIR_PERM);
            } catch {}

// Spawn particle at the center of the destroyed block (1/3 chance)
if (Math.random() < DESTRUCTION_PARTICLE_CHANCE) {
  try {
    dim.spawnParticle("decayed:storm_cluster_fake", {
      x: nx + 0.5,
      y: ty + 0.5,
      z: nz + 0.5
    });
  } catch {
    // ignore particle failures
  }
}
          }
        }
      }

      bites++;
      break; // move to next random bite position
    }
  }
}

// ---------------- MAIN LOOP ----------------

system.runInterval(() => {
  const dragons = cache.dragons || [];

  if (!dragons.length) {
    return;
  }

  for (const dragon of dragons) {
    if (!dragon || !dragon.isValid?.()) continue;

    let familyComp;
    try {
      familyComp = dragon.getComponent("minecraft:type_family");
    } catch {
      familyComp = null;
    }
    if (!familyComp || !familyComp.hasTypeFamily("main_wither_storm")) continue;

    // Only apply to skin 1 or 3 (your Wither Storm forms)
    let skinId = 0;
    try {
      skinId = dragon.getComponent("minecraft:skin_id")?.value ?? 0;
    } catch {}
    if (skinId !== 1 && skinId !== 3) continue;

    try {
      processStormDestruction(dragon);
    } catch {
      // ignore per-storm failure to avoid killing the whole loop
    }
  }
}, TICK_INTERVAL);

import { system, BlockPermutation } from "@minecraft/server";
import { cache } from "./cache";

const AIR_PERM = BlockPermutation.resolve("minecraft:air");

// How often to process destruction (ticks)
const TICK_INTERVAL = 4; // ~0.2s, safe and not too aggressive

// Global scan step (vertical)
const SCAN_STEP = 2;

// Per-mode destruction configuration.
// You can tune radius, maxBites, columnHeight, and scanDepth for each form.
const STORM_DESTRUCTION_CONFIG = {
  classic: {
    radius: 14,       // ~3x area vs radius 8
    maxBites: 4,      // block columns per tick
    columnHeight: 3,  // how many blocks tall each bite is
    scanDepth: 40     // how deep we scan downward
  },
  huge: {
    radius: 21,       // ~3x area vs radius 12
    maxBites: 6,
    columnHeight: 4,
    scanDepth: 48
  },
  devour: {
    radius: 28,       // ~3x area vs radius 16
    maxBites: 8,
    columnHeight: 5,
    scanDepth: 56
  }
};

// Max radius we ever care about (for mask generation)
const MAX_RADIUS = 28;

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

/**
 * Attempts to bite a few blocks around the given dragon using a randomized
 * voxel sampling of the circle mask. Area is effectively ~3x compared to
 * your original radii, but the number of bites per tick is still capped.
 *
 * Also spawns a particle "decayed:storm_cluster_fake" at each destroyed block.
 */
function processStormDestruction(dragon) {
  const dim = dragon.dimension;
  if (!dim || dim.id !== "minecraft:overworld") return;

  const group = getStormGroup(dragon);
  if (!group) return;

  const config = STORM_DESTRUCTION_CONFIG[group];
  if (!config) return;

  const { radius, maxBites, columnHeight, scanDepth } = config;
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

      // Destroy a vertical chunk (columnHeight blocks tall) to simulate a "bite"
      for (let dy = 0; dy > -columnHeight; dy--) {
        let target;
        const ty = y + dy;
        try {
          target = dim.getBlock({ x, y: ty, z });
        } catch {
          continue;
        }
        if (!target) continue;
        if (!isDestructible(target)) continue;

        try {
          target.setPermutation(AIR_PERM);
        } catch {}

        // Spawn particle at the center of the destroyed block
        try {
          dim.spawnParticle("decayed:storm_cluster_fake", {
            x: x + 0.5,
            y: ty + 0.5,
            z: z + 0.5
          });
        } catch {
          // ignore particle failures
        }
      }

      bites++;
      break; // move to next random mask position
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

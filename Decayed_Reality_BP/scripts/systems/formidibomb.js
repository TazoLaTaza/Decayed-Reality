// systems/formidibomb.js
import {
  system,
  world,
  GameMode,
  BlockPermutation
} from "@minecraft/server";

const FORMIDIBOMB_ID = "decayed:formidibomb";
const PRIMED_FORMIDIBOMB_ID = "decayed:primed_formidibomb";
const EXPLOSION_ENTITY_ID = "decayed:formidi_explosion";

const AIR_PERM = BlockPermutation.resolve("minecraft:air");

// How often we scan players + inventories (ticks)
const CHECK_INTERVAL = 20; // 1 second

// Radius around the player to look for a crafting table
const CRAFTING_TABLE_RADIUS = 4;

/**
 * Decreases item durability (supports Unbreaking).
 * Returns the same ItemStack (mutated) or null if broken.
 * Works in any gamemode.
 */
function itemDurabilityDecrease(itemStack, player, decreaseAmount = 1) {
  try {
    const enchantComp = itemStack.getComponent("enchantable");
    const unbreakingLvl =
      enchantComp?.getEnchantment("unbreaking")?.level ?? 0;

    const breakChance = 100 / (unbreakingLvl + 1);
    const randomChance = Math.random() * 100;

    // Unbreaking chance: sometimes skip damage
    if (breakChance < randomChance) return itemStack;

    const durability = itemStack.getComponent("durability");
    if (!durability) return itemStack;

    try {
      durability.damage += decreaseAmount;
      return itemStack;
    } catch {
      // Durability exceeded -> item breaks
      try {
        player.dimension.playSound("random.break", player.location);
      } catch {}
      return null;
    }
  } catch {
    return itemStack;
  }
}

/**
 * Finds the nearest crafting table around the player within a small radius.
 * Returns { block, location } or null.
 */
function findNearestCraftingTable(player, radius = CRAFTING_TABLE_RADIUS) {
  const dim = player.dimension;
  if (!dim) return null;

  const base = player.location;
  const baseX = Math.floor(base.x);
  const baseY = Math.floor(base.y);
  const baseZ = Math.floor(base.z);

  let best = null;
  let bestDistSq = Infinity;

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const pos = { x: baseX + dx, y: baseY + dy, z: baseZ + dz };
        let block;
        try {
          block = dim.getBlock(pos);
        } catch {
          continue;
        }
        if (!block) continue;
        if (block.typeId !== "minecraft:crafting_table") continue;

        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          best = { block, location: block.location };
        }
      }
    }
  }

  return best;
}

/**
 * Handles all formidibombs in a player's inventory.
 *
 * - If player is in Survival:
 *   -> try to find a nearby crafting table:
 *       * if found: remove table and spawn primed bomb at table position
 *       * if NOT found: spawn primed bomb at player's feet
 *   -> consume the formidibomb item
 *
 * - Otherwise (non-survival):
 *   -> tick its durability (in any gamemode)
 *   -> when durability runs out:
 *        * spawn decayed:formidi_explosion at player location
 *        * remove the item
 */
function handlePlayerFormidibomb(player) {
  const dim = player.dimension;
  if (!dim) return;

  let gm;
  try {
    gm = player.getGameMode();
  } catch {
    gm = undefined;
  }

  const invComp = player.getComponent("inventory");
  if (!invComp) return;
  const container = invComp.container;
  if (!container) return;

  const size = container.size ?? 0;

  for (let i = 0; i < size; i++) {
    const item = container.getItem(i);
    if (!item) continue;
    if (item.typeId !== FORMIDIBOMB_ID) continue;

    // ─────────────────────────────────────────────────────
    // SURVIVAL: auto-place primed bomb immediately
    // ─────────────────────────────────────────────────────
    if (gm === GameMode.Survival) {
      let spawnPos;

      // First try to use the real crafting table position
      const tableInfo = findNearestCraftingTable(player);
      if (tableInfo) {
        const { block, location } = tableInfo;

        // Remove the crafting table
        try {
          block.setPermutation(AIR_PERM);
        } catch {
          // If we can't remove it, still fallback to player position
        }

        spawnPos = {
          x: location.x + 0.5,
          y: location.y,
          z: location.z + 0.5
        };
      } else {
        // Fallback: no table found, spawn at player position
        const loc = player.location;
        spawnPos = {
          x: Math.floor(loc.x) + 0.5,
          y: Math.floor(loc.y),
          z: Math.floor(loc.z) + 0.5
        };
      }

      // Spawn primed formidibomb
      try {
        dim.spawnEntity(PRIMED_FORMIDIBOMB_ID, spawnPos);
      } catch {
        // If spawning fails, do not consume the item
        continue;
      }

      // Consume the item from inventory
      try {
        container.setItem(i, undefined);
      } catch {
        try {
          container.setItem(i, null);
        } catch {}
      }

      // Go to next slot; no durability tick needed for this one
      continue;
    }

    // ─────────────────────────────────────────────────────
    // NON-SURVIVAL: ticking fuse via durability
    // ─────────────────────────────────────────────────────
    const updated = itemDurabilityDecrease(item, player, 1); // 1 durability per CHECK_INTERVAL

    if (!updated) {
      // Item "broke" → trigger explosion
      try {
        dim.spawnEntity(EXPLOSION_ENTITY_ID, {
          x: player.location.x,
          y: player.location.y,
          z: player.location.z
        });
      } catch {}

      // Remove broken bomb from inventory
      try {
        container.setItem(i, undefined);
      } catch {
        try {
          container.setItem(i, null);
        } catch {}
      }
    } else {
      // Write back mutated durability value
      try {
        container.setItem(i, updated);
      } catch {}
    }
  }
}

// ---------------------------------------------------------------------
// Main interval – checks all players
// ---------------------------------------------------------------------
system.runInterval(() => {
  // Use world.getPlayers() for this Script API version
  for (const player of world.getPlayers()) {
    if (!player || !player.isValid?.()) continue;
    handlePlayerFormidibomb(player);
  }
}, CHECK_INTERVAL);

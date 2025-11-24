import { system, BlockPermutation, world } from "@minecraft/server";

// Single global air permutation to reuse everywhere
const AIR_PERM = BlockPermutation.resolve("minecraft:air");

const SKULL_ID = "minecraft:wither_skeleton_skull";
const CORE_IDS = ["minecraft:command_block", "decayed:command_block"];
const SOUL_SAND_ID = "minecraft:soul_sand";

/**
 * Returns true if the given block is a core block (center of the T).
 */
function isCore(block) {
  if (!block) return false;
  return CORE_IDS.includes(block.typeId);
}

/**
 * Returns true if the given block is soul sand (base/arms).
 */
function isSoulSand(block) {
  return !!block && block.typeId === SOUL_SAND_ID;
}

/**
 * Returns true if the given block is a wither skeleton skull.
 */
function isSkull(block) {
  return !!block && block.typeId === SKULL_ID;
}

/**
 * Clears a block safely to air.
 */
function clearBlock(block) {
  if (!block) return;
  try {
    block.setPermutation(AIR_PERM);
  } catch {}
}

/**
 * Attempts to detect and build the Wither Storm structure around `coreBlock`.
 * If a valid structure is found, it clears the structure and spawns the commanded wither.
 *
 * @param {import("@minecraft/server").Block} coreBlock
 * @param {import("@minecraft/server").Player} player
 * @returns {boolean} true if a Wither Storm was spawned
 */
function tryBuildStormAtCore(coreBlock, player) {
  if (!coreBlock || !coreBlock.dimension) return false;
  if (!isCore(coreBlock)) return false;

  const dim = coreBlock.dimension;
  const centerAbove = coreBlock.above();
  const centerBelow = coreBlock.below();
  if (!centerBelow) return false;

  // Base under the core must be soul sand
  if (!isSoulSand(centerBelow)) return false;

  // Neighbors for arms
  const westBlock = coreBlock.west();
  const eastBlock = coreBlock.east();
  const northBlock = coreBlock.north();
  const southBlock = coreBlock.south();

  const westAbove = westBlock?.above();
  const eastAbove = eastBlock?.above();
  const northAbove = northBlock?.above();
  const southAbove = southBlock?.above();

  const centerAboveIsSkull = isSkull(centerAbove);

  // --- East–West orientation ---
  const eastWestValid =
    centerAboveIsSkull &&
    isSkull(westAbove) &&
    isSkull(eastAbove) &&
    isSoulSand(westBlock) &&
    isSoulSand(eastBlock);

  // --- North–South orientation ---
  const northSouthValid =
    centerAboveIsSkull &&
    isSkull(northAbove) &&
    isSkull(southAbove) &&
    isSoulSand(northBlock) &&
    isSoulSand(southBlock);

  if (!eastWestValid && !northSouthValid) {
    return false;
  }

  // We have a valid structure, clear it and spawn the storm
  const spawnLoc = centerBelow.location;
  let entity;
  try {
    entity = dim.spawnEntity("decayed:commanded_wither", spawnLoc);
  } catch (e) {
    console.error("Failed to spawn commanded wither:", e);
    return false;
  }

  // Clear core, base, and arms + skulls, depending on orientation
  try {
    clearBlock(coreBlock);
    clearBlock(centerBelow);
    clearBlock(centerAbove);

    if (eastWestValid) {
      clearBlock(westBlock);
      clearBlock(eastBlock);
      clearBlock(westAbove);
      clearBlock(eastAbove);
    }

    if (northSouthValid) {
      clearBlock(northBlock);
      clearBlock(southBlock);
      clearBlock(northAbove);
      clearBlock(southAbove);
    }
  } catch (e) {
    console.error("Error clearing Wither Storm structure blocks:", e);
  }

  // Face the summoner and trigger a small explosion for effect
  try {
    if (player && player.dimension === dim) {
      entity.teleport(entity.location, { facingLocation: player.location });
    }
  } catch {}

  try {
    dim.createExplosion(entity.location, 4);
  } catch {}

  return true;
}

/**
 * Gathers candidate core blocks to test for a Wither Storm multiblock.
 * We keep this very cheap: a few neighbors per event.
 */
function getCandidateCoresFromPlacedBlock(block) {
  const cores = new Set();

  if (!block) return cores;

  // Case 1: Player placed a skull
  if (isSkull(block)) {
    const below = block.below();
    if (below) cores.add(below);

    // arms: skull can be on any of the three positions
    const westBelow = block.west()?.below();
    if (westBelow) cores.add(westBelow);

    const eastBelow = block.east()?.below();
    if (eastBelow) cores.add(eastBelow);

    const northBelow = block.north()?.below();
    if (northBelow) cores.add(northBelow);

    const southBelow = block.south()?.below();
    if (southBelow) cores.add(southBelow);
  }

  // Case 2: Player placed the core block itself
  if (isCore(block)) {
    cores.add(block);

    // If there is a skull directly above the core, include the base below it as well
    const above = block.above();
    if (isSkull(above)) {
      const belowAbove = above.below();
      if (belowAbove) cores.add(belowAbove);
    }
  }

  return cores;
}

/////////////////////////////////////////////// Wither Storm Multiblock //////////////////////////////////////////////////////////

world.afterEvents.playerPlaceBlock.subscribe((event) => {
  const { block, player } = event;

  try {
    if (!block) return;

    const isRelevant =
      isSkull(block) ||
      isCore(block);

    if (!isRelevant) return;

    const cores = getCandidateCoresFromPlacedBlock(block);
    for (const core of cores) {
      if (tryBuildStormAtCore(core, player)) {
        // Once one structure is found and built, stop
        return;
      }
    }
  } catch (e) {
    console.error("Error in Wither Storm multiblock handler:", e);
  }
});

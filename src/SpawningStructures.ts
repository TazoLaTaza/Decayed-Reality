import { profileCallback } from "./core/RuntimePerformance.js";
import { reportCaughtError } from "./core/diagnostics.js";
import { BlockPermutation, world } from "@minecraft/server";
import type { Block, Entity, Player } from "@minecraft/server";

let airPermutationCache: BlockPermutation | undefined;
const airPermutation = (): BlockPermutation =>
  (airPermutationCache ??= BlockPermutation.resolve("minecraft:air"));

const SKULL_ID = "minecraft:wither_skeleton_skull";
const CORE_IDS = ["minecraft:command_block", "decayed:command_block"];
const SOUL_SAND_ID = "minecraft:soul_sand";

/**
 * Returns true if the given block is a core block (center of the T).
 */
function isCore(block: Block | undefined | null): block is Block {
  return !!block && CORE_IDS.includes(block.typeId);
}

/**
 * Returns true if the given block is soul sand (base/arms).
 */
function isSoulSand(block: Block | undefined | null): block is Block {
  return !!block && block.typeId === SOUL_SAND_ID;
}

/**
 * Returns true if the given block is a wither skeleton skull.
 */
function isSkull(block: Block | undefined | null): block is Block {
  return !!block && block.typeId === SKULL_ID;
}

/**
 * Clears a block safely to air.
 */
function clearBlock(block: Block | undefined | null): void {
  if (!block) return;
  try {
    block.setPermutation(airPermutation());
  } catch (error) {
    reportCaughtError("SpawningStructures", "block.setPermutation(AIR_PERM); at source line 38", error);
  }
}

/**
 * Attempts to detect and build the Wither Storm structure around `coreBlock`.
 * If a valid structure is found, it clears the structure and spawns the commanded wither.
 *
 * On successful spawn, it also plays the "commanded born" theme for players within 60 blocks.
 *
 * @param {import("@minecraft/server").Block} coreBlock
 * @param {import("@minecraft/server").Player} player
 * @returns {boolean} true if a Wither Storm was spawned
 */
function tryBuildStormAtCore(coreBlock: Block, player: Player): boolean {
  if (!coreBlock || !coreBlock.dimension) return false;
  if (!isCore(coreBlock)) return false;

  const dim = coreBlock.dimension;

  const centerAbove = coreBlock.above();
  const centerBelow = coreBlock.below();
  if (!centerBelow) return false;

  // Base under the core must be soul sand
  if (!isSoulSand(centerBelow)) return false;

  // Arm blocks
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

  if (!eastWestValid && !northSouthValid) return false;

  // We have a valid structure → spawn commanded wither
  const spawnLoc = centerBelow.location;
  let entity: Entity;
  try {
    player.runCommand("execute as @e[type=player,r=60] run music play music.commanded_born_theme 1 1");
  } catch (error) {
    reportCaughtError(
      "SpawningStructures",
      'player.runCommand( "execute as @e[type=player,r=60] run music play music.commanded_born_theme 1 1" ); at source line 102',
      error,
    );
  }
  try {
    entity = dim.spawnEntity("minecraft:ender_dragon", spawnLoc, { spawnEvent: "decayed:catalyst_spawn" });
  } catch (e) {
    reportCaughtError("SpawningStructures", "spawn commanded wither", e, { level: "error" });
    return false;
  }

  // Clear core, base, skulls, and arms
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
    reportCaughtError("SpawningStructures", "clear completed storm structure", e, { level: "error" });
  }

  // Face the summoner
  try {
    if (player && player.dimension === dim) {
      entity.teleport(entity.location, { facingLocation: player.location });
    }
  } catch (error) {
    reportCaughtError(
      "SpawningStructures",
      "if (player && player.dimension === dim) { entity.teleport(entity.location, { facingLocation: player.location }); } at source line 139",
      error,
    );
  }

  // Spawn explosion for effect
  try {
    dim.createExplosion(entity.location, 1);
  } catch (error) {
    reportCaughtError(
      "SpawningStructures",
      "dim.createExplosion(entity.location, 1); at source line 144",
      error,
    );
  }

  return true;
}

/**
 * Gathers possible core blocks to test for Wither Storm multiblock.
 */
function getCandidateCoresFromPlacedBlock(block: Block): Set<Block> {
  const cores = new Set<Block>();
  if (!block) return cores;

  // If player placed a skull → check below and around
  if (isSkull(block)) {
    const below = block.below();
    if (below) cores.add(below);

    const westBelow = block.west()?.below();
    if (westBelow) cores.add(westBelow);

    const eastBelow = block.east()?.below();
    if (eastBelow) cores.add(eastBelow);

    const northBelow = block.north()?.below();
    if (northBelow) cores.add(northBelow);

    const southBelow = block.south()?.below();
    if (southBelow) cores.add(southBelow);
  }

  // If player placed the core itself
  if (isCore(block)) {
    cores.add(block);

    const above = block.above();
    if (isSkull(above)) {
      const belowAbove = above.below();
      if (belowAbove) cores.add(belowAbove);
    }
  }

  return cores;
}

// -------------- EVENT HANDLER ------------------
world.afterEvents.playerPlaceBlock.subscribe(
  profileCallback("SpawningStructures/event:PlayerPlaceBlockAfterEventSignal", (event) => {
    const { block, player } = event;

    try {
      if (!block) return;

      const isRelevant = isSkull(block) || isCore(block);
      if (!isRelevant) return;

      const cores = getCandidateCoresFromPlacedBlock(block);
      for (const core of cores) {
        if (tryBuildStormAtCore(core, player)) {
          return;
        }
      }
    } catch (e) {
      reportCaughtError("SpawningStructures", "handle placed Wither Storm structure", e, { level: "error" });
    }
  }),
);

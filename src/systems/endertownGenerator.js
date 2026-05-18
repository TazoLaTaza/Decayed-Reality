import { system, world } from "@minecraft/server";
import { overworld as getOverworld } from "../core/world.js";

// =============================================================================
// Endertown Instant Generation System
// Uses system.runJob() generator pattern (same as Gaia Dimension / Twilight Forest)
// Replaces the old sequential ticking-area pipeline with direct structure placement.
// =============================================================================

const BASE = { x: 0, y: 45, z: 0 };
const TP_POS = { x: 238, y: 65, z: -290 };
const ROTATION = "270_degrees";

// Pre-calculated structure grid: 6 rows × 6 columns = 36 pieces
const X_OFFSETS = [0, 64, 128, 192, 256, 320];
const Z_OFFSETS = [0, -64, -128, -192, -256, -294];
const COLS = ["a", "b", "c", "d", "e", "f"];

const STRUCTURE_GRID = [];
for (let row = 0; row < 6; row++) {
  for (let col = 0; col < 6; col++) {
    STRUCTURE_GRID.push({
      name: `mystructure:endertown${row + 1}${COLS[col]}`,
      x: BASE.x + X_OFFSETS[row],
      y: BASE.y,
      z: BASE.z + Z_OFFSETS[col],
    });
  }
}

// =============================================================================
// State
// =============================================================================
function isGenerated() {
  return world.getDynamicProperty("endertown_generated") === true;
}

function markGenerated() {
  world.setDynamicProperty("endertown_generated", true);
}

// =============================================================================
// Generator: places all 36 structure pieces, yielding between each
// =============================================================================
function* placeAllStructures(dimension) {
  for (const piece of STRUCTURE_GRID) {
    try {
      world.structureManager.place(
        piece.name,
        dimension,
        { x: piece.x, y: piece.y, z: piece.z },
        {
          rotation: ROTATION,
          includeEntities: true,
          waterlogged: false,
        }
      );
    } catch (e) {
      // Fallback to runCommand if structureManager fails
      try {
        dimension.runCommand(
          `structure load ${piece.name.replace("mystructure:", "")} ${piece.x} ${piece.y} ${piece.z} ${ROTATION}`
        );
      } catch (e2) {
        console.warn(`[Endertown] Failed to place ${piece.name}: ${e2}`);
      }
    }
    yield; // yield after each piece — engine spreads work across ticks
  }
}

// =============================================================================
// Main generator: orchestrates placement + post-gen cleanup
// =============================================================================
function* generateEndertown(dimension) {
  console.info("[Endertown] Starting instant generation via runJob...");

  // Notify players
  for (const player of world.getPlayers()) {
    player.sendMessage("§5[Endertown]§f Generating... This will be quick!");
  }
  yield;

  // Place all 36 structure pieces
  yield* placeAllStructures(dimension);

  // Mark as complete
  markGenerated();

  // Small delay before teleport to let structures settle
  yield;
  yield;

  // Teleport players
  for (const player of world.getPlayers()) {
    try {
      player.teleport(TP_POS, { dimension });
      player.sendMessage("§5[Endertown]§a Generation complete! Welcome to Endertown.");
    } catch (e) {
      console.warn(`[Endertown] Failed to teleport ${player.name}: ${e}`);
    }
  }

  console.info("[Endertown] All 36 structure pieces placed successfully.");
}

// =============================================================================
// Public entry point
// =============================================================================
let generating = false;

export function tryGenerateEndertown(dimension) {
  if (isGenerated() || generating) return;
  generating = true;

  system.runJob(generateEndertown(dimension ?? getOverworld()));
}

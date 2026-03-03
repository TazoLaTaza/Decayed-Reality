import { world, system } from "@minecraft/server";
import { cache } from "../systems/cache.js";

const BLOCK_ID  = "decayed:command_block";
const VISUAL_ID = "decayed:command_block_visuals";

/* -------------------------------------------------- */
/* helpers                                            */
/* -------------------------------------------------- */

function hasVisual(dimension, loc) {
  return dimension.getEntities({
    type: VISUAL_ID,
    location: { x: loc.x + 0.5, y: loc.y, z: loc.z + 0.5 },
    maxDistance: 0.6
  }).length > 0;
}

/**
 * Scan rules:
 * - No dragon alive  -> allow scan
 * - Dragon alive     -> allow ONLY if at least one has tag "cmd_scan"
 */
function stormAllowsScan() {
  const dragons = cache.dragons || [];

  // No dragon alive anywhere → free scan
  if (dragons.length === 0) return true;

  // At least one dragon alive → require tag
  for (const d of dragons) {
    if (d?.isValid?.() && d.hasTag("cmd_scan")) {
      return true;
    }
  }

  return false;
}

/* -------------------------------------------------- */
/* place block -> spawn visuals immediately           */
/* -------------------------------------------------- */

world.afterEvents.playerPlaceBlock.subscribe(ev => {
  const { block, dimension } = ev;
  if (block.typeId !== BLOCK_ID) return;

  const loc = block.location;
  if (hasVisual(dimension, loc)) return;

  try {
    dimension.spawnEntity(VISUAL_ID, {
      x: loc.x + 0.5,
      y: loc.y,
      z: loc.z + 0.5
    });
  } catch {}
});

/* -------------------------------------------------- */
/* periodic visual scan                               */
/* -------------------------------------------------- */

system.runInterval(() => {
  // Gatekeeper
  if (!stormAllowsScan()) return;

  const players = cache.players || [];
  if (!players.length) return;

  for (const player of players) {
    if (!player?.isValid?.()) continue;

    const dim  = player.dimension;
    const base = player.location;

    const radius = 16;

    for (let x = -radius; x <= radius; x++) {
      for (let y = -4; y <= 4; y++) {
        for (let z = -radius; z <= radius; z++) {

          const pos = {
            x: Math.floor(base.x + x),
            y: Math.floor(base.y + y),
            z: Math.floor(base.z + z)
          };

          let block;
          try { block = dim.getBlock(pos); }
          catch { continue; }

          if (!block || block.typeId !== BLOCK_ID) continue;
          if (hasVisual(dim, pos)) continue;

          try {
            dim.spawnEntity(VISUAL_ID, {
              x: pos.x + 0.5,
              y: pos.y,
              z: pos.z + 0.5
            });
          } catch {}
        }
      }
    }
  }
}, 20);

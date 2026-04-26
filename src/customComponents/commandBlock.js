import { world, system } from "@minecraft/server";
import { cache } from "../systems/cache.js";

const BLOCK_ID  = "decayed:command_block";
const VISUAL_ID = "decayed:command_block_visuals";

// index of known command blocks per-dimension to avoid scanning volumes
const CMD_INDEX = new Map(); // dimId -> Map<key, {x,y,z}>

function posKey(pos) {
  return `${Math.floor(pos.x)}|${Math.floor(pos.y)}|${Math.floor(pos.z)}`;
}

function addToIndex(dimension, pos) {
  try {
    const dimId = dimension.id;
    let m = CMD_INDEX.get(dimId);
    if (!m) {
      m = new Map();
      CMD_INDEX.set(dimId, m);
    }
    m.set(posKey(pos), { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) });
  } catch {}
}

function removeFromIndex(dimension, pos) {
  try {
    const dimId = dimension.id;
    const m = CMD_INDEX.get(dimId);
    if (!m) return;
    m.delete(posKey(pos));
    if (!m.size) CMD_INDEX.delete(dimId);
  } catch {}
}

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
    // remember this command block so we don't scan the whole volume later
    addToIndex(dimension, loc);
  } catch {}
});

// keep index in sync when blocks are removed by players
world.afterEvents.playerBreakBlock.subscribe(ev => {
  const { block, dimension } = ev;
  if (!block) return;
  if (block.typeId !== BLOCK_ID) return;

  const loc = block.location;
  removeFromIndex(dimension, loc);

  // despawn visuals at this location if any
  try {
    const visuals = dimension.getEntities({ type: VISUAL_ID, location: { x: loc.x + 0.5, y: loc.y, z: loc.z + 0.5 }, maxDistance: 0.6 });
    for (const v of visuals) {
      try { v.triggerEvent?.("instant_despawn"); } catch {}
    }
  } catch {}
});

// handle explosions (remove impacted command blocks from index)
world.afterEvents.explosion.subscribe(ev => {
  try {
    const impacted = ev.getImpactedBlocks();
    if (!impacted || !impacted.length) return;
    for (const b of impacted) {
      try {
        if (b && b.typeId === BLOCK_ID && ev.dimension) {
          removeFromIndex(ev.dimension, b.location ?? b);
        }
      } catch {}
    }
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

  // group players by dimension id
  const playersByDim = new Map();
  for (const p of players) {
    if (!p?.isValid?.()) continue;
    const id = p.dimension.id;
    if (!playersByDim.has(id)) playersByDim.set(id, []);
    playersByDim.get(id).push(p);
  }

  const R = 16;
  const RY = 4;

  // For each dimension that has players, iterate known command blocks in that dimension
  for (const [dimId, playersInDim] of playersByDim) {
    const index = CMD_INDEX.get(dimId);
    if (!index || !index.size) continue;

    const dim = playersInDim[0].dimension;

    for (const pos of index.values()) {
      // cheap bounding-box check against players to avoid unnecessary getBlock calls
      let near = false;
      for (const pl of playersInDim) {
        const l = pl.location;
        const dx = Math.abs(l.x - pos.x);
        const dy = Math.abs(l.y - pos.y);
        const dz = Math.abs(l.z - pos.z);
        if (dx <= R && dy <= RY && dz <= R) { near = true; break; }
      }
      if (!near) continue;

      let block;
      try { block = dim.getBlock(pos); } catch { continue; }
      if (!block || block.typeId !== BLOCK_ID) {
        // block no longer exists — remove from index and despawn any visuals
        removeFromIndex(dim, pos);
        try {
          const visuals = dim.getEntities({ type: VISUAL_ID, location: { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 }, maxDistance: 0.6 });
          for (const v of visuals) try { v.triggerEvent?.("instant_despawn"); } catch {}
        } catch {}
        continue;
      }

      if (hasVisual(dim, pos)) continue;

      try {
        dim.spawnEntity(VISUAL_ID, { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 });
      } catch {}
    }
  }
}, 20);

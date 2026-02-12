import { world, system } from "@minecraft/server";
import { cache } from "../systems/cache.js";

const BLOCK_ID = "decayed:command_block";
const VISUAL_ID = "decayed:command_block_visuals";
const SCAN_RADIUS = 16;
const SCAN_Y_MIN = -4;
const SCAN_Y_MAX = 4;
const SCAN_INTERVAL = 20;
const OFFSETS_PER_PLAYER_TICK = 280;
const PLAYER_STRIDE = 4;
const playerCursor = new Map();
const playerAreaKey = new Map();

const SCAN_OFFSETS = (() => {
  const arr = [];
  const r2 = SCAN_RADIUS * SCAN_RADIUS;
  for (let y = SCAN_Y_MIN; y <= SCAN_Y_MAX; y++) {
    for (let x = -SCAN_RADIUS; x <= SCAN_RADIUS; x++) {
      for (let z = -SCAN_RADIUS; z <= SCAN_RADIUS; z++) {
        if (x * x + z * z <= r2) arr.push({ x, y, z });
      }
    }
  }
  return arr;
})();

const VISUAL_QUERY_DISTANCE = 0.6;
function hasVisual(dimension, loc) {
  return dimension.getEntities({ type: VISUAL_ID, location: { x: loc.x + 0.5, y: loc.y, z: loc.z + 0.5 }, maxDistance: VISUAL_QUERY_DISTANCE }).length > 0;
}

function spawnVisual(dimension, loc) {
  try { dimension.spawnEntity(VISUAL_ID, { x: loc.x + 0.5, y: loc.y, z: loc.z + 0.5 }); } catch {}
}

function stormAllowsScan() {
  const dragons = cache.dragons || [];
  if (!dragons.length) return true;
  for (const d of dragons) {
    try { if (d?.isValid?.() && d.hasTag("cmd_scan")) return true; } catch {}
  }
  return false;
}

world.afterEvents.playerPlaceBlock.subscribe(({ block, dimension }) => {
  if (block.typeId !== BLOCK_ID) return;
  const loc = block.location;
  if (!hasVisual(dimension, loc)) spawnVisual(dimension, loc);
});

function scanPlayerArea(player) {
  if (!player?.isValid?.()) return;
  const dim = player.dimension;
  if (!dim) return;

  const base = player.location;
  const px = Math.floor(base.x / PLAYER_STRIDE) * PLAYER_STRIDE;
  const py = Math.floor(base.y);
  const pz = Math.floor(base.z / PLAYER_STRIDE) * PLAYER_STRIDE;
  const key = `${player.id}:${dim.id}:${px}:${py}:${pz}`;
  const prevKey = playerAreaKey.get(player.id);
  if (prevKey && prevKey !== key) playerCursor.delete(prevKey);
  playerAreaKey.set(player.id, key);

  let cursor = playerCursor.get(key) ?? 0;
  const end = Math.min(cursor + OFFSETS_PER_PLAYER_TICK, SCAN_OFFSETS.length);

  for (let i = cursor; i < end; i++) {
    const o = SCAN_OFFSETS[i];
    const pos = { x: px + o.x, y: py + o.y, z: pz + o.z };
    let block;
    try { block = dim.getBlock(pos); } catch { continue; }
    if (!block || block.typeId !== BLOCK_ID || hasVisual(dim, pos)) continue;
    spawnVisual(dim, pos);
  }

  if (end >= SCAN_OFFSETS.length) {
    playerCursor.delete(key);
    return;
  }
  playerCursor.set(key, end);
}

system.runInterval(() => {
  if (!stormAllowsScan()) return;
  const players = cache.players || [];
  if (!players.length) { playerAreaKey.clear(); playerCursor.clear(); return; }
  const alive = new Set();
  for (const player of players) {
    alive.add(player.id);
    scanPlayerArea(player);
  }
  for (const [id, key] of playerAreaKey) {
    if (alive.has(id)) continue;
    playerAreaKey.delete(id);
    playerCursor.delete(key);
  }
}, SCAN_INTERVAL);

import { world, system } from "@minecraft/server";

const BLOCK_ID  = "decayed:command_block";
const VISUAL_ID = "decayed:command_block_visuals";

function hasVisual(dimension, loc) {
  return dimension.getEntities({
    type: VISUAL_ID,
    location: { x: loc.x + 0.5, y: loc.y, z: loc.z + 0.5 },
    maxDistance: 0.6
  }).length > 0;
}

function stormAllowsScan() {
  const dims = [
    world.getDimension("overworld"),
    world.getDimension("nether"),
    world.getDimension("the_end")
  ];

  for (const dim of dims) {
    let storms;
    try {
      storms = dim.getEntities({ type: "minecraft:ender_dragon" });
    } catch { continue; }

    for (const s of storms) {
      if (s.hasTag("cmd_scan")) return true;
    }
  }
  return false;
}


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

system.runInterval(() => {
  if (!stormAllowsScan()) return;

  for (const player of world.getPlayers()) {
    const dim = player.dimension;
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

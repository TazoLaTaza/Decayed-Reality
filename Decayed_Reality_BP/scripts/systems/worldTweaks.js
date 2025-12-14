import { system, world, BlockTypes, ItemStack } from "@minecraft/server";
import { overworld, cache } from "./cache";

// -------------------- Piston + Stone Breaker --------------------

let pistonScanIndex = 0;

system.runInterval(() => {
  const players = cache.players;
  if (!players.length) return;

  if (pistonScanIndex >= players.length) pistonScanIndex = 0;
  const player = players[pistonScanIndex++];
  if (!player || !player.isValid?.()) return;

  const view = player.location;

  for (let x = -4; x <= 4; x++) {
    for (let y = -2; y <= 2; y++) {
      for (let z = -4; z <= 4; z++) {
        const loc = {
          x: Math.floor(view.x + x),
          y: Math.floor(view.y + y),
          z: Math.floor(view.z + z)
        };
        const block = overworld.getBlock(loc);
        if (!block) continue;

        if (block.typeId === "minecraft:stone") {
          const neighbors = [
            { x: 1, y: 0, z: 0 },
            { x: -1, y: 0, z: 0 },
            { x: 0, y: 1, z: 0 },
            { x: 0, y: -1, z: 0 },
            { x: 0, y: 0, z: 1 },
            { x: 0, y: 0, z: -1 }
          ];

          for (const offset of neighbors) {
            const neighbor = overworld.getBlock({
              x: loc.x + offset.x,
              y: loc.y + offset.y,
              z: loc.z + offset.z
            });
            if (
              neighbor?.typeId === "minecraft:piston" ||
              neighbor?.typeId === "minecraft:sticky_piston_arm_collision"
            ) {
              block.setType(BlockTypes.get("minecraft:air"));
              break;
            }
          }
        }
      }
    }
  }
}, 10); // every 0.5s, round-robin per player

// -------------------- Jukebox dynamicProperty init --------------------

system.run(() => {
  try {
    if (world.getDynamicProperty("jukeboxes") === undefined) {
      world.setDynamicProperty("jukeboxes", JSON.stringify({}));
    }
  } catch {}
});

// -------------------- Jukebox item replacement --------------------

system.runInterval(() => {
  const players = cache.players;
  if (!players.length) return;

  for (const player of players) {
    if (!player || !player.isValid?.()) continue;
    const invComp = player.getComponent("inventory");
    if (!invComp) continue;

    const container = invComp.container;
    if (!container) continue;

    for (let i = 0; i < container.size; i++) {
      const item = container.getItem(i);
      if (item && item.typeId === "minecraft:jukebox") {
        const newItem = new ItemStack("moremusicdiscs:jukebox", item.amount);
        newItem.nameTag = "§r§fJukebox";
        container.setItem(i, newItem);
      }
    }
  }
}, 20); // every 1s

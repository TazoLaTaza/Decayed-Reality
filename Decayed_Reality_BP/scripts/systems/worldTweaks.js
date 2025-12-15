import { system, world, BlockTypes, ItemStack } from "@minecraft/server";
import { overworld, cache } from "./cache";


const overworld = world.getDimension("overworld");

// ------------------------ CACHES ------------------------
const cache = {
  clusters: [],
  stormHeads: [],
  targets: [],
  cmdVisuals: [],
  items: [],
};

system.runInterval(() => {
  try {
    cache.clusters = overworld.getEntities({ type: "decayed:cluster" });
  } catch { cache.clusters = []; }

  try {
    cache.stormHeads = overworld.getEntities({ type: "decayed:storm_head" });
  } catch { cache.stormHeads = []; }

  try {
    cache.targets = overworld.getEntities({ type: "misc:target" });
  } catch { cache.targets = []; }

  try {
    cache.cmdVisuals = overworld.getEntities({ type: "decayed:command_block_visuals" });
  } catch { cache.cmdVisuals = []; }

  try {
    cache.items = overworld.getEntities({ type: "minecraft:item" });
  } catch { cache.items = []; }
}, 20); // refresh ~1s

// ------------------------ HELPERS ------------------------
function floorBlockPos(loc) {
  return { x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) };
}

function getBlockSafe(dim, pos) {
  try { return dim.getBlock(pos); } catch { return null; }
}

function setBlockTypeSafe(block, typeId) {
  try { block.setType(typeId); } catch {}
}

function hasItemAnywhere(entity, wantedTypeIds) {
  // Matches selector hasitem-ish behavior using Script API.
  // Works if your entity has an inventory container (clusters usually do in your addon).
  try {
    const cont = entity.getComponent("inventory")?.container;
    if (!cont) return false;

    const size = cont.size ?? 0;
    for (let i = 0; i < size; i++) {
      const it = cont.getItem(i);
      if (!it) continue;
      if (wantedTypeIds.has(it.typeId)) return true;
    }
  } catch {}
  return false;
}

function getScore(entity, objectiveName) {
  // Reads scoreboard objective "build" the same way your mcfunction uses scores={build=#}
  try {
    const obj = world.scoreboard.getObjective(objectiveName);
    if (!obj) return null;

    // getScore accepts an Entity in modern Script API; on older runtimes it can accept a participant
    try {
      const s = obj.getScore(entity);
      return typeof s === "number" ? s : null;
    } catch {
      // fallback: try participant
      const p = obj.getParticipants().find(pp => pp.displayName === entity.nameTag);
      if (!p) return null;
      const s = obj.getScore(p);
      return typeof s === "number" ? s : null;
    }
  } catch {
    return null;
  }
}

// ============================================================
//  1) Command Block Visuals cleanup (command_block.mcfunction)
//     If visuals exist but the real block isn't there -> despawn
// ============================================================
system.runInterval(() => {
  const visuals = cache.cmdVisuals;
  if (!visuals.length) return;

  for (const v of visuals) {
    if (!v || !v.isValid?.()) continue;

    const bPos = floorBlockPos(v.location);
    const block = getBlockSafe(overworld, bPos);

    // Original mcfunction is truncated, but clearly checks command block exists.
    // We'll use your namespace block:
    const isCmdBlock = block && block.typeId === "decayed:command_block";

    if (!isCmdBlock) {
      try { v.triggerEvent("instant_despawn"); } catch {}
      // fallback if your despawn is handled by /event
      try { v.runCommandAsync(`event entity @s instant_despawn`); } catch {}
    }
  }
}, 10);

// ============================================================
const BUILD_ITEMS = new Set([

  "minecraft:oak_planks",
  "minecraft:spruce_planks",
  "minecraft:birch_planks",
  "minecraft:jungle_planks",
  "minecraft:acacia_planks",
  "minecraft:dark_oak_planks",
  "minecraft:mangrove_planks",
  "minecraft:cherry_planks",
  "minecraft:bamboo_planks",
  "minecraft:crimson_planks",
  "minecraft:warped_planks",

  "minecraft:oak_log",
  "minecraft:spruce_log",
  "minecraft:birch_log",
  "minecraft:jungle_log",
  "minecraft:acacia_log",
  "minecraft:dark_oak_log",
  "minecraft:mangrove_log",
  "minecraft:cherry_log",
  "minecraft:bamboo_block",
  "minecraft:crimson_stem",
  "minecraft:warped_stem",

  "minecraft:cobblestone",
  "minecraft:stone",
  "minecraft:stone_bricks",
  "minecraft:deepslate",
  "minecraft:cobbled_deepslate",
  "minecraft:polished_deepslate",
  "minecraft:deepslate_bricks",
  "minecraft:bricks",
  "minecraft:nether_bricks",
  "minecraft:end_stone",
  "minecraft:end_stone_bricks",
  "minecraft:sandstone",
  "minecraft:red_sandstone",
  "minecraft:quartz_block",


  "minecraft:white_concrete",
  "minecraft:gray_concrete",
  "minecraft:black_concrete",
  "minecraft:terracotta",
  "minecraft:white_terracotta",
  "minecraft:gray_terracotta",
  "minecraft:black_terracotta",


  "minecraft:glass",
  "minecraft:glass_pane",


  "minecraft:oak_stairs",
  "minecraft:spruce_stairs",
  "minecraft:stone_stairs",
  "minecraft:cobblestone_stairs",
  "minecraft:brick_stairs",
  "minecraft:oak_slab",
  "minecraft:stone_slab",
  "minecraft:cobblestone_slab",


  "minecraft:crafting_table",
  "minecraft:chest",
  "minecraft:furnace",
  "minecraft:barrel",
  "minecraft:smithing_table",
  "minecraft:stonecutter",
  "minecraft:anvil",
]);


const BUILD_PATTERNS = new Map([
  [1, { dx: 0, dy: 1, dz: 0, tag: "decayed:beam" }],
  [2, { dx: 1, dy: 1, dz: 0, tag: "decayed:beam" }],
  [3, { dx: 0, dy: 2, dz: 0, tag: "decayed:beam" }],
  [4, { dx: -1, dy: 1, dz: 1, tag: "decayed:beam" }],
  [5, { dx: 1, dy: 1, dz: -1, tag: "decayed:beam" }],
  [6, { dx: 2, dy: 2, dz: 1, tag: "decayed:beam" }],
  [7, { dx: -2, dy: 2, dz: 2, tag: "decayed:beam" }],
  [8, { dx: -2, dy: 1, dz: -1, tag: "decayed:beam" }],
  [9, { dx: 0, dy: 0, dz: 0, tag: "decayed:beam_spread" }],
  [10, { dx: 0, dy: 0, dz: 0, tag: "decayed:beam_spread" }],
]);

let lastBuildSpawnTick = 0;

system.runInterval(() => {
  const clusters = cache.clusters;
  const targets = cache.targets;

  // 2a) detect whether we "need" a target at all
  let needsTarget = false;
  for (const c of clusters) {
    if (!c || !c.isValid?.()) continue;
    if (hasItemAnywhere(c, BUILD_ITEMS)) {
      needsTarget = true;
      break;
    }
  }

  // 2b) ensure target exists if needed
  if (needsTarget && targets.length === 0) {
    // Spawn one target at the first relevant cluster
    for (const c of clusters) {
      if (!c || !c.isValid?.()) continue;
      if (!hasItemAnywhere(c, BUILD_ITEMS)) continue;

      try {
        overworld.spawnEntity("misc:target", c.location);
      } catch {}
      break;
    }
  }

  // 2c) if no targets exist => storm heads not distracted
  if (!needsTarget || cache.targets.length === 0) {
    for (const head of cache.stormHeads) {
      if (!head || !head.isValid?.()) continue;
      if (!head.hasTag?.("distracted")) continue;

      try { head.triggerEvent("not_distracted"); } catch {}
      try { head.runCommandAsync(`event entity @s not_distracted`); } catch {}
    }
    return;
  }

  const now = system.currentTick;
  if (now - lastBuildSpawnTick < 10) return; // every 10 ticks max
  lastBuildSpawnTick = now;

  for (const t of cache.targets) {
    if (!t || !t.isValid?.()) continue;

    const build = getScore(t, "build");
    if (!build) continue;

    const def = BUILD_PATTERNS.get(build);
    if (!def) continue;

    try {
      const pos = {
        x: t.location.x + def.dx,
        y: t.location.y + def.dy,
        z: t.location.z + def.dz,
      };

      const spawned = overworld.spawnEntity("decayed:cluster", pos);
      // Apply your tags like the summon arguments do
      if (spawned && spawned.isValid?.()) {
        try { spawned.addTag(def.tag); } catch {}
      }
    } catch {}
  }
}, 10);

const WITHER_STAR_NAME =
  '§i§f§y§o§u§s§e§e§t§h§i§s§y§o§u§a§r§e§c§o§o§k§e§d§rWither Star';

// Pyramid sizes: 3x3 at y-1, 5x5 at y-2, 7x7 at y-3, centered under beacon
function checkBeaconPyramid(dim, beaconPos) {
  // y-1: 3x3 radius 1
  // y-2: 5x5 radius 2
  // y-3: 7x7 radius 3
  const layers = [
    { yOff: -1, r: 1 },
    { yOff: -2, r: 2 },
    { yOff: -3, r: 3 },
  ];

  for (const layer of layers) {
    const y = beaconPos.y + layer.yOff;
    const r = layer.r;

    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const b = getBlockSafe(dim, { x: beaconPos.x + dx, y, z: beaconPos.z + dz });
        if (!b || b.typeId !== "minecraft:iron_block") return false;
      }
    }
  }
  return true;
}

system.runInterval(() => {
  const items = cache.items;
  if (!items.length) return;

  for (const itEnt of items) {
    if (!itEnt || !itEnt.isValid?.()) continue;


    if ((itEnt.nameTag ?? "") !== WITHER_STAR_NAME) continue;

    const pos = floorBlockPos(itEnt.location);

    const beaconPos = { x: pos.x, y: pos.y - 1, z: pos.z };
    const beaconBlock = getBlockSafe(overworld, beaconPos);
    if (!beaconBlock || beaconBlock.typeId !== "minecraft:beacon") continue;

    if (!checkBeaconPyramid(overworld, beaconPos)) continue;

    const spawnPos = { x: beaconPos.x + 0.5, y: beaconPos.y + 1, z: beaconPos.z + 0.5 };

    // Avoid spamming duplicates: only spawn if none near
    let already = false;
    try {
      const near = overworld.getEntities({ type: "decayed:powered_beacon", location: spawnPos, maxDistance: 2 });
      already = near.length > 0;
    } catch {}

    if (!already) {
      try { overworld.spawnEntity("decayed:powered_beacon", spawnPos); } catch {}
    }
  }
}, 20);








































// -------------------- Piston + Stone Breaker --------------------
world.afterEvents.entitySpawn.subscribe((event) => {
    const entity = event.entity

    if (entity.typeId !== "decayed:flesh_deposit") return

    system.run(() => {
        // Random angle in radians for direction
        const angle = Math.random() * Math.PI * 2

        // Customize impulse strengths
        const lateralStrength = 1.7
        const upwardStrength = 0.6

        // Impulse vector
        const impulse = {
            x: Math.cos(angle) * lateralStrength,
            y: upwardStrength,
            z: Math.sin(angle) * lateralStrength
        }

        entity.applyImpulse(impulse)
    })
})

let pistonScanIndex = 0;

system.runInterval(() => {
  const players = cache.players ?? [];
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

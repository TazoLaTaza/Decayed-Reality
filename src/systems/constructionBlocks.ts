import { isClusterSourceBlockType, isStormTerrainException } from "../clusters/sourceEligibility.js";

const protectedBlocks = new Set([
  "air",
  "obsidian",
  "cave_air",
  "void_air",
  "water",
  "flowing_water",
  "lava",
  "flowing_lava",
  "bedrock",
  "barrier",
  "structure_void",
  "structure_block",
  "command_block",
  "chain_command_block",
  "repeating_command_block",
  "jigsaw",
  "allow",
  "deny",
  "border_block",
]);
const furnishings = new Set([
  "crafting_table",
  "smithing_table",
  "cartography_table",
  "fletching_table",
  "enchanting_table",
  "enchantment_table",
  "stonecutter",
  "stonecutter_block",
  "loom",
  "grindstone",
  "lectern",
  "composter",
  "furnace",
  "blast_furnace",
  "smoker",
  "brewing_stand",
  "chest",
  "trapped_chest",
  "ender_chest",
  "barrel",
  "bookshelf",
  "chiseled_bookshelf",
  "anvil",
  "chipped_anvil",
  "damaged_anvil",
  "bell",
  "cauldron",
  "hopper",
  "dispenser",
  "dropper",
  "piston",
  "sticky_piston",
  "observer",
  "beacon",
  "lodestone",
  "respawn_anchor",
  "jukebox",
  "noteblock",
  "target",
  "redstone_lamp",
  "lit_redstone_lamp",
  "daylight_detector",
  "repeater",
  "comparator",
  "lever",
  "scaffolding",
]);
const metals = new Set([
  "iron_block",
  "gold_block",
  "diamond_block",
  "emerald_block",
  "lapis_block",
  "redstone_block",
  "coal_block",
  "netherite_block",
  "quartz_block",
  "quartz_bricks",
  "quartz_pillar",
  "smooth_quartz",
  "iron_bars",
  "chain",
  "iron_chain",
]);

export const constructionWeight = (typeId: string): number => {
  const id = typeId.startsWith("minecraft:") ? typeId.slice(10) : typeId;
  if (!id || id.includes(":") || protectedBlocks.has(id)) return 0;
  if (furnishings.has(id)) return 3;
  if (
    metals.has(id) ||
    /^(?:waxed_)?(?:(?:exposed|weathered|oxidized)_)?(?:cut_)?copper(?:_block|_grate|_bulb)?$/.test(id)
  )
    return 2.5;
  if (/(?:^|_)(?:door|trapdoor|glass|glass_pane|stained_glass|stained_glass_pane)$/.test(id)) return 2.6;
  if (/(?:^|_)(?:log|wood)$/.test(id)) return 2.7;
  if (/(?:^|_)planks$/.test(id) || id.startsWith("stripped_")) return 2.4;
  if (/(?:^|_)(?:stairs|slab|slab\d|double_slab|fence|fence_gate|wall)$/.test(id)) return 1.8;
  if (
    /(?:^|_)(?:bricks|brick_block|tiles)$/.test(id) ||
    /^(?:mossy_)?cobblestone$/.test(id) ||
    id === "stonebrick" ||
    id === "nether_brick"
  )
    return 1.9;
  if (
    id.startsWith("polished_") ||
    id.startsWith("chiseled_") ||
    /^(?:cut|smooth)_(?:red_)?sandstone$/.test(id) ||
    id === "smooth_stone"
  )
    return 1.6;
  if (/(?:^|_)(?:concrete|concrete_powder|wool|carpet|terracotta|hardened_clay)$/.test(id)) return 1.5;
  if (
    /(?:^|_)(?:bed|lantern|torch|campfire|sign|wall_sign|hanging_sign|button|pressure_plate|rail)$/.test(id)
  )
    return 2.2;
  if (id === "dark_prismarine" || id === "prismarine_bricks" || id.startsWith("purpur_")) return 1.4;
  return 0;
};

const naturalTerrain = new Set([
  "dirt",
  "grass",
  "grass_block",
  "podzol",
  "mycelium",
  "coarse_dirt",
  "rooted_dirt",
  "mud",
  "packed_mud",
  "clay",
  "stone",
  "granite",
  "diorite",
  "andesite",
  "deepslate",
  "tuff",
  "calcite",
  "dripstone_block",
  "sand",
  "red_sand",
  "gravel",
  "sandstone",
  "red_sandstone",
  "netherrack",
  "soul_sand",
  "soul_soil",
  "basalt",
  "smooth_basalt",
  "blackstone",
  "end_stone",
  "snow",
  "snow_layer",
  "snow_block",
  "ice",
  "packed_ice",
  "blue_ice",
  "frosted_ice",
  "obsidian",
  "moss_block",
  "moss_carpet",
  "sculk",
  "sculk_catalyst",
  "sculk_vein",
]);

/** Tree-like natural terrain blocks that should still count as terrain sources. Logs and wood are construction materials. */
export const isTerrainTreeBlock = (typeId: string): boolean => {
  if (!isClusterSourceBlockType(typeId)) return false;
  const id = typeId.startsWith("minecraft:") ? typeId.slice(10) : typeId;
  return /(?:_leaves)$/.test(id);
};

export const isTerrainClusterSourceBlock = (typeId: string): boolean => {
  if (!isClusterSourceBlockType(typeId)) return false;
  if (isStormTerrainException(typeId)) return true;
  const id = typeId.startsWith("minecraft:") ? typeId.slice(10) : typeId;
  if (!id || id.includes(":") || constructionWeight(typeId) > 0) return false;
  return naturalTerrain.has(id) || isTerrainTreeBlock(typeId) || /_ore$/.test(id);
};
export const isTerrainGroundBlock = (typeId: string): boolean =>
  isTerrainClusterSourceBlock(typeId) && !isTerrainTreeBlock(typeId);

export type TerrainClusterVisual = { material: number; grass: boolean; transparent: boolean };
const terrainMaterials: Record<string, number> = {
  grass: 1,
  grass_block: 1,
  dirt: 2,
  coarse_dirt: 3,
  stone: 4,
  granite: 5,
  diorite: 6,
  andesite: 7,
  gravel: 9,
  sand: 10,
  red_sand: 11,
  coal_ore: 21,
  copper_ore: 22,
  diamond_ore: 23,
  emerald_ore: 24,
  gold_ore: 25,
  iron_ore: 26,
  lapis_ore: 27,
  quartz_ore: 28,
  nether_quartz_ore: 28,
  redstone_ore: 29,
  netherrack: 31,
  podzol: 32,
  acacia_leaves: 33,
  birch_leaves: 34,
  dark_oak_leaves: 35,
  jungle_leaves: 36,
  oak_leaves: 37,
  spruce_leaves: 38,
  mycelium: 50,
  snow: 51,
  snow_layer: 51,
  snow_block: 51,
  end_stone: 53,
  sandstone: 56,
  red_sandstone: 57,
  oak_log: 128,
  spruce_log: 129,
  birch_log: 130,
  jungle_log: 131,
  acacia_log: 132,
  dark_oak_log: 133,
  ice: 135,
  blue_ice: 136,
  packed_ice: 137,
  frosted_ice: 135,
  obsidian: 138,
  clay: 140,
  mangrove_log: 158,
  cherry_log: 159,
  cherry_leaves: 160,
  deepslate: 180,
};

/** Maps a natural source block to the copied terrain-cluster texture table. */
export const terrainClusterVisual = (typeId: string): TerrainClusterVisual => {
  const id = typeId.startsWith("minecraft:") ? typeId.slice(10) : typeId;
  let material = isStormTerrainException(typeId) ? 183 : terrainMaterials[id];
  if (material === undefined) {
    if (id.endsWith("_leaves")) material = 37;
    else if (id.endsWith("_log") || id.endsWith("_wood")) material = 128;
    else if (id.endsWith("_ore")) material = id.startsWith("deepslate_") ? 180 : 4;
    else if (id.includes("ice")) material = 135;
    else if (id.includes("sand")) material = 10;
    else if (id.includes("dirt") || id === "mud" || id === "packed_mud" || id.startsWith("moss"))
      material = 2;
    else if (id === "blackstone" || id.includes("basalt") || id.startsWith("sculk")) material = 180;
    else material = 4;
  }
  return {
    material,
    grass: id === "grass" || id === "grass_block" || id === "podzol" || id === "mycelium",
    transparent: id.endsWith("_leaves"),
  };
};

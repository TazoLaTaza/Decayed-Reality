const protectedBlocks=new Set(["air","cave_air","void_air","water","flowing_water","lava","flowing_lava","bedrock","barrier","structure_void","structure_block","command_block","chain_command_block","repeating_command_block","jigsaw","allow","deny","border_block"]);
const furnishings=new Set(["crafting_table","smithing_table","cartography_table","fletching_table","enchanting_table","enchantment_table","stonecutter","stonecutter_block","loom","grindstone","lectern","composter","furnace","blast_furnace","smoker","brewing_stand","chest","trapped_chest","ender_chest","barrel","bookshelf","chiseled_bookshelf","anvil","chipped_anvil","damaged_anvil","bell","cauldron","hopper","dispenser","dropper","piston","sticky_piston","observer","beacon","lodestone","respawn_anchor","jukebox","noteblock","target","redstone_lamp","lit_redstone_lamp","daylight_detector","repeater","comparator","lever","scaffolding"]);
const metals=new Set(["iron_block","gold_block","diamond_block","emerald_block","lapis_block","redstone_block","coal_block","netherite_block","quartz_block","quartz_bricks","quartz_pillar","smooth_quartz","iron_bars","chain","iron_chain"]);

export const constructionWeight=(typeId:string):number=>{
  const id=typeId.startsWith("minecraft:")?typeId.slice(10):typeId;
  if(!id||id.includes(":")||protectedBlocks.has(id))return 0;
  if(furnishings.has(id))return 3;
  if(metals.has(id)||/^(?:waxed_)?(?:(?:exposed|weathered|oxidized)_)?(?:cut_)?copper(?:_block|_grate|_bulb)?$/.test(id))return 2.5;
  if(/(?:^|_)(?:door|trapdoor|glass|glass_pane|stained_glass|stained_glass_pane)$/.test(id))return 2.6;
  if(/(?:^|_)planks$/.test(id)||id.startsWith("stripped_"))return 2.4;
  if(/(?:^|_)(?:stairs|slab|slab\d|double_slab|fence|fence_gate|wall)$/.test(id))return 1.8;
  if(/(?:^|_)(?:bricks|brick_block|tiles)$/.test(id)||/^(?:mossy_)?cobblestone$/.test(id)||id==="stonebrick"||id==="nether_brick")return 1.9;
  if(id.startsWith("polished_")||id.startsWith("chiseled_")||/^(?:cut|smooth)_(?:red_)?sandstone$/.test(id)||id==="smooth_stone")return 1.6;
  if(/(?:^|_)(?:concrete|concrete_powder|wool|carpet|terracotta|hardened_clay)$/.test(id))return 1.5;
  if(/(?:^|_)(?:bed|lantern|torch|campfire|sign|wall_sign|hanging_sign|button|pressure_plate|rail)$/.test(id))return 2.2;
  if(id==="dark_prismarine"||id==="prismarine_bricks"||id.startsWith("purpur_"))return 1.4;
  return 0;
};

const naturalTerrain=new Set([
  "dirt","grass_block","podzol","mycelium","coarse_dirt","rooted_dirt","mud","packed_mud","clay",
  "stone","granite","diorite","andesite","deepslate","tuff","calcite","dripstone_block",
  "sand","red_sand","gravel","sandstone","red_sandstone",
  "netherrack","soul_sand","soul_soil","basalt","smooth_basalt","blackstone","end_stone",
  "snow","snow_layer","snow_block","ice","packed_ice","blue_ice","frosted_ice","obsidian",
  "moss_block","moss_carpet","sculk","sculk_catalyst","sculk_vein"
]);

/** True only for natural terrain/environment sources used by large terrain clusters. */
export const isTerrainClusterSourceBlock=(typeId:string):boolean=>{
  const id=typeId.startsWith("minecraft:")?typeId.slice(10):typeId;
  if(!id||id.includes(":")||constructionWeight(typeId)>0)return false;
  return naturalTerrain.has(id)||/(?:_leaves|_log|_wood|_ore)$/.test(id);
};

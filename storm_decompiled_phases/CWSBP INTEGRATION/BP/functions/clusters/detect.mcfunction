execute at @s positioned ~~-1~ if block ~ ~-1 ~ bedrock run event entity @s on:death
execute at @s positioned ~~-1~ if block ~ ~-1 ~ air run event entity @s on:death
execute at @s positioned ~~-1~ if block ~ ~-1 ~ water run event entity @s on:death
execute at @s positioned ~~-1~ if block ~ ~-1 ~ lava run event entity @s on:death
execute at @s positioned ~~-1~ if block ~ ~-1 ~ grass unless block ~ ~ ~ snow run event entity @s grass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ grass if block ~ ~ ~ snow_layer run event entity @s snowy_grass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ dirt ["dirt_type"="normal"] run event entity @s dirt
execute at @s positioned ~~-1~ if block ~ ~-1 ~ dirt ["dirt_type"="coarse"] run event entity @s coarse_dirt
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stone ["stone_type"="stone"] run event entity @s stone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stone ["stone_type"="granite"] run event entity @s granite_stone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stone ["stone_type"="diorite"] run event entity @s diorite_stone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stone ["stone_type"="andesite"] run event entity @s andesite_stone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ sand ["sand_type"="normal"] run event entity @s sand
execute at @s positioned ~~-1~ if block ~ ~-1 ~ sand ["sand_type"="red"] run event entity @s red_sand
execute at @s positioned ~~-1~ if block ~ ~-1 ~ gravel run event entity @s gravel
execute at @s positioned ~~-1~ if block ~ ~-1 ~ coal_block run event entity @s coal_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ diamond_block run event entity @s diamond_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ emerald_block run event entity @s emerald_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ gold_block run event entity @s gold_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ iron_block run event entity @s iron_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ lapis_block run event entity @s lapis_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ netherite_block run event entity @s netherite_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ quartz_block ["chisel_type"="default","pillar_axis"="x"] run event entity @s quartz_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ redstone_block run event entity @s redstone_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ coal_ore run event entity @s coal_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ copper_ore run event entity @s copper_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ diamond_ore run event entity @s diamond_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ emerald_ore run event entity @s emerald_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ gold_ore run event entity @s gold_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ iron_ore run event entity @s iron_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ lapis_ore run event entity @s lapis_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ quartz_ore run event entity @s quartz_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ redstone_ore run event entity @s redstone_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ grass_path run event entity @s grass_path
execute at @s positioned ~~-1~ if block ~ ~-1 ~ netherrack run event entity @s netherrack
execute at @s positioned ~~-1~ if block ~ ~-1 ~ podzol run event entity @s podzol
execute at @s positioned ~~-1~ if block ~ ~-1 ~ oak_leaves run event entity @s leaves0
execute at @s positioned ~~-1~ if block ~ ~-1 ~ spruce_leaves run event entity @s leaves1
execute at @s positioned ~~-1~ if block ~ ~-1 ~ birch_leaves  run event entity @s leaves2
execute at @s positioned ~~-1~ if block ~ ~-1 ~ jungle_leaves run event entity @s leaves3
execute at @s positioned ~~-1~ if block ~ ~-1 ~ acacia_leaves run event entity @s leaves4
execute at @s positioned ~~-1~ if block ~ ~-1 ~ dark_oak_leaves run event entity @s leaves5
execute at @s positioned ~~-1~ if block ~ ~-1 ~ planks ["wood_type"="oak"] run event entity @s planks0
execute at @s positioned ~~-1~ if block ~ ~-1 ~ planks ["wood_type"="spruce"] run event entity @s planks1
execute at @s positioned ~~-1~ if block ~ ~-1 ~ planks ["wood_type"="birch"] run event entity @s planks2
execute at @s positioned ~~-1~ if block ~ ~-1 ~ planks ["wood_type"="jungle"] run event entity @s planks3
execute at @s positioned ~~-1~ if block ~ ~-1 ~ planks ["wood_type"="acacia"] run event entity @s planks4
execute at @s positioned ~~-1~ if block ~ ~-1 ~ planks ["wood_type"="dark_oak"] run event entity @s planks5
execute at @s positioned ~~-1~ if block ~ ~-1 ~ crimson_planks run event entity @s nether_planks0
execute at @s positioned ~~-1~ if block ~ ~-1 ~ warped_planks run event entity @s nether_planks1
execute at @s positioned ~~-1~ if block ~ ~-1 ~ brick_block run event entity @s brick_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ cobblestone run event entity @s cobblestone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ melon_block run event entity @s melon
execute at @s positioned ~~-1~ if block ~ ~-1 ~ mycelium run event entity @s mycelium
execute at @s positioned ~~-1~ if block ~ ~-1 ~ snow run event entity @s snow
execute at @s positioned ~~-1~ if block ~ ~-1 ~ crafting_table run event entity @s crafting_table
execute at @s positioned ~~-1~ if block ~ ~-1 ~ end_stone run event entity @s end_stone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ end_bricks run event entity @s end_stone_bricks
execute at @s positioned ~~-1~ if block ~ ~-1 ~ hay_block run event entity @s hay_bale
execute at @s positioned ~~-1~ if block ~ ~-1 ~ lit_redstone_ore run event entity @s redstone_ore
execute at @s positioned ~~-1~ if block ~ ~-1 ~ sandstone ["sand_stone_type"="default"] run event entity @s sandstone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ red_sandstone ["sand_stone_type"="default"] run event entity @s red_sandstone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ sandstone ["sand_stone_type"="heiroglyphs"] run event entity @s chiseled_sandstone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ red_sandstone ["sand_stone_type"="heiroglyphs"] run event entity @s red_chiseled_sandstone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ sandstone ["sand_stone_type"="cut"] run event entity @s cut_sandstone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ red_sandstone ["sand_stone_type"="cut"] run event entity @s red_cut_sandstone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ sandstone ["sand_stone_type"="smooth"] run event entity @s smooth_sandstone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ red_sandstone ["sand_stone_type"="smooth"] run event entity @s red_smooth_sandstone
execute at @s positioned ~~-1~ if block ~ ~-1 ~ white_concrete_powder run event entity @s concretepowder_white
execute at @s positioned ~~-1~ if block ~ ~-1 ~ orange_concrete_powder run event entity @s concretepowder_orange
execute at @s positioned ~~-1~ if block ~ ~-1 ~ magenta_concrete_powder run event entity @s concretepowder_magenta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ light_blue_concrete_powder run event entity @s concretepowder_lightblue
execute at @s positioned ~~-1~ if block ~ ~-1 ~ yellow_concrete_powder run event entity @s concretepowder_yellow
execute at @s positioned ~~-1~ if block ~ ~-1 ~ lime_concrete_powder run event entity @s concretepowder_green
execute at @s positioned ~~-1~ if block ~ ~-1 ~ pink_concrete_powder run event entity @s concretepowder_pink
execute at @s positioned ~~-1~ if block ~ ~-1 ~ gray_concrete_powder run event entity @s concretepowder_grey
execute at @s positioned ~~-1~ if block ~ ~-1 ~ light_gray_concrete_powder run event entity @s concretepowder_silver
execute at @s positioned ~~-1~ if block ~ ~-1 ~ cyan_concrete_powder run event entity @s concretepowder_cyan
execute at @s positioned ~~-1~ if block ~ ~-1 ~ purple_concrete_powder run event entity @s concretepowder_purple
execute at @s positioned ~~-1~ if block ~ ~-1 ~ blue_concrete_powder run event entity @s concretepowder_blue
execute at @s positioned ~~-1~ if block ~ ~-1 ~ brown_concrete_powder run event entity @s concretepowder_brown
execute at @s positioned ~~-1~ if block ~ ~-1 ~ green_concrete_powder run event entity @s concretepowder_darkgreen
execute at @s positioned ~~-1~ if block ~ ~-1 ~ red_concrete_powder run event entity @s concretepowder_red
execute at @s positioned ~~-1~ if block ~ ~-1 ~ black_concrete_powder run event entity @s concretepowder_black
execute at @s positioned ~~-1~ if block ~ ~-1 ~ white_wool run event entity @s white_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ orange_wool run event entity @s orange_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ magenta_wool run event entity @s magenta_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ light_blue_wool run event entity @s light_blue_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ yellow_wool run event entity @s yellow_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ lime_wool run event entity @s lime_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ pink_wool run event entity @s pink_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ gray_wool run event entity @s gray_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ light_gray_wool run event entity @s light_gray_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ cyan_wool run event entity @s cyan_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ purple_wool run event entity @s purple_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ blue_wool run event entity @s blue_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ brown_wool run event entity @s brown_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ green_wool run event entity @s green_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ red_wool run event entity @s red_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ black_wool run event entity @s black_wool
execute at @s positioned ~~-1~ if block ~ ~-1 ~ white_concrete run event entity @s white_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ orange_concrete run event entity @s orange_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ magenta_concrete run event entity @s magenta_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ light_blue_concrete run event entity @s light_blue_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ yellow_concrete run event entity @s yellow_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ lime_concrete run event entity @s lime_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ pink_concrete run event entity @s pink_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ gray_concrete run event entity @s gray_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ light_gray_concrete run event entity @s light_gray_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ cyan_concrete run event entity @s cyan_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ purple_concrete run event entity @s purple_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ blue_concrete run event entity @s blue_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ brown_concrete run event entity @s brown_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ green_concrete run event entity @s green_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ red_concrete run event entity @s red_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ black_concrete run event entity @s black_concrete
execute at @s positioned ~~-1~ if block ~ ~-1 ~ white_stained_glass run event entity @s white_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ orange_stained_glass run event entity @s orange_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ magenta_stained_glass run event entity @s magenta_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ light_blue_stained_glass run event entity @s light_blue_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ yellow_stained_glass run event entity @s yellow_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ lime_stained_glass run event entity @s lime_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ pink_stained_glass run event entity @s pink_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ gray_stained_glass run event entity @s gray_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ light_gray_stained_glass run event entity @s light_gray_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ cyan_stained_glass run event entity @s cyan_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ purple_stained_glass run event entity @s purple_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ blue_stained_glass run event entity @s blue_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ brown_stained_glass run event entity @s brown_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ green_stained_glass run event entity @s green_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ red_stained_glass run event entity @s red_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ black_stained_glass run event entity @s black_stained_glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ oak_log run event entity @s oak_log
execute at @s positioned ~~-1~ if block ~ ~-1 ~ spruce_log run event entity @s spruce_log
execute at @s positioned ~~-1~ if block ~ ~-1 ~ birch_log run event entity @s birch_log
execute at @s positioned ~~-1~ if block ~ ~-1 ~ jungle_log run event entity @s jungle_log
execute at @s positioned ~~-1~ if block ~ ~-1 ~ acacia_log run event entity @s acacia_log
execute at @s positioned ~~-1~ if block ~ ~-1 ~ dark_oak_log run event entity @s dark_oak_log
execute at @s positioned ~~-1~ if block ~ ~-1 ~ glass run event entity @s glass
execute at @s positioned ~~-1~ if block ~ ~-1 ~ ice run event entity @s ice
execute at @s positioned ~~-1~ if block ~ ~-1 ~ packed_ice run event entity @s packed_ice
execute at @s positioned ~~-1~ if block ~ ~-1 ~ blue_ice run event entity @s blue_ice
execute at @s positioned ~~-1~ if block ~ ~-1 ~ obsidian run event entity @s obsidian
execute at @s positioned ~~-1~ if block ~ ~-1 ~ bone_block run event entity @s bone_block
execute at @s positioned ~~-1~ if block ~ ~-1 ~ clay run event entity @s clay
execute at @s positioned ~~-1~ if block ~ ~-1 ~ hardened_clay run event entity @s terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="white"] run event entity @s white_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="orange"] run event entity @s orange_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="magenta"] run event entity @s magenta_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="light_blue"] run event entity @s light_blue_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="yellow"] run event entity @s yellow_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="lime"] run event entity @s lime_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="pink"] run event entity @s pink_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="gray"] run event entity @s gray_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="light_gray"] run event entity @s light_gray_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="cyan"] run event entity @s cyan_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="purple"] run event entity @s purple_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="blue"] run event entity @s blue_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="brown"] run event entity @s brown_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="green"] run event entity @s green_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="red"] run event entity @s red_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ stained_hardened_clay ["color"="black"] run event entity @s black_terracotta
execute at @s positioned ~~-1~ if block ~ ~-1 ~ mangrove_log run event entity @s mangrove_log
execute at @s positioned ~~-1~ if block ~ ~-1 ~ cherry_log run event entity @s cherry_log
execute at @s positioned ~~-1~ if block ~ ~-1 ~ cherry_leaves run event entity @s cherry_leaves
execute at @s positioned ~~-1~ if block ~ ~-1 ~ mangrove_planks run event entity @s mangrove_planks
execute at @s positioned ~~-1~ if block ~ ~-1 ~ cherry_planks run event entity @s cherry_planks
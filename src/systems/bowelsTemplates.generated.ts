// Generated deterministically by tools/gen-bowels-from-mcworld.mjs
// DO NOT EDIT BY HAND. All 26,447 non-air blocks and 33 block types from b.mcworld are preserved.
import type { BowelsModuleKind } from "./bowelsLayout.js";

export interface BowelsBlockPaletteEntry {
  readonly name: string;
  readonly states: Record<string, string | number | boolean>;
}

export const BOWELS_TEMPLATE_PALETTE = ["decayed:withered_cobblestone","decayed:withered_compressed_sand","decayed:withered_stone","decayed:withered_tiles","decayed:withered_planks","decayed:withered_compressed_wood","decayed:storm_flesh_a","decayed:bleeding_storm_flesh","minecraft:obsidian","decayed:rotted_vine","decayed:withered_roots","decayed:meat_pillar_middle","decayed:meat_pillar_top","decayed:meat_pillar_bottom","decayed:storm_flesh_g","minecraft:crimson_stairs","decayed:storm_flesh_e","decayed:storm_flesh_f","decayed:withered_bush_middle","decayed:twisted_withered_mushroom","decayed:wither_slime","decayed:withered_bush_top","decayed:withered_bush_bottom","decayed:withered_mushroom","decayed:chiseled_withered_tiles","decayed:withered_mushroom_model","decayed:withering_root_patch","minecraft:dirt","decayed:withered_dirt","minecraft:repeating_command_block","minecraft:chain_command_block","decayed:storm_flesh_c","decayed:command_block"] as const;

export const BOWELS_DETAILED_PALETTE: readonly BowelsBlockPaletteEntry[] = [
  {
    "name": "decayed:withered_cobblestone",
    "states": {}
  },
  {
    "name": "decayed:withered_stone",
    "states": {}
  },
  {
    "name": "decayed:withered_tiles",
    "states": {}
  },
  {
    "name": "decayed:withered_planks",
    "states": {}
  },
  {
    "name": "decayed:withered_compressed_wood",
    "states": {}
  },
  {
    "name": "decayed:twisted_withered_mushroom",
    "states": {
      "minecraft:block_face": "south"
    }
  },
  {
    "name": "decayed:withered_compressed_sand",
    "states": {}
  },
  {
    "name": "decayed:storm_flesh_a",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:storm_flesh_g",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:storm_flesh_f",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:meat_pillar_bottom",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:meat_pillar_middle",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:meat_pillar_top",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:storm_flesh_e",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:rotted_vine",
    "states": {
      "decayed:down": 0,
      "decayed:east": 0,
      "decayed:north": 0,
      "decayed:south": 1,
      "decayed:up": 0,
      "decayed:variant": 0,
      "decayed:west": 0,
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:withered_bush_top",
    "states": {}
  },
  {
    "name": "decayed:withered_bush_middle",
    "states": {}
  },
  {
    "name": "decayed:withered_bush_bottom",
    "states": {}
  },
  {
    "name": "decayed:bleeding_storm_flesh",
    "states": {
      "decayed:bloodness": "most"
    }
  },
  {
    "name": "decayed:meat_pillar_top",
    "states": {
      "minecraft:block_face": "west"
    }
  },
  {
    "name": "decayed:meat_pillar_middle",
    "states": {
      "minecraft:block_face": "west"
    }
  },
  {
    "name": "decayed:rotted_vine",
    "states": {
      "decayed:down": 0,
      "decayed:east": 0,
      "decayed:north": 0,
      "decayed:south": 0,
      "decayed:up": 1,
      "decayed:variant": 0,
      "decayed:west": 0,
      "minecraft:block_face": "down"
    }
  },
  {
    "name": "decayed:withered_mushroom",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:meat_pillar_bottom",
    "states": {
      "minecraft:block_face": "west"
    }
  },
  {
    "name": "decayed:withered_mushroom",
    "states": {}
  },
  {
    "name": "decayed:withered_mushroom_model",
    "states": {
      "minecraft:cardinal_direction": "north"
    }
  },
  {
    "name": "decayed:rotted_vine",
    "states": {
      "decayed:down": 1,
      "decayed:east": 0,
      "decayed:north": 0,
      "decayed:south": 0,
      "decayed:up": 0,
      "decayed:variant": 0,
      "decayed:west": 0,
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:withered_roots",
    "states": {
      "custom:layer_state": 0
    }
  },
  {
    "name": "decayed:meat_pillar_bottom",
    "states": {
      "minecraft:block_face": "east"
    }
  },
  {
    "name": "decayed:meat_pillar_middle",
    "states": {
      "minecraft:block_face": "east"
    }
  },
  {
    "name": "decayed:withered_mushroom_model",
    "states": {
      "minecraft:cardinal_direction": "south"
    }
  },
  {
    "name": "decayed:meat_pillar_top",
    "states": {
      "minecraft:block_face": "east"
    }
  },
  {
    "name": "decayed:twisted_withered_mushroom",
    "states": {
      "minecraft:block_face": "down"
    }
  },
  {
    "name": "decayed:rotted_vine",
    "states": {
      "decayed:down": 0,
      "decayed:east": 0,
      "decayed:north": 1,
      "decayed:south": 0,
      "decayed:up": 0,
      "decayed:variant": 0,
      "decayed:west": 0,
      "minecraft:block_face": "south"
    }
  },
  {
    "name": "decayed:meat_pillar_top",
    "states": {
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:meat_pillar_middle",
    "states": {
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:meat_pillar_bottom",
    "states": {
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:withering_root_patch",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:meat_pillar_bottom",
    "states": {
      "minecraft:block_face": "south"
    }
  },
  {
    "name": "decayed:bleeding_storm_flesh",
    "states": {
      "decayed:bloodness": "filled"
    }
  },
  {
    "name": "decayed:bleeding_storm_flesh",
    "states": {
      "decayed:bloodness": "few"
    }
  },
  {
    "name": "decayed:bleeding_storm_flesh",
    "states": {
      "decayed:bloodness": "little"
    }
  },
  {
    "name": "decayed:meat_pillar_middle",
    "states": {
      "minecraft:block_face": "south"
    }
  },
  {
    "name": "decayed:meat_pillar_top",
    "states": {
      "minecraft:block_face": "south"
    }
  },
  {
    "name": "decayed:wither_slime",
    "states": {}
  },
  {
    "name": "decayed:twisted_withered_mushroom",
    "states": {
      "minecraft:block_face": "east"
    }
  },
  {
    "name": "decayed:meat_pillar_top",
    "states": {
      "minecraft:block_face": "down"
    }
  },
  {
    "name": "decayed:meat_pillar_middle",
    "states": {
      "minecraft:block_face": "down"
    }
  },
  {
    "name": "decayed:meat_pillar_bottom",
    "states": {
      "minecraft:block_face": "down"
    }
  },
  {
    "name": "decayed:storm_flesh_f",
    "states": {
      "minecraft:block_face": "east"
    }
  },
  {
    "name": "decayed:rotted_vine",
    "states": {
      "decayed:down": 0,
      "decayed:east": 0,
      "decayed:north": 0,
      "decayed:south": 0,
      "decayed:up": 0,
      "decayed:variant": 0,
      "decayed:west": 1,
      "minecraft:block_face": "east"
    }
  },
  {
    "name": "decayed:storm_flesh_a",
    "states": {
      "minecraft:block_face": "east"
    }
  },
  {
    "name": "decayed:storm_flesh_a",
    "states": {
      "minecraft:block_face": "down"
    }
  },
  {
    "name": "decayed:storm_flesh_e",
    "states": {
      "minecraft:block_face": "south"
    }
  },
  {
    "name": "decayed:storm_flesh_g",
    "states": {
      "minecraft:block_face": "down"
    }
  },
  {
    "name": "decayed:storm_flesh_f",
    "states": {
      "minecraft:block_face": "down"
    }
  },
  {
    "name": "decayed:storm_flesh_g",
    "states": {
      "minecraft:block_face": "south"
    }
  },
  {
    "name": "decayed:storm_flesh_a",
    "states": {
      "minecraft:block_face": "south"
    }
  },
  {
    "name": "minecraft:crimson_stairs",
    "states": {
      "upside_down_bit": 0,
      "weirdo_direction": 2
    }
  },
  {
    "name": "minecraft:crimson_stairs",
    "states": {
      "upside_down_bit": 0,
      "weirdo_direction": 0
    }
  },
  {
    "name": "decayed:withering_root_patch",
    "states": {
      "minecraft:block_face": "east"
    }
  },
  {
    "name": "decayed:withered_mushroom_model",
    "states": {
      "minecraft:cardinal_direction": "east"
    }
  },
  {
    "name": "minecraft:crimson_stairs",
    "states": {
      "minecraft:corner": "none",
      "upside_down_bit": 0,
      "weirdo_direction": 0
    }
  },
  {
    "name": "minecraft:crimson_stairs",
    "states": {
      "upside_down_bit": 0,
      "weirdo_direction": 3
    }
  },
  {
    "name": "minecraft:dirt",
    "states": {}
  },
  {
    "name": "minecraft:obsidian",
    "states": {}
  },
  {
    "name": "minecraft:repeating_command_block",
    "states": {
      "conditional_bit": 0,
      "facing_direction": 5
    }
  },
  {
    "name": "minecraft:chain_command_block",
    "states": {
      "conditional_bit": 1,
      "facing_direction": 5
    }
  },
  {
    "name": "decayed:storm_flesh_e",
    "states": {
      "minecraft:block_face": "down"
    }
  },
  {
    "name": "decayed:twisted_withered_mushroom",
    "states": {
      "minecraft:block_face": "up"
    }
  },
  {
    "name": "decayed:storm_flesh_a",
    "states": {
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:storm_flesh_f",
    "states": {
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:storm_flesh_e",
    "states": {
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:storm_flesh_g",
    "states": {
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:storm_flesh_c",
    "states": {
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:twisted_withered_mushroom",
    "states": {
      "minecraft:block_face": "north"
    }
  },
  {
    "name": "decayed:chiseled_withered_tiles",
    "states": {}
  },
  {
    "name": "decayed:storm_flesh_a",
    "states": {
      "minecraft:block_face": "west"
    }
  },
  {
    "name": "minecraft:crimson_stairs",
    "states": {
      "upside_down_bit": 0,
      "weirdo_direction": 1
    }
  },
  {
    "name": "minecraft:crimson_stairs",
    "states": {
      "minecraft:corner": "none",
      "upside_down_bit": 0,
      "weirdo_direction": 2
    }
  },
  {
    "name": "minecraft:crimson_stairs",
    "states": {
      "minecraft:corner": "none",
      "upside_down_bit": 0,
      "weirdo_direction": 3
    }
  },
  {
    "name": "decayed:command_block",
    "states": {}
  },
  {
    "name": "minecraft:crimson_stairs",
    "states": {
      "minecraft:corner": "none",
      "upside_down_bit": 0,
      "weirdo_direction": 1
    }
  },
  {
    "name": "decayed:twisted_withered_mushroom",
    "states": {
      "minecraft:block_face": "west"
    }
  },
  {
    "name": "decayed:withered_mushroom_model",
    "states": {
      "minecraft:cardinal_direction": "west"
    }
  },
  {
    "name": "decayed:rotted_vine",
    "states": {
      "decayed:down": 0,
      "decayed:east": 1,
      "decayed:north": 0,
      "decayed:south": 0,
      "decayed:up": 0,
      "decayed:variant": 0,
      "decayed:west": 0,
      "minecraft:block_face": "west"
    }
  },
  {
    "name": "decayed:withered_dirt",
    "states": {}
  },
  {
    "name": "decayed:storm_flesh_g",
    "states": {
      "minecraft:block_face": "west"
    }
  },
  {
    "name": "decayed:withered_mushroom",
    "states": {
      "minecraft:block_face": "west"
    }
  },
  {
    "name": "decayed:withered_roots",
    "states": {
      "custom:layer_state": 1
    }
  },
  {
    "name": "decayed:withered_mushroom",
    "states": {
      "minecraft:block_face": "north"
    }
  }
] as const;

export const BOWELS_CAVERN_TILES = [
  {
    "tileIndex": 0,
    "name": "tile_0",
    "file": "tile_0.mcstructure",
    "size": [
      64,
      141,
      60
    ],
    "offset": [
      0,
      0,
      0
    ],
    "nonAirBlocks": 4070,
    "paletteSize": 33,
    "hasBlockEntities": 0
  },
  {
    "tileIndex": 1,
    "name": "tile_1",
    "file": "tile_1.mcstructure",
    "size": [
      64,
      141,
      60
    ],
    "offset": [
      64,
      0,
      0
    ],
    "nonAirBlocks": 14371,
    "paletteSize": 86,
    "hasBlockEntities": 6
  },
  {
    "tileIndex": 2,
    "name": "tile_2",
    "file": "tile_2.mcstructure",
    "size": [
      64,
      141,
      60
    ],
    "offset": [
      128,
      0,
      0
    ],
    "nonAirBlocks": 5261,
    "paletteSize": 55,
    "hasBlockEntities": 0
  },
  {
    "tileIndex": 3,
    "name": "tile_3",
    "file": "tile_3.mcstructure",
    "size": [
      37,
      141,
      60
    ],
    "offset": [
      192,
      0,
      0
    ],
    "nonAirBlocks": 2745,
    "paletteSize": 28,
    "hasBlockEntities": 0
  }
] as const;

// Legacy module template cell fallback (retained for backward compatibility)
export const BOWELS_TEMPLATE_CELLS: Record<BowelsModuleKind, readonly number[]> = {
  "core": [14, 24591, 49168, 17, 18],
  "cavity": [14, 24591, 49168, 17, 18],
  "hall": [14, 24591, 49168, 17, 18],
  "cavern": [13, 14, 24591, 49168, 17, 18, 19],
  "organ": [12, 13, 14, 24591, 49168, 17, 18, 19, 20],
  "lobe": [11, 12, 13, 14, 24591, 49168, 17, 18, 19, 20, 21]
};

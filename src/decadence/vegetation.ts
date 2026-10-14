export const DECADENCE_VEGETATION=[
  {
    "id": "decayed:decayed_mushroom",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_mushroom.json",
    "category": "nature",
    "states": {
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false,
    "faces": [
      "up"
    ],
    "support": "soil"
  },
  {
    "id": "decayed:withering_root_patch",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/withering_root_patch.json",
    "category": "none",
    "states": {
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false,
    "faces": [
      "up"
    ],
    "support": "cube"
  },
  {
    "id": "decayed:rotted_vine",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/rotted_vine.json",
    "category": "none",
    "states": {
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false,
    "faces": [
      "down",
      "north",
      "south",
      "east",
      "west"
    ],
    "support": "cube"
  }
] as const;
export const DECADENCE_VEGETATION_SUPPORT:ReadonlySet<string>=new Set(["decayed:decayed_cobblestone","decayed:decayed_dirt","decayed:decayed_grass","decayed:decayed_leaves","decayed:decayed_planks","decayed:decayed_sand","decayed:decayed_sandstone","decayed:decayed_smooth_sandstone","decayed:decayed_stone","decayed:withered_clay","decayed:withered_compressed_cobblestone","decayed:withered_compressed_sand","decayed:withered_compressed_wood","decayed:withered_grass","decayed:withered_gravel","decayed:withered_moss_block","decayed:withered_mud","decayed:withered_mushroom_block","decayed:withered_tiles","decayed:withered_chiseled_sandstone","decayed:withered_cobblestone","decayed:withered_cut_sandstone","decayed:withered_dirt","decayed:withered_dust_block","decayed:withered_flesh_block","decayed:withered_glass","decayed:withered_planks","decayed:withered_pumpkin","decayed:withered_sandstone","decayed:withered_smooth_sandstone","decayed:withered_stone","decayed:withered_wood"]);

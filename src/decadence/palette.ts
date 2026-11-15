export type DecadencePaletteEntry={id:string;file:string;category:string;states:Record<string,readonly (string|number|boolean)[]|{values:{min:number;max:number}}>;waterloggable:boolean};
export const DECADENCE_PALETTE:Readonly<Record<string,DecadencePaletteEntry>>={
  "minecraft:acacia_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:acacia_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:acacia_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:acacia_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:acacia_leaves": {
    "id": "decayed:decayed_leaves",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_leaves.json",
    "category": "nature",
    "states": {
      "decayed:persistent": [
        false,
        true
      ],
      "decayed:leaf_distance": [
        7,
        6,
        5,
        4,
        3,
        2,
        1
      ],
      "decayed:leaf_checked": [
        false,
        true
      ]
    },
    "waterloggable": false
  },
  "minecraft:acacia_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:acacia_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:acacia_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:acacia_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:acacia_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:acacia_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:acacia_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:andesite": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:bamboo_block": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:bamboo_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:bamboo_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:bamboo_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:bamboo_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:bamboo_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:bamboo_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:bamboo_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:bamboo_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:bamboo_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:basalt": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:birch_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:birch_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:birch_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:birch_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:birch_leaves": {
    "id": "decayed:decayed_leaves",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_leaves.json",
    "category": "nature",
    "states": {
      "decayed:persistent": [
        false,
        true
      ],
      "decayed:leaf_distance": [
        7,
        6,
        5,
        4,
        3,
        2,
        1
      ],
      "decayed:leaf_checked": [
        false,
        true
      ]
    },
    "waterloggable": false
  },
  "minecraft:birch_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:birch_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:birch_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:birch_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:birch_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:birch_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:birch_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:blackstone": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:bone_block": {
    "id": "decayed:withered_bone_block",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_bone.json",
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
    "waterloggable": false
  },
  "minecraft:calcite": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:carved_pumpkin": {
    "id": "decayed:withered_carved_pumpkin",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_carved_pumpkin.json",
    "category": "nature",
    "states": {
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:cherry_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:cherry_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:cherry_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:cherry_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:cherry_leaves": {
    "id": "decayed:decayed_leaves",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_leaves.json",
    "category": "nature",
    "states": {
      "decayed:persistent": [
        false,
        true
      ],
      "decayed:leaf_distance": [
        7,
        6,
        5,
        4,
        3,
        2,
        1
      ],
      "decayed:leaf_checked": [
        false,
        true
      ]
    },
    "waterloggable": false
  },
  "minecraft:cherry_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:cherry_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:cherry_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:cherry_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:cherry_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:cherry_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:cherry_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:chiseled_sandstone": {
    "id": "decayed:withered_chiseled_sandstone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_chiseled_sandstone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:clay": {
    "id": "decayed:withered_clay",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_clay.block.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:coarse_dirt": {
    "id": "decayed:withered_dirt",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_dirt.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:cobblestone": {
    "id": "decayed:decayed_cobblestone",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_cobblestone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:cobblestone_double_slab": {
    "id": "decayed:decayed_cobblestone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_cobblestone_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:cobblestone_slab": {
    "id": "decayed:decayed_cobblestone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_cobblestone_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:cobblestone_wall": {
    "id": "decayed:decayed_cobblestone_wall",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_cobblestone_wall.json",
    "category": "construction",
    "states": {
      "connection:wall_center_above": [
        false,
        true
      ],
      "connection:wall_north_above": [
        false,
        true
      ],
      "connection:wall_south_above": [
        false,
        true
      ],
      "connection:wall_east_above": [
        false,
        true
      ],
      "connection:wall_west_above": [
        false,
        true
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:crimson_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:crimson_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:crimson_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:crimson_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:crimson_hyphae": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:crimson_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:crimson_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:crimson_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:crimson_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:crimson_stem": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:crimson_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:cut_sandstone": {
    "id": "decayed:withered_cut_sandstone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_cut_sandstone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:cut_sandstone_double_slab": {
    "id": "decayed:withered_cut_sandstone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_cut_sandstone_slab.json",
    "category": "construction",
    "states": {
      "decayed:is_double": [
        false,
        true
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:cut_sandstone_slab": {
    "id": "decayed:withered_cut_sandstone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_cut_sandstone_slab.json",
    "category": "construction",
    "states": {
      "decayed:is_double": [
        false,
        true
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:dark_oak_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:dark_oak_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:dark_oak_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:dark_oak_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:dark_oak_leaves": {
    "id": "decayed:decayed_leaves",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_leaves.json",
    "category": "nature",
    "states": {
      "decayed:persistent": [
        false,
        true
      ],
      "decayed:leaf_distance": [
        7,
        6,
        5,
        4,
        3,
        2,
        1
      ],
      "decayed:leaf_checked": [
        false,
        true
      ]
    },
    "waterloggable": false
  },
  "minecraft:dark_oak_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:dark_oak_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:dark_oak_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:dark_oak_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:dark_oak_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:dark_oak_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:dark_oak_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:deepslate": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:diorite": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:dirt": {
    "id": "decayed:decayed_dirt",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_dirt.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:dripstone_block": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:end_stone": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:glass": {
    "id": "decayed:withered_glass",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_glass.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:glass_pane": {
    "id": "decayed:withered_glass_pane",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_glass_pane.json",
    "category": "construction",
    "states": {
      "decayed:connection_north": [
        false,
        true
      ],
      "decayed:connection_south": [
        false,
        true
      ],
      "decayed:connection_east": [
        false,
        true
      ],
      "decayed:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:granite": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:grass_block": {
    "id": "decayed:decayed_grass",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_grass.json",
    "category": "nature",
    "states": {
      "decayed:variant": [
        0,
        1,
        2,
        3,
        4
      ]
    },
    "waterloggable": false
  },
  "minecraft:gravel": {
    "id": "decayed:withered_gravel",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_gravel.block.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:jukebox": {
    "id": "decayed:withered_jukebox",
    "file": "Decayed_Reality_BP/blocks/decoration_blocks/wither_jukebox.json",
    "category": "items",
    "states": {
      "moremusicdiscs:vanilla_disc_1": [
        "none",
        "minecraft:music_disc_13",
        "minecraft:music_disc_cat",
        "minecraft:music_disc_blocks",
        "minecraft:music_disc_chirp",
        "minecraft:music_disc_far",
        "minecraft:music_disc_mall",
        "minecraft:music_disc_mellohi",
        "minecraft:music_disc_stal",
        "minecraft:music_disc_strad",
        "minecraft:music_disc_ward",
        "minecraft:music_disc_11",
        "minecraft:music_disc_wait",
        "minecraft:music_disc_otherside",
        "minecraft:music_disc_5",
        "minecraft:music_disc_pigstep"
      ],
      "moremusicdiscs:vanilla_disc_2": [
        "none",
        "minecraft:music_disc_relic",
        "minecraft:music_disc_creator",
        "minecraft:music_disc_creator_music_box",
        "minecraft:music_disc_precipice"
      ],
      "moremusicdiscs:custom_disc_1": [
        "none",
        "decayed:record_104_credits",
        "decayed:record_spider",
        "decayed:record_order_of_the_stone",
        "decayed:record_endercon_dj",
        "decayed:record_ocelot_mob",
        "decayed:record_command_block",
        "decayed:record_chicken_farm",
        "decayed:record_witherstorm"
      ],
      "moremusicdiscs:playing_disc": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:jungle_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:jungle_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:jungle_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:jungle_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:jungle_leaves": {
    "id": "decayed:decayed_leaves",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_leaves.json",
    "category": "nature",
    "states": {
      "decayed:persistent": [
        false,
        true
      ],
      "decayed:leaf_distance": [
        7,
        6,
        5,
        4,
        3,
        2,
        1
      ],
      "decayed:leaf_checked": [
        false,
        true
      ]
    },
    "waterloggable": false
  },
  "minecraft:jungle_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:jungle_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:jungle_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:jungle_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:jungle_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:jungle_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:jungle_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:mangrove_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:mangrove_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:mangrove_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:mangrove_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:mangrove_leaves": {
    "id": "decayed:decayed_leaves",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_leaves.json",
    "category": "nature",
    "states": {
      "decayed:persistent": [
        false,
        true
      ],
      "decayed:leaf_distance": [
        7,
        6,
        5,
        4,
        3,
        2,
        1
      ],
      "decayed:leaf_checked": [
        false,
        true
      ]
    },
    "waterloggable": false
  },
  "minecraft:mangrove_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:mangrove_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:mangrove_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:mangrove_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:mangrove_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:mangrove_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:mangrove_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:moss_block": {
    "id": "decayed:withered_moss_block",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_moss_block.block.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:moss_carpet": {
    "id": "decayed:withered_moss_carpet",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_moss_carpet.block.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:mud": {
    "id": "decayed:withered_mud",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_mud.block.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:mycelium": {
    "id": "decayed:withered_dirt",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_dirt.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:netherrack": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:normal_stone_double_slab": {
    "id": "decayed:decayed_stone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_stone_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:normal_stone_slab": {
    "id": "decayed:decayed_stone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_stone_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:normal_stone_stairs": {
    "id": "decayed:decayed_stone_stair",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_stone_stair.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:oak_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:oak_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:oak_leaves": {
    "id": "decayed:decayed_leaves",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_leaves.json",
    "category": "nature",
    "states": {
      "decayed:persistent": [
        false,
        true
      ],
      "decayed:leaf_distance": [
        7,
        6,
        5,
        4,
        3,
        2,
        1
      ],
      "decayed:leaf_checked": [
        false,
        true
      ]
    },
    "waterloggable": false
  },
  "minecraft:oak_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:oak_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:oak_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:oak_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:oak_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:pale_oak_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:pale_oak_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:pale_oak_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:pale_oak_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:pale_oak_leaves": {
    "id": "decayed:decayed_leaves",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_leaves.json",
    "category": "nature",
    "states": {
      "decayed:persistent": [
        false,
        true
      ],
      "decayed:leaf_distance": [
        7,
        6,
        5,
        4,
        3,
        2,
        1
      ],
      "decayed:leaf_checked": [
        false,
        true
      ]
    },
    "waterloggable": false
  },
  "minecraft:pale_oak_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:pale_oak_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:pale_oak_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:pale_oak_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:pale_oak_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:pale_oak_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:pale_oak_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:podzol": {
    "id": "decayed:withered_dirt",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_dirt.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:pumpkin": {
    "id": "decayed:withered_pumpkin",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pumpkin.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:sand": {
    "id": "decayed:decayed_sand",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_sand.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:sandstone": {
    "id": "decayed:decayed_sandstone",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_sandstone.block.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:sandstone_double_slab": {
    "id": "decayed:decayed_sandstone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_sandstone_slab.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:sandstone_slab": {
    "id": "decayed:decayed_sandstone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_sandstone_slab.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:sandstone_stairs": {
    "id": "decayed:decayed_sandstone_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_sandstone_stairs.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:sandstone_wall": {
    "id": "decayed:decayed_sandstone_wall",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_sandstone_wall.json",
    "category": "construction",
    "states": {
      "connection:wall_center_above": [
        false,
        true
      ],
      "connection:wall_north_above": [
        false,
        true
      ],
      "connection:wall_south_above": [
        false,
        true
      ],
      "connection:wall_east_above": [
        false,
        true
      ],
      "connection:wall_west_above": [
        false,
        true
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:smooth_basalt": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:smooth_sandstone": {
    "id": "decayed:decayed_smooth_sandstone",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_smooth_sandstone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:smooth_sandstone_double_slab": {
    "id": "decayed:decayed_smooth_sandstone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_smooth_sandstone_slab.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:smooth_sandstone_slab": {
    "id": "decayed:decayed_smooth_sandstone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_smooth_sandstone_slab.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:smooth_sandstone_stairs": {
    "id": "decayed:decayed_smooth_sandstone_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_smooth_sandstone_stairs.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:snow_layer": {
    "id": "decayed:withered_roots",
    "file": "Decayed_Reality_BP/blocks/functional_blocks/falling_blocks/decayed_root_block.json",
    "category": "nature",
    "states": {
      "custom:layer_state": {
        "values": {
          "min": 0,
          "max": 7
        }
      }
    },
    "waterloggable": false
  },
  "minecraft:spruce_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:spruce_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:spruce_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:spruce_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:spruce_leaves": {
    "id": "decayed:decayed_leaves",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_leaves.json",
    "category": "nature",
    "states": {
      "decayed:persistent": [
        false,
        true
      ],
      "decayed:leaf_distance": [
        7,
        6,
        5,
        4,
        3,
        2,
        1
      ],
      "decayed:leaf_checked": [
        false,
        true
      ]
    },
    "waterloggable": false
  },
  "minecraft:spruce_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:spruce_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:spruce_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:spruce_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:spruce_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:spruce_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:spruce_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stone": {
    "id": "decayed:decayed_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:stone_button": {
    "id": "decayed:withered_stone_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:stone_pressure_plate": {
    "id": "decayed:withered_stone_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:stone_stairs": {
    "id": "decayed:decayed_cobblestone_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_cobblestone_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:stripped_acacia_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_acacia_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_bamboo_block": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_birch_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_birch_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_cherry_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_cherry_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_crimson_hyphae": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_crimson_stem": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_dark_oak_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_dark_oak_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_jungle_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_jungle_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_mangrove_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_mangrove_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_oak_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_oak_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_pale_oak_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_pale_oak_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_spruce_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_spruce_wood": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_warped_hyphae": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:stripped_warped_stem": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:torch": {
    "id": "decayed:withered_torch",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_torch.json",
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
    "waterloggable": false
  },
  "minecraft:trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:tuff": {
    "id": "decayed:withered_stone",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:vine": {
    "id": "decayed:withered_vine",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_vine.json",
    "category": "none",
    "states": {
      "decayed:down": [
        0,
        1
      ],
      "decayed:up": [
        0,
        1
      ],
      "decayed:north": [
        0,
        1
      ],
      "decayed:south": [
        0,
        1
      ],
      "decayed:east": [
        0,
        1
      ],
      "decayed:west": [
        0,
        1
      ],
      "decayed:variant": [
        0,
        1,
        2,
        3
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:warped_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "construction",
    "states": {
      "decayed:placed_down": [
        false,
        true
      ],
      "decayed:button_pressed_bit": [
        false,
        true
      ],
      "minecraft:block_face": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:warped_double_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:warped_fence": {
    "id": "decayed:decayed_plank_fence",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_fence.block.json",
    "category": "construction",
    "states": {
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:warped_fence_gate": {
    "id": "decayed:withered_fence_gate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_fence_gate.json",
    "category": "construction",
    "states": {
      "decayed:in_wall_bit": [
        false,
        true
      ],
      "decayed:gate_open_bit": [
        0,
        1,
        2
      ],
      "decayed:powered_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": true
  },
  "minecraft:warped_hyphae": {
    "id": "decayed:decayed_wood",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:warped_planks": {
    "id": "decayed:decayed_planks",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_planks.json",
    "category": "construction",
    "states": {},
    "waterloggable": false
  },
  "minecraft:warped_pressure_plate": {
    "id": "decayed:withered_pressure_plate",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pressure_plate.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:warped_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "minecraft:warped_stairs": {
    "id": "decayed:decayed_wood_stairs",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_wood_stairs.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:corner": [
        "none",
        "inner_left",
        "inner_right",
        "outer_left",
        "outer_right"
      ],
      "minecraft:connection_north": [
        false,
        true
      ],
      "minecraft:connection_south": [
        false,
        true
      ],
      "minecraft:connection_east": [
        false,
        true
      ],
      "minecraft:connection_west": [
        false,
        true
      ]
    },
    "waterloggable": true
  },
  "minecraft:warped_stem": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "construction",
    "states": {
      "minecraft:facing_direction": [
        "up",
        "down",
        "north",
        "south",
        "east",
        "west"
      ]
    },
    "waterloggable": false
  },
  "minecraft:warped_trapdoor": {
    "id": "decayed:withered_trapdoor",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_trapdoor.json",
    "category": "construction",
    "states": {
      "decayed:powered_bit": [
        false,
        true
      ],
      "decayed:open_bit": [
        false,
        true
      ],
      "minecraft:cardinal_direction": [
        "north",
        "south",
        "east",
        "west"
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  }
};
export const DECADENCE_SLABS:Readonly<Record<string,DecadencePaletteEntry>>={
  "stone_slab": {
    "id": "decayed:decayed_stone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_stone_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "cobblestone_slab": {
    "id": "decayed:decayed_cobblestone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_cobblestone_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "sandstone_slab": {
    "id": "decayed:decayed_sandstone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_sandstone_slab.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "smooth_sandstone_slab": {
    "id": "decayed:decayed_smooth_sandstone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_smooth_sandstone_slab.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "cut_sandstone_slab": {
    "id": "decayed:withered_cut_sandstone_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_cut_sandstone_slab.json",
    "category": "construction",
    "states": {
      "decayed:is_double": [
        false,
        true
      ],
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  },
  "oak_slab": {
    "id": "decayed:decayed_plank_slab",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_plank_slab.block.json",
    "category": "construction",
    "states": {
      "minecraft:vertical_half": [
        "bottom",
        "top"
      ]
    },
    "waterloggable": true
  }
};
export const DECADENCE_CORRUPTED_IDS:ReadonlySet<string>=new Set(["decayed:bleeding_storm_flesh","decayed:bowels_aura_light","decayed:burned_storm_flesh","decayed:chiseled_withered_tile_slab","decayed:chiseled_withered_tile_stairs","decayed:chiseled_withered_tile_wall","decayed:chiseled_withered_tiles","decayed:decayed_cobblestone","decayed:decayed_cobblestone_slab","decayed:decayed_cobblestone_stairs","decayed:decayed_cobblestone_wall","decayed:decayed_dirt","decayed:decayed_dust","decayed:decayed_eye","decayed:decayed_grass","decayed:decayed_leaves","decayed:decayed_log","decayed:decayed_mushroom","decayed:decayed_plank_fence","decayed:decayed_plank_slab","decayed:decayed_planks","decayed:decayed_root_grass","decayed:decayed_sand","decayed:decayed_sandstone","decayed:decayed_sandstone_slab","decayed:decayed_sandstone_stairs","decayed:decayed_sandstone_wall","decayed:decayed_smooth_sandstone","decayed:decayed_smooth_sandstone_slab","decayed:decayed_smooth_sandstone_stairs","decayed:decayed_stone","decayed:decayed_stone_slab","decayed:decayed_stone_stair","decayed:decayed_wood","decayed:decayed_wood_stairs","decayed:flesh_sprout","decayed:fleshy_spore_spreader","decayed:hardened_storm_flesh","decayed:meat_pillar_bottom","decayed:meat_pillar_middle","decayed:meat_pillar_top","decayed:pulse","decayed:rotted_vine","decayed:runic_withered_brick","decayed:solidified_decadence","decayed:storm_flesh_a","decayed:storm_flesh_b","decayed:storm_flesh_c","decayed:storm_flesh_d","decayed:storm_flesh_e","decayed:storm_flesh_f","decayed:storm_flesh_g","decayed:stripped_withered_log","decayed:stripped_withered_wood","decayed:tentacle_foliage","decayed:twisted_withered_mushroom","decayed:watcher_flower","decayed:wither_slime","decayed:withered_bone_block","decayed:withered_bone_pile","decayed:withered_bush_bottom","decayed:withered_bush_middle","decayed:withered_bush_top","decayed:withered_button","decayed:withered_carved_pumpkin","decayed:withered_chiseled_sandstone","decayed:withered_clay","decayed:withered_cobblestone","decayed:withered_cobblestone_slab","decayed:withered_cobblestone_stairs","decayed:withered_cobblestone_wall","decayed:withered_compressed_cobblestone","decayed:withered_compressed_sand","decayed:withered_compressed_wood","decayed:withered_cut_sandstone","decayed:withered_cut_sandstone_slab","decayed:withered_dirt","decayed:withered_door","decayed:withered_dust","decayed:withered_fence","decayed:withered_fence_gate","decayed:withered_flesh_block","decayed:withered_flesh_veins","decayed:withered_glass","decayed:withered_glass_pane","decayed:withered_grass","decayed:withered_gravel","decayed:withered_jack_o_lantern","decayed:withered_jukebox","decayed:withered_leaves","decayed:withered_log","decayed:withered_moss_block","decayed:withered_moss_carpet","decayed:withered_mud","decayed:withered_mushroom","decayed:withered_mushroom_block","decayed:withered_mushroom_model","decayed:withered_planks","decayed:withered_pressure_plate","decayed:withered_pumpkin","decayed:withered_roots","decayed:withered_sand_block","decayed:withered_sandstone","decayed:withered_sandstone_slab","decayed:withered_sandstone_stairs","decayed:withered_sandstone_wall","decayed:withered_short_grass","decayed:withered_skeleton_wall","decayed:withered_skull_ceiling","decayed:withered_slab","decayed:withered_smooth_sandstone","decayed:withered_smooth_sandstone_slab","decayed:withered_smooth_sandstone_stairs","decayed:withered_smooth_sandstone_wall","decayed:withered_stairs","decayed:withered_stalagmite","decayed:withered_stone","decayed:withered_stone_button","decayed:withered_stone_pressure_plate","decayed:withered_stone_slab","decayed:withered_stone_stairs","decayed:withered_tall_grass","decayed:withered_tile_slab","decayed:withered_tile_stairs","decayed:withered_tile_wall","decayed:withered_tiles","decayed:withered_torch","decayed:withered_trapdoor","decayed:withered_vine","decayed:withered_wood","decayed:withered_zombie_lying","decayed:withered_zombie_sitting","decayed:withered_zombie_wall","decayed:withering_grass_block","decayed:withering_root_patch"]);
export const isDecadenceCorruptionBlock=(typeId:string):boolean=>DECADENCE_CORRUPTED_IDS.has(typeId);
export const DECADENCE_NATURAL_SOURCE_IDS:ReadonlySet<string>=new Set(["minecraft:andesite","minecraft:basalt","minecraft:blackstone","minecraft:calcite","minecraft:clay","minecraft:coarse_dirt","minecraft:deepslate","minecraft:diorite","minecraft:dirt","minecraft:dripstone_block","minecraft:end_stone","minecraft:granite","minecraft:grass_block","minecraft:gravel","minecraft:moss_block","minecraft:mud","minecraft:mycelium","minecraft:netherrack","minecraft:podzol","minecraft:sand","minecraft:smooth_basalt","minecraft:stone","minecraft:tuff"]);
export const DECADENCE_BIOME_NAMES=["soil","stone","flesh","fungal","root","charred","transition"] as const;
export type DecadenceBiome=(typeof DECADENCE_BIOME_NAMES)[number];
export const DECADENCE_BIOME_PALETTES:Readonly<Record<DecadenceBiome,readonly {entry:DecadencePaletteEntry;weight:number}[]>>={
  "soil": [
    {
      "entry": {
        "id": "decayed:decayed_grass",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_grass.json",
        "category": "nature",
        "states": {
          "decayed:variant": [
            0,
            1,
            2,
            3,
            4
          ]
        },
        "waterloggable": false
      },
      "weight": 5
    },
    {
      "entry": {
        "id": "decayed:decayed_dirt",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_dirt.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 4
    },
    {
      "entry": {
        "id": "decayed:withered_mud",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_mud.block.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 2
    },
    {
      "entry": {
        "id": "decayed:withered_moss_block",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_moss_block.block.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 1
    }
  ],
  "stone": [
    {
      "entry": {
        "id": "decayed:decayed_stone",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_stone.json",
        "category": "construction",
        "states": {},
        "waterloggable": false
      },
      "weight": 5
    },
    {
      "entry": {
        "id": "decayed:withered_stone",
        "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
        "category": "construction",
        "states": {},
        "waterloggable": false
      },
      "weight": 3
    },
    {
      "entry": {
        "id": "decayed:decayed_cobblestone",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_cobblestone.json",
        "category": "construction",
        "states": {},
        "waterloggable": false
      },
      "weight": 2
    },
    {
      "entry": {
        "id": "decayed:withered_compressed_cobblestone",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_compressed_cobblestone.json",
        "category": "construction",
        "states": {},
        "waterloggable": false
      },
      "weight": 1
    }
  ],
  "flesh": [
    {
      "entry": {
        "id": "decayed:decayed_dirt",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_dirt.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 1
    }
  ],
  "fungal": [
    {
      "entry": {
        "id": "decayed:decayed_dirt",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_dirt.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 4
    },
    {
      "entry": {
        "id": "decayed:withered_moss_block",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_moss_block.block.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 4
    },
    {
      "entry": {
        "id": "decayed:decayed_grass",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_grass.json",
        "category": "nature",
        "states": {
          "decayed:variant": [
            0,
            1,
            2,
            3,
            4
          ]
        },
        "waterloggable": false
      },
      "weight": 2
    },
    {
      "entry": {
        "id": "decayed:withered_dirt",
        "file": "Decayed_Reality_BP/blocks/decayed_content/withered_dirt.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 1
    }
  ],
  "root": [
    {
      "entry": {
        "id": "decayed:decayed_dirt",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_dirt.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 5
    },
    {
      "entry": {
        "id": "decayed:withered_moss_block",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_moss_block.block.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 3
    }
  ],
  "charred": [
    {
      "entry": {
        "id": "decayed:withered_stone",
        "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone.json",
        "category": "construction",
        "states": {},
        "waterloggable": false
      },
      "weight": 4
    },
    {
      "entry": {
        "id": "decayed:withered_dirt",
        "file": "Decayed_Reality_BP/blocks/decayed_content/withered_dirt.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 2
    }
  ],
  "transition": [
    {
      "entry": {
        "id": "decayed:decayed_dirt",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_dirt.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 4
    },
    {
      "entry": {
        "id": "decayed:decayed_grass",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_grass.json",
        "category": "nature",
        "states": {
          "decayed:variant": [
            0,
            1,
            2,
            3,
            4
          ]
        },
        "waterloggable": false
      },
      "weight": 3
    },
    {
      "entry": {
        "id": "decayed:withered_moss_block",
        "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_moss_block.block.json",
        "category": "nature",
        "states": {},
        "waterloggable": false
      },
      "weight": 2
    }
  ]
};

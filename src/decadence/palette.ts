export type DecadencePaletteEntry={id:string;file:string;category:string;states:Record<string,readonly (string|number|boolean)[]|{values:{min:number;max:number}}>;waterloggable:boolean};
export const DECADENCE_PALETTE:Readonly<Record<string,DecadencePaletteEntry>>={
  "minecraft:acacia_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "items",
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
    "states": {},
    "waterloggable": false
  },
  "minecraft:acacia_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
  "minecraft:bamboo_block": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "items",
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
    "category": "items",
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
  "minecraft:birch_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "items",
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
    "states": {},
    "waterloggable": false
  },
  "minecraft:birch_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
  "minecraft:brown_mushroom": {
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
    "category": "items",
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
    "states": {},
    "waterloggable": false
  },
  "minecraft:cherry_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
    "category": "items",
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
    "states": {},
    "waterloggable": false
  },
  "minecraft:dark_oak_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
  "minecraft:dirt": {
    "id": "decayed:decayed_dirt",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_dirt.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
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
  "minecraft:grass_block": {
    "id": "decayed:decayed_grass",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_grass.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:gravel": {
    "id": "decayed:withered_gravel",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/withered_gravel.block.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:jungle_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "items",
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
    "states": {},
    "waterloggable": false
  },
  "minecraft:jungle_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
    "category": "items",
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
    "states": {},
    "waterloggable": false
  },
  "minecraft:mangrove_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
    "states": {},
    "waterloggable": false
  },
  "minecraft:oak_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "nature",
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
    "category": "items",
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
    "states": {},
    "waterloggable": false
  },
  "minecraft:pale_oak_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
  "minecraft:pumpkin": {
    "id": "decayed:withered_pumpkin",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_pumpkin.json",
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:red_mushroom": {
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
  "minecraft:spruce_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "items",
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
    "states": {},
    "waterloggable": false
  },
  "minecraft:spruce_log": {
    "id": "decayed:decayed_log",
    "file": "Decayed_Reality_BP/blocks/decayed_blocks/decayed_log.block.json",
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
    "category": "nature",
    "states": {},
    "waterloggable": false
  },
  "minecraft:stone_button": {
    "id": "decayed:withered_stone_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_stone_button.json",
    "category": "items",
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
    "category": "items",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
    "category": "nature",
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
  "minecraft:warped_button": {
    "id": "decayed:withered_button",
    "file": "Decayed_Reality_BP/blocks/decayed_content/withered_button.json",
    "category": "items",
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
    "category": "nature",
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
    "category": "items",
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
    "category": "nature",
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
export const DECADENCE_CORRUPTED_IDS:ReadonlySet<string>=new Set(["decayed:decayed_cobblestone","decayed:decayed_cobblestone_slab","decayed:decayed_cobblestone_stairs","decayed:decayed_cobblestone_wall","decayed:decayed_dirt","decayed:decayed_dust","decayed:decayed_grass","decayed:decayed_leaves","decayed:decayed_log","decayed:decayed_mushroom","decayed:decayed_planks","decayed:decayed_plank_fence","decayed:decayed_plank_slab","decayed:decayed_sand","decayed:decayed_sandstone","decayed:decayed_sandstone_slab","decayed:decayed_sandstone_stairs","decayed:decayed_sandstone_wall","decayed:decayed_smooth_sandstone","decayed:decayed_smooth_sandstone_slab","decayed:decayed_smooth_sandstone_stairs","decayed:decayed_stone","decayed:decayed_stone_slab","decayed:decayed_stone_stair","decayed:decayed_wood","decayed:decayed_wood_stairs","decayed:withered_bone_block","decayed:withered_bush_bottom","decayed:withered_bush_middle","decayed:withered_bush_top","decayed:withered_clay","decayed:withered_compressed_cobblestone","decayed:withered_compressed_sand","decayed:withered_compressed_wood","decayed:withered_grass","decayed:withered_gravel","decayed:withered_moss_block","decayed:withered_moss_carpet","decayed:withered_mud","decayed:withered_mushroom_block","decayed:withered_mushroom_model","decayed:withered_stalagmite","decayed:withered_tiles","decayed:withered_tile_slab","decayed:withered_tile_stairs","decayed:withered_tile_wall","decayed:withered_vine","decayed:withered_bone_pile","decayed:withered_button","decayed:withered_carved_pumpkin","decayed:withered_chiseled_sandstone","decayed:withered_cobblestone","decayed:withered_cobblestone_slab","decayed:withered_cobblestone_stairs","decayed:withered_cobblestone_wall","decayed:withered_cut_sandstone","decayed:withered_cut_sandstone_slab","decayed:withered_dirt","decayed:withered_door","decayed:withered_dust","decayed:withered_dust_block","decayed:withered_fence","decayed:withered_fence_gate","decayed:withered_flesh_block","decayed:withered_flesh_veins","decayed:withered_glass","decayed:withered_glass_pane","decayed:withered_jack_o_lantern","decayed:withered_leaves","decayed:withered_log","decayed:withered_mushroom","decayed:withered_phlegm_block","decayed:withered_planks","decayed:withered_pressure_plate","decayed:withered_pumpkin","decayed:withered_sandstone","decayed:withered_sandstone_slab","decayed:withered_sandstone_stairs","decayed:withered_sandstone_wall","decayed:withered_skeleton_wall","decayed:withered_skull_ceiling","decayed:withered_slab","decayed:withered_smooth_sandstone","decayed:withered_smooth_sandstone_slab","decayed:withered_smooth_sandstone_stairs","decayed:withered_smooth_sandstone_wall","decayed:withered_stairs","decayed:withered_stone","decayed:withered_stone_button","decayed:withered_stone_pressure_plate","decayed:withered_stone_slab","decayed:withered_stone_stairs","decayed:withered_torch","decayed:withered_trapdoor","decayed:withered_wood","decayed:withered_zombie_lying","decayed:withered_zombie_sitting","decayed:withered_zombie_wall","decayed:withered_window","decayed:withered_jukebox","decayed:withered_roots","decayed:withered_sand_block"]);

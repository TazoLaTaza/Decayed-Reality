#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-decayed-walls. The ONLY author of Decayed_Reality_BP/blocks/decayed_blocks/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-decayed-walls.mjs           regenerate
//   node tools/gen/bp-blocks-decayed-walls.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 4 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decayed_blocks";
const FORMAT = { indent: 2, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.26.0",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:chiseled_withered_tile_wall",
      "traits": {
        "minecraft:connection": {
          "enabled_states": [
            "minecraft:cardinal_connections"
          ]
        }
      },
      "menu_category": {
        "category": "construction"
      },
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
        ]
      }
    },
    "components": {
      "minecraft:collision_box": [
        {
          "origin": [
            -4,
            0,
            -4
          ],
          "size": [
            8,
            16,
            8
          ]
        },
        {
          "origin": [
            -4,
            16,
            -4
          ],
          "size": [
            8,
            8,
            8
          ]
        }
      ],
      "minecraft:selection_box": {
        "origin": [
          -4,
          0,
          -4
        ],
        "size": [
          8,
          16,
          8
        ]
      },
      "minecraft:geometry": {
        "identifier": "geometry.wall",
        "bone_visibility": {
          "center": true,
          "north": false,
          "south": false,
          "east": false,
          "west": false,
          "north_above": false,
          "south_above": false,
          "east_above": false,
          "west_above": false,
          "north_south": false,
          "north_south_above": false,
          "east_west": false,
          "east_west_above": false
        }
      },
      "minecraft:material_instances": {
        "*": {
          "texture": "chiseled_withered_tiles",
          "render_method": "opaque"
        }
      },
      "minecraft:light_dampening": 0,
      "minecraft:light_emission": 0,
      "minecraft:liquid_detection": {
        "detection_rules": [
          {
            "can_contain_liquid": true,
            "liquid_type": "water",
            "on_liquid_touches": "blocking"
          }
        ]
      },
      "minecraft:movable": {
        "movement_type": "push_pull",
        "sticky": "none"
      },
      "minecraft:item_visual": {
        "geometry": {
          "identifier": "geometry.wall_inventory"
        },
        "material_instances": {
          "*": {
            "texture": "chiseled_withered_tiles",
            "render_method": "opaque"
          }
        }
      },
      "tag:block:wall": {},
      "minecraft:support": {
        "shape": "fence"
      }
    },
    "permutations": [
      {
        "condition": "q.block_state('minecraft:connection_north') == false && q.block_state('minecraft:connection_south') == false && q.block_state('minecraft:connection_east') == false && q.block_state('minecraft:connection_west') == false",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -4,
                0,
                -4
              ],
              "size": [
                8,
                16,
                8
              ]
            },
            {
              "origin": [
                -4,
                16,
                -4
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -4,
              0,
              -4
            ],
            "size": [
              8,
              16,
              8
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": false,
              "south": false,
              "east": false,
              "west": false,
              "north_above": false,
              "south_above": false,
              "east_above": false,
              "west_above": false,
              "north_south": false,
              "north_south_above": false,
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == true && q.block_state('minecraft:connection_south') == false && q.block_state('minecraft:connection_east') == false && q.block_state('minecraft:connection_west') == false",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -4,
                0,
                -4
              ],
              "size": [
                8,
                16,
                8
              ]
            },
            {
              "origin": [
                -4,
                16,
                -4
              ],
              "size": [
                8,
                8,
                8
              ]
            },
            {
              "origin": [
                -3,
                0,
                -8
              ],
              "size": [
                6,
                16,
                4
              ]
            },
            {
              "origin": [
                -3,
                16,
                -8
              ],
              "size": [
                6,
                8,
                4
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -4,
              0,
              -8
            ],
            "size": [
              8,
              16,
              12
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": "q.block_state('connection:wall_north_above') == false",
              "south": false,
              "east": false,
              "west": false,
              "north_above": "q.block_state('connection:wall_north_above') == true",
              "south_above": false,
              "east_above": false,
              "west_above": false,
              "north_south": false,
              "north_south_above": false,
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == false && q.block_state('minecraft:connection_south') == true && q.block_state('minecraft:connection_east') == false && q.block_state('minecraft:connection_west') == false",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -4,
                0,
                -4
              ],
              "size": [
                8,
                16,
                8
              ]
            },
            {
              "origin": [
                -4,
                16,
                -4
              ],
              "size": [
                8,
                8,
                8
              ]
            },
            {
              "origin": [
                -3,
                0,
                4
              ],
              "size": [
                6,
                16,
                4
              ]
            },
            {
              "origin": [
                -3,
                16,
                4
              ],
              "size": [
                6,
                8,
                4
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -4,
              0,
              -4
            ],
            "size": [
              8,
              16,
              12
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": false,
              "south": "q.block_state('connection:wall_south_above') == false",
              "east": false,
              "west": false,
              "north_above": false,
              "south_above": "q.block_state('connection:wall_south_above') == true",
              "east_above": false,
              "west_above": false,
              "north_south": false,
              "north_south_above": false,
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == false && q.block_state('minecraft:connection_south') == false && q.block_state('minecraft:connection_east') == true && q.block_state('minecraft:connection_west') == false",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -4,
                0,
                -4
              ],
              "size": [
                8,
                16,
                8
              ]
            },
            {
              "origin": [
                -4,
                16,
                -4
              ],
              "size": [
                8,
                8,
                8
              ]
            },
            {
              "origin": [
                4,
                0,
                -3
              ],
              "size": [
                4,
                16,
                6
              ]
            },
            {
              "origin": [
                4,
                16,
                -3
              ],
              "size": [
                4,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -4,
              0,
              -4
            ],
            "size": [
              12,
              16,
              8
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": false,
              "south": false,
              "east": "q.block_state('connection:wall_east_above') == false",
              "west": false,
              "north_above": false,
              "south_above": false,
              "east_above": "q.block_state('connection:wall_east_above') == true",
              "west_above": false,
              "north_south": false,
              "north_south_above": false,
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == false && q.block_state('minecraft:connection_south') == false && q.block_state('minecraft:connection_east') == false && q.block_state('minecraft:connection_west') == true",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -4,
                0,
                -4
              ],
              "size": [
                8,
                16,
                8
              ]
            },
            {
              "origin": [
                -4,
                16,
                -4
              ],
              "size": [
                8,
                8,
                8
              ]
            },
            {
              "origin": [
                -8,
                0,
                -3
              ],
              "size": [
                4,
                16,
                6
              ]
            },
            {
              "origin": [
                -8,
                16,
                -3
              ],
              "size": [
                4,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -8,
              0,
              -4
            ],
            "size": [
              12,
              16,
              8
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": false,
              "south": false,
              "east": false,
              "west": "q.block_state('connection:wall_west_above') == false",
              "north_above": false,
              "south_above": false,
              "east_above": false,
              "west_above": "q.block_state('connection:wall_west_above') == true",
              "north_south": false,
              "north_south_above": false,
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == true && q.block_state('minecraft:connection_south') == true && q.block_state('minecraft:connection_east') == false && q.block_state('minecraft:connection_west') == false",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -3,
                0,
                -8
              ],
              "size": [
                6,
                16,
                16
              ]
            },
            {
              "origin": [
                -3,
                16,
                -8
              ],
              "size": [
                6,
                8,
                16
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -3,
              0,
              -8
            ],
            "size": [
              6,
              16,
              16
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": "q.block_state('connection:wall_center_above') == true && !(q.block_state('connection:wall_north_above') == true && q.block_state('connection:wall_south_above') == true)",
              "north": "q.block_state('connection:wall_north_above') == false",
              "south": "q.block_state('connection:wall_south_above') == false",
              "east": false,
              "west": false,
              "north_above": "q.block_state('connection:wall_north_above') == true",
              "south_above": "q.block_state('connection:wall_south_above') == true",
              "east_above": false,
              "west_above": false,
              "north_south": "q.block_state('connection:wall_north_above') == false && q.block_state('connection:wall_south_above') == false",
              "north_south_above": "q.block_state('connection:wall_north_above') == true && q.block_state('connection:wall_south_above') == true",
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == false && q.block_state('minecraft:connection_south') == false && q.block_state('minecraft:connection_east') == true && q.block_state('minecraft:connection_west') == true",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -3
              ],
              "size": [
                16,
                16,
                6
              ]
            },
            {
              "origin": [
                -8,
                16,
                -3
              ],
              "size": [
                16,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -8,
              0,
              -3
            ],
            "size": [
              16,
              16,
              6
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": "q.block_state('connection:wall_center_above') == true && !(q.block_state('connection:wall_east_above') == true && q.block_state('connection:wall_west_above') == true)",
              "north": false,
              "south": false,
              "east": "q.block_state('connection:wall_east_above') == false",
              "west": "q.block_state('connection:wall_west_above') == false",
              "north_above": false,
              "south_above": false,
              "east_above": "q.block_state('connection:wall_east_above') == true",
              "west_above": "q.block_state('connection:wall_west_above') == true",
              "north_south": false,
              "north_south_above": false,
              "east_west": "q.block_state('connection:wall_east_above') == false && q.block_state('connection:wall_west_above') == false",
              "east_west_above": "q.block_state('connection:wall_east_above') == true && q.block_state('connection:wall_west_above') == true"
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == true && q.block_state('minecraft:connection_south') == false && q.block_state('minecraft:connection_east') == true && q.block_state('minecraft:connection_west') == false",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -4,
                0,
                -4
              ],
              "size": [
                8,
                16,
                8
              ]
            },
            {
              "origin": [
                -4,
                16,
                -4
              ],
              "size": [
                8,
                8,
                8
              ]
            },
            {
              "origin": [
                -3,
                0,
                -8
              ],
              "size": [
                6,
                16,
                4
              ]
            },
            {
              "origin": [
                -3,
                16,
                -8
              ],
              "size": [
                6,
                8,
                4
              ]
            },
            {
              "origin": [
                4,
                0,
                -3
              ],
              "size": [
                4,
                16,
                6
              ]
            },
            {
              "origin": [
                4,
                16,
                -3
              ],
              "size": [
                4,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -4,
              0,
              -8
            ],
            "size": [
              12,
              16,
              12
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": "q.block_state('connection:wall_north_above') == false",
              "south": false,
              "east": "q.block_state('connection:wall_east_above') == false",
              "west": false,
              "north_above": "q.block_state('connection:wall_north_above') == true",
              "south_above": false,
              "east_above": "q.block_state('connection:wall_east_above') == true",
              "west_above": false,
              "north_south": false,
              "north_south_above": false,
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == true && q.block_state('minecraft:connection_south') == false && q.block_state('minecraft:connection_east') == false && q.block_state('minecraft:connection_west') == true",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -4,
                0,
                -4
              ],
              "size": [
                8,
                16,
                8
              ]
            },
            {
              "origin": [
                -4,
                16,
                -4
              ],
              "size": [
                8,
                8,
                8
              ]
            },
            {
              "origin": [
                -3,
                0,
                -8
              ],
              "size": [
                6,
                16,
                4
              ]
            },
            {
              "origin": [
                -3,
                16,
                -8
              ],
              "size": [
                6,
                8,
                4
              ]
            },
            {
              "origin": [
                -8,
                0,
                -3
              ],
              "size": [
                4,
                16,
                6
              ]
            },
            {
              "origin": [
                -8,
                16,
                -3
              ],
              "size": [
                4,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -8,
              0,
              -8
            ],
            "size": [
              12,
              16,
              12
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": "q.block_state('connection:wall_north_above') == false",
              "south": false,
              "east": false,
              "west": "q.block_state('connection:wall_west_above') == false",
              "north_above": "q.block_state('connection:wall_north_above') == true",
              "south_above": false,
              "east_above": false,
              "west_above": "q.block_state('connection:wall_west_above') == true",
              "north_south": false,
              "north_south_above": false,
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == false && q.block_state('minecraft:connection_south') == true && q.block_state('minecraft:connection_east') == true && q.block_state('minecraft:connection_west') == false",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -4,
                0,
                -4
              ],
              "size": [
                8,
                16,
                8
              ]
            },
            {
              "origin": [
                -4,
                16,
                -4
              ],
              "size": [
                8,
                8,
                8
              ]
            },
            {
              "origin": [
                -3,
                0,
                4
              ],
              "size": [
                6,
                16,
                4
              ]
            },
            {
              "origin": [
                -3,
                16,
                4
              ],
              "size": [
                6,
                8,
                4
              ]
            },
            {
              "origin": [
                4,
                0,
                -3
              ],
              "size": [
                4,
                16,
                6
              ]
            },
            {
              "origin": [
                4,
                16,
                -3
              ],
              "size": [
                4,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -4,
              0,
              -4
            ],
            "size": [
              12,
              16,
              12
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": false,
              "south": "q.block_state('connection:wall_south_above') == false",
              "east": "q.block_state('connection:wall_east_above') == false",
              "west": false,
              "north_above": false,
              "south_above": "q.block_state('connection:wall_south_above') == true",
              "east_above": "q.block_state('connection:wall_east_above') == true",
              "west_above": false,
              "north_south": false,
              "north_south_above": false,
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == false && q.block_state('minecraft:connection_south') == true && q.block_state('minecraft:connection_east') == false && q.block_state('minecraft:connection_west') == true",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -4,
                0,
                -4
              ],
              "size": [
                8,
                16,
                8
              ]
            },
            {
              "origin": [
                -4,
                16,
                -4
              ],
              "size": [
                8,
                8,
                8
              ]
            },
            {
              "origin": [
                -3,
                0,
                4
              ],
              "size": [
                6,
                16,
                4
              ]
            },
            {
              "origin": [
                -3,
                16,
                4
              ],
              "size": [
                6,
                8,
                4
              ]
            },
            {
              "origin": [
                -8,
                0,
                -3
              ],
              "size": [
                4,
                16,
                6
              ]
            },
            {
              "origin": [
                -8,
                16,
                -3
              ],
              "size": [
                4,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -8,
              0,
              -4
            ],
            "size": [
              12,
              16,
              12
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": false,
              "south": "q.block_state('connection:wall_south_above') == false",
              "east": false,
              "west": "q.block_state('connection:wall_west_above') == false",
              "north_above": false,
              "south_above": "q.block_state('connection:wall_south_above') == true",
              "east_above": false,
              "west_above": "q.block_state('connection:wall_west_above') == true",
              "north_south": false,
              "north_south_above": false,
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == true && q.block_state('minecraft:connection_south') == true && q.block_state('minecraft:connection_east') == true && q.block_state('minecraft:connection_west') == false",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -3,
                0,
                -8
              ],
              "size": [
                6,
                16,
                16
              ]
            },
            {
              "origin": [
                -3,
                16,
                -8
              ],
              "size": [
                6,
                8,
                16
              ]
            },
            {
              "origin": [
                4,
                0,
                -3
              ],
              "size": [
                4,
                16,
                6
              ]
            },
            {
              "origin": [
                4,
                16,
                -3
              ],
              "size": [
                4,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -4,
              0,
              -8
            ],
            "size": [
              12,
              16,
              16
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": "q.block_state('connection:wall_north_above') == false",
              "south": "q.block_state('connection:wall_south_above') == false",
              "east": "q.block_state('connection:wall_east_above') == false",
              "west": false,
              "north_above": "q.block_state('connection:wall_north_above') == true",
              "south_above": "q.block_state('connection:wall_south_above') == true",
              "east_above": "q.block_state('connection:wall_east_above') == true",
              "west_above": false,
              "north_south": "q.block_state('connection:wall_north_above') == false && q.block_state('connection:wall_south_above') == false",
              "north_south_above": "q.block_state('connection:wall_north_above') == true && q.block_state('connection:wall_south_above') == true",
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == true && q.block_state('minecraft:connection_south') == true && q.block_state('minecraft:connection_east') == false && q.block_state('minecraft:connection_west') == true",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -3,
                0,
                -8
              ],
              "size": [
                6,
                16,
                16
              ]
            },
            {
              "origin": [
                -3,
                16,
                -8
              ],
              "size": [
                6,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                -3
              ],
              "size": [
                4,
                16,
                6
              ]
            },
            {
              "origin": [
                -8,
                16,
                -3
              ],
              "size": [
                4,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -8,
              0,
              -8
            ],
            "size": [
              12,
              16,
              16
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": "q.block_state('connection:wall_north_above') == false",
              "south": "q.block_state('connection:wall_south_above') == false",
              "east": false,
              "west": "q.block_state('connection:wall_west_above') == false",
              "north_above": "q.block_state('connection:wall_north_above') == true",
              "south_above": "q.block_state('connection:wall_south_above') == true",
              "east_above": false,
              "west_above": "q.block_state('connection:wall_west_above') == true",
              "north_south": "q.block_state('connection:wall_north_above') == false && q.block_state('connection:wall_south_above') == false",
              "north_south_above": "q.block_state('connection:wall_north_above') == true && q.block_state('connection:wall_south_above') == true",
              "east_west": false,
              "east_west_above": false
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == true && q.block_state('minecraft:connection_south') == false && q.block_state('minecraft:connection_east') == true && q.block_state('minecraft:connection_west') == true",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -3
              ],
              "size": [
                16,
                16,
                6
              ]
            },
            {
              "origin": [
                -8,
                16,
                -3
              ],
              "size": [
                16,
                8,
                6
              ]
            },
            {
              "origin": [
                -3,
                0,
                -8
              ],
              "size": [
                6,
                16,
                4
              ]
            },
            {
              "origin": [
                -3,
                16,
                -8
              ],
              "size": [
                6,
                8,
                4
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -8,
              0,
              -8
            ],
            "size": [
              16,
              16,
              12
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": "q.block_state('connection:wall_north_above') == false",
              "south": false,
              "east": "q.block_state('connection:wall_east_above') == false",
              "west": "q.block_state('connection:wall_west_above') == false",
              "north_above": "q.block_state('connection:wall_north_above') == true",
              "south_above": false,
              "east_above": "q.block_state('connection:wall_east_above') == true",
              "west_above": "q.block_state('connection:wall_west_above') == true",
              "north_south": false,
              "north_south_above": false,
              "east_west": "q.block_state('connection:wall_east_above') == false && q.block_state('connection:wall_west_above') == false",
              "east_west_above": "q.block_state('connection:wall_east_above') == true && q.block_state('connection:wall_west_above') == true"
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == false && q.block_state('minecraft:connection_south') == true && q.block_state('minecraft:connection_east') == true && q.block_state('minecraft:connection_west') == true",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -3
              ],
              "size": [
                16,
                16,
                6
              ]
            },
            {
              "origin": [
                -8,
                16,
                -3
              ],
              "size": [
                16,
                8,
                6
              ]
            },
            {
              "origin": [
                -3,
                0,
                4
              ],
              "size": [
                6,
                16,
                4
              ]
            },
            {
              "origin": [
                -3,
                16,
                4
              ],
              "size": [
                6,
                8,
                4
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -8,
              0,
              -4
            ],
            "size": [
              16,
              16,
              12
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": false,
              "south": "q.block_state('connection:wall_south_above') == false",
              "east": "q.block_state('connection:wall_east_above') == false",
              "west": "q.block_state('connection:wall_west_above') == false",
              "north_above": false,
              "south_above": "q.block_state('connection:wall_south_above') == true",
              "east_above": "q.block_state('connection:wall_east_above') == true",
              "west_above": "q.block_state('connection:wall_west_above') == true",
              "north_south": false,
              "north_south_above": false,
              "east_west": "q.block_state('connection:wall_east_above') == false && q.block_state('connection:wall_west_above') == false",
              "east_west_above": "q.block_state('connection:wall_east_above') == true && q.block_state('connection:wall_west_above') == true"
            }
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:connection_north') == true && q.block_state('minecraft:connection_south') == true && q.block_state('minecraft:connection_east') == true && q.block_state('minecraft:connection_west') == true",
        "components": {
          "minecraft:collision_box": [
            {
              "origin": [
                -3,
                0,
                -8
              ],
              "size": [
                6,
                16,
                16
              ]
            },
            {
              "origin": [
                -3,
                16,
                -8
              ],
              "size": [
                6,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                -3
              ],
              "size": [
                16,
                16,
                6
              ]
            },
            {
              "origin": [
                -8,
                16,
                -3
              ],
              "size": [
                16,
                8,
                6
              ]
            }
          ],
          "minecraft:selection_box": {
            "origin": [
              -8,
              0,
              -8
            ],
            "size": [
              16,
              16,
              16
            ]
          },
          "minecraft:geometry": {
            "identifier": "geometry.wall",
            "bone_visibility": {
              "center": true,
              "north": "q.block_state('connection:wall_north_above') == false",
              "south": "q.block_state('connection:wall_south_above') == false",
              "east": "q.block_state('connection:wall_east_above') == false",
              "west": "q.block_state('connection:wall_west_above') == false",
              "north_above": "q.block_state('connection:wall_north_above') == true",
              "south_above": "q.block_state('connection:wall_south_above') == true",
              "east_above": "q.block_state('connection:wall_east_above') == true",
              "west_above": "q.block_state('connection:wall_west_above') == true",
              "north_south": "q.block_state('connection:wall_north_above') == false && q.block_state('connection:wall_south_above') == false",
              "north_south_above": "q.block_state('connection:wall_north_above') == true && q.block_state('connection:wall_south_above') == true",
              "east_west": "q.block_state('connection:wall_east_above') == false && q.block_state('connection:wall_west_above') == false",
              "east_west_above": "q.block_state('connection:wall_east_above') == true && q.block_state('connection:wall_west_above') == true"
            }
          }
        }
      }
    ]
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:block\",\"description\",\"identifier\"]": "decayed:{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:item_visual\",\"material_instances\",\"*\",\"texture\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["chiseled_withered_tile_wall","chiseled_withered_tiles","chiseled_withered_tiles"],
  ["decayed_cobblestone_wall","decayed_cobblestone","decayed_cobblestone"],
  ["decayed_sandstone_wall","decayed_sandstone_side","decayed_sandstone_side"],
  ["withered_tile_wall","withered_tiles","withered_tiles"]
];

function setPath(obj, keyJson, value) {
  const p = JSON.parse(keyJson);
  let o = obj;
  for (let i = 0; i < p.length - 1; i++) o = o[p[i]];
  o[p[p.length - 1]] = value;
}

/** Pure: same input, same output. Returns { "<repo-relative path>": object }. */
export function build() {
  const out = {};
  for (const [name, ...values] of ROWS) {
    const doc = structuredClone(TEMPLATE);
    for (const [k, pattern] of Object.entries(DERIVED)) setPath(doc, k, pattern.split("{name}").join(name));
    COLUMNS.forEach((k, i) => setPath(doc, k, values[i]));
    out[`${OUT_DIR}/${name}.json`] = doc;
  }
  return out;
}

const serialize = (doc) => (FORMAT.bom ? "\uFEFF" : "") + JSON.stringify(doc, null, FORMAT.indent).replace(/\n/g, FORMAT.eol) + FORMAT.eol;

const files = build();
if (process.argv.includes("--dump")) {
  process.stdout.write(JSON.stringify(files));
} else if (process.argv.includes("--check")) {
  const stale = Object.entries(files).filter(([p, d]) => !fs.existsSync(p) || fs.readFileSync(p, "utf8") !== serialize(d)).map(([p]) => p);
  for (const p of stale) console.error(`bp-blocks-decayed-walls: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-decayed-walls: stale. Run: node tools/gen/bp-blocks-decayed-walls.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-decayed-walls: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-decayed-walls: wrote ${Object.keys(files).length} files`);
}

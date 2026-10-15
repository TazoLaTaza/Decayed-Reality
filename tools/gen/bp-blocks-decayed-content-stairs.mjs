#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-decayed-content-stairs. The ONLY author of Decayed_Reality_BP/blocks/decayed_content/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-decayed-content-stairs.mjs           regenerate
//   node tools/gen/bp-blocks-decayed-content-stairs.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 3 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decayed_content";
const FORMAT = { indent: 2, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.130",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:withered_cobblestone_stairs",
      "menu_category": {
        "category": "construction"
      },
      "traits": {
        "minecraft:placement_position": {
          "enabled_states": [
            "minecraft:vertical_half"
          ]
        },
        "minecraft:placement_direction": {
          "enabled_states": [
            "minecraft:corner_and_cardinal_direction"
          ],
          "blocks_to_corner_with": [
            {
              "tags": "query.any_tag('minecraft:cornerable_stairs')"
            }
          ]
        }
      }
    },
    "permutations": [
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'none'",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "north"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "north"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'none'",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "east"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "east"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                8,
                8,
                16
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'none'",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "west"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "west"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                0,
                8,
                -8
              ],
              "size": [
                8,
                8,
                16
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'inner_right') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'inner_left'))",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "north",
                  "east"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "north",
              "east"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                8
              ]
            },
            {
              "origin": [
                -8,
                8,
                0
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'inner_left') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'inner_right'))",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "north",
                  "west"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "north",
              "west"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                8
              ]
            },
            {
              "origin": [
                0,
                8,
                0
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'inner_left') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'inner_right'))",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "south",
                  "east"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "south",
              "east"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                8,
                0
              ],
              "size": [
                16,
                8,
                8
              ]
            },
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'inner_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'inner_left'))",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "south",
                  "west"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "south",
              "west"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                8,
                0
              ],
              "size": [
                16,
                8,
                8
              ]
            },
            {
              "origin": [
                0,
                8,
                -8
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'outer_left'))",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "none"
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'outer_left') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'outer_right'))",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "none"
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                0,
                8,
                -8
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'outer_left') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'outer_right'))",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "none"
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                8,
                0
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'outer_left'))",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "none"
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                0,
                8,
                0
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'none'",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "north"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "north"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'none'",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "south"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                0
              ],
              "size": [
                16,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'none'",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "east"
            ]
          },
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "east"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                8,
                8,
                16
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'none'",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "west"
            ]
          },
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "west"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                0,
                0,
                -8
              ],
              "size": [
                8,
                8,
                16
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'inner_right') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'inner_left'))",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "north",
                  "east"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "north",
              "east"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                8
              ]
            },
            {
              "origin": [
                -8,
                0,
                0
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'inner_left') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'inner_right'))",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "north",
                  "west"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "north",
              "west"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                16,
                8,
                8
              ]
            },
            {
              "origin": [
                0,
                0,
                0
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'inner_left') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'inner_right'))",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "south",
                  "east"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "south",
              "east"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                0
              ],
              "size": [
                16,
                8,
                8
              ]
            },
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'inner_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'inner_left'))",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "stops_liquid_flowing_from_direction": [
                  "south",
                  "west"
                ],
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "only_fences",
            "enabled_directions": [
              "south",
              "west"
            ]
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                0
              ],
              "size": [
                16,
                8,
                8
              ]
            },
            {
              "origin": [
                0,
                0,
                -8
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'outer_left'))",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "none"
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                -8
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'outer_left') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'outer_right'))",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "none"
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                0,
                0,
                -8
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'outer_left') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'outer_right'))",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "none"
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                -8,
                0,
                0
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'outer_left'))",
        "components": {
          "minecraft:connection_rule": {
            "accepts_connections_from": "none"
          },
          "minecraft:collision_box": [
            {
              "origin": [
                -8,
                8,
                -8
              ],
              "size": [
                16,
                8,
                16
              ]
            },
            {
              "origin": [
                0,
                0,
                0
              ],
              "size": [
                8,
                8,
                8
              ]
            }
          ]
        }
      }
    ],
    "components": {
      "minecraft:liquid_detection": {
        "detection_rules": [
          {
            "can_contain_liquid": true,
            "liquid_type": "water",
            "stops_liquid_flowing_from_direction": [
              "south"
            ],
            "on_liquid_touches": "blocking"
          }
        ]
      },
      "minecraft:connection_rule": {
        "accepts_connections_from": "only_fences",
        "enabled_directions": [
          "south"
        ]
      },
      "minecraft:collision_box": [
        {
          "origin": [
            -8,
            0,
            -8
          ],
          "size": [
            16,
            8,
            16
          ]
        },
        {
          "origin": [
            -8,
            8,
            0
          ],
          "size": [
            16,
            8,
            8
          ]
        }
      ],
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 2
      },
      "minecraft:map_color": "#71507f",
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 6
      },
      "minecraft:geometry": {
        "identifier": "geometry.decayed_content.withered_stairs",
        "bone_visibility": {
          "lower_north_east": "q.block_state('minecraft:vertical_half') == 'bottom' || (q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') != 'outer_left') || q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') != 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'inner_right') || (q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'inner_left'))",
          "lower_south_east": "q.block_state('minecraft:vertical_half') == 'bottom' || (q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') != 'outer_right') || q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') != 'outer_left') || (q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'inner_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'inner_left'))",
          "lower_south_west": "q.block_state('minecraft:vertical_half') == 'bottom' || (q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') != 'outer_left') || q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') != 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'inner_left') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'inner_right'))",
          "lower_north_west": "q.block_state('minecraft:vertical_half') == 'bottom' || (q.block_state('minecraft:vertical_half') == 'top' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') != 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') != 'outer_left')) || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'inner_left') || (q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'inner_right'))",
          "upper_north_east": "q.block_state('minecraft:vertical_half') == 'top' || (q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') != 'outer_left') || q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') != 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'inner_right') || (q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'inner_left'))",
          "upper_south_east": "q.block_state('minecraft:vertical_half') == 'top' || (q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') != 'outer_right') || q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') != 'outer_left') || (q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'inner_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') == 'inner_left'))",
          "upper_south_west": "q.block_state('minecraft:vertical_half') == 'top' || (q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') != 'outer_left') || q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') != 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') == 'inner_left') || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'inner_right'))",
          "upper_north_west": "q.block_state('minecraft:vertical_half') == 'top' || (q.block_state('minecraft:vertical_half') == 'bottom' && ((q.block_state('minecraft:cardinal_direction') == 'north' && q.block_state('minecraft:corner') != 'outer_right') || (q.block_state('minecraft:cardinal_direction') == 'west' && q.block_state('minecraft:corner') != 'outer_left')) || (q.block_state('minecraft:cardinal_direction') == 'east' && q.block_state('minecraft:corner') == 'inner_left') || (q.block_state('minecraft:cardinal_direction') == 'south' && q.block_state('minecraft:corner') == 'inner_right'))"
        }
      },
      "minecraft:support": {
        "shape": "stair"
      },
      "tag:minecraft:cornerable_stairs": {},
      "minecraft:material_instances": {
        "*": {
          "texture": "decayed_content_withered_cobblestone"
        }
      },
      "tag:stone": {}
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:block\",\"description\",\"identifier\"]": "decayed:{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"components\",\"minecraft:destructible_by_mining\",\"seconds_to_destroy\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:destructible_by_explosion\",\"explosion_resistance\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["withered_cobblestone_stairs",2,6,"decayed_content_withered_cobblestone"],
  ["withered_smooth_sandstone_stairs",2,0.8,"decayed_content_withered_sandstone_top"],
  ["withered_stone_stairs",1.5,6,"decayed_content_withered_stone"]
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
  for (const p of stale) console.error(`bp-blocks-decayed-content-stairs: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-decayed-content-stairs: stale. Run: node tools/gen/bp-blocks-decayed-content-stairs.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-decayed-content-stairs: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-decayed-content-stairs: wrote ${Object.keys(files).length} files`);
}

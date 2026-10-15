#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-storymode-stairs. The ONLY author of Decayed_Reality_BP/blocks/storymode_blocks/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-storymode-stairs.mjs           regenerate
//   node tools/gen/bp-blocks-storymode-stairs.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 4 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/storymode_blocks";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.26.0",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:dark_cobblestone_stairs",
      "menu_category": {
        "category": "construction",
        "group": "minecraft:itemGroup.name.stairs"
      },
      "traits": {
        "minecraft:placement_position": {
          "enabled_states": [
            "minecraft:vertical_half"
          ]
        },
        "minecraft:placement_direction": {
          "blocks_to_corner_with": [
            {
              "tags": "q.any_tag('minecraft:cornerable_stairs')"
            }
          ],
          "enabled_states": [
            "minecraft:corner_and_cardinal_direction"
          ]
        },
        "minecraft:connection": {
          "enabled_states": [
            "minecraft:cardinal_connections"
          ]
        }
      }
    },
    "components": {
      "minecraft:selection_box": true,
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 10
      },
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 30
      },
      "minecraft:geometry": {
        "identifier": "geometry.stair_model",
        "uv_lock": true,
        "bone_visibility": {
          "regular": "q.block_state('minecraft:vertical_half') == 'bottom'",
          "back_l": "q.block_state('minecraft:vertical_half') == 'bottom' && (q.block_state('minecraft:corner') != 'outer_right')",
          "back_r": "q.block_state('minecraft:vertical_half') == 'bottom' && (q.block_state('minecraft:corner') != 'outer_left')",
          "front_r": "q.block_state('minecraft:vertical_half') == 'bottom' && q.block_state('minecraft:corner') == 'inner_right'",
          "front_l": "q.block_state('minecraft:vertical_half') == 'bottom' && q.block_state('minecraft:corner') == 'inner_left'",
          "top_down": "q.block_state('minecraft:vertical_half') == 'top'",
          "top_back_l": "q.block_state('minecraft:vertical_half') == 'top' && (q.block_state('minecraft:corner') != 'outer_right')",
          "top_back_r": "q.block_state('minecraft:vertical_half') == 'top' && (q.block_state('minecraft:corner') != 'outer_left')",
          "top_front_r": "q.block_state('minecraft:vertical_half') == 'top' && q.block_state('minecraft:corner') == 'inner_right'",
          "top_front_l": "q.block_state('minecraft:vertical_half') == 'top' && q.block_state('minecraft:corner') == 'inner_left'"
        }
      },
      "minecraft:material_instances": {
        "*": {
          "texture": "dark_cobblestone",
          "render_method": "opaque"
        }
      },
      "minecraft:map_color": "#363636",
      "tag:minecraft:is_pickaxe_item_destructible": {},
      "minecraft:liquid_detection": {
        "detection_rules": [
          {
            "liquid_type": "water",
            "can_contain_liquid": true,
            "on_liquid_touches": "blocking"
          }
        ]
      },
      "tag:minecraft:cornerable_stairs": {},
      "minecraft:support": {
        "shape": "stair"
      }
    },
    "permutations": [
      {
        "condition": "q.block_state('minecraft:cardinal_direction') == 'north'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              0,
              180,
              0
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "all",
            "enabled_directions": [
              "north"
            ]
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:cardinal_direction') == 'south'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              0,
              0,
              0
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "all",
            "enabled_directions": [
              "south"
            ]
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:cardinal_direction') == 'east'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              0,
              90,
              0
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "all",
            "enabled_directions": [
              "east"
            ]
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:cardinal_direction') == 'west'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              0,
              270,
              0
            ]
          },
          "minecraft:connection_rule": {
            "accepts_connections_from": "all",
            "enabled_directions": [
              "west"
            ]
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:corner') == 'none' && q.block_state('minecraft:vertical_half') == 'bottom'",
        "components": {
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
          ]
        }
      },
      {
        "condition": "q.block_state('minecraft:corner') == 'inner_right' && q.block_state('minecraft:vertical_half') == 'bottom'",
        "components": {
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
        "condition": "q.block_state('minecraft:corner') == 'outer_right' && q.block_state('minecraft:vertical_half') == 'bottom'",
        "components": {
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
        "condition": "q.block_state('minecraft:corner') == 'inner_left' && q.block_state('minecraft:vertical_half') == 'bottom'",
        "components": {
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
        "condition": "q.block_state('minecraft:corner') == 'outer_left' && q.block_state('minecraft:vertical_half') == 'bottom'",
        "components": {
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
        "condition": "q.block_state('minecraft:corner') == 'none' && q.block_state('minecraft:vertical_half') == 'top'",
        "components": {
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
        "condition": "q.block_state('minecraft:corner') == 'inner_right' && q.block_state('minecraft:vertical_half') == 'top'",
        "components": {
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
        "condition": "q.block_state('minecraft:corner') == 'outer_right' && q.block_state('minecraft:vertical_half') == 'top'",
        "components": {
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
      },
      {
        "condition": "q.block_state('minecraft:corner') == 'inner_left' && q.block_state('minecraft:vertical_half') == 'top'",
        "components": {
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
        "condition": "q.block_state('minecraft:corner') == 'outer_left' && q.block_state('minecraft:vertical_half') == 'top'",
        "components": {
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
      }
    ]
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"description\",\"identifier\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:destructible_by_mining\",\"seconds_to_destroy\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:map_color\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["dark_cobblestone_stairs.block","decayed:dark_cobblestone_stairs",10,"dark_cobblestone","#363636"],
  ["dark_quartz_stairs.block","decayed:dark_quartz_stairs",3,"dark_quartz","#565656"],
  ["endertown_asphalt_stairs.block","decayed:endertown_asphalt_stairs",10,"asphalt","#505050"],
  ["endertown_sidewalk_stairs.block","decayed:endertown_sidewalk_stairs",10,"sidewalk","#a8a7b7"]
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
  for (const p of stale) console.error(`bp-blocks-storymode-stairs: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-storymode-stairs: stale. Run: node tools/gen/bp-blocks-storymode-stairs.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-storymode-stairs: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-storymode-stairs: wrote ${Object.keys(files).length} files`);
}

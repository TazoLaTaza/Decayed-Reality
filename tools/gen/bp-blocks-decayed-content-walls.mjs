#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-decayed-content-walls. The ONLY author of Decayed_Reality_BP/blocks/decayed_content/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-decayed-content-walls.mjs           regenerate
//   node tools/gen/bp-blocks-decayed-content-walls.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 2 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decayed_content";
const FORMAT = { indent: 2, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.130",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:withered_cobblestone_wall",
      "menu_category": {
        "category": "construction"
      },
      "states": {
        "decayed:wall_post_bit": [
          false,
          true
        ],
        "decayed:wall_connection_type_north": [
          false,
          true
        ],
        "decayed:wall_connection_type_south": [
          false,
          true
        ],
        "decayed:wall_connection_type_east": [
          false,
          true
        ],
        "decayed:wall_connection_type_west": [
          false,
          true
        ]
      }
    },
    "permutations": [
      {
        "condition": "q.block_state('decayed:wall_connection_type_north') && !q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_connection_type_east') && !q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -4,
              0,
              -8
            ],
            "size": [
              8,
              24,
              12
            ]
          }
        }
      },
      {
        "condition": "!q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_connection_type_east') && !q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -4,
              0,
              -4
            ],
            "size": [
              8,
              24,
              12
            ]
          }
        }
      },
      {
        "condition": "!q.block_state('decayed:wall_connection_type_north') && !q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_connection_type_east') && !q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -8,
              0,
              -4
            ],
            "size": [
              12,
              24,
              8
            ]
          }
        }
      },
      {
        "condition": "!q.block_state('decayed:wall_connection_type_north') && !q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -4,
              0,
              -4
            ],
            "size": [
              12,
              24,
              8
            ]
          }
        }
      },
      {
        "condition": "q.block_state('decayed:wall_connection_type_north') && !q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_connection_type_east') && !q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -8,
              0,
              -8
            ],
            "size": [
              12,
              24,
              12
            ]
          }
        }
      },
      {
        "condition": "q.block_state('decayed:wall_connection_type_north') && !q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -4,
              0,
              -8
            ],
            "size": [
              12,
              24,
              12
            ]
          }
        }
      },
      {
        "condition": "!q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_connection_type_east') && !q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -8,
              0,
              -4
            ],
            "size": [
              12,
              24,
              12
            ]
          }
        }
      },
      {
        "condition": "!q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -4,
              0,
              -4
            ],
            "size": [
              12,
              24,
              12
            ]
          }
        }
      },
      {
        "condition": "q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_connection_type_east') && !q.block_state('decayed:wall_connection_type_west') && !q.block_state('decayed:wall_post_bit')",
        "components": {
          "minecraft:selection_box": {
            "origin": [
              -3,
              0,
              -8
            ],
            "size": [
              6,
              13,
              16
            ]
          },
          "minecraft:collision_box": {
            "origin": [
              -3,
              0,
              -8
            ],
            "size": [
              6,
              24,
              16
            ]
          }
        }
      },
      {
        "condition": "!q.block_state('decayed:wall_connection_type_north') && !q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west') && !q.block_state('decayed:wall_post_bit')",
        "components": {
          "minecraft:selection_box": {
            "origin": [
              -8,
              0,
              -3
            ],
            "size": [
              16,
              13,
              6
            ]
          },
          "minecraft:collision_box": {
            "origin": [
              -8,
              0,
              -3
            ],
            "size": [
              16,
              24,
              6
            ]
          }
        }
      },
      {
        "condition": "q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_connection_type_east') && !q.block_state('decayed:wall_connection_type_west') && q.block_state('decayed:wall_post_bit')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -3,
              0,
              -8
            ],
            "size": [
              6,
              24,
              16
            ]
          }
        }
      },
      {
        "condition": "!q.block_state('decayed:wall_connection_type_north') && !q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west') && q.block_state('decayed:wall_post_bit')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -8,
              0,
              -3
            ],
            "size": [
              16,
              24,
              6
            ]
          }
        }
      },
      {
        "condition": "q.block_state('decayed:wall_connection_type_north') && !q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -8,
              0,
              -8
            ],
            "size": [
              16,
              24,
              12
            ]
          }
        }
      },
      {
        "condition": "!q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -8,
              0,
              -4
            ],
            "size": [
              16,
              24,
              12
            ]
          }
        }
      },
      {
        "condition": "q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_connection_type_east') && !q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -8,
              0,
              -8
            ],
            "size": [
              12,
              24,
              16
            ]
          }
        }
      },
      {
        "condition": "q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west')",
        "components": {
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
          "minecraft:collision_box": {
            "origin": [
              -4,
              0,
              -8
            ],
            "size": [
              12,
              24,
              16
            ]
          }
        }
      },
      {
        "condition": "q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west')",
        "components": {
          "minecraft:selection_box": true,
          "minecraft:collision_box": {
            "origin": [
              -8,
              0,
              -8
            ],
            "size": [
              16,
              24,
              16
            ]
          }
        }
      }
    ],
    "components": {
      "minecraft:tick": {
        "interval_range": [
          4,
          4
        ]
      },
      "minecraft:liquid_detection": {
        "detection_rules": [
          {
            "liquid_type": "water",
            "can_contain_liquid": true,
            "on_liquid_touches": "blocking"
          }
        ]
      },
      "decayed:block_connection": {
        "type": "wall"
      },
      "minecraft:support": {
        "shape": "fence"
      },
      "tag:stone": {},
      "minecraft:item_visual": {
        "geometry": "geometry.decayed_content.withered_wall_item",
        "material_instances": {
          "*": {
            "texture": "decayed_content_withered_cobblestone"
          }
        }
      },
      "minecraft:geometry": {
        "identifier": "geometry.decayed_content.withered_wall",
        "bone_visibility": {
          "wall": "(!q.block_state('decayed:wall_connection_type_north') || !q.block_state('decayed:wall_connection_type_south') || q.block_state('decayed:wall_connection_type_east') || q.block_state('decayed:wall_connection_type_west')) && (q.block_state('decayed:wall_connection_type_north') || q.block_state('decayed:wall_connection_type_south') || !q.block_state('decayed:wall_connection_type_east') || !q.block_state('decayed:wall_connection_type_west'))",
          "side_ns": "q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west') && !q.block_state('decayed:wall_post_bit')",
          "side_ew": "q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_post_bit')",
          "part_north": "q.block_state('decayed:wall_connection_type_north') && !q.block_state('decayed:wall_post_bit')",
          "part_south": "q.block_state('decayed:wall_connection_type_south') && !q.block_state('decayed:wall_post_bit')",
          "part_east": "q.block_state('decayed:wall_connection_type_east') && !q.block_state('decayed:wall_post_bit')",
          "part_west": "q.block_state('decayed:wall_connection_type_west') && !q.block_state('decayed:wall_post_bit')",
          "bottom_side_ns": "q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_connection_type_west') && q.block_state('decayed:wall_post_bit')",
          "bottom_side_ew": "q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_post_bit')",
          "bottom_north": "q.block_state('decayed:wall_connection_type_north') && q.block_state('decayed:wall_post_bit')",
          "bottom_south": "q.block_state('decayed:wall_connection_type_south') && q.block_state('decayed:wall_post_bit')",
          "bottom_east": "q.block_state('decayed:wall_connection_type_east') && q.block_state('decayed:wall_post_bit')",
          "bottom_west": "q.block_state('decayed:wall_connection_type_west') && q.block_state('decayed:wall_post_bit')"
        }
      },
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
      "minecraft:collision_box": {
        "origin": [
          -4,
          0,
          -4
        ],
        "size": [
          8,
          24,
          8
        ]
      },
      "minecraft:material_instances": {
        "*": {
          "texture": "decayed_content_withered_cobblestone"
        }
      },
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 2
      },
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 6
      },
      "minecraft:map_color": "#71507f"
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:block\",\"description\",\"identifier\"]": "decayed:{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"components\",\"minecraft:item_visual\",\"material_instances\",\"*\",\"texture\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["withered_cobblestone_wall","decayed_content_withered_cobblestone","decayed_content_withered_cobblestone"],
  ["withered_smooth_sandstone_wall","decayed_content_withered_sandstone_top","decayed_content_withered_sandstone_top"]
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
  for (const p of stale) console.error(`bp-blocks-decayed-content-walls: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-decayed-content-walls: stale. Run: node tools/gen/bp-blocks-decayed-content-walls.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-decayed-content-walls: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-decayed-content-walls: wrote ${Object.keys(files).length} files`);
}

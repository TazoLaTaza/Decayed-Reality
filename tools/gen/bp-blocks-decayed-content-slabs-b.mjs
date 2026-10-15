#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-decayed-content-slabs-b. The ONLY author of Decayed_Reality_BP/blocks/decayed_content/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-decayed-content-slabs-b.mjs           regenerate
//   node tools/gen/bp-blocks-decayed-content-slabs-b.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 2 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decayed_content";
const FORMAT = { indent: 2, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.90",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:withered_cut_sandstone_slab",
      "menu_category": {
        "category": "construction"
      },
      "traits": {
        "minecraft:placement_position": {
          "enabled_states": [
            "minecraft:vertical_half"
          ]
        }
      },
      "states": {
        "decayed:is_double": [
          false,
          true
        ]
      }
    },
    "permutations": [
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom' && !q.block_state('decayed:is_double')",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "on_liquid_touches": "blocking"
              }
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
              8,
              16
            ]
          },
          "minecraft:selection_box": {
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
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'top' && !q.block_state('decayed:is_double')",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": true,
                "liquid_type": "water",
                "on_liquid_touches": "blocking"
              }
            ]
          },
          "minecraft:collision_box": {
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
          "minecraft:selection_box": {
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
          }
        }
      },
      {
        "condition": "q.block_state('decayed:is_double')",
        "components": {
          "minecraft:liquid_detection": {
            "detection_rules": [
              {
                "can_contain_liquid": false
              }
            ]
          },
          "minecraft:redstone_conductivity": {
            "allows_wire_to_step_down": true,
            "redstone_conductor": true
          },
          "minecraft:geometry": "minecraft:geometry.full_block",
          "minecraft:selection_box": true,
          "minecraft:collision_box": true,
          "minecraft:loot": "loot_tables/blocks/decayed_content/withered_cut_sandstone_slab_double.json"
        }
      }
    ],
    "components": {
      "minecraft:map_color": "#71507f",
      "minecraft:redstone_conductivity": {
        "allows_wire_to_step_down": false,
        "redstone_conductor": true
      },
      "minecraft:material_instances": {
        "*": {
          "texture": "decayed_content_withered_cut_sandstone"
        },
        "down": {
          "texture": "decayed_content_withered_sandstone_top"
        },
        "up": {
          "texture": "decayed_content_withered_sandstone_top"
        }
      },
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 2
      },
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 6
      },
      "tag:stone": {},
      "decayed:slab_beforeplace": {},
      "minecraft:loot": "loot_tables/blocks/decayed_content/withered_cut_sandstone_slab.json",
      "minecraft:geometry": {
        "identifier": "geometry.decayed_content.withered_slab",
        "bone_visibility": {
          "bottom_slab": "q.block_state('minecraft:vertical_half') == 'bottom'",
          "top_slab": "q.block_state('minecraft:vertical_half') == 'top'"
        }
      }
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:block\",\"description\",\"identifier\"]": "decayed:{name}",
  "[\"minecraft:block\",\"permutations\",2,\"components\",\"minecraft:loot\"]": "loot_tables/blocks/decayed_content/{name}_double.json",
  "[\"minecraft:block\",\"components\",\"minecraft:loot\"]": "loot_tables/blocks/decayed_content/{name}.json"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"down\",\"texture\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["withered_cut_sandstone_slab","decayed_content_withered_cut_sandstone","decayed_content_withered_sandstone_top"],
  ["withered_sandstone_slab","decayed_content_withered_sandstone","decayed_content_withered_sandstone_bottom"]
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
  for (const p of stale) console.error(`bp-blocks-decayed-content-slabs-b: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-decayed-content-slabs-b: stale. Run: node tools/gen/bp-blocks-decayed-content-slabs-b.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-decayed-content-slabs-b: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-decayed-content-slabs-b: wrote ${Object.keys(files).length} files`);
}

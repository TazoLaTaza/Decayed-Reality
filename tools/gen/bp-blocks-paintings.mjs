#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-paintings. The ONLY author of Decayed_Reality_BP/blocks/decoration_blocks/paintings/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-paintings.mjs           regenerate
//   node tools/gen/bp-blocks-paintings.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 11 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decoration_blocks/paintings";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:house_painting_a",
      "traits": {
        "minecraft:placement_direction": {
          "enabled_states": [
            "minecraft:cardinal_direction"
          ],
          "y_rotation_offset": 0
        }
      },
      "menu_category": {
        "category": "construction"
      }
    },
    "components": {
      "minecraft:loot": "loot_tables/blocks/storymode_blocks/paintings/storymode_house_painting_a.json",
      "minecraft:map_color": "#270044",
      "minecraft:flammable": {
        "catch_chance_modifier": 20,
        "destroy_chance_modifier": 5
      },
      "minecraft:material_instances": {
        "*": {
          "texture": "house_painting_a",
          "render_method": "blend"
        }
      },
      "minecraft:geometry": "geometry.house_painting",
      "minecraft:collision_box": {
        "origin": [
          -8,
          0,
          6
        ],
        "size": [
          16,
          16,
          2
        ]
      },
      "minecraft:selection_box": {
        "origin": [
          -8,
          0,
          6
        ],
        "size": [
          16,
          16,
          2
        ]
      },
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 2
      },
      "minecraft:destructible_by_mining": {
        "item_specific_speeds": [
          {
            "destroy_speed": 0.5,
            "item": {
              "tags": "q.all_tags('minecraft:is_axe', 'minecraft:wooden_tier')"
            }
          },
          {
            "destroy_speed": 0.75,
            "item": {
              "tags": "q.all_tags('minecraft:is_axe', 'minecraft:stone_tier')"
            }
          },
          {
            "destroy_speed": 0.5,
            "item": {
              "tags": "q.all_tags('minecraft:is_axe', 'minecraft:iron_tier')"
            }
          },
          {
            "destroy_speed": 0.2,
            "item": {
              "tags": "q.all_tags('minecraft:is_axe', 'minecraft:diamond_tier')"
            }
          },
          {
            "destroy_speed": 0.35,
            "item": {
              "tags": "q.all_tags('minecraft:is_axe', 'minecraft:netherite_tier')"
            }
          },
          {
            "destroy_speed": 0.25,
            "item": {
              "tags": "q.all_tags('minecraft:is_axe', 'minecraft:golden_tier')"
            }
          },
          {
            "destroy_speed": 0.5,
            "item": {
              "tags": "q.any_tag('minecraft:is_axe')"
            }
          }
        ],
        "seconds_to_destroy": 2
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
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:cardinal_direction') == 'west'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              0,
              -90,
              0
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
          }
        }
      }
    ]
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:block\",\"description\",\"identifier\"]": "decayed:{name}",
  "[\"minecraft:block\",\"components\",\"minecraft:loot\"]": "loot_tables/blocks/storymode_blocks/paintings/storymode_{name}.json",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]": "{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"render_method\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["house_painting_a","blend"],
  ["house_painting_b","opaque"],
  ["house_painting_c","opaque"],
  ["house_painting_command","opaque"],
  ["house_painting_d","opaque"],
  ["house_painting_e","opaque"],
  ["house_painting_g","opaque"],
  ["house_painting_h","opaque"],
  ["house_painting_i","opaque"],
  ["house_painting_j","opaque"],
  ["house_painting_storm","opaque"]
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
  for (const p of stale) console.error(`bp-blocks-paintings: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-paintings: stale. Run: node tools/gen/bp-blocks-paintings.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-paintings: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-paintings: wrote ${Object.keys(files).length} files`);
}

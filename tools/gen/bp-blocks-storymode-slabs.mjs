#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-storymode-slabs. The ONLY author of Decayed_Reality_BP/blocks/storymode_blocks/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-storymode-slabs.mjs           regenerate
//   node tools/gen/bp-blocks-storymode-slabs.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 4 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/storymode_blocks";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.100",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:dark_cobblestone_slab",
      "menu_category": {
        "category": "construction",
        "group": "minecraft:itemGroup.name.slab"
      },
      "traits": {
        "minecraft:placement_position": {
          "enabled_states": [
            "minecraft:vertical_half"
          ]
        }
      }
    },
    "components": {
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 10
      },
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 30
      },
      "minecraft:geometry": {
        "identifier": "geometry.slab_model",
        "bone_visibility": {
          "top": "q.block_state('minecraft:vertical_half') == 'top'",
          "bottom": "q.block_state('minecraft:vertical_half') == 'bottom'"
        }
      },
      "minecraft:material_instances": {
        "*": {
          "texture": "dark_cobblestone",
          "render_method": "opaque"
        }
      },
      "minecraft:map_color": "#3b3b3b",
      "tag:minecraft:is_pickaxe_item_destructible": {},
      "minecraft:liquid_detection": {
        "detection_rules": [
          {
            "liquid_type": "water",
            "can_contain_liquid": true,
            "on_liquid_touches": "blocking"
          }
        ]
      }
    },
    "permutations": [
      {
        "condition": "q.block_state('minecraft:vertical_half') == 'bottom'",
        "components": {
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
        "condition": "q.block_state('minecraft:vertical_half') == 'top'",
        "components": {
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
      }
    ]
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"format_version\"]",
  "[\"minecraft:block\",\"description\",\"identifier\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:destructible_by_mining\",\"seconds_to_destroy\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:map_color\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["dark_cobblestone_slab.block","1.21.100","decayed:dark_cobblestone_slab",10,"dark_cobblestone","#3b3b3b"],
  ["dark_quartz_slab.block","1.21.100","decayed:dark_quartz_slab",3,"dark_quartz","#4e4e4e"],
  ["endertown_asphalt_slab.block","1.21.110","decayed:endertown_asphalt_slab",10,"asphalt","#505050"],
  ["endertown_sidewalk_slab.block","1.21.110","decayed:endertown_sidewalk_slab",10,"sidewalk","#939393"]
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
  for (const p of stale) console.error(`bp-blocks-storymode-slabs: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-storymode-slabs: stale. Run: node tools/gen/bp-blocks-storymode-slabs.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-storymode-slabs: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-storymode-slabs: wrote ${Object.keys(files).length} files`);
}

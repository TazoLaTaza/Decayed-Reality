#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-redstone-lamps. The ONLY author of Decayed_Reality_BP/blocks/functional_blocks/redstone_lamps/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-redstone-lamps.mjs           regenerate
//   node tools/gen/bp-blocks-redstone-lamps.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 13 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/functional_blocks/redstone_lamps";
const FORMAT = { indent: "\t", eol: "\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.26.0",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:redstone_lamp_cyan",
      "states": {
        "block:powered": [
          false,
          true
        ]
      },
      "menu_category": {
        "category": "items"
      }
    },
    "components": {
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 0.6
      },
      "minecraft:map_color": "#14C8C2",
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 1
      },
      "minecraft:geometry": "minecraft:geometry.full_block",
      "minecraft:light_dampening": 15,
      "minecraft:light_emission": 0,
      "minecraft:collision_box": true,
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
      "minecraft:material_instances": {
        "*": {
          "texture": "redstone_lamp_cyan",
          "render_method": "opaque"
        }
      },
      "minecraft:loot": "loot_tables/blocks/storymode_blocks/redstone_lamps/redstone_lamp_cyan.json",
      "kai:on_interact": {}
    },
    "permutations": [
      {
        "condition": "query.block_state('block:powered') == false",
        "components": {
          "minecraft:material_instances": {
            "*": {
              "texture": "redstone_lamp_cyan",
              "render_method": "opaque"
            }
          }
        }
      },
      {
        "condition": "query.block_state('block:powered') == true",
        "components": {
          "minecraft:light_emission": 14,
          "minecraft:material_instances": {
            "*": {
              "texture": "redstone_lamp_cyan_on",
              "render_method": "opaque",
              "ambient_occlusion": false,
              "face_dimming": false
            }
          }
        }
      }
    ]
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:block\",\"description\",\"identifier\"]": "decayed:{name}",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]": "{name}",
  "[\"minecraft:block\",\"components\",\"minecraft:loot\"]": "loot_tables/blocks/storymode_blocks/redstone_lamps/{name}.json",
  "[\"minecraft:block\",\"permutations\",0,\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]": "{name}",
  "[\"minecraft:block\",\"permutations\",1,\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]": "{name}_on"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"components\",\"minecraft:map_color\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["redstone_lamp_cyan","#14C8C2"],
  ["redstone_lamp_gray","#FFFFFF"],
  ["redstone_lamp_green","#FFFFFF"],
  ["redstone_lamp_light_blue","#82C0FF"],
  ["redstone_lamp_lime","#91FBA9"],
  ["redstone_lamp_magenta","#AF2BD4"],
  ["redstone_lamp_orange","#E5903B"],
  ["redstone_lamp_pink","#DC439A"],
  ["redstone_lamp_purple","#CF00C1"],
  ["redstone_lamp_red","#FF0000"],
  ["redstone_lamp_silver","#C3C3C3"],
  ["redstone_lamp_white","#FFFFFF"],
  ["redstone_lamp_yellow","#FFDA1F"]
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
  for (const p of stale) console.error(`bp-blocks-redstone-lamps: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-redstone-lamps: stale. Run: node tools/gen/bp-blocks-redstone-lamps.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-redstone-lamps: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-redstone-lamps: wrote ${Object.keys(files).length} files`);
}

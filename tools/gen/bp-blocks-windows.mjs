#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-windows. The ONLY author of Decayed_Reality_BP/blocks/decoration_blocks/windows/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-windows.mjs           regenerate
//   node tools/gen/bp-blocks-windows.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 11 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decoration_blocks/windows";
const FORMAT = { indent: "\t", eol: "\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.26.0",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:mcsm_window_1",
      "states": {
        "block:powered": [
          false,
          true
        ]
      },
      "menu_category": {
        "category": "construction",
        "group": "minecraft:itemGroup.name.glass"
      }
    },
    "components": {
      "minecraft:collision_box": true,
      "minecraft:selection_box": true,
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 0.3
      },
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 0
      },
      "minecraft:geometry": {
        "identifier": "geometry.mcsm_window_1",
        "culling": "decayed:culling.mcsm_window_1"
      },
      "minecraft:material_instances": {
        "*": {
          "texture": "mcsm_window1",
          "render_method": "blend_to_opaque"
        }
      },
      "minecraft:map_color": "#edf9ff",
      "minecraft:light_dampening": 15,
      "minecraft:light_emission": 0,
      "kai:on_interact": {}
    },
    "permutations": [
      {
        "condition": "query.block_state('block:powered') == false",
        "components": {
          "minecraft:material_instances": {
            "*": {
              "render_method": "blend_to_opaque",
              "texture": "mcsm_window1",
              "ambient_occlusion": true,
              "face_dimming": true
            }
          }
        }
      },
      {
        "condition": "query.block_state('block:powered') == true",
        "components": {
          "minecraft:light_emission": 15,
          "minecraft:material_instances": {
            "*": {
              "render_method": "opaque",
              "texture": "mcsm_window1_on",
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
  "[\"minecraft:block\",\"components\",\"minecraft:geometry\",\"identifier\"]": "geometry.{name}",
  "[\"minecraft:block\",\"components\",\"minecraft:geometry\",\"culling\"]": "decayed:culling.{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]",
  "[\"minecraft:block\",\"permutations\",0,\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]",
  "[\"minecraft:block\",\"permutations\",1,\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["mcsm_window_1","mcsm_window1","mcsm_window1","mcsm_window1_on"],
  ["mcsm_window_10","mcsm_window10","mcsm_window10","mcsm_window10_on"],
  ["mcsm_window_11","mcsm_window11","mcsm_window11","mcsm_window11_on"],
  ["mcsm_window_2","mcsm_window2","mcsm_window2","mcsm_window2_on"],
  ["mcsm_window_3","mcsm_window3","mcsm_window3","mcsm_window3_on"],
  ["mcsm_window_4","mcsm_window4","mcsm_window4","mcsm_window4_on"],
  ["mcsm_window_5","mcsm_window5","mcsm_window5","mcsm_window5_on"],
  ["mcsm_window_6","mcsm_window6","mcsm_window6","mcsm_window6_on"],
  ["mcsm_window_7","mcsm_window7","mcsm_window7","mcsm_window7_on"],
  ["mcsm_window_8","mcsm_window8","mcsm_window8","mcsm_window8_on"],
  ["mcsm_window_9","mcsm_window9","mcsm_window9","mcsm_window9_on"]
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
  for (const p of stale) console.error(`bp-blocks-windows: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-windows: stale. Run: node tools/gen/bp-blocks-windows.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-windows: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-windows: wrote ${Object.keys(files).length} files`);
}

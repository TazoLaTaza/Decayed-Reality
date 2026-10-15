#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-decayed-blocks. The ONLY author of Decayed_Reality_BP/blocks/decayed_blocks/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-decayed-blocks.mjs           regenerate
//   node tools/gen/bp-blocks-decayed-blocks.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 7 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decayed_blocks";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:storm_flesh_a",
      "traits": {
        "minecraft:placement_position": {
          "enabled_states": [
            "minecraft:block_face"
          ]
        }
      },
      "menu_category": {
        "category": "nature"
      }
    },
    "permutations": [
      {
        "condition": "q.block_state('minecraft:block_face') == 'up'",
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
        "condition": "q.block_state('minecraft:block_face') == 'down'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              0,
              0,
              -180
            ]
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:block_face') == 'north'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              -90,
              0,
              0
            ]
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:block_face') == 'west'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              0,
              90,
              90
            ]
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:block_face') == 'south'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              90,
              0,
              -180
            ]
          }
        }
      },
      {
        "condition": "q.block_state('minecraft:block_face') == 'east'",
        "components": {
          "minecraft:transformation": {
            "rotation": [
              0,
              -90,
              -90
            ]
          }
        }
      }
    ],
    "components": {
      "minecraft:loot": "loot_tables/blocks_unique_loot/flesh_block.json",
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 3
      },
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 1
      },
      "minecraft:flammable": {
        "catch_chance_modifier": 0,
        "destroy_chance_modifier": 0
      },
      "minecraft:geometry": "minecraft:geometry.full_block",
      "minecraft:light_dampening": 15,
      "minecraft:map_color": "#04000E",
      "minecraft:material_instances": {
        "*": {
          "texture": "storm_flesh_a",
          "render_method": "opaque"
        }
      }
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:block\",\"description\",\"identifier\"]": "decayed:{name}",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]": "{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["storm_flesh_a"],
  ["storm_flesh_b"],
  ["storm_flesh_c"],
  ["storm_flesh_d"],
  ["storm_flesh_e"],
  ["storm_flesh_f"],
  ["storm_flesh_g"]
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
  for (const p of stale) console.error(`bp-blocks-decayed-blocks: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-decayed-blocks: stale. Run: node tools/gen/bp-blocks-decayed-blocks.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-decayed-blocks: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-decayed-blocks: wrote ${Object.keys(files).length} files`);
}

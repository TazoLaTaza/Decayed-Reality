#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-posters. The ONLY author of Decayed_Reality_BP/blocks/decoration_blocks/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-posters.mjs           regenerate
//   node tools/gen/bp-blocks-posters.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 9 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decoration_blocks";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:missing_poster_a",
      "traits": {
        "minecraft:placement_direction": {
          "enabled_states": [
            "minecraft:cardinal_direction"
          ]
        }
      },
      "menu_category": {
        "category": "construction"
      }
    },
    "components": {
      "minecraft:loot": "loot_tables/blocks_unique_loot/newspaper.json",
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 0.3
      },
      "minecraft:friction": 0.4,
      "minecraft:map_color": "#242500",
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 1
      },
      "minecraft:flammable": {
        "catch_chance_modifier": 5,
        "destroy_chance_modifier": 20
      },
      "minecraft:light_dampening": 0,
      "minecraft:light_emission": 0,
      "minecraft:collision_box": false,
      "minecraft:selection_box": {
        "origin": [
          -8,
          0,
          6.5
        ],
        "size": [
          16,
          16,
          1
        ]
      },
      "minecraft:material_instances": {
        "*": {
          "texture": "missing_poster_a",
          "render_method": "alpha_test"
        }
      },
      "minecraft:geometry": "geometry.missing_poster_a"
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
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]": "{name}",
  "[\"minecraft:block\",\"components\",\"minecraft:geometry\"]": "geometry.{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["missing_poster_a"],
  ["missing_poster_b"],
  ["missing_poster_c"],
  ["newspaper_a"],
  ["newspaper_b"],
  ["newspaper_c"],
  ["newspaper_d"],
  ["newspaper_e"],
  ["newspaper_f"]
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
  for (const p of stale) console.error(`bp-blocks-posters: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-posters: stale. Run: node tools/gen/bp-blocks-posters.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-posters: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-posters: wrote ${Object.keys(files).length} files`);
}

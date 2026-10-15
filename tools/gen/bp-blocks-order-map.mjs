#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-order-map. The ONLY author of Decayed_Reality_BP/blocks/decoration_blocks/order_map/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-order-map.mjs           regenerate
//   node tools/gen/bp-blocks-order-map.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 30 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decoration_blocks/order_map";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:order_ruined_map_a1"
    },
    "components": {
      "minecraft:destructible_by_mining": {
        "item_specific_speeds": [
          {
            "destroy_speed": 0.5,
            "item": {
              "tags": "q.all_tags('minecraft:is_pickaxe', 'minecraft:wooden_tier')"
            }
          },
          {
            "destroy_speed": 0.75,
            "item": {
              "tags": "q.all_tags('minecraft:is_pickaxe', 'minecraft:stone_tier')"
            }
          },
          {
            "destroy_speed": 0.5,
            "item": {
              "tags": "q.all_tags('minecraft:is_pickaxe', 'minecraft:iron_tier')"
            }
          },
          {
            "destroy_speed": 0.2,
            "item": {
              "tags": "q.all_tags('minecraft:is_pickaxe', 'minecraft:diamond_tier')"
            }
          },
          {
            "destroy_speed": 0.35,
            "item": {
              "tags": "q.all_tags('minecraft:is_pickaxe', 'minecraft:netherite_tier')"
            }
          },
          {
            "destroy_speed": 0.25,
            "item": {
              "tags": "q.all_tags('minecraft:is_pickaxe', 'minecraft:golden_tier')"
            }
          },
          {
            "destroy_speed": 0.5,
            "item": {
              "tags": "q.any_tag('minecraft:is_pickaxe')"
            }
          }
        ],
        "seconds_to_destroy": 3
      },
      "minecraft:destructible_by_explosion": true,
      "minecraft:friction": 0.4,
      "minecraft:map_color": "#414141",
      "minecraft:loot": "loot_tables/empty.json",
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
          "texture": "order_ruined_map_a1",
          "render_method": "opaque"
        }
      },
      "tag:stone": {}
    },
    "permutations": []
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
  ["order_ruined_map_a1"],
  ["order_ruined_map_a2"],
  ["order_ruined_map_a3"],
  ["order_ruined_map_a4"],
  ["order_ruined_map_a5"],
  ["order_ruined_map_a6"],
  ["order_ruined_map_b1"],
  ["order_ruined_map_b2"],
  ["order_ruined_map_b3"],
  ["order_ruined_map_b4"],
  ["order_ruined_map_b5"],
  ["order_ruined_map_b6"],
  ["order_ruined_map_c1"],
  ["order_ruined_map_c2"],
  ["order_ruined_map_c3"],
  ["order_ruined_map_c4"],
  ["order_ruined_map_c5"],
  ["order_ruined_map_c6"],
  ["order_ruined_map_d1"],
  ["order_ruined_map_d2"],
  ["order_ruined_map_d3"],
  ["order_ruined_map_d4"],
  ["order_ruined_map_d5"],
  ["order_ruined_map_d6"],
  ["order_ruined_map_e1"],
  ["order_ruined_map_e2"],
  ["order_ruined_map_e3"],
  ["order_ruined_map_e4"],
  ["order_ruined_map_e5"],
  ["order_ruined_map_e6"]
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
  for (const p of stale) console.error(`bp-blocks-order-map: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-order-map: stale. Run: node tools/gen/bp-blocks-order-map.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-order-map: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-order-map: wrote ${Object.keys(files).length} files`);
}

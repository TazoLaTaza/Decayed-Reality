#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-banners-huge. The ONLY author of Decayed_Reality_BP/blocks/banners/huge/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-banners-huge.mjs           regenerate
//   node tools/gen/bp-banners-huge.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 42 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/banners/huge";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "minecraft:block": {
    "description": {
      "identifier": "decayed_banners:huge_banner_1",
      "states": {
        "variant:huge_banner": [
          "huge",
          "small",
          "mega_a",
          "mega_b",
          "mega_c",
          "mega_d",
          "small_a",
          "small_b",
          "small_c",
          "small_d"
        ]
      },
      "menu_category": {
        "category": "items",
        "group": "itemGroup.name.banner"
      },
      "traits": {
        "minecraft:placement_direction": {
          "enabled_states": [
            "minecraft:cardinal_direction"
          ]
        }
      }
    },
    "components": {
      "minecraft:loot": "loot_tables/blocks/banners/huge/decayed_banners_huge_banner_1.json",
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 0.3
      },
      "minecraft:friction": 0.4,
      "minecraft:map_color": "#000000",
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 1
      },
      "minecraft:flammable": {
        "catch_chance_modifier": 9,
        "destroy_chance_modifier": 30
      },
      "minecraft:light_dampening": 0,
      "minecraft:light_emission": 0,
      "minecraft:collision_box": {
        "origin": [
          -8,
          0,
          4
        ],
        "size": [
          0,
          0,
          0
        ]
      },
      "minecraft:selection_box": {
        "origin": [
          -8,
          0,
          4
        ],
        "size": [
          16,
          16,
          4
        ]
      },
      "minecraft:material_instances": {
        "*": {
          "texture": "decayed_banners_huge_banner_1",
          "render_method": "alpha_test"
        }
      },
      "minecraft:geometry": "geometry.huge_banner",
      "tag:wood": {}
    },
    "permutations": [
      {
        "condition": "query.block_state('variant:huge_banner') == 'huge'",
        "components": {
          "minecraft:geometry": "geometry.huge_banner"
        }
      },
      {
        "condition": "query.block_state('variant:huge_banner') == 'small'",
        "components": {
          "minecraft:geometry": "geometry.banner_huge_small"
        }
      },
      {
        "condition": "query.block_state('variant:huge_banner') == 'mega_a'",
        "components": {
          "minecraft:geometry": "geometry.huge_banner_megaa"
        }
      },
      {
        "condition": "query.block_state('variant:huge_banner') == 'mega_b'",
        "components": {
          "minecraft:geometry": "geometry.huge_banner_megab"
        }
      },
      {
        "condition": "query.block_state('variant:huge_banner') == 'mega_c'",
        "components": {
          "minecraft:geometry": "geometry.huge_banner_megac"
        }
      },
      {
        "condition": "query.block_state('variant:huge_banner') == 'mega_d'",
        "components": {
          "minecraft:geometry": "geometry.huge_banner_megad"
        }
      },
      {
        "condition": "query.block_state('variant:huge_banner') == 'small_a'",
        "components": {
          "minecraft:geometry": "geometry.huge_banner_smalla"
        }
      },
      {
        "condition": "query.block_state('variant:huge_banner') == 'small_b'",
        "components": {
          "minecraft:geometry": "geometry.huge_banner_smallb"
        }
      },
      {
        "condition": "query.block_state('variant:huge_banner') == 'small_c'",
        "components": {
          "minecraft:geometry": "geometry.huge_banner_smallc"
        }
      },
      {
        "condition": "query.block_state('variant:huge_banner') == 'small_d'",
        "components": {
          "minecraft:geometry": "geometry.huge_banner_smalld"
        }
      },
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
  "[\"minecraft:block\",\"components\",\"minecraft:loot\"]": "loot_tables/blocks/banners/huge/{name}.json",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]": "{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"description\",\"identifier\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["decayed_banners_huge_banner_1","decayed_banners:huge_banner_1"],
  ["decayed_banners_huge_banner_10","decayed_banners:huge_banner_10"],
  ["decayed_banners_huge_banner_11","decayed_banners:huge_banner_11"],
  ["decayed_banners_huge_banner_12","decayed_banners:huge_banner_12"],
  ["decayed_banners_huge_banner_13","decayed_banners:huge_banner_13"],
  ["decayed_banners_huge_banner_14","decayed_banners:huge_banner_14"],
  ["decayed_banners_huge_banner_15","decayed_banners:huge_banner_15"],
  ["decayed_banners_huge_banner_16","decayed_banners:huge_banner_16"],
  ["decayed_banners_huge_banner_17","decayed_banners:huge_banner_17"],
  ["decayed_banners_huge_banner_18","decayed_banners:huge_banner_18"],
  ["decayed_banners_huge_banner_19","decayed_banners:huge_banner_19"],
  ["decayed_banners_huge_banner_2","decayed_banners:huge_banner_2"],
  ["decayed_banners_huge_banner_20","decayed_banners:huge_banner_20"],
  ["decayed_banners_huge_banner_21","decayed_banners:huge_banner_21"],
  ["decayed_banners_huge_banner_22","decayed_banners:huge_banner_22"],
  ["decayed_banners_huge_banner_23","decayed_banners:huge_banner_23"],
  ["decayed_banners_huge_banner_24","decayed_banners:huge_banner_24"],
  ["decayed_banners_huge_banner_25","decayed_banners:huge_banner_25"],
  ["decayed_banners_huge_banner_26","decayed_banners:huge_banner_26"],
  ["decayed_banners_huge_banner_27","decayed_banners:huge_banner_27"],
  ["decayed_banners_huge_banner_28","decayed_banners:huge_banner_28"],
  ["decayed_banners_huge_banner_29","decayed_banners:huge_banner_29"],
  ["decayed_banners_huge_banner_3","decayed_banners:huge_banner_3"],
  ["decayed_banners_huge_banner_30","decayed_banners:huge_banner_30"],
  ["decayed_banners_huge_banner_31","decayed_banners:huge_banner_31"],
  ["decayed_banners_huge_banner_33","decayed_banners:huge_banner_33"],
  ["decayed_banners_huge_banner_34","decayed_banners:huge_banner_34"],
  ["decayed_banners_huge_banner_35","decayed_banners:huge_banner_35"],
  ["decayed_banners_huge_banner_36","decayed_banners:huge_banner_36"],
  ["decayed_banners_huge_banner_37","decayed_banners:huge_banner_37"],
  ["decayed_banners_huge_banner_38","decayed_banners:huge_banner_38"],
  ["decayed_banners_huge_banner_39","decayed_banners:huge_banner_39"],
  ["decayed_banners_huge_banner_4","decayed_banners:huge_banner_4"],
  ["decayed_banners_huge_banner_40","decayed_banners:huge_banner_40"],
  ["decayed_banners_huge_banner_41","decayed_banners:huge_banner_41"],
  ["decayed_banners_huge_banner_42","decayed_banners:huge_banner_42"],
  ["decayed_banners_huge_banner_43","decayed_banners:huge_banner_43"],
  ["decayed_banners_huge_banner_5","decayed_banners:huge_banner_5"],
  ["decayed_banners_huge_banner_6","decayed_banners:huge_banner_6"],
  ["decayed_banners_huge_banner_7","decayed_banners:huge_banner_7"],
  ["decayed_banners_huge_banner_8","decayed_banners:huge_banner_8"],
  ["decayed_banners_huge_banner_9","decayed_banners:huge_banner_9"]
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
  for (const p of stale) console.error(`bp-banners-huge: out of date: ${p}`);
  if (stale.length) { console.error("bp-banners-huge: stale. Run: node tools/gen/bp-banners-huge.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-banners-huge: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-banners-huge: wrote ${Object.keys(files).length} files`);
}

#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-banners-wide. The ONLY author of Decayed_Reality_BP/blocks/banners/wide/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-banners-wide.mjs           regenerate
//   node tools/gen/bp-banners-wide.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 29 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/banners/wide";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "minecraft:block": {
    "description": {
      "identifier": "decayed_banners:wide_banner_1",
      "states": {
        "variant:wide_banner": [
          "support",
          "no_support",
          "taller",
          "smaller",
          "mega_a",
          "mega_b"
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
      "minecraft:loot": "loot_tables/blocks/banners/wide/decayed_banners_wide_banner_1.json",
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
          "texture": "decayed_banners_wide_banner_1",
          "render_method": "opaque"
        }
      },
      "tag:wood": {}
    },
    "permutations": [
      {
        "condition": "query.block_state('variant:wide_banner') == 'support'",
        "components": {
          "minecraft:geometry": "geometry.wide_banner"
        }
      },
      {
        "condition": "query.block_state('variant:wide_banner') == 'no_support'",
        "components": {
          "minecraft:geometry": "geometry.wide_banner_nosupport"
        }
      },
      {
        "condition": "query.block_state('variant:wide_banner') == 'taller'",
        "components": {
          "minecraft:geometry": "geometry.wide_banner_taller"
        }
      },
      {
        "condition": "query.block_state('variant:wide_banner') == 'smaller'",
        "components": {
          "minecraft:geometry": "geometry.wide_banner_small"
        }
      },
      {
        "condition": "query.block_state('variant:wide_banner') == 'mega_a'",
        "components": {
          "minecraft:geometry": "geometry.megaa_wide_banner_nosupport"
        }
      },
      {
        "condition": "query.block_state('variant:wide_banner') == 'mega_b'",
        "components": {
          "minecraft:geometry": "geometry.megab_wide_banner_nosupport"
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
  "[\"minecraft:block\",\"components\",\"minecraft:loot\"]": "loot_tables/blocks/banners/wide/{name}.json",
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]": "{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"description\",\"identifier\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["decayed_banners_wide_banner_1","decayed_banners:wide_banner_1"],
  ["decayed_banners_wide_banner_10","decayed_banners:wide_banner_10"],
  ["decayed_banners_wide_banner_11","decayed_banners:wide_banner_11"],
  ["decayed_banners_wide_banner_12","decayed_banners:wide_banner_12"],
  ["decayed_banners_wide_banner_13","decayed_banners:wide_banner_13"],
  ["decayed_banners_wide_banner_14","decayed_banners:wide_banner_14"],
  ["decayed_banners_wide_banner_15","decayed_banners:wide_banner_15"],
  ["decayed_banners_wide_banner_16","decayed_banners:wide_banner_16"],
  ["decayed_banners_wide_banner_17","decayed_banners:wide_banner_17"],
  ["decayed_banners_wide_banner_18","decayed_banners:wide_banner_18"],
  ["decayed_banners_wide_banner_19","decayed_banners:wide_banner_19"],
  ["decayed_banners_wide_banner_2","decayed_banners:wide_banner_2"],
  ["decayed_banners_wide_banner_20","decayed_banners:wide_banner_20"],
  ["decayed_banners_wide_banner_21","decayed_banners:wide_banner_21"],
  ["decayed_banners_wide_banner_22","decayed_banners:wide_banner_22"],
  ["decayed_banners_wide_banner_23","decayed_banners:wide_banner_23"],
  ["decayed_banners_wide_banner_24","decayed_banners:wide_banner_24"],
  ["decayed_banners_wide_banner_25","decayed_banners:wide_banner_25"],
  ["decayed_banners_wide_banner_26","decayed_banners:wide_banner_26"],
  ["decayed_banners_wide_banner_27","decayed_banners:wide_banner_27"],
  ["decayed_banners_wide_banner_28","decayed_banners:wide_banner_28"],
  ["decayed_banners_wide_banner_29","decayed_banners:wide_banner_29"],
  ["decayed_banners_wide_banner_3","decayed_banners:wide_banner_3"],
  ["decayed_banners_wide_banner_4","decayed_banners:wide_banner_4"],
  ["decayed_banners_wide_banner_5","decayed_banners:wide_banner_5"],
  ["decayed_banners_wide_banner_6","decayed_banners:wide_banner_6"],
  ["decayed_banners_wide_banner_7","decayed_banners:wide_banner_7"],
  ["decayed_banners_wide_banner_8","decayed_banners:wide_banner_8"],
  ["decayed_banners_wide_banner_9","decayed_banners:wide_banner_9"]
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
  for (const p of stale) console.error(`bp-banners-wide: out of date: ${p}`);
  if (stale.length) { console.error("bp-banners-wide: stale. Run: node tools/gen/bp-banners-wide.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-banners-wide: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-banners-wide: wrote ${Object.keys(files).length} files`);
}

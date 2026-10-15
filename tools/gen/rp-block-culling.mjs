#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-block-culling. The ONLY author of Decayed_Reality_RP/block_culling/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-block-culling.mjs           regenerate
//   node tools/gen/rp-block-culling.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 14 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/block_culling";
const FORMAT = { indent: 4, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.80",
  "minecraft:block_culling_rules": {
    "description": {
      "identifier": "decayed:culling.mcsm_window_1"
    },
    "rules": [
      {
        "condition": "same_block",
        "direction": "down",
        "geometry_part": {
          "bone": "glass",
          "cube": 0,
          "face": "down"
        }
      },
      {
        "condition": "same_block",
        "direction": "up",
        "geometry_part": {
          "bone": "glass",
          "cube": 0,
          "face": "up"
        }
      },
      {
        "condition": "same_block",
        "direction": "north",
        "geometry_part": {
          "bone": "glass",
          "cube": 0,
          "face": "north"
        }
      },
      {
        "condition": "same_block",
        "direction": "south",
        "geometry_part": {
          "bone": "glass",
          "cube": 0,
          "face": "south"
        }
      },
      {
        "condition": "same_block",
        "direction": "west",
        "geometry_part": {
          "bone": "glass",
          "cube": 0,
          "face": "west"
        }
      },
      {
        "condition": "same_block",
        "direction": "east",
        "geometry_part": {
          "bone": "glass",
          "cube": 0,
          "face": "east"
        }
      }
    ]
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:block_culling_rules\",\"description\",\"identifier\"]": "decayed:culling.{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block_culling_rules\",\"rules\",0,\"geometry_part\",\"bone\"]",
  "[\"minecraft:block_culling_rules\",\"rules\",1,\"geometry_part\",\"bone\"]",
  "[\"minecraft:block_culling_rules\",\"rules\",2,\"geometry_part\",\"bone\"]",
  "[\"minecraft:block_culling_rules\",\"rules\",3,\"geometry_part\",\"bone\"]",
  "[\"minecraft:block_culling_rules\",\"rules\",4,\"geometry_part\",\"bone\"]",
  "[\"minecraft:block_culling_rules\",\"rules\",5,\"geometry_part\",\"bone\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["mcsm_window_1","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_10","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_11","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_2","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_3","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_4","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_5","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_6","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_7","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_8","glass","glass","glass","glass","glass","glass"],
  ["mcsm_window_9","glass","glass","glass","glass","glass","glass"],
  ["pulse_block","block","block","block","block","block","block"],
  ["storymode_bookshelf","block","block","block","block","block","block"],
  ["withered_window","glass","glass","glass","glass","glass","glass"]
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
  for (const p of stale) console.error(`rp-block-culling: out of date: ${p}`);
  if (stale.length) { console.error("rp-block-culling: stale. Run: node tools/gen/rp-block-culling.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-block-culling: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-block-culling: wrote ${Object.keys(files).length} files`);
}

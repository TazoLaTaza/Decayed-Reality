#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-attachables-buckets. The ONLY author of Decayed_Reality_RP/attachables/buckets/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-attachables-buckets.mjs           regenerate
//   node tools/gen/rp-attachables-buckets.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 3 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/attachables/buckets";
const FORMAT = { indent: 2, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.10.0",
  "minecraft:attachable": {
    "description": {
      "identifier": "decayed:concentrated_decay_bucket",
      "materials": {
        "default": "enderman",
        "enchanted": "entity_alphatest_glint"
      },
      "textures": {
        "enchanted": "textures/misc/enchanted_item_glint_2",
        "default": "textures/dynamic/concentrated_decay_bucket"
      },
      "geometry": {
        "default": "geometry.item_3d_decayed"
      },
      "animations": {
        "3rd": "animation.normal_attachable_3rd",
        "1st": "animation.normal_attachable_1st"
      },
      "scripts": {
        "initialize": [
          "variable.is_holding_right = 0.0;",
          "variable.is_holding_left = 0.0;"
        ],
        "animate": [
          {
            "3rd": "!c.is_first_person"
          },
          {
            "1st": "c.is_first_person"
          }
        ]
      },
      "render_controllers": [
        "controller.render.item"
      ]
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:attachable\",\"description\",\"identifier\"]",
  "[\"minecraft:attachable\",\"description\",\"textures\",\"default\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["concentrated_decay","decayed:concentrated_decay_bucket","textures/dynamic/concentrated_decay_bucket"],
  ["stormed_acid","decayed:stormed_stomach_acid_bucket","textures/dynamic/stormed_stomach_acid_bucket"],
  ["stormed_blood","decayed:stormed_blood_bucket","textures/dynamic/stormed_blood_bucket"]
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
  for (const p of stale) console.error(`rp-attachables-buckets: out of date: ${p}`);
  if (stale.length) { console.error("rp-attachables-buckets: stale. Run: node tools/gen/rp-attachables-buckets.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-attachables-buckets: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-attachables-buckets: wrote ${Object.keys(files).length} files`);
}

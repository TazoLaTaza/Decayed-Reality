#!/usr/bin/env node
// GENERATED-FILE AUTHOR: recipes-general-16. The ONLY author of Decayed_Reality_BP/recipes/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/recipes-general-16.mjs           regenerate
//   node tools/gen/recipes-general-16.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 16 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/recipes";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.12",
  "minecraft:recipe_shaped": {
    "description": {
      "identifier": "decayed:redstone_lamp_black"
    },
    "tags": [
      "crafting_table"
    ],
    "pattern": [
      "BA"
    ],
    "key": {
      "A": {
        "item": "minecraft:dye",
        "data": 16
      },
      "B": {
        "item": "minecraft:redstone_lamp",
        "data": 0
      }
    },
    "result": {
      "item": "decayed:redstone_lamp_black",
      "count": 1
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:recipe_shaped\",\"description\",\"identifier\"]": "decayed:{name}",
  "[\"minecraft:recipe_shaped\",\"result\",\"item\"]": "decayed:{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:recipe_shaped\",\"key\",\"A\",\"data\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["redstone_lamp_black",16],
  ["redstone_lamp_blue",18],
  ["redstone_lamp_brown",17],
  ["redstone_lamp_cyan",6],
  ["redstone_lamp_gray",8],
  ["redstone_lamp_green",2],
  ["redstone_lamp_light_blue",12],
  ["redstone_lamp_lime",10],
  ["redstone_lamp_magenta",13],
  ["redstone_lamp_orange",14],
  ["redstone_lamp_pink",9],
  ["redstone_lamp_purple",5],
  ["redstone_lamp_red",1],
  ["redstone_lamp_silver",7],
  ["redstone_lamp_white",19],
  ["redstone_lamp_yellow",11]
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
  for (const p of stale) console.error(`recipes-general-16: out of date: ${p}`);
  if (stale.length) { console.error("recipes-general-16: stale. Run: node tools/gen/recipes-general-16.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`recipes-general-16: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`recipes-general-16: wrote ${Object.keys(files).length} files`);
}

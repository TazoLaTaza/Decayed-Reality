#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-items-decayed-content. The ONLY author of Decayed_Reality_BP/items/decayed_content/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-items-decayed-content.mjs           regenerate
//   node tools/gen/bp-items-decayed-content.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 6 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/items/decayed_content";
const FORMAT = { indent: 2, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.50",
  "minecraft:item": {
    "description": {
      "identifier": "decayed:withered_bone_pile",
      "menu_category": {
        "category": "nature"
      }
    },
    "components": {
      "minecraft:block_placer": {
        "block": "decayed:withered_bone_pile",
        "replace_block_item": true
      },
      "minecraft:hover_text_color": "yellow",
      "minecraft:display_name": {
        "value": "tile.decayed:withered_bone_pile.name"
      },
      "minecraft:max_stack_size": 64,
      "minecraft:stacked_by_data": true
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:item\",\"description\",\"identifier\"]": "decayed:{name}",
  "[\"minecraft:item\",\"components\",\"minecraft:block_placer\",\"block\"]": "decayed:{name}",
  "[\"minecraft:item\",\"components\",\"minecraft:display_name\",\"value\"]": "tile.decayed:{name}.name"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["withered_bone_pile"],
  ["withered_skeleton_wall"],
  ["withered_skull_ceiling"],
  ["withered_zombie_lying"],
  ["withered_zombie_sitting"],
  ["withered_zombie_wall"]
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
  for (const p of stale) console.error(`bp-items-decayed-content: out of date: ${p}`);
  if (stale.length) { console.error("bp-items-decayed-content: stale. Run: node tools/gen/bp-items-decayed-content.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-items-decayed-content: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-items-decayed-content: wrote ${Object.keys(files).length} files`);
}

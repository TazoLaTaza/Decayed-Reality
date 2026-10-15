#!/usr/bin/env node
// GENERATED-FILE AUTHOR: recipes-reinforced-anvil. The ONLY author of Decayed_Reality_BP/recipes/reinforced_anvil/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/recipes-reinforced-anvil.mjs           regenerate
//   node tools/gen/recipes-reinforced-anvil.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 5 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/recipes/reinforced_anvil";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.12",
  "minecraft:recipe_shapeless": {
    "description": {
      "identifier": "decayed:ultimate_axe"
    },
    "tags": [
      "storymode_anvil"
    ],
    "ingredients": [
      {
        "item": "minecraft:diamond_axe"
      },
      {
        "item": "decayed:enchanted_command_book"
      }
    ],
    "result": {
      "item": "decayed:ultimate_axe",
      "count": 1
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:recipe_shapeless\",\"description\",\"identifier\"]",
  "[\"minecraft:recipe_shapeless\",\"ingredients\",0,\"item\"]",
  "[\"minecraft:recipe_shapeless\",\"result\",\"item\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["ultimate_axe.recipe","decayed:ultimate_axe","minecraft:diamond_axe","decayed:ultimate_axe"],
  ["ultimate_hoe.recipe","decayed:ultimate_hoe","minecraft:diamond_hoe","decayed:ultimate_hoe"],
  ["ultimate_pickaxe.recipe","decayed:ultimate_pickaxe","minecraft:diamond_pickaxe","decayed:ultimate_pickaxe"],
  ["ultimate_shovel.recipe","decayed:ultimate_shovel","minecraft:diamond_shovel","decayed:ultimate_shovel"],
  ["ultimate_sword.recipe","decayed:ultimate_sword","minecraft:diamond_sword","decayed:ultimate_sword"]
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
  for (const p of stale) console.error(`recipes-reinforced-anvil: out of date: ${p}`);
  if (stale.length) { console.error("recipes-reinforced-anvil: stale. Run: node tools/gen/recipes-reinforced-anvil.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`recipes-reinforced-anvil: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`recipes-reinforced-anvil: wrote ${Object.keys(files).length} files`);
}

#!/usr/bin/env node
// GENERATED-FILE AUTHOR: recipes-general-ab. The ONLY author of Decayed_Reality_BP/recipes/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/recipes-general-ab.mjs           regenerate
//   node tools/gen/recipes-general-ab.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 8 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/recipes";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.12",
  "minecraft:recipe_shaped": {
    "description": {
      "identifier": "ivor_command_potion_f2b799ed"
    },
    "tags": [
      "crafting_table"
    ],
    "pattern": [
      "B"
    ],
    "key": {
      "B": {
        "item": "decayed:elixir",
        "data": 0
      }
    },
    "result": {
      "item": "decayed:ivor_command_potion",
      "count": 1
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:recipe_shaped\",\"description\",\"identifier\"]",
  "[\"minecraft:recipe_shaped\",\"key\",\"B\",\"item\"]",
  "[\"minecraft:recipe_shaped\",\"key\",\"B\",\"data\"]",
  "[\"minecraft:recipe_shaped\",\"result\",\"item\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["decayed_ivor_command_potion","ivor_command_potion_f2b799ed","decayed:elixir",0,"decayed:ivor_command_potion"],
  ["decayed_ivor_empty_potion","ivor_empty_potion_f0bfeb51","minecraft:potion",0,"decayed:ivor_empty_potion"],
  ["decayed_ivor_instan_health_potion","ivor_instan_health_potion_8b1eab49","minecraft:potion",21,"decayed:ivor_instan_health_potion"],
  ["decayed_ivor_invisibility_potion","ivor_invisibility_potion_64d139b7","minecraft:potion",7,"decayed:ivor_invisibility_potion"],
  ["decayed_ivor_poison_potion","ivor_poison_potion_89fe6440","minecraft:potion",25,"decayed:ivor_poison_potion"],
  ["decayed_ivor_regeneration_potion","ivor_regeneration_potion_3fedb9aa","minecraft:potion",28,"decayed:ivor_regeneration_potion"],
  ["decayed_ivor_slowfall_potion","ivor_slowfall_potion_e81372db","minecraft:potion",40,"decayed:ivor_slowfall_potion"],
  ["decayed_ivor_speed_potion","ivor_speed_potion_a2ac3d59","minecraft:potion",14,"decayed:ivor_speed_potion"]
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
  for (const p of stale) console.error(`recipes-general-ab: out of date: ${p}`);
  if (stale.length) { console.error("recipes-general-ab: stale. Run: node tools/gen/recipes-general-ab.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`recipes-general-ab: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`recipes-general-ab: wrote ${Object.keys(files).length} files`);
}

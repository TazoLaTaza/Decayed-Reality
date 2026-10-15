#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-items-records. The ONLY author of Decayed_Reality_BP/items/records/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-items-records.mjs           regenerate
//   node tools/gen/bp-items-records.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 8 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/items/records";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.10",
  "minecraft:item": {
    "description": {
      "identifier": "decayed:record_104_credits",
      "menu_category": {
        "category": "items",
        "group": "itemGroup.name.record"
      }
    },
    "components": {
      "minecraft:icon": "minecraftstorymode_record_104_credits",
      "minecraft:max_stack_size": 1,
      "minecraft:display_name": {
        "value": "§bMusic Disc\n§iAntimo & Welles - 104 Credits"
      }
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:item\",\"description\",\"identifier\"]": "decayed:{name}",
  "[\"minecraft:item\",\"components\",\"minecraft:icon\"]": "minecraftstorymode_{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:item\",\"components\",\"minecraft:display_name\",\"value\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["record_104_credits","§bMusic Disc\n§iAntimo & Welles - 104 Credits"],
  ["record_chicken_farm","§bMusic Disc\n§iAntimo & Welles - Automatic chicken farm"],
  ["record_command_block","§bMusic Disc\n§iAntimo & Welles - Command Block"],
  ["record_endercon_dj","§bMusic Disc\n§iAntimo & Welles - Endercon DJ"],
  ["record_ocelot_mob","§bMusic Disc\n§iAntimo & Welles - Ocelot mob"],
  ["record_order_of_the_stone","§bMusic Disc\n§iAntimo & Welles - Order of the Stone"],
  ["record_spider","§bMusic Disc\n§iAntimo & Welles - Spider"],
  ["record_witherstorm","§bMusic Disc\n§iAntimo & Welles - Witherstorm"]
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
  for (const p of stale) console.error(`bp-items-records: out of date: ${p}`);
  if (stale.length) { console.error("bp-items-records: stale. Run: node tools/gen/bp-items-records.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-items-records: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-items-records: wrote ${Object.keys(files).length} files`);
}

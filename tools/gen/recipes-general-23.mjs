#!/usr/bin/env node
// GENERATED-FILE AUTHOR: recipes-general-23. The ONLY author of Decayed_Reality_BP/recipes/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/recipes-general-23.mjs           regenerate
//   node tools/gen/recipes-general-23.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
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
      "identifier": "decayed:dark_chiseled_quartz"
    },
    "tags": [
      "crafting_table"
    ],
    "pattern": [
      "AAA",
      "ABA",
      "AAA"
    ],
    "key": {
      "A": {
        "item": "black_dye",
        "data": 0
      },
      "B": {
        "item": "chiseled_quartz_block",
        "data": 0
      }
    },
    "result": {
      "item": "decayed:dark_chiseled_quartz",
      "count": 1
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:recipe_shaped\",\"description\",\"identifier\"]",
  "[\"minecraft:recipe_shaped\",\"pattern\",0]",
  "[\"minecraft:recipe_shaped\",\"pattern\",2]",
  "[\"minecraft:recipe_shaped\",\"key\",\"A\",\"item\"]",
  "[\"minecraft:recipe_shaped\",\"key\",\"B\",\"item\"]",
  "[\"minecraft:recipe_shaped\",\"result\",\"item\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["dark_chiseled_quartz","decayed:dark_chiseled_quartz","AAA","AAA","black_dye","chiseled_quartz_block","decayed:dark_chiseled_quartz"],
  ["dark_quarts_pillar.recipe","decayed:dark_quartz_pillar","AAA","AAA","black_dye","quartz_pillar","decayed:dark_quartz_line"],
  ["dark_quartz.recipe","decayed:dark_quartz","AAA","AAA","black_dye","quartz_block","decayed:dark_quartz"],
  ["decayed_storymode_chest","storymode_chest_c59761d0"," A "," A ","minecraft:oak_planks","minecraft:chest","decayed:storymode_chest"],
  ["decayed_storymode_crafting_table","storymode_crafting_table_e5ba7c6e"," A "," A ","minecraft:oak_planks","minecraft:crafting_table","decayed:storymode_crafting_table"],
  ["decayed_storymode_enchanting_table","storymode_enchanting_table_459c93b3"," A "," A ","minecraft:book","minecraft:enchanting_table","decayed:storymode_enchanting_table"],
  ["decayed_storymode_furnace","storymode_furnace_c630f830"," A "," A ","minecraft:infested_cobblestone","minecraft:furnace","decayed:storymode_furnace"],
  ["formidibomb","decayed:formidibomb","AAA","AAA","minecraft:gunpowder","decayed:super_tnt","decayed:formidibomb"]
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
  for (const p of stale) console.error(`recipes-general-23: out of date: ${p}`);
  if (stale.length) { console.error("recipes-general-23: stale. Run: node tools/gen/recipes-general-23.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`recipes-general-23: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`recipes-general-23: wrote ${Object.keys(files).length} files`);
}

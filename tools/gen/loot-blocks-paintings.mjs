#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-blocks-paintings. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/storymode_blocks/paintings/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-blocks-paintings.mjs           regenerate
//   node tools/gen/loot-blocks-paintings.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 11 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/storymode_blocks/paintings";
const FORMAT = { indent: 4, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "pools": [
    {
      "rolls": 1,
      "entries": [
        {
          "type": "item",
          "name": "decayed:house_painting_a"
        }
      ]
    }
  ]
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"pools\",0,\"entries\",0,\"name\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["storymode_house_painting_a","decayed:house_painting_a"],
  ["storymode_house_painting_b","decayed:house_painting_b"],
  ["storymode_house_painting_c","decayed:house_painting_c"],
  ["storymode_house_painting_command","decayed:house_painting_command"],
  ["storymode_house_painting_d","decayed:house_painting_d"],
  ["storymode_house_painting_e","decayed:house_painting_e"],
  ["storymode_house_painting_g","decayed:house_painting_g"],
  ["storymode_house_painting_h","decayed:house_painting_h"],
  ["storymode_house_painting_i","decayed:house_painting_i"],
  ["storymode_house_painting_j","decayed:house_painting_j"],
  ["storymode_house_painting_storm","decayed:house_painting_storm"]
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
  for (const p of stale) console.error(`loot-blocks-paintings: out of date: ${p}`);
  if (stale.length) { console.error("loot-blocks-paintings: stale. Run: node tools/gen/loot-blocks-paintings.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-blocks-paintings: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-blocks-paintings: wrote ${Object.keys(files).length} files`);
}

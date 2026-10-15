#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-blocks-redstone-lamps. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/storymode_blocks/redstone_lamps/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-blocks-redstone-lamps.mjs           regenerate
//   node tools/gen/loot-blocks-redstone-lamps.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 17 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/storymode_blocks/redstone_lamps";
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
          "name": "decayed:redstone_lamp_black"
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
  ["redstone_lamp_black","decayed:redstone_lamp_black"],
  ["redstone_lamp_blue","decayed:redstone_lamp_blue"],
  ["redstone_lamp_brown","decayed:redstone_lamp_brown"],
  ["redstone_lamp_cyan","decayed:redstone_lamp_cyan"],
  ["redstone_lamp_gray","decayed:redstone_lamp_gray"],
  ["redstone_lamp_green","decayed:redstone_lamp_green"],
  ["redstone_lamp_light_blue","decayed:redstone_lamp_light_blue"],
  ["redstone_lamp_lime","decayed:redstone_lamp_lime"],
  ["redstone_lamp_magenta","decayed:redstone_lamp_magenta"],
  ["redstone_lamp_orange","decayed:redstone_lamp_orange"],
  ["redstone_lamp_pink","decayed:redstone_lamp_pink"],
  ["redstone_lamp_purple","decayed:redstone_lamp_purple"],
  ["redstone_lamp_red","decayed:redstone_lamp_red"],
  ["redstone_lamp_silver","decayed:redstone_lamp_silver"],
  ["redstone_lamp_white","decayed:redstone_lamp_white"],
  ["redstone_lamp_yellow","decayed:redstone_lamp_yellow"],
  ["storymode_redstonia_lamp","decayed:redstonia_lamp"]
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
  for (const p of stale) console.error(`loot-blocks-redstone-lamps: out of date: ${p}`);
  if (stale.length) { console.error("loot-blocks-redstone-lamps: stale. Run: node tools/gen/loot-blocks-redstone-lamps.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-blocks-redstone-lamps: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-blocks-redstone-lamps: wrote ${Object.keys(files).length} files`);
}

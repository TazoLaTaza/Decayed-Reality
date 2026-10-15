#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-blocks-ivor-potions. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/storymode_blocks/ivor_potions/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-blocks-ivor-potions.mjs           regenerate
//   node tools/gen/loot-blocks-ivor-potions.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 8 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/storymode_blocks/ivor_potions";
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
          "name": "decayed:ivor_command_potion"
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
  ["decayed_ivor_command_potion","decayed:ivor_command_potion"],
  ["decayed_ivor_empty_potion","decayed:ivor_empty_potion"],
  ["decayed_ivor_instan_health_potion","decayed:ivor_instan_health_potion"],
  ["decayed_ivor_invisibility_potion","decayed:ivor_invisibility_potion"],
  ["decayed_ivor_poison_potion","decayed:ivor_poison_potion"],
  ["decayed_ivor_regeneration_potion","decayed:ivor_regeneration_potion"],
  ["decayed_ivor_slowfall_potion","decayed:ivor_slowfall_potion"],
  ["decayed_ivor_speed_potion","decayed:ivor_speed_potion"]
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
  for (const p of stale) console.error(`loot-blocks-ivor-potions: out of date: ${p}`);
  if (stale.length) { console.error("loot-blocks-ivor-potions: stale. Run: node tools/gen/loot-blocks-ivor-potions.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-blocks-ivor-potions: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-blocks-ivor-potions: wrote ${Object.keys(files).length} files`);
}

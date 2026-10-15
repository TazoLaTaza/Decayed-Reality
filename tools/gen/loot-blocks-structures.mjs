#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-blocks-structures. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/structures/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-blocks-structures.mjs           regenerate
//   node tools/gen/loot-blocks-structures.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 31 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/structures";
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
          "name": "decayed:classic_stone"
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
  ["decayed_classic_stone","decayed:classic_stone"],
  ["minecraftstorymode_order_ruined_map_a1","decayed:order_ruined_map_a1"],
  ["minecraftstorymode_order_ruined_map_a2","decayed:order_ruined_map_a2"],
  ["minecraftstorymode_order_ruined_map_a3","decayed:order_ruined_map_a3"],
  ["minecraftstorymode_order_ruined_map_a4","decayed:order_ruined_map_a4"],
  ["minecraftstorymode_order_ruined_map_a5","decayed:order_ruined_map_a5"],
  ["minecraftstorymode_order_ruined_map_a6","decayed:order_ruined_map_a6"],
  ["minecraftstorymode_order_ruined_map_b1","decayed:order_ruined_map_b1"],
  ["minecraftstorymode_order_ruined_map_b2","decayed:order_ruined_map_b2"],
  ["minecraftstorymode_order_ruined_map_b3","decayed:order_ruined_map_b3"],
  ["minecraftstorymode_order_ruined_map_b4","decayed:order_ruined_map_b4"],
  ["minecraftstorymode_order_ruined_map_b5","decayed:order_ruined_map_b5"],
  ["minecraftstorymode_order_ruined_map_b6","decayed:order_ruined_map_b6"],
  ["minecraftstorymode_order_ruined_map_c1","decayed:order_ruined_map_c1"],
  ["minecraftstorymode_order_ruined_map_c2","decayed:order_ruined_map_c2"],
  ["minecraftstorymode_order_ruined_map_c3","decayed:order_ruined_map_c3"],
  ["minecraftstorymode_order_ruined_map_c4","decayed:order_ruined_map_c4"],
  ["minecraftstorymode_order_ruined_map_c5","decayed:order_ruined_map_c5"],
  ["minecraftstorymode_order_ruined_map_c6","decayed:order_ruined_map_c6"],
  ["minecraftstorymode_order_ruined_map_d1","decayed:order_ruined_map_d1"],
  ["minecraftstorymode_order_ruined_map_d2","decayed:order_ruined_map_d2"],
  ["minecraftstorymode_order_ruined_map_d3","decayed:order_ruined_map_d3"],
  ["minecraftstorymode_order_ruined_map_d4","decayed:order_ruined_map_d4"],
  ["minecraftstorymode_order_ruined_map_d5","decayed:order_ruined_map_d5"],
  ["minecraftstorymode_order_ruined_map_d6","decayed:order_ruined_map_d6"],
  ["minecraftstorymode_order_ruined_map_e1","decayed:order_ruined_map_e1"],
  ["minecraftstorymode_order_ruined_map_e2","decayed:order_ruined_map_e2"],
  ["minecraftstorymode_order_ruined_map_e3","decayed:order_ruined_map_e3"],
  ["minecraftstorymode_order_ruined_map_e4","decayed:order_ruined_map_e4"],
  ["minecraftstorymode_order_ruined_map_e5","decayed:order_ruined_map_e5"],
  ["minecraftstorymode_order_ruined_map_e6","decayed:order_ruined_map_e6"]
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
  for (const p of stale) console.error(`loot-blocks-structures: out of date: ${p}`);
  if (stale.length) { console.error("loot-blocks-structures: stale. Run: node tools/gen/loot-blocks-structures.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-blocks-structures: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-blocks-structures: wrote ${Object.keys(files).length} files`);
}

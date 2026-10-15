#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-blocks-decayed-content-a. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/decayed_content/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-blocks-decayed-content-a.mjs           regenerate
//   node tools/gen/loot-blocks-decayed-content-a.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 5 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/decayed_content";
const FORMAT = { indent: "\t", eol: "\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "pools": [
    {
      "conditions": [
        {
          "condition": "match_tool",
          "minecraft:match_tool_filter_all": [
            "minecraft:is_pickaxe"
          ]
        }
      ],
      "rolls": 1,
      "entries": [
        {
          "type": "item",
          "name": "decayed:withered_cobblestone_slab",
          "functions": [
            {
              "function": "set_count",
              "count": {
                "min": 2,
                "max": 2
              }
            }
          ]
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
  ["withered_cobblestone_double_slab","decayed:withered_cobblestone_slab"],
  ["withered_cut_sandstone_double_slab","decayed:withered_cut_sandstone_slab"],
  ["withered_sandstone_double_slab","decayed:withered_sandstone_slab"],
  ["withered_smooth_sandstone_double_slab","decayed:withered_smooth_sandstone_slab"],
  ["withered_stone_double_slab","decayed:withered_stone_slab"]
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
  for (const p of stale) console.error(`loot-blocks-decayed-content-a: out of date: ${p}`);
  if (stale.length) { console.error("loot-blocks-decayed-content-a: stale. Run: node tools/gen/loot-blocks-decayed-content-a.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-blocks-decayed-content-a: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-blocks-decayed-content-a: wrote ${Object.keys(files).length} files`);
}

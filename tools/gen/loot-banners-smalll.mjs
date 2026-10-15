#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-banners-smalll. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/banners/smalll/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-banners-smalll.mjs           regenerate
//   node tools/gen/loot-banners-smalll.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 57 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/banners/smalll";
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
          "name": "decayed_banners:smalll_banner_1"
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
  ["decayed_banners_smalll_banner_1","decayed_banners:smalll_banner_1"],
  ["decayed_banners_smalll_banner_10","decayed_banners:smalll_banner_10"],
  ["decayed_banners_smalll_banner_11","decayed_banners:smalll_banner_11"],
  ["decayed_banners_smalll_banner_12","decayed_banners:smalll_banner_12"],
  ["decayed_banners_smalll_banner_13","decayed_banners:smalll_banner_13"],
  ["decayed_banners_smalll_banner_14","decayed_banners:smalll_banner_14"],
  ["decayed_banners_smalll_banner_15","decayed_banners:smalll_banner_15"],
  ["decayed_banners_smalll_banner_16","decayed_banners:smalll_banner_16"],
  ["decayed_banners_smalll_banner_17","decayed_banners:smalll_banner_17"],
  ["decayed_banners_smalll_banner_18","decayed_banners:smalll_banner_18"],
  ["decayed_banners_smalll_banner_19","decayed_banners:smalll_banner_19"],
  ["decayed_banners_smalll_banner_2","decayed_banners:smalll_banner_2"],
  ["decayed_banners_smalll_banner_20","decayed_banners:smalll_banner_20"],
  ["decayed_banners_smalll_banner_21","decayed_banners:smalll_banner_21"],
  ["decayed_banners_smalll_banner_22","decayed_banners:smalll_banner_22"],
  ["decayed_banners_smalll_banner_23","decayed_banners:smalll_banner_23"],
  ["decayed_banners_smalll_banner_24","decayed_banners:smalll_banner_24"],
  ["decayed_banners_smalll_banner_25","decayed_banners:smalll_banner_25"],
  ["decayed_banners_smalll_banner_26","decayed_banners:smalll_banner_26"],
  ["decayed_banners_smalll_banner_27","decayed_banners:smalll_banner_27"],
  ["decayed_banners_smalll_banner_28","decayed_banners:smalll_banner_28"],
  ["decayed_banners_smalll_banner_29","decayed_banners:smalll_banner_29"],
  ["decayed_banners_smalll_banner_3","decayed_banners:smalll_banner_3"],
  ["decayed_banners_smalll_banner_30","decayed_banners:smalll_banner_30"],
  ["decayed_banners_smalll_banner_31","decayed_banners:smalll_banner_31"],
  ["decayed_banners_smalll_banner_32","decayed_banners:smalll_banner_32"],
  ["decayed_banners_smalll_banner_33","decayed_banners:smalll_banner_33"],
  ["decayed_banners_smalll_banner_34","decayed_banners:smalll_banner_34"],
  ["decayed_banners_smalll_banner_35","decayed_banners:smalll_banner_35"],
  ["decayed_banners_smalll_banner_36","decayed_banners:smalll_banner_36"],
  ["decayed_banners_smalll_banner_37","decayed_banners:smalll_banner_37"],
  ["decayed_banners_smalll_banner_38","decayed_banners:smalll_banner_38"],
  ["decayed_banners_smalll_banner_39","decayed_banners:smalll_banner_39"],
  ["decayed_banners_smalll_banner_4","decayed_banners:smalll_banner_4"],
  ["decayed_banners_smalll_banner_40","decayed_banners:smalll_banner_40"],
  ["decayed_banners_smalll_banner_41","decayed_banners:smalll_banner_41"],
  ["decayed_banners_smalll_banner_42","decayed_banners:smalll_banner_42"],
  ["decayed_banners_smalll_banner_43","decayed_banners:smalll_banner_43"],
  ["decayed_banners_smalll_banner_44","decayed_banners:smalll_banner_44"],
  ["decayed_banners_smalll_banner_45","decayed_banners:smalll_banner_45"],
  ["decayed_banners_smalll_banner_46","decayed_banners:smalll_banner_46"],
  ["decayed_banners_smalll_banner_47","decayed_banners:smalll_banner_47"],
  ["decayed_banners_smalll_banner_48","decayed_banners:smalll_banner_48"],
  ["decayed_banners_smalll_banner_49","decayed_banners:smalll_banner_49"],
  ["decayed_banners_smalll_banner_5","decayed_banners:smalll_banner_5"],
  ["decayed_banners_smalll_banner_50","decayed_banners:smalll_banner_50"],
  ["decayed_banners_smalll_banner_51","decayed_banners:smalll_banner_51"],
  ["decayed_banners_smalll_banner_52","decayed_banners:smalll_banner_52"],
  ["decayed_banners_smalll_banner_53","decayed_banners:smalll_banner_53"],
  ["decayed_banners_smalll_banner_54","decayed_banners:smalll_banner_54"],
  ["decayed_banners_smalll_banner_55","decayed_banners:smalll_banner_55"],
  ["decayed_banners_smalll_banner_56","decayed_banners:smalll_banner_56"],
  ["decayed_banners_smalll_banner_57","decayed_banners:smalll_banner_57"],
  ["decayed_banners_smalll_banner_6","decayed_banners:smalll_banner_6"],
  ["decayed_banners_smalll_banner_7","decayed_banners:smalll_banner_7"],
  ["decayed_banners_smalll_banner_8","decayed_banners:smalll_banner_8"],
  ["decayed_banners_smalll_banner_9","decayed_banners:smalll_banner_9"]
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
  for (const p of stale) console.error(`loot-banners-smalll: out of date: ${p}`);
  if (stale.length) { console.error("loot-banners-smalll: stale. Run: node tools/gen/loot-banners-smalll.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-banners-smalll: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-banners-smalll: wrote ${Object.keys(files).length} files`);
}

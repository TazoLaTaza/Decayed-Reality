#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-blocks-mcsm-in-minecraft. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/mcsm_in_minecraft_blocks/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-blocks-mcsm-in-minecraft.mjs           regenerate
//   node tools/gen/loot-blocks-mcsm-in-minecraft.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 28 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/mcsm_in_minecraft_blocks";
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
          "name": "decayed:cooled_cube"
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
  ["cooled_cube","decayed:cooled_cube"],
  ["dark_chiseled_quartz","decayed:dark_chiseled_quartz"],
  ["dark_cobblestone","decayed:dark_cobblestone"],
  ["dark_quartz","decayed:dark_quartz"],
  ["dark_quartz_line","decayed:dark_quartz_line"],
  ["dining_room_floor","decayed:dining_room_floor"],
  ["dining_room_planks","decayed:dining_room_planks"],
  ["moss_covered_stone","minecraft:cobblestone"],
  ["order_hall_dark_quartz","decayed:order_hall_dark_quartz"],
  ["pyramid_beacon_planks","decayed:pyramid_beacon_planks"],
  ["pyramid_beacon_stone","decayed:pyramid_beacon_stone"],
  ["red_gravel","decayed:red_gravel"],
  ["shingles_snowyvillage_a","decayed:shingles_snowyvillage_a"],
  ["shingles_town_fair_a","decayed:shingles_town_fair_a"],
  ["shingles_town_fair_c","decayed:shingles_town_fair_c"],
  ["shingles_town_fair_e","decayed:shingles_town_fair_e"],
  ["shingles_town_fair_f","decayed:shingles_town_fair_f"],
  ["snowy_village_planks","decayed:snowy_village_planks"],
  ["stone_marble_a","decayed:stone_marble_a"],
  ["stone_marble_b","decayed:stone_marble_b"],
  ["town_fair_bricks_b","decayed:town_fair_bricks_b"],
  ["town_fair_bricks_c","decayed:town_fair_bricks_c"],
  ["town_fair_bricks_d","decayed:town_fair_bricks_d"],
  ["town_fair_bricks_e","decayed:town_fair_bricks_e"],
  ["town_fair_cobblestone","decayed:town_fair_cobblestone"],
  ["town_fair_gravel","decayed:town_fair_gravel"],
  ["town_fair_stone_bricks_a","decayed:town_fair_stone_bricks_a"],
  ["town_fair_stone_bricks_b","decayed:town_fair_stone_bricks_b"]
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
  for (const p of stale) console.error(`loot-blocks-mcsm-in-minecraft: out of date: ${p}`);
  if (stale.length) { console.error("loot-blocks-mcsm-in-minecraft: stale. Run: node tools/gen/loot-blocks-mcsm-in-minecraft.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-blocks-mcsm-in-minecraft: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-blocks-mcsm-in-minecraft: wrote ${Object.keys(files).length} files`);
}

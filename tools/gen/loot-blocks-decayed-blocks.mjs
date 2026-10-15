#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-blocks-decayed-blocks. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/decayed_blocks/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-blocks-decayed-blocks.mjs           regenerate
//   node tools/gen/loot-blocks-decayed-blocks.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 50 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/decayed_blocks";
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
          "name": "decayed:bloody_flesh"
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
  ["bloody_flesh","decayed:bloody_flesh"],
  ["bloody_storm_flesh","decayed:bloody_flesh"],
  ["decayed_bleeding_storm_flesh_block_a","decayed:bleeding_storm_flesh_block_a"],
  ["decayed_bleeding_storm_flesh_block_b","decayed:bleeding_storm_flesh_block_b"],
  ["decayed_bleeding_storm_flesh_block_c","decayed:bleeding_storm_flesh_block_c"],
  ["decayed_bleeding_storm_flesh_block_d","decayed:bleeding_storm_flesh_block_d"],
  ["decayed_chiseled_withered_tiles","decayed:chiseled_withered_tiles"],
  ["decayed_decayed_cobblestone","decayed:decayed_cobblestone"],
  ["decayed_decayed_dirt","decayed:decayed_dirt"],
  ["decayed_dust","decayed:decayed_dust"],
  ["decayed_grass","decayed:decayed_grass"],
  ["decayed_hardened_storm_flesh","decayed:hardened_storm_flesh"],
  ["decayed_meat_pillar_bottom","decayed:meat_pillar_bottom"],
  ["decayed_meat_pillar_middle","decayed:meat_pillar_middle"],
  ["decayed_meat_pillar_top","decayed:meat_pillar_top"],
  ["decayed_mushroom","decayed:decayed_mushroom"],
  ["decayed_planks","decayed:decayed_planks"],
  ["decayed_pulsating_storm_blood","decayed:pulsating_storm_blood"],
  ["decayed_rotted_vine","decayed:rotted_vine"],
  ["decayed_runic_withered_brick","decayed:runic_withered_brick"],
  ["decayed_stone","decayed:decayed_stone"],
  ["decayed_storm_flesh","decayed:storm_flesh"],
  ["decayed_withered_bush_bottom","decayed:withered_bush_bottom"],
  ["decayed_withered_bush_middle","decayed:withered_bush_middle"],
  ["decayed_withered_bush_top","decayed:withered_bush_top"],
  ["decayed_withered_compressed_cobblestone","decayed:withered_compressed_cobblestone"],
  ["decayed_withered_compressed_sand","decayed:withered_compressed_sand"],
  ["decayed_withered_compressed_wood","decayed:withered_compressed_wood"],
  ["decayed_withered_grass","decayed:withered_grass"],
  ["decayed_withered_sand","decayed:withered_sand_block"],
  ["decayed_withered_wood","decayed:decayed_planks"],
  ["scaterred_storm_blood","decayed:witherstorm_flesh_dark_purple"],
  ["storm_flesh","decayed:witherstorm_flesh_black"],
  ["twisted_withered_mushroon","decayed:twisted_withered_mushroom"],
  ["wither_slime","decayed:wither_slime"],
  ["wither_storm_death_block1","decayed:wither_storm_death_block1"],
  ["wither_storm_death_block2","decayed:wither_storm_death_block2"],
  ["wither_storm_death_block3","decayed:wither_storm_death_block3"],
  ["wither_storm_death_block4","decayed:wither_storm_death_block4"],
  ["withered_bone","decayed:withered_bone_block"],
  ["withered_dirt","decayed:withered_dirt"],
  ["withered_mushroom_model","decayed:withered_mushroom_model"],
  ["withered_stalagmite_bottom","decayed:withered_stalagmite_bottom"],
  ["withered_stalagmite_middle","decayed:withered_stalagmite_middle"],
  ["withered_stalagmite_top","decayed:withered_stalagmite_top"],
  ["withered_stalagmite_verybottom","decayed:withered_stalagmite_verybottom"],
  ["withered_tiles","decayed:withered_tiles"],
  ["withered_vine","decayed:withered_vine"],
  ["withering_root_patch","decayed:withering_root_patch"],
  ["witherstorm_bricks","decayed:witherstorm_bricks"]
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
  for (const p of stale) console.error(`loot-blocks-decayed-blocks: out of date: ${p}`);
  if (stale.length) { console.error("loot-blocks-decayed-blocks: stale. Run: node tools/gen/loot-blocks-decayed-blocks.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-blocks-decayed-blocks: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-blocks-decayed-blocks: wrote ${Object.keys(files).length} files`);
}

#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-fake-blocks. The ONLY author of Decayed_Reality_BP/blocks/decoration_blocks/fake_blocks/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-blocks-fake-blocks.mjs           regenerate
//   node tools/gen/bp-blocks-fake-blocks.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 6 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/decoration_blocks/fake_blocks";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "minecraft:block": {
    "description": {
      "identifier": "decayed:fake_diamond_block",
      "menu_category": {
        "category": "construction"
      }
    },
    "components": {
      "minecraft:destructible_by_mining": {
        "seconds_to_destroy": 5
      },
      "minecraft:destructible_by_explosion": {
        "explosion_resistance": 5
      },
      "minecraft:friction": 0.4,
      "minecraft:map_color": "#00FFFF",
      "minecraft:light_dampening": 15,
      "minecraft:light_emission": 0,
      "minecraft:collision_box": true,
      "minecraft:selection_box": true,
      "minecraft:material_instances": {
        "*": {
          "texture": "misc_fake_diamond_block",
          "render_method": "opaque"
        }
      },
      "minecraft:geometry": "minecraft:geometry.full_block",
      "minecraft:flammable": {
        "catch_chance_modifier": 0,
        "destroy_chance_modifier": 0
      },
      "tag:metal": {},
      "minecraft:loot": "loot_tables/blocks/fake_blocks/misc_fake_diamond_block.json"
    },
    "permutations": []
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:block\",\"components\",\"minecraft:material_instances\",\"*\",\"texture\"]": "{name}",
  "[\"minecraft:block\",\"components\",\"minecraft:loot\"]": "loot_tables/blocks/fake_blocks/{name}.json"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:block\",\"description\",\"identifier\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:destructible_by_mining\",\"seconds_to_destroy\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:destructible_by_explosion\",\"explosion_resistance\"]",
  "[\"minecraft:block\",\"components\",\"minecraft:map_color\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["misc_fake_diamond_block","decayed:fake_diamond_block",5,5,"#00FFFF"],
  ["misc_fake_emerald_block","decayed:fake_emerald_block",5,5,"#77DD77"],
  ["misc_fake_gold_block","decayed:fake_gold_block",5,5,"#FFFFB3"],
  ["misc_fake_iron_block","decayed:fake_iron_block",5,5,"#FFFFFF"],
  ["misc_fake_lapis_block","decayed:fake_lapis_block",4,4,"#0000FF"],
  ["misc_fake_redstone_block","decayed:fake_redstone_block",4,4,"#FF0000"]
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
  for (const p of stale) console.error(`bp-blocks-fake-blocks: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-fake-blocks: stale. Run: node tools/gen/bp-blocks-fake-blocks.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-fake-blocks: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-fake-blocks: wrote ${Object.keys(files).length} files`);
}

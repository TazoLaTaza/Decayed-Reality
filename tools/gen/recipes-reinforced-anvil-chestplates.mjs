#!/usr/bin/env node
// GENERATED-FILE AUTHOR: recipes-reinforced-anvil-chestplates. The ONLY author of Decayed_Reality_BP/recipes/reinforced_anvil/chestplates/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/recipes-reinforced-anvil-chestplates.mjs           regenerate
//   node tools/gen/recipes-reinforced-anvil-chestplates.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 8 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/recipes/reinforced_anvil/chestplates";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.12",
  "minecraft:recipe_shapeless": {
    "description": {
      "identifier": "decayed:adamantium_chestplate"
    },
    "tags": [
      "storymode_anvil"
    ],
    "ingredients": [
      {
        "item": "minecraft:diamond_chestplate"
      },
      {
        "item": "decayed:adamantium_upgrade"
      }
    ],
    "result": {
      "item": "decayed:adamantium_chestplate",
      "count": 1
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:recipe_shapeless\",\"description\",\"identifier\"]",
  "[\"minecraft:recipe_shapeless\",\"ingredients\",1,\"item\"]",
  "[\"minecraft:recipe_shapeless\",\"result\",\"item\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["adamantium_chestplate.recipe","decayed:adamantium_chestplate","decayed:adamantium_upgrade","decayed:adamantium_chestplate"],
  ["dragonsbane_chestplate.recipe","decayed:dragonsbane_chestplate_warrior","decayed:dragonsbane_upgrade","decayed:dragonsbane_chestplate"],
  ["ender_defender_chestplate.recipe","decayed:ender_defender_chestplate","decayed:ender_defender_upgrade","decayed:ender_defender_chestplate"],
  ["golden_goliath_chestplate.recipe","decayed:golden_goliath_chestplate_engineer","decayed:golden_goliath_upgrade","decayed:golden_goliath_chestplate"],
  ["infinity_shield_chestplate.recipe","decayed:infinity_shield_chestplate","decayed:infinity_shield_upgrade","decayed:infinity_shield_chestplate"],
  ["redstone_riot_chestplate.recipe","decayed:redstone_riot_chestplate","decayed:redstone_riot_upgrade","decayed:redstone_riot_chestplate"],
  ["star_shield_chestplate.recipe","decayed:star_shield_chestplate","decayed:star_shield_upgrade","decayed:star_shield_chestplate"],
  ["swordbreaker_chestplate_warrior.recipe","decayed:swordbreaker_chestplate","decayed:swordbreaker_upgrade","decayed:swordbreaker_chestplate"]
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
  for (const p of stale) console.error(`recipes-reinforced-anvil-chestplates: out of date: ${p}`);
  if (stale.length) { console.error("recipes-reinforced-anvil-chestplates: stale. Run: node tools/gen/recipes-reinforced-anvil-chestplates.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`recipes-reinforced-anvil-chestplates: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`recipes-reinforced-anvil-chestplates: wrote ${Object.keys(files).length} files`);
}

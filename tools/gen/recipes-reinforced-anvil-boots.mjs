#!/usr/bin/env node
// GENERATED-FILE AUTHOR: recipes-reinforced-anvil-boots. The ONLY author of Decayed_Reality_BP/recipes/reinforced_anvil/boots/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/recipes-reinforced-anvil-boots.mjs           regenerate
//   node tools/gen/recipes-reinforced-anvil-boots.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 8 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/recipes/reinforced_anvil/boots";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.12",
  "minecraft:recipe_shapeless": {
    "description": {
      "identifier": "decayed:adamantium_boots"
    },
    "tags": [
      "storymode_anvil"
    ],
    "ingredients": [
      {
        "item": "minecraft:diamond_boots"
      },
      {
        "item": "decayed:adamantium_upgrade"
      }
    ],
    "result": {
      "item": "decayed:adamantium_boots",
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
  ["adamantium_boots.recipe","decayed:adamantium_boots","decayed:adamantium_upgrade","decayed:adamantium_boots"],
  ["dragonsbane_boots.recipe","decayed:dragonsbane_boots_warrior","decayed:dragonsbane_upgrade","decayed:dragonsbane_boots"],
  ["ender_defender_boots.recipe","decayed:ender_defender_boots","decayed:ender_defender_upgrade","decayed:ender_defender_boots"],
  ["golden_goliath_boots.recipe","decayed:golden_goliath_boots_engineer","decayed:golden_goliath_upgrade","decayed:golden_goliath_boots"],
  ["infinity_shield_boots.recipe","decayed:infinity_shield_boots","decayed:infinity_shield_upgrade","decayed:infinity_shield_boots"],
  ["redstone_riot_boots.recipe","decayed:redstone_riot_boots","decayed:redstone_riot_upgrade","decayed:redstone_riot_boots"],
  ["star_shield_boots.recipe","decayed:star_shield_boots","decayed:star_shield_upgrade","decayed:star_shield_boots"],
  ["swordbreaker_boots_warrior.recipe","decayed:swordbreaker_boots","decayed:swordbreaker_upgrade","decayed:swordbreaker_boots"]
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
  for (const p of stale) console.error(`recipes-reinforced-anvil-boots: out of date: ${p}`);
  if (stale.length) { console.error("recipes-reinforced-anvil-boots: stale. Run: node tools/gen/recipes-reinforced-anvil-boots.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`recipes-reinforced-anvil-boots: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`recipes-reinforced-anvil-boots: wrote ${Object.keys(files).length} files`);
}

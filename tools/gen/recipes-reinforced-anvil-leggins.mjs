#!/usr/bin/env node
// GENERATED-FILE AUTHOR: recipes-reinforced-anvil-leggins. The ONLY author of Decayed_Reality_BP/recipes/reinforced_anvil/leggins/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/recipes-reinforced-anvil-leggins.mjs           regenerate
//   node tools/gen/recipes-reinforced-anvil-leggins.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 8 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/recipes/reinforced_anvil/leggins";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.12",
  "minecraft:recipe_shapeless": {
    "description": {
      "identifier": "decayed:adamantium_leggins_sorens"
    },
    "tags": [
      "storymode_anvil"
    ],
    "ingredients": [
      {
        "item": "minecraft:diamond_leggings"
      },
      {
        "item": "decayed:adamantium_upgrade"
      }
    ],
    "result": {
      "item": "decayed:adamantium_leggings",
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
  ["adamantium_leggins","decayed:adamantium_leggins_sorens","decayed:adamantium_upgrade","decayed:adamantium_leggings"],
  ["dragonsbane_leggins_warrior.recipe","decayed:dragonsbane_leggins_warrior","decayed:dragonsbane_upgrade","decayed:dragonsbane_leggings"],
  ["ender_defender_leggins_warrior.recipe","decayed:ender_defender_leggins","decayed:ender_defender_upgrade","decayed:ender_defender_leggings"],
  ["golden_goliath_leggins_engineer.recipe","decayed:golden_goliath_leggins_engineer","decayed:golden_goliath_upgrade","decayed:golden_goliath_leggings"],
  ["infinity_shield_leggins_warrior.recipe","decayed:infinity_shield_leggings","decayed:infinity_shield_upgrade","decayed:infinity_shield_leggings"],
  ["redstone_riot_leggins.recipe","decayed:redstone_riot_leggings","decayed:redstone_riot_upgrade","decayed:redstone_riot_leggings"],
  ["star_shield_leggins.recipe","decayed:star_shield_leggings","decayed:star_shield_upgrade","decayed:star_shield_leggings"],
  ["swordbreaker_leggins_warrior.recipe","decayed:swordbreaker_leggings","decayed:swordbreaker_upgrade","decayed:swordbreaker_leggings"]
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
  for (const p of stale) console.error(`recipes-reinforced-anvil-leggins: out of date: ${p}`);
  if (stale.length) { console.error("recipes-reinforced-anvil-leggins: stale. Run: node tools/gen/recipes-reinforced-anvil-leggins.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`recipes-reinforced-anvil-leggins: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`recipes-reinforced-anvil-leggins: wrote ${Object.keys(files).length} files`);
}

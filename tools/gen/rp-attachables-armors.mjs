#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-attachables-armors. The ONLY author of Decayed_Reality_RP/attachables/armors/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-attachables-armors.mjs           regenerate
//   node tools/gen/rp-attachables-armors.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 29 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/attachables/armors";
const FORMAT = { indent: 4, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.8.0",
  "minecraft:attachable": {
    "description": {
      "identifier": "decayed:adamantium_boots",
      "materials": {
        "default": "armor",
        "enchanted": "armor_enchanted"
      },
      "textures": {
        "default": "textures/models/armor/adamantium",
        "enchanted": "textures/misc/enchanted_item_glint_2"
      },
      "geometry": {
        "default": "geometry.storymode_boots"
      },
      "scripts": {
        "parent_setup": "v.boot_layer_visible = false;"
      },
      "render_controllers": [
        "controller.render.armor"
      ]
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:attachable\",\"description\",\"identifier\"]",
  "[\"minecraft:attachable\",\"description\",\"materials\",\"default\"]",
  "[\"minecraft:attachable\",\"description\",\"textures\",\"default\"]",
  "[\"minecraft:attachable\",\"description\",\"geometry\",\"default\"]",
  "[\"minecraft:attachable\",\"description\",\"scripts\",\"parent_setup\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["adamantium_boots","decayed:adamantium_boots","armor","textures/models/armor/adamantium","geometry.storymode_boots","v.boot_layer_visible = false;"],
  ["adamantium_chestplate","decayed:adamantium_chestplate","armor","textures/models/armor/adamantium","geometry.storymode_chestplate","v.chest_layer_visible = false;"],
  ["adamantium_leggings","decayed:adamantium_leggings","armor","textures/models/armor/adamantium","geometry.storymode_leggings","v.leg_layer_visible = false;"],
  ["decayed_ellegard_chestplate","decayed:ellegard_chestplate","armor","textures/models/armor/ellegard/ellegard","geometry.decayed_ellegard_chestplate","v.chest_layer_visible = false;"],
  ["decayed_ellegard_leggins","decayed:ellegard_leggins","armor","textures/models/armor/ellegard/ellegard","geometry.decayed_ellegard_leggins","variable.legs_layer_visible = 0.0;"],
  ["decayed_magnus_chestplate","decayed:magnus_chestplate","armor","textures/models/armor/magnus/magnus","geometry.decayed_magnus_chestplate","v.chest_layer_visible = false;"],
  ["decayed_magnus_leggins","decayed:magnus_leggins","armor","textures/models/armor/magnus/magnus","geometry.decayed_ellegard_leggins","variable.legs_layer_visible = 0.0;"],
  ["decayed_white_pumpkin","decayed:white_pumpkin","enderman","textures/models/armor/white_pumpkin/white_pumpkin","geometry.white_pumpkin","variable.helmet_layer_visible = 0.0;"],
  ["dragonsbane_boots","decayed:dragonsbane_boots","armor","textures/models/armor/dragonsbane","geometry.storymode_boots","v.boot_layer_visible = false;"],
  ["dragonsbane_chestplate","decayed:dragonsbane_chestplate","armor","textures/models/armor/dragonsbane","geometry.storymode_chestplate","v.chest_layer_visible = false;"],
  ["dragonsbane_leggings","decayed:dragonsbane_leggings","armor","textures/models/armor/dragonsbane","geometry.storymode_leggings","v.leg_layer_visible = false;"],
  ["ender_defender_boots","decayed:ender_defender_boots","armor","textures/models/armor/ender_defender","geometry.storymode_boots","v.boot_layer_visible = false;"],
  ["ender_defender_chestplate","decayed:ender_defender_chestplate","armor","textures/models/armor/ender_defender","geometry.storymode_chestplate","v.chest_layer_visible = false;"],
  ["ender_defender_leggings","decayed:ender_defender_leggings","armor","textures/models/armor/ender_defender","geometry.storymode_leggings","v.leg_layer_visible = false;"],
  ["golden_goliath_boots","decayed:golden_goliath_boots","armor","textures/models/armor/golden_goliath","geometry.storymode_boots","v.boot_layer_visible = false;"],
  ["golden_goliath_chestplate","decayed:golden_goliath_chestplate","armor","textures/models/armor/golden_goliath","geometry.storymode_chestplate","v.chest_layer_visible = false;"],
  ["golden_goliath_leggings","decayed:golden_goliath_leggings","armor","textures/models/armor/golden_goliath","geometry.storymode_leggings","v.leg_layer_visible = false;"],
  ["infinity_shield_boots","decayed:infinity_shield_boots","armor","textures/models/armor/infinity_shield","geometry.storymode_boots","v.boot_layer_visible = false;"],
  ["infinity_shield_chestplate","decayed:infinity_shield_chestplate","armor","textures/models/armor/infinity_shield","geometry.storymode_chestplate","v.chest_layer_visible = false;"],
  ["infinity_shield_leggings","decayed:infinity_shield_leggings","armor","textures/models/armor/infinity_shield","geometry.storymode_leggings","v.leg_layer_visible = false;"],
  ["redstone_riot_boots","decayed:redstone_riot_boots","armor","textures/models/armor/redstone_riot","geometry.storymode_boots","v.boot_layer_visible = false;"],
  ["redstone_riot_chestplate","decayed:redstone_riot_chestplate","armor","textures/models/armor/redstone_riot","geometry.storymode_chestplate","v.chest_layer_visible = false;"],
  ["redstone_riot_leggings","decayed:redstone_riot_leggings","armor","textures/models/armor/redstone_riot","geometry.storymode_leggings","v.leg_layer_visible = false;"],
  ["star_shield_boots","decayed:star_shield_boots","armor","textures/models/armor/star_shield","geometry.storymode_boots","v.boot_layer_visible = false;"],
  ["star_shield_chestplate","decayed:star_shield_chestplate","armor","textures/models/armor/star_shield","geometry.storymode_chestplate","v.chest_layer_visible = false;"],
  ["star_shield_leggings","decayed:star_shield_leggings","armor","textures/models/armor/star_shield","geometry.storymode_leggings","v.leg_layer_visible = false;"],
  ["swordbreaker_boots","decayed:swordbreaker_boots","armor","textures/models/armor/swordbreaker","geometry.storymode_boots","v.boot_layer_visible = false;"],
  ["swordbreaker_chestplate","decayed:swordbreaker_chestplate","armor","textures/models/armor/swordbreaker","geometry.storymode_chestplate","v.chest_layer_visible = false;"],
  ["swordbreaker_leggings","decayed:swordbreaker_leggings","armor","textures/models/armor/swordbreaker","geometry.storymode_leggings","v.leg_layer_visible = false;"]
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
  for (const p of stale) console.error(`rp-attachables-armors: out of date: ${p}`);
  if (stale.length) { console.error("rp-attachables-armors: stale. Run: node tools/gen/rp-attachables-armors.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-attachables-armors: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-attachables-armors: wrote ${Object.keys(files).length} files`);
}

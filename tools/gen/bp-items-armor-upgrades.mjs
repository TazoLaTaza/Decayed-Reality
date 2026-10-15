#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-items-armor-upgrades. The ONLY author of Decayed_Reality_BP/items/Armor Upgrades/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/bp-items-armor-upgrades.mjs           regenerate
//   node tools/gen/bp-items-armor-upgrades.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 8 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/items/Armor Upgrades";
const FORMAT = { indent: 2, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.20.60",
  "minecraft:item": {
    "description": {
      "identifier": "decayed:adamantium_upgrade",
      "menu_category": {
        "category": "items",
        "group": "itemGroup.name.smithing_templates"
      }
    },
    "components": {
      "minecraft:icon": "adamantium_upgrade",
      "minecraft:display_name": {
        "value": "Adamantium Upgrade\n§7Armor Upgrade\n \n§7Applies to:\n §9Diamond Equipment\n§7Ingredients:\n §9Ingots & Crystals"
      },
      "minecraft:max_stack_size": 64,
      "minecraft:hover_text_color": "yellow"
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:item\",\"description\",\"identifier\"]": "decayed:{name}",
  "[\"minecraft:item\",\"components\",\"minecraft:icon\"]": "{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:item\",\"components\",\"minecraft:display_name\",\"value\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["adamantium_upgrade","Adamantium Upgrade\n§7Armor Upgrade\n \n§7Applies to:\n §9Diamond Equipment\n§7Ingredients:\n §9Ingots & Crystals"],
  ["dragonsbane_upgrade","Dragonsbane Upgrade\n§7Armor Upgrade\n \n§7Applies to:\n §9Diamond Equipment\n§7Ingredients:\n §9Ingots & Crystals"],
  ["ender_defender_upgrade","Ender Defender Upgrade\n§7Armor Upgrade\n \n§7Applies to:\n §9Diamond Equipment\n§7Ingredients:\n §9Ingots & Crystals"],
  ["golden_goliath_upgrade","Golden Goliath Upgrade\n§7Armor Upgrade\n \n§7Applies to:\n §9Diamond Equipment\n§7Ingredients:\n §9Ingots & Crystals"],
  ["infinity_shield_upgrade","Infinity Shield Upgrade\n§7Armor Upgrade\n \n§7Applies to:\n §9Diamond Equipment\n§7Ingredients:\n §9Ingots & Crystals"],
  ["redstone_riot_upgrade","Redstone Riot Upgrade\n§7Armor Upgrade\n \n§7Applies to:\n §9Diamond Equipment\n§7Ingredients:\n §9Ingots & Crystals"],
  ["star_shield_upgrade","Star Shield Upgrade\n§7Armor Upgrade\n \n§7Applies to:\n §9Diamond Equipment\n§7Ingredients:\n §9Ingots & Crystals"],
  ["swordbreaker_upgrade","Swordbreaker Upgrade\n§7Armor Upgrade\n \n§7Applies to:\n §9Diamond Equipment\n§7Ingredients:\n §9Ingots & Crystals"]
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
  for (const p of stale) console.error(`bp-items-armor-upgrades: out of date: ${p}`);
  if (stale.length) { console.error("bp-items-armor-upgrades: stale. Run: node tools/gen/bp-items-armor-upgrades.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-items-armor-upgrades: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-items-armor-upgrades: wrote ${Object.keys(files).length} files`);
}

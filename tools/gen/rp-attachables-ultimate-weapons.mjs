#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-attachables-ultimate-weapons. The ONLY author of Decayed_Reality_RP/attachables/ultimate weapons/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-attachables-ultimate-weapons.mjs           regenerate
//   node tools/gen/rp-attachables-ultimate-weapons.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 4 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/attachables/ultimate weapons";
const FORMAT = { indent: 2, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.10.0",
  "minecraft:attachable": {
    "description": {
      "identifier": "decayed:ultimate_hoe",
      "materials": {
        "default": "enderman",
        "enchanted": "enderman"
      },
      "textures": {
        "default": "textures/dynamic/decayed_ultimate_hoe",
        "enchanted": "textures/misc/enchanted_item_glint_2"
      },
      "geometry": {
        "default": "geometry.item_3d_decayed"
      },
      "animations": {
        "wield_first_person": "animation.decayed_ultimate.first_person",
        "wield_third_person": "animation.decayed_ultimate.third_person"
      },
      "scripts": {
        "pre_animation": [
          "variable.charge_amount = math.clamp((query.main_hand_item_max_duration - (query.main_hand_item_use_duration - query.frame_alpha + 1.0)) / 10.0, 0.0, 1.0f);"
        ],
        "animate": [
          {
            "wield_first_person": "c.is_first_person"
          },
          {
            "wield_third_person": "!c.is_first_person"
          }
        ]
      },
      "render_controllers": [
        "controller.render.item_default"
      ]
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {
  "[\"minecraft:attachable\",\"description\",\"textures\",\"default\"]": "textures/dynamic/{name}"
};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:attachable\",\"description\",\"identifier\"]",
  "[\"minecraft:attachable\",\"description\",\"materials\",\"default\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["decayed_ultimate_hoe","decayed:ultimate_hoe","enderman"],
  ["decayed_ultimate_pickaxe","decayed:ultimate_pickaxe","enderman"],
  ["decayed_ultimate_shovel","decayed:ultimate_shovel","enderman"],
  ["decayed_ultimate_sword","decayed:ultimate_sword","entity_emissive_alpha"]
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
  for (const p of stale) console.error(`rp-attachables-ultimate-weapons: out of date: ${p}`);
  if (stale.length) { console.error("rp-attachables-ultimate-weapons: stale. Run: node tools/gen/rp-attachables-ultimate-weapons.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-attachables-ultimate-weapons: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-attachables-ultimate-weapons: wrote ${Object.keys(files).length} files`);
}

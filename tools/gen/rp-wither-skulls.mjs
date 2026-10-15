#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-wither-skulls. The ONLY author of Decayed_Reality_RP/entity/wither_skulls/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-wither-skulls.mjs           regenerate
//   node tools/gen/rp-wither-skulls.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 7 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/entity/wither_skulls";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.12.0",
  "minecraft:client_entity": {
    "description": {
      "identifier": "decayed:flaming_wither_skull",
      "materials": {
        "default": "skull",
        "glow": "entity_emissive_alpha"
      },
      "textures": {
        "default": "textures/entity/flaming_wither_skull/wither_skull",
        "fire": "textures/blocks/fire_0"
      },
      "geometry": {
        "default": "geometry.flaming_wither_skull",
        "fire": "geometry.flaming_wither_skull.fire"
      },
      "particle_effects": {
        "fire_p": "minecraft:lava_particle",
        "bloom": "decayed:flaming_wither_skull_glow"
      },
      "animations": {
        "rotate": "animation.flaming_wither_skull.rotate",
        "spawn": "animation.flaming_wither_skull.spawn",
        "explode": "animation.flaming_wither_skull.explode",
        "script_spawn": "animation.flaming_wither_skull.script_spawn"
      },
      "sound_effects": {
        "shoot": "mob.wither.shoot",
        "death": "ambiance.skull_explode"
      },
      "scripts": {
        "scale": "1.0",
        "pre_animation": [
          "variable.shake = query.shake_time - query.frame_alpha;",
          "variable.shake_power = variable.shake > 0.0 ? -Math.sin(variable.shake * 200.0) * variable.shake : 0.0;"
        ],
        "animate": [
          "rotate",
          {
            "spawn": "q.is_alive && !q.property('decayed:script_launch') && q.ground_speed > 0.001"
          },
          {
            "explode": "!q.is_alive"
          },
          {
            "script_spawn": "q.is_alive && q.property('decayed:script_launch')"
          }
        ]
      },
      "render_controllers": [
        "controller.render.flaming_glow",
        "controller.render.flaming_wither_skull"
      ]
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"minecraft:client_entity\",\"description\",\"identifier\"]",
  "[\"minecraft:client_entity\",\"description\",\"textures\",\"default\"]",
  "[\"minecraft:client_entity\",\"description\",\"textures\",\"fire\"]",
  "[\"minecraft:client_entity\",\"description\",\"particle_effects\",\"fire_p\"]",
  "[\"minecraft:client_entity\",\"description\",\"particle_effects\",\"bloom\"]",
  "[\"minecraft:client_entity\",\"description\",\"scripts\",\"scale\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["flaming_wither_skull","decayed:flaming_wither_skull","textures/entity/flaming_wither_skull/wither_skull","textures/blocks/fire_0","minecraft:lava_particle","decayed:flaming_wither_skull_glow","1.0"],
  ["flaming_wither_skull_architect","decayed:flaming_wither_skull_architect","textures/entity/flaming_wither_skull/architect_wither_skull","textures/blocks/wither_skulls/architect_fire","minecraft:falling_dust_top_snow_particle","decayed:flaming_wither_skull_glow_architect","1.0"],
  ["flaming_wither_skull_enginner","decayed:flaming_wither_skull_engineer","textures/entity/flaming_wither_skull/enginner_wither_skull","textures/blocks/wither_skulls/engineer_fire","minecraft:redstone_torch_dust_particle","decayed:flaming_wither_skull_glow_engineer","1.0"],
  ["flaming_wither_skull_rogue","decayed:flaming_wither_skull_rogue","textures/entity/flaming_wither_skull/rogue_wither_skull","textures/blocks/wither_skulls/rogue_fire","minecraft:villager_happy","decayed:flaming_wither_skull_glow_rogue","1.0"],
  ["flaming_wither_skull_small","decayed:flaming_wither_skull_small","textures/entity/flaming_wither_skull/wither_skull","textures/blocks/fire_0","minecraft:lava_particle","decayed:flaming_wither_skull_glow","0.8"],
  ["flaming_wither_skull_stormed","decayed:flaming_wither_skull_tormented","textures/entity/flaming_wither_skull/tormented_wither_skull","textures/blocks/wither_skulls/stormed_fire","minecraft:dragon_breath_trail","decayed:flaming_wither_skull_glow_tormented","1.5"],
  ["flaming_wither_skull_warrior","decayed:flaming_wither_skull_warrior","textures/entity/flaming_wither_skull/warrior_wither_skull","textures/blocks/wither_skulls/warrior_fire","minecraft:water_splash_particle_manual","decayed:flaming_wither_skull_glow_warrior","1.0"]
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
  for (const p of stale) console.error(`rp-wither-skulls: out of date: ${p}`);
  if (stale.length) { console.error("rp-wither-skulls: stale. Run: node tools/gen/rp-wither-skulls.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-wither-skulls: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-wither-skulls: wrote ${Object.keys(files).length} files`);
}

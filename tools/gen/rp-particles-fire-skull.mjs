#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-particles-fire-skull. The ONLY author of Decayed_Reality_RP/particles/fire_skull/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-particles-fire-skull.mjs           regenerate
//   node tools/gen/rp-particles-fire-skull.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 2 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/particles/fire_skull";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.10.0",
  "particle_effect": {
    "description": {
      "identifier": "decayed:flaming_wither_skull_glow_architect",
      "basic_render_parameters": {
        "material": "particles_blend",
        "texture": "textures/particle/particles"
      }
    },
    "components": {
      "minecraft:emitter_local_space": {
        "position": true
      },
      "minecraft:emitter_rate_instant": {
        "num_particles": 4
      },
      "minecraft:emitter_lifetime_once": {
        "active_time": 1
      },
      "minecraft:emitter_shape_point": {},
      "minecraft:particle_lifetime_expression": {
        "max_lifetime": 15
      },
      "minecraft:particle_initial_speed": 0,
      "minecraft:particle_motion_dynamic": {},
      "minecraft:particle_appearance_billboard": {
        "size": [
          1,
          1
        ],
        "facing_camera_mode": "lookat_xyz",
        "uv": {
          "texture_width": 128,
          "texture_height": 128,
          "uv": [
            32,
            16
          ],
          "uv_size": [
            32,
            32
          ]
        }
      },
      "minecraft:particle_appearance_tinting": {
        "color": {
          "interpolant": "v.particle_age / v.particle_lifetime",
          "gradient": {
            "0.0": "#00FFFFFF",
            "0.5": "#80FFFFFF",
            "1.0": "#14FD7FFF"
          }
        }
      }
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"particle_effect\",\"description\",\"identifier\"]",
  "[\"particle_effect\",\"components\",\"minecraft:emitter_rate_instant\",\"num_particles\"]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_lifetime_expression\",\"max_lifetime\"]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_tinting\",\"color\",\"gradient\",\"0.0\"]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_tinting\",\"color\",\"gradient\",\"0.5\"]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_tinting\",\"color\",\"gradient\",\"1.0\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["flaming_wither_skull_glow_architect.particle","decayed:flaming_wither_skull_glow_architect",4,15,"#00FFFFFF","#80FFFFFF","#14FD7FFF"],
  ["flaming_wither_skull_glow_enginner.particle","decayed:flaming_wither_skull_glow_engineer",3,14,"#00F50000","#4AFF4C4C","#0AC00AB3"]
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
  for (const p of stale) console.error(`rp-particles-fire-skull: out of date: ${p}`);
  if (stale.length) { console.error("rp-particles-fire-skull: stale. Run: node tools/gen/rp-particles-fire-skull.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-particles-fire-skull: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-particles-fire-skull: wrote ${Object.keys(files).length} files`);
}

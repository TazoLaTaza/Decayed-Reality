#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-particles-storm-death. The ONLY author of Decayed_Reality_RP/particles/storm_death/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-particles-storm-death.mjs           regenerate
//   node tools/gen/rp-particles-storm-death.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 5 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/particles/storm_death";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.10.0",
  "particle_effect": {
    "description": {
      "identifier": "decayed:architect_explosion",
      "basic_render_parameters": {
        "material": "particles_alpha",
        "texture": "textures/particle/wind"
      }
    },
    "components": {
      "minecraft:emitter_rate_steady": {
        "spawn_rate": 100,
        "max_particles": 15
      },
      "minecraft:emitter_lifetime_once": {
        "active_time": 0.5
      },
      "minecraft:emitter_shape_sphere": {
        "offset": [
          0,
          0.2,
          0
        ],
        "radius": 10.8,
        "direction": "outwards"
      },
      "minecraft:particle_lifetime_expression": {
        "max_lifetime": "math.random(0.8,1.6)"
      },
      "minecraft:particle_initial_speed": 14,
      "minecraft:particle_motion_dynamic": {
        "linear_acceleration": [
          0,
          1,
          0
        ],
        "linear_drag_coefficient": 6,
        "rotation_drag_coefficient": 1
      },
      "minecraft:particle_appearance_billboard": {
        "size": [
          ".1+v.particle_random_2+3.5",
          ".1+v.particle_random_2+3.5"
        ],
        "facing_camera_mode": "lookat_xyz",
        "uv": {
          "texture_width": 128,
          "texture_height": 16,
          "flipbook": {
            "base_UV": [
              0,
              0
            ],
            "size_UV": [
              16,
              16
            ],
            "step_UV": [
              16,
              0
            ],
            "frames_per_second": 8,
            "max_frame": 8,
            "stretch_to_lifetime": true
          }
        }
      },
      "minecraft:particle_appearance_lighting": {},
      "minecraft:particle_appearance_tinting": {
        "color": {
          "interpolant": "variable.particle_age",
          "gradient": {
            "0.0": "#ffFFFFFF",
            "0.05": "#ffFFFFFF",
            "0.2": "#FFFFFFFF",
            "0.4": "#ff3D3A47"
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
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_tinting\",\"color\",\"gradient\",\"0.2\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["architect.particle","decayed:architect_explosion","#FFFFFFFF"],
  ["enginner.particle","decayed:enginner_explosion","#FFE20000"],
  ["rogue.particle","decayed:rogue_explosion","#FF34E200"],
  ["tormented_explosion.particle","decayed:tormented_explosion","#ffFF7EF8"],
  ["warrior.particle","decayed:warrior_explosion","#FF00FEFF"]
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
  for (const p of stale) console.error(`rp-particles-storm-death: out of date: ${p}`);
  if (stale.length) { console.error("rp-particles-storm-death: stale. Run: node tools/gen/rp-particles-storm-death.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-particles-storm-death: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-particles-storm-death: wrote ${Object.keys(files).length} files`);
}

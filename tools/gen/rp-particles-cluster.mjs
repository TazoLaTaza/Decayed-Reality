#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-particles-cluster. The ONLY author of Decayed_Reality_RP/particles/cluster/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-particles-cluster.mjs           regenerate
//   node tools/gen/rp-particles-cluster.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 3 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/particles/cluster";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.10.0",
  "particle_effect": {
    "description": {
      "identifier": "decayed:debris_break",
      "basic_render_parameters": {
        "material": "particles_alpha",
        "texture": "textures/particle/falling_debris"
      }
    },
    "components": {
      "minecraft:emitter_rate_instant": {
        "num_particles": 20
      },
      "minecraft:emitter_lifetime_once": {
        "active_time": 1
      },
      "minecraft:emitter_shape_box": {
        "offset": [
          0,
          0.8,
          0
        ],
        "half_dimensions": [
          0.5,
          0.5,
          0.5
        ],
        "direction": "outwards"
      },
      "minecraft:particle_lifetime_expression": {
        "max_lifetime": "math.random(2,10)"
      },
      "minecraft:particle_initial_speed": "math.random(0.5,10)",
      "minecraft:particle_motion_dynamic": {
        "linear_acceleration": [
          0,
          -20,
          0
        ]
      },
      "minecraft:particle_appearance_billboard": {
        "size": [
          "(variable.particle_random_1*0.2+0.1)",
          "(variable.particle_random_1*0.2+0.1)"
        ],
        "facing_camera_mode": "rotate_xyz",
        "uv": {
          "texture_width": 32,
          "texture_height": 80,
          "uv": [
            "1+math.floor(variable.particle_random_1*25)",
            "1+math.floor(variable.particle_random_2*9)"
          ],
          "uv_size": [
            6,
            6
          ]
        }
      },
      "minecraft:particle_motion_collision": {
        "collision_drag": 20,
        "collision_radius": 0.01
      }
    }
  }
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"particle_effect\",\"description\",\"identifier\"]",
  "[\"particle_effect\",\"components\",\"minecraft:emitter_shape_box\",\"half_dimensions\",0]",
  "[\"particle_effect\",\"components\",\"minecraft:emitter_shape_box\",\"half_dimensions\",1]",
  "[\"particle_effect\",\"components\",\"minecraft:emitter_shape_box\",\"half_dimensions\",2]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_billboard\",\"size\",0]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_billboard\",\"size\",1]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["debris_break.particle","decayed:debris_break",0.5,0.5,0.5,"(variable.particle_random_1*0.2+0.1)","(variable.particle_random_1*0.2+0.1)"],
  ["flesh_break.particle","decayed:flesh_break",1.5,1.5,1.5,"(variable.particle_random_1*0.3+0.03)","(variable.particle_random_1*0.3+0.03)"],
  ["obsidian_break.particle","decayed:obsidian_break",0.5,0.5,0.5,"(variable.particle_random_1*0.07+0.03)","(variable.particle_random_1*0.07+0.03)"]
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
  for (const p of stale) console.error(`rp-particles-cluster: out of date: ${p}`);
  if (stale.length) { console.error("rp-particles-cluster: stale. Run: node tools/gen/rp-particles-cluster.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-particles-cluster: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-particles-cluster: wrote ${Object.keys(files).length} files`);
}

#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-particles-formidibomb-a. The ONLY author of Decayed_Reality_RP/particles/formidibomb/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-particles-formidibomb-a.mjs           regenerate
//   node tools/gen/rp-particles-formidibomb-a.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 3 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/particles/formidibomb";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.10.0",
  "particle_effect": {
    "description": {
      "identifier": "decayed:fbomb_smoke",
      "basic_render_parameters": {
        "material": "particles_alpha",
        "texture": "textures/particle/particles"
      }
    },
    "components": {
      "minecraft:emitter_rate_instant": {
        "num_particles": 100
      },
      "minecraft:emitter_lifetime_once": {
        "active_time": 1
      },
      "minecraft:emitter_shape_point": {},
      "minecraft:particle_lifetime_expression": {
        "max_lifetime": "math.random(1,20)"
      },
      "minecraft:particle_initial_speed": "math.random(1,15)",
      "minecraft:particle_motion_dynamic": {
        "linear_drag_coefficient": 1
      },
      "minecraft:particle_appearance_billboard": {
        "size": [
          ".1+v.particle_random_2+.9",
          ".1+v.particle_random_2+.9"
        ],
        "facing_camera_mode": "rotate_xyz",
        "uv": {
          "texture_width": 128,
          "texture_height": 128,
          "flipbook": {
            "base_UV": [
              56,
              0
            ],
            "size_UV": [
              8,
              8
            ],
            "step_UV": [
              -8,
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
        "color": [
          "0.4 + v.particle_random_1",
          "0.4 + v.particle_random_1",
          "0.4 + v.particle_random_1",
          1
        ]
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
  "[\"particle_effect\",\"components\",\"minecraft:particle_initial_speed\"]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_motion_dynamic\",\"linear_drag_coefficient\"]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_billboard\",\"size\",0]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_billboard\",\"size\",1]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["fbomb_smoke.particle","decayed:fbomb_smoke",100,"math.random(1,20)","math.random(1,15)",1,".1+v.particle_random_2+.9",".1+v.particle_random_2+.9"],
  ["fbomb_smoke_spawn.particle","decayed:fbomb_smoke_spawn",50,"math.random(4,7)","math.random(2,5)",1.3,".03+v.particle_random_2+.03",".03+v.particle_random_2+.03"],
  ["fbomb_smoke_spawn_small.particle","decayed:fbomb_smoke_spawn_small",25,"math.random(4,7)","math.random(2,5)",1.3,".02+v.particle_random_2+.03",".02+v.particle_random_2+.03"]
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
  for (const p of stale) console.error(`rp-particles-formidibomb-a: out of date: ${p}`);
  if (stale.length) { console.error("rp-particles-formidibomb-a: stale. Run: node tools/gen/rp-particles-formidibomb-a.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-particles-formidibomb-a: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-particles-formidibomb-a: wrote ${Object.keys(files).length} files`);
}

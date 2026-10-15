#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-particles-debug. The ONLY author of Decayed_Reality_RP/particles/debug/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/rp-particles-debug.mjs           regenerate
//   node tools/gen/rp-particles-debug.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 4 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/particles/debug";
const FORMAT = { indent: 2, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.10.0",
  "particle_effect": {
    "description": {
      "identifier": "decayed_debug:storm_blue",
      "basic_render_parameters": {
        "material": "particles_add",
        "texture": "textures/particle/particles"
      }
    },
    "components": {
      "minecraft:emitter_rate_instant": {
        "num_particles": 1
      },
      "minecraft:emitter_lifetime_once": {
        "active_time": 0.01
      },
      "minecraft:emitter_shape_point": {},
      "minecraft:particle_lifetime_expression": {
        "max_lifetime": 0.6
      },
      "minecraft:particle_initial_speed": 0,
      "minecraft:particle_appearance_billboard": {
        "size": [
          0.12,
          0.12
        ],
        "facing_camera_mode": "rotate_xyz",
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
        "color": [
          0.1,
          0.35,
          1,
          0.9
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
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_tinting\",\"color\",0]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_tinting\",\"color\",1]",
  "[\"particle_effect\",\"components\",\"minecraft:particle_appearance_tinting\",\"color\",2]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["storm_blue.particle","decayed_debug:storm_blue",0.1,0.35,1],
  ["storm_green.particle","decayed_debug:storm_green",0.1,1,0.15],
  ["storm_red.particle","decayed_debug:storm_red",1,0.1,0.1],
  ["storm_yellow.particle","decayed_debug:storm_yellow",1,0.8,0]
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
  for (const p of stale) console.error(`rp-particles-debug: out of date: ${p}`);
  if (stale.length) { console.error("rp-particles-debug: stale. Run: node tools/gen/rp-particles-debug.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-particles-debug: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-particles-debug: wrote ${Object.keys(files).length} files`);
}

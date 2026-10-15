#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-blocks-skull-fires. The ONLY author of Decayed_Reality_BP/blocks/skull_fires/<name>.json.
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/blocks/skull_fires";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

const ROWS = [
  { name: "architect_fire", id: "decayed:architect_fire", color: "#FFFFFF", geo: "geometry.short_fire_block", tex: "architect_fire" },
  { name: "enginner_fire", id: "decayed:enginner_fire", color: "#FF0000", geo: "geometry.short_fire_block", tex: "engineer_fire" },
  { name: "rogue_fire", id: "decayed:rogue_fire", color: "#00FF00", geo: "geometry.short_fire_block", tex: "rogue_fire" },
  { name: "stormed_fire", id: "decayed:stormed_fire", color: "#800080", geo: "geometry.tall_fire_block", tex: "stormed_fire" },
  { name: "warrior_fire", id: "decayed:warrior_fire", color: "#414141", geo: "geometry.short_fire_block", tex: "warrior_fire" }
];

export function build() {
  const out = {};
  for (const row of ROWS) {
    out[`${OUT_DIR}/${row.name}.json`] = {
      "format_version": "1.26.0",
      "minecraft:block": {
        "description": {
          "identifier": row.id
        },
        "components": {
          "minecraft:destructible_by_mining": {
            "seconds_to_destroy": 0.1
          },
          "minecraft:destructible_by_explosion": true,
          "minecraft:friction": 0.4,
          "minecraft:loot": "loot_tables/empty.json",
          "minecraft:map_color": row.color,
          "minecraft:geometry": row.geo,
          "minecraft:light_dampening": 0,
          "minecraft:light_emission": 15,
          "minecraft:collision_box": false,
          "minecraft:selection_box": true,
          "minecraft:tick": {
            "interval_range": [10, 10],
            "looping": true
          },
          "minecraft:destruction_particles": {
            "texture": "air"
          },
          "minecraft:material_instances": {
            "*": {
              "texture": row.tex,
              "ambient_occlusion": false,
              "render_method": "alpha_test",
              "face_dimming": false
            }
          },
          "tag:stone": {},
          "decayed:fire": {},
          "decayed:fire_behavior": {}
        },
        "permutations": []
      }
    };
  }
  return out;
}

const serialize = (doc) => (FORMAT.bom ? "\uFEFF" : "") + JSON.stringify(doc, null, FORMAT.indent).replace(/\n/g, FORMAT.eol) + FORMAT.eol;

const files = build();
if (process.argv.includes("--dump")) {
  process.stdout.write(JSON.stringify(files));
} else if (process.argv.includes("--check")) {
  const stale = Object.entries(files).filter(([p, d]) => {
    if (!fs.existsSync(p)) return true;
    const cur = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
    const exp = serialize(d).replace(/\r\n/g, "\n");
    try {
      return JSON.stringify(JSON.parse(cur)) !== JSON.stringify(JSON.parse(exp));
    } catch {
      return cur !== exp;
    }
  }).map(([p]) => p);
  for (const p of stale) console.error(`bp-blocks-skull-fires: out of date: ${p}`);
  if (stale.length) { console.error("bp-blocks-skull-fires: stale. Run: node tools/gen/bp-blocks-skull-fires.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-blocks-skull-fires: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-blocks-skull-fires: wrote ${Object.keys(files).length} files`);
}

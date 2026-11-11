#!/usr/bin/env node
// GENERATED-FILE AUTHOR: fluid-cauldrons.
// Generates Decayed_Reality_BP/blocks/liquids/*_cauldron.json for all canonical addon fluids.
//   node tools/gen/fluid-cauldrons.mjs           regenerate all outputs
//   node tools/gen/fluid-cauldrons.mjs --check   exit 1 if any output is missing, stale, or extra
//   node tools/gen/fluid-cauldrons.mjs --dump    print generated JSON map to stdout

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_DIR = "Decayed_Reality_BP/blocks/liquids";
const FORMAT_VERSION = "1.26.30";

export const FLUID_CAULDRONS = [
  {
    name: "stormed_blood",
    texture: "decayed_fluid_stormed_blood",
    lightEmission: 0
  },
  {
    name: "liquified_decadence",
    texture: "decayed_fluid_liquified_decadence",
    lightEmission: 0
  },
  {
    name: "stormed_stomach_acid",
    texture: "decayed_fluid_stormed_stomach_acid",
    lightEmission: 9
  }
];

function buildCauldronDoc({ name, texture, lightEmission }) {
  return {
    format_version: FORMAT_VERSION,
    "minecraft:block": {
      description: {
        identifier: `decayed:${name}_cauldron`,
        menu_category: {
          category: "none"
        },
        states: {
          "decayed:level": [1, 2, 3]
        }
      },
      components: {
        "minecraft:collision_box": {
          origin: [-8, 0, -8],
          size: [16, 16, 16]
        },
        "minecraft:selection_box": {
          origin: [-8, 0, -8],
          size: [16, 16, 16]
        },
        "minecraft:light_emission": lightEmission,
        "minecraft:light_dampening": 15,
        "minecraft:precipitation_interactions": {
          precipitation_behavior: "none"
        },
        "minecraft:geometry": {
          identifier: "geometry.decayed.cauldron_custom",
          bone_visibility: {
            level_1: "q.block_state('decayed:level') == 1",
            level_2: "q.block_state('decayed:level') == 2",
            level_3: "q.block_state('decayed:level') == 3"
          }
        },
        "minecraft:material_instances": {
          cauldron_side: {
            texture: "cauldron_side",
            render_method: "alpha_test",
            ambient_occlusion: 1.0
          },
          cauldron_top: {
            texture: "cauldron_top",
            render_method: "alpha_test",
            ambient_occlusion: 1.0
          },
          cauldron_inner: {
            texture: "cauldron_inner",
            render_method: "alpha_test",
            ambient_occlusion: 1.0
          },
          cauldron_bottom: {
            texture: "cauldron_bottom",
            render_method: "alpha_test",
            ambient_occlusion: 1.0
          },
          fluid: {
            texture,
            render_method: "alpha_test",
            ambient_occlusion: 0.0,
            face_dimming: false
          }
        },
        "minecraft:tags": ["minecraft:is_pickaxe_item_destructible"],
        "decayed:fluid_cauldron": {},
        "minecraft:destruction_particles": {
          texture: "cauldron_side"
        },
        "minecraft:destructible_by_mining": {
          seconds_to_destroy: 6.6666666667,
          item_specific_speeds: [
            {
              item: {
                tags: "q.any_tag('minecraft:is_pickaxe')"
              },
              destroy_speed: 2
            }
          ]
        },
        "minecraft:loot": "loot_tables/blocks/decayed_cauldron_drop.json"
      }
    }
  };
}

/** Pure: returns { "<repo-relative path>": blockObject } sorted deterministically. */
export function build() {
  const entries = [...FLUID_CAULDRONS]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((fluid) => [`${OUT_DIR}/${fluid.name}_cauldron.json`, buildCauldronDoc(fluid)]);
  return Object.fromEntries(entries);
}

function serialize(doc) {
  return JSON.stringify(doc, null, 2) + "\n";
}

function listExistingCauldrons() {
  const absDir = path.join(REPO_ROOT, OUT_DIR);
  if (!fs.existsSync(absDir)) return [];
  return fs
    .readdirSync(absDir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith("_cauldron.json"))
    .map((d) => `${OUT_DIR}/${d.name}`)
    .sort();
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const files = build();
  const expectedSet = new Set(Object.keys(files));
  const existing = listExistingCauldrons();

  if (process.argv.includes("--dump")) {
    process.stdout.write(JSON.stringify(files));
  } else if (process.argv.includes("--check")) {
    const stale = [];
    for (const [relPath, doc] of Object.entries(files)) {
      const absPath = path.join(REPO_ROOT, relPath);
      if (!fs.existsSync(absPath) || fs.readFileSync(absPath, "utf8") !== serialize(doc)) {
        stale.push(relPath);
      }
    }
    for (const relPath of existing) {
      if (!expectedSet.has(relPath)) stale.push(relPath);
    }
    for (const p of stale) console.error(`fluid-cauldrons: out of date: ${p}`);
    if (stale.length > 0) {
      console.error("fluid-cauldrons: stale. Run: node tools/gen/fluid-cauldrons.mjs");
      process.exitCode = 1;
    } else {
      console.log(`fluid-cauldrons: ${Object.keys(files).length} files up to date`);
    }
  } else {
    for (const relPath of existing) {
      if (!expectedSet.has(relPath)) {
        fs.rmSync(path.join(REPO_ROOT, relPath), { force: true });
      }
    }
    for (const [relPath, doc] of Object.entries(files)) {
      const absPath = path.join(REPO_ROOT, relPath);
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, serialize(doc), "utf8");
    }
    console.log(`fluid-cauldrons: wrote ${Object.keys(files).length} files`);
  }
}

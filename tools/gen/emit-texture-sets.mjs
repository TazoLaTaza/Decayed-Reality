#!/usr/bin/env node
// GENERATED-FILE AUTHOR: emit-texture-sets. The ONLY author of Decayed_Reality_RP/textures/**/*.texture_set.json.
// Edit DEFAULT_TEXTURE_SETS / CUSTOM_TEXTURE_SETS here, then run this script. Never hand-edit output files.
//   node tools/gen/emit-texture-sets.mjs           regenerate
//   node tools/gen/emit-texture-sets.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
//   node tools/gen/emit-texture-sets.mjs --dump    dump generated files mapping as JSON

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE_DIR = "Decayed_Reality_RP/textures";

/**
 * 112 standard texture sets following default convention:
 * format_version: "1.16.100"
 * minecraft:texture_set: { color: <name>, metalness_emissive_roughness: <name>_mer }
 */
export const DEFAULT_TEXTURE_SETS = [
  "blocks/amulet",
  "blocks/decayed_blocks/decayed_cobblestone/decayed_cobblestone",
  "blocks/decayed_blocks/decayed_foliage/decayed_leaves",
  "blocks/decayed_blocks/decayed_foliage/decayed_mushroom",
  "blocks/decayed_blocks/decayed_foliage/rotted_vine",
  "blocks/decayed_blocks/decayed_ground/decayed_dirt",
  "blocks/decayed_blocks/decayed_ground/decayed_dust_b",
  "blocks/decayed_blocks/decayed_ground/storm_sand",
  "blocks/decayed_blocks/decayed_stone/decayed_stone",
  "blocks/decayed_blocks/decayed_wood/decayed_planks",
  "blocks/decayed_blocks/decayed_wood/log",
  "blocks/decayed_blocks/storm_flesh/bleeding_storm_flesh_block_a",
  "blocks/decayed_blocks/storm_flesh/bleeding_storm_flesh_block_b",
  "blocks/decayed_blocks/storm_flesh/bleeding_storm_flesh_block_c",
  "blocks/decayed_blocks/storm_flesh/bleeding_storm_flesh_block_d",
  "blocks/decayed_blocks/storm_flesh/hardened_storm_flesh",
  "blocks/decayed_blocks/storm_flesh/meat_pillar",
  "blocks/decayed_blocks/storm_flesh/storm_flesh_b",
  "blocks/decayed_blocks/storm_flesh/storm_flesh_c",
  "blocks/decayed_blocks/storm_flesh/storm_flesh_d",
  "blocks/decayed_blocks/storm_flesh/storm_flesh_e",
  "blocks/decayed_blocks/storm_flesh/storm_flesh_f",
  "blocks/decayed_blocks/storm_flesh/storm_flesh_g",
  "blocks/decayed_blocks/withered_foliage/twisted_withered_mushroom",
  "blocks/decayed_blocks/withered_foliage/twisted_withered_mushroom_alt",
  "blocks/decayed_blocks/withered_foliage/withered_bush",
  "blocks/decayed_blocks/withered_foliage/withered_mushroom_block",
  "blocks/decayed_blocks/withered_foliage/withered_mushroom_model",
  "blocks/decayed_blocks/withered_foliage/withering_root_patch",
  "blocks/decayed_blocks/withered_ground/withered_dust_a",
  "blocks/decayed_blocks/withered_ground/withered_dust_c",
  "blocks/decayed_blocks/withered_ground/withered_dust_d",
  "blocks/decayed_blocks/withered_ground/withered_sand_block",
  "blocks/decayed_blocks/withered_slime/withered_slime",
  "blocks/decayed_blocks/withered_tiles/chiseled_withered_tiles",
  "blocks/decayed_blocks/withered_tiles/withered_tiles",
  "blocks/decayed_burned_storm_flesh",
  "blocks/decayed_marilla",
  "blocks/decayed_storm_blood",
  "blocks/endertown_party_lamp_on",
  "blocks/important_blocks/Obj_heartRedstoneA",
  "blocks/important_blocks/enchantment_book",
  "blocks/important_blocks/obj_bombF",
  "blocks/obj_tntSuperA",
  "blocks/obj_tntSuperA_heartbeat",
  "blocks/storymode/decayed_ivor_command_potion",
  "blocks/storymode/decayed_mcsm_window10_on",
  "blocks/storymode/decayed_mcsm_window11_on",
  "blocks/storymode/decayed_mcsm_window1_on",
  "blocks/storymode/decayed_mcsm_window2_on",
  "blocks/storymode/decayed_mcsm_window3_on",
  "blocks/storymode/decayed_mcsm_window4_on",
  "blocks/storymode/decayed_mcsm_window5_on",
  "blocks/storymode/decayed_mcsm_window6_on",
  "blocks/storymode/decayed_mcsm_window7_on",
  "blocks/storymode/decayed_mcsm_window8_on",
  "blocks/storymode/decayed_mcsm_window9_on",
  "dynamic/amulet/amulet",
  "dynamic/amulet/glare",
  "dynamic/decayed_powered_flint_and_steel",
  "dynamic/decayed_ultimate_axe",
  "dynamic/decayed_ultimate_hoe",
  "dynamic/decayed_ultimate_pickaxe",
  "dynamic/decayed_ultimate_shovel",
  "dynamic/decayed_ultimate_sword",
  "dynamic/ellegards_relic",
  "dynamic/gabriels_relic",
  "dynamic/magnus_relic",
  "dynamic/sorens_relic",
  "entity/flaming_wither_skull/architect_wither_skull",
  "entity/flaming_wither_skull/enginner_wither_skull",
  "entity/flaming_wither_skull/rogue_wither_skull",
  "entity/flaming_wither_skull/tormented_wither_skull",
  "entity/flaming_wither_skull/warrior_wither_skull",
  "entity/flaming_wither_skull/wither_skull",
  "entity/formidibomb/obj_bombF",
  "entity/storm_flesh/flesh_cluster",
  "entity/wither_admin/command_block_glow",
  "entity/wither_admin/wither_admin",
  "entity/wither_storm_body/devour_wither_storm_day",
  "entity/wither_storm_body/pulse_1",
  "entity/wither_storm_body/vortex",
  "entity/wither_storm_body/wither_storm_day",
  "entity/wither_storm_body/wither_storm_emissive",
  "entity/wither_storm_body/wither_storm_night",
  "entity/wither_storm_head/beam",
  "entity/wither_storm_head/wither_storm_head_night",
  "items/adamantium_upgrade",
  "items/architect_flint_and_steel",
  "items/dragonsbane_upgrade",
  "items/elixir",
  "items/ender_defender_upgrade",
  "items/engineer_flint_and_steel",
  "items/flint_and_steel_powered",
  "items/golden_goliath_upgrade",
  "items/infinity_shield_upgrade",
  "items/ivors_potion",
  "items/redstone_riot_upgrade",
  "items/rogue_flint_and_steel",
  "items/star_shield_upgrade",
  "items/stormed_flint_and_steel",
  "items/swordbreaker_upgrade",
  "items/warrior_flint_and_steel",
  "items/wither_storm_star",
  "models/armor/star_shield",
  "particle/Enderman_halo",
  "particle/break",
  "particle/falling_debris",
  "particle/glow",
  "particle/implosion_dust",
  "particle/particles",
  "particle/shockwave"
];

/**
 * 31 texture sets with custom properties (subsurface, custom mer name, heightmap, or format_version 1.21.30).
 */
export const CUSTOM_TEXTURE_SETS = [
  {
    "id": "blocks/decayed_blocks/storm_flesh/flesh_skele",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "flesh_skele",
      "metalness_emissive_roughness_subsurface": "flesh_skele_mers"
    }
  },
  {
    "id": "blocks/decayed_blocks/storm_flesh/flesh_zomb",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "flesh_zomb",
      "metalness_emissive_roughness_subsurface": "flesh_zomb_mers"
    }
  },
  {
    "id": "blocks/decayed_blocks/storm_flesh/storm_flesh_a",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "storm_flesh_a"
    }
  },
  {
    "id": "blocks/decayed_blocks/withered_foliage/withered_jack_o_lantern",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "withered_jack_o_lantern",
      "metalness_emissive_roughness_subsurface": "withered_jack_o_lantern_mers"
    }
  },
  {
    "id": "blocks/decayed_blocks/withered_foliage/withered_mushroom",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "withered_mushroom",
      "metalness_emissive_roughness_subsurface": "withered_mushroom_mers"
    }
  },
  {
    "id": "blocks/decayed_blocks/withered_utility/withered_torch",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "withered_torch",
      "metalness_emissive_roughness_subsurface": "withered_torch_mers"
    }
  },
  {
    "id": "blocks/important_blocks/command_block_block",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "command_block_block",
      "metalness_emissive_roughness": "command_block_block_mer",
      "heightmap": "command_block_block_height"
    }
  },
  {
    "id": "blocks/storymode/misc_fake_diamond_block",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "misc_fake_diamond_block",
      "metalness_emissive_roughness": "misc_fake_diamond_block_mer",
      "heightmap": "misc_fake_diamond_block_height"
    }
  },
  {
    "id": "blocks/storymode/misc_fake_iron_block",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "misc_fake_iron_block",
      "metalness_emissive_roughness": "misc_fake_iron_block_mer",
      "heightmap": "misc_fake_iron_block_height"
    }
  },
  {
    "id": "blocks/storymode/misc_fake_redstone_block",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "misc_fake_redstone_block",
      "metalness_emissive_roughness": "misc_fake_redstone_block_mer",
      "heightmap": "misc_fake_redstone_block_height"
    }
  },
  {
    "id": "blocks/wither_skulls/architect_fire",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "architect_fire",
      "metalness_emissive_roughness": "fire_mer"
    }
  },
  {
    "id": "blocks/wither_skulls/engineer_fire",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "engineer_fire",
      "metalness_emissive_roughness": "fire_mer"
    }
  },
  {
    "id": "blocks/wither_skulls/rogue_fire",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "rogue_fire",
      "metalness_emissive_roughness": "fire_mer"
    }
  },
  {
    "id": "blocks/wither_skulls/stormed_fire",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "stormed_fire",
      "metalness_emissive_roughness": "fire_mer"
    }
  },
  {
    "id": "blocks/wither_skulls/warrior_fire",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "warrior_fire",
      "metalness_emissive_roughness": "fire_mer"
    }
  },
  {
    "id": "dynamic/amulet/blue_glare",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "blue_glare",
      "metalness_emissive_roughness": "amulet_glare_mer"
    }
  },
  {
    "id": "dynamic/amulet/cyan_glare",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "cyan_glare",
      "metalness_emissive_roughness": "amulet_glare_mer"
    }
  },
  {
    "id": "dynamic/amulet/red_glare",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "red_glare",
      "metalness_emissive_roughness": "amulet_glare_mer"
    }
  },
  {
    "id": "dynamic/amulet/white_glare",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "white_glare",
      "metalness_emissive_roughness": "amulet_glare_mer"
    }
  },
  {
    "id": "dynamic/command_star",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "command_star",
      "metalness_emissive_roughness": "star_mer"
    }
  },
  {
    "id": "dynamic/wither_storm_star",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "wither_storm_star",
      "metalness_emissive_roughness": "star_mer"
    }
  },
  {
    "id": "entity/wither_storm_body/devour_wither_storm_night",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "devour_wither_storm_night",
      "metalness_emissive_roughness": "wither_storm_emissive_mer"
    }
  },
  {
    "id": "entity/wither_storm_body/wither_storm_pulsate",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "devour_wither_storm_pulsate",
      "metalness_emissive_roughness": "wither_storm_emissive_mer"
    }
  },
  {
    "id": "entity/wither_storm_body/wither_storm_reactivate",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "devour_wither_storm_reactivate",
      "metalness_emissive_roughness": "wither_storm_emissive_mer"
    }
  },
  {
    "id": "entity/wither_storm_head/wither_storm_head_day",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "wither_storm_head_day",
      "metalness_emissive_roughness": "wither_storm_head_mer"
    }
  },
  {
    "id": "entity/wither_storm_head/wither_storm_head_emissive",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "wither_storm_head_emissive",
      "metalness_emissive_roughness": "wither_storm_head_mer"
    }
  },
  {
    "id": "entity/wither_storm_head/wither_storm_head_emissive_devour",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "wither_storm_head_emissive_devour",
      "metalness_emissive_roughness": "wither_storm_head_mer"
    }
  },
  {
    "id": "items/decayed_decayed_dust",
    "format_version": "1.16.100",
    "texture_set": {
      "color": "decayed_decayed_dust",
      "metalness_emissive_roughness": "decayed_withered_dust_mer"
    }
  },
  {
    "id": "misc/glare",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "glare",
      "metalness_emissive_roughness": "glare_mer"
    }
  },
  {
    "id": "particle/beams",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "beams",
      "metalness_emissive_roughness": "beams_mer"
    }
  },
  {
    "id": "particle/command_glowing",
    "format_version": "1.21.30",
    "texture_set": {
      "color": "command_glowing",
      "metalness_emissive_roughness": "command_glowing_mer"
    }
  }
];

export function build() {
  const out = {};
  for (const rel of DEFAULT_TEXTURE_SETS) {
    const filename = path.posix.basename(rel);
    const filePath = BASE_DIR + "/" + rel + ".texture_set.json";
    out[filePath] = {
      format_version: "1.16.100",
      "minecraft:texture_set": {
        color: filename,
        metalness_emissive_roughness: filename + "_mer"
      }
    };
  }
  for (const item of CUSTOM_TEXTURE_SETS) {
    const filePath = BASE_DIR + "/" + item.id + ".texture_set.json";
    out[filePath] = {
      format_version: item.format_version,
      "minecraft:texture_set": item.texture_set
    };
  }
  return out;
}

export const serialize = (doc) => JSON.stringify(doc, null, "\t").replace(/\n/g, "\r\n");

const isMain = process.argv[1] && (
  process.argv[1].endsWith("emit-texture-sets.mjs") ||
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
);

if (isMain) {
  const files = build();

  if (process.argv.includes("--dump")) {
    process.stdout.write(JSON.stringify(files));
  } else if (process.argv.includes("--check")) {
    let staleCount = 0;
    for (const [filePath, doc] of Object.entries(files)) {
      if (!fs.existsSync(filePath)) {
        console.error("emit-texture-sets: missing file: " + filePath);
        staleCount++;
        continue;
      }
      const diskContent = fs.readFileSync(filePath, "utf8");
      const expected = serialize(doc);
      if (diskContent !== expected) {
        console.error("emit-texture-sets: out of date: " + filePath);
        staleCount++;
      }
    }
    if (staleCount > 0) {
      console.error("emit-texture-sets: " + staleCount + " files stale. Run: node tools/gen/emit-texture-sets.mjs");
      process.exitCode = 1;
    } else {
      console.log("emit-texture-sets: " + Object.keys(files).length + " files up to date");
      process.exitCode = 0;
    }
  } else {
    let writtenCount = 0;
    for (const [filePath, doc] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, serialize(doc));
      writtenCount++;
    }
    console.log("emit-texture-sets: wrote " + writtenCount + " files");
  }
}

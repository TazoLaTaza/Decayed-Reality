#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-blocks-endertown. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/endertown/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-blocks-endertown.mjs           regenerate
//   node tools/gen/loot-blocks-endertown.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 95 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/endertown";
const FORMAT = { indent: 4, eol: "\r\n", bom: false };

/** Everything every file shares. */
const TEMPLATE = {
  "format_version": "1.21.40",
  "pools": [
    {
      "rolls": 1,
      "entries": [
        {
          "type": "item",
          "name": "decayed:burned_storm_flesh"
        }
      ]
    }
  ]
};

/** Values built from the file name: "{name}" is replaced by the row's name. Keys are JSON paths. */
const DERIVED = {};

/** Per-file values that are not derivable from the name. Columns: name, then these paths. */
const COLUMNS = [
  "[\"pools\",0,\"entries\",0,\"name\"]"
];

/** One row per output file. Add a row to add a file. */
const ROWS = [
  ["decayed_burned_storm_flesh","decayed:burned_storm_flesh"],
  ["decayed_endertown_door_a","decayed:endertown_door_a"],
  ["decayed_endertown_door_b","decayed:endertown_door_b"],
  ["decayed_endertown_door_c","decayed:endertown_door_c"],
  ["decayed_endertown_door_d","decayed:endertown_door_d"],
  ["decayed_endertown_door_e","decayed:endertown_door_e"],
  ["decayed_endertown_door_f","decayed:endertown_door_f"],
  ["decayed_endertown_door_g","decayed:endertown_door_g"],
  ["decayed_endertown_door_h","decayed:endertown_door_h"],
  ["decayed_endertown_door_i","decayed:endertown_door_i"],
  ["decayed_marilla","decayed:marilla"],
  ["decayed_mcsm_window1","decayed:mcsm_window1"],
  ["decayed_mcsm_window10","decayed:mcsm_window10"],
  ["decayed_mcsm_window10_on","decayed:mcsm_window10_on"],
  ["decayed_mcsm_window11","decayed:mcsm_window11"],
  ["decayed_mcsm_window11_on","decayed:mcsm_window11_on"],
  ["decayed_mcsm_window1_on","decayed:mcsm_window1_on"],
  ["decayed_mcsm_window2","decayed:mcsm_window2"],
  ["decayed_mcsm_window2_on","decayed:mcsm_window2_on"],
  ["decayed_mcsm_window3","decayed:mcsm_window3"],
  ["decayed_mcsm_window3_on","decayed:mcsm_window3_on"],
  ["decayed_mcsm_window4","decayed:mcsm_window4"],
  ["decayed_mcsm_window4_on","decayed:mcsm_window4_on"],
  ["decayed_mcsm_window5","decayed:mcsm_window5"],
  ["decayed_mcsm_window5_on","decayed:mcsm_window5_on"],
  ["decayed_mcsm_window6","decayed:mcsm_window6"],
  ["decayed_mcsm_window6_on","decayed:mcsm_window6_on"],
  ["decayed_mcsm_window7","decayed:mcsm_window7"],
  ["decayed_mcsm_window7_on","decayed:mcsm_window7_on"],
  ["decayed_mcsm_window8","decayed:mcsm_window8"],
  ["decayed_mcsm_window8_on","decayed:mcsm_window8_on"],
  ["decayed_mcsm_window9","decayed:mcsm_window9"],
  ["decayed_mcsm_window9_on","decayed:mcsm_window9_on"],
  ["decayed_mcsm_window_a_splitted","decayed:mcsm_window_a_splitted"],
  ["decayed_mcsm_window_a_splitted_on","decayed:mcsm_window_a_splitted_on"],
  ["decayed_mcsm_window_e_splitted","decayed:mcsm_window_e_splitted"],
  ["decayed_mcsm_window_e_splitted_on","decayed:mcsm_window_e_splitted_on"],
  ["decayed_mcsm_window_f_splitted","decayed:mcsm_window_f_splitted"],
  ["decayed_mcsm_window_f_splitted_on","decayed:mcsm_window_f_splitted_on"],
  ["decayed_mcsm_window_j_splitted","decayed:mcsm_window_j_splitted"],
  ["decayed_mcsm_window_j_splitted_on","decayed:mcsm_window_j_splitted_on"],
  ["decayed_party_lamp_off","decayed:party_lamp_off"],
  ["endertown_asphalt","decayed:asphalt"],
  ["endertown_blueish_smooth_double_slab","decayed:blueish_smooth_double_slab"],
  ["endertown_brown_bricks","decayed:brown_bricks"],
  ["endertown_brown_concrete_wall_pattern","decayed:brown_concrete_wall_pattern"],
  ["endertown_classic_andesite","decayed:classic_andesite"],
  ["endertown_classic_endstone","decayed:classic_endstone"],
  ["endertown_classic_gravel","decayed:classic_gravel"],
  ["endertown_classic_quartz","decayed:classic_quartz"],
  ["endertown_cyan_wall_pattern","decayed:cyan_wall_pattern"],
  ["endertown_dark_cyan_smooth_double_slab","decayed:dark_cyan_smooth_double_slab"],
  ["endertown_dark_gray_smooth_double_slab","decayed:dark_gray_smooth_double_slab"],
  ["endertown_dark_gray_stone_double_slab","decayed:dark_gray_stone_double_slab"],
  ["endertown_dark_gray_wall_pattern","decayed:dark_gray_wall_pattern"],
  ["endertown_dark_green_smooth_double_slab","decayed:dark_green_smooth_double_slab"],
  ["endertown_dark_green_wall_pattern","decayed:dark_green_wall_pattern"],
  ["endertown_dark_red_smooth_double_slab","decayed:dark_red_smooth_double_slab"],
  ["endertown_dark_red_wall_pattern","decayed:dark_red_wall_pattern"],
  ["endertown_dark_sandstone_wall_pattern","decayed:dark_sandstone_wall_pattern"],
  ["endertown_floor_confetti","decayed:floor_confetti"],
  ["endertown_gray_bricks","decayed:gray_bricks"],
  ["endertown_grayish_smooth_double_slab","decayed:grayish_smooth_double_slab"],
  ["endertown_green_bricks","decayed:green_bricks"],
  ["endertown_green_wall_pattern","decayed:green_wall_pattern"],
  ["endertown_greenish_stone_bricks","decayed:greenish_stone_bricks"],
  ["endertown_light_cyan_wall_pattern","decayed:light_cyan_wall_pattern"],
  ["endertown_light_gray_bricks","decayed:light_gray_bricks"],
  ["endertown_light_gray_polished_andesite_wall_pattern","decayed:light_gray_polished_andesite_wall_pattern"],
  ["endertown_light_gray_smooth_double_slab","decayed:light_gray_smooth_double_slab"],
  ["endertown_light_sandstone_wall_pattern","decayed:light_sandstone_wall_pattern"],
  ["endertown_light_tan_wall_pattern","decayed:light_tan_wall_pattern"],
  ["endertown_lightblue_wall_pattern","decayed:lightblue_wall_pattern"],
  ["endertown_lightgray_wall_pattern","decayed:lightgray_wall_pattern"],
  ["endertown_newspaper_a","decayed:newspaper_a"],
  ["endertown_newspaper_b","decayed:newspaper_b"],
  ["endertown_newspaper_c","decayed:newspaper_c"],
  ["endertown_newspaper_d","decayed:newspaper_d"],
  ["endertown_orangeish_stone","decayed:orangeish_stone"],
  ["endertown_orangeish_stone_bricks","decayed:orangeish_stone_bricks"],
  ["endertown_party_lamp_on","decayed:party_lamp_on"],
  ["endertown_polished_andesite_wall_pattern","decayed:polished_andesite_wall_pattern"],
  ["endertown_red_bricks","decayed:red_bricks"],
  ["endertown_sidewalk","decayed:sidewalk"],
  ["endertown_smooth_grayish_cyan_andesite_wall_pattern","decayed:smooth_grayish_cyan_andesite_wall_pattern"],
  ["endertown_tan_polished_andesite_wall_pattern","decayed:tan_polished_andesite_wall_pattern"],
  ["endertown_tan_stone_bricks","decayed:tan_stone_bricks"],
  ["endertown_white_bricks","decayed:white_bricks"],
  ["endertown_white_smooth_double_slab","decayed:white_smooth_double_slab"],
  ["endertown_white_wall_pattern","decayed:white_wall_pattern"],
  ["endertown_yellow_bricks","decayed:yellow_bricks"],
  ["endertown_yellow_wall_pattern","decayed:yellow_wall_pattern"],
  ["endertown_yellowish_stone","decayed:yellowish_stone"],
  ["jukebox","moremusicdiscs:jukebox"],
  ["wither_jukebox","decayed:withered_jukebox"]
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
  for (const p of stale) console.error(`loot-blocks-endertown: out of date: ${p}`);
  if (stale.length) { console.error("loot-blocks-endertown: stale. Run: node tools/gen/loot-blocks-endertown.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-blocks-endertown: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-blocks-endertown: wrote ${Object.keys(files).length} files`);
}

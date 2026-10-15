#!/usr/bin/env node
// GENERATED-FILE AUTHOR: loot-banners-tall. The ONLY author of Decayed_Reality_BP/loot_tables/blocks/banners/tall/<name>.json for the names in ROWS.
// Edit TEMPLATE / DERIVED / ROWS here, then run this script. Never hand-edit the output files.
//   node tools/gen/loot-banners-tall.mjs           regenerate
//   node tools/gen/loot-banners-tall.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
// Created by genkit.mjs adopt from 134 hand-authored files (proven equal before they were replaced).
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/loot_tables/blocks/banners/tall";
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
          "name": "decayed_banners:tall_banner_1"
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
  ["decayed_banners_tall_banner_1","decayed_banners:tall_banner_1"],
  ["decayed_banners_tall_banner_10","decayed_banners:tall_banner_10"],
  ["decayed_banners_tall_banner_100","decayed_banners:tall_banner_100"],
  ["decayed_banners_tall_banner_101","decayed_banners:tall_banner_101"],
  ["decayed_banners_tall_banner_102","decayed_banners:tall_banner_102"],
  ["decayed_banners_tall_banner_103","decayed_banners:tall_banner_103"],
  ["decayed_banners_tall_banner_104","decayed_banners:tall_banner_104"],
  ["decayed_banners_tall_banner_105","decayed_banners:tall_banner_105"],
  ["decayed_banners_tall_banner_106","decayed_banners:tall_banner_106"],
  ["decayed_banners_tall_banner_107","decayed_banners:tall_banner_107"],
  ["decayed_banners_tall_banner_108","decayed_banners:tall_banner_108"],
  ["decayed_banners_tall_banner_110","decayed_banners:tall_banner_110"],
  ["decayed_banners_tall_banner_111","decayed_banners:tall_banner_111"],
  ["decayed_banners_tall_banner_112","decayed_banners:tall_banner_112"],
  ["decayed_banners_tall_banner_113","decayed_banners:tall_banner_113"],
  ["decayed_banners_tall_banner_114","decayed_banners:tall_banner_114"],
  ["decayed_banners_tall_banner_115","decayed_banners:tall_banner_115"],
  ["decayed_banners_tall_banner_116","decayed_banners:tall_banner_116"],
  ["decayed_banners_tall_banner_117","decayed_banners:tall_banner_117"],
  ["decayed_banners_tall_banner_118","decayed_banners:tall_banner_118"],
  ["decayed_banners_tall_banner_119","decayed_banners:tall_banner_119"],
  ["decayed_banners_tall_banner_12","decayed_banners:tall_banner_12"],
  ["decayed_banners_tall_banner_120","decayed_banners:tall_banner_120"],
  ["decayed_banners_tall_banner_121","decayed_banners:tall_banner_121"],
  ["decayed_banners_tall_banner_122","decayed_banners:tall_banner_122"],
  ["decayed_banners_tall_banner_123","decayed_banners:tall_banner_123"],
  ["decayed_banners_tall_banner_124","decayed_banners:tall_banner_124"],
  ["decayed_banners_tall_banner_125","decayed_banners:tall_banner_125"],
  ["decayed_banners_tall_banner_126","decayed_banners:tall_banner_126"],
  ["decayed_banners_tall_banner_127","decayed_banners:tall_banner_127"],
  ["decayed_banners_tall_banner_128","decayed_banners:tall_banner_128"],
  ["decayed_banners_tall_banner_129","decayed_banners:tall_banner_129"],
  ["decayed_banners_tall_banner_13","decayed_banners:tall_banner_13"],
  ["decayed_banners_tall_banner_130","decayed_banners:tall_banner_130"],
  ["decayed_banners_tall_banner_131","decayed_banners:tall_banner_131"],
  ["decayed_banners_tall_banner_132","decayed_banners:tall_banner_132"],
  ["decayed_banners_tall_banner_133","decayed_banners:tall_banner_133"],
  ["decayed_banners_tall_banner_134","decayed_banners:tall_banner_134"],
  ["decayed_banners_tall_banner_135","decayed_banners:tall_banner_135"],
  ["decayed_banners_tall_banner_136","decayed_banners:tall_banner_136"],
  ["decayed_banners_tall_banner_137","decayed_banners:tall_banner_137"],
  ["decayed_banners_tall_banner_14","decayed_banners:tall_banner_14"],
  ["decayed_banners_tall_banner_15","decayed_banners:tall_banner_15"],
  ["decayed_banners_tall_banner_16","decayed_banners:tall_banner_16"],
  ["decayed_banners_tall_banner_17","decayed_banners:tall_banner_17"],
  ["decayed_banners_tall_banner_18","decayed_banners:tall_banner_18"],
  ["decayed_banners_tall_banner_19","decayed_banners:tall_banner_19"],
  ["decayed_banners_tall_banner_2","decayed_banners:tall_banner_2"],
  ["decayed_banners_tall_banner_20","decayed_banners:tall_banner_20"],
  ["decayed_banners_tall_banner_21","decayed_banners:tall_banner_21"],
  ["decayed_banners_tall_banner_22","decayed_banners:tall_banner_22"],
  ["decayed_banners_tall_banner_23","decayed_banners:tall_banner_23"],
  ["decayed_banners_tall_banner_24","decayed_banners:tall_banner_24"],
  ["decayed_banners_tall_banner_25","decayed_banners:tall_banner_25"],
  ["decayed_banners_tall_banner_26","decayed_banners:tall_banner_26"],
  ["decayed_banners_tall_banner_27","decayed_banners:tall_banner_27"],
  ["decayed_banners_tall_banner_28","decayed_banners:tall_banner_28"],
  ["decayed_banners_tall_banner_29","decayed_banners:tall_banner_29"],
  ["decayed_banners_tall_banner_3","decayed_banners:tall_banner_3"],
  ["decayed_banners_tall_banner_30","decayed_banners:tall_banner_30"],
  ["decayed_banners_tall_banner_31","decayed_banners:tall_banner_31"],
  ["decayed_banners_tall_banner_32","decayed_banners:tall_banner_32"],
  ["decayed_banners_tall_banner_33","decayed_banners:tall_banner_33"],
  ["decayed_banners_tall_banner_34","decayed_banners:tall_banner_34"],
  ["decayed_banners_tall_banner_35","decayed_banners:tall_banner_35"],
  ["decayed_banners_tall_banner_36","decayed_banners:tall_banner_36"],
  ["decayed_banners_tall_banner_37","decayed_banners:tall_banner_37"],
  ["decayed_banners_tall_banner_38","decayed_banners:tall_banner_38"],
  ["decayed_banners_tall_banner_39","decayed_banners:tall_banner_39"],
  ["decayed_banners_tall_banner_4","decayed_banners:tall_banner_4"],
  ["decayed_banners_tall_banner_40","decayed_banners:tall_banner_40"],
  ["decayed_banners_tall_banner_41","decayed_banners:tall_banner_41"],
  ["decayed_banners_tall_banner_42","decayed_banners:tall_banner_42"],
  ["decayed_banners_tall_banner_43","decayed_banners:tall_banner_43"],
  ["decayed_banners_tall_banner_44","decayed_banners:tall_banner_44"],
  ["decayed_banners_tall_banner_45","decayed_banners:tall_banner_45"],
  ["decayed_banners_tall_banner_46","decayed_banners:tall_banner_46"],
  ["decayed_banners_tall_banner_47","decayed_banners:tall_banner_47"],
  ["decayed_banners_tall_banner_48","decayed_banners:tall_banner_48"],
  ["decayed_banners_tall_banner_49","decayed_banners:tall_banner_49"],
  ["decayed_banners_tall_banner_5","decayed_banners:tall_banner_5"],
  ["decayed_banners_tall_banner_50","decayed_banners:tall_banner_50"],
  ["decayed_banners_tall_banner_51","decayed_banners:tall_banner_51"],
  ["decayed_banners_tall_banner_52","decayed_banners:tall_banner_52"],
  ["decayed_banners_tall_banner_53","decayed_banners:tall_banner_53"],
  ["decayed_banners_tall_banner_54","decayed_banners:tall_banner_54"],
  ["decayed_banners_tall_banner_55","decayed_banners:tall_banner_55"],
  ["decayed_banners_tall_banner_56","decayed_banners:tall_banner_56"],
  ["decayed_banners_tall_banner_57","decayed_banners:tall_banner_57"],
  ["decayed_banners_tall_banner_58","decayed_banners:tall_banner_58"],
  ["decayed_banners_tall_banner_59","decayed_banners:tall_banner_59"],
  ["decayed_banners_tall_banner_6","decayed_banners:tall_banner_6"],
  ["decayed_banners_tall_banner_60","decayed_banners:tall_banner_60"],
  ["decayed_banners_tall_banner_61","decayed_banners:tall_banner_61"],
  ["decayed_banners_tall_banner_62","decayed_banners:tall_banner_62"],
  ["decayed_banners_tall_banner_63","decayed_banners:tall_banner_63"],
  ["decayed_banners_tall_banner_64","decayed_banners:tall_banner_64"],
  ["decayed_banners_tall_banner_65","decayed_banners:tall_banner_65"],
  ["decayed_banners_tall_banner_66","decayed_banners:tall_banner_66"],
  ["decayed_banners_tall_banner_67","decayed_banners:tall_banner_67"],
  ["decayed_banners_tall_banner_68","decayed_banners:tall_banner_68"],
  ["decayed_banners_tall_banner_69","decayed_banners:tall_banner_69"],
  ["decayed_banners_tall_banner_7","decayed_banners:tall_banner_7"],
  ["decayed_banners_tall_banner_71","decayed_banners:tall_banner_71"],
  ["decayed_banners_tall_banner_72","decayed_banners:tall_banner_72"],
  ["decayed_banners_tall_banner_73","decayed_banners:tall_banner_73"],
  ["decayed_banners_tall_banner_74","decayed_banners:tall_banner_74"],
  ["decayed_banners_tall_banner_75","decayed_banners:tall_banner_75"],
  ["decayed_banners_tall_banner_76","decayed_banners:tall_banner_76"],
  ["decayed_banners_tall_banner_77","decayed_banners:tall_banner_77"],
  ["decayed_banners_tall_banner_78","decayed_banners:tall_banner_78"],
  ["decayed_banners_tall_banner_79","decayed_banners:tall_banner_79"],
  ["decayed_banners_tall_banner_8","decayed_banners:tall_banner_8"],
  ["decayed_banners_tall_banner_80","decayed_banners:tall_banner_80"],
  ["decayed_banners_tall_banner_81","decayed_banners:tall_banner_81"],
  ["decayed_banners_tall_banner_82","decayed_banners:tall_banner_82"],
  ["decayed_banners_tall_banner_83","decayed_banners:tall_banner_83"],
  ["decayed_banners_tall_banner_84","decayed_banners:tall_banner_84"],
  ["decayed_banners_tall_banner_85","decayed_banners:tall_banner_85"],
  ["decayed_banners_tall_banner_86","decayed_banners:tall_banner_86"],
  ["decayed_banners_tall_banner_87","decayed_banners:tall_banner_87"],
  ["decayed_banners_tall_banner_88","decayed_banners:tall_banner_88"],
  ["decayed_banners_tall_banner_89","decayed_banners:tall_banner_89"],
  ["decayed_banners_tall_banner_9","decayed_banners:tall_banner_9"],
  ["decayed_banners_tall_banner_90","decayed_banners:tall_banner_90"],
  ["decayed_banners_tall_banner_91","decayed_banners:tall_banner_91"],
  ["decayed_banners_tall_banner_92","decayed_banners:tall_banner_92"],
  ["decayed_banners_tall_banner_93","decayed_banners:tall_banner_93"],
  ["decayed_banners_tall_banner_94","decayed_banners:tall_banner_94"],
  ["decayed_banners_tall_banner_95","decayed_banners:tall_banner_95"],
  ["decayed_banners_tall_banner_96","decayed_banners:tall_banner_96"],
  ["decayed_banners_tall_banner_97","decayed_banners:tall_banner_97"],
  ["decayed_banners_tall_banner_98","decayed_banners:tall_banner_98"],
  ["decayed_banners_tall_banner_99","decayed_banners:tall_banner_99"]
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
  for (const p of stale) console.error(`loot-banners-tall: out of date: ${p}`);
  if (stale.length) { console.error("loot-banners-tall: stale. Run: node tools/gen/loot-banners-tall.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`loot-banners-tall: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`loot-banners-tall: wrote ${Object.keys(files).length} files`);
}

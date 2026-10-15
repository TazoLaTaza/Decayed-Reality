#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-storymode-render-controllers. The ONLY author of Decayed_Reality_RP/render_controllers/storymode/<name>.json.
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_RP/render_controllers/storymode";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

const NAMES = [
  "giant_enderman",
  "giant_ghast",
  "giant_magma_golem",
  "icy_ender_creeper",
  "magma_golem",
  "oversource",
  "prison_golem",
  "spider_creeper"
];

export function build() {
  const out = {};
  for (const name of NAMES) {
    out[`${OUT_DIR}/${name}.json`] = {
      "format_version": "1.8.0",
      "render_controllers": {
        [`controller.render.${name}`]: {
          "geometry": "geometry.default",
          "materials": [
            {
              "*": "material.default"
            }
          ],
          "textures": [
            "texture.default"
          ]
        }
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
  for (const p of stale) console.error(`rp-storymode-render-controllers: out of date: ${p}`);
  if (stale.length) { console.error("rp-storymode-render-controllers: stale. Run: node tools/gen/rp-storymode-render-controllers.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`rp-storymode-render-controllers: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`rp-storymode-render-controllers: wrote ${Object.keys(files).length} files`);
}

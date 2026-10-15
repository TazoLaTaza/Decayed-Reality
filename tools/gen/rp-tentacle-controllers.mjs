#!/usr/bin/env node
// GENERATED-FILE AUTHOR: rp-tentacle-controllers. The ONLY author of Decayed_Reality_RP/animation_controllers/wither_storm/tentacles/<name>.json.
// Edit tools/gen/storm/fixtures/tentacle-controllers.json, then run this script. Never hand-edit output files.
//   node tools/gen/rp-tentacle-controllers.mjs           regenerate
//   node tools/gen/rp-tentacle-controllers.mjs --check   exit 1 if a committed output is stale (CI / pre-commit)
//   node tools/gen/rp-tentacle-controllers.mjs --dump    dump generated files mapping as JSON

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURE_PATH = "tools/gen/storm/fixtures/tentacle-controllers.json";
const OUT_DIR = "Decayed_Reality_RP/animation_controllers/wither_storm/tentacles";

export function build() {
  const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf8"));
  const out = {};
  for (const [channel, doc] of Object.entries(fixture)) {
    out[`${OUT_DIR}/${channel}.json`] = doc;
  }
  return out;
}

export const serialize = (doc) => JSON.stringify(doc, null, 2) + "\n";

const isMain = process.argv[1] && (
  process.argv[1].endsWith("rp-tentacle-controllers.mjs") ||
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
        console.error("rp-tentacle-controllers: missing file: " + filePath);
        staleCount++;
        continue;
      }
      const diskContent = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
      const expected = serialize(doc).replace(/\r\n/g, "\n");
      if (diskContent !== expected) {
        console.error("rp-tentacle-controllers: out of date: " + filePath);
        staleCount++;
      }
    }
    if (staleCount > 0) {
      console.error(`rp-tentacle-controllers: ${staleCount} files stale. Run: node tools/gen/rp-tentacle-controllers.mjs`);
      process.exitCode = 1;
    } else {
      console.log(`rp-tentacle-controllers: ${Object.keys(files).length} files up to date`);
      process.exitCode = 0;
    }
  } else {
    let writtenCount = 0;
    for (const [filePath, doc] of Object.entries(files)) {
      const expected = serialize(doc);
      if (fs.existsSync(filePath)) {
        const diskContent = fs.readFileSync(filePath, "utf8");
        if (diskContent.replace(/\r\n/g, "\n") === expected.replace(/\r\n/g, "\n")) {
          continue;
        }
      }
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, expected);
      writtenCount++;
    }
    console.log(`rp-tentacle-controllers: wrote ${writtenCount} files`);
  }
}

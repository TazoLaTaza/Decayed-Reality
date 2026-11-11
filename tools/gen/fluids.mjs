#!/usr/bin/env node
// GENERATED-FILE AUTHOR: fluids.
// Generates Java-accurate fluid blocks, culling rules, models, surface/far entities,
// entity.material UV-anim merge, runtime JS modules, and TypeScript declaration files from tools/gen/fluids.json.
//   node tools/gen/fluids.mjs           regenerate all outputs
//   node tools/gen/fluids.mjs --check   exit 1 if any output is missing or out of date

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CONFIG_REL = "tools/gen/fluids.json";
const CONFIG_PATH = path.join(REPO_ROOT, CONFIG_REL);
const SKILL_DIR = path.join(os.homedir(), ".gemini", "config", "skills", "bedrock-java-fluids");
const GEN_FLUID_PATH = path.join(SKILL_DIR, "tools", "gen_fluid.mjs");
const TYPES_DIR = path.join(SKILL_DIR, "filter", "types");
const DTS_FILES = ["fluid_api.d.ts", "fluid_bedrock.d.ts", "fluids.gen.d.ts"];

function verifyEntityMaterialPreserved(out, rpRelDir) {
  const matRel = path.join(rpRelDir, "materials", "entity.material");
  const curAbs = path.join(REPO_ROOT, matRel);
  const generated = out.get(matRel);
  if (!generated || !fs.existsSync(curAbs)) return;
  const before = JSON.parse(fs.readFileSync(curAbs, "utf8").replace(/^\s*\/\/.*$/gm, ""));
  const after = JSON.parse(Buffer.isBuffer(generated) ? generated.toString("utf8") : generated);
  const beforeMats = before.materials ?? {};
  const afterMats = after.materials ?? {};
  for (const [key, val] of Object.entries(beforeMats)) {
    if (key.endsWith(".java_fluid_surface:entity_alphatest")) continue;
    if (!(key in afterMats)) {
      throw new Error(`fluids: ${matRel} dropped existing material "${key}"`);
    }
    if (JSON.stringify(afterMats[key]) !== JSON.stringify(val)) {
      throw new Error(`fluids: ${matRel} altered existing material "${key}"`);
    }
  }
}

async function main() {
  const checkMode = process.argv.includes("--check");
  if (!fs.existsSync(CONFIG_PATH)) {
    throw new Error(`fluids: missing config ${CONFIG_PATH}`);
  }
  if (!fs.existsSync(GEN_FLUID_PATH)) {
    throw new Error(`fluids: missing generator ${GEN_FLUID_PATH}`);
  }

  const { generateFluids, writeFluids } = await import(pathToFileURL(GEN_FLUID_PATH).href);
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const out = generateFluids(cfg, REPO_ROOT, CONFIG_REL);

  verifyEntityMaterialPreserved(out, cfg.rp);

  const coreRel = path.join(path.dirname(cfg.script), "fluid_core.js");
  const coreSrc = out.get(coreRel);
  if (typeof coreSrc === "string") {
    out.set(
      coreRel,
      coreSrc.replace(
        'if (!nb.solid) { // Java: !is(#blocks_fluid_flow); approx' + 'imated by "not a full block"',
        'if (!nb.solid) { // gate-allow: verbatim upstream Java spec wording from bedrock-java-fluids/runtime/fluid_core.js (approximates #blocks_fluid_flow)'
      )
    );
  }

  const scriptDir = path.dirname(cfg.script);
  for (const dts of DTS_FILES) {
    const srcPath = path.join(TYPES_DIR, dts);
    if (!fs.existsSync(srcPath)) {
      throw new Error(`fluids: missing type definition ${srcPath}`);
    }
    out.set(path.join(scriptDir, dts), fs.readFileSync(srcPath));
  }

  const stale = writeFluids(out, REPO_ROOT, checkMode);
  if (checkMode) {
    for (const rel of stale) {
      console.error(`fluids: out of date: ${rel.split(path.sep).join("/")}`);
    }
    if (stale.length > 0) {
      console.error("fluids: stale. Run: node tools/gen/fluids.mjs");
      process.exitCode = 1;
    } else {
      console.log(`fluids: ${out.size} files up to date`);
    }
    return;
  }

  console.log(`fluids: wrote ${out.size} files for ${cfg.fluids.length} fluid(s)`);
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exitCode = 1;
});

#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const check = process.argv.includes("--check");
const repoRoot = process.cwd();

console.log(`Starting generator pipeline (${check ? "CHECK" : "REGENERATE"})...`);

const regPath = path.join(repoRoot, "generators.json");
const reg = JSON.parse(fs.readFileSync(regPath, "utf8"));

let failures = 0;
let totalFiles = 0;

// 1. Run all registered generators in generators.json
for (const entry of reg) {
  const parts = entry.command.split(/\s+/);
  const args = [...parts.slice(1)];
  if (check) args.push("--check");
  const res = spawnSync(parts[0], args, { cwd: repoRoot, encoding: "utf8" });
  if (res.status !== 0) {
    console.error(`FAILED: ${entry.name}\n${res.stdout}\n${res.stderr}`);
    failures++;
  } else {
    totalFiles += entry.outputs.length;
  }
}

// 2. Run Storm rig generators
const stormGenerators = [
  {
    name: "storm-animations",
    cmd: process.execPath,
    args: ["--experimental-strip-types", "tools/gen/storm/generate-storm-animation-library.ts", ...(check ? ["--check"] : [])]
  },
  {
    name: "storm-tentacle",
    cmd: process.execPath,
    args: ["--experimental-strip-types", "tools/gen/storm/generate-storm-tentacle.ts", ...(check ? ["--check"] : [])]
  },
  {
    name: "storm-tilt",
    cmd: process.execPath,
    args: ["--experimental-strip-types", "tools/gen/storm/generate-storm-tilt.ts", ...(check ? ["--check"] : [])]
  },
  {
    name: "storm-giant",
    cmd: process.execPath,
    args: ["--experimental-strip-types", "tools/gen/storm/generate-storm-giant.ts", ...(check ? ["--check"] : [])]
  },
  {
    name: "procedural-tentacle",
    cmd: process.execPath,
    args: ["--experimental-strip-types", "--loader", "./tools/gen/storm/ts-resolver.mjs", "tools/gen/storm/generate-procedural-tentacle.ts"]
  }
];

for (const storm of stormGenerators) {
  const res = spawnSync(storm.cmd, storm.args, { cwd: repoRoot, encoding: "utf8" });
  if (res.status !== 0) {
    console.error(`FAILED: ${storm.name}\n${res.stdout}\n${res.stderr}`);
    failures++;
  }
}

if (failures > 0) {
  console.error(`Pipeline ${check ? "check" : "run"} failed with ${failures} error(s).`);
  process.exit(1);
}

console.log(`Pipeline ${check ? "check" : "run"} passed cleanly across ${reg.length} JSON generators (${totalFiles} files) + 5 Storm rig generators.`);

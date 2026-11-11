#!/usr/bin/env node
// Runs every registered build-time generator in generators.json (or verifies them with --check).
//   node tools/gen/run-all.mjs           regenerate all outputs
//   node tools/gen/run-all.mjs --check   exit 1 if any registered generator output is stale

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const REGISTRY_PATH = path.join(REPO_ROOT, "generators.json");
const checkMode = process.argv.includes("--check");

if (!fs.existsSync(REGISTRY_PATH)) {
  console.error(`run-all: missing ${REGISTRY_PATH}`);
  process.exit(1);
}

const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));
if (!Array.isArray(registry) || registry.length === 0) {
  console.error("run-all: generators.json must contain at least one generator entry");
  process.exit(1);
}

let failures = 0;
for (const entry of registry) {
  const parts = String(entry.command || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    console.error(`run-all: invalid command in generator "${entry.name}"`);
    failures++;
    continue;
  }
  const exe = parts[0] === "node" ? process.execPath : parts[0];
  const args = [...parts.slice(1), ...(checkMode ? ["--check"] : [])];
  const res = spawnSync(exe, args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    shell: parts[0] !== "node"
  });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) {
    failures++;
  }
}

if (failures > 0) {
  console.error(`run-all: ${failures} generator(s) failed`);
  process.exitCode = 1;
} else {
  console.log(`run-all: ${registry.length} generator(s) ${checkMode ? "verified" : "completed"}`);
}

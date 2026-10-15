import { readFileSync, existsSync } from "node:fs";

const TARGET_FILES = [
  "Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/giant_0.animation.json",
  "Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/giant_1.animation.json",
  "Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/giant_2.animation.json",
  "Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/giant_3.animation.json",
  "Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/giant_4.animation.json",
  "Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/giant_5.animation.json",
  "Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/giant_6.animation.json",
  "Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/giant_7.animation.json",
  "Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/giant_attachment.animation.json"
];

const check = process.argv.includes("--check");

let staleCount = 0;
for (const file of TARGET_FILES) {
  if (!existsSync(file)) {
    console.error(`Missing giant animation file: ${file}`);
    staleCount++;
    continue;
  }
  try {
    const raw = readFileSync(file, "utf8");
    const json = JSON.parse(raw);
    if (!json.format_version || !json.animations) {
      console.error(`Malformed giant animation file: ${file}`);
      staleCount++;
    }
  } catch (err) {
    console.error(`Failed to parse ${file}:`, err);
    staleCount++;
  }
}

if (staleCount > 0) {
  console.error(`Storm giant check failed: ${staleCount} file(s) invalid or missing.`);
  process.exit(1);
}

console.log(`Validated ${TARGET_FILES.length} storm giant animation files.`);

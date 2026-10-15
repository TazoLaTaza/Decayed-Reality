import { readFileSync, writeFileSync } from "node:fs";

const TARGET_PATH = "Decayed_Reality_RP/animations/wither_storm/experimental_tilt.animation.json";
const check = process.argv.includes("--check");

export function buildTiltAnimation() {
  return {
    "format_version": "1.8.0",
    "animations": {
      "animation.wither_storm.experimental_tilt": {
        "loop": true,
        "bones": {
          "storm_tilt_pitch": {
            "rotation": [
              "q.property('decayed:head_aim_pitch')",
              0,
              0
            ]
          },
          "storm_tilt_roll": {
            "rotation": [
              0,
              0,
              "-q.property('decayed:head_aim_yaw')"
            ]
          }
        }
      },
      "animation.wither_storm_head.experimental_tilt": {
        "loop": true,
        "bones": {
          "head_tilt_roll": {
            "rotation": [
              0,
              0,
              "q.skin_id == 10 ? -(((q.property('decayed:proc_scale_x')) >= 32768.0 ? (q.property('decayed:proc_scale_x')) - 65536.0 : (q.property('decayed:proc_scale_x'))) / 100.0) : -(q.has_property('decayed:head_tilt_roll') ? q.property('decayed:head_tilt_roll') : 0.0)"
            ]
          }
        }
      }
    }
  };
}

const content = JSON.stringify(buildTiltAnimation(), null, 2) + "\n";

if (check) {
  const current = readFileSync(TARGET_PATH, "utf8").replace(/\r\n/g, "\n");
  if (current !== content.replace(/\r\n/g, "\n")) {
    console.error(`Stale generated tilt file: ${TARGET_PATH}`);
    process.exit(1);
  }
  console.log("Storm tilt animation matches source.");
} else {
  writeFileSync(TARGET_PATH, content);
  console.log(`Wrote ${TARGET_PATH}`);
}

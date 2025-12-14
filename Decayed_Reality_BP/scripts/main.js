import "./lightBlock";
import "./customComponents/Items";
import "./mobflee";
import "./customComponents/blockComponents";
import "./customComponents/bounciness";
import "./falling_block/startFalling";
import "./beam";
import "./WitherStormTick";
import "./shake";
import "./customComponents/commandBlock";
import "./clusters/floatingChunks";
import "./amulet";
import "./SpawningStructures";
import "./customComponents/onInteract";
import "./customComponents/itemTriggers";

// split systems

import "./systems/cache";
import "./systems/tentacleattacks";
import "./systems/formidibomb";
import "./systems/destruction";
import "./systems/dynamicflight";
import "./systems/music_themes";
import "./systems/ambient_storm";
import "./systems/clusterPull";
import "./systems/WitherCombat";
import "./systems/endermanStormTP";
import "./systems/worldTweaks";
import "./systems/dragonBehavior";
import "./systems/clusterSpawn";




//////////////////////////////////// misc. main.js systems////////////////////////////////////
import { system, world } from "@minecraft/server";

world.afterEvents.playerSpawn.subscribe(({ initialSpawn }) => {
  if (!initialSpawn) return;
  system.runTimeout(() => {
    console.info("Main.js systems loaded successfully");
  }, 60);
});



const CLEANUP_INTERVAL_TICKS = 15 * 20 * 20; // 15 minutes at 20 tps

system.runInterval(() => {
  const dimIds = ["overworld", "nether", "the_end"];

  for (const id of dimIds) {
    let dim;
    try {
      dim = world.getDimension(id);
    } catch {
      continue; 
    }

    if (!dim) continue;

    try {

      dim.runCommand("kill @e[type=item]");

      dim.runCommand("kill @e[type=decayed:cluster]");


      dim.runCommand("kill @e[family=projectile]");


      dim.runCommand("kill @e[type=minecraft:falling_block]");
    } catch {

    }
  }
}, CLEANUP_INTERVAL_TICKS);









// Must match your entity JSON exactly
const TENTACLE_MODE_PROPERTY = "decayed:tentacle_attack";

// Allowed enum values from your JSON
const ALLOWED_TENTACLE_VALUES = [
  "disabled",
  "A1",
  "A2",
  "A3",
  "A4",
  "A5",
  "B1",
  "B2"
];

// Helper: get main Wither Storm body
function getMainStorm() {
  const overworld = world.getDimension("overworld");
  let storms;
  try {
    storms = overworld.getEntities({ families: ["main_wither_storm"] });
  } catch {
    return undefined;
  }
  const storm = storms[0];
  if (!storm || !storm.isValid?.()) return undefined;
  return storm;
}

function setTentacleMode(storm, mode) {
  if (!storm || !storm.isValid?.()) return;

  if (!ALLOWED_TENTACLE_VALUES.includes(mode)) {
    console.warn(
      `[TentacleDebug] Ignoring invalid tentacle mode "${mode}". Allowed: ${ALLOWED_TENTACLE_VALUES.join(
        ", "
      )}`
    );
    return;
  }

  try {
    storm.setProperty(TENTACLE_MODE_PROPERTY, mode);
  } catch (e) {
    console.warn(
      `[TentacleDebug] Failed to set ${TENTACLE_MODE_PROPERTY}="${mode}":`,
      e
    );
  }
}

// Listen for script events
system.afterEvents.scriptEventReceive.subscribe(ev => {
  const { id, message } = ev;

  // /scriptevent decayed:debug_tentacle <value>
  // Example: /scriptevent decayed:debug_tentacle A3
  if (id === "decayed:debug_tentacle") {
    const storm = getMainStorm();
    if (!storm) return;

    // message is the enum name, e.g. "A1", "B2", "disabled"
    const raw = (message ?? "").trim();
    const mode = raw.length > 0 ? raw : "disabled";

    setTentacleMode(storm, mode);
    return;
  }

  // /scriptevent decayed:debug_tentacle_reset
  if (id === "decayed:debug_tentacle_reset") {
    const storm = getMainStorm();
    if (!storm) return;
    setTentacleMode(storm, "disabled");
    return;
  }
});

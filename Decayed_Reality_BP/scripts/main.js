import "./lightBlock";
import "./mobflee";
import "./falling_block/startFalling";
import "./beam";
import "./WitherStormTick";
import "./shake";
import "./clusters/floatingChunks";
import "./amulet";
import "./SpawningStructures";

import "./customComponents/Items";
import "./customComponents/commandBlock";
import "./customComponents/blockComponents";
import "./customComponents/bounciness";
import "./customComponents/guidebook";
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
import "./systems/stormAI";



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

      dim.runCommand("execute at @e[family=main_wither_storm] run kill @e[type=item,r=120]");

      dim.runCommand("kill @e[type=decayed:cluster]");


      dim.runCommand("kill @e[family=projectile]");


      dim.runCommand("kill @e[type=minecraft:falling_block]");
    } catch {

    }
  }
}, CLEANUP_INTERVAL_TICKS);

//////////////////////////////// Endertown Generation System ////////////////////////////////////

const overworld = world.getDimension("overworld");

// =======================================================
// CONFIG
// =======================================================
const BASE_POS = { x: 0, y: 45, z: 0 };
const TICK_RADIUS = 4;
const MAX_TICKING_AREAS = 6;
const STEP_DELAY_TICKS = 10;

// =======================================================
// ENDETOWN STRUCTURE CENTERS
// =======================================================
const STRUCTURE_POINTS = [
  [0, 0], [0, -64], [0, -128], [0, -192], [0, -256], [0, -294],
  [64, 0], [64, -64], [64, -128], [64, -192], [64, -256], [64, -294],
  [128, 0], [128, -64], [128, -128], [128, -192], [128, -256], [129, -294],
  [192, 0], [192, -64], [192, -128], [192, -192], [192, -256], [192, -294],
  [256, 0], [256, -64], [256, -128], [256, -192], [256, -256], [256, -294],
  [320, 0], [320, 64], [320, -128], [320, -192], [320, -256], [320, -294]
];

// =======================================================
// STATE
// =======================================================
let activeTickingAreas = [];
let stepIndex = 0;

// =======================================================
// DEBUG
// =======================================================
function debug(msg) {
  world.sendMessage(`§6[Endertown]§f ${msg}`);
}

// =======================================================
// TICKING AREA
// =======================================================
function addTickingArea(name, x, y, z) {
  overworld.runCommandAsync(
    `tickingarea add circle ${x} ${y} ${z} ${TICK_RADIUS} ${name}`
  );

  activeTickingAreas.push(name);
  debug(`Ticking area '${name}' created at ${x} ${y} ${z}`);

  if (activeTickingAreas.length > MAX_TICKING_AREAS) {
    const old = activeTickingAreas.shift();
    overworld.runCommandAsync(`tickingarea remove ${old}`);
    debug(`Old ticking area '${old}' removed`);
  }
}

// =======================================================
// STEP LOGIC
// =======================================================
function processNextPoint() {
  if (stepIndex >= STRUCTURE_POINTS.length) {
    debug("All ticking areas processed");
    return;
  }

  const [dx, dz] = STRUCTURE_POINTS[stepIndex];
  const x = BASE_POS.x + dx;
  const y = BASE_POS.y;
  const z = BASE_POS.z + dz;

  addTickingArea(`endertown_${stepIndex}`, x, y, z);

  if (stepIndex + 1 < STRUCTURE_POINTS.length) {
    const [ndx, ndz] = STRUCTURE_POINTS[stepIndex + 1];
    const mx = (x + BASE_POS.x + ndx) / 2;
    const mz = (z + BASE_POS.z + ndz) / 2;
    addTickingArea(`endertown_mid_${stepIndex}`, mx, y, mz);
  }

  stepIndex++;
  system.runTimeout(processNextPoint, STEP_DELAY_TICKS);
}

// =======================================================
// WORLD INIT (RUNS ONCE EVER)
// =======================================================
system.runTimeout(() => {
  const initialized = world.getDynamicProperty("endertown_initialized");

  if (initialized) {
    debug("World already initialized, skipping Endertown setup");
    return;
  }

  debug("===== FIRST WORLD LOAD DETECTED =====");

  // Base ticking area
  overworld.runCommandAsync(
    `tickingarea add circle ${BASE_POS.x} ${BASE_POS.y} ${BASE_POS.z} ${TICK_RADIUS} endertown_init`
  );

  debug("Base ticking area created");

  // Spawn trigger AFTER ticking exists
  system.runTimeout(() => {
    overworld.spawnEntity("misc:endertown_trigger", BASE_POS);
    debug("Endertown trigger spawned");

    processNextPoint();
  }, 1);

  world.setDynamicProperty("endertown_initialized", true);
  debug("World marked as initialized");

}, 1);

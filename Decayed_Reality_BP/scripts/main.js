import "./lightBlock";
import "./mobflee";
import "./shake";
import "./amulet";
import "./SpawningStructures";

// blocks
import "./customComponents/Items";
import "./customComponents/commandBlock";
import "./customComponents/blockComponents";
import "./customComponents/bounciness";
import "./customComponents/guidebook";
import "./customComponents/onInteract";
import "./customComponents/itemTriggers";

// split systems


import "./beam_functions/beam";
import "./beam_functions/beam_debug";

import "./clusters/floatingChunks";
import "./falling_block/startFalling";
import "./ticking/WitherStormTick_modular";
import "./ticking/CommandedWitherTick";

import "./systems/cache";
import "./systems/sickness";
import "./systems/customcommands";
import "./systems/distant_head";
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


const CLEANUP_INTERVAL_TICKS = 15 * 20 * 25; // 15 minutes at 20 tps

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
function messagePlayers(msg) {
  for (const player of world.getPlayers()) {
    player.sendMessage(`§5[Endertown]§f ${msg}`);
  }
}

const overworld = world.getDimension("overworld");

// =======================================================
// CONFIG
// =======================================================
const BASE_POS = { x: 0, y: 45, z: 0 };
const TICK_RADIUS = 4;
const MAX_TICKING_AREAS = 6;
const TP_POS = { x: 238, y: 65, z: -290 };
const STEP_DELAY_TICKS = 20;
const RETRY_INTERVAL_TICKS = 20 * 30; // retry every 30s
const POST_TICKING_DELAY = 40; // 2s safe delay before summon

// =======================================================
// STRUCTURE POINTS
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
let setupRunning = false;
let retryHandle = null;

// =======================================================
// DEBUG
// =======================================================
function debug(msg) {
  console.info(`[Endertown] ${msg}`);
}

// =======================================================
// STATUS CHECKS
// =======================================================
function triggerExists() {
  return overworld.getEntities({ type: "misc:endertown_trigger" }).length > 0;
}
function isEndertownGenerated() {
  return world.getDynamicProperty("endertown_generated") === true;
}

function markEndertownGenerated() {
  world.setDynamicProperty("endertown_generated", true);
}

function wasCleanupDone() {
  return world.getDynamicProperty("endertown_cleanup_done") === true;
}

function markCleanupDone() {
  world.setDynamicProperty("endertown_cleanup_done", true);
}

function isFullyLoaded() {
  return isEndertownGenerated() || triggerExists();
}


function hasPlayersTeleported() {
  return world.getDynamicProperty("endertown_players_teleported") === true;
}

function teleportPlayers() {
  const players = world.getPlayers();
  if (players.length === 0) return;

  for (const player of players) {
    player.teleport(TP_POS, { dimension: overworld });
  }

  world.setDynamicProperty("endertown_players_teleported", true);
  debug("Players teleported to Endertown");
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
// STEP PIPELINE
// =======================================================
function processNextPoint() {
  if (stepIndex >= STRUCTURE_POINTS.length) {
    debug("All ticking areas processed");
    return;
  }

  const [dx, dz] = STRUCTURE_POINTS[stepIndex];

  addTickingArea(
    `endertown_${stepIndex}`,
    BASE_POS.x + dx,
    BASE_POS.y,
    BASE_POS.z + dz
  );

  stepIndex++;
  system.runTimeout(processNextPoint, STEP_DELAY_TICKS);
}

// =======================================================
// SETUP ATTEMPT
// =======================================================
function trySetup() {
  if (setupRunning || isEndertownGenerated()) return;

  setupRunning = true;
  debug("Attempting Endertown setup...");
  messagePlayers("generating... Please wait.");

  overworld.runCommandAsync(
    `tickingarea add circle ${BASE_POS.x} ${BASE_POS.y} ${BASE_POS.z} ${TICK_RADIUS} endertown_init`
  );

  system.runTimeout(() => {
    if (!triggerExists()) {
      overworld.runCommandAsync(
        `summon misc:endertown_trigger ${BASE_POS.x} ${BASE_POS.y} ${BASE_POS.z}`
      );
      debug("Endertown trigger summoned");
    }

    processNextPoint();


    markEndertownGenerated();

    setupRunning = false;
  }, POST_TICKING_DELAY);
}

// =======================================================
// RETRY LOOP (AUTO-STOPS)
// =======================================================
retryHandle = system.runInterval(() => {
  if (isFullyLoaded()) {

    if (!hasPlayersTeleported()) {
      messagePlayers("fully loaded! Teleporting to the entrance...");
      teleportPlayers();
    }

    if (!wasCleanupDone()) {
      overworld.runCommandAsync("tickingarea remove_all");
      markCleanupDone();
      debug("All ticking areas removed (one-time cleanup)");
    }

    system.clearRun(retryHandle);
    debug("Endertown ready. Retry loop stopped.");
    return;
  }

  trySetup();
}, RETRY_INTERVAL_TICKS);

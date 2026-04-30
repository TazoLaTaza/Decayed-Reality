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
import "./procedural/ws_proc_points";

import "./beam_functions/commanded_wither_beam";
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
import "./systems/dynamicFlightStorm";
import "./systems/witherShotEnchantment";

import { fixStormDistance } from "./respawn"

//////////////////////////////////// misc. main.js systems////////////////////////////////////

import { system, world } from "@minecraft/server";
import { overworld as getOverworld } from "./core/world.js";


const TICK_MS = 50, THRESHOLD_MS = 20, BAD_TICKS = 2, COOLDOWN_TICKS = 1120;
const CMD = "function lag";

let last = Date.now(), streak = 0, cd = 0;

system.runInterval(async () => {
  const now = Date.now();
  const drift = (now - last) - TICK_MS;
  last = now;
  if (cd) { cd--; return; }
  if (drift >= THRESHOLD_MS) { if (++streak < BAD_TICKS) return; }
  else { streak = 0; return; }
  streak = 0; cd = COOLDOWN_TICKS;
  try { await getOverworld()?.runCommandAsync(CMD); } catch { }
}, 1);



world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) return;

  const stormRespawn = player.dimension.getPlayers().length > 1 ? false : true;
  fixStormDistance(player, player.dimension, stormRespawn)
  system.runTimeout(() => {
    console.info("Main.js systems loaded successfully");
  }, 60);
});
world.afterEvents.playerDimensionChange.subscribe(({ player, toDimension }) =>
  fixStormDistance(player, toDimension)
);
system.afterEvents.scriptEventReceive.subscribe(({sourceEntity, id})=> {
  if (!sourceEntity || id !== "test:playerjoin") return;
  fixStormDistance(sourceEntity, sourceEntity.dimension, true);
})


//////////////////////////////// Endertown Generation System ////////////////////////////////////
function messagePlayers(msg) {
  for (const player of world.getPlayers()) {
    player.sendMessage(`§5[Endertown]§f ${msg}`);
  }
}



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
  return (getOverworld()?.getEntities({ type: "misc:endertown_trigger" }) ?? []).length > 0;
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
    player.teleport(TP_POS, { dimension: getOverworld() });
  }

  world.setDynamicProperty("endertown_players_teleported", true);
  debug("Players teleported to Endertown");
}

// =======================================================
// TICKING AREA
// =======================================================
function addTickingArea(name, x, y, z) {
  getOverworld()?.runCommand(
    `tickingarea add circle ${x} ${y} ${z} ${TICK_RADIUS} ${name}`
  );

  activeTickingAreas.push(name);
  debug(`Ticking area '${name}' created at ${x} ${y} ${z}`);

  if (activeTickingAreas.length > MAX_TICKING_AREAS) {
    const old = activeTickingAreas.shift();
    getOverworld()?.runCommand(`tickingarea remove ${old}`);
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

  getOverworld()?.runCommand(
    `tickingarea add circle ${BASE_POS.x} ${BASE_POS.y} ${BASE_POS.z} ${TICK_RADIUS} endertown_init`
  );

  system.runTimeout(() => {
    if (!triggerExists()) {
      getOverworld()?.runCommand(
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
      getOverworld()?.runCommand("tickingarea remove_all");
      markCleanupDone();
      debug("All ticking areas removed (one-time cleanup)");
    }

    system.clearRun(retryHandle);
    debug("Endertown ready. Retry loop stopped.");
    return;
  }

  trySetup();
}, RETRY_INTERVAL_TICKS);

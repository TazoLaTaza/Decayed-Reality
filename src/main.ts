// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { reportCaughtError } from "./core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "./core/Scheduler.js";
import "./lightBlock.js";
import "./mobflee.js";
import "./shake.js";
import "./amulet.js";
import "./SpawningStructures.js";

// blocks
import "./customComponents/Items.js";
import "./customComponents/customwalls.js";
import "./customComponents/commandBlock.js";
import "./customComponents/blockComponents.js";
import "./customComponents/bounciness.js";
import "./customComponents/guidebook.js";
import "./customComponents/onInteract.js";
import "./customComponents/itemTriggers.js";

// world mechanics
import "./world_mechanics/storm_related_scripts.js";
import "./world_mechanics/music_themes.js";
import "./world_mechanics/worldTweaks.js";
// split systems
import "./clusters/index.js";
import "./storm_head/index.js";
import "./falling_block/startFalling.js";
import "./ticking/index.js";

import "./commands/registry.js";
import "./commands/stormSystemCommands.js";
import "./systems/vortexDissolve.js";
import "./systems/skybox.js";
import "./systems/severedOrbit.js";
import "./systems/tentacleattacks.js";
import "./systems/formidibomb.js";
import "./systems/destruction.js";
import "./systems/portal_break.js";
import "./systems/ambient_storm.js";
import "./systems/WitherCombat.js";
import "./systems/endermanStormTP.js";
import "./systems/dragonBehavior.js";
import "./systems/stormAI.js";
import "./systems/stormHunt.js";
import "./systems/StormDynamicFlight.js";
//import "./systems/witherShotEnchantment.js";

import { fixStormDistance } from "./respawn.js"

//////////////////////////////////// misc. main.js systems////////////////////////////////////

import { system, world } from "@minecraft/server";
import { overworld as getOverworld } from "./core/world.js";

const TICK_MS = 50, THRESHOLD_MS = 20, BAD_TICKS = 2, COOLDOWN_TICKS = 1120;
const CMD = "function lag";

let last = Date.now(), streak = 0, cd = 0;

scheduleInterval("main","gameplay",async () => {
  const now = Date.now();
  const drift = (now - last) - TICK_MS;
  last = now;
  if (cd) { cd--; return; }
  if (drift >= THRESHOLD_MS) { if (++streak < BAD_TICKS) return; }
  else { streak = 0; return; }
  streak = 0; cd = COOLDOWN_TICKS;
  try { await getOverworld()?.runCommandAsync(CMD); } catch(error){reportCaughtError("main","await getOverworld()?.runCommandAsync(CMD); at source line 66",error); }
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
// Refactored: uses system.runJob() generator pattern (same as Gaia Dimension / Twilight Forest)
// See src/systems/endertownGenerator.js for the implementation.
import { tryGenerateEndertown } from "./systems/endertownGenerator.js";

// One-shot Endertown generation on first player join
world.afterEvents.playerSpawn.subscribe(({ initialSpawn }) => {
  if (!initialSpawn) return;
  const ow = getOverworld();
  if (ow) tryGenerateEndertown(ow);
});

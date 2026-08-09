import "./lightBlock";
import "./mobflee";
import "./shake";
import "./amulet";
import "./SpawningStructures";

// blocks
import "./customComponents/Items";
import "./customComponents/customwalls";
import "./customComponents/commandBlock";
import "./customComponents/blockComponents";
import "./customComponents/bounciness";
import "./customComponents/guidebook";
import "./customComponents/onInteract";
import "./customComponents/itemTriggers";

import "./procedural/ws_proc_points";

// beam functions
import "./beam_functions/beam";
import "./beam_functions/beam_visualizer";
import "./beam_functions/beam_ground_clusters";

// world mechanics
import "./world_mechanics/storm_related_scripts";
import "./world_mechanics/music_themes";
import "./world_mechanics/worldTweaks";


// split systems
import "./clusters/index";
import "./falling_block/startFalling";
import "./ticking/WitherStormTick_modular";
import "./ticking/CommandedWitherTick";

import "./commands/registry";
import "./systems/vortexDissolve";
import "./systems/skybox";
import "./systems/distant_head";
import "./systems/severedOrbit";
import "./systems/tentacleattacks";
import "./systems/formidibomb";
import "./systems/destruction";
import "./systems/portal_break";
import "./systems/ambient_storm";
import "./systems/WitherCombat";
import "./systems/endermanStormTP";
import "./systems/dragonBehavior";
import "./systems/stormAI";
import "./systems/stormHunt";
import "./systems/StormDynamicFlight";
//import "./systems/witherShotEnchantment";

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
// Refactored: uses system.runJob() generator pattern (same as Gaia Dimension / Twilight Forest)
// See src/systems/endertownGenerator.js for the implementation.
import { tryGenerateEndertown } from "./systems/endertownGenerator";

// One-shot Endertown generation on first player join
world.afterEvents.playerSpawn.subscribe(({ initialSpawn }) => {
  if (!initialSpawn) return;
  const ow = getOverworld();
  if (ow) tryGenerateEndertown(ow);
});


import "./systems/stormReload.js";
import "./systems/skyProjectileGuard.js";
import "./systems/stormExplosionProtection.js";
import { countRuntimeOperation } from "./core/RuntimePerformance.js";
import { profileCallback } from "./core/RuntimePerformance.js";
import { reportCaughtError } from "./core/diagnostics.js";
import { scheduleTimeout } from "./core/Scheduler.js";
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
import "./procedural/nativeShell.js";

import "./commands/registry.js";
import "./commands/stormSystemCommands.js";
import "./decadence/runtime.js";
import "./systems/vortexDissolve.js";
import "./systems/skybox.js";
import "./systems/severedOrbit.js";
import "./systems/tentacleattacks.js";
import "./systems/tentacleContact.js";
import "./systems/proceduralTentacle.js";
import "./systems/stormTentacle.js";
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

import { Player, system, world } from "@minecraft/server";
import { overworld as getOverworld } from "./core/world.js";

const BOWELS_DIMENSION_ID = "decayed:bowels";

const repairStormDistance=(player:Player,dimension:Parameters<typeof fixStormDistance>[1],shouldRespawn?:boolean):void=>{
  if (dimension.id === BOWELS_DIMENSION_ID || player.dimension.id === BOWELS_DIMENSION_ID) return;
  void fixStormDistance(player,dimension,shouldRespawn).catch(profileCallback("main/catch:0",error=>reportCaughtError("main","repair storm distance",error,{level:"error",cooldownTicks:40})));
};

world.afterEvents.playerSpawn.subscribe(profileCallback("main/event:PlayerSpawnAfterEventSignal",({ player, initialSpawn }) => {
  if (!initialSpawn) return;

  if (player.dimension.id !== BOWELS_DIMENSION_ID) {
    repairStormDistance(player, player.dimension, true);
  }
  scheduleTimeout("main/load-message","background",() => {
    console.info("Main.js systems loaded successfully");
  }, 60);
}));
world.afterEvents.playerDimensionChange.subscribe(profileCallback("main/event:PlayerDimensionChangeAfterEventSignal",({ player, toDimension }) => {
  if (toDimension.id === BOWELS_DIMENSION_ID || player.dimension.id === BOWELS_DIMENSION_ID) return;
  repairStormDistance(player, toDimension);
}));
system.afterEvents.scriptEventReceive.subscribe(profileCallback("main/event:ScriptEventCommandMessageAfterEventSignal",({sourceEntity, id})=> {
  if (!(sourceEntity instanceof Player) || id !== "test:playerjoin" || sourceEntity.dimension.id === BOWELS_DIMENSION_ID) return;
  repairStormDistance(sourceEntity, sourceEntity.dimension, true);
}))

//////////////////////////////// Endertown Generation System ////////////////////////////////////
// Endertown generation places one section per bounded native timeout.
import { tryGenerateEndertown } from "./systems/endertownGenerator.js";

// One-shot Endertown generation on first player join
world.afterEvents.playerSpawn.subscribe(profileCallback("main/event:PlayerSpawnAfterEventSignal",({ initialSpawn }) => {
  if (!initialSpawn) return;
  const ow = getOverworld();
  if (ow) tryGenerateEndertown(ow);
}));

import "./content/index.js";
import "./biology/index.js";

import "./systems/reviveLayout.js";
import "./procedural/stormWeather.js";
import "./systems/bowels.js";
import "./systems/stormDeathSky.js";
import "./systems/stormDeathDeposits.js";
import "./customComponents/configBook.js";

import "./decadence/atmosphere.js";
import "./customComponents/witheredStalagmite.js";
import "./customComponents/fluids.js";
import "./content/witheringGrass.js";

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
    const player = event.player;

    player.runCommand("execute positioned ~-30~-30~-30 unless entity @e[type=misc:endertown_trigger] run summon misc:endertown_trigger");
    console.warn("[Decayed]: Endertown generation trigger spawned");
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



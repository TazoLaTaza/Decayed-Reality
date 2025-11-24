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
import "./falling_block/potions";
import "./customComponents/onInteract";
import "./customComponents/onPlayerDestroy";
import "./customComponents/itemTriggers";

// split systems
import "./systems/cache";
import "./systems/clusterPull";
import "./systems/WitherCombat";
import "./systems/endermanStormTP";
import "./systems/worldTweaks";
import "./systems/dragonBehavior";
import "./systems/clusterSpawn";

import { system, world } from "@minecraft/server";

world.afterEvents.playerSpawn.subscribe(({ initialSpawn }) => {
  if (!initialSpawn) return;
  system.runTimeout(() => {
    console.info("Main.js systems loaded successfully");
  }, 60);
});
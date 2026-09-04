import { reportCaughtError } from "./core/diagnostics.js";
import { getSchedulerHealth, scheduleInterval, scheduleTimeout } from "./core/Scheduler.js";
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
import "./testing/RuntimeRegressionTests.js";
//import "./systems/witherShotEnchantment.js";

import { fixStormDistance } from "./respawn.js"

//////////////////////////////////// misc. main.js systems////////////////////////////////////

import { Player, system, world } from "@minecraft/server";
import { overworld as getOverworld } from "./core/world.js";

const LAG_COMMAND_COOLDOWN_TICKS=1120;
const CMD = "function lag";
let nextLagCommandTick=0;

scheduleInterval("main/lag-recovery","critical",() => {
  const health=getSchedulerHealth(),tick=system.currentTick;
  if(health.pressure<2||tick<nextLagCommandTick)return;
  const dimension=getOverworld();if(!dimension)return;
  nextLagCommandTick=tick+LAG_COMMAND_COOLDOWN_TICKS;
  try{dimension.runCommand(CMD)}catch(error){reportCaughtError("main","run lag recovery function",error,{level:"error",cooldownTicks:100})}
},20,130);

const repairStormDistance=(player:Player,dimension:Parameters<typeof fixStormDistance>[1],shouldRespawn?:boolean):void=>{
  void fixStormDistance(player,dimension,shouldRespawn).catch(error=>reportCaughtError("main","repair storm distance",error,{level:"error",cooldownTicks:40}));
};

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) return;

  const stormRespawn = player.dimension.getPlayers().length > 1 ? false : true;
  repairStormDistance(player, player.dimension, stormRespawn)
  scheduleTimeout("main/load-message","background",() => {
    console.info("Main.js systems loaded successfully");
  }, 60);
});
world.afterEvents.playerDimensionChange.subscribe(({ player, toDimension }) =>
  repairStormDistance(player, toDimension)
);
system.afterEvents.scriptEventReceive.subscribe(({sourceEntity, id})=> {
  if (!(sourceEntity instanceof Player) || id !== "test:playerjoin") return;
  repairStormDistance(sourceEntity, sourceEntity.dimension, true);
})

//////////////////////////////// Endertown Generation System ////////////////////////////////////
// Endertown generation is split into centrally budgeted scheduler slices.
import { tryGenerateEndertown } from "./systems/endertownGenerator.js";

// One-shot Endertown generation on first player join
world.afterEvents.playerSpawn.subscribe(({ initialSpawn }) => {
  if (!initialSpawn) return;
  const ow = getOverworld();
  if (ow) tryGenerateEndertown(ow);
});

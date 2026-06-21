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
import "./commands/registry";
import "./systems/distant_head";
import "./systems/tentacleattacks";
import "./systems/formidibomb";
import "./systems/destruction";
import "./systems/music_themes";
import "./systems/portal_break";
import "./systems/ambient_storm";
import "./systems/clusterPull";
import "./systems/WitherCombat";
import "./systems/endermanStormTP";
import "./systems/worldTweaks";
import "./systems/dragonBehavior";
import "./systems/clusterSpawn";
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

import { analyzeEnderDragon } from "./systems/commandHelpers";

// Dynamic Wither Storm Spawn Interceptor & Compatibility Layer
world.afterEvents.entitySpawn.subscribe(ev => {
  const entity = ev.entity;
  if (!entity || !entity.isValid) return;

  // Intercept the spawn dummy
  if (entity.typeId === "decayed:wither_storm") {
    const loc = entity.location;
    const dim = entity.dimension;
    
    let activeStorm = null;
    try {
      const testDragon = dim.spawnEntity("minecraft:ender_dragon", loc);
      const hasDecayedFamily = !!testDragon.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm");
      if (hasDecayedFamily) {
        activeStorm = testDragon;
      } else {
        testDragon.remove();
        activeStorm = dim.spawnEntity("decayed:wither_storm_entity", loc);
      }
    } catch (e) {
      console.warn("[DynamicSpawn] Ender Dragon spawn failed, falling back to custom entity: " + e);
      try {
        activeStorm = dim.spawnEntity("decayed:wither_storm_entity", loc);
      } catch (err) {
        console.error("[DynamicSpawn] Fallback failed: " + err);
      }
    }
    
    if (activeStorm) {
      try {
        activeStorm.triggerEvent("decayed:wither_storm_entity");
      } catch (e) {
        console.warn("[DynamicSpawn] Failed to trigger start event: " + e);
      }
    }
    
    try {
      entity.remove();
    } catch {}
    return;
  }

  // Monitor any Ender Dragon or Custom Storm Entity spawned to analyze its properties/addon
  if (entity.typeId === "minecraft:ender_dragon" || entity.typeId === "decayed:wither_storm_entity") {
    system.runTimeout(() => {
      if (!entity.isValid) return;
      const info = analyzeEnderDragon(entity);
      if (info) {
        console.warn(`[DragonTracker] Dragon/Storm spawned: addon=${info.addon}, role=${info.role}, families=[${info.families.join(",")}], properties=${JSON.stringify(info.properties)}`);
      }
    }, 5);
  }
});



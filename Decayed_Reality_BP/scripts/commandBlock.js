import { world } from "@minecraft/server";

world.afterEvents.playerPlaceBlock.subscribe((event) => {
  const { block, dimension } = event;

 
  if (block.typeId !== "decayed:command_block") return;

  const { x, y, z } = block.location;

  
  dimension.runCommandAsync(
    `execute positioned ${x} ${y} ${z} unless entity @e[type=decayed:command_block_visuals,r=1] run summon decayed:command_block_visuals ${x} ${y} ${z}`
  ).catch((error) => {
    console.warn(`[commandBlock.js] Error executing ${error}`);
  });
});

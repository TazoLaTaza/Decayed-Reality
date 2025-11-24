import { world } from "@minecraft/server";

world.beforeEvents.worldInitialize.subscribe(initEvent => {
  // Registering component "decayed:potion"
  initEvent.blockComponentRegistry.registerCustomComponent("decayed:potion", {
    onPlayerInteract: event => {
      const { player, block } = event;
      if (!player || !block) return;

      const id = block.typeId;
      console.debug("[Decayed] Interacted with potion block:", id);

      // list of potion block type IDs we accept
      const potionIds = [
        "decayed:ivor_command_potion",
        "decayed:ivor_empty_potion",
        "decayed:ivor_instant_health_potion",
        "decayed:ivor_invisibility_potion",
        "decayed:ivor_poison_potion",
        "decayed:ivor_regeneration_potion",
        "decayed:ivor_slowfall_potion",
        "decayed:ivor_speed_potion"
      ];

      if (potionIds.includes(id)) {
        // remove potion block and give the item to the player
        block.setType("minecraft:air");
        // use async command so it won't block the script tick
        player.runCommandAsync(`give @s ${id}`);
      }
    }
  });
});
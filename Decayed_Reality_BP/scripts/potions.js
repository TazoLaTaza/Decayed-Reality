import { world } from "@minecraft/server";
world.beforeEvents.worldInitialize.subscribe(initEvent => {
    // Registrazione del componente "decayed:potion"
    initEvent.blockComponentRegistry.registerCustomComponent("decayed:potion", {
        onPlayerInteract: event => {
            const { player, block } = event;
            if (!player || !block)
                return;
            const id = block.typeId;
            //debug
            console.debug("[Decayed] Interacted with potion block");
            //poion check
            //command potion
            if (id === "decayed:ivor_command_potion" || 
                id === "decayed:ivor_empty_potion" ||
                id === "decayed:ivor_instanthealth_potion" ||
                id === "decayed:ivor_invisibility_potion" ||
                id === "decayed:ivor_poison_potion" ||
                id === "decayed:ivor_regeneration_potion" ||
                id === "decayed:ivor_slowfalling_potion" ||
                id === "decayed:ivor_speed_potion" ||) {
                //remove potion
                block.setType("minecraft:air");
                //Give poion to player
                player.runCommand(`give @s ${id}`);
            }
        }
    });
});

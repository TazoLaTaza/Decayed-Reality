import { world, system } from "@minecraft/server";

world.beforeEvents.worldInitialize.subscribe(initEvent => {

    // Registrazione del componente "decayed:potion"
    initEvent.blockComponentRegistry.registerCustomComponent("decayed:potion", {

        onPlayerInteract: (event) => {
            const player = event.player;
            const block = event.block;

            if (!player || !block) return;

            const dim = block.dimension;
            const { x, y, z } = block.location;
            const id = block.typeId;

            //debug
            console.warn("[Decayed] Interacted with potion block");

            //poion check
            //command potion
            if (id === "decayed:ivor_command_potion") {
                //remove potion
                dim.runCommand(`setblock ${x} ${y} ${z} air`);
                //Give poion to player
                player.runCommand(`give @s ${id}`);
            }
        }
    });
});

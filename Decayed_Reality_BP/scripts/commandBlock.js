import { world } from "@minecraft/server";
world.afterEvents.playerPlaceBlock.subscribe(({ block, dimension }) => {
    if (block.typeId !== "decayed:command_block")
        return;
    const bLoc = block.location;
    try {
        dimension.spawnEntity("decayed:command_block_visuals", {
            x: bLoc.x + 0.5,
            y: bLoc.y,
            z: bLoc.z + 0.5
        });
    }
    catch (error) {
        console.warn(`[commandBlock.js] Error executing ${error}`);
    }
});

import { system, Block, world, Player, ItemStack } from "@minecraft/server";
////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// Run the event every tick to check if the player is in a fire block
system.runInterval(() => {
    for (const player of world.getPlayers()) {
        const blockAtFeet = player.dimension.getBlock(player.location);
        // Block at player's feet (current position)
        // Check if the player is in a fire block (fire or soul fire)
        if (blockAtFeet && (blockAtFeet.typeId === "decayed:sky_city_portal_x")) {
            player.addEffect("nausea", 100, {
                amplifier: 0, // Intensity level (0 = level I)
                showParticles: true
            });
            system.runTimeout(() => {
                player.runCommand("execute in overworld run tp @e[r=1] 100124 270 2");
                player.runCommand("camera @s fade time 0 5 1 color 1 1 1");
                player.runCommand("camera @s fade time 0 5 1 color 1 1 1");
                player.runCommand("title @a times 1 100 10");
                player.runCommand("title @s title §6Entering §3§lSky City§r");
                player.runCommand("title @s actionbar Tip: §2Don't §4Fall!§r");
            }, 80);
        }
    }
}, 1);
// Run this check every tick (20 ticks = 1 second)
/////////////////////////////////////////////////Formidibomb/////////////////////////////////////////////////////////
// Listen for the event when a player uses an item on a block
world.afterEvents.itemStartUseOn.subscribe((eventData) => {
    const player = eventData.source;
    const block = eventData.block;
    const item = eventData.itemStack;
    const blockPos = block.location;
    // Get the block's location
    const dimension = block.dimension;
    if (!block || !item) {
        return;
    }
    // Check if the item used is Flint and Steel AND the block is a Gold Block
    if (item.typeId === "minecraft:flint_and_steel" && block.typeId === "decayed:formidibomb") {
        // Remove the block (replace it with air)
        block.setType("minecraft:air");
        dimension.spawnEntity("misc:primed_formidibomb", {
            x: blockPos.x + 0.5,
            y: blockPos.y,
            z: blockPos.z + 0.5
        });
    }
});
/////////////////////////////////////////////////Super Tnt/////////////////////////////////////////////////////////
// Listen for the event when a player uses an item on a block
world.afterEvents.itemStartUseOn.subscribe((eventData) => {
    const player = eventData.source;
    const block = eventData.block;
    const item = eventData.itemStack;
    const blockPos = block.location;
    // Get the block's location
    const dimension = block.dimension;
    if (!block || !item) {
        return;
    }
    // Check if the item used is Flint and Steel AND the block is a Gold Block
    if (item.typeId === "minecraft:flint_and_steel" && block.typeId === "decayed:super_tnt") {
        // Remove the block (replace it with air)
        block.setType("minecraft:air");
        dimension.spawnEntity("misc:primed_supertnt", {
            x: blockPos.x + 0.5,
            y: blockPos.y,
            z: blockPos.z + 0.5
        });
    }
});
///////////////////////////////////////////////Blue Fire Block//////////////////////////////////////////////////////
function applySpeedEffect(player) {
    // Apply Speed effect (amplifier of 3) for 10 seconds (200 ticks)
    player.setOnFire(20, true);
}
// Run the event every tick to check if the player is in a fire block
system.runInterval(() => {
    for (const player of world.getPlayers()) {
        const blockAtFeet = player.dimension.getBlock(player.location);
        // Block at player's feet (current position)
        // Check if the player is in a fire block (fire or soul fire)
        if (blockAtFeet && (blockAtFeet.typeId === "decayed:blue_fire_block")) {
            applySpeedEffect(player);
            // Apply Speed effect if in fire block
        }
    }
}, 1);
// Run this check every tick (20 ticks = 1 second)
/**
 * @author Refracted
 * @license MIT Stella Studio - Lum Studio 2022-2025
 * @fileoverview Optimized light Block system oh i am so tired
 */
/** @type {Map<string, boolean>} Cooldown map to track player interactions. */
let interactionCooldown = new Map();
/**
 * Toggles the "block:powered" state on a block and plays a lever click sound.
 *
 * @param {Block} block - The block whose state should be toggled.
 * @param {Player} player - The player who interacted.
 */
function toggleLampState(block, player) {
    const currentPermutation = block.permutation;
    const isPowered = currentPermutation.getState("block:powered");
    if (isPowered === false) {
        block.setPermutation(currentPermutation.withState("block:powered", true));
        // Play the "on" sound using the native API.
        block.dimension.playSound("random.lever_click", block.location, { pitch: 1.0, volume: 0.6 });
    }
    else if (isPowered === true) {
        block.setPermutation(currentPermutation.withState("block:powered", false));
        // Play the "off" sound using the native API.
        block.dimension.playSound("random.lever_click", block.location, { pitch: 1.0, volume: 0.5 });
    }
}
/**
 * Consolidated event handler for player interactions with redstone lamps.
 * Only processes blocks whose typeId starts with "minecraftstorymode:redstone_lamp_".
 */
world.afterEvents.itemStartUseOn.subscribe((data) => {
    const { source: player, block, itemStack } = data;
    if (!block)
        return;
    const playerId = player.id;
    if (interactionCooldown.has(playerId))
        return;
    // Throttle if on cooldown
    // Toggle the lamp's state and play sound.
    toggleLampState(block, player);
    // Set a short cooldown to prevent rapid-fire interactions.
    interactionCooldown.set(playerId, true);
    system.runTimeout(() => {
        interactionCooldown.delete(playerId);
    }, 4);
    // Adjust this pls. this fires approximately 0.1 seconds (4 ticks)
});

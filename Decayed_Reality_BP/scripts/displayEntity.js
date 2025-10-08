import { system } from "@minecraft/server";

const DISPLAY_ENTITY_TYPE = "decayed:cluster";

/**
 * Spawns an invisible armor stand to display a block.
 * @param {import("@minecraft/server").Dimension} dimension The dimension to spawn the entity in.
 * @param {import("@minecraft/server").Vector3} location The location to spawn the display entity.
 * @param {string} itemTypeId The type ID of the block/item to display.
 * @returns {import("@minecraft/server").Entity} The spawned display entity.
 */
export function createDisplayEntity(dimension, location, itemTypeId) {
    // Spawn the entity
    const displayEntity = dimension.spawnEntity(DISPLAY_ENTITY_TYPE, location);

    // Make it hold the item and make it invisible
    system.run(() => {
        displayEntity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${itemTypeId}`);
    });

    return displayEntity;
}

import {
    system,
    Dimension,
    Vector3,
    Entity
} from "@minecraft/server"


/**
 * Spawns an entity to display a block.
 * @param dimension The dimension to spawn the entity in.
 * @param location The location to spawn the display entity.
 * @param itemTypeId The type ID of the block/item to display.
 * @returns The spawned display entity.
 */
export function createDisplayEntity(dimension: Dimension, location: Vector3, itemTypeId: string): Entity {
    // Spawn the entity
    const displayEntity = dimension.spawnEntity("decayed:cluster", location)

    // Make it hold the item and make it invisible
    system.run(() => {
        displayEntity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${itemTypeId}`)
    })

    return displayEntity
}
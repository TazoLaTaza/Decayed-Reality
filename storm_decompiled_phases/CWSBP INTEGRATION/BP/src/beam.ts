import { GameMode, Player, system } from "@minecraft/server";
import { WitherStormModConstants } from "./Constants"
import type {
    Dimension,
    Entity, Vector3,
    VanillaEntityIdentifier
} from "@minecraft/server"

import { vectorLibrary, rangeValue, pullEntityWithVelocity, entityMap, getNearestEntity, calculateAngle, adjustAngle, dimensions } from "./exports"
/**
 * Pulls entities toward a target location using teleport.
 *
 * @param entity The entity to pull.
 * @param target The target entity where to pull to.
 * @param strength The strength magnitude.
 */
export function pullEntityWithTeleport(entity: Entity, target: Entity, strength: number): void {
    const eLoc = entity.location,
        tLoc = target.location

    // Calculate direction vector
    const direction: Vector3 = vectorLibrary.subtract(eLoc, tLoc)

    // Normalize direction
    const length = vectorLibrary.magnitude(direction)
    if (length === 0) return // Prevent divide-by-zero errors

    for (const key of Object.keys(direction) as (keyof Vector3)[]) {
        direction[key] /= length
    }

    const newPosSum = (key: keyof Vector3): number => {
        return eLoc[key] + direction[key] * strength * (key === "y" ? 1.2 : 1)
    }

    // Apply small movement towards the entity
    const newPosition: Vector3 = {
        x: newPosSum("x"), y: newPosSum("y"), z: newPosSum("z")
    }


    try {
        entity.teleport(newPosition)
    } catch (error) {
        console.warn(`Failed to teleport ${entity.typeId}: ${error}`)
    }
}
const creativeOrSpectator = (player: Player): boolean =>
    [GameMode.Creative, GameMode.Spectator].some(gameMode => player.getGameMode() === gameMode)

export function isInsideTractorBeam(
    entityLoc: Vector3,
    headLoc: Vector3,
    viewDir: Vector3,
    radius: number,
    cutoff: number = 300
): boolean {
    const dx = entityLoc.x - headLoc.x;
    const dy = entityLoc.y - headLoc.y;
    const dz = entityLoc.z - headLoc.z;

    let t = dx * viewDir.x + dy * viewDir.y + dz * viewDir.z;
    t = Math.max(0.0, Math.min(cutoff, t));

    const closestX = headLoc.x + viewDir.x * t;
    const closestY = headLoc.y + viewDir.y * t;
    const closestZ = headLoc.z + viewDir.z * t;

    const distanceToRay = Math.sqrt(
        (entityLoc.x - closestX) ** 2 +
        (entityLoc.y - closestY) ** 2 +
        (entityLoc.z - closestZ) ** 2
    );

    const distanceFromHead = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const threshold = radius * ((distanceFromHead + 30.0) * 0.014);

    return distanceToRay <= threshold;
}
export default function beam(dimension: Dimension): void {
    // Get types
    const stormHeads = dimension.getEntities({ families: ["wither_storm_head"] })
    const commandedWither = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":commanded_wither_head" })

    stormHeads.forEach(stormHead => {
        if (!stormHead.isValid) return
        const nearbyPlayers = stormHead.dimension.getPlayers()[0]
        if (!nearbyPlayers) return

        try {
            const ridingEntity = stormHead.getComponent("riding")?.entityRidingOn

            if (ridingEntity?.typeId !== "minecraft:ender_dragon") return //wither storm
        } catch (error) { return }

        if (stormHead.getProperty(WitherStormModConstants.MOD_ID + ":death")) return
        const sLoc = stormHead.location

        const getBlock = stormHead.dimension.getBlock(sLoc)
        const isSolidBlock: boolean = getBlock ? (!getBlock.isAir && !getBlock.isLiquid) : false
        if (isSolidBlock) {
            const sBLoc: Vector3 = {
                x: sLoc.x + rangeValue(-16, 16),
                y: sLoc.y + rangeValue(-24, 24),
                z: sLoc.z + rangeValue(-16, 16)
            }
            try {
                stormHead.dimension.createExplosion(sBLoc, 15)
            } catch (error) { }
        }


        if (!stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam") ||
            !stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_target")) return


        // Get nearby entities (within 10 blocks) once per storm head
        const nearbyEntities = stormHead.dimension.getEntities({
            location: sLoc,
            maxDistance: 10,
            excludeTypes: ["misc:raycast"]
        })

        nearbyEntities.forEach(entity => {
            if (!entity.isValid) return

            // Skip certain entity types from being pulled.
            const type = entity.typeId

            const item = entity.getComponent("item")
                ?.itemStack
            if (
                type === WitherStormModConstants.MOD_ID + ":block_cluster" ||
                type === "minecraft:wither" ||
                type === WitherStormModConstants.MOD_ID + ":firework_bundle" ||
                !entity.hasComponent("type_family") ||
                entity.getComponent("type_family")?.hasTypeFamily("wither_storm") ||
                entity.hasComponent("projectile") ||
                item?.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool")
            ) return


            if (entity instanceof Player) {
                if (creativeOrSpectator(entity)) return
            }
            pullEntityWithVelocity(entity, stormHead, 0.3, undefined, false)
        })
    })
    commandedWither.forEach(cWither => {
        if (!cWither.isValid) return
        if (!cWither.getProperty(WitherStormModConstants.MOD_ID + ":has_beam"))
            return


        const viewDir = cWither.getViewDirection()
        const cLoc = cWither.location

        //block absorbing function
        const block = cWither.dimension.getBlockFromRay(cLoc, viewDir,
            { maxDistance: 70 })?.block
        if (!block) return
        // console.warn(block.typeId)


        const nearbyEntities = cWither.dimension.getEntities({
            location: cLoc,
            maxDistance: 128
        }).filter(entity => entity.typeId !== "minecraft:wither" && // Skip certain entity types from being pulled.
            entity.typeId !== WitherStormModConstants.MOD_ID + ":firework_bundle" &&
            (entity.typeId === WitherStormModConstants.MOD_ID + ":block_cluster" ||
                (!entity.getComponent("type_family")?.hasTypeFamily("wither_storm") &&
                    !entity.hasComponent("projectile"))))

        nearbyEntities.forEach(entity => {
            if (!entity.isValid) return
            const type = entity.typeId
            if (type === "minecraft:ender_dragon" &&
                entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm") return
            if (entity.getComponent("type_family")?.hasTypeFamily("beacon") && type === WitherStormModConstants.MOD_ID + ":block_cluster" || type === "minecraft:item") return;


            const eLoc = entity.location

            if (isInsideTractorBeam(eLoc, cLoc, viewDir, 4.0, 128)) {
                if (!entityMap.has(entity))
                    entityMap.set(entity, cWither)

                if (!entity.isValid)
                    return

                const cWitherN = entityMap.get(entity)
                if (!cWitherN?.isValid)
                    return


                const targetAngle = calculateAngle(
                    cLoc,
                    eLoc
                )

                if (type !== WitherStormModConstants.MOD_ID + ":block_cluster" &&
                    getNearestEntity(cWitherN, entity) < 7) {
                    cWitherN.setRotation({ x: 45, y: adjustAngle(cWitherN.getRotation(), targetAngle, 8) })
                }

                if (entity instanceof Player) {
                    if (creativeOrSpectator(entity)) return
                    pullEntityWithVelocity(entity, cWitherN, 0.2, undefined, false)

                    if (entity.getProperty(WitherStormModConstants.MOD_ID + ":is_beamed")) return
                    entity.setProperty(WitherStormModConstants.MOD_ID + ":is_beamed", true)
                } else if (type === WitherStormModConstants.MOD_ID + ":block_cluster") return
                else pullEntityWithVelocity(entity, cWitherN, 0.2, undefined, false)

                if (!entity.hasTag("absorbed")) entity.addTag("absorbed")
            } else {
                if (type === WitherStormModConstants.MOD_ID + ":block_cluster" && entity.hasTag("absorbed")) entity.removeTag("absorbed")
                entityMap.delete(entity)
                if (entity instanceof Player) {
                    if (!entity.getProperty(WitherStormModConstants.MOD_ID + ":is_beamed")) return
                    entity.setProperty(WitherStormModConstants.MOD_ID + ":is_beamed", false)
                }
            }
        })
    })
}
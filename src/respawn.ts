import { system } from "@minecraft/server"
import type { Player, Dimension } from "@minecraft/server"

export async function fixStormDistance(player: Player, dimension: Dimension, shouldRespawn?: boolean): Promise<void> {
    const stormSevereds = [
        ...dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm_body"] }),
        ...dimension.getEntities({ type: "decayed:wither_storm_entity", families: ["wither_storm_body"] })
    ].filter(e => {
            const variant = e.getComponent("minecraft:variant")?.value ?? 0
            return [14, 15].includes(variant)
        })
    const storms = [
        ...dimension.getEntities({ type: "minecraft:ender_dragon", families: ["main_wither_storm"] }),
        ...dimension.getEntities({ type: "decayed:wither_storm_entity", families: ["main_wither_storm"] })
    ]
    const camera = player.camera

    if (!storms[0]) return
    for (const entity of stormSevereds) {
        entity.kill()
        entity.remove()
    }

    const preLength = storms.length
    let length = 0


    for (const entity of storms) {
        const { location } = entity
        length++
        if (!!shouldRespawn) {
            const isProcActive = entity.hasComponent("minecraft:is_stunned")
            const procScaleX = entity.getProperty("decayed:proc_scale_x") as number,
                procScaleY = entity.getProperty("decayed:proc_scale_y") as number,
                procScaleZ = entity.getProperty("decayed:proc_scale_z") as number


            const skinId = entity.getComponent("minecraft:skin_id")?.value as 1 | 2 | 3 // destroyer or devour identity value
            const variant = entity.getComponent("minecraft:variant")?.value ?? 1 // stage value
            const markVariant = entity.getComponent("minecraft:mark_variant")?.value ?? 0 // vortex value
            const newStorm = entity.dimension.spawnEntity(entity.typeId, location)
            entity.kill()
            entity.remove()

            const eventId: string = skinId === 1 ? "wither_storm_entity_respawn" : skinId === 2 ? "play_dead" : "devour_phase1"
            newStorm.triggerEvent(`decayed:${eventId}`)

            let newEventId = "decayed:phase" + ((variant - 1) / 10 + 4 + (variant > 6 ? 0.4 : 0))
            if (variant !== 1 && variant < 13) {
                newStorm.triggerEvent(newEventId)
            }
            if (variant > 16) {
                newEventId = "decayed:respawn_devour_phase" + (variant - 15)
                newStorm.triggerEvent(newEventId)
            }
            newStorm.triggerEvent(`devour:debris_vortex_level${markVariant}`)
            if (isProcActive) {
                newStorm.triggerEvent("decayed:procedural_evolve_on")
                newStorm.setProperty("decayed:proc_scale_x", procScaleX)
                newStorm.setProperty("decayed:proc_scale_y", procScaleY)
                newStorm.setProperty("decayed:proc_scale_z", procScaleZ)
            }

            await system.waitTicks(3)
        }

        camera.setCamera("minecraft:free", { location })
        if (preLength === length) {
            let i = 0
            const tick = system.runInterval(() => {
                camera.clear()

                if (i > 40) system.clearRun(tick)
                i++
            }, 1)
        } else { await system.waitTicks(1); continue }
    }
}
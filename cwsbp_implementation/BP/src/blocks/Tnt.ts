import type {
    BlockComponentRegistry,
    VanillaEntityIdentifier
} from "@minecraft/server"
import { BlockPermutation, system } from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import { playSound, rangeValue } from "../exports"

interface SoundParams {
    readonly sound?: string
}

export function registerTnt(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:tnt_fuse`, {
        onRedstoneUpdate: ({ block, powerLevel }, { params }) => {
            const { permutation, dimension } = block
            const { sound } = params as SoundParams

            const soundId: string = sound ?? "random.fuse"
            const blockId = block.typeId as VanillaEntityIdentifier

            const bLoc = block.location
            let changeRotation: number | undefined

            if (powerLevel > 0) {
                if (soundId === "block.fbomb.fuse") {
                    dimension.runCommand("stopsound @a block.fbomb.pulse")
                    playSound(block.dimension, bLoc, 256, soundId)

                    const fDirection = permutation.getState("minecraft:cardinal_direction")
                    if (fDirection) {
                        const checkRotation: Record<typeof fDirection, number> = {
                            north: 0,
                            south: 180,
                            east: 90,
                            west: -90
                        }

                        changeRotation = checkRotation[fDirection]
                    }
                } else dimension.playSound(soundId, bLoc)

                bLoc.x += 0.5
                bLoc.z += 0.5
                const tnt = dimension.spawnEntity(blockId, bLoc)
                if (tnt) {
                    if (changeRotation !== undefined) tnt.setRotation({ x: 0, y: changeRotation })
                    tnt.applyImpulse({ x: rangeValue(-0.1, 0.1), y: 0.25, z: rangeValue(-0.1, 0.1) })
                }
                if (!block.typeId.includes("firework_bundle")) {
                    block.setType("minecraft:air")
                } else {
                    block.setPermutation(BlockPermutation.resolve("witherstormmod:has_lit", { "witherstormmod:has_lit": true }))
                    system.runTimeout(() => block.setType("minecraft:air"), 600)
                }
            }
        }
    })
}

import {
    Direction
} from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes, getSetState } from "../Constants"
import type {
    BlockComponentRegistry,
    VectorXZ
} from "@minecraft/server"

export function registerTorch(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:torch_particle`, {
        onTick: ({ block: { permutation, location, dimension } }) => {
            if (Math.floor(Math.random() * 10) != 0) return

            const particles = [
                "minecraft:basic_smoke_particle", `${WitherStormModConstants.MOD_ID}:tainted_torch`
            ] as const

            const face = getSetState(SetOrGetTypes.Get, permutation, "minecraft:block_face")
            location.x += 0.5
            location.y += 0.7
            location.z += 0.5

            if (face === "up") {
                for (const particle of particles)
                    dimension.spawnParticle(particle, location)
            } else {
                const direction: Direction = Direction[face!.charAt(0).toUpperCase() + face!.slice(1) as keyof typeof Direction]
                const directionOffset: VectorXZ = { x: direction === Direction.East ? -1 : direction === Direction.West ? 1 : 0, z: direction === Direction.South ? -1 : direction === Direction.North ? 1 : 0 }
                const xzOffset: number = 0.22
                const yOffset: number = 0.27


                for (const particle of particles) {
                    dimension.spawnParticle(particle, {
                        x:
                            location.x +
                            xzOffset * directionOffset.x,
                        y: location.y + yOffset,
                        z:
                            location.z +
                            xzOffset * directionOffset.z
                    })
                }
            }
        }
    })
}

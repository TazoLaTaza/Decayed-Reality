import type {
    BlockComponentRegistry
} from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes, getSetState } from "../Constants"

export function registerPressurePlate(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:pressure_plate`, {
        onTick: ({ block }) => {
            const { permutation } = block
            const beforePowerState = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`) as boolean
            let poweredState = false
            const bLoc = block.center()
            bLoc.y = Math.floor(bLoc.y)

            const ifStone = block.hasTag("stone")
            const entities = block.dimension.getEntities({ location: bLoc, maxDistance: 0.83 })

            for (const entity of entities) {
                if (entity?.typeId === "minecraft:item" && ifStone) continue
                if (entity?.isValid) {
                    poweredState = true
                    break
                }
            }

            if (block.isAir ||
                beforePowerState === poweredState) return

            const soundId = `click_${poweredState ? "on" : "off"}.${ifStone ? "stone" : "wooden"}_pressure_plate` as const
            block.dimension.playSound(soundId, bLoc)
            block.setPermutation(getSetState(SetOrGetTypes.Set, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`, poweredState))
        }
    })
}

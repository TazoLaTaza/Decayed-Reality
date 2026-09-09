import type {
    BlockComponentRegistry
} from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes, getSetState } from "../Constants"

export function registerTrapdoor(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:trapdoor`, {
        onRedstoneUpdate: ({ block, powerLevel }) => {
            const { location: bLoc,
                permutation
            } = block

            const openState = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`)
            const isPowered = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`)
            const hasRedstonePower = powerLevel > 0

            let newPermutation = getSetState(SetOrGetTypes.Set, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`, !isPowered)

            const toggleOpen = () => newPermutation = getSetState(SetOrGetTypes.Set, newPermutation, `${WitherStormModConstants.MOD_ID}:open_bit`, !openState)

            const play = (action: boolean) => block.dimension.playSound((action ? "open" : "close") + ".wooden_trapdoor", bLoc)

            if (isPowered && !hasRedstonePower) {
                if (openState) {
                    toggleOpen()
                    play(!openState)
                }
                block.setPermutation(newPermutation)
            } else if (!isPowered && hasRedstonePower) {
                if (!openState) {
                    toggleOpen()
                    play(!openState)
                }
                block.setPermutation(newPermutation)
            }
        }, onPlayerInteract: ({ block }) => {
            const { permutation } = block
            const openState = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`)
            const openClose = (openState ? "open" : "close") + ".wooden_trapdoor"

            block.setPermutation(getSetState(SetOrGetTypes.Set, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`, !openState))
            block.dimension.playSound(openClose, block.location)
        }
    })
}

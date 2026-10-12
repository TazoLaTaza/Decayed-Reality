import type {
    BlockComponentRegistry, Vector3
} from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes, getSetState } from "../Constants"

export function registerDoor(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:door`, {
        onRedstoneUpdate: ({ block, powerLevel }) => {
            const { permutation,
                location: bLoc
            } = block

            const isPowered = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`) as boolean
            const openState = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`) as boolean
            const hasRedstonePower = powerLevel > 0

            const play = (action: boolean) => block.dimension.playSound(`${action ? "open" : "close"}.wooden_door`, bLoc)
            const event = (ev: () => void): boolean => {
                if (isPowered && !hasRedstonePower) {
                    if (openState) {
                        ev()
                    }
                } else if (!isPowered && hasRedstonePower) {
                    if (!openState) {
                        ev()
                    }
                } else return false
                return true
            }
            const succeed = event(() => play(!openState))
            if (!succeed) return

            block.getParts()?.forEach(part => {
                let newPermutation = getSetState(SetOrGetTypes.Set, part.permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`, !isPowered)
                const toggleOpen = () => newPermutation = getSetState(SetOrGetTypes.Set, newPermutation, `${WitherStormModConstants.MOD_ID}:open_bit`, !openState)

                const succeed = event(toggleOpen)
                if (!succeed) return

                part.setPermutation(newPermutation)
            })
        },
        beforeOnPlayerPlace: event => {
            const { permutationToPlace, block } = event


            const directionState = getSetState(SetOrGetTypes.Get, permutationToPlace, "minecraft:cardinal_direction")
            const checkDoor: Vector3 = {
                x: directionState === "north" ? -1 : directionState === "south" ? 1 : 0,
                y: 0,
                z: directionState === "east" ? -1 : directionState === "west" ? 1 : 0
            }
            const checkBlock: Vector3 = {
                x: directionState === "north" ? 1 : directionState === "south" ? -1 : 0,
                y: 0,
                z: directionState === "east" ? 1 : directionState === "west" ? -1 : 0
            }

            const doorNeighbor = block.offset(checkDoor)

            let checked = doorNeighbor?.typeId.endsWith("door")
            for (let i = 0; i <= 1; i++) {
                if (checked) break
                checkBlock.y += i
                const blockNeighbor = block.offset(checkBlock)

                if (blockNeighbor?.isSolid) { checked = checked || true; break }
            }
            if (!checked) return

            const flipState = getSetState(SetOrGetTypes.Set, permutationToPlace, `${WitherStormModConstants.MOD_ID}:door_hinge_bit`, true)
            event.permutationToPlace = flipState
        },
        onPlayerInteract: ({ block }) => {
            const { permutation, dimension, location } = block

            const openState = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`) as boolean
            const openClose = !openState ? "open" : "close"

            dimension.playSound(`${openClose}.wooden_door`, location)

            block.getParts()?.forEach(part => {
                const setPerm = getSetState(SetOrGetTypes.Set, part.permutation, `${WitherStormModConstants.MOD_ID}:open_bit`, !openState)
                part.setPermutation(setPerm)
            })
        }
    })
}

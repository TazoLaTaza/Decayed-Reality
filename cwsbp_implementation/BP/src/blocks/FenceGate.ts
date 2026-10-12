import type {
    BlockComponentRegistry,
    Block
} from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes, getSetState } from "../Constants"

function getBesides(blocks: (Block | undefined)[]): Block[] {
    return blocks.filter(d => d !== undefined)
}
export function registerFenceGate(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:fence_gate`, {
        onRedstoneUpdate: ({ block, powerLevel }) => {
            const { location: bLoc,
                permutation } = block

            const directionState = getSetState(SetOrGetTypes.Get, permutation, "minecraft:cardinal_direction")
            const openState = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:gate_open_bit`) as number > 0 ? 0 : directionState === "north" || directionState === "west" ? 2 : 1
            const isPowered = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`)
            const hasRedstonePower = powerLevel > 0

            let newPermutation = getSetState(SetOrGetTypes.Set, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`, !isPowered)

            const toggleOpen = () => newPermutation = getSetState(SetOrGetTypes.Set, newPermutation, `${WitherStormModConstants.MOD_ID}:gate_open_bit`, openState)

            const play = (action: boolean) => block.dimension.playSound(`${action ? "close" : "open"}.fence_gate`, bLoc)

            if (isPowered && !hasRedstonePower) {
                if (!openState) {
                    toggleOpen()
                    play(!openState)
                }
            } else if (!isPowered && hasRedstonePower) {
                if (!!openState) {
                    toggleOpen()
                    play(!openState)
                }
            } else return
            block.setPermutation(newPermutation)
        },
        onTick: ({ block }) => {
            const ns = getBesides([block.north(), block.south()])
            const ew = getBesides([block.east(), block.west()])

            const { permutation } = block
            const directionState = getSetState(SetOrGetTypes.Get, permutation, "minecraft:cardinal_direction") ?? "south"

            const direction: Record<typeof directionState, Block[]> = {
                north: ew,
                south: ew,
                east: ns,
                west: ns
            }

            const wallState = (direction[directionState].some(b => b.typeId.endsWith("wall"))) ? true : false
            block.setPermutation(getSetState(SetOrGetTypes.Set, permutation, `${WitherStormModConstants.MOD_ID}:in_wall_bit`, wallState))
        },
        onPlayerInteract: ({ block, player }) => {
            const { permutation, location } = block
            if (!player) return

            const openState = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:gate_open_bit`) as number
            const openClose = (!openState ? "open" : "close") + ".fence_gate"
            let directionToOpen: number = 0
            if (!openState) {
                const direction = getSetState(SetOrGetTypes.Get, permutation, "minecraft:cardinal_direction")

                const rotation = player.getRotation().y
                directionToOpen = Math.abs(rotation) > (direction!.endsWith("th") ? 90 : 0) ? 1 : 2
            }

            block.setPermutation(getSetState(SetOrGetTypes.Set, permutation, `${WitherStormModConstants.MOD_ID}:gate_open_bit`, directionToOpen))
            block.dimension.playSound(openClose, location)
        }
    })
}

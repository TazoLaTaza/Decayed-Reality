import type {
    BlockComponentRegistry,
    Block
} from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes, getSetState } from "../Constants"

interface TypeParams {
    readonly type: "wall" | "glass_pane"
}

export function registerBlockConnection(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:block_connection`, {
        beforeOnPlayerPlace: (data, { params }) => { // must require a type parameter
            const { type } = params as TypeParams
            const typeId = data.permutationToPlace.type.id
            let warnMess: string | undefined

            if (!type) {
                warnMess = "must require a type parameter!"
            } else if (type !== "wall" && type !== "glass_pane") {
                warnMess = `Invalid type parameter '${type}'. Only availables are 'wall' and 'glass_pane'`
            }

            if (warnMess) {
                data.cancel = true
                console.warn("Cannot place block " + typeId, warnMess)
            }
        },
        onTick: ({ block }, { params }) => {
            const { type } = params as TypeParams

            let { permutation } = block
            const north = block.north(),
                south = block.south(),
                east = block.east(),
                west = block.west()

            let checkConditions: (blockToCheck: Block, detectState?: "directions" | "above") => boolean
            let stateType: `${typeof WitherStormModConstants.MOD_ID}:wall_connection_type_` | `${typeof WitherStormModConstants.MOD_ID}:connection_`

            if (type === "wall") {
                stateType = `${WitherStormModConstants.MOD_ID}:wall_connection_type_`
                const above = block.above()

                type Detect = "directions" | "above"
                checkConditions = function checkConditions(blockToCheck: Block, detectState?: Detect): boolean {
                    const isSolid = !blockToCheck.isAir && !blockToCheck.isLiquid
                    if (!isSolid) return false
                    const blockId = blockToCheck.typeId
                    const blockPerm = blockToCheck.permutation
                    if (!blockPerm) return false
                    const namespaces = blockId.split(":")
                    const blockHalf: boolean = detectState === "above" ? (namespaces[0] === "minecraft" ? !blockPerm.getState("top_slot_bit") : !blockPerm.getState("minecraft:vertical_half")) : isSolid

                    if (blockId.endsWith("stairs") || blockHalf) return true
                    else return false
                }

                if (above) {
                    const tallState = checkConditions(above, "above")
                    permutation = getSetState(SetOrGetTypes.Set, permutation, `${WitherStormModConstants.MOD_ID}:wall_post_bit`, tallState)
                }
            } else {
                stateType = `${WitherStormModConstants.MOD_ID}:connection_`

                checkConditions = function checkConditions(blockToCheck: Block): boolean {
                    const blockId = blockToCheck.typeId
                    const blockPerm = blockToCheck.permutation
                    if (!blockPerm) return false
                    const isSolid = !blockToCheck.isAir && !blockToCheck.isLiquid
                    if (!isSolid) return false

                    if (["stairs", "wall"].some(id => blockId.endsWith(id)) || blockId.includes("glass") || blockToCheck.isSolid) return true
                    else return false
                }
            }

            const connect = [
                [north, "north"],
                [south, "south"],
                [east, "east"],
                [west, "west"]
            ] as const
            for (const [neighbor, direction] of connect) {
                const connectState = neighbor ? checkConditions(neighbor) : false
                permutation = getSetState(SetOrGetTypes.Set, permutation, `${stateType}${direction}`, connectState)
            }

            if (block.isAir) return
            block.setPermutation(permutation)
        }
    })
}
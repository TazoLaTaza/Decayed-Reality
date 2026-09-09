import type {
    BlockComponentRegistry
} from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes, getSetState } from "../Constants"

export function registerButton(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:button`, {
        beforeOnPlayerPlace: event => {
            const { permutationToPlace } = event

            if (permutationToPlace &&
                getSetState(SetOrGetTypes.Get, permutationToPlace, "minecraft:block_face") === "down") event.permutationToPlace = getSetState(SetOrGetTypes.Set, permutationToPlace, `${WitherStormModConstants.MOD_ID}:placed_down`, true)
        },
        onTick: ({ block }) => {
            if (block.isAir || block.isLiquid) return
            const { permutation } = block
            const pushState = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:button_pressed_bit`)

            const bLoc = block.location
            const soundId = `random.${block.hasTag("stone") ? "" : "wood_"}click`

            block.setPermutation(getSetState(SetOrGetTypes.Set, permutation, `${WitherStormModConstants.MOD_ID}:button_pressed_bit`, !pushState))
            block.dimension.playSound(soundId, bLoc, { pitch: 0.5 })
        },
        onPlayerInteract: ({ block }) => {
            const { permutation,
                location: bLoc
            } = block
            const pushState = getSetState(SetOrGetTypes.Get, permutation, `${WitherStormModConstants.MOD_ID}:button_pressed_bit`)
            if (pushState) return

            const soundId = `random.${block.hasTag("stone") ? "" : "wood_"}click`

            block.setPermutation(getSetState(SetOrGetTypes.Set, permutation, `${WitherStormModConstants.MOD_ID}:button_pressed_bit`, !pushState))
            block.dimension.playSound(soundId, bLoc, { pitch: 0.6 })
        }
    })
}

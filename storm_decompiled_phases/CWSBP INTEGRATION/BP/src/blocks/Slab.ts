import {
    Direction,
    EquipmentSlot,
    GameMode,
    ItemStack,
    system
} from "@minecraft/server"
import type { BlockComponentRegistry, Vector3 } from "@minecraft/server"
import { WitherStormModConstants, SetOrGetTypes, getSetState } from "../Constants"

export function registerSlab(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:slab_beforeplace`, {
        beforeOnPlayerPlace: data => {
            const { player, block, face: f } = data
            if (!player?.isValid) return

            const equipment = player.getComponent("equippable")!.getEquipmentSlot(EquipmentSlot.Mainhand)
            if (!equipment.hasItem()) return

            const face: Vector3 = { x: f === Direction.East ? -1 : f === Direction.West ? 1 : 0, y: f === Direction.Down ? 1 : f === Direction.Up ? -1 : 0, z: f === Direction.North ? 1 : f === Direction.South ? -1 : 0 }

            const blockToCheck = block.offset(face)
            if (!blockToCheck || getSetState(SetOrGetTypes.Get, blockToCheck.permutation, `${WitherStormModConstants.MOD_ID}:is_double`) || blockToCheck.typeId !== equipment.typeId) return

            if (f === Direction.Up || f === Direction.Down) {
                const state = getSetState(SetOrGetTypes.Get, blockToCheck.permutation, "minecraft:vertical_half")
                const sound = blockToCheck.hasTag("wood") ? "wood" : "stone"
                if (
                    (f === Direction.Up && state === "bottom") ||
                    (f === Direction.Down && state === "top")
                ) {
                    data.cancel = true
                    if (player.getGameMode() !== GameMode.Creative) {
                        const { amount, typeId: id } = equipment.getItem() as ItemStack
                        const newItem = amount > 1 ? new ItemStack(id, amount - 1) : undefined
                        system.run(() => equipment.setItem(newItem))
                    }

                    system.run(() => {
                        blockToCheck.setPermutation(getSetState(SetOrGetTypes.Set, blockToCheck.permutation, `${WitherStormModConstants.MOD_ID}:is_double`, true))
                        blockToCheck.setWaterlogged(false)
                        blockToCheck.dimension.playSound(`place.${sound}`, blockToCheck.location, { pitch: 0.8 })
                    })
                }
            }
        }
    })

    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:slab_destroy`, {
        onPlayerBreak: ({ brokenBlockPermutation, player, block: { dimension, location } }) => {
            if (!player?.isValid) return

            const equipment = player.getComponent("equippable")!.getEquipment(EquipmentSlot.Mainhand)
            if (!equipment || player.getGameMode() == GameMode.Creative) return

            const hasST = equipment.getComponent("enchantable")?.hasEnchantment("silk_touch")
            if (!hasST) return

            dimension.spawnItem(
                new ItemStack(brokenBlockPermutation.type.id),
                location
            )
        }
    })
}
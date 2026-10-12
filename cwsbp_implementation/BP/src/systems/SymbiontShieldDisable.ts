import { WitherStormModConstants } from "../Constants"
import { EquipmentSlot, Player } from "@minecraft/server"
import type { EntityHitEntityAfterEvent } from "@minecraft/server"

export function disableShield(data: EntityHitEntityAfterEvent) {
    const { damagingEntity, hitEntity } = data
    if (damagingEntity.typeId !== WitherStormModConstants.MOD_ID + ":withered_symbiont" || !(hitEntity instanceof Player) || !hitEntity.isSneaking) return

    const equip = hitEntity.getComponent("equippable")
    const slots = [equip!.getEquipment(EquipmentSlot.Mainhand), equip!.getEquipment(EquipmentSlot.Offhand)]
    for (const slot of slots) {
        if (slot?.typeId === "minecraft:shield") {
            slot.getComponent("cooldown")!.startCooldown(hitEntity)
            hitEntity.playSound("random.break")
            break
        }
    }
}
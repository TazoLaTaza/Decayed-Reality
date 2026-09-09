import { world, ItemStack, Player, ContainerSlot, EquipmentSlot, GameMode } from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import { rangeValue } from "../exports"

const { afterEvents } = world

export function updateFormidiBlade(player: Player, item: ItemStack, slot: ContainerSlot): void {
    const itemId = item.typeId;
    item.setLore(["§r§8By: MegaMathew200\nRight-click to charge. Attack to create an explosion."])
    slot.setItem(item)

    if (itemId.endsWith(".cooldown")) {
        const cooldown = item.getComponent("cooldown")
        if (cooldown && cooldown.getCooldownTicksRemaining(player) === 0) {
            const enchantable = item.getComponent("enchantable")
            const enchantments = enchantable?.getEnchantments()
            const newItem = new ItemStack(WitherStormModConstants.MOD_ID + ":formidi_blade")
            if (item.nameTag !== undefined) {
                const name = item.nameTag
                newItem.nameTag = name
            }
            if (enchantments && enchantments.length > 0) newItem.getComponent("enchantable")?.addEnchantments(enchantments)
            slot.setItem(newItem)
        }
    }
}

// Release Event
afterEvents.itemReleaseUse.subscribe(({ source, itemStack, useDuration }) => {
    if (source.typeId !== "minecraft:player" || !itemStack) return

    const itemId = itemStack.typeId
    if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":formidi_blade")) {
        if (itemId.endsWith(".cooldown") || itemId.endsWith(".1")) return

        const duration = Math.min(2, Math.floor((9999 * 20 - useDuration) / 20)) //yeh.
        const inventoryComp = source.getComponent("inventory")
        if (!inventoryComp) return
        const item = inventoryComp.container
        if (!item) return
        const slot = source.selectedSlotIndex
        const enchantable = itemStack.getComponent("enchantable")
        if (!enchantable) return
        const enchantments = enchantable.getEnchantments()

        let bladeType = 0
        if (duration >= (itemId.endsWith(".0") ? 1 : 2)) bladeType++

        const newItem = new ItemStack(`witherstormmod:formidi_blade.${bladeType}`)
        newItem.getComponent("enchantable")?.addEnchantments(enchantments)
        if (itemStack.nameTag !== undefined) {
            const name = itemStack.nameTag
            newItem.nameTag = name
        }
        item.setItem(slot, newItem)
    }
})

// Complete Event
afterEvents.itemCompleteUse.subscribe(({ source, itemStack }) => {
    if (!itemStack) return

    const itemId = itemStack.typeId
    if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":formidi_blade")) { // just in case if somebody had the guts to use it for 9999 seconds
        if (itemId.endsWith(".cooldown") || itemId.endsWith(".1")) return

        const inventoryComp = source.getComponent("inventory")
        if (!inventoryComp) return
        const item = inventoryComp.container
        if (!item) return
        const slot = source.selectedSlotIndex
        const enchantable = itemStack.getComponent("enchantable")
        if (!enchantable) return
        const enchantments = enchantable.getEnchantments()

        const newItem = new ItemStack(WitherStormModConstants.MOD_ID + ":formidi_blade.1")
        newItem.getComponent("enchantable")?.addEnchantments(enchantments)
        if (itemStack.nameTag !== undefined) {
            const name = itemStack.nameTag
            newItem.nameTag = name
        }
        item.setItem(slot, newItem)
    }
})

// Hit/Explosion Event
afterEvents.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => {
    if (!damagingEntity?.isValid ||
        !hitEntity.isValid ||
        !(damagingEntity instanceof Player)) return

    const equippable = damagingEntity.getComponent("equippable")
    if (!equippable) return
    const itemMain = equippable.getEquipmentSlot(EquipmentSlot.Mainhand)
    const itemStack = itemMain?.getItem()
    if (!itemMain || !itemStack) return

    const itemId = itemStack.typeId
    if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":formidi_blade")) {
        if (itemId.endsWith("cooldown") || (!itemId.includes(".") && damagingEntity.getGameMode() != GameMode.Creative)) return
        hitEntity.dimension.playSound("formidi_blade.decharge", hitEntity.location, { pitch: rangeValue() })
        const explosionRange = 0.6 * (itemId.endsWith(".0") ? 4 : itemId.endsWith(".1") ? 6 : 1)

        hitEntity.dimension.createExplosion(hitEntity.location, explosionRange, { breaksBlocks: false, source: damagingEntity })
        const { x, y, z } = damagingEntity.location
        const command = `execute positioned ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} run camerashake `
        damagingEntity.dimension.runCommand(command + "stop @a[r=5]")
        for (let duration = 0.3; duration <= 1.5; duration += 0.3) {
            damagingEntity.dimension.runCommand(command + `add @a[r=5] 0.1 ${duration.toFixed(1)} positional`)
        }
        if (itemId.endsWith(".cooldown")) {
            const cooldown = itemStack.getComponent("cooldown")
            if (cooldown) cooldown.startCooldown(damagingEntity)
        }
        else {
            const enchantable = itemStack.getComponent("enchantable")
            if (!enchantable) return
            const enchantments = enchantable.getEnchantments()
            const newItem = new ItemStack(WitherStormModConstants.MOD_ID + ":formidi_blade.cooldown")
            newItem.getComponent("cooldown")?.startCooldown(damagingEntity)
            newItem.getComponent("enchantable")?.addEnchantments(enchantments)
            if (itemStack.nameTag !== undefined) {
                const name = itemStack.nameTag
                newItem.nameTag = name
            }
            itemMain.setItem(newItem)
        }
    }
})

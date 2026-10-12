import { world, system, Player, GameMode, EquipmentSlot, ItemStack, ItemComponentRegistry } from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import type { ContainerSlot, Vector3 } from "@minecraft/server"
import { rangeValue } from "../exports"
import { hurtCancel, tentacleSpikeSpawn } from "../entities/WitheredSymbiont"

export function updateEyeOfTheStorm(player: Player, item: ItemStack, slot: ContainerSlot): void {
    const itemId = item.typeId
    let it = item
    const enchantable = item.getComponent("enchantable")
    const enchantments = enchantable?.getEnchantments()

    const sharpnessLvl = enchantable?.getEnchantment("minecraft:sharpness")?.level ?? 0
    const baseStats = 12 + Math.round(sharpnessLvl * 1.25)

    const healthComp = player.getComponent("health")
    if (!healthComp) return
    const playerHealth = healthComp.currentValue / healthComp.effectiveMax * 5
    const itemStats: number | undefined = player.getGameMode() === GameMode.Creative || playerHealth < 1 ? undefined : Math.round(playerHealth)

    const newItemId = itemId.includes(".") ? itemId.substring(0, itemId.lastIndexOf(".")) + `${!itemStats ? "" : `.${itemStats}`}` : itemId + `${!itemStats ? "" : `.${itemStats}`}`
    if (!!item.getLore()[0] && itemId === newItemId) return
    it = new ItemStack(newItemId)
    if (item.nameTag !== undefined) {
        const name = item.nameTag
        it.nameTag = name
    }
    if (enchantable && enchantments) it.getComponent("enchantable")?.addEnchantments(enchantments)
    it.setLore([`§r${!itemStats ? "" : `§3${baseStats.toString()} Base Damage\n§c-${itemStats} Attack Damage Reduced\n`}§8By: blueskullz`])
    slot.setItem(it)
}

export function registerEyeOfTheStormComponents(itemComponentRegistry: ItemComponentRegistry) {
    // Items
    // On Consume
    itemComponentRegistry.registerCustomComponent(WitherStormModConstants.MOD_ID + ":cure", {
        onConsume: ({ source }) => {
            if (source.hasTag("sick")) {
                if (!source.hasTag("eaten_soup")) {
                    source.dimension.playSound("mob.zombie.remedy", source.location, {
                        volume: rangeValue(1.0, 2.0),
                        pitch: rangeValue(0.30, 1)
                    })
                } source.addTag("eaten_soup")
            }

            const sequences = [
                ["regeneration", 60],
                ["absorption", 15]
            ] as const

            for (const [effectId, duration] of sequences) {
                source.addEffect(`minecraft:${effectId}`, duration * 20, { amplifier: 1 })
            }
        }
    })
    itemComponentRegistry.registerCustomComponent(WitherStormModConstants.MOD_ID + ":withered_flesh_effects", {
        onConsume: ({ source }) => {
            if (Math.random() < 0.3) source.addEffect("weakness", 65 * 20, { amplifier: 1 })
            if (Math.random() < 0.8) source.addEffect("wither", 15 * 20, { amplifier: 1 })
        }
    })
    itemComponentRegistry.registerCustomComponent(WitherStormModConstants.MOD_ID + ":withered_spider_eye_effects", {
        onConsume: ({ source }) => {
            if (Math.random() < 0.3) source.addEffect("poison", 20 * 20, { amplifier: 1 })
            source.addEffect("wither", 8 * 20, { amplifier: 1 })
        }
    })
}

// Entity Hurt Event (Eye of the Storm spike spawning logic)
world.beforeEvents.entityHurt.subscribe(data => {
    const damagingEntity = data.damageSource.damagingEntity
    const hurtEntity = data.hurtEntity
    if (!damagingEntity?.isValid) return

    //symbiont function
    const cancel = hurtCancel(damagingEntity, hurtEntity)
    data.cancel = cancel
    if (cancel) return

    //eye of the storm function
    const ifAtPlayer = damagingEntity instanceof Player
    if (ifAtPlayer) {
        const equippable = damagingEntity.getComponent("equippable")
        if (!equippable) return
        const equip = equippable.getEquipment(EquipmentSlot.Mainhand)
        if (!equip?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":eye_of_the_storm")) return
    } else if (!damagingEntity.hasTag("has_sword")) return

    const healthComp = damagingEntity.getComponent("health")
    const hitHealthComp = hurtEntity.getComponent("health")
    if (!healthComp || !hitHealthComp) return
    const damagerHealth = healthComp.currentValue / healthComp.effectiveMax

    const ifThis = damagerHealth <= 0.05
    let damagerSpike = ifThis ? 1 : Math.abs(damagerHealth - 1)
    if (ifAtPlayer) {
        const ifThisOrCreative = damagingEntity.getGameMode() === GameMode.Creative || ifThis
        damagerSpike = ifThisOrCreative ? 1 : Math.abs(damagerHealth - 1)
    }

    if (hurtEntity.getComponent("type_family")?.hasTypeFamily("wither_storm_head") ||
        hurtEntity.hasComponent("can_fly")) return

    if (damagerSpike >= Math.random()) {
        const eLoc: Vector3 = hurtEntity.location
        system.run(async () => {
            if (!hurtEntity?.isValid) return
            hurtEntity.clearVelocity()

            const damagedHealth = hitHealthComp?.currentValue ?? 0
            if (damagedHealth === 0) return

            const spawningSequences = [
                [1, 0],
                [4, 0.9],
                [5, 1.3]
            ] as const

            for (const [quantity, radius] of spawningSequences) {
                const spawn = await tentacleSpikeSpawn(hurtEntity, damagingEntity, eLoc, quantity, radius)
                if (spawn) {
                    await system.waitTicks(2);
                    continue
                }
                else break
            }
        })
    }
})

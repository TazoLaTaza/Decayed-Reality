import { world, system, Player, EquipmentSlot, ItemStack, PlatformType } from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import type { RawMessage, ContainerSlot, Entity, Vector3 } from "@minecraft/server"
import { vectorLibrary, getNearestEntity, makeId, colorKeys, formatColors } from "../exports"
import { updateEyeOfTheStorm } from "./EyeOfTheStorm"
import { updateFormidiBlade } from "./FormidiBlade"

const { afterEvents, beforeEvents } = world
 
function amuletGlare(itemStack: ItemStack, player: Player, storm: Entity | undefined, entities: Entity[]): void {
    const pLoc = player.location
    const viewDir = player.getViewDirection()
    const random = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":amulet_type")
    const equipment = player.getComponent("equippable")
    if (!equipment) return
    const mainOrOff: Array<[ItemStack | undefined, string]> = [
        [equipment.getEquipment(EquipmentSlot.Mainhand), EquipmentSlot.Mainhand.toLowerCase()],
        [equipment.getEquipment(EquipmentSlot.Offhand), EquipmentSlot.Offhand.toLowerCase()]
    ]
    const isUpgrade = itemStack.typeId.endsWith(".upgrade")

    function getEntityByColor(color: string): Entity | Player | undefined {
        const dynamicKey = `witherstormmod:${color}_target_${random}`
        const targetValue = itemStack.getDynamicProperty(dynamicKey)

        if (isUpgrade && typeof targetValue === "string") {
            return entities.find(entity => entity.typeId === targetValue)
        }

        return entities.find(entity => entity.getDynamicProperty(dynamicKey))
    }

    function glare(entity: Entity | Player | undefined, color: string): void {
        const setProperty = (shouldReset: boolean, num?: number): void => {
            for (const [equip, hand] of mainOrOff) {
                const type = equip?.getDynamicProperty(WitherStormModConstants.MOD_ID + ":amulet_type")
                if (type !== random) continue

                const id = `witherstormmod:${hand}_${color}_glare`
                if (!shouldReset) player.setProperty(id, num as string | number | boolean)
                else player.resetProperty(id)
            }
        }

        if (!entity)
            setProperty(true)
        else {
            const eLoc = entity.location
            const direction: Vector3 = vectorLibrary.subtract(eLoc, pLoc)

            const mag = vectorLibrary.magnitude(direction)
            if (mag === 0) return // Avoid division by zero

            const dot: number = vectorLibrary.dot(direction, viewDir) / mag

            if (dot > 0)
                setProperty(false, dot)
            else
                setProperty(true)
        }
    }

    const glareCollection = [
        { entity: storm, color: "blue" }
    ]
    for (const color of colorKeys) {
        glareCollection.push({ entity: getEntityByColor(color), color })
    }

    for (const { entity, color } of glareCollection) {
        glare(entity, color)
    }

    if (!player.isSneaking ||
        mainOrOff.every(([itemStack]) => itemStack?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet"))) return

    function getDisplayName(entity: Entity | Player | undefined, color: string): string {
        const dynamicKey = `witherstormmod:${color}_target_${random}`
        const targetValue = itemStack.getDynamicProperty(dynamicKey)

        if (entity instanceof Player) return entity.name

        if (isUpgrade && typeof targetValue === "string") {
            return `entity.${targetValue.replace("minecraft:", "")}.name`
        }

        return entity?.localizationKey ?? "hudScreen.tooltip.empty"
    }

    const stormId = storm?.typeId
    const stormName = storm ? (stormId === "minecraft:ender_dragon" ? "entity.witherstormmod:wither_storm.name" : `entity.${stormId?.replace("command_block", "wither_storm")}.name`) : "No Nearby Wither Storm"

    const rawtext: RawMessage[] = [
        { text: "§9" },
        { translate: stormName },
        { text: `: ${Math.floor(getNearestEntity(player, storm))}\n` }
    ]

    colorKeys.forEach(color => {
        const entity = getEntityByColor(color)
        const name = getDisplayName(entity, color)
        const distance = Math.floor(getNearestEntity(player, entity))

        rawtext.push({ text: formatColors[color] })
        rawtext.push({ translate: name })
        rawtext.push({ text: `: ${distance}${color === "red" ? "" : "\n"}` })
    })

    player.onScreenDisplay.setActionBar({ rawtext })
}

export function amuletAndOthers(player: Player): void {
    if (!player?.isValid) return;
    const entities = player.dimension.getEntities({ location: player.location })
    const equip = player.getComponent("equippable")
    if (!equip) return;
    const equipMain = equip.getEquipment(EquipmentSlot.Mainhand)
    const equipOff = equip.getEquipment(EquipmentSlot.Offhand)
    const storm = entities.find(entity =>
        entity.typeId === WitherStormModConstants.MOD_ID + ":wither_storm" || entity.typeId === WitherStormModConstants.MOD_ID + ":command_block" ||
        (entity.typeId === "minecraft:ender_dragon" && entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm" && !entity.getProperty(WitherStormModConstants.MOD_ID + ":death"))
    )

    //amulet glare
    const equips: [ItemStack | undefined, string][] = [
        [equipMain, "main"],
        [equipOff, "off"]
    ]
    for (const [equipment, type] of equips) {
        if (!equipment ||
            !equipment.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) continue

        amuletGlare(equipment, player, storm, entities)

        //swapping functions(visual)
        let swapProperty = equipment.getDynamicProperty(WitherStormModConstants.MOD_ID + ":swap") as number
        if (swapProperty === undefined) swapProperty = 0
        else swapProperty++
        player.setProperty(`witherstormmod:${type}hand_swap`, swapProperty)
    }

    //setting lore to items
    function amulet(item: ItemStack | undefined, slot?: ContainerSlot): void {
        if (!item) return
        const itemId = item.typeId
        const ifUpgrade = itemId.endsWith(".upgrade")
        if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":amulet") &&
            !item.getLore()[0]) {
            const desc = "description.amulet"
            const device = player.clientSystemInfo.platformType

            let deviceText: string[] = []
            for (let i = 1; i <= 2; i++) {
                deviceText.push(desc + `.control${i}.desktop`)
            }
            switch (device) {
                case PlatformType.Mobile:
                    deviceText = ["hudScreen.tooltip.basic.sneak", desc + ".control2.mobile"]
                    break
                case PlatformType.Console:
                    deviceText = ["B/〇", "LT/ZL/L2"]
                    break
                default: break
            }

            const rawtext: RawMessage[] = [
                { translate: desc, with: { rawtext: [{ translate: deviceText[0] }, { translate: deviceText[1] }] } }
            ]
            if (ifUpgrade) rawtext.push({ translate: desc + ".tracksEntityTypes" })

            item.setLore(rawtext)
            if (slot) slot.setItem(item)
            else equip?.setEquipment(EquipmentSlot.Offhand, item)
        }
    }

    const inventoryComp = player.getComponent("inventory")
    if (!inventoryComp?.container) return;
    const inventory = inventoryComp.container
    for (let i = 0; i < inventory.size; i++) {
        const slot = inventory.getSlot(i)
        const item = slot.getItem()
        if (!item) continue

        const itemId = item.typeId

        //amulet
        amulet(item, slot)
        //eye of the storm
        if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":eye_of_the_storm")) {
            updateEyeOfTheStorm(player, item, slot)
        }
        //formidi blade
        if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":formidi_blade")) {
            updateFormidiBlade(player, item, slot)
        }
    }
    //amulet offhand
    amulet(equipOff)
}

// Swapping Event
afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (source.isSneaking &&
        itemStack.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) {
        const inventoryComp = source.getComponent("inventory")
        if (!inventoryComp) return
        const equipment = inventoryComp.container
        if (!equipment) return
        const swap = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":swap")

        const cooldown = itemStack.getComponent("cooldown")
        if (!cooldown) return
        if (cooldown.getCooldownTicksRemaining(source) > 0) return
        source.playSound("amulet.swap")
        cooldown.startCooldown(source)

        let value: number | undefined
        switch (swap) {
            default:
                value = 0
                break // green
            case 0:
                value = 1
                break // white
            case 1:
                value = 2
                break // red
            case 2:
                break // return to aqua
        }
        itemStack.setDynamicProperty(WitherStormModConstants.MOD_ID + ":swap", value)
        equipment.setItem(source.selectedSlotIndex, itemStack)

        let swapProperty = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":swap") as number
        if (swapProperty === undefined) swapProperty = 0
        else swapProperty++
        source.setProperty(WitherStormModConstants.MOD_ID + ":mainhand_swap", swapProperty)
    }
})

// Binding Event
beforeEvents.playerInteractWithEntity.subscribe(data => {
    const { itemStack, player, target } = data
    if (!itemStack) return

    const { typeId } = itemStack
    const targetId = target.typeId
    const family = target.getComponent("type_family")

    if (!player.isSneaking &&
        typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) {
        if (!family ||
            targetId === "minecraft:ender_dragon" || targetId === "minecraft:armor_stand"
        ) return

        const families = [
            "commanded_wither",
            "wither_storm_head",
            "withered_symbiont",
            "inanimate"
        ] as const
        if (families.some(family => targetId === family)) return

        const upgrade = typeId.endsWith(".upgrade")
        if (upgrade &&
            target instanceof Player
        ) return

        data.cancel = true

        const playerEquip = player.getComponent("equippable")
        if (!playerEquip) return
        const amuType = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":amulet_type")
        const random = amuType ?? makeId()
        if (!amuType) itemStack.setDynamicProperty(WitherStormModConstants.MOD_ID + ":amulet_type", random)
        const entities = player.dimension.getEntities().filter(e => e !== target)

        const swap = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":swap") as number

        function swapColor(swap: number): string {
            let result: string = colorKeys[0]
            switch (swap) {
                default:
                    break // aqua
                case 0:
                    result = colorKeys[1]
                    break // green
                case 1:
                    result = colorKeys[2]
                    break // white
                case 2:
                    result = colorKeys[3]
                    break // red
            }
            return result
        }
        system.run(() => {
            if (!player?.isValid || !playerEquip) return
            if (upgrade) {
                if (colorKeys.every(color =>
                    itemStack.getDynamicProperty(`witherstormmod:${color}_target_${random}`) !== targetId
                )) {
                    player.playSound("amulet.bind")

                    const color: string = swapColor(swap)

                    itemStack.setDynamicProperty(`witherstormmod:${color}_target_${random}`, targetId)
                } else {
                    player.playSound("amulet.unbind")

                    for (const color of colorKeys) {
                        const itemId = itemStack.getDynamicProperty(`witherstormmod:${color}_target_${random}`)
                        if (itemId === targetId) {
                            itemStack.setDynamicProperty(`witherstormmod:${color}_target_${random}`, undefined)
                            break
                        }
                    }
                }
                playerEquip.setEquipment(EquipmentSlot.Mainhand, itemStack)
            } else {
                if (!target?.isValid) return
                if (colorKeys.every(color =>
                    !target.getDynamicProperty(`witherstormmod:${color}_target_${random}`)
                )) {
                    player.playSound("amulet.bind")

                    const color: string = swapColor(swap)

                    entities.forEach(entity => {
                        if (entity.isValid) {
                            entity.setDynamicProperty(`witherstormmod:${color}_target_${random}`, undefined)
                        }
                    })
                    target.setDynamicProperty(`witherstormmod:${color}_target_${random}`, true)
                } else {
                    player.playSound("amulet.unbind")

                    colorKeys.forEach(color =>
                        target.setDynamicProperty(`witherstormmod:${color}_target_${random}`, undefined)
                    )
                }
                if (!amuType) playerEquip.setEquipment(EquipmentSlot.Mainhand, itemStack)
            }
        })
    } else return
})

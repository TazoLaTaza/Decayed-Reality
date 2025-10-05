import { system, world, EquipmentSlot, Player, BlockTypes, ItemUseAfterEvent } from "@minecraft/server"
import { ActionFormData, MessageFormData, ModalFormData } from "@minecraft/server-ui"
//wtf am i looking at - Persom


world.afterEvents.itemStartUseOn.subscribe(event => {
    const item = event.itemStack
    const block = event.block
    const dimension = event.source.dimension
    if (!block || !item)
        return

    if (item.typeId === "decayed:ore_pile" &&
        block.typeId === "decayed:storymode_crafting_table") {
        const facing = block.permutation.getState("minecraft:block_face")
        const location = block.location
        const targetBlock = dimension.getBlock(location)
        if (!targetBlock)
            return

        // Step 1: Set the new block type
        targetBlock.setType(BlockTypes.get("decayed:crafting_table_items"))

        // Step 2: Get the new block and its default permutation
        const updatedBlock = dimension.getBlock(location)
        const permutation = updatedBlock.permutation

        // Step 3: Apply the old facing direction
        if (facing !== undefined) {
            try {
                const updated = permutation.withState("minecraft:block_face", facing)
                updatedBlock.setPermutation(updated)
            }
            catch (e) {
                console.warn("Could not apply facing:", facing, e)
            }
        }

        // Step 4: Optionally consume the item
        item.amount -= 1
    }
})

//amulet
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (source.isSneaking &&
        itemStack.typeId.startsWith("decayed:amulet")) {
        const equipment = source.getComponent("inventory").container
        const cooldown = itemStack.getComponent("cooldown")
        const swap = itemStack.getDynamicProperty("decayed:swap")
        if (cooldown.getCooldownTicksRemaining(source) > 0) return
        console.warn(itemStack.getDynamicProperty("decayed:swap"))
        //source.playSound("amulet.swap")
        cooldown.startCooldown(source)


        switch (swap) {
            default: { itemStack.setDynamicProperty("decayed:swap", 0) }; break // red
            case 0: { itemStack.setDynamicProperty("decayed:swap", 1) }; break // white
            case 1: { itemStack.setDynamicProperty("decayed:swap", 2) }; break // green
            case 2: { itemStack.setDynamicProperty("decayed:swap", undefined) }; break // return to cyan
        }
        equipment.setItem(source.selectedSlotIndex, itemStack)
    } else return
})
//binding event / will use later
/*orld.beforeEvents.playerInteractWithEntity.subscribe(data => {
    const { itemStack, player, target } = data
    const family = target.getComponent("type_family")

    if (!player.isSneaking &&
        itemStack?.typeId === "decayed:amulet") {
        if (!family ||
            family?.hasTypeFamily("wither_storm") ||
            family?.hasTypeFamily("inanimate")
        ) return

        data.cancel = true
        if (!itemStack.getDynamicProperty("decayed:amulet_type")) {
            const random = makeId()
            itemStack.setDynamicProperty("decayed:amulet_type", random)
            system.run(() => {
                player.playSound("amulet.bind")
                switch (itemStack.getDynamicProperty("decayed:swap")) {
                    default: { target.setDynamicProperty(`decayed:cyan_target_${random}`, true) }; break // cyan
                    case 0: { target.setDynamicProperty(`decayed:red_target_${random}`, true) }; break // red
                    case 1: { target.setDynamicProperty(`decayed:white_target_${random}`, true) }; break // white
                    case 2: { target.setDynamicProperty(`decayed:green_target_${random}`, true) }; break // green
                }
                player.getComponent("equippable").setEquipment(EquipmentSlot.Mainhand, itemStack)
            })
        } else {
            const random = itemStack.getDynamicProperty("decayed:amulet_type")
            const entities = player.dimension.getEntities().filter(e => e !== target)

            system.run(() => {
                if (!target.getDynamicProperty(`decayed:cyan_target_${random}`) &&
                    !target.getDynamicProperty(`decayed:red_target_${random}`) &&
                    !target.getDynamicProperty(`decayed:white_target_${random}`) &&
                    !target.getDynamicProperty(`decayed:green_target_${random}`)
                ) {
                    player.playSound("amulet.bind")
                    switch (itemStack.getDynamicProperty("decayed:swap")) {
                        default: {
                            entities.forEach(entity => {
                                entity.setDynamicProperty(`decayed:cyan_target_${random}`, undefined)
                            })
                            target.setDynamicProperty(`decayed:cyan_target_${random}`, true)
                        }; break // cyan
                        case 0: {
                            entities.forEach(entity => {
                                entity.setDynamicProperty(`decayed:red_target_${random}`, undefined)
                            })
                            target.setDynamicProperty(`decayed:red_target_${random}`, true)
                        }; break // red
                        case 1: {
                            entities.forEach(entity => {
                                entity.setDynamicProperty(`decayed:white_target_${random}`, undefined)
                            })
                            target.setDynamicProperty(`decayed:white_target_${random}`, true)
                        }; break // white
                        case 2: {
                            entities.forEach(entity => {
                                entity.setDynamicProperty(`decayed:green_target_${random}`, undefined)
                            })
                            target.setDynamicProperty(`decayed:green_target_${random}`, true)
                        }; break // green
                    }
                } else {
                    player.playSound("amulet.unbind")
                    target.setDynamicProperty(`decayed:cyan_target_${random}`, undefined)
                    target.setDynamicProperty(`decayed:red_target_${random}`, undefined)
                    target.setDynamicProperty(`decayed:white_target_${random}`, undefined)
                    target.setDynamicProperty(`decayed:green_target_${random}`, undefined)
                }
            })
        }
    } else return
})*/
//////////////////////////////////Book//////////////////////////////////////
//startup
world.afterEvents.itemUse.subscribe((event) => {
    const { itemStack: item//, source 
    } = event
    if (item.typeId == "decayed:ivor_guide_book") {
        console.warn("Info Book opened")
        FormMain(event)
    }
})

//info form
function FormInfo(event: ItemUseAfterEvent): void {
    const { //itemStack: item,
        source } = event

    const form = new ActionFormData()
        .title("§6Decayed Reality V2 - Info§r")
        .body("Decayed Reality is a MCSM AU Add-on created by The Decayed Team! \n Having the Wither Storm as the main beast, we have created a add-On full of lore, secrets and adventure!\n\nThis guide will help you understand the basics of it\n\nGood luck, and have fun!")
        .button("Structures", "textures/guide/decayed_structures")
        .button("Wither Storm", "textures/guide/decayed_ws")
        .button("Decayed Team", "textures/guide/decayed_team")

    form.show(source)
        .then((form) => {
            if (form.canceled) {
                FormMain(event)
                return
            }
            const response = form.selection
            switch (response) {
                case 0:
                    FormStructures(event)
                    break
                case 1:
                    FormWS(event)
                    break
                case 2:
                    FormDT(event)
                    break
                default: break
            }
        })
        .catch((error) => {
            console.warn(`Error showing form: ${error}`)
        })
}
//main form
function FormMain(event: ItemUseAfterEvent): void {
    const { //itemStack: item,
        source } = event

    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book")
        .button("Info", "textures/guide/decayed_info")
        .body("Welcome! so, for now, decayed is kinda conplex, so prepare yourself, and your device!")

    form.show(source)
        .then((form) => {
            if (form.canceled) {
                return
            }
            const response = form.selection
            switch (response) {
                case 0:
                    FormInfo(event)
                    break
                default: break
            }
        })
        .catch((error) => {
            console.warn(`Error showing form: ${error}`)
        })
}
//structures form
function FormStructures(event: ItemUseAfterEvent): void {
    const { //itemStack: item,
        source } = event

    const form = new ActionFormData()
        .title("§6Decayed Reality V2 - Structures§r")
        .button("EnderTown", "textures/guide/endertown")
        .button("SkyCity", "textures/guide/skycity")
        .body("In decayed there are 2 structures:")

    form.show(source)
        .then((form) => {
            if (form.canceled) {
                FormInfo(event)
                return
            }
            const response = form.selection
            switch (response) {
                case 0:
                    FormEndertown(event)
                    break
                case 1:
                    FormSkyCity(event)
                    break
                default: break
            }
        })
        .catch((error) => {
            console.warn(`Error showing form: ${error}`)
        })
}
//Form endertown
function FormEndertown(event: ItemUseAfterEvent): void {
    const { //itemStack: item,
        source } = event

    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book - EnderTown§r")
        .body("EnderTown. A civil town in peace hosting events and pure creativity is shared among the people who live there. \nShops, Houses, Loot and secrets bundled in one to form a living paradise for the civilians.\nLocated in: X-500, Y?, Z-500")
    //.body("Endertown is the only structure in wich you can find the totem to summon the wither storm\nYou can find it at X-500 Z-500")

    form.show(source)
        .then((form) => {
            if (form.canceled) {
                FormStructures(event)
                return
            }
        })
        .catch((error) => {
            console.warn(`Error showing form: ${error}`)
        })
}
//Form Sky city
function FormSkyCity(event: ItemUseAfterEvent): void {
    const { //itemStack: item,
        source } = event

    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book - SkyCity§r")
        .body("A paradise set beyond the clouds hidden from those who dare trespass.\n To get to this utopia you will need to build a portal out of Quartz & Gold.\n To light the portal, you will need to obtain a Enchanted Flint & Steel crafted from 4 Diamond Blocks and a Flint & Steel. Good luck!")

    form.show(source)
        .then((form) => {
            if (form.canceled) {
                FormStructures(event)
                return
            }
        })
        .catch((error) => {
            console.warn(`Error showing form: ${error}`)
        })
}
//Form WS
function FormWS(event: ItemUseAfterEvent): void {
    const { //temStack: item,
        source } = event

    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book - Wither Storm§r")
        .body("The Wither Storm. One of Decayed Reality's most chaotic beast to ever rampage the Overworld.\n The Wither Storm starts as any old Wither but with a Command Block as it's core. Don't be too gullible over it's appearance. It consumes land to structure shield to grow until it is a beast. \nAs it rises to become the giant, living storm, tentacles encircle its body and uses Tractor Beams to abduct mobs and players until there is nothing left. Only chaos & decay awaits.")

    form.show(source)
        .then((form) => {
            if (form.canceled) {
                FormInfo(event)
                return
            }
        })
        .catch((error) => {
            console.warn(`Error showing form: ${error}`)
        })
}
function FormDT(event: ItemUseAfterEvent): void {
    const { //itemStack: item,
        source } = event

    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book -Decayed Team§r")
        .body("This Minecraft: Story Mode Add-on was constructed by The Decayed Team. (also the creators of CWSM:BP). \nWe recommend joining our Discord community for extra teasers, secrets, news and event hosting!")
    //.body("This addon is made by the Decayed Team")

    form.show(source)
        .then((form) => {
            if (form.canceled) {
                FormInfo(event)
                return
            }
        })
        .catch((error) => {
            console.warn(`Error showing form: ${error}`)
        })
}
/////////////////////////////////End book////////////////////////////////////////
world.afterEvents.itemUse.subscribe((event) => {
    const { itemStack: item, source } = event
    if (item.typeId == "decayed:tp_storm") {
        source.runCommand("tp @e[type=ender_dragon] @p")
        source.runCommand("tp @e[type=decayed:commanded_wither] @p")
    }
})
world.afterEvents.itemUse.subscribe((event) => {
    const { itemStack: item, source } = event
    if (item.typeId == "decayed:resolve_lag") {
        source.runCommand("kill @e[type=item]")
        source.runCommand("kill @e[type=decayed:witherstorm_skull]")
        world.sendMessage({ rawtext: [{ text: "§a<!>§r The lag has been fixed!" }] })
    }
})
world.afterEvents.itemUse.subscribe((event) => {
    const { itemStack: item, source } = event
    if (item.typeId == "decayed:place_storm_beacon") {
        source.runCommand("summon decayed:powered_beacon")
    }
})
////////////////////////////////////Eatable///////////////////////////////////////
const { afterEvents } = world
afterEvents.itemCompleteUse.subscribe((event) => {
    const { itemStack: item, source } = event
    if (item.typeId == "decayed:raw_storm_flesh") {
        source.addEffect("nausea", 15 * 20, { // 15 seconds * 20 ticks
            amplifier: 1
        })
        source.addEffect("weakness", 30 * 20, {
            amplifier: 1
        })
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        })
    }
    if (item.typeId == "decayed:withered_flesh") {
        source.addEffect("nausea", 15 * 20, {
            amplifier: 1
        })
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        })
    }
    if (item.typeId == "decayed:raw_storm_flesh") {
        source.addEffect("nausea", 15 * 20, {
            amplifier: 1
        })
        source.addEffect("weakness", 30 * 20, {
            amplifier: 1
        })
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        })
    }
    if (item.typeId == "decayed:withered_human_eye") {
        source.addEffect("nausea", 15 * 20, {
            amplifier: 1
        })
        source.addEffect("strength", 30 * 20, {
            amplifier: 1
        })
        source.addEffect("wither", 2 * 20, {
            amplifier: 1
        })
    }
    if (item.typeId == "decayed:storm_tendril") {
        source.addEffect("nausea", 5 * 20, {
            amplifier: 1
        })
        source.addEffect("speed", 10 * 20, {
            amplifier: 2
        })
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        })
    }
    if (item.typeId == "decayed:withered_spider_eye") {
        source.addEffect("nausea", 5 * 20, {
            amplifier: 1
        })
        source.addEffect("poison", 10 * 20, {
            amplifier: 1
        })
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        })
    }
})
///////////////////////////////////////Command Block Powers///////////////////////////////////////
world.afterEvents.itemUse.subscribe(event => {
    const { source: player, itemStack } = event

    // Only run for our custom item
    if (itemStack?.typeId !== "decayed:command_block")
        return

    // Get the first entity the player is looking at within 15 blocks
    const targets = player.getEntitiesFromViewDirection({
        maxDistance: 15
    })
    // Find the first non-player entity (ignore self)
    const target = targets.find(t => t.entity.id !== player.id)?.entity
    if (!target)
        return

    // List of protected entity types
    const protectedEntities = [
        "decayed:storm_head",
        "minecraft:ender_dragon",
        "decayed:severed_config",
        "decayed:cluster"
    ]
    // Do not remove protected entities
    if (protectedEntities.includes(target.typeId))
        return

    // Remove the target entity
    target.remove()
    // Run visual/audio effects shortly after
    system.runTimeout(() => {
        player.runCommand("playsound block.command_block.disappear @a[r=64]")
        player.runCommand("camera @a[r=30] fade time 0 0.5 1 color 255 255 255")
    })
})
world.afterEvents.itemStartUseOn.subscribe(eventData => {
    const player = eventData.source
    const block = eventData.block
    const item = eventData.itemStack
    const blockPos = block.location // Get the block"s location
    const dimension = block.dimension
    eventData.cancel = true
    if (!block || !item) {
        return
    }
    // Check if the item used is Flint and Steel AND the block is a Gold Block
    if (item.typeId === "decayed:command_block" && block.typeId === "minecraft:tnt") {
        eventData.cancel = true
        player.runCommand("playsound block.command_block_resonates @a[r=32]")
        player.runCommand("camera @a[r=30] fade time 0 0.5 1 color 255 255 255")
        // Remove the block (replace it with air)
        block.setType("decayed:super_tnt")
    }
})
world.afterEvents.playerSpawn.subscribe(({ initialSpawn }) => {
    if (!initialSpawn)
        return

    system.runTimeout(() => {
        console.info("Items.js LOADED SUCCESSULLY")
    }, 60)
})
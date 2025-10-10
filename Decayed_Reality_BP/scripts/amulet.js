import { world, system, EquipmentSlot } from "@minecraft/server";
import { Vec3 } from "./Vec3";
const AMULET_ITEM = "decayed:amulet";
const WITHER_STORM_FAMILY = "wither_storm";
const PARTICLE_ID = "decayed:blue_glow";
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (source.isSneaking &&
        itemStack.typeId === "decayed:amulet") {
        const equipment = source.getComponent("inventory").container;
        const cooldown = itemStack.getComponent("cooldown");
        const swap = itemStack.getDynamicProperty("decayed:swap");
        if (cooldown.getCooldownTicksRemaining(source) > 0)
            return;
        console.warn(itemStack.getDynamicProperty("decayed:swap"));
        //source.playSound("amulet.swap")
        cooldown.startCooldown(source);
        switch (swap) {
            default:
                {
                    itemStack.setDynamicProperty("decayed:swap", 0);
                }
                break; // red
            case 0:
                {
                    itemStack.setDynamicProperty("decayed:swap", 1);
                }
                break; // white
            case 1:
                {
                    itemStack.setDynamicProperty("decayed:swap", 2);
                }
                break; // green
            case 2:
                {
                    itemStack.setDynamicProperty("decayed:swap", undefined);
                }
                break; // return to cyan
        }
        equipment.setItem(source.selectedSlotIndex, itemStack);
    }
    else
        return;
});
system.runInterval(() => {
    const players = world.getPlayers();
    players.forEach(player => {
        const equipment = player.getComponent("equippable").getEquipmentSlot(EquipmentSlot.Mainhand).getItem();
        if (!equipment ||
            equipment.typeId !== "decayed:amulet")
            return;
        let swap = equipment.getDynamicProperty("decayed:swap");
        if (swap === undefined)
            swap = 0;
        else
            swap = swap + 1;
        player.setProperty("decayed:swap", swap);
    });
}, 1);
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
                    default: { target.setDynamicProperty(`decayed:cyan_target_${random}`, true) } break // cyan
                    case 0: { target.setDynamicProperty(`decayed:red_target_${random}`, true) } break // red
                    case 1: { target.setDynamicProperty(`decayed:white_target_${random}`, true) } break // white
                    case 2: { target.setDynamicProperty(`decayed:green_target_${random}`, true) } break // green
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
                        } break // cyan
                        case 0: {
                            entities.forEach(entity => {
                                entity.setDynamicProperty(`decayed:red_target_${random}`, undefined)
                            })
                            target.setDynamicProperty(`decayed:red_target_${random}`, true)
                        } break // red
                        case 1: {
                            entities.forEach(entity => {
                                entity.setDynamicProperty(`decayed:white_target_${random}`, undefined)
                            })
                            target.setDynamicProperty(`decayed:white_target_${random}`, true)
                        } break // white
                        case 2: {
                            entities.forEach(entity => {
                                entity.setDynamicProperty(`decayed:green_target_${random}`, undefined)
                            })
                            target.setDynamicProperty(`decayed:green_target_${random}`, true)
                        } break // green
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
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        const equipment = player.getComponent("minecraft:equippable");
        if (!equipment)
            continue;
        const mainHandItem = equipment.getEquipment(EquipmentSlot.Mainhand);
        if (mainHandItem?.typeId === AMULET_ITEM) {
            const witherStorms = player.dimension.getEntities({
                families: [WITHER_STORM_FAMILY],
                location: player.location,
                maxDistance: 150 // Max distance to check for storms
            });
            if (witherStorms.length === 0)
                continue;
            let closestStorm = null;
            let minDistance = Infinity;
            for (const storm of witherStorms) {
                const pLoc = player.location;
                const sLoc = storm.location;
                const distance = new Vec3(pLoc).distanceTo(sLoc);
                if (distance < minDistance) {
                    minDistance = distance;
                    closestStorm = storm;
                }
            }
            if (closestStorm) {
                // The closer the player, the higher the chance of particles.
                let spawnChance = 0;
                if (minDistance < 100)
                    spawnChance = 0.1;
                if (minDistance < 50)
                    spawnChance = 0.25;
                if (minDistance < 20)
                    spawnChance = 0.5;
                if (minDistance < 10)
                    spawnChance = 1.0;
                if (Math.random() < spawnChance) {
                    // Calculate direction from player's head to the storm's location
                    const headLoc = player.getHeadLocation();
                    const stormLoc = closestStorm.location;
                    const direction = {
                        x: stormLoc.x - headLoc.x,
                        y: stormLoc.y - headLoc.y,
                        z: stormLoc.z - headLoc.z
                    };
                    const length = new Vec3(direction).magnitude();
                    if (length !== 0) {
                        direction.x /= length;
                        direction.y /= length;
                        direction.z /= length;
                    }
                    // Position the particle in front of the player, pointing towards the storm
                    const particlePos = {
                        x: player.getHeadLocation().x + direction.x * 2,
                        y: player.getHeadLocation().y + direction.y * 2,
                        z: player.getHeadLocation().z + direction.z * 2,
                    };
                    player.dimension.spawnParticle(PARTICLE_ID, particlePos); // prolly gonna remove this
                }
            }
        }
    }
}, 20); // Runs every second

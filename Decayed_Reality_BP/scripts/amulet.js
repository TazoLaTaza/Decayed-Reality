import { world, system, EquipmentSlot, Player } from "@minecraft/server";
import { Vec3 } from "./Vec3";
const AMULET_ITEM = "decayed:amulet";
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (source.isSneaking &&
        itemStack.typeId === AMULET_ITEM) {
        const equipment = source.getComponent("inventory").container;
        const swap = itemStack.getDynamicProperty("decayed:swap");
        const cooldown = itemStack.getComponent("cooldown");
        if (cooldown.getCooldownTicksRemaining(source) > 0)
            return;
        //source.playSound("amulet.swap")
        cooldown.startCooldown(source);
        switch (swap) {
            default:
                itemStack.setDynamicProperty("decayed:swap", 0);
                break; // red
            case 0:
                itemStack.setDynamicProperty("decayed:swap", 1);
                break; // white
            case 1:
                itemStack.setDynamicProperty("decayed:swap", 2);
                break; // green
            case 2:
                itemStack.setDynamicProperty("decayed:swap", undefined);
                break; // return to cyan
        }
        equipment.setItem(source.selectedSlotIndex, itemStack);
        let swapProperty = itemStack.getDynamicProperty("decayed:swap");
        if (swapProperty === undefined)
            swapProperty = 0;
        else
            swapProperty = swapProperty + 1;
        source.setProperty("decayed:swap", swapProperty);
    }
});
//binding event
function makeId() {
    let result = "";
    const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefjhijklmnopqrstuvwxyz0123456789";
    const charactersLength = characters.length;
    for (let i = 0; i < 32; i++) {
        result += characters.charAt(Math.floor(Math.random() * charactersLength));
    }
    return result;
}
world.beforeEvents.playerInteractWithEntity.subscribe(data => {
    const { itemStack, player, target } = data;
    const family = target.getComponent("type_family");
    if (!player.isSneaking &&
        itemStack?.typeId === "decayed:amulet") {
        if (!family ||
            target.typeId === "minecraft:ender_dragon" ||
            target instanceof Player)
            return;
        const families = [
            "commanded_wither",
            "wither_storm_head",
            "inanimate"
        ];
        for (const typeFamily of families) {
            if (family.hasTypeFamily(typeFamily))
                return;
        }
        data.cancel = true;
        if (!itemStack.getDynamicProperty("decayed:amulet_type")) {
            const random = makeId();
            itemStack.setDynamicProperty("decayed:amulet_type", random);
            system.run(() => {
                //player.playSound("amulet.bind")
                switch (itemStack.getDynamicProperty("decayed:swap")) {
                    default:
                        target.setDynamicProperty(`decayed:cyan_target_${random}`, true);
                        break; // cyan
                    case 0:
                        target.setDynamicProperty(`decayed:red_target_${random}`, true);
                        break; // red
                    case 1:
                        target.setDynamicProperty(`decayed:white_target_${random}`, true);
                        break; // white
                    case 2:
                        target.setDynamicProperty(`decayed:green_target_${random}`, true);
                        break; // green
                }
                player.getComponent("equippable").setEquipment(EquipmentSlot.Mainhand, itemStack);
            });
        }
        else {
            const random = itemStack.getDynamicProperty("decayed:amulet_type");
            const entities = player.dimension.getEntities().filter(e => e !== target);
            system.run(() => {
                if (!target.getDynamicProperty(`decayed:cyan_target_${random}`) &&
                    !target.getDynamicProperty(`decayed:red_target_${random}`) &&
                    !target.getDynamicProperty(`decayed:white_target_${random}`) &&
                    !target.getDynamicProperty(`decayed:green_target_${random}`)) {
                    //player.playSound("amulet.bind")
                    switch (itemStack.getDynamicProperty("decayed:swap")) {
                        default:
                            {
                                entities.forEach(entity => entity.setDynamicProperty(`decayed:cyan_target_${random}`, undefined));
                                target.setDynamicProperty(`decayed:cyan_target_${random}`, true);
                            }
                            ;
                            break; // cyan
                        case 0:
                            {
                                entities.forEach(entity => entity.setDynamicProperty(`decayed:red_target_${random}`, undefined));
                                target.setDynamicProperty(`decayed:red_target_${random}`, true);
                            }
                            ;
                            break; // red
                        case 1:
                            {
                                entities.forEach(entity => entity.setDynamicProperty(`decayed:white_target_${random}`, undefined));
                                target.setDynamicProperty(`decayed:white_target_${random}`, true);
                            }
                            ;
                            break; // white
                        case 2:
                            {
                                entities.forEach(entity => entity.setDynamicProperty(`decayed:green_target_${random}`, undefined));
                                target.setDynamicProperty(`decayed:green_target_${random}`, true);
                            }
                            ;
                            break; // green
                    }
                }
                else {
                    //player.playSound("amulet.unbind")
                    console.error(`${random} undefined`);
                    const colors = [
                        "cyan",
                        "red",
                        "white",
                        "green"
                    ];
                    for (const color of colors) {
                        target.setDynamicProperty(`decayed:${color}_target_${random}`, undefined);
                    }
                }
            });
        }
    }
});
//amulet functions
function getNearestEntity(entity, target) {
    if (!target)
        return 0;
    const eLoc = entity.location, tLoc = target.location;
    let nearestDistance = Infinity;
    const distance = new Vec3(eLoc).distanceTo(tLoc);
    if (distance < nearestDistance) {
        nearestDistance = Math.floor(distance);
    }
    return nearestDistance;
}
function amuletGlare(itemStack, player, storm, entities) {
    const pLoc = player.location;
    const viewDir = player.getViewDirection();
    const random = itemStack.getDynamicProperty("decayed:amulet_type");
    const equipment = player.getComponent("equippable").getEquipment(EquipmentSlot.Mainhand)?.getDynamicProperty("decayed:amulet_type");
    let cyan = entities.find(entity => entity.getDynamicProperty(`decayed:cyan_target_${random}`));
    let red = entities.find(entity => entity.getDynamicProperty(`decayed:red_target_${random}`));
    let white = entities.find(entity => entity.getDynamicProperty(`decayed:white_target_${random}`));
    let green = entities.find(entity => entity.getDynamicProperty(`decayed:green_target_${random}`));
    if (itemStack.typeId.endsWith(".upgrade")) {
        cyan = entities.find(entity => entity.typeId === itemStack.getDynamicProperty(`decayed:cyan_target_${random}`));
        red = entities.find(entity => entity.typeId === itemStack.getDynamicProperty(`decayed:red_target_${random}`));
        white = entities.find(entity => entity.typeId === itemStack.getDynamicProperty(`decayed:white_target_${random}`));
        green = entities.find(entity => entity.typeId === itemStack.getDynamicProperty(`decayed:green_target_${random}`));
    }
    function glare(entity, color) {
        if (!entity) {
            if (equipment === random)
                player.resetProperty(`decayed:${color}_glare`);
        }
        else {
            const eLoc = entity.location;
            const direction = {
                x: eLoc.x - pLoc.x,
                y: eLoc.y - pLoc.y,
                z: eLoc.z - pLoc.z
            };
            const mag = new Vec3(direction).magnitude();
            if (mag === 0)
                return; // Avoid division by zero
            let dot = new Vec3(direction).dot(viewDir) / mag;
            dot = Number.parseFloat(dot.toFixed(1));
            if (dot > 0) {
                if (equipment === random)
                    player.setProperty(`decayed:${color}_glare`, dot);
            }
            else {
                if (equipment === random)
                    player.resetProperty(`decayed:${color}_glare`);
            }
        }
    }
    glare(storm, "blue");
    glare(cyan, "cyan");
    glare(red, "red");
    glare(white, "white");
    glare(green, "green");
}
function getNearestEntityGlare(itemStack, player, storm, entities) {
    if (!player.isSneaking)
        return;
    const random = itemStack.getDynamicProperty("decayed:amulet_type");
    const formatColors = {
        cyan: "§3",
        red: "§c",
        white: "§7",
        green: "§a"
    };
    const colorKeys = ["cyan", "red", "white", "green"];
    function getEntityByColor(color) {
        const dynamicKey = `decayed:${color}_target_${random}`;
        return entities.find(entity => entity.getDynamicProperty(dynamicKey));
    }
    function getDisplayName(entity, color) {
        if (!entity)
            return color.charAt(0)
                .toUpperCase() + color.slice(1);
        if (entity instanceof Player)
            return entity.name;
        return `entity.${entity.typeId.replace("minecraft:", "")}.name`;
    }
    const stormName = storm ? "entity.decayed:wither_storm.name" : "Blue";
    const rawtext = [
        { text: "§9" },
        { translate: stormName },
        { text: `: ${getNearestEntity(player, storm)}\n` }
    ];
    for (const color of colorKeys) {
        const entity = getEntityByColor(color);
        const name = getDisplayName(entity, color);
        const distance = getNearestEntity(player, entity);
        rawtext.push({ text: formatColors[color] });
        rawtext.push({ translate: name });
        rawtext.push({ text: `: ${distance}${color === "green" ? "" : "\n"}` });
    }
    player.onScreenDisplay.setActionBar({ rawtext });
}
system.runInterval(() => {
    const players = world.getAllPlayers();
    players.forEach(player => {
        //glare
        const pLoc = player.location;
        const entities = player.dimension.getEntities({ location: pLoc });
        const itemStack = player.getComponent("equippable").getEquipment(EquipmentSlot.Mainhand);
        const storm = entities.find(entity => entity.typeId === "decayed:commanded_wither" ||
            (entity.typeId === "minecraft:ender_dragon" && entity.getComponent("type_family").hasTypeFamily("wither_storm")));
        //amulet glare
        if (itemStack?.typeId === AMULET_ITEM) {
            getNearestEntityGlare(itemStack, player, storm, entities);
            amuletGlare(itemStack, player, storm, entities);
            //swapping functions(visual)
            let swapProperty = itemStack.getDynamicProperty("decayed:swap");
            if (swapProperty === undefined)
                swapProperty = 0;
            else
                swapProperty = swapProperty + 1;
            player.setProperty("decayed:swap", swapProperty);
        }
    });
}, 1);

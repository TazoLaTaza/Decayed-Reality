// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "./core/Scheduler.js";
import { clearScheduledRun, scheduleInterval } from "./core/Scheduler.js";
import { world, system, EquipmentSlot, Player } from "@minecraft/server";
import { Vec3 } from "./utils/Vec3.js";
const AMULET_ITEM = "decayed:amulet";
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (source.isSneaking &&
        itemStack.typeId === AMULET_ITEM) {
        const equipment = source.getComponent("inventory").container;
        const swap = itemStack.getDynamicProperty("decayed:swap");
        const cooldown = itemStack.getComponent("cooldown");
        if (cooldown.getCooldownTicksRemaining(source) > 0)
            return;
        source.dimension.playSound("amulet.click", source.location, { pitch: 2 });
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
            "command_block",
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
            deferNextTick("amulet","gameplay",() => {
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
            const entities = player.dimension.getEntities({ location: player.location, maxDistance: 200 }).filter(e => e !== target);
            deferNextTick("amulet","gameplay",() => {
                if (!target.getDynamicProperty(`decayed:cyan_target_${random}`) &&
                    !target.getDynamicProperty(`decayed:red_target_${random}`) &&
                    !target.getDynamicProperty(`decayed:white_target_${random}`) &&
                    !target.getDynamicProperty(`decayed:green_target_${random}`)) {
                    player.playSound("beacon.deactivate", { volume: 0.3, pitch: 2 });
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
                    player.playSound("amulet.click");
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
    else
        return;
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
    function glare(entity, color) {
        if (!entity) {
            if (equipment === random)
                player.resetProperty(`decayed:${color}_glare`);
        }
        else {
            const eLoc = entity.location;
            const direction = new Vec3({
                x: eLoc.x - pLoc.x,
                y: eLoc.y - pLoc.y,
                z: eLoc.z - pLoc.z
            });
            const mag = direction.magnitude();
            if (mag === 0)
                return; // Avoid division by zero
            const dot = direction.dot(viewDir) / mag;
            if (equipment === random) {
                if (dot > 0)
                    player.setProperty(`decayed:${color}_glare`, dot);
                else
                    player.resetProperty(`decayed:${color}_glare`);
            }
        }
    }
    function getEntityByColor(color) {
        const dynamicKey = `decayed:${color}_target_${random}`;
        return entities.find(entity => entity.getDynamicProperty(dynamicKey));
    }
    const glareCollection = [
        { entity: storm, color: "blue" },
        { entity: getEntityByColor("cyan"), color: "cyan" },
        { entity: getEntityByColor("red"), color: "red" },
        { entity: getEntityByColor("white"), color: "white" },
        { entity: getEntityByColor("green"), color: "green" }
    ];
    for (const { entity, color } of glareCollection) {
        glare(entity, color);
    }
    //action bar
    if (!player.isSneaking)
        return;
    const formatColors = {
        cyan: "§3",
        red: "§c",
        white: "§7",
        green: "§a"
    };
    const colorKeys = ["cyan", "red", "white", "green"];
    function getDisplayName(entity, color) {
        if (!entity)
            return color.charAt(0)
                .toUpperCase() + color.slice(1);
        if (entity instanceof Player)
            return entity.name;
        return `entity.${entity.typeId.replace("minecraft:", "")}.name`;
    }
    const stormName = storm ? "Wither Storm" : "Blue";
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
scheduleInterval("amulet","gameplay",() => {
    const players = world.getAllPlayers();
    players.forEach(player => {
        //glare
        const pLoc = player.location;
        const entities = player.dimension.getEntities({ location: pLoc, maxDistance: 99900 });
        const itemStack = player.getComponent("equippable").getEquipment(EquipmentSlot.Mainhand);
        const storm = entities.find(entity => entity.typeId === "decayed:commanded_wither" ||
            (entity.typeId === "minecraft:ender_dragon" && entity.getComponent("type_family")?.hasTypeFamily("wither_storm")));
        //amulet glare
        if (itemStack?.typeId === AMULET_ITEM) {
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

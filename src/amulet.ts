import { countRuntimeOperation } from "./core/RuntimePerformance.js";
import { profileCallback } from "./core/RuntimePerformance.js";
import { isStormHostDragon } from "./core/stormIdentity.js";

import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "./core/Scheduler.js";
import { clearScheduledRun, scheduleInterval } from "./core/Scheduler.js";
import { world, system, EquipmentSlot, Player, Entity, ItemStack } from "@minecraft/server";
import { Vec3 } from "./utils/Vec3.js";
const AMULET_ITEM = "decayed:amulet";
world.afterEvents.itemUse.subscribe(profileCallback("amulet/event:ItemUseAfterEventSignal",({ source, itemStack }) => {
    if (source.isSneaking &&
        itemStack &&
        itemStack.typeId === AMULET_ITEM) {
        const inventoryComp = source.getComponent("inventory");
        const equipment = inventoryComp?.container;
        if (!equipment) return;
        const swap = (countRuntimeOperation("dynamicReads"),itemStack.getDynamicProperty("decayed:swap"));
        const cooldown = itemStack.getComponent("cooldown");
        if (!cooldown || cooldown.getCooldownTicksRemaining(source) > 0)
            return;
        source.dimension.playSound("amulet.click", source.location, { pitch: 2 });
        cooldown.startCooldown(source);
        switch (swap) {
            default:
                (countRuntimeOperation("dynamicWrites"),itemStack.setDynamicProperty("decayed:swap", 0));
                break; // red
            case 0:
                (countRuntimeOperation("dynamicWrites"),itemStack.setDynamicProperty("decayed:swap", 1));
                break; // white
            case 1:
                (countRuntimeOperation("dynamicWrites"),itemStack.setDynamicProperty("decayed:swap", 2));
                break; // green
            case 2:
                (countRuntimeOperation("dynamicWrites"),itemStack.setDynamicProperty("decayed:swap", undefined));
                break; // return to cyan
        }
        equipment.setItem(source.selectedSlotIndex, itemStack);
        let swapProperty = (countRuntimeOperation("dynamicReads"),itemStack.getDynamicProperty("decayed:swap"));
        const numSwap = typeof swapProperty === "number" ? swapProperty + 1 : 0;
        (countRuntimeOperation("propertyWrites"),source.setProperty("decayed:swap", numSwap));
    }
}));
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
world.beforeEvents.playerInteractWithEntity.subscribe(profileCallback("amulet/event:PlayerInteractWithEntityBeforeEventSignal",data => {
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
        if (!(countRuntimeOperation("dynamicReads"),itemStack.getDynamicProperty("decayed:amulet_type"))) {
            const random = makeId();
            (countRuntimeOperation("dynamicWrites"),itemStack.setDynamicProperty("decayed:amulet_type", random));
            deferNextTick("amulet","gameplay",() => {
                //player.playSound("amulet.bind")
                switch ((countRuntimeOperation("dynamicReads"),itemStack.getDynamicProperty("decayed:swap"))) {
                    default:
                        (countRuntimeOperation("dynamicWrites"),target.setDynamicProperty(`decayed:cyan_target_${random}`, true));
                        break; // cyan
                    case 0:
                        (countRuntimeOperation("dynamicWrites"),target.setDynamicProperty(`decayed:red_target_${random}`, true));
                        break; // red
                    case 1:
                        (countRuntimeOperation("dynamicWrites"),target.setDynamicProperty(`decayed:white_target_${random}`, true));
                        break; // white
                    case 2:
                        (countRuntimeOperation("dynamicWrites"),target.setDynamicProperty(`decayed:green_target_${random}`, true));
                        break; // green
                }
                const equippable = player.getComponent("equippable");
                if (equippable) equippable.setEquipment(EquipmentSlot.Mainhand, itemStack);
            });
        }
        else {
            const random = (countRuntimeOperation("dynamicReads"),itemStack.getDynamicProperty("decayed:amulet_type"));
            const entities = (countRuntimeOperation("entityQueries"),player.dimension.getEntities({ location: player.location, maxDistance: 200 })).filter(e => e !== target);
            deferNextTick("amulet","gameplay",() => {
                if (!(countRuntimeOperation("dynamicReads"),target.getDynamicProperty(`decayed:cyan_target_${random}`)) &&
                    !(countRuntimeOperation("dynamicReads"),target.getDynamicProperty(`decayed:red_target_${random}`)) &&
                    !(countRuntimeOperation("dynamicReads"),target.getDynamicProperty(`decayed:white_target_${random}`)) &&
                    !(countRuntimeOperation("dynamicReads"),target.getDynamicProperty(`decayed:green_target_${random}`))) {
                    player.playSound("beacon.deactivate", { volume: 0.3, pitch: 2 });
                    switch ((countRuntimeOperation("dynamicReads"),itemStack.getDynamicProperty("decayed:swap"))) {
                        default:
                            {
                                entities.forEach(entity => (countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty(`decayed:cyan_target_${random}`, undefined)));
                                (countRuntimeOperation("dynamicWrites"),target.setDynamicProperty(`decayed:cyan_target_${random}`, true));
                            }
                            ;
                            break; // cyan
                        case 0:
                            {
                                entities.forEach(entity => (countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty(`decayed:red_target_${random}`, undefined)));
                                (countRuntimeOperation("dynamicWrites"),target.setDynamicProperty(`decayed:red_target_${random}`, true));
                            }
                            ;
                            break; // red
                        case 1:
                            {
                                entities.forEach(entity => (countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty(`decayed:white_target_${random}`, undefined)));
                                (countRuntimeOperation("dynamicWrites"),target.setDynamicProperty(`decayed:white_target_${random}`, true));
                            }
                            ;
                            break; // white
                        case 2:
                            {
                                entities.forEach(entity => (countRuntimeOperation("dynamicWrites"),entity.setDynamicProperty(`decayed:green_target_${random}`, undefined)));
                                (countRuntimeOperation("dynamicWrites"),target.setDynamicProperty(`decayed:green_target_${random}`, true));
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
                        (countRuntimeOperation("dynamicWrites"),target.setDynamicProperty(`decayed:${color}_target_${random}`, undefined));
                    }
                }
            });
        }
    }
    else
        return;
}));
//amulet functions
function getNearestEntity(entity: Entity | Player, target: Entity | undefined): number {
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
function amuletGlare(itemStack: ItemStack, player: Player, storm: Entity | undefined, entities: Entity[]): void {
    const pLoc = player.location;
    const viewDir = player.getViewDirection();
    const random = itemStack.getDynamicProperty("decayed:amulet_type");
    const equippable = player.getComponent("equippable");
    const equipment = equippable?.getEquipment(EquipmentSlot.Mainhand)?.getDynamicProperty("decayed:amulet_type");
    function glare(entity: Entity | undefined, color: string): void {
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
    function getEntityByColor(color: string): Entity | undefined {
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
    const formatColors: Record<string, string> = {
        cyan: "§3",
        red: "§c",
        white: "§7",
        green: "§a"
    };
    const colorKeys = ["cyan", "red", "white", "green"];
    function getDisplayName(entity: Entity | undefined, color: string): string {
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
        rawtext.push({ text: formatColors[color] ?? "" });
        rawtext.push({ translate: name });
        rawtext.push({ text: `: ${distance}${color === "green" ? "" : "\n"}` });
    }
    player.onScreenDisplay.setActionBar({ rawtext });
}
scheduleInterval("amulet","gameplay",() => {
    const players = (countRuntimeOperation("entityQueries"),world.getAllPlayers());
    players.forEach(player => {
        //glare
        const equippable = player.getComponent("equippable");
        const itemStack = equippable?.getEquipment(EquipmentSlot.Mainhand);
        if (!itemStack || itemStack.typeId !== AMULET_ITEM)
            return;
        const pLoc = player.location;
        const entities = (countRuntimeOperation("entityQueries"),player.dimension.getEntities({ location: pLoc, maxDistance: 99900 }));
        const storm = entities.find(entity => isStormHostDragon(entity));
        //amulet glare
        amuletGlare(itemStack, player, storm, entities);
        //swapping functions(visual)
        let swapProperty = (countRuntimeOperation("dynamicReads"),itemStack.getDynamicProperty("decayed:swap"));
        const numSwap = typeof swapProperty === "number" ? swapProperty + 1 : 0;
        (countRuntimeOperation("propertyWrites"),player.setProperty("decayed:swap", numSwap));
    });
}, 1);

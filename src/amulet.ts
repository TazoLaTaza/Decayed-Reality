// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { countRuntimeOperation } from "./core/RuntimePerformance.js";
import { profileCallback } from "./core/RuntimePerformance.js";
import { isStormHostDragon } from "./core/stormIdentity.js";

import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "./core/Scheduler.js";
import { clearScheduledRun, scheduleInterval } from "./core/Scheduler.js";
import { world, system, EquipmentSlot, Player } from "@minecraft/server";
import { Vec3 } from "./utils/Vec3.js";
import type {Entity,Player as PlayerType} from "@minecraft/server";
import {cache} from "./clusters/cache.js";
import {amuletActionbarUntil,configBookOpen,standaloneTentacleVictims} from "./core/HudPriority.js";
import {stormTentacleVictims} from "./systems/stormTentacleReservations.js";
import {withSicknessOverlay} from "./biology/sicknessOverlay.js";
import {reportCaughtError} from "./core/diagnostics.js";
const AMULET_ITEM = "decayed:amulet";
const amuletEntities=new Map<string,{tick:number;seen:number;entities:Entity[];bindings:Map<string,Entity[]>}>();
const amuletTargets=(player:PlayerType,item:{getDynamicProperty:(key:string)=>unknown}):Entity[]=>{
 const id=item.getDynamicProperty("decayed:amulet_type");if(typeof id!=="string"||!id)return[];
 const dimension=player.dimension;let snapshot=amuletEntities.get(dimension.id);
 if(!snapshot||system.currentTick-snapshot.tick>=20){countRuntimeOperation("entityQueries");snapshot={tick:system.currentTick,seen:system.currentTick,entities:dimension.getEntities(),bindings:new Map()};amuletEntities.set(dimension.id,snapshot);}
 snapshot.seen=system.currentTick;let targets=snapshot.bindings.get(id);
 if(!targets){targets=snapshot.entities.filter(entity=>entity.isValid&&["cyan","red","white","green"].some(color=>entity.getDynamicProperty(`decayed:${color}_target_${id}`)===true));snapshot.bindings.set(id,targets);}
 return targets.filter(entity=>entity.isValid&&entity.dimension.id===dimension.id&&new Vec3(player.location).distanceTo(entity.location)<=99900);
};
world.afterEvents.itemUse.subscribe(profileCallback("amulet/event:ItemUseAfterEventSignal",({ source, itemStack }) => {
    if (source.isSneaking &&
        itemStack.typeId === AMULET_ITEM) {
        const equipment = source.getComponent("inventory").container;
        const swap = (countRuntimeOperation("dynamicReads"),itemStack.getDynamicProperty("decayed:swap"));
        const cooldown = itemStack.getComponent("cooldown");
        if (cooldown.getCooldownTicksRemaining(source) > 0)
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
        if (swapProperty === undefined)
            swapProperty = 0;
        else
            swapProperty = swapProperty + 1;
        (countRuntimeOperation("propertyWrites"),source.setProperty("decayed:swap", swapProperty));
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
                player.getComponent("equippable").setEquipment(EquipmentSlot.Mainhand, itemStack);
                amuletEntities.delete(player.dimension.id);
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
                amuletEntities.delete(player.dimension.id);
            });
        }
    }
    else
        return;
}));
//amulet functions
function getNearestEntity(entity, target) {
    if (!target)
        return "Not found";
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
                if(player.getProperty(`decayed:${color}_glare`)!==0)player.resetProperty(`decayed:${color}_glare`);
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
                    {if(player.getProperty(`decayed:${color}_glare`)!==dot)player.setProperty(`decayed:${color}_glare`,dot);}
                else
                    {if(player.getProperty(`decayed:${color}_glare`)!==0)player.resetProperty(`decayed:${color}_glare`);}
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
    if (!player.isSneaking||configBookOpen.has(player.id)||standaloneTentacleVictims.has(player.id)||stormTentacleVictims.has(player.id)||["decayed:tractor_locked","storm_debug_overlay","decayed:storm_system_debug","decayed:storm_tilt_debug"].some(tag=>player.hasTag(tag)))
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
            return {text:color.charAt(0).toUpperCase()+color.slice(1)};
        if (entity instanceof Player)
            return {text:entity.name};
        if(entity.nameTag)return{text:entity.nameTag};
        return {translate:`entity.${entity.typeId.replace("minecraft:", "")}.name`};
    }
    const stormName = storm ? "Wither Storm" : "Blue";
    const rawtext = [
        { text: "§9" },
        { text: stormName },
        { text: `: ${getNearestEntity(player, storm)}\n` }
    ];
    for (const color of colorKeys) {
        const entity = glareCollection.find(entry=>entry.color===color)?.entity;
        const name = getDisplayName(entity, color);
        const distance = getNearestEntity(player, entity);
        rawtext.push({ text: formatColors[color] });
        rawtext.push(name);
        rawtext.push({ text: `: ${distance}${color === "green" ? "" : "\n"}` });
    }
    rawtext.push({text:withSicknessOverlay(player,"")});amuletActionbarUntil.set(player.id,system.currentTick+12);player.onScreenDisplay.setActionBar({rawtext});
}
scheduleInterval("amulet","gameplay",() => {
    const players = (countRuntimeOperation("entityQueries"),world.getAllPlayers());
    const live=new Set(players.map(player=>player.id));for(const id of amuletActionbarUntil.keys())if(!live.has(id))amuletActionbarUntil.delete(id);
    players.forEach(player => {try{
        amuletActionbarUntil.delete(player.id);
        //glare
        const itemStack = player.getComponent("equippable").getEquipment(EquipmentSlot.Mainhand);
        if (itemStack?.typeId !== AMULET_ITEM)
            return;
        const pLoc = player.location;
        const entities=amuletTargets(player,itemStack);
        const storm=[...(cache.mainStormDragons??[]),...(cache.commandedWithers??[])].filter(entity=>entity.isValid&&entity.dimension.id===player.dimension.id&&isStormHostDragon(entity)&&new Vec3(pLoc).distanceTo(entity.location)<=99900).sort((a,b)=>new Vec3(pLoc).distanceTo(a.location)-new Vec3(pLoc).distanceTo(b.location))[0];
        //amulet glare
        amuletGlare(itemStack, player, storm, entities);
        //swapping functions(visual)
        let swapProperty = (countRuntimeOperation("dynamicReads"),itemStack.getDynamicProperty("decayed:swap"));
        if (swapProperty === undefined)
            swapProperty = 0;
        else
            swapProperty = swapProperty + 1;
        if(player.getProperty("decayed:swap")!==swapProperty)(countRuntimeOperation("propertyWrites"),player.setProperty("decayed:swap",swapProperty));
    }catch(error){amuletActionbarUntil.delete(player.id);reportCaughtError("amulet","refresh player statistics",error,{cooldownTicks:100});}
    });
    for(const [id,snapshot]of amuletEntities)if(snapshot.seen!==system.currentTick)amuletEntities.delete(id);
},5);

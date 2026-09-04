import { reportCaughtError } from "../core/diagnostics.js";
import { EquipmentSlot, ItemStack, system } from "@minecraft/server";
import { CLUSTER_ENTITY_TYPE, CLUSTER_PROPERTIES, CLUSTER_TAGS, LIFECYCLE_CONFIG } from "./clusterConfig.js";
import { primeClusterState } from "./clusterData.js";
import { setStoredBlockData } from "./blockConversion.js";
const valid = (entity) => { try {
    return entity.isValid;
}
catch (error) {
    reportCaughtError("clusters/displayEntity", "return entity.isValid at source line 9", error);
    return false;
} };
const equipBlock = (entity, typeId, itemStack) => {
    let stack = itemStack;
    if (!stack)
        try {
            stack = new ItemStack(typeId);
        }
        catch (error) {
            reportCaughtError("clusters/displayEntity", "stack=new ItemStack(typeId) at source line 13", error);
        }
    if (stack)
        try {
            const equippable = entity.getComponent("minecraft:equippable");
            if (equippable?.setEquipment(EquipmentSlot.Mainhand, stack))
                return;
        }
        catch (error) {
            reportCaughtError("clusters/displayEntity", "const equippable=entity.getComponent(\"minecraft:equippable\"); if(equippable?.setEquipment(EquipmentSlot.Mainhand,stack))return; at source line 17", error);
        }
    system.run(() => { try {
        if (valid(entity))
            entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${typeId}`);
    }
    catch (error) {
        reportCaughtError("clusters/displayEntity", "if(valid(entity))entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${typeId}`) at source line 18", error);
    } });
};
const configureVisual = (entity, typeId, itemStack, states) => {
    try {
        if (!entity.hasTag(CLUSTER_TAGS.managed))
            entity.addTag(CLUSTER_TAGS.managed);
    }
    catch (error) {
        reportCaughtError("clusters/displayEntity", "if(!entity.hasTag(CLUSTER_TAGS.managed))entity.addTag(CLUSTER_TAGS.managed) at source line 22", error);
    }
    try {
        entity.setProperty(CLUSTER_PROPERTIES.pullable, false);
    }
    catch (error) {
        reportCaughtError("clusters/displayEntity", "entity.setProperty(CLUSTER_PROPERTIES.pullable,false) at source line 23", error);
    }
    setStoredBlockData(entity, typeId, states);
    equipBlock(entity, typeId, itemStack);
    return entity;
};
export const configureDisplayEntity = (entity, typeId, itemStack, states) => {
    configureVisual(entity, typeId, itemStack, states);
    primeClusterState(entity, system.currentTick + LIFECYCLE_CONFIG.activationTicks);
    return entity;
};
export const configureDisplayOnlyEntity = (entity, typeId, itemStack, states) => {
    configureVisual(entity, typeId, itemStack, states);
    try {
        if (!entity.hasTag(CLUSTER_TAGS.displayOnly))
            entity.addTag(CLUSTER_TAGS.displayOnly);
    }
    catch (error) {
        reportCaughtError("clusters/displayEntity", "if(!entity.hasTag(CLUSTER_TAGS.displayOnly))entity.addTag(CLUSTER_TAGS.displayOnly) at source line 38", error);
    }
    return entity;
};
export const createDisplayEntity = (dimension, location, itemTypeId, itemStack, states) => {
    const entity = dimension.spawnEntity(CLUSTER_ENTITY_TYPE, location);
    return configureDisplayEntity(entity, itemTypeId, itemStack, states);
};
export const createDisplayOnlyEntity = (dimension, location, itemTypeId, itemStack, states) => {
    const entity = dimension.spawnEntity(CLUSTER_ENTITY_TYPE, location);
    return configureDisplayOnlyEntity(entity, itemTypeId, itemStack, states);
};
export const claimBlockForEntity = (entity, block) => {
    if (!valid(entity) || !block?.isValid)
        return false;
    const typeId = block.typeId;
    let states, itemStack;
    try {
        states = block.permutation.getAllStates();
    }
    catch (error) {
        reportCaughtError("clusters/displayEntity", "states=block.permutation.getAllStates() as BlockStateData at source line 56", error);
    }
    try {
        itemStack = block.permutation.getItemStack(1);
    }
    catch (error) {
        reportCaughtError("clusters/displayEntity", "itemStack=block.permutation.getItemStack(1) at source line 57", error);
    }
    configureDisplayEntity(entity, typeId, itemStack, states);
    try {
        block.setType("minecraft:air");
        return true;
    }
    catch (error) {
        reportCaughtError("clusters/displayEntity", "block.setType(\"minecraft:air\");return true at source line 59", error);
        try {
            entity.remove();
        }
        catch (error) {
            reportCaughtError("clusters/displayEntity", "entity.remove() at source line 60", error);
        }
        return false;
    }
};
export const createClusterFromBlock = (block, location = { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 }) => {
    if (!block?.isValid)
        return undefined;
    let entity;
    try {
        entity = block.dimension.spawnEntity(CLUSTER_ENTITY_TYPE, location);
    }
    catch (error) {
        reportCaughtError("clusters/displayEntity", "entity=block.dimension.spawnEntity(CLUSTER_ENTITY_TYPE,location) at source line 68", error);
        return undefined;
    }
    return claimBlockForEntity(entity, block) ? entity : undefined;
};

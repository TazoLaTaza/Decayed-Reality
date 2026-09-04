import { reportCaughtError } from "../core/diagnostics.js";
export const clamp = (value, min, max) => value < min ? min : value > max ? max : value;
export const lerp = (from, to, amount) => from + (to - from) * amount;
export const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
export const magnitude = (vector) => Math.hypot(vector.x, vector.y, vector.z);
export const normalize = (vector) => { const length = magnitude(vector); return length ? { x: vector.x / length, y: vector.y / length, z: vector.z / length } : { x: 0, y: 0, z: 0 }; };
export const validEntity = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("clusters/clusterUtils", "return !!entity?.isValid at source line 9", error);
    return false;
} };
export const hasFamily = (entity, family) => { try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
}
catch (error) {
    reportCaughtError("clusters/clusterUtils", "return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 10", error);
    return false;
} };
export const getComponentValue = (entity, id, fallback = 0) => {
    try {
        const value = entity.getComponent(id)?.value;
        return typeof value === "number" ? value : fallback;
    }
    catch (error) {
        reportCaughtError("clusters/clusterUtils", "const value=(entity as unknown as {getComponent:(componentId:string)=>{value?:number}|undefined}).getComponent(id)?.value; return typeof val at source line 14", error);
        return fallback;
    }
};
const health = (entity) => { try {
    return entity.getComponent("minecraft:health")?.currentValue ?? 0;
}
catch (error) {
    reportCaughtError("clusters/clusterUtils", "return entity.getComponent(\"minecraft:health\")?.currentValue??0 at source line 16", error);
    return 0;
} };
const livingMainStormDragon = (entity) => !!entity && validEntity(entity) && entity.typeId === "minecraft:ender_dragon" && health(entity) > 0 && hasFamily(entity, "main_wither_storm");
export const isBodyClusterStorm = (entity) => {
    if (!livingMainStormDragon(entity))
        return false;
    const skin = getComponentValue(entity, "minecraft:skin_id", -1);
    return skin === 1 || skin === 3;
};
export const isActiveMainStorm = (entity) => {
    if (!isBodyClusterStorm(entity))
        return false;
    const skin = getComponentValue(entity, "minecraft:skin_id"), variant = getComponentValue(entity, "minecraft:variant");
    return (skin === 1 && variant >= 1 && variant <= 12) || (skin === 3 && variant >= 16 && variant <= 22);
};
export const normalizeCommandedStage = (mark) => mark >= 101 && mark <= 104 ? 10 : mark;
export const isActiveCommandedStorm = (entity) => {
    if (!validEntity(entity) || entity.typeId !== "decayed:commanded_wither" || health(entity) <= 1)
        return false;
    try {
        if (entity.hasComponent("minecraft:explode"))
            return false;
    }
    catch (error) {
        reportCaughtError("clusters/clusterUtils", "if(entity.hasComponent(\"minecraft:explode\"))return false at source line 36", error);
    }
    return normalizeCommandedStage(getComponentValue(entity, "minecraft:mark_variant")) > 10;
};
const ignoredTerrain = new Set([
    "minecraft:air", "minecraft:cave_air", "minecraft:void_air",
    "minecraft:water", "minecraft:flowing_water",
    "minecraft:lava", "minecraft:flowing_lava",
    "minecraft:fire", "minecraft:bedrock", "minecraft:barrier",
    "minecraft:end_portal_frame", "minecraft:structure_void",
    "minecraft:short_grass", "minecraft:tall_grass", "minecraft:fern", "minecraft:large_fern",
    "minecraft:vines", "minecraft:weeping_vines", "minecraft:twisting_vines", "minecraft:cave_vines", "minecraft:cave_vines_plant",
    "minecraft:dandelion", "minecraft:poppy", "minecraft:blue_orchid", "minecraft:allium",
    "minecraft:azure_bluet", "minecraft:red_tulip", "minecraft:orange_tulip", "minecraft:white_tulip",
    "minecraft:pink_tulip", "minecraft:oxeye_daisy", "minecraft:cornflower", "minecraft:lily_of_the_valley",
    "minecraft:wither_rose", "minecraft:sunflower", "minecraft:lilac", "minecraft:rose_bush", "minecraft:peony",
    "minecraft:red_mushroom", "minecraft:brown_mushroom", "minecraft:red_mushroom_block", "minecraft:brown_mushroom_block", "minecraft:mushroom_stem",
    "minecraft:sugar_cane", "minecraft:bamboo", "minecraft:cactus", "minecraft:kelp", "minecraft:seagrass", "minecraft:tall_seagrass",
    "minecraft:nether_sprouts", "minecraft:crimson_roots", "minecraft:warped_roots", "minecraft:chorus_flower", "minecraft:chorus_plant",
    "minecraft:oak_sapling", "minecraft:spruce_sapling", "minecraft:birch_sapling", "minecraft:jungle_sapling",
    "minecraft:acacia_sapling", "minecraft:dark_oak_sapling", "minecraft:mangrove_propagule", "minecraft:cherry_sapling",
    "minecraft:dead_bush", "minecraft:spore_blossom", "minecraft:hanging_roots", "minecraft:tube_coral", "minecraft:brain_coral", "minecraft:bubble_coral", "minecraft:fire_coral", "minecraft:horn_coral",
    "minecraft:dead_tube_coral", "minecraft:dead_brain_coral", "minecraft:dead_bubble_coral", "minecraft:dead_fire_coral", "minecraft:dead_horn_coral",
    "minecraft:tube_coral_fan", "minecraft:brain_coral_fan", "minecraft:bubble_coral_fan", "minecraft:fire_coral_fan", "minecraft:horn_coral_fan",
    "minecraft:dead_tube_coral_fan", "minecraft:dead_brain_coral_fan", "minecraft:dead_bubble_coral_fan", "minecraft:dead_fire_coral_fan", "minecraft:dead_horn_coral_fan",
    "minecraft:light_block_0", "minecraft:light_block_1", "minecraft:light_block_2", "minecraft:light_block_3",
    "minecraft:light_block_4", "minecraft:light_block_5", "minecraft:light_block_6", "minecraft:light_block_7",
    "minecraft:light_block_8", "minecraft:light_block_9", "minecraft:light_block_10", "minecraft:light_block_11",
    "minecraft:light_block_12", "minecraft:light_block_13", "minecraft:light_block_14", "minecraft:light_block_15"
]);
const replaceable = new Set([
    "minecraft:air", "minecraft:cave_air", "minecraft:void_air", "minecraft:water", "minecraft:flowing_water",
    "minecraft:lava", "minecraft:flowing_lava"
]);
export const isValidTerrainBlock = (block) => { try {
    return !!block?.isValid && !ignoredTerrain.has(block.typeId);
}
catch (error) {
    reportCaughtError("clusters/clusterUtils", "return !!block?.isValid&&!ignoredTerrain.has(block.typeId) at source line 71", error);
    return false;
} };
export const isReplaceableBlock = (block) => { try {
    return !!block?.isValid && replaceable.has(block.typeId);
}
catch (error) {
    reportCaughtError("clusters/clusterUtils", "return !!block?.isValid&&replaceable.has(block.typeId) at source line 72", error);
    return false;
} };
export const isSolidBlock = (block) => !!block && !isReplaceableBlock(block);
export const uniformDiskOffset = (radius) => {
    const angle = Math.random() * Math.PI * 2, distance = Math.sqrt(Math.random()) * radius;
    return { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance };
};
export const isChunkError = (error) => { const text = String(error).toLowerCase(); return text.includes("chunk") && text.includes("load"); };
export const hashAngle = (id) => {
    let hash = 2166136261;
    for (let index = 0; index < id.length; index++) {
        hash ^= id.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967296 * Math.PI * 2;
};

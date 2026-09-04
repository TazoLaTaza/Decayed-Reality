import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { EquipmentSlot, ItemStack, system, world } from "@minecraft/server";
import { cache } from "./cache.js";
import { getComponentValue, hasFamily, isReplaceableBlock, validEntity } from "./clusterUtils.js";
export const STORM_DEATH_SCATTER_CONFIG = {
    entityType: "decayed:falling_block",
    tickInterval: 1,
    playDeadChance: 0.30,
    playDeadBurst: 3,
    playDeadInitialBurst: 15,
    playDeadDurationTicks: 80,
    playDeadMinGroundDistance: 10,
    lowHealthThreshold: 500,
    lowHealthChance: 0.25,
    lowHealthBurst: 3,
    lowHealthInitialBurst: 5,
    deathBurstTicks: 140,
    deathChance: 0.40,
    deathBurst: 5,
    deathInitialBurst: 4,
    deathBigChance: 0.40,
    severedDeathBurstTicks: 100,
    severedDeathChance: 0.40,
    severedDeathBurst: 4,
    severedDeathInitialBurst: 12,
    severedDeathBigChance: 0.25,
    devourChance: 0.15,
    devourBurst: 2,
    devourInitialBurst: 4,
    devourBigChance: 0.20,
    spawnSpread: 2.5,
    smallHorizontalImpulse: 8,
    bigHorizontalImpulse: 6.5,
    verticalImpulseMin: 1,
    verticalImpulseMax: 2,
    maxLiveFallingBlocks: 320,
    bigLandingExtraMin: 2,
    bigLandingExtraMax: 4
};
export const STORM_FALLING_BLOCK_DEV = { devourEnabled: false, log: false };
export const STORM_FLESH_BLOCK_IDS = [
    "decayed:bleeding_storm_flesh",
    "decayed:burned_storm_flesh",
    "decayed:hardened_storm_flesh",
    "decayed:storm_flesh_a",
    "decayed:storm_flesh_b",
    "decayed:storm_flesh_c",
    "decayed:storm_flesh_d",
    "decayed:storm_flesh_e",
    "decayed:storm_flesh_f",
    "decayed:storm_flesh_g"
];
export const STORM_WITHERED_BLOCK_IDS = [
    "decayed:withered_bone_block",
    "decayed:withered_dirt",
    "decayed:withered_tiles",
    "decayed:withered_stone",
    "decayed:withered_planks",
    "decayed:withered_leaves",
    "decayed:withered_grass",
    "decayed:withered_bush_top",
    "decayed:withered_bush_middle",
    "decayed:withered_bush_bottom",
    "decayed:withered_mud",
    "decayed:withered_log",
    "decayed:withered_clay",
    "decayed:withered_wood",
    "decayed:withered_cobblestone",
    "decayed:withered_vine",
    "decayed:withered_gravel",
    "decayed:runic_withered_brick",
    "decayed:withered_sandstone",
    "decayed:withered_sandstone_slab",
    "decayed:withered_sandstone_stairs",
    "decayed:withered_sandstone_wall",
    "decayed:smooth_withered_sandstone",
    "decayed:smooth_withered_sandstone_slab",
    "decayed:smooth_withered_sandstone_stairs",
    "decayed:withered_mushroom",
    "decayed:withered_mushroom_model",
    "decayed:withered_mushroom_block",
    "decayed:twisted_withered_mushroom",
    "decayed:withered_compressed_sand",
    "decayed:withered_compressed_wood",
    "decayed:withered_compressed_cobblestone",
    "decayed:withered_dust",
    "decayed:withered_moss_block",
    "decayed:withered_moss_carpet",
    "decayed:withered_stalagmite",
    "decayed:withered_stone_slab",
    "decayed:withered_stone_stair",
    "decayed:withered_plank_slab",
    "decayed:withered_plank_fence",
    "decayed:withered_wood_stairs",
    "decayed:withered_tile_slab",
    "decayed:withered_tile_stairs",
    "decayed:withered_tile_wall",
    "decayed:chiseled_withered_tiles",
    "decayed:chiseled_withered_tile_slab",
    "decayed:chiseled_withered_tile_stairs",
    "decayed:chiseled_withered_tile_wall",
    "decayed:withered_cobblestone_slab",
    "decayed:withered_cobblestone_stairs",
    "decayed:withered_cobblestone_wall",
    "decayed:withered_jukebox",
    "decayed:withered_roots",
    "decayed:withered_sand_block"
];
const BLOCK_PROPERTY = "decayed:storm_falling_block_type";
const CONFIGURED_TAG = "storm_falling_configured";
const LANDED_TAG = "storm_falling_landed";
const DEV_EVENT = "decayed:storm_falling_blocks";
const LAND_EVENT = "decayed:storm_falling_block_land";
const LANDING_OFFSETS = [
    { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 },
    { x: 1, y: 0, z: 1 }, { x: 1, y: 0, z: -1 }, { x: -1, y: 0, z: 1 }, { x: -1, y: 0, z: -1 },
    { x: 2, y: 0, z: 0 }, { x: -2, y: 0, z: 0 }, { x: 0, y: 0, z: 2 }, { x: 0, y: 0, z: -2 }
];
const knownBodies = new Map();
const knownSevereds = new Map();
const playDeadEmitters = new Map();
const deathEmitters = new Map();
const liveFallingBlocks = new Map();
let payloadPool = [...STORM_FLESH_BLOCK_IDS, ...STORM_WITHERED_BLOCK_IDS], started = false, lastPruneTick = 0;
const random = (min, max) => min + Math.random() * (max - min);
const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const health = (entity) => { try {
    return entity.getComponent("minecraft:health")?.currentValue ?? Infinity;
}
catch (error) {
    reportCaughtError("clusters/stormDeathScatter", "return entity.getComponent(\"minecraft:health\")?.currentValue??Infinity at source line 142", error);
    return Infinity;
} };
const stringProperty = (entity, id) => { try {
    return String(entity.getProperty(id) ?? "").toLowerCase();
}
catch (error) {
    reportCaughtError("clusters/stormDeathScatter", "return String(entity.getProperty(id)??\"\").toLowerCase() at source line 143", error);
    return "";
} };
const isSolid = (block) => { try {
    return !!block && !block.isAir && !block.isLiquid;
}
catch (error) {
    reportCaughtError("clusters/stormDeathScatter", "return !!block&&!block.isAir&&!block.isLiquid at source line 144", error);
    return false;
} };
const hasTag = (entity, tag) => { try {
    return entity.hasTag(tag);
}
catch (error) {
    reportCaughtError("clusters/stormDeathScatter", "return entity.hasTag(tag) at source line 145", error);
    return false;
} };
const isMainStormBodyIdentity = (entity) => {
    try {
        if (entity.typeId !== "minecraft:ender_dragon")
            return false;
        const cached = cache.stormDragonDataById?.get(entity.id), skin = cached?.skinId ?? getComponentValue(entity, "minecraft:skin_id", -1);
        return skin !== 10 && (cached?.isMainStorm === true || hasFamily(entity, "main_wither_storm"));
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "if(entity.typeId!==\"minecraft:ender_dragon\")return false; const cached=cache.stormDragonDataById?.get(entity.id),skin=cached?.skinId??getCom at source line 153", error);
        return false;
    }
};
const isSeveredBodyIdentity = (entity) => {
    try {
        if (entity.typeId !== "minecraft:ender_dragon" || getComponentValue(entity, "minecraft:skin_id", -1) === 10)
            return false;
        const variant = getComponentValue(entity, "minecraft:variant", -1), phase = stringProperty(entity, "decayed:storm_phases");
        return variant === 14 || variant === 15 || phase === "severed_left" || phase === "severed_right" || hasTag(entity, "s_l") || hasTag(entity, "s_r");
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "if(entity.typeId!==\"minecraft:ender_dragon\"||getComponentValue(entity,\"minecraft:skin_id\",-1)===10)return false; const variant=getComponentV at source line 161", error);
        return false;
    }
};
const isKnownBody = (entity) => knownBodies.has(entity.id) || isMainStormBodyIdentity(entity);
const isKnownSevered = (entity) => knownSevereds.has(entity.id) || isSeveredBodyIdentity(entity);
const isPlayDead = (entity, skin = getComponentValue(entity, "minecraft:skin_id", -1)) => stringProperty(entity, "decayed:storm_cycles") === "play_dead" || skin === 2;
const isDevour = (entity, skin = getComponentValue(entity, "minecraft:skin_id", -1)) => stringProperty(entity, "decayed:storm_cycles") === "devour" || stringProperty(entity, "decayed:storm_phases") === "phase_devour" || skin === 3;
export const refreshStormFallingBlockPayloads = () => (payloadPool = [...STORM_FLESH_BLOCK_IDS, ...STORM_WITHERED_BLOCK_IDS]);
const payloads = () => payloadPool;
const randomPayload = (mode = "mixed") => { const blocks = mode === "flesh" ? STORM_FLESH_BLOCK_IDS : payloadPool; return blocks[Math.floor(Math.random() * blocks.length)]; };
const rememberBody = (entity, currentHealth = health(entity)) => {
    if (!isMainStormBodyIdentity(entity) && !knownBodies.has(entity.id))
        return undefined;
    const previous = knownBodies.get(entity.id);
    try {
        const skin = getComponentValue(entity, "minecraft:skin_id", previous?.skin ?? -1), snapshot = {
            dimension: entity.dimension, location: { ...entity.location }, skin,
            health: Number.isFinite(currentHealth) ? currentHealth : previous?.health ?? Infinity,
            playDead: isPlayDead(entity, skin), devour: isDevour(entity, skin)
        };
        knownBodies.set(entity.id, snapshot);
        return snapshot;
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "const skin=getComponentValue(entity,\"minecraft:skin_id\",previous?.skin??-1),snapshot:KnownBody={ dimension:entity.dimension,location:{...ent at source line 183", error);
        return previous;
    }
};
const rememberSevered = (entity, currentHealth = health(entity)) => {
    if (!isSeveredBodyIdentity(entity) && !knownSevereds.has(entity.id))
        return undefined;
    const previous = knownSevereds.get(entity.id);
    try {
        const snapshot = { dimension: entity.dimension, location: { ...entity.location }, health: Number.isFinite(currentHealth) ? currentHealth : previous?.health ?? Infinity };
        knownSevereds.set(entity.id, snapshot);
        return snapshot;
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "const snapshot:KnownSevered={dimension:entity.dimension,location:{...entity.location},health:Number.isFinite(currentHealth)?currentHealth:pr at source line 192", error);
        return previous;
    }
};
const groundDistance = (storm, maxDistance = 160) => {
    try {
        const hit = storm.dimension.getBlockFromRay(storm.location, { x: 0, y: -1, z: 0 }, { maxDistance, includeLiquidBlocks: false, includePassableBlocks: false });
        if (!hit?.block || hit.block.isLiquid)
            return undefined;
        return Math.max(0, storm.location.y - (hit.block.y + 1));
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "const hit=storm.dimension.getBlockFromRay(storm.location,{x:0,y:-1,z:0},{maxDistance,includeLiquidBlocks:false,includePassableBlocks:false}) at source line 200", error);
        return undefined;
    }
};
const scatterLocation = (origin) => ({
    x: origin.x + random(-STORM_DEATH_SCATTER_CONFIG.spawnSpread, STORM_DEATH_SCATTER_CONFIG.spawnSpread),
    y: origin.y + random(-1, 1.5),
    z: origin.z + random(-STORM_DEATH_SCATTER_CONFIG.spawnSpread, STORM_DEATH_SCATTER_CONFIG.spawnSpread)
});
const pruneFallingBlocks = () => {
    if (system.currentTick - lastPruneTick < 20)
        return;
    lastPruneTick = system.currentTick;
    for (const [id, entity] of liveFallingBlocks)
        if (!validEntity(entity))
            liveFallingBlocks.delete(id);
};
const configureFallingBlock = (entity, forcedBlockType) => {
    if (!validEntity(entity) || entity.typeId !== STORM_DEATH_SCATTER_CONFIG.entityType)
        return;
    let configured = false;
    try {
        configured = entity.hasTag(CONFIGURED_TAG);
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "configured=entity.hasTag(CONFIGURED_TAG) at source line 217", error);
        return;
    }
    const stored = String(entity.getDynamicProperty(BLOCK_PROPERTY) ?? ""), blockType = forcedBlockType || stored || randomPayload();
    if (forcedBlockType || !stored) {
        try {
            entity.setDynamicProperty(BLOCK_PROPERTY, blockType);
        }
        catch (error) {
            reportCaughtError("clusters/stormDeathScatter", "entity.setDynamicProperty(BLOCK_PROPERTY,blockType) at source line 220", error);
        }
        let equipped = false;
        try {
            equipped = entity.getComponent("minecraft:equippable")?.setEquipment(EquipmentSlot.Mainhand, new ItemStack(blockType)) === true;
        }
        catch (error) {
            reportCaughtError("clusters/stormDeathScatter", "equipped=entity.getComponent(\"minecraft:equippable\")?.setEquipment(EquipmentSlot.Mainhand,new ItemStack(blockType))===true at source line 222", error);
        }
        if (!equipped)
            system.run(() => { try {
                if (validEntity(entity))
                    entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${blockType}`);
            }
            catch (error) {
                reportCaughtError("clusters/stormDeathScatter", "if(validEntity(entity))entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${blockType}`) at source line 223", error);
            } });
    }
    liveFallingBlocks.set(entity.id, entity);
    if (configured)
        return;
    try {
        entity.addTag(CONFIGURED_TAG);
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "entity.addTag(CONFIGURED_TAG) at source line 227", error);
        return;
    }
    const mark = getComponentValue(entity, "minecraft:mark_variant", 0), horizontal = mark === 5 ? STORM_DEATH_SCATTER_CONFIG.bigHorizontalImpulse : STORM_DEATH_SCATTER_CONFIG.smallHorizontalImpulse;
    try {
        entity.applyImpulse({ x: random(-horizontal, horizontal), y: random(STORM_DEATH_SCATTER_CONFIG.verticalImpulseMin, STORM_DEATH_SCATTER_CONFIG.verticalImpulseMax), z: random(-horizontal, horizontal) });
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "entity.applyImpulse({x:random(-horizontal,horizontal),y:random(STORM_DEATH_SCATTER_CONFIG.verticalImpulseMin,STORM_DEATH_SCATTER_CONFIG.vert at source line 229", error);
    }
    if (STORM_FALLING_BLOCK_DEV.log)
        console.warn(`[StormFallingBlock] ${mark === 5 ? "big" : "small"} ${blockType}`);
};
export const spawnStormFallingBlock = (dimension, origin, big = false, payloadMode = "mixed") => {
    pruneFallingBlocks();
    if (liveFallingBlocks.size >= STORM_DEATH_SCATTER_CONFIG.maxLiveFallingBlocks)
        return undefined;
    let entity;
    try {
        entity = dimension.spawnEntity(STORM_DEATH_SCATTER_CONFIG.entityType, scatterLocation(origin), { spawnEvent: big ? "big_cluster" : "minecraft:entity_spawned" });
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "entity=dimension.spawnEntity(STORM_DEATH_SCATTER_CONFIG.entityType,scatterLocation(origin),{spawnEvent:big?\"big_cluster\":\"minecraft:entity_s at source line 237", error);
        return undefined;
    }
    configureFallingBlock(entity, randomPayload(payloadMode));
    return entity;
};
export const launchStormDeathCluster = (dimension, origin) => spawnStormFallingBlock(dimension, origin, false);
const spawnBurst = (dimension, origin, count, bigChance = 0, payloadMode = "mixed") => {
    let spawned = 0;
    for (let index = 0; index < count; index++)
        if (spawnStormFallingBlock(dimension, origin, Math.random() < bigChance, payloadMode))
            spawned++;
    return spawned;
};
const findLandingTarget = (dimension, location, blockType, offsetStart = 0) => {
    const baseY = Math.floor(location.y + 0.05), ys = [baseY, baseY + 1, baseY - 1, baseY + 2];
    for (let index = 0; index < LANDING_OFFSETS.length; index++) {
        const offset = LANDING_OFFSETS[(offsetStart + index) % LANDING_OFFSETS.length];
        for (const y of ys)
            try {
                const target = dimension.getBlock({ x: Math.floor(location.x) + offset.x, y, z: Math.floor(location.z) + offset.z });
                if (!isReplaceableBlock(target) || !isSolid(target?.below()))
                    continue;
                target.setType(blockType);
                return target;
            }
            catch (error) {
                reportCaughtError("clusters/stormDeathScatter", "const target=dimension.getBlock({x:Math.floor(location.x)+offset.x,y,z:Math.floor(location.z)+offset.z}); if(!isReplaceableBlock(target)||!i at source line 259", error);
            }
    }
    try {
        const hit = dimension.getBlockFromRay({ x: location.x, y: location.y + 1.5, z: location.z }, { x: 0, y: -1, z: 0 }, { maxDistance: 4, includeLiquidBlocks: false, includePassableBlocks: false })?.block;
        const target = hit?.above();
        if (target && isReplaceableBlock(target) && isSolid(target.below())) {
            target.setType(blockType);
            return target;
        }
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "const hit=dimension.getBlockFromRay({x:location.x,y:location.y+1.5,z:location.z},{x:0,y:-1,z:0},{maxDistance:4,includeLiquidBlocks:false,inc at source line 265", error);
    }
    return undefined;
};
const landFallingBlock = (entity) => {
    if (!validEntity(entity) || entity.typeId !== STORM_DEATH_SCATTER_CONFIG.entityType)
        return;
    try {
        if (entity.hasTag(LANDED_TAG))
            return;
        entity.addTag(LANDED_TAG);
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "if(entity.hasTag(LANDED_TAG))return;entity.addTag(LANDED_TAG) at source line 272", error);
        return;
    }
    const blockType = String(entity.getDynamicProperty(BLOCK_PROPERTY) ?? "");
    if (blockType) {
        findLandingTarget(entity.dimension, entity.location, blockType, Math.floor(Math.random() * LANDING_OFFSETS.length));
        if (getComponentValue(entity, "minecraft:mark_variant", 0) === 5) {
            const extras = randomInt(STORM_DEATH_SCATTER_CONFIG.bigLandingExtraMin, STORM_DEATH_SCATTER_CONFIG.bigLandingExtraMax);
            for (let index = 0; index < extras; index++)
                findLandingTarget(entity.dimension, entity.location, randomPayload(), Math.floor(Math.random() * LANDING_OFFSETS.length));
        }
    }
    liveFallingBlocks.delete(entity.id);
    try {
        entity.remove();
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "entity.remove() at source line 282", error);
    }
};
const startDeathEmitter = (entity, reason = "death") => {
    const id = entity.id, remembered = rememberBody(entity), known = remembered ?? knownBodies.get(id), existing = deathEmitters.get(id);
    let dimension, location;
    try {
        dimension = entity.dimension;
        location = { ...entity.location };
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "dimension=entity.dimension;location={...entity.location} at source line 288", error);
    }
    dimension ?? (dimension = known?.dimension);
    location ?? (location = known?.location);
    if (!dimension || !location)
        return;
    playDeadEmitters.delete(id);
    if (existing) {
        existing.storm = validEntity(entity) ? entity : existing.storm;
        existing.dimension = dimension;
        existing.location = location;
        return;
    }
    deathEmitters.set(id, { storm: validEntity(entity) ? entity : undefined, dimension, location, remaining: STORM_DEATH_SCATTER_CONFIG.deathBurstTicks, chance: STORM_DEATH_SCATTER_CONFIG.deathChance, burst: STORM_DEATH_SCATTER_CONFIG.deathBurst, bigChance: STORM_DEATH_SCATTER_CONFIG.deathBigChance, payloadMode: "mixed", severed: false });
    spawnBurst(dimension, location, STORM_DEATH_SCATTER_CONFIG.deathInitialBurst, STORM_DEATH_SCATTER_CONFIG.deathBigChance, "mixed");
    if (STORM_FALLING_BLOCK_DEV.log)
        console.warn(`[StormFallingBlock] death emitter ${id.slice(0, 8)} reason=${reason}`);
};
const startSeveredDeathEmitter = (entity, reason = "severed_death") => {
    const id = entity.id, remembered = rememberSevered(entity), known = remembered ?? knownSevereds.get(id), existing = deathEmitters.get(id);
    let dimension, location;
    try {
        dimension = entity.dimension;
        location = { ...entity.location };
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "dimension=entity.dimension;location={...entity.location} at source line 300", error);
    }
    dimension ?? (dimension = known?.dimension);
    location ?? (location = known?.location);
    if (!dimension || !location)
        return;
    if (existing) {
        existing.storm = validEntity(entity) ? entity : existing.storm;
        existing.dimension = dimension;
        existing.location = location;
        return;
    }
    deathEmitters.set(id, { storm: validEntity(entity) ? entity : undefined, dimension, location, remaining: STORM_DEATH_SCATTER_CONFIG.severedDeathBurstTicks, chance: STORM_DEATH_SCATTER_CONFIG.severedDeathChance, burst: STORM_DEATH_SCATTER_CONFIG.severedDeathBurst, bigChance: STORM_DEATH_SCATTER_CONFIG.severedDeathBigChance, payloadMode: "flesh", severed: true });
    spawnBurst(dimension, location, STORM_DEATH_SCATTER_CONFIG.severedDeathInitialBurst, STORM_DEATH_SCATTER_CONFIG.severedDeathBigChance, "flesh");
    if (STORM_FALLING_BLOCK_DEV.log)
        console.warn(`[StormFallingBlock] severed death emitter ${id.slice(0, 8)} reason=${reason}`);
};
const routeDeathEmitter = (entity, reason) => {
    if (isKnownSevered(entity)) {
        startSeveredDeathEmitter(entity, reason);
        return;
    }
    if (isKnownBody(entity))
        startDeathEmitter(entity, reason);
};
const tickLiveStorms = () => {
    const seen = new Set();
    for (const storm of cache.mainStormDragons ?? []) {
        if (!validEntity(storm) || !isMainStormBodyIdentity(storm))
            continue;
        seen.add(storm.id);
        const before = knownBodies.get(storm.id), currentHealth = health(storm), skin = getComponentValue(storm, "minecraft:skin_id", -1), playDead = isPlayDead(storm, skin), devour = isDevour(storm, skin);
        rememberBody(storm, currentHealth);
        if (currentHealth <= 0) {
            startDeathEmitter(storm, "health_zero");
            continue;
        }
        if (deathEmitters.has(storm.id))
            continue;
        if (playDead) {
            if (before?.playDead !== true) {
                playDeadEmitters.set(storm.id, STORM_DEATH_SCATTER_CONFIG.playDeadDurationTicks);
                spawnBurst(storm.dimension, storm.location, STORM_DEATH_SCATTER_CONFIG.playDeadInitialBurst, 0, "flesh");
            }
            const remaining = playDeadEmitters.get(storm.id) ?? 0;
            if (remaining > 0) {
                const distance = groundDistance(storm);
                if ((distance === undefined || distance >= STORM_DEATH_SCATTER_CONFIG.playDeadMinGroundDistance) && Math.random() < STORM_DEATH_SCATTER_CONFIG.playDeadChance)
                    spawnBurst(storm.dimension, storm.location, STORM_DEATH_SCATTER_CONFIG.playDeadBurst, 0, "flesh");
                if (remaining <= 1)
                    playDeadEmitters.delete(storm.id);
                else
                    playDeadEmitters.set(storm.id, remaining - 1);
            }
            continue;
        }
        playDeadEmitters.delete(storm.id);
        if (Number.isFinite(currentHealth) && currentHealth < STORM_DEATH_SCATTER_CONFIG.lowHealthThreshold) {
            if (!before || before.health >= STORM_DEATH_SCATTER_CONFIG.lowHealthThreshold)
                spawnBurst(storm.dimension, storm.location, STORM_DEATH_SCATTER_CONFIG.lowHealthInitialBurst, STORM_DEATH_SCATTER_CONFIG.deathBigChance * 0.5);
            if (Math.random() < STORM_DEATH_SCATTER_CONFIG.lowHealthChance)
                spawnBurst(storm.dimension, storm.location, STORM_DEATH_SCATTER_CONFIG.lowHealthBurst, STORM_DEATH_SCATTER_CONFIG.deathBigChance * 0.5);
            continue;
        }
        if (STORM_FALLING_BLOCK_DEV.devourEnabled && devour) {
            if (before?.devour !== true)
                spawnBurst(storm.dimension, storm.location, STORM_DEATH_SCATTER_CONFIG.devourInitialBurst, STORM_DEATH_SCATTER_CONFIG.devourBigChance);
            if (Math.random() < STORM_DEATH_SCATTER_CONFIG.devourChance)
                spawnBurst(storm.dimension, storm.location, STORM_DEATH_SCATTER_CONFIG.devourBurst, STORM_DEATH_SCATTER_CONFIG.devourBigChance);
        }
    }
    for (const id of [...knownBodies.keys()])
        if (!seen.has(id) && !deathEmitters.has(id))
            knownBodies.delete(id);
};
const tickSevereds = () => {
    const seen = new Set();
    for (const severed of cache.dragons ?? []) {
        if (!validEntity(severed) || !isSeveredBodyIdentity(severed))
            continue;
        seen.add(severed.id);
        const currentHealth = health(severed);
        rememberSevered(severed, currentHealth);
        if (currentHealth <= 0)
            startSeveredDeathEmitter(severed, "health_zero");
    }
    for (const id of [...knownSevereds.keys()])
        if (!seen.has(id) && !deathEmitters.has(id))
            knownSevereds.delete(id);
};
const tickDeathEmitters = () => {
    for (const [id, state] of [...deathEmitters]) {
        if (state.remaining-- <= 0) {
            deathEmitters.delete(id);
            knownBodies.delete(id);
            knownSevereds.delete(id);
            continue;
        }
        if (state.storm && validEntity(state.storm))
            try {
                state.dimension = state.storm.dimension;
                state.location = { ...state.storm.location };
                if (state.severed)
                    rememberSevered(state.storm);
                else
                    rememberBody(state.storm);
            }
            catch (error) {
                reportCaughtError("clusters/stormDeathScatter", "state.dimension=state.storm.dimension;state.location={...state.storm.location}; if(state.severed)rememberSevered(state.storm);else rememberB at source line 372", error);
            }
        if (Math.random() < state.chance)
            spawnBurst(state.dimension, state.location, state.burst, state.bigChance, state.payloadMode);
    }
};
export const setStormFallingDevourEnabled = (enabled) => (STORM_FALLING_BLOCK_DEV.devourEnabled = enabled);
const handleDeveloperEvent = (message) => {
    const value = message.trim().toLowerCase().replace(/\s+/g, " ");
    if (value === "devour on")
        setStormFallingDevourEnabled(true);
    else if (value === "devour off")
        setStormFallingDevourEnabled(false);
    else if (value === "devour toggle")
        setStormFallingDevourEnabled(!STORM_FALLING_BLOCK_DEV.devourEnabled);
    else if (value === "payload refresh")
        refreshStormFallingBlockPayloads();
    if (STORM_FALLING_BLOCK_DEV.log)
        console.warn(`[StormFallingBlock] devour=${STORM_FALLING_BLOCK_DEV.devourEnabled} payloads=${payloads().length}`);
};
export const startStormDeathScatterSystem = () => {
    if (started)
        return;
    started = true;
    refreshStormFallingBlockPayloads();
    world.afterEvents.entitySpawn.subscribe(({ entity }) => { if (entity.typeId === STORM_DEATH_SCATTER_CONFIG.entityType)
        configureFallingBlock(entity); });
    try {
        world.afterEvents.entityHealthChanged.subscribe(({ entity, newValue }) => {
            if (isKnownBody(entity))
                rememberBody(entity, newValue);
            if (isKnownSevered(entity))
                rememberSevered(entity, newValue);
            if (newValue <= 0)
                routeDeathEmitter(entity, "health_changed");
        });
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "world.afterEvents.entityHealthChanged.subscribe(({entity,newValue})=>{ if(isKnownBody(entity))rememberBody(entity,newValue); if(isKnownSever at source line 395", error);
    }
    try {
        world.afterEvents.entityHurt.subscribe(({ hurtEntity }) => {
            const currentHealth = health(hurtEntity);
            if (isKnownBody(hurtEntity))
                rememberBody(hurtEntity, currentHealth);
            if (isKnownSevered(hurtEntity))
                rememberSevered(hurtEntity, currentHealth);
            if (currentHealth <= 0)
                routeDeathEmitter(hurtEntity, "entity_hurt");
        });
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "world.afterEvents.entityHurt.subscribe(({hurtEntity})=>{ const currentHealth=health(hurtEntity); if(isKnownBody(hurtEntity))rememberBody(hur at source line 401", error);
    }
    world.afterEvents.entityDie.subscribe(({ deadEntity }) => routeDeathEmitter(deadEntity, "entity_die"));
    try {
        world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => { if ((/(^|:)death$/).test(String(eventId).toLowerCase()))
            routeDeathEmitter(entity, "data_driven_death"); });
    }
    catch (error) {
        reportCaughtError("clusters/stormDeathScatter", "world.afterEvents.dataDrivenEntityTrigger.subscribe(({entity,eventId})=>{if((/(^|:)death$/).test(String(eventId).toLowerCase()))routeDeathEm at source line 403", error);
    }
    system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
        if (id === LAND_EVENT && sourceEntity?.typeId === STORM_DEATH_SCATTER_CONFIG.entityType) {
            landFallingBlock(sourceEntity);
            return;
        }
        if (id === DEV_EVENT)
            handleDeveloperEvent(message);
    });
    scheduleInterval("clusters/stormDeathScatter", "visual", () => { pruneFallingBlocks(); tickLiveStorms(); tickSevereds(); tickDeathEmitters(); }, STORM_DEATH_SCATTER_CONFIG.tickInterval);
};
export const getStormDeathScatterState = () => ({
    deathEmitters: deathEmitters.size, playDeadEmitters: playDeadEmitters.size, severeds: knownSevereds.size, fallingBlocks: liveFallingBlocks.size, payloadBlocks: payloads().length,
    devourEnabled: STORM_FALLING_BLOCK_DEV.devourEnabled, lowHealthThreshold: STORM_DEATH_SCATTER_CONFIG.lowHealthThreshold
});

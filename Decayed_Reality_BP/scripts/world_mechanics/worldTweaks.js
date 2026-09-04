import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { EquipmentSlot, ItemStack, system, world } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { overworld as getOverworld } from "../core/world.js";
const PREFIX = "worldtweaks.";
const localCache = { clusters: [], stormHeads: [], targets: [], commandVisuals: [], items: [] };
const BUILD_ITEMS = new Set([
    "minecraft:oak_planks", "minecraft:spruce_planks", "minecraft:birch_planks", "minecraft:jungle_planks", "minecraft:acacia_planks",
    "minecraft:dark_oak_planks", "minecraft:mangrove_planks", "minecraft:cherry_planks", "minecraft:bamboo_planks", "minecraft:crimson_planks", "minecraft:warped_planks",
    "minecraft:oak_log", "minecraft:spruce_log", "minecraft:birch_log", "minecraft:jungle_log", "minecraft:acacia_log", "minecraft:dark_oak_log",
    "minecraft:mangrove_log", "minecraft:cherry_log", "minecraft:bamboo_block", "minecraft:crimson_stem", "minecraft:warped_stem",
    "minecraft:cobblestone", "minecraft:stone", "minecraft:stone_bricks", "minecraft:deepslate", "minecraft:cobbled_deepslate",
    "minecraft:polished_deepslate", "minecraft:deepslate_bricks", "minecraft:bricks", "minecraft:nether_bricks", "minecraft:end_stone",
    "minecraft:end_stone_bricks", "minecraft:sandstone", "minecraft:red_sandstone", "minecraft:quartz_block",
    "minecraft:white_concrete", "minecraft:gray_concrete", "minecraft:black_concrete", "minecraft:red_concrete", "minecraft:blue_concrete",
    "minecraft:green_concrete", "minecraft:yellow_concrete", "minecraft:orange_concrete", "minecraft:purple_concrete",
    "minecraft:glass", "minecraft:glass_pane", "minecraft:iron_bars", "minecraft:chest", "minecraft:barrel", "minecraft:crafting_table",
    "minecraft:furnace", "minecraft:blast_furnace", "minecraft:smoker", "minecraft:cartography_table", "minecraft:fletching_table",
    "minecraft:loom", "minecraft:grindstone", "minecraft:smithing_table", "minecraft:stonecutter", "minecraft:anvil"
]);
const BUILD_PATTERNS = new Map([
    [1, { dx: 0, dy: 1, dz: 0, tag: "decayed:beam" }], [2, { dx: 1, dy: 1, dz: 0, tag: "decayed:beam" }],
    [3, { dx: 0, dy: 2, dz: 0, tag: "decayed:beam" }], [4, { dx: -1, dy: 1, dz: 1, tag: "decayed:beam" }],
    [5, { dx: 1, dy: 1, dz: -1, tag: "decayed:beam" }], [6, { dx: 2, dy: 2, dz: 1, tag: "decayed:beam" }],
    [7, { dx: -2, dy: 2, dz: 2, tag: "decayed:beam" }], [8, { dx: -2, dy: 1, dz: -1, tag: "decayed:beam" }],
    [9, { dx: 0, dy: 0, dz: 0, tag: "decayed:beam_spread" }], [10, { dx: 0, dy: 0, dz: 0, tag: "decayed:beam_spread" }]
]);
const PISTON_TYPES = new Set(["minecraft:piston", "minecraft:sticky_piston"]);
const PISTON_INDEX = new Map();
const PISTON_NEIGHBORS = [
    { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }
];
let lastBuildSpawnTick = 0, pistonScanIndex = 0;
const enabled = (key, fallback = true) => Config.get(PREFIX + key, fallback) !== false;
const configInt = (key, fallback) => {
    const value = Number(Config.get(PREFIX + key, fallback));
    return Number.isFinite(value) ? Math.floor(value) : fallback;
};
const boundedInt = (key, fallback, min, max) => Math.min(max, Math.max(min, configInt(key, fallback)));
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("world_mechanics/worldTweaks", "return !!entity?.isValid at source line 57", error);
    return false;
} };
const floorPosition = (position) => ({ x: Math.floor(position.x), y: Math.floor(position.y), z: Math.floor(position.z) });
const getBlockSafe = (dimension, position) => { try {
    return dimension.getBlock(position) ?? null;
}
catch (error) {
    reportCaughtError("world_mechanics/worldTweaks", "return dimension.getBlock(position)??null at source line 63", error);
    return null;
} };
const getScore = (entity, objectiveId) => {
    try {
        const objective = world.scoreboard.getObjective(objectiveId);
        if (!objective || !entity.nameTag)
            return null;
        const participant = objective.getParticipants().find(entry => entry.displayName === entity.nameTag);
        if (!participant)
            return null;
        const score = objective.getScore(participant);
        return typeof score === "number" ? score : null;
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "const objective=world.scoreboard.getObjective(objectiveId); if(!objective||!entity.nameTag)return null; const participant=objective.getParti at source line 74", error);
        return null;
    }
};
const hasItemAnywhere = (entity, itemSet) => {
    try {
        const stored = entity.getDynamicProperty("decayed:cluster_block");
        if (typeof stored === "string" && itemSet.has(stored))
            return true;
        const equipped = entity.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
        if (equipped && itemSet.has(equipped.typeId))
            return true;
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "const stored=entity.getDynamicProperty(\"decayed:cluster_block\"); if(typeof stored===\"string\"&&itemSet.has(stored))return true; const equippe at source line 84", error);
    }
    try {
        const container = entity.getComponent("minecraft:inventory")?.container;
        if (!container)
            return false;
        for (let slot = 0; slot < container.size; slot++) {
            const item = container.getItem(slot);
            if (item && itemSet.has(item.typeId))
                return true;
        }
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "const container=entity.getComponent(\"minecraft:inventory\")?.container; if(!container)return false; for(let slot=0;slot<container.size;slot++ at source line 93", error);
    }
    return false;
};
const refreshLocalCache = () => {
    if (!enabled("enabled", true)) {
        localCache.clusters = [];
        localCache.stormHeads = [];
        localCache.targets = [];
        localCache.commandVisuals = [];
        localCache.items = [];
        return;
    }
    const dimension = getOverworld();
    const needsBuild = enabled("build_target.enabled", true);
    localCache.clusters = needsBuild ? [...(cache.shakingClusters ?? [])] : [];
    localCache.stormHeads = needsBuild ? [...(cache.stormHeads ?? [])] : [];
    try {
        localCache.targets = needsBuild ? dimension.getEntities({ type: "misc:target" }) : [];
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "localCache.targets=needsBuild?dimension.getEntities({type:\"misc:target\"}):[] at source line 109", error);
        localCache.targets = [];
    }
    try {
        localCache.commandVisuals = enabled("command_block_visuals.enabled", true) ? dimension.getEntities({ type: "decayed:command_block_visuals" }) : [];
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "localCache.commandVisuals=enabled(\"command_block_visuals.enabled\",true)?dimension.getEntities({type:\"decayed:command_block_visuals\"}):[] at source line 110", error);
        localCache.commandVisuals = [];
    }
    try {
        localCache.items = enabled("powered_beacon.enabled", true) ? dimension.getEntities({ type: "minecraft:item" }) : [];
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "localCache.items=enabled(\"powered_beacon.enabled\",true)?dimension.getEntities({type:\"minecraft:item\"}):[] at source line 111", error);
        localCache.items = [];
    }
};
const cleanupCommandBlockVisuals = () => {
    if (!enabled("enabled", true) || !enabled("command_block_visuals.enabled", true))
        return;
    const dimension = getOverworld();
    for (const visual of localCache.commandVisuals) {
        if (!valid(visual))
            continue;
        const block = getBlockSafe(dimension, floorPosition(visual.location));
        if (block?.typeId === "decayed:command_block")
            continue;
        try {
            visual.triggerEvent("instant_despawn");
        }
        catch (error) {
            reportCaughtError("world_mechanics/worldTweaks", "visual.triggerEvent(\"instant_despawn\") at source line 122", error);
            try {
                visual.runCommand("event entity @s instant_despawn");
            }
            catch (error) {
                reportCaughtError("world_mechanics/worldTweaks", "visual.runCommand(\"event entity @s instant_despawn\") at source line 122", error);
            }
        }
    }
};
const tickBuildTargets = () => {
    if (!enabled("enabled", true) || !enabled("build_target.enabled", true))
        return;
    const dimension = getOverworld(), clusters = localCache.clusters;
    const needsTarget = clusters.some(cluster => valid(cluster) && hasItemAnywhere(cluster, BUILD_ITEMS));
    if (needsTarget && !localCache.targets.length) {
        const source = clusters.find(cluster => valid(cluster) && hasItemAnywhere(cluster, BUILD_ITEMS));
        if (source)
            try {
                dimension.spawnEntity("misc:target", source.location);
            }
            catch (error) {
                reportCaughtError("world_mechanics/worldTweaks", "dimension.spawnEntity(\"misc:target\",source.location) at source line 134", error);
            }
    }
    if (!needsTarget || !localCache.targets.length) {
        for (const head of localCache.stormHeads) {
            if (!valid(head))
                continue;
            try {
                if (head.hasTag("distracted"))
                    head.triggerEvent("not_distracted");
            }
            catch (error) {
                reportCaughtError("world_mechanics/worldTweaks", "if(head.hasTag(\"distracted\"))head.triggerEvent(\"not_distracted\") at source line 140", error);
            }
        }
        return;
    }
    const tick = system.currentTick, spawnInterval = boundedInt("build_target.spawn_interval", 10, 1, 200);
    if (tick - lastBuildSpawnTick < spawnInterval)
        return;
    lastBuildSpawnTick = tick;
    for (const target of localCache.targets) {
        if (!valid(target))
            continue;
        const score = getScore(target, "build"), pattern = score === null ? undefined : BUILD_PATTERNS.get(score);
        if (!pattern)
            continue;
        try {
            const spawned = dimension.spawnEntity("decayed:cluster", {
                x: target.location.x + pattern.dx, y: target.location.y + pattern.dy, z: target.location.z + pattern.dz
            });
            if (valid(spawned))
                spawned.addTag(pattern.tag);
        }
        catch (error) {
            reportCaughtError("world_mechanics/worldTweaks", "const spawned=dimension.spawnEntity(\"decayed:cluster\",{ x:target.location.x+pattern.dx,y:target.location.y+pattern.dy,z:target.location.z+pa at source line 158", error);
        }
    }
};
const hasCompleteBeaconPyramid = (dimension, beaconPosition) => {
    const sizes = [3, 5, 7];
    for (let layer = 0; layer < sizes.length; layer++) {
        const size = sizes[layer], half = Math.floor(size / 2), y = beaconPosition.y - 1 - layer;
        for (let dx = -half; dx <= half; dx++)
            for (let dz = -half; dz <= half; dz++) {
                if (getBlockSafe(dimension, { x: beaconPosition.x + dx, y, z: beaconPosition.z + dz })?.typeId !== "minecraft:iron_block")
                    return false;
            }
    }
    return true;
};
const tickPoweredBeacons = () => {
    if (!enabled("enabled", true) || !enabled("powered_beacon.enabled", true))
        return;
    const dimension = getOverworld();
    for (const itemEntity of localCache.items) {
        if (!valid(itemEntity))
            continue;
        let typeId = "";
        try {
            typeId = itemEntity.getComponent("minecraft:item")?.itemStack.typeId ?? "";
        }
        catch (error) {
            reportCaughtError("world_mechanics/worldTweaks", "typeId=itemEntity.getComponent(\"minecraft:item\")?.itemStack.typeId??\"\" at source line 181", error);
        }
        if (typeId !== "minecraft:wither_star")
            continue;
        const itemPosition = floorPosition(itemEntity.location);
        const beaconPosition = { x: itemPosition.x, y: itemPosition.y - 1, z: itemPosition.z };
        if (getBlockSafe(dimension, beaconPosition)?.typeId !== "minecraft:beacon" || !hasCompleteBeaconPyramid(dimension, beaconPosition))
            continue;
        const spawnPosition = { x: beaconPosition.x + 0.5, y: beaconPosition.y + 1, z: beaconPosition.z + 0.5 };
        try {
            if (!dimension.getEntities({ type: "decayed:powered_beacon", location: spawnPosition, maxDistance: 2 }).length)
                dimension.spawnEntity("decayed:powered_beacon", spawnPosition);
        }
        catch (error) {
            console.warn(`[PoweredBeacon] ${String(error)}`);
        }
    }
};
const launchFleshDeposit = (entity) => {
    if (!valid(entity))
        return;
    const angle = Math.random() * Math.PI * 2;
    const lateralBase = Number(Config.get(PREFIX + "flesh_deposit_impulse.lateral", 1.7));
    const upwardBase = Number(Config.get(PREFIX + "flesh_deposit_impulse.upward", 0.6));
    const lateral = (Number.isFinite(lateralBase) ? lateralBase : 1.7) * (0.7 + Math.random() * 0.6);
    const upward = (Number.isFinite(upwardBase) ? upwardBase : 0.6) * (0.8 + Math.random() * 0.4);
    try {
        entity.applyImpulse({ x: Math.cos(angle) * lateral, y: upward, z: Math.sin(angle) * lateral });
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "entity.applyImpulse({x:Math.cos(angle)*lateral,y:upward,z:Math.sin(angle)*lateral}) at source line 204", error);
    }
};
const pistonKey = (position) => `${Math.floor(position.x)}|${Math.floor(position.y)}|${Math.floor(position.z)}`;
const indexPiston = (dimension, position) => {
    try {
        let positions = PISTON_INDEX.get(dimension.id);
        if (!positions) {
            positions = new Set();
            PISTON_INDEX.set(dimension.id, positions);
        }
        positions.add(pistonKey(position));
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "let positions=PISTON_INDEX.get(dimension.id); if(!positions){positions=new Set<string>();PISTON_INDEX.set(dimension.id,positions)} positions at source line 216", error);
    }
};
const unindexPiston = (dimension, position) => {
    try {
        const positions = PISTON_INDEX.get(dimension.id);
        if (!positions)
            return;
        positions.delete(pistonKey(position));
        if (!positions.size)
            PISTON_INDEX.delete(dimension.id);
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "const positions=PISTON_INDEX.get(dimension.id); if(!positions)return; positions.delete(pistonKey(position)); if(!positions.size)PISTON_INDEX at source line 226", error);
    }
};
const discoverNearbyPistons = (dimension, center, radius, yRange) => {
    const found = [];
    for (let x = -radius; x <= radius; x++)
        for (let y = -yRange; y <= yRange; y++)
            for (let z = -radius; z <= radius; z++) {
                const location = { x: Math.floor(center.x + x), y: Math.floor(center.y + y), z: Math.floor(center.z + z) };
                const block = getBlockSafe(dimension, location);
                if (!block || !PISTON_TYPES.has(block.typeId))
                    continue;
                found.push(location);
                indexPiston(dimension, location);
            }
    return found;
};
const getIndexedNearbyPistons = (dimension, center, radius, yRange) => {
    const found = [], positions = PISTON_INDEX.get(dimension.id);
    if (!positions)
        return found;
    for (const key of positions) {
        const [x, y, z] = key.split("|").map(Number);
        if (Math.abs(center.x - x) <= radius && Math.abs(center.y - y) <= yRange && Math.abs(center.z - z) <= radius)
            found.push({ x, y, z });
    }
    return found;
};
const tickPistonStoneBreaker = () => {
    if (!enabled("enabled", true) || !enabled("piston_stone_breaker.enabled", true))
        return;
    const players = (cache.players ?? []);
    if (!players.length)
        return;
    if (pistonScanIndex >= players.length)
        pistonScanIndex = 0;
    const player = players[pistonScanIndex++];
    if (!valid(player))
        return;
    const radius = boundedInt("piston_stone_breaker.radius", 4, 1, 16);
    const yRange = boundedInt("piston_stone_breaker.y_range", 2, 0, 16);
    const dimension = player.dimension, center = player.location;
    let pistons = getIndexedNearbyPistons(dimension, center, radius, yRange);
    if (!pistons.length)
        pistons = discoverNearbyPistons(dimension, center, radius, yRange);
    for (const piston of pistons)
        for (const offset of PISTON_NEIGHBORS) {
            const block = getBlockSafe(dimension, { x: piston.x + offset.x, y: piston.y + offset.y, z: piston.z + offset.z });
            if (block?.typeId === "minecraft:stone")
                try {
                    block.setType("minecraft:air");
                }
                catch (error) {
                    reportCaughtError("world_mechanics/worldTweaks", "block.setType(\"minecraft:air\") at source line 270", error);
                }
        }
};
const replaceJukeboxItems = () => {
    if (!enabled("enabled", true) || !enabled("jukebox_replace.enabled", true))
        return;
    for (const player of (cache.players ?? [])) {
        if (!valid(player))
            continue;
        const container = player.getComponent("minecraft:inventory")?.container;
        if (!container)
            continue;
        for (let slot = 0; slot < container.size; slot++) {
            const item = container.getItem(slot);
            if (item?.typeId !== "minecraft:jukebox")
                continue;
            const replacement = new ItemStack("moremusicdiscs:jukebox", item.amount);
            replacement.nameTag = "§r§fJukebox";
            container.setItem(slot, replacement);
        }
    }
};
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (!enabled("enabled", true) || !enabled("flesh_deposit_impulse.enabled", true) || entity.typeId !== "decayed:flesh_deposit")
        return;
    system.run(() => launchFleshDeposit(entity));
});
world.afterEvents.playerPlaceBlock.subscribe(({ block, dimension }) => {
    if (PISTON_TYPES.has(block.typeId))
        indexPiston(dimension, block.location);
});
world.afterEvents.playerBreakBlock.subscribe(({ block, dimension, brokenBlockPermutation }) => {
    if (PISTON_TYPES.has(brokenBlockPermutation.type.id))
        unindexPiston(dimension, block.location);
});
world.afterEvents.explosion.subscribe(event => {
    try {
        for (const block of event.getImpactedBlocks())
            if (PISTON_TYPES.has(block.typeId))
                unindexPiston(event.dimension, block.location);
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "for(const block of event.getImpactedBlocks())if(PISTON_TYPES.has(block.typeId))unindexPiston(event.dimension,block.location); at source line 307", error);
    }
});
system.run(() => {
    refreshLocalCache();
    if (!enabled("enabled", true) || !enabled("jukebox_replace.enabled", true))
        return;
    try {
        if (world.getDynamicProperty("jukeboxes") === undefined)
            world.setDynamicProperty("jukeboxes", JSON.stringify({}));
    }
    catch (error) {
        reportCaughtError("world_mechanics/worldTweaks", "if(world.getDynamicProperty(\"jukeboxes\")===undefined)world.setDynamicProperty(\"jukeboxes\",JSON.stringify({})) at source line 313", error);
    }
});
scheduleInterval("world_mechanics/worldTweaks", "gameplay", refreshLocalCache, boundedInt("cache_refresh", 20, 5, 200));
scheduleInterval("world_mechanics/worldTweaks", "gameplay", cleanupCommandBlockVisuals, boundedInt("command_block_visuals.interval", 10, 1, 200));
scheduleInterval("world_mechanics/worldTweaks", "gameplay", tickBuildTargets, boundedInt("build_target.interval", 10, 1, 200));
scheduleInterval("world_mechanics/worldTweaks", "gameplay", tickPoweredBeacons, boundedInt("powered_beacon.interval", 20, 5, 200));
scheduleInterval("world_mechanics/worldTweaks", "gameplay", tickPistonStoneBreaker, boundedInt("piston_stone_breaker.interval", 10, 1, 200));
scheduleInterval("world_mechanics/worldTweaks", "gameplay", replaceJukeboxItems, boundedInt("jukebox_replace.interval", 20, 5, 200));

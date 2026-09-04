import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import { overworld as getOverworld, playerDimensions } from "../core/world.js";
import { CLUSTER_ENTITY_TYPE, CLUSTER_LIKE_TYPES, CLUSTER_TAGS, getClusterPullConfig } from "./clusterConfig.js";
import { isActiveCommandedStorm, isActiveMainStorm } from "./clusterUtils.js";
import { isBeamSource } from "../beam_functions/beam_filters.js";
export { getOverworld };
export const cache = {
    players: [], dimensions: [], dragons: [], stormDragonData: [], stormDragonDataById: new Map(), mainStormDragons: [], stormHeadDragons: [], auraStormDragons: [],
    commandedWithers: [], stormHeads: [], s_r2: [], s_l2: [], directionHelpers: [], shakingClusters: [], clusterEntities: [], clusterLikeEntities: [], vortexSources: [], beamSources: []
};
const IGNORED_AURA_VARIANTS = new Set([0, 13, 14, 15]);
const query = (dimensions, options) => {
    const out = [];
    for (const dimension of dimensions)
        try {
            out.push(...dimension.getEntities(options));
        }
        catch (error) {
            reportCaughtError("clusters/cache", "out.push(...dimension.getEntities(options)) at source line 45", error);
        }
    return out;
};
const refreshDimensionsAndPlayers = () => {
    try {
        cache.players = world.getAllPlayers();
    }
    catch (error) {
        reportCaughtError("clusters/cache", "cache.players=world.getAllPlayers() at source line 51", error);
        cache.players = [];
    }
    try {
        cache.dimensions = playerDimensions();
    }
    catch (error) {
        reportCaughtError("clusters/cache", "cache.dimensions=playerDimensions() at source line 52", error);
        cache.dimensions = [];
    }
    return cache.dimensions;
};
const componentValue = (entity, id) => {
    try {
        return entity.getComponent(id)?.value ?? 0;
    }
    catch (error) {
        reportCaughtError("clusters/cache", "return entity.getComponent(id)?.value??0 at source line 58", error);
        return 0;
    }
};
const hasFamily = (entity, family) => {
    try {
        return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
    }
    catch (error) {
        reportCaughtError("clusters/cache", "return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 63", error);
        return false;
    }
};
const hasTag = (entity, tag) => { try {
    return entity.hasTag(tag);
}
catch (error) {
    reportCaughtError("clusters/cache", "return entity.hasTag(tag) at source line 66", error);
    return false;
} };
const resolveStormGroup = (skinId, variant) => {
    if (skinId === 1 && variant >= 1 && variant <= 5)
        return "classic";
    if (skinId === 1 && variant >= 6 && variant <= 10)
        return "extra";
    if (skinId === 1 && variant >= 11)
        return "huge";
    if (skinId === 3 && variant >= 16 && variant <= 22)
        return "devour";
    return null;
};
const classifyDragon = (entity) => {
    const skinId = componentValue(entity, "minecraft:skin_id"), variant = componentValue(entity, "minecraft:variant");
    const isMainStorm = hasFamily(entity, "main_wither_storm");
    const isHead = skinId === 10 && (isMainStorm || hasFamily(entity, "wither_storm_head"));
    let sideBody = false;
    try {
        sideBody = entity.hasTag("s_l") || entity.hasTag("s_r");
    }
    catch (error) {
        reportCaughtError("clusters/cache", "sideBody=entity.hasTag(\"s_l\")||entity.hasTag(\"s_r\") at source line 83", error);
    }
    const isAuraSource = !isHead && !IGNORED_AURA_VARIANTS.has(variant) && (sideBody || skinId === 1 || skinId === 3 || isMainStorm);
    return { entity, skinId, variant, group: resolveStormGroup(skinId, variant), isMainStorm, isHead, isAuraSource };
};
const refreshCore = () => {
    const dimensions = refreshDimensionsAndPlayers();
    cache.dragons = query(dimensions, { type: "minecraft:ender_dragon" });
    cache.commandedWithers = query(dimensions, { type: "decayed:commanded_wither" });
    cache.stormHeads = query(dimensions, { type: "decayed:storm_head" });
    cache.s_r2 = query(dimensions, { tags: ["s_r2"] });
    cache.s_l2 = query(dimensions, { tags: ["s_l2"] });
    cache.directionHelpers = query(dimensions, { tags: ["direction"] });
    cache.stormDragonData = [];
    cache.stormDragonDataById = new Map();
    cache.mainStormDragons = [];
    cache.stormHeadDragons = [];
    cache.auraStormDragons = [];
    for (const dragon of cache.dragons) {
        const data = classifyDragon(dragon);
        cache.stormDragonData.push(data);
        cache.stormDragonDataById.set(dragon.id, data);
        if (data.isMainStorm)
            cache.mainStormDragons.push(dragon);
        if (data.isHead)
            cache.stormHeadDragons.push(dragon);
        if (data.isAuraSource)
            cache.auraStormDragons.push(dragon);
    }
    cache.vortexSources = [...cache.mainStormDragons.filter(isActiveMainStorm), ...cache.commandedWithers.filter(isActiveCommandedStorm)];
    const seen = new Set();
    cache.beamSources = [];
    for (const source of [...cache.stormHeads, ...cache.stormHeadDragons, ...cache.commandedWithers]) {
        if (seen.has(source.id) || !isBeamSource(source))
            continue;
        seen.add(source.id);
        cache.beamSources.push(source);
    }
};
const refreshClusters = () => {
    const dimensions = refreshDimensionsAndPlayers();
    const clusters = query(dimensions, { type: CLUSTER_ENTITY_TYPE }).filter(entity => !hasTag(entity, CLUSTER_TAGS.displayOnly));
    const clusterLike = [...clusters];
    for (const type of CLUSTER_LIKE_TYPES)
        clusterLike.push(...query(dimensions, { type }));
    cache.clusterEntities = clusters;
    cache.shakingClusters = clusters;
    cache.clusterLikeEntities = clusterLike;
};
let started = false, nextCoreTick = 0, nextClusterTick = 0;
const tickCache = () => {
    const tick = system.currentTick;
    if (tick >= nextCoreTick) {
        nextCoreTick = tick + 20;
        refreshCore();
    }
    if (tick >= nextClusterTick) {
        nextClusterTick = tick + getClusterPullConfig().cacheInterval;
        refreshClusters();
    }
};
export const startCacheSystem = () => {
    if (started)
        return;
    started = true;
    tickCache();
    scheduleInterval("clusters/cache", "visual", tickCache, 1);
};

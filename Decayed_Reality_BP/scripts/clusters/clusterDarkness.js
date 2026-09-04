import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { cache } from "./cache.js";
import { getClusterMembers, getClusterPullOwner, isClusterPullable, resolveClusterLeader } from "./clusterData.js";
import { validEntity } from "./clusterUtils.js";
import { getBeamLoc, isSkin10Dragon } from "../beam_functions/beam_loc.js";
const PROPERTY = "decayed:stormdist";
export const CLUSTER_DARKNESS_DEFAULTS = {
    distance: 15,
    maxFrame: 39,
    updateInterval: 2,
    epsilon: 0.05,
    body: [
        { offset: { x: 0, y: 22, z: 0 }, scaleXZ: 2.2, scaleY: 0.68, compensation: 18 },
        { offset: { x: 0, y: -4, z: 0 }, scaleXZ: 0.85, scaleY: 3.55, compensation: 10 }
    ],
    commanded: { offset: { x: 0, y: -0.5, z: 0 }, scaleXZ: 1, scaleY: 0.8, compensation: 5 },
    head: { offset: { x: 0, y: 0, z: 0 }, scaleXZ: 1, scaleY: 1, compensation: 0 },
    beam: { offset: { x: 0, y: 0, z: 0 }, scaleXZ: 1, scaleY: 1, compensation: 0 }
};
const values = new Map();
let started = false, nextUpdate = 0, nextConfigRefresh = 0, cleanupTick = 0, cachedConfig = CLUSTER_DARKNESS_DEFAULTS;
const numberValue = (key, fallback, min, max) => {
    const raw = Number(Config.get(`clusterDarkness.${key}`, fallback));
    return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
};
const pointConfig = (prefix, fallback) => ({
    offset: {
        x: numberValue(`${prefix}.offset_x`, fallback.offset.x, -128, 128),
        y: numberValue(`${prefix}.offset_y`, fallback.offset.y, -128, 128),
        z: numberValue(`${prefix}.offset_z`, fallback.offset.z, -128, 128)
    },
    scaleXZ: numberValue(`${prefix}.scale_xz`, fallback.scaleXZ, 0.05, 16),
    scaleY: numberValue(`${prefix}.scale_y`, fallback.scaleY, 0.05, 16),
    compensation: numberValue(`${prefix}.compensation`, fallback.compensation, 0, 128)
});
export const getClusterDarknessConfig = () => {
    if (system.currentTick < nextConfigRefresh)
        return cachedConfig;
    nextConfigRefresh = system.currentTick + 20;
    cachedConfig = {
        distance: numberValue("distance", CLUSTER_DARKNESS_DEFAULTS.distance, 0.5, 128),
        maxFrame: numberValue("max_frame", CLUSTER_DARKNESS_DEFAULTS.maxFrame, 1, 255),
        updateInterval: Math.floor(numberValue("update_interval", CLUSTER_DARKNESS_DEFAULTS.updateInterval, 1, 40)),
        epsilon: numberValue("epsilon", CLUSTER_DARKNESS_DEFAULTS.epsilon, 0, 4),
        body: [
            pointConfig("body.point1", CLUSTER_DARKNESS_DEFAULTS.body[0]),
            pointConfig("body.point2", CLUSTER_DARKNESS_DEFAULTS.body[1])
        ],
        commanded: pointConfig("commanded.point1", CLUSTER_DARKNESS_DEFAULTS.commanded),
        head: pointConfig("head.point1", CLUSTER_DARKNESS_DEFAULTS.head),
        beam: pointConfig("beam.point1", CLUSTER_DARKNESS_DEFAULTS.beam)
    };
    return cachedConfig;
};
const rotateOffset = (entity, offset) => {
    let yaw = 0;
    try {
        yaw = entity.getRotation().y * Math.PI / 180;
    }
    catch (error) {
        reportCaughtError("clusters/clusterDarkness", "yaw=entity.getRotation().y*Math.PI/180 at source line 77", error);
    }
    const sin = Math.sin(yaw), cos = Math.cos(yaw), base = entity.location;
    return {
        x: base.x + offset.x * cos - offset.z * sin,
        y: base.y + offset.y,
        z: base.z + offset.x * sin + offset.z * cos
    };
};
const buildPoint = (entity, config, override) => ({
    location: override ?? rotateOffset(entity, config.offset),
    scaleXZ: config.scaleXZ,
    scaleY: config.scaleY,
    compensation: config.compensation
});
const collectSources = (config) => {
    const vortex = [], beam = [], byId = new Map(), seen = new Set();
    const add = (target, source) => {
        const key = `${source.kind}:${source.entity.id}`;
        if (seen.has(key) || !validEntity(source.entity))
            return;
        seen.add(key);
        target.push(source);
        if (!byId.has(source.entity.id))
            byId.set(source.entity.id, source);
    };
    for (const entity of cache.vortexSources ?? []) {
        if (!validEntity(entity))
            continue;
        if (entity.typeId === "decayed:commanded_wither")
            add(vortex, { entity, kind: "commanded", points: [buildPoint(entity, config.commanded)] });
        else
            add(vortex, { entity, kind: "body", points: [buildPoint(entity, config.body[0]), buildPoint(entity, config.body[1])] });
    }
    for (const entity of cache.stormHeads ?? [])
        if (validEntity(entity))
            add(vortex, { entity, kind: "head", points: [buildPoint(entity, config.head)] });
    for (const entity of cache.dragons ?? [])
        if (validEntity(entity) && isSkin10Dragon(entity))
            add(vortex, { entity, kind: "head", points: [buildPoint(entity, config.head)] });
    for (const entity of cache.beamSources ?? []) {
        if (!validEntity(entity))
            continue;
        let location;
        try {
            location = getBeamLoc(entity);
        }
        catch (error) {
            reportCaughtError("clusters/clusterDarkness", "location=getBeamLoc(entity) at source line 114", error);
            location = entity.location;
        }
        const source = { entity, kind: "beam", points: [buildPoint(entity, config.beam, location)] };
        add(beam, source);
    }
    return { vortex, beam, byId };
};
const normalizedDistance = (position, point, distance) => {
    const baseRadius = Math.max(0.001, distance + point.compensation);
    const rx = Math.max(0.001, baseRadius * point.scaleXZ), ry = Math.max(0.001, baseRadius * point.scaleY);
    const dx = (position.x - point.location.x) / rx, dy = (position.y - point.location.y) / ry, dz = (position.z - point.location.z) / rx;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
};
const darknessAt = (position, source, config) => {
    let normalized = Infinity;
    for (const point of source.points)
        normalized = Math.min(normalized, normalizedDistance(position, point, config.distance));
    return Math.min(config.maxFrame, Math.max(0, (1 - Math.min(1, normalized)) * config.maxFrame));
};
const sourceScore = (position, source, config) => {
    let score = Infinity;
    for (const point of source.points)
        score = Math.min(score, normalizedDistance(position, point, config.distance));
    return score;
};
const nearest = (entity, sources, config) => {
    const position = entity.location, dimensionId = entity.dimension.id;
    let best, bestScore = Infinity;
    for (const source of sources) {
        if (source.entity.dimension.id !== dimensionId)
            continue;
        const score = sourceScore(position, source, config);
        if (score < bestScore) {
            bestScore = score;
            best = source;
        }
    }
    return best;
};
const groupDarknessFor = (leader, source, config) => {
    if (!source)
        return 0;
    const base = leader.location;
    let value = 0;
    for (const member of getClusterMembers(leader)) {
        const position = { x: base.x + member.offset.x, y: base.y + member.offset.y, z: base.z + member.offset.z };
        value = Math.max(value, darknessAt(position, source, config));
    }
    return value;
};
const tickDarkness = () => {
    const config = getClusterDarknessConfig(), tick = system.currentTick;
    if (tick < nextUpdate)
        return;
    nextUpdate = tick + config.updateInterval;
    const { vortex, beam, byId } = collectSources(config), seen = new Set();
    for (const candidate of cache.clusterEntities ?? []) {
        if (!validEntity(candidate) || !isClusterPullable(candidate))
            continue;
        const leader = resolveClusterLeader(candidate);
        if (!leader || seen.has(leader.id) || !isClusterPullable(leader))
            continue;
        seen.add(leader.id);
        const owner = getClusterPullOwner(leader), pool = owner.mode === "beam" ? beam : vortex;
        const linked = owner.sourceId ? byId.get(owner.sourceId) : undefined;
        const source = linked?.entity.dimension.id === leader.dimension.id ? linked : nearest(leader, pool, config);
        const value = groupDarknessFor(leader, source, config);
        for (const { entity } of getClusterMembers(leader)) {
            if (!validEntity(entity) || !isClusterPullable(entity))
                continue;
            const previous = values.get(entity.id);
            if (previous !== undefined && Math.abs(previous - value) < config.epsilon)
                continue;
            try {
                entity.setProperty(PROPERTY, value);
                values.set(entity.id, value);
            }
            catch (error) {
                reportCaughtError("clusters/clusterDarkness", "entity.setProperty(PROPERTY,value);values.set(entity.id,value) at source line 186", error);
            }
        }
    }
    if (tick - cleanupTick >= 400) {
        cleanupTick = tick;
        if (values.size > 4096)
            values.clear();
    }
};
export const startClusterDarknessSystem = () => {
    if (started)
        return;
    started = true;
    scheduleInterval("clusters/clusterDarkness", "visual", tickDarkness, 1);
};

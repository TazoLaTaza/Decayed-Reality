import { reportCaughtError } from "../core/diagnostics.js";
import { system } from "@minecraft/server";
export const STORM_DEBUG_PARTICLE_TAG = "storm_debug_particles";
const PARTICLE = { path: "decayed_debug:path", node: "decayed_debug:node", target: "decayed_debug:target" };
const CFG = { interval: 6, nodeRadius: 260, pathRadius: 340, maxNodes: 12, minPathSamples: 5, maxPathSamples: 34, pathSpacing: 14, markerLift: 1.6, pathLift: 2.2 };
const distSq = (a, b) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return x * x + y * y + z * z; };
const visible = (point, viewers, radius) => { const r2 = radius * radius; for (const p of viewers)
    if (p?.isValid && distSq(point, p.location) <= r2)
        return true; return false; };
const spawn = (dimension, id, point) => { try {
    dimension.spawnParticle(id, point);
}
catch (error) {
    reportCaughtError("systems/stormHuntDebug", "dimension.spawnParticle(id,point) at source line 24", error);
} };
const marker = (dimension, id, point, viewers, radius, lift) => {
    const p = { x: point.x, y: point.y + lift, z: point.z };
    if (!visible(p, viewers, radius))
        return;
    spawn(dimension, id, p);
    spawn(dimension, id, { x: p.x, y: p.y + 1.25, z: p.z });
};
const routeBend = (kind, curve, side, length) => {
    const base = kind === "sweep" ? 0.18 : kind === "retreat" ? 0.12 : kind === "advance" ? 0.07 : 0.035;
    return Math.min(64, length * base * Math.max(0.2, curve)) * side;
};
const drawPath = (dimension, start, end, viewers, kind, side = 1, curve = 0.5) => {
    const dx = end.x - start.x, dz = end.z - start.z, length = Math.hypot(dx, dz);
    if (length < 2)
        return;
    const inv = 1 / (length || 1), sx = -dz * inv, sz = dx * inv, bend = routeBend(kind, curve, side, length);
    const mx = (start.x + end.x) * 0.5 + sx * bend, mz = (start.z + end.z) * 0.5 + sz * bend, y = start.y + CFG.pathLift;
    const samples = Math.max(CFG.minPathSamples, Math.min(CFG.maxPathSamples, Math.ceil(length / CFG.pathSpacing)));
    for (let i = 1; i <= samples; i++) {
        const t = i / samples, u = 1 - t;
        const p = { x: u * u * start.x + 2 * u * t * mx + t * t * end.x, y, z: u * u * start.z + 2 * u * t * mz + t * t * end.z };
        if (visible(p, viewers, CFG.pathRadius))
            spawn(dimension, PARTICLE.path, p);
    }
};
export const renderStormDebugParticles = (frame) => {
    if (system.currentTick % CFG.interval !== 0 || !frame.storm?.isValid || !frame.viewers.length)
        return;
    const dimension = frame.storm.dimension, viewers = frame.viewers.filter(p => p?.isValid && p.dimension.id === dimension.id && p.hasTag(STORM_DEBUG_PARTICLE_TAG));
    if (!viewers.length)
        return;
    const nodes = frame.nodes.slice(0, CFG.maxNodes);
    for (const node of nodes)
        marker(dimension, PARTICLE.node, node, viewers, CFG.nodeRadius, CFG.markerLift);
    if (frame.target)
        marker(dimension, PARTICLE.target, frame.target, viewers, CFG.pathRadius, CFG.markerLift + 0.8);
    const start = frame.storm.location;
    if (frame.routePoint) {
        const waypoint = { x: frame.routePoint.x, y: start.y, z: frame.routePoint.z };
        drawPath(dimension, start, waypoint, viewers, frame.routeKind, frame.routeSide, frame.routeCurve);
    }
    else if (frame.target) {
        const target = { x: frame.target.x, y: start.y, z: frame.target.z };
        drawPath(dimension, start, target, viewers, "rejoin", 1, 0.25);
    }
};
export const setStormDebugParticles = (player, enabled = true) => {
    try {
        enabled ? player.addTag(STORM_DEBUG_PARTICLE_TAG) : player.removeTag(STORM_DEBUG_PARTICLE_TAG);
    }
    catch (error) {
        reportCaughtError("systems/stormHuntDebug", "enabled?player.addTag(STORM_DEBUG_PARTICLE_TAG):player.removeTag(STORM_DEBUG_PARTICLE_TAG) at source line 70", error);
    }
    try {
        return player.hasTag(STORM_DEBUG_PARTICLE_TAG);
    }
    catch (error) {
        reportCaughtError("systems/stormHuntDebug", "return player.hasTag(STORM_DEBUG_PARTICLE_TAG) at source line 71", error);
        return false;
    }
};

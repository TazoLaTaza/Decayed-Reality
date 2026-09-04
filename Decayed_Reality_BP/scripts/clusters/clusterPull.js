import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import { cache } from "./cache.js";
import { CLUSTER_DYNAMIC, CLUSTER_ENTITY_TYPE, LIFECYCLE_CONFIG, getClusterPullConfig, } from "./clusterConfig.js";
import { clamp, getComponentValue, hashAngle, isActiveCommandedStorm, isActiveMainStorm, isSolidBlock, lerp, normalize, normalizeCommandedStage, validEntity, } from "./clusterUtils.js";
import { consumeClusterGroup, getClusterMembers, isClusterPullable, markClusterPulled, resolveClusterLeader, setClusterPullOwner, } from "./clusterData.js";
const avoidance = new Map();
const motion = new Map();
let started = false, lastCleanup = 0;
const hasTag = (entity, tag) => {
    try {
        return entity.hasTag(tag);
    }
    catch (error) {
        reportCaughtError("clusters/clusterPull", "return entity.hasTag(tag); at source line 72", error);
        return false;
    }
};
const velocityOf = (entity) => {
    try {
        return entity.getVelocity();
    }
    catch (error) {
        reportCaughtError("clusters/clusterPull", "return entity.getVelocity(); at source line 79", error);
        return { x: 0, y: 0, z: 0 };
    }
};
const stormProgress = (entity) => {
    if (isActiveMainStorm(entity)) {
        const skin = getComponentValue(entity, "minecraft:skin_id"), variant = getComponentValue(entity, "minecraft:variant");
        return skin === 3
            ? 0.78 + clamp((variant - 16) / 6, 0, 1) * 0.22
            : clamp((variant - 1) / 11, 0, 1) * 0.78;
    }
    const stage = normalizeCommandedStage(getComponentValue(entity, "minecraft:mark_variant"));
    return clamp((stage - 11) / 29, 0, 1);
};
const bodySources = () => {
    const out = [];
    for (const entity of cache.vortexSources ?? []) {
        if (!validEntity(entity))
            continue;
        const location = entity.location, progress = stormProgress(entity), intensity = 0.65 + progress * 0.75;
        if (isActiveMainStorm(entity))
            out.push({
                entity,
                id: entity.id,
                dimensionId: entity.dimension.id,
                location,
                vortexY: location.y + 1,
                radiusMultiplier: 1.55 + progress * 0.65,
                pullMultiplier: 0.9 + progress * 0.25,
                progress,
                intensity,
            });
        else if (isActiveCommandedStorm(entity))
            out.push({
                entity,
                id: entity.id,
                dimensionId: entity.dimension.id,
                location,
                vortexY: location.y - 0.5,
                radiusMultiplier: 1 + progress * 0.35,
                pullMultiplier: 0.95 + progress * 0.35,
                progress,
                intensity,
            });
    }
    return out;
};
const nearestStorm = (entity, sources) => {
    const position = entity.location, dimensionId = entity.dimension.id;
    let best, bestDistance = Infinity;
    for (const source of sources) {
        if (source.dimensionId !== dimensionId)
            continue;
        const dx = source.location.x - position.x, dy = source.vortexY - position.y, dz = source.location.z - position.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestDistance) {
            bestDistance = d2;
            best = source;
        }
    }
    return best;
};
const sourceFor = (entity, sources, byId) => {
    let sourceId;
    try {
        sourceId = entity.getDynamicProperty(CLUSTER_DYNAMIC.sourceId);
    }
    catch (error) {
        reportCaughtError("clusters/clusterPull", "sourceId = entity.getDynamicProperty(CLUSTER_DYNAMIC.sourceId); at source line 167", error);
    }
    const linked = typeof sourceId === "string" ? byId.get(sourceId) : undefined;
    return linked?.dimensionId === entity.dimension.id
        ? linked
        : nearestStorm(entity, sources);
};
const ensureVortexOwner = (entity, source) => {
    if (entity.typeId !== CLUSTER_ENTITY_TYPE)
        return;
    let mode, sourceId;
    try {
        mode = entity.getDynamicProperty(CLUSTER_DYNAMIC.pullMode);
        sourceId = entity.getDynamicProperty(CLUSTER_DYNAMIC.sourceId);
    }
    catch (error) {
        reportCaughtError("clusters/clusterPull", "mode = entity.getDynamicProperty(CLUSTER_DYNAMIC.pullMode); sourceId = entity.getDynamicProperty(CLUSTER_DYNAMIC.sourceId); at source line 181", error);
    }
    if (mode !== "vortex" || sourceId !== source.id)
        setClusterPullOwner(entity, "vortex", source.id);
};
const cellKey = (entity, location, size) => `${entity.dimension.id}|${Math.floor(location.x / size)}|${Math.floor(location.y / size)}|${Math.floor(location.z / size)}`;
const buildSpatialGrid = (leaders, size) => {
    const grid = new Map();
    for (const leader of leaders) {
        const key = cellKey(leader, leader.location, size), bucket = grid.get(key);
        if (bucket)
            bucket.push(leader);
        else
            grid.set(key, [leader]);
    }
    return grid;
};
const separationFor = (entity, grid, radius, strength) => {
    if (strength <= 0)
        return { x: 0, y: 0, z: 0 };
    const position = entity.location, size = radius, cx = Math.floor(position.x / size), cy = Math.floor(position.y / size), cz = Math.floor(position.z / size);
    let x = 0, y = 0, z = 0;
    for (let ox = -1; ox <= 1; ox++)
        for (let oy = -1; oy <= 1; oy++)
            for (let oz = -1; oz <= 1; oz++) {
                const bucket = grid.get(`${entity.dimension.id}|${cx + ox}|${cy + oy}|${cz + oz}`);
                if (!bucket)
                    continue;
                for (const other of bucket) {
                    if (other.id === entity.id || !validEntity(other))
                        continue;
                    let dx = position.x - other.location.x, dy = position.y - other.location.y, dz = position.z - other.location.z, distance = Math.hypot(dx, dy, dz);
                    if (distance >= radius)
                        continue;
                    if (distance < 0.001) {
                        const angle = hashAngle(entity.id + other.id);
                        dx = Math.cos(angle);
                        dy = 0.15;
                        dz = Math.sin(angle);
                        distance = 1;
                    }
                    const force = (1 - distance / radius) * strength;
                    x += (dx / distance) * force;
                    y += (dy / distance) * force * 0.4;
                    z += (dz / distance) * force;
                }
            }
    return { x, y, z };
};
const groupBlocked = (leader, direction, distance) => {
    const base = leader.location, members = getClusterMembers(leader).slice(0, LIFECYCLE_CONFIG.collisionProbeMembers);
    for (const member of members) {
        const origin = {
            x: base.x + member.offset.x,
            y: base.y + member.offset.y + 0.35,
            z: base.z + member.offset.z,
        };
        try {
            const hit = leader.dimension.getBlockFromRay(origin, direction, {
                maxDistance: distance,
                includeLiquidBlocks: false,
                includePassableBlocks: false,
            });
            if (hit?.block && isSolidBlock(hit.block))
                return true;
        }
        catch (error) {
            reportCaughtError("clusters/clusterPull", "const hit = leader.dimension.getBlockFromRay(origin, direction, { maxDistance: distance, includeLiquidBlocks: false, includePassableBlocks:  at source line 271", error);
        }
    }
    return false;
};
const avoidTerrain = (entity, impulse, config) => {
    const tick = system.currentTick;
    let state = avoidance.get(entity.id);
    if (!state) {
        state = {
            nextProbe: tick + (entity.id.length % 7),
            holdUntil: 0,
            side: hashAngle(entity.id) > Math.PI ? 1 : -1,
            x: 0,
            y: 0,
            z: 0,
            targetX: 0,
            targetY: 0,
            targetZ: 0,
            lastSeen: tick,
        };
        avoidance.set(entity.id, state);
    }
    state.lastSeen = tick;
    const horizontal = Math.hypot(impulse.x, impulse.z);
    if (tick >= state.nextProbe) {
        state.nextProbe = tick + 9;
        let blocked = false, dir = { x: 0, y: 0, z: 0 };
        if (horizontal > 0.01) {
            dir = { x: impulse.x / horizontal, y: 0, z: impulse.z / horizontal };
            blocked = groupBlocked(entity, dir, config.avoidLookahead);
        }
        if (blocked) {
            state.targetX =
                -dir.z * config.avoidSteer * state.side - impulse.x * 0.38;
            state.targetY = config.avoidLift;
            state.targetZ = dir.x * config.avoidSteer * state.side - impulse.z * 0.38;
            state.holdUntil = tick + 9;
        }
        else if (tick >= state.holdUntil) {
            state.targetX = 0;
            state.targetY = 0;
            state.targetZ = 0;
        }
    }
    const smoothing = tick < state.holdUntil ? 0.22 : 0.14;
    state.x = lerp(state.x, state.targetX, smoothing);
    state.y = lerp(state.y, state.targetY, smoothing);
    state.z = lerp(state.z, state.targetZ, smoothing);
    return {
        x: impulse.x + state.x,
        y: impulse.y + state.y,
        z: impulse.z + state.z,
    };
};
const slowFactor = (entity) => hasTag(entity, "no_suck_slow") ? 0.28 : 1;
const verticalControl = (currentY, targetY, currentVelocity, config, deadband = 0) => {
    const error = targetY - currentY, desired = Math.abs(error) <= deadband
        ? 0
        : clamp(error * config.verticalGain, config.verticalMaxDown, config.verticalMaxUp);
    return clamp(desired - currentVelocity, -config.verticalMaxAcceleration, config.verticalMaxAcceleration);
};
const motionState = (entity, source) => {
    const sourceKey = `vortex:${source.id}`;
    let state = motion.get(entity.id);
    if (!state || state.sourceKey !== sourceKey) {
        state = {
            strength: 0,
            sourceKey,
            nearTicks: 0,
            mustPull: false,
            lastSeen: system.currentTick,
        };
        motion.set(entity.id, state);
    }
    state.lastSeen = system.currentTick;
    return state;
};
const rampStrength = (state, target, acceleration, deceleration = acceleration * 0.15) => {
    const delta = target - state.strength;
    state.strength = Math.max(0, state.strength + clamp(delta, -deceleration, acceleration));
    return state.strength;
};
const oscillationFor = (entity, source, distance, fastBoundary, config) => {
    const phase = system.currentTick * config.oscillationSpeed +
        hashAngle(entity.id + source.id), sign = hashAngle(entity.id) < Math.PI ? 1 : -1;
    const coreFade = clamp((distance - config.eventHorizon) /
        Math.max(1, fastBoundary - config.eventHorizon), 0, 1);
    const rangeScale = clamp(distance / Math.max(1, config.maxDistance * 0.45), 0.35, 1);
    const strength = config.oscillationStrength * source.intensity * coreFade * rangeScale;
    return {
        x: Math.sin(phase) * strength * sign,
        y: Math.sin(phase * 0.65 + 1.2) * strength * config.verticalOscillationScale,
        z: Math.cos(phase) * strength * sign,
    };
};
const applyImpulse = (entity, impulse, config) => {
    const factor = slowFactor(entity);
    impulse = {
        x: impulse.x * factor,
        y: impulse.y * factor,
        z: impulse.z * factor,
    };
    impulse = avoidTerrain(entity, impulse, config);
    const horizontal = Math.hypot(impulse.x, impulse.z);
    if (horizontal > config.vortexImpulseLimit) {
        const scale = config.vortexImpulseLimit / horizontal;
        impulse.x *= scale;
        impulse.z *= scale;
    }
    impulse.y = clamp(impulse.y, -config.verticalMaxAcceleration, config.verticalMaxAcceleration);
    try {
        entity.applyImpulse(impulse);
    }
    catch (error) {
        reportCaughtError("clusters/clusterPull", "entity.applyImpulse(impulse); at source line 448", error);
    }
    if (entity.typeId === CLUSTER_ENTITY_TYPE)
        markClusterPulled(entity);
};
const applyVortexPull = (entity, source, separation, config, state, sizeFactor) => {
    const position = entity.location, velocity = velocityOf(entity), center = { x: source.location.x, y: source.vortexY, z: source.location.z };
    const centerDelta = {
        x: center.x - position.x,
        y: center.y - position.y,
        z: center.z - position.z,
    }, distance = Math.hypot(centerDelta.x, centerDelta.y, centerDelta.z);
    if (!distance)
        return;
    const fastBoundary = config.fastPullRadius * source.radiusMultiplier, farBoundary = config.farRadius * source.radiusMultiplier, innerBoundary = config.innerRadius * source.radiusMultiplier;
    const collapseBoundary = config.collapseRadius * source.radiusMultiplier, collapseStart = (config.farRadius + config.collapseRange) * source.radiusMultiplier;
    const wave = oscillationFor(entity, source, distance, fastBoundary, config);
    state.nearTicks = distance < fastBoundary ? state.nearTicks + 1 : 0;
    if (position.y > source.vortexY + config.directPullHeight &&
        distance > fastBoundary) {
        const direction = normalize(centerDelta), targetSpeed = Math.min(config.maxPull, config.directPullSpeed * source.intensity * source.pullMultiplier) * sizeFactor;
        const speed = rampStrength(state, targetSpeed, config.pullAcceleration);
        applyImpulse(entity, {
            x: direction.x * speed - velocity.x * config.directPullDamping + separation.x * 0.35 + wave.x,
            y: verticalControl(position.y, source.vortexY, velocity.y, config) + separation.y * 0.2 + wave.y,
            z: direction.z * speed - velocity.z * config.directPullDamping + separation.z * 0.35 + wave.z
        }, config);
        return;
    }
    if (distance <= fastBoundary || state.nearTicks >= 18) {
        const direction = normalize(centerDelta), core = 1 - clamp(distance / Math.max(1, fastBoundary), 0, 1);
        const damping = config.velocityDamping * (1 + core * 1.75);
        const targetSpeed = config.fastPullSpeed *
            source.intensity *
            source.pullMultiplier *
            (1 + core * config.coreSpeedBoost) *
            sizeFactor;
        const speed = rampStrength(state, targetSpeed, config.fastPullAcceleration, 0);
        applyImpulse(entity, {
            x: direction.x * speed -
                velocity.x * damping +
                separation.x * 0.22 +
                wave.x * 0.2,
            y: verticalControl(position.y, source.vortexY, velocity.y, config) +
                separation.y * 0.12 +
                wave.y * 0.2,
            z: direction.z * speed -
                velocity.z * damping +
                separation.z * 0.22 +
                wave.z * 0.2,
        }, config);
        return;
    }
    const laneFade = clamp((distance - fastBoundary) / Math.max(1, farBoundary - fastBoundary), 0, 1), laneAngle = hashAngle(entity.id + source.id), lane = config.laneRadius * laneFade;
    const laneTarget = {
        x: center.x + Math.cos(laneAngle) * lane,
        y: center.y,
        z: center.z + Math.sin(laneAngle) * lane,
    };
    const rx = laneTarget.x - position.x, rz = laneTarget.z - position.z, horizontalDistance = Math.hypot(rx, rz);
    const radial = horizontalDistance > 0.05
        ? { x: rx / horizontalDistance, y: 0, z: rz / horizontalDistance }
        : { x: Math.cos(laneAngle), y: 0, z: Math.sin(laneAngle) };
    const tangent = { x: -radial.z, y: 0, z: radial.x };
    let orbitWeight, radialWeight, speedScale;
    if (distance > farBoundary) {
        orbitWeight = 1;
        radialWeight = 0.35;
        speedScale = 0.7;
    }
    else if (distance > innerBoundary) {
        orbitWeight = 0.7;
        radialWeight = 0.8;
        speedScale = 1;
    }
    else {
        orbitWeight = 0.1;
        radialWeight = 1.1;
        speedScale = 1.3;
    }
    if (distance < collapseStart) {
        const denominator = Math.max(0.001, collapseStart - collapseBoundary), t = clamp((collapseStart - distance) / denominator, 0, 1), collapse = t * t * (3 - 2 * t), boost = collapse * 0.9;
        radialWeight *= 1 + 1.8 * boost;
        orbitWeight = Math.max(0, orbitWeight * (1 - 0.85 * boost));
    }
    const direction = normalize({
        x: radial.x * radialWeight + tangent.x * orbitWeight,
        y: 0,
        z: radial.z * radialWeight + tangent.z * orbitWeight,
    });
    const targetSpeed = Math.min(config.maxPull, config.basePull * speedScale * source.intensity * source.pullMultiplier) * sizeFactor;
    const speed = rampStrength(state, targetSpeed, config.pullAcceleration), pullBoost = state.mustPull ? 1.15 : 1, orbitY = source.vortexY - config.orbitYOffset;
    const impulse = {
        x: direction.x * speed * pullBoost -
            velocity.x * config.velocityDamping +
            separation.x +
            wave.x,
        y: verticalControl(position.y, orbitY, velocity.y, config, config.verticalDeadband) +
            separation.y +
            wave.y,
        z: direction.z * speed * pullBoost -
            velocity.z * config.velocityDamping +
            separation.z +
            wave.z,
    };
    applyImpulse(entity, impulse, config);
    const desired = Math.abs(direction.x * speed) + Math.abs(direction.z * speed), current = Math.abs(velocity.x) + Math.abs(velocity.z);
    state.mustPull = desired > 0.035 && current < 0.025;
};
const applyPull = (entity, source, separation, groupSize = 1) => {
    const config = getClusterPullConfig(), position = entity.location;
    const dx = source.location.x - position.x, dy = source.vortexY - position.y, dz = source.location.z - position.z, distance = Math.hypot(dx, dy, dz);
    const activeRadius = config.minimumPullRadius +
        (config.maxDistance - config.minimumPullRadius) *
            Math.pow(source.progress, 0.72);
    if (!distance || distance > activeRadius)
        return undefined;
    if (entity.typeId !== CLUSTER_ENTITY_TYPE &&
        distance <= config.eventHorizon) {
        try {
            entity.remove();
        }
        catch (error) {
            reportCaughtError("clusters/clusterPull", "entity.remove(); at source line 649", error);
        }
        return undefined;
    }
    if (entity.typeId === CLUSTER_ENTITY_TYPE &&
        distance <= config.eventHorizon) {
        consumeClusterGroup(entity);
        return undefined;
    }
    ensureVortexOwner(entity, source);
    const sizeFactor = 1 / Math.sqrt(1 + Math.max(0, groupSize - 1) * config.groupMassInfluence);
    applyVortexPull(entity, source, separation, config, motionState(entity, source), sizeFactor);
    return distance;
};
const updateVisuals = (leader, source, distance, config, trailBudget) => {
    const tick = system.currentTick, hash = Math.floor(hashAngle(leader.id) * 1000), phase = hashAngle(leader.id + source.id) + tick * config.oscillationSpeed * 0.75;
    if (trailBudget.value > 0 &&
        distance <= config.trailDistance &&
        (tick + hash) % config.trailInterval === 0) {
        const p = leader.location, r = config.trailRadius * (0.8 + source.progress * 0.35);
    }
    if ((tick + hash) % config.rotationInterval !== 0)
        return;
    const members = getClusterMembers(leader).slice(0, config.rotationMemberLimit);
    for (let index = 0; index < members.length; index++)
        try {
            const memberPhase = phase + index * 0.73;
            members[index].entity.setRotation({
                x: Math.sin(memberPhase * 0.7) * config.rotationTilt,
                y: (tick * config.rotationSpeed * source.intensity +
                    memberPhase * 57.2958) %
                    360,
            });
        }
        catch (error) {
            reportCaughtError("clusters/clusterPull", "const memberPhase = phase + index * 0.73; members[index].entity.setRotation({ x: Math.sin(memberPhase * 0.7) * config.rotationTilt, y: (tick at source line 708", error);
        }
};
const collectLeaders = () => {
    const leaders = [], seen = new Set();
    for (const candidate of cache.clusterEntities ?? []) {
        if (!validEntity(candidate) || !isClusterPullable(candidate))
            continue;
        const leader = resolveClusterLeader(candidate);
        if (!leader || seen.has(leader.id) || !isClusterPullable(leader))
            continue;
        seen.add(leader.id);
        leaders.push(leader);
    }
    return leaders;
};
const tickVortex = () => {
    const config = getClusterPullConfig();
    if (system.currentTick % config.moveInterval !== 0)
        return;
    const sources = bodySources();
    if (!sources.length)
        return;
    const byId = new Map(sources.map((source) => [source.id, source])), leaders = collectLeaders(), grid = buildSpatialGrid(leaders, config.separationRadius), trailBudget = { value: config.trailBudget };
    for (const leader of leaders) {
        const source = sourceFor(leader, sources, byId);
        if (!source)
            continue;
        const members = getClusterMembers(leader), separation = separationFor(leader, grid, config.separationRadius, config.separationStrength);
        const distance = applyPull(leader, source, separation, members.length);
        if (distance !== undefined && validEntity(leader))
            updateVisuals(leader, source, distance, config, trailBudget);
    }
    const processed = new Set(leaders.map((entity) => entity.id));
    for (const candidate of cache.clusterLikeEntities ?? []) {
        if (!validEntity(candidate) ||
            candidate.typeId === CLUSTER_ENTITY_TYPE ||
            processed.has(candidate.id))
            continue;
        processed.add(candidate.id);
        const source = nearestStorm(candidate, sources);
        if (source)
            applyPull(candidate, source, { x: 0, y: 0, z: 0 });
    }
    if (system.currentTick - lastCleanup >= 200) {
        lastCleanup = system.currentTick;
        for (const [id, state] of avoidance)
            if (system.currentTick - state.lastSeen > 400)
                avoidance.delete(id);
        for (const [id, state] of motion)
            if (system.currentTick - state.lastSeen > 400)
                motion.delete(id);
    }
};
export const startClusterPullSystem = () => {
    if (started)
        return;
    started = true;
    scheduleInterval("clusters/clusterPull", "visual", tickVortex, 1);
};

import { reportCaughtError } from "../core/diagnostics.js";
import { system } from "@minecraft/server";
import { LIFECYCLE_CONFIG, SPAWN_CONFIG } from "../clusters/clusterConfig.js";
import { registerGluedChild, setClusterPullOwner } from "../clusters/clusterData.js";
import { createClusterFromBlock } from "../clusters/displayEntity.js";
import { createTerrainClusterShape } from "../clusters/clusterShape.js";
import { GROUND_BEAM_CFG } from "./config.js";
import { captureBeamLock } from "./beamController.js";
import { collectBeamSources } from "./source.js";
const GLUED_CHANCE = 0.42;
const nextSpawn = new Map();
const ignored = new Set(["minecraft:air", "minecraft:cave_air", "minecraft:void_air", "minecraft:water", "minecraft:flowing_water", "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire", "minecraft:bedrock", "minecraft:barrier", "minecraft:structure_void", "minecraft:short_grass", "minecraft:tall_grass", "minecraft:fern", "minecraft:large_fern", "minecraft:vines", "minecraft:weeping_vines", "minecraft:twisting_vines", "minecraft:cave_vines", "minecraft:dandelion", "minecraft:poppy", "minecraft:blue_orchid", "minecraft:allium", "minecraft:azure_bluet", "minecraft:red_tulip", "minecraft:orange_tulip", "minecraft:white_tulip", "minecraft:pink_tulip", "minecraft:oxeye_daisy", "minecraft:cornflower", "minecraft:lily_of_the_valley", "minecraft:wither_rose", "minecraft:sugar_cane", "minecraft:bamboo", "minecraft:kelp", "minecraft:seagrass"]);
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("storm_head/beamClusters", "return !!entity?.isValid at source line 15", error);
    return false;
} };
const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const solid = (block) => !!block && !block.isAir && !block.isLiquid && !ignored.has(block.typeId);
const clusterBudget = () => Math.max(1, Math.round(GROUND_BEAM_CFG.baseClusters * GROUND_BEAM_CFG.outputMultiplier));
const offsets = () => {
    const out = [];
    for (let x = -GROUND_BEAM_CFG.radius; x <= GROUND_BEAM_CFG.radius; x++)
        for (let z = -GROUND_BEAM_CFG.radius; z <= GROUND_BEAM_CFG.radius; z++)
            if (x * x + z * z <= GROUND_BEAM_CFG.radius ** 2)
                out.push({ x, z });
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out.slice(0, clusterBudget());
};
const findSurface = (source, x, z, startY) => {
    for (let y = startY + GROUND_BEAM_CFG.surfaceScan; y >= startY - GROUND_BEAM_CFG.surfaceScan; y--)
        try {
            const block = source.entity.dimension.getBlock({ x, y, z });
            if (solid(block))
                return block;
        }
        catch (error) {
            reportCaughtError("storm_head/beamClusters", "const block=source.entity.dimension.getBlock({x,y,z});if(solid(block))return block at source line 28", error);
        }
    return undefined;
};
const captureWhenActive = (cluster, source, attempt = 0) => {
    if (!valid(cluster) || !valid(source))
        return;
    if (captureBeamLock(cluster, source))
        return;
    if (attempt < 3)
        system.runTimeout(() => captureWhenActive(cluster, source, attempt + 1), 4);
};
const decorate = (cluster, source) => {
    for (const tag of ["beam_ground_cluster", "beam", "sm", "non_absorb"])
        try {
            if (!cluster.hasTag(tag))
                cluster.addTag(tag);
        }
        catch (error) {
            reportCaughtError("storm_head/beamClusters", "if(!cluster.hasTag(tag))cluster.addTag(tag) at source line 39", error);
        }
    try {
        cluster.setDynamicProperty("headId", source.id);
        cluster.setDynamicProperty("headAbsorbId", source.id);
    }
    catch (error) {
        reportCaughtError("storm_head/beamClusters", "cluster.setDynamicProperty(\"headId\",source.id);cluster.setDynamicProperty(\"headAbsorbId\",source.id) at source line 40", error);
    }
};
const spawnCluster = (source, block) => {
    const grouped = Math.random() < GLUED_CHANCE;
    const requested = grouped ? randomInt(SPAWN_CONFIG.beam.minMembers, SPAWN_CONFIG.beam.maxMembers) : 1;
    const seed = ((block.x * 73856093) ^ (block.y * 19349663) ^ (block.z * 83492791) ^ system.currentTick ^ source.entity.id.length * 2654435761) | 0;
    const shape = grouped ? createTerrainClusterShape(block.dimension, block.location, requested, SPAWN_CONFIG.beam.radius, seed) : [{ x: 0, y: 0, z: 0, d2: 0 }];
    if (!shape.length)
        return undefined;
    let leader, root;
    for (const offset of shape) {
        let terrain;
        try {
            terrain = block.dimension.getBlock({ x: block.x + offset.x, y: block.y + offset.y, z: block.z + offset.z });
        }
        catch (error) {
            reportCaughtError("storm_head/beamClusters", "terrain=block.dimension.getBlock({x:block.x+offset.x,y:block.y+offset.y,z:block.z+offset.z}) at source line 52", error);
        }
        if (!solid(terrain))
            continue;
        const cluster = createClusterFromBlock(terrain);
        if (!cluster)
            continue;
        if (!leader) {
            leader = cluster;
            root = offset;
            setClusterPullOwner(cluster, "beam", source.entity.id);
        }
        else if (root)
            registerGluedChild(leader, cluster, { x: offset.x - root.x, y: offset.y - root.y, z: offset.z - root.z });
        decorate(cluster, source.entity);
    }
    if (!leader)
        return undefined;
    setClusterPullOwner(leader, "beam", source.entity.id);
    system.runTimeout(() => captureWhenActive(leader, source.entity), LIFECYCLE_CONFIG.activationTicks + LIFECYCLE_CONFIG.tickInterval + 1);
    return leader;
};
export const summonGroundClusters = (sourceEntity) => {
    const source = collectBeamSources().find(data => data.entity.id === sourceEntity.id);
    if (!source)
        return 0;
    let hit;
    try {
        hit = source.entity.dimension.getBlockFromRay(source.origin, source.direction, { maxDistance: Math.min(source.maxDistance, GROUND_BEAM_CFG.maxDistance), includeLiquidBlocks: false, includePassableBlocks: false });
    }
    catch (error) {
        reportCaughtError("storm_head/beamClusters", "hit=source.entity.dimension.getBlockFromRay(source.origin,source.direction,{maxDistance:Math.min(source.maxDistance,GROUND_BEAM_CFG.maxDista at source line 68", error);
        return 0;
    }
    if (!hit?.block)
        return 0;
    const base = hit.block.location;
    let count = 0;
    for (const offset of offsets()) {
        const block = findSurface(source, base.x + offset.x, base.z + offset.z, base.y);
        if (block && spawnCluster(source, block))
            count++;
    }
    return count;
};
export const tickBeamClusters = () => {
    if (!GROUND_BEAM_CFG.enabled || system.currentTick % GROUND_BEAM_CFG.interval !== 0)
        return;
    const sources = collectBeamSources(), alive = new Set(sources.map(source => source.entity.id));
    for (const source of sources) {
        const next = nextSpawn.get(source.entity.id) ?? 0;
        if (system.currentTick < next)
            continue;
        const spawned = summonGroundClusters(source.entity);
        if (spawned)
            nextSpawn.set(source.entity.id, system.currentTick + randomInt(GROUND_BEAM_CFG.cooldownMin, GROUND_BEAM_CFG.cooldownMax));
    }
    for (const id of [...nextSpawn.keys()])
        if (!alive.has(id))
            nextSpawn.delete(id);
};

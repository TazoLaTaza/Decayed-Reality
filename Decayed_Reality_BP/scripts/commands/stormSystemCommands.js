import { reportCaughtError } from "../core/diagnostics.js";
import { CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, system } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { SPAWN_CONFIG } from "../clusters/clusterConfig.js";
import { summonStormGluedCluster } from "../clusters/floatingChunks.js";
import { findNearestAxisSurface } from "../clusters/surfaceProximity.js";
import { getComponentValue, isBodyClusterStorm } from "../clusters/clusterUtils.js";
import { normalizeMany, sourcePlayer } from "../systems/commandHelpers.js";
import { getBeamForceMode, setBeamForceMode } from "../storm_head/availability.js";
import { releaseBeamLocksForSource } from "../storm_head/beamController.js";
import { summonGroundClusters } from "../storm_head/beamClusters.js";
import { setStormSystemDebug } from "../storm_head/debug.js";
import { clearHeadOverrides, setHeadMode, setHeadTarget } from "../storm_head/headController.js";
import { formatStormSystemHealth, getStormSystemHealth, getStormSystemRoute } from "../storm_head/health.js";
import { resetStormHeadRuntimeError } from "../storm_head/runtime.js";
import { collectBeamSources, currentHeads } from "../storm_head/source.js";
const ACTION_ENUM = "decayed:stormsystem_action";
const ACTIONS = ["status", "root", "debug", "headmode", "target", "beam", "clusters", "bodyclusters", "reset"];
const success = (message) => ({ status: CustomCommandStatus.Success, message });
const failure = (message) => ({ status: CustomCommandStatus.Failure, message });
const distanceSq = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("commands/stormSystemCommands", "return !!entity?.isValid at source line 24", error);
    return false;
} };
const nearest = (player, entities) => { let best, bestD = Infinity; for (const entity of entities) {
    if (!valid(entity) || entity.dimension.id !== player.dimension.id)
        continue;
    const d = distanceSq(player.location, entity.location);
    if (d < bestD) {
        best = entity;
        bestD = d;
    }
} return best; };
const reply = (origin, message) => { const player = sourcePlayer(origin); try {
    player?.sendMessage(message);
}
catch (error) {
    reportCaughtError("commands/stormSystemCommands", "player?.sendMessage(message) at source line 26", error);
} };
const beamCandidates = () => { const out = [], seen = new Set(); for (const entity of [...currentHeads(), ...(cache.commandedWithers ?? [])])
    if (valid(entity) && !seen.has(entity.id)) {
        seen.add(entity.id);
        out.push(entity);
    } return out; };
const lookedAt = (player) => { try {
    return player.getEntitiesFromViewDirection({ maxDistance: 128 })?.find(hit => valid(hit.entity))?.entity;
}
catch (error) {
    reportCaughtError("commands/stormSystemCommands", "return player.getEntitiesFromViewDirection({maxDistance:128})?.find(hit=>valid(hit.entity))?.entity at source line 28", error);
    return undefined;
} };
const execute = (origin, actionRaw, valueRaw, targetRaw) => {
    const action = String(actionRaw ?? "").trim().toLowerCase(), value = String(valueRaw ?? "").trim().toLowerCase(), player = sourcePlayer(origin);
    if (action === "status")
        return success(formatStormSystemHealth(getStormSystemHealth()));
    if (action === "root") {
        const health = getStormSystemRoute("/");
        return health ? success(formatStormSystemHealth(health)) : failure("§cRoot health route unavailable.");
    }
    if (action === "debug") {
        if (!player)
            return failure("§cDebug requires a player origin.");
        const current = player.hasTag("decayed:storm_system_debug"), next = value === "on" ? true : value === "off" ? false : !current;
        return success(`§aStorm system debug ${setStormSystemDebug(player, next) ? "ON" : "OFF"}.`);
    }
    if (action === "headmode") {
        if (!player)
            return failure("§cHead mode requires a player origin.");
        const head = nearest(player, currentHeads());
        if (!head)
            return failure("§cNo storm head found.");
        const mode = (value || "auto");
        if (!["auto", "idle", "tracking", "attack"].includes(mode))
            return failure("§cMode must be auto, idle, tracking, or attack.");
        setHeadMode(head, mode);
        return success(`§aHead ${head.id.slice(0, 8)} mode = ${mode}.`);
    }
    if (action === "target") {
        if (!player)
            return failure("§cTarget requires a player origin.");
        const head = nearest(player, currentHeads());
        if (!head)
            return failure("§cNo storm head found.");
        const selected = normalizeMany(targetRaw)[0], target = valid(selected) ? selected : lookedAt(player);
        setHeadTarget(head, target);
        return success(target ? `§aHead ${head.id.slice(0, 8)} target = ${target.typeId} ${target.id.slice(0, 8)}.` : `§aCleared target for head ${head.id.slice(0, 8)}.`);
    }
    if (action === "beam") {
        if (!player)
            return failure("§cBeam control requires a player origin.");
        const source = nearest(player, beamCandidates());
        if (!source)
            return failure("§cNo beam source found.");
        const mode = value || "auto";
        if (mode === "release") {
            releaseBeamLocksForSource(source);
            return success(`§aReleased locks for ${source.id.slice(0, 8)}.`);
        }
        if (!["auto", "on", "off"].includes(mode))
            return failure("§cBeam mode must be auto, on, off, or release.");
        setBeamForceMode(source, mode);
        return success(`§aBeam ${source.id.slice(0, 8)} = ${getBeamForceMode(source)}.`);
    }
    if (action === "clusters") {
        if (!player)
            return failure("§cCluster test requires a player origin.");
        const source = nearest(player, collectBeamSources().map(data => data.entity));
        if (!source)
            return failure("§cNo active beam source found.");
        const count = summonGroundClusters(source);
        return success(`§aSpawned ${count} beam cluster(s) from ${source.id.slice(0, 8)}.`);
    }
    if (action === "bodyclusters") {
        if (!player)
            return failure("§cBody cluster test requires a player origin.");
        const source = nearest(player, cache.mainStormDragons ?? []);
        if (!source)
            return failure("§cNo main Wither Storm dragon found in this dimension.");
        const skin = getComponentValue(source, "minecraft:skin_id", -1), variant = getComponentValue(source, "minecraft:variant", -1);
        if (skin === 2)
            return failure(`§eBody clusters disabled: dragon ${source.id.slice(0, 8)} is Play Dead (skin=2, variant=${variant}).`);
        if (!isBodyClusterStorm(source))
            return failure(`§cDragon is not eligible for body clusters (skin=${skin}, variant=${variant}, type=${source.typeId}).`);
        const surface = findNearestAxisSurface(source, SPAWN_CONFIG.surfaceRadius);
        if (!surface)
            return failure(`§cBody gate closed for skin=${skin}, variant=${variant}: no ±X/±Y/±Z surface within ${SPAWN_CONFIG.surfaceRadius} blocks.`);
        const queued = summonStormGluedCluster(source);
        return queued ? success(`§aQueued body cluster. skin=${skin}, variant=${variant}, nearest axis surface=${surface.distance.toFixed(1)} blocks.`) : failure(`§cBody cluster rejected after passing eligibility/surface checks. skin=${skin}, variant=${variant}, surface=${surface.distance.toFixed(1)}.`);
    }
    if (action === "reset") {
        clearHeadOverrides();
        for (const source of beamCandidates())
            releaseBeamLocksForSource(source);
        resetStormHeadRuntimeError();
        return success("§aStorm head/beam developer state reset.");
    }
    return failure("§cUnknown stormsystem action.");
};
system.beforeEvents.startup.subscribe(event => {
    try {
        event.customCommandRegistry.registerEnum(ACTION_ENUM, ACTIONS);
    }
    catch (error) {
        reportCaughtError("commands/stormSystemCommands", "event.customCommandRegistry.registerEnum(ACTION_ENUM,ACTIONS) at source line 70", error);
    }
    try {
        event.customCommandRegistry.registerCommand({
            name: "decayed:stormsystem",
            description: "Unified Wither Storm head/tractor beam developer controls",
            permissionLevel: CommandPermissionLevel.Admin,
            cheatsRequired: true,
            mandatoryParameters: [{ name: ACTION_ENUM, type: CustomCommandParamType.Enum }],
            optionalParameters: [{ name: "value", type: CustomCommandParamType.String }, { name: "target", type: CustomCommandParamType.EntitySelector }]
        }, (origin, ...args) => {
            system.run(() => { try {
                const result = execute(origin, args[0], args[1], args[2]);
                if (result.message)
                    reply(origin, result.message);
            }
            catch (error) {
                reportCaughtError("commands/stormSystemCommands", "const result=execute(origin,args[0],args[1],args[2]);if(result.message)reply(origin,result.message) at source line 80", error);
                reply(origin, `§cstormsystem failed: ${String(error?.message ?? error)}`);
            } });
            return success("§7Running stormsystem...");
        });
    }
    catch (error) {
        console.warn(`[StormSystem] command registration failed: ${String(error?.message ?? error)}`);
    }
});

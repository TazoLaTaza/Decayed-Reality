import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { Player, system, world } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getSkyboxEnabled, getStormFogEnabled, getSkyboxRenderDistance } from "../customComponents/guidebook.js";
const UPDATE_INTERVAL = 2;
const FOG_MAX_DISTANCE = 290;
const SKY_AMBIENT_DISTANCE = 300;
const ALPHA_STEP = 0.02;
const DARK_SKY_ALPHA_THRESHOLD = 0.251;
const AMBIENT_LIFETIME = 3;
const FOG_LAYER = "decayed_stormfog";
const LEGACY_AWARENESS_LAYER = "decayed_storm_awareness";
const SKYBOX_ENTITY = "decayed:skybox";
const SKYBOX_OWNER_DP = "playerId";
const PLAYER_DOME_STATE = "decayed:storm_skybox";
const DARK_SKY_ENTITY = "misc:dark_sky";
const DARK_SKY_EVENT = "dark_sky_ambient";
const SKY_AMBIENT_ENTITY = "misc:sky_ambient";
const DEBUG = false;
export const STORM_FOG = {
    commanded: "decayed:phase4_fog",
    phase4Day: "decayed:phase4_fog",
    phase4Night: "decayed:phase4fog_night",
    phase43Day: "decayed:phase4_3fog_day",
    phase5Day: "decayed:phase5fog_day",
    phase52Day: "decayed:phase5_2fog_day",
    phase55Day: "decayed:phase5_5fog_day",
    deadbodyDay: "decayed:deadbodyfog_day",
    deadbodyNight: "decayed:deadbodyfog_night",
    devourDay: "decayed:devourfog_day",
    devourNight: "decayed:devourfog_night"
};
const SKYBOX_VARIANT = { phase4: 0, phase4_3: 1, phase4_late: 2, phase5: 3, phase5_2: 4, phase5_5: 5, deadbody: 6, devour: 7 };
const SKYBOX_EVENT = { phase4: "sky_phase4", phase4_3: "sky_phase4_3", phase4_late: "sky_phase4_late", phase5: "sky_phase5", phase5_2: "sky_phase5_2", phase5_5: "sky_phase5_5", deadbody: "sky_deadbody", devour: "sky_devour" };
const fogState = new Map();
const skyboxModeState = new Map();
const trackedSkyboxes = new Map();
const warnedFogIds = new Set();
let lastLegacyCleanup = -1, lastDuplicateCleanup = -1;
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("systems/skybox", "return !!entity?.isValid at source line 52", error);
    return false;
} };
const copy = (v) => ({ x: v.x, y: v.y, z: v.z });
const clamp = (v, min, max) => v < min ? min : v > max ? max : v;
const approach = (value, target, step) => value < target ? Math.min(target, value + step) : value > target ? Math.max(target, value - step) : value;
const distSq = (a, b) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return x * x + y * y + z * z; };
const distance = (a, b) => Math.sqrt(distSq(a, b));
const componentValue = (entity, id, fallback = 0) => { try {
    const v = entity.getComponent(id)?.value;
    return typeof v === "number" ? v : fallback;
}
catch (error) {
    reportCaughtError("systems/skybox", "const v=(entity.getComponent(id as never) as {value?:number}|undefined)?.value;return typeof v===\"number\"?v:fallback at source line 58", error);
    return fallback;
} };
const propertyNumber = (entity, id, fallback) => { try {
    const v = entity.getProperty(id);
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
catch (error) {
    reportCaughtError("systems/skybox", "const v=entity.getProperty(id as never);return typeof v===\"number\"&&Number.isFinite(v)?v:fallback at source line 59", error);
    return fallback;
} };
const hasFamily = (entity, family) => { try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
}
catch (error) {
    reportCaughtError("systems/skybox", "return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 60", error);
    return false;
} };
const hasTag = (entity, tag) => { try {
    return entity.hasTag(tag);
}
catch (error) {
    reportCaughtError("systems/skybox", "return entity.hasTag(tag) at source line 61", error);
    return false;
} };
const isMainStormBody = (entity) => {
    if (!valid(entity))
        return false;
    try {
        if (entity.typeId !== "minecraft:ender_dragon" || !hasFamily(entity, "main_wither_storm"))
            return false;
        if (hasTag(entity, "s_l") || hasTag(entity, "s_r"))
            return false;
        const data = cache.stormDragonDataById?.get(entity.id);
        if (data?.isHead)
            return false;
        const skin = data?.skinId ?? componentValue(entity, "minecraft:skin_id", 0);
        const variant = data?.variant ?? componentValue(entity, "minecraft:variant", 0);
        return skin !== 10 && variant > 0 && (skin === 1 || skin === 2 || skin === 3);
    }
    catch (error) {
        reportCaughtError("systems/skybox", "if(entity.typeId!==\"minecraft:ender_dragon\"||!hasFamily(entity,\"main_wither_storm\"))return false; if(hasTag(entity,\"s_l\")||hasTag(entity,\"s_ at source line 74", error);
        return false;
    }
};
const isProceduralEntity = (entity, variant) => {
    if (variant !== 12 && variant < 22)
        return false;
    try {
        if (entity.hasComponent("minecraft:is_stunned"))
            return true;
    }
    catch (error) {
        reportCaughtError("systems/skybox", "if(entity.hasComponent(\"minecraft:is_stunned\" as never))return true at source line 79", error);
    }
    try {
        if (entity.hasTag("procedural_evolve") || entity.hasTag("procedural") || entity.hasTag("infinite_growth"))
            return true;
    }
    catch (error) {
        reportCaughtError("systems/skybox", "if(entity.hasTag(\"procedural_evolve\")||entity.hasTag(\"procedural\")||entity.hasTag(\"infinite_growth\"))return true at source line 80", error);
    }
    return false;
};
const snapshot = (entity, commanded) => {
    if (!valid(entity))
        return undefined;
    try {
        const location = copy(entity.location);
        if (commanded) {
            return { location, variant: componentValue(entity, "minecraft:mark_variant", 0), skin: componentValue(entity, "minecraft:skin_id", 0), commanded: true, procedural: false };
        }
        const data = cache.stormDragonDataById?.get(entity.id);
        const variant = data?.variant ?? componentValue(entity, "minecraft:variant", 0);
        const skin = data?.skinId ?? componentValue(entity, "minecraft:skin_id", 0);
        return { location, variant, skin, commanded: false, procedural: isProceduralEntity(entity, variant) };
    }
    catch (error) {
        reportCaughtError("systems/skybox", "const location=copy(entity.location); if(commanded){ return{location,variant:componentValue(entity,\"minecraft:mark_variant\",0),skin:componen at source line 96", error);
        return undefined;
    }
};
const nearestSnapshot = (player, entities, filter) => {
    let playerLocation, dimensionId;
    try {
        playerLocation = copy(player.location);
        dimensionId = player.dimension.id;
    }
    catch (error) {
        reportCaughtError("systems/skybox", "playerLocation=copy(player.location);dimensionId=player.dimension.id at source line 101", error);
        return undefined;
    }
    let best, bestDistance = Infinity;
    for (const entity of entities) {
        if (!valid(entity))
            continue;
        try {
            if (entity.dimension.id !== dimensionId || filter && !filter(entity))
                continue;
            const ref = snapshot(entity, entity.typeId === "decayed:commanded_wither");
            if (!ref)
                continue;
            const d = distSq(playerLocation, ref.location);
            if (d < bestDistance) {
                bestDistance = d;
                best = ref;
            }
        }
        catch (error) {
            reportCaughtError("systems/skybox", "if(entity.dimension.id!==dimensionId||filter&&!filter(entity))continue; const ref=snapshot(entity,entity.typeId===\"decayed:commanded_wither\" at source line 111", error);
        }
    }
    return best;
};
const getStormForPlayer = (player) => {
    const body = nearestSnapshot(player, cache.mainStormDragons ?? [], isMainStormBody);
    return body ?? nearestSnapshot(player, cache.commandedWithers ?? []);
};
export const resolveSkyboxMode = (storm) => {
    if (storm.commanded)
        return undefined;
    if (storm.skin === 2)
        return "deadbody";
    if (storm.skin === 3)
        return "devour";
    const v = storm.variant;
    if (v >= 1 && v <= 3)
        return "phase4";
    if (v >= 4 && v <= 6)
        return "phase4_3";
    if (v === 7 || v === 8)
        return "phase5";
    if (v >= 9 && v <= 11)
        return "phase5_2";
    if (v === 12 || storm.procedural)
        return "phase5_5";
    return undefined;
};
const isSkyboxNight = () => {
    try {
        const normalized = ((world.getTimeOfDay() + 6000) % 24000) / 24000;
        return normalized <= 0.24 || normalized >= 0.76;
    }
    catch (error) {
        reportCaughtError("systems/skybox", "const normalized=((world.getTimeOfDay()+6000)%24000)/24000; return normalized<=0.24||normalized>=0.76; at source line 150", error);
        return false;
    }
};
export const resolveFogId = (storm, stormDistance, night, mode = resolveSkyboxMode(storm)) => {
    if (stormDistance > FOG_MAX_DISTANCE)
        return undefined;
    if (storm.commanded)
        return STORM_FOG.commanded;
    if (!mode)
        return undefined;
    switch (mode) {
        case "phase4": return night ? STORM_FOG.phase4Night : STORM_FOG.phase4Day;
        case "phase4_3": return night ? STORM_FOG.phase4Night : STORM_FOG.phase43Day;
        case "phase4_late": return STORM_FOG.phase43Day;
        case "phase5": return STORM_FOG.phase5Day;
        case "phase5_2": return STORM_FOG.phase52Day;
        case "phase5_5": return STORM_FOG.phase55Day;
        case "deadbody": return night ? STORM_FOG.deadbodyNight : STORM_FOG.deadbodyDay;
        case "devour": return night ? STORM_FOG.devourNight : STORM_FOG.devourDay;
    }
};
const distanceAlpha = (stormDistance) => clamp(Math.pow(clamp(stormDistance / FOG_MAX_DISTANCE, 0, 1), 8), 0, 0.75);
const targetAlpha = (stormDistance) => distanceAlpha(stormDistance);
const removeEntity = (entity) => {
    if (!valid(entity))
        return;
    try {
        entity.remove();
    }
    catch (error) {
        reportCaughtError("systems/skybox", "entity.remove() at source line 179", error);
        try {
            entity.triggerEvent("despawn");
        }
        catch (error) {
            reportCaughtError("systems/skybox", "entity.triggerEvent(\"despawn\") at source line 179", error);
        }
    }
};
const setEntityProperty = (entity, id, value) => {
    if (!valid(entity))
        return;
    try {
        if (entity.getProperty(id) !== value)
            entity.setProperty(id, value);
    }
    catch (error) {
        reportCaughtError("systems/skybox", "if(entity.getProperty(id as never)!==value)entity.setProperty(id as never,value as never) at source line 184", error);
    }
};
const ownerMatches = (entity, playerId) => { try {
    return valid(entity) && entity.getDynamicProperty(SKYBOX_OWNER_DP) === playerId;
}
catch (error) {
    reportCaughtError("systems/skybox", "return valid(entity)&&entity.getDynamicProperty(SKYBOX_OWNER_DP)===playerId at source line 187", error);
    return false;
} };
const getOwnedSkybox = (player) => {
    const tracked = trackedSkyboxes.get(player.id);
    if (valid(tracked)) {
        try {
            if (tracked.dimension.id === player.dimension.id && ownerMatches(tracked, player.id))
                return tracked;
        }
        catch (error) {
            reportCaughtError("systems/skybox", "if(tracked.dimension.id===player.dimension.id&&ownerMatches(tracked,player.id))return tracked at source line 193", error);
        }
    }
    trackedSkyboxes.delete(player.id);
    try {
        const owned = player.dimension.getEntities({ type: SKYBOX_ENTITY }).filter(entity => ownerMatches(entity, player.id));
        const first = owned[0];
        if (valid(first))
            trackedSkyboxes.set(player.id, first);
        for (const duplicate of owned.slice(1))
            removeEntity(duplicate);
        return valid(first) ? first : undefined;
    }
    catch (error) {
        reportCaughtError("systems/skybox", "const owned=player.dimension.getEntities({type:SKYBOX_ENTITY}).filter(entity=>ownerMatches(entity,player.id)); const first=owned[0]; if(vali at source line 202", error);
        return undefined;
    }
};
const removeOwnedSkybox = (player) => {
    const tracked = trackedSkyboxes.get(player.id);
    if (valid(tracked))
        removeEntity(tracked);
    trackedSkyboxes.delete(player.id);
    try {
        for (const entity of player.dimension.getEntities({ type: SKYBOX_ENTITY }))
            if (ownerMatches(entity, player.id))
                removeEntity(entity);
    }
    catch (error) {
        reportCaughtError("systems/skybox", "for(const entity of player.dimension.getEntities({type:SKYBOX_ENTITY}))if(ownerMatches(entity,player.id))removeEntity(entity) at source line 209", error);
    }
};
const exitOwnedSkybox = (player) => {
    const skybox = getOwnedSkybox(player);
    if (!valid(skybox)) {
        skyboxModeState.set(player.id, "none");
        return;
    }
    if (skyboxModeState.get(player.id) !== "exiting") {
        try {
            skybox.triggerEvent("exit");
            skyboxModeState.set(player.id, "exiting");
            if (DEBUG)
                console.info(`[Decayed Skybox] ${player.name} -> exit`);
        }
        catch (error) {
            reportCaughtError("systems/skybox", "skybox.triggerEvent(\"exit\"); skyboxModeState.set(player.id,\"exiting\"); if(DEBUG)console.info(`[Decayed Skybox] ${player.name} -> exit`); at source line 222", error);
            removeOwnedSkybox(player);
            skyboxModeState.set(player.id, "none");
            return;
        }
    }
    const current = propertyNumber(skybox, "decayed:alpha", 0.75);
    setEntityProperty(skybox, "decayed:alpha", approach(current, 0.75, ALPHA_STEP));
    try {
        const location = player.location;
        skybox.teleport({ x: location.x, y: location.y + 1, z: location.z }, { keepVelocity: false });
    }
    catch (error) {
        reportCaughtError("systems/skybox", "const location=player.location; skybox.teleport({x:location.x,y:location.y+1,z:location.z},{keepVelocity:false}); at source line 234", error);
    }
};
const setSkyboxMode = (entity, mode, force = false) => {
    if (!valid(entity))
        return;
    const expected = SKYBOX_VARIANT[mode], current = componentValue(entity, "minecraft:variant", -999);
    if (!force && current === expected)
        return;
    try {
        entity.triggerEvent(SKYBOX_EVENT[mode]);
    }
    catch (error) {
        reportCaughtError("systems/skybox", "entity.triggerEvent(SKYBOX_EVENT[mode]) at source line 242", error);
    }
};
const syncSkybox = (player, mode, stormDistance, enabled) => {
    if (!mode || !enabled) {
        removeOwnedSkybox(player);
        skyboxModeState.set(player.id, "none");
        return { alpha: 0.75 };
    }
    let playerLocation;
    try {
        playerLocation = copy(player.location);
    }
    catch (error) {
        reportCaughtError("systems/skybox", "playerLocation=copy(player.location) at source line 253", error);
        return { alpha: targetAlpha(stormDistance) };
    }
    let skybox = getOwnedSkybox(player);
    if (!valid(skybox)) {
        try {
            skybox = player.dimension.spawnEntity(SKYBOX_ENTITY, { x: playerLocation.x, y: playerLocation.y + 1, z: playerLocation.z }, { spawnEvent: SKYBOX_EVENT[mode] });
            skybox.setDynamicProperty(SKYBOX_OWNER_DP, player.id);
            trackedSkyboxes.set(player.id, skybox);
            setSkyboxMode(skybox, mode, true);
            setEntityProperty(skybox, "decayed:alpha", 0.75);
        }
        catch (error) {
            if (DEBUG)
                console.warn(`[Decayed Skybox] spawn failed for ${player.name}: ${String(error)}`);
            return { alpha: targetAlpha(stormDistance) };
        }
    }
    if (!valid(skybox))
        return { alpha: targetAlpha(stormDistance) };
    const wasExiting = skyboxModeState.get(player.id) === "exiting";
    setSkyboxMode(skybox, mode, wasExiting);
    setEntityProperty(skybox, "decayed:render_distance", getSkyboxRenderDistance(player));
    const wanted = targetAlpha(stormDistance), current = propertyNumber(skybox, "decayed:alpha", 0.75), next = approach(current, wanted, ALPHA_STEP);
    setEntityProperty(skybox, "decayed:alpha", next);
    try {
        skybox.teleport({ x: playerLocation.x, y: playerLocation.y + 1, z: playerLocation.z }, { keepVelocity: false });
    }
    catch (error) {
        reportCaughtError("systems/skybox", "skybox.teleport({x:playerLocation.x,y:playerLocation.y+1,z:playerLocation.z},{keepVelocity:false}) at source line 276", error);
    }
    if (skyboxModeState.get(player.id) !== mode) {
        skyboxModeState.set(player.id, mode);
        if (DEBUG)
            console.info(`[Decayed Skybox] ${player.name} -> ${mode}, alpha=${next.toFixed(3)}`);
    }
    return { entity: skybox, alpha: next };
};
const darkSkyEligible = (mode) => mode === "phase4_3" || mode === "phase5" || mode === "phase5_2" || mode === "phase5_5" || mode === "deadbody" || mode === "devour";
const pulseAmbientSky = (player, mode, alpha, stormDistance, skyboxEnabled) => {
    if (!mode || !darkSkyEligible(mode) || stormDistance > FOG_MAX_DISTANCE)
        return;
    if (skyboxEnabled && alpha > DARK_SKY_ALPHA_THRESHOLD)
        return;
    let location, dimension;
    try {
        location = copy(player.location);
        dimension = player.dimension;
    }
    catch (error) {
        reportCaughtError("systems/skybox", "location=copy(player.location);dimension=player.dimension at source line 293", error);
        return;
    }
    const pos = { x: location.x, y: location.y + 10, z: location.z };
    let ambient;
    try {
        ambient = stormDistance > SKY_AMBIENT_DISTANCE
            ? dimension.spawnEntity(SKY_AMBIENT_ENTITY, pos)
            : dimension.spawnEntity(DARK_SKY_ENTITY, pos, { spawnEvent: DARK_SKY_EVENT });
    }
    catch (error) {
        reportCaughtError("systems/skybox", "ambient=stormDistance>SKY_AMBIENT_DISTANCE ?dimension.spawnEntity(SKY_AMBIENT_ENTITY,pos) :dimension.spawnEntity(DARK_SKY_ENTITY,pos,{spawnE at source line 300", error);
        return;
    }
    system.runTimeout(() => {
        if (!valid(ambient))
            return;
        try {
            ambient.remove();
        }
        catch (error) {
            reportCaughtError("systems/skybox", "ambient.remove() at source line 304", error);
            try {
                ambient.triggerEvent("despawn");
            }
            catch (error) {
                reportCaughtError("systems/skybox", "ambient.triggerEvent(\"despawn\") at source line 304", error);
            }
        }
    }, AMBIENT_LIFETIME);
};
const applyFog = (player, fogId) => {
    const desired = fogId ?? "";
    if (fogState.get(player.id) === desired)
        return;
    try {
        player.runCommand(`fog @s remove ${FOG_LAYER}`);
    }
    catch (error) {
        reportCaughtError("systems/skybox", "player.runCommand(`fog @s remove ${FOG_LAYER}`) at source line 311", error);
    }
    if (!fogId) {
        fogState.set(player.id, "");
        return;
    }
    try {
        player.runCommand(`fog @s push ${fogId} ${FOG_LAYER}`);
        fogState.set(player.id, fogId);
        if (DEBUG)
            console.info(`[Decayed Fog] ${player.name} -> ${fogId}`);
    }
    catch (error) {
        fogState.delete(player.id);
        if (!warnedFogIds.has(fogId)) {
            warnedFogIds.add(fogId);
            console.warn(`[Decayed Skybox] Fog '${fogId}' could not be applied.`, error);
        }
    }
};
const clearLegacyFog = () => {
    if (system.currentTick - lastLegacyCleanup < 20)
        return;
    lastLegacyCleanup = system.currentTick;
    for (const player of cache.players ?? []) {
        if (!player?.isValid)
            continue;
        try {
            player.runCommand(`fog @s remove ${LEGACY_AWARENESS_LAYER}`);
        }
        catch (error) {
            reportCaughtError("systems/skybox", "player.runCommand(`fog @s remove ${LEGACY_AWARENESS_LAYER}`) at source line 326", error);
        }
    }
};
const clearPlayerDome = (player) => { try {
    if (player.getProperty(PLAYER_DOME_STATE) !== 0)
        player.setProperty(PLAYER_DOME_STATE, 0);
}
catch (error) {
    reportCaughtError("systems/skybox", "if(player.getProperty(PLAYER_DOME_STATE as never)!==0)player.setProperty(PLAYER_DOME_STATE as never,0 as never) at source line 330", error);
} };
const updatePlayer = (player, night) => {
    if (!valid(player))
        return;
    clearPlayerDome(player);
    const storm = getStormForPlayer(player);
    if (!storm) {
        removeOwnedSkybox(player);
        skyboxModeState.set(player.id, "none");
        applyFog(player, undefined);
        return;
    }
    let playerLocation;
    try {
        playerLocation = copy(player.location);
    }
    catch (error) {
        reportCaughtError("systems/skybox", "playerLocation=copy(player.location) at source line 340", error);
        return;
    }
    const stormDistance = distance(playerLocation, storm.location), skyboxEnabled = getSkyboxEnabled(player), resolvedMode = resolveSkyboxMode(storm);
    const insideRenderZone = stormDistance <= FOG_MAX_DISTANCE;
    if (!insideRenderZone) {
        if (skyboxEnabled && resolvedMode)
            exitOwnedSkybox(player);
        else {
            removeOwnedSkybox(player);
            skyboxModeState.set(player.id, "none");
        }
        applyFog(player, undefined);
        return;
    }
    const synced = syncSkybox(player, resolvedMode, stormDistance, skyboxEnabled);
    pulseAmbientSky(player, resolvedMode, synced.alpha, stormDistance, skyboxEnabled);
    applyFog(player, getStormFogEnabled(player) ? resolveFogId(storm, stormDistance, night, resolvedMode) : undefined);
};
const cleanupOwnedSkyboxes = (dimension, playerId) => {
    trackedSkyboxes.delete(playerId);
    try {
        for (const entity of dimension.getEntities({ type: SKYBOX_ENTITY }))
            try {
                if (ownerMatches(entity, playerId))
                    removeEntity(entity);
            }
            catch (error) {
                reportCaughtError("systems/skybox", "if(ownerMatches(entity,playerId))removeEntity(entity) at source line 359", error);
            }
    }
    catch (error) {
        reportCaughtError("systems/skybox", "for(const entity of dimension.getEntities({type:SKYBOX_ENTITY}))try{if(ownerMatches(entity,playerId))removeEntity(entity)}catch{} at source line 359", error);
    }
};
const cleanupDuplicates = () => {
    if (system.currentTick - lastDuplicateCleanup < 40)
        return;
    lastDuplicateCleanup = system.currentTick;
    for (const player of cache.players ?? []) {
        if (!valid(player))
            continue;
        try {
            const owned = player.dimension.getEntities({ type: SKYBOX_ENTITY }).filter(entity => ownerMatches(entity, player.id));
            const tracked = trackedSkyboxes.get(player.id), keep = valid(tracked) && owned.some(entity => entity.id === tracked.id) ? tracked : owned[0];
            if (valid(keep))
                trackedSkyboxes.set(player.id, keep);
            for (const entity of owned)
                if (!keep || entity.id !== keep.id)
                    removeEntity(entity);
        }
        catch (error) {
            reportCaughtError("systems/skybox", "const owned=player.dimension.getEntities({type:SKYBOX_ENTITY}).filter(entity=>ownerMatches(entity,player.id)); const tracked=trackedSkyboxes at source line 373", error);
        }
    }
};
world.afterEvents.playerDimensionChange.subscribe(({ player, fromDimension }) => {
    try {
        cleanupOwnedSkyboxes(fromDimension, player.id);
    }
    catch (error) {
        reportCaughtError("systems/skybox", "cleanupOwnedSkyboxes(fromDimension,player.id) at source line 378", error);
    }
    fogState.delete(player.id);
    skyboxModeState.delete(player.id);
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
    if (!(deadEntity instanceof Player))
        return;
    try {
        cleanupOwnedSkyboxes(deadEntity.dimension, deadEntity.id);
    }
    catch (error) {
        reportCaughtError("systems/skybox", "cleanupOwnedSkyboxes(deadEntity.dimension,deadEntity.id) at source line 384", error);
    }
    fogState.delete(deadEntity.id);
    skyboxModeState.delete(deadEntity.id);
});
scheduleInterval("systems/skybox", "visual", () => {
    clearLegacyFog();
    cleanupDuplicates();
    const alive = new Set(), night = isSkyboxNight();
    for (const player of cache.players ?? []) {
        if (!valid(player))
            continue;
        alive.add(player.id);
        try {
            updatePlayer(player, night);
        }
        catch (error) {
            if (DEBUG)
                console.warn(`[Decayed Skybox] update failed for ${player.name}: ${String(error)}`);
        }
    }
    for (const id of [...fogState.keys()])
        if (!alive.has(id))
            fogState.delete(id);
    for (const id of [...skyboxModeState.keys()])
        if (!alive.has(id))
            skyboxModeState.delete(id);
    for (const id of [...trackedSkyboxes.keys()])
        if (!alive.has(id))
            trackedSkyboxes.delete(id);
}, UPDATE_INTERVAL);

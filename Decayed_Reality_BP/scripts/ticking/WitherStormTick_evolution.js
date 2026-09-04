import { reportCaughtError } from "../core/diagnostics.js";
import { system } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { consumeClusterGroup, isClusterPullable } from "../clusters/clusterData.js";
import { isActiveMainStorm } from "../clusters/clusterUtils.js";
import { addProceduralGrowth, resetProceduralGrowth } from "../procedural/index.js";
import { sbGet, sbSet } from "./WitherStormTick_utils.js";
import { getTickingConfig } from "./TickingConfig.js";
const O_DG = "ws_dg", O_DV = "ws_dv", O_VG = "ws_vg", O_VV = "ws_vv", O_DL = "ws_dl", O_PS = "ws_ps", O_PE = "ws_pe";
const PROCEDURAL_FORM_DP = "decayed:procedural_form";
const DRAGON_STAGES = [[1662, "decayed:phase4.1"], [2646, "decayed:phase4.2"], [3718, "decayed:phase4.3"], [4390, "decayed:phase4.4"], [5750, "decayed:phase4.5"], [6520, "decayed:phase5"], [7558, "decayed:phase5.1"], [8574, "decayed:phase5.2"], [9838, "decayed:phase5.3"], [10696, "decayed:phase5.4"], [12304, "decayed:phase5.5"], [14000, "decayed:procedural_evolve_on"], [15000, "devour:debris_vortex_level1"], [15500, "devour:debris_vortex_level2"], [16000, "devour:debris_vortex_level3"], [17000, "devour:debris_vortex_level4"], [18000, "devour:debris_vortex_level5"]];
const DEVOUR_STAGES = [[1120, "decayed:devour_phase2"], [2880, "decayed:devour_phase3"], [3840, "decayed:devour_phase4"], [5600, "decayed:devour_phase5"], [6400, "decayed:devour_phase6"], [8480, "decayed:devour_phase7"], [10000, "decayed:procedural_evolve_on"]];
const PROCEDURAL_UNLOCK = { destroyer: 14000, devour: 10000 };
const DESTROYER_VARIANTS = { 1: "decayed:phase4", 2: "decayed:phase4.1", 3: "decayed:phase4.2", 4: "decayed:phase4.3", 5: "decayed:phase4.4", 6: "decayed:phase4.5", 7: "decayed:phase5", 8: "decayed:phase5.1", 9: "decayed:phase5.2", 10: "decayed:phase5.3", 11: "decayed:phase5.4", 12: "decayed:phase5.5" };
const DEVOUR_VARIANTS = { 16: "decayed:devour_phase1", 17: "decayed:devour_phase2", 18: "decayed:devour_phase3", 19: "decayed:devour_phase4", 20: "decayed:devour_phase5", 21: "decayed:devour_phase6", 22: "decayed:devour_phase7" };
const VORTEX_PERCENTAGES = [0.10, 0.20, 0.30, 0.40, 0.50];
const VORTEX_EVENTS = ["devour:debris_vortex_level1", "devour:debris_vortex_level2", "devour:debris_vortex_level3", "devour:debris_vortex_level4", "devour:debris_vortex_level5"];
const passiveNext = new Map();
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "return !!entity?.isValid at source line 24", error);
    return false;
} };
const hasFamily = (entity, family) => { try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
}
catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 25", error);
    return false;
} };
const hasTag = (entity, tag) => { try {
    return entity.hasTag(tag);
}
catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "return entity.hasTag(tag) at source line 26", error);
    return false;
} };
const skin = (entity) => { try {
    return Number(entity.getComponent("minecraft:skin_id")?.value ?? 0);
}
catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "return Number(entity.getComponent(\"minecraft:skin_id\")?.value??0) at source line 27", error);
    return 0;
} };
const variant = (entity) => { try {
    return Number(entity.getComponent("minecraft:variant")?.value ?? entity.getComponent("minecraft:mark_variant")?.value ?? 0);
}
catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "return Number(entity.getComponent(\"minecraft:variant\")?.value??entity.getComponent(\"minecraft:mark_variant\")?.value??0) at source line 28", error);
    return 0;
} };
const stringProperty = (entity, id) => { try {
    const value = entity.getProperty(id);
    return typeof value === "string" ? value : "";
}
catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "const value=entity.getProperty(id);return typeof value===\"string\"?value:\"\" at source line 29", error);
    return "";
} };
const dynamicString = (entity, id) => { try {
    const value = entity.getDynamicProperty(id);
    return typeof value === "string" ? value : "";
}
catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "const value=entity.getDynamicProperty(id);return typeof value===\"string\"?value:\"\" at source line 30", error);
    return "";
} };
const setDynamicString = (entity, id, value) => { try {
    entity.setDynamicProperty(id, value);
}
catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "entity.setDynamicProperty(id,value) at source line 31", error);
} };
const setProperty = (entity, id, value) => { try {
    entity.setProperty(id, value);
}
catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "entity.setProperty(id,value as never) at source line 32", error);
} };
const clamp01 = (value) => Math.max(0, Math.min(1, value));
const distSq = (a, b) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return x * x + y * y + z * z; };
const fire = (entity, event) => {
    if (event === "decayed:procedural_evolve_on")
        sbSet(entity, O_PE, 1);
    else if (event === "decayed:procedural_evolve_off")
        sbSet(entity, O_PE, 0);
    try {
        entity.triggerEvent(event);
        return;
    }
    catch (error) {
        reportCaughtError("ticking/WitherStormTick_evolution", "entity.triggerEvent(event);return at source line 39", error);
    }
    try {
        entity.runCommand(`event entity @s ${event}`);
    }
    catch (error) {
        reportCaughtError("ticking/WitherStormTick_evolution", "entity.runCommand(`event entity @s ${event}`) at source line 40", error);
    }
};
const limitForEvent = (table, event) => { if (!event)
    return 0; let best = 0; for (const [limit, id] of table)
    if (id === event && limit > best)
        best = limit; return best; };
const indexFromGrowth = (table, growth) => { let index = -1; for (let i = 0; i < table.length; i++) {
    if (growth >= table[i][0])
        index = i;
    else
        break;
} return index; };
const triggerBetween = (entity, table, from, to) => { for (let i = from + 1; i <= to; i++)
    fire(entity, table[i][1]); };
const majorForm = (currentSkin) => currentSkin === 1 ? "destroyer" : currentSkin === 3 ? "devour" : undefined;
const syncProceduralForm = (storm, currentSkin = skin(storm)) => {
    const current = majorForm(currentSkin);
    if (!current)
        return;
    const previous = dynamicString(storm, PROCEDURAL_FORM_DP);
    if (!previous) {
        setDynamicString(storm, PROCEDURAL_FORM_DP, current);
        return;
    }
    if (previous === current)
        return;
    resetProceduralGrowth(storm);
    setDynamicString(storm, PROCEDURAL_FORM_DP, current);
};
const proceduralPhase = (storm, currentSkin = skin(storm), currentVariant = variant(storm)) => {
    const cycle = stringProperty(storm, "decayed:storm_cycles"), phase = stringProperty(storm, "decayed:storm_phases");
    if (currentSkin === 1 && currentVariant === 12 && cycle === "destroyer" && phase === "phase5_5")
        return "destroyer";
    if (currentSkin === 3 && currentVariant === 22 && cycle === "devour" && phase === "phase_devour")
        return "devour";
    return undefined;
};
export const syncProceduralEvolutionState = (storm) => {
    if (!valid(storm))
        return;
    const currentSkin = skin(storm), currentVariant = variant(storm);
    syncProceduralForm(storm, currentSkin);
    const mode = proceduralPhase(storm, currentSkin, currentVariant), active = sbGet(storm, O_PE) !== 0 || hasTag(storm, "infinite_growth");
    if (!mode) {
        setProperty(storm, "decayed:proc_active", false);
        if (active)
            fire(storm, "decayed:procedural_evolve_off");
        return;
    }
    const growth = mode === "destroyer" ? sbGet(storm, O_DG) : sbGet(storm, O_VG), shouldBeActive = growth >= PROCEDURAL_UNLOCK[mode];
    setProperty(storm, "decayed:proc_active", shouldBeActive);
    if (shouldBeActive && !active)
        fire(storm, "decayed:procedural_evolve_on");
    else if (!shouldBeActive && active)
        fire(storm, "decayed:procedural_evolve_off");
};
const snapOnVariantChange = (storm) => {
    if (!valid(storm))
        return;
    const currentSkin = skin(storm), currentVariant = variant(storm);
    syncProceduralEvolutionState(storm);
    if (!isActiveMainStorm(storm))
        return;
    if (currentSkin === 1) {
        const previous = sbGet(storm, O_DV);
        if (currentVariant === previous)
            return;
        sbSet(storm, O_DV, currentVariant);
        sbSet(storm, O_DG, limitForEvent(DRAGON_STAGES, DESTROYER_VARIANTS[currentVariant]));
        syncProceduralEvolutionState(storm);
        return;
    }
    if (currentSkin === 3) {
        const previous = sbGet(storm, O_VV);
        if (currentVariant === previous)
            return;
        sbSet(storm, O_VV, currentVariant);
        sbSet(storm, O_VG, limitForEvent(DEVOUR_STAGES, DEVOUR_VARIANTS[currentVariant]));
        syncProceduralEvolutionState(storm);
    }
};
const applyGrowth = (storm, amount) => {
    if (amount <= 0)
        return;
    try {
        storm.setDynamicProperty("last_fed_tick", system.currentTick);
    }
    catch (error) {
        reportCaughtError("ticking/WitherStormTick_evolution", "storm.setDynamicProperty(\"last_fed_tick\",system.currentTick) at source line 99", error);
    }
    const currentSkin = skin(storm), key = currentSkin === 1 ? O_DG : currentSkin === 3 ? O_VG : undefined, table = currentSkin === 1 ? DRAGON_STAGES : currentSkin === 3 ? DEVOUR_STAGES : undefined;
    if (!key || !table)
        return;
    const previous = sbGet(storm, key), next = previous + amount;
    sbSet(storm, key, next);
    const from = indexFromGrowth(table, previous), to = indexFromGrowth(table, next);
    if (to > from)
        triggerBetween(storm, table, from, to);
    syncProceduralEvolutionState(storm);
};
export const getAbsorbCenter = (storm) => ({ x: storm.location.x, y: storm.location.y + 1, z: storm.location.z });
export const getAbsorbRadius = () => 9;
const collectAbsorbSources = (storm) => {
    const out = [getAbsorbCenter(storm)];
    for (const entity of cache.dragons ?? []) {
        if (!valid(entity) || entity.id === storm.id || entity.dimension.id !== storm.dimension.id || skin(entity) !== 10 || hasFamily(entity, "main_wither_storm"))
            continue;
        out.push({ x: entity.location.x, y: entity.location.y + 1, z: entity.location.z });
    }
    return out;
};
export const consumeClustersForMainStorm = (storms) => {
    if (!storms.length || !(cache.shakingClusters?.length))
        return;
    const consumed = new Set(), radius = getAbsorbRadius(), radiusSq = radius * radius;
    for (const storm of storms) {
        if (!isActiveMainStorm(storm))
            continue;
        snapOnVariantChange(storm);
        const currentSkin = skin(storm);
        if (currentSkin !== 1 && currentSkin !== 3)
            continue;
        const sources = collectAbsorbSources(storm);
        for (const cluster of cache.shakingClusters) {
            if (!valid(cluster) || consumed.has(cluster.id) || cluster.dimension.id !== storm.dimension.id || !isClusterPullable(cluster))
                continue;
            let inside = false;
            for (const source of sources)
                if (distSq(cluster.location, source) <= radiusSq) {
                    inside = true;
                    break;
                }
            if (!inside)
                continue;
            consumed.add(cluster.id);
            const represented = consumeClusterGroup(cluster);
            if (!represented)
                continue;
            applyGrowth(storm, represented);
            addProceduralGrowth(storm, represented);
        }
    }
};
export const passiveEvolutionTick = (storm, tick = system.currentTick) => {
    if (!isActiveMainStorm(storm))
        return;
    snapOnVariantChange(storm);
    const currentSkin = skin(storm);
    if (currentSkin !== 1 && currentSkin !== 3)
        return;
    const next = passiveNext.get(storm.id) ?? tick + getTickingConfig().passiveEvolutionInterval;
    if (tick < next) {
        passiveNext.set(storm.id, next);
        return;
    }
    passiveNext.set(storm.id, tick + getTickingConfig().passiveEvolutionInterval);
    applyGrowth(storm, 2);
};
export const tickDevourDamageVortex = (storm) => {
    if (!isActiveMainStorm(storm))
        return;
    const currentSkin = skin(storm), previousSkin = sbGet(storm, O_PS);
    if (previousSkin !== currentSkin) {
        sbSet(storm, O_PS, currentSkin);
        sbSet(storm, O_DL, 0);
    }
    let health;
    try {
        health = storm.getComponent("minecraft:health");
    }
    catch (error) {
        reportCaughtError("ticking/WitherStormTick_evolution", "health=storm.getComponent(\"minecraft:health\") at source line 160", error);
        return;
    }
    if (!health)
        return;
    const current = Number(health.currentValue ?? 0), maximum = Number(health.effectiveMax ?? health.defaultValue ?? 1000) || 1000;
    const damage = clamp01(1 - current / maximum);
    let level = sbGet(storm, O_DL) | 0;
    while (level < 5 && damage >= VORTEX_PERCENTAGES[level]) {
        level++;
        sbSet(storm, O_DL, level);
        try {
            storm.addTag(`vortex:l${level}`);
        }
        catch (error) {
            reportCaughtError("ticking/WitherStormTick_evolution", "storm.addTag(`vortex:l${level}`) at source line 168", error);
        }
        fire(storm, VORTEX_EVENTS[level - 1]);
    }
};
export const feedStorm = (storm, amount = 1) => {
    if (!valid(storm))
        return;
    snapOnVariantChange(storm);
    applyGrowth(storm, Math.max(1, Math.floor(amount)));
};
export const cleanupEvolutionState = (activeStormIds) => { for (const id of [...passiveNext.keys()])
    if (!activeStormIds.has(id))
        passiveNext.delete(id); };

import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { isSeveredStormBody } from "./stormMotionOwnership.js";
const PROPERTY = "decayed:vortex_dissolve";
const MIN_VALUE = 1;
const MAX_VALUE = 9;
const STEP_INTERVAL = 10;
const deathDissolving = new WeakSet();
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("systems/vortexDissolve", "return !!entity?.isValid at source line 13", error);
    return false;
} };
const clamp = (v, min, max) => v < min ? min : v > max ? max : v;
const healthValue = (entity) => {
    try {
        const health = entity.getComponent("minecraft:health");
        return typeof health?.currentValue === "number" ? health.currentValue : undefined;
    }
    catch (error) {
        reportCaughtError("systems/vortexDissolve", "const health=entity.getComponent(\"minecraft:health\"); return typeof health?.currentValue===\"number\"?health.currentValue:undefined; at source line 20", error);
        return undefined;
    }
};
const componentValue = (entity, id) => {
    try {
        return Number(entity.getComponent(id)?.value ?? 0);
    }
    catch (error) {
        reportCaughtError("systems/vortexDissolve", "return Number(entity.getComponent(id)?.value??0) at source line 24", error);
        return 0;
    }
};
const hasFamily = (entity, family) => {
    try {
        return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
    }
    catch (error) {
        reportCaughtError("systems/vortexDissolve", "return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 28", error);
        return false;
    }
};
const currentValue = (entity) => {
    try {
        const value = entity.getProperty(PROPERTY);
        return typeof value === "number" && Number.isFinite(value) ? clamp(Math.round(value), MIN_VALUE, MAX_VALUE) : MIN_VALUE;
    }
    catch (error) {
        reportCaughtError("systems/vortexDissolve", "const value=entity.getProperty(PROPERTY as never); return typeof value===\"number\"&&Number.isFinite(value)?clamp(Math.round(value),MIN_VALUE, at source line 35", error);
        return MIN_VALUE;
    }
};
const setValue = (entity, value) => {
    if (!valid(entity))
        return;
    try {
        entity.setProperty(PROPERTY, clamp(Math.round(value), MIN_VALUE, MAX_VALUE));
    }
    catch (error) {
        reportCaughtError("systems/vortexDissolve", "entity.setProperty(PROPERTY as never,clamp(Math.round(value),MIN_VALUE,MAX_VALUE) as never) at source line 40", error);
    }
};
const eligible = (entity) => {
    if (!valid(entity) || entity.typeId !== "minecraft:ender_dragon" || isSeveredStormBody(entity))
        return false;
    const data = cache.stormDragonDataById?.get(entity.id);
    if (data?.isHead || componentValue(entity, "minecraft:skin_id") === 10)
        return false;
    if (data && !data.isMainStorm && !hasFamily(entity, "main_wither_storm"))
        return false;
    if (!data && !hasFamily(entity, "main_wither_storm"))
        return false;
    const skin = componentValue(entity, "minecraft:skin_id");
    return skin === 1 || skin === 2 || skin === 3;
};
const stepToward = (entity, target) => {
    const current = currentValue(entity);
    if (current === target)
        return;
    setValue(entity, current < target ? current + 1 : current - 1);
};
const beginDeathDissolve = (entity) => {
    if (!eligible(entity) || deathDissolving.has(entity))
        return;
    deathDissolving.add(entity);
    const start = currentValue(entity);
    if (start >= MAX_VALUE) {
        deathDissolving.delete(entity);
        return;
    }
    for (let value = start + 1; value <= MAX_VALUE; value++) {
        const delay = (value - start - 1) * STEP_INTERVAL;
        system.runTimeout(() => {
            if (valid(entity))
                setValue(entity, value);
            if (value === MAX_VALUE)
                deathDissolving.delete(entity);
        }, delay);
    }
};
export const updateVortexDissolve = (storm) => {
    if (!eligible(storm) || deathDissolving.has(storm))
        return;
    const health = healthValue(storm);
    if (health !== undefined && health <= 0) {
        beginDeathDissolve(storm);
        return;
    }
    const target = componentValue(storm, "minecraft:skin_id") === 2 ? MAX_VALUE : MIN_VALUE;
    stepToward(storm, target);
};
world.afterEvents.entityHealthChanged.subscribe(({ entity, newValue }) => {
    if (newValue > 0)
        return;
    try {
        beginDeathDissolve(entity);
    }
    catch (error) {
        reportCaughtError("systems/vortexDissolve", "beginDeathDissolve(entity) at source line 99", error);
    }
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
    try {
        beginDeathDissolve(deadEntity);
    }
    catch (error) {
        reportCaughtError("systems/vortexDissolve", "beginDeathDissolve(deadEntity) at source line 104", error);
    }
});
scheduleInterval("systems/vortexDissolve", "visual", () => {
    for (const storm of cache.dragons ?? []) {
        try {
            updateVortexDissolve(storm);
        }
        catch (error) {
            reportCaughtError("systems/vortexDissolve", "updateVortexDissolve(storm) at source line 109", error);
        }
    }
}, STEP_INTERVAL);

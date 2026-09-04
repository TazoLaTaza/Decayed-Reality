import { reportCaughtError } from "../core/diagnostics.js";
import { cache } from "../clusters/cache.js";
const SEVERED_VARIANTS = new Set([14, 15]);
const DISABLED_CYCLES = new Set(["play_dead", "severed"]);
const DISABLED_PHASES = new Set(["dead_body_center", "severed_left", "severed_right"]);
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("systems/stormHuntEligibility", "return !!entity?.isValid at source line 8", error);
    return false;
} };
const componentNumber = (entity, id) => { try {
    return Number(entity.getComponent(id)?.value ?? 0);
}
catch (error) {
    reportCaughtError("systems/stormHuntEligibility", "return Number(entity.getComponent(id)?.value??0) at source line 9", error);
    return 0;
} };
const propertyString = (entity, id) => { try {
    const value = entity.getProperty(id);
    return typeof value === "string" ? value : "";
}
catch (error) {
    reportCaughtError("systems/stormHuntEligibility", "const value=entity.getProperty(id as never);return typeof value===\"string\"?value:\"\" at source line 10", error);
    return "";
} };
const hasFamily = (entity, family) => { try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
}
catch (error) {
    reportCaughtError("systems/stormHuntEligibility", "return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 11", error);
    return false;
} };
const hasTag = (entity, tag) => { try {
    return entity.hasTag(tag);
}
catch (error) {
    reportCaughtError("systems/stormHuntEligibility", "return entity.hasTag(tag) at source line 12", error);
    return false;
} };
export const isStormHuntEligible = (entity) => {
    if (!valid(entity) || entity.typeId !== "minecraft:ender_dragon")
        return false;
    if (hasTag(entity, "s_l") || hasTag(entity, "s_r"))
        return false;
    const cached = cache.stormDragonDataById?.get(entity.id);
    if (cached && (!cached.isMainStorm || cached.isHead || cached.skinId === 2 || SEVERED_VARIANTS.has(cached.variant)))
        return false;
    if (!cached && !hasFamily(entity, "main_wither_storm"))
        return false;
    const skinId = componentNumber(entity, "minecraft:skin_id"), variant = componentNumber(entity, "minecraft:variant");
    if (skinId === 2 || SEVERED_VARIANTS.has(variant))
        return false;
    if (!hasFamily(entity, "main_wither_storm"))
        return false;
    const cycle = propertyString(entity, "decayed:storm_cycles");
    if (DISABLED_CYCLES.has(cycle))
        return false;
    const phase = propertyString(entity, "decayed:storm_phases");
    if (DISABLED_PHASES.has(phase))
        return false;
    return true;
};

import { reportCaughtError } from "../core/diagnostics.js";
import { GameMode, Player } from "@minecraft/server";
import { isSkin10Dragon } from "./beam_loc.js";
import { CLUSTER_PROPERTIES } from "../clusters/clusterConfig.js";
export const MOD_ID = "decayed";
export const STORM_HEAD_BEAM_PROPERTY = `${MOD_ID}:has_beam`;
export const EXCLUDED_TYPES = new Set([
    "minecraft:wither",
    "minecraft:falling_block",
    "minecraft:item",
    "minecraft:armor_stand",
    "decayed:falling_block",
    "decayed:storm_head",
    "decayed:commanded_wither",
    "decayed:skybox",
    "misc:dark_sky",
    "misc:sky",
    "misc:sky_ambient",
    "decayed:wither_storm",
    "decayed:firework_bundle",
    "misc:beam",
    "misc:crystal",
    "misc:raycast"
]);
export const valid = (e) => { try {
    return !!e?.isValid;
}
catch (error) {
    reportCaughtError("beam_functions/beam_filters", "return !!e?.isValid at source line 28", error);
    return false;
} };
export const hasComponent = (e, id) => { try {
    return !!e.hasComponent(id);
}
catch (error) {
    reportCaughtError("beam_functions/beam_filters", "return !!e.hasComponent(id as never) at source line 29", error);
    return false;
} };
export const hasFamily = (e, family) => { try {
    return !!e.getComponent("minecraft:type_family")?.hasTypeFamily(family);
}
catch (error) {
    reportCaughtError("beam_functions/beam_filters", "return !!e.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 30", error);
    return false;
} };
export const getBoolProperty = (e, id, fallback = true) => { try {
    const v = e.getProperty(id);
    return typeof v === "boolean" ? v : fallback;
}
catch (error) {
    reportCaughtError("beam_functions/beam_filters", "const v=e.getProperty(id);return typeof v===\"boolean\"?v:fallback at source line 31", error);
    return fallback;
} };
export const isSurvival = (player) => {
    try {
        const gm = player.getGameMode();
        return gm === GameMode.Survival || String(gm).toLowerCase().includes("survival");
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_filters", "const gm=player.getGameMode(); return gm===GameMode.Survival||String(gm).toLowerCase().includes(\"survival\"); at source line 37", error);
        return false;
    }
};
export const creativeOrSpectator = (player) => !isSurvival(player);
export const isBeamSource = (e) => {
    if (!valid(e))
        return false;
    if (e.typeId === "decayed:storm_head") {
        if (hasComponent(e, "minecraft:is_sheared"))
            return false;
        if (e.hasTag("disabled_beam"))
            return false;
        if (!getBoolProperty(e, STORM_HEAD_BEAM_PROPERTY, true))
            return false;
        if (!getBoolProperty(e, `${MOD_ID}:has_target`, true))
            return false;
        return true;
    }
    if (e.typeId === "minecraft:ender_dragon") {
        if (!isSkin10Dragon(e))
            return false;
        if (hasComponent(e, "minecraft:is_sheared"))
            return false;
        if (e.hasTag("disabled_beam"))
            return false;
        if (!getBoolProperty(e, STORM_HEAD_BEAM_PROPERTY, true))
            return false;
        return true;
    }
    if (e.typeId === "decayed:commanded_wither") {
        if (e.hasTag("disabled_beam"))
            return false;
        if (!getBoolProperty(e, STORM_HEAD_BEAM_PROPERTY, true))
            return false;
        return true;
    }
    return false;
};
export const canTractorPullTarget = (target) => {
    if (!valid(target))
        return false;
    if (target instanceof Player)
        return isSurvival(target);
    if (target.typeId === "decayed:cluster") {
        try {
            return target.getProperty(CLUSTER_PROPERTIES.pullable) === true && !target.hasTag("cluster_child") && !target.hasTag("cluster_glued_child");
        }
        catch (error) {
            reportCaughtError("beam_functions/beam_filters", "return target.getProperty(CLUSTER_PROPERTIES.pullable)===true&&!target.hasTag(\"cluster_child\")&&!target.hasTag(\"cluster_glued_child\") at source line 74", error);
            return false;
        }
    }
    return true;
};
export const shouldSkipTarget = (source, target) => {
    if (!valid(target) || target.id === source.id)
        return true;
    const type = target.typeId;
    if (EXCLUDED_TYPES.has(type) || !canTractorPullTarget(target))
        return true;
    if (type === "minecraft:ender_dragon")
        return true;
    if (hasFamily(target, "wither_storm") || hasFamily(target, "main_wither_storm"))
        return true;
    if (hasComponent(target, "projectile"))
        return true;
    if (target instanceof Player) {
        if (creativeOrSpectator(target))
            return true;
        try {
            if (source.hasTag("symbiont"))
                return true;
        }
        catch (error) {
            reportCaughtError("beam_functions/beam_filters", "if(source.hasTag(\"symbiont\"))return true at source line 90", error);
        }
    }
    try {
        const item = target.getComponent("item")?.itemStack;
        if (item?.hasTag(`${MOD_ID}:command_block_tool`))
            return true;
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_filters", "const item=target.getComponent(\"item\")?.itemStack; if(item?.hasTag(`${MOD_ID}:command_block_tool`))return true; at source line 96", error);
    }
    return false;
};

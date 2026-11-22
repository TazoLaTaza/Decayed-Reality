import { isStormAbsorptionProtectedEntity } from "../clusters/sourceEligibility.js";
import { stormTentacleVictims } from "../systems/stormTentacleReservations.js";
import { GameMode, Player } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { headStates } from "./state.js";
const valid = (e: Entity | undefined | null): e is Entity => {
    try {
        return !!e?.isValid;
    } catch (error) {
        reportCaughtError("storm_head/source", "return !!e?.isValid at source line 11", error);
        return false;
    }
};

export const hasTag = (e: Entity | undefined | null, tag: string): boolean => {
    try {
        return !!e?.hasTag(tag);
    } catch (error) {
        reportCaughtError("storm_head/source", "return !!e?.hasTag(tag) at source line 12", error);
        return false;
    }
};

export const hasFamily = (e: Entity | undefined | null, family: string): boolean => {
    try {
        return !!e?.getComponent("minecraft:type_family")?.hasTypeFamily(family);
    } catch (error) {
        reportCaughtError("storm_head/source", "return !!e?.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 13", error);
        return false;
    }
};

export const targetPoint = (entity: Entity): Vector3 => {
    if (entity.typeId === "minecraft:ender_dragon") {
        return entity.location;
    }
    try {
        const fn = (entity as unknown as {
            getHeadLocation?: () => Vector3;
        }).getHeadLocation;
        if (typeof fn === "function") {
            return fn.call(entity);
        }
    } catch (error) {
        reportCaughtError("storm_head/source", "const fn=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;if(typeof fn===\"function\")return fn.call(entity) at source line 56", error);
    }
    return entity.location;
};

export const isSurvival = (player: Player): boolean => {
    try {
        const mode = player.getGameMode();
        return mode === GameMode.Survival || mode === GameMode.Adventure || String(mode).toLowerCase().includes("survival");
    } catch (error) {
        reportCaughtError("storm_head/source", "const mode=player.getGameMode();return mode===GameMode.Survival||String(mode).toLowerCase().includes(\"survival\") at source line 57", error);
        return false;
    }
};

const excludedTypes = new Set([
    "minecraft:wither", "minecraft:falling_block", "minecraft:armor_stand", "decayed:storm_head", "decayed:wither_storm", "decayed:primed_formidibomb", "decayed:skybox", "misc:dark_sky", "misc:sky", "misc:sky_ambient", "decayed:firework_bundle", "misc:beam", "misc:crystal", "misc:raycast"
]);
export const canBeamTarget = (source: Entity, target: Entity, visual = false): boolean => {
    if (!visual && target.typeId !== "decayed:cluster" && headStates.get(source.id)?.visualOnlyTarget) {
        return false;
    }
    if (!valid(target) || target.id === source.id || isStormAbsorptionProtectedEntity(target) || stormTentacleVictims.has(target.id) || excludedTypes.has(target.typeId)) {
        return false;
    }
    if (target.typeId === "minecraft:ender_dragon" || hasFamily(target, "wither_storm") || hasFamily(target, "main_wither_storm")) {
        return false;
    }
    try {
        if (target.hasComponent("projectile" as never)) {
            return false;
        }
    } catch (error) {
        reportCaughtError("storm_head/source", "check projectile component while filtering beam target", error);
    }
    if (target instanceof Player) {
        return isSurvival(target) && !hasTag(source, "symbiont");
    }
    if (target.typeId === "decayed:cluster") {
        try {
            return target.getProperty("decayed:pullable" as never) === true && !hasTag(target, "cluster_child") && !hasTag(target, "cluster_glued_child");
        } catch (error) {
            reportCaughtError("storm_head/source", "read cluster pullability while filtering beam target", error);
            return false;
        }
    }
    try {
        const component = target.getComponent("item" as never) as unknown as {
            itemStack?: {
                hasTag: (tag: string) => boolean;
            };
        } | undefined;
        if (component?.itemStack?.hasTag("decayed:command_block_tool")) {
            return false;
        }
    } catch (error) {
        reportCaughtError("storm_head/source", "inspect item stack while filtering beam target", error);
    }
    return true;
};

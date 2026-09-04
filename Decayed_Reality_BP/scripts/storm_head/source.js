import { reportCaughtError } from "../core/diagnostics.js";
import { GameMode, Player } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { BEAM_AIM, BEAM_CFG } from "./config.js";
import { directionFromRotation, distSq, normalize, rotationFromDirection } from "./math.js";
const valid = (e) => { try {
    return !!e?.isValid;
}
catch (error) {
    reportCaughtError("storm_head/source", "return !!e?.isValid at source line 11", error);
    return false;
} };
export const hasTag = (e, tag) => { try {
    return !!e?.hasTag(tag);
}
catch (error) {
    reportCaughtError("storm_head/source", "return !!e?.hasTag(tag) at source line 12", error);
    return false;
} };
export const hasFamily = (e, family) => { try {
    return !!e?.getComponent("minecraft:type_family")?.hasTypeFamily(family);
}
catch (error) {
    reportCaughtError("storm_head/source", "return !!e?.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 13", error);
    return false;
} };
export const componentValue = (e, id) => { try {
    const component = e.getComponent(id);
    return Number(component?.value ?? 0);
}
catch (error) {
    reportCaughtError("storm_head/source", "read numeric entity component value", error);
    return 0;
} };
export const boolProperty = (e, id, fallback = true) => { try {
    const v = e.getProperty(id);
    return typeof v === "boolean" ? v : fallback;
}
catch (error) {
    reportCaughtError("storm_head/source", "const v=e.getProperty(id as never);return typeof v===\"boolean\"?v:fallback at source line 15", error);
    return fallback;
} };
export const stormGroup = (storm) => { if (!valid(storm) || storm.typeId !== "minecraft:ender_dragon")
    return ""; if (hasTag(storm, "s_l"))
    return "s_l"; if (hasTag(storm, "s_r"))
    return "s_r"; return hasFamily(storm, "main_wither_storm") ? "main" : ""; };
export const phaseOf = (storm) => { if (hasTag(storm, "s_l"))
    return "severed_left"; if (hasTag(storm, "s_r"))
    return "severed_right"; try {
    const value = storm.getProperty("decayed:storm_phases");
    return typeof value === "string" ? value : "phase4";
}
catch (error) {
    reportCaughtError("storm_head/source", "const value=storm.getProperty(\"decayed:storm_phases\" as never);return typeof value===\"string\"?value:\"phase4\" at source line 18", error);
    return "phase4";
} };
export const isSeveredPhase = (phase) => phase === "severed_left" || phase === "severed_right";
export const headGroup = (head) => hasTag(head, "dragon_head_s_l") ? "s_l" : hasTag(head, "dragon_head_s_r") ? "s_r" : "main";
export const isSkin10Dragon = (entity) => valid(entity) && entity.typeId === "minecraft:ender_dragon" && componentValue(entity, "minecraft:skin_id") === 10;
export const isHead = (entity) => valid(entity) && (entity.typeId === "decayed:storm_head" || isSkin10Dragon(entity) || hasTag(entity, "dragon_head"));
export const currentStormBodies = () => { const out = []; for (const dragon of cache.dragons ?? []) {
    if (!valid(dragon) || !stormGroup(dragon))
        continue;
    const data = cache.stormDragonDataById?.get(dragon.id);
    if (!data?.isHead)
        out.push(dragon);
} return out; };
export const currentHeads = () => { const out = [], seen = new Set(); const add = (entity) => { if (!entity || !isHead(entity) || seen.has(entity.id))
    return; seen.add(entity.id); out.push(entity); }; for (const entity of cache.stormHeads ?? [])
    add(entity); for (const entity of cache.stormHeadDragons ?? [])
    add(entity); for (const entity of cache.dragons ?? [])
    if (valid(entity) && !stormGroup(entity) && (isSkin10Dragon(entity) || hasTag(entity, "dragon_head")))
        add(entity); return out; };
export const nearestHelper = (storm, left) => { const tag = left ? "s_l" : "s_r", limit = 180 * 180; let best, bestD = Infinity; for (const entity of cache.directionHelpers ?? []) {
    if (!valid(entity) || entity.dimension.id !== storm.dimension.id || (!hasTag(entity, tag) && entity.nameTag !== tag))
        continue;
    const d = distSq(entity.location, storm.location);
    if (d < bestD) {
        bestD = d;
        best = entity;
    }
} return bestD <= limit ? best : undefined; };
export const anchorFor = (storm, phase) => { const group = stormGroup(storm); if (group === "s_l" || group === "s_r")
    return storm; if (phase === "severed_left")
    return nearestHelper(storm, true) ?? storm; if (phase === "severed_right")
    return nearestHelper(storm, false) ?? storm; return storm; };
const offsetByYaw = (origin, direction, offset) => { const yaw = Math.atan2(-direction.x, direction.z), sin = Math.sin(yaw), cos = Math.cos(yaw); return { x: origin.x + offset.x * cos - offset.z * sin, y: origin.y + offset.y, z: origin.z + offset.x * sin + offset.z * cos }; };
const aimFor = (entity) => entity.typeId === "decayed:commanded_wither" ? { ...BEAM_AIM.commanded, offset: BEAM_AIM.commandedOffset } : isSkin10Dragon(entity) ? { ...BEAM_AIM.dragon10, offset: BEAM_AIM.dragon10Offset } : { ...BEAM_AIM.stormHead, offset: BEAM_AIM.stormOffset };
const baseDirection = (entity) => {
    if (entity.typeId === "decayed:storm_head" || isSkin10Dragon(entity))
        try {
            return directionFromRotation(entity.getRotation());
        }
        catch (error) {
            reportCaughtError("storm_head/source", "return directionFromRotation(entity.getRotation()) at source line 33", error);
        }
    try {
        return normalize(entity.getViewDirection());
    }
    catch (error) {
        reportCaughtError("storm_head/source", "return normalize(entity.getViewDirection()) at source line 34", error);
    }
    try {
        return directionFromRotation(entity.getRotation());
    }
    catch (error) {
        reportCaughtError("storm_head/source", "return directionFromRotation(entity.getRotation()) at source line 35", error);
        return { x: 0, y: 0, z: 1 };
    }
};
export const beamOrigin = (entity) => offsetByYaw({ ...entity.location }, baseDirection(entity), aimFor(entity).offset);
export const beamDirection = (entity) => { const rotation = rotationFromDirection(baseDirection(entity)), aim = aimFor(entity); return directionFromRotation({ x: rotation.x + aim.pitch, y: rotation.y + aim.yaw }); };
export const isBeamSource = (entity) => {
    if (!valid(entity) || hasTag(entity, "disabled_beam"))
        return false;
    if (entity.typeId === "decayed:commanded_wither")
        return boolProperty(entity, "decayed:has_beam", true);
    if (entity.typeId === "decayed:storm_head" || isSkin10Dragon(entity)) {
        if (!boolProperty(entity, "decayed:has_beam", true))
            return false;
        if (entity.typeId === "decayed:storm_head" && !boolProperty(entity, "decayed:has_target", true))
            return false;
        try {
            if (entity.hasComponent("minecraft:is_sheared"))
                return false;
        }
        catch (error) {
            reportCaughtError("storm_head/source", "if(entity.hasComponent(\"minecraft:is_sheared\" as never))return false at source line 47", error);
        }
        return true;
    }
    return false;
};
export const makeBeamSource = (entity) => { if (!isBeamSource(entity))
    return undefined; const kind = entity.typeId === "decayed:commanded_wither" ? "commanded" : "storm"; return { entity, kind, origin: beamOrigin(entity), direction: beamDirection(entity), maxDistance: kind === "commanded" ? BEAM_CFG.commandedMaxDistance : BEAM_CFG.stormMaxDistance, radius: kind === "commanded" ? BEAM_CFG.commandedRadius : BEAM_CFG.stormRadius, endRadius: kind === "commanded" ? BEAM_CFG.commandedEndRadius : BEAM_CFG.stormEndRadius }; };
export const collectBeamSources = () => { const out = [], seen = new Set(); const add = (entity) => { if (!entity || seen.has(entity.id))
    return; const data = makeBeamSource(entity); if (!data)
    return; seen.add(entity.id); out.push(data); }; for (const entity of cache.stormHeads ?? [])
    add(entity); for (const entity of cache.stormHeadDragons ?? [])
    add(entity); for (const entity of cache.commandedWithers ?? [])
    add(entity); return out; };
export const targetPoint = (entity) => { if (entity.typeId === "minecraft:ender_dragon")
    return entity.location; try {
    const fn = entity.getHeadLocation;
    if (typeof fn === "function")
        return fn.call(entity);
}
catch (error) {
    reportCaughtError("storm_head/source", "const fn=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation;if(typeof fn===\"function\")return fn.call(entity) at source line 56", error);
} return entity.location; };
export const isSurvival = (player) => { try {
    const mode = player.getGameMode();
    return mode === GameMode.Survival || String(mode).toLowerCase().includes("survival");
}
catch (error) {
    reportCaughtError("storm_head/source", "const mode=player.getGameMode();return mode===GameMode.Survival||String(mode).toLowerCase().includes(\"survival\") at source line 57", error);
    return false;
} };
const excludedTypes = new Set(["minecraft:wither", "minecraft:falling_block", "minecraft:item", "minecraft:armor_stand", "decayed:storm_head", "decayed:commanded_wither", "decayed:wither_storm", "decayed:skybox", "misc:dark_sky", "misc:sky", "misc:sky_ambient", "decayed:firework_bundle", "misc:beam", "misc:crystal", "misc:raycast"]);
export const canBeamTarget = (source, target) => { if (!valid(target) || target.id === source.id || excludedTypes.has(target.typeId))
    return false; if (target.typeId === "minecraft:ender_dragon" || hasFamily(target, "wither_storm") || hasFamily(target, "main_wither_storm"))
    return false; try {
    if (target.hasComponent("projectile"))
        return false;
}
catch (error) {
    reportCaughtError("storm_head/source", "check projectile component while filtering beam target", error);
} if (target instanceof Player)
    return isSurvival(target) && !hasTag(source, "symbiont"); if (target.typeId === "decayed:cluster") {
    try {
        return target.getProperty("decayed:pullable") === true && !hasTag(target, "cluster_child") && !hasTag(target, "cluster_glued_child");
    }
    catch (error) {
        reportCaughtError("storm_head/source", "read cluster pullability while filtering beam target", error);
        return false;
    }
} try {
    const component = target.getComponent("item");
    if (component?.itemStack?.hasTag("decayed:command_block_tool"))
        return false;
}
catch (error) {
    reportCaughtError("storm_head/source", "inspect item stack while filtering beam target", error);
} return true; };
export const sourceRotation = (source) => { try {
    return source.getRotation();
}
catch (error) {
    reportCaughtError("storm_head/source", "return source.getRotation() at source line 60", error);
    return { x: 0, y: 0 };
} };

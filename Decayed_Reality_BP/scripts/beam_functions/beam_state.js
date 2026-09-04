import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { Player, system, world } from "@minecraft/server";
import { MOD_ID, valid } from "./beam_filters.js";
const absorbed = new Map();
const beamedUntil = new Map();
const BEAMED_DURATION_TICKS = 20 * 60 * 60;
export const entityMap = new Map();
const setBoolProperty = (entity, id, value) => { try {
    entity.setProperty(`${MOD_ID}:${id}`, value);
}
catch (error) {
    reportCaughtError("beam_functions/beam_state", "entity.setProperty(`${MOD_ID}:${id}`,value) at source line 12", error);
} };
export const setBeamed = (entity, value) => setBoolProperty(entity, "is_beamed", value);
export const setOnBeam = (entity, value) => setBoolProperty(entity, "is_on_beam", value);
export const markAbsorbed = (entity, source, activeIds) => {
    if (!valid(entity) || !valid(source))
        return;
    absorbed.set(entity.id, { entity, source });
    entityMap.set(entity, source);
    activeIds.add(entity.id);
    try {
        entity.setDynamicProperty("headAbsorbId", source.id);
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_state", "entity.setDynamicProperty(\"headAbsorbId\",source.id) at source line 22", error);
    }
    try {
        if (!entity.hasTag("absorbed"))
            entity.addTag("absorbed");
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_state", "if(!entity.hasTag(\"absorbed\"))entity.addTag(\"absorbed\") at source line 23", error);
    }
    if (entity instanceof Player) {
        setOnBeam(entity, true);
        setBeamed(entity, true);
        beamedUntil.set(entity.id, system.currentTick + BEAMED_DURATION_TICKS);
    }
};
export const releaseAbsorbed = (entity) => {
    if (!entity)
        return;
    try {
        entity.setDynamicProperty("headAbsorbId", undefined);
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_state", "entity.setDynamicProperty(\"headAbsorbId\",undefined) at source line 33", error);
    }
    try {
        if (entity.hasTag("absorbed"))
            entity.removeTag("absorbed");
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_state", "if(entity.hasTag(\"absorbed\"))entity.removeTag(\"absorbed\") at source line 34", error);
    }
    if (entity instanceof Player)
        setOnBeam(entity, false);
    try {
        entityMap.delete(entity);
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_state", "entityMap.delete(entity) at source line 36", error);
    }
};
export const cleanupAbsorbed = (activeIds) => {
    for (const [id, rec] of absorbed) {
        if (activeIds.has(id) && valid(rec.entity))
            continue;
        releaseAbsorbed(rec.entity);
        absorbed.delete(id);
    }
    for (const [entity, source] of entityMap) {
        if (valid(entity) && valid(source) && activeIds.has(entity.id))
            continue;
        entityMap.delete(entity);
    }
};
const clearBeamed = (player) => {
    beamedUntil.delete(player.id);
    setOnBeam(player, false);
    setBeamed(player, false);
};
scheduleInterval("beam_functions/beam_state", "visual", () => {
    const tick = system.currentTick, players = world.getAllPlayers(), live = new Set(players.map(player => player.id));
    for (const player of players) {
        const until = beamedUntil.get(player.id);
        if (until !== undefined && tick >= until)
            clearBeamed(player);
    }
    for (const id of [...beamedUntil.keys()])
        if (!live.has(id))
            beamedUntil.delete(id);
}, 200);
try {
    world.afterEvents.entityDie.subscribe(({ deadEntity }) => { if (deadEntity instanceof Player)
        clearBeamed(deadEntity); });
}
catch (error) {
    reportCaughtError("beam_functions/beam_state", "world.afterEvents.entityDie.subscribe(({deadEntity})=>{if(deadEntity instanceof Player)clearBeamed(deadEntity)}) at source line 67", error);
}
try {
    world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => { if (!initialSpawn)
        clearBeamed(player); });
}
catch (error) {
    reportCaughtError("beam_functions/beam_state", "world.afterEvents.playerSpawn.subscribe(({player,initialSpawn})=>{if(!initialSpawn)clearBeamed(player)}) at source line 68", error);
}

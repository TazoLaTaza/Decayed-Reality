import { reportCaughtError } from "../core/diagnostics.js";
import { world } from "@minecraft/server";
import { DEBUG_CFG } from "./config.js";
import { beamRadiusAt } from "./beamController.js";
import { getStormSystemHealth, formatStormSystemHealth } from "./health.js";
import { add, cross, mul, normalize } from "./math.js";
import { collectBeamSources } from "./source.js";
const particle = (player, id, position) => { try {
    player.dimension.spawnParticle(id, position);
}
catch (error) {
    reportCaughtError("storm_head/debug", "player.dimension.spawnParticle(id,position) at source line 9", error);
} };
const basis = (direction) => { const up = Math.abs(direction.y) > .92 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 }, right = normalize(cross(direction, up)); return [right, normalize(cross(right, direction))]; };
const draw = (player) => {
    const sources = collectBeamSources().filter(source => source.entity.dimension.id === player.dimension.id);
    for (const source of sources) {
        const max = Math.min(DEBUG_CFG.renderDistance, source.maxDistance), [right, up] = basis(source.direction);
        particle(player, "minecraft:critical_hit_emitter", source.origin);
        for (let t = 0; t <= max; t += DEBUG_CFG.step) {
            const center = add(source.origin, mul(source.direction, t));
            particle(player, "minecraft:endrod", center);
            if (t > 0 && t % 24 === 0) {
                const radius = beamRadiusAt(source, t);
                for (let i = 0; i < 12; i++) {
                    const a = Math.PI * 2 * i / 12;
                    particle(player, "minecraft:villager_happy", add(center, add(mul(right, Math.cos(a) * radius), mul(up, Math.sin(a) * radius))));
                }
            }
        }
    }
    try {
        player.onScreenDisplay.setActionBar(formatStormSystemHealth(getStormSystemHealth()));
    }
    catch (error) {
        reportCaughtError("storm_head/debug", "player.onScreenDisplay.setActionBar(formatStormSystemHealth(getStormSystemHealth())) at source line 22", error);
    }
};
export const setStormSystemDebug = (player, value) => {
    try {
        if (value && !player.hasTag(DEBUG_CFG.tag))
            player.addTag(DEBUG_CFG.tag);
        else if (!value && player.hasTag(DEBUG_CFG.tag))
            player.removeTag(DEBUG_CFG.tag);
        return player.hasTag(DEBUG_CFG.tag);
    }
    catch (error) {
        reportCaughtError("storm_head/debug", "if(value&&!player.hasTag(DEBUG_CFG.tag))player.addTag(DEBUG_CFG.tag);else if(!value&&player.hasTag(DEBUG_CFG.tag))player.removeTag(DEBUG_CFG at source line 26", error);
        return false;
    }
};
export const tickStormSystemDebug = () => {
    if (world.getAllPlayers().length === 0)
        return;
    for (const player of world.getAllPlayers())
        try {
            if (player.hasTag(DEBUG_CFG.tag))
                draw(player);
        }
        catch (error) {
            reportCaughtError("storm_head/debug", "if(player.hasTag(DEBUG_CFG.tag))draw(player) at source line 31", error);
        }
};

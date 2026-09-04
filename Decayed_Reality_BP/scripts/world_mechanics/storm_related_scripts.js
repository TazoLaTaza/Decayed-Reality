import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { EntityDamageCause, system, world } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { createClusterFromBlock } from "../clusters/displayEntity.js";
const AURA_RADIUS = 15, AURA_INTERVAL = 10, AURA_DURATION = 200, AURA_REFRESH = 80, AURA_AMPLIFIER = 2;
const AURA_EFFECT = "minecraft:health_boost", AURA_ENTER_EVENT = "decayed:decay", AURA_EXIT_EVENT = "decayed:decay_out";
const IGNORED_STORM_VARIANTS = new Set([0, 13, 14, 15]);
const inAura = new Map();
const BITE_PREFIX = "world_mechanics.bite.";
const BITE_DEFAULTS = { enabled: true, radius: 6, scanInterval: 10, damage: 7, damageDelay: 4, damageInterval: 24, stopDelay: 5 };
let biteConfig = { ...BITE_DEFAULTS };
const biteState = new Map();
const IGNORED_VORTEX_BLOCKS = new Set([
    "minecraft:air", "minecraft:water", "minecraft:flowing_water", "minecraft:lava", "minecraft:flowing_lava",
    "minecraft:fire", "minecraft:bedrock", "minecraft:barrier", "minecraft:end_portal_frame", "minecraft:air", "minecraft:cave_air", "minecraft:void_air",
    "minecraft:water", "minecraft:flowing_water",
    "minecraft:lava", "minecraft:flowing_lava",
    "minecraft:fire", "minecraft:bedrock", "minecraft:barrier",
    "minecraft:end_portal_frame", "minecraft:structure_void",
    "minecraft:short_grass", "minecraft:tall_grass", "minecraft:fern", "minecraft:large_fern",
    "minecraft:vines", "minecraft:weeping_vines", "minecraft:twisting_vines", "minecraft:cave_vines", "minecraft:cave_vines_plant",
    "minecraft:dandelion", "minecraft:poppy", "minecraft:blue_orchid", "minecraft:allium",
    "minecraft:azure_bluet", "minecraft:red_tulip", "minecraft:orange_tulip", "minecraft:white_tulip",
    "minecraft:pink_tulip", "minecraft:oxeye_daisy", "minecraft:cornflower", "minecraft:lily_of_the_valley",
    "minecraft:wither_rose", "minecraft:sunflower", "minecraft:lilac", "minecraft:rose_bush", "minecraft:peony",
    "minecraft:red_mushroom", "minecraft:brown_mushroom", "minecraft:red_mushroom_block", "minecraft:brown_mushroom_block", "minecraft:mushroom_stem",
    "minecraft:sugar_cane", "minecraft:bamboo", "minecraft:cactus", "minecraft:kelp", "minecraft:seagrass", "minecraft:tall_seagrass",
    "minecraft:nether_sprouts", "minecraft:crimson_roots", "minecraft:warped_roots", "minecraft:chorus_flower", "minecraft:chorus_plant",
    "minecraft:oak_sapling", "minecraft:spruce_sapling", "minecraft:birch_sapling", "minecraft:jungle_sapling",
    "minecraft:acacia_sapling", "minecraft:dark_oak_sapling", "minecraft:mangrove_propagule", "minecraft:cherry_sapling",
    "minecraft:dead_bush", "minecraft:spore_blossom", "minecraft:hanging_roots", "minecraft:tube_coral", "minecraft:brain_coral", "minecraft:bubble_coral", "minecraft:fire_coral", "minecraft:horn_coral",
    "minecraft:dead_tube_coral", "minecraft:dead_brain_coral", "minecraft:dead_bubble_coral", "minecraft:dead_fire_coral", "minecraft:dead_horn_coral",
    "minecraft:tube_coral_fan", "minecraft:brain_coral_fan", "minecraft:bubble_coral_fan", "minecraft:fire_coral_fan", "minecraft:horn_coral_fan",
    "minecraft:dead_tube_coral_fan", "minecraft:dead_brain_coral_fan", "minecraft:dead_bubble_coral_fan", "minecraft:dead_fire_coral_fan", "minecraft:dead_horn_coral_fan",
    "minecraft:light_block_0", "minecraft:light_block_1", "minecraft:light_block_2", "minecraft:light_block_3",
    "minecraft:light_block_4", "minecraft:light_block_5", "minecraft:light_block_6", "minecraft:light_block_7",
    "minecraft:light_block_8", "minecraft:light_block_9", "minecraft:light_block_10", "minecraft:light_block_11",
    "minecraft:light_block_12", "minecraft:light_block_13", "minecraft:light_block_14", "minecraft:light_block_15"
]);
const VORTEX_DEFAULTS = { blindRate: 8, blindRadius: 40, rageRate: 4, rageRadius: 30, interval: 2, displayChance: 0.15, minimumHeads: 3 };
let vortexConfig = { ...VORTEX_DEFAULTS };
const allBlindByDimension = new Map();
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("world_mechanics/storm_related_scripts", "return !!entity?.isValid at source line 62", error);
    return false;
} };
const clamp = (value, min, max) => value < min ? min : value > max ? max : value;
const clampInt = (value, min, max) => Math.floor(clamp(value, min, max));
const configNumber = (key, fallback, min, max) => {
    const value = Number(Config.get(key, fallback));
    return Number.isFinite(value) ? clamp(value, min, max) : fallback;
};
const getSkinId = (entity) => { try {
    return entity.getComponent("minecraft:skin_id")?.value ?? 0;
}
catch (error) {
    reportCaughtError("world_mechanics/storm_related_scripts", "return entity.getComponent(\"minecraft:skin_id\")?.value??0 at source line 77", error);
    return 0;
} };
const getVariant = (entity) => { try {
    return entity.getComponent("minecraft:variant")?.value ?? 0;
}
catch (error) {
    reportCaughtError("world_mechanics/storm_related_scripts", "return entity.getComponent(\"minecraft:variant\")?.value??0 at source line 80", error);
    return 0;
} };
const hasFamily = (entity, family) => { try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
}
catch (error) {
    reportCaughtError("world_mechanics/storm_related_scripts", "return !!entity.getComponent(\"minecraft:type_family\")?.hasTypeFamily(family) at source line 83", error);
    return false;
} };
const isDamageable = (entity) => { try {
    return !!entity.getComponent("minecraft:health");
}
catch (error) {
    reportCaughtError("world_mechanics/storm_related_scripts", "return !!entity.getComponent(\"minecraft:health\") at source line 86", error);
    return false;
} };
const isSheared = (entity) => {
    try {
        const component = entity.getComponent("minecraft:is_sheared");
        if (!component)
            return false;
        if (typeof component.value === "boolean")
            return component.value;
        if (typeof component.isSheared === "boolean")
            return component.isSheared;
        return true;
    }
    catch (error) {
        reportCaughtError("world_mechanics/storm_related_scripts", "const component=entity.getComponent(\"minecraft:is_sheared\") as unknown as {value?:boolean;isSheared?:boolean}|undefined; if(!component)retur at source line 96", error);
        return false;
    }
};
const triggerEntityEvent = (entity, eventId) => {
    try {
        entity.triggerEvent(eventId);
        return;
    }
    catch (error) {
        reportCaughtError("world_mechanics/storm_related_scripts", "entity.triggerEvent(eventId);return at source line 101", error);
    }
    try {
        entity.runCommand(`event entity @s ${eventId}`);
    }
    catch (error) {
        reportCaughtError("world_mechanics/storm_related_scripts", "entity.runCommand(`event entity @s ${eventId}`) at source line 102", error);
    }
};
const isAuraStormDragon = (dragon) => {
    if (!valid(dragon) || dragon.typeId !== "minecraft:ender_dragon")
        return false;
    const variant = getVariant(dragon), skin = getSkinId(dragon);
    if (IGNORED_STORM_VARIANTS.has(variant) || skin === 10)
        return false;
    try {
        if (dragon.hasTag("s_l") || dragon.hasTag("s_r"))
            return true;
    }
    catch (error) {
        reportCaughtError("world_mechanics/storm_related_scripts", "if(dragon.hasTag(\"s_l\")||dragon.hasTag(\"s_r\"))return true at source line 110", error);
    }
    return skin === 1 || skin === 3 || hasFamily(dragon, "main_wither_storm");
};
const collectAuraSources = () => {
    const sources = [];
    for (const dragon of cache.dragons ?? [])
        if (isAuraStormDragon(dragon))
            sources.push(dragon);
    for (const wither of cache.commandedWithers ?? [])
        if (valid(wither))
            sources.push(wither);
    return sources;
};
const applyAuraEnter = (entity) => {
    try {
        entity.addEffect(AURA_EFFECT, AURA_DURATION, { amplifier: AURA_AMPLIFIER, showParticles: false });
    }
    catch (error) {
        reportCaughtError("world_mechanics/storm_related_scripts", "entity.addEffect(AURA_EFFECT,AURA_DURATION,{amplifier:AURA_AMPLIFIER,showParticles:false}) at source line 124", error);
    }
    triggerEntityEvent(entity, AURA_ENTER_EVENT);
};
const refreshAura = (entity) => { try {
    entity.addEffect(AURA_EFFECT, AURA_DURATION, { amplifier: AURA_AMPLIFIER, showParticles: false });
}
catch (error) {
    reportCaughtError("world_mechanics/storm_related_scripts", "entity.addEffect(AURA_EFFECT,AURA_DURATION,{amplifier:AURA_AMPLIFIER,showParticles:false}) at source line 129", error);
} };
const applyAuraExit = (entity) => {
    try {
        entity.removeEffect(AURA_EFFECT);
    }
    catch (error) {
        reportCaughtError("world_mechanics/storm_related_scripts", "entity.removeEffect(AURA_EFFECT) at source line 133", error);
    }
    triggerEntityEvent(entity, AURA_EXIT_EVENT);
};
const tickDecayAura = () => {
    const sources = collectAuraSources(), tick = system.currentTick;
    if (!sources.length) {
        for (const [id, state] of inAura) {
            if (valid(state.entity))
                applyAuraExit(state.entity);
            inAura.delete(id);
        }
        return;
    }
    const sourceIds = new Set(sources.map(source => source.id));
    const seen = new Map();
    for (const source of sources) {
        let nearby = [];
        try {
            nearby = source.dimension.getEntities({ location: source.location, maxDistance: AURA_RADIUS, excludeTypes: ["minecraft:player"] });
        }
        catch (error) {
            reportCaughtError("world_mechanics/storm_related_scripts", "nearby=source.dimension.getEntities({location:source.location,maxDistance:AURA_RADIUS,excludeTypes:[\"minecraft:player\"]}) at source line 149", error);
            continue;
        }
        for (const entity of nearby) {
            if (!valid(entity) || sourceIds.has(entity.id) || !isDamageable(entity))
                continue;
            seen.set(entity.id, entity);
        }
    }
    for (const [id, entity] of seen) {
        const state = inAura.get(id);
        if (!state) {
            applyAuraEnter(entity);
            inAura.set(id, { entity, nextRefresh: tick + AURA_REFRESH });
            continue;
        }
        state.entity = entity;
        if (tick >= state.nextRefresh) {
            refreshAura(entity);
            state.nextRefresh = tick + AURA_REFRESH;
        }
    }
    for (const [id, state] of inAura) {
        if (seen.has(id))
            continue;
        if (valid(state.entity))
            applyAuraExit(state.entity);
        inAura.delete(id);
    }
};
const reloadBiteConfig = () => {
    biteConfig = {
        enabled: Config.get(`${BITE_PREFIX}enabled`, BITE_DEFAULTS.enabled) !== false,
        radius: configNumber(`${BITE_PREFIX}radius`, BITE_DEFAULTS.radius, 1, 32),
        scanInterval: clampInt(configNumber(`${BITE_PREFIX}scan_interval_ticks`, BITE_DEFAULTS.scanInterval, 1, 20), 1, 20),
        damage: configNumber(`${BITE_PREFIX}damage`, BITE_DEFAULTS.damage, 0, 2048),
        damageDelay: clampInt(configNumber(`${BITE_PREFIX}damage_delay_ticks`, BITE_DEFAULTS.damageDelay, 0, 1200), 0, 1200),
        damageInterval: clampInt(configNumber(`${BITE_PREFIX}damage_interval_ticks`, BITE_DEFAULTS.damageInterval, 1, 1200), 1, 1200),
        stopDelay: clampInt(configNumber(`${BITE_PREFIX}stop_delay_ticks`, BITE_DEFAULTS.stopDelay, 0, 1200), 0, 1200)
    };
};
const isBiteHead = (entity) => valid(entity) && entity.typeId === "minecraft:ender_dragon" && getSkinId(entity) === 10 &&
    (hasFamily(entity, "main_wither_storm") || hasFamily(entity, "wither_storm_head"));
const getBiteTargets = (head) => {
    try {
        return head.dimension.getEntities({
            location: head.location,
            maxDistance: biteConfig.radius,
            excludeFamilies: ["wither_storm"]
        }).filter(entity => valid(entity) && entity.id !== head.id && isDamageable(entity));
    }
    catch (error) {
        reportCaughtError("world_mechanics/storm_related_scripts", "return head.dimension.getEntities({ location:head.location, maxDistance:biteConfig.radius, excludeFamilies:[\"wither_storm\"] }).filter(entity at source line 196", error);
        return [];
    }
};
const damageBiteTargets = (head, targets) => {
    if (biteConfig.damage <= 0)
        return;
    for (const target of targets) {
        if (!valid(target) || hasFamily(target, "wither_storm"))
            continue;
        try {
            target.applyDamage(biteConfig.damage, { cause: EntityDamageCause.wither, damagingEntity: head });
        }
        catch (error) {
            reportCaughtError("world_mechanics/storm_related_scripts", "target.applyDamage(biteConfig.damage,{cause:EntityDamageCause.wither,damagingEntity:head}) at source line 204", error);
        }
    }
};
const stopBite = (state) => {
    if (state.active && valid(state.head))
        triggerEntityEvent(state.head, "biting_stop");
    state.active = false;
    state.nextDamageTick = 0;
};
const processBiteHead = (head, tick) => {
    const targets = getBiteTargets(head);
    let state = biteState.get(head.id);
    if (!state) {
        state = { head, active: false, lastTargetTick: tick, nextDamageTick: 0 };
        biteState.set(head.id, state);
    }
    state.head = head;
    if (!targets.length) {
        if (state.active && tick - state.lastTargetTick >= biteConfig.stopDelay)
            stopBite(state);
        return;
    }
    state.lastTargetTick = tick;
    if (!state.active) {
        state.active = true;
        state.nextDamageTick = tick + biteConfig.damageDelay;
        triggerEntityEvent(head, "biting");
    }
    if (tick >= state.nextDamageTick) {
        damageBiteTargets(head, targets);
        state.nextDamageTick = tick + biteConfig.damageInterval;
    }
};
const tickBiteSystem = () => {
    const tick = system.currentTick;
    if (tick % biteConfig.scanInterval !== 0)
        return;
    if (!biteConfig.enabled) {
        for (const state of biteState.values())
            stopBite(state);
        biteState.clear();
        return;
    }
    const activeIds = new Set();
    for (const dragon of cache.dragons ?? []) {
        if (!isBiteHead(dragon))
            continue;
        activeIds.add(dragon.id);
        processBiteHead(dragon, tick);
    }
    for (const [id, state] of biteState) {
        if (activeIds.has(id) && valid(state.head))
            continue;
        stopBite(state);
        biteState.delete(id);
    }
};
const reloadVortexConfig = () => {
    vortexConfig = {
        blindRate: clampInt(configNumber("beam.vortex.rate_blind", VORTEX_DEFAULTS.blindRate, 0, 160), 0, 160),
        blindRadius: clampInt(configNumber("beam.vortex.rad_blind", VORTEX_DEFAULTS.blindRadius, 4, 128), 4, 128),
        rageRate: clampInt(configNumber("beam.vortex.rate_rage", VORTEX_DEFAULTS.rageRate, 0, 160), 0, 160),
        rageRadius: clampInt(configNumber("beam.vortex.rad_rage", VORTEX_DEFAULTS.rageRadius, 4, 128), 4, 128),
        interval: clampInt(configNumber("beam.vortex.interval", VORTEX_DEFAULTS.interval, 1, 40), 1, 40),
        displayChance: configNumber("beam.vortex.display_chance", VORTEX_DEFAULTS.displayChance, 0, 1),
        minimumHeads: clampInt(configNumber("beam.vortex.min_heads", VORTEX_DEFAULTS.minimumHeads, 1, 12), 1, 12)
    };
};
const runVortex = (dimension, center, rate, radius, focus = null) => {
    for (let index = 0; index < rate; index++) {
        let best = null, bestY = -Infinity;
        for (let attempt = 0; attempt < 2; attempt++) {
            let x, z;
            if (focus && Math.random() < 0.5) {
                const angle = Math.random() * Math.PI * 2, distance = Math.random() * 8;
                x = focus.x + Math.cos(angle) * distance;
                z = focus.z + Math.sin(angle) * distance;
            }
            else {
                const angle = Math.random() * Math.PI * 2, distance = Math.random() * Math.random() * radius;
                x = center.x + Math.cos(angle) * distance;
                z = center.z + Math.sin(angle) * distance;
            }
            try {
                const block = dimension.getBlockFromRay({ x, y: center.y + 20, z }, { x: 0, y: -1, z: 0 }, { maxDistance: 60, includeLiquidBlocks: false, includePassableBlocks: false })?.block;
                if (block && !IGNORED_VORTEX_BLOCKS.has(block.typeId) && block.location.y > bestY) {
                    best = block;
                    bestY = block.location.y;
                }
            }
            catch (error) {
                reportCaughtError("world_mechanics/storm_related_scripts", "const block=dimension.getBlockFromRay({x,y:center.y+20,z},{x:0,y:-1,z:0},{maxDistance:60,includeLiquidBlocks:false,includePassableBlocks:fal at source line 297", error);
            }
        }
        if (!best)
            continue;
        try {
            if (vortexConfig.displayChance > 0 && Math.random() < vortexConfig.displayChance) {
                if (!createClusterFromBlock(best))
                    best.setType("minecraft:air");
            }
            else
                best.setType("minecraft:air");
        }
        catch (error) {
            reportCaughtError("world_mechanics/storm_related_scripts", "if(vortexConfig.displayChance>0&&Math.random()<vortexConfig.displayChance){ if(!createClusterFromBlock(best))best.setType(\"minecraft:air\");  at source line 305", error);
        }
    }
};
const getBeamHeadsByDimension = () => {
    const grouped = new Map();
    const add = (entity) => {
        if (!valid(entity))
            return;
        const id = entity.dimension.id, list = grouped.get(id);
        if (list)
            list.push(entity);
        else
            grouped.set(id, [entity]);
    };
    for (const head of cache.stormHeads ?? [])
        if (head.typeId === "decayed:storm_head")
            add(head);
    for (const dragon of cache.dragons ?? [])
        if (dragon.typeId === "minecraft:ender_dragon" && getSkinId(dragon) === 10)
            add(dragon);
    return grouped;
};
const getMainStormInDimension = (dimensionId) => {
    for (const dragon of cache.dragons ?? []) {
        if (valid(dragon) && dragon.dimension.id === dimensionId && hasFamily(dragon, "main_wither_storm"))
            return dragon;
    }
    return null;
};
const averageHeadLocation = (heads) => {
    let x = 0, y = 0, z = 0;
    for (const head of heads) {
        const location = head.location;
        x += location.x;
        y += location.y;
        z += location.z;
    }
    return { x: x / heads.length, y: y / heads.length, z: z / heads.length };
};
const getPlayerFocus = (players, dimensionId, center, radius) => {
    let count = 0, x = 0, z = 0;
    const radiusSquared = radius * radius;
    for (const player of players) {
        if (!valid(player) || player.dimension.id !== dimensionId)
            continue;
        const location = player.location, dx = location.x - center.x, dz = location.z - center.z;
        if (dx * dx + dz * dz >= radiusSquared)
            continue;
        x += location.x;
        z += location.z;
        count++;
    }
    return count ? { x: x / count, y: center.y, z: z / count } : null;
};
const tickVortexSystem = () => {
    const tick = system.currentTick;
    if (vortexConfig.interval > 1 && tick % vortexConfig.interval !== 0)
        return;
    const players = (cache.players ?? world.getPlayers());
    const grouped = getBeamHeadsByDimension();
    for (const [dimensionId, heads] of grouped) {
        if (heads.length < vortexConfig.minimumHeads) {
            allBlindByDimension.delete(dimensionId);
            continue;
        }
        const allBlind = heads.every(isSheared);
        const mainStorm = getMainStormInDimension(dimensionId);
        let rage = false;
        try {
            rage = mainStorm?.getDynamicProperty("rage_lite_active") === true;
        }
        catch (error) {
            reportCaughtError("world_mechanics/storm_related_scripts", "rage=mainStorm?.getDynamicProperty(\"rage_lite_active\")===true at source line 364", error);
        }
        if (!allBlind && !rage) {
            allBlindByDimension.delete(dimensionId);
            continue;
        }
        const previouslyBlind = allBlindByDimension.get(dimensionId) === true;
        if (allBlind && !previouslyBlind) {
            allBlindByDimension.set(dimensionId, true);
            for (const player of players)
                if (valid(player))
                    try {
                        player.playSound("mob.wither_storm.evolve_important");
                    }
                    catch (error) {
                        reportCaughtError("world_mechanics/storm_related_scripts", "player.playSound(\"mob.wither_storm.evolve_important\") at source line 370", error);
                    }
        }
        else if (!allBlind && previouslyBlind)
            allBlindByDimension.delete(dimensionId);
        const center = mainStorm?.location ?? averageHeadLocation(heads);
        const rate = allBlind ? vortexConfig.blindRate : vortexConfig.rageRate;
        const radius = allBlind ? vortexConfig.blindRadius : vortexConfig.rageRadius;
        runVortex(heads[0].dimension, center, rate, radius, getPlayerFocus(players, dimensionId, center, radius));
    }
};
reloadBiteConfig();
reloadVortexConfig();
scheduleInterval("world_mechanics/storm_related_scripts", "gameplay", reloadBiteConfig, 20);
scheduleInterval("world_mechanics/storm_related_scripts", "gameplay", reloadVortexConfig, 40);
scheduleInterval("world_mechanics/storm_related_scripts", "gameplay", tickDecayAura, AURA_INTERVAL);
scheduleInterval("world_mechanics/storm_related_scripts", "gameplay", tickBiteSystem, 1);
scheduleInterval("world_mechanics/storm_related_scripts", "gameplay", tickVortexSystem, 1);

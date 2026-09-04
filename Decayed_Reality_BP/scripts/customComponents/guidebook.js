import { reportCaughtError } from "../core/diagnostics.js";
import { ItemStack, Player, system, world } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { Config } from "./config.js";
import { getProceduralConfig, invalidateProceduralConfig } from "../procedural/index.js";
import { getTickingConfig, invalidateTickingConfig } from "../ticking/TickingConfig.js";
export const GUIDEBOOK_ID = "decayed:ivor_guide_book";
const GUIDEBOOK_RECEIVED_TAG = "decayed:ivor_guide_book_received";
const SKYBOX_ENABLED_DP = "decayed:skybox_enabled";
const STORM_FOG_ENABLED_DP = "decayed:storm_fog_enabled";
const RENDER_DISTANCE_DP = "decayed:skybox_render_distance";
export const RENDER_DISTANCE_PROPERTY = "decayed:render_distance";
export const SKYBOX_DEFAULTS = { enabled: true, fog: true, renderDistance: 12, minRenderDistance: 8, maxRenderDistance: 76 };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const notify = (player, text) => { try {
    player.onScreenDisplay.setActionBar(`§a${text}§r`);
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "player.onScreenDisplay.setActionBar(`§a${text}§r`) at source line 16", error);
} };
const configNumber = (key, fallback) => { const value = Number(Config.get(key, fallback)); return Number.isFinite(value) ? value : fallback; };
const configBoolean = (key, fallback) => Config.get(key, fallback) !== false;
export const getSkyboxEnabled = (player) => { try {
    const value = player.getDynamicProperty(SKYBOX_ENABLED_DP);
    return typeof value === "boolean" ? value : SKYBOX_DEFAULTS.enabled;
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "const value=player.getDynamicProperty(SKYBOX_ENABLED_DP);return typeof value===\"boolean\"?value:SKYBOX_DEFAULTS.enabled at source line 20", error);
    return SKYBOX_DEFAULTS.enabled;
} };
export const setSkyboxEnabled = (player, enabled) => { try {
    player.setDynamicProperty(SKYBOX_ENABLED_DP, enabled);
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "player.setDynamicProperty(SKYBOX_ENABLED_DP,enabled) at source line 21", error);
} };
export const getStormFogEnabled = (player) => { try {
    const value = player.getDynamicProperty(STORM_FOG_ENABLED_DP);
    return typeof value === "boolean" ? value : SKYBOX_DEFAULTS.fog;
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "const value=player.getDynamicProperty(STORM_FOG_ENABLED_DP);return typeof value===\"boolean\"?value:SKYBOX_DEFAULTS.fog at source line 22", error);
    return SKYBOX_DEFAULTS.fog;
} };
export const setStormFogEnabled = (player, enabled) => { try {
    player.setDynamicProperty(STORM_FOG_ENABLED_DP, enabled);
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "player.setDynamicProperty(STORM_FOG_ENABLED_DP,enabled) at source line 23", error);
} };
export const getSkyboxRenderDistance = (player) => {
    try {
        const value = player.getProperty(RENDER_DISTANCE_PROPERTY);
        if (typeof value === "number" && Number.isFinite(value))
            return clamp(Math.round(value), SKYBOX_DEFAULTS.minRenderDistance, SKYBOX_DEFAULTS.maxRenderDistance);
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "const value=player.getProperty(RENDER_DISTANCE_PROPERTY);if(typeof value===\"number\"&&Number.isFinite(value))return clamp(Math.round(value),S at source line 25", error);
    }
    try {
        const value = player.getDynamicProperty(RENDER_DISTANCE_DP);
        if (typeof value === "number" && Number.isFinite(value))
            return clamp(Math.round(value), SKYBOX_DEFAULTS.minRenderDistance, SKYBOX_DEFAULTS.maxRenderDistance);
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "const value=player.getDynamicProperty(RENDER_DISTANCE_DP);if(typeof value===\"number\"&&Number.isFinite(value))return clamp(Math.round(value), at source line 26", error);
    }
    return SKYBOX_DEFAULTS.renderDistance;
};
export const setSkyboxRenderDistance = (player, value) => { const renderDistance = clamp(Math.round(value), SKYBOX_DEFAULTS.minRenderDistance, SKYBOX_DEFAULTS.maxRenderDistance); try {
    player.setDynamicProperty(RENDER_DISTANCE_DP, renderDistance);
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "player.setDynamicProperty(RENDER_DISTANCE_DP,renderDistance) at source line 29", error);
} try {
    player.setProperty(RENDER_DISTANCE_PROPERTY, renderDistance);
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "player.setProperty(RENDER_DISTANCE_PROPERTY,renderDistance) at source line 29", error);
} };
export const resetSkyboxPreferences = (player) => { try {
    player.setDynamicProperty(SKYBOX_ENABLED_DP, undefined);
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "player.setDynamicProperty(SKYBOX_ENABLED_DP,undefined) at source line 30", error);
} try {
    player.setDynamicProperty(STORM_FOG_ENABLED_DP, undefined);
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "player.setDynamicProperty(STORM_FOG_ENABLED_DP,undefined) at source line 30", error);
} try {
    player.setDynamicProperty(RENDER_DISTANCE_DP, undefined);
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "player.setDynamicProperty(RENDER_DISTANCE_DP,undefined) at source line 30", error);
} try {
    player.setProperty(RENDER_DISTANCE_PROPERTY, SKYBOX_DEFAULTS.renderDistance);
}
catch (error) {
    reportCaughtError("customComponents/guidebook", "player.setProperty(RENDER_DISTANCE_PROPERTY,SKYBOX_DEFAULTS.renderDistance) at source line 30", error);
} };
export const ensureGuidebook = (player) => {
    if (!player?.isValid)
        return;
    try {
        if (player.hasTag(GUIDEBOOK_RECEIVED_TAG))
            return;
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "if(player.hasTag(GUIDEBOOK_RECEIVED_TAG))return at source line 34", error);
    }
    const book = new ItemStack(GUIDEBOOK_ID, 1);
    let delivered = false;
    try {
        const container = player.getComponent("minecraft:inventory")?.container;
        if (container) {
            const leftover = container.addItem(book);
            if (leftover)
                player.dimension.spawnItem(leftover, player.location);
            delivered = true;
        }
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "const container=player.getComponent(\"minecraft:inventory\")?.container;if(container){const leftover=container.addItem(book);if(leftover)playe at source line 37", error);
    }
    if (!delivered)
        try {
            player.dimension.spawnItem(book, player.location);
            delivered = true;
        }
        catch (error) {
            reportCaughtError("customComponents/guidebook", "player.dimension.spawnItem(book,player.location);delivered=true at source line 38", error);
        }
    if (delivered)
        try {
            player.addTag(GUIDEBOOK_RECEIVED_TAG);
        }
        catch (error) {
            reportCaughtError("customComponents/guidebook", "player.addTag(GUIDEBOOK_RECEIVED_TAG) at source line 39", error);
        }
};
const showAbout = async (player) => {
    const form = new ActionFormData().title("§6Ivor's Guide Book§r").body("§fRuntime Systems§r\n\nProcedural growth is an infinite pressure value layered on top of the normal Wither Storm evolution. Higher pressure can maintain thunder, enable terrain destruction, strengthen nearby hostile mobs and intensify environmental feedback. Runtime ticking uses one shared scheduler so these systems do not need independent high-frequency loops.").button("§fBack§r", "textures/guide/back");
    try {
        await form.show(player);
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "await form.show(player) at source line 44", error);
    }
    if (player.isValid)
        void showGuidebook(player);
};
const showSkyboxSettings = async (player) => {
    const form = new ModalFormData().title("§5Storm Skybox & Fog§r").toggle("Custom Wither Storm skybox", { defaultValue: getSkyboxEnabled(player) }).toggle("CWSBP-style storm fog", { defaultValue: getStormFogEnabled(player) }).slider("Skybox render distance", SKYBOX_DEFAULTS.minRenderDistance, SKYBOX_DEFAULTS.maxRenderDistance, { defaultValue: getSkyboxRenderDistance(player), valueStep: 1 }).submitButton("Save");
    let response;
    try {
        response = await form.show(player);
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "response=await form.show(player) at source line 50", error);
        return;
    }
    if (!player.isValid)
        return;
    if (response.canceled) {
        void showGuidebook(player);
        return;
    }
    const values = response.formValues ?? [];
    setSkyboxEnabled(player, typeof values[0] === "boolean" ? values[0] : getSkyboxEnabled(player));
    setStormFogEnabled(player, typeof values[1] === "boolean" ? values[1] : getStormFogEnabled(player));
    setSkyboxRenderDistance(player, typeof values[2] === "number" ? values[2] : getSkyboxRenderDistance(player));
    notify(player, "Storm visual settings saved");
    void showGuidebook(player);
};
const showProceduralSettings = async (player) => {
    Config.ensureOwner(player);
    const cfg = getProceduralConfig();
    const form = new ModalFormData().title("§5Procedural Consequences§r")
        .toggle("Enable procedural consequences", { defaultValue: configBoolean("procedural.enabled", cfg.enabled) })
        .toggle("Permanent thunder near high-level Storms", { defaultValue: configBoolean("procedural.weather.enabled", cfg.weather.enabled) })
        .toggle("Unlock terrain destruction by procedural level", { defaultValue: configBoolean("procedural.destruction.enabled", cfg.destruction.enabled) })
        .toggle("Scale nearby hostile mobs", { defaultValue: configBoolean("procedural.difficulty.enabled", cfg.difficulty.enabled) })
        .toggle("Progressive environmental rumble", { defaultValue: configBoolean("procedural.environment.enabled", cfg.environment.enabled) })
        .slider("Tier base", 8, 2048, { defaultValue: configNumber("procedural.tier_base", cfg.tierBase), valueStep: 8 })
        .slider("Weather threshold", 0, 5000, { defaultValue: configNumber("procedural.weather.threshold", cfg.weather.threshold), valueStep: 10 })
        .slider("Destruction threshold", 0, 10000, { defaultValue: configNumber("procedural.destruction.threshold", cfg.destruction.threshold), valueStep: 10 })
        .slider("Enemy difficulty threshold", 0, 5000, { defaultValue: configNumber("procedural.difficulty.threshold", cfg.difficulty.threshold), valueStep: 10 })
        .submitButton("Save");
    let response;
    try {
        response = await form.show(player);
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "response=await form.show(player) at source line 73", error);
        return;
    }
    if (!player.isValid)
        return;
    if (response.canceled) {
        void showGuidebook(player);
        return;
    }
    const values = response.formValues ?? [];
    Config.set("procedural.enabled", values[0] !== false);
    Config.set("procedural.weather.enabled", values[1] !== false);
    Config.set("procedural.destruction.enabled", values[2] !== false);
    Config.set("procedural.difficulty.enabled", values[3] !== false);
    Config.set("procedural.environment.enabled", values[4] !== false);
    if (typeof values[5] === "number")
        Config.set("procedural.tier_base", Math.round(values[5]));
    if (typeof values[6] === "number")
        Config.set("procedural.weather.threshold", Math.round(values[6]));
    if (typeof values[7] === "number")
        Config.set("procedural.destruction.threshold", Math.round(values[7]));
    if (typeof values[8] === "number")
        Config.set("procedural.difficulty.threshold", Math.round(values[8]));
    invalidateProceduralConfig();
    notify(player, "Procedural settings saved");
    void showGuidebook(player);
};
const showRuntimeSettings = async (player) => {
    Config.ensureOwner(player);
    const cfg = getTickingConfig();
    const form = new ModalFormData().title("§3Ticking & Debug§r")
        .slider("Main Storm tick interval", 1, 20, { defaultValue: configNumber("ticking.main_interval", cfg.mainInterval), valueStep: 1 })
        .slider("Commanded Wither tick interval", 1, 20, { defaultValue: configNumber("ticking.commanded_interval", cfg.commandedInterval), valueStep: 1 })
        .slider("Passive evolution interval (seconds)", 1, 1800, { defaultValue: Math.max(1, Math.round(configNumber("ticking.passive_evolution_interval", cfg.passiveEvolutionInterval) / 20)), valueStep: 1 })
        .toggle("Storm AI updates from shared ticking", { defaultValue: configBoolean("ticking.storm_ai_enabled", cfg.stormAIEnabled) })
        .toggle("Runtime debug logging", { defaultValue: configBoolean("runtime.debug.enabled", false) })
        .submitButton("Save");
    let response;
    try {
        response = await form.show(player);
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "response=await form.show(player) at source line 91", error);
        return;
    }
    if (!player.isValid)
        return;
    if (response.canceled) {
        void showGuidebook(player);
        return;
    }
    const values = response.formValues ?? [];
    if (typeof values[0] === "number")
        Config.set("ticking.main_interval", Math.round(values[0]));
    if (typeof values[1] === "number")
        Config.set("ticking.commanded_interval", Math.round(values[1]));
    if (typeof values[2] === "number")
        Config.set("ticking.passive_evolution_interval", Math.round(values[2]) * 20);
    Config.set("ticking.storm_ai_enabled", values[3] !== false);
    Config.set("runtime.debug.enabled", values[4] === true);
    if (values[4] === true)
        Config.set("runtime.debug.level", "info");
    invalidateTickingConfig();
    notify(player, "Runtime settings saved");
    void showGuidebook(player);
};
const showResetRuntime = async (player) => {
    Config.ensureOwner(player);
    const form = new ActionFormData().title("§cReset Runtime Tuning§r").body("Reset procedural, ticking and runtime-debug overrides to code defaults?").button("§cReset§r").button("§fCancel§r");
    let response;
    try {
        response = await form.show(player);
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "response=await form.show(player) at source line 101", error);
        return;
    }
    if (!player.isValid)
        return;
    if (!response.canceled && response.selection === 0) {
        Config.resetPrefix("procedural.");
        Config.resetPrefix("ticking.");
        Config.resetPrefix("runtime.debug.");
        invalidateProceduralConfig();
        invalidateTickingConfig();
        notify(player, "Runtime tuning reset");
    }
    void showGuidebook(player);
};
const showResetVisuals = async (player) => {
    const form = new ActionFormData().title("§cReset Storm Visuals§r").body("Reset your skybox, fog and render-distance preferences to Decayed Reality defaults?").button("§cReset§r").button("§fCancel§r");
    let response;
    try {
        response = await form.show(player);
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "response=await form.show(player) at source line 109", error);
        return;
    }
    if (!player.isValid)
        return;
    if (!response.canceled && response.selection === 0) {
        resetSkyboxPreferences(player);
        notify(player, "Storm visual settings reset");
    }
    void showGuidebook(player);
};
export const showGuidebook = async (player) => {
    if (!player?.isValid)
        return;
    const form = new ActionFormData().title("§6Decayed Reality v2.5§r\n§fIvor's Guide Book§r").body("Configure client visuals and shared Wither Storm runtime systems.\n\n§7Visual settings are per player. Procedural and ticking settings are world-wide overrides.§r").button("§5Skybox & Storm Fog§r", "textures/guide/settings").button("§dProcedural Consequences§r", "textures/guide/settings").button("§3Ticking & Debug§r", "textures/guide/settings").button("§fHow runtime pressure works§r", "textures/guide/info_lore").button("§cReset runtime tuning§r", "textures/guide/back").button("§cReset visual settings§r", "textures/guide/back").button("§fClose§r");
    let response;
    try {
        response = await form.show(player);
    }
    catch (error) {
        reportCaughtError("customComponents/guidebook", "response=await form.show(player) at source line 116", error);
        return;
    }
    if (!player.isValid || response.canceled)
        return;
    if (response.selection === 0)
        return void showSkyboxSettings(player);
    if (response.selection === 1)
        return void showProceduralSettings(player);
    if (response.selection === 2)
        return void showRuntimeSettings(player);
    if (response.selection === 3)
        return void showAbout(player);
    if (response.selection === 4)
        return void showResetRuntime(player);
    if (response.selection === 5)
        return void showResetVisuals(player);
};
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => { if (!(source instanceof Player) || itemStack?.typeId !== GUIDEBOOK_ID)
    return; system.run(() => void showGuidebook(source)); });
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => { if (initialSpawn)
    system.runTimeout(() => ensureGuidebook(player), 5); });

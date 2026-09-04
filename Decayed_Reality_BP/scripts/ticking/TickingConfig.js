import { system } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
let cached;
let nextRefresh = -1;
const numberValue = (key, fallback, min, max) => { const value = Number(Config.get(key, fallback)); return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback; };
export const getTickingConfig = () => {
    if (cached && system.currentTick < nextRefresh)
        return cached;
    nextRefresh = system.currentTick + 40;
    cached = {
        mainInterval: Math.floor(numberValue("ticking.main_interval", 3, 1, 40)),
        commandedInterval: Math.floor(numberValue("ticking.commanded_interval", 2, 1, 40)),
        passiveEvolutionInterval: Math.floor(numberValue("ticking.passive_evolution_interval", 1440, 20, 72000)),
        stormAIEnabled: Config.get("ticking.storm_ai_enabled", true) !== false
    };
    return cached;
};
export const invalidateTickingConfig = () => { cached = undefined; nextRefresh = -1; };

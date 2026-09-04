import { cache } from "../clusters/cache.js";
import { isActiveMainStorm } from "../clusters/clusterUtils.js";
import { StormAI } from "../systems/stormAI.js";
import { registerTickTask, runtimeLog } from "./TickBus.js";
import { getTickingConfig } from "./TickingConfig.js";
import { cleanupEvolutionState, consumeClustersForMainStorm, passiveEvolutionTick, syncProceduralEvolutionState, tickDevourDamageVortex } from "./WitherStormTick_evolution.js";
let unregister;
const collectMainStorms = () => {
    const out = [];
    for (const storm of cache.dragons ?? [])
        if (isActiveMainStorm(storm))
            out.push(storm);
    return out;
};
export const startMainStormTick = () => {
    if (unregister)
        return;
    unregister = registerTickTask({ id: "main-wither-storm", scope: "MainTick", lane: "critical", priority: 100, interval: () => getTickingConfig().mainInterval, run: ({ tick }) => {
            for (const storm of cache.mainStormDragons ?? [])
                syncProceduralEvolutionState(storm);
            const storms = collectMainStorms(), activeIds = new Set();
            for (const storm of storms) {
                activeIds.add(storm.id);
                if (getTickingConfig().stormAIEnabled)
                    try {
                        StormAI.update(storm);
                    }
                    catch (error) {
                        runtimeLog("MainTick", "warn", "StormAI update failed", { storm: storm.id, error: String(error) });
                    }
                tickDevourDamageVortex(storm);
                passiveEvolutionTick(storm, tick);
            }
            consumeClustersForMainStorm(storms);
            cleanupEvolutionState(activeIds);
        } });
};
export const stopMainStormTick = () => { unregister?.(); unregister = undefined; };
export { feedStorm } from "./WitherStormTick_evolution.js";

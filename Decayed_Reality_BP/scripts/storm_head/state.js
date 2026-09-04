import { reportCaughtError } from "../core/diagnostics.js";
export const headBindings = new Map();
export const carrierStates = new Map();
export const headStates = new Map();
export const headModeOverrides = new Map();
export const explicitHeadTargets = new Map();
export const headAimTargets = new Map();
export const attackTargets = new Map();
export const beamLocks = new Map();
export const escapeCooldowns = new Map();
export const beamForceModes = new Map();
export const outageStates = new Map();
export const metrics = { startedTick: 0, lastTick: 0, tickCount: 0, headCount: 0, sourceCount: 0, lockCount: 0, clusterLockCount: 0 };
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("storm_head/state", "return !!entity?.isValid at source line 26", error);
    return false;
} };
export const clearHeadRuntime = (id) => { headBindings.delete(id); headStates.delete(id); headModeOverrides.delete(id); explicitHeadTargets.delete(id); headAimTargets.delete(id); attackTargets.delete(id); };
export const pruneRuntimeState = (tick) => {
    for (const [id, state] of headStates)
        if (!valid(state.entity) || tick - state.lastSeen > 80)
            clearHeadRuntime(id);
    for (const [id, state] of carrierStates)
        if (tick - state.lastSeen > 80)
            carrierStates.delete(id);
    for (const [id, target] of explicitHeadTargets)
        if (!valid(target))
            explicitHeadTargets.delete(id);
    for (const [id, target] of headAimTargets)
        if (!valid(target))
            headAimTargets.delete(id);
    for (const [id, target] of attackTargets)
        if (!valid(target))
            attackTargets.delete(id);
    for (const [id, state] of outageStates)
        if (!valid(state.entity) || tick - state.lastSeen > 80)
            outageStates.delete(id);
    for (const [id, until] of escapeCooldowns)
        if (tick >= until)
            escapeCooldowns.delete(id);
};

import { reportCaughtError } from "../core/diagnostics.js";
import { system } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { OUTAGE_CFG } from "./config.js";
import { beamForceModes, outageStates } from "./state.js";
import { currentHeads, isSkin10Dragon } from "./source.js";
import { randomInt } from "./math.js";
const valid = (entity) => { try {
    return !!entity?.isValid;
}
catch (error) {
    reportCaughtError("storm_head/availability", "return !!entity?.isValid at source line 10", error);
    return false;
} };
const setProperty = (entity, value) => { try {
    entity.setProperty("decayed:has_beam", value);
}
catch (error) {
    reportCaughtError("storm_head/availability", "entity.setProperty(\"decayed:has_beam\" as never,value) at source line 11", error);
} };
const numberConfig = (key, fallback, min, max) => { const raw = Number(Config.get(`beam.headState.${key}`, fallback)); return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback; };
const boolConfig = (key, fallback) => Config.get(`beam.headState.${key}`, fallback) !== false;
const config = () => {
    const firstMin = Math.floor(numberConfig("first_outage_min_ticks", OUTAGE_CFG.firstMin, 20, 72000)), intervalMin = Math.floor(numberConfig("outage_interval_min_ticks", OUTAGE_CFG.intervalMin, 20, 72000)), durationMin = Math.floor(numberConfig("outage_duration_min_ticks", OUTAGE_CFG.durationMin, 1, 1200));
    return {
        enabled: boolConfig("random_outages", OUTAGE_CFG.enabled),
        firstMin, firstMax: Math.floor(numberConfig("first_outage_max_ticks", OUTAGE_CFG.firstMax, firstMin, 72000)),
        intervalMin, intervalMax: Math.floor(numberConfig("outage_interval_max_ticks", OUTAGE_CFG.intervalMax, intervalMin, 72000)),
        durationMin, durationMax: Math.floor(numberConfig("outage_duration_max_ticks", OUTAGE_CFG.durationMax, durationMin, 1200))
    };
};
export const setBeamForceMode = (source, mode) => {
    if (!valid(source))
        return;
    if (mode === "auto") {
        beamForceModes.delete(source.id);
        setProperty(source, true);
        return;
    }
    beamForceModes.set(source.id, mode);
    setProperty(source, mode === "on");
};
export const getBeamForceMode = (source) => beamForceModes.get(source.id) ?? "auto";
export const tickBeamAvailability = () => {
    if (system.currentTick % OUTAGE_CFG.tickInterval !== 0)
        return;
    const cfg = config(), tick = system.currentTick, alive = new Set();
    for (const head of currentHeads()) {
        if (!valid(head) || !isSkin10Dragon(head))
            continue;
        alive.add(head.id);
        const forced = getBeamForceMode(head);
        if (forced !== "auto") {
            setProperty(head, forced === "on");
            continue;
        }
        let state = outageStates.get(head.id);
        if (!state) {
            state = { entity: head, nextOutage: tick + randomInt(cfg.firstMin, cfg.firstMax), disabledUntil: 0, lastSeen: tick };
            outageStates.set(head.id, state);
        }
        state.entity = head;
        state.lastSeen = tick;
        if (cfg.enabled && tick >= state.nextOutage && tick >= state.disabledUntil) {
            state.disabledUntil = tick + randomInt(cfg.durationMin, cfg.durationMax);
            state.nextOutage = state.disabledUntil + randomInt(cfg.intervalMin, cfg.intervalMax);
        }
        setProperty(head, !cfg.enabled || tick >= state.disabledUntil);
    }
    for (const [id, state] of outageStates)
        if (!alive.has(id)) {
            if (valid(state.entity))
                setProperty(state.entity, false);
            outageStates.delete(id);
        }
};

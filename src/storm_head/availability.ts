import { setDeclaredProperty } from "../core/entityProperties.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { system } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import type { BeamForceMode } from "./config.js";
import { OUTAGE_CFG,BEAM_RUNTIME_TUNING } from "./config.js";
import { beamForceModes, outageStates } from "./state.js";
import { releaseBeamLocksForSource } from "./beamController.js";
import { attackTargets, headAimTargets, explicitHeadTargets, headStates } from "./state.js";
import { currentHeads, isHeadActive, isSkin10Dragon } from "./source.js";
import { randomInt } from "./math.js";

const valid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("storm_head/availability", "return !!entity?.isValid at source line 10", error);
    return false;
  }
};
const beamProperty = (entity: Entity): boolean => {
  try {
    return entity.getProperty("decayed:has_beam" as never) === true;
  } catch (error) {
    reportCaughtError("storm_head/availability", "read beam property", error);
    return false;
  }
};
const supportsBeam = (entity: Entity): boolean =>
  entity.typeId === "decayed:storm_head" || isSkin10Dragon(entity);
const setProperty = (entity: Entity, value: boolean): boolean =>
  supportsBeam(entity) && setDeclaredProperty(entity, "decayed:has_beam", value);
const numberConfig = (key: string, fallback: number, min: number, max: number): number => {
  const raw = Number(Config.get(`beam.headState.${key}`, fallback));
  return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
};
const boolConfig = (key: string, fallback: boolean): boolean =>
  Config.get(`beam.headState.${key}`, fallback) !== false;

const config = () => {
  const firstMin = Math.floor(numberConfig("first_outage_min_ticks", OUTAGE_CFG.firstMin, 20, 72000)),
    intervalMin = Math.floor(numberConfig("outage_interval_min_ticks", OUTAGE_CFG.intervalMin, 20, 72000)),
    durationMin = Math.floor(numberConfig("outage_duration_min_ticks", OUTAGE_CFG.durationMin, 1, 1200));
  return {
    enabled: boolConfig("random_outages", OUTAGE_CFG.enabled),
    firstMin,
    firstMax: Math.floor(numberConfig("first_outage_max_ticks", OUTAGE_CFG.firstMax, firstMin, 72000)),
    intervalMin,
    intervalMax: Math.floor(
      numberConfig("outage_interval_max_ticks", OUTAGE_CFG.intervalMax, intervalMin, 72000),
    ),
    durationMin,
    durationMax: Math.floor(
      numberConfig("outage_duration_max_ticks", OUTAGE_CFG.durationMax, durationMin, 1200),
    ),
  };
};

export const setBeamForceMode = (source: Entity, mode: BeamForceMode): void => {
  if (!valid(source) || !supportsBeam(source)) return;
  if (mode === "auto") {
    beamForceModes.delete(source.id);
    if (!isHeadActive(source)) setProperty(source, false);
    return;
  }
  beamForceModes.set(source.id, mode);
  setProperty(source, mode === "on" && isHeadActive(source));
};
export const getBeamForceMode = (source: Entity): BeamForceMode => beamForceModes.get(source.id) ?? "auto";

export const tickBeamAvailability = (): void => {
  const cfg = config(),
    tick = system.currentTick,
    alive = new Set<string>();
  for (const head of currentHeads()) {
    if (!valid(head) || !supportsBeam(head)) continue;
    alive.add(head.id);
    if (!BEAM_RUNTIME_TUNING.enabled || !isHeadActive(head)) {
      setProperty(head, false);
      releaseBeamLocksForSource(head);
      attackTargets.delete(head.id);
      headAimTargets.delete(head.id);
      explicitHeadTargets.delete(head.id);
      const held = headStates.get(head.id);
      if (held) held.structure = undefined;
      outageStates.delete(head.id);
      continue;
    }
    const forced = getBeamForceMode(head);
    if (forced !== "auto") {
      const enabled = forced === "on";
      let state = outageStates.get(head.id);
      if (!state) {
        state = { entity: head, nextOutage: tick + cfg.firstMin, disabledUntil: 0, lastSeen: tick };
        outageStates.set(head.id, state);
      }
      state.entity = head;
      state.lastSeen = tick;
      if ((state.applied !== enabled || beamProperty(head) !== enabled) && setProperty(head, enabled))
        state.applied = enabled;
      continue;
    }
    let state = outageStates.get(head.id);
    if (!state) {
      state = {
        entity: head,
        nextOutage: tick + randomInt(cfg.firstMin, cfg.firstMax),
        disabledUntil: 0,
        lastSeen: tick,
      };
      outageStates.set(head.id, state);
    }
    state.entity = head;
    state.lastSeen = tick;
    if (cfg.enabled && tick >= state.nextOutage && tick >= state.disabledUntil) {
      state.disabledUntil = tick + randomInt(cfg.durationMin, cfg.durationMax);
      state.nextOutage = state.disabledUntil + randomInt(cfg.intervalMin, cfg.intervalMax);
    }
    const enabled = !cfg.enabled || tick >= state.disabledUntil;
    if ((state.applied !== enabled || beamProperty(head) !== enabled) && setProperty(head, enabled))
      state.applied = enabled;
  }
  for (const [id, state] of outageStates)
    if (!alive.has(id)) {
      if (valid(state.entity)) setProperty(state.entity, false);
      outageStates.delete(id);
    }
};

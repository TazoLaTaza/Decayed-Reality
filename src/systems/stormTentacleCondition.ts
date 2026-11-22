import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import type { Entity } from "@minecraft/server";
export const STORM_A1_MAX_HEALTH = 50,
  SEVER_DURATION_TICKS = 30000,
  REGROW_TICKS = 60;
export const stormA1Condition = (entity: Entity, now = Date.now(), owner = 1) => {
  const until = Number(
      (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(`decayed:a${owner}_sever_until`)) ??
        0,
    ),
    remaining = Math.max(0, until - now),
    regrowing = until > 0 && now >= until && now < until + REGROW_TICKS * 50;
  return {
    severed: remaining > 0,
    regrowing,
    disabled: remaining > 0 || regrowing,
    remaining: regrowing ? Math.ceil((until + REGROW_TICKS * 50 - now) / 50) : Math.ceil(remaining / 50),
    distalScale: remaining > 0 ? 0 : regrowing ? Math.min(1, (now - until) / 2000) : 1,
    until,
  };
};
export const stormA1CombatDisabled = (entity: Entity, owner = 1) =>
  stormA1Condition(entity, Date.now(), owner).disabled;

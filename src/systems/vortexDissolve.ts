import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { isSeveredStormBody } from "./stormMotionOwnership.js";

const PROPERTY = "decayed:vortex_dissolve";
const MIN_VALUE = 1;
const MAX_VALUE = 9;
const STEP_INTERVAL = 10; // 0.5 s at 20 TPS; 1 -> 9 completes in about four seconds.

const deathDissolving = new WeakSet<Entity>();
const valid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("systems/vortexDissolve", "return !!entity?.isValid at source line 13", error);
    return false;
  }
};
const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

const healthValue = (entity: Entity): number | undefined => {
  try {
    const health = entity.getComponent("minecraft:health");
    return typeof health?.currentValue === "number" ? health.currentValue : undefined;
  } catch (error) {
    reportCaughtError(
      "systems/vortexDissolve",
      'const health=entity.getComponent("minecraft:health"); return typeof health?.currentValue==="number"?health.currentValue:undefined; at source line 20',
      error,
    );
    return undefined;
  }
};

const componentValue = (entity: Entity, id: "minecraft:skin_id" | "minecraft:variant"): number => {
  try {
    return Number(entity.getComponent(id)?.value ?? 0);
  } catch (error) {
    reportCaughtError(
      "systems/vortexDissolve",
      "return Number(entity.getComponent(id)?.value??0) at source line 24",
      error,
    );
    return 0;
  }
};

const hasFamily = (entity: Entity, family: string): boolean => {
  try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
  } catch (error) {
    reportCaughtError(
      "systems/vortexDissolve",
      'return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family) at source line 28',
      error,
    );
    return false;
  }
};

const currentValue = (entity: Entity): number => {
  try {
    const value = entity.getProperty(PROPERTY as never);
    return typeof value === "number" && Number.isFinite(value)
      ? clamp(Math.round(value), MIN_VALUE, MAX_VALUE)
      : MIN_VALUE;
  } catch (error) {
    reportCaughtError(
      "systems/vortexDissolve",
      'const value=entity.getProperty(PROPERTY as never); return typeof value==="number"&&Number.isFinite(value)?clamp(Math.round(value),MIN_VALUE, at source line 35',
      error,
    );
    return MIN_VALUE;
  }
};

const setValue = (entity: Entity, value: number): void => {
  if (!valid(entity)) return;
  try {
    (countRuntimeOperation("propertyWrites"),
      entity.setProperty(PROPERTY as never, clamp(Math.round(value), MIN_VALUE, MAX_VALUE) as never));
  } catch (error) {
    reportCaughtError(
      "systems/vortexDissolve",
      "entity.setProperty(PROPERTY as never,clamp(Math.round(value),MIN_VALUE,MAX_VALUE) as never) at source line 40",
      error,
    );
  }
};

/** Only the central rendered Storm body owns the debris vortex. Heads and severed bodies never dissolve it. */
const eligible = (entity: Entity): boolean => {
  if (!valid(entity) || entity.typeId !== "minecraft:ender_dragon" || isSeveredStormBody(entity))
    return false;
  const data = cache.stormDragonDataById?.get(entity.id);
  if (data?.isHead || componentValue(entity, "minecraft:skin_id") === 10) return false;
  if (data && !data.isMainStorm && !hasFamily(entity, "main_wither_storm")) return false;
  if (!data && !hasFamily(entity, "main_wither_storm")) return false;
  const skin = componentValue(entity, "minecraft:skin_id");
  return skin === 1 || skin === 2 || skin === 3;
};

/** Move a living/fake-dead Storm one opacity texture at a time. */
const stepToward = (entity: Entity, target: number): void => {
  const current = currentValue(entity);
  if (current === target) return;
  setValue(entity, current < target ? current + 1 : current - 1);
};

/**
 * Death can remove a Storm from the centralized cache before all fade steps finish.
 * Capture the dying entity once and schedule the remaining property levels directly on it;
 * the Ender Dragon's existing ten-second death animation keeps the rendered body around long
 * enough for vortex_1 -> vortex_9 to complete.
 */
const beginDeathDissolve = (entity: Entity): void => {
  if (!eligible(entity) || deathDissolving.has(entity)) return;
  deathDissolving.add(entity);

  const start = currentValue(entity);
  if (start >= MAX_VALUE) {
    deathDissolving.delete(entity);
    return;
  }

  for (let value = start + 1; value <= MAX_VALUE; value++) {
    const delay = (value - start - 1) * STEP_INTERVAL;
    deferTimeout(
      "systems/vortexDissolve",
      "gameplay",
      () => {
        if (valid(entity)) setValue(entity, value);
        if (value === MAX_VALUE) deathDissolving.delete(entity);
      },
      delay,
    );
  }
};

/**
 * Normal alive Storm: property returns to 1 (fully visible).
 * Fake-dead center (skin 2): fades to 9 and reverses after revival.
 * Actually killed Storm: starts a dedicated scheduled dissolve so cache removal cannot interrupt it.
 */
export const updateVortexDissolve = (storm: Entity): void => {
  if (!eligible(storm) || deathDissolving.has(storm)) return;
  const health = healthValue(storm);
  if (health !== undefined && health <= 0) {
    beginDeathDissolve(storm);
    return;
  }
  const target = componentValue(storm, "minecraft:skin_id") === 2 ? MAX_VALUE : MIN_VALUE;
  stepToward(storm, target);
};

// Health-change fires as the body reaches zero HP, before relying on the later death callback/cache state.
world.afterEvents.entityHealthChanged.subscribe(
  profileCallback(
    "systems/vortexDissolve/event:EntityHealthChangedAfterEventSignal",
    ({ entity, newValue }) => {
      if (newValue > 0) return;
      try {
        beginDeathDissolve(entity);
      } catch (error) {
        reportCaughtError("systems/vortexDissolve", "beginDeathDissolve(entity) at source line 99", error);
      }
    },
  ),
);

// Keep entityDie as a fallback for kill paths that do not produce a normal health transition.
world.afterEvents.entityDie.subscribe(
  profileCallback("systems/vortexDissolve/event:EntityDieAfterEventSignal", ({ deadEntity }) => {
    try {
      beginDeathDissolve(deadEntity);
    } catch (error) {
      reportCaughtError("systems/vortexDissolve", "beginDeathDissolve(deadEntity) at source line 104", error);
    }
  }),
);

scheduleInterval(
  "systems/vortexDissolve",
  "visual",
  () => {
    for (const storm of cache.dragons ?? []) {
      try {
        updateVortexDissolve(storm);
      } catch (error) {
        reportCaughtError("systems/vortexDissolve", "updateVortexDissolve(storm) at source line 109", error);
      }
    }
  },
  STEP_INTERVAL,
);

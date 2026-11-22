import type {Entity} from "@minecraft/server";
import {world} from "@minecraft/server";
import {gameplayTick} from "../core/GameplayClock.js";
import {countRuntimeOperation} from "../core/RuntimePerformance.js";
import {headBindings} from "../storm_head/state.js";
import {cache} from "../clusters/cache.js";
export const STORM_SKULL_CYCLE = { period: 18000, slowDuration: 3600, slowCooldown: 200 } as const;
const starts = new WeakMap<Entity, number>(),
  key = "decayed:skull_cycle_started";
export const stormSkullSlowMode = (head: Entity): boolean => {
  if (head.typeId !== "minecraft:ender_dragon" || head.getComponent("minecraft:skin_id")?.value !== 10)
    return false;
  const id = headBindings.get(head.id);
  if (!id) return false;
  const owner = cache.mainStormDragons?.find((body) => body.id === id && body.isValid) ?? world.getEntity(id);
  if (!owner?.isValid) return false;
  const now = gameplayTick();
  let start = starts.get(owner);
  if (start === undefined) {
    countRuntimeOperation("dynamicReads");
    const saved = owner.getDynamicProperty(key);
    start =
      typeof saved === "number" && Number.isSafeInteger(saved) && saved >= 0 && saved <= now ? saved : now;
    if (start !== saved) {
      countRuntimeOperation("dynamicWrites");
      owner.setDynamicProperty(key, start);
    }
    starts.set(owner, start);
  }
  const elapsed = now - start;
  return (
    elapsed >= STORM_SKULL_CYCLE.period && elapsed % STORM_SKULL_CYCLE.period < STORM_SKULL_CYCLE.slowDuration
  );
};

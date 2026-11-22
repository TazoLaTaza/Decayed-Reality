import {system} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {Config} from "../customComponents/config.js";
import {isStormHuntEligible} from "./stormHuntEligibility.js";
import {onStormReloadCleanup} from "../core/stormReloadGuard.js";
import {scheduleInterval} from "../core/Scheduler.js";
import {reportCaughtError} from "../core/diagnostics.js";
type Pursuit = {
  storm: Entity;
  until: number;
  phase: unknown;
  dimension: string;
  shots: Map<string, number>;
};
const active = new Map<string, Pursuit>(),
  cooldowns = new Map<string, number>();
const number = (key: string, fallback: number, min: number, max: number) => {
  const n = Number(Config.get("stormBehavior.pursuit." + key, fallback));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
export const pursuitActive = (id: string): boolean => {
  const state = active.get(id);
  if (!state) return false;
  if (
    system.currentTick >= state.until ||
    !state.storm.isValid ||
    !isStormHuntEligible(state.storm) ||
    Number(state.storm.getProperty("decayed:death") ?? 0) > 0 ||
    state.storm.dimension.id !== state.dimension ||
    state.storm.getProperty("decayed:storm_phases") !== state.phase
  ) {
    active.delete(id);
    return false;
  }
  return true;
};
export const pursuitSpeed = (storm: Entity): number =>
  pursuitActive(storm.id) ? number("speed_multiplier", 1.6, 1, 2.5) : 1;
export const startStormPursuit = (storm: Entity): boolean => {
  if (
    !storm.isValid ||
    !isStormHuntEligible(storm) ||
    (storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
    Number(storm.getProperty("decayed:death") ?? 0) > 0 ||
    pursuitActive(storm.id) ||
    active.size >= 16
  )
    return false;
  active.set(storm.id, {
    storm,
    until: system.currentTick + 300,
    phase: storm.getProperty("decayed:storm_phases"),
    dimension: storm.dimension.id,
    shots: new Map(),
  });
  cooldowns.set(storm.id, system.currentTick + number("cooldown_ticks", 1200, 300, 24000));
  return true;
};
export const pursuitShotDue = (owner: string, head: string): boolean => {
  const state = active.get(owner);
  if (!state || !pursuitActive(owner) || (state.shots.get(head) ?? -Infinity) > system.currentTick)
    return false;
  state.shots.set(head, system.currentTick + 20);
  return true;
};
export const pursuitShotAllowed = (owner: string, head: string): boolean => {
  const state = active.get(owner);
  return !state || !pursuitActive(owner) || (state.shots.get(head) ?? -Infinity) <= system.currentTick;
};
export const pursuitDiagnostics = () => ({
  active: [...active].map(([id, s]) => ({
    id,
    remainingTicks: Math.max(0, s.until - system.currentTick),
    heads: s.shots.size,
  })),
  durationTicks: 300,
  shotIntervalTicks: 20,
});
scheduleInterval(
  "storm/pursuit",
  "gameplay",
  () => {
    for (const [id, s] of active)
      if (
        !s.storm.isValid ||
        !isStormHuntEligible(s.storm) ||
        system.currentTick >= s.until ||
        (s.storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
        Number(s.storm.getProperty("decayed:death") ?? 0) > 0 ||
        s.storm.dimension.id !== s.dimension ||
        s.storm.getProperty("decayed:storm_phases") !== s.phase
      )
        active.delete(id);
    const hosts = cache.mainStormDragons.slice(0, 16),
      ids = new Set(hosts.map((s) => s.id));
    for (const id of cooldowns.keys()) if (!ids.has(id) && !active.has(id)) cooldowns.delete(id);
    if (Config.get<boolean>("stormBehavior.pursuit.random_enabled", true) === false) return;
    for (const storm of hosts)
      try {
        if (
          !pursuitActive(storm.id) &&
          system.currentTick >= (cooldowns.get(storm.id) ?? 0) &&
          Math.random() < number("chance_per_second", 0.015, 0, 0.2)
        )
          startStormPursuit(storm);
      } catch (error) {
        reportCaughtError("storm/pursuit", "random activation", error, { cooldownTicks: 100 });
      }
  },
  20,
);
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    active.delete(id);
    cooldowns.delete(id);
  }
});

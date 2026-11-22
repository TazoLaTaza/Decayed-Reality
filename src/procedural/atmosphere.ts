import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { MolangVariableMap,system } from "@minecraft/server";
import type { Entity,Player,Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { addSicknessExposure } from "../biology/sickness.js";
import { pulseDecadenceNodes,requestCorruptionSurge,setDecadenceAtmosphereQuietUntil } from "../decadence/runtime.js";
import {gameplayTick} from "../core/GameplayClock.js";
import { countRuntimeOperation,setRuntimeGauge } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { runtimeLog } from "../ticking/TickBus.js";

export const PROCEDURAL_MILESTONES = {
  sickening_wind: 1000,
  gravity_scars: 2500,
  miasma: 5000,
  acid_rain: 10000,
  corruption_surge: 20000,
} as const;
export type ProceduralMilestone = keyof typeof PROCEDURAL_MILESTONES;
type AtmosphereEvent = ProceduralMilestone | "heartbeat" | "shadow_front" | "predatory_silence";
type AtmosphereState = {
  storm: Entity;
  level: number;
  mask: number;
  next: number[];
  eventCursor: number;
  playerCursor: number;
  rainCursor: number;
  quietUntil: number;
  releaseAt: number;
};
const SCOPE = "procedural/atmosphere",
  MILESTONE_DP = "decayed:procedural_milestones_v1",
  RADIUS = 512,
  MAX_EMITTERS = 8;
const states = new Map<string, AtmosphereState>(),
  milestones = Object.keys(PROCEDURAL_MILESTONES) as ProceduralMilestone[];
const events: AtmosphereEvent[] = [...milestones, "heartbeat", "shadow_front", "predatory_silence"];
const intervals = [200, 240, 320, 100, 1200, 1000, 1000, 2400];
const rainByPlayer = new Map<string, { visualAt: number; doseAt: number; soundAt: number }>();
const RAIN_HEIGHT = 24,
  RAIN_REFRESH_TICKS = 60,
  RAIN_DOSE_TICKS = 100,
  RAIN_SOUND_TICKS = 120;
let stormCursor = 0,
  budgetTick = -1,
  remaining = MAX_EMITTERS;
const playerEmitters = new Map<string, number>();
const enabled = (key: string): boolean => Config.get<boolean>(key, true) !== false;
const distanceSquared = (a: Vector3, b: Vector3): number =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
export const proceduralMilestoneThreshold = (name: ProceduralMilestone): number => {
  const value = Number(Config.get(`procedural.milestones.${name}.threshold`, PROCEDURAL_MILESTONES[name]));
  return Number.isFinite(value)
    ? Math.max(1, Math.min(1000000000, Math.floor(value)))
    : PROCEDURAL_MILESTONES[name];
};
export const isProceduralMilestone = (name: string): name is ProceduralMilestone =>
  Object.prototype.hasOwnProperty.call(PROCEDURAL_MILESTONES, name);
const stateFor = (storm: Entity, level: number): AtmosphereState => {
  let state = states.get(storm.id);
  if (!state) {
    const raw = (countRuntimeOperation("dynamicReads"), storm.getDynamicProperty(MILESTONE_DP));
    state = {
      storm,
      level,
      mask: typeof raw === "number" && Number.isInteger(raw) && raw >= 0 ? raw & 31 : 0,
      next: events.map(() => 0),
      eventCursor: 0,
      playerCursor: 0,
      rainCursor: 0,
      quietUntil: 0,
      releaseAt: 0,
    };
    states.set(storm.id, state);
  }
  state.storm = storm;
  state.level = level;
  return state;
};
export const updateProceduralAtmosphere = (
  storm: Entity,
  level: number,
  active: boolean,
  tick: number,
): void => {
  if (!active || !enabled("procedural.enabled") || !enabled("procedural.milestones.enabled")) {
    states.delete(storm.id);
    return;
  }
  const state = stateFor(storm, level);
  let mask = state.mask;
  for (let i = 0; i < milestones.length; i++)
    if (level >= proceduralMilestoneThreshold(milestones[i]) && !(mask & (1 << i))) {
      mask |= 1 << i;
      state.next[i] = tick;
      runtimeLog("Procedural", "info", "milestone activated", {
        storm: storm.id,
        milestone: milestones[i],
        level,
      });
    }
  if (mask !== state.mask) {
    (countRuntimeOperation("dynamicWrites"), storm.setDynamicProperty(MILESTONE_DP, mask));
    state.mask = mask;
  }
};
export const forgetProceduralAtmosphere = (storm: Entity): void => {
  states.delete(storm.id);
  (countRuntimeOperation("dynamicWrites"), storm.setDynamicProperty(MILESTONE_DP, undefined));
};
export const retainProceduralAtmosphere = (present: ReadonlySet<string>): void => {
  for (const id of states.keys()) if (!present.has(id)) states.delete(id);
};
export const isProceduralAtmosphereQuiet = (storm: Entity, tick: number): boolean =>
  (states.get(storm.id)?.quietUntil ?? 0) > tick;
export const proceduralMilestoneStatus = (storm: Entity): string => {
  const raw = storm.getDynamicProperty(MILESTONE_DP),
    mask = typeof raw === "number" ? raw : 0;
  return milestones
    .map((name, i) => `${name}=${proceduralMilestoneThreshold(name)}${mask & (1 << i) ? " (activated)" : ""}`)
    .join(", ");
};
const allowed = (name: AtmosphereEvent, level: number): boolean => {
  if (!enabled("procedural.enabled") || !enabled("procedural.milestones.enabled")) return false;
  if (isProceduralMilestone(name))
    return (
      level >= proceduralMilestoneThreshold(name) &&
      (name !== "miasma" || enabled("procedural.milestones.vortices")) &&
      (name !== "acid_rain" || enabled("procedural.milestones.acid_rain"))
    );
  const gate = name === "shadow_front" ? "miasma" : "corruption_surge";
  return (
    enabled("procedural.milestones.atmosphere") &&
    enabled(`procedural.atmosphere.${name}`) &&
    level >= proceduralMilestoneThreshold(gate)
  );
};
export const isProceduralMilestoneActive = (storm: Entity, name: ProceduralMilestone): boolean =>
  allowed(name, states.get(storm.id)?.level ?? 0);
const refreshBudget = (tick: number): void => {
  if (tick !== budgetTick) {
    budgetTick = tick;
    remaining = MAX_EMITTERS;
    playerEmitters.clear();
  }
};
const emit = (player: Player, name: string, location: Vector3, variables: MolangVariableMap): boolean => {
  if (
    remaining <= 0 ||
    (playerEmitters.get(player.id) ?? 0) >= 3 ||
    location.y < player.dimension.heightRange.min ||
    location.y >= player.dimension.heightRange.max ||
    distanceSquared(location, player.location) > 128 * 128
  )
    return false;
  if (!player.dimension.isChunkLoaded(location)) return false;
  remaining--;
  playerEmitters.set(player.id, (playerEmitters.get(player.id) ?? 0) + 1);
  player.spawnParticle(`decayed:procedural_${name}`, location, variables);
  return true;
};
const sound = (player: Player, storm: Entity, name = "ambient.world.rumble", volume = 0.28): void => {
  player.playSound(name, { location: storm.location, volume, pitch: 0.65 });
};
const eventForPlayer = (state: AtmosphereState, player: Player, name: AtmosphereEvent): void => {
  const origin = player.location,
    storm = state.storm,
    dx = storm.location.x - origin.x,
    dz = storm.location.z - origin.z,
    length = Math.max(1, Math.hypot(dx, dz));
  const variables = new MolangVariableMap();
  variables.setVector3("variable.storm_direction", { x: dx / length, y: 0, z: dz / length });
  const near = { x: origin.x + (dx / length) * 8, y: origin.y + 0.2, z: origin.z + (dz / length) * 8 };
  if (name === "sickening_wind") {
    if (emit(player, "sickness_wind", near, variables)) {
      addSicknessExposure(player, 0.4, "sickening_wind", storm);
      sound(player, storm, "ambient.world.rumble", 0.12);
    }
  } else if (name === "gravity_scars") emit(player, "gravity_dust", near, variables);
  else if (name === "miasma") {
    emit(player, "miasma_cloud", { ...near, y: near.y + 5 }, variables);
  } else if (name === "acid_rain") {
    const key = player.id + ":" + player.dimension.id;
    let rain = rainByPlayer.get(key);
    if (!rain || budgetTick >= rain.visualAt) {
      if (
        !emit(
          player,
          "acid_rain",
          { ...origin, y: Math.min(player.dimension.heightRange.max - RAIN_HEIGHT - 2, origin.y) },
          variables,
        )
      )
        return;
      if (!rain) {
        rain = { visualAt: 0, doseAt: 0, soundAt: 0 };
        rainByPlayer.set(key, rain);
      }
      rain.visualAt = budgetTick + RAIN_REFRESH_TICKS;
    }
    if (budgetTick >= rain.doseAt) {
      rain.doseAt = budgetTick + RAIN_DOSE_TICKS;
      addSicknessExposure(player, 0.6, "acid_rain", storm);
      emit(player, "acid_splash", near, variables);
    }
    if (budgetTick >= rain.soundAt) {
      rain.soundAt = budgetTick + RAIN_SOUND_TICKS;
      player.playSound("ambience.procedural_acid_rain", { volume: 0.42 });
    }
  } else if (name === "corruption_surge" || name === "heartbeat") {
    emit(player, "pressure_wave", near, variables);
    sound(player, storm);
    if (name === "heartbeat") player.runCommand("camerashake add @s 0.08 0.6 positional");
  } else if (name === "shadow_front") emit(player, "shadow_cloud", { ...near, y: origin.y + 24 }, variables);
};
const runEvent = (state: AtmosphereState, name: AtmosphereEvent, tick: number): boolean => {
  const storm = state.storm,
    players = cache.players;
  let delivered = false;
  for (let visited = 0; visited < Math.min(players.length, 4) && remaining > 0; visited++) {
    const cursor = name === "acid_rain" ? state.rainCursor++ : state.playerCursor++;
    const player = players[cursor % players.length];
    try {
      if (
        !player?.isValid ||
        player.dimension.id !== storm.dimension.id ||
        distanceSquared(player.location, storm.location) > RADIUS * RADIUS
      )
        continue;
      delivered = true;
      if (name !== "predatory_silence") eventForPlayer(state, player, name);
    } catch (error) {
      reportCaughtError(SCOPE, "local environmental cue", error, { cooldownTicks: 200 });
    }
  }
  if (!delivered) return false;
  if (name === "corruption_surge") requestCorruptionSurge(storm.dimension.id, storm.location, RADIUS, 200);
  if (name === "corruption_surge" || name === "heartbeat")
    pulseDecadenceNodes(storm.dimension.id, storm.location, RADIUS);
  if (name === "predatory_silence") {
    state.quietUntil = tick + 100;
    state.releaseAt = tick + 100;
    setDecadenceAtmosphereQuietUntil(gameplayTick() + 100);
  }
  return true;
};
export const forceProceduralEvent = (
  storm: Entity,
  name: ProceduralMilestone,
  tick = system.currentTick,
): boolean => {
  refreshBudget(tick);
  return runEvent(stateFor(storm, states.get(storm.id)?.level ?? 0), name, tick);
};
export const tickProceduralAtmosphere = (tick = system.currentTick): void => {
  refreshBudget(tick);
  setRuntimeGauge(SCOPE, "retainedEntries", states.size);
  if (!enabled("procedural.enabled") || !enabled("procedural.milestones.enabled")) return;
  if (tick % 200 === 0) {
    const present = new Set(
      cache.players.filter((player) => player.isValid).map((player) => player.id + ":" + player.dimension.id),
    );
    for (const key of rainByPlayer.keys()) if (!present.has(key)) rainByPlayer.delete(key);
  }
  const current = [...states.values()];
  for (let visited = 0; visited < Math.min(2, current.length) && remaining > 0; visited++) {
    const state = current[stormCursor++ % current.length];
    if (!state.storm.isValid) {
      states.delete(state.storm.id);
      continue;
    }
    try {
      if (allowed("acid_rain", state.level)) runEvent(state, "acid_rain", tick);
      if (state.quietUntil > tick) continue;
      if (state.releaseAt) {
        state.releaseAt = 0;
        runEvent(state, "heartbeat", tick);
        continue;
      }
      for (let i = 0; i < events.length; i++) {
        const index = state.eventCursor++ % events.length,
          name = events[index];
        if (name === "acid_rain" || tick < state.next[index] || !allowed(name, state.level)) continue;
        state.next[index] = tick + intervals[index];
        runEvent(state, name, tick);
        break;
      }
    } catch (error) {
      reportCaughtError(SCOPE, "scheduled environmental event", error, { cooldownTicks: 200 });
    }
  }
};
onStormReloadCleanup((ids) => {
  for (const id of ids) states.delete(id);
});

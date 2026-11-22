import {world,system} from "@minecraft/server";
import type {Entity,Vector3} from "@minecraft/server";
import {Config} from "../customComponents/config.js";
import {registerTickTask} from "../ticking/TickBus.js";
import {countRuntimeOperation} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
type Form = "devour" | "severed_left" | "severed_right";
type Body = {
  storm: Entity;
  form: Form;
  dimension: string;
  active: boolean;
  nearest: number;
  checked: number;
};
const bodies = new Map<string, Body>();
let players = new Map<string, Vector3[]>(),
  sampled = -1;
export const TENTACLE_PROXIMITY = {
  interval: 20,
  devour: { activation: 100, deactivation: 120 },
  severed: { activation: 64, deactivation: 80 },
  graceTicks: 40,
};
const metrics = {
  evaluations: 0,
  playerQueries: 0,
  activations: 0,
  deactivations: 0,
  invalidConfigurations: 0,
  lastMs: 0,
  totalMs: 0,
  maxMs: 0,
};
const number = (key: string, fallback: number, min: number, max: number) => {
  const value = Config.get<unknown>("tentacles.proximity." + key, fallback);
  return typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : fallback;
};
const settings = () => {
  TENTACLE_PROXIMITY.interval = number("interval_ticks", 20, 10, 20);
  for (const [form, activation, deactivation] of [
    ["devour", 100, 120],
    ["severed", 64, 80],
  ] as const) {
    const enter = number(form + "_activation_radius", activation, 1, 512),
      leave = number(form + "_deactivation_radius", deactivation, 2, 1024),
      valid = leave > enter;
    if (!valid) metrics.invalidConfigurations++;
    TENTACLE_PROXIMITY[form] = {
      activation: valid ? enter : activation,
      deactivation: valid ? leave : deactivation,
    };
  }
};
const evaluate = (body: Body) => {
  if (!body.storm.isValid) return;
  const origin = body.storm.location,
    dimension = body.storm.dimension.id;
  let nearest = Infinity;
  for (const p of players.get(dimension) ?? []) {
    const distance = (p.x - origin.x) ** 2 + (p.y - origin.y) ** 2 + (p.z - origin.z) ** 2;
    if (distance < nearest) nearest = distance;
  }
  if (body.dimension !== dimension) {
    body.active = false;
    body.dimension = dimension;
  }
  const ranges = TENTACLE_PROXIMITY[body.form === "devour" ? "devour" : "severed"],
    radius = body.active ? ranges.deactivation : ranges.activation,
    active = nearest <= radius * radius;
  if (active !== body.active) {
    if (active) metrics.activations++;
    else metrics.deactivations++;
  }
  body.active = active;
  body.nearest = Math.sqrt(nearest);
  body.checked = system.currentTick;
  metrics.evaluations++;
};
export const refreshStormTentacleProximity = () => {
  if (!bodies.size) return;
  const started = Date.now();
  settings();
  const snapshot = new Map<string, Vector3[]>();
  countRuntimeOperation("entityQueries");
  metrics.playerQueries++;
  for (const player of world.getAllPlayers())
    try {
      if (!player.isValid) continue;
      const p = player.location;
      if (!Number.isFinite(p.x + p.y + p.z)) continue;
      const dimension = player.dimension.id,
        list = snapshot.get(dimension) ?? [];
      list.push({ ...p });
      snapshot.set(dimension, list);
    } catch (error) {
      reportCaughtError("stormTentacleProximity", "sample valid player", error, { cooldownTicks: 100 });
    }
  players = snapshot;
  sampled = system.currentTick;
  for (const body of bodies.values())
    try {
      evaluate(body);
    } catch (error) {
      body.active = false;
      reportCaughtError("stormTentacleProximity", "evaluate loaded body", error, { cooldownTicks: 100 });
    }
  metrics.lastMs = Date.now() - started;
  metrics.totalMs += metrics.lastMs;
  metrics.maxMs = Math.max(metrics.maxMs, metrics.lastMs);
};
export const trackStormTentacleProximity = (storm: Entity, form: Form) => {
  let body = bodies.get(storm.id);
  if (!body || body.form !== form || body.dimension !== storm.dimension.id) {
    body = { storm, form, dimension: storm.dimension.id, active: false, nearest: Infinity, checked: -1 };
    bodies.set(storm.id, body);
    if (sampled < 0) refreshStormTentacleProximity();
    else evaluate(body);
  }
  return body;
};
export const forgetStormTentacleProximity = (id: string) => {
  if (!bodies.delete(id)) return;
  if (!bodies.size) {
    players.clear();
    sampled = -1;
  }
};
export const pruneStormTentacleProximity = (ids: ReadonlySet<string>) => {
  for (const id of bodies.keys()) if (!ids.has(id)) forgetStormTentacleProximity(id);
};
export const readStormTentacleProximity = () => ({
  settings: TENTACLE_PROXIMITY,
  metrics: { ...metrics },
  sampled,
  bodies: [...bodies.values()].map(({ storm, ...body }) => ({ id: storm.id, ...body })),
});
registerTickTask({
  id: "stormTentacle:proximity",
  interval: () => TENTACLE_PROXIMITY.interval,
  lane: "gameplay",
  priority: 80,
  enabled: () => bodies.size > 0,
  run: refreshStormTentacleProximity,
});

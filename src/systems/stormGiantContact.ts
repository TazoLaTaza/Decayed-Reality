import {system} from "@minecraft/server";
import type {Dimension,Vector3} from "@minecraft/server";
import type {StormAttack} from "./stormTentacleCombat.js";
import {Config} from "../customComponents/config.js";
import {reportCaughtError} from "../core/diagnostics.js";
type Role =
  | "tip"
  | "previous"
  | "node"
  | "sweep"
  | "radius"
  | "contact"
  | "rejected"
  | "request"
  | "spawn"
  | "raw-contact"
  | "surface"
  | "prediction-direction"
  | "prediction-raw"
  | "prediction-surface"
  | "prediction-spawn"
  | "prediction-rejected";
type Debug = {
  until: number;
  tick: number;
  particles: number;
  frameParticles: number;
  dropped: number;
  trace: { tick: number; role: Role; point: Vector3; reason?: string }[];
};
export type GiantContactSegment = {
  node: number;
  name: string;
  section: number;
  previousStart: Vector3;
  previousEnd: Vector3;
  start: Vector3;
  end: Vector3;
  radius: number;
  samples: number;
  contacts: number;
  requests: number;
  spawns: number;
  raw?: Vector3;
  resolved?: Vector3;
};
type Stats = {
  segments: GiantContactSegment[];
  sectionRequests: number[];
  sweptFrames: number;
  trackedNodes: number[];
  nodeNames: string[];
  radius: number;
  sampleOffsets: number[];
  sweepSamples: number;
  blockQueries: number;
  nativeRaycasts: number;
  nativeBlockQueries: number;
  queryCacheHits: number;
  budgetSkippedFrames: number;
  budgetSkippedTrajectories: number;
  terrainIntersections: number;
  contactEnters: number;
  sameRegionRejections: number;
  spatialRejections: number;
  queueRejections: number;
  timeCooldownRejections: number;
  droppedFrames: number;
  closed: boolean;
};
const contacts = new WeakMap<
    StormAttack,
    { owner: string; names: readonly string[]; regions: Set<string>; stats: Stats }
  >(),
  debugs = new Map<string, Map<string, Debug>>();
let particleTick = -1,
  particles = 0,
  frameParticles = 0;
const numberSetting = (key: string, fallback: number, min: number, max: number) => {
  const value = Number(Config.get("tentacles.giant.contact_debug." + key, fallback));
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
};
export const configureGiantContact = (attack: StormAttack, owner: string, names: readonly string[]) => {
  if (attack.kind !== "smack" || !/^giant_(left|right)$/.test(owner)) return;
  contacts.set(attack, {
    owner,
    names,
    regions: new Set(),
    stats: {
      segments: [],
      sectionRequests: [0, 0, 0],
      sweptFrames: 0,
      trackedNodes: [],
      nodeNames: [],
      radius: 0,
      sampleOffsets: [],
      sweepSamples: 0,
      blockQueries: 0,
      nativeRaycasts: 0,
      nativeBlockQueries: 0,
      queryCacheHits: 0,
      budgetSkippedFrames: 0,
      budgetSkippedTrajectories: 0,
      terrainIntersections: 0,
      contactEnters: 0,
      sameRegionRejections: 0,
      spatialRejections: 0,
      queueRejections: 0,
      timeCooldownRejections: 0,
      droppedFrames: 0,
      closed: false,
    },
  });
};
export const giantContactState = (attack: StormAttack) => contacts.get(attack);
export const finishGiantContact = (attack: StormAttack) => {
  const state = contacts.get(attack);
  if (state) {
    state.regions.clear();
    state.stats.closed = true;
  }
};
export const giantContactNodes = (_previous: Vector3[], next: Vector3[]) =>
  Array.from({ length: Math.max(0, next.length - 3) }, (_, i) => i + 3);
export const giantContactTracks = (
  attack: StormAttack,
  previous: Vector3[],
  next: Vector3[],
  radius: number,
  radii: readonly number[] = [],
) => {
  const state = contacts.get(attack);
  const tracks: { from: Vector3; to: Vector3; node: number; radius: number; offset?: Vector3 }[] = [];
  if (!state) return tracks;
  const indices = giantContactNodes(previous, next);
  const prior = state.stats.segments;
  state.stats.segments = indices.map((node, i) => {
    const old = prior.find((s) => s.node === node);
    return {
      node,
      name: state.names[node - 1] ?? "tip",
      section: Math.min(2, Math.floor((i * 3) / indices.length)),
      previousStart: previous[node - 1],
      previousEnd: previous[node],
      start: next[node - 1],
      end: next[node],
      radius: radii[node - 1] ?? radius,
      samples: old?.samples ?? 0,
      contacts: old?.contacts ?? 0,
      requests: old?.requests ?? 0,
      spawns: old?.spawns ?? 0,
      raw: old?.raw,
      resolved: old?.resolved,
    };
  });
  const rotation = system.currentTick % Math.max(1, indices.length),
    ordered = [...indices.slice(rotation), ...indices.slice(0, rotation)];
  for (const node of ordered) {
    const r = radii[node - 1] ?? radius;
    tracks.push({ node, radius: r, from: next[node - 1], to: next[node] });
  }
  for (const node of ordered) {
    const r = radii[node - 1] ?? radius,
      reverse = system.currentTick % 2 === 0;
    tracks.push({
      node,
      radius: r,
      from: previous[reverse ? node : node - 1],
      to: next[reverse ? node - 1 : node],
    });
  }
  const axis = Math.floor(system.currentTick / Math.max(1, indices.length)) % 3;
  for (const node of ordered.slice(0, 4))
    for (const sign of [-1, 1]) {
      const r = radii[node - 1] ?? radius,
        offset = { x: axis === 0 ? sign : 0, y: axis === 1 ? sign : 0, z: axis === 2 ? sign : 0 };
      tracks.push({ node, radius: r, offset, from: previous[node - 1], to: next[node] });
    }
  return tracks;
};
export const setGiantContactDebug = (stormId: string, owner: string, on: boolean) => {
  if (!/^giant_(left|right)$/.test(owner)) return false;
  if (!on) {
    const owners = debugs.get(stormId);
    owners?.delete(owner);
    if (!owners?.size) debugs.delete(stormId);
    return true;
  }
  let owners = debugs.get(stormId);
  if (!owners) {
    owners = new Map();
    debugs.set(stormId, owners);
  }
  owners.set(owner, {
    until: system.currentTick + 1200,
    tick: -1,
    particles: 0,
    frameParticles: 0,
    dropped: 0,
    trace: [],
  });
  return true;
};
export const clearGiantContactDebug = (stormId: string) => debugs.delete(stormId);
const debugFor = (stormId: string, owner: string) => {
  const owners = debugs.get(stormId),
    debug = owners?.get(owner);
  if (debug && debug.until < system.currentTick) {
    owners!.delete(owner);
    if (!owners!.size) debugs.delete(stormId);
    return;
  }
  return debug;
};
export const giantContactDebugEnabled = (stormId: string, owner: string) => !!debugFor(stormId, owner);
export const readGiantContactDebug = (stormId: string, owner: string) => debugFor(stormId, owner) ?? null;
const colors: Record<Role, string> = {
  tip: "yellow",
  previous: "blue",
  node: "yellow",
  sweep: "blue",
  radius: "blue",
  contact: "green",
  rejected: "red",
  request: "yellow",
  spawn: "green",
  "raw-contact": "red",
  surface: "green",
  "prediction-direction": "blue",
  "prediction-raw": "yellow",
  "prediction-surface": "green",
  "prediction-spawn": "green",
  "prediction-rejected": "red",
};
export const giantContactMarker = (
  stormId: string,
  dimension: Dimension,
  attack: StormAttack,
  role: Role,
  point: Vector3,
  reason?: string,
) => {
  const state = contacts.get(attack),
    debug = state && debugFor(stormId, state.owner);
  if (!debug) return;
  if (particleTick !== system.currentTick) {
    particleTick = system.currentTick;
    particles = frameParticles = 0;
  }
  if (debug.tick !== system.currentTick) {
    debug.tick = system.currentTick;
    debug.particles = debug.frameParticles = 0;
  }
  const frame =
      role === "tip" || role === "previous" || role === "node" || role === "sweep" || role === "radius",
    limit = Math.floor(numberSetting("max_particles_per_tick", 80, 8, 128));
  const critical =
    role === "spawn" || role === "raw-contact" || role === "surface" || role.startsWith("prediction");
  if (
    particles >= (critical ? limit : Math.max(0, limit - 24)) ||
    (frame &&
      (frameParticles >= Math.max(0, limit - 32) ||
        debug.frameParticles >= Math.max(0, Math.floor((limit - 32) / 2))))
  ) {
    debug.dropped++;
    return;
  }
  try {
    if (!dimension.isChunkLoaded(point)) return;
    dimension.spawnParticle("decayed_debug:storm_" + colors[role], point);
    particles++;
    debug.particles++;
    if (frame) {
      frameParticles++;
      debug.frameParticles++;
    }
    debug.trace.push({ tick: system.currentTick, role, point: { ...point }, ...(reason ? { reason } : {}) });
    if (debug.trace.length > 128) debug.trace.shift();
    if (role === "request" || role === "spawn")
      for (let i = 1; i <= (role === "spawn" ? 2 : 1) && particles < limit; i++) {
        dimension.spawnParticle("decayed_debug:storm_" + colors[role], {
          x: point.x + i * 0.18,
          y: point.y,
          z: point.z,
        });
        particles++;
        debug.particles++;
      }
  } catch (error) {
    reportCaughtError("stormGiantContact", "debug particle", error, { cooldownTicks: 100 });
  }
};
export const giantContactPath = (
  stormId: string,
  dimension: Dimension,
  attack: StormAttack,
  from: Vector3,
  to: Vector3,
) => {
  const state = contacts.get(attack);
  if (!state || !debugFor(stormId, state.owner)) return;
  const spacing = numberSetting("spacing", 1.5, 0.5, 4),
    length = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z),
    steps = Math.min(
      1 + Math.floor(numberSetting("path_points_per_track", 1, 1, 8)),
      Math.max(1, Math.ceil(length / spacing)),
    );
  for (let i = 1; i < steps; i++) {
    if (frameParticles >= Math.floor(numberSetting("max_particles_per_tick", 80, 8, 128)) - 16) break;
    const t = i / steps;
    giantContactMarker(stormId, dimension, attack, "sweep", {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
      z: from.z + (to.z - from.z) * t,
    });
  }
};
export const giantContactDiagnostic = (attack: StormAttack | undefined) => {
  const state = attack && contacts.get(attack);
  return state
    ? { owner: state.owner, ...state.stats, retainedRegions: state.regions.size, temporalDelayTicks: 0 }
    : null;
};

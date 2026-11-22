import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isCatalystState } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { CLUSTER_WATCHDOG_LIMITS_ENABLED } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import { profileCallback } from "../core/RuntimePerformance.js";
import type { Entity, Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { cache } from "./cache.js";
import { CLUSTER_RUNTIME_CONFIG,clusterAbsorptionTarget } from "./clusterConfig.js";
import { getClusterMembers, getClusterPullOwner, isClusterPullable, resolveClusterLeader } from "./clusterData.js";
import { validEntity } from "./clusterUtils.js";
import { getBeamLoc, isSkin10Dragon } from "../beam_functions/beam_loc.js";
import { BEAM_CFG } from "../storm_head/config.js";
import { beamLocks } from "../storm_head/state.js";

type DarknessPointConfig = { offset: Vector3; scaleXZ: number; scaleY: number; compensation: number };
type BeamDarknessConfig = { distance: number; maxStep: number };
type DarknessConfig = {
  distance: number;
  maxFrame: number;
  updateInterval: number;
  epsilon: number;
  smoothing: number;
  beamTravel: BeamDarknessConfig;
  body: [DarknessPointConfig, DarknessPointConfig];
  commanded: DarknessPointConfig;
  head: DarknessPointConfig;
  beam: DarknessPointConfig;
};
type DarknessPoint = { location: Vector3; scaleXZ: number; scaleY: number; compensation: number };
type Source = { entity: Entity; kind: "body" | "commanded" | "head" | "beam"; points: DarknessPoint[] };

const PROPERTY = "decayed:stormdist";

/**
 * Editable defaults for the cluster darkening volume.
 * Offsets are local to the source and rotate with its yaw.
 * scaleXZ stretches the volume horizontally while scaleY stretches it vertically.
 */
export const CLUSTER_DARKNESS_DEFAULTS: DarknessConfig = {
  distance: 5,
  maxFrame: 39,
  updateInterval: 1,
  epsilon: 0.05,
  smoothing: 0.16,
  beamTravel: { distance: 66, maxStep: 0.65 },
  body: [
    { offset: { x: 0, y: 21, z: 0 }, scaleXZ: 3.2, scaleY: 2.68, compensation: 78 },
    { offset: { x: 0, y: -5, z: 0 }, scaleXZ: 2.85, scaleY: 3.55, compensation: 78 },
  ],
  commanded: { offset: { x: 0, y: 0, z: 0 }, scaleXZ: 2, scaleY: 2, compensation: 10 },
  head: { offset: { x: 0, y: 0, z: 0 }, scaleXZ: 1.55, scaleY: 1.55, compensation: 60 },
  beam: { offset: { x: 0, y: 0, z: 0 }, scaleXZ: 1, scaleY: 1, compensation: 68 },
};

const values = new Map<string, number>(),
  beamTransitions = new Set<string>();
let started = false,
  nextUpdate = 0,
  nextConfigRefresh = 0,
  cleanupTick = 0,
  darknessCursor = 0,
  cachedConfig = CLUSTER_DARKNESS_DEFAULTS;

const numberValue = (key: string, fallback: number, min: number, max: number): number => {
  const raw = Number(Config.get(`clusterDarkness.${key}`, fallback));
  return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
};

const pointConfig = (prefix: string, fallback: DarknessPointConfig): DarknessPointConfig => ({
  offset: {
    x: numberValue(`${prefix}.offset_x`, fallback.offset.x, -128, 128),
    y: numberValue(`${prefix}.offset_y`, fallback.offset.y, -128, 128),
    z: numberValue(`${prefix}.offset_z`, fallback.offset.z, -128, 128),
  },
  scaleXZ: numberValue(`${prefix}.scale_xz`, fallback.scaleXZ, 0.05, 16),
  scaleY: numberValue(`${prefix}.scale_y`, fallback.scaleY, 0.05, 16),
  compensation: numberValue(`${prefix}.compensation`, fallback.compensation, 0, 128),
});

/** Returns the cached runtime darkness configuration. */
export const getClusterDarknessConfig = (): DarknessConfig => {
  if (system.currentTick < nextConfigRefresh) return cachedConfig;
  nextConfigRefresh = system.currentTick + 20;
  cachedConfig = {
    distance: numberValue("distance", CLUSTER_DARKNESS_DEFAULTS.distance, 0.5, 128),
    maxFrame: numberValue("max_frame", CLUSTER_DARKNESS_DEFAULTS.maxFrame, 1, 39),
    updateInterval: Math.floor(
      numberValue("update_interval", CLUSTER_DARKNESS_DEFAULTS.updateInterval, 1, 40),
    ),
    epsilon: numberValue("epsilon", CLUSTER_DARKNESS_DEFAULTS.epsilon, 0, 4),
    smoothing: numberValue("smoothing", CLUSTER_DARKNESS_DEFAULTS.smoothing, 0.01, 1),
    beamTravel: {
      distance: numberValue(
        "beam.travel_distance",
        CLUSTER_DARKNESS_DEFAULTS.beamTravel.distance,
        4,
        BEAM_CFG.stormMaxDistance,
      ),
      maxStep: numberValue("beam.max_step", CLUSTER_DARKNESS_DEFAULTS.beamTravel.maxStep, 0.05, 4),
    },
    body: [
      pointConfig("body.point1", CLUSTER_DARKNESS_DEFAULTS.body[0]),
      pointConfig("body.point2", CLUSTER_DARKNESS_DEFAULTS.body[1]),
    ],
    commanded: pointConfig("commanded.point1", CLUSTER_DARKNESS_DEFAULTS.commanded),
    head: pointConfig("head.point1", CLUSTER_DARKNESS_DEFAULTS.head),
    beam: pointConfig("beam.point1", CLUSTER_DARKNESS_DEFAULTS.beam),
  };
  return cachedConfig;
};

const rotateOffset = (entity: Entity, offset: Vector3, absorption = false): Vector3 => {
  let yaw = 0;
  try {
    yaw = (entity.getRotation().y * Math.PI) / 180;
  } catch (error) {
    reportCaughtError(
      "clusters/clusterDarkness",
      "yaw=entity.getRotation().y*Math.PI/180 at source line 77",
      error,
    );
  }
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw),
    base = absorption ? clusterAbsorptionTarget(entity) : entity.location;
  return {
    x: base.x + offset.x * cos - offset.z * sin,
    y: base.y + offset.y,
    z: base.z + offset.x * sin + offset.z * cos,
  };
};

const buildPoint = (entity: Entity, config: DarknessPointConfig, override?: Vector3): DarknessPoint => ({
  location: override ?? rotateOffset(entity, config.offset),
  scaleXZ: config.scaleXZ,
  scaleY: config.scaleY,
  compensation: config.compensation,
});

type SourceMode = "vortex" | "beam";
const sourceKey = (mode: SourceMode, id: string): string => `${mode}:${id}`;
const collectSources = (
  config: DarknessConfig,
): { vortex: Source[]; beam: Source[]; byOwner: Map<string, Source> } => {
  const vortex: Source[] = [],
    beam: Source[] = [],
    byOwner = new Map<string, Source>(),
    seen = new Set<string>();
  const add = (target: Source[], mode: SourceMode, source: Source): void => {
    const key = `${source.kind}:${source.entity.id}`;
    if (seen.has(key) || !validEntity(source.entity)) return;
    seen.add(key);
    target.push(source);
    const owner = sourceKey(mode, source.entity.id);
    if (!byOwner.has(owner)) byOwner.set(owner, source);
  };

  for (const entity of cache.vortexSources ?? []) {
    if (!validEntity(entity)) continue;
    if (isCatalystState(entity))
      add(vortex, "vortex", {
        entity,
        kind: "commanded",
        points: [buildPoint(entity, config.commanded, rotateOffset(entity, config.commanded.offset, true))],
      });
    else
      add(vortex, "vortex", {
        entity,
        kind: "body",
        points: [
          buildPoint(entity, config.body[0], rotateOffset(entity, config.body[0].offset, true)),
          buildPoint(entity, config.body[1], rotateOffset(entity, config.body[1].offset, true)),
        ],
      });
  }

  for (const entity of cache.stormHeads ?? [])
    if (validEntity(entity))
      add(vortex, "vortex", { entity, kind: "head", points: [buildPoint(entity, config.head)] });
  for (const entity of cache.dragons ?? [])
    if (validEntity(entity) && isSkin10Dragon(entity))
      add(vortex, "vortex", { entity, kind: "head", points: [buildPoint(entity, config.head)] });

  for (const entity of cache.beamSources ?? []) {
    if (!validEntity(entity)) continue;
    let location: Vector3;
    try {
      location = getBeamLoc(entity);
    } catch (error) {
      reportCaughtError("clusters/clusterDarkness", "location=getBeamLoc(entity) at source line 114", error);
      location = entity.location;
    }
    const source: Source = { entity, kind: "beam", points: [buildPoint(entity, config.beam, location)] };
    add(beam, "beam", source);
  }

  return { vortex, beam, byOwner };
};

/** Ellipsoid distance where 1 is the edge of the darkening volume. */
const normalizedDistance = (position: Vector3, point: DarknessPoint, distance: number): number => {
  const baseRadius = Math.max(0.001, distance + point.compensation);
  const rx = Math.max(0.001, baseRadius * point.scaleXZ),
    ry = Math.max(0.001, baseRadius * point.scaleY);
  const dx = (position.x - point.location.x) / rx,
    dy = (position.y - point.location.y) / ry,
    dz = (position.z - point.location.z) / rx;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

const darknessAt = (position: Vector3, source: Source, config: DarknessConfig): number => {
  let normalized = Infinity;
  for (const point of source.points)
    normalized = Math.min(normalized, normalizedDistance(position, point, config.distance));
  return Math.min(config.maxFrame, Math.max(0, (1 - Math.min(1, normalized)) * config.maxFrame));
};

const sourceScore = (position: Vector3, source: Source, config: DarknessConfig): number => {
  let score = Infinity;
  for (const point of source.points)
    score = Math.min(score, normalizedDistance(position, point, config.distance));
  return score;
};

const nearest = (entity: Entity, sources: Source[], config: DarknessConfig): Source | undefined => {
  const position = entity.location,
    dimensionId = entity.dimension.id;
  let best: Source | undefined,
    bestScore = Infinity;
  for (const source of sources) {
    if (source.entity.dimension.id !== dimensionId) continue;
    const score = sourceScore(position, source, config);
    if (score < bestScore) {
      bestScore = score;
      best = source;
    }
  }
  return best;
};

/** Uses the darkest member so an entire glued formation shares one visual frame. */
const groupDarknessFor = (leader: Entity, source: Source | undefined, config: DarknessConfig): number => {
  if (!source) return 0;
  const base = leader.location;
  let value = 0;
  for (const member of getClusterMembers(leader)) {
    const position = {
      x: base.x + member.offset.x,
      y: base.y + member.offset.y,
      z: base.z + member.offset.z,
    };
    value = Math.max(value, darknessAt(position, source, config));
  }
  return value;
};

/** Maps beam travel through a fixed darkening zone measured outward from the beam origin. */
export const beamDarknessProgress = (
  beamT: number,
  darkeningDistance = CLUSTER_DARKNESS_DEFAULTS.beamTravel.distance,
  handoffDistance = BEAM_CFG.clusterHandoffDistance,
): number => {
  if (!Number.isFinite(beamT) || !Number.isFinite(darkeningDistance) || !Number.isFinite(handoffDistance))
    return 0;
  const handoff = Math.max(0, handoffDistance),
    start = Math.max(handoff + 0.001, darkeningDistance),
    current = Math.max(handoff, beamT);
  if (current >= start) return 0;
  if (current <= handoff) return 1;
  const linear = Math.min(1, Math.max(0, (start - current) / (start - handoff)));
  return linear * linear * (3 - 2 * linear);
};

export const limitBeamDarkness = (
  previous: number,
  target: number,
  maxStep = CLUSTER_DARKNESS_DEFAULTS.beamTravel.maxStep,
): number => {
  if (!Number.isFinite(previous) || !Number.isFinite(target) || !Number.isFinite(maxStep))
    return Number.isFinite(previous) ? previous : 0;
  const current = Math.max(0, previous),
    wanted = Math.max(current, target);
  return Math.min(wanted, current + Math.max(0, maxStep));
};

const beamDarknessFor = (
  leader: Entity,
  sourceId: string | undefined,
  config: DarknessConfig,
): number | undefined => {
  const lock = beamLocks.get(leader.id);
  if (
    !lock ||
    !validEntity(lock.entity) ||
    !validEntity(lock.source) ||
    lock.entity.id !== leader.id ||
    (sourceId !== undefined && lock.source.id !== sourceId)
  )
    return undefined;
  return beamDarknessProgress(lock.beamT, config.beamTravel.distance) * config.maxFrame;
};
const currentDarkness = (entity: Entity): number => {
  const cached = values.get(entity.id);
  if (cached !== undefined) return cached;
  try {
    const value = Number(entity.getProperty(PROPERTY as never));
    return Number.isFinite(value) ? Math.min(39, Math.max(0, value)) : 0;
  } catch {
    return 0;
  }
};

const tickDarkness = (): void => {
  const config = getClusterDarknessConfig(),
    tick = system.currentTick;
  if (tick < nextUpdate) return;
  nextUpdate = tick + config.updateInterval;

  const clusters = cache.clusterEntities ?? [];
  if (!clusters.length) {
    darknessCursor = 0;
    values.clear();
    beamTransitions.clear();
    return;
  }
  const { vortex, beam, byOwner } = collectSources(config),
    seen = new Set<string>();
  const start = darknessCursor % clusters.length;
  let scanned = 0;
  const leaderLimit = CLUSTER_WATCHDOG_LIMITS_ENABLED
    ? CLUSTER_RUNTIME_CONFIG.darknessLeadersPerTick
    : clusters.length;
  while (scanned < clusters.length && seen.size < leaderLimit) {
    const candidate = clusters[(start + scanned) % clusters.length];
    scanned++;
    if (!validEntity(candidate)) continue;
    const leader = resolveClusterLeader(candidate);
    if (!leader || seen.has(leader.id)) continue;
    seen.add(leader.id);
    const lock = beamLocks.get(leader.id),
      pullable = isClusterPullable(leader),
      owner =
        lock && validEntity(lock.source)
          ? { mode: "beam" as const, sourceId: lock.source.id }
          : pullable
            ? getClusterPullOwner(leader)
            : { mode: "vortex" as const, sourceId: undefined };
    const pool = owner.mode === "beam" ? beam : vortex,
      linked = owner.sourceId ? byOwner.get(sourceKey(owner.mode, owner.sourceId)) : undefined;
    const source =
      pullable || owner.mode === "beam"
        ? owner.sourceId
          ? linked?.entity.dimension.id === leader.dimension.id
            ? linked
            : undefined
          : nearest(leader, pool, config)
        : undefined;
    const liveBeamTarget =
      owner.mode === "beam" ? beamDarknessFor(leader, owner.sourceId, config) : undefined;
    if (liveBeamTarget !== undefined) beamTransitions.add(leader.id);
    const target = liveBeamTarget ?? groupDarknessFor(leader, source, config),
      previous = currentDarkness(leader),
      beamLimited = liveBeamTarget !== undefined || beamTransitions.has(leader.id);
    const value = beamLimited
      ? limitBeamDarkness(previous, target, config.beamTravel.maxStep)
      : target >= config.maxFrame - 0.01
        ? config.maxFrame
        : Math.min(config.maxFrame, Math.max(0, previous + (target - previous) * config.smoothing));
    if (liveBeamTarget === undefined && beamTransitions.has(leader.id) && value >= target - config.epsilon)
      beamTransitions.delete(leader.id);
    for (const { entity } of getClusterMembers(leader)) {
      if (!validEntity(entity)) continue;
      const memberPrevious = currentDarkness(entity);
      if (Math.abs(memberPrevious - value) < config.epsilon) continue;
      try {
        (countRuntimeOperation("propertyWrites"), entity.setProperty(PROPERTY as never, value as never));
        values.set(entity.id, value);
      } catch (error) {
        reportCaughtError("clusters/clusterDarkness", "sync progressive cluster darkness", error, {
          cooldownTicks: 100,
        });
      }
    }
  }
  darknessCursor = (start + scanned) % clusters.length;
  if (tick - cleanupTick >= 400) {
    cleanupTick = tick;
    const alive = new Set(clusters.filter(validEntity).map((entity) => entity.id));
    for (const id of values.keys()) if (!alive.has(id)) values.delete(id);
    for (const id of beamTransitions) if (!alive.has(id)) beamTransitions.delete(id);
    if (values.size > 4096) {
      values.clear();
      beamTransitions.clear();
    }
  }
};

/** Starts the cached cluster-darkness updater once. */
export const startClusterDarknessSystem = (): void => {
  if (started) return;
  started = true;
  system.runInterval(
    profileCallback("clusters/clusterDarkness", () => {
      try {
        tickDarkness();
      } catch (error) {
        reportCaughtError("clusters/clusterDarkness", "direct darkness tick", error, { cooldownTicks: 100 });
      }
    }),
    1,
  );
};

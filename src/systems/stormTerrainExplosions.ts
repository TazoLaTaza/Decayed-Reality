import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation, setRuntimeGauge } from "../core/RuntimePerformance.js";
import { isRuntimeProfileEnabled,profileCallback } from "../core/RuntimePerformance.js";
import { system,world } from "@minecraft/server";
import type { Block,Dimension,Entity,Vector3 } from "@minecraft/server";
import { measureGiant } from "./stormGiantDiagnostics.js";
import { Config } from "../customComponents/config.js";
import { canStormDestroy } from "./stormBlockRules.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleNextTick } from "../core/Scheduler.js";
import type { StormAttack } from "./stormTentacleCombat.js";
import { FALLING_EXPLOSION_STATS } from "../falling_block/explosionDiagnostics.js";
import { giantContactState,giantContactNodes,giantContactTracks,giantContactMarker,giantContactPath,giantContactDiagnostic,finishGiantContact,giantContactDebugEnabled } from "./stormGiantContact.js";
export const safeStormAttackBlock = (block: Block | undefined) => {
  if (
    !block ||
    block.isValid === false ||
    block.isAir ||
    block.typeId === "minecraft:air" ||
    block.isLiquid ||
    !canStormDestroy(block) ||
    block.typeId === "minecraft:bedrock"
  )
    return false;
  return (
    !/chest|barrel|shulker|furnace|hopper|dispenser|dropper|sign|spawner|command_block|structure_block/.test(
      block.typeId,
    ) && !block.getComponent?.("minecraft:inventory")
  );
};
export const STORM_TERRAIN_EFFECTS = {
  surfaceAttempts: 0,
  surfaceSuccesses: 0,
  surfaceFallbacks: 0,
  surfaceQueries: 0,
  predictiveAttempts: 0,
  predictiveSpawned: 0,
  predictiveRejected: 0,
  contacts: 0,
  tipContacts: 0,
  distalContacts: 0,
  destroyedBlocks: null as number | null,
  affectedBlocks: 0,
  candidateBlocks: 0,
  queued: 0,
  completed: 0,
  expired: 0,
  probes: 0,
  pending: 0,
  peakPending: 0,
  pendingTrajectories: 0,
  active: 0,
  peakActive: 0,
  attempts: 0,
  fullAttempts: 0,
  rewardAttempts: 0,
  spawned: 0,
  rewardSpawned: 0,
  rewardCompleted: 0,
  failures: 0,
  fullFailures: 0,
  rewardFailures: 0,
  lastError: "",
  impacts: 0,
  rejected: 0,
  probeMs: 0,
  peakProbeMs: 0,
  processingMs: 0,
  peakProcessingMs: 0,
};
type ContactOptions = {
  standalone?: boolean;
  node?: number;
  normal?: Vector3;
  motion?: Vector3;
  predictive?: boolean;
  notBefore?: number;
  surface?: Surface;
  block?: Block;
  penetration?: boolean;
};
type Surface = {
  rawContactPoint: Vector3;
  resolvedExplosionPoint: Vector3;
  surfaceProjected: boolean;
  surfaceProjectionDistance: number;
  surfaceNormal?: Vector3;
  surfaceFallbackReason?: string;
};
type Prediction = {
  predictionUsed: boolean;
  predictionDirection?: Vector3;
  predictionDistance?: number;
  predictedRawPoint?: Vector3;
  predictedSurfacePoint?: Vector3;
  predictionAccepted: boolean;
  predictionRejectedReason?: string;
  predictiveExplosionSpawned: boolean;
};
const affectedBlocks = new WeakMap<StormAttack, number>(),
  presentations = new WeakMap<StormAttack, Surface>(),
  resolvedContacts = new WeakMap<StormAttack, Vector3[]>(),
  predictions = new WeakMap<StormAttack, Prediction>();
type Job = {
  standalone?: boolean;
  node?: number;
  stormId: string;
  dimension: Dimension;
  attack: StormAttack;
  point: Vector3;
  until: number;
  raw?: Vector3;
  normal?: Vector3;
  motion?: Vector3;
  predictive?: boolean;
  notBefore?: number;
  penetration?: boolean;
  reward?: (entity: Entity) => void;
};
export const stormRewardExplosionIds = (attack: StormAttack): string[] =>
  [...active].filter(([, job]) => job.attack === attack && !!job.reward).map(([id]) => id);
const jobs: Job[] = [],
  active = new Map<string, Job>();
const shaken = new WeakSet<StormAttack>(),
  shakeUntil = new Map<string, number>();
const shakeImpact = (job: Pick<Job, "dimension" | "point" | "attack">): void => {
  if (shaken.has(job.attack)) return;
  shaken.add(job.attack);
  for (const player of job.dimension.getPlayers({
    location: job.point,
    maxDistance: job.attack.devourStab ? 32 : 64,
    closest: 16,
  })) {
    if (player.getGameMode() === "Spectator" || system.currentTick < (shakeUntil.get(player.id) ?? 0))
      continue;
    const intensity = Math.max(
      0.03,
      (job.attack.devourStab?.strength ?? 1) *
        { slam: 0.35, smack: 0.25, stab: 0.2 }[job.attack.kind] *
        (1 - distance(player.location, job.point) / (job.attack.devourStab ? 32 : 80)),
    );
    try {
      player.runCommand(`camerashake add @s ${intensity.toFixed(3)} 0.6 positional`);
      shakeUntil.set(player.id, system.currentTick + 10);
    } catch (error) {
      reportCaughtError("stormTerrainExplosions", "shake nearby player on impact", error, {
        cooldownTicks: 100,
      });
    }
  }
  for (const [id, until] of shakeUntil) if (until < system.currentTick) shakeUntil.delete(id);
};
export const shakeStormStabImpact = (dimension: Dimension, attack: StormAttack) =>
  shakeImpact({ dimension, attack, point: attack.point });
export const STORM_CRATER_PROFILES = {
  slam: { along: 8, across: 8, depth: 5, limit: 768 },
  smack: { along: 12, across: 5, depth: 4, limit: 640 },
  stab: { along: 8, across: 5, depth: 5, limit: 640 },
};
export const selectStormCraterBlocks = (
  blocks: Block[],
  point: Vector3,
  kind?: StormAttack["kind"],
  motion?: Vector3,
  strength?: number,
): Block[] => {
  const profile =
      strength !== undefined
        ? { along: 2 + strength, across: 2 + strength, depth: 2 + strength, limit: 32 }
        : kind && STORM_CRATER_PROFILES[kind],
    length = motion && Math.hypot(motion.x, kind === "stab" ? motion.y : 0, motion.z),
    axis =
      length && length > 0.001
        ? { x: motion!.x / length, y: kind === "stab" ? motion!.y / length : 0, z: motion!.z / length }
        : kind === "stab"
          ? { x: 0, y: -1, z: 0 }
          : { x: 1, y: 0, z: 0 };
  return blocks
    .map((block) => {
      const p = block.location,
        x = p.x + 0.5 - point.x,
        y = p.y + 0.5 - point.y,
        z = p.z + 0.5 - point.z,
        along = x * axis.x + y * axis.y + z * axis.z,
        depth = kind === "stab" ? 0 : y;
      const distance = profile
        ? ((along - (kind === "stab" ? 1.5 : 0)) / profile.along) ** 2 +
          Math.max(0, x * x + y * y + z * z - along * along - depth * depth) / profile.across ** 2 +
          (depth * depth) / profile.depth ** 2
        : x * x + y * y + z * z;
      return { block, x: p.x, y: p.y, z: p.z, distance };
    })
    .filter((entry) => !profile || entry.distance <= 1)
    .sort((a, b) => a.distance - b.distance || b.y - a.y || a.x - b.x || a.z - b.z)
    .slice(0, profile ? profile.limit * 2 : 256)
    .map((entry) => entry.block)
    .filter(safeStormAttackBlock)
    .slice(0, profile?.limit ?? 128);
};
export const queueStandaloneTentacleExplosion=(entity:Entity,point:Vector3):boolean=>{
 const rest={yaw:0,pitch:0,curl:0,extension:1},attack:StormAttack={kind:"slam",started:system.currentTick,stage:"impact",dimension:entity.dimension.id,point:{...point},normal:{x:0,y:1,z:0},origin:{...entity.location},rotation:entity.getRotation(),windup:rest,strike:rest,solverError:0,impactValid:true,committed:false,explosionsRequested:0,explosionsSpawned:0,explosionsCompleted:0,growthAwarded:0,executionMs:0};
 if(entity.typeId!=="decayed:tentacle")return false;
 const accepted=queueStormTerrainExplosion(entity.id,entity.dimension,attack,point,{standalone:true});attack.committed=accepted;return accepted;
};
const completedSources = new Map<string, number>();
const rewardSources = new Map<string, number>(),
  nextStormSpawn = new Map<string, number>();
type Body = { center: Vector3; axes: Vector3[] };
type Sweep = {
  stormId: string;
  dimension: Dimension;
  attack: StormAttack;
  previous: Vector3[];
  next: Vector3[];
  radius: number;
  body?: Body;
  indices: number[];
  index: number;
  step: number;
  offset: number;
  until: number;
  blocked?: boolean;
  deferred?: boolean;
  tracks?: { from: Vector3; to: Vector3; node: number; radius: number; offset?: Vector3 }[];
  offsetIndices?: number[];
  queryTick?: number;
  queries?: Map<string, { hit: ReturnType<Dimension["getBlockFromRay"]>; block: Block | undefined }>;
};
const sweeps: Sweep[] = [],
  offsets = [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
  ];
let tick = -1,
  spawns = 0,
  probes = 0,
  surfaceQueries = 0;
const setting = (key: string, fallback: number, max: number) => {
  const value = Number(Config.get("tentacles.explosions." + key, fallback));
  return Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : fallback;
};
const enabled = () => Config.get<boolean>("tentacles.contact.enabled", true) !== false;
const sectionAllowance = () => Math.ceil(Math.ceil(setting("max_per_attack", 12, 64) * 1.6) / 3);
const lateAttack = (attack: StormAttack) =>
  !!attack.expectedTicks && system.currentTick - attack.started >= attack.expectedTicks * 0.8;
export const stormExplosionAllowance = (attack: StormAttack) => {
  const spacing = Math.max(0.5, setting("spacing", 6, 12)),
    length = Number.isFinite(attack.sweptTrajectoryLength) ? attack.sweptTrajectoryLength! : 0,
    baseline = Math.min(
      setting("max_per_attack", 12, 64),
      Math.max(1, Math.ceil(length / spacing) + { smack: 4, slam: 1, stab: 3 }[attack.kind]),
    );
  return baseline === 0 ? 0 : attack.kind === "stab" ? 2 : Math.ceil(baseline * 1.6);
};
const loaded = (dimension: Dimension, p: Vector3) => {
  try {
    return (
      Number.isFinite(p.x + p.y + p.z) &&
      p.y >= dimension.heightRange.min &&
      p.y < dimension.heightRange.max &&
      dimension.isChunkLoaded(p)
    );
  } catch {
    return false;
  }
};
const distance = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const begin = () => {
  if (tick !== system.currentTick) {
    tick = system.currentTick;
    spawns = probes = surfaceQueries = 0;
    STORM_TERRAIN_EFFECTS.probeMs = 0;
  }
};

const unit = (v: Vector3 | undefined) => {
  const length = v && Math.hypot(v.x, v.y, v.z);
  return length && Number.isFinite(length) && length > 0.001
    ? { x: v!.x / length, y: v!.y / length, z: v!.z / length }
    : undefined;
};
const shift = (p: Vector3, n: Vector3, d: number): Vector3 => ({
  x: p.x + n.x * d,
  y: p.y + n.y * d,
  z: p.z + n.z * d,
});
const faceNormal = (face: string | undefined) =>
  (
    ({
      Up: offsets[3],
      Down: offsets[4],
      East: offsets[1],
      West: offsets[2],
      South: offsets[5],
      North: offsets[6],
    }) as Record<string, Vector3>
  )[face ?? ""];
export const resolveStormExplosionSurface = (
  dimension: Dimension,
  raw: Vector3,
  normal?: Vector3,
  motion?: Vector3,
  known?: Block,
): Surface => {
  begin();
  const result: Surface = {
    rawContactPoint: { ...raw },
    resolvedExplosionPoint: { ...raw },
    surfaceProjected: false,
    surfaceProjectionDistance: 0,
    surfaceNormal: unit(normal),
  };
  const cache = new Map<string, Block | undefined>();
  if (
    known &&
    known.location.x === Math.floor(raw.x) &&
    known.location.y === Math.floor(raw.y) &&
    known.location.z === Math.floor(raw.z) &&
    loaded(dimension, raw)
  )
    cache.set(`${known.location.x},${known.location.y},${known.location.z}`, known);
  const max = Math.max(0, setting("surface_radius", 4, 6));
  const read = (p: Vector3) => {
    const key = `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
    if (cache.has(key)) return cache.get(key);
    if (!loaded(dimension, p)) return;
    if (cache.size >= 32 || surfaceQueries >= Math.floor(setting("surface_queries_per_tick", 96, 192)))
      return;
    surfaceQueries++;
    STORM_TERRAIN_EFFECTS.surfaceQueries++;
    const block = (countRuntimeOperation("blockQueries"), dimension.getBlock(p));
    cache.set(key, block);
    return block;
  };
  try {
    const first = read(raw);
    if (!first) {
      result.surfaceFallbackReason = "surface unavailable or tick budget";
      STORM_TERRAIN_EFFECTS.surfaceFallbacks++;
      return result;
    }
    if (first.isAir) return result;
    STORM_TERRAIN_EFFECTS.surfaceAttempts++;
    const inverse = unit(motion && { x: -motion.x, y: -motion.y, z: -motion.z }),
      preferred = result.surfaceNormal ?? inverse,
      directions = [
        result.surfaceNormal,
        inverse,
        ...offsets
          .slice(1)
          .sort((a, b) =>
            preferred ? (b.x - a.x) * preferred.x + (b.y - a.y) * preferred.y + (b.z - a.z) * preferred.z : 0,
          ),
      ].filter((v): v is Vector3 => !!v);
    const used = new Set<string>();
    for (const n of directions) {
      const key = `${n.x},${n.y},${n.z}`;
      if (used.has(key)) continue;
      used.add(key);
      for (let d = 0.25; d <= max; d += 0.25) {
        const point = shift(raw, n, d),
          block = read(point);
        if (!block) break;
        if (block.isAir) {
          result.resolvedExplosionPoint = point;
          result.surfaceProjected = true;
          result.surfaceProjectionDistance = d;
          result.surfaceNormal = n;
          STORM_TERRAIN_EFFECTS.surfaceSuccesses++;
          return result;
        }
        if (!safeStormAttackBlock(block)) break;
      }
    }
    result.surfaceFallbackReason =
      cache.size >= 32
        ? "surface query limit"
        : surfaceQueries >= Math.floor(setting("surface_queries_per_tick", 96, 192))
          ? "surface tick budget"
          : "no exposed face within radius";
  } catch (error) {
    result.surfaceFallbackReason = "surface lookup failed";
    reportCaughtError("stormTerrainExplosions", "resolve contact surface", error, { cooldownTicks: 100 });
  }
  if (result.surfaceFallbackReason) STORM_TERRAIN_EFFECTS.surfaceFallbacks++;
  return result;
};
const predictSmack = (job: Job) => {
  const a = job.attack,
    giant = giantContactState(a);
  if (
    !giant ||
    job.predictive ||
    predictions.has(a) ||
    !a.expectedTicks ||
    system.currentTick - a.started < a.expectedTicks * 0.8
  )
    return;
  const prediction: Prediction = {
    predictionUsed: true,
    predictionAccepted: false,
    predictiveExplosionSpawned: false,
  };
  predictions.set(a, prediction);
  STORM_TERRAIN_EFFECTS.predictiveAttempts++;
  const reject = (reason: string) => {
    prediction.predictionRejectedReason = reason;
    STORM_TERRAIN_EFFECTS.predictiveRejected++;
    giantContactMarker(
      job.stormId,
      job.dimension,
      a,
      "prediction-rejected",
      prediction.predictedRawPoint ?? job.point,
      reason,
    );
  };
  if (giant.stats.closed || a.stage === "cancelled") {
    reject("attack ended");
    return;
  }
  const direction = unit(job.motion);
  if (!direction || !job.raw) {
    reject("no physical sweep motion");
    return;
  }
  const reach = Math.max(6, Math.min(12, setting("prediction_distance", 8, 12))),
    raw = shift(job.raw, direction, reach);
  prediction.predictionDirection = direction;
  prediction.predictionDistance = reach;
  prediction.predictedRawPoint = { ...raw };
  giantContactMarker(job.stormId, job.dimension, a, "prediction-direction", shift(job.raw, direction, 2));
  giantContactMarker(job.stormId, job.dimension, a, "prediction-raw", raw);
  const normal = unit(job.normal),
    points = [
      raw,
      ...(normal
        ? [0.5, -0.5, 1, -1, 2, -2].map((d) => shift(raw, normal, d))
        : offsets.slice(1).map((n) => shift(raw, n, 1))),
    ];
  let terrain: Vector3 | undefined;
  try {
    for (const point of points) {
      if (!loaded(job.dimension, point)) continue;
      const block = (countRuntimeOperation("blockQueries"), job.dimension.getBlock(point));
      if (block && !block.isAir) {
        if (!safeStormAttackBlock(block)) {
          reject("protected predicted terrain");
          return;
        }
        terrain = point;
        break;
      }
    }
  } catch {
    reject("predicted terrain unavailable");
    return;
  }
  if (!terrain) {
    reject("no predicted terrain");
    return;
  }
  const surface = resolveStormExplosionSurface(job.dimension, terrain, normal, direction);
  prediction.predictedRawPoint = { ...terrain };
  prediction.predictedSurfacePoint = { ...surface.resolvedExplosionPoint };
  if (
    !surface.surfaceProjected &&
    !(countRuntimeOperation("blockQueries"), job.dimension.getBlock(surface.resolvedExplosionPoint))?.isAir
  ) {
    reject("predicted terrain has no exposed surface");
    return;
  }
  if (
    distance(job.raw, surface.resolvedExplosionPoint) > 12 ||
    distance(job.raw, surface.resolvedExplosionPoint) < 6
  ) {
    reject("predicted surface outside distance bounds");
    return;
  }
  giantContactMarker(job.stormId, job.dimension, a, "prediction-surface", surface.resolvedExplosionPoint);
  const accepted = queueStormTerrainExplosion(job.stormId, job.dimension, a, terrain, {
    normal: surface.surfaceNormal,
    motion: direction,
    surface,
    node: job.node,
    predictive: true,
    notBefore:
      system.currentTick + Math.max(2, Math.min(5, Math.floor(setting("prediction_delay_ticks", 3, 5)))),
  });
  if (!accepted) {
    reject("prediction queue or spatial budget");
    return;
  }
  prediction.predictionAccepted = true;
};

const requestStormTerrainExplosion = (
  stormId: string,
  dimension: Dimension,
  attack: StormAttack,
  point: Vector3,
  options: ContactOptions = {},
) => {
  if (!enabled() || !loaded(dimension, point) || (attack.stage === "cancelled" && !attack.committed))
    return false;
  const giant = giantContactState(attack),
    segment = giant?.stats.segments.find((s) => s.node === options.node),
    section = segment?.section ?? 2,
    region = giant
      ? `${Math.floor(point.x / 2)},${Math.floor(point.y / 2)},${Math.floor(point.z / 2)}`
      : undefined;
  const reject = (reason: string) => {
    attack.rejections ??= {};
    attack.rejections[reason] = (attack.rejections[reason] ?? 0) + 1;
    STORM_TERRAIN_EFFECTS.rejected++;
    if (giant) {
      if (reason === "same terrain region") giant.stats.sameRegionRejections++;
      else if (reason === "explosion spacing") giant.stats.spatialRejections++;
      else if (reason.includes("queue")) giant.stats.queueRejections++;
      else if (reason === "explosion cooldown") giant.stats.timeCooldownRejections++;
      giantContactMarker(stormId, dimension, attack, "rejected", point, reason);
    }
    return false;
  };
  if (giant) {
    if (giant.stats.closed) return reject("contact tracking closed");
    if (giant.regions.has(region!)) return reject("same terrain region");
  }
  const contacts = (attack.terrainExplosionContacts ??= []),
    spacing = options.penetration ? 0.5 : Math.max(0.5, setting("spacing", 6, 12));
  const limit = stormExplosionAllowance(attack);
  const reason =
    contacts.length >= limit
      ? "explosion attack limit"
      : (giant ? contacts : [...contacts, ...(resolvedContacts.get(attack) ?? [])]).some(
            (p) => distance(p, point) < spacing,
          )
        ? "explosion spacing"
        : !giant && system.currentTick < (attack.terrainExplosionNextTick ?? 0)
          ? "explosion cooldown"
          : jobs.filter((j) => j.stormId === stormId && !j.reward).length >=
              setting("pending_per_storm", 16, 64)
            ? "explosion storm queue limit"
            : jobs.length >= 128
              ? "explosion queue limit"
              : undefined;
  if (reason) return reject(reason);
  if (giant) {
    const quota = sectionAllowance(),
      late = lateAttack(attack);
    if (giant.stats.sectionRequests[section] >= quota && (!late || options.predictive))
      return reject("limb section reservation");
    if (options.predictive && !late) return reject("physical limb priority");
  }
  const project = () =>
      resolveStormExplosionSurface(
        dimension,
        point,
        options.normal ?? (attack.block ? attack.normal : undefined),
        options.motion,
        options.block,
      ),
    surface =
      options.surface ??
      (options.penetration
        ? {
            rawContactPoint: { ...point },
            resolvedExplosionPoint: { ...point },
            surfaceProjected: false,
            surfaceProjectionDistance: 0,
          }
        : giant
          ? measureGiant(stormId + "/" + giant.owner, "contact/projection", project)
          : project()),
    resolved = surface.resolvedExplosionPoint;
  if (
    (resolvedContacts.get(attack) ?? []).some((p) => distance(p, resolved) < spacing) ||
    contacts.some((p) => distance(p, point) < spacing)
  )
    return reject("explosion spacing");
  if (giant && surface.surfaceFallbackReason?.includes("budget"))
    return reject("surface projection deferred");
  if (!options.predictive) presentations.set(attack, surface);
  giantContactMarker(stormId, dimension, attack, "raw-contact", point);
  if (surface.surfaceProjected) giantContactMarker(stormId, dimension, attack, "surface", resolved);
  attack.terrainExplosionContacts ??= [];
  attack.terrainExplosionContacts.push({ ...point });
  const surfaces = resolvedContacts.get(attack) ?? [];
  surfaces.push({ ...resolved });
  resolvedContacts.set(attack, surfaces);
  attack.terrainExplosionNextTick =
    system.currentTick + (giant ? 0 : Math.floor(setting("cooldown_ticks", 0, 40)));
  attack.terrainExplosionsRequested = (attack.terrainExplosionsRequested ?? 0) + 1;
  if (giant) {
    giant.regions.add(region!);
    giant.stats.contactEnters++;
    giant.stats.sectionRequests[section]++;
    if (segment) {
      segment.requests++;
      segment.raw = { ...point };
      segment.resolved = { ...resolved };
    }
    attack.committed = attack.impactValid = true;
    attack.contactTick = system.currentTick;
    giantContactMarker(stormId, dimension, attack, "request", point);
  }
  attack.effectsPending = (attack.effectsPending ?? 0) + 1;
  jobs.push({
    standalone: options.standalone,
    node: options.node,
    stormId,
    dimension,
    attack,
    point: { ...resolved },
    raw: { ...point },
    normal: surface.surfaceNormal,
    motion: options.motion && { ...options.motion },
    predictive: options.predictive,
    notBefore: options.notBefore,
    penetration: options.penetration,
    until: system.currentTick + 100,
  });
  STORM_TERRAIN_EFFECTS.queued++;
  STORM_TERRAIN_EFFECTS.pending = jobs.length;
  STORM_TERRAIN_EFFECTS.peakPending = Math.max(STORM_TERRAIN_EFFECTS.peakPending, jobs.length);
  return true;
};
export const queueStormTerrainExplosion = (
  stormId: string,
  dimension: Dimension,
  attack: StormAttack,
  point: Vector3,
  options: ContactOptions = {},
) => {
  const giant = giantContactState(attack);
  return giant
    ? measureGiant(stormId + "/" + giant.owner, "contact/selection", () =>
        requestStormTerrainExplosion(stormId, dimension, attack, point, options),
      )
    : requestStormTerrainExplosion(stormId, dimension, attack, point, options);
};
export const queueStormStabContinuation = (stormId: string, dimension: Dimension, attack: StormAttack) => {
  const tip = attack.tipPosition,
    from = attack.point,
    reject = (reason: string) => {
      attack.rejections ??= {};
      attack.rejections[reason] = (attack.rejections[reason] ?? 0) + 1;
      return false;
    };
  if (
    attack.kind !== "stab" ||
    !attack.committed ||
    !attack.impactValid ||
    attack.terrainExplosionContacts?.length !== 1
  )
    return reject("no committed surface impact");
  if (!tip || tip.y >= from.y - 0.5) return reject("no downward penetration");
  const span = distance(from, tip);
  if (span > 8) return reject("penetration path exceeds bounded search");
  const steps = Math.max(1, Math.ceil(span * 2));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps,
      point = {
        x: from.x + (tip.x - from.x) * t,
        y: from.y + (tip.y - from.y) * t,
        z: from.z + (tip.z - from.z) * t,
      };
    if (!loaded(dimension, point)) return reject("unloaded penetration path");
    try {
      if (!safeStormAttackBlock((countRuntimeOperation("blockQueries"), dimension.getBlock(point))))
        return reject("protected or empty penetration path");
    } catch {
      return reject("penetration terrain unavailable");
    }
  }
  return queueStormTerrainExplosion(stormId, dimension, attack, tip, {
    penetration: true,
    motion: { x: tip.x - from.x, y: tip.y - from.y, z: tip.z - from.z },
  });
};
export const queueStormContactExplosion = (
  stormId: string,
  dimension: Dimension,
  point: Vector3,
  normal?: Vector3,
  motion?: Vector3,
) => {
  const pose = { yaw: 0, pitch: 0, curl: 0, extension: 1 };
  const attack: StormAttack = {
    source: "procedural contact",
    kind: "smack",
    stage: "impact",
    started: system.currentTick,
    dimension: dimension.id,
    point: { ...point },
    normal: { x: 0, y: 1, z: 0 },
    origin: { ...point },
    rotation: { x: 0, y: 0 },
    windup: pose,
    strike: pose,
    solverError: 0,
    impactValid: true,
    committed: true,
    explosionsRequested: 1,
    explosionsSpawned: 0,
    explosionsCompleted: 0,
    growthAwarded: 0,
    executionMs: 0,
  };
  return queueStormTerrainExplosion(stormId, dimension, attack, point, { normal, motion });
};
export const queueStormRewardExplosions = (
  stormId: string,
  dimension: Dimension,
  attack: StormAttack,
  points: Vector3[],
  reward: (entity: Entity) => void,
) => {
  if (jobs.length + points.length > 128 || points.length !== 3 || !points.every((p) => loaded(dimension, p)))
    return false;
  for (const point of points)
    jobs.push({ stormId, dimension, attack, point: { ...point }, until: system.currentTick + 100, reward });
  attack.effectsPending = (attack.effectsPending ?? 0) + points.length;
  STORM_TERRAIN_EFFECTS.pending = jobs.length;
  return true;
};
const rejectPredictiveJob = (job: Job, reason: string) => {
  const prediction = predictions.get(job.attack);
  if (!job.predictive || !prediction || prediction.predictionRejectedReason) return;
  prediction.predictionRejectedReason = reason;
  STORM_TERRAIN_EFFECTS.predictiveRejected++;
  giantContactMarker(job.stormId, job.dimension, job.attack, "prediction-rejected", job.point, reason);
};
export const runStormTerrainExplosions = () => {
  begin();
  const at = Date.now(),
    budget = Math.floor(setting("per_tick", 2, 8));
  for (let i = jobs.length - 1; i >= 0; i--)
    if (jobs[i].until < system.currentTick || !enabled()) {
      const job = jobs.splice(i, 1)[0];
      rejectPredictiveJob(job, "prediction expired or disabled");
      job.attack.effectsPending = Math.max(0, (job.attack.effectsPending ?? 1) - 1);
      job.attack.effectsFailure = "queued explosion expired or disabled";
      if (job.reward) job.attack.failure = "reward explosion expired or disabled";
      STORM_TERRAIN_EFFECTS.expired++;
    }
  for (let i = sweeps.length - 1; i >= 0; i--)
    if (sweeps[i].until < system.currentTick || !enabled()) sweeps.splice(i, 1);
  processSweeps();
  for (const [id, until] of completedSources) if (until < system.currentTick) completedSources.delete(id);
  for (const [id, until] of rewardSources) if (until < system.currentTick) rewardSources.delete(id);
  for (const [id, until] of nextStormSpawn) if (until < system.currentTick) nextStormSpawn.delete(id);
  for (const [id, job] of active)
    if (job.until < system.currentTick) {
      active.delete(id);
      job.attack.effectsFailure = "terrain explosion completion timed out";
      STORM_TERRAIN_EFFECTS.expired++;
    }
  while (jobs.length && spawns < budget) {
    const ready = (j: Job) =>
      system.currentTick >= (j.notBefore ?? 0) &&
      (!j.penetration || (j.attack.terrainExplosionsSpawned ?? 0) > 0) &&
      active.size < setting("active_global", 16, 64) &&
      (j.reward ||
        j.penetration ||
        giantContactState(j.attack) ||
        system.currentTick >= (nextStormSpawn.get(j.stormId) ?? 0)) &&
      Array.from(active.values()).filter((a) => a.stormId === j.stormId).length <
        setting("active_per_storm", 4, 16);
    let index = jobs.findIndex((j) => j.attack.kind === "stab" && !j.reward && ready(j));
    if (index < 0) index = jobs.findIndex((j) => !j.predictive && ready(j));
    if (index < 0) index = jobs.findIndex(ready);
    if (index < 0) break;
    const job = jobs.splice(index, 1)[0],
      a = job.attack;
    a.effectsPending = Math.max(0, (a.effectsPending ?? 1) - 1);
    if (
      job.until < system.currentTick ||
      !enabled() ||
      !loaded(job.dimension, job.point) ||
      (a.stage === "cancelled" && !a.committed)
    ) {
      STORM_TERRAIN_EFFECTS.expired++;
      rejectPredictiveJob(job, "prediction expired, disabled or unloaded");
      a.effectsFailure = "terrain explosion expired, disabled or unloaded";
      continue;
    }
    if (job.penetration)
      try {
        if (
          !safeStormAttackBlock((countRuntimeOperation("blockQueries"), job.dimension.getBlock(job.point)))
        ) {
          a.rejections ??= {};
          a.rejections["penetration terrain changed"] =
            (a.rejections["penetration terrain changed"] ?? 0) + 1;
          continue;
        }
      } catch {
        a.rejections ??= {};
        a.rejections["penetration terrain unavailable"] =
          (a.rejections["penetration terrain unavailable"] ?? 0) + 1;
        continue;
      }
    if (job.predictive)
      try {
        if (
          giantContactState(a)?.stats.closed ||
          a.stage === "cancelled" ||
          !job.raw ||
          !loaded(job.dimension, job.raw) ||
          !safeStormAttackBlock((countRuntimeOperation("blockQueries"), job.dimension.getBlock(job.raw))) ||
          !(countRuntimeOperation("blockQueries"), job.dimension.getBlock(job.point))?.isAir
        ) {
          rejectPredictiveJob(job, "predicted terrain changed or attack ended");
          continue;
        }
      } catch {
        rejectPredictiveJob(job, "predicted terrain unavailable at spawn");
        continue;
      }
    spawns++;
    STORM_TERRAIN_EFFECTS.attempts++;
    a.explosionSpawnAttempts = (a.explosionSpawnAttempts ?? 0) + 1;
    if (job.reward) STORM_TERRAIN_EFFECTS.rewardAttempts++;
    else {
      STORM_TERRAIN_EFFECTS.fullAttempts++;
      if (!giantContactState(a))
        nextStormSpawn.set(
          job.stormId,
          system.currentTick + Math.floor(setting("storm_interval_ticks", 4, 40)),
        );
    }
    try {
      const entity = job.dimension.spawnEntity(
        job.standalone || a.devourStab ? "decayed:tentacle_explosion" : "decayed:storm_explosion",
        job.point,
        {
          spawnEvent: a.devourStab
            ? "decayed:devour_stab_impact"
            : !job.reward && a.kind === "smack"
              ? "decayed:tentacle_smack_impact"
              : "decayed:tentacle_impact",
        },
      );
      if (!entity?.isValid) throw new Error("storm_explosion spawn returned no valid entity");
      if (!job.reward && giantContactState(a)) {
        const segment = giantContactState(a)!.stats.segments.find((s) => s.node === job.node);
        if (segment) segment.spawns++;
        giantContactMarker(job.stormId, job.dimension, a, "spawn", job.point);
      }
      if (!a.devourStab && !job.reward && a.kind === "stab")
        for (const id of ["decayed:attack_explosion", "decayed:storm_shockwave_area"])
          try {
            job.dimension.spawnParticle(id, job.point);
          } catch (error) {
            reportCaughtError("stormTerrainExplosions", "stab impact particle", error, {
              cooldownTicks: 100,
            });
          }
      if (job.reward) {
        try {
          job.reward(entity);
        } catch (error) {
          entity.remove();
          throw error;
        }
        rewardSources.set(entity.id, system.currentTick + 100);
        active.set(entity.id, job);
        STORM_TERRAIN_EFFECTS.rewardSpawned++;
        a.explosionsSpawned++;
        a.explosionsSpawnedTotal = (a.explosionsSpawnedTotal ?? 0) + 1;
      } else {
        active.set(entity.id, job);
        STORM_TERRAIN_EFFECTS.spawned++;
        a.terrainExplosionsSpawned = (a.terrainExplosionsSpawned ?? 0) + 1;
        if (a.kind !== "stab") {
          a.explosionsSpawned++;
          a.explosionsSpawnedTotal = (a.explosionsSpawnedTotal ?? 0) + 1;
        }
        if (job.predictive) {
          const prediction = predictions.get(a);
          if (prediction) prediction.predictiveExplosionSpawned = true;
          STORM_TERRAIN_EFFECTS.predictiveSpawned++;
          giantContactMarker(job.stormId, job.dimension, a, "prediction-spawn", job.point);
        } else
          try {
            predictSmack(job);
          } catch (error) {
            const prediction = predictions.get(a);
            if (prediction) {
              prediction.predictionRejectedReason = "prediction lookup failed";
              STORM_TERRAIN_EFFECTS.predictiveRejected++;
            }
            reportCaughtError("stormTerrainExplosions", "predict smack", error, { cooldownTicks: 100 });
          }
      }
    } catch (error) {
      rejectPredictiveJob(job, "predictive spawn failed");
      a.effectsFailure = String(error);
      STORM_TERRAIN_EFFECTS.failures++;
      if (job.reward) STORM_TERRAIN_EFFECTS.rewardFailures++;
      else STORM_TERRAIN_EFFECTS.fullFailures++;
      STORM_TERRAIN_EFFECTS.lastError = String(error);
      if (job.reward) a.failure = "reward explosion spawn failed";
      reportCaughtError("stormTerrainExplosions", "spawn terrain impact", error, { cooldownTicks: 100 });
    }
  }
  STORM_TERRAIN_EFFECTS.pending = jobs.length;
  STORM_TERRAIN_EFFECTS.active = active.size;
  setRuntimeGauge("systems/stormTerrainExplosions/pending", "queueDepth", jobs.length);
  setRuntimeGauge("systems/stormTerrainExplosions/sweeps", "queueDepth", sweeps.length);
  setRuntimeGauge("systems/stormTerrainExplosions", "activeEntities", active.size);
  STORM_TERRAIN_EFFECTS.peakActive = Math.max(STORM_TERRAIN_EFFECTS.peakActive, active.size);
  STORM_TERRAIN_EFFECTS.processingMs = Date.now() - at;
  STORM_TERRAIN_EFFECTS.peakProcessingMs = Math.max(
    STORM_TERRAIN_EFFECTS.peakProcessingMs,
    STORM_TERRAIN_EFFECTS.processingMs,
  );
};
world.beforeEvents.explosion.subscribe(
  profileCallback("systems/stormTerrainExplosions/event:ExplosionBeforeEventSignal", (event) => {
    const job = event.source && active.get(event.source.id);
    if (!job) return;
    try {
      if (!enabled()) {
        event.cancel = true;
        return;
      }
      const blocks = event.getImpactedBlocks();
      STORM_TERRAIN_EFFECTS.candidateBlocks += blocks.length;
      event.setImpactedBlocks(
        selectStormCraterBlocks(
          blocks,
          job.raw ?? job.point,
          job.reward || job.standalone ? undefined : job.attack.kind,
          job.motion,
          job.attack.devourStab?.strength,
        ),
      );
    } catch (error) {
      event.cancel = true;
      job.attack.effectsFailure = "terrain explosion safety failed";
      reportCaughtError("stormTerrainExplosions", "filter terrain impact", error, { cooldownTicks: 100 });
    }
  }),
);
world.afterEvents.explosion.subscribe(
  profileCallback("systems/stormTerrainExplosions/event:ExplosionAfterEventSignal", (event) => {
    const id = event.source?.id;
    if (id && rewardSources.delete(id)) STORM_TERRAIN_EFFECTS.rewardCompleted++;
    const job = id && active.get(id);
    if (!job) return;
    const count = event.getImpactedBlocks().length;
    STORM_TERRAIN_EFFECTS.affectedBlocks += count;
    affectedBlocks.set(job.attack, (affectedBlocks.get(job.attack) ?? 0) + count);
    if (!job.reward) {
      job.attack.terrainExplosionsCompleted = (job.attack.terrainExplosionsCompleted ?? 0) + 1;
      if (job.attack.kind !== "stab") job.attack.explosionsCompleted++;
    }
    STORM_TERRAIN_EFFECTS.impacts++;
    STORM_TERRAIN_EFFECTS.completed++;
    active.delete(id!);
    if (!job.reward)
      try {
        shakeImpact(job);
      } catch (error) {
        reportCaughtError("stormTerrainExplosions", "present impact camera shake", error, {
          cooldownTicks: 100,
        });
      }
    completedSources.set(id!, system.currentTick + 2);
  }),
);
world.beforeEvents.entityHurt.subscribe(
  profileCallback("systems/stormTerrainExplosions/event:EntityHurtBeforeEventSignal", (event) => {
    const id = event.damageSource.damagingEntity?.id ?? event.damageSource.damagingProjectile?.id;
    if (id && (active.has(id) || completedSources.has(id))) event.cancel = true;
  }),
);
world.afterEvents.entityRemove.subscribe(
  profileCallback("systems/stormTerrainExplosions/event:EntityRemoveAfterEventSignal", (event) => {
    const id = event.removedEntityId;
    if (!active.has(id)) return;
    scheduleNextTick("systems/stormTerrainExplosions", "gameplay", () => {
      const job = active.get(id);
      if (!job) return;
      active.delete(id);
      job.attack.effectsFailure = "terrain explosion removed before impact";
      if (!job.reward) job.attack.explosionsRemovedEarly = (job.attack.explosionsRemovedEarly ?? 0) + 1;
    });
  }),
);
const contact = (s: Sweep, from: Vector3, to: Vector3) => {
  if (!loaded(s.dimension, from) || !loaded(s.dimension, to)) return;
  const giant = giantContactState(s.attack);
  if (giant?.stats.closed) return;
  if (giant && s.queryTick !== system.currentTick) {
    s.queryTick = system.currentTick;
    s.queries?.clear();
  }
  probes++;
  STORM_TERRAIN_EFFECTS.probes++;
  if (giant) {
    giant.stats.sweepSamples++;
    const segment = giant.stats.segments.find((n) => n.node === s.tracks?.[s.index]?.node);
    if (segment) segment.samples++;
  }
  const at = Date.now();
  try {
    const span = distance(from, to),
      key = giant
        ? span > 0.02
          ? `${from.x},${from.y},${from.z}:${to.x},${to.y},${to.z}`
          : `block:${Math.floor(to.x)},${Math.floor(to.y)},${Math.floor(to.z)}`
        : undefined;
    let query = key ? s.queries?.get(key) : undefined;
    if (query && giant) giant.stats.queryCacheHits++;
    if (!query) {
      if (giant) {
        giant.stats.blockQueries++;
        if (span > 0.02) giant.stats.nativeRaycasts++;
      }
      const hit =
        span > 0.02
          ? giant && isRuntimeProfileEnabled()
            ? measureGiant(
                s.stormId + "/" + giant.owner,
                "contact/raycast",
                () => (
                  countRuntimeOperation("raycasts"),
                  s.dimension.getBlockFromRay(
                    from,
                    { x: (to.x - from.x) / span, y: (to.y - from.y) / span, z: (to.z - from.z) / span },
                    { maxDistance: span, includeLiquidBlocks: false, includePassableBlocks: false },
                  )
                ),
              )
            : (countRuntimeOperation("raycasts"),
              s.dimension.getBlockFromRay(
                from,
                { x: (to.x - from.x) / span, y: (to.y - from.y) / span, z: (to.z - from.z) / span },
                { maxDistance: span, includeLiquidBlocks: false, includePassableBlocks: false },
              ))
          : undefined;
      if (giant && !hit) giant.stats.nativeBlockQueries++;
      query = {
        hit,
        block:
          hit?.block ??
          (giant && isRuntimeProfileEnabled()
            ? measureGiant(
                s.stormId + "/" + giant.owner,
                "contact/block",
                () => (countRuntimeOperation("blockQueries"), s.dimension.getBlock(to)),
              )
            : (countRuntimeOperation("blockQueries"), s.dimension.getBlock(to))),
      };
      if (key) s.queries?.set(key, query);
    }
    const { hit, block } = query;
    if (!safeStormAttackBlock(block)) {
      if (hit) {
        if (giant) {
          if (giantContactDebugEnabled(s.stormId, giant.owner))
            giantContactMarker(
              s.stormId,
              s.dimension,
              s.attack,
              "rejected",
              {
                x: hit.block.location.x + hit.faceLocation.x,
                y: hit.block.location.y + hit.faceLocation.y,
                z: hit.block.location.z + hit.faceLocation.z,
              },
              "protected terrain",
            );
        } else s.blocked = true;
      }
      return;
    }
    const p = hit
      ? {
          x: hit.block.location.x + hit.faceLocation.x,
          y: hit.block.location.y + hit.faceLocation.y,
          z: hit.block.location.z + hit.faceLocation.z,
        }
      : to;
    if (giant) {
      giant.stats.terrainIntersections++;
      const segment = giant.stats.segments.find((n) => n.node === s.tracks?.[s.index]?.node);
      if (segment) segment.contacts++;
    }
    if (
      s.body &&
      Math.hypot(
        ...s.body.axes.map(
          (axis) =>
            ((p.x - s.body!.center.x) * axis.x +
              (p.y - s.body!.center.y) * axis.y +
              (p.z - s.body!.center.z) * axis.z) /
            (axis.x ** 2 + axis.y ** 2 + axis.z ** 2) /
            0.5,
        ),
      ) < 1
    ) {
      if (giant) giantContactMarker(s.stormId, s.dimension, s.attack, "rejected", p, "body exclusion");
      return;
    }
    if (giant) giantContactMarker(s.stormId, s.dimension, s.attack, "contact", p);
    s.attack.terrainContactCount = (s.attack.terrainContactCount ?? 0) + 1;
    STORM_TERRAIN_EFFECTS.contacts++;
    if ((s.tracks?.[s.index]?.node ?? s.indices[s.index]) === s.next.length - 1)
      STORM_TERRAIN_EFFECTS.tipContacts++;
    else STORM_TERRAIN_EFFECTS.distalContacts++;
    const deferred = s.attack.rejections?.["surface projection deferred"] ?? 0;
    const node = s.tracks?.[s.index]?.node,
      moving =
        giant && node !== undefined
          ? [node - 1, node].sort(
              (a, b) => distance(s.previous[b], s.next[b]) - distance(s.previous[a], s.next[a]),
            )[0]
          : undefined,
      motion =
        moving === undefined
          ? { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
          : {
              x: s.next[moving].x - s.previous[moving].x,
              y: s.next[moving].y - s.previous[moving].y,
              z: s.next[moving].z - s.previous[moving].z,
            };
    if (
      queueStormTerrainExplosion(s.stormId, s.dimension, s.attack, p, {
        node,
        block,
        normal: faceNormal(hit?.face) ?? (s.attack.block ? s.attack.normal : undefined),
        motion,
      })
    ) {
      s.attack.terrainContactPosition = { ...p };
      return p;
    }
    s.deferred = (s.attack.rejections?.["surface projection deferred"] ?? 0) > deferred;
  } catch (error) {
    s.attack.effectsFailure = String(error);
    reportCaughtError("stormTerrainExplosions", "sample terrain trajectory", error, { cooldownTicks: 100 });
  } finally {
    STORM_TERRAIN_EFFECTS.probeMs += Date.now() - at;
    STORM_TERRAIN_EFFECTS.peakProbeMs = Math.max(
      STORM_TERRAIN_EFFECTS.peakProbeMs,
      STORM_TERRAIN_EFFECTS.probeMs,
    );
  }
};
const giantAllowanceExhausted = (attack: StormAttack) =>
  !!giantContactState(attack) &&
  (attack.terrainExplosionContacts?.length ?? 0) >= stormExplosionAllowance(attack);
const processSweeps = () => {
  const budget = Math.floor(setting("probes_per_tick", 64, 128));
  let scans = 128;
  while (sweeps.length && probes < budget && scans-- > 0) {
    const s = sweeps.shift()!;
    if (giantAllowanceExhausted(s.attack)) {
      giantContactState(s.attack)!.stats.budgetSkippedTrajectories++;
      continue;
    }
    if (
      s.blocked ||
      s.until < system.currentTick ||
      !enabled() ||
      giantContactState(s.attack)?.stats.closed ||
      (s.attack.stage === "cancelled" && !s.attack.committed)
    )
      continue;
    if (
      jobs.length >= 128 ||
      jobs.filter((j) => j.stormId === s.stormId && !j.reward).length >= setting("pending_per_storm", 16, 64)
    ) {
      sweeps.push(s);
      continue;
    }
    const i = s.indices[s.index],
      a = s.tracks?.[s.index]?.from ?? s.previous[i],
      b = s.tracks?.[s.index]?.to ?? s.next[i],
      steps = s.tracks
        ? 1
        : Math.min(64, Math.max(1, Math.ceil(distance(a, b) / Math.max(0.5, setting("spacing", 4, 12))))),
      offset = s.tracks?.[s.index]?.offset ?? offsets[s.offsetIndices?.[s.offset] ?? s.offset];
    const point = (t: number) =>
      s.tracks
        ? {
            x: (t ? b.x : a.x) + offset.x * (s.tracks?.[s.index]?.radius ?? s.radius),
            y: (t ? b.y : a.y) + offset.y * (s.tracks?.[s.index]?.radius ?? s.radius),
            z: (t ? b.z : a.z) + offset.z * (s.tracks?.[s.index]?.radius ?? s.radius),
          }
        : {
            x: a.x + (b.x - a.x) * t + offset.x * s.radius,
            y: a.y + (b.y - a.y) * t + offset.y * s.radius,
            z: a.z + (b.z - a.z) * t + offset.z * s.radius,
          };
    s.deferred = false;
    const giant = giantContactState(s.attack),
      section = giant?.stats.segments.find((segment) => segment.node === s.tracks?.[s.index]?.node)?.section,
      sectionFull =
        section !== undefined &&
        giant!.stats.sectionRequests[section] >= sectionAllowance() &&
        !lateAttack(s.attack);
    if (!sectionFull) {
      const from = point(s.step / steps),
        to = point((s.step + 1) / steps);
      if (giant && isRuntimeProfileEnabled())
        measureGiant(s.stormId + "/" + giant.owner, "contact/probe", () => contact(s, from, to));
      else contact(s, from, to);
    }
    if (s.deferred) {
      sweeps.push(s);
      break;
    }
    if (++s.step >= steps) {
      s.step = 0;
      if (++s.offset >= (s.offsetIndices?.length ?? offsets.length)) {
        s.offset = 0;
        s.index++;
      }
    }
    if (!s.blocked && s.index < (s.tracks?.length ?? s.indices.length)) sweeps.push(s);
  }
  STORM_TERRAIN_EFFECTS.pendingTrajectories = sweeps.length;
};
export const sampleStormTerrainTrajectory = (
  stormId: string,
  dimension: Dimension,
  attack: StormAttack,
  previous: Vector3[] | undefined,
  next: Vector3[],
  radius: number,
  body?: Body,
  radii: readonly number[] = [],
) => {
  begin();
  if (
    !enabled() ||
    !previous ||
    previous.length !== next.length ||
    next.length < 2 ||
    ![...previous, ...next].every((p) => Number.isFinite(p.x + p.y + p.z)) ||
    !Number.isFinite(radius) ||
    radius < 0 ||
    attack.stage === "preparing" ||
    attack.stage === "cancelled" ||
    (attack.kind === "stab" && !attack.committed)
  )
    return;
  if (attack.kind === "stab") {
    attack.tipPosition = { ...next[next.length - 1] };
    return;
  }
  const giant = giantContactState(attack);
  if (giant?.stats.closed) return;
  const start =
      attack.kind === "smack" ? Math.min(next.length - 1, Math.max(3, next.length - 4)) : next.length - 1,
    tip = next.length - 1;
  attack.tipPosition = { ...next[tip] };
  attack.sweptTrajectoryLength =
    (attack.sweptTrajectoryLength ?? 0) +
    Math.max(...next.slice(start).map((p, i) => distance(previous[start + i], p)));
  if (giantAllowanceExhausted(attack)) {
    giant!.stats.budgetSkippedFrames++;
    return;
  }
  const indices = giant
    ? giantContactNodes(previous, next)
    : [tip, ...Array.from({ length: next.length - start - 1 }, (_, i) => start + i)];
  const sweep: Sweep = {
    stormId,
    dimension,
    attack,
    previous: giant ? previous : previous.map((p) => ({ ...p })),
    next: giant ? next : next.map((p) => ({ ...p })),
    radius,
    body,
    indices,
    index: 0,
    step: 0,
    offset: 0,
    until: system.currentTick + 100,
  };
  if (giant) {
    giant.stats.sweptFrames++;
    giant.stats.trackedNodes = indices;
    giant.stats.nodeNames = indices.map((i) => giant.names[i - 1] ?? "tip");
    sweep.tracks = measureGiant(stormId + "/" + giant.owner, "contact/tracks", () =>
      giantContactTracks(attack, previous, next, radius, radii),
    );
    sweep.offsetIndices = [0];
    sweep.queries = new Map();
    sweep.queryTick = system.currentTick;
    giant.stats.radius = radius;
    giant.stats.sampleOffsets = sweep.offsetIndices;
    if (giantContactDebugEnabled(stormId, giant.owner)) {
      const debugTracks = [...sweep.tracks],
        radiusAt = debugTracks.findIndex((t) => t.offset);
      if (radiusAt >= 0) debugTracks.unshift(...debugTracks.splice(radiusAt, 1));
      const tipAt = debugTracks.findIndex((t) => t.node === tip && !t.offset);
      if (tipAt >= 0) debugTracks.splice(1, 0, ...debugTracks.splice(tipAt, 1));
      for (const track of debugTracks) {
        const offset = track.offset ?? { x: 0, y: 0, z: 0 },
          from = shift(track.from, offset, track.radius),
          to = shift(track.to, offset, track.radius);
        giantContactMarker(
          stormId,
          dimension,
          attack,
          track.offset ? "radius" : track.node === tip ? "tip" : "node",
          to,
        );
        giantContactMarker(stormId, dimension, attack, "previous", from);
        giantContactPath(stormId, dimension, attack, from, to);
      }
    }
  }
  if (sweeps.length < 64 && sweeps.filter((s) => s.attack === attack).length < 2) sweeps.push(sweep);
  else {
    attack.rejections ??= {};
    attack.rejections["trajectory queue limit"] = (attack.rejections["trajectory queue limit"] ?? 0) + 1;
    if (giant) giant.stats.droppedFrames++;
  }
  STORM_TERRAIN_EFFECTS.pendingTrajectories = sweeps.length;
  return !giant && probes < Math.floor(setting("probes_per_tick", 64, 128))
    ? contact(sweep, previous[tip], next[tip])
    : undefined;
};
export const finishStormGiantTrajectory = (attack: StormAttack) => {
  if (!giantContactState(attack)) return;
  finishGiantContact(attack);
  for (let i = sweeps.length - 1; i >= 0; i--) if (sweeps[i].attack === attack) sweeps.splice(i, 1);
  STORM_TERRAIN_EFFECTS.pendingTrajectories = sweeps.length;
};
export const stormTerrainExplosionDiagnostic = (attack: StormAttack | undefined) => ({
  kind: attack?.kind ?? null,
  rawContactPoint: null,
  resolvedExplosionPoint: null,
  surfaceProjected: false,
  surfaceProjectionDistance: 0,
  surfaceNormal: null,
  predictionUsed: false,
  predictionDirection: null,
  predictionDistance: 0,
  predictedRawPoint: null,
  predictedSurfacePoint: null,
  predictionAccepted: false,
  predictionRejectedReason: null,
  predictiveExplosionSpawned: false,
  ...(attack ? presentations.get(attack) : {}),
  ...(attack ? predictions.get(attack) : {}),
  tip: attack?.tipPosition ?? null,
  contact: attack?.terrainContactPosition ?? null,
  sweptLength: attack?.sweptTrajectoryLength ?? 0,
  contacts: attack?.terrainContactCount ?? 0,
  requested: attack?.terrainExplosionsRequested ?? 0,
  attempts: attack?.explosionSpawnAttempts ?? 0,
  spawned: attack?.terrainExplosionsSpawned ?? 0,
  impacts: attack?.terrainExplosionsCompleted ?? 0,
  rejections: attack?.rejections ?? {},
  pending: attack?.effectsPending ?? 0,
  active: STORM_TERRAIN_EFFECTS.active,
  pendingTrajectories: STORM_TERRAIN_EFFECTS.pendingTrajectories,
  blocksDestroyed: null,
  blocksAffected: attack ? (affectedBlocks.get(attack) ?? null) : null,
  tracking: giantContactDiagnostic(attack),
  activeForAttack: attack ? Array.from(active.values()).filter((j) => j.attack === attack).length : 0,
  lastSpawnError: attack?.effectsFailure ?? null,
  shared: STORM_TERRAIN_EFFECTS,
  falling: FALLING_EXPLOSION_STATS,
  processingMs: STORM_TERRAIN_EFFECTS.processingMs,
});

export const stormGiantContactStatus = (attack: StormAttack | undefined, owner: string) => {
  const stats = giantContactDiagnostic(attack);
  return `${owner} ${attack?.kind ?? "idle"} | nodes=${stats?.trackedNodes.length ?? 0} sweeps=${stats?.sweptFrames ?? 0} terrain=${stats?.terrainIntersections ?? 0} contacts=${stats?.contactEnters ?? 0} explosions=${attack?.terrainExplosionsSpawned ?? 0} rejectedSpatial=${stats?.spatialRejections ?? 0} sameRegion=${stats?.sameRegionRejections ?? 0} pending=${attack?.effectsPending ?? 0} projected=${attack && presentations.get(attack)?.surfaceProjected ? 1 : 0} predicted=${attack && predictions.get(attack)?.predictiveExplosionSpawned ? 1 : 0} cooldown=${stats?.timeCooldownRejections ?? 0}`;
};
onStormReloadCleanup((ids) => {
  for (let i = jobs.length - 1; i >= 0; i--) if (ids.has(jobs[i].stormId)) jobs.splice(i, 1);
  for (let i = sweeps.length - 1; i >= 0; i--) if (ids.has(sweeps[i].stormId)) sweeps.splice(i, 1);
  for (const [id, job] of active) if (ids.has(job.stormId)) active.delete(id);
  for (const id of ids) nextStormSpawn.delete(id);
});

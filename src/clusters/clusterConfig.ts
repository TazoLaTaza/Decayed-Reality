import { TERRAIN_MODEL_MASKS,TERRAIN_MODEL_TOPS,TERRAIN_MODEL_ANCHORS } from "./terrainModelMasks.js";
import type { Entity,Vector3 } from "@minecraft/server";
import { isCatalystState } from "../core/stormIdentity.js";
import { system,world } from "@minecraft/server";
import { HEAD_SEATS } from "../storm_head/config.js";
import { attachmentFrame,attachmentPoint } from "../storm_head/orientationMath.js";
import { stormTiltFrame } from "../storm_head/orientation.js";
import { beamOrigin } from "../storm_head/source.js";
import { Config } from "../customComponents/config.js";

export const CLUSTER_ENTITY_TYPE = "decayed:cluster" as const;
export const CLUSTER_TUNING = { generationMultiplier: 1, absorptionMultiplier: 1, maxActive: 256 };
export const CLUSTER_LIKE_TYPES = [
  "minecraft:slime",
  "minecraft:sulfur_cube",
  "minecraft:magma_cube",
] as const;

export const CLUSTER_TAGS = {
  managed: "cluster_managed",
  child: "cluster_child",
  leader: "cluster_group_leader",
  groupChild: "cluster_group_child",
  falling: "cluster_falling",
  beamOwned: "cluster_pull_beam",
  vortexOwned: "cluster_pull_vortex",
  displayOnly: "cluster_display_only",
  terrain: "terrain_clusters",
} as const;

export const CLUSTER_PROPERTIES = {
  pullable: "decayed:pullable",
  terrain: "decayed:terrain_cluster",
  terrainShape: "decayed:terrain_shape",
  flatVariant: "decayed:flat_variant",
  terrainMaterial: "decayed:terrain_material",
  terrainGrass: "decayed:terrain_grass",
  terrainTransparent: "decayed:terrain_transparent",
  terrainAbsorbing: "decayed:terrain_absorbing",
} as const;

export const CLUSTER_DYNAMIC = {
  blockType: "decayed:cluster_block",
  blockStates: "decayed:cluster_states",
  leaderId: "decayed:cluster_leader",
  offsetX: "decayed:cluster_offset_x",
  offsetY: "decayed:cluster_offset_y",
  offsetZ: "decayed:cluster_offset_z",
  pullMode: "decayed:cluster_pull_mode",
  sourceId: "decayed:cluster_source_id",
  terrainVariant: "decayed:terrain_variant",
} as const;

export const SPAWN_CONFIG = {
  radius: 35,
  surfaceRadius: 35,
  surfaceCheckInterval: 4,
  minimumRadius: 10,
  bodyCenterBias: 3.0,
  bodySpawnChance: 0.7,
  generalSpawnScale: 0.3,
  operationsPerTick: 15,
  queueLimit: 48,
  scheduledLimit: 96,
  scheduledPerTick: 3,
  pickAttempts: 30,
  verticalScan: 82,
  jobTickInterval: 4,
  shapeCandidateLimit: 72,
  shapeProbeRadius: 4,
  itemCleanupSingleRadius: 2,
  itemCleanupGroupRadius: 5,
  body: {
    interval: 2,
    intervalVariance: 5,
    staggerMin: 8,
    staggerMax: 24,
    groups: 1,
    singles: 3,
    radius: 5,
    minMembers: 3,
    maxMembers: 6,
  },
  beam: { radius: 12, minMembers: 2, maxMembers: 5 },
} as const;

export const COMMANDED_CLUSTER_RADII = [
  [0, 18],
  [4, 22],
  [7, 28],
  [9, 34],
  [10, 36],
  [20, 36],
  [28, 38],
  [36, 46],
] as const;

export const CATALYST_CLUSTER_CONFIG = {
  maxLiveClusters: 15,
  finalMaxLiveClusters: 64,
  maxActivePulls: 24,
  attemptsPerInterval: 2,
  interval: 3,
  maxGeneratedPerInterval: 2,
  minimumRadius: 4,
  spawnRadius: 16,
  phaseRadius: true,
  outputScaleByPhase: [
    [0, 1],
    [10, 1.5],
    [39, 4],
  ] as readonly (readonly [number, number])[],
  absorption: { offset: { x: 0, y: 3, z: 0 }, radius: 1.5 },
};
export const SEVERED_CLUSTER_ABSORPTION = { radius: 2 };
export const STORM_CLUSTER_ABSORPTION = { offset: { x: 0, y: 1, z: 0 }, radius: 9 };
export const COMMANDED_CLUSTER_ABSORPTION = {
  get radius() {
    return CATALYST_CLUSTER_CONFIG.absorption.radius;
  },
  get eventHorizon() {
    return CATALYST_CLUSTER_CONFIG.absorption.radius;
  },
  get centerYOffset() {
    return CATALYST_CLUSTER_CONFIG.absorption.offset.y;
  },
};
export const clusterAbsorptionConfig = (storm: Entity) =>
  isCatalystState(storm) ? CATALYST_CLUSTER_CONFIG.absorption : STORM_CLUSTER_ABSORPTION;
export const clusterAbsorptionTarget = (storm: Entity): Vector3 => {
  if ([14, 15].includes(storm.getComponent("minecraft:variant")?.value ?? 0)) {
    const headId = storm.getDynamicProperty("decayed:storm_head_center"),
      head = typeof headId === "string" ? world.getEntity(headId) : undefined;
    if (
      head?.isValid &&
      head.getDynamicProperty("decayed:storm_owner") === storm.id &&
      head.dimension.id === storm.dimension.id
    )
      return beamOrigin(head);
    const origin = storm.location,
      rotation = storm.getRotation(),
      frame = stormTiltFrame(storm, origin, rotation) ?? attachmentFrame(origin, rotation);
    return attachmentPoint(frame, HEAD_SEATS.severed[0]);
  }
  const { offset } = clusterAbsorptionConfig(storm),
    p = storm.location,
    yaw = (storm.getRotation().y * Math.PI) / 180,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return { x: p.x + offset.x * c - offset.z * s, y: p.y + offset.y, z: p.z + offset.x * s + offset.z * c };
};
export const catalystOutputScale = (stage: number): number => {
  if (stage >= 0 && stage < 10) return 0.2;
  let scale = 1;
  for (const [checkpoint, value] of CATALYST_CLUSTER_CONFIG.outputScaleByPhase) {
    if (stage < checkpoint) break;
    scale = value;
  }
  return Math.max(0, scale);
};

export const commandedClusterRadius = (rawStage: number): number => {
  const stage = rawStage >= 101 && rawStage <= 104 ? 10 : rawStage;
  if (stage < 0 || stage >= 40) return 0;
  if (!CATALYST_CLUSTER_CONFIG.phaseRadius) return CATALYST_CLUSTER_CONFIG.spawnRadius;
  let radius = 0;
  for (const [minimumStage, value] of COMMANDED_CLUSTER_RADII) {
    if (stage < minimumStage) break;
    radius = value;
  }
  return radius;
};

export type TerrainClusterSizeClass = "small" | "medium" | "large";

export const TERRAIN_CLUSTER_CONFIG = {
  carveFootprint: false,
  explosionRadius: 6,
  explosionMaxBlocks: 6,
  spawnChance: 0.86,
  variants: 11,
  spawnBudgetPerTick: 1,
  supportRadius: 2,
  mediumSupportMin: 6,
  largeSupportMin: 11,
  mediumProgressMin: 0.18,
  largeProgressMin: 0.7,
  largeChance: 0.22,
  destructionBlocksPerTick: 6,
  destructionProbesPerTick: 24,
  destructionQueueLimit: 16,
} as const;

export const SMALL_INDIVIDUAL_CLUSTER_CONFIG = {
  interval: 4,
  sliceMs: 10,
  queueLimit: 32,
  operationsPerRun: 8,
  baseAttemptsPerRun: 2,
  maxAttemptsPerRun: 4,
  pickAttempts: 1,
  pressureScale: [1, 0.8, 0.55, 0.3],
} as const;

export const smallIndividualAttemptBudget = (progress: number, pressure: number): number => {
  const p = Math.max(0, Math.min(1, progress)),
    level = Math.max(0, Math.min(3, Math.floor(pressure)));
  const target =
    SMALL_INDIVIDUAL_CLUSTER_CONFIG.baseAttemptsPerRun +
    (SMALL_INDIVIDUAL_CLUSTER_CONFIG.maxAttemptsPerRun - SMALL_INDIVIDUAL_CLUSTER_CONFIG.baseAttemptsPerRun) *
      p;
  return Math.max(
    1,
    Math.min(
      SMALL_INDIVIDUAL_CLUSTER_CONFIG.maxAttemptsPerRun,
      Math.round(target * SMALL_INDIVIDUAL_CLUSTER_CONFIG.pressureScale[level]),
    ),
  );
};

const TERRAIN_SIZE_VARIANTS = { small: [0, 1, 2], medium: [3, 4, 5], large: [6, 7] } as const;
const treeTerrain = (typeId: string): boolean => /(?:_leaves|_log|_wood)$/.test(typeId);
const unitHash = (seed: number): number => (seed >>> 0) / 4294967296;
export const terrainClusterSizeForVariant = (variant: number): TerrainClusterSizeClass =>
  variant === 14 ? "medium" : variant >= 6 ? "large" : variant >= 3 ? "medium" : "small";
export const terrainClusterImpactSpec = (
  variant: number,
  flatVariant = 2,
): {
  radius: number;
  maxBlocks: number;
  size: TerrainClusterSizeClass;
  topOffset: number;
  anchor: { x: number; z: number };
} => {
  const mask = TERRAIN_MODEL_MASKS[variant === 14 ? 100 + flatVariant : variant] ?? TERRAIN_MODEL_MASKS[0];
  return {
    radius: Math.max(...mask.map(([x, y, z]) => Math.max(Math.abs(x), Math.abs(y), Math.abs(z)))),
    maxBlocks: mask.length,
    size: terrainClusterSizeForVariant(variant),
    topOffset: TERRAIN_MODEL_TOPS[variant === 14 ? 100 + flatVariant : variant] ?? TERRAIN_MODEL_TOPS[0],
    anchor: TERRAIN_MODEL_ANCHORS[variant === 14 ? 100 + flatVariant : variant] ?? TERRAIN_MODEL_ANCHORS[0],
  };
};
export const selectTerrainClusterVariant = (
  sourceType: string,
  progress: number,
  support: number,
  seed: number,
): number => {
  const roll = unitHash(seed),
    p = Math.max(0, Math.min(1, progress));
  let size: TerrainClusterSizeClass = "small";
  if (
    !treeTerrain(sourceType) &&
    support >= TERRAIN_CLUSTER_CONFIG.largeSupportMin &&
    p >= TERRAIN_CLUSTER_CONFIG.largeProgressMin &&
    roll < TERRAIN_CLUSTER_CONFIG.largeChance
  )
    size = "large";
  else if (
    !treeTerrain(sourceType) &&
    support >= TERRAIN_CLUSTER_CONFIG.mediumSupportMin &&
    p >= TERRAIN_CLUSTER_CONFIG.mediumProgressMin
  )
    size = "medium";
  const variants = TERRAIN_SIZE_VARIANTS[size],
    pick = Math.abs(seed >>> 8) % variants.length;
  return variants[pick];
};

export const CLUSTER_RUNTIME_CONFIG = {
  pullLeadersPerTick: 64,
  miscPullEntitiesPerTick: 24,
  darknessLeadersPerTick: 96,
  lifecycleLeadersPerTick: 64,
} as const;

export const LIFECYCLE_CONFIG = {
  activationTicks: 80,
  inactiveTicks: 20,
  tickInterval: 4,
  cacheInterval: 8,
  fallSpeed: 0.12,
  maxFallSpeed: 0.63,
  fallAcceleration: 0.0825,
  stalledSpeed: 0.018,
  childSyncDistance: 0.035,
  childSyncMaxTicks: 8,
  cleanupInterval: 200,
  placementRadius: 3,
  collisionProbeMembers: 12,
} as const;

export const BEAM_CLUSTER_ACTIVATION_TICKS = Math.ceil(LIFECYCLE_CONFIG.activationTicks / 3);

export type ClusterPullConfig = {
  maxDistance: number;
  minimumPullRadius: number;
  basePull: number;
  maxPull: number;
  farRadius: number;
  innerRadius: number;
  collapseRadius: number;
  collapseRange: number;
  orbitYOffset: number;
  verticalGain: number;
  verticalMaxUp: number;
  verticalMaxDown: number;
  verticalSmoothing: number;
  verticalDeadband: number;
  verticalMaxAcceleration: number;
  directRadius: number;
  directPullHeight: number;
  directPullSpeed: number;
  directPullDamping: number;
  velocityDamping: number;
  avoidLookahead: number;
  avoidLift: number;
  avoidSteer: number;
  moveInterval: number;
  cacheInterval: number;
  eventHorizon: number;
  rampTicks: number;
  laneRadius: number;
  separationRadius: number;
  separationStrength: number;
  vortexImpulseLimit: number;
  fastPullRadius: number;
  fastPullSpeed: number;
  pullAcceleration: number;
  fastPullAcceleration: number;
  oscillationStrength: number;
  oscillationSpeed: number;
  verticalOscillationScale: number;
  coreSpeedBoost: number;
  groupMassInfluence: number;
  trailInterval: number;
  trailRadius: number;
  trailDistance: number;
  trailBudget: number;
  rotationInterval: number;
  rotationSpeed: number;
  rotationTilt: number;
  rotationMemberLimit: number;
};

const defaults: ClusterPullConfig = {
  maxDistance: 180,
  minimumPullRadius: 72,
  basePull: 0.58,
  maxPull: 1.3,
  farRadius: 20,
  innerRadius: 6,
  collapseRadius: 7.5,
  collapseRange: 10,
  orbitYOffset: 3.5,
  verticalGain: 0.02,
  verticalMaxUp: 0.18,
  verticalMaxDown: -0.12,
  verticalSmoothing: 0.2,
  verticalDeadband: 0.35,
  verticalMaxAcceleration: 0.06,
  directRadius: 1,
  directPullHeight: 1,
  directPullSpeed: 1.5,
  directPullDamping: 0.06,
  velocityDamping: 0.07,
  avoidLookahead: 2,
  avoidLift: 0.06,
  avoidSteer: 0.16,
  moveInterval: 2,
  cacheInterval: 8,
  eventHorizon: 4,
  rampTicks: 70,
  laneRadius: 2,
  separationRadius: 4,
  separationStrength: 0.085,
  vortexImpulseLimit: 0.42,
  fastPullRadius: 14,
  fastPullSpeed: 1.8,
  pullAcceleration: 0.1,
  fastPullAcceleration: 0.12,
  oscillationStrength: 0.055,
  oscillationSpeed: 0.12,
  verticalOscillationScale: 0.55,
  coreSpeedBoost: 0.75,
  groupMassInfluence: 0.025,
  trailInterval: 80,
  trailRadius: 0.7,
  trailDistance: 80,
  trailBudget: 2,
  rotationInterval: 4,
  rotationSpeed: 0.75,
  rotationTilt: 8,
  rotationMemberLimit: 6,
};

let cached = { ...defaults },
  nextRefresh = 0;
export const invalidateClusterPullConfig = (): void => {
  nextRefresh = 0;
};
const value = (key: string, fallback: number, min: number, max: number): number => {
  const raw = Number(Config.get(`clusterPull.${key}`, fallback));
  return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
};

/** Returns cached vortex tuning. Beam-specific pull values were intentionally removed. */
export const getClusterPullConfig = (): ClusterPullConfig => {
  if (system.currentTick < nextRefresh) return cached;
  nextRefresh = system.currentTick + 20;
  cached = {
    maxDistance: value("max_distance", defaults.maxDistance, 24, 400),
    minimumPullRadius: value("minimum_pull_radius", defaults.minimumPullRadius, 12, 240),
    basePull: value("base_pull", defaults.basePull, 0.02, 2),
    maxPull: value("max_pull", defaults.maxPull, 0.05, 3),
    farRadius: value("far_radius", defaults.farRadius, 4, 120),
    innerRadius: value("inner_radius", defaults.innerRadius, 1, 60),
    collapseRadius: value("collapse_radius", defaults.collapseRadius, 0.5, 30),
    collapseRange: value("collapse_range", defaults.collapseRange, 1, 160),
    orbitYOffset: value("orbit_y_offset", defaults.orbitYOffset, 0, 24),
    verticalGain: value("vertical_base", defaults.verticalGain, 0.001, 0.5),
    verticalMaxUp: value("vert_max_up", defaults.verticalMaxUp, 0, 1),
    verticalMaxDown: value("vert_max_down", defaults.verticalMaxDown, -2, 0),
    verticalSmoothing: value("vert_smooth", defaults.verticalSmoothing, 0.01, 1),
    verticalDeadband: value("vertical_deadband", defaults.verticalDeadband, 0, 4),
    verticalMaxAcceleration: value("vertical_acceleration", defaults.verticalMaxAcceleration, 0.005, 0.5),
    directRadius: value("hyper_start", defaults.directRadius, 1, 40),
    directPullHeight: value("direct_pull_height", defaults.directPullHeight, 0, 64),
    directPullSpeed: value("direct_pull_speed", defaults.directPullSpeed, 0.02, 2),
    directPullDamping: value("direct_pull_damping", defaults.directPullDamping, 0, 1),
    velocityDamping: value("velocity_damping", defaults.velocityDamping, 0, 1),
    avoidLookahead: value("avoid_lookahead", defaults.avoidLookahead, 0.5, 8),
    avoidLift: value("avoid_lift", defaults.avoidLift, 0, 0.8),
    avoidSteer: value("avoid_steer", defaults.avoidSteer, 0, 0.8),
    moveInterval: Math.floor(value("main_interval", defaults.moveInterval, 1, 20)),
    cacheInterval: Math.floor(value("cache_interval", defaults.cacheInterval, 1, 80)),
    eventHorizon: value("event_horizon", defaults.eventHorizon, 0.5, 14),
    rampTicks: Math.floor(value("ramp_ticks", defaults.rampTicks, 1, 400)),
    laneRadius: value("lane_radius", defaults.laneRadius, 0, 12),
    separationRadius: value("separation_radius", defaults.separationRadius, 0.5, 12),
    separationStrength: value("separation_strength", defaults.separationStrength, 0, 0.5),
    vortexImpulseLimit: value("vortex_impulse_limit", defaults.vortexImpulseLimit, 0.02, 1),
    fastPullRadius: value("fast_pull_radius", defaults.fastPullRadius, 2, 48),
    fastPullSpeed: value("fast_pull_speed", defaults.fastPullSpeed, 0.1, 2),
    pullAcceleration: value("pull_acceleration", defaults.pullAcceleration, 0.005, 0.4),
    fastPullAcceleration: value("fast_pull_acceleration", defaults.fastPullAcceleration, 0.01, 0.8),
    oscillationStrength: value("oscillation_strength", defaults.oscillationStrength, 0, 0.3),
    oscillationSpeed: value("oscillation_speed", defaults.oscillationSpeed, 0.01, 1),
    verticalOscillationScale: value("vertical_oscillation_scale", defaults.verticalOscillationScale, 0, 1),
    coreSpeedBoost: value("core_speed_boost", defaults.coreSpeedBoost, 0, 2),
    groupMassInfluence: value("group_mass_influence", defaults.groupMassInfluence, 0, 0.15),
    trailInterval: Math.floor(value("trail_interval", defaults.trailInterval, 4, 200)),
    trailRadius: value("trail_radius", defaults.trailRadius, 0, 4),
    trailDistance: value("trail_distance", defaults.trailDistance, 8, 240),
    trailBudget: Math.floor(value("trail_budget", defaults.trailBudget, 0, 32)),
    rotationInterval: Math.floor(value("rotation_interval", defaults.rotationInterval, 1, 40)),
    rotationSpeed: value("rotation_speed", defaults.rotationSpeed, 0, 6),
    rotationTilt: value("rotation_tilt", defaults.rotationTilt, 0, 30),
    rotationMemberLimit: Math.floor(value("rotation_member_limit", defaults.rotationMemberLimit, 1, 24)),
  };
  for (const key of [
    "basePull",
    "maxPull",
    "directPullSpeed",
    "fastPullSpeed",
    "pullAcceleration",
    "fastPullAcceleration",
    "vortexImpulseLimit",
    "verticalGain",
    "verticalMaxUp",
    "verticalMaxDown",
    "verticalMaxAcceleration",
  ] as const)
    cached[key] *= 2 * CLUSTER_TUNING.absorptionMultiplier;
  if (cached.minimumPullRadius > cached.maxDistance) cached.minimumPullRadius = cached.maxDistance;
  return cached;
};
let finalCatalystBase: ClusterPullConfig | undefined, finalCatalystConfig: ClusterPullConfig;
export const sourceClusterPullConfig = (source: Entity): ClusterPullConfig => {
  const base = getClusterPullConfig();
  if (!isCatalystState(source) || (source.getComponent("minecraft:mark_variant")?.value ?? 0) !== 39)
    return base;
  if (finalCatalystBase !== base) {
    finalCatalystBase = base;
    finalCatalystConfig = { ...base };
    for (const key of [
      "basePull",
      "maxPull",
      "directPullSpeed",
      "fastPullSpeed",
      "pullAcceleration",
      "fastPullAcceleration",
      "vortexImpulseLimit",
      "verticalGain",
      "verticalMaxUp",
      "verticalMaxDown",
      "verticalMaxAcceleration",
    ] as const)
      finalCatalystConfig[key] *= 1.5;
  }
  return finalCatalystConfig;
};

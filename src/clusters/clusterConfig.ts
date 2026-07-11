import { system } from "@minecraft/server";
import { Config } from "../customComponents/config";

export const CLUSTER_ENTITY_TYPE="decayed:cluster" as const;
export const CLUSTER_LIKE_TYPES=["minecraft:slime","minecraft:magma_cube"] as const;

export const CLUSTER_TAGS={
  pullable:"cluster_pullable",
  managed:"cluster_managed",
  child:"cluster_child",
  leader:"cluster_group_leader",
  groupChild:"cluster_group_child",
  falling:"cluster_falling",
  beamOwned:"cluster_pull_beam",
  vortexOwned:"cluster_pull_vortex"
} as const;

export const CLUSTER_DYNAMIC={
  blockType:"decayed:cluster_block",
  blockStates:"decayed:cluster_states",
  leaderId:"decayed:cluster_leader",
  offsetX:"decayed:cluster_offset_x",
  offsetY:"decayed:cluster_offset_y",
  offsetZ:"decayed:cluster_offset_z",
  pullMode:"decayed:cluster_pull_mode",
  sourceId:"decayed:cluster_source_id"
} as const;

export const SPAWN_CONFIG={
  radius:60,
  minimumRadius:5,
  distanceBias:1.8,
  operationsPerTick:24,
  queueLimit:48,
  scheduledLimit:96,
  scheduledPerTick:3,
  pickAttempts:30,
  verticalScan:32,
  jobTickInterval:2,
  shapeCandidateLimit:72,
  shapeProbeRadius:4,
  itemCleanupSingleRadius:2,
  itemCleanupGroupRadius:5,
  dragon:{interval:20,intervalVariance:35,staggerMin:8,staggerMax:24,groups:5,singles:4,radius:5,minMembers:8,maxMembers:22},
  commanded:{interval:135,intervalVariance:35,staggerMin:6,staggerMax:18,groups:2,singles:1,radius:3,minMembers:4,maxMembers:10},
  beam:{radius:3,minMembers:4,maxMembers:10}
} as const;

export const LIFECYCLE_CONFIG={
  activationTicks:80,
  inactiveTicks:80,
  tickInterval:2,
  cacheInterval:8,
  fallSpeed:0.08,
  maxFallSpeed:0.42,
  fallAcceleration:0.055,
  childSyncDistance:0.035,
  childSyncMaxTicks:8,
  cleanupInterval:200,
  placementRadius:3,
  collisionProbeMembers:12
} as const;

export type ClusterPullConfig={
  maxDistance:number;
  basePull:number;
  maxPull:number;
  beamPull:number;
  farRadius:number;
  innerRadius:number;
  collapseRadius:number;
  collapseRange:number;
  orbitYOffset:number;
  verticalGain:number;
  verticalMaxUp:number;
  verticalMaxDown:number;
  verticalSmoothing:number;
  verticalDeadband:number;
  verticalMaxAcceleration:number;
  directRadius:number;
  directPullHeight:number;
  directPullSpeed:number;
  directPullDamping:number;
  velocityDamping:number;
  avoidLookahead:number;
  avoidLift:number;
  avoidSteer:number;
  moveInterval:number;
  cacheInterval:number;
  eventHorizon:number;
  rampTicks:number;
  laneRadius:number;
  separationRadius:number;
  separationStrength:number;
  vortexImpulseLimit:number;
  beamImpulseLimit:number;
  fastPullRadius:number;
  fastPullSpeed:number;
  pullAcceleration:number;
  fastPullAcceleration:number;
};

const defaults:ClusterPullConfig={
  maxDistance:180,
  basePull:1.2,
  maxPull:1.86,
  beamPull:0.14,
  farRadius:34,
  innerRadius:12,
  collapseRadius:6,
  collapseRange:12,

  orbitYOffset:3.5,

  verticalGain:0.020,
  verticalMaxUp:0.2,
  verticalMaxDown:-0.12,
  verticalSmoothing:0.2,
  verticalDeadband:0.55,
  verticalMaxAcceleration:0.05,

  directRadius:6,
  directPullHeight:4,
  directPullSpeed:2.72,
  directPullDamping:0.0,

  velocityDamping:0.0,
  avoidLookahead:2,
  avoidLift:0.06,
  avoidSteer:0.16,
  moveInterval:2,
  cacheInterval:8,
  eventHorizon:6.75,

  rampTicks:70,
  laneRadius:4,
  separationRadius:4,
  separationStrength:0.085,
  vortexImpulseLimit:0.37,
  beamImpulseLimit:0.1,
  fastPullRadius:12,
  fastPullSpeed:0.92,
  pullAcceleration:0.065,
  fastPullAcceleration:0.09
};

let cached={...defaults},nextRefresh=0;
const value=(key:string,fallback:number,min:number,max:number):number=>{
  const raw=Number(Config.get(`clusterPull.${key}`,fallback));
  return Number.isFinite(raw)?Math.min(max,Math.max(min,raw)):fallback;
};

/** Returns the cached cluster pull configuration, refreshed once per second. */
export const getClusterPullConfig=():ClusterPullConfig=>{
  if(system.currentTick<nextRefresh)return cached;
  nextRefresh=system.currentTick+20;
  cached={
    maxDistance:value("max_distance",defaults.maxDistance,16,400),
    basePull:value("base_pull",defaults.basePull,0.02,2),
    maxPull:value("max_pull",defaults.maxPull,0.05,3),
    beamPull:value("beam_pull",defaults.beamPull,0.02,3),
    farRadius:value("far_radius",defaults.farRadius,4,120),
    innerRadius:value("inner_radius",defaults.innerRadius,1,60),
    collapseRadius:value("collapse_radius",defaults.collapseRadius,0.5,30),
    collapseRange:value("collapse_range",defaults.collapseRange,1,160),
    orbitYOffset:value("orbit_y_offset",defaults.orbitYOffset,0,24),
    verticalGain:value("vertical_base",defaults.verticalGain,0.001,0.5),
    verticalMaxUp:value("vert_max_up",defaults.verticalMaxUp,0,1),
    verticalMaxDown:value("vert_max_down",defaults.verticalMaxDown,-2,0),
    verticalSmoothing:value("vert_smooth",defaults.verticalSmoothing,0.01,1),
    verticalDeadband:value("vertical_deadband",defaults.verticalDeadband,0,4),
    verticalMaxAcceleration:value("vertical_acceleration",defaults.verticalMaxAcceleration,0.005,0.5),
    directRadius:value("hyper_start",defaults.directRadius,1,40),
    directPullHeight:value("direct_pull_height",defaults.directPullHeight,0,64),
    directPullSpeed:value("direct_pull_speed",defaults.directPullSpeed,0.02,2),
    directPullDamping:value("direct_pull_damping",defaults.directPullDamping,0,1),
    velocityDamping:value("velocity_damping",defaults.velocityDamping,0,1),
    avoidLookahead:value("avoid_lookahead",defaults.avoidLookahead,0.5,8),
    avoidLift:value("avoid_lift",defaults.avoidLift,0,0.8),
    avoidSteer:value("avoid_steer",defaults.avoidSteer,0,0.8),
    moveInterval:Math.floor(value("main_interval",defaults.moveInterval,1,20)),
    cacheInterval:Math.floor(value("cache_interval",defaults.cacheInterval,1,80)),
    eventHorizon:value("event_horizon",defaults.eventHorizon,0.5,10),
    rampTicks:Math.floor(value("ramp_ticks",defaults.rampTicks,1,400)),
    laneRadius:value("lane_radius",defaults.laneRadius,0,12),
    separationRadius:value("separation_radius",defaults.separationRadius,0.5,12),
    separationStrength:value("separation_strength",defaults.separationStrength,0,0.5),
    vortexImpulseLimit:value("vortex_impulse_limit",defaults.vortexImpulseLimit,0.02,1),
    beamImpulseLimit:value("beam_impulse_limit",defaults.beamImpulseLimit,0.02,1),
    fastPullRadius:value("fast_pull_radius",defaults.fastPullRadius,2,48),
    fastPullSpeed:value("fast_pull_speed",defaults.fastPullSpeed,0.1,2),
    pullAcceleration:value("pull_acceleration",defaults.pullAcceleration,0.005,0.4),
    fastPullAcceleration:value("fast_pull_acceleration",defaults.fastPullAcceleration,0.01,0.8)
  };
  return cached;
};

import { queueStandaloneTentacleExplosion } from "./stormTerrainExplosions.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { sicknessExposure } from "../biology/exposure.js";
import { standaloneTentacleVictims } from "../core/HudPriority.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { isWitherStormFamily } from "../core/stormIdentity.js";
import { applyTentacleStrike, TENTACLE_STRIKE } from "./tentacleStrike.js";
import { ButtonState, InputButton, EntityDamageCause, GameMode, Player, system, world } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { beginTentacleFrame, tentacleMetrics, measureTentacle, TENTACLE_PROFILE, targetClass, clamp, clampTentaclePose, PROCEDURAL_TENTACLE_TEST, punchTentaclePose, reachTentaclePose, smoothTentaclePose, tentacleGrip, tentacleReachMetrics, TENTACLE_REST, TENTACLE_TIMING, tentacleArticulation, tentacleDistance, tentacleLocalToWorld, closestTentacleDistalContact, tentacleTip } from "./proceduralTentacleMath.js";
import type { TentaclePose } from "./proceduralTentacleMath.js";

import { createTentacleTerrain, resolveTentacleTerrain, searchingTentaclePose, tentacleContactClear, beginTentacleTerrain, probeTentacle, routeTentacle, TENTACLE_TERRAIN } from "./proceduralTentacleTerrain.js";
import type { TentacleTerrainState } from "./proceduralTentacleTerrain.js";

export { TENTACLE_PROFILE };
export const TENTACLE_TEST = {
  RETURN_TO_REST: false,
  PUNCH_YAW_IMPULSE: 15,
  PUNCH_PITCH_IMPULSE: 15,
  CURL_STEP: 0.1,
  EXTENSION_STEP: 0.1,
  WRITE_EPSILON: 0.001,
  MAX_ENTITIES: 8,
  DEBUG_INTERVAL: 5,
  REST_INTERVAL: 4,
  REST_FACTOR: 0.1,
};
export const TENTACLE_GRAB = {
  ENABLED: true,
  DEBUG: false,
  DEBUG_DETAILS: false,
  TARGET_RANGE: 17,
  TARGET_CREATIVE_PLAYERS: true,
  DAMAGE_CREATIVE_PLAYERS: false,
  TARGET_HEIGHT: 0.9,
  SCAN_INTERVAL: 10,
  SOLVE_INTERVAL: 4,
  UPDATE_INTERVAL: 2,
  GRAB_RADIUS: 2.5,
  GRAB_DURATION_TICKS: TENTACLE_TIMING.CLOSE,
  RELEASE_DURATION_TICKS: 20,
  GRAB_COOLDOWN_TICKS: 5,
  GRAB_DAMAGE: 2,
  GRAB_DAMAGE_INTERVAL: 20,
  BREAK_DISTANCE: 8,
  MANUAL_OVERRIDE_TICKS: 40,
  ANGLE_STEP: 10,
  BODY_YAW_STEP: 14,
  CONTROL_STEP: 0.1,
  HOLD_RISE: 3,
  HOLD_PULL: 0.1,
  GRAB_TIP_OFFSET: { x: 0, y: 0, z: 0 },
};
import { renewTentacleGrabShake, tentacleHitParticle } from "./tentacleFeedback.js";
import { TENTACLE_DEFENSE } from "./tentacleDefense.js";
export { TENTACLE_DEFENSE };
export const TENTACLE_ATTACK = {
  GRAB_WEIGHT: 0.7,
  SLAM_WEIGHT: 0.3,
  SLAM_RADIUS: 3.5,
  AREA_RADIUS: 4,
  AREA_COSINE: 0.5,
  ATTACK_AREA_DAMAGE: 4,
  SLAM_AREA_DAMAGE: TENTACLE_STRIKE.slamDamage,
  AREA_TARGET_LIMIT: 8,
  ATTACH_STEP: 0.25,
  ATTACH_PROGRESS: 0.65,
  ARRIVAL_ERROR: 0.35,
  CROWD_THRESHOLD: 3,
};
export const chooseTentacleAttack = (random = Math.random(), grabPriority = false, attackPriority = false) =>
  attackPriority
    ? "slam"
    : grabPriority && TENTACLE_ATTACK.GRAB_WEIGHT > 0
      ? "grab"
      : random * (Math.max(0, TENTACLE_ATTACK.GRAB_WEIGHT) + Math.max(0, TENTACLE_ATTACK.SLAM_WEIGHT)) <
          Math.max(0, TENTACLE_ATTACK.GRAB_WEIGHT)
        ? "grab"
        : "slam";
export type TentacleState =
  | "hurt"
  | "close_sweep"
  | "idle"
  | "tracking"
  | "reaching"
  | "grabbing"
  | "holding"
  | "releasing"
  | "cooldown"
  | "slam_windup"
  | "slam_strike"
  | "slam_follow"
  | "slam_recover";
export const TENTACLE_RESPONSE = {
  hurt: 2,
  close_sweep: 4,
  idle: 1,
  tracking: 3,
  reaching: 3,
  grabbing: 2,
  holding: 1.5,
  slam_windup: 4,
  slam_strike: 6,
  slam_follow: 3,
  slam_recover: 2,
  releasing: 1.5,
  cooldown: 1.5,
};
export const tentacleVisualState = (state: TentacleState) =>
  state === "hurt"
    ? 3
    : state === "close_sweep"
      ? 1
      : state === "holding"
        ? 2
        : state === "grabbing"
          ? 1
          : state === "tracking" || state === "reaching" || state.startsWith("slam_")
            ? 1
            : 0;
const visualBlend = (state: TentacleState) =>
  state === "hurt"
    ? 0.2
    : tentacleVisualState(state) === 2
      ? 0.4
      : tentacleVisualState(state) === 1
        ? 0.25
        : 0.35;
const transitionProgress = (state: GrabState) =>
  clamp((system.currentTick - state.visualEnteredAt) / state.visualBlendTicks, 0, 1);
type GrabState = {
  nearbyTargets: number;
  hurtLowUntil: number;
  escapeEffort: number;
  lastStruggleTick: number;
  lastJump: boolean;
  nextEscapePrompt: number;
  grabEscapeHits: number;
  lastEscapeHitTick: number;
  lastDamageTick: number;
  nextRegen: number;
  targetingMode: "normal" | "close_quarters";
  closestDistalContact: number;
  nextSweep: number;
  sweepHit: boolean;
  sweepPoints?: Vector3[];
  sweepPose?: TentaclePose;
  visualEnteredAt: number;
  visualBlendTicks: number;
  visualState: number;
  metrics: typeof tentacleMetrics & { raycasts: number };
  targetClass: "near" | "normal" | "far";
  consecutiveSolveFailures: number;
  lastSuccessfulReachTick: number;
  targetCommitUntil: number;
  lastSolvedTarget?: Vector3;
  lastSolvedTick: number;
  grabCandidateUntil: number;
  lastReachError: number;
  tipVelocity: Vector3;
  strikeVelocity: TentaclePose;
  impactSpeed: number;
  recoil: number;
  impactPose?: TentaclePose;
  impactNormal?: Vector3;
  slamTrajectory: Vector3[];
  slamPoints?: Vector3[];
  slamContact?: Vector3;
  slamContactNormal?: Vector3;
  attack?: "grab" | "slam";
  progress: number;
  attached: boolean;
  slamPoint?: Vector3;
  slamFrom?: TentaclePose;
  slamPose?: TentaclePose;
  lastTip?: Vector3;
  impact?: Vector3;
  impactDone: boolean;
  terrain: TentacleTerrainState;
  entityId: string;
  scale: number;
  idle: number;
  shakePending: boolean;
  state: TentacleState;
  enteredAt: number;
  targetId?: string;
  victimId?: string;
  nextScan: number;
  nextSolve: number;
  nextDamage: number;
  overrideUntil: number;
  motion: TentaclePose;
  sampled: TentaclePose;
  motionTick: number;
  desired: TentaclePose;
  grabPose?: TentaclePose;
  holdPose?: TentaclePose;
  holdPoint?: Vector3;
  anchor?: Vector3;
  lastMoveTick: number;
  tipError: number;
  anchorError: number;
};
const slamChain = tentacleArticulation(
  { x: 0, y: 0, z: 0 },
  { x: 0, y: 0 },
  { yaw: 0, pitch: 90, curl: 0, extension: 1, profile: 1 },
);
const controls = ["yaw", "pitch", "curl", "extension"] as const;
const tracked = new Map<string, Entity>(),
  written = new Map<string, TentaclePose>(),
  writtenAt = new Map<string, number>(),
  restAt = new Map<string, number>();
const states = new Map<string, GrabState>(),
  victimOwners = standaloneTentacleVictims;
let cursor = 0;
export const readTentaclePose = (entity: Entity): TentaclePose => {
  const pending = written.get(entity.id);
  if (pending && writtenAt.get(entity.id) === system.currentTick) return { ...pending };
  const read = (key: (typeof controls)[number]) => {
    const value = entity.getProperty(`decayed:tentacle_${key}`);
    return typeof value === "number" && Number.isFinite(value) ? value : TENTACLE_REST[key];
  };
  const profile = entity.getProperty("decayed:tentacle_profile");
  return clampTentaclePose({
    yaw: read("yaw"),
    pitch: read("pitch"),
    curl: read("curl"),
    extension: read("extension"),
    ...(typeof profile === "number" && profile !== 0 ? { profile } : {}),
  });
};
export const writeTentaclePose = (entity: Entity, input: TentaclePose): number => {
  const pose = clampTentaclePose(input),
    current = readTentaclePose(entity),
    previous = written.get(entity.id) ?? { ...current };
  let count = 0;
  for (const key of controls) {
    if (Math.abs(current[key] - previous[key]) > TENTACLE_TEST.WRITE_EPSILON) previous[key] = current[key];
    if (Math.abs(pose[key] - previous[key]) > TENTACLE_TEST.WRITE_EPSILON) {
      (countRuntimeOperation("propertyWrites"), entity.setProperty(`decayed:tentacle_${key}`, pose[key]));
      previous[key] = pose[key];
      count++;
    }
  }
  const profile = pose.profile ?? 0;
  if (Math.abs(profile - (previous.profile ?? 0)) > TENTACLE_TEST.WRITE_EPSILON) {
    (countRuntimeOperation("propertyWrites"), entity.setProperty("decayed:tentacle_profile", profile));
    previous.profile = profile;
    count++;
  }
  written.set(entity.id, { ...previous });
  if (count) writtenAt.set(entity.id, system.currentTick);
  return count;
};
const stateFor = (entity: Entity): GrabState => {
  let state = states.get(entity.id);
  if (!state) {
    const pose = readTentaclePose(entity);
    state = {
      nearbyTargets: 0,
      hurtLowUntil: 0,
      escapeEffort: 0,
      lastStruggleTick: -Infinity,
      lastJump: false,
      nextEscapePrompt: 0,
      grabEscapeHits: 0,
      lastEscapeHitTick: -Infinity,
      lastDamageTick: system.currentTick,
      nextRegen: system.currentTick + TENTACLE_DEFENSE.REGEN_DELAY,
      targetingMode: "normal",
      closestDistalContact: Infinity,
      nextSweep: 0,
      sweepHit: false,
      visualEnteredAt: system.currentTick - 8,
      visualBlendTicks: 7,
      visualState: 0,
      metrics: { ...tentacleMetrics, raycasts: 0 },
      targetClass: "normal",
      consecutiveSolveFailures: 0,
      lastSuccessfulReachTick: system.currentTick,
      targetCommitUntil: 0,
      lastSolvedTick: 0,
      grabCandidateUntil: 0,
      lastReachError: Infinity,
      tipVelocity: { x: 0, y: 0, z: 0 },
      strikeVelocity: { yaw: 0, pitch: 0, curl: 0, extension: 0 },
      impactSpeed: 0,
      recoil: 0,
      slamTrajectory: [],
      progress: 0,
      attached: false,
      impactDone: false,
      terrain: createTentacleTerrain(entity.id),
      entityId: entity.id,
      scale: scaleOf(entity),
      idle: Number(entity.getProperty("decayed:tentacle_idle") ?? 1),
      shakePending: false,
      state: "idle",
      enteredAt: system.currentTick,
      nextScan: 0,
      nextSolve: 0,
      nextDamage: 0,
      overrideUntil: 0,
      motion: { ...pose },
      sampled: { ...pose },
      motionTick: system.currentTick,
      desired: { ...pose },
      lastMoveTick: -1,
      tipError: 0,
      anchorError: 0,
    };
    states.set(entity.id, state);
    if (entity.getProperty("decayed:tentacle_state") !== 0)
      (countRuntimeOperation("propertyWrites"), entity.setProperty("decayed:tentacle_state", 0));
  }
  return state;
};
const setIdle = (state: GrabState, amount: number) => {
  if (state.idle === amount) return;
  const entity = tracked.get(state.entityId);
  if (entity?.isValid)
    (countRuntimeOperation("propertyWrites"), entity.setProperty("decayed:tentacle_idle", amount));
  state.idle = amount;
};
const syncVisual = (state: GrabState, blend = visualBlend(state.state)) => {
  const visual =
    state.state === "hurt"
      ? 3
      : system.currentTick < state.hurtLowUntil
        ? 4
        : tentacleVisualState(state.state);
  if (state.visualState !== visual) {
    state.visualEnteredAt = system.currentTick;
    state.visualBlendTicks = blend * 20;
    const entity = tracked.get(state.entityId);
    if (entity?.isValid)
      (countRuntimeOperation("propertyWrites"), entity.setProperty("decayed:tentacle_state", visual));
    state.visualState = visual;
  }
};
const transition = (state: GrabState, next: TentacleState) => {
  const blend = visualBlend(state.state);
  if (
    (next !== "grabbing" && next !== "holding") ||
    (state.state !== "grabbing" && state.state !== "holding")
  ) {
    state.grabEscapeHits = 0;
    state.lastEscapeHitTick = -Infinity;
  }
  state.state = next;
  state.enteredAt = system.currentTick;
  state.terrain.avoidPose = undefined;
  state.terrain.avoidUntil = 0;
  state.terrain.waypoints = [];
  state.terrain.routeTarget = undefined;
  state.progress = 0;
  syncVisual(state, blend);
};
const entityById = (id?: string): Entity | undefined => {
  if (!id) return;
  try {
    return world.getEntity(id);
  } catch (error) {
    reportCaughtError("systems/proceduralTentacle", "resolve runtime entity", error, { cooldownTicks: 40 });
  }
};
const alive = (entity?: Entity): entity is Entity =>
  !!entity?.isValid && (entity.getComponent("minecraft:health")?.currentValue ?? 0) > 0;
const validVictim = (entity: Entity | undefined, tentacle: Entity): entity is Entity => {
  if (
    !alive(entity) ||
    entity.id === tentacle.id ||
    entity.dimension.id !== tentacle.dimension.id ||
    isWitherStormFamily(entity)
  )
    return false;
  if (!(entity instanceof Player)) return true;
  const mode = entity.getGameMode();
  return mode !== GameMode.Spectator && (mode !== GameMode.Creative || TENTACLE_GRAB.TARGET_CREATIVE_PLAYERS);
};
const targetHeight = (entity: Entity) =>
  entity instanceof Player
    ? TENTACLE_GRAB.TARGET_HEIGHT
    : Math.max(0.1, (entity.getHeadLocation().y - entity.location.y) * 0.5);
const targetPoint = (entity: Entity): Vector3 => ({
  x: entity.location.x,
  y: entity.location.y + targetHeight(entity),
  z: entity.location.z,
});
const scaleOf = (entity: Entity) => entity.getComponent("minecraft:scale")?.value ?? 1;
export const tentaclePhysics = (entity: Entity) => {
  const scale = scaleOf(entity),
    response = 1 + (1 - scale) * 0.3,
    offset = TENTACLE_GRAB.GRAB_TIP_OFFSET;
  return {
    scale,
    response,
    range: TENTACLE_GRAB.TARGET_RANGE * scale,
    radius: TENTACLE_GRAB.GRAB_RADIUS * scale,
    breakDistance: TENTACLE_GRAB.BREAK_DISTANCE * scale,
    holdRise: TENTACLE_GRAB.HOLD_RISE * scale,
    tipOffset: { x: offset.x * scale, y: offset.y * scale, z: offset.z * scale },
  };
};
const motionTip = (entity: Entity, state: GrabState) =>
  tentacleTip(
    entity.location,
    entity.getRotation(),
    state.motion,
    state.scale,
    0,
    0,
    Number(entity.getProperty("decayed:tentacle_idle") ?? 1),
  );
const closeTarget = (entity: Entity, point: Vector3, scale: number) =>
  Math.hypot(point.x - entity.location.x, point.z - entity.location.z) <=
    TENTACLE_DEFENSE.CLOSE_RANGE * scale &&
  Math.abs(point.y - entity.location.y) <= TENTACLE_DEFENSE.CLOSE_RANGE * scale + TENTACLE_GRAB.TARGET_HEIGHT;
const pointLoaded = (entity: Entity, point: Vector3) =>
  point.y >= entity.dimension.heightRange.min &&
  point.y < entity.dimension.heightRange.max &&
  entity.dimension.isChunkLoaded(point);
const dropVictim = (entity: Entity | undefined, state: GrabState) => {
  const id = state.victimId;
  if (id && victimOwners.get(id) === entity?.id) victimOwners.delete(id);
  const victim = entityById(id);
  if (victim?.isValid)
    try {
      if (victim instanceof Player) victim.onScreenDisplay.setActionBar("");
      else victim.clearVelocity();
    } catch (error) {
      reportCaughtError("systems/proceduralTentacle", "release velocity", error, { cooldownTicks: 40 });
    }
  state.escapeEffort = 0;
  state.lastStruggleTick = -Infinity;
  state.lastJump = false;
  state.nextEscapePrompt = 0;
  state.grabEscapeHits = 0;
  state.lastEscapeHitTick = -Infinity;
  state.targetingMode = "normal";
  state.closestDistalContact = Infinity;
  state.shakePending = false;
  state.attached = false;
  state.victimId = undefined;
  state.targetId = undefined;
  state.anchor = undefined;
  state.holdPoint = undefined;
  state.grabPose = undefined;
  state.holdPose = undefined;
  state.grabCandidateUntil = 0;
  state.attack = undefined;
};
export const releaseTentacle = (id: string): boolean => {
  const state = states.get(id);
  if (!state) return false;
  dropVictim(tracked.get(id), state);
  transition(state, "releasing");
  state.overrideUntil = 0;
  return true;
};
const visualState = (state: GrabState) =>
  state.state === "hurt"
    ? "hurt"
    : system.currentTick < state.hurtLowUntil
      ? "hurt_low"
      : (tracked.get(state.entityId)?.getComponent("minecraft:health")?.currentValue ?? Infinity) <=
          TENTACLE_DEFENSE.PANIC_HEALTH
        ? "panic"
        : ["asleep", "attack", "grab"][state.visualState];
export const readTentacleGrabState = (id: string) => {
  const state = states.get(id);
  return state
    ? {
        gameplayState: state.state,
        visualState: visualState(state),
        health: tracked.get(id)?.getComponent("minecraft:health")?.currentValue,
        panic:
          (tracked.get(id)?.getComponent("minecraft:health")?.currentValue ?? Infinity) <=
          TENTACLE_DEFENSE.PANIC_HEALTH,
        escapeEffort: state.escapeEffort,
        grabEscapeHits: state.grabEscapeHits,
        lastEscapeHitTick: state.lastEscapeHitTick,
        closeRange: state.targetingMode === "close_quarters",
        targetingMode: state.targetingMode,
        closestDistalContact: state.closestDistalContact,
        targetDistance: entityById(state.targetId ?? state.victimId)
          ? tentacleDistance(
              tracked.get(id)!.location,
              targetPoint(entityById(state.targetId ?? state.victimId)!),
            )
          : undefined,
        attackChoice: state.attack,
        grabCommitted:
          state.attack === "grab" && !!state.targetId && system.currentTick <= state.targetCommitUntil,
        transitionProgress: transitionProgress(state),
        idleAmount: state.idle,
        curl: state.motion.curl,
        metrics: { ...state.metrics, sections: { ...state.metrics.sections } },
        targetClass: state.targetClass,
        consecutiveSolveFailures: state.consecutiveSolveFailures,
        targetCommitted: system.currentTick <= state.targetCommitUntil,
        tipVelocity: { ...state.tipVelocity },
        tipSpeed: Math.hypot(state.tipVelocity.x, state.tipVelocity.y, state.tipVelocity.z),
        impactSpeed: state.impactSpeed,
        recoil: state.recoil,
        strikeVelocity: { ...state.strikeVelocity },
        reach: tentacleReachMetrics(
          tracked.get(id)!.location,
          tracked.get(id)!.getRotation(),
          state.motion,
          state.scale,
        ),
        attack: state.attack,
        progress: state.progress,
        attached: state.attached,
        impact: state.impact,
        slamTrajectory: state.slamTrajectory.map((point) => ({ ...point })),
        slamPoint: state.slamPoint,
        scale: state.scale,
        idle: state.idle,
        terrain: {
          waypoints: state.terrain.waypoints.map((point) => ({ ...point })),
          probes: state.terrain.probes.length,
          blocked: state.terrain.blocked,
          avoidance: state.terrain.avoidance,
          joints: state.terrain.joints.map((p) => ({ ...p })),
          desiredTip: state.terrain.desiredTip,
          correctedTip: state.terrain.correctedTip,
          rays: state.terrain.probes.map((ray) => ({ ...ray })),
        },
        state: state.state,
        targetId: state.targetId,
        victimId: state.victimId,
        motion: { ...state.motion },
        anchor: state.anchor ? { ...state.anchor } : undefined,
        tipError: state.tipError,
        anchorError: state.anchorError,
      }
    : undefined;
};
const describeTentacle = (entity: Entity) => {
  const state = stateFor(entity),
    pose = readTentaclePose(entity),
    metrics = tentacleReachMetrics(entity.location, entity.getRotation(), pose, state.scale),
    physical = tentaclePhysics(entity),
    tip = motionTip(entity, state),
    target = entityById(state.targetId ?? state.victimId),
    distance = target ? tentacleDistance(entity.location, targetPoint(target)) : undefined;
  return `[TentacleProcedural] scale=${physical.scale.toFixed(2)} gameplayState=${state.state} visualState=${visualState(state)} health=${entity.getComponent("minecraft:health")?.currentValue ?? 0} panic=${(entity.getComponent("minecraft:health")?.currentValue ?? Infinity) <= TENTACLE_DEFENSE.PANIC_HEALTH} escapeHits=${state.grabEscapeHits}/${TENTACLE_DEFENSE.ESCAPE_HITS_REQUIRED} struggle=${state.escapeEffort}/${TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED} closeRange=${state.targetingMode === "close_quarters"} closestDistalContact=${Number.isFinite(state.closestDistalContact) ? state.closestDistalContact.toFixed(3) : "none"} grabCommitted=${Number(state.attack === "grab" && !!state.targetId && system.currentTick <= state.targetCommitUntil)} transitionProgress=${transitionProgress(state).toFixed(2)} idleAmount=${state.idle.toFixed(2)} attackChoice=${state.attack ?? "none"} grabProgress=${state.progress.toFixed(2)} yaw=${pose.yaw.toFixed(1)} pitch=${pose.pitch.toFixed(1)} curl=${pose.curl.toFixed(2)} extension=${pose.extension.toFixed(2)} tip=(${tip.x.toFixed(2)},${tip.y.toFixed(2)},${tip.z.toFixed(2)}) grabRadius=${physical.radius.toFixed(2)} targetDistance=${distance?.toFixed(2) ?? "none"} target=${state.targetId ?? "none"} victim=${state.victimId ?? "none"} targetTipLag=${state.tipError.toFixed(3)} anchorError=${state.anchorError.toFixed(3)} estimatedMaxReach=${metrics.estimatedMaxReach.toFixed(2)} effectiveReach=${metrics.effectiveReach.toFixed(2)} totalBend=${metrics.totalBend.toFixed(1)} tipSpeed=${Math.hypot(state.tipVelocity.x, state.tipVelocity.y, state.tipVelocity.z).toFixed(2)} impactSpeed=${state.impactSpeed.toFixed(2)} targetClass=${state.targetClass} solveCandidates=${state.metrics.solveCandidates} solveTimeMs=${state.metrics.solveTimeMs.toFixed(2)} fkEvaluations=${state.metrics.fkEvaluations} articulationCacheHits=${state.metrics.articulationCacheHits} raycasts=${state.metrics.raycasts} consecutiveSolveFailures=${state.consecutiveSolveFailures} targetCommitted=${Number(system.currentTick <= state.targetCommitUntil)} slamVelocity=${state.strikeVelocity.pitch.toFixed(2)} updateMs=${TENTACLE_PROFILE.lastUpdateMs.toFixed(2)} meanUpdateMs=${(TENTACLE_PROFILE.totalUpdateMs / Math.max(1, TENTACLE_PROFILE.updates)).toFixed(2)} peakUpdateMs=${TENTACLE_PROFILE.peakUpdateMs.toFixed(2)} cpuMs=${JSON.stringify(state.metrics.sections)} routeWaypoints=${state.terrain.waypoints.length} probes=${state.terrain.probes.length} blocked=${Number(state.terrain.blocked)} avoidance=${state.terrain.avoidance}`;
};
const forget = (id: string) => {
  const state = states.get(id);
  if (state) dropVictim(tracked.get(id), state);
  tracked.delete(id);
  written.delete(id);
  writtenAt.delete(id);
  restAt.delete(id);
  states.delete(id);
};
const advanceMotion = (entity: Entity, state: GrabState, pose: TentaclePose) => {
  const elapsed = Math.max(0, system.currentTick - state.motionTick),
    first = Math.min(1, elapsed);
  // Properties apply on the next tick; mirror that delay before the shared Molang smoothing.
  const previous = motionTip(entity, state);
  state.motion = smoothTentaclePose(state.motion, state.sampled, first / 20);
  state.motion = smoothTentaclePose(state.motion, pose, (elapsed - first) / 20);
  state.sampled = { ...pose };
  state.motionTick = system.currentTick;
  const tip = motionTip(entity, state),
    seconds = Math.max(0.05, elapsed / 20);
  state.tipVelocity = {
    x: (tip.x - previous.x) / seconds,
    y: (tip.y - previous.y) / seconds,
    z: (tip.z - previous.z) / seconds,
  };
  state.tipError = tentacleDistance(
    tentacleTip(entity.location, entity.getRotation(), pose, scaleOf(entity)),
    tentacleTip(entity.location, entity.getRotation(), state.motion, scaleOf(entity)),
  );
};
const stepPose = (current: TentaclePose, target: TentaclePose, response = 1) => {
  const pose = { ...current };
  if (current.profile !== undefined || target.profile !== undefined)
    pose.profile =
      (current.profile ?? 0) +
      clamp((target.profile ?? 0) - (current.profile ?? 0), -0.2 * response, 0.2 * response);
  for (const key of controls) {
    const step = key === "yaw" || key === "pitch" ? TENTACLE_GRAB.ANGLE_STEP : TENTACLE_GRAB.CONTROL_STEP;
    pose[key] += clamp(target[key] - pose[key], -step * response, step * response);
  }
  return pose;
};
const applyTentacleIntent = (
  entity: Entity,
  state: GrabState,
  desired: TentaclePose,
  response: number,
  search: number,
  direct = false,
  rotation = entity.getRotation(),
  allowAvoidance = true,
) => {
  const idle = state.idle + clamp(search - state.idle, -0.25, 0.25);
  const result = resolveTentacleTerrain(
    entity,
    state.terrain,
    readTentaclePose(entity),
    desired,
    state.motion,
    system.currentTick,
    response * (TENTACLE_RESPONSE[state.state] ?? 1),
    idle,
    0,
    direct,
    rotation,
    allowAvoidance,
    state.impactDone || state.state === "slam_strike",
  );
  if (result.rotation.x !== entity.getRotation().x || result.rotation.y !== entity.getRotation().y)
    entity.setRotation(result.rotation);
  setIdle(state, result.search);
  writeTentaclePose(entity, result.pose);
  return result.accepted;
};
const towardRotation = (entity: Entity, point: Vector3, response: number) => {
  const rotation = entity.getRotation(),
    dx = point.x - entity.location.x,
    dz = point.z - entity.location.z;
  if (Math.hypot(dx, dz) <= 0.01) return rotation;
  const heading = (Math.atan2(-dx, dz) * 180) / Math.PI,
    difference = ((((heading - rotation.y + 540) % 360) + 360) % 360) - 180,
    step = TENTACLE_GRAB.BODY_YAW_STEP * response;
  return { ...rotation, y: rotation.y + clamp(difference, -step, step) };
};
const slamRotation = (entity: Entity, state: GrabState, response: number) => {
  const point = state.slamPoint!,
    rotation = towardRotation(entity, point, response),
    distance = Math.hypot(point.x - entity.location.x, point.z - entity.location.z) / state.scale,
    height = (point.y - entity.location.y) / state.scale;
  const alignment = slamChain.reduce(
    (best, point) =>
      Math.hypot(point.z - distance, point.y - height) < Math.hypot(best.z - distance, best.y - height)
        ? point
        : best,
    slamChain[0],
  );
  return {
    ...rotation,
    y: rotation.y + (Math.atan2(alignment.x, Math.max(0.1, alignment.z)) * 180) / Math.PI,
  };
};
const distanceToChain = (points: Vector3[], hit: Vector3) =>
  Math.min(
    ...points.slice(0, -1).map((point, index) => {
      const next = points[index + 1],
        dx = next.x - point.x,
        dy = next.y - point.y,
        dz = next.z - point.z,
        length = dx * dx + dy * dy + dz * dz,
        fraction = clamp(
          ((hit.x - point.x) * dx + (hit.y - point.y) * dy + (hit.z - point.z) * dz) / (length || 1),
          0,
          1,
        );
      return tentacleDistance(
        { x: point.x + dx * fraction, y: point.y + dy * fraction, z: point.z + dz * fraction },
        hit,
      );
    }),
  );
export const damageTentacleArea = (entity: Entity, point: Vector3, damage: number, excludedId?: string) => {
  const scale = scaleOf(entity),
    radius = TENTACLE_ATTACK.AREA_RADIUS * scale,
    yaw = (entity.getRotation().y * Math.PI) / 180,
    forward = { x: -Math.sin(yaw), z: Math.cos(yaw) },
    terrain = createTentacleTerrain(entity.id + "/area");
  beginTentacleTerrain(terrain, system.currentTick, false, 0);
  terrain.limit = TENTACLE_ATTACK.AREA_TARGET_LIMIT;
  let hits = 0;
  const candidates = (countRuntimeOperation("entityQueries"),
  entity.dimension.getEntities({
    location: point,
    maxDistance: radius + 2,
    excludeFamilies: ["wither_storm"],
  }))
    .filter((candidate) => {
      if (
        !validVictim(candidate, entity) ||
        candidate.id === excludedId ||
        (candidate instanceof Player &&
          candidate.getGameMode() === GameMode.Creative &&
          !TENTACLE_GRAB.DAMAGE_CREATIVE_PLAYERS)
      )
        return false;
      const target = targetPoint(candidate),
        dx = target.x - entity.location.x,
        dz = target.z - entity.location.z,
        distance = Math.hypot(dx, dz);
      return (
        tentacleDistance(point, target) <= radius &&
        distance >= 0.001 &&
        (dx * forward.x + dz * forward.z) / distance >= TENTACLE_ATTACK.AREA_COSINE
      );
    })
    .sort((a, b) => tentacleDistance(targetPoint(a), point) - tentacleDistance(targetPoint(b), point))
    .slice(0, TENTACLE_ATTACK.AREA_TARGET_LIMIT);
  for (const candidate of candidates)
    try {
      if (
        candidate instanceof Player &&
        candidate.getGameMode() === GameMode.Creative &&
        !TENTACLE_GRAB.DAMAGE_CREATIVE_PLAYERS
      )
        continue;
      const target = targetPoint(candidate),
        dx = target.x - entity.location.x,
        dz = target.z - entity.location.z,
        distance = Math.hypot(dx, dz);
      if (
        tentacleDistance(point, target) > radius ||
        distance < 0.001 ||
        (dx * forward.x + dz * forward.z) / distance < TENTACLE_ATTACK.AREA_COSINE ||
        !tentacleContactClear(entity, terrain, point, target)
      )
        continue;
      if (candidate.applyDamage(damage, { cause: EntityDamageCause.entityAttack, damagingEntity: entity }))
        hits++;
    } catch (error) {
      reportCaughtError("systems/proceduralTentacle", "apply oriented area damage", error, {
        cooldownTicks: 40,
      });
    }
  return hits;
};
const spawnTentacleExplosion = (entity: Entity, state: GrabState, point: Vector3) => {
  if (state.impactDone) return true;
  try {
    if (!queueStandaloneTentacleExplosion(entity, point)) return false;
    state.impactDone = true;
    return true;
  } catch (error) {
    reportCaughtError("systems/proceduralTentacle", "queue slam impact", error, { cooldownTicks: 40 });
    return false;
  }
};
const slamImpact = (entity: Entity, state: GrabState, point: Vector3) => {
  if (state.impactDone) return;
  state.impact = { ...point };
  state.impactSpeed = Math.hypot(state.tipVelocity.x, state.tipVelocity.y, state.tipVelocity.z);
  state.recoil = clamp(state.impactSpeed / (20 * state.scale), 0.15, 1);
  state.impactPose = { ...state.motion };
  state.terrain.safe = { pose: { ...state.motion }, rotation: { ...entity.getRotation() }, search: 0 };
  writeTentaclePose(entity, state.impactPose);
  state.strikeVelocity = { yaw: 0, pitch: 0, curl: 0, extension: 0 };
  const strength = clamp(0.6 + state.impactSpeed / (30 * state.scale), 0.6, 1.5);
  if (!spawnTentacleExplosion(entity, state, point)) return;
  damageTentacleArea(entity, point, TENTACLE_ATTACK.SLAM_AREA_DAMAGE);
  for (const player of (countRuntimeOperation("entityQueries"), world.getAllPlayers()))
    if (
      player.dimension.id === entity.dimension.id &&
      tentacleDistance(targetPoint(player), point) < TENTACLE_ATTACK.SLAM_RADIUS * state.scale &&
      tentacleContactClear(entity, state.terrain, point, targetPoint(player))
    )
      try {
        player.runCommand(`camerashake add @s ${(0.35 * strength).toFixed(2)} 0.3 positional`);
      } catch (error) {
        reportCaughtError("systems/proceduralTentacle", "slam camera shake", error, { cooldownTicks: 40 });
      }
  transition(state, "slam_follow");
};
const updateSlam = (
  entity: Entity,
  state: GrabState,
  physical: ReturnType<typeof tentaclePhysics>,
  now: number,
  pose: TentaclePose,
) => {
  const elapsed = now - state.enteredAt,
    tip = motionTip(entity, state);
  beginTentacleTerrain(state.terrain, now, false, 0);
  if (state.state === "slam_windup" || state.state === "slam_strike") {
    state.slamTrajectory.push({ ...tip });
    if (state.slamTrajectory.length > 12) state.slamTrajectory.shift();
  }
  if (state.state === "slam_windup") {
    const target = entityById(state.targetId);
    if (
      !validVictim(target, entity) ||
      tentacleDistance(target.location, entity.location) > physical.range * 1.2
    ) {
      releaseTentacle(entity.id);
      return;
    }
    state.slamPoint = targetPoint(target);
    state.targetClass = targetClass(tentacleDistance(entity.location, state.slamPoint), state.scale);
    const rotation = slamRotation(entity, state, physical.response);
    state.desired = { yaw: 0, pitch: -5, curl: 0, extension: 1, profile: 1 };
    applyTentacleIntent(entity, state, state.desired, physical.response * 1.5, 0, false, rotation);
    state.progress = clamp(elapsed / TENTACLE_TIMING.WINDUP, 0, 1);
    if (
      elapsed >= TENTACLE_TIMING.WINDUP &&
      (state.tipError < physical.radius || elapsed >= TENTACLE_TIMING.WINDUP + TENTACLE_TIMING.SETTLE / 2)
    ) {
      state.strikeVelocity = { yaw: 0, pitch: 0, curl: 0, extension: 0 };
      state.slamFrom = readTentaclePose(entity);
      state.slamPose = { yaw: 0, pitch: 90, curl: 0, extension: 1, profile: 1 };
      state.lastTip = { ...tip };
      state.slamPoints = tentacleArticulation(
        entity.location,
        entity.getRotation(),
        state.motion,
        state.scale,
      );
      transition(state, "slam_strike");
    }
    return;
  }
  if (state.state === "slam_strike") {
    if (state.impact && !state.impactDone) {
      slamImpact(entity, state, state.impact);
      return;
    }
    const previous = state.lastTip ?? tip;
    state.lastTip = { ...tip };
    const swept = probeTentacle(entity, state.terrain, previous, tip, "slam/physical-sweep"),
      hit = state.terrain.probes[state.terrain.probes.length - 1]?.hit;
    if (swept) {
      if (hit) {
        const length = tentacleDistance(previous, hit) || 1;
        slamImpact(entity, state, {
          x: hit.x + ((previous.x - hit.x) / length) * 0.08,
          y: hit.y + ((previous.y - hit.y) / length) * 0.08,
          z: hit.z + ((previous.z - hit.z) / length) * 0.08,
        });
      } else releaseTentacle(entity.id);
      return;
    }
    const points = tentacleArticulation(entity.location, entity.getRotation(), state.motion, state.scale),
      previousPoints = state.slamPoints ?? points,
      target = entityById(state.targetId);
    state.slamPoints = points;
    if (validVictim(target, entity)) {
      const bounds = target.getAABB(),
        intersect = (from: Vector3, to: Vector3): Vector3 | undefined => {
          let enter = 0,
            exit = 1;
          for (const axis of ["x", "y", "z"] as const) {
            const delta = to[axis] - from[axis],
              min = bounds.center[axis] - bounds.extent[axis],
              max = bounds.center[axis] + bounds.extent[axis];
            if (Math.abs(delta) < 1e-9) {
              if (from[axis] < min || from[axis] > max) return;
              continue;
            }
            const a = (min - from[axis]) / delta,
              b = (max - from[axis]) / delta;
            enter = Math.max(enter, Math.min(a, b));
            exit = Math.min(exit, Math.max(a, b));
            if (enter > exit) return;
          }
          return {
            x: from.x + (to.x - from.x) * enter,
            y: from.y + (to.y - from.y) * enter,
            z: from.z + (to.z - from.z) * enter,
          };
        };
      let contact: Vector3 | undefined;
      for (let index = 0; index < 58 && !contact; index++)
        contact = intersect(points[index], points[index + 1]);
      for (let index = 1; index < 59; index++)
        if (!contact) contact = intersect(previousPoints[index], points[index]);
      if (contact && tentacleContactClear(entity, state.terrain, contact, targetPoint(target))) {
        slamImpact(entity, state, contact);
        return;
      }
    }
    state.progress = clamp(elapsed / TENTACLE_TIMING.STRIKE, 0, 1);
    const seconds = TENTACLE_GRAB.UPDATE_INTERVAL / 20,
      duration = TENTACLE_TIMING.STRIKE / 20,
      desired = { ...pose, profile: 1, curl: 0, extension: 1 };
    for (const key of ["yaw", "pitch"] as const) {
      const distance = state.slamPose![key] - state.slamFrom![key];
      state.strikeVelocity[key] =
        (state.strikeVelocity[key] + ((distance * 2) / (duration * duration)) * seconds) * 0.95;
      const step = state.strikeVelocity[key] * seconds,
        remaining = state.slamPose![key] - pose[key];
      desired[key] +=
        Math.sign(remaining) * Math.min(Math.abs(remaining), Math.max(0, step * Math.sign(remaining)));
    }
    if (validVictim(target, entity)) state.slamPoint = targetPoint(target);
    const rotation = validVictim(target, entity)
      ? slamRotation(entity, state, physical.response * 0.5)
      : entity.getRotation();
    const accepted = applyTentacleIntent(entity, state, desired, physical.response, 0, true, rotation, false);
    const collisions = state.terrain.probes.filter(
        (ray) =>
          /^desired\/(tip-sweep|joint-sweep|span-[1-5]|articulation|clearance)/.test(ray.kind) && ray.hit,
      ),
      collision = collisions[0];
    if (collision?.hit) {
      if (!accepted)
        for (const fraction of [0.5, 0.25, 0.125, 0.0625]) {
          const partial = { ...pose };
          for (const key of controls) partial[key] += fraction * (desired[key] - pose[key]);
          if (
            applyTentacleIntent(
              entity,
              state,
              partial,
              physical.response,
              0,
              true,
              entity.getRotation(),
              false,
            )
          )
            break;
        }
    }
    const measured = state.terrain.probes
      .filter(
        (ray) =>
          /^desired\/(tip-sweep|joint-sweep|span-[1-5]|articulation|clearance)/.test(ray.kind) && ray.hit,
      )
      .sort((a, b) => distanceToChain(points, a.hit!) - distanceToChain(points, b.hit!))[0];
    if (
      measured?.hit &&
      (!state.slamContact ||
        distanceToChain(points, measured.hit) < distanceToChain(points, state.slamContact))
    ) {
      state.slamContact = { ...measured.hit };
      const normals: Record<string, Vector3> = {
        Up: { x: 0, y: 1, z: 0 },
        Down: { x: 0, y: -1, z: 0 },
        North: { x: 0, y: 0, z: -1 },
        South: { x: 0, y: 0, z: 1 },
        East: { x: 1, y: 0, z: 0 },
        West: { x: -1, y: 0, z: 0 },
      };
      state.slamContactNormal = normals[measured.face ?? ""] ?? { x: 0, y: 0, z: 0 };
    }
    if (state.slamContact) {
      const hit = state.slamContact,
        contact = distanceToChain(points, hit) < TENTACLE_ATTACK.SLAM_RADIUS * state.scale * 0.55;
      if (contact) {
        const normal = state.slamContactNormal!;
        state.impactNormal = normal;
        slamImpact(entity, state, {
          x: hit.x + normal.x * 0.08,
          y: hit.y + normal.y * 0.08,
          z: hit.z + normal.z * 0.08,
        });
        return;
      }
    }
    if (
      tentacleDistance(tip, state.slamPoint!) < physical.radius * 0.6 &&
      tentacleContactClear(entity, state.terrain, tip, state.slamPoint!)
    ) {
      slamImpact(entity, state, tip);
      return;
    }
    if (
      (!state.slamContact && !accepted && elapsed >= TENTACLE_TIMING.STRIKE + TENTACLE_TIMING.SETTLE) ||
      elapsed >= TENTACLE_TIMING.STRIKE + TENTACLE_TIMING.SETTLE * (state.slamContact ? 6 : 3)
    ) {
      if (pointLoaded(entity, tip)) slamImpact(entity, state, tip);
      else releaseTentacle(entity.id);
    }
    return;
  }
  if (state.state === "slam_follow") {
    const contact = state.impactPose ?? pose,
      recoil = state.recoil * Math.min(1, elapsed / TENTACLE_TIMING.FOLLOW),
      desired = clampTentaclePose({
        ...contact,
        yaw: contact.yaw + (state.impactNormal?.x ?? 0) * 8 * recoil,
        pitch: contact.pitch - 12 * recoil,
        extension: contact.extension - 0.12 * recoil,
        curl: 0,
        profile: 1,
      });
    applyTentacleIntent(entity, state, desired, physical.response, 0, false, entity.getRotation(), false);
    if (elapsed >= TENTACLE_TIMING.FOLLOW) transition(state, "slam_recover");
    return;
  }
  applyTentacleIntent(
    entity,
    state,
    stepPose(pose, TENTACLE_REST, physical.response),
    physical.response,
    0,
    false,
    entity.getRotation(),
    false,
  );
  if (elapsed >= TENTACLE_TIMING.RECOVER) {
    state.targetId = undefined;
    transition(state, "cooldown");
  }
};
const playerStruggle = (player: Player, state: GrabState, effort: number) => {
  const now = system.currentTick;
  if (now - state.lastStruggleTick < TENTACLE_DEFENSE.PLAYER_INPUT_INTERVAL) return false;
  if (now - state.lastStruggleTick > TENTACLE_DEFENSE.PLAYER_ESCAPE_TIMEOUT) state.escapeEffort = 0;
  state.lastStruggleTick = now;
  state.escapeEffort += effort;
  if (state.escapeEffort < TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED) return false;
  dropVictim(tracked.get(state.entityId), state);
  state.overrideUntil = 0;
  transition(state, "hurt");
  return true;
};
const updatePlayerEscape = (player: Player, state: GrabState) => {
  const now = system.currentTick,
    move = player.inputInfo.getMovementVector(),
    jump = player.inputInfo.getButtonState(InputButton.Jump) === ButtonState.Pressed;
  if (now - state.lastStruggleTick > TENTACLE_DEFENSE.PLAYER_ESCAPE_TIMEOUT) state.escapeEffort = 0;
  const pressed = jump && !state.lastJump;
  state.lastJump = jump;
  if (pressed && playerStruggle(player, state, TENTACLE_DEFENSE.PLAYER_JUMP_EFFORT)) return true;
  if (
    Math.hypot(move.x, move.y) > 0.2 &&
    now - state.lastStruggleTick >= TENTACLE_DEFENSE.PLAYER_MOVE_INTERVAL &&
    playerStruggle(player, state, 1)
  )
    return true;
  if (now >= state.nextEscapePrompt) {
    state.nextEscapePrompt = now + 10;
    player.onScreenDisplay.setActionBar(
      `Move \uE08D or jump \uE01B to escape (${state.escapeEffort}/${TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED})`,
    );
  }
  return false;
};
const pullPlayer = (player: Player, state: GrabState, feet: Vector3, anchor: Vector3, elapsed: number) => {
  const velocity = player.getVelocity(),
    previous = state.anchor ?? anchor,
    gain = TENTACLE_DEFENSE.PLAYER_TETHER_GAIN;
  const desired = {
    x: (anchor.x - previous.x) / elapsed + (feet.x - player.location.x) * gain,
    y: (anchor.y - previous.y) / elapsed + (feet.y - player.location.y) * gain,
    z: (anchor.z - previous.z) / elapsed + (feet.z - player.location.z) * gain,
  };
  const speed = Math.hypot(desired.x, desired.y, desired.z),
    limit = TENTACLE_DEFENSE.PLAYER_MAX_SPEED * state.scale,
    factor = Math.min(1, limit / Math.max(0.001, speed)),
    damping = TENTACLE_DEFENSE.PLAYER_TETHER_DAMPING;
  const impulse = {
      x: (desired.x * factor - velocity.x) * damping,
      y: (desired.y * factor + 0.08 - velocity.y) * damping,
      z: (desired.z * factor - velocity.z) * damping,
    },
    magnitude = Math.hypot(impulse.x, impulse.y, impulse.z),
    bounded = Math.min(1, (TENTACLE_DEFENSE.PLAYER_MAX_IMPULSE * state.scale) / Math.max(0.001, magnitude));
  player.applyImpulse({ x: impulse.x * bounded, y: impulse.y * bounded, z: impulse.z * bounded });
};
const updateGrab = (entity: Entity) => {
  beginTentacleFrame();
  const state = stateFor(entity),
    now = system.currentTick,
    pose = readTentaclePose(entity),
    physical = tentaclePhysics(entity);
  if (state.scale !== physical.scale) {
    state.scale = physical.scale;
    state.nextSolve = 0;
    state.terrain.safe = undefined;
    state.terrain.nextIdle = 0;
    if (state.victimId || state.state.startsWith("slam_")) releaseTentacle(entity.id);
  }
  advanceMotion(entity, state, pose);
  syncVisual(state);
  if (entity.getProperty("decayed:tentacle_severed")) {
    if (state.state === "hurt" && now - state.enteredAt >= TENTACLE_DEFENSE.HURT_TICKS)
      transition(state, "idle");
    if (state.victimId || state.targetId) {
      dropVictim(entity, state);
      transition(state, "idle");
    }
    state.attack = undefined;
    state.overrideUntil = 0;
    applyTentacleIntent(
      entity,
      state,
      stepPose(pose, TENTACLE_REST, physical.response),
      physical.response,
      1,
    );
    return;
  }
  if (state.grabEscapeHits && now - state.lastEscapeHitTick > TENTACLE_DEFENSE.ESCAPE_COMBO_TIMEOUT) {
    state.grabEscapeHits = 0;
    state.lastEscapeHitTick = -Infinity;
  }
  const health = entity.getComponent("minecraft:health");
  if (health && now - state.lastDamageTick >= TENTACLE_DEFENSE.REGEN_DELAY && now >= state.nextRegen) {
    state.nextRegen = now + TENTACLE_DEFENSE.REGEN_INTERVAL;
    if (health.currentValue > 0 && health.currentValue < health.effectiveMax)
      health.setCurrentValue(
        Math.min(health.effectiveMax, health.currentValue + TENTACLE_DEFENSE.REGEN_AMOUNT),
      );
  }
  if (state.state === "hurt") {
    applyTentacleIntent(
      entity,
      state,
      stepPose(pose, { ...TENTACLE_REST, pitch: -15, extension: 0.3 }, physical.response),
      physical.response,
      0,
    );
    if (now - state.enteredAt >= TENTACLE_DEFENSE.HURT_TICKS) transition(state, "releasing");
    return;
  }
  if (!TENTACLE_GRAB.ENABLED) {
    if (state.victimId || state.state.startsWith("slam_")) releaseTentacle(entity.id);
    return;
  }
  if (state.state === "grabbing" || state.state === "holding") {
    const victim = entityById(state.victimId);
    const tip = tentacleGrip(entity.location, entity.getRotation(), state.motion, state.scale);
    state.tipError = tentacleDistance(
      tip,
      tentacleGrip(entity.location, entity.getRotation(), pose, state.scale),
    );
    if (!validVictim(victim, entity) || tentacleDistance(targetPoint(victim), tip) > physical.breakDistance) {
      releaseTentacle(entity.id);
      return;
    }
    if (victim instanceof Player && updatePlayerEscape(victim, state)) return;
    state.closestDistalContact = closestTentacleDistalContact(
      tentacleArticulation(entity.location, entity.getRotation(), state.motion, state.scale),
      targetPoint(victim),
    ).distance;
    state.targetingMode = closeTarget(entity, targetPoint(victim), state.scale) ? "close_quarters" : "normal";
    if (now >= state.overrideUntil) {
      const start = state.grabPose!;
      if (state.state === "grabbing") {
        const progress = clamp((now - state.enteredAt) / TENTACLE_GRAB.GRAB_DURATION_TICKS, 0, 1);
        state.progress = progress;
        const curl = start.curl + (1 - start.curl) * progress,
          point = { ...state.holdPoint!, y: state.holdPoint!.y + physical.holdRise * progress * 0.35 };
        if (now >= state.nextSolve) {
          state.nextSolve = now + TENTACLE_GRAB.SOLVE_INTERVAL;
          state.desired = reachTentaclePose(
            entity.location,
            entity.getRotation(),
            point,
            pose,
            scaleOf(entity),
            curl,
          );
        }
        if (
          !applyTentacleIntent(entity, state, state.desired, physical.response, 0, true) &&
          now - state.enteredAt > TENTACLE_GRAB.GRAB_DURATION_TICKS + TENTACLE_TIMING.SETTLE
        ) {
          releaseTentacle(entity.id);
          return;
        }
        if (now - state.enteredAt > TENTACLE_GRAB.GRAB_DURATION_TICKS + TENTACLE_TIMING.REACH_TIMEOUT) {
          releaseTentacle(entity.id);
          return;
        }
      } else {
        const settling = victim instanceof Player && now - state.enteredAt < 20,
          rise = victim instanceof Player ? 0.35 + 0.65 * clamp((now - state.enteredAt) / 20, 0, 1) : 1,
          point = { ...state.holdPoint!, y: state.holdPoint!.y + physical.holdRise * rise };
        if (now >= state.nextSolve) {
          state.nextSolve = now + (settling ? TENTACLE_GRAB.SOLVE_INTERVAL : 20);
          state.desired = reachTentaclePose(
            entity.location,
            entity.getRotation(),
            point,
            pose,
            state.scale,
            1,
          );
        }
        applyTentacleIntent(
          entity,
          state,
          stepPose(pose, state.desired, physical.response),
          physical.response,
          0,
        );
      }
    }
    const offset = tentacleLocalToWorld(physical.tipOffset, entity.getRotation()),
      anchor = { x: tip.x + offset.x, y: tip.y + offset.y, z: tip.z + offset.z },
      feet = { ...anchor, y: anchor.y - targetHeight(victim) };
    if (
      !pointLoaded(entity, feet) ||
      !pointLoaded(entity, { ...feet, y: feet.y + Math.max(1.8, targetHeight(victim) * 2) })
    ) {
      releaseTentacle(entity.id);
      return;
    }
    if (state.state === "grabbing" && state.progress < TENTACLE_ATTACK.ATTACH_PROGRESS) return;
    if (state.lastMoveTick !== now) {
      const elapsed = Math.max(1, now - state.lastMoveTick);
      state.lastMoveTick = now;
      const displacement = tentacleDistance(victim.location, feet),
        fraction = state.attached
          ? 1
          : Math.min(1, (TENTACLE_ATTACK.ATTACH_STEP * state.scale) / Math.max(0.001, displacement)),
        destination = {
          x: victim.location.x + (feet.x - victim.location.x) * fraction,
          y: victim.location.y + (feet.y - victim.location.y) * fraction,
          z: victim.location.z + (feet.z - victim.location.z) * fraction,
        };
      if (!tentacleContactClear(entity, state.terrain, targetPoint(victim), anchor)) {
        releaseTentacle(entity.id);
        return;
      }
      if (victim instanceof Player) pullPlayer(victim, state, feet, anchor, elapsed);
      else {
        victim.clearVelocity();
        if (!victim.tryTeleport(destination, { checkForBlocks: true, keepVelocity: false })) {
          releaseTentacle(entity.id);
          return;
        }
      }
      state.anchor = anchor;
      state.anchorError = tentacleDistance(targetPoint(victim), anchor);
      if (
        state.state === "grabbing" &&
        state.progress >= 1 &&
        state.anchorError < TENTACLE_ATTACK.ARRIVAL_ERROR * state.scale &&
        state.tipError < TENTACLE_ATTACK.ARRIVAL_ERROR * state.scale
      ) {
        state.attached = true;
        transition(state, "holding");
        state.nextDamage = now + TENTACLE_GRAB.GRAB_DAMAGE_INTERVAL;
        state.holdPose = readTentaclePose(entity);
        state.nextSolve = now;
        sicknessExposure.add(victim, 100, "tentacle", entity);
      }
      if (state.attached) {
        state.shakePending = false;
        renewTentacleGrabShake(victim);
      }
    }
    if (state.state === "holding" && now >= state.nextDamage) {
      state.nextDamage = now + TENTACLE_GRAB.GRAB_DAMAGE_INTERVAL;
      if (
        !(victim instanceof Player) ||
        victim.getGameMode() !== GameMode.Creative ||
        TENTACLE_GRAB.DAMAGE_CREATIVE_PLAYERS
      )
        victim.applyDamage(TENTACLE_GRAB.GRAB_DAMAGE, {
          cause: EntityDamageCause.entityAttack,
          damagingEntity: entity,
        });
      if (!alive(victim)) releaseTentacle(entity.id);
    }
    return;
  }
  if (state.state === "releasing" || state.state === "cooldown") {
    if (now >= state.overrideUntil)
      applyTentacleIntent(
        entity,
        state,
        stepPose(pose, TENTACLE_REST, physical.response),
        physical.response,
        1,
      );
    const duration =
      state.state === "releasing" ? TENTACLE_GRAB.RELEASE_DURATION_TICKS : TENTACLE_GRAB.GRAB_COOLDOWN_TICKS;
    if (now - state.enteredAt >= duration) {
      transition(state, state.state === "releasing" ? "cooldown" : "idle");
      state.nextScan = now;
    }
    return;
  }
  if (now < state.overrideUntil) return;
  const attackingTarget = entityById(state.targetId);
  let candidates: Entity[] | undefined;
  if (
    now >= state.nextScan ||
    (attackingTarget &&
      (!validVictim(attackingTarget, entity) ||
        tentacleDistance(attackingTarget.location, entity.location) > physical.range * 1.2 ||
        (victimOwners.has(attackingTarget.id) && victimOwners.get(attackingTarget.id) !== entity.id)))
  ) {
    state.nextScan = now + TENTACLE_GRAB.SCAN_INTERVAL;
    candidates = measureTentacle(
      "targetScanning",
      () => (
        countRuntimeOperation("entityQueries"),
        entity.dimension.getEntities({
          location: entity.location,
          maxDistance: physical.range,
          excludeFamilies: ["wither_storm"],
        })
      ),
    ).filter((candidate) => validVictim(candidate, entity) && !victimOwners.has(candidate.id));
    state.nearbyTargets = candidates.length;
  }
  const attackPriority =
    (health?.currentValue ?? Infinity) <= TENTACLE_DEFENSE.PANIC_HEALTH ||
    state.nearbyTargets > TENTACLE_ATTACK.CROWD_THRESHOLD;
  if (
    attackPriority &&
    state.attack === "grab" &&
    validVictim(attackingTarget, entity) &&
    ["tracking", "reaching", "close_sweep"].includes(state.state)
  ) {
    state.attack = "slam";
    state.slamPoint = targetPoint(attackingTarget);
    state.nextSolve = now;
    transition(state, closeTarget(entity, state.slamPoint, state.scale) ? "tracking" : "slam_windup");
  }
  if (
    state.state === "slam_windup" &&
    validVictim(attackingTarget, entity) &&
    closeTarget(entity, targetPoint(attackingTarget), state.scale)
  ) {
    state.attack = attackPriority ? "slam" : "grab";
    state.targetingMode = "close_quarters";
    state.nextSweep = now + TENTACLE_DEFENSE.SWEEP_DELAY;
    state.nextSolve = now;
    transition(state, "tracking");
  }
  if (state.state.startsWith("slam_")) {
    updateSlam(entity, state, physical, now, pose);
    return;
  }
  if (
    state.state === "reaching" &&
    state.consecutiveSolveFailures >= 20 &&
    now > state.targetCommitUntil &&
    now > state.grabCandidateUntil &&
    now - state.lastSuccessfulReachTick > TENTACLE_TIMING.REACH_TIMEOUT
  ) {
    const failed = entityById(state.targetId);
    if (
      TENTACLE_ATTACK.SLAM_WEIGHT > 0 &&
      validVictim(failed, entity) &&
      !closeTarget(entity, targetPoint(failed), state.scale) &&
      pointLoaded(entity, targetPoint(failed)) &&
      tentacleDistance(failed.location, entity.location) <= physical.range * 1.2 &&
      !victimOwners.has(failed.id)
    ) {
      state.attack = "slam";
      state.slamPoint = targetPoint(failed);
      transition(state, "slam_windup");
    } else {
      state.targetId = undefined;
      transition(state, "cooldown");
    }
    return;
  }
  let target = entityById(state.targetId);
  if (
    !validVictim(target, entity) ||
    tentacleDistance(target.location, entity.location) > physical.range * 1.2 ||
    (victimOwners.has(target.id) && victimOwners.get(target.id) !== entity.id)
  ) {
    state.targetId = undefined;
    target = undefined;
    if (state.state !== "idle") transition(state, "idle");
  }
  if (!target && candidates) {
    target = candidates.sort(
      (a, b) => tentacleDistance(a.location, entity.location) - tentacleDistance(b.location, entity.location),
    )[0];
    if (target) {
      state.targetId = target.id;
      state.targetCommitUntil = now + 100;
      state.consecutiveSolveFailures = 0;
      state.lastSuccessfulReachTick = now;
      state.lastSolvedTarget = undefined;
      state.lastSolvedTick = 0;
      state.lastReachError = Infinity;
      const point = targetPoint(target),
        distance = tentacleDistance(entity.location, point);
      beginTentacleTerrain(state.terrain, now, false, 0);
      state.targetingMode = closeTarget(entity, point, state.scale) ? "close_quarters" : "normal";
      state.nextSweep = now + TENTACLE_DEFENSE.SWEEP_DELAY;
      const priority =
        state.targetingMode === "close_quarters" ||
        (distance <= 11 * state.scale &&
          (tentacleContactClear(
            entity,
            state.terrain,
            { ...entity.location, y: entity.location.y + 0.1 * state.scale },
            point,
          ) ||
            routeTentacle(entity, state.terrain, point, state.motion, now).length > 0));
      state.attack = chooseTentacleAttack(Math.random(), priority, attackPriority);
      state.slamContact = undefined;
      state.slamContactNormal = undefined;
      state.impact = undefined;
      state.impactDone = false;
      state.impactSpeed = 0;
      state.recoil = 0;
      state.impactPose = undefined;
      state.impactNormal = undefined;
      state.slamTrajectory = [];
      state.nextSolve = now;
      transition(
        state,
        state.attack === "slam" && state.targetingMode !== "close_quarters" ? "slam_windup" : "tracking",
      );
      state.slamPoint = targetPoint(target);
      state.targetClass = targetClass(tentacleDistance(entity.location, state.slamPoint), state.scale);
      return;
    }
  }
  if (!validVictim(target, entity)) {
    state.targetingMode = "normal";
    state.closestDistalContact = Infinity;
    if (now >= state.terrain.nextIdle) {
      state.terrain.nextIdle = now + TENTACLE_TERRAIN.IDLE_INTERVAL;
      state.desired = searchingTentaclePose(entity, state.terrain, pose, now, 0);
    }
    applyTentacleIntent(entity, state, state.desired, physical.response, 1, false, entity.getRotation());
    return;
  }
  const wasBlocked = state.terrain.blocked;
  beginTentacleTerrain(state.terrain, now, false, 0);
  const point = targetPoint(target),
    close = closeTarget(entity, point, state.scale);
  state.targetingMode = close ? "close_quarters" : "normal";
  state.targetClass = targetClass(tentacleDistance(entity.location, point), state.scale);
  if (
    close &&
    !attackPriority &&
    state.attack === "slam" &&
    state.state !== "close_sweep" &&
    TENTACLE_ATTACK.GRAB_WEIGHT > 0
  )
    state.attack = "grab";
  if (state.attack === "slam" && !close) {
    state.slamPoint = point;
    transition(state, "slam_windup");
    return;
  }
  const moving = tentacleArticulation(
      entity.location,
      entity.getRotation(),
      state.motion,
      state.scale,
      Number(entity.getProperty("decayed:tentacle_idle") ?? 1),
    ),
    commanded = tentacleArticulation(
      entity.location,
      entity.getRotation(),
      readTentaclePose(entity),
      state.scale,
      state.idle,
    );
  const tolerance = now <= state.grabCandidateUntil ? 1.2 : 1,
    vertical = state.targetClass === "near" ? physical.radius * 0.6 : 1e-6 * state.scale;
  const contact = moving
    .slice(32)
    .findIndex(
      (joint, index) =>
        joint.y >= point.y - vertical &&
        commanded[index + 32].y >= point.y - vertical &&
        tentacleDistance(joint, point) <= physical.radius * tolerance &&
        tentacleDistance(commanded[index + 32], point) <= physical.radius * tolerance,
    );
  const distal = closestTentacleDistalContact(moving, point),
    commandedDistal = closestTentacleDistalContact(commanded, point);
  state.closestDistalContact = distal.distance;
  const contactClear = close
    ? distal.distance <= physical.radius * tolerance &&
      commandedDistal.distance <= physical.radius * tolerance &&
      distal.point.y >= point.y - vertical &&
      commandedDistal.point.y >= point.y - vertical &&
      tentacleContactClear(entity, state.terrain, distal.point, point)
    : contact >= 0 && tentacleContactClear(entity, state.terrain, moving[contact + 32], point);
  if (contactClear) {
    state.grabCandidateUntil = now + 16;
    state.targetCommitUntil = Math.max(state.targetCommitUntil, now + 120);
  }
  if (
    state.attack !== "slam" &&
    state.state !== "close_sweep" &&
    state.idle === 0 &&
    contactClear &&
    !victimOwners.has(target.id)
  ) {
    victimOwners.set(target.id, entity.id);
    state.escapeEffort = 0;
    state.lastStruggleTick = -Infinity;
    state.lastJump = false;
    state.nextEscapePrompt = 0;
    state.victimId = target.id;
    state.shakePending = true;
    state.grabPose = readTentaclePose(entity);
    const holdPoint = targetPoint(target);
    state.attached = false;
    state.holdPoint = holdPoint;
    state.nextSolve = now;
    transition(state, "grabbing");
    damageTentacleArea(entity, holdPoint, TENTACLE_ATTACK.ATTACK_AREA_DAMAGE, target.id);
    return;
  }
  if (close && state.state !== "close_sweep" && now >= state.nextSweep && state.idle === 0) {
    state.sweepPose = {
      ...state.desired,
      profile: -1,
      extension: Math.min(0.3, state.desired.extension),
      curl: 0,
    };
    state.sweepPoints = moving;
    state.sweepHit = false;
    state.impact = undefined;
    state.impactDone = false;
    transition(state, "close_sweep");
  }
  if (state.state === "close_sweep") {
    if (state.sweepHit && !state.impactDone && !spawnTentacleExplosion(entity, state, state.impact!)) return;
    if (!close) {
      transition(state, "tracking");
      state.nextSolve = now;
    } else {
      const elapsed = now - state.enteredAt,
        phase = clamp(elapsed / TENTACLE_DEFENSE.SWEEP_TICKS, 0, 1),
        center = state.sweepPose!;
      const sweep = clampTentaclePose({
        ...center,
        yaw: center.yaw + Math.sin((phase - 0.5) * Math.PI) * 45,
        pitch: center.pitch + Math.sin(phase * Math.PI) * 10,
        profile: -1,
        extension: Math.min(center.extension, 0.3),
      });
      applyTentacleIntent(
        entity,
        state,
        sweep,
        physical.response,
        0,
        false,
        towardRotation(entity, target.location, physical.response),
      );
      const previous = state.sweepPoints ?? moving;
      let hit = distal;
      for (let index = 38; index < moving.length; index++) {
        const swept = closestTentacleDistalContact([previous[index], moving[index]], point, 0);
        if (swept.distance < hit.distance) hit = swept;
      }
      const bounds = target.getAABB(),
        surface = {
          x: clamp(hit.point.x, bounds.center.x - bounds.extent.x, bounds.center.x + bounds.extent.x),
          y: clamp(hit.point.y, bounds.center.y - bounds.extent.y, bounds.center.y + bounds.extent.y),
          z: clamp(hit.point.z, bounds.center.z - bounds.extent.z, bounds.center.z + bounds.extent.z),
        };
      if (
        !state.sweepHit &&
        tentacleDistance(hit.point, surface) <= TENTACLE_DEFENSE.SWEEP_RADIUS * state.scale &&
        tentacleContactClear(entity, state.terrain, hit.point, surface)
      ) {
        state.sweepHit = true;
        state.impact = { ...hit.point };
        damageTentacleArea(entity, hit.point, TENTACLE_DEFENSE.SWEEP_DAMAGE, target.id);
        if (
          !(target instanceof Player) ||
          target.getGameMode() !== GameMode.Creative ||
          TENTACLE_GRAB.DAMAGE_CREATIVE_PLAYERS
        ) {
          applyTentacleStrike(
            entity,
            target,
            TENTACLE_DEFENSE.SWEEP_DAMAGE,
            state.scale,
            TENTACLE_GRAB.DAMAGE_CREATIVE_PLAYERS,
          );
        }
      }
      if (state.sweepHit && !state.impactDone && !spawnTentacleExplosion(entity, state, state.impact!))
        return;
      state.sweepPoints = moving;
      if (elapsed >= TENTACLE_DEFENSE.SWEEP_TICKS) {
        state.nextSweep = now + TENTACLE_DEFENSE.SWEEP_COOLDOWN;
        transition(state, "tracking");
        state.nextSolve = now;
      }
      return;
    }
  }
  const rotation = towardRotation(entity, target.location, physical.response);
  const moved =
    !state.lastSolvedTarget || tentacleDistance(point, state.lastSolvedTarget) > 0.35 * state.scale;
  if (now >= state.nextSolve && (moved || wasBlocked || now - state.lastSolvedTick >= 20)) {
    state.nextSolve = now + TENTACLE_GRAB.SOLVE_INTERVAL;
    state.lastSolvedTarget = { ...point };
    state.lastSolvedTick = now;
    const waypoints = routeTentacle(entity, state.terrain, point, state.motion, now);
    state.desired = reachTentaclePose(
      entity.location,
      rotation,
      point,
      state.desired,
      state.scale,
      undefined,
      0,
      waypoints,
      close,
    );
  }
  const accepted = applyTentacleIntent(
    entity,
    state,
    stepPose(pose, state.desired, physical.response),
    physical.response,
    0,
    false,
    rotation,
  );
  const error = close
    ? distal.distance
    : Math.min(...moving.slice(32).map((joint) => tentacleDistance(joint, point)));
  if (
    accepted &&
    (error < state.lastReachError - 0.1 * state.scale || (error <= physical.radius * 1.2 && contactClear))
  ) {
    state.consecutiveSolveFailures = 0;
    state.lastSuccessfulReachTick = now;
    state.targetCommitUntil = Math.max(state.targetCommitUntil, now + 80);
  } else if (state.lastSolvedTick === now) state.consecutiveSolveFailures++;
  state.lastReachError = error;

  if (state.state === "tracking") transition(state, "reaching");
};
const enroll = (entity: Entity) => {
  if (!PROCEDURAL_TENTACLE_TEST.enabled || entity.typeId !== "decayed:tentacle" || !entity.isValid) return;
  if (!tracked.has(entity.id) && tracked.size >= TENTACLE_TEST.MAX_ENTITIES) return;
  tracked.set(entity.id, entity);
  stateFor(entity);
};
world.afterEvents.entitySpawn.subscribe(
  profileCallback("systems/proceduralTentacle/event:EntitySpawnAfterEventSignal", ({ entity }) =>
    enroll(entity),
  ),
);
world.afterEvents.entityLoad.subscribe(
  profileCallback("systems/proceduralTentacle/event:EntityLoadAfterEventSignal", ({ entity }) =>
    enroll(entity),
  ),
);
system.run(
  profileCallback("systems/proceduralTentacle/run", () => {
    if (!PROCEDURAL_TENTACLE_TEST.enabled) return;
    for (const dimension of ["overworld", "nether", "the_end"])
      try {
        for (const entity of (countRuntimeOperation("entityQueries"),
        world.getDimension(dimension).getEntities({ type: "decayed:tentacle" })).slice(
          0,
          TENTACLE_TEST.MAX_ENTITIES,
        ))
          enroll(entity);
      } catch (error) {
        reportCaughtError("systems/proceduralTentacle", "enroll existing tentacles", error, {
          cooldownTicks: 200,
        });
      }
  }),
);
world.afterEvents.dataDrivenEntityTrigger.subscribe(
  profileCallback(
    "systems/proceduralTentacle/event:DataDrivenEntityTriggerAfterEventSignal",
    ({ entity }) => {
      if (tracked.has(entity.id)) releaseTentacle(entity.id);
    },
  ),
  { entityTypes: ["decayed:tentacle"], eventTypes: ["decayed:sever"] },
);
world.afterEvents.entityRemove.subscribe(
  profileCallback("systems/proceduralTentacle/event:EntityRemoveAfterEventSignal", ({ removedEntityId }) => {
    const owner = victimOwners.get(removedEntityId);
    if (owner) releaseTentacle(owner);
    forget(removedEntityId);
  }),
);
world.afterEvents.entityDie.subscribe(
  profileCallback("systems/proceduralTentacle/event:EntityDieAfterEventSignal", ({ deadEntity }) => {
    const owner = victimOwners.get(deadEntity.id);
    if (owner) releaseTentacle(owner);
    if (tracked.has(deadEntity.id)) forget(deadEntity.id);
  }),
);
world.afterEvents.playerButtonInput.subscribe(
  profileCallback(
    "systems/proceduralTentacle/event:PlayerButtonInputAfterEventSignal",
    ({ player, button, newButtonState }) => {
      if (!PROCEDURAL_TENTACLE_TEST.enabled || button !== InputButton.Jump) return;
      const owner = victimOwners.get(player.id),
        state = owner ? states.get(owner) : undefined;
      if (!state || (state.state !== "grabbing" && state.state !== "holding")) return;
      const pressed = newButtonState === ButtonState.Pressed && !state.lastJump;
      state.lastJump = newButtonState === ButtonState.Pressed;
      if (pressed) playerStruggle(player, state, TENTACLE_DEFENSE.PLAYER_JUMP_EFFORT);
    },
  ),
);
world.afterEvents.entityHurt.subscribe(
  profileCallback(
    "systems/proceduralTentacle/event:EntityHurtAfterEventSignal",
    ({ hurtEntity, damageSource, damage }) => {
      if (
        !PROCEDURAL_TENTACLE_TEST.enabled ||
        !hurtEntity.isValid ||
        hurtEntity.typeId !== "decayed:tentacle"
      )
        return;
      enroll(hurtEntity);
      const held = states.get(hurtEntity.id);
      if (!held) return;
      if (damage > 0) {
        held.lastDamageTick = system.currentTick;
        held.nextRegen = system.currentTick + TENTACLE_DEFENSE.REGEN_DELAY;
      }
      const attacker = damageSource.damagingEntity,
        external =
          damage > 0 &&
          attacker?.isValid &&
          attacker.id !== hurtEntity.id &&
          attacker.dimension.id === hurtEntity.dimension.id &&
          (damageSource.cause === EntityDamageCause.entityAttack ||
            damageSource.cause === EntityDamageCause.projectile);
      if (external) {
        const source = damageSource.damagingProjectile?.isValid
          ? damageSource.damagingProjectile.location
          : attacker.getHeadLocation();
        tentacleHitParticle(
          hurtEntity,
          closestTentacleDistalContact(
            tentacleArticulation(
              hurtEntity.location,
              hurtEntity.getRotation(),
              held.motion,
              held.scale,
              held.idle,
            ),
            source,
            0,
          ).point,
        );
      }
      if (external && alive(attacker)) {
        held.hurtLowUntil = system.currentTick + TENTACLE_DEFENSE.HURT_LOW_TICKS;
        syncVisual(held, 0.2);
      }
      if (held.state === "grabbing" || held.state === "holding") {
        if (external) {
          held.grabEscapeHits =
            system.currentTick - held.lastEscapeHitTick > TENTACLE_DEFENSE.ESCAPE_COMBO_TIMEOUT
              ? 1
              : held.grabEscapeHits + 1;
          held.lastEscapeHitTick = system.currentTick;
          if (held.grabEscapeHits >= TENTACLE_DEFENSE.ESCAPE_HITS_REQUIRED) {
            dropVictim(hurtEntity, held);
            held.overrideUntil = 0;
            transition(held, "hurt");
          }
        }
        if (TENTACLE_GRAB.DEBUG && attacker instanceof Player)
          attacker.sendMessage(describeTentacle(hurtEntity));
        return;
      }
      if (held.state === "hurt" || !TENTACLE_GRAB.DEBUG || !external) return;
      if (damageSource.cause !== EntityDamageCause.entityAttack || damageSource.damagingProjectile) return;
      const player = damageSource.damagingEntity;
      if (!(player instanceof Player) || !player.isValid) return;
      try {
        enroll(hurtEntity);
        if (!tracked.has(hurtEntity.id)) {
          player.sendMessage("[TentacleProcedural] Test limit reached: 8 active tentacles.");
          return;
        }
        const pose = readTentaclePose(hurtEntity),
          sign = player.isOnGround ? 1 : -1;
        if (player.isSneaking) pose.curl += TENTACLE_TEST.CURL_STEP * sign;
        else if (player.isSprinting) pose.extension += TENTACLE_TEST.EXTENSION_STEP * sign;
        else
          Object.assign(
            pose,
            punchTentaclePose(
              pose,
              hurtEntity.location,
              hurtEntity.getRotation().y,
              player.location,
              player.getViewDirection().y,
              TENTACLE_TEST.PUNCH_YAW_IMPULSE,
              TENTACLE_TEST.PUNCH_PITCH_IMPULSE,
            ),
          );
        writeTentaclePose(hurtEntity, pose);
        stateFor(hurtEntity).overrideUntil = system.currentTick + TENTACLE_GRAB.MANUAL_OVERRIDE_TICKS;
        player.sendMessage(describeTentacle(hurtEntity));
      } catch (error) {
        reportCaughtError("systems/proceduralTentacle", "apply punch", error, { cooldownTicks: 40 });
      }
    },
  ),
  { entityTypes: ["decayed:tentacle"] },
);
system.runInterval(
  profileCallback("systems/proceduralTentacle/runInterval", () => {
    if (!PROCEDURAL_TENTACLE_TEST.enabled) {
      for (const id of [...tracked.keys()]) forget(id);
      return;
    }
    const started = TENTACLE_PROFILE.enabled ? Date.now() : 0;
    for (const [id, entity] of tracked)
      try {
        if (!alive(entity)) {
          forget(id);
          continue;
        }
        measureTentacle(
          states.get(id)?.state.startsWith("slam_")
            ? "slam"
            : states.get(id)?.victimId
              ? "grabAnchoring"
              : "tracking",
          () => updateGrab(entity),
        );
        const state = states.get(id);
        if (state)
          state.metrics = {
            ...tentacleMetrics,
            sections: { ...tentacleMetrics.sections },
            raycasts: state.terrain.tick === system.currentTick ? state.terrain.raycasts : 0,
          };
      } catch (error) {
        releaseTentacle(id);
        reportCaughtError("systems/proceduralTentacle", "update grab", error, { cooldownTicks: 40 });
      }
    if (TENTACLE_PROFILE.enabled) {
      TENTACLE_PROFILE.lastUpdateMs = Date.now() - started;
      TENTACLE_PROFILE.totalUpdateMs += TENTACLE_PROFILE.lastUpdateMs;
      TENTACLE_PROFILE.updates++;
      TENTACLE_PROFILE.peakUpdateMs = Math.max(TENTACLE_PROFILE.peakUpdateMs, TENTACLE_PROFILE.lastUpdateMs);
    }
  }),
  TENTACLE_GRAB.UPDATE_INTERVAL,
);
system.afterEvents.scriptEventReceive.subscribe(
  profileCallback(
    "systems/proceduralTentacle/event:ScriptEventCommandMessageAfterEventSignal",
    ({ id, message, sourceEntity }) => {
      if (
        typeof __DECAYED_DEVELOPMENT__ !== "undefined" &&
        !__DECAYED_DEVELOPMENT__ &&
        (id === "decayed:tentacle_profile" || id === "decayed:tentacle_debug")
      )
        return;
      if (id === "decayed:tentacle_profile") {
        Object.assign(TENTACLE_PROFILE, {
          enabled: message.trim() !== "off",
          lastUpdateMs: 0,
          totalUpdateMs: 0,
          updates: 0,
          peakUpdateMs: 0,
        });
        return;
      }
      if (id === "decayed:tentacle_debug") {
        TENTACLE_GRAB.DEBUG = message.trim() !== "off";
        TENTACLE_GRAB.DEBUG_DETAILS = message.trim() === "details";
        return;
      }
      if (id === "decayed:tentacle_auto") {
        TENTACLE_GRAB.ENABLED = message.trim() !== "off";
        if (!TENTACLE_GRAB.ENABLED) for (const key of tracked.keys()) releaseTentacle(key);
        return;
      }
      if (
        id !== "decayed:tentacle_release" &&
        id !== "decayed:tentacle_read" &&
        id !== "decayed:tentacle_sever"
      )
        return;
      const nearby = [...tracked.values()]
        .filter(
          (entity) =>
            entity.isValid &&
            (!sourceEntity ||
              (entity.dimension.id === sourceEntity.dimension.id &&
                tentacleDistance(entity.location, sourceEntity.location) <= tentaclePhysics(entity).range)),
        )
        .sort((a, b) =>
          sourceEntity
            ? tentacleDistance(a.location, sourceEntity.location) -
              tentacleDistance(b.location, sourceEntity.location)
            : 0,
        );
      const selected =
        sourceEntity?.typeId === "decayed:tentacle"
          ? sourceEntity.id
          : sourceEntity
            ? (victimOwners.get(sourceEntity.id) ?? nearby[0]?.id)
            : undefined;
      const ids = selected ? [selected] : sourceEntity ? [] : [...tracked.keys()];
      for (const key of ids) {
        if (id === "decayed:tentacle_sever") {
          const entity = tracked.get(key);
          if (entity) {
            releaseTentacle(key);
            entity.triggerEvent("decayed:sever");
          }
        } else if (id === "decayed:tentacle_release") releaseTentacle(key);
        else if (TENTACLE_GRAB.DEBUG && sourceEntity instanceof Player) {
          const state = readTentacleGrabState(key);
          if (state) sourceEntity.sendMessage(describeTentacle(tracked.get(key)!));
        }
      }
    },
  ),
);
system.runInterval(
  profileCallback("systems/proceduralTentacle/runInterval", () => {
    if (!PROCEDURAL_TENTACLE_TEST.enabled || (!TENTACLE_GRAB.DEBUG && !TENTACLE_TEST.RETURN_TO_REST)) return;
    for (const [id, entity] of tracked) if (!entity.isValid) forget(id);
    const players = (countRuntimeOperation("entityQueries"), world.getAllPlayers());
    const entities = [...tracked.values()];
    for (let i = 0; i < Math.min(4, entities.length); i++) {
      const entity = entities[cursor++ % entities.length],
        started = TENTACLE_PROFILE.enabled ? Date.now() : 0;
      try {
        let pose = readTentaclePose(entity);
        const state = stateFor(entity);
        if (
          TENTACLE_TEST.RETURN_TO_REST &&
          state.state === "idle" &&
          system.currentTick >= (restAt.get(entity.id) ?? 0)
        ) {
          restAt.set(entity.id, system.currentTick + TENTACLE_TEST.REST_INTERVAL);
          const next = { ...pose };
          for (const key of controls)
            next[key] +=
              Math.abs(TENTACLE_REST[key] - pose[key]) < TENTACLE_TEST.WRITE_EPSILON
                ? TENTACLE_REST[key] - pose[key]
                : (TENTACLE_REST[key] - pose[key]) * TENTACLE_TEST.REST_FACTOR;
          writeTentaclePose(entity, next);
          pose = readTentaclePose(entity);
        }
        if (
          !players.some(
            (player) =>
              player.dimension.id === entity.dimension.id &&
              Math.hypot(
                player.location.x - entity.location.x,
                player.location.y - entity.location.y,
                player.location.z - entity.location.z,
              ) < 64,
          )
        )
          continue;
        if (!TENTACLE_GRAB.DEBUG) continue;
        const tip = motionTip(entity, state);
        if (
          tip.y < entity.dimension.heightRange.min ||
          tip.y >= entity.dimension.heightRange.max ||
          !entity.dimension.isChunkLoaded(tip)
        )
          continue;
        entity.dimension.spawnParticle("decayed:tentacle_server_tip", tip);
        if (TENTACLE_GRAB.DEBUG_DETAILS) {
          const terrain = state.terrain;
          for (const point of tentacleArticulation(
            entity.location,
            entity.getRotation(),
            state.motion,
            state.scale,
            state.idle,
          ))
            if (pointLoaded(entity, point)) entity.dimension.spawnParticle("decayed_debug:node", point);
          for (const [point, particle] of [
            [terrain.desiredTip, "decayed_debug:path"],
            [terrain.correctedTip, "decayed_debug:node"],
          ] as const)
            if (point && pointLoaded(entity, point)) entity.dimension.spawnParticle(particle, point);
          for (const ray of terrain.probes) {
            for (const fraction of [0, 0.5, 1]) {
              const point = {
                x: ray.from.x + (ray.to.x - ray.from.x) * fraction,
                y: ray.from.y + (ray.to.y - ray.from.y) * fraction,
                z: ray.from.z + (ray.to.z - ray.from.z) * fraction,
              };
              if (pointLoaded(entity, point))
                entity.dimension.spawnParticle(
                  ray.hit || ray.unknown ? "decayed:tentacle_visual_tip" : "decayed_debug:path",
                  point,
                );
            }
            if (ray.hit && pointLoaded(entity, ray.hit))
              entity.dimension.spawnParticle("decayed:tentacle_visual_tip", ray.hit);
          }
          const physicalTip = motionTip(entity, state),
            predicted = [0.05, 0.1, 0.15].map((seconds) => ({
              x: physicalTip.x + state.tipVelocity.x * seconds,
              y: physicalTip.y + state.tipVelocity.y * seconds,
              z: physicalTip.z + state.tipVelocity.z * seconds,
            }));
          const target = entityById(state.targetId),
            points = [
              ...predicted,
              state.anchor,
              state.slamPoint,
              state.impact,
              ...state.slamTrajectory,
              ...terrain.waypoints,
              ...(validVictim(target, entity) ? [targetPoint(target)] : []),
            ];
          for (const point of points)
            if (point && pointLoaded(entity, point))
              entity.dimension.spawnParticle("decayed_debug:node", point);
          for (const axis of ["x", "y", "z"] as const)
            for (const sign of [-1, 1]) {
              const point = { ...tip, [axis]: tip[axis] + tentaclePhysics(entity).radius * sign };
              if (pointLoaded(entity, point)) entity.dimension.spawnParticle("decayed_debug:path", point);
            }
        }
      } catch (error) {
        reportCaughtError("systems/proceduralTentacle", "draw FK tip", error, { cooldownTicks: 40 });
      } finally {
        if (TENTACLE_PROFILE.enabled) {
          const state = states.get(entity.id);
          if (state) state.metrics.sections.debugRendering = Date.now() - started;
        }
      }
    }
  }),
  TENTACLE_TEST.DEBUG_INTERVAL,
);

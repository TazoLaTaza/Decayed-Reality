import {registerTentacleCandidates,tentacleSelected,tentacleEncounter} from "./stormTentacleSelection.js";
import { isDevourTentacleForm } from "./stormTentacleForms.js";
import {refreshTentacleWither} from "./tentacleWither.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isStormRehydrating,onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { sicknessExposure } from "../biology/exposure.js";
import { STORM_TENTACLE_TUNING } from "./stormTentacleCombatConfig.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { registerStormTentacleReservation,stormTentacleClaimed,stormTentacleVictims,stormTentacleMobClaims } from "./stormTentacleReservations.js";
import { routeGiantTentacleForce,routeGiantTentacleControl } from "./stormTentacleForce.js";
import { runStormGiantTentacles } from "./stormGiantTentacle.js";
import { STORM_TENTACLE_COMBAT, stormSurfaceNormal, safeStormAttackBlock, spawnStormAttackExplosions, findStormAttackSurface } from "./stormTentacleCombat.js";
import { sampleStormTerrainTrajectory,stormTerrainExplosionDiagnostic } from "./stormTerrainExplosions.js";
import type { StormAttack, StormAttackSurface } from "./stormTentacleCombat.js";
import { applyTentacleStrike, TENTACLE_STRIKE } from "./tentacleStrike.js";
import { awardStormEvolutionPoints } from "../ticking/WitherStormTick_evolution.js";
import { Config } from "../customComponents/config.js";
import { stormTiltFrame } from "../storm_head/orientation.js";
import type { AttachmentFrame } from "../storm_head/orientationMath.js";
import { stormInternalTargetReason, STORM_INTERNAL_TYPES, STORM_INTERNAL_FAMILIES } from "./stormTargetEligibility.js";
import { stormBodyClearance, stormBodyPenalty, stormBodyMarkers } from "./stormBodyConstraint.js";
import { advanceStormBlend, stormBlendWeight, stormCaptureContact, stormCaptureSpan, stormSphereMarkers, stormCapsuleMarkers, STORM_VISUAL_BLEND_TICKS } from "./stormTentacleInteraction.js";
import type { StormBounds } from "./stormTentacleInteraction.js";
import { STORM_TENTACLE_RIGS } from "./stormTentacleRigData.js";
import { encodeStormFrame, encodeStormFramePose, decodeStormFramePose } from "./stormTentacleFrame.js";
import { stormA1Condition, stormA1CombatDisabled, STORM_A1_MAX_HEALTH, SEVER_DURATION_TICKS } from "./stormTentacleCondition.js";
import { ButtonState, EntityDamageCause, GameMode, InputButton, Player, system, world } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { isStormHostDragon, isWitherStormFamily } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleNextTick } from "../core/Scheduler.js";
import { registerTickTask } from "../ticking/TickBus.js";
import { clamp, closestTentacleDistalContact, smoothTentaclePose, tentacleDistance } from "./proceduralTentacleMath.js";
import { beginTentacleTerrain, createTentacleTerrain, probeTentacle,TENTACLE_TERRAIN_AVOIDANCE_ENABLED } from "./proceduralTentacleTerrain.js";
import { setTentacleFrameBanks, getTentacleActionValues, isTentacleDebugActive, isTentacleManaged, manageTentacle, setTentacleActions } from "./tentacleControl.js";
import { clearTentaclePoseContact, queueTentaclePoseContact } from "./tentacleContact.js";
import { encodeStormA1Effects, decodeStormA1Effects, STORM_POSE_PROPERTIES, STORM_POSE_REST } from "./stormTentaclePose.js";
import type { StormTentaclePose } from "./stormTentaclePose.js";
import { solveStormA1, stormA1Articulation, stormA1SurfaceContact, STORM_A1_BLEND_TICKS, stormTentacleVisible, stormTentacleAttackTicks } from "./stormTentacleRig.js";
import { canStormDestroy } from "./stormBlockRules.js";
import { renewTentacleGrabShake, tentacleHitParticle } from "./tentacleFeedback.js";
import { TENTACLE_DEFENSE } from "./tentacleDefense.js";
import type { TentacleAction } from "./tentacleControl.js";

type Mode =
  | "idle"
  | "tracking"
  | "reaching"
  | "validating"
  | "holding"
  | "attack"
  | "smacking"
  | "slamming"
  | "stabbing"
  | "recovery"
  | "hurt"
  | "panic";
type Breach = {
  stretch: number;
  surface: Vector3;
  block: Vector3;
  age: number;
  pose: StormTentaclePose;
  origin: Vector3;
  rotation: { x: number; y: number };
};
export type StormA1Failure =
  | "target_dead"
  | "target_unloaded"
  | "target_changed_dimension"
  | "target_claimed_elsewhere"
  | "target_out_of_range"
  | "solver_unreachable"
  | "solver_non_finite"
  | "terrain_blocked"
  | "contact_failed"
  | "closing_failed"
  | "attachment_failed"
  | "target_ineligible"
  | "body_blocked";
type State = {
  attackPlanResult?: { strikeError: number; windupError: number; strikeBody: number; windupBody: number };
  lastControlTick?: number;
  handoffs?: number;
  successfulSlams?: number;
  successfulStabs?: number;
  profileUntil?: number;
  profileThreshold?: number;
  profilePeak?: number;
  profileLoggedAt?: number;
  targetDrops?: number;
  reacquisitions?: number;
  successfulGrabs?: number;
  failedReaches?: number;
  lastAcquired?: string;
  acquisitionReason?: string;
  lossReason?: string;
  detectionResult?: string;
  nextReachRetry?: number;
  idleSuppression?: number;
  detourSide?: number;
  poseDiscontinuity?: number;
  anchorExecutionMs?: number;
  executionMs?: number;
  selectionReason?: string;
  nextSelection?: number;
  nextSurface?: number;
  attackSurface?: StormAttackSurface;
  stabSurface?: StormAttackSurface;
  combat?: StormAttack;
  nextAttack?: number;
  bodyBlocked?: boolean;
  lastTargetExclusion?: string;
  bodyDebug?: boolean;
  bodyClearance?: ReturnType<typeof stormBodyClearance>;
  terrainContact?: { point: Vector3; since: number; last: number };
  terrainReason?: string;
  staleTargetReleased?: boolean;
  blendProgress: number;
  sleepAmount: number;
  controlTick: number;
  passiveTick: number;
  nextIdleTerrain: number;
  blendGoal: number;
  lastIKTick?: number;
  solveInfluence?: number;
  solveOrigin?: Vector3;
  solveRotation?: { x: number; y: number };
  reachCache?: { variant: number; phase: string; scale: number; value: number };
  passiveChain?: ReturnType<typeof stormA1Articulation>;
  passivePrevious?: Vector3[];
  capturePrevious?: { points: Vector3[]; bounds: StormBounds };
  captureValidated?: boolean;
  capture?: ReturnType<typeof stormCaptureContact>;
  stats: { updates: number; solves: number; skipped: number; idle: number; plans: number };
  recoveryFrom?: StormTentaclePose;
  recoveryStretch?: number;
  holdIdleTime?: number;
  idleResumeAt?: number;
  failedSince?: number;
  bestGripDistance?: number;
  progressAt?: number;
  lastBlocked?: number;
  poseCondition?: ReturnType<typeof stormA1Condition>;
  owner: number;
  key: string;
  channel: `destroyer_a${1 | 2 | 3 | 4 | 5}`;
  distalMotion: number;
  stretch: number;
  stretchMotion: number;
  nextEffects: number;
  lastClosing: number;
  lastSolverResult?: { error: number; evaluations: number; stretch: number };
  fkCache?: {
    tick: number;
    origin: Vector3;
    rotation: { x: number; y: number };
    chains: Map<string, ReturnType<typeof stormA1Articulation>>;
  };
  damageTick?: number;
  damageKeys?: Set<string>;
  targetEntity?: Entity;
  hitbox?: Entity;
  hurtUntil: number;
  feedbackAt: number;
  visual: number;
  failure?: StormA1Failure;
  invalidSince?: number;
  anchorBlockedSince?: number;
  history?: { tick: number; event: string; detail: string }[];
  timeline?: { tick: number; event: string; detail: string }[];
  historyUntil: number;
  storm: Entity;
  variant: number;
  phase: string;
  phaseMix: number;
  scale: number;
  mode: Mode;
  entered: number;
  activeAt: number;
  nextScan: number;
  target?: string;
  victim?: string;
  command: StormTentaclePose;
  motion: StormTentaclePose;
  sampled: StormTentaclePose;
  motionTick: number;
  terrain: ReturnType<typeof createTentacleTerrain>;
  chain?: ReturnType<typeof stormA1Articulation>;
  previous?: Vector3[];
  impact: boolean;
  nextDamage: number;
  hits: number;
  lastHit: number;
  localHealth: number;
  nextRegen: number;
  debugUntil: number;
  reason: string;
  anchor?: Vector3;
  lastContact: number;
  blockedSince: number;
  nextBreach: number;
  breachStep: number;
  breach?: Breach;
  escapeEffort: number;
  lastStruggle: number;
  lastJump: boolean;
  lastSolve?: Vector3;
  solvePose?: StormTentaclePose;
  solveCurl: number;
  solveTick: number;
};
export const STORM_A1 = {
  owners: [1, 2, 3, 4, 5],
  enabled: true,
  grabOnly: false,
  maxStorms: 4,
  targetLimit: 24,
  reach: 40,
  breakDistance: 8,
  grabRadius: 6,
  attachmentRadius: 3.125,
  contactMargin: 0.35,
  contactHysteresis: 1,
  detectionRadius: 60,
  hitDistance: 2.5,
  escapeHits: 4,
  comboTicks: 30,
  pursuitTicks: 400,
  recoveryTicks: 60,
  failedReachTicks: 100,
  retryTicks: 100,
};
export const STORM_TENTACLES = STORM_A1;
const states = new Map<string, State>(),
  victims = stormTentacleVictims,
  mobClaims = stormTentacleMobClaims,
  retryTargets = new Map<string, Map<string, number>>();
export const STORM_A1_METRICS = {
  updates: 0,
  totalMs: 0,
  peakMs: 0,
  anchorUpdates: 0,
  anchorTotalMs: 0,
  anchorPeakMs: 0,
  solves: 0,
  fk: 0,
  rays: 0,
  writes: 0,
  captures: 0,
  failedReaches: 0,
  failedSolves: 0,
  plans: 0,
  duplicateUpdates: 0,
};
const shortestAngle = (a: number, b: number) => ((((a - b + 540) % 360) + 360) % 360) - 180;
const HITBOX = "decayed:storm_tentacle_hitbox",
  hitboxOwners = new Map<string, string>();
let nextCleanup = 0;
const tickStats = { tick: -1, solves: 0, ms: 0 };
const noteSolve = (state: State) => {
  if (tickStats.tick !== system.currentTick) {
    tickStats.tick = system.currentTick;
    tickStats.solves = 0;
    tickStats.ms = 0;
  }
  tickStats.solves++;
  state.lastIKTick = system.currentTick;
  state.stats.solves++;
  STORM_A1_METRICS.solves++;
};
const blendGoal = (state: State) =>
  state.mode === "idle" ||
  state.mode === "recovery" ||
  state.mode === "panic" ||
  (state.mode === "tracking" && state.reason === "tracked outside physical reach; authored idle")
    ? 0
    : 1;
const gripIndex = (state: State) => {
  const rig = STORM_TENTACLE_RIGS[state.owner - 1];
  return rig.mainChain.indexOf(rig.gripBone);
};
const detectionRadius = (state: State) => STORM_A1.detectionRadius * state.scale;
const targetPools = new Map<string, { tick: number; entities: Entity[]; players: Player[] }>();
const contactEscapes = new Map<string, number>();
const byId = (id?: string) => {
  if (!id) return;
  const player = cache.players?.find((p) => p.id === id && p.isValid);
  if (player) return player;
  try {
    return (
      world.getEntity(id) ??
      (countRuntimeOperation("entityQueries"), world.getAllPlayers()).find((p) => p.id === id)
    );
  } catch {
    return undefined;
  }
};
const scaleOf = (entity: Entity) => entity.getComponent("minecraft:scale")?.value ?? 1;
const loaded = (entity: Entity, p: Vector3) =>
  p.y >= entity.dimension.heightRange.min &&
  p.y < entity.dimension.heightRange.max &&
  entity.dimension.isChunkLoaded(p);
const validity = (target: Entity | undefined, storm: Entity): StormA1Failure | undefined => {
  try {
    if (!target?.isValid) return "target_unloaded";
    if (target.dimension.id !== storm.dimension.id) return "target_changed_dimension";
    const health = target.getComponent("minecraft:health");
    if (health && health.currentValue <= 0) return "target_dead";
    if (!loaded(storm, target.location)) return "target_unloaded";
    if (
      target.hasTag("decayed:tractor_locked") ||
      stormInternalTargetReason(target, storm) ||
      (target instanceof Player && target.getGameMode() === GameMode.Spectator) ||
      (!health && !(target instanceof Player))
    )
      return "target_ineligible";
  } catch {
    return "target_unloaded";
  }
};
const validTarget = (target: Entity | undefined, storm: Entity): target is Entity =>
  !!target && !validity(target, storm);
const targetFor = (state: State) => {
  try {
    if (state.targetEntity?.isValid) return state.targetEntity;
  } catch {}
  return byId(state.target);
};
const record = (state: State, event: string, detail = "") => {
  if (system.currentTick >= state.historyUntil) {
    state.history = state.timeline = undefined;
    return;
  }
  const history = (state.history ??= []);
  if (history[history.length - 1]?.event === event && history[history.length - 1]?.detail === detail) return;
  const previous = [...history].reverse().find((e) => e.event === event);
  if (
    previous &&
    ((previous.detail === detail && system.currentTick - previous.tick < 20) ||
      (event === "contact" && system.currentTick - previous.tick < 10))
  )
    return;
  const entry = { tick: system.currentTick, event, detail };
  history.push(entry);
  if (history.length > 48) history.shift();
  if (["transition", "acquired", "release"].includes(event)) {
    const timeline = (state.timeline ??= []);
    timeline.push(entry);
    if (timeline.length > 8) timeline.shift();
  }
};
const fail = (state: State, failure: StormA1Failure, detail: string) => {
  state.failure = failure;
  state.reason = detail;
  record(state, failure, detail);
};
const ownedElsewhere = stormTentacleClaimed;
const claimed = (target: Entity, state: State) =>
  ownedElsewhere(victims, target.id, state.key) ||
  (!(target instanceof Player) && ownedElsewhere(mobClaims.get(state.storm.id), target.id, state.key));
const reserve = (target: Entity, state: State) => {
  if (target instanceof Player) {
    victims.set(target.id, state.key);
    return;
  }
  let claims = mobClaims.get(state.storm.id);
  if (!claims) mobClaims.set(state.storm.id, (claims = new Map()));
  claims.set(target.id, state.key);
};
const retrying = (target: Entity, state: State) =>
  !(target instanceof Player) && (retryTargets.get(state.storm.id)?.get(target.id) ?? 0) > system.currentTick;
const coolDown = (state: State) => {
  if (!state.target) return;
  let retries = retryTargets.get(state.storm.id);
  if (!retries) retryTargets.set(state.storm.id, (retries = new Map()));
  for (const [id, until] of retries) if (until <= system.currentTick) retries.delete(id);
  if (retries.size >= STORM_A1.targetLimit) retries.delete(retries.keys().next().value!);
  retries.set(state.target, system.currentTick + STORM_A1.retryTicks);
};
const checkTarget = (state: State) => {
  const target = targetFor(state),
    failure = validity(target, state.storm);
  if (failure) {
    state.lastTargetExclusion = stormInternalTargetReason(target, state.storm);
    fail(state, failure, failure);
    state.staleTargetReleased = failure === "target_unloaded";
    release(state, failure);
    return;
  }
  state.invalidSince = undefined;
  state.targetEntity = target;
  if (claimed(target!, state)) {
    fail(state, "target_claimed_elsewhere", "target_claimed_elsewhere");
    release(state, "target_claimed_elsewhere");
    return;
  }
  record(state, "target_valid", target!.id);
  return target!;
};
const targetPoint = (target: Entity) => target.getAABB().center;
export const stormA1Eligible = (storm: Entity) => {
  if (isStormRehydrating(storm)) return false;
  if (
    !STORM_TENTACLE_TUNING.enabled ||
    !isStormHostDragon(storm) ||
    storm.getProperty("decayed:catalyst") ||
    storm.getComponent("minecraft:is_chested") ||
    (storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
    Number(storm.getProperty("decayed:death") ?? 0) > 0 ||
    storm.getComponent("minecraft:skin_id")?.value !== 1
  )
    return false;
  const variant = storm.getComponent("minecraft:variant")?.value ?? 0,
    phase = storm.getProperty("decayed:storm_phases"),
    cycle = storm.getProperty("decayed:storm_cycles");
  return (
    variant >= 1 &&
    variant <= 6 &&
    (phase === "phase4" || phase === "phase4_extras") &&
    (cycle === "destroyer" || cycle === "charged") &&
    STORM_POSE_PROPERTIES.every((p) => typeof storm.getProperty(p) === "number") &&
    loaded(storm, storm.location)
  );
};
const quantize = (state: State, pose: StormTentaclePose, stretch = state.stretch) => {
  const condition = (state.poseCondition ??= stormA1Condition(state.storm, Date.now(), state.owner));
  return condition.disabled
    ? { ...pose }
    : decodeStormFramePose(
        encodeStormFramePose({ pose, stretch, disabled: false, distalScale: condition.distalScale }),
      ).pose;
};
const write = (state: State, pose: StormTentaclePose | undefined) => {
  state.command = quantize(state, pose ?? STORM_POSE_REST);
};
const offensive = (state: State) => ["smacking", "slamming", "stabbing"].includes(state.mode);
const transition = (state: State, mode: Mode) => {
  record(state, "transition", `${state.mode} -> ${mode}`);
  if (mode === "recovery") {
    state.recoveryFrom = { ...state.motion };
    state.recoveryStretch = state.stretchMotion;
  }
  state.mode = mode;
  state.blendGoal = blendGoal(state);
  state.entered = system.currentTick;
  state.previous = undefined;
  state.chain = undefined;
};
const release = (state: State, reason: string) => {
  if (
    state.combat &&
    (["preparing", "extending", "impact"].includes(state.combat.stage) ||
      state.combat.explosionsCompleted < state.combat.explosionsRequested)
  ) {
    state.combat.stage = "cancelled";
    state.combat.failure = reason;
  }
  if (state.victim && ["manual", "player escaped", "four valid hitbox hits"].includes(reason)) {
    if (contactEscapes.size >= 256) contactEscapes.delete(contactEscapes.keys().next().value!);
    contactEscapes.set(state.victim, system.currentTick + STORM_A1.recoveryTicks);
  }
  if (
    state.target &&
    !state.victim &&
    [
      "solver_unreachable",
      "terrain_blocked",
      "contact_failed",
      "closing_failed",
      "attachment_failed",
      "target_out_of_range",
    ].includes(reason)
  )
    STORM_A1_METRICS.failedReaches++;
  clearTentaclePoseContact(state.storm, state.channel);
  if (state.target) {
    state.targetDrops = (state.targetDrops ?? 0) + 1;
    state.lossReason = reason;
  }
  record(state, "release", reason);
  const held = state.targetEntity ?? byId(state.victim);
  if (held?.isValid && held instanceof Player)
    try {
      held.onScreenDisplay.setActionBar("");
    } catch (error) {
      reportCaughtError("systems/stormTentacle", "clear escape prompt", error, { cooldownTicks: 100 });
    }
  const claims = mobClaims.get(state.storm.id);
  for (const id of [state.target, state.victim])
    if (id) {
      if (victims.get(id) === state.key) victims.delete(id);
      if (claims?.get(id) === state.key) claims.delete(id);
    }
  if (claims?.size === 0) mobClaims.delete(state.storm.id);
  if (state.victim) state.idleResumeAt = system.currentTick;
  state.capturePrevious = undefined;
  state.capture = undefined;
  state.captureValidated = false;
  state.reason = reason;
  state.detourSide = undefined;
  state.victim = undefined;
  state.target = undefined;
  state.targetEntity = undefined;
  state.anchor = undefined;
  state.hits = 0;
  state.breach = undefined;
  state.escapeEffort = 0;
  state.lastStruggle = -Infinity;
  state.lastJump = false;
  state.lastHit = -Infinity;
  state.lastSolve = undefined;
  state.solvePose = undefined;
  state.previous = undefined;
  state.impact = false;
  state.failedSince = undefined;
  state.nextScan = system.currentTick + 10;
  transition(state, "recovery");
  if (state.storm.isValid)
    try {
      write(state, state.command);
      syncAction(state);
    } catch (error) {
      reportCaughtError("systems/stormTentacle", "clear A1 properties", error, { cooldownTicks: 100 });
    }
};
const forget = (state: State, reason: string) => {
  removeHitbox(state);
  release(state, reason);
  if (state.storm.isValid) setTentacleActions(state.storm, { [state.channel]: "auto" });
  manageTentacle(state.storm, state.channel, false);
  states.delete(state.key);
  registerStormTentacleReservation(state.key);
};
export const setStormA1Enabled = (enabled: boolean) => {
  STORM_A1.enabled = enabled;
  if (!enabled) targetPools.clear();
  if (!enabled) for (const state of [...states.values()]) forget(state, "disabled");
  else
    for (const storm of cache.mainStormDragons)
      if (
        storm.isValid &&
        (storm.getComponent("minecraft:variant")?.value ?? 0) <= 6 &&
        STORM_POSE_PROPERTIES.every((p) => typeof storm.getProperty(p) === "number")
      ) {
        for (const property of STORM_POSE_PROPERTIES)
          if (storm.getProperty(property) !== 0)
            (countRuntimeOperation("propertyWrites"), storm.setProperty(property, 0));
        setTentacleFrameBanks(storm, [0, 0, 0, 0, 0]);
      }
  flushFrames();
};
export const releaseStormA1 = (id: string, owner = 1) => {
  const state = states.get(`${id}/${owner}`);
  if (!state) return false;
  release(state, "manual");
  return true;
};
const idlePlayerDiagnostic = (s: State) => {
  const chain = s.chain ?? s.passiveChain ?? fk(s),
    players =
      targetPools
        .get(s.storm.id)
        ?.players.filter(
          (p) =>
            validTarget(p, s.storm) && tentacleDistance(targetPoint(p), chain.root) <= detectionRadius(s),
        ) ?? [];
  if (!players.length || s.mode !== "idle") return null;
  const player = players[0],
    reservation = victims.get(player.id),
    reason = stormA1CombatDisabled(s.storm, s.owner)
      ? "severed or combat disabled"
      : reservation && reservation !== s.key
        ? "reserved by " + reservation
        : system.currentTick < s.nextScan
          ? "scan cooldown"
          : playerOwner(player, s) !== s
            ? "closer reachable owner"
            : "awaiting control scan";
  return { message: "valid player detected but A-tentacle idle", player: player.id, reason };
};
export const readStormA1 = (id: string, owner = 1) => {
  const s = states.get(`${id}/${owner}`);
  return s
    ? {
        attackPlanResult: s.attackPlanResult ?? null,
        idlePlayer: idlePlayerDiagnostic(s),
        lastSuccessfulControlTick: s.lastControlTick ?? null,
        controlDriver: "native interval",
        controlCadenceTicks: 1,
        schedulerDeferrals: 0,
        ownerRegistered: true,
        controlGapTicks: system.currentTick - (s.lastControlTick ?? s.controlTick),
        playerHandoffs: s.handoffs ?? 0,
        successfulSlams: s.successfulSlams ?? 0,
        successfulStabs: s.successfulStabs ?? 0,
        profile: {
          active: system.currentTick < (s.profileUntil ?? 0),
          remaining: Math.max(0, (s.profileUntil ?? 0) - system.currentTick),
          thresholdMs: s.profileThreshold ?? 50,
          peakMs: s.profilePeak ?? 0,
        },
        detectionResult: s.detectionResult ?? "awaiting scan",
        acquisitionReason: s.acquisitionReason ?? null,
        lossReason: s.lossReason ?? null,
        failedReachCount: s.failedReaches ?? 0,
        reacquisitionCount: s.reacquisitions ?? 0,
        targetDropCount: s.targetDrops ?? 0,
        successfulGrabs: s.successfulGrabs ?? 0,
        validTargetNearbyButIdle:
          s.mode === "idle" &&
          (targetPools
            .get(s.storm.id)
            ?.players.some(
              (p) =>
                validTarget(p, s.storm) &&
                !claimed(p, s) &&
                tentacleDistance(targetPoint(p), (s.chain ?? s.passiveChain ?? fk(s)).root) <=
                  detectionRadius(s),
            ) ??
            false),
        attackSelectionReason: s.selectionReason ?? "none",
        terrainEligible:
          !!s.attackSurface && s.attackSurface.distance <= STORM_TENTACLE_COMBAT.terrainDistance,
        terrainDistance: s.attackSurface?.distance ?? null,
        animationState: s.mode,
        idleAnimationWeight: s.mode === "holding" ? 0 : 1 - (s.idleSuppression ?? 0),
        grabEligible: !s.victim && !stormA1CombatDisabled(s.storm, s.owner),
        poseDiscontinuity: s.poseDiscontinuity ?? 0,
        executionMs: (s.executionMs ?? 0) + (s.anchorExecutionMs ?? 0),
        penetrationDepth: s.combat?.penetration ?? 0,
        attackCancellation: s.combat?.failure ?? null,
        attack: s.combat ?? null,
        attackCooldown: Math.max(0, (s.nextAttack ?? 0) - system.currentTick),
        actualProceduralReach: effectiveReach(s),
        targetExclusionReason:
          stormInternalTargetReason(targetFor(s), s.storm) ?? s.lastTargetExclusion ?? s.failure ?? null,
        staleTargetReleased: s.staleTargetReleased ?? false,
        terrainActivationReason: s.terrainReason ?? "none",
        terrainContact: s.terrainContact ?? null,
        bodyClearance: stormBodyClearance(s.chain ?? s.passiveChain ?? fk(s)),
        requestedBodyClearance: s.bodyClearance ?? null,
        owner: s.owner,
        mode: s.mode,
        age: system.currentTick - s.entered,
        target: s.target,
        victim: s.victim,
        command: { ...s.command },
        motion: { ...s.motion },
        anchor: s.anchor,
        reason: s.reason,
        hits: s.hits,
        escapeEffort: s.escapeEffort,
        localHealth: s.localHealth,
        hitboxHealth: s.localHealth,
        extensionFactor: s.stretchMotion,
        playbackEffects: {
          stretch: s.stretchMotion,
          distalScale: s.distalMotion,
          time: ((((system.currentTick - 1) % 7200) + 7200) % 7200) / 20,
          sleep: s.blendProgress > 0 && s.sleepAmount > 0,
          influence: stormBlendWeight(s.blendProgress),
          sleepAmount: s.sleepAmount,
          idleSuppression: s.idleSuppression ?? 0,
          idleTime:
            s.mode === "holding" ? s.holdIdleTime : ((((system.currentTick - 1) % 7200) + 7200) % 7200) / 20,
          idleFrom: s.holdIdleTime,
          idleBlend:
            s.mode === "holding"
              ? 0
              : s.idleResumeAt === undefined
                ? 1
                : clamp((system.currentTick - s.idleResumeAt) / STORM_A1_BLEND_TICKS, 0, 1),
        },
        feedbackAge: Math.max(0, system.currentTick - s.feedbackAt - 1),
        severed: stormA1Condition(s.storm, Date.now(), s.owner).severed,
        regrowthRemaining: stormA1Condition(s.storm, Date.now(), s.owner).remaining,
        regrowing: stormA1Condition(s.storm, Date.now(), s.owner).regrowing,
        lastSolverResult: s.lastSolverResult ?? null,
        blendProgress: s.blendProgress,
        blendDirection:
          s.blendGoal > s.blendProgress ? "in" : s.blendGoal < s.blendProgress ? "out" : "stable",
        blendRemaining: Math.ceil(Math.abs(s.blendGoal - s.blendProgress) * STORM_VISUAL_BLEND_TICKS),
        proceduralInfluence: stormBlendWeight(s.blendProgress),
        idleInfluence: 1 - stormBlendWeight(s.blendProgress),
        proceduralActive: s.blendProgress > 0 || s.mode === "attack" || s.mode === "holding",
        ikActive: s.lastIKTick === system.currentTick,
        proceduralUpdates: s.stats.updates,
        skippedUpdates: s.stats.skipped,
        unnecessaryUpdates: 0,
        idleDetectionChecks: s.stats.idle,
        reusedPlans: s.stats.plans,
        captureResult: s.capture ?? null,
        lastAttachmentFailure: s.failure === "attachment_failed" ? s.reason : null,
        rays: s.terrain.raycasts,
        blocked: s.terrain.blocked,
        tip: (s.chain ?? s.passiveChain)?.tip,
        root: (s.chain ?? s.passiveChain)?.root,
        grip: (s.chain ?? s.passiveChain)?.grip,
        phaseMix: s.phaseMix,
        probes: s.terrain.probes,
        breach: s.breach,
        failure: s.failure,
        hitbox: s.hitbox?.id,
        hitboxCenter: s.hitbox?.isValid ? s.hitbox.getAABB().center : undefined,
        visual: s.visual,
        history: s.history,
        timeline: s.timeline,
      }
    : undefined;
};
const effectiveReach = (state: State) => {
  const cached = state.reachCache;
  if (cached?.variant === state.variant && cached.phase === state.phase && cached.scale === state.scale)
    return cached.value;
  const chain = stormA1Articulation(
      state.storm.location,
      state.storm.getRotation(),
      STORM_POSE_REST,
      state.variant,
      state.phase,
      state.scale,
      undefined,
      state.phaseMix,
      undefined,
      { stretch: 1.2, distalScale: 1, time: 0, sleep: false },
      state.owner,
    ),
    value = Math.min(
      STORM_A1.reach * 1.2 * state.scale,
      chain.points.slice(1).reduce((sum, p, i) => sum + tentacleDistance(p, chain.points[i]), 0),
    );
  state.reachCache = { variant: state.variant, phase: state.phase, scale: state.scale, value };
  return value;
};
export const stormA1Diagnostic = (storm: Entity, owner = 1) => {
  const s = states.get(`${storm.id}/${owner}`),
    target = s ? targetFor(s) : undefined,
    chain =
      s?.chain ??
      (s
        ? fk(s)
        : stormA1Articulation(
            storm.location,
            storm.getRotation(),
            STORM_POSE_REST,
            storm.getComponent("minecraft:variant")?.value ?? 1,
            String(storm.getProperty("decayed:storm_phases")),
            scaleOf(storm),
            undefined,
            undefined,
            undefined,
            undefined,
            owner,
          ));
  return {
    terrainEffects: stormTerrainExplosionDiagnostic(s?.combat),
    owner,
    a1Enabled: STORM_A1.enabled,
    stormEligible:
      stormA1Eligible(storm) &&
      stormTentacleVisible(owner, storm.getComponent("minecraft:variant")?.value ?? 0),
    variant: storm.getComponent("minecraft:variant")?.value,
    phase: storm.getProperty("decayed:storm_phases"),
    targetId: target?.id ?? null,
    targetDistance: target ? tentacleDistance(chain.root, targetPoint(target)) : null,
    effectiveReach: s
      ? effectiveReach(s)
      : Math.min(
          STORM_A1.reach * scaleOf(storm),
          chain.points.slice(1).reduce((sum, p, i) => sum + tentacleDistance(p, chain.points[i]), 0),
        ),
    targetGameMode: target instanceof Player ? target.getGameMode() : null,
    gameplayState: s?.mode ?? "unmanaged",
    visualState: s?.visual ?? 0,
    distalContactDistance: target ? surfaceContact(chain.points, target).distance : null,
    gripDistance: target ? tentacleDistance(chain.grip, targetPoint(target)) : null,
    poseBlendProgress: s ? s.blendProgress : 0,
    currentMode: s?.mode ?? "unmanaged",
    closestContactDistance: target ? surfaceContact(chain.points, target).distance : null,
    grabRadius: (STORM_A1.grabRadius + STORM_A1.contactMargin) * scaleOf(storm),
    fkRoot: chain.root,
    fkTip: chain.tip,
    fkGrip: chain.grip,
    visualBlendProgress: s ? s.blendProgress : 0,
    tentacle: `A${owner}`,
    targetType: target?.typeId ?? null,
    targetValid: !!target && validTarget(target, storm),
    targetReservation: target
      ? (victims.get(target.id) ?? mobClaims.get(storm.id)?.get(target.id) ?? null)
      : null,
    detectionRange: s ? detectionRadius(s) : STORM_A1.detectionRadius * scaleOf(storm),
    insideDetectionRange:
      !!target &&
      tentacleDistance(chain.root, targetPoint(target)) <=
        (s ? detectionRadius(s) : STORM_A1.detectionRadius * scaleOf(storm)),
    captureRadius: STORM_A1.attachmentRadius * scaleOf(storm),
    grabbingGeometryDistance: s?.capture?.distance ?? null,
    grabContactValid: s?.captureValidated ?? false,
    terrainInteraction: s?.mode === "attack" || s?.terrain.blocked === true,
    lastFailureReason:
      s?.reason ??
      (!STORM_A1.enabled
        ? "disabled"
        : !stormA1Eligible(storm)
          ? "ineligible phase, form, birth, death or chunk"
          : "awaiting enrollment"),
    ...readStormA1(storm.id, owner),
  };
};

export const stormTentacleOverview = (storm?: Entity) => {
  const owners = [...states.values()].filter((s) => !storm || s.storm.id === storm.id),
    recent = owners
      .flatMap((s) =>
        (s.timeline ?? []).map((event) => ({ tentacle: `A${s.owner}`, storm: s.storm.id, ...event })),
      )
      .sort((a, b) => a.tick - b.tick)
      .slice(-16);
  return {
    activeProcedural: owners.filter((s) => s.blendProgress > 0 || s.mode === "holding" || s.mode === "attack")
      .length,
    idle: owners.filter((s) => s.mode === "idle" || (s.mode === "tracking" && s.blendProgress === 0)).length,
    activeTargets: new Set(owners.map((s) => s.target).filter(Boolean)).size,
    successfulGrabs: STORM_A1_METRICS.captures,
    unsuccessfulReachAttempts: STORM_A1_METRICS.failedReaches,
    failedSolverPlans: STORM_A1_METRICS.failedSolves,
    solverExecutionsThisTick: tickStats.tick === system.currentTick ? tickStats.solves : 0,
    approximateScriptMsThisTick: tickStats.tick === system.currentTick ? tickStats.ms : 0,
    recentTransitions: recent,
    owners: owners.map((s) => stormA1Diagnostic(s.storm, s.owner)),
  };
};

const fk = (
  state: State,
  pose = state.motion,
  age?: number,
  stretch = state.stretchMotion,
  sleepOverride?: boolean,
  planned = false,
) => {
  const sleep = sleepOverride ?? (state.blendProgress > 0 && state.sleepAmount > 0),
    playbackTick =
      age === undefined
        ? system.currentTick - 1
        : state.mode === "attack"
          ? state.entered + age
          : system.currentTick + age,
    time = (((playbackTick % 7200) + 7200) % 7200) / 20;
  const effects = {
    stretch,
    distalScale: state.distalMotion,
    time,
    sleep,
    influence: planned
      ? 1
      : stormBlendWeight(
          age !== undefined && state.mode !== "attack"
            ? advanceStormBlend(state.blendProgress, 1, age)
            : state.blendProgress,
        ),
    sleepAmount: planned ? 0 : state.sleepAmount,
    idleSuppression: planned ? 1 : (state.idleSuppression ?? 0),
    idleTime: state.mode === "holding" ? (state.holdIdleTime ?? time) : time,
    idleFrom: state.holdIdleTime,
    idleBlend:
      state.mode === "holding"
        ? 0
        : state.idleResumeAt === undefined
          ? 1
          : clamp((system.currentTick - state.idleResumeAt) / STORM_A1_BLEND_TICKS, 0, 1),
  };
  if (!effects.sleep) effects.time = 0;
  const frame =
    state.fkCache?.tick === system.currentTick
      ? state.fkCache
      : (state.fkCache = {
          tick: system.currentTick,
          origin: state.storm.location,
          rotation: state.storm.getRotation(),
          chains: new Map<string, ReturnType<typeof stormA1Articulation>>(),
        });
  const tiltFrame = frame as typeof frame & { tilt?: AttachmentFrame; tiltRead?: boolean };
  if (!tiltFrame.tiltRead) {
    tiltFrame.tilt = stormTiltFrame(state.storm, frame.origin, frame.rotation);
    tiltFrame.tiltRead = true;
  }
  const key = `${pose.yaw}/${pose.pitch}/${pose.curl}/${pose.extension}/${state.variant}/${state.phase}/${state.scale}/${age}/${state.phaseMix}/${state.visual}/${state.feedbackAt}/${stretch}/${state.distalMotion}/${effects.time}/${sleep}/${effects.idleTime}/${effects.idleFrom}/${effects.idleBlend}/${effects.idleSuppression}/${effects.influence}/${effects.sleepAmount}`;
  const cached = frame.chains.get(key);
  if (cached) return cached;
  STORM_A1_METRICS.fk++;
  const chain = stormA1Articulation(
    frame.origin,
    frame.rotation,
    pose,
    state.variant,
    state.phase,
    state.scale,
    age,
    state.phaseMix,
    state.visual >= 4 && state.visual <= 6
      ? {
          kind: state.visual === 4 ? "hurt_low" : state.visual === 6 ? "panic" : "hurt",
          age: Math.max(0, system.currentTick - state.feedbackAt - 1),
        }
      : undefined,
    effects,
    state.owner,
    tiltFrame.tilt,
  );
  frame.chains.set(key, chain);
  return chain;
};

const flushFrames = () => {
  for (const storm of cache.mainStormDragons) {
    if (!storm.isValid) continue;
    if (
      isDevourTentacleForm(storm) ||
      (storm.getComponent("minecraft:skin_id")?.value === 1 &&
        (storm.getComponent("minecraft:variant")?.value ?? 0) >= 7)
    )
      continue;
    if (!storm.isValid || !STORM_POSE_PROPERTIES.every((p) => typeof storm.getProperty(p) === "number"))
      continue;
    const active =
      Array.from({ length: 5 }, (_, i) => states.get(`${storm.id}/${i + 1}`)).some(
        (s) => s?.entered === system.currentTick,
      ) ||
      Array.from({ length: 5 }, (_, index) => index + 1).some(
        (owner) =>
          (() => {
            const s = states.get(`${storm.id}/${owner}`);
            return (
              !!s && (s.blendProgress > 0 || s.blendGoal > 0 || s.mode === "holding" || s.mode === "attack")
            );
          })() || stormA1CombatDisabled(storm, owner),
      );
    if (!active && STORM_A1.enabled) continue;
    const frame = active
      ? encodeStormFrame(
          Array.from({ length: 5 }, (_, index) => {
            const state = states.get(`${storm.id}/${index + 1}`),
              condition = stormA1Condition(storm, Date.now(), index + 1);
            return {
              pose: state?.command ?? STORM_POSE_REST,
              stretch: state?.stretch ?? 1,
              distalScale: condition.distalScale,
              disabled: condition.disabled,
            };
          }),
          system.currentTick - 1,
        )
      : Array(8).fill(0);
    for (let i = 0; i < 3; i++)
      if (storm.getProperty(STORM_POSE_PROPERTIES[i]) !== frame[i]) {
        (countRuntimeOperation("propertyWrites"), storm.setProperty(STORM_POSE_PROPERTIES[i], frame[i]));
        STORM_A1_METRICS.writes++;
      }
    setTentacleFrameBanks(storm, frame.slice(3));
  }
};
const advanceMotion = (state: State) => {
  const elapsed = Math.max(0, system.currentTick - state.motionTick),
    delay = Math.min(1, elapsed);
  state.blendGoal = blendGoal(state);
  state.blendProgress = advanceStormBlend(state.blendProgress, state.blendGoal, elapsed);
  state.sleepAmount = clamp(
    state.sleepAmount +
      ((state.mode === "holding" || offensive(state) ? -1 : 1) * elapsed) /
        (offensive(state) ? STORM_TENTACLE_COMBAT.idleFadeTicks : STORM_A1_BLEND_TICKS),
    0,
    1,
  );
  if (state.mode !== "holding")
    state.idleSuppression = clamp(
      (state.idleSuppression ?? 0) +
        ((offensive(state) ? 1 : -1) * elapsed) /
          (offensive(state) ? STORM_TENTACLE_COMBAT.idleFadeTicks : STORM_A1_BLEND_TICKS),
      0,
      1,
    );
  const distal = Math.round(stormA1Condition(state.storm, Date.now(), state.owner).distalScale * 15) / 15;
  state.distalMotion += (distal - state.distalMotion) * (1 - Math.pow(0.5, elapsed * 0.9));
  if (state.distalMotion < 0.00001) state.distalMotion = 0;
  else if (state.distalMotion > 0.99999) state.distalMotion = 1;
  state.stretchMotion += (state.stretch - state.stretchMotion) * (1 - Math.pow(0.5, elapsed * 0.9));
  state.phaseMix = advanceStormBlend(state.phaseMix, state.phase === "phase4_extras" ? 1 : 0, elapsed);
  state.motion = smoothTentaclePose(state.motion, state.sampled, delay / 20);
  state.motion = smoothTentaclePose(state.motion, state.command, (elapsed - delay) / 20);
  state.sampled = { ...state.command };
  state.motionTick = system.currentTick;
};
const begin = (state: State) => {
  beginTentacleTerrain(state.terrain, system.currentTick, false, 0);
  state.terrain.limit = 24;
};
const blocked = (state: State, from: Vector3, to: Vector3, kind: string) => {
  const before = state.terrain.raycasts,
    result = probeTentacle(state.storm, state.terrain, from, to, kind);
  STORM_A1_METRICS.rays += state.terrain.raycasts - before;
  return result;
};
const bodyPenalty = (state: State, chain: ReturnType<typeof stormA1Articulation>) =>
  stormBodyPenalty(chain, fk(state, STORM_POSE_REST));
const motionBlocked = (state: State, from: Vector3, to: Vector3, kind: string, distal: boolean) => {
  if (!blocked(state, from, to, kind)) return false;
  const attack = state.combat,
    probe = state.terrain.probes[state.terrain.probes.length - 1];
  if (
    probe?.kind !== kind ||
    !distal ||
    !offensive(state) ||
    attack?.kind !== "stab" ||
    !attack.block ||
    attack.stage !== "extending" ||
    !probe?.hit ||
    !probe.block ||
    probe.unknown
  )
    return true;
  const depth =
    (attack.point.x - probe.hit.x) * attack.normal.x +
    (attack.point.y - probe.hit.y) * attack.normal.y +
    (attack.point.z - probe.hit.z) * attack.normal.z;
  return (
    depth < -0.1 ||
    depth > STORM_TENTACLE_COMBAT.penetrationDepth ||
    tentacleDistance(probe.hit, attack.point) > STORM_TENTACLE_COMBAT.penetrationDepth + 0.5 ||
    !safeStormAttackBlock(
      (countRuntimeOperation("blockQueries"), state.storm.dimension.getBlock(probe.block)),
    )
  );
};
const clearPose= (state: State, pose: StormTentaclePose) => {
  const chain = fk(state, pose),
    old = state.chain ?? fk(state);
  state.bodyBlocked = false;
  state.bodyClearance = stormBodyClearance(chain);
  if (bodyPenalty(state, chain) > bodyPenalty(state, old) + 0.01) {
    state.bodyBlocked = true;
    state.reason = "storm body keep-out";
    return false;
  }
  if (!TENTACLE_TERRAIN_AVOIDANCE_ENABLED) return true;
  for (const index of [chain.points.length - 1, 8])
    if (
      motionBlocked(
        state,
        old.points[index],
        chain.points[index],
        "a1/motion",
        index === chain.points.length - 1,
      )
    )
      return false;
  const samples = [0, 3, 6, 8, 10, 12, chain.points.length - 1];
  for (let i = 1; i < samples.length; i++)
    if (
      motionBlocked(
        state,
        chain.points[samples[i - 1]],
        chain.points[samples[i]],
        "a1/chain",
        i === samples.length - 1,
      )
    )
      return false;
  return true;
};
const applyIntent= (state: State, intent: StormTentaclePose) => {
  const step = (goal: StormTentaclePose) =>
    Object.fromEntries(
      Object.entries(state.command).map(([key, value]) => [
        key,
        value +
          clamp(
            goal[key as keyof StormTentaclePose] - value,
            key === "yaw" || key === "pitch" ? -6 : key === "extension" ? -0.13 : -0.08,
            key === "yaw" || key === "pitch" ? 6 : key === "extension" ? 0.13 : 0.08,
          ),
      ]),
    ) as StormTentaclePose;
  const candidate = quantize(state, step(intent));
  state.poseDiscontinuity = Math.hypot(
    candidate.yaw - state.command.yaw,
    candidate.pitch - state.command.pitch,
  );
  if (clearPose(state, candidate)) {
    state.terrain.blocked = false;
    if (system.currentTick - (state.lastBlocked ?? -Infinity) > 20) {
      state.blockedSince = 0;
      state.detourSide = undefined;
    }
    write(state, candidate);
    return true;
  }
  state.terrain.blocked = !state.bodyBlocked;
  state.lastBlocked = system.currentTick;
  state.blockedSince ||= system.currentTick;
  const side = STORM_TENTACLE_COMBAT.enabled
    ? (state.detourSide ??= intent.yaw >= state.command.yaw ? 1 : 2)
    : Math.floor(system.currentTick / 12) % 3;
  const yawOffset = side === 1 ? 24 : side === 2 ? -24 : 0;
  const alternative = step({
    ...state.command,
    yaw: clamp(state.command.yaw + yawOffset, -90, 90),
    pitch: clamp(state.command.pitch - 24, -90, 90),
    extension: Math.max(0, state.command.extension - 0.15),
  });
  if (
    state.terrain.limit - state.terrain.probes.length >= 8 &&
    clearPose(state, quantize(state, alternative))
  ) {
    write(state, alternative);
    return true;
  }
  if (state.terrain.probes.some((p) => p.unknown)) state.reason = "unknown terrain; retaining pose";
  else if (!state.reason.startsWith("protected") && !state.reason.startsWith("obstruction outside"))
    state.reason = "blocked reach; retaining pose";
  state.blockedSince ||= system.currentTick;
  return false;
};
const surfaceContact = (points: Vector3[], target: Entity, start = 8) => {
  return stormA1SurfaceContact(points, target.getAABB(), start);
};
const offenseContact = (state: State, points: Vector3[], target: Entity, start: number) => {
  let best = surfaceContact(points, target, start);
  const bounds = target.getAABB();
  for (let i = Math.max(1, start); i < points.length; i++) {
    const previous = state.previous
        ? { points: [state.previous[i - 1], state.previous[i]], bounds }
        : undefined,
      contact = stormCaptureContact(
        [points[i - 1], points[i]],
        bounds,
        1,
        previous,
        STORM_TENTACLE_COMBAT.contactRadius * state.scale,
      );
    if (contact.distance < best.distance)
      best = { ...best, point: contact.point, distance: contact.distance };
  }
  return best;
};
const attack = (state: State, breach: Breach) => {
  if (stormA1CombatDisabled(state.storm, state.owner)) return;
  state.breach = breach;
  state.stretch = breach.stretch;
  state.solveTick = system.currentTick;
  write(state, breach.pose);
  setTentacleActions(state.storm, { [state.channel]: "attack" }, stormTentacleAttackTicks(state.owner));
  state.impact = false;
  state.reason = "breaching blocking surface";
  transition(state, "attack");
};
const tryBreach = (state: State) => {
  if (
    STORM_A1.grabOnly ||
    system.currentTick < state.nextBreach ||
    !state.blockedSince ||
    system.currentTick - state.blockedSince < 20 ||
    state.terrain.probes.some((p) => p.unknown)
  )
    return;
  state.nextBreach = system.currentTick + 40;
  const hit = state.terrain.probes.find((p) => p.hit && p.block);
  if (!hit?.hit || !hit.block) return;
  const normal = stormSurfaceNormal(hit.face);
  if (STORM_TENTACLE_COMBAT.enabled) {
    if (normal) startOffense(state, "stab", hit.hit, normal, hit.block);
    return;
  }
  if (
    !loaded(state.storm, hit.block) ||
    !canStormDestroy((countRuntimeOperation("blockQueries"), state.storm.dimension.getBlock(hit.block)))
  ) {
    state.reason = "protected or unavailable obstruction";
    return;
  }
  if (
    closestTentacleDistalContact(
      (state.chain ?? fk(state)).points,
      hit.hit,
      STORM_TENTACLE_COMBAT.smackSegmentStart,
    ).distance > STORM_TENTACLE_COMBAT.terrainDistance
  )
    return;
  let best: Breach | undefined,
    error = Infinity;
  const sample = state.breachStep++ % 2;
  for (const fraction of [0.52 + sample * 0.1, 0.72 + sample * 0.1, 0.92 + sample * 0.06]) {
    const age = Math.round((stormTentacleAttackTicks(state.owner) - 2) * fraction);
    for (const stretch of [1, 1.2])
      for (const seed of [
        { ...STORM_POSE_REST, yaw: state.command.yaw, pitch: state.command.pitch },
        { yaw: 45, pitch: 90, curl: 0, extension: 1 },
        { yaw: -45, pitch: -90, curl: 0, extension: 1 },
      ]) {
        const solution = solveStormA1(
          hit.hit,
          seed,
          (p) => fk(state, quantize(state, p, stretch), age, stretch),
          0,
          false,
          0.68,
          true,
          undefined,
          undefined,
          true,
          (c) => bodyPenalty(state, c),
          8,
          false,
          0,
        );
        noteSolve(state);
        const pose = quantize(state, solution.pose, stretch),
          distance = closestTentacleDistalContact(fk(state, pose, age, stretch).points, hit.hit, 8).distance;
        if (distance < error) {
          error = distance;
          best = {
            stretch,
            surface: { ...hit.hit },
            block: { ...hit.block },
            age,
            pose,
            origin: { ...state.storm.location },
            rotation: { ...state.fkCache!.rotation },
          };
        }
      }
  }
  if (
    best &&
    error <= STORM_A1.hitDistance * state.scale &&
    [0, 0.25, 0.5, 0.75, 1].every(
      (t) =>
        bodyPenalty(
          state,
          fk(state, best!.pose, Math.floor(t * stormTentacleAttackTicks(state.owner)), best!.stretch),
        ) <= 0.01,
    )
  )
    attack(state, best);
  else state.reason = `obstruction outside authored attack envelope (${error.toFixed(2)} blocks)`;
};
const sampleBreach = (state: State) => {
  const chain = state.chain!,
    breach = state.breach,
    age = system.currentTick - state.entered;
  if (!breach || age < 5 || state.impact) {
    state.previous = chain.points;
    return;
  }
  const sweeps: (readonly [Vector3, Vector3])[] = [];
  if (state.previous)
    for (const index of [8, 10, 12, chain.points.length - 1])
      if (tentacleDistance(state.previous[index], chain.points[index]) <= 8)
        sweeps.push([state.previous[index], chain.points[index]]);
  for (const index of [11, 13])
    if (sweeps.length < 6 && tentacleDistance(chain.points[index - 1], chain.points[index]) <= 8)
      sweeps.push([chain.points[index - 1], chain.points[index]]);
  const hit = closestTentacleDistalContact(chain.points, breach.surface, 8),
    impact = hit.distance <= STORM_A1.hitDistance * state.scale ? breach.surface : undefined;
  queueTentaclePoseContact(
    state.storm,
    state.channel,
    sweeps,
    () => {
      state.impact = true;
      state.reason = "native breach impact";
    },
    impact,
    breach.block,
  );
  state.previous = chain.points;
};
const idleTerrain = (state: State) => {
  if (!TENTACLE_TERRAIN_AVOIDANCE_ENABLED) {
    state.terrainContact = undefined;
    state.terrainReason = "terrain avoidance disabled";
    return;
  }
  if (system.currentTick < state.nextIdleTerrain) return;
  state.nextIdleTerrain = system.currentTick + 20;
  const chain = state.passiveChain ?? fk(state, STORM_POSE_REST),
    previous = state.passivePrevious;
  state.passivePrevious = chain.points;
  if (!previous || tentacleDistance(previous[previous.length - 1], chain.tip) < 0.1 * state.scale) {
    state.terrainContact = undefined;
    state.terrainReason = "no swept tip contact";
    return;
  }
  begin(state);
  state.terrain.limit = 2;
  if (
    blocked(state, previous[previous.length - 1], chain.tip, "a/idle-terrain") &&
    !state.terrain.probes.some((p) => p.unknown) &&
    state.terrain.probes.some((p) => p.block)
  ) {
    const hit = state.terrain.probes.find((p) => p.block)!.block!,
      prior = state.terrainContact,
      now = system.currentTick;
    if (!prior || now - prior.last > 25) {
      state.terrainContact = { point: { ...hit }, since: now, last: now };
      state.terrainReason = "confirming swept tip contact";
      return;
    }
    prior.last = now;
    state.terrainReason = "sustained swept tip contact";
    state.blockedSince = prior.since;
    tryBreach(state);
  } else {
    state.terrainContact = undefined;
    state.terrainReason = state.terrain.probes.some((p) => p.unknown)
      ? "unknown terrain"
      : "no swept tip contact";
  }
};
const targetPool = (state: State, chain: ReturnType<typeof stormA1Articulation>) => {
  let pool = targetPools.get(state.storm.id);
  if (!pool || system.currentTick - pool.tick >= 10) {
    const maxDistance =
      detectionRadius(state) + tentacleDistance(chain.root, state.storm.location) + 40 * state.scale;
    pool = {
      tick: system.currentTick,
      players: (countRuntimeOperation("entityQueries"), world.getAllPlayers())
        .filter(
          (player) =>
            player.isValid &&
            player.dimension.id === state.storm.dimension.id &&
            tentacleDistance(player.location, state.storm.location) <= maxDistance,
        )
        .slice(0, STORM_A1.targetLimit),
      entities:
        (countRuntimeOperation("entityQueries"),
        state.storm.dimension.getEntities({
          location: state.storm.location,
          maxDistance,
          closest: STORM_A1.targetLimit,
          excludeFamilies: [...STORM_INTERNAL_FAMILIES],
          excludeTypes: [...STORM_INTERNAL_TYPES],
        })),
    };
    targetPools.set(state.storm.id, pool);
  }
  return pool;
};
const playerOwner = (player: Entity, current: State) => {
  const point = targetPoint(player),
    choices = [...states.values()].filter(
      (s) =>
        s.storm.id === current.storm.id &&
        !s.victim &&
        s.localHealth > 0 &&
        !stormA1CombatDisabled(s.storm, s.owner) &&
        (!s.target || s.target === player.id || !(targetFor(s) instanceof Player)) &&
        !["hurt", "panic", "attack"].includes(s.mode),
    );
  const score = (s: State) => {
    const chain = s.chain ?? s.passiveChain ?? fk(s),
      root = tentacleDistance(chain.root, point),
      within = root <= effectiveReach(s) * 1.2;
    return { state: s, within, root, grip: tentacleDistance(chain.grip, point) };
  };
  const ranked = choices
      .map(score)
      .filter((s) => s.root <= detectionRadius(s.state))
      .sort(
        (a, b) => Number(b.within) - Number(a.within) || a.grip - b.grip || a.state.owner - b.state.owner,
      ),
    best = ranked[0];
  if (!best) return current;
  if (current.target !== player.id) return best.state;
  const own = score(current);
  return (own.within &&
    (current.failedSince === undefined || system.currentTick - current.failedSince < 60)) ||
    (best.within === own.within && best.grip + 4 * current.scale >= own.grip)
    ? current
    : best.state;
};
const pursuePlayer = (state: State) => {
  if (state.victim || system.currentTick < state.nextScan) return;
  const target = targetFor(state);
  if (target instanceof Player) {
    state.nextScan = system.currentTick + 2;
    const owner = playerOwner(target, state);
    if (owner !== state) {
      state.handoffs = (state.handoffs ?? 0) + 1;
      release(state, "player handed to reachable A" + owner.owner);
      owner.nextScan = 0;
    }
    return;
  }
  const chain = state.chain ?? state.passiveChain ?? fk(state),
    players = targetPool(state, chain).players.filter(
      (p) =>
        validTarget(p, state.storm) &&
        !claimed(p, state) &&
        !retrying(p, state) &&
        tentacleDistance(targetPoint(p), chain.root) <= detectionRadius(state) &&
        playerOwner(p, state) === state,
    );
  if (players.length && (!offensive(state) || !state.combat?.committed)) {
    if (state.target || offensive(state)) release(state, "player priority");
    state.nextScan = 0;
    acquire(state);
  }
};
const acquire = (state: State) => {
  if (state.target || state.victim) return;
  if (stormA1CombatDisabled(state.storm, state.owner)) return;
  state.nextScan = system.currentTick + 2;
  const chain = state.chain ?? state.passiveChain ?? fk(state),
    range = detectionRadius(state);
  const pool = targetPool(state, chain);
  const available = (t: Entity) =>
      validTarget(t, state.storm) &&
      !claimed(t, state) &&
      !retrying(t, state) &&
      tentacleDistance(targetPoint(t), chain.root) <= range,
    players = pool.players.filter((t) => available(t) && playerOwner(t, state) === state),
    targets = players.length ? players : pool.entities.filter(available);
  targets.sort(
    (a, b) => tentacleDistance(targetPoint(a), chain.grip) - tentacleDistance(targetPoint(b), chain.grip),
  );
  const target = targets[0];
  state.detectionResult = target ? "eligible target detected" : "no unclaimed eligible target";
  if (!target) return;
  if (state.lastAcquired === target.id) state.reacquisitions = (state.reacquisitions ?? 0) + 1;
  state.lastAcquired = target.id;
  state.acquisitionReason = target instanceof Player ? "player priority" : "nearest eligible mob";
  state.nextReachRetry = 0;
  state.staleTargetReleased = false;
  state.lastTargetExclusion = undefined;
  state.target = target.id;
  state.targetEntity = target;
  reserve(target, state);
  record(
    state,
    "acquired",
    `${target.typeId}/${target instanceof Player ? target.getGameMode() : "mob"}/${target.id}`,
  );
  state.failure = undefined;
  state.failedSince = undefined;
  state.bestGripDistance = Infinity;
  state.progressAt = system.currentTick;
  state.activeAt = system.currentTick;
  state.motionTick = system.currentTick;
  state.hits = 0;
  state.lastContact = 0;
  state.lastSolve = undefined;
  state.reason = "target acquired";
  state.blockedSince = 0;
  write(state, state.command);
  setTentacleActions(state.storm, { [state.channel]: "grab" });
  transition(state, "reaching");
};
const anchor = (state: State) => {
  const victim = checkTarget(state);
  if (!victim) return;
  if (victim instanceof Player) {
    const now = system.currentTick,
      move = victim.inputInfo.getMovementVector(),
      jump = victim.inputInfo.getButtonState(InputButton.Jump) === ButtonState.Pressed;
    if (now - state.lastStruggle > 30) state.escapeEffort = 0;
    if (
      now - state.lastStruggle >= 2 &&
      ((jump && !state.lastJump) || (Math.hypot(move.x, move.y) > 0.2 && now - state.lastStruggle >= 4))
    ) {
      state.escapeEffort += jump && !state.lastJump ? 2 : 1;
      state.lastStruggle = now;
    }
    state.lastJump = jump;
    if (state.escapeEffort >= TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED) {
      release(state, "player escaped");
      return;
    }
    if (now % 10 === 0)
      victim.onScreenDisplay.setActionBar(
        `Move or jump to escape (${state.escapeEffort}/${TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED})`,
      );
  }
  const chain = state.chain ?? fk(state),
    point = targetPoint(victim),
    destination = { x: chain.grip.x, y: chain.grip.y - (point.y - victim.location.y), z: chain.grip.z },
    previous = state.anchor ?? chain.grip;
  state.anchor = { ...chain.grip };
  if (
    tentacleDistance(point, chain.grip) > STORM_A1.breakDistance * state.scale ||
    !loaded(state.storm, destination)
  ) {
    fail(
      state,
      !loaded(state.storm, destination) ? "target_unloaded" : "attachment_failed",
      "anchor distance or chunk",
    );
    release(state, state.failure!);
    return;
  }
  begin(state);
  if (blocked(state, point, chain.grip, "a1/anchor")) {
    fail(state, "terrain_blocked", "blocked anchor; retaining victim");
    if (system.currentTick - (state.anchorBlockedSince ??= system.currentTick) > 20)
      release(state, "terrain_blocked");
    return;
  }
  state.anchorBlockedSince = undefined;
  const delta = {
      x: destination.x - victim.location.x,
      y: destination.y - victim.location.y,
      z: destination.z - victim.location.z,
    },
    distance = Math.hypot(delta.x, delta.y, delta.z),
    factor = Math.min(1, 0.25 / (distance || 1));
  if (victim instanceof Player) {
    const velocity = victim.getVelocity(),
      desired = {
        x: chain.grip.x - previous.x + delta.x * 0.5,
        y: chain.grip.y - previous.y + delta.y * 0.5,
        z: chain.grip.z - previous.z + delta.z * 0.5,
      },
      speed = Math.hypot(desired.x, desired.y, desired.z),
      limit = Math.min(1, (1.2 * state.scale) / Math.max(0.001, speed)),
      impulse = {
        x: (desired.x * limit - velocity.x) * 0.8,
        y: (desired.y * limit + 0.08 - velocity.y) * 0.8,
        z: (desired.z * limit - velocity.z) * 0.8,
      },
      bounded = Math.min(
        1,
        (0.9 * state.scale) / Math.max(0.001, Math.hypot(impulse.x, impulse.y, impulse.z)),
      );
    victim.applyImpulse({ x: impulse.x * bounded, y: impulse.y * bounded, z: impulse.z * bounded });
  } else {
    victim.clearVelocity();
    if (
      !victim.tryTeleport(
        {
          x: victim.location.x + delta.x * factor,
          y: victim.location.y + delta.y * factor,
          z: victim.location.z + delta.z * factor,
        },
        { checkForBlocks: true, keepVelocity: false },
      )
    ) {
      fail(state, "attachment_failed", "teleport blocked; retaining victim");
      return;
    }
  }
  renewTentacleGrabShake(victim);
  if (system.currentTick >= state.nextDamage) {
    state.nextDamage = system.currentTick + 20;
    if (!(victim instanceof Player) || victim.getGameMode() !== GameMode.Creative)
      victim.applyDamage(2, { cause: EntityDamageCause.entityAttack, damagingEntity: state.storm });
  }
};
export const runStormA1Anchors = () => {
  const started = Date.now();
  if (tickStats.tick !== system.currentTick) {
    tickStats.tick = system.currentTick;
    tickStats.solves = 0;
    tickStats.ms = 0;
  }
  for (const state of states.values()) {
    const ownerStarted = Date.now();
    try {
      if (
        !STORM_A1.enabled ||
        !stormA1Eligible(state.storm) ||
        !stormTentacleVisible(state.owner, state.storm.getComponent("minecraft:variant")?.value ?? 0)
      ) {
        forget(state, "owner phase or validity");
        continue;
      }
      state.poseCondition = stormA1Condition(state.storm, Date.now(), state.owner);
      const variant = state.storm.getComponent("minecraft:variant")!.value,
        phase = String(state.storm.getProperty("decayed:storm_phases")),
        scale = scaleOf(state.storm);
      if (state.variant !== variant || state.phase !== phase || state.scale !== scale) {
        state.variant = variant;
        state.phase = phase;
        state.scale = scale;
        state.chain = undefined;
        state.previous = undefined;
        state.lastSolve = undefined;
        state.reason = "eligible geometry profile updated";
        if (["smacking", "slamming", "stabbing"].includes(state.mode))
          release(state, "attack geometry profile changed");
        if (state.mode === "attack") {
          clearTentaclePoseContact(state.storm, state.channel);
          state.breach = undefined;
          write(state, state.command);
          setTentacleActions(state.storm, { [state.channel]: "grab" });
          transition(state, "recovery");
          state.activeAt = system.currentTick;
          syncAction(state);
        }
      }
      const condition = state.poseCondition;
      if (condition.disabled) {
        if (state.target || state.victim || state.mode !== "panic") {
          release(state, "A1 severed");
          transition(state, "panic");
        }
        state.localHealth = 0;
        advanceMotion(state);
        if (condition.regrowing || state.blendProgress > 0 || system.currentTick - state.passiveTick >= 10) {
          state.chain = fk(state);
          state.passiveTick = system.currentTick;
          syncHitbox(state);
        }
        syncAction(state);
        continue;
      }
      if (condition.until) {
        (countRuntimeOperation("dynamicWrites"),
          state.storm.setDynamicProperty(`decayed:a${state.owner}_sever_until`, undefined));
        state.poseCondition = undefined;
        state.localHealth = STORM_A1_MAX_HEALTH;
        (countRuntimeOperation("dynamicWrites"),
          state.storm.setDynamicProperty(`decayed:a${state.owner}_health`, state.localHealth));
        state.stretch = 1;
        transition(state, "recovery");
        state.reason = "regrowth complete";
      }
      if (system.currentTick >= state.nextRegen && state.localHealth < STORM_A1_MAX_HEALTH) {
        state.localHealth = Math.min(STORM_A1_MAX_HEALTH, state.localHealth + 1);
        state.nextRegen = system.currentTick + TENTACLE_DEFENSE.REGEN_INTERVAL;
        (countRuntimeOperation("dynamicWrites"),
          state.storm.setDynamicProperty(`decayed:a${state.owner}_health`, state.localHealth));
        record(state, "regeneration", String(state.localHealth));
      }
      if (!tentacleSelected(state.key)) {
        if (state.target || state.victim || offensive(state) || state.mode === "attack")
          release(state, "three tentacle selection");
        state.blendProgress = state.blendGoal = 0;
        state.mode = "idle";
        state.command = { ...STORM_POSE_REST };
        state.motion = { ...STORM_POSE_REST };
        state.sampled = { ...STORM_POSE_REST };
        state.chain = undefined;
        if (system.currentTick % 10 === state.owner % 10) state.passiveChain = fk(state, STORM_POSE_REST);
        removeHitbox(state);
        syncAction(state);
        continue;
      }
      if (!isTentacleManaged(state.storm, state.channel) || isTentacleDebugActive(state.storm)) {
        forget(state, "ownership changed");
        continue;
      }
      const expected = state.visual;
      if (
        getTentacleActionValues(state.storm)[state.owner - 1] !== expected &&
        !(
          state.mode === "attack" &&
          system.currentTick - state.entered >= stormTentacleAttackTicks(state.owner)
        )
      ) {
        release(state, "action changed");
        continue;
      }
      advanceMotion(state);
      const passive =
        state.mode === "idle" ||
        (state.mode === "tracking" && state.blendProgress === 0 && state.blendGoal === 0);
      if (!passive)
        state.chain = fk(
          state,
          state.motion,
          state.mode === "attack" ? system.currentTick - state.entered - 1 : undefined,
        );
      if (passive) {
        state.chain = undefined;
        state.passiveChain = fk(state, STORM_POSE_REST);
        state.passiveTick = system.currentTick;
      }
      syncHitbox(state);
      const proximityChain = state.chain ?? state.passiveChain;
      if (proximityChain)
        refreshTentacleWither(
          state.storm,
          proximityChain.points,
          STORM_TENTACLE_COMBAT.contactRadius * state.scale,
        );
      if (state.mode === "attack") sampleBreach(state);
      if (state.mode === "holding") anchor(state);
      if (state.mode === "hurt" && system.currentTick - state.entered >= TENTACLE_DEFENSE.HURT_TICKS)
        transition(state, "recovery");
      syncAction(state);
    } catch (error) {
      forget(state, "runtime error");
      reportCaughtError("systems/stormTentacle", "anchor A1", error, { cooldownTicks: 100 });
    } finally {
      state.anchorExecutionMs = Date.now() - ownerStarted;
    }
  }
  const elapsed = Date.now() - started;
  tickStats.ms += elapsed;
  STORM_A1_METRICS.anchorUpdates++;
  STORM_A1_METRICS.anchorTotalMs += elapsed;
  STORM_A1_METRICS.anchorPeakMs = Math.max(STORM_A1_METRICS.anchorPeakMs, elapsed);
};
const captureContact = (state: State, target: Entity, chain: ReturnType<typeof stormA1Articulation>) => {
  if (
    !STORM_TENTACLE_TUNING.enabled ||
    (target instanceof Player && STORM_TENTACLE_TUNING.grabPlayers === false)
  )
    return false;
  if (
    !validTarget(target, state.storm) ||
    claimed(target, state) ||
    (contactEscapes.get(target.id) ?? 0) > system.currentTick ||
    tentacleDistance(chain.grip, targetPoint(target)) > STORM_A1.breakDistance * state.scale
  )
    return false;
  const bounds = target.getAABB(),
    previous = target.id === state.target ? state.capturePrevious : undefined,
    capture = stormCaptureContact(
      chain.points,
      bounds,
      gripIndex(state),
      previous,
      STORM_A1.breakDistance * state.scale,
    ),
    box = state.hitbox?.isValid ? state.hitbox.getAABB() : undefined;
  const touching =
    !!box &&
    (["x", "y", "z"] as const).every(
      (axis) => Math.abs(bounds.center[axis] - box.center[axis]) <= bounds.extent[axis] + box.extent[axis],
    );
  if (target.id === state.target) {
    state.capturePrevious = { points: chain.points, bounds };
    state.capture = capture;
  }
  if (
    (!touching && capture.distance > STORM_A1.attachmentRadius * state.scale) ||
    bodyPenalty(state, chain) > 0.01
  )
    return false;
  begin(state);
  const point = targetPoint(target);
  if (
    (capture.swept && previous && blocked(state, previous.bounds.center, point, "a/swept-target")) ||
    (!touching && blocked(state, capture.point, capture.surface, "a/contact")) ||
    blocked(state, point, chain.grip, "a/attach")
  )
    return false;
  if (state.target !== target.id || state.breach) {
    release(state, "physical contact retarget");
    state.target = target.id;
    state.targetEntity = target;
    reserve(target, state);
  }
  if (state.combat && !state.combat.committed) {
    state.combat.stage = "cancelled";
    state.combat.failure = "capture preempted attack";
  }
  state.capture = capture;
  state.captureValidated = true;
  state.victim = target.id;
  victims.set(target.id, state.key);
  state.holdIdleTime = ((((system.currentTick - 1) % 7200) + 7200) % 7200) / 20;
  state.nextDamage = system.currentTick + 20;
  state.escapeEffort = 0;
  state.lastStruggle = -Infinity;
  state.lastJump = false;
  state.reason = touching
    ? "hitbox contact attached"
    : capture.swept
      ? "swept capsule attached"
      : "physical capsule attached";
  state.failure = undefined;
  state.failedSince = undefined;
  state.staleTargetReleased = false;
  state.lastTargetExclusion = undefined;
  STORM_A1_METRICS.captures++;
  state.successfulGrabs = (state.successfulGrabs ?? 0) + 1;
  record(state, "attached", target.id);
  transition(state, "holding");
  state.chain = fk(state);
  renewTentacleGrabShake(target);
  sicknessExposure.add(target, 100, "tentacle", state.storm);
  return true;
};
const scanContact = (state: State) => {
  if (state.victim) return false;
  const chain = state.chain ?? state.passiveChain ?? fk(state);
  const target = targetFor(state);
  if (target && captureContact(state, target, chain)) return true;
  for (const player of (countRuntimeOperation("entityQueries"), world.getAllPlayers()).slice(
    0,
    STORM_A1.targetLimit,
  ))
    if (player.id !== target?.id && captureContact(state, player, chain)) return true;
  if (!offensive(state)) {
    for (const candidate of target
      ? (targetPools.get(state.storm.id)?.entities ?? [])
      : targetPool(state, chain).entities)
      if (candidate.id !== target?.id && captureContact(state, candidate, chain)) return true;
    return false;
  }
  const candidates =
    (countRuntimeOperation("entityQueries"),
    state.storm.dimension.getEntities({
      location: chain.grip,
      maxDistance: STORM_A1.breakDistance * state.scale + 4,
      closest: STORM_A1.targetLimit,
      excludeFamilies: [...STORM_INTERNAL_FAMILIES],
      excludeTypes: [...STORM_INTERNAL_TYPES],
    }));
  for (const candidate of candidates)
    if (candidate.id !== target?.id && captureContact(state, candidate, chain)) return true;
  return false;
};
const offsetAttackPoint = (point: Vector3, normal: Vector3, distance: number) => ({
  x: point.x + normal.x * distance,
  y: point.y + normal.y * distance,
  z: point.z + normal.z * distance,
});
const attackSurface = (state: State, force = false, tipOnly = false) => {
  const chain = state.chain ?? state.passiveChain ?? fk(state),
    now = system.currentTick;
  const planned = fk(state, STORM_POSE_REST, undefined, 1, undefined, true),
    terrainDistance = (point: Vector3) =>
      Math.min(
        closestTentacleDistalContact(chain.points, point, STORM_TENTACLE_COMBAT.smackSegmentStart).distance,
        closestTentacleDistalContact(planned.points, point, STORM_TENTACLE_COMBAT.smackSegmentStart).distance,
      );
  if (force || now >= (state.nextSurface ?? 0)) {
    const result = findStormAttackSurface(state.storm, planned.points, {
      range: STORM_TENTACLE_COMBAT.terrainDistance,
      segmentStart: STORM_TENTACLE_COMBAT.smackSegmentStart,
      origins: [
        chain.tip,
        chain.points[Math.max(3, chain.points.length - 4)],
        chain.points[Math.floor(chain.points.length / 2)],
        planned.tip,
      ],
      root: planned.root,
      reach: effectiveReach(state) + STORM_TENTACLE_COMBAT.contactRadius * state.scale,
    });
    state.attackSurface = result.surface;
    state.stabSurface = result.stabSurface;
    state.nextSurface = now + STORM_TENTACLE_COMBAT.terrainQueryTicks;
    STORM_A1_METRICS.rays += result.rays;
  }
  const surface = tipOnly ? state.stabSurface : state.attackSurface;
  if (surface) {
    surface.distance = terrainDistance(surface.point);
    if (
      !loaded(state.storm, surface.block) ||
      !safeStormAttackBlock(
        (countRuntimeOperation("blockQueries"), state.storm.dimension.getBlock(surface.block)),
      )
    ) {
      if (tipOnly) state.stabSurface = undefined;
      else state.attackSurface = undefined;
    }
  }
  return tipOnly ? state.stabSurface : state.attackSurface;
};
const startOffense = (
  state: State,
  kind: StormAttack["kind"],
  point: Vector3,
  normal: Vector3,
  block?: Vector3,
  forced = false,
) => {
  const cfg = STORM_TENTACLE_COMBAT,
    now = system.currentTick;
  if (
    !cfg.enabled ||
    (kind === "stab" && Config.get<boolean>("tentacles.contact.enabled", true) === false) ||
    STORM_A1.grabOnly ||
    (!forced && now < (state.nextAttack ?? 0)) ||
    state.victim ||
    stormA1CombatDisabled(state.storm, state.owner)
  )
    return false;
  const chain = state.chain ?? state.passiveChain ?? fk(state);
  state.nextAttack = Math.max(state.nextAttack ?? 0, now + cfg.failedCooldown);
  const planned = fk(state, STORM_POSE_REST, undefined, kind === "stab" ? 1.2 : 1, undefined, true),
    surfaceOpportunity = block
      ? {
          distance: Math.min(
            closestTentacleDistalContact(chain.points, point, cfg.smackSegmentStart).distance,
            closestTentacleDistalContact(planned.points, point, cfg.smackSegmentStart).distance,
          ),
        }
      : attackSurface(state, forced);
  if (!surfaceOpportunity || surfaceOpportunity.distance > cfg.terrainDistance) {
    state.reason = "terrain beyond attack distance";
    return false;
  }
  if (offensive(state) || state.mode === "attack" || state.mode === "hurt" || state.mode === "panic") {
    state.reason = "tentacle busy";
    return false;
  }
  if (
    !loaded(state.storm, point) ||
    tentacleDistance(chain.root, point) > effectiveReach(state) + cfg.contactRadius * state.scale
  ) {
    state.reason = "attack surface outside physical reach";
    return false;
  }
  const surface = block
    ? (countRuntimeOperation("blockQueries"), state.storm.dimension.getBlock(block))
    : undefined;
  if (block && !safeStormAttackBlock(surface)) {
    state.reason = "protected or unavailable attack surface";
    return false;
  }
  begin(state);
  const aim = block ? offsetAttackPoint(point, normal, 0.4) : point;
  if (blocked(state, chain.grip, aim, "combat/approach")) {
    state.reason = "obstructed attack approach";
    return false;
  }
  const windupPoint =
    kind === "smack"
      ? {
          x: point.x + normal.z * 3 * state.scale,
          y: point.y + state.scale,
          z: point.z - normal.x * 3 * state.scale,
        }
      : offsetAttackPoint(point, normal, 4 * state.scale);
  const solve = (p: Vector3, stretch = 1) => {
    noteSolve(state);
    return solveStormA1(
      p,
      state.command,
      (pose) => fk(state, quantize(state, pose, stretch), undefined, stretch, undefined, true),
      0,
      false,
      0,
      true,
      undefined,
      undefined,
      false,
      (c) => bodyPenalty(state, c),
      kind === "smack" ? cfg.smackSegmentStart : 8,
      kind === "stab",
    );
  };
  const strikeStretch = kind === "stab" ? 1.2 : 1,
    strike = solve(aim, strikeStretch),
    windup = solve(windupPoint);
  state.attackPlanResult = {
    strikeError: strike.error,
    windupError: windup.error,
    strikeBody: bodyPenalty(
      state,
      fk(state, quantize(state, strike.pose, strikeStretch), undefined, strikeStretch, undefined, true),
    ),
    windupBody: bodyPenalty(state, fk(state, quantize(state, windup.pose), undefined, 1, undefined, true)),
  };
  if (
    strike.error > cfg.contactRadius * state.scale ||
    state.attackPlanResult.strikeBody > 0.01 ||
    state.attackPlanResult.windupBody > 0.01
  ) {
    state.reason = "attack solver unreachable: " + JSON.stringify(state.attackPlanResult);
    return false;
  }
  state.combat = {
    kind,
    dimension: state.storm.dimension.id,
    stage: "preparing",
    started: now,
    point: { ...point },
    normal: { ...normal },
    block: block ? { ...block } : undefined,
    blockType: surface?.typeId,
    origin: { ...state.storm.location },
    rotation: { ...state.storm.getRotation() },
    windup: windup.pose,
    strike: strike.pose,
    solverError: strike.error,
    impactValid: false,
    explosionsRequested: 0,
    explosionsSpawned: 0,
    explosionsCompleted: 0,
    growthAwarded: 0,
    executionMs: 0,
    committed: false,
  };
  state.nextAttack = now + cfg.cooldown;
  state.selectionReason = forced ? "forced " + kind : "selected " + kind;
  state.reason = kind + " preparation";
  transition(state, kind === "smack" ? "smacking" : kind === "slam" ? "slamming" : "stabbing");
  return true;
};
const selectOffense = (
  state: State,
  target: Entity | undefined,
  chain: ReturnType<typeof stormA1Articulation>,
) => {
  const cfg = STORM_TENTACLE_COMBAT,
    now = system.currentTick;
  if (!cfg.enabled || STORM_A1.grabOnly || now < (state.nextAttack ?? 0) || now < (state.nextSelection ?? 0))
    return false;
  state.nextSelection = now + cfg.selectionTicks;
  if (
    target &&
    surfaceContact(chain.points, target).distance <=
      (STORM_A1.attachmentRadius + cfg.grabPreference) * state.scale
  ) {
    state.selectionReason = "physical grab preferred";
    return false;
  }
  const surface = attackSurface(state);
  if (!surface || surface.distance > cfg.terrainDistance) {
    state.selectionReason = "no nearby validated terrain";
    return false;
  }
  const weights = [
      ["slam", cfg.slamWeight],
      ["stab", cfg.stabWeight],
      [
        "smack",
        target &&
        surfaceContact(chain.points, target, cfg.smackSegmentStart).distance <= cfg.smackRange * state.scale
          ? cfg.smackWeight
          : 0,
      ],
      ["grab", target ? cfg.grabWeight : 0],
    ] as const,
    total = weights.reduce((sum, [, weight]) => sum + Math.max(0, weight), 0);
  let choice = Math.random() * total,
    kind: string = "grab";
  for (const [candidate, weight] of weights) {
    choice -= Math.max(0, weight);
    if (choice < 0) {
      kind = candidate;
      break;
    }
  }
  if (kind === "grab" || total === 0) {
    state.selectionReason = "weighted pursuit";
    return false;
  }
  const cooldown = state.nextAttack,
    candidates = [kind, ...(["slam", "stab", "smack"] as const).filter((k) => k !== kind)];
  for (const candidate of candidates) {
    state.nextAttack = cooldown;
    if (candidate === "smack" && target) {
      const point = targetPoint(target),
        delta = { x: point.x - chain.root.x, z: point.z - chain.root.z },
        length = Math.hypot(delta.x, delta.z) || 1;
      if (startOffense(state, "smack", point, { x: -delta.x / length, y: 0, z: -delta.z / length }))
        return true;
    } else {
      const selected = candidate === "stab" ? attackSurface(state, false, true) : surface;
      if (
        selected &&
        startOffense(state, candidate as StormAttack["kind"], selected.point, selected.normal, selected.block)
      )
        return true;
    }
  }
  state.nextAttack = Math.max(cooldown ?? 0, now + cfg.failedCooldown);
  state.selectionReason = "terrain plans rejected: " + state.reason;
  return false;
};
const updateOffense = (state: State) => {
  const attack = state.combat;
  if (!attack) {
    release(state, "missing attack plan");
    return;
  }
  if (attack.committed || attack.stage === "cancelled") return;
  const started = Date.now(),
    cfg = STORM_TENTACLE_COMBAT,
    age = system.currentTick - attack.started;
  try {
    const tracked = attack.kind === "smack" || !attack.block ? state.target : undefined,
      target = tracked ? checkTarget(state) : undefined;
    if (tracked && !target) return;
    if (
      state.storm.dimension.id !== attack.dimension ||
      !loaded(state.storm, attack.point) ||
      tentacleDistance(state.storm.location, attack.origin) > 4 * state.scale ||
      Math.hypot(
        shortestAngle(state.storm.getRotation().x, attack.rotation.x),
        shortestAngle(state.storm.getRotation().y, attack.rotation.y),
      ) > 15
    ) {
      release(state, "attack frame moved or unloaded");
      return;
    }
    if (attack.block) {
      const block = (countRuntimeOperation("blockQueries"), state.storm.dimension.getBlock(attack.block));
      if (block?.typeId !== attack.blockType || !safeStormAttackBlock(block)) {
        release(state, "attack surface changed or protected");
        return;
      }
    }
    const chainNow = state.chain ?? fk(state),
      surface = attack.block
        ? {
            distance: Math.min(
              closestTentacleDistalContact(chainNow.points, attack.point, cfg.smackSegmentStart).distance,
              closestTentacleDistalContact(
                fk(state, attack.strike, undefined, attack.kind === "stab" ? 1.2 : 1, undefined, true).points,
                attack.point,
                cfg.smackSegmentStart,
              ).distance,
            ),
          }
        : attackSurface(state);
    if (!surface || surface.distance > cfg.terrainDistance + cfg.terrainHysteresis) {
      release(state, "terrain left attack distance");
      return;
    }
    begin(state);
    const previousStage = attack.stage;
    attack.stage = age < cfg.prepareTicks ? "preparing" : "extending";
    const depth =
      attack.kind === "stab" && attack.contactTick !== undefined
        ? Math.min(
            cfg.penetrationDepth,
            ((system.currentTick - attack.contactTick) / cfg.penetrationTicks) * cfg.penetrationDepth,
          )
        : 0;
    const aim =
      attack.stage === "preparing"
        ? attack.kind === "smack"
          ? {
              x: attack.point.x + attack.normal.z * 3 * state.scale,
              y: attack.point.y + state.scale,
              z: attack.point.z - attack.normal.x * 3 * state.scale,
            }
          : offsetAttackPoint(attack.point, attack.normal, 4 * state.scale)
        : attack.block
          ? offsetAttackPoint(attack.point, attack.normal, depth ? -depth : 0.05)
          : target
            ? targetPoint(target)
            : attack.point;
    const rotation = state.storm.getRotation();
    if (
      !attack.solvePoint ||
      previousStage !== attack.stage ||
      tentacleDistance(aim, attack.solvePoint) > 0.2 * state.scale ||
      (attack.solveOrigin &&
        tentacleDistance(state.storm.location, attack.solveOrigin) > 0.2 * state.scale) ||
      (attack.solveRotation &&
        Math.hypot(
          shortestAngle(rotation.x, attack.solveRotation.x),
          shortestAngle(rotation.y, attack.solveRotation.y),
        ) > 2)
    ) {
      const constraint = (chain: ReturnType<typeof stormA1Articulation>) =>
        bodyPenalty(state, chain) +
        (depth > 0
          ? Math.max(
              0,
              (chain.tip.x - aim.x) * attack.normal.x +
                (chain.tip.y - aim.y) * attack.normal.y +
                (chain.tip.z - aim.z) * attack.normal.z,
            ) * 0.003
          : 0);
      state.stretch = attack.kind === "stab" && attack.stage === "extending" ? 1.2 : 1;
      noteSolve(state);
      let plan = solveStormA1(
        aim,
        state.command,
        (pose) => fk(state, quantize(state, pose, state.stretch), undefined, state.stretch, undefined, true),
        0,
        false,
        0,
        attack.kind !== "stab",
        undefined,
        [7.5, 3],
        false,
        constraint,
        attack.kind === "smack" ? cfg.smackSegmentStart : 8,
        attack.kind === "stab",
        0.035,
      );
      if (depth > 0 && plan.error > 0.85) {
        noteSolve(state);
        const extended = solveStormA1(
          aim,
          state.command,
          (pose) => fk(state, quantize(state, pose, 1.2), undefined, 1.2, undefined, true),
          0,
          false,
          0,
          false,
          undefined,
          undefined,
          false,
          constraint,
          8,
          true,
          0.035,
        );
        if (extended.error < plan.error - 0.25) {
          plan = extended;
          state.stretch = 1.2;
        }
      }
      attack.solverError = plan.error;
      if (attack.stage === "preparing") attack.windup = plan.pose;
      else attack.strike = plan.pose;
      attack.solvePoint = { ...aim };
      attack.solveOrigin = { ...state.storm.location };
      attack.solveRotation = { ...rotation };
    } else {
      state.stats.plans++;
      STORM_A1_METRICS.plans++;
    }
    applyIntent(state, attack.stage === "preparing" ? attack.windup : attack.strike);
    const chain = state.chain ?? fk(state);
    if (bodyPenalty(state, chain) > 0.01) {
      release(state, "attack body clearance");
      return;
    }
    if (age >= cfg.prepareTicks) {
      let point = sampleStormTerrainTrajectory(
        state.storm.id,
        state.storm.dimension,
        attack,
        state.previous,
        chain.points,
        cfg.contactRadius * state.scale,
        chain.body,
      );
      if (attack.block) {
        const contact =
          attack.kind === "stab"
            ? { point: chain.tip, distance: tentacleDistance(chain.tip, attack.point) }
            : closestTentacleDistalContact(chain.points, attack.point, 8);
        if (attack.kind === "stab" && attack.contactTick !== undefined) {
          attack.penetration = Math.max(
            0,
            (attack.point.x - chain.tip.x) * attack.normal.x +
              (attack.point.y - chain.tip.y) * attack.normal.y +
              (attack.point.z - chain.tip.z) * attack.normal.z,
          );
          if (
            attack.penetration >= Math.min(0.5, cfg.penetrationDepth * 0.4) &&
            contact.distance <= cfg.penetrationDepth + cfg.contactRadius * state.scale &&
            loaded(state.storm, chain.tip)
          ) {
            if (
              safeStormAttackBlock(
                (countRuntimeOperation("blockQueries"), state.storm.dimension.getBlock(chain.tip)),
              )
            )
              point = attack.point;
            else {
              blocked(
                state,
                chain.tip,
                offsetAttackPoint(attack.point, attack.normal, 0.05),
                "combat/penetration",
              );
              const hit = state.terrain.probes[state.terrain.probes.length - 1];
              if (
                hit?.kind === "combat/penetration" &&
                hit.hit &&
                hit.block &&
                !hit.unknown &&
                tentacleDistance(hit.block, attack.block) < 0.01 &&
                tentacleDistance(chain.tip, hit.hit) <= cfg.contactRadius * state.scale
              )
                point = attack.point;
            }
          }
        } else if (contact.distance <= cfg.contactRadius * state.scale) {
          blocked(
            state,
            attack.kind === "stab" ? offsetAttackPoint(attack.point, attack.normal, 0.4) : contact.point,
            offsetAttackPoint(attack.point, attack.normal, -0.15),
            "combat/impact",
          );
          const hit = state.terrain.probes[state.terrain.probes.length - 1];
          if (
            hit?.kind === "combat/impact" &&
            hit.hit &&
            hit.block &&
            tentacleDistance(hit.block, attack.block) < 0.01 &&
            !hit.unknown
          ) {
            if (attack.kind === "stab") attack.contactTick = system.currentTick;
            else point = attack.point;
          }
        }
      } else if (target) {
        const contact = offenseContact(
          state,
          chain.points,
          target,
          attack.kind === "smack" ? cfg.smackSegmentStart : 8,
        );
        if (
          contact.distance <= cfg.contactRadius * state.scale &&
          !blocked(state, contact.point, targetPoint(target), "combat/entity-hit")
        )
          point = contact.point;
      }
      if (point) {
        attack.point = { ...point };
        attack.tipPosition = { ...chain.tip };
        attack.impactValid = true;
        attack.stage = "impact";
        const allowed = () =>
          state.combat === attack &&
          attack.stage !== "cancelled" &&
          !state.victim &&
          state.storm.isValid &&
          state.storm.dimension.id === attack.dimension &&
          stormA1Eligible(state.storm) &&
          !stormA1CombatDisabled(state.storm, state.owner);
        if (attack.kind !== "stab") {
          const candidates =
            attack.kind === "smack" && target
              ? [target]
              : (countRuntimeOperation("entityQueries"),
                state.storm.dimension.getEntities({
                  location: point,
                  maxDistance: cfg.impactRadius * state.scale + 2,
                  closest: cfg.targetLimit,
                  excludeTypes: [...STORM_INTERNAL_TYPES],
                  excludeFamilies: [...STORM_INTERNAL_FAMILIES],
                }));
          for (const entity of candidates)
            if (
              validTarget(entity, state.storm) &&
              !claimed(entity, state) &&
              !victims.has(entity.id) &&
              surfaceContact([point, point], entity, 1).distance <= cfg.impactRadius * state.scale &&
              !blocked(state, point, targetPoint(entity), "combat/damage")
            )
              applyTentacleStrike(
                state.storm,
                entity,
                attack.kind === "smack" ? TENTACLE_STRIKE.smackDamage : TENTACLE_STRIKE.slamDamage,
                state.scale,
              );
        }
        if (
          !spawnStormAttackExplosions(
            state.storm,
            attack,
            allowed,
            () => awardStormEvolutionPoints(state.storm, cfg.growthReward),
            (entity) => victims.has(entity.id),
          )
        ) {
          release(state, attack.failure ?? "impact spawning failed");
          return;
        }
        if (attack.kind === "stab")
          sampleStormTerrainTrajectory(
            state.storm.id,
            state.storm.dimension,
            attack,
            state.previous,
            chain.points,
            cfg.contactRadius * state.scale,
            chain.body,
          );
        if (attack.kind === "slam") state.successfulSlams = (state.successfulSlams ?? 0) + 1;
        else if (attack.kind === "stab") state.successfulStabs = (state.successfulStabs ?? 0) + 1;
        attack.stage = "recovery";
        state.reason = attack.kind + " confirmed impact";
        transition(state, "recovery");
        return;
      }
    }
    if (age >= cfg.maxTicks) {
      attack.stage = "cancelled";
      attack.failure = state.reason = "attack missed or obstructed";
      transition(state, "recovery");
    }
  } catch (error) {
    attack.failure = String(error);
    release(state, "attack runtime failure");
    reportCaughtError("systems/stormTentacle", "procedural attack", error, { cooldownTicks: 100 });
  } finally {
    if (offensive(state) && state.chain) state.previous = state.chain.points;
    attack.executionMs += Date.now() - started;
  }
};
const update = (state: State) => {
  const now = system.currentTick,
    age = now - state.entered;
  if (state.controlTick === now) {
    state.stats.skipped++;
    STORM_A1_METRICS.duplicateUpdates++;
    return;
  }
  state.controlTick = now;
  state.stats.updates++;
  if (stormA1CombatDisabled(state.storm, state.owner)) return;
  if (state.mode === "hurt" || state.mode === "panic") {
    if (state.mode === "hurt" && age >= TENTACLE_DEFENSE.HURT_TICKS) transition(state, "recovery");
    return;
  }
  if (scanContact(state)) {
    if (state.combat && state.combat.explosionsCompleted < state.combat.explosionsRequested) {
      state.combat.stage = "cancelled";
      state.combat.failure = "capture preempted attack";
    }
    return;
  }
  pursuePlayer(state);
  if (["smacking", "slamming", "stabbing"].includes(state.mode)) {
    updateOffense(state);
    return;
  }
  if (state.mode === "recovery") {
    if (state.target && !checkTarget(state)) return;
    if (state.recoveryFrom) write(state, state.recoveryFrom);
    state.stretch = state.recoveryStretch ?? state.stretch;
    if (!state.target && age >= 10 && now >= state.nextScan) {
      acquire(state);
      if (state.target) return;
    }
    if (state.blendProgress === 0) {
      if (state.target) {
        state.lastSolve = undefined;
        state.failedSince = undefined;
        state.bestGripDistance = Infinity;
        state.progressAt = now;
        state.activeAt = now;
        transition(state, "reaching");
      } else {
        write(state, STORM_POSE_REST);
        state.motion = { ...STORM_POSE_REST };
        state.sampled = { ...STORM_POSE_REST };
        state.stretch = state.stretchMotion = 1;
        transition(state, "idle");
        state.nextScan = now + 2;
      }
    }
    return;
  }
  if (state.mode === "idle") {
    state.stats.idle++;
    if (now >= state.nextScan && state.localHealth > 0) acquire(state);
    if (state.target) return;
    if (selectOffense(state, undefined, state.passiveChain ?? fk(state))) return;
    idleTerrain(state);
    return;
  }
  if (state.mode === "holding") {
    state.stretch = 1;
    const victim = targetFor(state);
    if (
      validTarget(victim, state.storm) &&
      (state.command.curl < 1 ||
        state.blendProgress < 1 ||
        state.sleepAmount > 0 ||
        state.phaseMix !== (state.phase === "phase4_extras" ? 1 : 0))
    ) {
      begin(state);
      noteSolve(state);
      const curl = Math.min(1, state.command.curl + 1 / 15),
        solution = solveStormA1(
          targetPoint(victim),
          state.command,
          (p) => fk(state, quantize(state, p)),
          curl,
          true,
          curl,
          false,
          undefined,
          [7.5],
          false,
          (c) => bodyPenalty(state, c),
        );
      applyIntent(state, solution.pose);
    }
    return;
  }

  const target = state.mode === "attack" && !state.target ? undefined : checkTarget(state);
  if (!target && state.mode !== "attack") return;
  begin(state);
  let chain = state.chain ?? state.passiveChain ?? fk(state);
  const point = target ? targetPoint(target) : (state.breach?.surface ?? chain.tip);
  const contactRadius = (STORM_A1.grabRadius + STORM_A1.contactMargin) * state.scale,
    attachmentRadius = STORM_A1.attachmentRadius * state.scale;
  if (target && tentacleDistance(chain.root, point) > detectionRadius(state) * 1.2) {
    fail(state, "target_out_of_range", "outside reach hysteresis");
    release(state, "target_out_of_range");
    return;
  }
  if (state.mode === "attack") {
    if (age >= stormTentacleAttackTicks(state.owner)) {
      clearTentaclePoseContact(state.storm, state.channel);
      state.breach = undefined;
      state.activeAt = now;
      state.blockedSince = 0;
      state.nextBreach = now + 40;
      state.reason = state.impact ? "breach impact; resuming target" : "attack missed; resuming target";
      setTentacleActions(state.storm, { [state.channel]: "grab" });
      transition(state, "recovery");
      return;
    }
    const breach = state.breach;
    if (!breach) return;
    if (bodyPenalty(state, chain) > 0.01) {
      state.reason = "authored attack reached body keep-out";
      release(state, state.reason);
      return;
    }
    const rotation = state.storm.getRotation();
    if (
      !state.impact &&
      now - state.solveTick >= 8 &&
      (tentacleDistance(breach.origin, state.storm.location) > 0.15 * state.scale ||
        Math.hypot(rotation.x - breach.rotation.x, rotation.y - breach.rotation.y) > 2)
    ) {
      noteSolve(state);
      const solution = solveStormA1(
        breach.surface,
        state.command,
        (p) => fk(state, quantize(state, p), breach.age, state.stretch),
        0,
        false,
        0.68,
        true,
        undefined,
        undefined,
        true,
        (c) => bodyPenalty(state, c),
      );
      write(state, solution.pose);
      state.solveTick = now;
      breach.pose = { ...state.command };
      breach.origin = { ...state.storm.location };
      breach.rotation = { ...rotation };
    }
    return;
  }
  if (!target) return;
  if (
    !(target instanceof Player) ||
    tentacleDistance(chain.root, point) > effectiveReach(state) * 1.2 ||
    (state.failedSince !== undefined && now - state.failedSince >= 60)
  ) {
    if (selectOffense(state, target, chain)) return;
  } else state.selectionReason = "reserved player pursuit before fallback";
  const rootDistance = tentacleDistance(chain.root, point);
  if (target instanceof Player && rootDistance > effectiveReach(state) * 1.2) {
    state.reason = "tracked outside physical reach; authored idle";
    if (state.mode !== "tracking") transition(state, "tracking");
    state.blendGoal = 0;
    return;
  }
  if (state.mode === "tracking" && state.blendGoal === 0) {
    state.reason = "tracked target entered physical reach";
    transition(state, "reaching");
    chain = state.chain = fk(state);
  }
  const moving = surfaceContact(chain.points, target),
    curl = 0;
  if (
    !state.lastSolve ||
    tentacleDistance(state.lastSolve, point) > 0.2 * state.scale ||
    (now >= (state.nextReachRetry ?? 0) &&
      (Math.abs((state.solveInfluence ?? -1) - stormBlendWeight(state.blendProgress)) > 0.1 ||
        state.terrain.blocked ||
        (state.solveOrigin &&
          tentacleDistance(state.solveOrigin, state.storm.location) > 0.2 * state.scale) ||
        (state.solveRotation &&
          Math.hypot(
            state.solveRotation.x - state.fkCache!.rotation.x,
            state.solveRotation.y - state.fkCache!.rotation.y,
          ) > 2) ||
        (tentacleDistance(chain.grip, point) > attachmentRadius + 0.5 * state.scale &&
          tentacleDistance(chain.grip, fk(state, state.command).grip) < 0.3 * state.scale)))
  ) {
    noteSolve(state);
    const seed =
        tentacleDistance(chain.root, point) < 12 * state.scale
          ? { ...state.command, extension: 0 }
          : state.command,
      steps = state.lastSolve ? [[7.5, 3, 1.5][(now - state.activeAt) % 3]] : undefined;
    let solution = solveStormA1(
        point,
        seed,
        (p) => fk(state, quantize(state, p, 1), undefined, 1),
        curl,
        true,
        0,
        false,
        undefined,
        steps,
        false,
        (c) => bodyPenalty(state, c),
      ),
      stretch = 1;
    if (solution.error > attachmentRadius + 0.5 * state.scale) {
      const extended = solveStormA1(
        point,
        seed,
        (p) => fk(state, quantize(state, p, 1.2), undefined, 1.2),
        curl,
        true,
        0,
        false,
        undefined,
        steps,
        false,
        (c) => bodyPenalty(state, c),
      );
      noteSolve(state);
      if (extended.error < solution.error - 0.25 * state.scale) {
        solution = extended;
        stretch = 1.2;
      }
    }
    if (!Number.isFinite(solution.error) || !Object.values(solution.pose).every(Number.isFinite)) {
      state.failedReaches = (state.failedReaches ?? 0) + 1;
      state.nextReachRetry = now + 10;
      state.lastSolve = { ...point };
      state.solvePose = { ...state.command };
      state.lastSolverResult = { error: Infinity, evaluations: solution.evaluations, stretch: state.stretch };
      fail(state, "solver_non_finite", "non-finite reach result; current pose retained");
      return;
    }
    state.stretch = decodeStormA1Effects(encodeStormA1Effects(stretch, 0, 1)).stretch;
    state.solveInfluence = stormBlendWeight(state.blendProgress);
    state.solveOrigin = { ...state.storm.location };
    state.solveRotation = { ...state.fkCache!.rotation };
    state.nextReachRetry = now + (state.failedSince !== undefined && now - state.failedSince >= 60 ? 10 : 1);
    if (solution.error > attachmentRadius) {
      STORM_A1_METRICS.failedSolves++;
      state.failedReaches = (state.failedReaches ?? 0) + 1;
    }
    state.lastSolverResult = {
      error: solution.error,
      evaluations: solution.evaluations,
      stretch: state.stretch,
    };
    state.solvePose = solution.pose;
    state.lastSolve = { ...point };
    state.solveCurl = curl;
    state.solveTick = now;
    record(
      state,
      solution.error <= attachmentRadius ? "solve_ok" : "solver_unreachable",
      solution.error.toFixed(2),
    );
  } else {
    state.stats.plans++;
    STORM_A1_METRICS.plans++;
  }
  record(
    state,
    "contact",
    `${moving.distance.toFixed(2)}/${contactRadius.toFixed(2)} grip=${tentacleDistance(chain.grip, point).toFixed(2)}`,
  );
  const accepted = applyIntent(state, state.solvePose!);
  if (!accepted) {
    fail(state, state.bodyBlocked ? "body_blocked" : "terrain_blocked", state.reason);
    if (
      !state.bodyBlocked &&
      (state.mode !== "tracking" || state.lastSolverResult!.error <= attachmentRadius + 0.5 * state.scale)
    )
      tryBreach(state);
    if (state.breach) return;
  }
  const gripDistance = tentacleDistance(chain.grip, point);
  if (captureContact(state, target, chain)) return;
  if (gripDistance < (state.bestGripDistance ?? Infinity) - 0.25 * state.scale) {
    state.bestGripDistance = gripDistance;
    state.progressAt = now;
  }
  const failed =
    !accepted ||
    (state.lastSolverResult!.error > attachmentRadius + 0.5 * state.scale && gripDistance > attachmentRadius);
  const stalled =
    gripDistance > attachmentRadius + 0.5 * state.scale &&
    now - (state.progressAt ?? state.activeAt) >= STORM_A1.failedReachTicks;
  if (failed) state.failedSince ??= now;
  else state.failedSince = undefined;
  if (target instanceof Player) {
    if (failed && now - state.activeAt >= 60 && state.mode !== "tracking") transition(state, "tracking");
    else if (!failed && state.mode === "tracking") transition(state, "reaching");
  } else if (
    stalled ||
    now - state.activeAt > STORM_A1.pursuitTicks ||
    (state.failedSince !== undefined && now - state.failedSince >= STORM_A1.failedReachTicks)
  ) {
    fail(state, "solver_unreachable", "bounded failed reach window");
    coolDown(state);
    release(state, "solver_unreachable");
  }
};
export const runStormA1Control = () => {
  if (!STORM_A1.enabled) return;
  const started = Date.now();
  if (system.currentTick % 10 === 0)
    for (const storm of cache.mainStormDragons.slice(0, STORM_A1.maxStorms))
      for (const owner of STORM_A1.owners)
        if (
          !states.has(`${storm.id}/${owner}`) &&
          stormA1Eligible(storm) &&
          stormTentacleVisible(owner, storm.getComponent("minecraft:variant")?.value ?? 0) &&
          !isTentacleDebugActive(storm)
        ) {
          const key = `${storm.id}/${owner}`,
            channel = `destroyer_a${owner}` as State["channel"];
          const state: State = {
            blendProgress: 0,
            blendGoal: 0,
            sleepAmount: 1,
            controlTick: -1,
            passiveTick: system.currentTick,
            nextIdleTerrain: system.currentTick + 20,
            stats: { updates: 0, solves: 0, skipped: 0, idle: 0, plans: 0 },
            owner,
            key,
            channel,
            distalMotion: stormA1Condition(storm, Date.now(), owner).distalScale,
            stretch: 1,
            stretchMotion: 1,
            nextEffects: 0,
            lastClosing: -Infinity,
            hurtUntil: 0,
            feedbackAt: 0,
            visual: 0,
            historyUntil: 0,
            storm,
            variant: storm.getComponent("minecraft:variant")!.value,
            phase: String(storm.getProperty("decayed:storm_phases")),
            phaseMix: storm.getProperty("decayed:storm_phases") === "phase4_extras" ? 1 : 0,
            scale: scaleOf(storm),
            mode: "idle",
            entered: system.currentTick,
            activeAt: 0,
            nextScan: 0,
            command: { ...STORM_POSE_REST },
            motion: { ...STORM_POSE_REST },
            sampled: { ...STORM_POSE_REST },
            motionTick: system.currentTick,
            terrain: createTentacleTerrain(key),
            impact: false,
            nextDamage: 0,
            hits: 0,
            lastHit: -Infinity,
            localHealth: clamp(
              Number(
                (countRuntimeOperation("dynamicReads"),
                storm.getDynamicProperty(`decayed:a${owner}_health`)) ?? STORM_A1_MAX_HEALTH,
              ),
              0,
              STORM_A1_MAX_HEALTH,
            ),
            nextRegen: system.currentTick + TENTACLE_DEFENSE.REGEN_DELAY,
            debugUntil: 0,
            reason: "enrolled",
            lastContact: 0,
            blockedSince: 0,
            nextBreach: 0,
            breachStep: 0,
            escapeEffort: 0,
            lastStruggle: -Infinity,
            lastJump: false,
            solveCurl: 0,
            solveTick: 0,
          };
          if (stormA1CombatDisabled(storm, owner)) {
            state.mode = "panic";
            state.localHealth = 0;
          }
          state.passiveChain = fk(state, STORM_POSE_REST);
          states.set(key, state);
          registerStormTentacleReservation(
            key,
            (id) => state.storm.isValid && (state.target === id || state.victim === id),
          );
          manageTentacle(storm, channel, true);
          write(state, undefined);
          setTentacleActions(storm, { [state.channel]: "auto" });
          if (state.mode === "panic") write(state, state.command);
          syncHitbox(state);
          syncAction(state);
        }
  for (const state of states.values()) {
    if (!tentacleSelected(state.key)) continue;
    const ownerStarted = Date.now();
    try {
      update(state);
      syncAction(state);
      state.lastControlTick = system.currentTick;
    } catch (error) {
      forget(state, "control error");
      reportCaughtError("systems/stormTentacle", "control A1", error, { cooldownTicks: 100 });
    } finally {
      state.executionMs = Date.now() - ownerStarted;
      if (system.currentTick < (state.profileUntil ?? 0)) {
        const ms = state.executionMs + (state.anchorExecutionMs ?? 0);
        state.profilePeak = Math.max(state.profilePeak ?? 0, ms);
        if (
          ms >= (state.profileThreshold ?? 50) &&
          system.currentTick - (state.profileLoggedAt ?? -Infinity) >= 20
        ) {
          state.profileLoggedAt = system.currentTick;
          console.warn(
            "[Storm A" +
              state.owner +
              " spike] " +
              JSON.stringify(stormA1Diagnostic(state.storm, state.owner)),
          );
        }
      }
    }
  }
  if (system.currentTick >= nextCleanup) {
    nextCleanup = system.currentTick + 200;
    for (const id of targetPools.keys())
      if (!cache.mainStormDragons.some((storm) => storm.id === id)) {
        targetPools.delete(id);
        mobClaims.delete(id);
        retryTargets.delete(id);
      }
    for (const [id, retries] of retryTargets) {
      for (const [target, until] of retries) if (until <= system.currentTick) retries.delete(target);
      if (!retries.size) retryTargets.delete(id);
    }
    for (const dimension of new Set([
      ...cache.mainStormDragons.filter((e) => e.isValid).map((e) => e.dimension),
      ...["overworld", "nether", "the_end"].map((id) => world.getDimension(id)),
    ]))
      for (const e of (countRuntimeOperation("entityQueries"), dimension.getEntities({ type: HITBOX })))
        if (
          !hitboxOwners.has(e.id) &&
          !(countRuntimeOperation("dynamicReads"), e.getDynamicProperty("decayed:giant_owner"))
        )
          e.remove();
  }
  flushFrames();
  const elapsed = Date.now() - started;
  tickStats.ms += elapsed;
  STORM_A1_METRICS.updates++;
  STORM_A1_METRICS.totalMs += elapsed;
  STORM_A1_METRICS.peakMs = Math.max(STORM_A1_METRICS.peakMs, elapsed);
};
const removeHitbox = (state: State) => {
  if (state.hitbox) {
    hitboxOwners.delete(state.hitbox.id);
    if (state.hitbox.isValid) state.hitbox.remove();
    state.hitbox = undefined;
  }
};
const visualAction = (state: State) =>
  state.hurtUntil > system.currentTick && stormA1CombatDisabled(state.storm, state.owner)
    ? 4
    : stormA1CombatDisabled(state.storm, state.owner)
      ? 6
      : state.mode === "holding"
        ? 7
        : state.mode === "attack"
          ? 1
          : ["smacking", "slamming", "stabbing"].includes(state.mode)
            ? 2
            : state.mode === "hurt"
              ? 5
              : state.hurtUntil > system.currentTick
                ? 4
                : state.mode === "recovery"
                  ? 0
                  : state.mode === "tracking" && state.blendGoal === 0
                    ? 0
                    : ["tracking", "reaching", "validating", "holding"].includes(state.mode)
                      ? 3
                      : 0;
const syncAction = (state: State) => {
  const value = visualAction(state);
  if (value === state.visual && getTentacleActionValues(state.storm)[state.owner - 1] === value) return;
  const actions: Record<number, TentacleAction> = {
    0: "auto",
    2: "releasing",
    1: "attack",
    3: "grab",
    4: "hurt_low",
    5: "hurt",
    6: "panic",
    7: "holding",
  };
  if (value >= 4 && value <= 6 && value !== state.visual) state.feedbackAt = system.currentTick;
  state.visual = value;
  setTentacleActions(
    state.storm,
    { [state.channel]: offensive(state) ? "combat" : actions[value] },
    value === 1 ? stormTentacleAttackTicks(state.owner) : 80,
  );
  if (value >= 4 && value <= 6) write(state, state.command);
};
const syncHitbox = (state: State) => {
  const chain =
      state.chain ?? (state.mode === "idle" ? (state.passiveChain ?? fk(state, STORM_POSE_REST)) : fk(state)),
    center = chain.grip,
    location = { x: center.x, y: center.y - 1.875, z: center.z };
  if (!loaded(state.storm, location)) {
    removeHitbox(state);
    return;
  }
  if (!state.hitbox?.isValid) {
    removeHitbox(state);
    state.hitbox = state.storm.dimension.spawnEntity(HITBOX, location);
    hitboxOwners.set(state.hitbox.id, state.key);
    (countRuntimeOperation("dynamicWrites"),
      state.hitbox.setDynamicProperty("decayed:tentacle_owner", state.key));
    state.hitbox.nameTag = `A${state.owner}`;
    record(state, "hitbox_spawn", state.hitbox.id);
  }
  if (tentacleDistance(state.hitbox.location, location) > 0.02)
    state.hitbox.teleport(location, { checkForBlocks: false, keepVelocity: false });
  const debug = state.debugUntil > system.currentTick;
  if (state.hitbox.getProperty("decayed:debug") !== debug)
    (countRuntimeOperation("propertyWrites"), state.hitbox.setProperty("decayed:debug", debug));
};
world.afterEvents.entityDie.subscribe(
  profileCallback("systems/stormTentacle/event:EntityDieAfterEventSignal", ({ deadEntity }) => {
    for (const state of states.values())
      if (state.target === deadEntity.id || state.victim === deadEntity.id) {
        fail(state, "target_dead", "target_dead");
        release(state, "target_dead");
      }
  }),
);
world.afterEvents.entityLoad.subscribe(
  profileCallback("systems/stormTentacle/event:EntityLoadAfterEventSignal", ({ entity }) => {
    if (entity.typeId === HITBOX && entity.isValid) entity.remove();
  }),
);
world.beforeEvents.entityHurt.subscribe(
  profileCallback("systems/stormTentacle/event:EntityHurtBeforeEventSignal", (event) => {
    const { hurtEntity, damageSource, damage } = event,
      attacker = damageSource.damagingEntity;
    if (hurtEntity.typeId !== HITBOX) {
      if (
        isWitherStormFamily(hurtEntity) &&
        attacker &&
        (isWitherStormFamily(attacker) ||
          attacker.typeId === "decayed:tentacle" ||
          attacker.typeId === "decayed:storm_explosion")
      )
        event.cancel = true;
      return;
    }
    event.cancel = true;
    const owner = hitboxOwners.get(hurtEntity.id),
      state = owner ? states.get(owner) : undefined,
      tick = system.currentTick;
    if (
      !state ||
      !stormA1Eligible(state.storm) ||
      !Number.isFinite(damage) ||
      damage <= 0 ||
      !attacker?.isValid ||
      attacker.id === state.storm.id ||
      attacker.typeId === HITBOX ||
      isWitherStormFamily(attacker) ||
      attacker.dimension.id !== state.storm.dimension.id ||
      ![EntityDamageCause.entityAttack, EntityDamageCause.projectile].includes(damageSource.cause)
    )
      return;
    try {
      if (
        damageSource.cause === EntityDamageCause.entityAttack &&
        tentacleDistance(attacker.getHeadLocation(), hurtEntity.getAABB().center) > 6
      )
        return;
      if (state.damageTick !== tick) {
        state.damageTick = tick;
        state.damageKeys = new Set();
      }
      const stamp = `${damageSource.cause}/${attacker.id}/${damageSource.damagingProjectile?.id ?? ""}`;
      if (state.damageKeys!.has(stamp) || state.damageKeys!.size >= STORM_A1.targetLimit) return;
      state.damageKeys!.add(stamp);
      const impact =
        damageSource.damagingProjectile?.isValid &&
        tentacleDistance(damageSource.damagingProjectile.location, hurtEntity.getAABB().center) <= 6
          ? { ...damageSource.damagingProjectile.location }
          : hurtEntity.getAABB().center;
      scheduleNextTick(
        "stormTentacle:damage",
        "critical",
        () => {
          if (
            !state.storm.isValid ||
            states.get(state.key) !== state ||
            !hurtEntity.isValid ||
            state.hitbox?.id !== hurtEntity.id ||
            !stormA1Eligible(state.storm) ||
            isWitherStormFamily(attacker)
          )
            return;
          try {
            tentacleHitParticle(hurtEntity, impact);
            if (stormA1CombatDisabled(state.storm, state.owner)) {
              state.hurtUntil = system.currentTick + TENTACLE_DEFENSE.HURT_LOW_TICKS;
              syncAction(state);
              return;
            }
            state.localHealth = Math.max(0, state.localHealth - damage);
            (countRuntimeOperation("dynamicWrites"),
              state.storm.setDynamicProperty(`decayed:a${state.owner}_health`, state.localHealth));
            state.nextRegen = system.currentTick + TENTACLE_DEFENSE.REGEN_DELAY;
            state.hits = tick - state.lastHit > TENTACLE_DEFENSE.ESCAPE_COMBO_TIMEOUT ? 1 : state.hits + 1;
            state.lastHit = tick;
            state.hurtUntil = system.currentTick + TENTACLE_DEFENSE.HURT_LOW_TICKS;
            state.storm.dimension.playSound("mob.tentacle.death", state.chain?.grip ?? hurtEntity.location);
            record(
              state,
              "hitbox_damage",
              `damage=${damage} combo=${state.hits} health=${state.localHealth}`,
            );
            if (state.localHealth === 0) {
              (countRuntimeOperation("dynamicWrites"),
                state.storm.setDynamicProperty(
                  `decayed:a${state.owner}_sever_until`,
                  Date.now() + SEVER_DURATION_TICKS * 50,
                ));
              state.poseCondition = undefined;
              state.hurtUntil = 0;
              release(state, "A1 severed");
              clearTentaclePoseContact(state.storm, state.channel);
              state.breach = undefined;
              state.impact = false;
              state.stretch = 1;
              transition(state, "panic");
              write(state, state.command);
            } else if (state.victim && state.hits >= TENTACLE_DEFENSE.ESCAPE_HITS_REQUIRED) {
              release(state, "four valid hitbox hits");
              transition(state, "hurt");
              state.feedbackAt = system.currentTick;
            }
            syncAction(state);
          } catch (error) {
            reportCaughtError("systems/stormTentacle", "apply A1 local damage", error, {
              cooldownTicks: 100,
            });
          }
        },
        10,
      );
    } catch (error) {
      reportCaughtError("systems/stormTentacle", "attribute A1 hitbox damage", error, { cooldownTicks: 100 });
    }
  }),
);
system.afterEvents.scriptEventReceive.subscribe(
  profileCallback(
    "systems/stormTentacle/event:ScriptEventCommandMessageAfterEventSignal",
    ({ id, message, sourceEntity }) => {
      if (
        typeof __DECAYED_DEVELOPMENT__ !== "undefined" &&
        !__DECAYED_DEVELOPMENT__ &&
        /^(debug|profile_on|profile_off)( |$)/.test(message.trim())
      )
        return;
      if (id === "decayed:storm_giant_tentacles") {
        routeGiantTentacleControl(message, sourceEntity);
        return;
      }
      const forced = /^decayed:tentacle_force_(smack|slam|stab)$/.exec(id);
      if (forced) {
        const token = message.trim().toLowerCase(),
          reply = (text: string) => {
            if (sourceEntity instanceof Player) sourceEntity.sendMessage(text);
            else console.warn(text);
          };
        if (routeGiantTentacleForce(forced[1] as "smack" | "slam" | "stab", token, sourceEntity)) return;
        if (!/^(a[1-5]|all)$/.test(token)) {
          reply("Use a1 through a5, all, lower1 through lower6, giant_left or giant_right.");
          return;
        }
        if (!sourceEntity?.isValid) {
          reply("Forced attack needs a player or Storm execution origin.");
          return;
        }
        const nearby = cache.mainStormDragons.filter(
          (storm) =>
            storm.isValid &&
            stormA1Eligible(storm) &&
            storm.dimension.id === sourceEntity.dimension.id &&
            tentacleDistance(storm.location, sourceEntity.location) <= 160,
        );
        let selected: Entity | undefined = nearby.find((storm) => storm.id === sourceEntity.id);
        if (sourceEntity instanceof Player)
          try {
            selected = (countRuntimeOperation("raycasts"),
            sourceEntity.getEntitiesFromViewDirection({ maxDistance: 160 }))
              .map((hit) => nearby.find((storm) => storm.id === hit.entity.id))
              .find(Boolean);
          } catch {}
        selected ??= nearby.sort(
          (a, b) =>
            tentacleDistance(a.location, sourceEntity.location) -
            tentacleDistance(b.location, sourceEntity.location),
        )[0];
        if (!selected) {
          reply("No eligible Destroyer within 160 blocks in this dimension.");
          return;
        }
        for (const owner of token === "all" ? STORM_A1.owners : [Number(token.slice(1))]) {
          const state = states.get(selected.id + "/" + owner);
          if (
            !state ||
            !stormTentacleVisible(owner, selected.getComponent("minecraft:variant")?.value ?? 0) ||
            stormA1CombatDisabled(selected, owner)
          ) {
            reply("A" + owner + ": inactive or severed.");
            continue;
          }
          try {
            const surface = attackSurface(state, true, forced[1] === "stab"),
              ok =
                !!surface &&
                startOffense(
                  state,
                  forced[1] as "smack" | "slam" | "stab",
                  surface.point,
                  surface.normal,
                  surface.block,
                  true,
                );
            syncAction(state);
            reply(
              "Storm " +
                selected.id +
                " A" +
                owner +
                ": " +
                (ok
                  ? "started " + forced[1]
                  : surface
                    ? state.reason
                    : "no reachable terrain within " + STORM_TENTACLE_COMBAT.terrainDistance + " blocks") +
                ".",
            );
          } catch (error) {
            reply("A" + owner + ": unavailable terrain or entity.");
            reportCaughtError("systems/stormTentacle", "forced attack", error, { cooldownTicks: 100 });
          }
        }
        flushFrames();
        return;
      }

      const selected = /^decayed:storm_tentacle_a([1-5])$/.exec(id);
      if (!selected && id !== "decayed:storm_tentacles") return;
      const selectedOwner = selected ? Number(selected[1]) : 0;
      const rawCommand = message.trim().toLowerCase(),
        command = rawCommand.split(/\s+/)[0] === "profile_on" ? "profile_on" : rawCommand,
        reply = (text: string) => {
          if (sourceEntity instanceof Player) sourceEntity.sendMessage(`[Storm A${selectedOwner}] ` + text);
          else console.warn(`[Storm A${selectedOwner}] ` + text);
        };
      const nearby = cache.mainStormDragons.filter(
        (storm) =>
          storm.isValid &&
          (!sourceEntity ||
            (storm.dimension.id === sourceEntity.dimension.id &&
              tentacleDistance(storm.location, sourceEntity.location) < 160)),
      );
      if (selectedOwner === 0 || command === "overview" || command === "diagnose all") {
        for (const storm of nearby) {
          for (const s of states.values())
            if (s.storm.id === storm.id) {
              s.historyUntil = system.currentTick + 600;
              s.history ??= [];
            }
          const d = stormTentacleOverview(storm);
          reply(
            `A1-A5 active=${d.activeProcedural}; idle=${d.idle}; targets=${d.activeTargets}; grabs=${d.successfulGrabs}; solvesThisTick=${d.solverExecutionsThisTick}; scriptMs=${d.approximateScriptMsThisTick}`,
          );
          console.warn("[Storm tentacles diagnostic] " + JSON.stringify(d));
        }
        return;
      }
      if (command === "test on" || command === "on") {
        STORM_A1.grabOnly = false;
        setStormA1Enabled(true);
        reply(
          `Enabled pursuit and terrain breaching. Eligible Destroyers: ${nearby.filter(stormA1Eligible).length}. Use read for eligibility and FK diagnostics.`,
        );
        return;
      }
      if (command === "test off" || command === "off") {
        setStormA1Enabled(false);
        STORM_A1.grabOnly = false;
        reply("Disabled and released A1 victims.");
        return;
      }
      if (command === "grab only on" || command === "grab only off") {
        STORM_A1.grabOnly = command === "grab only on";
        reply(`Grab-only mode: ${STORM_A1.grabOnly}.`);
        return;
      }
      if (
        ![
          "release",
          "debug",
          "debug on",
          "debug body",
          "debug off",
          "read",
          "diagnose",
          "dump",
          "history",
          "profile_on",
          "profile_off",
          "acquire",
          "grab",
        ].includes(command)
      ) {
        reply(
          "Commands: test on, test off, acquire, grab, read, diagnose, debug, debug body, debug off, release, grab only on/off.",
        );
        return;
      }
      if (!nearby.length) {
        reply(`a1Enabled=${STORM_A1.enabled}; no cached Storm host within 160 blocks in this dimension.`);
        return;
      }
      for (const storm of nearby) {
        const state = states.get(`${storm.id}/${selectedOwner}`);
        if (command === "read") {
          const d = stormA1Diagnostic(storm, selectedOwner),
            target = state ? targetFor(state) : undefined,
            label =
              target instanceof Player
                ? `${target.name} (${target.getGameMode()})`
                : (target?.typeId ?? "none");
          reply(
            `${STORM_A1.enabled ? "ENABLED" : "DISABLED"} / ${d.stormEligible ? "ELIGIBLE" : "INELIGIBLE"}; mode=${d.currentMode}; target=${label}; contact=${d.closestContactDistance?.toFixed(2) ?? "-"}/${d.grabRadius.toFixed(2)}; grip=${target ? tentacleDistance(d.fkGrip, targetPoint(target)).toFixed(2) : "-"}; health=${state?.localHealth ?? "-"}; hits=${state?.hits ?? 0}; reason=${state?.failure ?? d.lastFailureReason}`,
          );
          if (state)
            reply(
              `detected=${state.detectionResult ?? "none"}; acquisition=${state.acquisitionReason ?? "none"}; loss=${state.lossReason ?? "none"}; failedReach=${state.failedReaches ?? 0}; drops=${state.targetDrops ?? 0}; reacquired=${state.reacquisitions ?? 0}; captures=${state.successfulGrabs ?? 0}; solverError=${state.lastSolverResult?.error.toFixed(2) ?? "-"}`,
            );
          if (state?.timeline?.length)
            reply(state.timeline.map((e) => `${e.tick}:${e.detail || e.event}`).join("; "));
        }
        if (command === "profile_on" && state) {
          const threshold = Number(rawCommand.split(/\s+/)[1] ?? 50);
          if (!Number.isFinite(threshold) || threshold < 1 || threshold > 1000) {
            reply("Spike threshold must be 1..1000 ms");
            continue;
          }
          state.profileUntil = state.historyUntil = system.currentTick + 600;
          state.profileThreshold = threshold;
          state.profilePeak = 0;
          reply("Profiling A" + selectedOwner + " for 600 ticks; threshold " + threshold + " ms.");
        }
        if (command === "profile_off" && state) {
          state.profileUntil = state.historyUntil = 0;
          reply("Profiling stopped.");
        }
        if (command === "history" && state) {
          reply(JSON.stringify(state.history ?? []));
        }
        if (command === "diagnose" || command === "dump") {
          if (state) {
            state.historyUntil = system.currentTick + 600;
            state.history ??= [];
          }
          const details = { metrics: STORM_A1_METRICS, ...stormA1Diagnostic(storm, selectedOwner) };
          reply(
            `variant=${details.variant}; phase=${details.phase}; state=${details.currentMode}; target=${state?.target ?? "none"}; HP=${state?.localHealth ?? "-"}; severed=${stormA1Condition(storm, Date.now(), selectedOwner).severed}; regrowth=${stormA1Condition(storm, Date.now(), selectedOwner).remaining}; stretch=${state?.stretch.toFixed(2) ?? "-"}; contact=${details.closestContactDistance?.toFixed(2) ?? "-"}; reason=${details.lastFailureReason}`,
          );
          console.warn(`[Storm A${selectedOwner} diagnostic] ` + JSON.stringify(details));
        }
        if (command === "release" && state) release(state, "manual");
        if (command.startsWith("debug") && state) {
          for (const other of states.values())
            if (other.storm.id === storm.id && other !== state) other.debugUntil = 0;
          state.bodyDebug = command === "debug body";
          reply(
            command === "debug off"
              ? `A${selectedOwner}: debug disabled.`
              : `A${selectedOwner}: ${state.bodyDebug ? "blue protected body core, yellow chain joints" : "blue detection, yellow reach, red capture capsules, green terrain rays"}; 128-particle global cap.`,
          );
          state.debugUntil = command === "debug off" ? 0 : system.currentTick + 1200;
          state.historyUntil = state.debugUntil;
          state.history = command === "debug off" ? undefined : (state.history ?? []);
        }
        if ((command === "acquire" || command === "grab") && state) {
          if (command === "grab" && state.mode !== "holding")
            release(state, "forced validated grab approach");
          state.nextScan = 0;
          if (state.mode === "idle" || state.mode === "recovery") {
            acquire(state);
          }
          reply(
            state.target
              ? `Committed target: ${state.target}.`
              : `No valid unclaimed target inside effective reach ${effectiveReach(state).toFixed(1)}.`,
          );
        }
        if (command !== "read" && !state) reply(JSON.stringify(stormA1Diagnostic(storm, selectedOwner)));
      }
    },
  ),
);
let movementTick = -1;
system.runInterval(
  profileCallback("systems/stormTentacle/runInterval", () => {
    if (movementTick === system.currentTick) return;
    movementTick = system.currentTick;
    runStormA1Anchors();
    runStormA1Control();
    runStormGiantTentacles();
  }),
  1,
);
registerTickTask({
  id: "stormTentacle:A1:debug",
  interval: 10,
  lane: "visual",
  priority: 80,
  enabled: () => STORM_A1.enabled,
  run: () => {
    let budget = 128;
    for (const s of states.values())
      if (s.debugUntil > system.currentTick) {
        const chain = s.chain ?? s.passiveChain ?? fk(s),
          emit = (p: Vector3, color: string) => {
            if (budget <= 0 || !loaded(s.storm, p)) return;
            budget--;
            try {
              s.storm.dimension.spawnParticle("decayed_debug:storm_" + color, p);
            } catch (error) {
              reportCaughtError("systems/stormTentacle", "debug regions", error, { cooldownTicks: 100 });
            }
          };
        if (s.bodyDebug) {
          for (const p of chain.points) emit(p, "yellow");
          for (const p of stormBodyMarkers(chain)) emit(p, "blue");
          continue;
        }
        for (const p of stormSphereMarkers(chain.root, detectionRadius(s))) emit(p, "blue");
        for (const p of stormSphereMarkers(chain.root, effectiveReach(s))) emit(p, "yellow");
        const span = stormCaptureSpan(chain.points.length, gripIndex(s));
        for (let i = span.start; i <= span.end; i++)
          for (const p of stormCapsuleMarkers(
            chain.points[i - 1],
            chain.points[i],
            STORM_A1.attachmentRadius * s.scale,
          ))
            emit(p, "red");
        if (s.combat) {
          if (s.combat.kind === "smack")
            for (let i = STORM_TENTACLE_COMBAT.smackSegmentStart; i < chain.points.length; i++)
              for (const p of stormCapsuleMarkers(
                chain.points[i - 1],
                chain.points[i],
                STORM_TENTACLE_COMBAT.contactRadius * s.scale,
              ))
                emit(p, "red");
          else
            for (const p of stormSphereMarkers(s.combat.point, STORM_TENTACLE_COMBAT.contactRadius * s.scale))
              emit(p, "red");
          emit(offsetAttackPoint(s.combat.point, s.combat.normal, 2), "green");
        }
        for (const probe of s.terrain.probes.slice(-4))
          for (const p of [probe.from, probe.to, probe.hit].filter(Boolean) as Vector3[]) emit(p, "green");
      }
  },
});
onStormReloadCleanup((ids) => {
  for (const state of [...states.values()]) if (ids.has(state.storm.id)) forget(state, "reload");
  for (const id of ids) {
    targetPools.delete(id);
    mobClaims.delete(id);
    retryTargets.delete(id);
  }
});

registerTentacleCandidates(() =>
  [...states.values()].flatMap((s) => {
    try {
      return s.storm.isValid && stormA1Eligible(s.storm) && !stormA1CombatDisabled(s.storm, s.owner)
        ? [
            {
              key: s.key,
              encounter: tentacleEncounter(s.storm),
              dimension: s.storm.dimension.id,
              points: (s.chain ?? s.passiveChain ?? fk(s, STORM_POSE_REST)).points,
            },
          ]
        : [];
    } catch (error) {
      reportCaughtError("tentacleSelection", "sample chain", error, { cooldownTicks: 100 });
      return [];
    }
  }),
);

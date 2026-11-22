import {registerTentacleCandidates,tentacleSelected,tentacleEncounter,readTentacleSelection} from "./stormTentacleSelection.js";
import {devourOwnershipDiagnostics} from "./stormDevourOwnership.js";
import {refreshTentacleWither,tentacleWitherDue} from "./tentacleWither.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isStormRehydrating,onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { sicknessExposure } from "../biology/exposure.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { ButtonState,EntityDamageCause,GameMode,InputButton,Player,system,world } from "@minecraft/server";
import type { Entity,Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { isStormBodyDragon,isStormHostDragon } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleNextTick } from "../core/Scheduler.js";
import { stormTiltFrame } from "../storm_head/orientation.js";
import { awardStormEvolutionPoints } from "../ticking/WitherStormTick_evolution.js";
import { Config } from "../customComponents/config.js";
import { hurtTentacle,readTentacleDamage,reactTentacle,previewTentacleDamage,syncTentaclePresentation,TENTACLE_DAMAGE_METRICS } from "./stormTentacleDamage.js";
import { STORM_GIANT } from "./stormGiantConfig.js";
import { GIANT_REST,GIANT_LOWER_BEND_NAMES,encodeGiantFrame,quantizeGiantPose } from "./stormGiantFrame.js";
import type { GiantPose } from "./stormGiantFrame.js";
import { giantArticulation,giantChainVisible,giantDamageStage,giantSelfPenalty,solveGiant,solveGiantSteps } from "./stormGiantRig.js";
import {advanceGiantSearches,cancelGiantSearches,requestGiantSearch,GIANT_SEARCH_METRICS} from "./stormGiantSearch.js";
import { STORM_GIANT_RIGS } from "./stormGiantRigData.js";
import { STORM_DEVOUR_RIGS } from "./stormDevourRigData.js";
import { STORM_SEVERED_RIGS } from "./stormSeveredRigData.js";
import { isDevourTentacleForm,severedTentacleLane } from "./stormTentacleForms.js";
import { stormBodyPenalty } from "./stormBodyConstraint.js";
import { detectGiantSurface,giantLoaded,giantLocationUnavailable,giantOffset,giantPenetration,giantSurfaceValid,giantSweepClear } from "./stormGiantTerrain.js";
import { expireStormAttackExplosions,safeStormAttackBlock,spawnStormAttackExplosions } from "./stormTentacleCombat.js";
import { runGiantDestruction,STORM_GIANT_EFFECTS } from "./stormGiantImpact.js";
import { sampleStormTerrainTrajectory,stormTerrainExplosionDiagnostic,finishStormGiantTrajectory,stormGiantContactStatus } from "./stormTerrainExplosions.js";
import type { StormAttack,StormAttackSurface } from "./stormTentacleCombat.js";
import { stormCaptureContact,stormSphereMarkers } from "./stormTentacleInteraction.js";
import { clamp,closestTentacleDistalContact,tentacleDistance } from "./proceduralTentacleMath.js";
import { getTentacleActionValues,isTentacleDebugActive,manageTentacle,setTentacleActions,setTentacleFrameBanks,setGiantFramePayload } from "./tentacleControl.js";
import type { TentacleChannel } from "./tentacleControl.js";
import { registerGiantTentacleForce,registerGiantTentacleControl } from "./stormTentacleForce.js";
import { registerStormTentacleReservation,stormTentacleClaimed,stormTentacleMobClaims,stormTentacleVictims } from "./stormTentacleReservations.js";
import { stormInternalTargetReason,STORM_INTERNAL_FAMILIES,STORM_INTERNAL_TYPES } from "./stormTargetEligibility.js";
import { STORM_POSE_PROPERTIES } from "./stormTentaclePose.js";
import { applyTentacleStrike } from "./tentacleStrike.js";
import { renewTentacleGrabShake,tentacleHitParticle } from "./tentacleFeedback.js";
import { TENTACLE_DEFENSE } from "./tentacleDefense.js";
import { giantSmackPlayback,giantSmackTiming } from "./stormGiantSmack.js";
import { GIANT_MOTION,stepGiantMotion } from "./stormGiantTemporal.js";
import { GIANT_DIAGNOSTIC_VERSION,beginGiantProfile,endGiantProfile,giantCount,giantProfile,giantProfileActive,measureGiant,readGiantCosts,readGiantProfile,readGiantSpikes,clearGiantProfile } from "./stormGiantDiagnostics.js";
import { giantBoneTransform,GIANT_BODY_CACHE_METRICS } from "./stormGiantRig.js";
import { DEVOUR_GRAB,devourGrabPose,devourGripClearance } from "./stormDevourGrab.js";
import type { DevourGrabBasis } from "./stormDevourGrab.js";
import {devourStabTerrainContact} from "./stormGiantTerrain.js";
import {devourStabStrength,emitDevourStabImpact} from "./stormDevourStab.js";
import {TENTACLE_PROXIMITY,trackStormTentacleProximity,forgetStormTentacleProximity,pruneStormTentacleProximity,readStormTentacleProximity} from "./stormTentacleProximity.js";
type Chain = ReturnType<typeof giantArticulation>;
import {
  configureGiantContact,
  setGiantContactDebug,
  giantContactDebugEnabled,
  readGiantContactDebug,
  clearGiantContactDebug,
} from "./stormGiantContact.js";
type State = {
  limitedLift?: number;
  limitedGrab?: boolean;
  limitedGoal?: GiantPose;
  limitedPlanAt?: number;
  limitedBasis?: { key: string; poses: DevourGrabBasis[] };
  gripState?: string;
  gripHistory?: { tick: number; state: string; target?: string }[];
  severed?: "left" | "right";
  lastPublicationTick?: number;
  devour: boolean;
  dimensionId: string;
  attackStats?: {
    since: number;
    starts: number;
    completed: number;
    cancelled: number;
    cancelledTicks: number;
    lastStart: number;
    retryGap: number;
    terrainRays: number;
  };
  jointProfile?: "smack" | "slam" | "stab";
  attackSource?: "targeted" | "terrain" | "autonomous";
  autonomous?: { windup: GiantPose; strike: GiantPose; follow: GiantPose; direction: Vector3 };
  nextAutonomous?: number;
  lastAutonomous?: number;
  lastRandom?: number;
  autonomousCount?: number;
  harmlessMisses?: number;
  terrainCollisions?: number;
  entityCollisions?: number;
  stabExtending?: boolean;
  grabWeight?: number;
  extension?: number;
  collisionContact?: unknown;
  terrainCache?: { tick: number; surface?: StormAttackSurface; stab?: StormAttackSurface };
  generation: number;
  velocity: GiantPose;
  tickGap: number;
  updateCount: number;
  stage?: string;
  stageSince?: number;
  solveTick?: number;
  lastBendDirection?: number;
  searchAt?: number;
  failedSince?: number;
  bestError?: number;
  detour?: { point: Vector3; until: number };
  retry?: { target?: string; position?: Vector3; origin?: Vector3; block?: Vector3; until: number };
  lastAttack?: StormAttack;
  lastCompletedAttack?: StormAttack;
  lastCancelledAttack?: StormAttack;
  baseline?: { tick: number; planned?: Chain; live?: Chain };
  jointAngles?: number[][];
  previousJointAngles?: number[][];
  jointVelocity?: number[][];
  largestJointDelta?: number;
  previousPose?: GiantPose;
  key: string;
  storm: Entity;
  owner: number;
  mode: "idle" | "reaching" | "holding" | "attack" | "recovery";
  entered: number;
  tick: number;
  nextScan: number;
  nextAttack: number;
  weight: number;
  extra: number;
  command: GiantPose;
  motion: GiantPose;
  sampled: GiantPose;
  chain?: Chain;
  previous?: Vector3[];
  surface?: StormAttackSurface;
  target?: Entity;
  victim?: Entity;
  attack?: StormAttack;
  effort: number;
  struggle: number;
  jump: boolean;
  nextDamage: number;
  lastAnchor?: Vector3;
  capture?: ReturnType<typeof stormCaptureContact>;
  capturePrevious?: { points: Vector3[]; bounds: ReturnType<Entity["getAABB"]> };
  closing: number;
  reason: string;
  ikError: number;
  collision: string;
  executionMs: number;
  debug: boolean;
  hitbox?: Entity;
  hitTick: number;
  hits: number;
  damage: number;
  plans?: Map<string, { tick: number; result: ReturnType<typeof solveGiant> }>;
  planFrame?: string;
  poseOrigin?: Vector3;
  hitEntities: Set<string>;
};
const states = new Map<string, State>(),
  hitboxes = new Map<string, State>(),
  escaped = new Map<string, number>(),
  contexts = new Map<
    string,
    {
      tick: number;
      origin: Vector3;
      rotation: { x: number; y: number };
      scale: number;
      tilt: ReturnType<typeof stormTiltFrame>;
      growth?: [number, number, number];
      signature: string;
    }
  >();
const proximityStates = new Map<string, { phase: "active" | "draining" | "inactive"; until: number }>(),
  sleepingBodies = new Set<string>();
const proximityMetrics = {
  active: 0,
  inactive: 0,
  draining: 0,
  activations: 0,
  deactivations: 0,
  activeUpdates: 0,
  updatesPerSecond: 0,
  inactiveOwnerTicks: 0,
  scanOpportunitiesAvoided: 0,
  minimumFkPassesAvoided: 0,
  graceUpdates: 0,
  unexpectedInactiveUpdates: 0,
};
let proximityWindow = 0,
  proximityUpdates = 0;
export const STORM_GIANT_METRICS = {
  diagnosticsMs: 0,
  ticks: 0,
  updates: 0,
  solves: 0,
  evaluations: 0,
  rays: 0,
  writes: 0,
  totalMs: 0,
  peakMs: 0,
  duplicateUpdates: 0,
  invalidSolves: 0,
  solverFailures: 0,
  reusedPlans: 0,
  cancellations: 0,
  staleResults: 0,
  discontinuities: 0,
  currentMs: 0,
  maxOwnerMs: 0,
  currentSolvers: 0,
  currentSolverCalls: 0,
  propertySyncMs: 0,
  effectMs: 0,
};
let lastTick = -1,
  debugRemaining = 0;
const bodyService = new Map<string, number>(),
  serviceMetrics = {
    admitted: 0,
    excluded: 0,
    serviced: 0,
    deferred: 0,
    budgetExhaustions: 0,
    maxWaitTicks: 0,
  };
const severedRigs = { left: STORM_SEVERED_RIGS.slice(0, 6), right: STORM_SEVERED_RIGS.slice(6) },
  rigsFor = (storm: Entity) => {
    const lane = severedTentacleLane(storm);
    return lane ? severedRigs[lane] : isDevourTentacleForm(storm) ? STORM_DEVOUR_RIGS : STORM_GIANT_RIGS;
  };
const tentacleHosts = () => [
  ...cache.mainStormDragons,
  ...cache.dragons.filter((storm) => !!severedTentacleLane(storm)),
];
const admitGiantHosts = (candidates: Entity[]) => {
  const hosts = candidates.slice(0, STORM_GIANT.maxStorms),
    ids = new Set(hosts.map((storm) => storm.id));
  for (const storm of candidates)
    if (hosts.length < STORM_GIANT.devourMaxStorms && !ids.has(storm.id) && isDevourTentacleForm(storm)) {
      hosts.push(storm);
      ids.add(storm.id);
    }
  for (const storm of candidates) {
    if (hosts.length >= STORM_GIANT.devourMaxStorms) break;
    if (ids.has(storm.id) || !severedTentacleLane(storm)) continue;
    const owner = hosts.find(
      (host) =>
        host.id === storm.getDynamicProperty("decayed:revive_owner") &&
        isDevourTentacleForm(host) &&
        host.dimension.id === storm.dimension.id,
    );
    if (owner) {
      hosts.push(storm);
      ids.add(storm.id);
    }
  }
  return hosts;
};
const rigIndex = (s: State) =>
    s.owner + (s.severed ? 16 + (s.severed === "right" ? 6 : 0) : s.devour ? 8 : 0),
  rig = (s: State) =>
    (s.severed ? severedRigs[s.severed] : s.devour ? STORM_DEVOUR_RIGS : STORM_GIANT_RIGS)[s.owner],
  playbackTime = (s: State, tick = system.currentTick) =>
    ((tick - 1) % (s.devour || s.severed ? 300 : 280)) / 20,
  profile = (s: State) => (rig(s).side ? STORM_GIANT.side : STORM_GIANT.lower),
  channel = (s: State) => rig(s).channel as TentacleChannel;
export const stormGiantEligible = (storm: Entity) => {
  if (isStormRehydrating(storm)) return false;
  const severed = severedTentacleLane(storm);
  if (
    !STORM_GIANT.enabled ||
    !storm.isValid ||
    !(severed ? isStormBodyDragon(storm) : isStormHostDragon(storm)) ||
    storm.getProperty("decayed:catalyst") ||
    (storm.getComponent("minecraft:skin_id")?.value !== 1 && !isDevourTentacleForm(storm) && !severed) ||
    storm.getComponent("minecraft:is_chested") ||
    Number(storm.getProperty("decayed:death") ?? 0) > 0 ||
    (storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0
  )
    return false;
  const variant = storm.getComponent("minecraft:variant")?.value ?? 0,
    phase = storm.getProperty("decayed:storm_phases"),
    cycle = storm.getProperty("decayed:storm_cycles");
  return (
    (!!severed ||
      isDevourTentacleForm(storm) ||
      (variant >= 7 &&
        variant <= 12 &&
        (phase === "phase5" || phase === "phase5_5") &&
        (cycle === "destroyer" || cycle === "charged"))) &&
    STORM_POSE_PROPERTIES.every((p) => typeof storm.getProperty(p) === "number") &&
    giantLoaded(storm, storm.location)
  );
};
let contextTick: number | undefined;
const context = (s: State) => {
  const tick = contextTick ?? system.currentTick;
  let c = contexts.get(s.storm.id);
  if (c?.tick === tick) return c;
  const storm = s.storm,
    origin = storm.location,
    rotation = storm.getRotation(),
    growth = storm.getProperty("decayed:proc_active")
      ? (["x", "y", "z"].map(
          (axis) => 1 + Number(storm.getProperty("decayed:proc_scale_" + axis) ?? 0) * 0.1,
        ) as [number, number, number])
      : undefined;
  c = {
    tick,
    origin,
    rotation,
    scale: storm.getComponent("minecraft:scale")?.value ?? 1,
    tilt: stormTiltFrame(storm, origin, rotation),
    growth,
    signature: "",
  };
  c.signature = JSON.stringify([origin, rotation, c.scale, c.tilt, growth]);
  contexts.set(storm.id, c);
  return c;
};
const stampAttack = (s: State) => {
  const a = s.attack!;
  s.attackStats ??= {
    since: system.currentTick,
    starts: 0,
    completed: 0,
    cancelled: 0,
    cancelledTicks: 0,
    lastStart: system.currentTick,
    retryGap: 0,
    terrainRays: 0,
  };
  const stats = s.attackStats;
  stats.retryGap = system.currentTick - stats.lastStart;
  stats.lastStart = system.currentTick;
  stats.starts++;
  a.id = s.key + "/" + a.started + "/" + s.generation;
  a.source = s.attackSource;
  a.animationStarted = a.started;
  a.expectedTicks =
    rig(s).side && a.kind === "smack"
      ? giantSmackTiming(rig(s).smack!.animation_length).duration
      : profile(s).windupTicks +
        profile(s).strikeTicks +
        STORM_GIANT.penetrationTicks +
        profile(s).followTicks;
  configureGiantContact(a, rig(s).id, rig(s).joints);
};
const authoredSmack= (s: State, tick?: number) => {
  const attack = s.attack ?? s.lastAttack;
  return giantSmackPlayback(
    attack?.kind === "smack" ? (tick ?? system.currentTick) - attack.started : -1,
    rig(s).smack?.animation_length ?? 1,
  );
};
const fk=(s:State, pose = s.motion, planned = false, lookAhead = 0, c = context(s)): Chain => {
  const key = planned ? "planned" : "live";
  if (!lookAhead && pose === GIANT_REST && s.baseline?.tick === c.tick && s.baseline[key])
    return s.baseline[key]!;
  const chain=measureGiant(s.key,
    planned ? "planningFk" : s.mode === "idle" || s.mode === "recovery" ? "idleFk" : "activeFk",
    () =>
      giantArticulation(
        rigIndex(s),
        c.origin,
        c.rotation,
        c.scale,
        pose,
        {
          time: playbackTime(s, c.tick),
          weight: planned ? 1 : s.weight,
          extra: s.extra,
          growth: c.growth,
          damage: s.damage,
          grab: s.grabWeight ?? 0,
          extension: s.extension ?? 1,
          attack: s.jointProfile,
          ...(lookAhead
            ? giantSmackPlayback(c.tick - s.attack!.started + lookAhead, rig(s).smack!.animation_length)
            : authoredSmack(s, c.tick)),
        },
        c.tilt,
      ),
  );
  if (!lookAhead && pose === GIANT_REST) {
    if (s.baseline?.tick !== c.tick) s.baseline = { tick: c.tick };
    s.baseline[key] = chain;
  }
  return chain;
};
const radius = (s: State) => rig(s).radius * context(s).scale;
const gripRange = (s: State, chain: Chain) =>
  rig(s).terminalGrip
    ? radius(s) + 1.5
    : chain.points
        .slice(-4)
        .reduce((sum, p, i, points) => sum + (i ? tentacleDistance(p, points[i - 1]) : 0), radius(s));
const strikeContact = (
  s: State,
  chain: Chain,
  bounds: ReturnType<Entity["getAABB"]>,
  priorBounds?: ReturnType<Entity["getAABB"]>,
  terminal = false,
  swept = true,
) => {
  let best = {
    swept: false,
    clearance: Infinity,
    distance: Infinity,
    point: chain.tip,
    surface: bounds.center,
    segment: chain.points.length - 1,
  };
  const scale = context(s).scale;
  for (
    let i = terminal ? chain.points.length - 1 : Math.max(2, chain.points.length - 5);
    i < chain.points.length;
    i++
  ) {
    const points = [chain.points[i - 1], chain.points[i]],
      previous =
        swept && s.previous
          ? { points: [s.previous[i - 1], s.previous[i]], bounds: priorBounds ?? bounds }
          : undefined,
      contact = stormCaptureContact(points, bounds, 1, previous, 12),
      clearance = contact.distance - (rig(s).radii[i - 1] ?? rig(s).radius) * scale;
    if (clearance < best.clearance) best = { ...contact, clearance, segment: i };
  }
  return best;
};
const validTarget = (s: State, e: Entity | undefined): e is Entity =>
  !!e?.isValid &&
  e.dimension.id === s.storm.dimension.id &&
  giantLoaded(s.storm, e.location) &&
  !e.hasTag("decayed:tractor_locked") &&
  !stormInternalTargetReason(e, s.storm) &&
  (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
  (!(e instanceof Player) || e.getGameMode() !== GameMode.Spectator);
const claimed = (s: State, e: Entity) =>
  stormTentacleClaimed(stormTentacleVictims, e.id, s.key) ||
  (!(e instanceof Player) && stormTentacleClaimed(stormTentacleMobClaims.get(s.storm.id), e.id, s.key));
const claim = (s: State, e: Entity, holding = false) => {
  if (e instanceof Player || holding || s.devour || s.severed) stormTentacleVictims.set(e.id, s.key);
  else {
    let map = stormTentacleMobClaims.get(s.storm.id);
    if (!map) stormTentacleMobClaims.set(s.storm.id, (map = new Map()));
    map.set(e.id, s.key);
  }
};
const limitedDevour = (s: State) => s.devour && Config.get<boolean>("tentacles.devour_grab.enabled", false);
const proximityBlocked = (s: State) =>
  proximityStates.has(s.key) && proximityStates.get(s.key)!.phase !== "active";
const limitedBasis = (s: State) => {
  const c = context(s),
    key = c.signature + "/" + s.damage + "/" + s.extra;
  if (s.limitedBasis?.key === key) return s.limitedBasis.poses;
  const poses = DEVOUR_GRAB.curls.map((bend) => {
    const center = fk(s, { yaw: 0, pitch: 0, bend }, true).grip,
      yaw = fk(s, { yaw: DEVOUR_GRAB.angle, pitch: 0, bend }, true).grip,
      pitch = fk(s, { yaw: 0, pitch: DEVOUR_GRAB.angle, bend }, true).grip,
      offset = (p: Vector3) => ({ x: p.x - center.x, y: p.y - center.y, z: p.z - center.z });
    return { key, bend, center, yaw: offset(yaw), pitch: offset(pitch) };
  });
  s.limitedBasis = { key, poses };
  return poses;
};
const limitedPose = (s: State, bounds: ReturnType<Entity["getAABB"]>) => {
  let best: { pose: GiantPose; chain: Chain; error: number } | undefined;
  for (const basis of limitedBasis(s)) {
    const pose = devourGrabPose(bounds.center, basis);
    if (!pose) continue;
    const chain = fk(s, pose, true),
      error = devourGripClearance(chain.grip, bounds);
    giantCount(s.key, "limitedPoseEvaluations");
    if (!best || error < best.error) best = { pose, chain, error };
  }
  return best;
};
const limitedTarget = (s: State) =>
  measureGiant(s.key, "limitedScan", () => {
    if (s.owner !== DEVOUR_GRAB.owner) return;
    const bases = limitedBasis(s);
    countRuntimeOperation("entityQueries");
    giantCount(s.key, "limitedQueries");
    const choices = s.storm.dimension
      .getEntities({
        location: bases[0].center,
        maxDistance: DEVOUR_GRAB.volume,
        closest: STORM_GIANT.targetLimit,
        excludeFamilies: [...STORM_INTERNAL_FAMILIES],
        excludeTypes: [...STORM_INTERNAL_TYPES],
      })
      .filter(
        (e) =>
          validTarget(s, e) &&
          !claimed(s, e) &&
          (escaped.get(e.id) ?? 0) <= system.currentTick &&
          !(s.retry?.target === e.id && system.currentTick < s.retry.until) &&
          (!(e instanceof Player) || Config.get<boolean>("tentacles.player_grabbing", true)),
      )
      .filter((target) => bases.some((basis) => devourGrabPose(target.getAABB().center, basis)))
      .sort(
        (a, b) =>
          Number(b instanceof Player) - Number(a instanceof Player) ||
          tentacleDistance(a.getAABB().center, bases[0].center) -
            tentacleDistance(b.getAABB().center, bases[0].center),
      );
    for (const target of choices.slice(0, 3)) {
      const bounds = target.getAABB(),
        plan = limitedPose(s, bounds);
      if (!plan) continue;
      const { pose, chain, error } = plan;
      if (
        error > radius(s) ||
        stormBodyPenalty(chain, fk(s, GIANT_REST, true)) > 0.01 ||
        giantSelfPenalty(chain.points, radius(s)) > 0.01
      )
        continue;
      const clear = giantSweepClear(
        s.storm,
        [chain.root, chain.root, chain.root],
        [chain.root, chain.root, bounds.center],
      );
      STORM_GIANT_METRICS.rays += clear.rays;
      giantCount(s.key, "raycasts", clear.rays);
      if (!clear.clear) continue;
      s.limitedGoal = pose;
      s.limitedGrab = true;
      s.limitedPlanAt = system.currentTick + DEVOUR_GRAB.poseTicks;
      return target;
    }
  });
const actionFor = (s: State) =>
  s.mode === "holding" || s.mode === "reaching"
    ? GIANT_LOWER_BEND_NAMES[Math.round(s.command.bend * 6)]
    : s.mode === "attack"
      ? rig(s).side
        ? s.attack?.kind === "slam"
          ? s.command.bend >= 0.5
            ? "reaching_mid"
            : "reaching_curved"
          : s.attack?.kind === "stab"
            ? s.command.bend >= 0.5
              ? "closing"
              : "piercing"
            : s.command.bend >= 0.5
              ? "windup"
              : "combat"
        : GIANT_LOWER_BEND_NAMES[Math.round(s.command.bend * 6)]
      : "auto";
const syncOwners = (storm: Entity, owners: State[]) => {
  const current = getTentacleActionValues(storm),
    values = {
      holding: 7,
      grab: 3,
      closing: 4,
      windup: 6,
      piercing: 7,
      reaching_mid: 1,
      reaching_curved: 5,
      combat: 2,
      auto: 0,
    },
    changes: Partial<Record<TentacleChannel, ReturnType<typeof actionFor>>> = {};
  for (const s of owners) {
    const action = actionFor(s);
    if (current[rig(s).slot] !== values[action]) {
      changes[channel(s)] = action;
      giantCount(s.key, "actionChanges");
    }
  }
  if (Object.keys(changes).length) {
    setTentacleActions(storm, changes);
    STORM_GIANT_METRICS.writes += new Set(
      owners.filter((s) => channel(s) in changes).map((s) => Math.floor(rig(s).slot / 6)),
    ).size;
  }
};
const sync = (s: State) => syncOwners(s.storm, [s]);
const gripState = (s: State, state: string) => {
  if (s.gripState === state) return;
  s.gripState = state;
  const history = (s.gripHistory ??= []);
  if (history.length === 64) history.shift();
  history.push({ tick: system.currentTick, state, target: s.target?.id });
};
const dropHitbox = (s: State) => {
  if (s.hitbox?.isValid) s.hitbox.remove();
  if (s.hitbox) hitboxes.delete(s.hitbox.id);
  s.hitbox = undefined;
};
const release = (s: State, reason: string) => {
  cancelPlanning(s);
  cancelGiantSearches(s.key);
  planningOwners.delete(s.key);
  planningKinds.delete(s.key);
  dropHitbox(s);
  s.terrainCache = s.detour = undefined;
  s.limitedGrab = false;
  s.limitedGoal = s.limitedBasis = s.limitedPlanAt = s.limitedLift = undefined;
  if (s.mode === "recovery" && !s.target && !s.victim && !s.attack) return;
  gripState(s, "RELEASE");
  if (s.attack) {
    finishStormGiantTrajectory(s.attack);
    s.attack.ended = system.currentTick;
    s.attack.completion =
      reason === "strike recovery" ? "completed" : reason === "strike missed" ? "missed" : "cancelled";
    if (s.attack.completion === "cancelled") {
      s.attack.cancelReason = reason;
      s.lastCancelledAttack = s.attack;
      if (s.attackStats) {
        s.attackStats.cancelled++;
        s.attackStats.cancelledTicks += system.currentTick - s.attack.started;
      }
    } else {
      s.lastCompletedAttack = s.attack;
      if (s.attackStats) s.attackStats.completed++;
    }
  }
  if (s.attack?.committed && reason !== "strike recovery" && reason !== "strike missed") {
    s.attack.cancelledAfterImpact = (s.attack.cancelledAfterImpact ?? 0) + 1;
    giantCount(s.key, "cancelledAfterImpact");
  }
  if (s.attackSource === "autonomous" && s.attack && !s.attack.committed && reason === "strike missed")
    s.harmlessMisses = (s.harmlessMisses ?? 0) + 1;
  s.autonomous = undefined;
  const oldTarget = s.target?.isValid ? s.target : undefined,
    oldBlock = s.attack?.block;
  s.generation++;
  if (s.attack && !s.attack.committed) {
    s.attack.cancelledBeforeImpact = 1;
    STORM_GIANT_METRICS.cancellations++;
    giantCount(s.key, "cancelledAttacks");
  }
  s.retry =
    s.storm.isValid && (oldTarget || oldBlock)
      ? {
          target: oldTarget?.id,
          position: oldTarget && { ...oldTarget.location },
          origin: { ...s.storm.location },
          block: oldBlock && { ...oldBlock },
          until: system.currentTick + (s.devour && reason === "reach made no progress" ? 200 : 100),
        }
      : undefined;
  if (s.victim && ["escaped", "hit escape", "manual"].includes(reason))
    escaped.set(s.victim.id, system.currentTick + 100);
  for (const e of [s.target, s.victim])
    if (e) {
      if (stormTentacleVictims.get(e.id) === s.key) stormTentacleVictims.delete(e.id);
      const map = stormTentacleMobClaims.get(s.storm.id);
      if (map?.get(e.id) === s.key) map.delete(e.id);
      if (map?.size === 0) stormTentacleMobClaims.delete(s.storm.id);
    }
  if (s.victim instanceof Player && s.victim.isValid) s.victim.onScreenDisplay.setActionBar("");
  if (s.attack && !s.attack.committed) {
    s.attack.stage = "cancelled";
    s.attack.failure = reason;
  }
  s.victim = s.target = undefined;
  s.capture = s.capturePrevious = undefined;
  s.lastAnchor = undefined;
  s.effort = s.hits = 0;
  s.struggle = -Infinity;
  s.jump = false;
  s.closing = 0;
  s.reason = reason;
  s.lastAttack = s.attack;
  s.attack = undefined;
  s.plans?.clear();
  s.searchAt = undefined;
  s.failedSince = undefined;
  s.bestError = undefined;
  s.command = { ...s.motion };
  s.sampled = { ...s.motion };
  s.velocity = { ...GIANT_REST };
  s.mode = "recovery";
  s.entered = system.currentTick;
  s.nextScan = Math.max(
    system.currentTick + STORM_GIANT.recoveryTicks,
    rig(s).side && s.lastAttack?.kind === "smack"
      ? s.lastAttack.started + Math.ceil((rig(s).smack?.animation_length ?? 0) * 20)
      : 0,
  );
};
const forget = (s: State, reason: string) => {
  clearGiantContactDebug(s.storm.id);
  proximityStates.delete(s.key);
  sleepingBodies.delete(s.storm.id);
  release(s, reason);
  if (s.hitbox?.isValid) s.hitbox.remove();
  if (s.hitbox) hitboxes.delete(s.hitbox.id);
  registerStormTentacleReservation(s.key);
  if (s.storm.isValid) {
    if (!isTentacleDebugActive(s.storm)) setTentacleActions(s.storm, { [channel(s)]: "auto" });
    manageTentacle(s.storm, channel(s), false);
  }
  states.delete(s.key);
  clearGiantProfile(s.key);
  if (s.storm.isValid && ![...states.values()].some((other) => other.storm.id === s.storm.id))
    for (const [key, value] of [
      ["decayed:tentacle_attack", 0],
      ["decayed:head_skull_shot", 0],
      ["decayed:head_scale", 1],
    ] as const)
      if (s.storm.getProperty(key) !== value)
        (countRuntimeOperation("propertyWrites"), s.storm.setProperty(key, value));
};
const planningOwners = new Set<string>();
const planningKinds = new Map<string, StormAttack["kind"]>();
const planningQueue: State[] = [],
  queuedPlanning = new Map<State, number>();
const planningMetrics = {
  pending: 0,
  serviced: 0,
  lastMs: 0,
  maxMs: 0,
  maxWaitTicks: 0,
  budgetExhaustions: 0,
};
export const readStormGiantPlanning = () => ({ ...planningMetrics, pending: planningQueue.length });
const cancelPlanning = (s: State) => {
  if (!queuedPlanning.delete(s)) return;
  const index = planningQueue.indexOf(s);
  if (index >= 0) planningQueue.splice(index, 1);
};
const solve = (
  s: State,
  point: Vector3,
  tipOnly = true,
  bend?: number,
  tracking = false,
  deferred = true,
): ReturnType<typeof solveGiant> & { pending?: boolean } => {
  // Destroyer side preparation retains its immediate authored attack contract.
  if (deferred && (s.devour || s.severed || (!rig(s).side && (s.mode === "idle" || s.mode === "recovery")))) {
    const c = context(s),
      index = rigIndex(s),
      generation = s.generation,
      mode = s.mode,
      play = {
        time: playbackTime(s, c.tick),
        weight: 1,
        extra: s.extra,
        growth: c.growth,
        damage: s.damage,
        grab: s.grabWeight ?? 0,
        extension: s.extension ?? 1,
        attack: s.jointProfile,
        ...authoredSmack(s, c.tick),
      },
      key = s.key + "/" + (s.jointProfile ?? "idle") + "/" + tipOnly + "/" + bend + "/" + tracking;
    const result = requestGiantSearch(
      key,
      s.key,
      point,
      system.currentTick,
      () =>
        states.get(s.key) === s &&
        s.storm.isValid &&
        s.generation === generation &&
        s.mode === mode &&
        s.damage === play.damage,
      () => {
        s.solveTick = system.currentTick;
        STORM_GIANT_METRICS.solves++;
        let samples = 0;
        return solveGiantSteps(
          index,
          { ...point },
          { ...(rig(s).terminalGrip ? s.motion : s.command) },
          (pose) => {
            s.solveTick = system.currentTick;
            if (samples++) {
              STORM_GIANT_METRICS.evaluations++;
              giantCount(s.key, "ikEvaluations");
            }
            giantCount(s.key, "searchFkEvaluations");
            return measureGiant(s.key, "searchFk", () =>
              giantArticulation(index, c.origin, c.rotation, c.scale, pose, play, c.tilt),
            );
          },
          tipOnly,
          tracking ? STORM_GIANT.trackingSteps : STORM_GIANT.solveSteps,
          bend,
        );
      },
      tracking || s.mode === "reaching",
    );
    if (!result) {
      planningOwners.add(s.key);
      return {
        pose: { ...s.command },
        error: Infinity,
        score: Infinity,
        valid: false,
        evaluations: 0,
        iterations: 0,
        pending: true,
      };
    }
    // Search snapshots can span ticks; validate the result against the current body and target.
    const chain = fk(s, result.pose, true, tracking && rig(s).side && s.attack?.kind === "smack" ? 3 : 0, c),
      baseline = fk(s, GIANT_REST, true),
      error =
        tipOnly || rig(s).terminalGrip
          ? tentacleDistance(chain.tip, point)
          : closestTentacleDistalContact(chain.points, point, Math.max(2, chain.points.length - 5)).distance,
      valid =
        result.valid &&
        Number.isFinite(error) &&
        stormBodyPenalty(chain, baseline) <= 0.01 &&
        giantSelfPenalty(chain.points, radius(s)) <=
          (rig(s).side ? giantSelfPenalty(baseline.points, radius(s)) : 0) + 0.01;
    s.ikError = error;
    return {
      ...result,
      error,
      score: valid
        ? error + Math.abs(result.pose.bend - s.command.bend) * (rig(s).terminalGrip ? 5 : 2)
        : Infinity,
      valid,
    };
  }
  const c = context(s),
    frame =
      c.signature +
      "/" +
      (s.severed ? playbackTime(s, c.tick) : 0) +
      "/" +
      (rig(s).attachment55 ? s.extra : 0) +
      "/" +
      s.damage +
      "/" +
      (s.jointProfile ?? "idle") +
      "/" +
      (s.extension ?? 1) +
      "/" +
      (s.grabWeight ?? 0) +
      "/" +
      JSON.stringify(authoredSmack(s));
  if (s.planFrame !== frame) {
    s.planFrame = frame;
    s.plans = new Map();
  }
  if (!tipOnly && bend === undefined && s.mode === "reaching") {
    if (s.searchAt === undefined || (system.currentTick >= s.searchAt && s.ikError > radius(s) + 1))
      s.searchAt = system.currentTick + 20;
    else {
      bend = s.command.bend;
      tracking = true;
    }
  }
  const key = JSON.stringify([point, tipOnly, bend, tracking]),
    cached = s.plans?.get(key);
  if (
    cached &&
    system.currentTick - cached.tick <
      (!cached.result.valid
        ? 20
        : cached.result.error < radius(s) + 1
          ? Infinity
          : s.failedSince !== undefined
            ? 5
            : 0)
  ) {
    s.ikError = cached.result.error;
    STORM_GIANT_METRICS.reusedPlans++;
    giantCount(s.key, "reusedPlans");
    return cached.result;
  }
  s.solveTick = system.currentTick;
  STORM_GIANT_METRICS.solves++;
  const result = measureGiant(s.key, "ik", () =>
    solveGiant(rigIndex(s),point,
      rig(s).terminalGrip ? s.motion : s.command,
      (p) => fk(s, p, true, tracking && rig(s).side && s.attack?.kind === "smack" ? 3 : 0, c),
      tipOnly,
      tracking ? STORM_GIANT.trackingSteps : STORM_GIANT.solveSteps,
      bend,
    ),
  );
  STORM_GIANT_METRICS.evaluations += result.evaluations;
  giantCount(s.key, "ikEvaluations", result.evaluations);
  giantCount(s.key, "ikIterations", result.iterations);
  s.ikError = result.error;
  if (!Number.isFinite(result.error) || !Object.values(result.pose).every(Number.isFinite)) {
    STORM_GIANT_METRICS.invalidSolves++;
    giantCount(s.key, "invalidSolves");
    result.pose = { ...s.command };
    result.valid = false;
  }
  if (!result.valid) {
    STORM_GIANT_METRICS.solverFailures++;
    giantCount(s.key, "solverFailures");
  }
  if ((s.plans?.size ?? 0) >= 3) s.plans?.clear();
  s.plans?.set(key, { tick: system.currentTick, result });
  return result;
};
const surface = (s: State, stab = false) => {
  if (s.terrainCache?.tick === system.currentTick)
    return (s.surface = (stab ? s.terrainCache.stab : s.terrainCache.surface) ?? s.terrainCache.surface);
  const chain = s.chain ?? fk(s),
    range = rig(s).side
      ? Math.min(
          128,
          chain.points.slice(1).reduce((sum, p, i) => sum + tentacleDistance(p, chain.points[i]), 0),
        )
      : STORM_GIANT.terrainDistance,
    workspace = rig(s).side
      ? fk(s, { yaw: s.command.yaw, pitch: s.owner === 6 ? -60 : 60, bend: 0 }, true)
      : undefined,
    paths = workspace
      ? workspace.points
          .slice(-4)
          .slice(1)
          .map((p, i) => [workspace.points[workspace.points.length - 4 + i], p] as [Vector3, Vector3])
      : undefined,
    probe = workspace?.tip,
    origins = probe
      ? [
          chain.tip,
          { ...probe, y: Math.min(s.storm.dimension.heightRange.max - 0.01, probe.y + range * 0.25) },
          chain.points[Math.floor(chain.points.length / 2)],
        ]
      : undefined,
    result = measureGiant(s.key, "terrain", () =>
      detectGiantSurface(
        s.storm,
        chain.points,
        s.surface,
        stab,
        STORM_GIANT.surfaceHysteresis,
        range,
        origins,
        paths,
      ),
    );
  STORM_GIANT_METRICS.rays += result.rays;
  giantCount(s.key, "raycasts", result.rays);
  if (s.attackStats) s.attackStats.terrainRays += result.rays;
  s.terrainCache = { tick: system.currentTick, surface: result.surface, stab: result.stabSurface };
  return (s.surface = result.surface);
};
const freeSurface = (s: State, p: Vector3) =>
  !rig(s).side ||
  ![...states.values()].some(
    (other) =>
      other !== s &&
      other.storm.id === s.storm.id &&
      rig(other).side &&
      other.mode === "attack" &&
      other.attack &&
      tentacleDistance(other.attack.point, p) < Math.max(4, radius(s) * 4),
  );
const startAttack = (s: State, kind: StormAttack["kind"], hit: StormAttackSurface, forced = false) => {
  if (proximityBlocked(s)) return false;
  if (
    s.severed ||
    (!forced &&
      s.retry?.block &&
      system.currentTick < s.retry.until &&
      tentacleDistance(s.retry.block, hit.block) < 1) ||
    s.victim ||
    s.mode === "attack" ||
    (kind === "stab" && Config.get<boolean>("tentacles.contact.enabled", true) === false) ||
    !giantChainVisible(rigIndex(s), s.damage) ||
    !giantSurfaceValid(s.storm, hit) ||
    !freeSurface(s, hit.point) ||
    (!forced && system.currentTick < s.nextAttack)
  )
    return false;
  const chain = s.devour && rig(s).side && kind === "stab" ? fk(s, GIANT_REST, true) : (s.chain ?? fk(s)),
    cfg = profile(s),
    priorProfile = s.jointProfile;
  s.jointProfile = kind;
  s.baseline = undefined;
  s.nextAttack = system.currentTick + 40;
  const length = chain.points.slice(1).reduce((sum, p, i) => sum + tentacleDistance(p, chain.points[i]), 0);
  if (
    tentacleDistance(
      chain.root,
      kind === "stab" ? giantOffset(hit.point, hit.normal, -cfg.penetration) : hit.point,
    ) >
    length + radius(s)
  ) {
    s.reason = "terrain beyond physical chain reach";
    s.jointProfile = priorProfile;
    s.baseline = undefined;
    return false;
  }
  const strikePoint =
      kind === "stab"
        ? giantOffset(hit.point, hit.normal, -cfg.penetration)
        : giantOffset(hit.point, hit.normal, radius(s) * 0.5),
    windupPoint =
      kind === "smack"
        ? { x: hit.point.x + hit.normal.z * 8, y: hit.point.y + 4, z: hit.point.z - hit.normal.x * 8 }
        : giantOffset(hit.point, hit.normal, rig(s).side ? 10 : 5),
    strike = solve(s, strikePoint, kind === "stab", rig(s).side ? 0 : undefined, false, !forced),
    windup =
      rig(s).side && kind === "smack"
        ? { pose: { ...GIANT_REST }, valid: true, error: 0 }
        : solve(s, windupPoint, true, rig(s).side ? 1 : 1 / 3, false, !forced);
  if (strike.pending || ("pending" in windup && windup.pending)) {
    planningKinds.set(s.key, kind);
    s.nextScan = system.currentTick + 1;
    s.nextAttack = system.currentTick;
    s.jointProfile = priorProfile;
    s.baseline = undefined;
    return false;
  }
  planningKinds.delete(s.key);
  const baseline = fk(s, GIANT_REST, true),
    windupChain = fk(s, windup.pose, true),
    strikeChain = fk(s, strike.pose, true);
  if (
    !strike.valid ||
    !windup.valid ||
    strike.error > radius(s) * 2 + 1 ||
    stormBodyPenalty(windupChain, baseline) > 0.01 ||
    stormBodyPenalty(strikeChain, baseline) > 0.01 ||
    giantSelfPenalty(windupChain.points, radius(s)) > 0.01 ||
    giantSelfPenalty(strikeChain.points, radius(s)) > 0.01
  ) {
    s.reason = "IK target unreachable or constrained";
    s.jointProfile = priorProfile;
    s.baseline = undefined;
    return false;
  }
  if (s.target) release(s, "environmental attack preempted reach");
  if (!rig(s).side && kind === "stab") {
    const previous = s.extension;
    s.extension = 1;
    const base = fk(s, strike.pose, true);
    s.extension = 1.1;
    const extended = fk(s, strike.pose, true);
    s.extension = previous;
    s.stabExtending =
      (extended.tip.x - base.tip.x) * hit.normal.x +
        (extended.tip.y - base.tip.y) * hit.normal.y +
        (extended.tip.z - base.tip.z) * hit.normal.z <
      -0.02;
  }
  const normal = { ...hit.normal };
  s.attack = {
    kind,
    stage: "preparing",
    started: system.currentTick,
    dimension: s.storm.dimension.id,
    point: { ...hit.point },
    normal,
    block: { ...hit.block },
    blockType: (countRuntimeOperation("blockQueries"), s.storm.dimension.getBlock(hit.block))?.typeId,
    origin: { ...s.storm.location },
    rotation: s.storm.getRotation(),
    windup: { ...windup.pose, curl: windup.pose.bend, extension: 1 },
    strike: { ...strike.pose, curl: strike.pose.bend, extension: 1 },
    solverError: strike.error,
    impactValid: false,
    explosionsRequested: 0,
    explosionsSpawned: 0,
    explosionsCompleted: 0,
    growthAwarded: 0,
    executionMs: 0,
    committed: false,
  };
  s.attackSource = "terrain";
  stampAttack(s);
  s.autonomous = undefined;
  s.surface = hit;
  s.target = undefined;
  s.mode = "attack";
  s.entered = system.currentTick;
  s.hitEntities.clear();
  s.reason = (forced ? "forced " : "") + kind;
  s.nextAttack =
    system.currentTick +
    Math.ceil(cfg.cooldownTicks * (rig(s).side ? STORM_GIANT.side.attackIntervalMultiplier : 1));
  return true;
};
const attackPose = (p: StormAttack["windup"]): GiantPose => ({ yaw: p.yaw, pitch: p.pitch, bend: p.curl });
const startEntitySmack = (s: State, target: Entity, forced = false) => {
  if (proximityBlocked(s)) return false;
  if (
    s.victim ||
    s.mode === "attack" ||
    !giantChainVisible(rigIndex(s), s.damage) ||
    !validTarget(s, target) ||
    claimed(s, target) ||
    (!forced && system.currentTick < s.nextAttack)
  )
    return false;
  const chain = s.chain ?? fk(s),
    point = target.getAABB().center,
    cfg = profile(s);
  if (
    closestTentacleDistalContact(chain.points, point, chain.points.length - 5).distance >
    STORM_GIANT.terrainDistance
  )
    return false;
  const priorProfile = s.jointProfile;
  s.jointProfile = "smack";
  s.baseline = undefined;
  const result = solve(s, point, false, 0, false, !forced);
  if (result.pending) {
    s.nextScan = system.currentTick + 1;
    s.jointProfile = priorProfile;
    s.baseline = undefined;
    return false;
  }
  if (!result.valid || result.score > radius(s) * 2 + 1) {
    s.jointProfile = priorProfile;
    s.baseline = undefined;
    return false;
  }
  if (s.target) release(s, "smack preempted reach");
  s.target = target;
  s.surface = undefined;
  let windup = quantizeGiantPose({
    yaw: result.pose.yaw + (s.owner % 2 ? 15 : -15),
    pitch: result.pose.pitch - 12,
    bend: rig(s).side ? 1 : 1 / 3,
  });
  const windupChain = fk(s, windup, true);
  if (
    stormBodyPenalty(windupChain, fk(s, GIANT_REST, true)) > 0.01 ||
    giantSelfPenalty(windupChain.points, radius(s)) > 0.01
  )
    windup = { ...result.pose };
  s.attack = {
    kind: "smack",
    stage: "preparing",
    started: system.currentTick,
    dimension: s.storm.dimension.id,
    point: { ...point },
    normal: { x: 0, y: 1, z: 0 },
    origin: { ...s.storm.location },
    rotation: s.storm.getRotation(),
    windup: { ...windup, curl: windup.bend, extension: 1 },
    strike: { ...result.pose, curl: 0, extension: 1 },
    solverError: result.error,
    impactValid: false,
    explosionsRequested: 0,
    explosionsSpawned: 0,
    explosionsCompleted: 0,
    growthAwarded: 0,
    executionMs: 0,
    committed: false,
  };
  s.hitEntities.clear();
  s.mode = "attack";
  s.entered = system.currentTick;
  s.nextAttack =
    system.currentTick +
    Math.ceil(cfg.cooldownTicks * (rig(s).side ? STORM_GIANT.side.attackIntervalMultiplier : 1));
  s.attackSource = "targeted";
  stampAttack(s);
  s.autonomous = undefined;
  s.reason = "entity smack";
  return true;
};
const autonomousTimer = (s: State) => {
  const cfg = STORM_GIANT.side;
  s.lastRandom = Math.random();
  s.nextAutonomous =
    system.currentTick +
    Math.ceil(
      (cfg.autonomousMinTicks +
        Math.floor(s.lastRandom * (cfg.autonomousMaxTicks - cfg.autonomousMinTicks + 1))) *
        cfg.attackIntervalMultiplier,
    );
};
const startAutonomousSmack = (s: State, forced = false) => {
  if (!rig(s).side) {
    s.reason = "random smack requires giant_left or giant_right";
    return false;
  }
  if (s.mode !== "idle" || s.attack || s.victim) {
    s.reason = "random smack requires idle; current mode " + s.mode;
    return false;
  }
  if (!giantChainVisible(rigIndex(s), s.damage)) {
    s.reason = "damaged attacking segments hidden";
    return false;
  }
  if (!forced && (system.currentTick < s.nextAttack || system.currentTick < (s.nextAutonomous ?? Infinity)))
    return false;
  autonomousTimer(s);
  const priorProfile = s.jointProfile;
  s.jointProfile = "smack";
  s.baseline = undefined;
  const baseline = fk(s, GIANT_REST, true),
    sign = s.owner === 6 ? 1 : -1,
    cfg = STORM_GIANT.side,
    yaw = (Math.random() - 0.5) * 2 * cfg.autonomousYawRange,
    pitch = (Math.random() - 0.5) * 2 * cfg.autonomousPitchRange,
    sweep = cfg.autonomousSweepMin + Math.random() * (cfg.autonomousSweepMax - cfg.autonomousSweepMin),
    lift = cfg.autonomousLiftMin + Math.random() * (cfg.autonomousLiftMax - cfg.autonomousLiftMin),
    followScale =
      cfg.autonomousFollowMin + Math.random() * (cfg.autonomousFollowMax - cfg.autonomousFollowMin),
    windup = quantizeGiantPose({ yaw: yaw - (sign * sweep) / 2, pitch: pitch - lift, bend: 1 }, true),
    strike = quantizeGiantPose({ yaw: yaw + (sign * sweep) / 2, pitch: pitch + lift, bend: 0 }, true),
    follow = quantizeGiantPose(
      { yaw: yaw + (sign * sweep * followScale) / 2, pitch: pitch + lift * followScale, bend: 1 },
      true,
    );
  const chains = [windup, strike, follow].map((p) => fk(s, p, true));
  if (
    chains.some(
      (chain) => stormBodyPenalty(chain, baseline) > 0.01 || giantSelfPenalty(chain.points, radius(s)) > 0.01,
    )
  ) {
    s.reason = "autonomous sweep constrained; retry timer retained";
    s.jointProfile = priorProfile;
    s.baseline = undefined;
    return false;
  }
  const tip = chains[1].tip,
    root = chains[1].root,
    length = tentacleDistance(root, tip) || 1,
    direction = { x: (tip.x - root.x) / length, y: (tip.y - root.y) / length, z: (tip.z - root.z) / length };
  s.attack = {
    kind: "smack",
    stage: "preparing",
    started: system.currentTick,
    dimension: s.storm.dimension.id,
    point: { ...tip },
    normal: { x: 0, y: 1, z: 0 },
    origin: { ...s.storm.location },
    rotation: s.storm.getRotation(),
    windup: { ...windup, curl: windup.bend, extension: 1 },
    strike: { ...strike, curl: strike.bend, extension: 1 },
    solverError: 0,
    impactValid: false,
    explosionsRequested: 0,
    explosionsSpawned: 0,
    explosionsCompleted: 0,
    growthAwarded: 0,
    executionMs: 0,
    committed: false,
  };
  s.autonomous = { windup, strike, follow, direction };
  s.attackSource = "autonomous";
  stampAttack(s);
  s.lastAutonomous = system.currentTick;
  s.autonomousCount = (s.autonomousCount ?? 0) + 1;
  s.surface = s.target = undefined;
  s.hitEntities.clear();
  s.mode = "attack";
  s.entered = system.currentTick;
  s.nextAttack = system.currentTick + STORM_GIANT.side.autonomousRecoveryTicks;
  s.reason = "autonomous targetless smack";
  return true;
};
const smackImpact = (s: State, point: Vector3, normal: Vector3, terrain: boolean, chain: Chain) => {
  const a = s.attack!,
    cfg = STORM_GIANT.side,
    age = system.currentTick - a.started,
    end = a.expectedTicks ?? giantSmackTiming(rig(s).smack!.animation_length).duration;
  const rejected = age < cfg.windupTicks ? "windup" : age > end ? "finished" : undefined;
  if (rejected) {
    a.rejections ??= {};
    a.rejections[rejected] = (a.rejections[rejected] ?? 0) + 1;
    return false;
  }
  a.point = { ...point };
  a.normal = { ...normal };
  a.impactValid = true;
  a.contactTick = system.currentTick;
  const allowed = () =>
    stormGiantEligible(s.storm) &&
    s.devour === isDevourTentacleForm(s.storm) &&
    giantChainVisible(rigIndex(s), readTentacleDamage(s.storm, s.owner).effective);
  if (
    !measureGiant(s.key, "explosion", () =>
      spawnStormAttackExplosions(
        s.storm,
        a,
        allowed,
        () => 0,
        () => true,
        { settled: true, separation: cfg.explosionSeparation, offset: cfg.explosionOffset, repeat: true },
      ),
    )
  )
    return false;
  a.smackContacts ??= [];
  a.smackContacts.push({ tick: system.currentTick, point: { ...point }, terrain });
  a.physicalContacts = (a.physicalContacts ?? 0) + 1;
  STORM_GIANT_EFFECTS.contacts++;
  a.stage = "impact";
  return true;
};
const impact = (s: State, chain: Chain, physical?: ReturnType<typeof devourStabTerrainContact>) => {
  if (physical) {
    if (!physical.destructible || s.attack!.committed) return false;
    s.surface = physical;
    s.attack!.point = { ...physical.point };
    s.attack!.normal = { ...physical.normal };
    s.attack!.block = { ...physical.block };
    s.attack!.blockType = physical.blockType;
  }
  const attack = s.attack!,
    hit = s.surface!,
    cfg = profile(s),
    r = radius(s),
    bounds = { center: hit.point, extent: { x: 0, y: 0, z: 0 } },
    contact = strikeContact(s, chain, bounds),
    depth = giantPenetration(chain.tip, hit);
  if (
    attack.committed ||
    (attack.kind !== "stab" && contact.clearance > 0 && !(attack.kind === "smack" && s.collisionContact)) ||
    (attack.kind === "stab" && !physical && (depth.depth < cfg.penetration * 0.6 || depth.lateral > r)) ||
    !giantSurfaceValid(s.storm, hit)
  )
    return false;
  if (physical)
    attack.devourStab = {
      strength: devourStabStrength(physical.speed, r),
      speed: physical.speed,
      recoil: { ...s.motion },
    };
  attack.terrainCollisions = (attack.terrainCollisions ?? 0) + 1;
  if (rig(s).side && attack.kind === "smack") return smackImpact(s, hit.point, hit.normal, true, chain);
  attack.tipPosition = { ...chain.tip };
  attack.penetration = Math.max(0, depth.depth);
  attack.impactValid = true;
  attack.contactTick = system.currentTick;
  const protectedTarget = (entity: Entity) =>
    stormTentacleVictims.has(entity.id) || stormInternalTargetReason(entity, s.storm) !== undefined;
  if (!attack.physicalContacts) {
    attack.physicalContacts = 1;
    STORM_GIANT_EFFECTS.contacts++;
    giantCount(s.key, "physicalContacts");
  }
  const allowed = () =>
    stormGiantEligible(s.storm) &&
    s.devour === isDevourTentacleForm(s.storm) &&
    s.storm.dimension.id === attack.dimension &&
    giantChainVisible(
      rigIndex(s),
      giantDamageStage(s.storm.getComponent("minecraft:health")?.currentValue ?? 0),
    );
  if (
    !measureGiant(s.key, "explosion", () =>
      spawnStormAttackExplosions(
        s.storm,
        attack,
        allowed,
        () => awardStormEvolutionPoints(s.storm, 100),
        protectedTarget,
        { settled: true, separation: cfg.explosionSeparation, offset: cfg.explosionOffset },
      ),
    )
  ) {
    s.reason = attack.failure ?? "impact effect disabled";
    return false;
  }
  if (attack.kind === "stab" && !physical)
    sampleStormTerrainTrajectory(
      s.storm.id,
      s.storm.dimension,
      attack,
      s.previous,
      chain.points,
      r,
      chain.body,
    );
  if (physical) emitDevourStabImpact(s.storm.dimension, attack);

  for (const e of (countRuntimeOperation("entityQueries"),
  s.storm.dimension.getEntities({
    location: hit.point,
    maxDistance: physical ? 3.5 : r + 4,
    closest: STORM_GIANT.targetLimit,
    excludeFamilies: [...STORM_INTERNAL_FAMILIES],
    excludeTypes: [...STORM_INTERNAL_TYPES],
  }))) {
    if (!validTarget(s, e) || protectedTarget(e) || s.hitEntities.has(e.id)) continue;
    const bounds = e.getAABB(),
      distance = devourGripClearance(hit.point, bounds);
    if (physical ? distance > 3.5 : strikeContact(s, chain, bounds).clearance > 0) continue;
    const falloff = physical ? Math.max(0.15, 1 - distance / 3.5) : 1;
    applyTentacleStrike(
      s.storm,
      e,
      (attack.kind === "smack" ? cfg.smackDamage : cfg.slamDamage) * falloff,
      cfg.knockback * falloff,
      false,
      hit.point,
    );
    s.hitEntities.add(e.id);
  }
  attack.stage = "impact";
  s.reason = "validated physical impact";
  return true;
};
const updateAttack = (s: State) => {
  const a = s.attack!,
    cfg = profile(s),
    age = system.currentTick - a.started,
    hit = s.surface,
    sideSmack = rig(s).side && a.kind === "smack",
    end =
      a.expectedTicks ??
      (sideSmack
        ? giantSmackTiming(rig(s).smack!.animation_length).duration
        : cfg.windupTicks + cfg.strikeTicks + STORM_GIANT.penetrationTicks + cfg.followTicks),
    strikeEnd = sideSmack ? end : end - cfg.followTicks;
  if (
    !sideSmack &&
    (a.block
      ? !hit || (!giantSurfaceValid(s.storm, hit) && !a.committed)
      : !s.autonomous && !validTarget(s, s.target))
  ) {
    release(s, "surface or target unavailable");
    return;
  }
  if (s.poseOrigin && tentacleDistance(s.poseOrigin, s.storm.location) > 24) {
    release(s, "discontinuous storm movement");
    return;
  }
  const devourStab = s.devour && rig(s).side && a.kind === "stab";
  if (a.devourStab) {
    const elapsed = system.currentTick - a.contactTick!;
    s.command = elapsed < 3 ? quantizeGiantPose(a.devourStab.recoil, true) : attackPose(a.windup);
    if (elapsed >= 8 && !a.devourStab.retracted) {
      a.devourStab.retracted = true;
      emitDevourStabImpact(s.storm.dimension, a, true);
    }
    if (elapsed >= 16) release(s, "strike recovery");
    return;
  }
  if (
    a.block &&
    !a.committed &&
    s.chain &&
    !devourStab &&
    (!sideSmack || (age >= cfg.windupTicks && age < strikeEnd))
  )
    impact(s, s.chain);
  if (age < cfg.windupTicks) {
    s.command = sideSmack ? { yaw: 0, pitch: 0, bend: 1 } : attackPose(a.windup);
    return;
  }
  if (age < strikeEnd || (sideSmack && age === end)) {
    a.stage = a.committed ? "impact" : "extending";
    if (sideSmack) {
      const point = a.block ? hit?.point : validTarget(s, s.target) ? s.target.getAABB().center : undefined;
      if (point && s.solveTick !== system.currentTick) {
        const result = solve(s, point, false, 0, true);
        if (result.valid) {
          s.command = result.pose;
          a.solverError = result.error;
        } else s.reason = "authored strike alignment constrained; previous pose retained";
      } else if (!point)
        s.command = s.autonomous && age >= end - cfg.followTicks ? s.autonomous.follow : attackPose(a.strike);
    } else {
      const target = a.block
          ? a.kind === "stab"
            ? giantOffset(hit!.point, hit!.normal, -cfg.penetration)
            : giantOffset(hit!.point, hit!.normal, radius(s) * 0.5)
          : s.target!.getAABB().center,
        result = solve(s, target, a.kind === "stab", a.strike.curl, true);
      if (!result.pending) {
        if (!result.valid) {
          release(s, "invalid strike solve");
          return;
        }
        s.command = result.pose;
        a.solverError = result.error;
      }
      if (a.block && !a.committed && !devourStab) impact(s, s.chain ?? fk(s));
    }
    if (devourStab && !a.committed) {
      const chain = s.chain ?? fk(s),
        previous = s.previous?.[s.previous.length - 1] ?? chain.tip,
        span = tentacleDistance(previous, chain.tip),
        center = {
          x: (previous.x + chain.tip.x) / 2,
          y: (previous.y + chain.tip.y) / 2,
          z: (previous.z + chain.tip.z) / 2,
        };
      for (const e of (countRuntimeOperation("entityQueries"),
      s.storm.dimension.getEntities({
        location: center,
        maxDistance: Math.min(32, span / 2 + radius(s) + 4),
        closest: STORM_GIANT.targetLimit,
        excludeFamilies: [...STORM_INTERNAL_FAMILIES],
        excludeTypes: [...STORM_INTERNAL_TYPES],
      }))) {
        if (!validTarget(s, e) || s.hitEntities.has(e.id) || claimed(s, e)) continue;
        const contact = strikeContact(s, chain, e.getAABB(), undefined, true);
        if (contact.clearance > 0) continue;
        applyTentacleStrike(s.storm, e, cfg.slamDamage, cfg.knockback, false, previous);
        s.hitEntities.add(e.id);
        a.point = { ...contact.surface };
        a.normal = { x: 0, y: 1, z: 0 };
        a.blockType = undefined;
        a.devourStab = {
          strength: devourStabStrength(span, radius(s)),
          speed: span,
          recoil: { ...s.motion },
        };
        a.physicalContacts = (a.physicalContacts ?? 0) + 1;
        a.entityCollisions = (a.entityCollisions ?? 0) + 1;
        a.committed = a.impactValid = true;
        a.contactTick = system.currentTick;
        a.stage = "impact";
        emitDevourStabImpact(s.storm.dimension, a);
        s.reason = "validated Devour stab entity impact";
        break;
      }
    }
    if (a.kind === "smack") {
      const chain = s.chain ?? fk(s),
        length = chain.points
          .slice(-5)
          .reduce((sum, p, i, points) => sum + (i ? tentacleDistance(p, points[i - 1]) : 0), 0);
      for (const e of (countRuntimeOperation("entityQueries"),
      s.storm.dimension.getEntities({
        location: chain.tip,
        maxDistance: length + radius(s) + 4,
        closest: STORM_GIANT.targetLimit,
        excludeFamilies: [...STORM_INTERNAL_FAMILIES],
        excludeTypes: [...STORM_INTERNAL_TYPES],
      }))) {
        if (!validTarget(s, e) || s.hitEntities.has(e.id) || claimed(s, e)) continue;
        const contact = measureGiant(s.key, "entityCollision", () => strikeContact(s, chain, e.getAABB()));
        if (contact.clearance <= 0) {
          applyTentacleStrike(s.storm, e, cfg.smackDamage, cfg.knockback, false, contact.point);
          s.hitEntities.add(e.id);
          s.entityCollisions = (s.entityCollisions ?? 0) + 1;
          a.entityCollisions = (a.entityCollisions ?? 0) + 1;
          if (sideSmack) smackImpact(s, contact.point, { x: 0, y: 1, z: 0 }, false, chain);
          else {
            a.point = { ...contact.point };
            a.impactValid = true;
            spawnStormAttackExplosions(
              s.storm,
              a,
              () => validTarget(s, e),
              () => 0,
              () => true,
              {
                settled: true,
                separation: cfg.explosionSeparation,
                offset: cfg.explosionOffset,
                repeat: true,
              },
            );
          }
          a.committed = a.impactValid = true;
          a.contactTick = system.currentTick;
          a.stage = "impact";
        }
      }
    }
    if (sideSmack && age >= end) {
      a.stage = a.committed ? "recovery" : "cancelled";
      release(s, a.committed ? "strike recovery" : "strike missed");
    }
    return;
  }
  if (age < end) {
    a.stage = a.committed ? "impact" : "extending";
    if (s.autonomous) s.command = s.autonomous.follow;
    return;
  }
  a.stage = a.committed ? "recovery" : "cancelled";
  release(s, a.committed ? "strike recovery" : "strike missed");
};
const devourCandidates = new Map<string, { tick: number; entities: Entity[] }>();
const candidates = (s: State, root: Vector3, length: number): Entity[] => {
  if (!s.devour && !s.severed) {
    countRuntimeOperation("entityQueries");
    return s.storm.dimension.getEntities({
      location: root,
      maxDistance: length + 8,
      closest: STORM_GIANT.targetLimit,
      excludeFamilies: [...STORM_INTERNAL_FAMILIES],
      excludeTypes: [...STORM_INTERNAL_TYPES],
    });
  }
  const previous = devourCandidates.get(s.storm.id);
  if (previous?.tick === system.currentTick) return previous.entities;
  if (devourCandidates.size >= STORM_GIANT.devourMaxStorms)
    for (const [id, entry] of devourCandidates)
      if (entry.tick < system.currentTick) devourCandidates.delete(id);
  const owners = [...states.values()].filter(
      (owner) => owner.storm.id === s.storm.id && !proximityBlocked(owner),
    ),
    reach = owners.reduce((max, owner) => {
      const chain = owner.chain ?? fk(owner),
        length = chain.points.slice(1).reduce((sum, p, i) => sum + tentacleDistance(p, chain.points[i]), 0);
      return Math.max(max, tentacleDistance(s.storm.location, chain.root) + length + 8);
    }, 0);
  countRuntimeOperation("entityQueries");
  const entities = s.storm.dimension.getEntities({
    location: s.storm.location,
    maxDistance: reach,
    closest: STORM_GIANT.targetLimit,
    excludeFamilies: [...STORM_INTERNAL_FAMILIES],
    excludeTypes: [...STORM_INTERNAL_TYPES],
  });
  devourCandidates.set(s.storm.id, { tick: system.currentTick, entities });
  return entities;
};
const findTarget = (s: State) =>
  measureGiant(s.key, "target", () => {
    if (limitedDevour(s) && !rig(s).side) return limitedTarget(s);
    const chain = s.chain ?? fk(s),
      length = chain.points.slice(1).reduce((sum, p, i) => sum + tentacleDistance(p, chain.points[i]), 0);
    let best: Entity | undefined,
      player: Entity | undefined,
      grip: Vector3 | undefined,
      distance = Infinity,
      playerDistance = Infinity;
    for (const e of candidates(s, chain.root, length)) {
      if (
        !validTarget(s, e) ||
        claimed(s, e) ||
        (escaped.get(e.id) ?? 0) > system.currentTick ||
        (s.retry?.target === e.id &&
          system.currentTick < s.retry.until &&
          ((!s.devour && !s.severed) ||
            !s.retry.position ||
            (tentacleDistance(e.location, s.retry.position) < 2 &&
              (!s.retry.origin || tentacleDistance(s.storm.location, s.retry.origin) < 2))))
      )
        continue;
      const bounds = e.getAABB();
      if (
        (s.devour || s.severed) &&
        tentacleDistance(bounds.center, chain.root) >
          length + Math.hypot(bounds.extent.x, bounds.extent.y, bounds.extent.z) + radius(s)
      )
        continue;
      grip ??= rig(s).terminalGrip ? fk(s, GIANT_REST, true).grip : chain.grip;
      const d = tentacleDistance(bounds.center, grip);
      if (e instanceof Player && d < playerDistance) {
        playerDistance = d;
        player = e;
      }
      if (d < distance) {
        distance = d;
        best = e;
      }
    }
    return player ?? best;
  });
const acquire=(s:State)=>{
  planningOwners.delete(s.key);
  if (proximityBlocked(s)) return;
  const limited = limitedDevour(s) && s.owner === DEVOUR_GRAB.owner;
  gripState(s, limited ? "ACQUIRE" : "SEARCH");
  const hit = s.severed || limited ? undefined : surface(s),
    cfg = profile(s),
    target = findTarget(s);
  if (rig(s).side && target && cfg.terrainPriority < 1 && startEntitySmack(s, target)) return;
  if (planningOwners.has(s.key)) return;
  if (rig(s).side && hit && system.currentTick >= s.nextAttack) {
    const cliff = Math.abs(hit.normal.y) < 0.7,
      total = cfg.smackWeight + cfg.slamWeight * (cliff ? 0.4 : 1) + cfg.stabWeight * (cliff ? 2 : 1),
      roll = Math.random() * total,
      kind: StormAttack["kind"] =
        planningKinds.get(s.key) ??
        (roll < cfg.smackWeight
          ? "smack"
          : roll < cfg.smackWeight + cfg.slamWeight * (cliff ? 0.4 : 1)
            ? "slam"
            : "stab"),
      nextAttack = s.nextAttack;
    for (const candidate of [kind, ...(["slam", "stab", "smack"] as const).filter((k) => k !== kind)]) {
      s.nextAttack = system.currentTick;
      if (startAttack(s, candidate, candidate === "stab" ? (surface(s, true) ?? hit) : hit)) return;
      if (planningOwners.has(s.key)) return;
    }
    s.retry = { block: { ...hit.block }, until: system.currentTick + 100 };
    s.nextAttack = nextAttack;
  }
  if (rig(s).side) {
    if (target && startEntitySmack(s, target)) return;
    if (planningOwners.has(s.key)) return;
    startAutonomousSmack(s);
    return;
  }
  if (rig(s).side || !target) {
    if (hit && system.currentTick >= s.nextAttack) {
      const cliff = Math.abs(hit.normal.y) < 0.7,
        weights = [cfg.smackWeight, cfg.slamWeight * (cliff ? 0.4 : 2), cfg.stabWeight * (cliff ? 2 : 1)],
        roll = Math.random() * weights.reduce((a, b) => a + b, 0),
        kind = roll < weights[0] ? "smack" : roll < weights[0] + weights[1] ? "slam" : "stab";
      startAttack(
        s,
        planningKinds.get(s.key) ?? kind,
        (planningKinds.get(s.key) ?? kind) === "stab" ? (surface(s, true) ?? hit) : hit,
      );
    }
    return;
  }
  s.target = target;
  claim(s, target);
  gripState(s, "TRACK");
  s.searchAt = undefined;
  s.failedSince = undefined;
  s.bestError = undefined;
  s.mode = "reaching";
  s.entered = system.currentTick;
  s.reason = "eligible target reserved";
  s.closing = 0;
  if (s.limitedGrab) {
    s.command = { ...s.limitedGoal! };
    if (s.weight <= 0) {
      s.motion = s.sampled = { ...s.command };
      s.velocity = { ...GIANT_REST };
    }
    gripState(s, "REACH");
    s.reason = "limited Devour approach";
  }
};
const tryCapture = (s: State, target: Entity) => {
  if (proximityBlocked(s)) return;
  if (target instanceof Player && STORM_GIANT.grabPlayers === false) return;
  if (rig(s).side || !validTarget(s, target) || claimed(s, target)) return;
  const chain = s.chain ?? fk(s),
    bounds = target.getAABB(),
    contact = strikeContact(s, chain, bounds, s.capturePrevious?.bounds, !!rig(s).terminalGrip);
  if (s.weight < 0.99 || contact.clearance > 0) {
    s.closing = 0;
    return;
  }
  if (s.limitedGrab && devourGripClearance(chain.grip, bounds) > radius(s)) {
    s.closing = 0;
    return;
  }
  if (
    s.limitedGrab &&
    (Math.abs(s.motion.bend - s.command.bend) > 0.01 ||
      Math.abs(s.motion.pitch - s.command.pitch) > DEVOUR_GRAB.angle / 2 ||
      Math.abs(s.motion.yaw - s.command.yaw) > DEVOUR_GRAB.angle / 2)
  )
    return;
  const clear = giantSweepClear(
    s.storm,
    [bounds.center, bounds.center, bounds.center],
    [bounds.center, contact.point, chain.grip],
  );
  STORM_GIANT_METRICS.rays += clear.rays;
  giantCount(s.key, "raycasts", clear.rays);
  if (!clear.clear || stormBodyPenalty(chain, fk(s, GIANT_REST)) > 0.01) {
    s.closing = 0;
    s.collision = clear.reason;
    return;
  }
  if (!s.closing) {
    s.closing = system.currentTick;
    s.detour = undefined;
  }
  gripState(s, "CONTACT");
  if (
    (!s.limitedGrab &&
      (system.currentTick - s.closing < 12 || Math.abs(s.motion.bend - s.command.bend) > 0.05)) ||
    tentacleDistance(chain.grip, bounds.center) > gripRange(s, chain)
  )
    return;
  if (s.attack) {
    if (!s.attack.committed) {
      s.attack.cancelledBeforeImpact = 1;
      s.attack.failure = "validated capture preempted attack";
    }
    s.lastAttack = s.attack;
    s.attack = undefined;
  }
  s.detour = undefined;
  // The authored curl dips before rising; lift the limited rig while it closes.
  if (s.limitedGrab) {
    s.limitedLift = Math.max(0, bounds.center.y - chain.grip.y + 0.01);
    s.command = quantizeGiantPose({
      ...s.command,
      pitch: Math.min(-4 * DEVOUR_GRAB.angle, s.command.pitch - 4 * DEVOUR_GRAB.angle),
    });
  }
  s.generation++;
  s.target = s.victim = target;
  s.lastAnchor = { ...chain.grip };
  s.extension = 1;
  claim(s, target, true);
  s.mode = "holding";
  s.reason = "validated capture capsule";
  s.entered = system.currentTick;
  s.effort = 0;
  s.nextDamage = system.currentTick + 20;
  renewTentacleGrabShake(target);
  sicknessExposure.add(target, 100, "tentacle", s.storm);
  if (rig(s).terminalGrip) hold(s);
};
const reach=(s:State)=>{
 if(s.limitedGrab){measureGiant(s.key,"limitedReach",()=>{
  const target=s.target;if(!validTarget(s,target)||claimed(s,target)||system.currentTick-s.entered>STORM_GIANT.reachTimeout){release(s,"limited target invalid or reach timed out");return;}
  if(system.currentTick>=(s.limitedPlanAt??0)){const pose=measureGiant(s.key,"limitedPose",()=>limitedPose(s,target.getAABB())?.pose);s.limitedPlanAt=system.currentTick+DEVOUR_GRAB.poseTicks;if(!pose){release(s,"target outside limited Devour volume");return;}s.command=s.limitedGoal=pose;giantCount(s.key,"limitedPoseUpdates");}
  const chain=s.chain??fk(s),bounds=target.getAABB();s.capture=strikeContact(s,chain,bounds,s.capturePrevious?.bounds,true);s.capturePrevious={points:chain.points,bounds};s.ikError=tentacleDistance(chain.grip,bounds.center);if(!s.closing)gripState(s,"REACH");tryCapture(s,target);
 });return;}
 if(!s.closing)gripState(s,"REACH");
 const target=s.target;if(!validTarget(s,target)||claimed(s,target)||system.currentTick-s.entered>STORM_GIANT.reachTimeout){release(s,"target invalid or reach timed out");return;}
 const chain=s.chain??fk(s),bounds=target.getAABB(),previous=s.capturePrevious,contact=strikeContact(s,chain,bounds,previous?.bounds,!!rig(s).terminalGrip);s.capture=contact;s.capturePrevious={points:chain.points,bounds};
 const length=chain.points.slice(1).reduce((sum,p,i)=>sum+tentacleDistance(p,chain.points[i]),0);if(tentacleDistance(chain.root,bounds.center)>length+Math.hypot(bounds.extent.x,bounds.extent.y,bounds.extent.z)+radius(s)){release(s,"target beyond chain length");return;}
 if(s.detour&&system.currentTick>=s.detour.until){release(s,"blocked reach timed out");return;}
 if(rig(s).terminalGrip&&contact.clearance<=0&&tentacleDistance(chain.grip,bounds.center)<=gripRange(s,chain)){
  tryCapture(s,target);if(s.mode!=="reaching")return;
  const tip=previous?.points[previous.points.length-1],settled=!previous||!tip||Math.hypot(bounds.center.x-chain.grip.x-previous.bounds.center.x+tip.x,bounds.center.y-chain.grip.y-previous.bounds.center.y+tip.y,bounds.center.z-chain.grip.z-previous.bounds.center.z+tip.z)<.02;
  if(s.weight<.99||s.closing&&settled){const pose=quantizeGiantPose(s.motion),packed=fk(s,pose);if(strikeContact(s,packed,bounds,undefined,true,false).clearance<=0&&tentacleDistance(packed.grip,bounds.center)<=gripRange(s,packed)){s.command=pose;s.failedSince=undefined;return;}}
 }
 if(s.detour&&tentacleDistance(chain.grip,s.detour.point)<=radius(s)+2){s.detour=undefined;s.bestError=s.failedSince=undefined;}
 const point=s.detour?.point??bounds.center;let solvePoint=point;
 if(rig(s).terminalGrip&&!s.detour){const v=target.getVelocity(),lead=Math.min(4,2/Math.max(.001,Math.hypot(v.x,v.y,v.z))),predicted={x:point.x+v.x*lead,y:point.y+v.y*lead,z:point.z+v.z*lead};if(tentacleDistance(chain.root,predicted)<=length+radius(s))solvePoint=predicted;}
 const result=solve(s,solvePoint,false,s.closing?s.command.bend:undefined);if(result.pending){tryCapture(s,target);return;}if(!result.valid){release(s,"invalid reach solve");return;}
 const error=rig(s).terminalGrip?tentacleDistance(chain.grip,point):result.error;
 if(s.bestError===undefined||error<s.bestError-(rig(s).terminalGrip?0:.1)){s.bestError=error;s.failedSince=undefined;}else if(error>radius(s)*2+1){s.failedSince??=system.currentTick;if(system.currentTick-s.failedSince>=40){release(s,"reach made no progress");return;}}if(rig(s).terminalGrip)s.bestError=error;s.command=result.pose;
 tryCapture(s,target);
};
const hold = (s: State) => {
  if (
    s.limitedGrab &&
    system.currentTick - s.entered >=
      clamp(Config.get<number>("tentacles.devour_grab.hold_ticks", 120), 60, 400)
  ) {
    release(s, "limited hold complete");
    return;
  }
  gripState(s, (s.grabWeight ?? 0) < 0.99 ? "GRAB" : "HOLD");
  const target = s.victim,
    chain = s.chain ?? fk(s);
  if (!validTarget(s, target)) {
    release(s, "attachment target invalid");
    return;
  }
  if (claimed(s, target)) {
    release(s, "attachment target claimed");
    return;
  }
  const anchor = rig(s).terminalGrip && s.lastAnchor ? s.lastAnchor : chain.grip,
    distance = tentacleDistance(target.getAABB().center, { ...anchor, y: anchor.y + (s.limitedLift ?? 0) }),
    limit = gripRange(s, chain);
  if (distance > limit) {
    release(s, "attachment distance " + distance.toFixed(3) + " > " + limit.toFixed(3));
    return;
  }
  if (target instanceof Player) {
    const move = target.inputInfo.getMovementVector(),
      jump = target.inputInfo.getButtonState(InputButton.Jump) === ButtonState.Pressed,
      now = system.currentTick;
    if (now - s.struggle > 30) s.effort = 0;
    if (
      now - s.struggle >= 2 &&
      ((jump && !s.jump) || (Math.hypot(move.x, move.y) > 0.2 && now - s.struggle >= 4))
    ) {
      s.effort += jump && !s.jump ? 2 : 1;
      s.struggle = now;
    }
    s.jump = jump;
    if (s.effort >= TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED) {
      release(s, "escaped");
      return;
    }
    if (now % 10 === 0)
      target.onScreenDisplay.setActionBar(
        `Move or jump to escape (${s.effort}/${TENTACLE_DEFENSE.PLAYER_ESCAPE_REQUIRED})`,
      );
  }
  const center = target.getAABB().center,
    destination = {
      x: chain.grip.x,
      y: chain.grip.y + (s.limitedLift ?? 0) - center.y + target.location.y,
      z: chain.grip.z,
    },
    delta = {
      x: destination.x - target.location.x,
      y: destination.y - target.location.y,
      z: destination.z - target.location.z,
    };
  if (!giantLoaded(s.storm, destination)) {
    release(s, "unloaded attachment");
    return;
  }
  const clear = giantSweepClear(s.storm, [center, center, center], [center, center, chain.grip]);
  STORM_GIANT_METRICS.rays += clear.rays;
  giantCount(s.key, "raycasts", clear.rays);
  if (!clear.clear) {
    release(s, "blocked attachment");
    return;
  }
  if (target instanceof Player) {
    const previous = s.lastAnchor ?? chain.grip,
      velocity = target.getVelocity(),
      desired = {
        x: chain.grip.x - previous.x + delta.x * 0.5,
        y: chain.grip.y - previous.y + delta.y * 0.5,
        z: chain.grip.z - previous.z + delta.z * 0.5,
      },
      factor = Math.min(
        1,
        (rig(s).terminalGrip ? 2.4 : 1.2) / Math.max(0.001, Math.hypot(desired.x, desired.y, desired.z)),
      ),
      impulse = {
        x: (desired.x * factor - velocity.x) * 0.8,
        y: (desired.y * factor + 0.08 - velocity.y) * 0.8,
        z: (desired.z * factor - velocity.z) * 0.8,
      },
      bound = Math.min(
        1,
        (rig(s).terminalGrip ? 1.8 : 0.9) / Math.max(0.001, Math.hypot(impulse.x, impulse.y, impulse.z)),
      );
    target.applyImpulse({ x: impulse.x * bound, y: impulse.y * bound, z: impulse.z * bound });
  } else {
    const factor = Math.min(
      1,
      (rig(s).terminalGrip ? 1.8 : 0.25) / Math.max(0.001, Math.hypot(delta.x, delta.y, delta.z)),
    );
    target.clearVelocity();
    if (
      !target.tryTeleport(
        {
          x: target.location.x + delta.x * factor,
          y: target.location.y + delta.y * factor,
          z: target.location.z + delta.z * factor,
        },
        { checkForBlocks: true, keepVelocity: false },
      )
    ) {
      release(s, "blocked teleport");
      return;
    }
  }
  s.lastAnchor = { ...chain.grip };
  renewTentacleGrabShake(target);
  if (system.currentTick >= s.nextDamage) {
    s.nextDamage = system.currentTick + 20;
    if (!(target instanceof Player) || target.getGameMode() !== GameMode.Creative)
      target.applyDamage(2, { cause: EntityDamageCause.entityAttack, damagingEntity: s.storm });
  }
};
const proximityUpdate = (s: State, active: boolean) => {
  let gate = proximityStates.get(s.key);
  if (!gate) {
    gate = { phase: "inactive", until: 0 };
    proximityStates.set(s.key, gate);
    s.nextScan = Infinity;
  }
  if (active && gate.phase !== "active") {
    if (gate.phase === "inactive") {
      s.weight = 0;
      s.motion = { ...GIANT_REST };
      s.command = { ...GIANT_REST };
      s.sampled = { ...GIANT_REST };
      s.velocity = { ...GIANT_REST };
      s.chain = undefined;
      s.previous = undefined;
      s.baseline = undefined;
      s.plans?.clear();
      s.extra = (s.storm.getComponent("minecraft:health")?.currentValue ?? 0) < 900 ? 1 : 0;
      contexts.delete(s.storm.id);
    }
    gate.phase = "active";
    s.tick = -1;
    s.nextScan = system.currentTick + 1 + s.owner * 2;
    s.reason = "player proximity activated";
    proximityMetrics.activations++;
    sleepingBodies.delete(s.storm.id);
  } else if (!active && gate.phase === "active") {
    gate.phase = "draining";
    gate.until = system.currentTick + TENTACLE_PROXIMITY.graceTicks;
    s.nextScan = Infinity;
    proximityMetrics.deactivations++;
    sleepingBodies.delete(s.storm.id);
    if (s.mode === "reaching") release(s, "player proximity ended reach");
  }
  if (gate.phase === "active") return true;
  if (gate.phase === "draining") {
    if ((s.mode === "holding" || s.mode === "attack") && system.currentTick < gate.until) {
      proximityMetrics.graceUpdates++;
      return true;
    }
    if (s.target || s.victim || s.attack) release(s, "player proximity release");
    dropHitbox(s);
    s.weight = Math.max(0, s.weight - 1 / STORM_GIANT.recoveryTicks);
    s.grabWeight = Math.max(0, (s.grabWeight ?? 0) - 1 / 12);
    if (s.weight > 1e-8 || (s.grabWeight ?? 0) > 1e-8) return false;
    gate.phase = "inactive";
    sleepingBodies.delete(s.storm.id);
  }
  if (s.mode !== "idle" || s.chain) {
    dropHitbox(s);
    s.mode = "idle";
    s.weight = 0;
    s.grabWeight = 0;
    s.chain = undefined;
    s.previous = undefined;
    s.baseline = undefined;
    s.jointProfile = undefined;
    s.command = { ...GIANT_REST };
    s.motion = { ...GIANT_REST };
    s.sampled = { ...GIANT_REST };
    s.velocity = { ...GIANT_REST };
    s.plans?.clear();
    s.limitedBasis = undefined;
    s.reason = "player proximity inactive";
  }
  proximityMetrics.inactiveOwnerTicks++;
  if (system.currentTick % STORM_GIANT.detectionTicks === s.owner * 2) {
    proximityMetrics.scanOpportunitiesAvoided++;
    proximityMetrics.minimumFkPassesAvoided++;
  }
  return false;
};
const update=(s:State)=>{
 const tick=system.currentTick;
 if(s.mode==="recovery")gripState(s,"RECOVER");else if(s.mode==="idle")gripState(s,"IDLE");
 if(s.tick===tick){STORM_GIANT_METRICS.duplicateUpdates++;giantCount(s.key,"duplicateUpdates");return;}s.tickGap=s.tick<0?1:tick-s.tick;s.tick=tick;s.updateCount=1;STORM_GIANT_METRICS.updates++;s.damage=readTentacleDamage(s.storm,s.owner).effective;s.grabWeight=clamp((s.grabWeight??0)+(s.mode==="holding"&&validTarget(s,s.victim)&&!(s.limitedGrab&&tick-s.entered<DEVOUR_GRAB.liftTicks)?1/(rig(s).terminalGrip?48:12):-1/12),0,1);const extend=s.attack?.committed&&s.stabExtending&&!rig(s).side&&s.mode==="attack"&&s.attack?.kind==="stab"&&tick-s.attack.started>=profile(s).windupTicks&&s.attack.stage!=="recovery";s.extension=s.mode==="holding"?1:clamp((s.extension??1)+(extend?.01:-.01),1,1.1);
 if(!giantChainVisible(rigIndex(s),s.damage)){if(s.mode!=="idle"||s.target||s.victim)release(s,"damaged attacking segments hidden");s.weight=0;s.mode="idle";if(s.hitbox){if(s.hitbox.isValid)s.hitbox.remove();hitboxes.delete(s.hitbox.id);s.hitbox=undefined;}return;}
 if(rig(s).side&&s.nextAutonomous===undefined)autonomousTimer(s);
 const extra=(s.devour||s.severed?(s.storm.getComponent("minecraft:health")?.currentValue??0)<900:s.storm.getComponent("minecraft:variant")?.value===12)?1:0;s.extra+=clamp(extra-s.extra,-1/60,1/60);
 const previousWeight=s.weight,active=["reaching","holding","attack"].includes(s.mode);s.weight+=clamp((active?1:0)-s.weight,-1/STORM_GIANT.recoveryTicks,1/STORM_GIANT.idleFadeTicks);
 s.previousPose={...s.motion};if(active)stepGiantMotion(s.motion,s.velocity,s.sampled,STORM_GIANT.movementAlpha);s.sampled={...s.command};
 if(s.tickGap>20&&active)release(s,"large simulation tick gap");
 if(!active&&s.weight<=0&&(tick<s.nextScan||queuedPlanning.has(s))){if(s.chain&&!proximityBlocked(s)&&tentacleWitherDue(s.chain.points)){const scale=context(s).scale;refreshTentacleWither(s.storm,s.chain.points,rig(s).radii.map(radius=>radius*scale));}return;}
 s.previous=s.chain?.points;s.chain=fk(s);const c=context(s);
 if(s.poseOrigin&&tentacleDistance(s.poseOrigin,c.origin)>24){release(s,"storm teleported");s.previous=undefined;}s.poseOrigin={...c.origin};
 if(s.mode==="recovery"&&s.weight<=0){s.mode="idle";s.jointProfile=undefined;s.command={...GIANT_REST};s.motion={...GIANT_REST};s.sampled={...GIANT_REST};s.velocity={...GIANT_REST};}
 const baseline=active?fk(s,GIANT_REST):s.chain,selfLimit=rig(s).side&&s.attack?.kind==="smack"?Math.max(.01,giantSelfPenalty(baseline.points,radius(s))):.01,safe=(chain:Chain)=>measureGiant(s.key,"constraints",()=>stormBodyPenalty(chain,baseline)<=.01&&giantSelfPenalty(chain.points,radius(s))<=selfLimit);
 if(active&&!safe(s.chain)){
  if(rig(s).side&&s.attack?.kind==="smack"){
   const desired={...s.motion},previous=fk(s,s.previousPose!),base=safe(previous)?s.previousPose!:GIANT_REST;
   let low=0,high=1,pose={...base},chain=fk(s,pose);
   for(let i=0;i<5;i++){const blend=(low+high)/2,candidate={yaw:base.yaw+(desired.yaw-base.yaw)*blend,pitch:base.pitch+(desired.pitch-base.pitch)*blend,bend:base.bend+(desired.bend-base.bend)*blend},next=fk(s,candidate);if(safe(next)){low=blend;pose=candidate;chain=next;}else high=blend;}
   s.motion=pose;s.chain=chain;s.sampled={...pose};s.velocity={...GIANT_REST};s.reason="authored root steering constrained";
  }
  if(!(rig(s).side&&s.attack?.kind==="smack")||!safe(s.chain)){const body=stormBodyPenalty(s.chain,baseline),self=giantSelfPenalty(s.chain.points,radius(s));s.motion={...s.previousPose!};s.chain=fk(s);release(s,"body or self-intersection constraint (body="+body.toFixed(3)+", self="+self.toFixed(3)+")");s.collision="body/self";}
 }
 if(s.previous&&s.devour&&rig(s).side&&s.mode==="attack"&&s.attack?.kind==="stab"&&!s.attack.committed&&tick-s.attack.started>=profile(s).windupTicks&&tick-s.attack.started<profile(s).windupTicks+profile(s).strikeTicks+STORM_GIANT.penetrationTicks){const contact=devourStabTerrainContact(s.storm,s.previous[s.previous.length-1],s.chain.tip,s.attack.normal,radius(s));giantCount(s.key,"stabSweepCalls");if(contact){if(contact.destructible)impact(s,s.chain,contact);else release(s,"protected stab contact");}}
 if(s.previous&&active&&s.mode!=="recovery"){const strike=s.attack&&s.mode==="attack"&&!!s.attack.block,clear=measureGiant(s.key,"collision",()=>giantSweepClear(s.storm,s.previous!,s.chain!.points,strike?s.surface:undefined,strike&&s.attack?.kind==="stab"?profile(s).penetration:0,rig(s).radii.map(r=>r*c.scale*profile(s).sweepScale),profile(s).impactRadius*c.scale+(s.attack?.block?s.chain!.points.slice(-4).reduce((sum,p,i,points)=>sum+(i?tentacleDistance(p,points[i-1]):0),0):0),rig(s).side&&s.attack?.kind==="smack"?(tick-s.attack.started<profile(s).windupTicks?"windup":"strike"):undefined));STORM_GIANT_METRICS.rays+=clear.rays;giantCount(s.key,"raycasts",clear.rays);if(s.attack){s.attack.ignoredWindupSamples=(s.attack.ignoredWindupSamples??0)+(clear.ignoredWindupSamples??0);s.attack.ignoredShaftSamples=(s.attack.ignoredShaftSamples??0)+(clear.ignoredShaftSamples??0);s.attack.collisionSamples=(s.attack.collisionSamples??0)+clear.rays;if(!clear.reason.includes("unloaded"))s.attack.validSweptFrames=(s.attack.validSweptFrames??0)+1;}
 s.collision=clear.reason;s.collisionContact="contact" in clear?clear.contact:undefined;if(!clear.clear){
 const contact="contact" in clear?clear.contact:undefined,a=s.attack,smack=s.mode==="attack"&&a?.kind==="smack"&&tick-a.started>=profile(s).windupTicks;
 if(smack&&contact?.destructible&&contact.normal&&contact.segment>=s.chain!.points.length-5){
  s.surface={point:contact.point,normal:contact.normal,block:contact.block,distance:0};s.terrainCollisions=(s.terrainCollisions??0)+1;a!.terrainCollisions=(a!.terrainCollisions??0)+1;
  if(rig(s).side)smackImpact(s,contact.point,contact.normal,true,s.chain!);else if(!a!.committed){a!.point={...contact.point};a!.normal={...contact.normal};impact(s,s.chain!);}
 }else if(!(rig(s).side&&a?.kind==="smack"&&(clear.reason.includes("unloaded")||contact?.destructible&&contact.segment>=s.chain!.points.length-5&&tick-a.started<profile(s).windupTicks))){
  const target=s.target,detouring=s.mode==="reaching"&&rig(s).terminalGrip&&contact?.destructible&&contact.normal&&validTarget(s,target);
  s.motion={...s.previousPose!};if(detouring)s.weight=previousWeight;s.chain=fk(s);s.sampled={...s.motion};s.velocity={...GIANT_REST};
  if(detouring){
   if (!s.detour) {
    const center = target!.getAABB().center;
    const normal = contact!.normal!;
    const horizontalFace = Math.abs(normal.y) > 0.8;
    const dx = s.chain.grip.x - center.x;
    const dz = s.chain.grip.z - center.z;
    const span = Math.hypot(dx, dz) || 1;
    const direction = horizontalFace ? { x: dx / span, y: 0, z: dz / span } : normal;
    const point = giantOffset(horizontalFace ? center : contact!.point, direction, radius(s) + 4);
    point.y = Math.max(point.y, center.y, contact!.point.y) + radius(s) + 2;
    s.detour = { point, until: tick + 40 };
    s.bestError = s.failedSince = s.searchAt = undefined;
   }
   s.closing=0;s.reason="blocked reach detour";
  }else release(s,clear.reason);
 }
}}
 if(s.mode==="attack"&&s.attack&&!s.attack.devourStab&&tick-s.attack.started>=profile(s).windupTicks){
  if(s.attack.stage==="preparing")s.attack.stage="extending";
  const point=sampleStormTerrainTrajectory(s.storm.id,s.storm.dimension,s.attack,s.previous,s.chain.points,radius(s),s.chain.body,rig(s).radii.map(r=>r*c.scale*profile(s).sweepScale));
  if(point&&rig(s).side&&s.attack.kind==="smack"){s.attack.committed=s.attack.impactValid=true;s.attack.contactTick=tick;s.attack.physicalContacts=(s.attack.physicalContacts??0)+1;}
 }
 if(s.mode==="idle"&&tick>=s.nextScan){if(!queuedPlanning.has(s)){planningQueue.push(s);queuedPlanning.set(s,tick);}}
 else if(s.mode==="reaching")reach(s);else if(s.mode==="holding")measureGiant(s.key,"hold",()=>hold(s));else if(s.mode==="attack"){const attack=s.attack!,at=Date.now();measureGiant(s.key,"attack",()=>updateAttack(s));attack.executionMs+=Date.now()-at;}
 if(!rig(s).side&&!(limitedDevour(s))&&(s.mode==="attack"||s.mode==="recovery")){const target=validTarget(s,s.target)?s.target:tick%10===s.owner?findTarget(s):undefined;if(target)tryCapture(s,target);}
 if(Object.values(s.command).every(Number.isFinite))s.command=quantizeGiantPose(s.command,rig(s).side);else{STORM_GIANT_METRICS.invalidSolves++;release(s,"non-finite command");}

 if(!proximityBlocked(s))refreshTentacleWither(s.storm,s.chain.points,rig(s).radii.map(radius=>radius*c.scale));
 const hitboxChain=s.chain;measureGiant(s.key,"hitbox",()=>{if(s.mode!=="recovery"&&giantLoaded(s.storm,hitboxChain.grip)){
  if(!s.hitbox?.isValid){s.hitbox=s.storm.dimension.spawnEntity("decayed:storm_tentacle_hitbox",hitboxChain.grip);(countRuntimeOperation("dynamicWrites"),s.hitbox.setDynamicProperty("decayed:storm_owner",s.storm.id));(countRuntimeOperation("dynamicWrites"),s.hitbox.setDynamicProperty("decayed:giant_owner",s.key));giantCount(s.key,"dynamicWrites",2);hitboxes.set(s.hitbox.id,s);}
  const location=s.hitbox.location,offset=s.hitbox.getAABB().center.y-location.y,anchor={x:hitboxChain.grip.x,y:hitboxChain.grip.y-offset,z:hitboxChain.grip.z};if(giantLoaded(s.storm,anchor)){if(location.x!==anchor.x||location.y!==anchor.y||location.z!==anchor.z)s.hitbox.teleport(anchor);}else dropHitbox(s);
 }else dropHitbox(s);});
 if(s.debug&&!rig(s).side&&debugRemaining>0){const emit=(p:Vector3,color:string)=>{if(debugRemaining<=0||!giantLoaded(s.storm,p))return;debugRemaining--;s.storm.dimension.spawnParticle("decayed_debug:storm_"+color,p);};for(const p of s.chain.points)emit(p,"yellow");if(rig(s).terminalGrip){const debug=gripDiagnostic(s)!;for(const [point,id]of [[debug.root,"decayed_debug:storm_yellow"],...debug.lastThreeJoints.map((p,i)=>[p,["decayed_debug:storm_red","decayed_debug:storm_blue","decayed_debug:storm_green"][i]]),[debug.meshEndpoint,"minecraft:endrod"],[debug.fkTip,"minecraft:villager_happy"],[debug.collisionTip,"minecraft:basic_flame_particle"],[debug.grabAnchor,"minecraft:critical_hit_emitter"],[debug.ikTarget,"decayed_debug:storm_red"],[debug.holdingPosition,"decayed_debug:storm_green"]] as [Vector3|undefined,string][]){if(!point||debugRemaining<=0||!giantLoaded(s.storm,point))continue;debugRemaining--;s.storm.dimension.spawnParticle(id,point)}}if(s.surface)for(const p of stormSphereMarkers(s.surface.point,radius(s),8))emit(p,"red");}
};
const attackLifecycle = (s: State, a = s.attack ?? s.lastAttack) => {
  if (!a) return null;
  return {
    id: a.id,
    source: a.source,
    kind: a.kind,
    status: a.completion ?? "active",
    stage: a.stage,
    owner: rig(s).id,
    authoredAnimationProgress: Math.min(
      1,
      ((a.ended ?? system.currentTick) - a.started) / (a.expectedTicks ?? 1),
    ),
    proceduralRootWeight: a.poseWeight ?? s.weight,
    proceduralDistalWeight:
      rig(s).side && a.kind === "smack"
        ? 1 -
          giantSmackPlayback((a.ended ?? system.currentTick) - a.started, rig(s).smack!.animation_length)
            .smackWeight
        : s.weight,
    costs: a.costs ?? {},
    totalExecutionMs: a.totalExecutionMs ?? null,
    blocksDestroyed: null,
    spawnAttempts: a.explosionSpawnAttempts ?? 0,
    effectsPending: a.effectsPending ?? 0,
    terrainCollisions: a.terrainCollisions ?? 0,
    entityCollisions: a.entityCollisions ?? 0,
    ignoredWindupSamples: a.ignoredWindupSamples ?? 0,
    ignoredShaftSamples: a.ignoredShaftSamples ?? 0,
    rejections: a.rejections ?? {},
    elapsedTicks: (a.ended ?? system.currentTick) - a.started,
    expectedTicks: a.expectedTicks,
    finalTicks: a.ended === undefined ? null : a.ended - a.started,
    validSweptFrames: a.validSweptFrames ?? 0,
    collisionSamples: a.collisionSamples ?? 0,
    contacts: a.physicalContacts ?? 0,
    terrainEffects: stormTerrainExplosionDiagnostic(a),
    effectsSpawned: a.explosionsSpawned,
    effectsCompleted: a.explosionsCompleted,
    contactEvents: a.smackContacts ?? [],
    cancelReason: a.cancelReason ?? null,
    failure: a.effectsFailure ?? a.failure ?? null,
  };
};
const attackEffects = (a: StormAttack | undefined) =>
  a && {
    terrain: stormTerrainExplosionDiagnostic(a),
    kind: a.kind,
    stage: a.stage,
    committed: a.committed,
    physicalContacts: a.physicalContacts ?? 0,
    destroyedBlocks: null,
    spawnAttempts: a.explosionSpawnAttempts ?? 0,
    spawned: a.explosionsSpawned,
    spawnedTotal: a.explosionsSpawnedTotal ?? 0,
    completed: a.explosionsCompleted,
    removedEarly: a.explosionsRemovedEarly ?? 0,
    growthAwarded: a.growthAwarded,
    cancelledBeforeImpact: a.cancelledBeforeImpact ?? 0,
    cancelledAfterImpact: a.cancelledAfterImpact ?? 0,
    pending: a.effectsPending ?? 0,
    failure: a.effectsFailure ?? a.failure,
  };
const finishProfile = (s: State) => {
  if (!giantProfileActive(s.key, system.currentTick)) return;
  const c = context(s),
    time = playbackTime(s),
    angles = rig(s).joints.map(
      (name) =>
        giantBoneTransform(rigIndex(s), name, s.motion, {
          time,
          weight: s.weight,
          extra: s.extra,
          growth: c.growth,
          damage: s.damage,
          grab: s.grabWeight ?? 0,
          extension: s.extension ?? 1,
          attack: s.jointProfile,
          ...authoredSmack(s),
        }).rotation,
    );
  let largest = 0;
  for (let i = 0; i < angles.length; i++)
    for (let axis = 0; axis < 3; axis++)
      largest = Math.max(largest, Math.abs(angles[i][axis] - (s.jointAngles?.[i][axis] ?? angles[i][axis])));
  s.previousJointAngles = s.jointAngles ?? angles;
  s.jointVelocity = angles.map((values, i) => values.map((v, axis) => v - s.previousJointAngles![i][axis]));
  s.jointAngles = angles;
  s.largestJointDelta = largest;
  if (largest > GIANT_MOTION.maxJointStep) STORM_GIANT_METRICS.discontinuities++;
  const stage = s.mode + "/" + (s.attack?.stage ?? "none");
  if (stage !== s.stage) {
    if (s.stageSince !== undefined && system.currentTick - s.stageSince < 4)
      giantCount(s.key, "repeatedTransitions");
    giantCount(s.key, "transitions");
    s.stage = stage;
    s.stageSince = system.currentTick;
  }
  const bendDirection = Math.sign(s.velocity.bend);
  if (bendDirection && s.lastBendDirection && bendDirection !== s.lastBendDirection)
    giantCount(s.key, "bendDirectionChanges");
  if (bendDirection) s.lastBendDirection = bendDirection;
  endGiantProfile(s.key, {
    destructionMs: STORM_GIANT_METRICS.effectMs,
    effects: attackEffects(s.attack ?? s.lastAttack),
    collisionContact: s.collisionContact,
    totalExecutionMs: STORM_GIANT_METRICS.currentMs,
    tick: system.currentTick,
    mode: s.mode,
    stage: s.attack?.stage,
    stageTicks: system.currentTick - (s.stageSince ?? system.currentTick),
    tickGap: s.tickGap,
    updates: s.updateCount,
    executionMs: s.executionMs,
    pose: { ...s.motion },
    previousPose: s.previousPose,
    jointAngles: angles,
    previousJointAngles: s.previousJointAngles,
    jointVelocity: s.jointVelocity,
    tip: s.chain?.tip,
    surface: s.surface,
    collision: s.collision,
    command: { ...s.command },
    velocity: { ...s.velocity },
    largestJointDelta: largest,
    animationTime: (system.currentTick - 1) / 20,
    idlePhase: time,
    weight: s.weight,
    ikError: s.ikError,
    reason: s.reason,
  });
};
const advanceSearches = profileCallback("giant/search", advanceGiantSearches);
const processPlanning = profileCallback("giant/planning", (tick: number) => {
  const started = Date.now(),
    budget = Math.max(0, STORM_GIANT.distributedBodyMs - GIANT_SEARCH_METRICS.lastMs);
  let serviced = 0;
  while (planningQueue.length && serviced < 12 && (serviced === 0 || Date.now() - started < budget)) {
    const s = planningQueue.shift()!;
    const requested = queuedPlanning.get(s)!;
    queuedPlanning.delete(s);
    if (
      states.get(s.key) !== s ||
      !s.storm.isValid ||
      s.mode !== "idle" ||
      proximityBlocked(s) ||
      !giantChainVisible(rigIndex(s), s.damage)
    )
      continue;
    beginGiantProfile(s.key, tick);
    const at = Date.now();
    planningMetrics.maxWaitTicks = Math.max(planningMetrics.maxWaitTicks, tick - requested);
    try {
      measureGiant(s.key, "planning", () => {
        if (requested !== tick) s.chain = fk(s);
        s.nextScan =
          tick +
          (limitedDevour(s) && s.owner === DEVOUR_GRAB.owner
            ? clamp(Config.get<number>("tentacles.devour_grab.scan_ticks", 20), 10, 100)
            : STORM_GIANT.detectionTicks);
        acquire(s);
      });
    } catch (error) {
      if (giantLocationUnavailable(error)) release(s, "native location unavailable");
      else forget(s, "runtime error");
      reportCaughtError("systems/stormGiantTentacle", "plan giant", error, { cooldownTicks: 100 });
    } finally {
      const elapsed = Date.now() - at;
      s.executionMs += elapsed;
      STORM_GIANT_METRICS.maxOwnerMs = Math.max(STORM_GIANT_METRICS.maxOwnerMs, s.executionMs);
      if (s.attack) s.attack.totalExecutionMs = (s.attack.totalExecutionMs ?? 0) + elapsed;
    }
    serviced++;
  }
  planningMetrics.serviced = serviced;
  planningMetrics.pending = planningQueue.length;
  planningMetrics.lastMs = Date.now() - started;
  planningMetrics.maxMs = Math.max(planningMetrics.maxMs, planningMetrics.lastMs);
  if (planningQueue.length) planningMetrics.budgetExhaustions++;
});
const publishFrame = profileCallback("giant/publication", (run: () => void) => run());
const processEffects = profileCallback("giant/effects", () => runGiantDestruction());
export const runStormGiantTentacles = () => {
  const tick = system.currentTick;
  const previousContextTick = contextTick;
  contextTick = tick;
  try {
    if (lastTick === tick) {
      STORM_GIANT_METRICS.duplicateUpdates++;
      return;
    }
    lastTick = tick;
    debugRemaining = tick % 10 === 0 ? 128 : 0;
    const started = Date.now(),
      solvesBefore = STORM_GIANT_METRICS.solves;
    STORM_GIANT_METRICS.propertySyncMs = 0;
    STORM_GIANT_METRICS.maxOwnerMs = 0;
    STORM_GIANT_METRICS.ticks++;
    advanceSearches(tick, STORM_GIANT.distributedBodyMs / 2);
    const candidates = tentacleHosts().filter(
        (storm) => stormGiantEligible(storm) && !isTentacleDebugActive(storm),
      ),
      hosts = admitGiantHosts(candidates),
      hostIds = new Set(hosts.map((storm) => storm.id));
    for (const id of bodyService.keys()) if (!hostIds.has(id)) bodyService.delete(id);
    for (const storm of hosts) if (!bodyService.has(storm.id)) bodyService.set(storm.id, tick);
    serviceMetrics.admitted = hosts.length;
    serviceMetrics.excluded = candidates.length - hosts.length;
    serviceMetrics.serviced = serviceMetrics.deferred = 0;
    pruneStormTentacleProximity(hostIds);
    proximityMetrics.active = proximityMetrics.inactive = proximityMetrics.draining = 0;
    const cleanupBodies = new Map<
      string,
      { dimension: string; devour: boolean; severed: ReturnType<typeof severedTentacleLane> }
    >();
    for (const s of [...states.values()]) {
      if (!hostIds.has(s.storm.id)) {
        forget(s, "phase or host unavailable");
        continue;
      }
      let body = cleanupBodies.get(s.storm.id);
      if (!body) {
        body = {
          dimension: s.storm.dimension.id,
          devour: isDevourTentacleForm(s.storm),
          severed: severedTentacleLane(s.storm),
        };
        cleanupBodies.set(s.storm.id, body);
      }
      if (s.dimensionId !== body.dimension || s.devour !== body.devour || s.severed !== body.severed)
        forget(s, "phase or host unavailable");
    }
    for (const storm of hosts) {
      if (isTentacleDebugActive(storm)) continue;
      const wait = tick - (bodyService.get(storm.id) ?? tick);
      serviceMetrics.maxWaitTicks = Math.max(serviceMetrics.maxWaitTicks, wait);
      serviceMetrics.serviced++;
      bodyService.set(storm.id, tick);
      const devour = isDevourTentacleForm(storm),
        severed = severedTentacleLane(storm),
        profiles = rigsFor(storm),
        proximity =
          devour || severed
            ? trackStormTentacleProximity(
                storm,
                devour ? "devour" : severed === "left" ? "severed_left" : "severed_right",
              )
            : undefined;
      if (!proximity) forgetStormTentacleProximity(storm.id);
      for (let owner = 0; owner < profiles.length; owner++) {
        const key = storm.id + "/" + profiles[owner].id;
        let s = states.get(key);
        if (devour && profiles[owner].side && !storm.getProperty("decayed:proc_active")) {
          if (s) forget(s, "procedural mode disabled");
          continue;
        }
        if (!s) {
          s = {
            devour,
            severed: severedTentacleLane(storm),
            dimensionId: storm.dimension.id,
            generation: 0,
            velocity: { ...GIANT_REST },
            tickGap: 1,
            updateCount: 0,
            key,
            storm,
            owner,
            mode: "idle",
            entered: tick,
            tick: -1,
            nextScan: tick + owner * 2,
            nextAttack: tick + owner * 13,
            weight: 0,
            extra: 0,
            command: { ...GIANT_REST },
            motion: { ...GIANT_REST },
            sampled: { ...GIANT_REST },
            effort: 0,
            struggle: -Infinity,
            jump: false,
            nextDamage: 0,
            closing: 0,
            reason: "authored idle",
            ikError: 0,
            collision: "none",
            executionMs: 0,
            debug: false,
            hitTick: -1,
            hits: 0,
            damage: 0,
            hitEntities: new Set(),
          };
          states.set(key, s);
          const state = s;
          registerStormTentacleReservation(
            key,
            (id) =>
              state.storm.isValid &&
              ((state.target?.isValid && state.target.id === id) ||
                (state.victim?.isValid && state.victim.id === id)) === true,
          );
          manageTentacle(storm, channel(s), true);
        }
        if (!rig(s).side && !tentacleSelected(s.key)) {
          if (
            s.target ||
            s.victim ||
            s.attack ||
            queuedPlanning.has(s) ||
            planningOwners.has(s.key) ||
            planningKinds.has(s.key)
          )
            release(s, "three tentacle selection");
          dropHitbox(s);
          s.mode = "idle";
          s.weight = 0;
          s.grabWeight = 0;
          s.command = { ...GIANT_REST };
          s.motion = { ...GIANT_REST };
          s.sampled = { ...GIANT_REST };
          s.velocity = { ...GIANT_REST };
          if (!s.chain || system.currentTick % 10 === s.owner % 10) s.chain = fk(s, GIANT_REST);
          continue;
        }
        const run = !proximity || rig(s).side || proximityUpdate(s, proximity.active);
        if (proximity) {
          const phase = proximityStates.get(s.key)?.phase ?? "active";
          proximityMetrics[phase]++;
        }
        if (!run) continue;
        if (proximity) {
          proximityMetrics.activeUpdates++;
          proximityUpdates++;
          if (proximityStates.get(s.key)?.phase === "inactive") proximityMetrics.unexpectedInactiveUpdates++;
        }
        beginGiantProfile(s.key, tick);
        const at = Date.now(),
          priorAttack = s.attack;
        try {
          update(s);
        } catch (error) {
          if (giantLocationUnavailable(error)) {
            giantCount(s.key, "unavailableLocations");
            release(s, "native location unavailable");
          } else forget(s, "runtime error");
          reportCaughtError("systems/stormGiantTentacle", "update giant", error, { cooldownTicks: 100 });
        } finally {
          s.executionMs = Date.now() - at;
          const a = priorAttack ?? s.attack;
          if (a) {
            a.poseWeight = s.weight;
            a.totalExecutionMs = (a.totalExecutionMs ?? 0) + s.executionMs;
            a.costs ??= {};
            const costs = readGiantCosts(s.key);
            for (const label in costs) a.costs[label] = (a.costs[label] ?? 0) + costs[label];
          }
          STORM_GIANT_METRICS.maxOwnerMs = Math.max(STORM_GIANT_METRICS.maxOwnerMs, s.executionMs);
        }
      }
    }
    processPlanning(tick);
    for (const storm of hosts) {
      const devour = isDevourTentacleForm(storm),
        severed = severedTentacleLane(storm),
        profiles = rigsFor(storm);
      const owners = Array.from({ length: 8 }, (_, i) =>
        profiles[i] ? states.get(storm.id + "/" + profiles[i].id) : undefined,
      );
      publishFrame(() => {
        if (
          severed &&
          owners.every((s) => !s || proximityStates.get(s.key)?.phase === "inactive") &&
          sleepingBodies.has(storm.id)
        ) {
          STORM_GIANT_METRICS.writes += setGiantFramePayload(
            storm,
            (Number(storm.getProperty("decayed:tentacles_0")) % 16) + ((((tick - 1) % 300) + 300) % 300) * 16,
          );
          return;
        }
        const syncAt = Date.now(),
          writesBefore = STORM_GIANT_METRICS.writes;
        syncOwners(
          storm,
          owners.filter((s): s is State => !!s),
        );
        syncTentaclePresentation(
          storm,
          owners.map((s) => !!s && s.mode === "holding" && validTarget(s, s.victim)),
          owners.map((s) => !!s && s.mode === "attack" && s.attack?.kind === "smack"),
          owners.map(
            (s) =>
              !!s &&
              !!s.stabExtending &&
              !!s.attack?.committed &&
              !rig(s).side &&
              s.mode === "attack" &&
              s.attack?.kind === "stab" &&
              tick - s.attack.started >= profile(s).windupTicks &&
              s.attack.stage !== "recovery",
          ),
        );
        {
          const lower = owners[DEVOUR_GRAB.owner],
            banks = encodeGiantFrame(
              owners.map((s) => s?.command ?? GIANT_REST),
              tick - 1,
              devour || !!severedTentacleLane(storm),
              devour && !!lower?.limitedGrab,
              devour &&
                !!lower?.limitedGrab &&
                lower.mode === "holding" &&
                tick - lower.entered < DEVOUR_GRAB.liftTicks,
              devour && !!lower?.limitedGrab && lower.mode === "holding",
            );
          for (let i = 0; i < 3; i++)
            if (storm.getProperty(STORM_POSE_PROPERTIES[i]) !== banks[i]) {
              (countRuntimeOperation("propertyWrites"),
                storm.setProperty(STORM_POSE_PROPERTIES[i], banks[i]));
              STORM_GIANT_METRICS.writes++;
            }
          STORM_GIANT_METRICS.writes +=
            setTentacleFrameBanks(storm, banks.slice(3, 8)) + setGiantFramePayload(storm, banks[8]);
        }
        STORM_GIANT_METRICS.propertySyncMs += Date.now() - syncAt;
        for (const s of owners)
          if (s) {
            s.lastPublicationTick = tick;
            giantCount(s.key, "frameSyncs");
            giantCount(s.key, "sharedPropertyWrites", STORM_GIANT_METRICS.writes - writesBefore);
          }
      });
      if (severed && owners.every((s) => !s || proximityStates.get(s.key)?.phase === "inactive"))
        sleepingBodies.add(storm.id);
      else sleepingBodies.delete(storm.id);
    }
    if (tick - proximityWindow >= 20) {
      proximityMetrics.updatesPerSecond = (proximityUpdates * 20) / (tick - proximityWindow);
      proximityWindow = tick;
      proximityUpdates = 0;
    }
    const effectAt = Date.now();
    processEffects();
    STORM_GIANT_METRICS.effectMs = Date.now() - effectAt;
    if (tick % 20 === 0) expireStormAttackExplosions();
    for (const id of devourCandidates.keys()) if (!hostIds.has(id)) devourCandidates.delete(id);
    for (const id of contexts.keys()) if (!hostIds.has(id)) contexts.delete(id);
    for (const [id, until] of escaped) if (until <= tick) escaped.delete(id);
    const elapsed = Date.now() - started;
    STORM_GIANT_METRICS.currentMs = elapsed;
    STORM_GIANT_METRICS.currentSolverCalls = STORM_GIANT_METRICS.solves - solvesBefore;
    STORM_GIANT_METRICS.currentSolvers = [...states.values()].filter((s) => s.solveTick === tick).length;
    STORM_GIANT_METRICS.totalMs += elapsed;
    STORM_GIANT_METRICS.peakMs = Math.max(STORM_GIANT_METRICS.peakMs, elapsed);
    const diagnosticsAt = Date.now();
    for (const s of states.values()) if (s.tick === tick) finishProfile(s);
    STORM_GIANT_METRICS.diagnosticsMs = Date.now() - diagnosticsAt;
    const completeElapsed = Date.now() - started;
    STORM_GIANT_METRICS.totalMs += completeElapsed - elapsed;
    STORM_GIANT_METRICS.currentMs = completeElapsed;
    STORM_GIANT_METRICS.peakMs = Math.max(STORM_GIANT_METRICS.peakMs, completeElapsed);
    for (const s of states.values()) {
      const frame = readGiantProfile(s.key)?.last;
      if (frame?.tick === tick) frame.totalExecutionMs = completeElapsed;
    }
  } finally {
    contextTick = previousContextTick;
  }
};
export const readStormGiantRuntime = () => ({
  selection: readTentacleSelection(),
  search: { ...GIANT_SEARCH_METRICS },
  planning: readStormGiantPlanning(),
  service: {
    ...serviceMetrics,
    baseAdmission: STORM_GIANT.maxStorms,
    devourAdmission: STORM_GIANT.devourMaxStorms,
    bodyLimit: STORM_GIANT.devourMaxStorms,
    softPlanningMs: STORM_GIANT.distributedBodyMs,
  },
  proximity: { ...proximityMetrics, ...readStormTentacleProximity() },
  owners: states.size,
  activeAttacks: [...states.values()].filter((s) => !!s.attack).length,
  contexts: contexts.size,
  collisionFrames: [...states.values()].filter((s) => !!s.previous).length,
  profilerFrames: [...states.values()].reduce((n, s) => {
    const p = readGiantProfile(s.key);
    return n + (p?.history.length ?? 0) + (p?.spike?.frames.length ?? 0);
  }, 0),
  hitboxes: hitboxes.size,
  escaped: escaped.size,
  plans: [...states.values()].reduce((n, s) => n + (s.plans?.size ?? 0), 0),
  contactHistory: [...states.values()].reduce(
    (n, s) =>
      n +
      (s.attack?.smackContacts?.length ?? 0) +
      (s.lastCompletedAttack?.smackContacts?.length ?? 0) +
      (s.lastCancelledAttack?.smackContacts?.length ?? 0),
    0,
  ),
  entityClaims: stormTentacleVictims.size,
  destructionJobs: STORM_GIANT_EFFECTS.pending,
  sharedCandidates: devourCandidates.size,
  bodyCache: { ...GIANT_BODY_CACHE_METRICS },
  metrics: { ...STORM_GIANT_METRICS },
});
const gripDiagnostic = (s: State) => {
  const chain = s.chain;
  if (!chain) return;
  const target = s.target?.isValid ? s.target.getAABB().center : undefined,
    victim = s.victim?.isValid ? s.victim.getAABB().center : undefined,
    collision = s.hitbox?.isValid ? s.hitbox.getAABB().center : chain.tip;
  return {
    root: chain.root,
    lastThreeJoints: chain.joints.slice(-3),
    meshEndpoint: chain.tip,
    fkTip: chain.tip,
    ikTarget: target,
    collisionTip: collision,
    sweptCapture: s.capture?.point,
    grabAnchor: chain.grip,
    holdingPosition: victim,
    meshToCollision: tentacleDistance(chain.tip, collision),
    meshToGrip: tentacleDistance(chain.tip, chain.grip),
    meshToVictim: victim ? tentacleDistance(chain.tip, victim) : undefined,
    clientPosition: "geometry-derived; client bone positions unavailable to Script API",
  };
};
export const readStormGiant = (id: string, owner: string) => {
  const s =
    states.get(id + "/" + owner) ??
    states.get(id + "/devour_" + owner) ??
    states.get(id + "/severed_left_" + owner) ??
    states.get(id + "/severed_right_" + owner);
  return s
    ? {
        proximity: proximityStates.get(s.key),
        contactDebug: readGiantContactDebug(id, owner),
        attackStats: s.attackStats && {
          ...s.attackStats,
          startsPerMinute:
            (s.attackStats.starts * 1200) / Math.max(1200, system.currentTick - s.attackStats.since),
          meanCancelledTicks: s.attackStats.cancelledTicks / Math.max(1, s.attackStats.cancelled),
        },
        attackLifecycle: attackLifecycle(s),
        currentAttack: s.attack ? attackLifecycle(s, s.attack) : null,
        lastCompletedAttack: s.lastCompletedAttack ? attackLifecycle(s, s.lastCompletedAttack) : null,
        lastCancelledAttack: s.lastCancelledAttack ? attackLifecycle(s, s.lastCancelledAttack) : null,
        attackSource: s.attackSource ?? null,
        smackSelectionWeight: STORM_GIANT.side.smackWeight,
        previousSmackMultiplier: 4,
        smackMultiplier: STORM_GIANT.side.smackFrequencyMultiplier,
        autonomousSmackTimer: Math.max(0, (s.nextAutonomous ?? 0) - system.currentTick),
        lastRandomRoll: s.lastRandom ?? null,
        timeSinceAutonomous: s.lastAutonomous === undefined ? null : system.currentTick - s.lastAutonomous,
        sweepDirection: s.autonomous?.direction ?? null,
        autonomousSmacks: s.autonomousCount ?? 0,
        terrainCollisions: s.terrainCollisions ?? 0,
        entityCollisions: s.entityCollisions ?? 0,
        harmlessMisses: s.harmlessMisses ?? 0,
        participatingJoints: rig(s).controls.filter((c) => {
          const profile = (s.jointProfile && c[s.jointProfile]) || c;
          return profile.yaw !== 0 || profile.pitch !== 0 || profile.bend.some((v) => v !== 0);
        }).length,
        jointProfile: s.jointProfile ?? "idle",
        blocksDestroyed: null,
        explosionImpacts: (s.attack ?? s.lastAttack)?.explosionsSpawnedTotal ?? 0,
        owner,
        phase: s.storm.getProperty("decayed:storm_phases"),
        variant: s.storm.getComponent("minecraft:variant")?.value,
        presentation: readTentacleDamage(s.storm, s.owner),
        form: s.severed ? "severed_" + s.severed : s.devour ? "devour" : "destroyer",
        devourOwnership: s.devour ? devourOwnershipDiagnostics(s.storm, s.lastPublicationTick) : undefined,
        authoredClip:
          s.mode === "holding"
            ? `animation.wither_storm.tentacles.${s.severed ? rig(s).id : rig(s).channel + "." + (s.devour ? "devour_procedural" : "giant")}.grab`
            : s.attack?.kind === "smack"
              ? `animation.wither_storm.tentacles.${s.severed ? rig(s).id : rig(s).channel + "." + (s.devour ? "devour_procedural" : "giant")}.smack`
              : `animation.wither_storm.tentacles.${s.severed ? rig(s).id : rig(s).channel + "." + (s.devour ? "devour_procedural" : "giant")}.${s.weight >= 0.99 ? "pose" : s.extra > 0.5 ? "idle55" : "idle"}`,
        grabWeight: s.grabWeight ?? 0,
        extension: s.extension ?? 1,
        layoutSource: s.severed
          ? "Severed ancestry + persistent authored position/scale layout"
          : s.devour
            ? "Devour ancestry + authored body layout"
            : "animation.wither_storm.giant_attachment + retained phase_procedural growth/attachment layout",
        presentationMetrics: TENTACLE_DAMAGE_METRICS,
        diagnosticVersion: GIANT_DIAGNOSTIC_VERSION,
        impactVersion: "tentacle-explosions-1",
        effects: STORM_GIANT_EFFECTS,
        stateAgeTicks: system.currentTick - s.entered,
        attackAgeTicks: s.attack ? system.currentTick - s.attack.started : undefined,
        simulationSeconds: (system.currentTick - 1) / 20,
        idlePhaseSeconds: playbackTime(s),
        blendProgress: s.weight,
        tick: system.currentTick,
        lastProcessedTick: s.tick,
        tickGap: s.tickGap,
        updatesThisTick: s.tick === system.currentTick ? s.updateCount : 0,
        chain: rig(s).joints,
        mode: s.mode,
        gripState: s.gripState,
        gripHistory: s.gripHistory,
        target: s.target?.id,
        victim: s.victim?.id,
        escapeEffort: s.effort,
        pose: s.motion,
        command: s.command,
        idleWeight: 1 - s.weight,
        gripDebug: rig(s).terminalGrip ? gripDiagnostic(s) : undefined,
        rootBone: rig(s).joints[0],
        terminalBone: rig(s).tipBone,
        root: s.chain?.root,
        tip: s.chain?.tip,
        grip: s.chain?.grip,
        gripDistance:
          s.target?.isValid && s.chain
            ? tentacleDistance(s.target.getAABB().center, s.chain.grip)
            : undefined,
        retry: s.retry,
        surface: s.surface,
        terrainDistance: s.surface?.distance,
        ikError: s.ikError,
        collision: s.collision,
        collisionContact: s.collisionContact,
        attack: s.attack,
        lastAttack: s.lastAttack,
        previousPose: s.previousPose,
        angularVelocity: s.velocity,
        largestJointDelta: s.largestJointDelta,
        jointAngles: s.jointAngles,
        profile: (() => {
          const p = readGiantProfile(s.key);
          return (
            p && {
              enabled: p.enabled,
              until: p.until,
              thresholdMs: p.thresholdMs,
              peakMs: p.peakMs,
              last: p.last,
            }
          );
        })(),
        timingUnits: "synchronous wall ms; attack.executionMs is cumulative attack-handler wall ms",
        reason: s.reason,
        executionMs: s.executionMs,
      }
    : undefined;
};
registerGiantTentacleForce((kind, token, source) => {
  if (!/^(lower[1-6]|giant_left|giant_right)$/.test(token)) return false;
  const reply = (text: string) => (source instanceof Player ? source.sendMessage(text) : console.warn(text)),
    storms = source?.isValid
      ? tentacleHosts().filter(
          (storm) =>
            stormGiantEligible(storm) &&
            storm.dimension.id === source.dimension.id &&
            tentacleDistance(storm.location, source.location) <= 160,
        )
      : [];
  const storm =
      storms.find((s) => s.id === source?.id) ??
      storms.sort(
        (a, b) =>
          tentacleDistance(a.location, source!.location) - tentacleDistance(b.location, source!.location),
      )[0],
    s =
      storm &&
      states.get(
        storm.id +
          "/" +
          (severedTentacleLane(storm)
            ? "severed_" + severedTentacleLane(storm) + "_"
            : isDevourTentacleForm(storm)
              ? "devour_"
              : "") +
          token,
      );
  if (!s) {
    if (storm && storm.getComponent("minecraft:skin_id")?.value === 3)
      reply(
        JSON.stringify({ owner: token, serverOwner: "uninitialized", ...devourOwnershipDiagnostics(storm) }),
      );
    reply(token + ": no initialized tentacle within 160 blocks");
    return true;
  }
  if (proximityBlocked(s)) {
    reply(token + ": procedural tentacle inactive outside player range");
    return true;
  }
  if (s.severed) {
    reply(token + ": Severed terrain attacks are disabled");
    return true;
  }
  try {
    const hit = surface(s, kind === "stab"),
      target = !hit && kind === "smack" ? findTarget(s) : undefined,
      ok = hit ? startAttack(s, kind, hit, true) : !!target && startEntitySmack(s, target, true);
    sync(s);
    reply(token + ": " + (ok ? "started " + kind : s.reason + "; no valid terrain attack"));
  } catch (error) {
    reply(token + ": unavailable terrain");
    reportCaughtError("systems/stormGiantTentacle", "force giant", error, { cooldownTicks: 100 });
  }
  return true;
});
registerGiantTentacleControl((message, sourceEntity) => {
  const [owner, command = "status", thresholdText] = message.trim().toLowerCase().split(/\s+/),
    reply = (text: string) =>
      sourceEntity instanceof Player ? sourceEntity.sendMessage(text) : console.warn(text),
    storm =
      sourceEntity?.isValid &&
      tentacleHosts()
        .filter(stormGiantEligible)
        .filter(
          (s) =>
            s.dimension.id === sourceEntity.dimension.id &&
            tentacleDistance(s.location, sourceEntity.location) <= 160,
        )
        .sort(
          (a, b) =>
            tentacleDistance(a.location, sourceEntity.location) -
            tentacleDistance(b.location, sourceEntity.location),
        )[0];
  if (!storm) {
    reply("No initialized Destroyer, Devour or active Severed Storm within 160 blocks");
    return;
  }
  const selected = [...states.values()].filter(
    (s) =>
      s.storm.id === storm.id &&
      (owner === "all" ||
        rig(s).id === owner ||
        ((s.devour || s.severed) && rig(s).id.endsWith("_" + owner))),
  );
  if (!selected.length) {
    reply("Use an initialized lower1..lower6, giant_left, giant_right or all");
    return;
  }
  if (command === "contact_debug") {
    if (selected.some((s) => !rig(s).side) || owner === "all" || !["on", "off"].includes(thresholdText)) {
      reply("Use giant_left or giant_right contact_debug on/off");
      return;
    }
    for (const s of selected) setGiantContactDebug(storm.id, rig(s).id, thresholdText === "on");
    reply(owner + ": contact particles " + thresholdText + " (1200 ticks when enabled)");
    return;
  }
  if (command === "status" && selected.length === 1 && giantContactDebugEnabled(storm.id, owner)) {
    reply(stormGiantContactStatus(selected[0].attack ?? selected[0].lastAttack, owner));
    return;
  }
  if (command === "smack_random") {
    for (const s of selected) {
      const ok = startAutonomousSmack(s, true);
      sync(s);
      reply(rig(s).id + ": " + (ok ? "started autonomous smack" : s.reason));
    }
    return;
  }
  if (
    typeof __DECAYED_DEVELOPMENT__ !== "undefined" &&
    !__DECAYED_DEVELOPMENT__ &&
    ["profile_on", "profile_off", "debug_on", "debug_off"].includes(command)
  ) {
    reply("Development diagnostics unavailable in release build");
    return;
  }
  if (command === "profile_on" || command === "profile_off") {
    const threshold = thresholdText === undefined ? 50 : Number(thresholdText);
    if (!Number.isFinite(threshold) || threshold < 1 || threshold > 1000) {
      reply("Spike threshold must be 1..1000 ms");
      return;
    }
    for (const s of selected) giantProfile(s.key, system.currentTick, command === "profile_on", threshold);
    reply(
      GIANT_DIAGNOSTIC_VERSION + ": " + owner + " " + command + "; 600 ticks, threshold " + threshold + " ms",
    );
    return;
  }
  if (command === "history" || command === "dump") {
    for (const s of selected) {
      const trace = readGiantProfile(s.key),
        capture = trace?.spike?.frames ?? trace?.history ?? [];
      reply(
        rig(s).id +
          ": " +
          capture.length +
          " retained profiler frames (capture " +
          (trace?.enabled ? "enabled" : "disabled") +
          "; not collision frames)",
      );
      const summary =
        "[storm-giant-attack] " +
        JSON.stringify({
          owner: rig(s).id,
          contactDebug: command === "dump" ? readGiantContactDebug(s.storm.id, rig(s).id) : undefined,
          current: s.attack ? attackLifecycle(s) : null,
          lastCompleted: s.lastCompletedAttack ? attackLifecycle(s, s.lastCompletedAttack) : null,
          lastCancelled: s.lastCancelledAttack ? attackLifecycle(s, s.lastCancelledAttack) : null,
          attack: attackLifecycle(s),
        });
      if (command === "dump") console.warn(summary);
      else reply(summary);
      for (let i = 0; i < capture.length; i += 3) {
        const text =
          "[storm-giant-history] " +
          JSON.stringify({ version: GIANT_DIAGNOSTIC_VERSION, key: s.key, frames: capture.slice(i, i + 3) });
        if (command === "dump") console.warn(text);
        else reply(text);
      }
    }
    return;
  }
  if (command === "summary" || (owner === "all" && command === "status")) {
    reply(
      JSON.stringify({
        version: GIANT_DIAGNOSTIC_VERSION,
        tick: system.currentTick,
        metrics: STORM_GIANT_METRICS,
        proximity: readStormGiantRuntime().proximity,
        impactVersion: "tentacle-explosions-1",
        effects: STORM_GIANT_EFFECTS,
        recentSpikes: readGiantSpikes(),
        owners: selected.map((s) => ({
          owner: rig(s).id,
          mode: s.mode,
          stage: s.attack?.stage,
          effectCounts: attackEffects(s.attack ?? s.lastAttack),
          attackLifecycle: attackLifecycle(s),
          executionMs: s.executionMs,
          profile: !!readGiantProfile(s.key)?.enabled,
          ikError: s.ikError,
          reason: s.reason,
        })),
      }),
    );
    return;
  }
  for (const s of selected) {
    if (command === "release") release(s, "manual");
    else if (command === "hurt") reactTentacle(s.storm, s.owner);
    else if (command === "damage") {
      const tier = Number(thresholdText);
      if (!Number.isInteger(tier) || tier < 0 || tier > 6) {
        reply("Damage preview tier must be 0..6");
        continue;
      }
      previewTentacleDamage(s.storm, s.owner, tier);
    } else if (command === "damage_clear") previewTentacleDamage(s.storm, s.owner, undefined);
    else if (command === "grab") {
      if (rig(s).side) {
        reply("Side tentacles cannot grab");
        continue;
      }
      const target = findTarget(s);
      if (!target) {
        reply("No eligible nearby capture target");
        continue;
      }
      if (s.attack) release(s, "forced grab approach");
      s.target = target;
      claim(s, target);
      s.mode = "reaching";
      s.entered = system.currentTick;
      s.reason = "forced validated grab approach";
    } else if (command === "debug_on" || command === "debug_off") {
      s.debug = command === "debug_on";
      if (rig(s).side) setGiantContactDebug(storm.id, rig(s).id, s.debug);
    }
    reply(JSON.stringify(readStormGiant(storm.id, rig(s).id)));
  }
});
world.beforeEvents.entityHurt.subscribe(
  profileCallback("systems/stormGiantTentacle/event:EntityHurtBeforeEventSignal", (event) => {
    const s = hitboxes.get(event.hurtEntity.id);
    if (!s) return;
    event.cancel = true;
    const source = event.damageSource.damagingEntity;
    if (
      (event.damage !== undefined && (!Number.isFinite(event.damage) || event.damage <= 0)) ||
      (event.damageSource.cause !== undefined &&
        ![EntityDamageCause.entityAttack, EntityDamageCause.projectile].includes(event.damageSource.cause)) ||
      !source?.isValid ||
      stormInternalTargetReason(source, s.storm) ||
      (event.damageSource.damagingProjectile &&
        stormInternalTargetReason(event.damageSource.damagingProjectile, s.storm)) ||
      s.hitTick === system.currentTick ||
      (!event.damageSource.damagingProjectile &&
        tentacleDistance(source.location, s.chain?.grip ?? s.storm.location) > 6)
    )
      return;
    if (system.currentTick - s.hitTick > TENTACLE_DEFENSE.ESCAPE_COMBO_TIMEOUT) s.hits = 0;
    s.hitTick = system.currentTick;
    const generation = s.generation,
      entity = event.hurtEntity,
      point = s.chain?.grip ?? entity.location;
    scheduleNextTick(
      "systems/stormGiantTentacle",
      "critical",
      () =>
        measureGiant(s.key, "hitboxDamage", () => {
          const at = Date.now();
          if (states.get(s.key) !== s || s.generation !== generation || !s.storm.isValid || !entity.isValid) {
            STORM_GIANT_METRICS.staleResults++;
            giantCount(s.key, "staleResults");
            return;
          }
          s.hits++;
          hurtTentacle(s.storm, s.owner);
          tentacleHitParticle(entity, point);
          if (s.victim && s.hits >= TENTACLE_DEFENSE.ESCAPE_HITS_REQUIRED) release(s, "hit escape");
          TENTACLE_DAMAGE_METRICS.hitboxMs += Date.now() - at;
        }),
      250,
    );
  }),
  { entityFilter: { type: "decayed:storm_tentacle_hitbox" } },
);
onStormReloadCleanup((ids) => {
  for (const state of [...states.values()]) if (ids.has(state.storm.id)) forget(state, "reload");
  for (const id of ids) {
    contexts.delete(id);
    devourCandidates.delete(id);
    bodyService.delete(id);
    forgetStormTentacleProximity(id);
    sleepingBodies.delete(id);
  }
});

registerTentacleCandidates(() =>
  [...states.values()].flatMap((s) => {
    try {
      return s.storm.isValid && stormGiantEligible(s.storm) && giantChainVisible(rigIndex(s), s.damage)
        ? [
            {
              key: s.key,
              encounter: tentacleEncounter(s.storm),
              dimension: s.storm.dimension.id,
              points: (s.chain ?? fk(s, GIANT_REST)).points,
              exempt: rig(s).side,
            },
          ]
        : [];
    } catch (error) {
      reportCaughtError("tentacleSelection", "sample chain", error, { cooldownTicks: 100 });
      return [];
    }
  }),
);

import {pursuitSpeed} from "./stormPursuit.js";
import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import type { Dimension, Entity, Player, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { CHASE_STOP_RADIUS, FLIGHT_STYLE_DEFAULTS, chaseTranslationAllowed, resolveTerrainFlight, sampleFlightOffsets } from "./stormHuntFlight.js";
import type { FlightCarrierState, TerrainFlight } from "./stormHuntFlight.js";
import { createRouteState, routeDirection, updateRoute } from "./stormRoutePlanner.js";
import type { RouteState } from "./stormRoutePlanner.js";
import { STORM_MOTION_OWNER, claimStormMotionOwner, stormBodyOrientationHeld } from "./stormMotionOwnership.js";
import { isStormHuntEligible } from "./stormHuntEligibility.js";
import { renderStormDebugParticles, setStormDebugParticles, STORM_DEBUG_PARTICLE_TAG } from "./stormHuntDebug.js";
import { updateStormDistraction } from "./stormDistraction.js";
import type { StormDistractionFocus } from "./stormDistraction.js";
import { isStructureAttackActive } from "../storm_head/structureTargets.js";
import { setStormPrimaryTargetReader } from "../storm_head/state.js";
import { stormCatalystDestination,steerStormToward,stormMovementMultiplier } from "./stormCatalystAttraction.js";

const TPS = 20,
  TICK_INTERVAL = 1,
  NODE_DECAY_TICKS = 20,
  DEBUG_TICKS = 10,
  REGEN_TICKS = 180,
  REGEN_AMOUNT = 5;
const AMULET_ID = "decayed:amulet",
  OVERLAY_TAG = "storm_debug_overlay";

const PLAYER_NODE_INTERVAL = TPS * 20,
  PLAYER_NODE_TTL = TPS * 70,
  PLAYER_NODE_LIMIT = 3,
  MAX_NODES_TOTAL = 12,
  SNAP_DISTANCE = 58,
  LIVE_ACQUIRE_RADIUS = 220;
const TRAVEL_DISTANCE = 2200,
  INVESTIGATE_DISTANCE = 95,
  DISENGAGE_DISTANCE = 15;
const CHASE_TRIGGER_DISTANCE = 34,
  CHASE_NOISE_MAX_START = 180,
  CHASE_AGGRESSIVE_MAX_START = 160,
  CHASE_HARD_RELEASE_DISTANCE = 230;
const CHASE_NOISE = 190,
  CHASE_RELEASE_NOISE = 105,
  CHASE_RELEASE_DISTANCE = 60,
  CHASE_MIN_TICKS = TPS * 14,
  CHASE_TIMEOUT = TPS * 55,
  CHASE_RELEASE_TICKS = TPS * 6,
  CHASE_COOLDOWN_MIN = TPS * 14,
  CHASE_COOLDOWN_MAX = TPS * 28;
const TARGET_LOCK_TICKS = TPS * 8,
  TARGET_REPLACE_FACTOR = 1.8;
const DISTRACTION_ROLL_MIN = TPS * 8,
  DISTRACTION_ROLL_MAX = TPS * 20,
  DISTRACTION_MIN = TPS * 15,
  DISTRACTION_MAX = TPS * 45,
  DISTRACTION_COOLDOWN_MIN = TPS * 90,
  DISTRACTION_COOLDOWN_MAX = TPS * 180;
const STUCK_CHECK_INTERVAL = TPS * 2,
  STUCK_MIN_MOVE = 1.25,
  STUCK_REQUIRED = 2,
  RECOVERY_TICKS = TPS * 4;
const AMULET_SCAN_MIN = 24,
  AMULET_SCAN_MAX = 44,
  AMULET_FALLBACK_SCAN = TPS * 10,
  AMULET_FALLBACK_RADIUS = 2048;

export const STORM_HUNT_DEFAULTS = {
  enabled: true,
  huntRadius: 4200,
  searchDistance: 4200,
  targetTimeout: 10,
  searchInterval: 10,
  maxChaseDistance: TRAVEL_DISTANCE,
  targetSwitchChance: 0.12,
  verticalTolerance: 120,
  mode: "aggressive",
  forcedPlayerId: "",
  detourScale: 1,
  retreatChance: 0.085,
  sniffStartNear: 360,
  sniffStartFar: 620,
  sniffFullNear: 90,
  sniffFullFar: 170,
} as const;

type Runtime = {
  enabled: boolean;
  huntRadius: number;
  searchDistance: number;
  targetTimeout: number;
  searchInterval: number;
  maxChaseDistance: number;
  targetSwitchChance: number;
  verticalTolerance: number;
  mode: string;
  forcedPlayerId: string;
  detourScale: number;
  retreatChance: number;
  sniffStartNear: number;
  sniffStartFar: number;
  sniffFullNear: number;
  sniffFullFar: number;
};
const HUNT_RUNTIME: Runtime = { ...STORM_HUNT_DEFAULTS };

const SPEED = {
  roam: 0.36,
  travel: 0.42,
  searchExplore: 0.32,
  searchSniff: 0.35,
  investigate: 0.31,
  chase: 0.33,
  lost: 0.38,
  distracted: 0.39,
  recovery: 0.58,
} as const;
const MOVEMENT_SPEED_SCALE = 0.65;
const TURN = {
  roam: 0.17,
  travel: 0.23,
  search: 0.31,
  investigate: 0.48,
  chase: 0.56,
  lost: 0.25,
  distracted: 0.34,
  recovery: 0.5,
} as const;
const ACCEL = {
  roam: 0.045,
  travel: 0.052,
  search: 0.062,
  investigate: 0.075,
  chase: 0.105,
  lost: 0.052,
  distracted: 0.062,
  recovery: 0.12,
} as const;
const MOTION_STYLE = {
  ...FLIGHT_STYLE_DEFAULTS,
  verticalBreathAmp: 0.85,
  horizontalSwayAmp: 0.66,
  randomOffsetStrength: 0.09,
  randomOffsetLerp: 0.05,
};
const NOISE_GAIN = {
  ambient: 0.5,
  break: 4,
  place: 3,
  hit: 5,
  explosion: 22,
  mobKill: 8,
  playerDeath: 26,
  manual: 10,
} as const;

type NodeKind = "scent" | "lost";
type HuntMode = "roam" | "travel" | "search" | "investigate" | "chase" | "lost" | "distracted" | "recovery";
type TargetKind =
  | "node"
  | "player"
  | "amulet_player"
  | "amulet_item"
  | "forced"
  | "lost"
  | "firework"
  | "structure";
type ScentNode = {
  id: string;
  dimId: string;
  x: number;
  y: number;
  z: number;
  kind: NodeKind;
  reason: string;
  ownerId: string;
  entityId: string;
  strength: number;
  scent: number;
  noise: number;
  priority: number;
  bornTick: number;
  lastTick: number;
  ttl: number;
};
type HuntTarget = {
  kind: TargetKind;
  targetType: string;
  reason: string;
  why: string;
  anchor: Vector3;
  entity?: Entity;
  ownerId?: string;
  entityId?: string;
  node?: ScentNode;
  noise: number;
  confidence: number;
  aggressive: boolean;
  weight?: number;
  external?: StormDistractionFocus;
};
type PlayerState = {
  loc: Vector3;
  dimension: Dimension;
  noise: number;
  scent: number;
  hasAmulet: boolean;
  nextInventoryScan: number;
  nextTrailTick: number;
  lastStormDistance: number;
};
type StormState = FlightCarrierState & {
  seedA: number;
  seedB: number;
  motionX: number;
  motionY: number;
  motionZ: number;
  lastYaw: number;
  orientationHeld: boolean;
  heldYaw: number;
  mode: HuntMode;
  modeReason: string;
  target: HuntTarget | null;
  targetKey: string;
  targetWhy: string;
  targetNoise: number;
  targetLockUntil: number;
  nextTargetTick: number;
  strongestNode: ScentNode | null;
  strongestNodeScore: number;
  confidence: number;
  alert: number;
  frustration: number;
  amuletActive: boolean;
  lastAnchor: Vector3;
  flightTargetDistance: number;
  route: RouteState;
  searchCenter: Vector3;
  searchCenterKey: string;
  searchAngle: number;
  searchBlend: number;
  roamAngle: number;
  roamTurnTick: number;
  chaseActive: boolean;
  chaseMoveActive: boolean;
  chaseStartTick: number;
  chaseUntil: number;
  chaseReleaseTicks: number;
  chaseCooldownUntil: number;
  distractionUntil: number;
  distractionCooldownUntil: number;
  nextDistractionRoll: number;
  distractionAngle: number;
  nextAmuletFallbackScan: number;
  debugMode: string;
  debugUntil: number;
  flightWobble?: ReturnType<typeof sampleFlightOffsets>;
  flightDebug?: TerrainFlight;
  nextStuckCheck: number;
  watchLoc: Vector3;
  stuckChecks: number;
  recoveryUntil: number;
  claimBlocked: number;
};

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const randInt = (a: number, b: number): number => Math.floor(rand(a, b + 1));
const copy = (p: Vector3): Vector3 => ({ x: p.x, y: p.y, z: p.z });
const distSqXZ = (a: Vector3, b: Vector3): number => {
  const x = a.x - b.x,
    z = a.z - b.z;
  return x * x + z * z;
};
const distXZ = (a: Vector3, b: Vector3): number => Math.sqrt(distSqXZ(a, b));
const distSq3 = (a: Vector3, b: Vector3): number => {
  const x = a.x - b.x,
    y = a.y - b.y,
    z = a.z - b.z;
  return x * x + y * y + z * z;
};
const norm = (x: number, z: number): { x: number; z: number } => {
  const m = Math.hypot(x, z) || 1;
  return { x: x / m, z: z / m };
};
const smoothstep = (v: number): number => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const hash01 = (s: string): number => hash(s) / 4294967295;
const hasTag = (e: Entity | Player | undefined | null, t: string): boolean => {
  try {
    return !!e?.hasTag(t);
  } catch (error) {
    reportCaughtError("systems/stormHunt", "return !!e?.hasTag(t) at source line 71", error);
    return false;
  }
};
const valid = (e: Entity | Player | undefined | null): e is Entity | Player => {
  try {
    return !!e?.isValid;
  } catch (error) {
    reportCaughtError("systems/stormHunt", "return !!e?.isValid at source line 72", error);
    return false;
  }
};
const isSpectator = (p: Player): boolean => {
  try {
    return String(p.getGameMode()).toLowerCase().includes("spectator");
  } catch (error) {
    reportCaughtError(
      "systems/stormHunt",
      'return String(p.getGameMode()).toLowerCase().includes("spectator") at source line 73',
      error,
    );
    return false;
  }
};
const targetable = (p: Player, dimId = ""): boolean =>
  valid(p) && !isSpectator(p) && (!dimId || p.dimension.id === dimId);
const players = (): Player[] =>
  cache.players?.length
    ? cache.players
    : (() => {
        try {
          return (countRuntimeOperation("entityQueries"), world.getAllPlayers());
        } catch (error) {
          reportCaughtError("systems/stormHunt", "return world.getAllPlayers() at source line 75", error);
          return [];
        }
      })();
const aiAction = (e: Entity): number => {
  try {
    const v = (countRuntimeOperation("dynamicReads"), e.getDynamicProperty("q_last_action"));
    return typeof v === "number" ? v : 0;
  } catch (error) {
    reportCaughtError(
      "systems/stormHunt",
      'const v=e.getDynamicProperty("q_last_action");return typeof v==="number"?v:0 at source line 76',
      error,
    );
    return 0;
  }
};
const aiName = (e: Entity): string =>
  aiAction(e) === 0 ? "aggressive" : aiAction(e) === 1 ? "defensive" : aiAction(e) === 2 ? "siege" : "none";
const yawTo = (a: Vector3, b: Vector3): number => (Math.atan2(-(b.x - a.x), b.z - a.z) * 180) / Math.PI;
const stepYaw = (current: number, target: number, step: number): number => {
  const d = ((target - current + 540) % 360) - 180;
  return (current + (Math.abs(d) <= step ? d : Math.sign(d) * step) + 360) % 360;
};

const stormStates = new Map<string, StormState>(),
  playerStates = new Map<string, PlayerState>(),
  scentPools = new Map<string, ScentNode[]>(),
  eventStamp = new Map<string, number>(),
  trackedAmulets = new Map<string, Entity>();
setStormPrimaryTargetReader((storm) => stormStates.get(storm.id)?.target ?? null);
let nodeSeq = 0,
  lastSample = -99999;
const noiseDebug = { enabled: false };

const activeStorms = (): Entity[] => {
  const out: Entity[] = [],
    seen = new Set<string>();
  for (const d of cache.mainStormDragons ?? cache.dragons ?? []) {
    if (!isStormHuntEligible(d) || seen.has(d.id)) continue;
    seen.add(d.id);
    out.push(d);
  }
  return out;
};
const poolFor = (dimId: string): ScentNode[] => {
  let p = scentPools.get(dimId);
  if (!p) {
    p = [];
    scentPools.set(dimId, p);
  }
  return p;
};
const evidence = (n: ScentNode, now: number): number => {
  const fresh = clamp(1 - (now - n.lastTick) / Math.max(1, n.ttl), 0, 1);
  return (n.strength * 0.48 + n.scent * 0.42 + n.noise * 0.1) * fresh * n.priority;
};
const enforceBudget = (): void => {
  const all: { dimId: string; node: ScentNode }[] = [];
  for (const [dimId, pool] of scentPools) for (const node of pool) all.push({ dimId, node });
  if (all.length <= MAX_NODES_TOTAL) return;
  const now = system.currentTick;
  all.sort((a, b) => evidence(a.node, now) - evidence(b.node, now));
  const dead = new Set(all.slice(0, all.length - MAX_NODES_TOTAL).map((v) => v.node.id));
  for (const [dimId, pool] of scentPools) {
    for (let i = pool.length - 1; i >= 0; i--) if (dead.has(pool[i].id)) pool.splice(i, 1);
    if (!pool.length) scentPools.delete(dimId);
  }
};
const removeNode = (dimId: string, id: string): void => {
  const pool = scentPools.get(dimId);
  if (!pool) return;
  const i = pool.findIndex((n) => n.id === id);
  if (i >= 0) pool.splice(i, 1);
  if (!pool.length) scentPools.delete(dimId);
};
const prunePlayerNodes = (dimId: string, ownerId: string): void => {
  const pool = scentPools.get(dimId);
  if (!pool) return;
  const owned = pool
    .filter((n) => n.kind === "scent" && n.ownerId === ownerId)
    .sort((a, b) => b.lastTick - a.lastTick);
  for (const n of owned.slice(PLAYER_NODE_LIMIT)) removeNode(dimId, n.id);
};
const addNode = (
  dim: Dimension,
  loc: Vector3,
  opts: {
    kind: NodeKind;
    reason: string;
    ownerId?: string;
    entityId?: string;
    strength: number;
    scent: number;
    noise: number;
    priority?: number;
    ttl?: number;
  },
): ScentNode => {
  const now = system.currentTick,
    n: ScentNode = {
      id: `storm_node_${++nodeSeq}`,
      dimId: dim.id,
      x: loc.x,
      y: loc.y,
      z: loc.z,
      kind: opts.kind,
      reason: opts.reason,
      ownerId: opts.ownerId ?? "",
      entityId: opts.entityId ?? "",
      strength: Math.max(0.1, opts.strength),
      scent: Math.max(0, opts.scent),
      noise: Math.max(0, opts.noise),
      priority: opts.priority ?? 1,
      bornTick: now,
      lastTick: now,
      ttl: opts.ttl ?? PLAYER_NODE_TTL,
    };
  poolFor(dim.id).push(n);
  if (n.ownerId) prunePlayerNodes(dim.id, n.ownerId);
  enforceBudget();
  return n;
};

const getPlayerState = (p: Player): PlayerState => {
  let s = playerStates.get(p.id);
  if (s) return s;
  s = {
    loc: copy(p.location),
    dimension: p.dimension,
    noise: 0,
    scent: 0,
    hasAmulet: false,
    nextInventoryScan: 0,
    nextTrailTick: 0,
    lastStormDistance: Infinity,
  };
  playerStates.set(p.id, s);
  return s;
};
const inventoryHasAmulet = (p: Player): boolean => {
  try {
    const c = p.getComponent("minecraft:inventory")?.container;
    if (!c) return false;
    for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === AMULET_ID) return true;
  } catch (error) {
    reportCaughtError(
      "systems/stormHunt",
      'const c=p.getComponent("minecraft:inventory")?.container;if(!c)return false;for(let i=0;i<c.size;i++)if(c.getItem(i)?.typeId===AMULET_ID)ret at source line 94',
      error,
    );
  }
  return false;
};
const playerHasAmulet= (p: Player, s: PlayerState): boolean => {
  const now = system.currentTick;
  if (now >= s.nextInventoryScan) {
    s.hasAmulet = inventoryHasAmulet(p);
    s.nextInventoryScan = now + randInt(AMULET_SCAN_MIN, AMULET_SCAN_MAX);
  }
  return s.hasAmulet;
};
const isAmuletItem = (e: Entity | undefined | null): e is Entity => {
  if (!valid(e) || e.typeId !== "minecraft:item") return false;
  try {
    return e.getComponent("minecraft:item")?.itemStack.typeId === AMULET_ID;
  } catch (error) {
    reportCaughtError(
      "systems/stormHunt",
      'return e.getComponent("minecraft:item")?.itemStack.typeId===AMULET_ID at source line 96',
      error,
    );
    return false;
  }
};
const findPlayer = (id: string, dimId = ""): Player | undefined =>
  players().find((p) => p.id === id && targetable(p, dimId));
const nearestStorm = (
  dim: Dimension,
  loc: Vector3,
  storms = activeStorms(),
): { storm: Entity; dist: number; state: StormState } | null => {
  let best: Entity | undefined,
    d = Infinity;
  for (const s of storms) {
    if (s.dimension.id !== dim.id) continue;
    const q = distSqXZ(s.location, loc);
    if (q < d) {
      d = q;
      best = s;
    }
  }
  return best ? { storm: best, dist: Math.sqrt(d), state: getStormState(best) } : null;
};
const getStormState = (e: Entity): StormState => {
  let s = stormStates.get(e.id);
  if (s) return s;
  const loc = e.location,
    seed = hash(e.id),
    rot = e.getRotation();
  s = {
    seedA: hash01(e.id + "a"),
    seedB: hash01(e.id + "b"),
    motionX: 0,
    motionY: 0,
    motionZ: 0,
    lastYaw: rot.y,
    orientationHeld: false,
    heldYaw: rot.y,
    mode: "roam",
    modeReason: "init",
    target: null,
    targetKey: "",
    targetWhy: "none",
    targetNoise: 0,
    targetLockUntil: 0,
    nextTargetTick: 0,
    strongestNode: null,
    strongestNodeScore: 0,
    confidence: 0.22,
    alert: 0.12,
    frustration: 0,
    amuletActive: false,
    lastAnchor: copy(loc),
    flightTargetDistance: Infinity,
    route: createRouteState(seed),
    searchCenter: copy(loc),
    searchCenterKey: "",
    searchAngle: hash01(e.id + "search") * Math.PI * 2,
    searchBlend: 0,
    roamAngle: hash01(e.id + "roam") * Math.PI * 2,
    roamTurnTick: 0,
    chaseActive: false,
    chaseMoveActive: true,
    chaseStartTick: 0,
    chaseUntil: 0,
    chaseReleaseTicks: 0,
    chaseCooldownUntil: 0,
    distractionUntil: 0,
    distractionCooldownUntil: 0,
    nextDistractionRoll: 0,
    distractionAngle: hash01(e.id + "distract") * Math.PI * 2,
    nextAmuletFallbackScan: 0,
    debugMode: "",
    debugUntil: 0,
    nextStuckCheck: system.currentTick + STUCK_CHECK_INTERVAL,
    watchLoc: copy(loc),
    stuckChecks: 0,
    recoveryUntil: 0,
    claimBlocked: 0,
  };
  stormStates.set(e.id, s);
  return s;
};

const reportNoise = (dim: Dimension, loc: Vector3, amount: number, reason: string, p?: Player): void => {
  if (!noiseDebug.enabled) return;
  const n = nearestStorm(dim, loc),
    msg = n
      ? `§7[StormNoise] ${amount >= 0 ? "+" : ""}${amount.toFixed(1)} ${reason} -> ${n.state.alert.toFixed(2)} @ ${Math.floor(n.dist)}b`
      : `§7[StormNoise] ${amount.toFixed(1)} ${reason} -> no storm`;
  if (p) {
    try {
      p.sendMessage(msg);
    } catch (error) {
      reportCaughtError("systems/stormHunt", "p.sendMessage(msg) at source line 101", error);
    }
    return;
  }
  for (const q of players())
    if (targetable(q, dim.id) && distSqXZ(q.location, loc) < 14400)
      try {
        q.sendMessage(msg);
      } catch (error) {
        reportCaughtError("systems/stormHunt", "q.sendMessage(msg) at source line 101", error);
      }
};
const strengthenLatestNode = (p: Player, s: PlayerState, amount: number): void => {
  const pool = scentPools.get(p.dimension.id) ?? [],
    node = pool
      .filter((n) => n.ownerId === p.id && n.kind === "scent")
      .sort((a, b) => b.lastTick - a.lastTick)[0];
  if (!node) return;
  node.strength = clamp(node.strength + amount * 0.18, 0, 320);
  node.scent = clamp(node.scent + amount * 0.12, 0, 320);
  node.noise = clamp(node.noise + amount * 0.3, 0, 320);
  node.lastTick = system.currentTick;
};
const pushPlayerNoise = (p: Player, loc: Vector3, amount: number, reason: string): void => {
  if (!targetable(p)) return;
  const s = getPlayerState(p);
  s.noise = clamp(s.noise + amount, 0, 220);
  s.scent = clamp(s.scent + amount * 0.24, 0, 220);
  strengthenLatestNode(p, s, amount);
  reportNoise(p.dimension, loc, amount, reason, p);
};
const eventReady = (key: string, gap: number): boolean => {
  const t = system.currentTick,
    last = eventStamp.get(key) ?? -99999;
  if (t - last < gap) return false;
  eventStamp.set(key, t);
  return true;
};

const samplePlayers = (storms: Entity[]): void => {
  const now = system.currentTick,
    live = new Set<string>(),
    activeDims = new Set(storms.map((s) => s.dimension.id));
  for (const p of players()) {
    if (!valid(p) || isSpectator(p)) continue;
    live.add(p.id);
    const s = getPlayerState(p),
      loc = copy(p.location),
      moved = Math.sqrt(distSq3(s.loc, loc));
    if (s.dimension.id !== p.dimension.id && activeDims.has(s.dimension.id))
      addNode(s.dimension, s.loc, {
        kind: "lost",
        reason: "dimension_shift",
        ownerId: p.id,
        entityId: p.id,
        strength: 14,
        scent: 8,
        noise: s.noise * 0.45,
        priority: 1.1,
        ttl: TPS * 90,
      });
    s.noise = Math.max(0, s.noise * 0.96 - 0.04);
    s.scent = clamp(s.scent * 0.95 + 0.6 + Math.min(moved * 0.18, 2.6), 0, 220);
    const near = activeDims.has(p.dimension.id) ? nearestStorm(p.dimension, loc, storms) : null,
      stormDist = near?.dist ?? Infinity,
      amulet = playerHasAmulet(p, s);
    s.lastStormDistance = stormDist;
    if (activeDims.has(p.dimension.id) && now >= s.nextTrailTick) {
      const strength = Math.max(10, 10 + Math.min(moved * 0.25, 4) + s.noise * 0.08 + (amulet ? 5 : 0));
      addNode(p.dimension, loc, {
        kind: "scent",
        reason: amulet ? "amulet_scent" : "ambient_scent",
        ownerId: p.id,
        entityId: p.id,
        strength,
        scent: Math.max(10, strength + s.scent * 0.22),
        noise: s.noise * 0.18,
        priority: amulet ? 1.35 : 1,
        ttl: PLAYER_NODE_TTL,
      });
      s.nextTrailTick = now + PLAYER_NODE_INTERVAL;
    }
    s.loc = loc;
    s.dimension = p.dimension;
  }
  for (const id of playerStates.keys()) if (!live.has(id)) playerStates.delete(id);
};
const decayNodes = (): void => {
  const now = system.currentTick;
  for (const [dimId, pool] of scentPools) {
    for (let i = pool.length - 1; i >= 0; i--) {
      const n = pool[i];
      n.strength *= 0.992;
      n.scent *= 0.994;
      n.noise *= 0.985;
      if (now - n.lastTick > n.ttl || n.strength < 0.25) pool.splice(i, 1);
    }
    if (!pool.length) scentPools.delete(dimId);
  }
  for (const [id, e] of trackedAmulets) if (!isAmuletItem(e)) trackedAmulets.delete(id);
  if (eventStamp.size > 512) for (const [k, t] of eventStamp) if (now - t > TPS * 30) eventStamp.delete(k);
};

const weightedNodePick = (storm: Entity, s: StormState): { node: ScentNode; weight: number } | null => {
  const now = system.currentTick,
    pool = scentPools.get(storm.dimension.id) ?? [];
  let best: { node: ScentNode; weight: number } | null = null,
    current: { node: ScentNode; weight: number } | null = null;
  for (const n of pool) {
    if (now - n.lastTick > n.ttl) continue;
    const d2 = distSqXZ(storm.location, n);
    if (d2 > HUNT_RUNTIME.huntRadius * HUNT_RUNTIME.huntRadius) continue;
    const d = Math.sqrt(d2),
      continuity = s.target?.node?.id === n.id ? 1.3 : 1,
      kind = n.kind === "lost" ? 0.9 : 1,
      w = (evidence(n, now) * continuity * kind) / (d + 24),
      c = { node: n, weight: w };
    if (!best || w > best.weight) best = c;
    if (s.target?.node?.id === n.id) current = c;
  }
  if (current && best && current.weight >= best.weight * 0.72) return current;
  return best;
};
const nodeTarget = (pick: { node: ScentNode; weight: number }): HuntTarget => {
  const n = pick.node,
    fresh = clamp(1 - (system.currentTick - n.lastTick) / n.ttl, 0, 1),
    confidence = clamp(0.24 + fresh * 0.28 + (n.strength / 320) * 0.2, 0.2, 0.72);
  return {
    kind: n.kind === "lost" ? "lost" : "node",
    targetType: n.kind === "lost" ? "LOST" : "NODE",
    reason: n.reason,
    why: `trail ${n.reason}`,
    anchor: { x: n.x, y: n.y, z: n.z },
    node: n,
    ownerId: n.ownerId,
    entityId: n.entityId,
    noise: n.noise,
    confidence,
    aggressive: false,
    weight: pick.weight,
  };
};
const amuletHolderTarget = (storm: Entity): HuntTarget | null => {
  let best: Player | undefined,
    d = Infinity;
  for (const p of players()) {
    if (!targetable(p, storm.dimension.id)) continue;
    const ps = getPlayerState(p);
    if (!playerHasAmulet(p, ps)) continue;
    const q = distSqXZ(storm.location, p.location);
    if (q < d) {
      d = q;
      best = p;
    }
  }
  return best
    ? {
        kind: "amulet_player",
        targetType: "AMULET_PLAYER",
        reason: "amulet_holder",
        why: "amulet override",
        anchor: copy(best.location),
        entity: best,
        ownerId: best.id,
        entityId: best.id,
        noise: 220,
        confidence: 0.98,
        aggressive: true,
      }
    : null;
};
const droppedAmuletTarget = (storm: Entity, s: StormState): HuntTarget | null => {
  const now = system.currentTick;
  if (now >= s.nextAmuletFallbackScan) {
    s.nextAmuletFallbackScan = now + AMULET_FALLBACK_SCAN;
    try {
      for (const e of (countRuntimeOperation("entityQueries"),
      storm.dimension.getEntities({
        type: "minecraft:item",
        location: storm.location,
        maxDistance: Math.min(AMULET_FALLBACK_RADIUS, HUNT_RUNTIME.searchDistance),
      })))
        if (isAmuletItem(e)) trackedAmulets.set(e.id, e);
    } catch (error) {
      reportCaughtError(
        "systems/stormHunt",
        'for(const e of storm.dimension.getEntities({type:"minecraft:item",location:storm.location,maxDistance:Math.min(AMULET_FALLBACK_RADIUS,HUNT_R at source line 112',
        error,
      );
    }
  }
  let best: Entity | undefined,
    d = Infinity;
  for (const e of trackedAmulets.values()) {
    if (!isAmuletItem(e) || e.dimension.id !== storm.dimension.id) continue;
    const q = distSqXZ(storm.location, e.location);
    if (q < d) {
      d = q;
      best = e;
    }
  }
  return best
    ? {
        kind: "amulet_item",
        targetType: "AMULET_ITEM",
        reason: "amulet_drop",
        why: "dropped amulet override",
        anchor: copy(best.location),
        entity: best,
        entityId: best.id,
        noise: 220,
        confidence: 1,
        aggressive: true,
      }
    : null;
};
const forcedTarget = (storm: Entity): HuntTarget | null => {
  const scoped = (countRuntimeOperation("dynamicReads"), storm.getDynamicProperty("decayed:follow_target")),
    id = typeof scoped === "string" ? scoped : HUNT_RUNTIME.forcedPlayerId,
    p = id ? findPlayer(id, storm.dimension.id) : undefined;
  return p
    ? {
        kind: "forced",
        targetType: "FORCED_PLAYER",
        reason: "forced_player",
        why: "command override",
        anchor: copy(p.location),
        entity: p,
        ownerId: p.id,
        entityId: p.id,
        noise: 220,
        confidence: 1,
        aggressive: true,
      }
    : null;
};
const distractionTarget = (focus: StormDistractionFocus | null): HuntTarget | null =>
  focus
    ? {
        kind: focus.kind,
        targetType: focus.kind === "firework" ? "FIREWORK" : "STRUCTURE",
        reason: focus.kind,
        why: focus.kind === "firework" ? "firework distraction" : "constructed area distraction",
        anchor: copy(focus.anchor),
        entityId: focus.sourceId,
        noise: focus.kind === "firework" ? 220 : 35,
        confidence: focus.kind === "firework" ? 0.98 : 0.72,
        aggressive: false,
        external: focus,
      }
    : null;
const targetPriority = (t: HuntTarget | null): number =>
  !t
    ? 0
    : t.kind === "forced"
      ? 1000
      : t.kind === "amulet_player" || t.kind === "amulet_item"
        ? 900
        : t.kind === "firework"
          ? 800
          : t.kind === "player"
            ? 700
            : t.kind === "structure"
              ? 450
              : t.kind === "lost"
                ? 90
                : 100;
const targetKey = (t: HuntTarget | null): string =>
  t
    ? `${t.kind}:${t.node?.id ?? t.entityId ?? Math.floor(t.anchor.x / 8) + ":" + Math.floor(t.anchor.z / 8)}`
    : "";
const resetRoute = (s: StormState, distance: number): void => {
  s.route.point = null;
  s.route.anchorAtPlan = null;
  s.route.until = 0;
  s.route.lastDistance = distance;
  s.route.bestDistance = distance;
  s.route.progressCredit = Math.min(s.route.progressCredit, 55);
  s.route.regressionLimit = Infinity;
};
const setTarget = (storm: Entity, s: StormState, t: HuntTarget | null, lock = true): HuntTarget | null => {
  const key = targetKey(t),
    changed = key !== s.targetKey;
  s.target = t;
  s.targetKey = key;
  s.targetWhy = t?.why ?? "none";
  s.targetNoise = t?.noise ?? 0;
  s.amuletActive = t?.kind === "amulet_item" || t?.kind === "amulet_player";
  if (t) s.lastAnchor = copy(t.anchor);
  if (changed) {
    const d = t ? distXZ(storm.location, t.anchor) : Infinity;
    resetRoute(s, d);
    s.confidence = lerp(s.confidence, t?.confidence ?? 0.18, 0.5);
    s.searchCenterKey = "";
    s.chaseActive = false;
    s.chaseMoveActive = true;
    s.chaseReleaseTicks = 0;
    if (lock) s.targetLockUntil = system.currentTick + TARGET_LOCK_TICKS;
  }
  return t;
};
const liveFromReachedNode = (storm: Entity, node: ScentNode): HuntTarget | null => {
  const owner = node.ownerId ? findPlayer(node.ownerId, storm.dimension.id) : undefined;
  if (!owner || distXZ(owner.location, node) > LIVE_ACQUIRE_RADIUS) return null;
  const ps = getPlayerState(owner),
    noise = Math.max(node.noise, ps.noise);
  return {
    kind: "player",
    targetType: "NODE_PLAYER",
    reason: node.reason,
    why: "trail owner acquired",
    anchor: copy(owner.location),
    entity: owner,
    ownerId: owner.id,
    entityId: owner.id,
    noise,
    confidence: 0.82,
    aggressive: noise >= CHASE_NOISE,
  };
};

const resolveTarget = (storm: Entity, s: StormState): HuntTarget | null => {
  const now = system.currentTick;
  if (!HUNT_RUNTIME.enabled) return setTarget(storm, s, null, false);
  if (s.target?.node && distXZ(storm.location, s.target.anchor) <= SNAP_DISTANCE) {
    const node = s.target.node;
    removeNode(storm.dimension.id, node.id);
    const live = liveFromReachedNode(storm, node);
    s.target = null;
    s.targetKey = "";
    s.targetLockUntil = 0;
    s.nextTargetTick = 0;
    if (live) return setTarget(storm, s, live);
  }
  if (s.target?.entity && (!valid(s.target.entity) || s.target.entity.dimension.id !== storm.dimension.id)) {
    s.target = null;
    s.targetKey = "";
    s.targetLockUntil = 0;
    s.nextTargetTick = 0;
  }

  const forced = forcedTarget(storm),
    amulet = droppedAmuletTarget(storm, s) ?? amuletHolderTarget(storm),
    external = distractionTarget(updateStormDistraction(storm));
  if (
    (s.target?.kind === "firework" || s.target?.kind === "structure") &&
    (!external || targetKey(external) !== targetKey(s.target))
  ) {
    s.target = null;
    s.targetKey = "";
    s.targetLockUntil = 0;
    s.nextTargetTick = 0;
  }
  if (s.target?.kind === "forced" && s.target.entityId !== forced?.entityId) {
    setTarget(storm, s, null, false);
    s.targetLockUntil = 0;
    s.nextTargetTick = 0;
  }
  const override = forced ?? amulet ?? external;
  if (override && targetPriority(override) > targetPriority(s.target)) return setTarget(storm, s, override);
  if (now < s.targetLockUntil && s.target) return s.target;
  if (now < s.nextTargetTick && s.target) return s.target;
  s.nextTargetTick = now + Math.max(1, HUNT_RUNTIME.targetTimeout);

  const pick = weightedNodePick(storm, s);
  s.strongestNode = pick?.node ?? null;
  s.strongestNodeScore = pick?.weight ?? 0;
  let candidate = override ?? (pick ? nodeTarget(pick) : null);
  if (!candidate && s.target) return s.target;
  if (s.target && candidate && targetKey(s.target) !== targetKey(candidate)) {
    const currentPriority = targetPriority(s.target),
      nextPriority = targetPriority(candidate);
    if (nextPriority < currentPriority) return s.target;
    if (
      nextPriority === currentPriority &&
      s.target.weight &&
      candidate.weight &&
      candidate.weight < s.target.weight * TARGET_REPLACE_FACTOR
    )
      return s.target;
  }
  return setTarget(storm, s, candidate);
};

const huntProfile = () =>
  HUNT_RUNTIME.mode === "defensive"
    ? { noise: 1.18, distance: 0.9 }
    : HUNT_RUNTIME.mode === "siege"
      ? { noise: 1.05, distance: 1 }
      : { noise: 0.92, distance: 1.05 };
const maybeRandomDistraction = (s: StormState, t: HuntTarget, dist: number): boolean => {
  const now = system.currentTick;
  if (
    t.kind === "forced" ||
    t.kind === "amulet_player" ||
    t.kind === "amulet_item" ||
    t.kind === "firework" ||
    t.kind === "structure" ||
    dist < 180
  )
    return false;
  if (now < s.distractionUntil) return true;
  if (now < s.distractionCooldownUntil) return false;
  if (now < s.nextDistractionRoll) return false;
  s.nextDistractionRoll = now + randInt(DISTRACTION_ROLL_MIN, DISTRACTION_ROLL_MAX);
  if (Math.random() >= 0.075) return false;
  s.distractionUntil = now + randInt(DISTRACTION_MIN, DISTRACTION_MAX);
  s.distractionCooldownUntil =
    s.distractionUntil + randInt(DISTRACTION_COOLDOWN_MIN, DISTRACTION_COOLDOWN_MAX);
  return true;
};
const decideMode = (storm: Entity, s: StormState, t: HuntTarget | null, dist: number): HuntMode => {
  const now = system.currentTick,
    forced = now < s.debugUntil ? s.debugMode : "";
  if (t && s.chaseActive && dist <= CHASE_STOP_RADIUS) {
    s.chaseStartTick = now;
    s.chaseUntil = now + CHASE_MIN_TICKS;
    s.chaseReleaseTicks = 0;
    s.modeReason = "chase_stop_radius";
    return "chase";
  }
  if (now < s.recoveryUntil && t) {
    s.modeReason = "stuck_recovery";
    return "recovery";
  }
  if (!t) {
    s.chaseActive = false;
    s.modeReason = "no_target";
    return "roam";
  }
  if (t.kind === "lost") {
    s.chaseActive = false;
    s.modeReason = "lost_target";
    return "lost";
  }
  if (t.kind === "firework" || t.kind === "structure") {
    s.chaseActive = false;
    s.modeReason = t.kind + "_distraction";
    return "distracted";
  }
  const chaseEligible =
      t.kind === "player" || t.kind === "forced" || t.kind === "amulet_player" || t.kind === "amulet_item",
    p = huntProfile(),
    noise = t.noise ?? 0,
    triggerDist = CHASE_TRIGGER_DISTANCE * p.distance,
    canNoise = chaseEligible && dist <= CHASE_NOISE_MAX_START && noise >= CHASE_NOISE * p.noise,
    trigger =
      chaseEligible &&
      (dist <= triggerDist || canNoise || (t.aggressive && dist <= CHASE_AGGRESSIVE_MAX_START));
  if (s.chaseActive && dist > CHASE_HARD_RELEASE_DISTANCE) {
    s.chaseActive = false;
    s.chaseCooldownUntil = now + randInt(CHASE_COOLDOWN_MIN, CHASE_COOLDOWN_MAX);
  }
  if (trigger && now >= s.chaseCooldownUntil && !s.chaseActive) {
    s.chaseActive = true;
    s.chaseStartTick = now;
    s.chaseUntil = now + CHASE_MIN_TICKS;
    s.chaseReleaseTicks = 0;
  }
  if (s.chaseActive) {
    if (now - s.chaseStartTick >= CHASE_TIMEOUT) {
      s.chaseActive = false;
      s.chaseCooldownUntil = now + randInt(CHASE_COOLDOWN_MIN, CHASE_COOLDOWN_MAX);
    } else {
      if (noise <= CHASE_RELEASE_NOISE && dist > CHASE_RELEASE_DISTANCE) s.chaseReleaseTicks++;
      else s.chaseReleaseTicks = 0;
      if (now < s.chaseUntil || s.chaseReleaseTicks < CHASE_RELEASE_TICKS) {
        s.modeReason = trigger ? "chase_trigger" : "chase_hysteresis";
        return "chase";
      }
      s.chaseActive = false;
      s.chaseCooldownUntil = now + randInt(CHASE_COOLDOWN_MIN, CHASE_COOLDOWN_MAX);
    }
  }
  if (forced === "distracted" || maybeRandomDistraction(s, t, dist)) {
    s.modeReason = forced === "distracted" ? "forced_distracted" : "random_distraction";
    return "distracted";
  }
  if (forced === "straight") {
    s.modeReason = "forced_straight";
    return "travel";
  }
  if (dist > HUNT_RUNTIME.maxChaseDistance) {
    s.modeReason = "long_distance";
    return "travel";
  }
  if (dist <= INVESTIGATE_DISTANCE) {
    s.modeReason = "local_investigation";
    return "investigate";
  }
  s.modeReason = forced === "sniff" ? "forced_sniff" : "search";
  return "search";
};

const searchBlend = (s: StormState, dist: number): number => {
  const start = lerp(HUNT_RUNTIME.sniffStartFar, HUNT_RUNTIME.sniffStartNear, s.confidence),
    full = lerp(HUNT_RUNTIME.sniffFullFar, HUNT_RUNTIME.sniffFullNear, s.confidence);
  return smoothstep((start - dist) / Math.max(1, start - full));
};
const updateSearchCenter = (s: StormState, t: HuntTarget, blend: number): void => {
  const key = s.targetKey;
  if (s.searchCenterKey !== key) {
    const uncertainty = 1 - s.confidence,
      r = lerp(20, 115, uncertainty),
      a = hash01(key + "center") * Math.PI * 2;
    s.searchCenter = { x: t.anchor.x + Math.cos(a) * r, y: t.anchor.y, z: t.anchor.z + Math.sin(a) * r };
    s.searchCenterKey = key;
  }
  const follow = 0.008 + s.confidence * 0.014 + blend * 0.018;
  s.searchCenter.x = lerp(s.searchCenter.x, t.anchor.x, follow);
  s.searchCenter.y = lerp(s.searchCenter.y, t.anchor.y, follow);
  s.searchCenter.z = lerp(s.searchCenter.z, t.anchor.z, follow);
};
const sniffDirection = (
  storm: Entity,
  s: StormState,
  t: HuntTarget,
  blend: number,
): { x: number; z: number } => {
  updateSearchCenter(s, t, blend);
  const loc = storm.location,
    r = lerp(175, 28, blend) * (1 + (1 - s.confidence) * 0.25),
    speed = lerp(0.007, 0.038, blend);
  s.searchAngle +=
    (speed + Math.sin(system.currentTick * 0.011 + s.seedA * 8) * speed * 0.18) *
    (hash01(storm.id + "dir") > 0.5 ? 1 : -1);
  const a = s.searchAngle,
    ir = r * (0.82 + Math.sin(a * 1.7 + s.seedB * 7) * 0.16),
    orbit = {
      x: s.searchCenter.x + Math.cos(a) * ir + Math.sin(a * 2.3) * r * 0.16,
      y: s.searchCenter.y,
      z: s.searchCenter.z + Math.sin(a) * r * 0.76 + Math.cos(a * 1.8) * r * 0.18,
    },
    to = norm(orbit.x - loc.x, orbit.z - loc.z),
    tan = { x: -to.z, z: to.x },
    goal = norm(t.anchor.x - loc.x, t.anchor.z - loc.z),
    tw = lerp(0.16, 0.62, blend),
    dw = lerp(0.08, 0.34, blend);
  return norm(to.x + tan.x * tw + goal.x * dw, to.z + tan.z * tw + goal.z * dw);
};
const organic = (s: StormState, tick: number): { x: number; z: number } =>
  norm(
    Math.sin(tick * 0.008 + s.seedA * 12) + Math.sin(tick * 0.0031 + s.seedB * 9) * 0.5,
    Math.cos(tick * 0.007 + s.seedB * 11) + Math.cos(tick * 0.0027 + s.seedA * 8) * 0.5,
  );

const applyMovement = (
  storm: Entity,
  s: StormState,
  dir: { x: number; z: number },
  speed: number,
  desiredY: number,
  accel: number,
  turn: number,
  moveXZ = true,
): void => {
  const tick = system.currentTick;
  if (!claimStormMotionOwner(storm, STORM_MOTION_OWNER.HUNT, tick)) {
    s.claimBlocked++;
    s.orientationHeld = false;
    return;
  }
  const held =
    !storm.getComponent("minecraft:is_chested") &&
    players().some(
      (p) =>
        valid(p) &&
        p.dimension.id === storm.dimension.id &&
        !isSpectator(p) &&
        stormBodyOrientationHeld(
          s.orientationHeld,
          distXZ(p.location, storm.location),
          p.location.y - storm.location.y,
        ),
    );
  if (held && !s.orientationHeld) s.heldYaw = storm.getRotation().y;
  s.orientationHeld = held;
  if (isStructureAttackActive(storm)) {
    s.motionX = s.motionY = s.motionZ = 0;
    const loc = storm.location,
      rot = storm.getRotation(),
      face = { x: loc.x + dir.x * 8, y: loc.y, z: loc.z + dir.z * 8 },
      yaw = s.orientationHeld ? s.heldYaw : stepYaw(s.lastYaw, yawTo(loc, face), turn);
    s.lastYaw = yaw;
    try {
      storm.teleport(loc, { rotation: { x: rot.x, y: yaw }, keepVelocity: false, checkForBlocks: false });
    } catch (error) {
      reportCaughtError("systems/stormHunt", "hold storm translation during structure attack", error, {
        cooldownTicks: 40,
        details: { stormId: storm.id },
      });
    }
    return;
  }
  speed *= MOVEMENT_SPEED_SCALE * stormMovementMultiplier() * pursuitSpeed(storm);
  const loc = storm.location,
    rot = storm.getRotation(),
    w = s.flightWobble ?? { vertical: 0, swayX: 0, swayZ: 0, randomX: 0, randomZ: 0 };
  let terrain: TerrainFlight | null = null;
  try {
    terrain = resolveTerrainFlight(storm, s, {
      tick,
      mode: s.mode,
      anchor: s.lastAnchor,
      distance: s.flightTargetDistance,
      dir,
    });
  } catch (error) {
    reportCaughtError(
      "systems/stormHunt",
      "terrain=resolveTerrainFlight(storm,s,{tick,mode:s.mode,anchor:s.lastAnchor,distance:s.flightTargetDistance,dir}) at source line 162",
      error,
    );
  }
  if (terrain) s.flightDebug = terrain;
  const yGoal = terrain ? terrain.y + w.vertical * 0.34 : desiredY,
    inertia = clamp(1 - accel, 0.74, 0.97),
    phaseMul = aiAction(storm) === 0 ? 1.06 : aiAction(storm) === 1 ? 0.96 : 1,
    tx =
      (dir.x + (terrain?.steerX ?? 0)) * speed * phaseMul +
      (terrain?.swayX ?? 0) * 0.025 +
      w.swayX * 0.008 +
      w.randomX * 0.008,
    tz =
      (dir.z + (terrain?.steerZ ?? 0)) * speed * phaseMul +
      (terrain?.swayZ ?? 0) * 0.025 +
      w.swayZ * 0.008 +
      w.randomZ * 0.008;
  if (moveXZ) {
    s.motionX = s.motionX * inertia + tx * (1 - inertia);
    s.motionZ = s.motionZ * inertia + tz * (1 - inertia);
  } else {
    s.motionX = 0;
    s.motionZ = 0;
  }
  const up = terrain?.climbSpeed ?? 0.3,
    down = terrain?.fallSpeed ?? 0.3,
    vy = clamp((yGoal - loc.y) * (terrain?.emergency ? 0.18 : 0.075), -down, up);
  s.motionY += (vy - s.motionY) * (terrain?.emergency ? 0.24 : 0.1);
  const m = Math.hypot(s.motionX, s.motionZ),
    faceDir = moveXZ && m > 0.01 ? { x: s.motionX / m, z: s.motionZ / m } : dir;
  let yaw = s.lastYaw;
  if (Math.hypot(faceDir.x, faceDir.z) > 0.01) {
    const face = { x: loc.x + faceDir.x * 8, y: loc.y, z: loc.z + faceDir.z * 8 };
    yaw = s.orientationHeld
      ? s.heldYaw
      : stepYaw(yaw, yawTo(loc, face), turn + (aiAction(storm) === 0 ? 0.06 : 0));
    s.lastYaw = yaw;
  }
  try {
    storm.teleport(
      { x: loc.x + s.motionX, y: loc.y + s.motionY, z: loc.z + s.motionZ },
      { rotation: { x: rot.x, y: yaw }, keepVelocity: false, checkForBlocks: false },
    );
  } catch (error) {
    reportCaughtError(
      "systems/stormHunt",
      "storm.teleport({x:loc.x+s.motionX,y:loc.y+s.motionY,z:loc.z+s.motionZ},{rotation:{x:rot.x,y:yaw},keepVelocity:false,checkForBlocks:false}) at source line 162",
      error,
    );
  }
};
const updateStuckWatch = (storm: Entity, s: StormState, t: HuntTarget | null): void => {
  const now = system.currentTick;
  if (now < s.nextStuckCheck) return;
  s.nextStuckCheck = now + STUCK_CHECK_INTERVAL;
  const moved = distXZ(storm.location, s.watchLoc),
    dist = t ? distXZ(storm.location, t.anchor) : 0,
    holding = s.mode === "chase" && !s.chaseMoveActive;
  s.watchLoc = copy(storm.location);
  if (t && dist > 60 && !holding && moved < STUCK_MIN_MOVE) s.stuckChecks++;
  else s.stuckChecks = 0;
  if (s.stuckChecks >= STUCK_REQUIRED) {
    s.stuckChecks = 0;
    s.recoveryUntil = now + RECOVERY_TICKS;
    s.motionX = s.motionZ = 0;
    resetRoute(s, dist);
  }
};

const moveCatalystStorm= (storm: Entity, s: StormState): boolean => {
  const destination = stormCatalystDestination(storm);
  if (!destination) return false;
  if (isStructureAttackActive(storm)) {
    claimStormMotionOwner(storm, STORM_MOTION_OWNER.CATALYST, system.currentTick);
    storm.clearVelocity();
    return true;
  }
  const location = storm.location,
    anchor = destination.position,
    distance = distXZ(location, anchor),
    dir = norm(anchor.x - location.x, anchor.z - location.z),
    range = storm.dimension.heightRange;
  const goal = { ...anchor, y: clamp(anchor.y + 28, range.min + 8, range.max - 12) };
  try {
    const terrain = resolveTerrainFlight(storm, s, {
      tick: system.currentTick,
      mode: "travel",
      anchor,
      distance,
      dir,
    });
    if (terrain) {
      const heading = norm(dir.x + terrain.steerX, dir.z + terrain.steerZ);
      goal.x = location.x + heading.x * distance;
      goal.y = terrain.y;
      goal.z = location.z + heading.z * distance;
      s.flightDebug = terrain;
    }
  } catch (error) {
    reportCaughtError("stormCatalyst", "resolve main terrain flight", error, { cooldownTicks: 40 });
  }
  return steerStormToward(storm, goal);
};

const moveStorm = (storm: Entity, s: StormState, t: HuntTarget | null): void => {
  if (moveCatalystStorm(storm, s)) {
    s.motionX = s.motionY = s.motionZ = 0;
    s.lastYaw = storm.getRotation().y;
    s.modeReason = "storm_catalyst";
    return;
  }
  const tick = system.currentTick,
    loc = storm.location,
    w = sampleFlightOffsets(s, tick, MOTION_STYLE);
  s.flightWobble = w;
  s.alert = clamp(s.alert + (t?.aggressive ? 0.0025 : -0.0015), 0, 1);
  s.frustration = clamp(s.frustration + (t ? 0.001 : -0.001), 0, 1);
  if (
    t?.entity &&
    valid(t.entity) &&
    t.entity.dimension.id === storm.dimension.id &&
    (t.kind === "player" || t.kind === "amulet_player" || t.kind === "amulet_item" || t.kind === "forced")
  ) {
    t.anchor = copy(t.entity.location);
    s.lastAnchor = copy(t.anchor);
  }
  if (t?.external) t.anchor = copy(t.external.anchor);
  const anchor = t?.anchor ?? s.lastAnchor,
    dist = t ? distXZ(loc, anchor) : Infinity;
  s.flightTargetDistance = dist;
  updateStuckWatch(storm, s, t);
  const prev = s.mode;
  s.mode = decideMode(storm, s, t, dist);
  if (prev !== s.mode && t && s.mode !== "distracted") resetRoute(s, dist);
  const o = organic(s, tick),
    action = aiAction(storm);
  if (!t) {
    if (tick >= s.roamTurnTick) {
      s.roamTurnTick = tick + randInt(TPS * 7, TPS * 16);
      s.roamAngle += rand(-0.9, 0.9);
    }
    s.roamAngle += Math.sin(tick * 0.004 + s.seedA * 5) * 0.002;
    const d = norm(Math.cos(s.roamAngle) + o.x * 0.16, Math.sin(s.roamAngle) + o.z * 0.16);
    applyMovement(storm, s, d, SPEED.roam, loc.y + w.vertical, ACCEL.roam, TURN.roam);
    return;
  }
  const to = norm(anchor.x - loc.x, anchor.z - loc.z);
  if (s.mode === "recovery") {
    const d = norm(to.x + o.x * 0.02, to.z + o.z * 0.02);
    applyMovement(storm, s, d, SPEED.recovery, anchor.y + 16, ACCEL.recovery, TURN.recovery);
    return;
  }
  if (dist < DISENGAGE_DISTANCE && s.mode !== "chase" && s.mode !== "distracted") {
    const away = norm(-to.x + o.x * 0.2, -to.z + o.z * 0.2);
    applyMovement(storm, s, away, SPEED.investigate, anchor.y + 12, ACCEL.investigate, TURN.investigate);
    return;
  }
  if (s.mode === "travel") {
    const forced = s.debugUntil > tick && s.debugMode === "straight",
      route = updateRoute(s.route, {
        tick,
        phase: "travel",
        location: loc,
        anchor,
        distance: dist,
        confidence: s.confidence,
        searchBlend: 0,
        alert: s.alert,
        frustration: s.frustration,
        aiAction: action,
        detourScale: HUNT_RUNTIME.detourScale,
        retreatChance: HUNT_RUNTIME.retreatChance * 0.5,
        forceDirect: forced,
      }),
      rd = routeDirection(loc, anchor, route),
      d = norm(rd.x + o.x * 0.035 + w.swayX * 0.05, rd.z + o.z * 0.035 + w.swayZ * 0.05),
      mul = route.kind === "retreat" ? 0.58 : route.kind === "sweep" ? 0.82 : 1;
    applyMovement(
      storm,
      s,
      d,
      SPEED.travel * mul,
      anchor.y + 18 + w.vertical * 0.3,
      ACCEL.travel,
      TURN.travel,
    );
    return;
  }
  if (s.mode === "search") {
    let blend = searchBlend(s, dist);
    if (s.debugUntil > tick && s.debugMode === "sniff") blend = 1;
    s.searchBlend = blend;
    const route = updateRoute(s.route, {
        tick,
        phase: "search",
        location: loc,
        anchor,
        distance: dist,
        confidence: s.confidence,
        searchBlend: blend,
        alert: s.alert,
        frustration: s.frustration,
        aiAction: action,
        detourScale: HUNT_RUNTIME.detourScale * (action === 1 ? 1.16 : action === 2 ? 1.2 : 1),
        retreatChance: HUNT_RUNTIME.retreatChance,
      }),
      rd = routeDirection(loc, anchor, route),
      sd = sniffDirection(storm, s, t, blend),
      rw = 1 - blend * 0.88,
      d = norm(rd.x * rw + sd.x * blend + o.x * 0.035, rd.z * rw + sd.z * blend + o.z * 0.035),
      base = lerp(SPEED.searchExplore, SPEED.searchSniff, blend),
      leg = route.kind === "retreat" ? 0.68 : route.kind === "sweep" ? 0.9 : 1;
    applyMovement(
      storm,
      s,
      d,
      base * leg,
      lerp(anchor.y + 17, s.searchCenter.y + 10, blend) + w.vertical * 0.35,
      ACCEL.search,
      TURN.search + blend * 0.12,
    );
    return;
  }
  if (s.mode === "distracted") {
    const external = t.kind === "firework" || t.kind === "structure";
    if (external) {
      s.distractionAngle +=
        (t.kind === "firework" ? 0.045 : 0.022) * (hash01(storm.id + "distraction_dir") > 0.5 ? 1 : -1);
      if (dist > (t.kind === "firework" ? 110 : 170)) {
        const route = updateRoute(s.route, {
            tick,
            phase: "search",
            location: loc,
            anchor,
            distance: dist,
            confidence: 0.7,
            searchBlend: 0.12,
            alert: s.alert,
            frustration: s.frustration,
            aiAction: action,
            detourScale: 0.7,
            retreatChance: 0,
            forceDirect: t.kind === "firework",
          }),
          rd = routeDirection(loc, anchor, route),
          d = norm(rd.x + o.x * 0.025, rd.z + o.z * 0.025);
        applyMovement(
          storm,
          s,
          d,
          t.kind === "firework" ? 0.57 : 0.44,
          anchor.y + 16,
          ACCEL.distracted,
          TURN.distracted,
        );
        return;
      }
      const radius = t.kind === "firework" ? 58 : 105,
        orbit = {
          x: anchor.x + Math.cos(s.distractionAngle) * radius,
          y: anchor.y,
          z: anchor.z + Math.sin(s.distractionAngle) * radius * 0.78,
        },
        d = norm(orbit.x - loc.x + o.x * 0.05, orbit.z - loc.z + o.z * 0.05);
      applyMovement(
        storm,
        s,
        d,
        SPEED.distracted * (t.kind === "firework" ? 1.12 : 0.85),
        anchor.y + (t.kind === "firework" ? 12 : 18),
        ACCEL.distracted,
        TURN.distracted,
      );
      return;
    }
    const route = updateRoute(s.route, {
        tick,
        phase: "search",
        location: loc,
        anchor,
        distance: dist,
        confidence: s.confidence,
        searchBlend: 0.08,
        alert: s.alert,
        frustration: s.frustration,
        aiAction: action,
        detourScale: HUNT_RUNTIME.detourScale * 1.35,
        retreatChance: HUNT_RUNTIME.retreatChance * 1.4,
        forceDetour: true,
      }),
      d = routeDirection(loc, anchor, route);
    applyMovement(storm, s, d, SPEED.distracted, anchor.y + 18, ACCEL.distracted, TURN.distracted);
    return;
  }
  if (s.mode === "investigate") {
    s.searchBlend = 1;
    updateSearchCenter(s, t, 1);
    s.searchCenter.x = lerp(s.searchCenter.x, anchor.x, 0.08);
    s.searchCenter.z = lerp(s.searchCenter.z, anchor.z, 0.08);
    s.searchAngle +=
      (0.035 + Math.sin(tick * 0.017 + s.seedB * 7) * 0.009) *
      (hash01(storm.id + "investigate") > 0.5 ? 1 : -1);
    const r = 28 + Math.sin(tick * 0.013 + s.seedA * 9) * 12,
      orbit = {
        x: anchor.x + Math.cos(s.searchAngle) * r + Math.sin(s.searchAngle * 2.4) * 8,
        y: anchor.y,
        z: anchor.z + Math.sin(s.searchAngle) * r * 0.72 + Math.cos(s.searchAngle * 1.7) * 7,
      },
      od = norm(orbit.x - loc.x, orbit.z - loc.z),
      cross = Math.sin(tick * 0.045 + s.seedA * 10) > 0.78 ? 0.55 : 0.12,
      d = norm(od.x + to.x * cross + o.x * 0.04, od.z + to.z * cross + o.z * 0.04);
    applyMovement(
      storm,
      s,
      d,
      SPEED.investigate,
      anchor.y + 9 + w.vertical * 0.25,
      ACCEL.investigate,
      TURN.investigate,
    );
    return;
  }
  if (s.mode === "chase") {
    const side = { x: -to.z, z: to.x },
      bend = Math.sin(tick * 0.016 + s.seedA * 10) * (dist > 120 ? 0.2 : 0.36),
      direct = action === 2 ? 0.82 : 0.96,
      d = norm(to.x * direct + side.x * bend + o.x * 0.04, to.z * direct + side.z * bend + o.z * 0.04);
    s.confidence = clamp(s.confidence + 0.004, 0, 1);
    s.chaseMoveActive = chaseTranslationAllowed(s.chaseMoveActive, dist);
    applyMovement(
      storm,
      s,
      d,
      SPEED.chase + (t.aggressive ? 0.04 : 0),
      anchor.y + 10 + w.vertical * 0.2,
      ACCEL.chase,
      TURN.chase,
      s.chaseMoveActive,
    );
    return;
  }
  s.searchAngle += 0.016 * (hash01(storm.id + "lost") > 0.5 ? 1 : -1);
  const r = 110 + Math.sin(tick * 0.012 + s.seedA * 7) * 24,
    orbit = {
      x: anchor.x + Math.cos(s.searchAngle) * r,
      y: anchor.y,
      z: anchor.z + Math.sin(s.searchAngle) * r,
    },
    d = norm(orbit.x - loc.x + o.x * 0.08, orbit.z - loc.z + o.z * 0.08);
  applyMovement(storm, s, d, SPEED.lost, anchor.y + 14 + w.vertical * 0.4, ACCEL.lost, TURN.lost);
};

const nearestStormForPlayer = (p: Player): Entity | null => {
  let best: Entity | null = null,
    d = Infinity;
  for (const s of activeStorms()) {
    if (s.dimension.id !== p.dimension.id) continue;
    const q = distSqXZ(s.location, p.location);
    if (q < d) {
      d = q;
      best = s;
    }
  }
  return best;
};
const snapshot = (storm: Entity) => {
  const s = getStormState(storm),
    t = s.target,
    targetPos = t ? copy(t.anchor) : null;
  return {
    storm,
    state: s,
    target: t,
    mode: s.mode,
    aiMode: aiName(storm),
    stormPos: copy(storm.location),
    targetPos,
    targetDist: targetPos ? Math.sqrt(distSq3(storm.location, targetPos)) : -1,
    searchBlend: s.searchBlend,
    routeKind: s.route.kind,
    routePoint: s.route.point ? copy(s.route.point) : null,
    progressCredit: s.route.progressCredit,
    huntRuntime: { ...HUNT_RUNTIME },
  };
};
export const getStormHuntSnapshot = (source: Entity | Player | null = null) => {
  const storm =
    source && valid(source) && source.typeId !== "minecraft:player" && isStormHuntEligible(source as Entity)
      ? (source as Entity)
      : source?.typeId === "minecraft:player"
        ? nearestStormForPlayer(source as Player)
        : (activeStorms()[0] ?? null);
  return storm ? snapshot(storm) : null;
};
export const scanStormHuntTargets = (source: Entity | Player | null = null) => {
  const snap = getStormHuntSnapshot(source);
  if (!snap) return null;
  const storm = snap.storm,
    ps = players()
      .filter((p) => p.dimension.id === storm.dimension.id)
      .map((p) => {
        const st = getPlayerState(p);
        return {
          id: p.id,
          name: p.name,
          distance: Math.floor(distXZ(storm.location, p.location)),
          noise: Math.floor(st.noise),
          amulet: playerHasAmulet(p, st),
          valid: targetable(p),
        };
      }),
    nodes = (scentPools.get(storm.dimension.id) ?? [])
      .map((n) => ({
        id: n.id,
        kind: n.kind,
        reason: n.reason,
        distance: Math.floor(distXZ(storm.location, n)),
        noise: Math.floor(n.noise),
        strength: Math.floor(n.strength),
        age: Math.floor((system.currentTick - n.lastTick) / TPS),
      }))
      .sort((a, b) => a.distance - b.distance);
  return { snapshot: snap, players: ps, nodes };
};
export const forceStormHuntAcquire = (): number => {
  let n = 0;
  for (const storm of activeStorms()) {
    const s = getStormState(storm);
    s.nextTargetTick = 0;
    s.targetLockUntil = 0;
    s.target = null;
    s.targetKey = "";
    n++;
  }
  return n;
};
export const resetStormHuntRuntime = (): void => {
  Object.assign(HUNT_RUNTIME, STORM_HUNT_DEFAULTS);
  stormStates.clear();
  playerStates.clear();
  scentPools.clear();
  eventStamp.clear();
  trackedAmulets.clear();
  lastSample = -99999;
};
export const setStormHuntSetting = (key: string, value: unknown): boolean => {
  const k = String(key ?? "").trim(),
    n = Number(value);
  if (k === "enabled")
    HUNT_RUNTIME.enabled =
      value === true || value === "true" || value === "on" || value === 1 || value === "1";
  else if (k === "hunt_radius" && Number.isFinite(n)) HUNT_RUNTIME.huntRadius = Math.max(1, n);
  else if (k === "search_distance" && Number.isFinite(n)) HUNT_RUNTIME.searchDistance = Math.max(1, n);
  else if (k === "target_timeout" && Number.isFinite(n))
    HUNT_RUNTIME.targetTimeout = Math.max(1, Math.floor(n));
  else if (k === "search_interval" && Number.isFinite(n))
    HUNT_RUNTIME.searchInterval = Math.max(1, Math.floor(n));
  else if (k === "max_chase_distance" && Number.isFinite(n)) HUNT_RUNTIME.maxChaseDistance = Math.max(200, n);
  else if (k === "target_switch_chance" && Number.isFinite(n))
    HUNT_RUNTIME.targetSwitchChance = clamp(n, 0, 1);
  else if (k === "vertical_tolerance" && Number.isFinite(n)) HUNT_RUNTIME.verticalTolerance = Math.max(0, n);
  else if (k === "detour_scale" && Number.isFinite(n)) HUNT_RUNTIME.detourScale = clamp(n, 0.2, 2.5);
  else if (k === "retreat_chance" && Number.isFinite(n)) HUNT_RUNTIME.retreatChance = clamp(n, 0, 0.35);
  else if (k === "forced_player") HUNT_RUNTIME.forcedPlayerId = String(value ?? "").trim();
  else if (k === "mode") {
    const m = String(value ?? "").toLowerCase();
    if (!["aggressive", "defensive", "siege"].includes(m)) return false;
    HUNT_RUNTIME.mode = m;
  } else return false;
  return true;
};

const debugCandidates = (source: Entity | Player | null): Entity[] => {
  const storms = activeStorms();
  if (!source || !valid(source)) return storms;
  const same = storms.filter((s) => s.dimension.id === source.dimension.id);
  if (source.typeId !== "minecraft:player") return same;
  const best = nearestStormForPlayer(source as Player);
  return best ? [best] : [];
};
export const forceStormDebugMode = (
  mode: string,
  ticks: number,
  source: Entity | Player | null = null,
): number => {
  const a = debugCandidates(source),
    until = system.currentTick + Math.max(1, ticks);
  for (const storm of a) {
    const s = getStormState(storm);
    s.debugMode = mode;
    s.debugUntil = until;
    s.nextTargetTick = 0;
  }
  return a.length;
};
export const clearStormDebugMode = (source: Entity | Player | null = null): number => {
  const a = debugCandidates(source);
  for (const storm of a) {
    const s = getStormState(storm);
    s.debugMode = "";
    s.debugUntil = 0;
  }
  return a.length;
};
export const setStormDebugOverlay = (p: Player, enabled = true): boolean => {
  try {
    enabled ? p.addTag(OVERLAY_TAG) : p.removeTag(OVERLAY_TAG);
  } catch (error) {
    reportCaughtError(
      "systems/stormHunt",
      "enabled?p.addTag(OVERLAY_TAG):p.removeTag(OVERLAY_TAG) at source line 184",
      error,
    );
  }
  return hasTag(p, OVERLAY_TAG);
};
export const readStormDebug = (p: Player, dump = false): void => {
  if (!targetable(p)) return;
  const storm = nearestStormForPlayer(p);
  if (!storm) {
    try {
      p.sendMessage("[StormDebug] no storms in this dimension");
    } catch (error) {
      reportCaughtError(
        "systems/stormHunt",
        'p.sendMessage("[StormDebug] no storms in this dimension") at source line 185',
        error,
      );
    }
    return;
  }
  const s = getStormState(storm),
    t = s.target,
    d = t ? Math.floor(distXZ(storm.location, t.anchor)) : -1,
    route = s.route.point ? `${s.route.kind}@${Math.floor(distXZ(storm.location, s.route.point))}b` : "none",
    lock = Math.max(0, Math.floor((s.targetLockUntil - system.currentTick) / TPS)),
    distraction = Math.max(0, Math.floor((s.distractionUntil - system.currentTick) / TPS)),
    recovery = Math.max(0, Math.floor((s.recoveryUntil - system.currentTick) / TPS));
  const lines = dump
    ? [
        `[StormDebug] ${storm.id.slice(0, 8)}`,
        `mode=${s.mode} ai=${aiName(storm)} target=${t?.targetType ?? "NONE"} why=${s.targetWhy}`,
        `dist=${d} lock=${lock}s confidence=${s.confidence.toFixed(2)} alert=${s.alert.toFixed(2)} sniff=${s.searchBlend.toFixed(2)}`,
        `route=${route} credit=${Math.floor(s.route.progressCredit)} center=${Math.floor(s.searchCenter.x)} ${Math.floor(s.searchCenter.z)}`,
        `nodes=${(scentPools.get(storm.dimension.id) ?? []).length} bestW=${s.strongestNodeScore.toFixed(4)} noise=${Math.floor(s.targetNoise)} amulet=${s.amuletActive}`,
        `distraction=${distraction}s recovery=${recovery}s stuck=${s.stuckChecks} claimBlock=${s.claimBlocked}`,
        s.flightDebug
          ? `flight ground=${Math.floor(s.flightDebug.groundY)} clear=${Math.floor(s.flightDebug.actualClearance)}/${Math.floor(s.flightDebug.clearance)} emergency=${s.flightDebug.emergency}`
          : "flight=none",
      ]
    : [
        `[StormDebug] mode=${s.mode} target=${t?.targetType ?? "NONE"} d=${d} route=${s.route.kind} lock=${lock}s`,
      ];
  for (const line of lines)
    try {
      p.sendMessage(line);
    } catch (error) {
      reportCaughtError("systems/stormHunt", "p.sendMessage(line) at source line 185", error);
    }
};
const overlayLine = (storm: Entity, s: StormState): string => {
  const d = s.target ? Math.floor(distXZ(storm.location, s.target.anchor)) : -1;
  return `M:${s.mode.toUpperCase()} T:${s.target?.targetType ?? "NONE"} D:${d < 0 ? "--" : d} S:${s.searchBlend.toFixed(2)} R:${s.route.kind} N:${Math.floor(s.targetNoise)}`;
};
const regen = (storms: Entity[]): void => {
  for (const e of storms)
    try {
      const h = e.getComponent("minecraft:health");
      if (h && h.currentValue > 0 && h.currentValue < h.effectiveMax)
        h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + REGEN_AMOUNT));
    } catch (error) {
      reportCaughtError(
        "systems/stormHunt",
        'const h=e.getComponent("minecraft:health");if(h&&h.currentValue>0&&h.currentValue<h.effectiveMax)h.setCurrentValue(Math.min(h.effectiveMax,h at source line 187',
        error,
      );
    }
};

scheduleInterval(
  "systems/stormHunt",
  "critical",
  () => {
    const tick = system.currentTick,
      storms = activeStorms();
    if (tick - lastSample >= Math.max(1, HUNT_RUNTIME.searchInterval)) {
      lastSample = tick;
      samplePlayers(storms);
    }
    if (tick % NODE_DECAY_TICKS === 0) decayNodes();
    if (!HUNT_RUNTIME.enabled) return;
    const alive = new Set<string>();
    for (const storm of storms) {
      if (!valid(storm)) continue;
      alive.add(storm.id);
      const s = getStormState(storm),
        t = resolveTarget(storm, s);
      moveStorm(storm, s, t);
    }
    for (const id of stormStates.keys()) if (!alive.has(id)) stormStates.delete(id);
    if (tick % REGEN_TICKS === 0) regen(storms);
    if (tick % DEBUG_TICKS === 0)
      for (const p of players())
        if (valid(p) && hasTag(p, OVERLAY_TAG)) {
          const storm = nearestStormForPlayer(p);
          try {
            p.onScreenDisplay.setActionBar(storm ? overlayLine(storm, getStormState(storm)) : "WS no storm");
          } catch (error) {
            reportCaughtError(
              "systems/stormHunt",
              'p.onScreenDisplay.setActionBar(storm?overlayLine(storm,getStormState(storm)):"WS no storm") at source line 189',
              error,
            );
          }
        }
    const debugViewers = players().filter((p) => valid(p) && hasTag(p, STORM_DEBUG_PARTICLE_TAG));
    if (debugViewers.length)
      for (const p of debugViewers) {
        const storm = nearestStormForPlayer(p);
        if (!storm) continue;
        const s = getStormState(storm),
          selected = s.target?.node?.id,
          nodes = (scentPools.get(storm.dimension.id) ?? [])
            .filter((n) => n.kind === "scent" && n.id !== selected)
            .map((n) => ({ x: n.x, y: n.y, z: n.z }));
        renderStormDebugParticles({
          storm,
          viewers: [p],
          nodes,
          target: s.target?.anchor ?? null,
          routePoint: s.route.point,
          routeKind: s.route.kind,
          routeSide: s.route.side,
          routeCurve: s.route.curve,
        });
      }
  },
  TICK_INTERVAL,
  85,
);

try {
  world.afterEvents.playerBreakBlock.subscribe(
    profileCallback("systems/stormHunt/event:PlayerBreakBlockAfterEventSignal", (e) =>
      pushPlayerNoise(e.player, e.block.location, NOISE_GAIN.break, "break_block"),
    ),
  );
} catch (error) {
  reportCaughtError(
    "systems/stormHunt",
    'world.afterEvents.playerBreakBlock.subscribe(e=>pushPlayerNoise(e.player,e.block.location,NOISE_GAIN.break,"break_block")) at source line 193',
    error,
  );
}
try {
  world.afterEvents.playerPlaceBlock.subscribe(
    profileCallback("systems/stormHunt/event:PlayerPlaceBlockAfterEventSignal", (e) =>
      pushPlayerNoise(e.player, e.block.location, NOISE_GAIN.place, "place_block"),
    ),
  );
} catch (error) {
  reportCaughtError(
    "systems/stormHunt",
    'world.afterEvents.playerPlaceBlock.subscribe(e=>pushPlayerNoise(e.player,e.block.location,NOISE_GAIN.place,"place_block")) at source line 194',
    error,
  );
}
try {
  world.afterEvents.entityHitEntity.subscribe(
    profileCallback("systems/stormHunt/event:EntityHitEntityAfterEventSignal", (e) => {
      const d = e.damagingEntity;
      if (!valid(d)) return;
      let p: Player | undefined;
      if (d.typeId === "minecraft:player") p = d as Player;
      else
        try {
          const o = d.getComponent("minecraft:projectile")?.owner;
          if (o?.typeId === "minecraft:player") p = o as Player;
        } catch (error) {
          reportCaughtError(
            "systems/stormHunt",
            'const o=d.getComponent("minecraft:projectile")?.owner;if(o?.typeId==="minecraft:player")p=o as Player at source line 195',
            error,
          );
        }
      if (p && eventReady(`hit:${p.id}`, 4))
        pushPlayerNoise(p, e.hitEntity.location, NOISE_GAIN.hit, "entity_hit");
    }),
  );
} catch (error) {
  reportCaughtError(
    "systems/stormHunt",
    'world.afterEvents.entityHitEntity.subscribe(e=>{const d=e.damagingEntity;if(!valid(d))return;let p:Player|undefined;if(d.typeId==="minecraft at source line 195',
    error,
  );
}
try {
  world.afterEvents.explosion.subscribe(
    profileCallback("systems/stormHunt/event:ExplosionAfterEventSignal", (e) => {
      const src = e.source;
      let loc: Vector3 | undefined;
      // Explosion projectiles may already be removed when the after-event fires. Reading
      // location from that stale Entity was the uncaught InvalidEntityError in the log.
      if (valid(src))
        try {
          loc = copy(src.location);
        } catch (error) {
          reportCaughtError("systems/stormHunt", "snapshot explosion source", error, { cooldownTicks: 100 });
        }
      if (!loc)
        try {
          const block = e.getImpactedBlocks()?.[0];
          if (block) loc = copy(block.location);
        } catch (error) {
          reportCaughtError("systems/stormHunt", "snapshot impacted explosion block", error, {
            cooldownTicks: 100,
          });
        }
      if (!loc) return;
      let p: Player | undefined;
      if (valid(src) && src.typeId === "minecraft:player") p = src as Player;
      else if (valid(src))
        try {
          const o = src.getComponent("minecraft:projectile")?.owner;
          if (o?.typeId === "minecraft:player") p = o as Player;
        } catch (error) {
          reportCaughtError("systems/stormHunt", "resolve explosion projectile owner", error);
        }
      if (p) pushPlayerNoise(p, loc, NOISE_GAIN.explosion, "explosion");
    }),
  );
} catch (error) {
  reportCaughtError("systems/stormHunt", "subscribe explosion noise", error, { level: "error" });
}
try {
  world.afterEvents.entitySpawn.subscribe(
    profileCallback("systems/stormHunt/event:EntitySpawnAfterEventSignal", ({ entity }) => {
      if (isAmuletItem(entity)) trackedAmulets.set(entity.id, entity);
    }),
  );
} catch (error) {
  reportCaughtError(
    "systems/stormHunt",
    "world.afterEvents.entitySpawn.subscribe(({entity})=>{if(isAmuletItem(entity))trackedAmulets.set(entity.id,entity)}) at source line 197",
    error,
  );
}
try {
  world.afterEvents.entityDie.subscribe(
    profileCallback("systems/stormHunt/event:EntityDieAfterEventSignal", (e) => {
      const dead = e.deadEntity;
      if (!valid(dead)) return;
      const killer = e.damageSource.damagingEntity;
      let p: Player | undefined;
      if (killer?.typeId === "minecraft:player") p = killer as Player;
      else
        try {
          const o = e.damageSource.damagingProjectile?.getComponent("minecraft:projectile")?.owner;
          if (o?.typeId === "minecraft:player") p = o as Player;
        } catch (error) {
          reportCaughtError(
            "systems/stormHunt",
            'const o=e.damageSource.damagingProjectile?.getComponent("minecraft:projectile")?.owner;if(o?.typeId==="minecraft:player")p=o as Player at source line 198',
            error,
          );
        }
      if (p)
        pushPlayerNoise(
          p,
          dead.location,
          dead.typeId === "minecraft:player" ? NOISE_GAIN.playerDeath : NOISE_GAIN.mobKill,
          dead.typeId === "minecraft:player" ? "player_death" : "mob_death",
        );
    }),
  );
} catch (error) {
  reportCaughtError(
    "systems/stormHunt",
    "world.afterEvents.entityDie.subscribe(e=>{const dead=e.deadEntity;if(!valid(dead))return;const killer=e.damageSource.damagingEntity;let p:Pl at source line 198",
    error,
  );
}

const parseTicks = (m: string | undefined): number => {
  const n = Number(
    String(m ?? "")
      .trim()
      .split(/\s+/)[0],
  );
  return Number.isFinite(n) ? clamp(Math.floor(n * TPS), TPS, TPS * 300) : TPS * 20;
};
try {
  system.afterEvents.scriptEventReceive.subscribe(
    profileCallback("systems/stormHunt/event:ScriptEventCommandMessageAfterEventSignal", (e) => {
      const id = String(e.id ?? ""),
        src = e.sourceEntity,
        player = src?.typeId === "minecraft:player" ? (src as Player) : undefined;
      if (
        id === "decayed:storm_debug_sniff" ||
        id === "decayed:storm_debug_straight" ||
        id === "decayed:storm_debug_distracted" ||
        id === "decayed:storm_debug_explore"
      ) {
        const mode = id.endsWith("sniff") ? "sniff" : id.endsWith("straight") ? "straight" : "distracted",
          n = forceStormDebugMode(mode, parseTicks(e.message), src ?? null);
        if (player)
          try {
            player.sendMessage(`[StormDebug] forced ${mode} on ${n} storm(s)`);
          } catch (error) {
            reportCaughtError(
              "systems/stormHunt",
              "player.sendMessage(`[StormDebug] forced ${mode} on ${n} storm(s)`) at source line 201",
              error,
            );
          }
        return;
      }
      if (id === "decayed:storm_debug_clear") {
        clearStormDebugMode(src ?? null);
        return;
      }
      if (id === "decayed:storm_debug_read") {
        if (player) readStormDebug(player, false);
        return;
      }
      if (
        id === "decayed:storm_debug_state" ||
        id === "decayed:storm_debug_dump" ||
        id === "decayed:storm_debug_route"
      ) {
        if (player) readStormDebug(player, true);
        return;
      }
      if (id === "decayed:storm_debug_overlay" && player) {
        const m = String(e.message ?? "")
            .trim()
            .toLowerCase(),
          on = hasTag(player, OVERLAY_TAG);
        setStormDebugOverlay(player, m === "on" || (!m && !on) || (m === "toggle" && !on));
        return;
      }
      if (id === "decayed:storm_debug_particles" && player) {
        const m = String(e.message ?? "")
            .trim()
            .toLowerCase(),
          on = hasTag(player, STORM_DEBUG_PARTICLE_TAG);
        setStormDebugParticles(player, m === "on" || (!m && !on) || (m === "toggle" && !on));
        return;
      }
      if (id === "decayed:storm_noise_debug") {
        const m = String(e.message ?? "")
          .trim()
          .toLowerCase();
        noiseDebug.enabled = m === "on" ? true : m === "off" ? false : !noiseDebug.enabled;
        return;
      }
      if (id === "decayed:storm_noise_read" && player) {
        const s = getPlayerState(player),
          n = nearestStorm(player.dimension, player.location);
        try {
          player.sendMessage(
            `§7[StormNoise] noise=${s.noise.toFixed(1)} scent=${s.scent.toFixed(1)} amulet=${s.hasAmulet}`,
          );
          player.sendMessage(
            n
              ? `§7[StormNoise] storm=${n.state.mode} confidence=${n.state.confidence.toFixed(2)} route=${n.state.route.kind}`
              : "§7[StormNoise] no storm",
          );
        } catch (error) {
          reportCaughtError(
            "systems/stormHunt",
            "player.sendMessage(`§7[StormNoise] noise=${s.noise.toFixed(1)} scent=${s.scent.toFixed(1)} amulet=${s.hasAmulet}`);player.sendMessage(n?`§7[ at source line 201",
            error,
          );
        }
        return;
      }
      if (
        id !== "decayed:storm_noise" &&
        id !== "decayed:storm_noise_add" &&
        id !== "decayed:storm_noise_sub"
      )
        return;
      const raw = String(e.message ?? "")
          .trim()
          .split(/\s+/),
        base = Number(raw[0]),
        amount0 = Number.isFinite(base) ? base : NOISE_GAIN.manual,
        amount = id.endsWith("_sub") ? -Math.abs(amount0) : id.endsWith("_add") ? Math.abs(amount0) : amount0;
      if (!player || amount <= 0) return;
      pushPlayerNoise(player, player.location, amount, "script_event");
    }),
  );
} catch (error) {
  reportCaughtError(
    "systems/stormHunt",
    'system.afterEvents.scriptEventReceive.subscribe(e=>{const id=String(e.id??""),src=e.sourceEntity,player=src?.typeId==="minecraft:player"?src at source line 201',
    error,
  );
}
onStormReloadCleanup((ids) => {
  for (const id of ids) stormStates.delete(id);
});

import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import type { Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { isStormHuntEligible } from "./stormHuntEligibility.js";
import {earlyDestroyerLowFlight} from "./stormLowFlight.js";
import {proceduralAttachmentGrowth} from "../procedural/attachmentGrowth.js";

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const norm = (x: number, z: number): { x: number; z: number } => {
  const m = Math.hypot(x, z) || 1;
  return { x: x / m, z: z / m };
};
const side = (d: { x: number; z: number }): { x: number; z: number } => ({ x: -d.z, z: d.x });

type Phase = "normal" | "huge" | "devour";
type Profile = "neutral" | "aggressive" | "defensive" | "siege";
type FlightState = {
  seed: number;
  nextScan: number;
  groundY: number;
  aheadY: number;
  leftY: number;
  rightY: number;
  desiredY: number;
  lastX: number;
  lastY: number;
  lastZ: number;
  stuck: number;
  debug?: TerrainFlight;
};
export type FlightCarrierState = {
  seedA?: number;
  seedB?: number;
  randOffsetX?: number;
  randOffsetZ?: number;
  flight?: FlightState;
};
export type TerrainFlight = {
  y: number;
  groundY: number;
  targetY: number;
  clearance: number;
  actualClearance: number;
  phase: Phase;
  profile: Profile;
  emergency: boolean;
  climbSpeed: number;
  fallSpeed: number;
  swayX: number;
  swayZ: number;
  steerX: number;
  steerZ: number;
};

export interface FlightStyle {
  motionStyleIntensity: number;
  verticalBreathAmp: number;
  horizontalSwayAmp: number;
  wobbleSpeed: number;
  randomOffsetStrength: number;
  randomOffsetLerp: number;
}
export const FLIGHT_STYLE_DEFAULTS: Readonly<FlightStyle> = {
  motionStyleIntensity: 1,
  verticalBreathAmp: 1.3,
  horizontalSwayAmp: 0.7,
  wobbleSpeed: 0.026,
  randomOffsetStrength: 0.12,
  randomOffsetLerp: 0.055,
};
export const CHASE_STOP_RADIUS = 80,
  CHASE_RESUME_RADIUS = 92;
export const chaseTranslationAllowed = (moving: boolean, distance: number): boolean =>
  distance <= CHASE_STOP_RADIUS ? false : distance >= CHASE_RESUME_RADIUS ? true : moving;
export const TERRAIN_FLIGHT_DEFAULTS = {
  minClearance: 28,
  closeDistance: 90,
  midDistance: 360,
  farDistance: 1400,
  closeClearance: 48,
  midClearance: 54,
  farClearance: 62,
  roamClearance: 54,
  aggressiveBonus: -2,
  defensiveBonus: 6,
  siegeBonus: 5,
  hugeBonus: 28,
  devourBonus: 15,
  scanRadius: 9,
  lookAhead: 3.2,
  scanUp: 44,
  scanDepth: 220,
  scanInterval: 7,
  groundLerp: 0.25,
  targetRise: 0.11,
  targetFall: 0.09,
  hoverAmplitude: 0.9,
  hoverPeriod: 118,
  swayAmplitude: 0.55,
  climbSpeed: 0.19,
  fallSpeed: 0.25,
  emergencyClearance: 12,
  emergencyLiftSpeed: 0.34,
  dipDepth: 22,
  dipPeriod: 2400,
  dipDuration: 800,
} as const;

type TerrainConfig = { readonly [K in keyof typeof TERRAIN_FLIGHT_DEFAULTS]: number };
type ResolveOptions = {
  tick?: number;
  mode?: string;
  distance?: number;
  anchor?: Vector3;
  dir?: { x: number; z: number };
  config?: Partial<TerrainConfig>;
};

const valid = (e: Entity): boolean => {
  try {
    return !!e?.isValid;
  } catch (error) {
    reportCaughtError("systems/stormHuntFlight", "return !!e?.isValid at source line 28", error);
    return false;
  }
};
const phaseOf = (e: Entity): Phase => {
  const data = cache.stormDragonDataById?.get(e.id);
  if (data?.skinId === 3 || data?.group === "devour") return "devour";
  if (data?.group === "huge") return "huge";
  return "normal";
};
const profileOf = (e: Entity, mode: string): Profile => {
  if (mode === "chase" || mode === "investigate") return "aggressive";
  try {
    const a = Number((countRuntimeOperation("dynamicReads"), e.getDynamicProperty("q_last_action")) ?? -1);
    return a === 0 ? "aggressive" : a === 1 ? "defensive" : a === 2 ? "siege" : "neutral";
  } catch (error) {
    reportCaughtError(
      "systems/stormHuntFlight",
      'const a=Number(e.getDynamicProperty("q_last_action")??-1);return a===0?"aggressive":a===1?"defensive":a===2?"siege":"neutral" at source line 37',
      error,
    );
    return "neutral";
  }
};
const configOf = (cfg?: Partial<TerrainConfig>): TerrainConfig => ({ ...TERRAIN_FLIGHT_DEFAULTS, ...cfg });

const flightState = (root: FlightCarrierState, e: Entity, tick: number): FlightState => {
  if (root.flight) return root.flight;
  let h = 2166136261;
  for (const c of e.id) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const loc = e.location,
    seed = (h >>> 0) / 4294967295 || 0.5;
  return (root.flight = {
    seed,
    nextScan: tick,
    groundY: loc.y - 20,
    aheadY: loc.y - 20,
    leftY: loc.y - 20,
    rightY: loc.y - 20,
    desiredY: loc.y,
    lastX: loc.x,
    lastY: loc.y,
    lastZ: loc.z,
    stuck: 0,
  });
};

const rayGround = (e: Entity, x: number, z: number, top: number, depth: number): number | null => {
  try {
    const hit =
      (countRuntimeOperation("raycasts"),
      e.dimension.getBlockFromRay(
        { x, y: top, z },
        { x: 0, y: -1, z: 0 },
        { maxDistance: depth, includeLiquidBlocks: false, includePassableBlocks: false },
      ));
    return hit?.block?.location?.y ?? null;
  } catch (error) {
    reportCaughtError(
      "systems/stormHuntFlight",
      "const hit=e.dimension.getBlockFromRay({x,y:top,z},{x:0,y:-1,z:0},{maxDistance:depth,includeLiquidBlocks:false,includePassableBlocks:false}); at source line 52",
      error,
    );
    return null;
  }
};

/** Uses a handful of engine raycasts instead of hundreds of per-column getBlock calls. */
const sampleTerrain = (
  e: Entity,
  fs: FlightState,
  c: TerrainConfig,
  d: { x: number; z: number },
): { ground: number; ahead: number; left: number; right: number } | null => {
  const loc = e.location,
    s = side(d);
  let maxY = 320,
    minY = -64;
  try {
    const r = e.dimension.heightRange;
    maxY = r.max;
    minY = r.min;
  } catch (error) {
    reportCaughtError(
      "systems/stormHuntFlight",
      "const r=e.dimension.heightRange;maxY=r.max;minY=r.min at source line 58",
      error,
    );
  }
  const top = Math.min(maxY - 2, Math.max(loc.y + c.scanUp, fs.groundY + c.scanUp));
  const depth = Math.min(top - minY, c.scanDepth + c.scanUp);
  const r = c.scanRadius,
    L = c.lookAhead;
  const points: [number, number, number, boolean][] = [
    [0, 0, 2.5, false],
    [0.9, 0, 1.2, false],
    [-0.8, 0, 0.8, false],
    [1.8, 0, 1.35, true],
    [L, 0, 1.6, true],
    [L, 0.75, 0.9, true],
    [L, -0.75, 0.9, true],
  ];
  let sum = 0,
    w = 0,
    ahead = -Infinity,
    highest = -Infinity,
    left = -Infinity,
    right = -Infinity;
  for (const [f, lr, weight, isAhead] of points) {
    const x = loc.x + d.x * f * r + s.x * lr * r,
      z = loc.z + d.z * f * r + s.z * lr * r,
      y = rayGround(e, x, z, top, depth);
    if (y === null) continue;
    sum += y * weight;
    w += weight;
    highest = Math.max(highest, y);
    if (isAhead) ahead = Math.max(ahead, y);
    if (isAhead && lr > 0) left = Math.max(left, y);
    if (isAhead && lr < 0) right = Math.max(right, y);
  }
  if (!w) return null;
  const avg = sum / w,
    ground = lerp(avg, highest, highest - avg > 10 ? 0.55 : 0.25),
    a = ahead === -Infinity ? ground : ahead;
  return { ground, ahead: a, left: left === -Infinity ? a : left, right: right === -Infinity ? a : right };
};

const clearanceFor = (
  mode: string,
  dist: number,
  c: TerrainConfig,
  phase: Phase,
  profile: Profile,
): number => {
  let base: number;
  if (!Number.isFinite(dist) || mode === "roam") base = c.roamClearance;
  else if (dist <= c.closeDistance) base = c.closeClearance;
  else if (dist <= c.midDistance)
    base = lerp(
      c.closeClearance,
      c.midClearance,
      (dist - c.closeDistance) / (c.midDistance - c.closeDistance),
    );
  else
    base = lerp(
      c.midClearance,
      c.farClearance,
      clamp((dist - c.midDistance) / (c.farDistance - c.midDistance), 0, 1),
    );
  if (mode === "travel") base = Math.max(base, c.roamClearance);
  if (profile === "aggressive") base += c.aggressiveBonus;
  else if (profile === "defensive") base += c.defensiveBonus;
  else if (profile === "siege") base += c.siegeBonus;
  if (phase === "huge") base += c.hugeBonus;
  else if (phase === "devour") base += c.devourBonus;
  return Math.max(c.minClearance, base);
};

export const sampleFlightOffsets = (
  state: FlightCarrierState,
  tick: number,
  style: Partial<FlightStyle> = FLIGHT_STYLE_DEFAULTS,
) => {
  const s = { ...FLIGHT_STYLE_DEFAULTS, ...style },
    a = (state.seedA ?? 0.37) * TAU,
    b = (state.seedB ?? 0.71) * TAU;
  const t = tick * s.wobbleSpeed * (1 + Math.sin(tick * 0.013 + a) * 0.14),
    I = s.motionStyleIntensity * 1.5;
  const vertical = (Math.sin(t + a) * 0.72 + Math.sin(t * 2.17 + b) * 0.28) * s.verticalBreathAmp * I;
  const swayX = (Math.cos(t * 0.91 + a) * 0.62 + Math.sin(t * 1.83 + b) * 0.38) * s.horizontalSwayAmp * I;
  const swayZ = (Math.sin(t * 0.86 + b) * 0.6 + Math.cos(t * 1.91 + a) * 0.4) * s.horizontalSwayAmp * I;
  const rx = Math.sin(t * 0.59 + b) * s.randomOffsetStrength * I,
    rz = Math.cos(t * 0.53 + a) * s.randomOffsetStrength * I;
  state.randOffsetX = (state.randOffsetX ?? 0) + (rx - (state.randOffsetX ?? 0)) * s.randomOffsetLerp;
  state.randOffsetZ = (state.randOffsetZ ?? 0) + (rz - (state.randOffsetZ ?? 0)) * s.randomOffsetLerp;
  return { vertical, swayX, swayZ, randomX: state.randOffsetX, randomZ: state.randOffsetZ };
};

/** Resolves terrain-following altitude. Horizontal route planning stays in stormHunt/stormRoutePlanner. */
export const resolveTerrainFlight = (
  e: Entity,
  state: FlightCarrierState,
  opts: ResolveOptions = {},
): TerrainFlight | null => {
  if (!valid(e) || !isStormHuntEligible(e)) return null;
  const tick = opts.tick ?? 0,
    c = configOf(opts.config),
    loc = e.location,
    d = opts.dir
      ? norm(opts.dir.x, opts.dir.z)
      : norm((opts.anchor?.x ?? loc.x) - loc.x, (opts.anchor?.z ?? loc.z + 1) - loc.z),
    fs = flightState(state, e, tick);
  if (tick >= fs.nextScan) {
    const sample = sampleTerrain(e, fs, c, d);
    if (sample) {
      fs.groundY = lerp(fs.groundY, sample.ground, c.groundLerp);
      fs.aheadY = sample.ahead;
      fs.leftY = sample.left;
      fs.rightY = sample.right;
    }
    fs.nextScan = tick + c.scanInterval;
  }
  const dist = Number.isFinite(opts.distance)
    ? Math.max(0, opts.distance!)
    : opts.anchor
      ? Math.hypot(opts.anchor.x - loc.x, opts.anchor.z - loc.z)
      : Infinity;
  const mode = opts.mode ?? "roam",
    phase = phaseOf(e),
    profile = profileOf(e, mode);
  const cycle = (tick + fs.seed * c.dipPeriod) % c.dipPeriod,
    dip = cycle < c.dipDuration ? Math.sin((Math.PI * cycle) / c.dipDuration) ** 2 * c.dipDepth : 0;
  const normalClearance = Math.max(c.minClearance, clearanceFor(mode, dist, c, phase, profile) - dip),
    lowPass = earlyDestroyerLowFlight(e, tick),
    clearance =
      lerp(normalClearance, Math.min(normalClearance, 12), lowPass) + proceduralAttachmentGrowth(e).clearance;
  const phaseMul = phase === "devour" ? 1.55 : phase === "huge" ? 1.3 : 1,
    hover =
      Math.sin(((tick + fs.seed * 991) * TAU) / (c.hoverPeriod * phaseMul)) * c.hoverAmplitude * phaseMul;
  const range = e.dimension.heightRange,
    ceiling = range.max - 16,
    floor = range.min + 8;
  const aheadLift = Math.max(0, fs.aheadY - fs.groundY) * 0.68,
    raw = clamp(fs.groundY + clearance + aheadLift + hover, floor, ceiling);
  fs.desiredY = lerp(fs.desiredY, raw, raw > fs.desiredY ? c.targetRise : c.targetFall);
  const actual = loc.y - fs.groundY,
    moved = Math.abs(loc.x - fs.lastX) + Math.abs(loc.y - fs.lastY) + Math.abs(loc.z - fs.lastZ);
  fs.stuck = moved < 0.055 ? fs.stuck + 1 : 0;
  fs.lastX = loc.x;
  fs.lastY = loc.y;
  fs.lastZ = loc.z;
  let blocked = false;
  try {
    const b =
      (countRuntimeOperation("blockQueries"),
      e.dimension.getBlock({ x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) }));
    blocked = !!b && !b.isAir && !b.isLiquid;
  } catch (error) {
    reportCaughtError(
      "systems/stormHuntFlight",
      "const b=e.dimension.getBlock({x:Math.floor(loc.x),y:Math.floor(loc.y),z:Math.floor(loc.z)});blocked=!!b&&!b.isAir&&!b.isLiquid at source line 111",
      error,
    );
  }
  const emergency = blocked || actual < Math.min(8, clearance * 0.42) || fs.stuck > 70;
  const y = clamp(
      emergency ? Math.max(fs.desiredY, fs.groundY + clearance + c.emergencyClearance) : fs.desiredY,
      floor,
      ceiling,
    ),
    sw = Math.sin(((tick + fs.seed * 613) * TAU) / (c.hoverPeriod * phaseMul * 1.7)) * c.swayAmplitude,
    s = side(d);
  const terrainBias =
    clamp((fs.rightY - fs.leftY) / 22, -1, 1) * clamp(Math.max(0, fs.aheadY - fs.groundY) / 12, 0, 1) * 0.34;
  return (fs.debug = {
    y,
    groundY: fs.groundY,
    targetY: raw,
    clearance,
    actualClearance: actual,
    phase,
    profile,
    emergency,
    climbSpeed: emergency ? c.emergencyLiftSpeed : c.climbSpeed,
    fallSpeed: c.fallSpeed,
    swayX: s.x * sw,
    swayZ: s.z * sw,
    steerX: s.x * terrainBias,
    steerZ: s.z * terrainBias,
  });
};

export const stepTerrainImpulse = (
  e: Entity,
  state: FlightCarrierState,
  opts: ResolveOptions = {},
): TerrainFlight | null => {
  const f = resolveTerrainFlight(e, state, opts);
  if (!f) return null;
  const dy = f.y - e.location.y,
    iy = clamp(dy * 0.05, -f.fallSpeed, f.climbSpeed);
  try {
    e.applyImpulse({ x: f.swayX * 0.018, y: iy, z: f.swayZ * 0.018 });
  } catch (error) {
    reportCaughtError(
      "systems/stormHuntFlight",
      "e.applyImpulse({x:f.swayX*0.018,y:iy,z:f.swayZ*0.018}) at source line 121",
      error,
    );
  }
  return f;
};

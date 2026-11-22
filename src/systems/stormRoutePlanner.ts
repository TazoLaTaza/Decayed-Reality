import type { Vector3 } from "@minecraft/server";

export type RoutePhase = "travel" | "search";
export type RouteKind = "advance" | "sweep" | "retreat" | "rejoin";
export type RouteState = {
  point: Vector3 | null;
  anchorAtPlan: Vector3 | null;
  kind: RouteKind;
  until: number;
  side: 1 | -1;
  curve: number;
  progressCredit: number;
  bestDistance: number;
  lastDistance: number;
  retreatCooldownUntil: number;
  regressionLimit: number;
  rng: number;
};
export type RouteContext = {
  tick: number;
  phase: RoutePhase;
  location: Vector3;
  anchor: Vector3;
  distance: number;
  confidence: number;
  searchBlend: number;
  alert: number;
  frustration: number;
  aiAction: number;
  detourScale: number;
  retreatChance: number;
  forceDetour?: boolean;
  forceDirect?: boolean;
};
export type RouteResult = {
  point: Vector3;
  kind: RouteKind;
  side: 1 | -1;
  curve: number;
  allowsRegression: boolean;
};

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const distXZ = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);
const norm = (x: number, z: number): { x: number; z: number } => {
  const m = Math.hypot(x, z) || 1;
  return { x: x / m, z: z / m };
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const nextRandom = (state: RouteState): number => {
  let x = state.rng | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.rng = x || 0x6d2b79f5;
  return (state.rng >>> 0) / 4294967296;
};
const range = (state: RouteState, a: number, b: number): number => mix(a, b, nextRandom(state));

export const createRouteState = (seed: number): RouteState => ({
  point: null,
  anchorAtPlan: null,
  kind: "advance",
  until: 0,
  side: seed % 2 ? 1 : -1,
  curve: 0.5,
  progressCredit: 35,
  bestDistance: Infinity,
  lastDistance: Infinity,
  retreatCooldownUntil: 0,
  regressionLimit: Infinity,
  rng: seed | 0 || 0x6d2b79f5,
});

const updateProgress = (state: RouteState, distance: number): void => {
  if (!Number.isFinite(state.lastDistance)) {
    state.lastDistance = distance;
    state.bestDistance = distance;
    return;
  }
  const gain = state.lastDistance - distance;
  if (gain > 0) state.progressCredit = clamp(state.progressCredit + gain * 0.72, 0, 520);
  else if (state.kind !== "retreat") state.progressCredit = clamp(state.progressCredit + gain * 0.12, 0, 520);
  state.bestDistance = Math.min(state.bestDistance, distance);
  state.lastDistance = distance;
};

const chooseKind = (state: RouteState, c: RouteContext): RouteKind => {
  if (c.forceDirect) return "rejoin";
  const explore = 1 - c.searchBlend;
  const aggressive = c.aiAction === 0,
    defensive = c.aiAction === 1,
    siege = c.aiAction === 2;
  if (c.forceDetour) return nextRandom(state) < 0.55 ? "sweep" : "retreat";
  const regression = c.distance - state.bestDistance;
  const allowedRegression = 50 + Math.min(150, state.progressCredit * 0.38);
  if (regression > allowedRegression) return "rejoin";
  if (c.searchBlend > 0.78 || c.distance < 180) return "rejoin";
  const retreatChance = c.retreatChance * explore * (aggressive ? 0.35 : defensive ? 1.25 : siege ? 1.05 : 1);
  if (c.tick >= state.retreatCooldownUntil && state.progressCredit > 80 && nextRandom(state) < retreatChance)
    return "retreat";
  const sweepChance =
    (c.phase === "travel" ? 0.34 : 0.48) *
    explore *
    (aggressive ? 0.65 : defensive ? 1.22 : siege ? 1.35 : 1);
  if (nextRandom(state) < sweepChance) return "sweep";
  return "advance";
};

const buildPoint = (state: RouteState, c: RouteContext, kind: RouteKind): Vector3 => {
  const f = norm(c.anchor.x - c.location.x, c.anchor.z - c.location.z),
    r = { x: -f.z, z: f.x };
  if (nextRandom(state) < 0.18) state.side = state.side === 1 ? -1 : 1;
  const explore = 1 - c.searchBlend,
    scale = clamp(c.detourScale, 0.2, 2.5);
  let forward = 0,
    side = 0,
    duration = 0;
  if (kind === "retreat") {
    const budget = clamp(20 + state.progressCredit * 0.31, 28, 155);
    forward = -range(state, budget * 0.55, budget);
    side = range(state, 22, Math.max(30, budget * 0.72)) * state.side;
    duration = range(state, 70, 150);
    state.progressCredit = Math.max(0, state.progressCredit - Math.abs(forward) * 1.35);
    state.retreatCooldownUntil = c.tick + Math.floor(range(state, 260, 520));
    state.regressionLimit = c.distance + Math.abs(forward) * 1.45 + 30;
  } else if (kind === "sweep") {
    const base =
      c.phase === "travel" ? clamp(c.distance * 0.22, 220, 520) : clamp(c.distance * 0.2, 100, 330);
    forward = range(state, base * 0.48, base * 0.82);
    const maxSide =
      (c.phase === "travel" ? clamp(c.distance * 0.19, 100, 430) : clamp(c.distance * 0.2, 65, 320)) *
      explore *
      scale;
    side = range(state, maxSide * 0.62, maxSide) * state.side;
    duration = range(state, 120, 260);
    state.regressionLimit = state.bestDistance + Math.max(100, Math.abs(side) * 0.58);
  } else if (kind === "rejoin") {
    forward = c.phase === "travel" ? clamp(c.distance * 0.3, 240, 560) : clamp(c.distance * 0.34, 70, 360);
    side = range(state, -18, 18) * (1 - c.searchBlend);
    duration = range(state, 80, 170);
    state.regressionLimit = state.bestDistance + 55;
  } else {
    const base =
      c.phase === "travel" ? clamp(c.distance * 0.25, 240, 560) : clamp(c.distance * 0.23, 90, 340);
    forward = range(state, base * 0.72, base);
    const maxSide =
      (c.phase === "travel" ? clamp(c.distance * 0.13, 60, 300) : clamp(c.distance * 0.12, 35, 210)) *
      explore *
      scale;
    side = range(state, maxSide * 0.25, maxSide) * state.side;
    duration = range(state, 100, 230);
    state.regressionLimit = state.bestDistance + Math.max(70, Math.abs(side) * 0.35);
  }
  state.until = c.tick + Math.floor(duration);
  state.curve = clamp(range(state, 0.28, 0.92) * (kind === "sweep" ? 1.18 : 1), 0.15, 1.15);
  return {
    x: c.location.x + f.x * forward + r.x * side,
    y: c.anchor.y,
    z: c.location.z + f.z * forward + r.z * side,
  };
};

/** Keeps a route leg persistent long enough to read as a deliberate maneuver instead of per-tick noise. */
export const updateRoute = (state: RouteState, c: RouteContext): RouteResult => {
  updateProgress(state, c.distance);
  const movedAnchor = state.anchorAtPlan ? distXZ(state.anchorAtPlan, c.anchor) : Infinity;
  const reached = state.point ? distXZ(c.location, state.point) < (state.kind === "retreat" ? 24 : 34) : true;
  const excessiveRegression = c.distance > state.regressionLimit;
  const staleAnchor = movedAnchor > (c.phase === "travel" ? 220 : 120);
  if (
    !state.point ||
    reached ||
    c.tick >= state.until ||
    excessiveRegression ||
    staleAnchor ||
    c.forceDirect
  ) {
    const kind = excessiveRegression ? "rejoin" : chooseKind(state, c);
    state.kind = kind;
    state.point = buildPoint(state, c, kind);
    state.anchorAtPlan = { ...c.anchor };
  }
  return {
    point: state.point!,
    kind: state.kind,
    side: state.side,
    curve: state.curve,
    allowsRegression: state.kind === "retreat" || state.kind === "sweep",
  };
};

/** Curves toward the persistent waypoint while retaining a weak pull toward the real destination. */
export const routeDirection = (
  location: Vector3,
  anchor: Vector3,
  route: RouteResult,
): { x: number; z: number } => {
  const wp = norm(route.point.x - location.x, route.point.z - location.z),
    goal = norm(anchor.x - location.x, anchor.z - location.z);
  const side = { x: -wp.z * route.side, z: wp.x * route.side };
  const sideWeight =
    route.kind === "sweep"
      ? 0.18 * route.curve
      : route.kind === "retreat"
        ? 0.1 * route.curve
        : 0.06 * route.curve;
  const goalWeight = route.kind === "retreat" ? 0.03 : route.kind === "rejoin" ? 0.42 : 0.16;
  return norm(
    wp.x + side.x * sideWeight + goal.x * goalWeight,
    wp.z + side.z * sideWeight + goal.z * goalWeight,
  );
};

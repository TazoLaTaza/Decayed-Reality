import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import type { Entity, Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { measureTentacle, clamp, clampTentaclePose, reachTentaclePose, tentacleArticulation, tentacleDistance, tentacleJoints, tentacleTip } from "./proceduralTentacleMath.js";
import type { TentaclePose } from "./proceduralTentacleMath.js";

export const TENTACLE_TERRAIN = {
  WAYPOINT_TICKS: 40,
  WAYPOINT_MOVE: 2,
  WAYPOINT_CLEARANCE: 1.5,
  MAX_PROBES: 24,
  IDLE_PROBES: 18,
  PRESSURE_PROBES: 10,
  IDLE_INTERVAL: 8,
  PRESSURE_INTERVAL: 16,
  GROUND_INTERVAL: 20,
  AVOID_TICKS: 12,
  MARGIN: 0.35,
  CLEARANCE: 0.5,
  SEARCH_RADIUS: 10,
  GROUND_TOP: 6,
  GROUND_DEPTH: 14,
  ANGLE_SPEED: 40,
  CONTROL_SPEED: 0.4,
  DAMPING: 6,
};
type Rotation = { x: number; y: number };
export const TENTACLE_TERRAIN_AVOIDANCE_ENABLED = false;
export type TentacleProbe = {
  from: Vector3;
  to: Vector3;
  kind: string;
  hit?: Vector3;
  block?: Vector3;
  face?: string;
  unknown?: boolean;
};
export type TentacleTerrainState = {
  raycasts: number;
  routeAttempt: number;
  waypoints: Vector3[];
  routeTarget?: Vector3;
  routeUntil: number;
  seed: number;
  velocity: TentaclePose;
  nextIdle: number;
  nextGround: number;
  ground?: Vector3;
  intent?: Vector3;
  avoidUntil: number;
  avoidance: string;
  avoidPose?: TentaclePose;
  tick: number;
  limit: number;
  probes: TentacleProbe[];
  blocked: boolean;
  desiredTip?: Vector3;
  correctedTip?: Vector3;
  joints: Vector3[];
  obstacleSpan?: number;
  safe?: { pose: TentaclePose; rotation: Rotation; search: number };
  lastTick: number;
};
export const createTentacleTerrain = (id: string): TentacleTerrainState => {
  let seed = 2166136261;
  for (const letter of id) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
  seed = Math.imul(seed ^ (seed >>> 16), 0x85ebca6b);
  seed = Math.imul(seed ^ (seed >>> 13), 0xc2b2ae35);
  seed ^= seed >>> 16;
  return {
    raycasts: 0,
    routeAttempt: 0,
    waypoints: [],
    routeUntil: 0,
    seed: ((seed >>> 0) / 4294967296) * Math.PI * 2,
    velocity: { yaw: 0, pitch: 0, curl: 0, extension: 0 },
    nextIdle: 0,
    nextGround: 0,
    avoidUntil: 0,
    avoidance: "none",
    tick: -1,
    limit: TENTACLE_TERRAIN.MAX_PROBES,
    probes: [],
    blocked: false,
    joints: [],
    lastTick: 0,
  };
};
const add = (a: Vector3, b: Vector3): Vector3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const loaded = (entity: Entity, p: Vector3) =>
  p.y >= entity.dimension.heightRange.min &&
  p.y < entity.dimension.heightRange.max &&
  entity.dimension.isChunkLoaded(p);
export const beginTentacleTerrain = (
  state: TentacleTerrainState,
  tick: number,
  idle: boolean,
  pressure: number,
) => {
  if (state.tick === tick) return;
  state.tick = tick;
  state.limit =
    idle && pressure >= 2
      ? TENTACLE_TERRAIN.PRESSURE_PROBES
      : idle
        ? TENTACLE_TERRAIN.IDLE_PROBES
        : TENTACLE_TERRAIN.MAX_PROBES;
  state.probes = [];
  state.raycasts = 0;
  state.blocked = false;
};
export const probeTentacle = (
  entity: Entity,
  state: TentacleTerrainState,
  from: Vector3,
  to: Vector3,
  kind: string,
): boolean => {
  const length = tentacleDistance(from, to);
  if (length < 0.001) return false;
  if (state.probes.length >= state.limit) return true;
  const ray: TentacleProbe = { from: { ...from }, to: { ...to }, kind };
  state.probes.push(ray);
  if (!loaded(entity, from) || !loaded(entity, to)) {
    ray.unknown = true;
    return true;
  }
  try {
    state.raycasts++;
    const hit = measureTentacle(
      "terrainRaycasts",
      () => (
        countRuntimeOperation("raycasts"),
        entity.dimension.getBlockFromRay(
          from,
          { x: (to.x - from.x) / length, y: (to.y - from.y) / length, z: (to.z - from.z) / length },
          { maxDistance: length, includeLiquidBlocks: false, includePassableBlocks: false },
        )
      ),
    );
    if (!hit) return false;
    ray.hit = add(hit.block.location, hit.faceLocation);
    ray.block = { ...hit.block.location };
    ray.face = hit.face;
    return true;
  } catch (error) {
    ray.unknown = true;
    reportCaughtError("systems/proceduralTentacle", "terrain probe", error, { cooldownTicks: 200 });
    return true;
  }
};
export const tentacleContactClear = (
  entity: Entity,
  state: TentacleTerrainState,
  tip: Vector3,
  target: Vector3,
) => !probeTentacle(entity, state, tip, target, "grab-contact");
export const routeTentacle = (
  entity: Entity,
  state: TentacleTerrainState,
  target: Vector3,
  motion: TentaclePose,
  now: number,
) => {
  beginTentacleTerrain(state, now, false, 0);
  if (!TENTACLE_TERRAIN_AVOIDANCE_ENABLED) {
    state.waypoints = [];
    state.routeTarget = undefined;
    return state.waypoints;
  }
  const scale = entity.getComponent("minecraft:scale")?.value ?? 1,
    joints = tentacleJoints(entity.location, entity.getRotation(), motion, scale);
  const from = joints[0],
    shift = (point: Vector3, x: number, y: number, z: number) => ({
      x: point.x + x * scale,
      y: point.y + y * scale,
      z: point.z + z * scale,
    });
  if (!probeTentacle(entity, state, from, target, "route/direct")) {
    state.waypoints = [];
    state.routeTarget = undefined;
    return state.waypoints;
  }
  if (
    state.routeTarget &&
    now < state.routeUntil &&
    tentacleDistance(state.routeTarget, target) < TENTACLE_TERRAIN.WAYPOINT_MOVE * scale
  )
    return state.waypoints;
  state.waypoints = [];
  state.routeTarget = { ...target };
  state.routeUntil = now + TENTACLE_TERRAIN.WAYPOINT_TICKS;
  const hit = state.probes[state.probes.length - 1]?.hit;
  if (!hit) return state.waypoints;
  const dx = target.x - from.x,
    dz = target.z - from.z,
    length = Math.hypot(dx, dz) || 1,
    side = { x: -dz / length, z: dx / length };
  const directions = [0, 1, -1],
    first = state.avoidance === "retract/search" ? state.routeAttempt++ % 3 : 0;
  for (const direction of [...directions.slice(first), ...directions.slice(0, first)]) {
    const clearance = TENTACLE_TERRAIN.WAYPOINT_CLEARANCE,
      point = direction
        ? shift(hit, side.x * clearance * direction, 0.6, side.z * clearance * direction)
        : shift(hit, 0, clearance, 0);
    const approach = {
      x: point.x - (dx / length) * 0.7 * scale,
      y: point.y,
      z: point.z - (dz / length) * 0.7 * scale,
    };
    if (
      probeTentacle(entity, state, from, approach, "route/entry") ||
      probeTentacle(entity, state, approach, point, "route/bend") ||
      probeTentacle(entity, state, point, target, "route/exit")
    )
      continue;
    state.waypoints = [approach, point];
    break;
  }
  return state.waypoints;
};
export const searchingTentaclePose = (
  entity: Entity,
  state: TentacleTerrainState,
  current: TentaclePose,
  now: number,
  pressure: number,
): TentaclePose => {
  beginTentacleTerrain(state, now, true, pressure);
  const scale = entity.getComponent("minecraft:scale")?.value ?? 1,
    t = now / 20,
    phase = state.seed;
  const angle = phase + Math.sin(t * 0.23 + phase) * 1.6 + Math.sin(t * 0.071 + phase * 2) * 0.9;
  const radius =
    TENTACLE_TERRAIN.SEARCH_RADIUS *
    scale *
    (0.7 + 0.2 * Math.sin(t * 0.31 + phase) + 0.1 * Math.sin(t * 0.117 - phase));
  const point = {
    x: entity.location.x + Math.sin(angle) * radius,
    y: entity.location.y + scale,
    z: entity.location.z + Math.cos(angle) * radius,
  };
  if (!TENTACLE_TERRAIN_AVOIDANCE_ENABLED) state.ground = undefined;
  if (TENTACLE_TERRAIN_AVOIDANCE_ENABLED && now >= state.nextGround && pressure < 2) {
    state.nextGround = now + TENTACLE_TERRAIN.GROUND_INTERVAL;
    const from = { ...point, y: entity.location.y + TENTACLE_TERRAIN.GROUND_TOP * scale },
      to = { ...from, y: from.y - TENTACLE_TERRAIN.GROUND_DEPTH * scale };
    probeTentacle(entity, state, from, to, "ground");
    const hit = state.probes[state.probes.length - 1]?.hit;
    if (hit) state.ground = { ...hit };
    else state.ground = undefined;
  }
  if (state.ground && Math.hypot(point.x - state.ground.x, point.z - state.ground.z) < 3 * scale)
    point.y =
      state.ground.y + (TENTACLE_TERRAIN.CLEARANCE + Math.max(0, Math.sin(t * 0.19 + phase)) * 1.5) * scale;
  state.intent = { ...point };
  const curl = clamp(0.2 + Math.sin(t * 0.29 + phase) * 0.08 + Math.sin(t * 0.097 - phase) * 0.04, 0, 0.4);
  const pose = reachTentaclePose(entity.location, entity.getRotation(), point, current, scale, curl, 1);
  pose.extension = clamp(
    pose.extension + Math.sin(t * 0.37 + phase) * 0.12 + Math.sin(t * 0.139 - phase) * 0.08,
    0.08,
    0.95,
  );
  return pose;
};
const steer = (
  current: TentaclePose,
  target: TentaclePose,
  velocity: TentaclePose,
  seconds: number,
  response: number,
): TentaclePose => {
  const dt = clamp(seconds, 0.05, 0.8),
    alpha = 1 - Math.exp(-TENTACLE_TERRAIN.DAMPING * dt),
    next = { ...current };
  for (const key of ["yaw", "pitch", "curl", "extension"] as const) {
    const difference = target[key] - current[key],
      speed =
        (key === "yaw" || key === "pitch" ? TENTACLE_TERRAIN.ANGLE_SPEED : TENTACLE_TERRAIN.CONTROL_SPEED) *
        response;
    velocity[key] += (clamp(difference / dt, -speed, speed) - velocity[key]) * alpha;
    next[key] +=
      Math.sign(difference) *
      Math.min(Math.abs(difference), Math.max(0, velocity[key] * Math.sign(difference)) * dt);
  }
  if (current.profile !== undefined || target.profile !== undefined) next.profile = target.profile ?? 0;
  return clampTentaclePose(next);
};
export const resolveTentacleTerrain = (
  entity: Entity,
  state: TentacleTerrainState,
  current: TentaclePose,
  desired: TentaclePose,
  motion: TentaclePose,
  now: number,
  response: number,
  search: number,
  pressure: number,
  direct = false,
  rotation: Rotation = entity.getRotation(),
  allowAvoidance = true,
  checkMotion = false,
) => {
  beginTentacleTerrain(state, now, search > 0, pressure);
  if (!TENTACLE_TERRAIN_AVOIDANCE_ENABLED) {
    state.avoidPose = undefined;
    state.avoidUntil = 0;
    state.waypoints = [];
  }
  const scale = entity.getComponent("minecraft:scale")?.value ?? 1,
    seconds = state.lastTick ? Math.max(0.05, (now - state.lastTick) / 20) : 0.1;
  state.lastTick = now;
  const origin = entity.location,
    oldRotation = entity.getRotation(),
    currentSearch = Number(entity.getProperty("decayed:tentacle_idle") ?? 1),
    previous = tentacleJoints(origin, oldRotation, motion, scale, currentSearch),
    margin = TENTACLE_TERRAIN.MARGIN * scale;
  const requested = state.avoidPose && now < state.avoidUntil && !direct ? state.avoidPose : desired;
  const velocity = { ...state.velocity },
    candidate = direct
      ? clampTentaclePose(requested)
      : steer(current, requested, velocity, seconds, response);
  state.desiredTip = tentacleTip(origin, rotation, desired, scale, 0, 0, search);
  if (!TENTACLE_TERRAIN_AVOIDANCE_ENABLED) {
    state.velocity = velocity;
    state.blocked = false;
    state.avoidance = "disabled";
    state.joints = tentacleJoints(origin, rotation, candidate, scale, search);
    state.correctedTip = { ...state.joints[5] };
    return { pose: candidate, rotation, search, blocked: false, accepted: true };
  }
  const check = (pose: TentaclePose, rot: Rotation, label: string) => {
    const joints = tentacleJoints(origin, rot, pose, scale, search),
      tip = joints[5];
    if (probeTentacle(entity, state, previous[5], tip, label + "/tip-sweep")) return;
    const preferred = state.obstacleSpan;
    if (
      preferred &&
      probeTentacle(entity, state, joints[preferred - 1], joints[preferred], label + "/span-" + preferred)
    )
      return;
    const moving = [1, 2, 3, 4].sort(
      (a, b) => tentacleDistance(previous[b], joints[b]) - tentacleDistance(previous[a], joints[a]),
    )[0];
    if (
      tentacleDistance(previous[moving], joints[moving]) > margin &&
      probeTentacle(entity, state, previous[moving], joints[moving], label + "/joint-sweep")
    )
      return;
    for (let i = 5; i > 0; i--)
      if (i !== preferred && probeTentacle(entity, state, joints[i - 1], joints[i], label + "/span-" + i))
        return;
    if (state.limit > TENTACLE_TERRAIN.PRESSURE_PROBES) {
      const points = tentacleArticulation(origin, rot, pose, scale, search),
        index = 32 + (Math.floor(now / 2) % 22);
      if (!search) {
        if (checkMotion) {
          const halfway = clampTentaclePose({
              yaw: (motion.yaw + pose.yaw) / 2,
              pitch: (motion.pitch + pose.pitch) / 2,
              curl: (motion.curl + pose.curl) / 2,
              extension: (motion.extension + pose.extension) / 2,
              profile: ((motion.profile ?? 0) + (pose.profile ?? 0)) / 2,
            }),
            between = tentacleArticulation(origin, rot, halfway, scale, search);
          for (let span = 1; span < 6; span++)
            if (
              probeTentacle(
                entity,
                state,
                between[[0, 12, 24, 36, 48, 58][span - 1]],
                between[[0, 12, 24, 36, 48, 58][span]],
                label + "/articulation-motion-span-" + span,
              )
            )
              return;
        }
        for (let joint = 24; joint < 36; joint += 3)
          if (
            probeTentacle(
              entity,
              state,
              points[joint],
              points[joint + 3],
              label + "/articulation-span-" + joint,
            )
          )
            return;
      }
      for (let sample = 0; sample < (search ? 1 : 2); sample++) {
        const joint = Math.min(56, index + sample * 3);
        if (probeTentacle(entity, state, points[joint], points[joint + 2], label + "/articulation-" + joint))
          return;
      }
    }
    const delta = { x: tip.x - joints[4].x, y: tip.y - joints[4].y, z: tip.z - joints[4].z },
      horizontal = Math.hypot(delta.x, delta.z) || 1;
    const offset = {
      x: (-delta.z / horizontal) * margin * 0.707,
      y: -margin * 0.707,
      z: (delta.x / horizontal) * margin * 0.707,
    };
    for (const sign of [state.blocked || state.waypoints.length || checkMotion ? -1 : 1]) {
      const shift = { x: offset.x * sign, y: offset.y * sign, z: offset.z * sign };
      if (probeTentacle(entity, state, add(joints[4], shift), add(tip, shift), label + "/clearance")) return;
    }
    return joints;
  };
  let pose = candidate,
    rot = rotation,
    acceptedSearch = search,
    joints = check(pose, rot, "desired");
  if (!joints) {
    state.blocked = true;
    const blockedRay = state.probes.find((ray) => ray.kind !== "ground" && (ray.hit || ray.unknown)),
      span = blockedRay?.kind.match(/span-(\d)/)?.[1];
    if (span) state.obstacleSpan = Number(span);
    const face = state.probes.find((ray) => ray.kind !== "ground" && (ray.hit || ray.unknown))?.face;
    const directions =
      face === "Up"
        ? [
            ["up", 0, -28],
            ["left/up", 28, -16],
            ["right/up", -28, -16],
            ["retract", 0, 0],
          ]
        : face === "Down"
          ? [
              ["down", 0, 28],
              ["left/down", 28, 16],
              ["right/down", -28, 16],
              ["retract", 0, 0],
            ]
          : [
              ["left/up", 28, -12],
              ["right/up", -28, -12],
              ["up", 0, -28],
              ["retract", 0, 0],
            ];
    const first = Math.floor(now / TENTACLE_TERRAIN.AVOID_TICKS) % directions.length,
      alternatives = [...directions.slice(first), ...directions.slice(0, first)];
    let best = Infinity,
      selectedVelocity = velocity;
    for (const [label, yaw, pitch] of (allowAvoidance ? alternatives : []) as [string, number, number][]) {
      if (state.limit - state.probes.length < 8) break;
      const goal =
          label === "retract"
            ? clampTentaclePose({
                ...current,
                yaw: current.yaw + (Math.sin(state.seed) > 0 ? 18 : -18),
                pitch: current.pitch - 18,
                extension: current.extension - 0.2,
                curl: Math.min(0.15, current.curl + 0.02),
              })
            : clampTentaclePose({
                ...current,
                yaw: current.yaw + yaw,
                pitch: current.pitch + pitch,
                extension: current.extension + (label === "up" || label.endsWith("/up") ? 0.1 : -0.1),
                curl: Math.min(0.15, current.curl + 0.02),
              }),
        v = { ...state.velocity };
      const alternative = direct ? goal : steer(current, goal, v, seconds, response),
        points = check(alternative, rotation, label);
      if (!points) continue;
      const score = tentacleDistance(points[5], state.desiredTip);
      if (score >= best) continue;
      best = score;
      pose = alternative;
      joints = points;
      selectedVelocity = v;
      state.avoidance = label;
      state.avoidPose = goal;
      state.avoidUntil = now + TENTACLE_TERRAIN.AVOID_TICKS;
    }
    if (joints) state.velocity = selectedVelocity;
    else {
      const safe = state.safe;
      pose = safe?.pose ?? current;
      rot = safe?.rotation ?? oldRotation;
      acceptedSearch = safe?.search ?? currentSearch;
      state.velocity = { yaw: 0, pitch: 0, curl: 0, extension: 0 };
      state.avoidance = "retract/search";
      state.avoidUntil = 0;
      state.avoidPose = undefined;
      joints = tentacleJoints(origin, rot, pose, scale, acceptedSearch);
    }
  } else {
    state.velocity = velocity;
    if (now >= state.avoidUntil) {
      state.avoidance = "none";
      state.avoidPose = undefined;
    }
  }
  if (!state.blocked || state.avoidance !== "retract/search")
    state.safe = { pose: { ...pose }, rotation: { ...rot }, search: acceptedSearch };
  state.joints = joints;
  state.correctedTip = { ...joints[5] };
  return {
    pose,
    rotation: rot,
    search: acceptedSearch,
    blocked: state.blocked,
    accepted: !state.blocked || state.avoidance !== "retract/search",
  };
};

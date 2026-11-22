import type { Vector3 } from "@minecraft/server";

export type TentaclePose = { yaw: number; pitch: number; curl: number; extension: number; profile?: number };
export const TENTACLE_PROFILE = {
  enabled: false,
  lastUpdateMs: 0,
  totalUpdateMs: 0,
  updates: 0,
  peakUpdateMs: 0,
};
const emptyMetrics = () => ({
  solveCandidates: 0,
  solveTimeMs: 0,
  fkEvaluations: 0,
  articulationCacheHits: 0,
  sections: {} as Record<string, number>,
});
export let tentacleMetrics = emptyMetrics();
const articulationCache = new Map<string, Vector3[]>(),
  tipCache = new Map<string, Vector3>();
export const beginTentacleFrame = () => {
  articulationCache.clear();
  tipCache.clear();
  tentacleMetrics = emptyMetrics();
};
export const measureTentacle = <T,>(section: string, work: () => T): T => {
  if (!TENTACLE_PROFILE.enabled) return work();
  const start = Date.now();
  try {
    return work();
  } finally {
    tentacleMetrics.sections[section] = (tentacleMetrics.sections[section] ?? 0) + Date.now() - start;
  }
};
const fkKey = (
  position: Vector3,
  rotation: { x: number; y: number },
  pose: TentaclePose,
  scale: number,
  search: number,
) =>
  [
    position.x,
    position.y,
    position.z,
    rotation.x,
    rotation.y,
    pose.yaw,
    pose.pitch,
    pose.curl,
    pose.extension,
    pose.profile ?? 0,
    scale,
    search,
  ].join(",");
export const targetClass = (distance: number, scale = 1) =>
  distance < 5 * scale ? "near" : distance > 11 * scale ? "far" : "normal";
export const PROCEDURAL_TENTACLE_TEST = { enabled: true };
export const TENTACLE_REST: TentaclePose = { yaw: 0, pitch: 0, curl: 0, extension: 0.8 };
export const TENTACLE_PIVOTS: readonly (readonly number[])[] = [
  [2.1925, 1.40791, -0.905],
  [-22.9175, -1.02209, 2.335],
  [-44.7875, -5.88209, 3.145],
  [-51.2675, -8.31209, 2.335],
  [-57.7475, -7.50209, -0.095],
  [-60.9875, -7.50209, -0.905],
  [-67.4675, -8.31209, -1.715],
  [-70.7075, -5.88209, -1.715],
  [-80.4275, -4.26209, -1.715],
  [-83.6675, -5.07209, -0.095],
  [-86.9075, -5.07209, -0.905],
  [-90.1475, -7.50209, -0.905],
  [-93.3875, -5.88209, 1.525],
  [-96.6275, -5.07209, 1.525],
  [-99.8675, -4.26209, 1.525],
  [-103.1075, -3.45209, 1.525],
  [-106.3475, -4.26209, 1.525],
  [-109.5875, -4.26209, 1.525],
  [-112.8275, -3.45209, 0.715],
  [-116.00702, -4.16104, 0.71643],
  [-119.24702, -4.16104, -0.09357],
  [-122.48702, -4.16104, -0.09357],
  [-125.72702, -2.54104, -0.09357],
  [-128.96702, -3.35104, -0.09357],
  [-132.20702, -2.54104, -0.09357],
  [-135.44702, -1.73104, -0.09357],
  [-138.68702, -0.92104, -1.71357],
  [-141.92702, -1.73104, -1.71357],
  [-145.16702, -2.54104, -1.71357],
  [-148.40702, -2.54104, -1.71357],
  [-151.64702, -2.54104, 1.52643],
  [-154.88702, -0.92104, 1.52643],
  [-158.12702, -0.92104, 1.52643],
  [-161.36702, 0.69896, 1.52643],
  [-164.60702, -0.11104, 1.52643],
  [-166.22702, -0.11104, 1.52643],
  [-167.84702, -0.11104, 1.52643],
  [-169.46702, -0.11104, 1.52643],
  [-171.08702, -0.11104, 3.14643],
  [-172.70702, -0.11104, 3.14643],
  [-174.32702, -0.11104, 3.95643],
  [-175.94702, -0.11104, 3.95643],
  [-177.56702, -0.11104, 3.14643],
  [-179.18702, 0.69896, 3.14643],
  [-180.80702, 0.69896, 3.14643],
  [-182.42702, 0.69896, 2.33643],
  [-184.04702, 0.69896, 2.33643],
  [-185.66702, 0.69896, 1.52643],
  [-187.28702, 0.69896, 1.52643],
  [-188.90702, 0.69896, 1.52643],
  [-188.52702, 0.69896, 1.52643],
  [-190.14702, 0.69896, 1.52643],
  [-192.76702, 0.69896, 1.52643],
  [-194.38702, 0.07896, 1.52643],
  [-196.00702, -0.73104, 1.52643],
  [-196.62702, -1.73104, 1.33643],
  [-199.86702, -1.92104, 2.33643],
  [-203.48702, -0.11104, 2.33643],
];
export const TENTACLE_SCALES = { large: 1, medium: 0.7, small: 0.5 };
export const TENTACLE_COLLISION = { height: 12, width: 3 };
export const TENTACLE_IDLE = {
  SIDE: 0.12,
  FORWARD: 0.08,
  SIDE_RATE: 45,
  FORWARD_RATE: 30,
  PHASE: 17,
  PERIOD_TICKS: 480,
};
export const tentacleIdleWeight = (index: number) => (index === 0 ? 0 : Math.pow(index / 57, 1.6));
export const TENTACLE_SEARCH_WAVE = { SIDE: 20, FORWARD: 12 };
export const TENTACLE_LOCATOR = { x: -209, y: 0, z: 0 };
const segmentLengths = TENTACLE_PIVOTS.map((pivot, index) => {
  const next = TENTACLE_PIVOTS[index + 1] ?? Object.values(TENTACLE_LOCATOR);
  return Math.hypot(...pivot.map((value, axis) => next[axis] - value));
});
export const TENTACLE_LENGTH = segmentLengths.reduce((sum, length) => sum + length, 0);
const weights = TENTACLE_PIVOTS.map((_, index) =>
    index ? segmentLengths[index] * Math.min(1, index / 6) : 0,
  ),
  weightSum = weights.reduce((a, b) => a + b, 0);
export const tentacleSearchWeight = (index: number) => weights[index] / weightSum;
const proximalLength = segmentLengths.slice(1, 13).reduce((a, b) => a + b, 0),
  middleLength = segmentLengths.slice(13, 40).reduce((a, b) => a + b, 0),
  lateLength = segmentLengths.slice(40).reduce((a, b) => a + b, 0),
  distalLength = segmentLengths.slice(32).reduce((a, b) => a + b, 0);
export const TENTACLE_CHAIN = TENTACLE_PIVOTS.map((pivot, index) => ({
  bone: index ? `bone${index + 1}` : "bone",
  pivot: { x: pivot[0], y: pivot[1], z: pivot[2] },
  length: segmentLengths[index],
  bend:
    index === 0
      ? 0.3
      : index <= 12
        ? (0.25 * segmentLengths[index]) / proximalLength
        : index < 40
          ? (0.35 * segmentLengths[index]) / middleLength
          : (0.1 * segmentLengths[index]) / lateLength,
  curl: index >= 32 ? segmentLengths[index] / distalLength : 0,
  contract: index >= 1 && index <= 24 ? -240 / 24 : index >= 25 && index <= 48 ? 240 / 24 : 0,
  limit: index === 0 ? 45 : index < 13 ? 12 : index < 32 ? 14 : 18,
}));
export const TENTACLE_MODEL_SCALE = 1.7,
  CURL_DEGREES = 180,
  TENTACLE_SMOOTHING = 18,
  REACH_CURL_LIMIT = 0.55;
// Shared Script/Molang smoothing settles 99.8% in 10 ticks; attachment still requires FK arrival.
export const TENTACLE_TIMING = {
  CLOSE: 16,
  SETTLE: 10,
  REACH_TIMEOUT: 180,
  WINDUP: 12,
  STRIKE: 6,
  FOLLOW: 6,
  RECOVER: 12,
};
export const tentacleRotationExpressions = (index: number) => {
  const segment = TENTACLE_CHAIN[index],
    weight = tentacleIdleWeight(index),
    phase = index * TENTACLE_IDLE.PHASE;
  const slam = index === 0 ? 0.9 : index <= 12 ? 0.015 : 0;
  const bend = `((${segment.bend} * (1.0 - math.max(0.0, v.tentacle_profile)) + ${slam} * math.max(0.0, v.tentacle_profile)) * (1.0 - v.tentacle_idle) + ${tentacleSearchWeight(index)} * v.tentacle_idle)`;
  const wave = `${tentacleSearchWeight(index)} * v.tentacle_idle`;
  const idle = (rate: number, amplitude: number) =>
    weight
      ? ` + (math.sin(v.tentacle_idle_time * ${rate} + ${phase}) + 0.35 * math.sin(v.tentacle_idle_time * ${rate * 2} - ${phase})) * ${amplitude} * ${weight} * v.tentacle_idle`
      : "";
  const limit =
    index === 0 ? `(${segment.limit} + 45.0 * math.max(0.0, v.tentacle_profile))` : String(segment.limit);
  return [
    0,
    `math.clamp(-v.tentacle_pitch * ${bend} - (v.tentacle_curl * ${CURL_DEGREES} + math.max(0.0, v.tentacle_curl - 0.8) * 600.0) * ${segment.curl} + (1.0 - v.tentacle_extension) * (1.0 - math.max(0.0, v.tentacle_pitch - 40.0) / 75.0 * (1.0 - v.tentacle_idle)) * ${segment.contract} * (1.0 + math.max(0.0, -v.tentacle_profile) * 0.4) * (1.0 - math.max(0.0, v.tentacle_profile)) + ${wave} * math.sin(v.tentacle_yaw * 0.7 + v.tentacle_extension * 90.0 + ${index * 11}) * ${TENTACLE_SEARCH_WAVE.FORWARD}${idle(TENTACLE_IDLE.FORWARD_RATE, TENTACLE_IDLE.FORWARD)}, -${limit}, ${limit})`,
    `math.clamp(v.tentacle_yaw * ${bend} + ${wave} * math.sin(v.tentacle_pitch * 0.9 + v.tentacle_extension * 120.0 - ${index * 13}) * ${TENTACLE_SEARCH_WAVE.SIDE}${idle(TENTACLE_IDLE.SIDE_RATE, TENTACLE_IDLE.SIDE)}, -${limit}, ${limit})`,
  ];
};
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const clampTentaclePose = (pose: TentaclePose): TentaclePose => {
  if (!Object.values(pose).every(Number.isFinite)) throw new RangeError("Tentacle controls must be finite.");
  return {
    yaw: clamp(pose.yaw, -90, 90),
    pitch: clamp(pose.pitch, -90, 90),
    curl: clamp(pose.curl, 0, 1),
    extension: clamp(pose.extension, 0, 1),
    ...(pose.profile === undefined ? {} : { profile: clamp(pose.profile, -1, 1) }),
  };
};
const radians = Math.PI / 180;
export const rotateXYZ = (point: Vector3, angles: Vector3): Vector3 => {
  const x = angles.x * radians,
    y = angles.y * radians,
    z = angles.z * radians,
    cx = Math.cos(x),
    sx = Math.sin(x),
    cy = Math.cos(y),
    sy = Math.sin(y),
    cz = Math.cos(z),
    sz = Math.sin(z);
  const a = { x: point.x, y: point.y * cx - point.z * sx, z: point.y * sx + point.z * cx };
  const b = { x: a.x * cy + a.z * sy, y: a.y, z: -a.x * sy + a.z * cy };
  return { x: b.x * cz - b.y * sz, y: b.x * sz + b.y * cz, z: b.z };
};
export const tentacleBoneRotation = (
  pose: TentaclePose,
  index: number,
  idleTicks = 0,
  idleAmount = 0,
  searchAmount = idleAmount,
): Vector3 => {
  const segment = TENTACLE_CHAIN[index],
    weight = tentacleIdleWeight(index) * idleAmount,
    time = (idleTicks % TENTACLE_IDLE.PERIOD_TICKS) / 20,
    phase = index * TENTACLE_IDLE.PHASE,
    slam = Math.max(0, pose.profile ?? 0),
    near = Math.max(0, -(pose.profile ?? 0)),
    bend =
      (segment.bend * (1 - slam) + (index === 0 ? 0.9 : index <= 12 ? 0.015 : 0) * slam) *
        (1 - searchAmount) +
      tentacleSearchWeight(index) * searchAmount,
    wave = tentacleSearchWeight(index) * searchAmount,
    limit = segment.limit + (index === 0 ? 45 * slam : 0);
  const sway = (rate: number, amplitude: number) =>
    weight
      ? (Math.sin((time * rate + phase) * radians) + 0.35 * Math.sin((time * rate * 2 - phase) * radians)) *
        amplitude *
        weight
      : 0;
  return {
    x: 0,
    y: clamp(
      -pose.pitch * bend -
        (pose.curl * CURL_DEGREES + Math.max(0, pose.curl - 0.8) * 600) * segment.curl +
        (1 - pose.extension) *
          (1 - (Math.max(0, pose.pitch - 40) / 75) * (1 - searchAmount)) *
          segment.contract *
          (1 + near * 0.4) *
          (1 - slam) +
        (wave
          ? wave *
            Math.sin((pose.yaw * 0.7 + pose.extension * 90 + index * 11) * radians) *
            TENTACLE_SEARCH_WAVE.FORWARD
          : 0) +
        sway(TENTACLE_IDLE.FORWARD_RATE, TENTACLE_IDLE.FORWARD),
      -limit,
      limit,
    ),
    z: clamp(
      pose.yaw * bend +
        (wave
          ? wave *
            Math.sin((pose.pitch * 0.9 + pose.extension * 120 - index * 13) * radians) *
            TENTACLE_SEARCH_WAVE.SIDE
          : 0) +
        sway(TENTACLE_IDLE.SIDE_RATE, TENTACLE_IDLE.SIDE),
      -limit,
      limit,
    ),
  };
};
export const tentacleLocalToWorld = (point: Vector3, rotation: { x: number; y: number }): Vector3 => {
  const pitched = rotateXYZ(point, { x: rotation.x, y: 0, z: 0 }),
    yaw = rotation.y * radians;
  return {
    x: pitched.x * Math.cos(yaw) - pitched.z * Math.sin(yaw),
    y: pitched.y,
    z: pitched.x * Math.sin(yaw) + pitched.z * Math.cos(yaw),
  };
};
export const tentacleWorldToLocal = (point: Vector3, rotation: { x: number; y: number }): Vector3 => {
  const yaw = rotation.y * radians;
  return rotateXYZ(
    {
      x: point.x * Math.cos(yaw) + point.z * Math.sin(yaw),
      y: point.y,
      z: -point.x * Math.sin(yaw) + point.z * Math.cos(yaw),
    },
    { x: -rotation.x, y: 0, z: 0 },
  );
};
const tentaclePoint = (
  position: Vector3,
  rotation: { x: number; y: number },
  input: TentaclePose,
  entityScale: number,
  index: number,
  idleTicks: number,
  idleAmount: number,
  searchAmount: number,
): Vector3 => {
  tentacleMetrics.fkEvaluations++;
  const started = TENTACLE_PROFILE.enabled ? Date.now() : 0;
  const pose = clampTentaclePose(input);
  const source = index === TENTACLE_CHAIN.length ? TENTACLE_LOCATOR : TENTACLE_CHAIN[index].pivot;
  let point: Vector3 = { x: source.x, y: source.y, z: -source.z };
  // Geometry pivots reflect Z into entity-local world axes; Bedrock Euler Y/Z then change sign.
  for (let i = Math.min(index, TENTACLE_CHAIN.length - 1); i >= 0; i--) {
    const segment = TENTACLE_CHAIN[i],
      pivot = { x: segment.pivot.x, y: segment.pivot.y, z: -segment.pivot.z },
      bone = tentacleBoneRotation(pose, i, idleTicks, idleAmount, searchAmount);
    if (i !== 0 && bone.y === 0 && bone.z === 0) continue;
    const rotated = rotateXYZ(
      { x: point.x - pivot.x, y: point.y - pivot.y, z: point.z - pivot.z },
      { x: bone.x, y: -bone.y, z: -bone.z - (i === 0 ? 90 : 0) },
    );
    point = { x: pivot.x + rotated.x, y: pivot.y + rotated.y, z: pivot.z + rotated.z };
  }
  point = tentacleLocalToWorld(point, rotation);
  const scale = (TENTACLE_MODEL_SCALE * entityScale) / 16;
  if (TENTACLE_PROFILE.enabled)
    tentacleMetrics.sections.fullFK = (tentacleMetrics.sections.fullFK ?? 0) + Date.now() - started;
  return {
    x: position.x + point.x * scale,
    y: position.y + point.y * scale,
    z: position.z + point.z * scale,
  };
};
export const tentacleTip = (
  position: Vector3,
  rotation: { x: number; y: number },
  input: TentaclePose,
  entityScale = 1,
  idleTicks = 0,
  idleAmount = 0,
  searchAmount = idleAmount,
) => {
  if (idleAmount)
    return tentaclePoint(position, rotation, input, entityScale, 58, idleTicks, idleAmount, searchAmount);
  const key = fkKey(position, rotation, input, entityScale, searchAmount),
    cached = articulationCache.get(key)?.[58] ?? tipCache.get(key);
  if (cached) {
    tentacleMetrics.articulationCacheHits++;
    return cached;
  }
  const tip = tentaclePoint(position, rotation, input, entityScale, 58, 0, 0, searchAmount);
  if (tipCache.size >= 128) tipCache.clear();
  tipCache.set(key, tip);
  return tip;
};
export const tentacleArticulation = (
  position: Vector3,
  rotation: { x: number; y: number },
  input: TentaclePose,
  scale = 1,
  searchAmount = 0,
) => {
  const key = fkKey(position, rotation, input, scale, searchAmount),
    cached = articulationCache.get(key);
  if (cached) {
    tentacleMetrics.articulationCacheHits++;
    return cached;
  }
  tentacleMetrics.fkEvaluations++;
  const started = TENTACLE_PROFILE.enabled ? Date.now() : 0;
  const pose = clampTentaclePose(input),
    points: Vector3[] = [],
    factor = (TENTACLE_MODEL_SCALE * scale) / 16;
  let axes: Vector3[] = [
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 0, z: 1 },
    ],
    point = { ...TENTACLE_CHAIN[0].pivot, z: -TENTACLE_CHAIN[0].pivot.z };
  const apply = (v: Vector3): Vector3 => ({
    x: axes[0].x * v.x + axes[1].x * v.y + axes[2].x * v.z,
    y: axes[0].y * v.x + axes[1].y * v.y + axes[2].y * v.z,
    z: axes[0].z * v.x + axes[1].z * v.y + axes[2].z * v.z,
  });
  const basis = [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
  ].map((axis) => tentacleLocalToWorld(axis, rotation));
  const worldPoint = () => ({
    x: position.x + (basis[0].x * point.x + basis[1].x * point.y + basis[2].x * point.z) * factor,
    y: position.y + (basis[0].y * point.x + basis[1].y * point.y + basis[2].y * point.z) * factor,
    z: position.z + (basis[0].z * point.x + basis[1].z * point.y + basis[2].z * point.z) * factor,
  });
  for (let index = 0; index < TENTACLE_CHAIN.length; index++) {
    points.push(worldPoint());
    const bone = tentacleBoneRotation(pose, index, 0, 0, searchAmount),
      angles = { x: bone.x, y: -bone.y, z: -bone.z - (index === 0 ? 90 : 0) };
    if (index === 0 || bone.y !== 0 || bone.z !== 0) {
      const y = angles.y * radians,
        z = angles.z * radians,
        cy = Math.cos(y),
        sy = Math.sin(y),
        cz = Math.cos(z),
        sz = Math.sin(z);
      axes = [
        { x: cy * cz, y: cy * sz, z: -sy },
        { x: -sz, y: cz, z: 0 },
        { x: sy * cz, y: sy * sz, z: cy },
      ].map(apply);
    }
    const pivot = TENTACLE_CHAIN[index].pivot,
      next = TENTACLE_CHAIN[index + 1]?.pivot ?? TENTACLE_LOCATOR,
      delta = apply({ x: next.x - pivot.x, y: next.y - pivot.y, z: -(next.z - pivot.z) });
    point = { x: point.x + delta.x, y: point.y + delta.y, z: point.z + delta.z };
  }
  points.push(worldPoint());
  if (TENTACLE_PROFILE.enabled)
    tentacleMetrics.sections.fullFK = (tentacleMetrics.sections.fullFK ?? 0) + Date.now() - started;
  if (articulationCache.size >= 128) articulationCache.clear();
  articulationCache.set(key, points);
  tipCache.set(key, points[58]);
  return points;
};
export const tentacleGrip = (
  position: Vector3,
  rotation: { x: number; y: number },
  pose: TentaclePose,
  scale = 1,
) => {
  const points = tentacleArticulation(position, rotation, pose, scale),
    tip = points[58],
    weight = clamp((pose.curl - REACH_CURL_LIMIT) / (1 - REACH_CURL_LIMIT), 0, 1);
  const loop = points.slice(32),
    center = loop.reduce(
      (sum, point) => ({
        x: sum.x + point.x / loop.length,
        y: sum.y + point.y / loop.length,
        z: sum.z + point.z / loop.length,
      }),
      { x: 0, y: 0, z: 0 },
    );
  return {
    x: tip.x + (center.x - tip.x) * weight,
    y: tip.y + (center.y - tip.y) * weight,
    z: tip.z + (center.z - tip.z) * weight,
  };
};
export const TENTACLE_PROBE_JOINTS = [0, 12, 24, 36, 48, 58] as const;
export const tentacleJoints = (
  position: Vector3,
  rotation: { x: number; y: number },
  pose: TentaclePose,
  scale = 1,
  searchAmount = 0,
) => {
  const points = tentacleArticulation(position, rotation, pose, scale, searchAmount);
  return TENTACLE_PROBE_JOINTS.map((index) => points[index]);
};

export const punchTentaclePose = (
  pose: TentaclePose,
  position: Vector3,
  yaw: number,
  attacker: Vector3,
  viewY: number,
  yawImpulse = 15,
  pitchImpulse = 15,
): TentaclePose => {
  const dx = position.x - attacker.x,
    dz = position.z - attacker.z,
    length = Math.hypot(dx, dz),
    local = tentacleWorldToLocal({ x: dx, y: 0, z: dz }, { x: 0, y: yaw });
  const localX = length > 0.01 ? local.x / length : 0,
    localZ = length > 0.01 ? local.z / length : 0;
  return clampTentaclePose({
    ...pose,
    yaw: pose.yaw + localX * yawImpulse,
    pitch:
      pose.pitch +
      localZ * pitchImpulse +
      clamp(viewY, -1, 1) * pitchImpulse * 0.5 +
      clamp(attacker.y - position.y, -2, 2) * 2,
  });
};
export const smoothTentaclePose = (
  current: TentaclePose,
  target: TentaclePose,
  seconds: number,
): TentaclePose => {
  const alpha = 1 - Math.pow(0.5, Math.max(0, seconds) * TENTACLE_SMOOTHING),
    pose = { ...current };
  for (const key of ["yaw", "pitch", "curl", "extension"] as const) {
    let difference = target[key] - current[key];
    if (key === "yaw" || key === "pitch") {
      const shortest = ((((difference + 540) % 360) + 360) % 360) - 180;
      if (Math.abs(shortest) < 179.999) difference = shortest;
    }
    pose[key] += difference * alpha;
  }
  if (current.profile !== undefined || target.profile !== undefined)
    pose.profile = (current.profile ?? 0) + ((target.profile ?? 0) - (current.profile ?? 0)) * alpha;
  return clampTentaclePose(pose);
};
export const tentacleDistance = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const tentacleReachMetrics = (
  position: Vector3,
  rotation: { x: number; y: number },
  pose: TentaclePose,
  scale = 1,
) => {
  const tip = tentacleTip(position, rotation, pose, scale),
    root = tentacleArticulation(position, rotation, pose, scale)[0];
  let totalBend = 0,
    bendEnergy = 0;
  for (let index = 0; index < TENTACLE_CHAIN.length; index++) {
    const joint = tentacleBoneRotation(pose, index);
    totalBend += Math.hypot(joint.y, joint.z);
    bendEnergy += joint.y * joint.y + joint.z * joint.z;
  }
  return {
    estimatedMaxReach: (TENTACLE_LENGTH * TENTACLE_MODEL_SCALE * scale) / 16,
    effectiveReach: tentacleDistance(root, tip),
    totalBend,
    bendEnergy,
  };
};
export const closestTentacleDistalContact = (points: readonly Vector3[], target: Vector3, start = 38) => {
  let point = points[Math.min(start, points.length - 1)],
    distance = tentacleDistance(point, target),
    segment = Math.min(start, points.length - 1);
  for (let index = start; index < points.length - 1; index++) {
    const a = points[index],
      b = points[index + 1],
      dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      t = clamp(
        ((target.x - a.x) * dx + (target.y - a.y) * dy + (target.z - a.z) * dz) /
          Math.max(1e-12, dx * dx + dy * dy + dz * dz),
        0,
        1,
      ),
      candidate = { x: a.x + dx * t, y: a.y + dy * t, z: a.z + dz * t },
      error = tentacleDistance(candidate, target);
    if (error < distance) {
      point = candidate;
      distance = error;
      segment = index;
    }
  }
  return { point, distance, segment };
};
const solveTentaclePose = (
  position: Vector3,
  rotation: { x: number; y: number },
  target: Vector3,
  current: TentaclePose,
  entityScale = 1,
  lockedCurl?: number,
  searchAmount = 0,
  waypoints: readonly Vector3[] = [],
  closeQuarters = false,
): TentaclePose => {
  const local = tentacleWorldToLocal(
    { x: target.x - position.x, y: target.y - position.y, z: target.z - position.z },
    rotation,
  );
  const reachOnly = lockedCurl === undefined && searchAmount === 0,
    curlLimit = waypoints.length ? 0.15 : 0;
  const near =
    lockedCurl === undefined &&
    searchAmount === 0 &&
    (closeQuarters || targetClass(Math.hypot(local.x, local.y, local.z), entityScale) === "near");
  const score = (pose: TentaclePose) => {
    tentacleMetrics.solveCandidates++;
    const points = waypoints.length
        ? tentacleJoints(position, rotation, pose, entityScale, searchAmount)
        : [],
      tip =
        lockedCurl !== undefined && lockedCurl > REACH_CURL_LIMIT && searchAmount === 0
          ? tentacleGrip(position, rotation, pose, entityScale)
          : points.length
            ? points[5]
            : tentacleTip(position, rotation, pose, entityScale, 0, 0, searchAmount);
    const contact = closeQuarters
      ? closestTentacleDistalContact(tentacleArticulation(position, rotation, pose, entityScale), target)
          .point
      : near
        ? tentacleArticulation(position, rotation, pose, entityScale)
            .slice(32)
            .reduce(
              (best, point) =>
                tentacleDistance(point, target) < tentacleDistance(best, target) ? point : best,
              tip,
            )
        : tip;
    let cost =
      tentacleDistance(contact, target) +
      (!reachOnly || targetClass(Math.hypot(local.x, local.y, local.z), entityScale) !== "far"
        ? Math.max(0, target.y - contact.y) * (closeQuarters ? 1 : 4)
        : 0);
    if (reachOnly) {
      let energy = 0;
      for (let index = 0; index < TENTACLE_CHAIN.length; index += 4) {
        const joint = tentacleBoneRotation(pose, index);
        energy += 4 * (joint.y * joint.y + joint.z * joint.z);
      }
      cost +=
        pose.curl * 2 * entityScale +
        (closeQuarters ? pose.extension * 0.3 * entityScale : 0) +
        energy * 0.00002 * entityScale +
        (1 - pose.extension) * 0.02 * entityScale +
        Math.max(0, Math.hypot(local.x, local.y, local.z) - tentacleDistance(position, tip)) * 0.1;
    }
    return (
      cost +
      waypoints.reduce((sum, point, index) => sum + tentacleDistance(points[index ? 4 : 2], point) * 0.2, 0)
    );
  };
  let pose = clampTentaclePose({
      ...current,
      ...(near ? { profile: -1 } : lockedCurl === undefined && searchAmount === 0 ? { profile: 0 } : {}),
      curl:
        lockedCurl ??
        (reachOnly ? Math.min(curlLimit, current.curl) : Math.min(REACH_CURL_LIMIT, current.curl)),
    }),
    error = 0;
  if (closeQuarters) pose.extension = Math.min(0.35, pose.extension);
  error = score(pose);
  const acceptable = 0.65 * entityScale,
    closeEnough = () => !waypoints.length && !searchAmount && error < acceptable;
  if (closeEnough()) return pose;
  for (const extension of near ? [0, 0.1, 0.2] : [1, 0.5, 0]) {
    const seed = clampTentaclePose({
        yaw: 0,
        pitch: 0,
        curl: lockedCurl ?? 0,
        extension,
        ...(near ? { profile: -1 } : current.profile === undefined ? {} : { profile: current.profile }),
      }),
      tip = tentacleWorldToLocal(
        tentacleTip(position, rotation, seed, entityScale, 0, 0, searchAmount),
        rotation,
      ),
      origin = tentacleWorldToLocal(position, rotation);
    seed.yaw = clamp(Math.atan2(local.x, Math.max(0.001, local.y)) / radians, -90, 90);
    seed.pitch = clamp(
      (Math.atan2(local.z, Math.hypot(local.x, local.y)) - Math.atan2(tip.z - origin.z, tip.y - origin.y)) /
        radians,
      -90,
      90,
    );
    const seedError = score(seed);
    if (seedError < error) {
      pose = seed;
      error = seedError;
    }
    if (closeEnough()) return pose;
  }
  if (waypoints.length)
    for (const yaw of [-90, 90])
      for (const extension of [0, 0.2])
        for (const curl of [0.1, 0.3]) {
          const seed = clampTentaclePose({
              yaw,
              pitch: 45,
              curl: lockedCurl ?? Math.min(curlLimit, curl),
              extension,
            }),
            seedError = score(seed);
          if (seedError < error) {
            pose = seed;
            error = seedError;
          }
        }
  for (const step of [30, 15, 7.5])
    for (const key of ["yaw", "pitch", "extension", "curl"] as const) {
      if (key === "curl" && (lockedCurl !== undefined || (reachOnly && !waypoints.length))) continue;
      for (const sign of [-1, 1]) {
        const candidate = clampTentaclePose({
          ...pose,
          [key]: pose[key] + sign * (key === "yaw" || key === "pitch" ? step : step / 150),
        });
        if (lockedCurl === undefined)
          candidate.curl = Math.min(reachOnly ? curlLimit : REACH_CURL_LIMIT, candidate.curl);
        if (closeQuarters) candidate.extension = Math.min(0.35, candidate.extension);
        const candidateError = score(candidate);
        if (candidateError < error) {
          pose = candidate;
          error = candidateError;
        }
        if (closeEnough()) return pose;
      }
    }
  return pose;
};

export const reachTentaclePose = (
  position: Vector3,
  rotation: { x: number; y: number },
  target: Vector3,
  current: TentaclePose,
  entityScale = 1,
  lockedCurl?: number,
  searchAmount = 0,
  waypoints: readonly Vector3[] = [],
  closeQuarters = false,
): TentaclePose => {
  const start = TENTACLE_PROFILE.enabled ? Date.now() : 0;
  return measureTentacle("reachSolving", () => {
    try {
      return solveTentaclePose(
        position,
        rotation,
        target,
        current,
        entityScale,
        lockedCurl,
        searchAmount,
        waypoints,
        closeQuarters,
      );
    } finally {
      if (TENTACLE_PROFILE.enabled) tentacleMetrics.solveTimeMs += Date.now() - start;
    }
  });
};

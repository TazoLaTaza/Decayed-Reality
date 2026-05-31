const TAU = Math.PI * 2;
const AIR_OR_LIQUID = new Set([
  "minecraft:air",
  "minecraft:cave_air",
  "minecraft:void_air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
]);

const MAX_PATTERN_RADIUS = 18;
const COLUMN_CACHE_TICKS = 18;
const COLUMN_CACHE_MAX = 1800;
const columnCache = new Map();

const BASE_POINTS = [
  [0, 0, 2.6],
  [1, 0, 1.2], [-1, 0, 1.2], [0, 1, 1.2], [0, -1, 1.2],
  [0.72, 0.72, 0.9], [-0.72, 0.72, 0.9], [0.72, -0.72, 0.9], [-0.72, -0.72, 0.9],
  [1.45, 0, 0.65], [-1.45, 0, 0.65], [0, 1.45, 0.65], [0, -1.45, 0.65],
];
const LOOK_POINTS = [
  [0.85, 0, 1.35],
  [1.55, 0, 1.15],
  [2.35, 0, 0.95],
  [1.55, 0.75, 0.7],
  [1.55, -0.75, 0.7],
];

export const FLIGHT_STYLE_DEFAULTS = {
  motionStyleIntensity: 1,
  verticalBreathAmp: 1.1,
  horizontalSwayAmp: 0.42,
  wobbleSpeed: 0.018,
  randomOffsetStrength: 0.12,
  randomOffsetLerp: 0.045,
};

export const TERRAIN_FLIGHT_DEFAULTS = {
  minClearance: 8,
  closeDistance: 70,
  midDistance: 280,
  farDistance: 1200,
  closeClearance: 8,
  midClearance: 15,
  farClearance: 23,
  roamClearance: 23,
  siegeBonus: 5,
  defensiveBonus: 7,
  aggressiveBonus: -2,
  commandedBonus: 4,
  hugeBonus: 6,
  devourBonus: 12,
  scanRadius: 7,
  scanDepth: 176,
  scanUp: 96,
  scanInterval: 6,
  targetLerpRise: 0.18,
  targetLerpFall: 0.12,
  groundLerp: 0.28,
  hoverAmplitude: 0.85,
  hoverPeriod: 112,
  swayAmplitude: 0.32,
  climbSpeed: 0.34,
  fallSpeed: 0.24,
  emergencyClearance: 14,
  emergencyLiftSpeed: 0.86,
  emergencyTeleport: false,
  emergencyTeleportCooldown: 80,
};

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => Number.isFinite(Number(v));
const num = (v, d) => isFiniteNum(v) ? Number(v) : d;

function smoothstep(t) {
  const v = clamp(t, 0, 1);
  return v * v * (3 - 2 * v);
}

function norm2(x, z) {
  const m = Math.hypot(x, z);
  return m > 0.0001 ? { x: x / m, z: z / m } : { x: 0, z: 1 };
}

function sideOf(dir) {
  return { x: -dir.z, z: dir.x };
}

function valid(entity) {
  try {
    const v = entity?.isValid;
    return typeof v === "function" ? !!v.call(entity) : v !== false && !!entity;
  } catch {
    return false;
  }
}

function hasFamily(entity, family) {
  try { return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily?.(family); } catch { return false; }
}

function hasTag(entity, tag) {
  try { return !!entity.hasTag?.(tag) || (entity.getTags?.() ?? []).includes(tag); } catch { return false; }
}

function compValue(entity, id, fallback = 0) {
  try {
    const v = entity.getComponent(id)?.value;
    return Number.isFinite(Number(v)) ? Number(v) : fallback;
  } catch {
    return fallback;
  }
}

function phaseOf(entity) {
  const type = entity?.typeId ?? "";
  const skin = compValue(entity, "minecraft:skin_id", 0);
  const variant = compValue(entity, "minecraft:variant", 0);
  const mark = compValue(entity, "minecraft:mark_variant", 0);
  if (type === "decayed:commanded_wither" || mark >= 15 || hasTag(entity, "storm_commanded")) return "commanded";
  if (hasTag(entity, "devour") || hasTag(entity, "devour_storm") || skin >= 3 || variant >= 16) return "devour";
  if (hasTag(entity, "huge") || hasTag(entity, "huge_storm") || skin === 1 || hasFamily(entity, "main_wither_storm_huge")) return "huge";
  return "normal";
}

function aiProfile(entity, mode) {
  if (mode === "chase" || mode === "fixated" || mode === "aggressive") return "aggressive";
  if (mode === "distracted" || mode === "travel" || mode === "siege") return "siege";
  try {
    const a = Number(entity.getDynamicProperty("q_last_action") ?? -1);
    if (a === 0) return "aggressive";
    if (a === 1) return "defensive";
    if (a === 2) return "siege";
  } catch {}
  return "neutral";
}

function mergeConfig(cfg = {}) {
  const d = TERRAIN_FLIGHT_DEFAULTS;
  return {
    minClearance: Math.max(8, num(cfg.minClearance, d.minClearance)),
    closeDistance: Math.max(1, num(cfg.closeDistance, d.closeDistance)),
    midDistance: Math.max(2, num(cfg.midDistance, d.midDistance)),
    farDistance: Math.max(3, num(cfg.farDistance, d.farDistance)),
    closeClearance: Math.max(8, num(cfg.closeClearance, d.closeClearance)),
    midClearance: Math.max(8, num(cfg.midClearance, d.midClearance)),
    farClearance: Math.max(8, num(cfg.farClearance, d.farClearance)),
    roamClearance: Math.max(8, num(cfg.roamClearance, d.roamClearance)),
    siegeBonus: num(cfg.siegeBonus, d.siegeBonus),
    defensiveBonus: num(cfg.defensiveBonus, d.defensiveBonus),
    aggressiveBonus: num(cfg.aggressiveBonus, d.aggressiveBonus),
    commandedBonus: num(cfg.commandedBonus, d.commandedBonus),
    hugeBonus: num(cfg.hugeBonus, d.hugeBonus),
    devourBonus: num(cfg.devourBonus, d.devourBonus),
    scanRadius: clamp(num(cfg.scanRadius, d.scanRadius), 2, MAX_PATTERN_RADIUS),
    scanDepth: clamp(num(cfg.scanDepth, d.scanDepth), 48, 320),
    scanUp: clamp(num(cfg.scanUp, d.scanUp), 24, 220),
    scanInterval: clamp(Math.floor(num(cfg.scanInterval, d.scanInterval)), 1, 80),
    targetLerpRise: clamp(num(cfg.targetLerpRise, d.targetLerpRise), 0.02, 1),
    targetLerpFall: clamp(num(cfg.targetLerpFall, d.targetLerpFall), 0.02, 1),
    groundLerp: clamp(num(cfg.groundLerp, d.groundLerp), 0.03, 1),
    hoverAmplitude: clamp(num(cfg.hoverAmplitude, d.hoverAmplitude), 0, 8),
    hoverPeriod: clamp(num(cfg.hoverPeriod, d.hoverPeriod), 24, 500),
    swayAmplitude: clamp(num(cfg.swayAmplitude, d.swayAmplitude), 0, 4),
    climbSpeed: clamp(num(cfg.climbSpeed, d.climbSpeed), 0.04, 2),
    fallSpeed: clamp(num(cfg.fallSpeed, d.fallSpeed), 0.04, 2),
    emergencyClearance: Math.max(10, num(cfg.emergencyClearance, d.emergencyClearance)),
    emergencyLiftSpeed: clamp(num(cfg.emergencyLiftSpeed, d.emergencyLiftSpeed), 0.1, 3),
    emergencyTeleport: cfg.emergencyTeleport === true,
    emergencyTeleportCooldown: clamp(Math.floor(num(cfg.emergencyTeleportCooldown, d.emergencyTeleportCooldown)), 10, 600),
  };
}

function solid(block) {
  const id = block?.typeId;
  return !!id && !AIR_OR_LIQUID.has(id);
}

function cacheKey(dim, x, z, top, depth) {
  return `${dim?.id ?? "dim"}:${x}:${z}:${top >> 4}:${depth >> 4}`;
}

function pruneColumnCache(tick) {
  if (columnCache.size <= COLUMN_CACHE_MAX) return;
  for (const [key, v] of columnCache) {
    if (tick - v.tick > COLUMN_CACHE_TICKS) columnCache.delete(key);
    if (columnCache.size <= COLUMN_CACHE_MAX * 0.8) break;
  }
}

function scanColumn(dim, x, z, top, depth, tick) {
  const xx = Math.floor(x), zz = Math.floor(z);
  const yMax = Math.floor(top);
  const minRange = dim?.heightRange?.min ?? -64;
  const yMin = Math.max(minRange, yMax - Math.floor(depth));
  const key = cacheKey(dim, xx, zz, yMax, depth);
  const cached = columnCache.get(key);
  if (cached && tick - cached.tick <= COLUMN_CACHE_TICKS) return cached.y;
  let found = null;
  for (let y = yMax; y >= yMin; y--) {
    let block;
    try { block = dim.getBlock({ x: xx, y, z: zz }); } catch { continue; }
    if (!solid(block)) continue;
    found = y;
    break;
  }
  columnCache.set(key, { y: found, tick });
  pruneColumnCache(tick);
  return found;
}

function sampleTerrain(entity, fs, cfg, dir, tick) {
  const loc = entity.location;
  const dim = entity.dimension;
  const maxRange = dim?.heightRange?.max ?? 320;
  const top = Math.min(maxRange - 1, Math.floor(Math.max(loc.y + cfg.scanUp, (fs.groundY ?? loc.y - 18) + cfg.scanUp, 96)));
  const r = cfg.scanRadius;
  const side = sideOf(dir);
  let total = 0, weight = 0, highest = -Infinity, ahead = -Infinity, found = 0;
  for (let i = 0; i < BASE_POINTS.length; i++) {
    const p = BASE_POINTS[i], px = loc.x + (dir.x * p[0] + side.x * p[1]) * r, pz = loc.z + (dir.z * p[0] + side.z * p[1]) * r;
    const y = scanColumn(dim, px, pz, top, cfg.scanDepth, tick);
    if (y === null) continue;
    total += y * p[2]; weight += p[2]; highest = Math.max(highest, y); found++;
  }
  for (let i = 0; i < LOOK_POINTS.length; i++) {
    const p = LOOK_POINTS[i], px = loc.x + (dir.x * p[0] + side.x * p[1]) * r * 2.2, pz = loc.z + (dir.z * p[0] + side.z * p[1]) * r * 2.2;
    const y = scanColumn(dim, px, pz, top, cfg.scanDepth, tick);
    if (y === null) continue;
    total += y * p[2]; weight += p[2]; highest = Math.max(highest, y); ahead = Math.max(ahead, y); found++;
  }
  if (!found || !weight) return { found: false, y: fs.groundY ?? loc.y - 18, highest: fs.groundY ?? loc.y - 18, ahead: fs.groundY ?? loc.y - 18 };
  const avg = total / weight;
  const cliff = highest - avg;
  const surface = cliff > 10 ? lerp(avg, highest, 0.62) : lerp(avg, highest, 0.28);
  return { found: true, y: surface, highest, ahead: ahead === -Infinity ? surface : ahead };
}

function blockedAt(entity, yOffset = 0) {
  try {
    const loc = entity.location;
    return solid(entity.dimension.getBlock({ x: Math.floor(loc.x), y: Math.floor(loc.y + yOffset), z: Math.floor(loc.z) }));
  } catch {
    return false;
  }
}

function ensureFlightState(state, entity, tick) {
  const root = state ?? {};
  let fs = root.flight;
  if (fs) return fs;
  let hash = 0;
  const id = entity?.id ?? "";
  for (let i = 0; i < id.length; i++) hash = ((hash * 31) + id.charCodeAt(i)) | 0;
  fs = {
    seed: ((hash >>> 0) / 0xffffffff) || 0.5,
    nextScanTick: -999999,
    groundY: Math.floor(entity.location.y) - 18,
    highestY: Math.floor(entity.location.y) - 18,
    desiredY: entity.location.y,
    targetY: entity.location.y,
    clearance: 18,
    impulseY: 0,
    emergencyUntil: 0,
    lastTeleportTick: -999999,
    lastX: entity.location.x,
    lastY: entity.location.y,
    lastZ: entity.location.z,
    stuckTicks: 0,
    lastSeenTick: tick,
  };
  root.flight = fs;
  return fs;
}

function distanceClearance(mode, dist, cfg) {
  if (!Number.isFinite(dist)) return mode === "roam" ? cfg.roamClearance : cfg.farClearance;
  if (dist <= cfg.closeDistance) return cfg.closeClearance;
  if (dist <= cfg.midDistance) {
    const t = smoothstep((dist - cfg.closeDistance) / (cfg.midDistance - cfg.closeDistance));
    return lerp(cfg.closeClearance, cfg.midClearance, t);
  }
  const t = smoothstep(clamp((dist - cfg.midDistance) / (cfg.farDistance - cfg.midDistance), 0, 1));
  return lerp(cfg.midClearance, cfg.farClearance, t);
}

function solveClearance(entity, mode, dist, cfg) {
  const phase = phaseOf(entity);
  const profile = aiProfile(entity, mode);
  let clearance = distanceClearance(mode, dist, cfg);
  if (mode === "roam" || mode === "travel") clearance = Math.max(clearance, cfg.roamClearance);
  if (mode === "lost" || mode === "distracted" || mode === "siege") clearance += cfg.siegeBonus;
  if (mode === "sniff") clearance = Math.max(clearance, cfg.midClearance);
  if (profile === "aggressive") clearance += cfg.aggressiveBonus;
  else if (profile === "defensive") clearance += cfg.defensiveBonus;
  else if (profile === "siege") clearance += cfg.siegeBonus;
  if (phase === "commanded") clearance += cfg.commandedBonus;
  else if (phase === "huge") clearance += cfg.hugeBonus;
  else if (phase === "devour") clearance += cfg.devourBonus;
  return {
    phase,
    profile,
    clearance: Math.max(cfg.minClearance, clearance),
  };
}

function targetDistance(entity, opts) {
  if (Number.isFinite(opts.distance)) return Math.max(0, opts.distance);
  const loc = entity.location;
  const a = opts.anchor ?? opts.target?.anchor ?? opts.target?.entity?.location;
  if (!a) return Infinity;
  return Math.hypot(a.x - loc.x, a.z - loc.z);
}

export function sampleFlightOffsets(state, tick, style = FLIGHT_STYLE_DEFAULTS) {
  const s = {
    motionStyleIntensity: clamp(num(style.motionStyleIntensity, 1), 0.1, 4),
    verticalBreathAmp: clamp(num(style.verticalBreathAmp, 1.1), 0, 12),
    horizontalSwayAmp: clamp(num(style.horizontalSwayAmp, 0.42), 0, 4),
    wobbleSpeed: clamp(num(style.wobbleSpeed, 0.018), 0.001, 0.2),
    randomOffsetStrength: clamp(num(style.randomOffsetStrength, 0.12), 0, 3),
    randomOffsetLerp: clamp(num(style.randomOffsetLerp, 0.045), 0.002, 1),
  };
  const t = tick * s.wobbleSpeed;
  const phaseA = (state.seedA ?? state.flight?.seed ?? 0.37) * TAU;
  const phaseB = (state.seedB ?? state.flight?.seed ?? 0.71) * TAU;
  const intensity = s.motionStyleIntensity;
  const vertical = Math.sin(t + phaseA) * s.verticalBreathAmp * intensity;
  const swayX = Math.cos(t * 0.86 + phaseA * 0.7) * s.horizontalSwayAmp * intensity;
  const swayZ = Math.sin(t * 0.78 + phaseB * 0.8) * s.horizontalSwayAmp * intensity;
  const targetRX = Math.sin(t * 0.43 + phaseB * 0.5) * s.randomOffsetStrength * intensity;
  const targetRZ = Math.cos(t * 0.39 + phaseA * 0.5) * s.randomOffsetStrength * intensity;
  state.randOffsetX = (state.randOffsetX ?? 0) + (targetRX - (state.randOffsetX ?? 0)) * s.randomOffsetLerp;
  state.randOffsetZ = (state.randOffsetZ ?? 0) + (targetRZ - (state.randOffsetZ ?? 0)) * s.randomOffsetLerp;
  return { vertical, swayX, swayZ, randomX: state.randOffsetX ?? 0, randomZ: state.randOffsetZ ?? 0 };
}

export function resolveTerrainFlight(entity, state, opts = {}) {
  const tick = opts.tick ?? 0;
  const cfg = mergeConfig(opts.config);
  if (!valid(entity)) return null;
  const loc = entity.location;
  const dir = opts.dir ? norm2(opts.dir.x, opts.dir.z) : norm2((opts.anchor?.x ?? loc.x) - loc.x, (opts.anchor?.z ?? loc.z + 1) - loc.z);
  const fs = ensureFlightState(state, entity, tick);
  fs.lastSeenTick = tick;
  if (tick >= fs.nextScanTick) {
    const terrain = sampleTerrain(entity, fs, cfg, dir, tick);
    if (terrain.found) {
      fs.groundY = lerp(fs.groundY, terrain.y, fs.groundY === undefined ? 1 : cfg.groundLerp);
      fs.highestY = terrain.highest;
      fs.aheadY = terrain.ahead;
    }
    fs.nextScanTick = tick + cfg.scanInterval;
  }
  const dist = targetDistance(entity, opts);
  const solved = solveClearance(entity, opts.mode ?? "roam", dist, cfg);
  const phaseMul = solved.phase === "devour" ? 1.65 : solved.phase === "huge" ? 1.35 : solved.phase === "commanded" ? 0.8 : 1;
  const hover = Math.sin((tick + fs.seed * 997) * TAU / (cfg.hoverPeriod * phaseMul)) * cfg.hoverAmplitude * phaseMul;
  const rawY = fs.groundY + solved.clearance + hover;
  fs.targetY = rawY;
  fs.desiredY = fs.desiredY === undefined ? rawY : lerp(fs.desiredY, rawY, rawY > fs.desiredY ? cfg.targetLerpRise : cfg.targetLerpFall);
  fs.clearance = loc.y - fs.groundY;
  const blocked = blockedAt(entity, 0) || blockedAt(entity, 2);
  const intersecting = blocked || fs.clearance < Math.min(6, solved.clearance * 0.5);
  if (intersecting) fs.emergencyUntil = Math.max(fs.emergencyUntil, tick + 30);
  if (Math.abs(loc.x - fs.lastX) + Math.abs(loc.y - fs.lastY) + Math.abs(loc.z - fs.lastZ) < 0.08) fs.stuckTicks++;
  else fs.stuckTicks = 0;
  fs.lastX = loc.x; fs.lastY = loc.y; fs.lastZ = loc.z;
  const emergency = tick < fs.emergencyUntil || fs.stuckTicks > 80;
  let y = emergency ? Math.max(fs.desiredY, fs.groundY + solved.clearance + cfg.emergencyClearance) : fs.desiredY;
  let teleportY = null;
  if (emergency && cfg.emergencyTeleport && loc.y < fs.groundY + 3 && tick - fs.lastTeleportTick >= cfg.emergencyTeleportCooldown) {
    teleportY = fs.groundY + solved.clearance + cfg.emergencyClearance;
    fs.lastTeleportTick = tick;
  }
  const side = sideOf(dir);
  const sideWave = Math.sin((tick + fs.seed * 631) * TAU / (cfg.hoverPeriod * phaseMul * 1.7)) * cfg.swayAmplitude;
  fs.debug = { groundY: fs.groundY, targetY: y, clearance: solved.clearance, actualClearance: fs.clearance, phase: solved.phase, profile: solved.profile, emergency };
  return {
    y,
    groundY: fs.groundY,
    targetY: fs.targetY,
    clearance: solved.clearance,
    actualClearance: fs.clearance,
    phase: solved.phase,
    profile: solved.profile,
    emergency,
    teleportY,
    climbSpeed: emergency ? cfg.emergencyLiftSpeed : cfg.climbSpeed,
    fallSpeed: cfg.fallSpeed,
    swayX: side.x * sideWave,
    swayZ: side.z * sideWave,
  };
}

export function stepTerrainImpulse(entity, state, opts = {}) {
  const tick = opts.tick ?? 0;
  const flight = resolveTerrainFlight(entity, state, opts);
  if (!flight || !valid(entity)) return null;
  const loc = entity.location;
  if (flight.teleportY !== null) {
    try { entity.teleport({ x: loc.x, y: flight.teleportY, z: loc.z }, { keepVelocity: false }); } catch {}
    return flight;
  }
  const fs = ensureFlightState(state, entity, tick);
  const dy = flight.y - loc.y;
  const lift = dy >= 0 ? 0.055 : 0.036;
  const target = clamp(dy * lift, -flight.fallSpeed, flight.climbSpeed);
  fs.impulseY = clamp((fs.impulseY ?? 0) + (target - (fs.impulseY ?? 0)) * 0.38, -flight.fallSpeed, flight.climbSpeed);
  const ix = flight.swayX * 0.018;
  const iz = flight.swayZ * 0.018;
  if (Math.abs(fs.impulseY) > 0.001 || Math.abs(ix) + Math.abs(iz) > 0.001) {
    try { entity.applyImpulse({ x: ix, y: fs.impulseY, z: iz }); } catch {}
  }
  return flight;
}

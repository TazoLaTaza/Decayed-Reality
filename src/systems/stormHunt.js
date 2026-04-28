import { system, world } from "@minecraft/server";
import { cache } from "./cache.js";
import { StormAI } from "./stormAI.js";

const STORM_REGEN_TICKS = 180;
const STORM_REGEN_AMOUNT = 5;

const TICK_INTERVAL = 1;
const TARGET_REFRESH_TICKS = 12;
const PLAYER_SAMPLE_TICKS = 20;
const NODE_DECAY_TICKS = 20;
const DEBUG_TICKS = 10;
const SNIFF_RADIUS = 1600;
const NODE_MAX_TTL = 20 * 30;
const GROUP_CLUSTER_RADIUS = 32;
const GROUP_CACHE_TICKS = 20;
const MERGE_RADIUS = 18;
const MAX_NODES_PER_DIM = 15;
const AMBIENT_TTL = 20 * 120;
const SCENT_TTL = 20 * 160;
const LOST_TTL = 20 * 90;

const FIREWORK_TTL = 20 * 50;
const FIREWORK_DISTRACT_COOLDOWN_BASE = 20 * 8;
const FIREWORK_DISTRACT_COOLDOWN = FIREWORK_DISTRACT_COOLDOWN_BASE * 3;
const TRAVEL_DISTANCE = 2260;
const SNIFF_START_DISTANCE = 2000;
const TRAVEL_START_DISTANCE = 2200;
const CHASE_DISTANCE = 126;
const CHASE_FORCE_DISTANCE = 70;
const CHASE_MIN_HOLD_TICKS = 20 * 12;
const CHASE_RELEASE_SUSTAIN_TICKS = 20 * 6;
const CHASE_STOP_DISTANCE = 15;
const SNAP_DISTANCE = 36;
const DISENGAGE_DISTANCE = 12;
const LOST_RADIUS = 40;
const SNIFF_RADIUS_START = 400;
const SNIFF_RADIUS_MIN = 120;
const FIXATED_RADIUS = 32;
const SLOW_NEAR_DISTANCE = 180;
const MIN_NEAR_SCALE = 0.72;
const PASSIVE_NODE_MIN_TICKS = 20 * 5;
const CHASE_PASSIVE_NODE_MIN_TICKS = 20 * 2;
const AMULET_NODE_MIN_TICKS = 20;
const STRONG_NOISE_THRESHOLD = 200;
const STRONG_NODE_COOLDOWN_TICKS = 20 * 30;
const STRONG_NODE_TTL = 20 * 260;
const AMULET_SCAN_TICKS = 30;
const DISTRACTION_MIN_TICKS = 20 * 15;
const DISTRACTION_MAX_TICKS = 20 * 300;
const DISTRACTION_COOLDOWN_TICKS = 20 * 90;
const DISTRACTION_CHANCE_PER_TICK = 0.0022;
const OVERLAY_TAG = "storm_debug_overlay";
const AWARENESS_FOG_ID = "decayed:storm_awareness";
const AWARENESS_FOG_LAYER = "decayed_storm_awareness";
const AWARENESS_FOG_RADIUS = 180;
const AWARENESS_FOG_RADIUS_SQ = AWARENESS_FOG_RADIUS * AWARENESS_FOG_RADIUS;
const FIREWORK_ID = "minecraft:fireworks_rocket";
const AMULET_ID = "decayed:amulet";
const CREATIVE_NODE_TICKS = 20;
const SURVIVAL_NODE_MIN_TICKS = 20 * 15;
const SURVIVAL_NODE_MAX_TICKS = 20 * 30;

const MOTION_CFG = {
  motionStyleIntensity: 0.05,
  verticalBreathAmp: 0.04,
  horizontalSwayAmp: 0.05,
  wobbleSpeed: 0.05,
  randomOffsetStrength: 0.05,
  randomOffsetLerp: 0.02,
  directionSmoothing: 0.28,
  accelSmoothing: 0.82,
  decelSmoothing: 0.52,
};

const SPEED = {
  roam: 0.33,
  sniff: 0.40,
  chase: 0.35,
  travel: 0.38,
  fixated: 0.20,
  lost: 0.10,
  disengage: 0.14,
};

const TURN = {
  roam: 0.38,
  sniff: 0.32,
  chase: 0.38,
  travel: 0.35,
  fixated: 0.36,
  lost: 0.24,
  disengage: 0.56,
};

const ACCEL = {
  roam: 0.06,
  sniff: 0.05,
  chase: 0.15,
  travel: 0.08,
  fixated: 0.18,
  lost: 0.08,
  disengage: 0.14,
};

const NOISE_GAIN = {
  ambient: 1.5,
  break: 1,
  place: 1,
  hit: 65,
  explosion: 22,
  firework: 58,
  mobKill: 8,
  playerDeath: 26,
  manual: 10,
};

const stormStates = new Map();
const playerStates = new Map();
const scentPools = new Map();
const deathStamp = new Map();
const eventStamp = new Map();
const foggedPlayers = new Set();
const noiseDebug = { enabled: false };
const groupCache = new Map();
let nodeSeq = 0;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

function copyLoc(loc) {
  return { x: loc.x, y: loc.y, z: loc.z };
}

function distSqXZ(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

function distSq3(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function hash01(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return (h >>> 0) / 0xffffffff;
}

function smoothstep(t) {
  const v = clamp(t, 0, 1);
  return v * v * (3 - 2 * v);
}

function normalize2(x, z) {
  const len = Math.hypot(x, z) || 1;
  return { x: x / len, z: z / len };
}

function rotate2(x, z, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: x * c - z * s, z: x * s + z * c };
}

function yawToTarget(from, to) {
  return (Math.atan2(-(to.x - from.x), to.z - from.z) * 180) / Math.PI;
}

function wrapYawDiff(targetYaw, currentYaw) {
  return ((targetYaw - currentYaw + 540) % 360) - 180;
}

function stepYaw(currentYaw, targetYaw, stepDeg) {
  const diff = wrapYawDiff(targetYaw, currentYaw);
  return (currentYaw + (Math.abs(diff) < stepDeg ? diff : Math.sign(diff) * stepDeg) + 360) % 360;
}

function hash2(ix, iz, seed) {
  let h = ix * 374761393 + iz * 668265263 + (seed * 2147483647) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 0xffffffff;
}

function valueNoise2(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const x1 = x0 + 1;
  const z1 = z0 + 1;
  const tx = smoothstep(x - x0);
  const tz = smoothstep(z - z0);
  const n00 = hash2(x0, z0, seed);
  const n10 = hash2(x1, z0, seed);
  const n01 = hash2(x0, z1, seed);
  const n11 = hash2(x1, z1, seed);
  return lerp(lerp(n00, n10, tx), lerp(n01, n11, tx), tz) * 2 - 1;
}

function dimIdOf(dim) {
  return typeof dim === "string" ? dim : dim?.id ?? "";
}

function hasFamily(entity, family) {
  try {
    return !!entity?.getComponent("minecraft:type_family")?.hasTypeFamily?.(family);
  } catch {
    return false;
  }
}

function hasTag(entity, tag) {
  if (!entity?.isValid?.() || !tag) return false;
  try {
    const tags = entity.getTags?.() ?? [];
    for (let i = 0; i < tags.length; i++) if (tags[i] === tag) return true;
  } catch {}
  return false;
}

function getSkinId(entity) {
  try {
    return entity.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
}

function isSpectator(player) {
  try {
    return player.getGameMode?.() === "spectator";
  } catch {
    return false;
  }
}

function isCreative(player) {
  try {
    return player.getGameMode?.() === "creative";
  } catch {
    return false;
  }
}

const motionScale = (v) => v * MOTION_CFG.motionStyleIntensity;

function isManagedStormDragon(dragon) {
  if (!dragon?.isValid?.() || dragon.typeId !== "minecraft:ender_dragon") return false;
  if (getSkinId(dragon) === 10) return false;
  if (hasTag(dragon, "s_l") || hasTag(dragon, "s_r")) return false;
  if (hasFamily(dragon, "main_wither_storm")) return true;
  try {
    const variant = dragon.getComponent("minecraft:variant")?.value;
    return ![0, 13, 14, 15].includes(variant);
  } catch {
    return false;
  }
}

function poolFor(dim) {
  const dimId = dimIdOf(dim);
  if (!dimId) return null;
  let pool = scentPools.get(dimId);
  if (!pool) {
    pool = [];
    scentPools.set(dimId, pool);
  }
  return pool;
}

function nodeClass(kind) {
  return kind === "firework" || kind === "amulet" || kind === "lost" || kind === "strong" ? kind : "scent";
}

function nodeBaseScore(node, now) {
  const freshness = clamp(1 - (now - node.lastTick) / Math.max(1, node.ttl), 0, 1);
  return node.strength * freshness * node.priority * (1 + (node.count - 1) * 0.15);
}

function addNode(dim, loc, opts = {}) {
  const pool = poolFor(dim);
  if (!pool || !loc) return null;
  const now = system.currentTick;
  const kind = opts.kind ?? "scent";
  const cls = nodeClass(kind);
  const mergeR = opts.mergeRadius ?? MERGE_RADIUS;
  let best = null;
  let bestD2 = mergeR * mergeR;
  for (const node of pool) {
    if (node.cls !== cls) continue;
    if (cls !== "scent" && opts.entityId && node.entityId && node.entityId !== opts.entityId) continue;
    const d2 = distSqXZ(node, loc);
    if (d2 > bestD2) continue;
    bestD2 = d2;
    best = node;
  }
  const strength = Math.max(0.1, opts.strength ?? 1);
  const scent = Math.max(0, opts.scent ?? strength * 0.6);
  const noise = Math.max(0, opts.noise ?? strength * 0.5);
  if (best) {
    const blend = opts.blend ?? 0.35;
    best.x = lerp(best.x, loc.x, blend);
    best.y = lerp(best.y, loc.y, blend);
    best.z = lerp(best.z, loc.z, blend);
      best.strength = clamp(best.strength + strength * 0.85, 0, 400);
      best.scent = clamp(best.scent + scent * 0.75, 0, 400);
      best.noise = clamp(best.noise + noise * 0.75, 0, 400);
    best.priority = Math.max(best.priority, opts.priority ?? 1);
    best.reason = opts.reason ?? best.reason;
    best.ttl = clamp(Math.max(best.ttl, opts.ttl ?? best.ttl), 1, NODE_MAX_TTL);
    best.lastTick = now;
    best.count = Math.min(99, best.count + (opts.count ?? 1));
    if (best.ownerId && opts.ownerId && best.ownerId !== opts.ownerId) best.ownerId = "";
    else if (!best.ownerId) best.ownerId = opts.ownerId ?? "";
    if (best.entityId && opts.entityId && best.entityId !== opts.entityId) best.entityId = "";
    else if (!best.entityId) best.entityId = opts.entityId ?? "";
    if (opts.tier === "strong") best.tier = "strong";
    return best;
  }
  const node = {
    id: `storm_node_${++nodeSeq}`,
    dimId: dimIdOf(dim),
    x: loc.x,
    y: loc.y,
    z: loc.z,
    kind,
    cls,
    ownerId: opts.ownerId ?? "",
    entityId: opts.entityId ?? "",
    reason: opts.reason ?? kind,
    strength,
    scent,
    noise,
    priority: opts.priority ?? 1,
    count: opts.count ?? 1,
    bornTick: now,
    lastTick: now,
    ttl: clamp(opts.ttl ?? SCENT_TTL, 1, NODE_MAX_TTL),
    tier: opts.tier ?? (kind === "strong" ? "strong" : "passive"),
  };
  pool.push(node);
  return node;
}

function getPlayerState(player) {
  let st = playerStates.get(player.id);
  if (st) return st;
  st = {
    loc: copyLoc(player.location),
    dimId: player.dimension.id,
    noise: 0,
    scent: 0,
    heldAmulet: false,
    lastTick: system.currentTick,
    lastNoiseReason: "init",
    lastNoiseDelta: 0,
    lastNoiseTick: system.currentTick,
    lastDecayAmount: 0,
    lastDecayTick: 0,
    lastPassiveNodeTick: -99999,
    lastAmuletNodeTick: -99999,
    lastStrongNodeTick: -99999,
    lastNodeTick: -99999,
    lastNodeType: "none",
    amuletAny: false,
    amuletScanTick: -99999,
    creative: false,
    nextRoamNodeTick: 0,
  };
  playerStates.set(player.id, st);
  return st;
}

function playerHeldItem(player) {
  try {
    const inv = player.getComponent("inventory")?.container;
    if (!inv) return null;
    return inv.getItem(player.selectedSlotIndex ?? 0) ?? null;
  } catch {
    return null;
  }
}

function inventoryHasAmulet(player) {
  try {
    const inv = player.getComponent("inventory")?.container;
    if (!inv) return false;
    const size = Number(inv.size ?? 0);
    for (let i = 0; i < size; i++) if (inv.getItem(i)?.typeId === AMULET_ID) return true;
  } catch {}
  return false;
}

function playerHoldsAmulet(player) {
  return inventoryHasAmulet(player);
}

function isAmuletItemEntity(entity) {
  if (!entity?.isValid?.() || entity.typeId !== "minecraft:item") return false;
  try {
    return entity.getComponent("item")?.itemStack?.typeId === AMULET_ID;
  } catch {
    return false;
  }
}

function resolveOwner(entity) {
  if (!entity?.isValid?.()) return null;
  if (entity.typeId === "minecraft:player") return entity;
  try {
    const proj = entity.getComponent("minecraft:projectile") ?? entity.getComponent("projectile");
    const owner = proj?.owner;
    if (owner?.isValid?.() && owner.typeId === "minecraft:player") return owner;
  } catch {}
  return null;
}

function eventReady(key, gap) {
  const now = system.currentTick;
  const last = eventStamp.get(key) ?? -99999;
  if (now - last < gap) return false;
  eventStamp.set(key, now);
  return true;
}

function getManagedStorms() {
  const out = [];
  for (const dragon of cache.dragons || []) if (isManagedStormDragon(dragon)) out.push(dragon);
  return out;
}

function nearestStormInfo(dimension, location) {
  let best = null;
  let bestD2 = Infinity;
  for (const dragon of getManagedStorms()) {
    if (dragon.dimension.id !== dimension.id) continue;
    const d2 = distSqXZ(dragon.location, location);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = dragon;
    }
  }
  if (!best) return null;
  return { dragon: best, dist: Math.sqrt(bestD2), state: getStormState(best) };
}

function reportNoiseDebug(dimension, location, amount, reason, player = null) {
  if (!noiseDebug.enabled || !dimension || !location) return;
  const nearest = nearestStormInfo(dimension, location);
  const signed = amount >= 0 ? `+${amount.toFixed(1)}` : amount.toFixed(1);
  const msg = nearest
    ? `§7[StormNoise] ${signed} ${reason} -> ${nearest.state.alert.toFixed(2)} @ ${Math.floor(nearest.dist)}b`
    : `§7[StormNoise] ${signed} ${reason} -> no storm`;
  if (player?.isValid?.() && player.typeId === "minecraft:player") {
    try { player.sendMessage(msg); } catch {}
    return;
  }
  for (const p of cache.players || []) {
    if (!p?.isValid?.() || p.dimension.id !== dimension.id) continue;
    if (distSqXZ(p.location, location) > 120 * 120) continue;
    try { p.sendMessage(msg); } catch {}
  }
}

function pushPlayerNoise(player, loc, amount, reason, opts = {}) {
  if (!player?.isValid?.()) return;
  const st = getPlayerState(player);
  const prevNoise = st.noise;
  st.noise = clamp(st.noise + amount, 0, 400);
  st.scent = clamp(st.scent + amount * 0.2, 0, 400);
  const delta = st.noise - prevNoise;
  if (delta !== 0) {
    st.lastNoiseReason = reason;
    st.lastNoiseDelta = delta;
    st.lastNoiseTick = system.currentTick;
  }
  addNode(player.dimension, loc ?? player.location, {
    kind: opts.kind ?? "scent",
    reason,
    ownerId: player.id,
    entityId: player.id,
    strength: amount * 1.1 + st.noise * 0.45 + 2,
    scent: amount * 0.65 + st.scent * 0.2,
    noise: amount + st.noise * 0.25,
    priority: opts.priority ?? 1,
    ttl: opts.ttl ?? SCENT_TTL,
    mergeRadius: opts.mergeRadius,
    tier: opts.tier,
  });
  st.lastNodeTick = system.currentTick;
  st.lastNodeType = opts.kind === "strong" || opts.tier === "strong" ? "strong" : opts.kind ?? "scent";
  reportNoiseDebug(player.dimension, loc ?? player.location, amount, reason, player);
}

function pushGlobalNoise(dimension, loc, amount, reason, opts = {}) {
  if (!dimension || !loc) return;
  addNode(dimension, loc, {
    kind: opts.kind ?? "scent",
    reason,
    strength: amount * 1.15,
    scent: amount * 0.75,
    noise: amount,
    priority: opts.priority ?? 1,
    ttl: opts.ttl ?? SCENT_TTL,
    mergeRadius: opts.mergeRadius,
  });
  reportNoiseDebug(dimension, loc, amount, reason);
}

function addNoiseAtLocation(dimension, location, amount, radius = 140) {
  if (!dimension || !location) return;
  const pool = scentPools.get(dimension.id) ?? [];
  const r = clamp(radius, 20, SNIFF_RADIUS);
  const rr = r * r;
  for (const node of pool) {
    const d2 = distSqXZ(node, location);
    if (d2 > rr) continue;
    const falloff = clamp(1 - Math.sqrt(d2) / r, 0, 1);
      node.strength = clamp(node.strength + amount * 0.25 * falloff, 0, 400);
      node.noise = clamp(node.noise + amount * 0.35 * falloff, 0, 400);
    node.lastTick = system.currentTick;
  }
}

function parseNoiseMessage(message) {
  const raw = String(message ?? "").trim();
  if (!raw) return { amount: NOISE_GAIN.manual, radius: 140 };
  const parts = raw.split(/\s+/);
  const amount = Number(parts[0]);
  const radius = Number(parts[1]);
  return {
    amount: Number.isFinite(amount) ? amount : NOISE_GAIN.manual,
    radius: Number.isFinite(radius) ? clamp(radius, 20, SNIFF_RADIUS) : 140,
  };
}

function findPlayerById(id, dimId = "") {
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || player.id !== id) continue;
    if (dimId && player.dimension.id !== dimId) continue;
    return player;
  }
  return null;
}

function findEntityForNode(node, dimensionId, anchor) {
  if (!node) return null;
  if (node.ownerId) {
    const player = findPlayerById(node.ownerId, dimensionId);
    if (player?.isValid?.()) return player;
  }
  let best = null;
  let bestD2 = SNAP_DISTANCE * SNAP_DISTANCE;
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || isSpectator(player) || player.dimension.id !== dimensionId) continue;
    const d2 = distSqXZ(player.location, anchor);
    if (d2 > bestD2) continue;
    bestD2 = d2;
    best = player;
  }
  return best;
}

function getStormState(dragon) {
  let st = stormStates.get(dragon.id);
  if (st) return st;
  st = {
    seedA: hash01(`${dragon.id}_a`),
    seedB: hash01(`${dragon.id}_b`),
    motionX: 0,
    motionY: 0,
    motionZ: 0,
    mode: "roam",
    sniffRadius: SNIFF_RADIUS_START,
    orbitDir: hash01(`${dragon.id}_orbit`) > 0.5 ? 1 : -1,
    nextOrbitFlip: 0,
    pauseUntil: 0,
    nextPauseTick: 0,
    sniffPauseUntil: 0,
    nextSniffPauseTick: 0,
    sniffCutUntil: 0,
    nextSniffCutTick: 0,
    sniffStartTick: 0,
    nextTargetTick: 0,
    nextAmuletScan: 0,
    nextFireworkDistractTick: 0,
    distractionUntil: 0,
    nextDistractionTick: 0,
    distractionReason: "",
    target: null,
    targetNodeId: "",
    targetWhy: "",
    strongestNode: null,
    strongestNodeScore: 0,
    confidence: 0.2,
    alert: 0.15,
    frustration: 0,
    amuletActive: false,
    netherLost: false,
    lostUntil: 0,
    lostAnchor: null,
    lostOwnerId: "",
    lostReason: "",
    lastAnchor: copyLoc(dragon.location),
    debugMode: "",
    debugUntil: 0,
    modeSinceTick: system.currentTick,
    modeReason: "init",
    travelLatched: false,
    targetTier: "none",
    targetStrength: 0,
    targetNoise: 0,
    orbitAngle: hash01(`${dragon.id}_orbit_angle`) * Math.PI * 2,
    orbitAngularSpeed: 0,
    orbitTightenPerSec: 0,
    sniffBreathDir: -1,
    sniffBreathRatePerSec: 0,
    sniffMaxRadius: SNIFF_RADIUS_START,
    chaseHoldUntil: 0,
    chaseLowNoiseTicks: 0,
    chaseForcedByNoise: false,
    chaseForcedByDist: false,
    stuckTicks: 0,
    stuck: false,
    lastMoveLoc: copyLoc(dragon.location),
    lastFaceX: 0,
    lastFaceZ: 1,
    dirX: 0,
    dirZ: 1,
    moveYaw: 0,
    faceYaw: 0,
    yawDiff: 0,
  };
  stormStates.set(dragon.id, st);
  return st;
}

function passiveIntervalTicks(stormState, playerState, nearestDist = Infinity) {
  if (playerState?.heldAmulet) return AMULET_NODE_MIN_TICKS;
  let base = PASSIVE_NODE_MIN_TICKS;
  if (nearestDist < 150) base = 20;
  else if (nearestDist < 450) base = 50;
  if (stormState?.mode === "chase") base = Math.min(base, CHASE_PASSIVE_NODE_MIN_TICKS);
  return base;
}

function jitteredLoc(base, tick, seed, jitter) {
  if (jitter <= 0.01) return copyLoc(base);
  const a = tick * 0.042 + seed * 17.13;
  const b = tick * 0.031 + seed * 11.51;
  return {
    x: base.x + Math.sin(a) * jitter,
    y: base.y,
    z: base.z + Math.cos(b) * jitter,
  };
}

function computeOrganicVector(dragon, state, tick) {
  const p = dragon.location;
  const t = tick * 0.005 * MOTION_CFG.wobbleSpeed;
  const n1 = valueNoise2(p.x * 0.017 + t + state.seedA * 11, p.z * 0.017, state.seedA);
  const n2 = valueNoise2(p.x * 0.017, p.z * 0.017 + t + state.seedB * 13, state.seedB);
  const waveX = Math.sin(t * 3.7 + state.seedA * Math.PI * 2) * MOTION_CFG.horizontalSwayAmp;
  const waveZ = Math.cos(t * 3.1 + state.seedB * Math.PI * 2) * MOTION_CFG.horizontalSwayAmp;
  return normalize2(n1 + waveX, n2 + waveZ);
}

function nearestPlayerDistance(dragon) {
  let best = Infinity;
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || isSpectator(player) || player.dimension.id !== dragon.dimension.id) continue;
    const d2 = distSqXZ(dragon.location, player.location);
    if (d2 < best) best = d2;
  }
  return best === Infinity ? Infinity : Math.sqrt(best);
}

function applyStormAiBias(dir, mode) {
  const bias = clamp(Number(StormAI.currentRotationBias ?? 0), -35, 35);
  if (!bias) return dir;
  const scale = mode === "travel" ? 0.25 : mode === "chase" || mode === "fixated" ? 0.12 : 0.06;
  const r = rotate2(dir.x, dir.z, (bias * scale * Math.PI) / 180);
  return normalize2(r.x, r.z);
}

function weightedNodePick(dragon, state) {
  const now = system.currentTick;
  const pool = scentPools.get(dragon.dimension.id) ?? [];
  if (!pool.length) return null;
  const candidates = [];
  let strongest = null;
  for (const node of pool) {
    const age = now - node.lastTick;
    if (age > node.ttl) continue;
    const d2 = distSqXZ(dragon.location, node);
    if (d2 > SNIFF_RADIUS * SNIFF_RADIUS) continue;
    const dist = Math.sqrt(d2);
    const freshness = clamp(1 - age / Math.max(1, node.ttl), 0, 1);
    const continuity = state.targetNodeId && state.targetNodeId === node.id ? 1.4 : 1;
    const ownerBoost = node.ownerId && findPlayerById(node.ownerId, dragon.dimension.id) ? 1.12 : 1;
    const farBias = dist > TRAVEL_DISTANCE ? 1 + clamp((dist - TRAVEL_DISTANCE) / 600, 0, 0.45) : 1;
    const weight = nodeBaseScore(node, now) * continuity * ownerBoost * farBias / (0.7 + dist / 190);
    if (weight <= 0.1) continue;
    const cand = { node, weight, dist };
    candidates.push(cand);
    if (!strongest || weight > strongest.weight) strongest = cand;
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.weight - a.weight);
  const current = state.targetNodeId ? candidates.find((c) => c.node.id === state.targetNodeId) : null;
  if (current && current.weight >= candidates[0].weight * 0.72) {
    return { chosen: current, strongest: candidates[0] };
  }
  const top = candidates.slice(0, 6);
  let total = 0;
  for (const cand of top) total += cand.weight;
  let roll = Math.random() * total;
  for (const cand of top) {
    roll -= cand.weight;
    if (roll <= 0) return { chosen: cand, strongest: strongest ?? top[0] };
  }
  return { chosen: top[0], strongest: strongest ?? top[0] };
}

function getPlayerGroupsForDimension(dimId) {
  const now = system.currentTick;
  const cached = groupCache.get(dimId);
  if (cached && now - cached.tick < GROUP_CACHE_TICKS) return cached.groups;
  const players = [];
  for (const p of cache.players || []) {
    if (!p?.isValid?.() || isSpectator(p) || p.dimension.id !== dimId) continue;
    players.push(p);
  }
  const groups = [];
  const visited = new Set();
  const rr = GROUP_CLUSTER_RADIUS * GROUP_CLUSTER_RADIUS;
  for (let i = 0; i < players.length; i++) {
    const root = players[i];
    if (visited.has(root.id)) continue;
    const q = [root];
    visited.add(root.id);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let sn = 0;
    const members = [];
    while (q.length) {
      const cur = q.pop();
      members.push(cur);
      const pst = playerStates.get(cur.id);
      sx += cur.location.x;
      sy += cur.location.y;
      sz += cur.location.z;
      sn += pst?.noise ?? 0;
      for (let j = 0; j < players.length; j++) {
        const other = players[j];
        if (visited.has(other.id)) continue;
        if (distSqXZ(cur.location, other.location) > rr) continue;
        visited.add(other.id);
        q.push(other);
      }
    }
    const size = members.length;
    groups.push({
      members,
      size,
      centroid: { x: sx / size, y: sy / size, z: sz / size },
      noise: sn,
    });
  }
  groupCache.set(dimId, { tick: now, groups });
  return groups;
}

function resolveGroupTarget(dragon, state) {
  const groups = getPlayerGroupsForDimension(dragon.dimension.id);
  if (!groups.length) return null;
  let best = null;
  let bestScore = 0;
  for (const g of groups) {
    const d = Math.sqrt(distSqXZ(dragon.location, g.centroid));
    const score = (g.size * g.size) / (d + 1);
    if (score > bestScore) {
      bestScore = score;
      best = { group: g, dist: d, score };
    }
  }
  if (!best) return null;
  const node = addNode(dragon.dimension, best.group.centroid, {
    kind: "scent",
    reason: "group_centroid",
    strength: 8 + best.group.size * 6 + Math.min(best.group.noise * 0.25, 24),
    scent: 6 + best.group.size * 4 + Math.min(best.group.noise * 0.2, 20),
    noise: Math.min(best.group.noise * 0.28, 40),
    priority: 1 + Math.min(best.group.size * 0.18, 1.2),
    ttl: NODE_MAX_TTL,
    mergeRadius: 28,
    tier: "passive",
  });
  return {
    kind: "group",
    reason: "group_centroid",
    why: `group size=${best.group.size} score=${best.score.toFixed(2)}`,
    anchor: copyLoc(best.group.centroid),
    node,
    aggressive: false,
    groupSize: best.group.size,
    groupNoise: best.group.noise,
    groupScore: best.score,
  };
}

function markLost(dragon, state, anchor, ownerId, reason) {
  if (!anchor) return;
  state.netherLost = true;
  state.lostUntil = system.currentTick + LOST_TTL;
  state.lostAnchor = copyLoc(anchor);
  state.lostOwnerId = ownerId ?? "";
  state.lostReason = reason;
  addNode(dragon.dimension, anchor, {
    kind: "lost",
    reason,
    ownerId,
    entityId: ownerId,
    strength: 18 + state.alert * 20 + state.confidence * 10,
    scent: 10,
    noise: 8,
    priority: 1.15,
    ttl: LOST_TTL,
    mergeRadius: 26,
  });
}

function resolveAmuletTarget(dragon, state, now) {
  if (now < state.nextAmuletScan && state.target?.kind === "amulet_drop" && state.target.entity?.isValid?.()) return state.target;
  state.nextAmuletScan = now + AMULET_SCAN_TICKS;
  let bestItem = null;
  let bestItemD2 = Infinity;
  try {
    for (const item of dragon.dimension.getEntities({ type: "minecraft:item", location: dragon.location, maxDistance: 640 })) {
      if (!isAmuletItemEntity(item)) continue;
      const d2 = distSqXZ(dragon.location, item.location);
      if (d2 < bestItemD2) {
        bestItemD2 = d2;
        bestItem = item;
      }
    }
  } catch {}
  if (bestItem) {
    addNode(dragon.dimension, bestItem.location, {
      kind: "amulet",
      reason: "amulet_drop",
      entityId: bestItem.id,
      strength: 38,
      scent: 20,
      noise: 12,
      priority: 1.9,
      ttl: SCENT_TTL,
      mergeRadius: 24,
    });
    return {
      kind: "amulet_drop",
      reason: "amulet_override_drop",
      why: "nearest dropped amulet",
      anchor: copyLoc(bestItem.location),
      entity: bestItem,
      entityId: bestItem.id,
      aggressive: true,
    };
  }
  let bestHolder = null;
  let bestHolderD2 = Infinity;
  let bestHolderNoise = -1;
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || isSpectator(player) || player.dimension.id !== dragon.dimension.id) continue;
    const pst = playerStates.get(player.id);
    if (!pst?.amuletAny) continue;
    const d2 = distSqXZ(dragon.location, player.location);
    const noise = pst.noise ?? 0;
    if (d2 < bestHolderD2 - 0.01 || (Math.abs(d2 - bestHolderD2) < 64 && noise > bestHolderNoise)) {
      bestHolderD2 = d2;
      bestHolderNoise = noise;
      bestHolder = player;
    }
  }
  if (!bestHolder) return null;
  return {
    kind: "amulet_holder",
    reason: "amulet_override_holder",
    why: "inventory amulet override",
    anchor: copyLoc(bestHolder.location),
    entity: bestHolder,
    ownerId: bestHolder.id,
    entityId: bestHolder.id,
    aggressive: true,
  };
}

function resolveFireworkTarget(dragon) {
  const pool = scentPools.get(dragon.dimension.id) ?? [];
  let best = null;
  let bestScore = 0;
  const now = system.currentTick;
  for (const node of pool) {
    if (node.kind !== "firework") continue;
    const freshness = clamp(1 - (now - node.lastTick) / Math.max(1, node.ttl), 0, 1);
    if (freshness <= 0) continue;
    const dist = Math.sqrt(distSqXZ(dragon.location, node));
    const score = nodeBaseScore(node, now) * freshness / (0.9 + dist / 170);
    if (score <= bestScore) continue;
    bestScore = score;
    best = node;
  }
  if (!best) return null;
  return {
    kind: "firework",
    reason: "firework_fixation",
    why: "fresh firework lure",
    anchor: { x: best.x, y: best.y, z: best.z },
    node: best,
    aggressive: true,
  };
}

function resolveLostTarget(state) {
  if (!state.netherLost || !state.lostAnchor || system.currentTick > state.lostUntil) return null;
  return {
    kind: "lost",
    reason: state.lostReason || "lost_target",
    why: "target changed dimension",
    anchor: copyLoc(state.lostAnchor),
    aggressive: false,
  };
}

function resolveStormTarget(dragon, state) {
  const now = system.currentTick;
  if (state.target?.entity?.isValid?.() && state.target.entity.typeId === "minecraft:player" && state.target.entity.dimension.id !== dragon.dimension.id) {
    markLost(dragon, state, state.lastAnchor ?? state.target.anchor, state.target.entity.id, "nether_lost");
    state.target = null;
    state.nextTargetTick = 0;
  }
  if (now < state.nextTargetTick && state.target) return state.target;
  const strongest = weightedNodePick(dragon, state);
  let target = resolveAmuletTarget(dragon, state, now);
  state.amuletActive = !!target;
  if (!target) {
    const canTakeFirework = now >= state.nextFireworkDistractTick || state.target?.kind === "firework";
    if (canTakeFirework) {
      const firework = resolveFireworkTarget(dragon);
      if (firework) {
        target = firework;
        if (state.target?.kind !== "firework") state.nextFireworkDistractTick = now + FIREWORK_DISTRACT_COOLDOWN;
      }
    }
  }
  if (!target) target = resolveLostTarget(state);
  if (!target) target = resolveGroupTarget(dragon, state);
  if (!target) {
    state.strongestNode = strongest?.strongest?.node ?? null;
    state.strongestNodeScore = strongest?.strongest?.weight ?? 0;
    const picked = strongest;
    if (picked?.chosen) {
      const node = picked.chosen.node;
      const anchor = { x: node.x, y: node.y, z: node.z };
      const entity = findEntityForNode(node, dragon.dimension.id, anchor);
      target = {
        kind: entity ? "player" : "node",
        reason: node.reason,
        why: `weighted ${node.reason}`,
        anchor: entity && picked.chosen.dist < CHASE_DISTANCE ? copyLoc(entity.location) : anchor,
        entity,
        ownerId: node.ownerId,
        entityId: entity?.id ?? node.entityId,
        node,
        aggressive: false,
        weight: picked.chosen.weight,
      };
    }
  } else {
    state.strongestNode = strongest?.strongest?.node ?? null;
    state.strongestNodeScore = strongest?.strongest?.weight ?? 0;
  }
  if (!target) {
    state.target = null;
    state.targetNodeId = "";
    state.targetWhy = "none";
    state.targetTier = "none";
    state.targetStrength = 0;
    state.nextTargetTick = now + TARGET_REFRESH_TICKS;
    return null;
  }
  if (target.entity?.isValid?.() && target.entity.dimension.id !== dragon.dimension.id) {
    markLost(dragon, state, state.lastAnchor ?? target.anchor, target.entity.id, "nether_lost");
    target = resolveLostTarget(state);
  }
  state.netherLost = target.kind === "lost";
  const prevNodeId = state.targetNodeId;
  state.target = target;
  state.targetNodeId = target.node?.id ?? "";
  state.targetWhy = target.why ?? target.reason;
  state.targetTier =
    target.node?.tier ??
    (target.node?.kind === "strong" || target.kind === "amulet_holder" || target.kind === "amulet_drop" || target.kind === "firework" ? "strong" : "passive");
  state.targetStrength = target.node?.strength ?? (target.kind === "amulet_holder" || target.kind === "amulet_drop" ? 34 : target.kind === "firework" ? 28 : 0);
  state.targetNoise = targetNoiseValue(target);
  if (target.node?.id && target.node.id !== prevNodeId) {
    const targetDist = Math.sqrt(distSqXZ(dragon.location, target.anchor));
    state.sniffRadius = sniffStartRadiusFromDistance(targetDist);
    state.sniffMaxRadius = state.sniffRadius;
    state.sniffBreathDir = -1;
    state.sniffStartTick = now;
    state.nextSniffPauseTick = now + 70 + Math.floor(Math.random() * 90);
    state.nextSniffCutTick = now + 55 + Math.floor(Math.random() * 70);
    state.orbitAngle = Math.atan2(dragon.location.z - target.anchor.z, dragon.location.x - target.anchor.x);
  }
  state.lastAnchor = copyLoc(target.anchor);
  state.nextTargetTick = now + TARGET_REFRESH_TICKS;
  return target;
}

function nearestTrackedNodeCount(dimId) {
  return (scentPools.get(dimId) ?? []).length;
}

function describeNode(node) {
  if (!node) return "none";
  return `${node.reason}@${Math.floor(node.strength)} age=${Math.floor((system.currentTick - node.lastTick) / 20)}s`;
}

function readStormDebug(player, dump = false) {
  if (!player?.isValid?.() || player.typeId !== "minecraft:player") return;
  const storms = getManagedStorms().filter((s) => s.dimension.id === player.dimension.id);
  if (!storms.length) {
    try { player.sendMessage("[StormDebug] no storms in this dimension"); } catch {}
    return;
  }
  storms.sort((a, b) => distSqXZ(a.location, player.location) - distSqXZ(b.location, player.location));
  const storm = storms[0];
  const st = getStormState(storm);
  const pst = getPlayerState(player);
  const interval = passiveIntervalTicks(st, pst, Math.sqrt(distSqXZ(storm.location, player.location)));
  const ticksSincePassive = system.currentTick - pst.lastPassiveNodeTick;
  const ticksToPassive = Math.max(0, interval - ticksSincePassive);
  const target = st.target;
  const pos = target?.anchor ? `${Math.floor(target.anchor.x)} ${Math.floor(target.anchor.y)} ${Math.floor(target.anchor.z)}` : "none";
  const dist = target?.anchor ? Math.floor(Math.sqrt(distSq3(storm.location, target.anchor))) : -1;
  const distractionRemain = Math.max(0, Math.ceil((st.distractionUntil - system.currentTick) / 20));
  if (!dump) {
    try {
      player.sendMessage(
        `[StormDebug] ${storm.id.slice(0, 8)} mode=${st.mode} target=${target?.kind ?? "none"} dist=${dist} conf=${st.confidence.toFixed(2)} alert=${st.alert.toFixed(2)} nodes=${nearestTrackedNodeCount(storm.dimension.id)}`
      );
    } catch {}
    return;
  }
  const lines = [
    `[StormDebug] ${storm.id.slice(0, 8)}`,
    `mode=${st.mode} target=${target?.kind ?? "none"} why=${st.targetWhy || "none"}`,
    `target_pos=${pos} dist=${dist}`,
    `mode_reason=${st.modeReason || "none"} thresholds sniff<=${SNIFF_START_DISTANCE} travel>${TRAVEL_START_DISTANCE}`,
    `target_tier=${st.targetTier} target_noise=${Math.floor(st.targetNoise || 0)} orbit_r=${st.sniffRadius.toFixed(1)} min_r=${SNIFF_RADIUS_MIN} orbit_ang=${st.orbitAngle.toFixed(2)} ang_speed=${st.orbitAngularSpeed.toFixed(3)}`,
    `tighten=${((1 - clamp((st.sniffRadius - SNIFF_RADIUS_MIN) / Math.max(1, SNIFF_RADIUS_START * 4 - SNIFF_RADIUS_MIN), 0, 1)) * 100).toFixed(0)}% tighten_rate=${st.orbitTightenPerSec.toFixed(2)}/s loop=${st.sniffBreathDir < 0 ? "in" : "out"} stuck=${st.stuck ? "yes" : "no"}`,
    `move_yaw=${st.moveYaw.toFixed(1)} face_yaw=${st.faceYaw.toFixed(1)} yaw_diff=${st.yawDiff.toFixed(1)}`,
    `conf=${st.confidence.toFixed(2)} alert=${st.alert.toFixed(2)} frustration=${st.frustration.toFixed(2)}`,
    `nodes=${nearestTrackedNodeCount(storm.dimension.id)} strongest=${describeNode(st.strongestNode)}`,
    `amulet=${st.amuletActive ? "on" : "off"} distracted=${distractionRemain > 0 ? `yes:${distractionRemain}s` : "no"} nether_lost=${st.netherLost ? "yes" : "no"} firework_cd=${Math.max(0, Math.ceil((st.nextFireworkDistractTick - system.currentTick) / 20))}s`,
    `noise=${pst.noise.toFixed(1)} last_noise=${pst.lastNoiseReason}(${pst.lastNoiseDelta >= 0 ? "+" : ""}${pst.lastNoiseDelta.toFixed(1)}) ${Math.floor((system.currentTick - pst.lastNoiseTick) / 20)}s ago`,
    `passive_int=${(interval / 20).toFixed(1)}s next_passive=${(ticksToPassive / 20).toFixed(1)}s last_node=${pst.lastNodeType}@${Math.floor((system.currentTick - pst.lastNodeTick) / 20)}s`,
    `strong_cd=${Math.max(0, Math.ceil((pst.lastStrongNodeTick + STRONG_NODE_COOLDOWN_TICKS - system.currentTick) / 20))}s chase_forced=${st.chaseForcedByNoise ? "noise" : st.chaseForcedByDist ? "dist" : "no"} chase_hold=${Math.max(0, Math.ceil((st.chaseHoldUntil - system.currentTick) / 20))}s`,
  ];
  for (const line of lines) {
    try { player.sendMessage(line); } catch {}
  }
}

function parseDebugDurationTicks(message, fallback = 20 * 20) {
  const raw = String(message ?? "").trim();
  if (!raw) return fallback;
  const sec = Number(raw.split(/\s+/)[0]);
  return Number.isFinite(sec) ? clamp(Math.floor(sec * 20), 20, 20 * 300) : fallback;
}

function getDebugStormCandidates(sourceEntity) {
  const storms = getManagedStorms();
  if (!sourceEntity?.isValid?.()) return storms;
  const sameDim = storms.filter((s) => s.dimension.id === sourceEntity.dimension.id);
  if (sourceEntity.typeId !== "minecraft:player") return sameDim;
  let best = null;
  let bestD2 = Infinity;
  for (const storm of sameDim) {
    const d2 = distSqXZ(storm.location, sourceEntity.location);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = storm;
    }
  }
  return best ? [best] : [];
}

function forceStormDebugMode(mode, ticks, sourceEntity = null) {
  const storms = getDebugStormCandidates(sourceEntity);
  const until = system.currentTick + ticks;
  for (const storm of storms) {
    const st = getStormState(storm);
    st.debugMode = mode;
    st.debugUntil = until;
  }
  return storms.length;
}

function clearStormDebugMode(sourceEntity = null) {
  const storms = getDebugStormCandidates(sourceEntity);
  for (const storm of storms) {
    const st = getStormState(storm);
    st.debugMode = "";
    st.debugUntil = 0;
  }
  return storms.length;
}

function sniffStartRadiusFromDistance(dist) {
  const base = Math.max(250, dist * 0.92);
  return clamp(base * 4, 1000, SNIFF_RADIUS_START * 4);
}

function noiseSummaryLine(storm, limit = 3) {
  const rows = [];
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || isSpectator(player) || player.dimension.id !== storm.dimension.id) continue;
    const pst = playerStates.get(player.id);
    if (!pst) continue;
    const label = String(player.nameTag ?? player.name ?? player.id).trim().slice(0, 6);
    rows.push({ label, noise: pst.noise });
  }
  if (!rows.length) return "noise:-";
  rows.sort((a, b) => b.noise - a.noise);
  return `noise:${rows.slice(0, limit).map((r) => `${r.label}${r.noise.toFixed(0)}`).join("|")}`;
}

function targetTypeLabel(target) {
  if (!target) return "NONE";
  if (target.kind === "group") return "GROUP";
  if (target.kind === "amulet_holder") return "AMULET_PLAYER";
  if (target.kind === "amulet_drop") return "AMULET_ITEM";
  if (target.kind === "player") return "PLAYER";
  if (target.kind === "node") return "NODE";
  if (target.kind === "firework") return "NODE";
  if (target.kind === "lost") return "NODE";
  return String(target.kind).toUpperCase();
}

function targetNoiseValue(target) {
  if (!target) return 0;
  if (typeof target.groupNoise === "number") return target.groupNoise;
  if (typeof target.node?.noise === "number") return target.node.noise;
  if (target.entity?.isValid?.() && target.entity.typeId === "minecraft:player") return getPlayerState(target.entity).noise;
  if (target.ownerId) {
    const owner = findPlayerById(target.ownerId);
    if (owner?.isValid?.()) return getPlayerState(owner).noise;
  }
  return 0;
}

function overlayLine(storm, st) {
  const target = st.target;
  const dist = target?.anchor ? Math.floor(Math.sqrt(distSq3(storm.location, target.anchor))) : -1;
  const tighteningState = st.mode !== "sniff" ? "HOLD" : st.sniffBreathDir < 0 ? "TIGHTENING" : st.sniffBreathDir > 0 ? "EXPANDING" : "HOLD";
  const tightenSpeed = Math.abs(st.orbitTightenPerSec);
  return `WS ${st.mode.toUpperCase()} ${targetTypeLabel(target)} d:${dist >= 0 ? dist : "--"} n:${Math.floor(st.targetNoise || 0)} amu:${st.amuletActive ? "true" : "false"} nodes:${nearestTrackedNodeCount(storm.dimension.id)}`
    + (st.mode === "sniff" ? ` r:${st.sniffRadius.toFixed(0)} min:${SNIFF_RADIUS_MIN} ${tighteningState} v:${tightenSpeed.toFixed(1)}/s` : "");
}

function showActionbar(player, text) {
  try {
    player.onScreenDisplay?.setActionBar?.(text);
  } catch {}
}

function activeNodeIntervalTicksForStorm(storm, st) {
  let ref = null;
  if (st?.target?.entity?.isValid?.() && st.target.entity.typeId === "minecraft:player" && st.target.entity.dimension.id === storm.dimension.id) ref = st.target.entity;
  else if (st?.target?.ownerId) ref = findPlayerById(st.target.ownerId, storm.dimension.id);
  if (!ref) {
    let best = null;
    let bestD2 = Infinity;
    for (const p of cache.players || []) {
      if (!p?.isValid?.() || isSpectator(p) || p.dimension.id !== storm.dimension.id) continue;
      const d2 = distSqXZ(storm.location, p.location);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    ref = best;
  }
  if (!ref) return PASSIVE_NODE_MIN_TICKS;
  const pst = getPlayerState(ref);
  const dist = Math.sqrt(distSqXZ(storm.location, ref.location));
  return passiveIntervalTicks(st, pst, dist);
}

function reconcileAwarenessFog(activeStorms) {
  if (system.currentTick % 20 !== 0) return;
  const shouldFog = new Set();
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || isSpectator(player)) continue;
    for (const storm of activeStorms) {
      if (storm.dimensionId !== player.dimension.id) continue;
      if (distSqXZ(player.location, storm.location) <= AWARENESS_FOG_RADIUS_SQ) {
        shouldFog.add(player.id);
        break;
      }
    }
  }
  for (const player of cache.players || []) {
    if (!player?.isValid?.()) continue;
    const should = shouldFog.has(player.id);
    const had = foggedPlayers.has(player.id);
    if (should && !had) {
      try { player.runCommandAsync(`fog @s push ${AWARENESS_FOG_ID} ${AWARENESS_FOG_LAYER}`); } catch {}
    } else if (!should && had) {
      try { player.runCommandAsync(`fog @s pop ${AWARENESS_FOG_LAYER}`); } catch {}
    }
  }
  foggedPlayers.clear();
  for (const id of shouldFog) foggedPlayers.add(id);
}

function applyMovement(dragon, state, dir, speed, desiredY, accel, turnSpeed) {
  const loc = dragon.location;
  const rot = dragon.getRotation();
  const dirNorm = normalize2(dir.x, dir.z);
  const dirBlend = clamp(MOTION_CFG.directionSmoothing, 0.05, 0.85);
  state.dirX = lerp(state.dirX ?? dirNorm.x, dirNorm.x, dirBlend);
  state.dirZ = lerp(state.dirZ ?? dirNorm.z, dirNorm.z, dirBlend);
  const smoothDir = normalize2(state.dirX, state.dirZ);
  const targetVx = smoothDir.x * speed;
  const targetVz = smoothDir.z * speed;
  const curSpeed = Math.hypot(state.motionX, state.motionZ);
  const targetSpeed = Math.hypot(targetVx, targetVz);
  const moveBlend = accel * (targetSpeed > curSpeed ? MOTION_CFG.accelSmoothing : MOTION_CFG.decelSmoothing);
  state.motionX += (targetVx - state.motionX) * moveBlend;
  state.motionZ += (targetVz - state.motionZ) * moveBlend;
  const yTarget = clamp((desiredY - loc.y) * 0.08, -0.32, 0.32);
  state.motionY += (yTarget - state.motionY) * 0.12;
  state.motionX *= 0.995;
  state.motionZ *= 0.995;
  const velMag = Math.hypot(state.motionX, state.motionZ);
  const face = velMag > 0.01
    ? normalize2(state.motionX, state.motionZ)
    : Math.hypot(state.lastFaceX, state.lastFaceZ) > 0.001
      ? normalize2(state.lastFaceX, state.lastFaceZ)
      : smoothDir;
  if (velMag > 0.01) {
    state.lastFaceX = face.x;
    state.lastFaceZ = face.z;
  }
  const look = { x: loc.x + face.x * 8, y: loc.y + 0.5, z: loc.z + face.z * 8 };
  const movementYaw = yawToTarget(loc, look);
  const aiTurn = clamp(Number(StormAI.alertness ?? 0), 0, 4) * 0.05;
  const yaw = stepYaw(rot.y, movementYaw, turnSpeed + aiTurn);
  state.moveYaw = movementYaw;
  state.faceYaw = yaw;
  state.yawDiff = wrapYawDiff(movementYaw, yaw);
  try {
    dragon.teleport(
      { x: loc.x + state.motionX, y: loc.y + state.motionY, z: loc.z + state.motionZ },
      { rotation: { x: rot.x, y: yaw }, keepVelocity: false }
    );
  } catch {}
}

function decideMode(state, target, dist) {
  const now = system.currentTick;
  const forced = state.debugUntil > system.currentTick ? state.debugMode : "";
  state.chaseForcedByNoise = false;
  state.chaseForcedByDist = false;
  if (forced === "sniff") return { mode: "sniff", reason: "forced_sniff" };
  if (forced === "straight") return { mode: dist > TRAVEL_START_DISTANCE ? "travel" : "chase", reason: `forced_straight_dist=${Math.floor(dist)}` };
  if (forced === "distracted") return { mode: "lost", reason: "forced_distracted" };
  if (!target) return { mode: "roam", reason: "no_target" };
  if (target.kind === "lost") return { mode: "lost", reason: "lost_target" };
  const noiseNow = targetNoiseValue(target);
  const forceByDist = dist <= CHASE_FORCE_DISTANCE && target.kind !== "lost";
  const forceByNoise = noiseNow >= STRONG_NOISE_THRESHOLD && target.kind !== "amulet_drop" && target.kind !== "lost";
  state.chaseForcedByDist = forceByDist;
  state.chaseForcedByNoise = forceByNoise;
  if (forceByDist) {
    state.chaseLowNoiseTicks = 0;
    return { mode: "chase", reason: `CHASE: dist<=${CHASE_FORCE_DISTANCE}` };
  }
  if (forceByNoise) {
    state.chaseLowNoiseTicks = 0;
    return { mode: "chase", reason: `CHASE: noise>=${STRONG_NOISE_THRESHOLD}` };
  }
  if (state.mode === "chase" && target.kind !== "lost") {
    const lowNoise = noiseNow < STRONG_NOISE_THRESHOLD * 0.65 && dist > CHASE_DISTANCE * 1.4;
    state.chaseLowNoiseTicks = lowNoise ? state.chaseLowNoiseTicks + 1 : 0;
    if (now < state.chaseHoldUntil) {
      return { mode: "chase", reason: `CHASE: hold_${Math.ceil((state.chaseHoldUntil - now) / 20)}s` };
    }
    if (state.chaseLowNoiseTicks < CHASE_RELEASE_SUSTAIN_TICKS) {
      return { mode: "chase", reason: `CHASE: stabilize_${Math.ceil((CHASE_RELEASE_SUSTAIN_TICKS - state.chaseLowNoiseTicks) / 20)}s` };
    }
  } else {
    state.chaseLowNoiseTicks = 0;
  }
  if (dist > TRAVEL_START_DISTANCE) state.travelLatched = true;
  if (dist < SNIFF_START_DISTANCE) state.travelLatched = false;
  if (target.kind === "amulet_holder" || target.kind === "amulet_drop" || target.kind === "firework") {
    if (state.travelLatched && dist > SNIFF_START_DISTANCE) return { mode: "travel", reason: `amulet_or_lure_hysteresis_dist=${Math.floor(dist)}` };
    return { mode: "fixated", reason: `amulet_or_lure_close_dist=${Math.floor(dist)}` };
  }
  if (state.travelLatched && dist > SNIFF_START_DISTANCE) return { mode: "travel", reason: `hysteresis_travel_dist=${Math.floor(dist)}` };
  if (!target.entity && dist > CHASE_DISTANCE * 1.4) return { mode: "sniff", reason: `node_investigate_dist=${Math.floor(dist)}` };
  if (target.entity?.isValid?.() && (dist < CHASE_DISTANCE || state.confidence > 0.56 || target.node?.noise > 18)) return { mode: "chase", reason: `chase_gate_dist=${Math.floor(dist)}` };
  return { mode: "sniff", reason: `sniff_gate_dist=${Math.floor(dist)}` };
}

function updateStormMovement(dragon, state, target) {
  const tick = system.currentTick;
  const loc = dragon.location;
  const organic = computeOrganicVector(dragon, state, tick);
  const alertBoost = 1 + clamp(state.alert + Number(StormAI.alertness ?? 0) * 0.12, 0, 1.2) * 0.12;
  const nearest = nearestPlayerDistance(dragon);
  const nearT = nearest === Infinity ? 0 : clamp((SLOW_NEAR_DISTANCE - nearest) / SLOW_NEAR_DISTANCE, 0, 1);
  const nearScale = lerp(1, MIN_NEAR_SCALE, nearT);
  state.alert = clamp(state.alert - 0.002 + (target?.aggressive ? 0.003 : 0), 0, 1);
  state.confidence = clamp(state.confidence - 0.0012 + (target?.entity?.isValid?.() ? 0.002 : 0), 0, 1);
  state.frustration = clamp(state.frustration + (state.netherLost ? 0.0018 : -0.0011), 0, 1);
  let anchor = target?.anchor ? copyLoc(target.anchor) : copyLoc(state.lastAnchor ?? loc);
  if (target?.entity?.isValid?.() && target.entity.dimension.id === dragon.dimension.id && (target.kind === "amulet_holder" || target.kind === "amulet_drop" || target.kind === "player")) {
    anchor = copyLoc(target.entity.location);
  }
  const dx = anchor.x - loc.x;
  const dz = anchor.z - loc.z;
  const dist = Math.hypot(dx, dz) || 1;
  const prevMode = state.mode;
  const decision = decideMode(state, target, dist);
  const mode = decision.mode;
  state.modeReason = decision.reason;
  state.targetNoise = targetNoiseValue(target);
  if (mode !== prevMode) {
    state.modeSinceTick = tick;
    if (mode === "sniff") {
      state.sniffStartTick = tick;
      state.sniffRadius = sniffStartRadiusFromDistance(dist);
      state.sniffMaxRadius = state.sniffRadius;
      state.sniffBreathDir = -1;
      state.nextSniffPauseTick = tick + 70 + Math.floor(Math.random() * 90);
      state.nextSniffCutTick = tick + 55 + Math.floor(Math.random() * 70);
      state.orbitAngle = Math.atan2(loc.z - anchor.z, loc.x - anchor.x);
    }
  }
  state.mode = mode;
  if (mode === "chase") {
    if (prevMode !== "chase") state.chaseHoldUntil = tick + CHASE_MIN_HOLD_TICKS;
    if (state.chaseForcedByNoise || state.chaseForcedByDist) state.chaseHoldUntil = Math.max(state.chaseHoldUntil, tick + 40);
  } else {
    state.chaseLowNoiseTicks = 0;
  }
  if ((mode === "sniff" || mode === "chase") && tick >= state.nextDistractionTick && tick > state.distractionUntil && Math.random() < DISTRACTION_CHANCE_PER_TICK) {
    state.distractionUntil = tick + DISTRACTION_MIN_TICKS + Math.floor(Math.random() * (DISTRACTION_MAX_TICKS - DISTRACTION_MIN_TICKS));
    state.nextDistractionTick = state.distractionUntil + DISTRACTION_COOLDOWN_TICKS;
    state.distractionReason = `random_${mode}`;
  }
  const distracted = tick < state.distractionUntil && (mode === "sniff" || mode === "chase");
  state.lastAnchor = copyLoc(anchor);
  if (tick >= state.nextOrbitFlip) {
    state.nextOrbitFlip = tick + 180 + Math.floor(Math.random() * 220);
    if (Math.random() < 0.34) state.orbitDir *= -1;
  }
  if (tick >= state.nextPauseTick) {
    state.nextPauseTick = tick + 120 + Math.floor(Math.random() * 160);
    state.pauseUntil = Math.random() < 0.3 ? tick + 10 + Math.floor(Math.random() * 16) : 0;
  }
  let dir = { x: organic.x, z: organic.z };
  let speed = SPEED.roam * nearScale;
  let desiredY = anchor.y + 14 + Math.sin(tick * 0.02 * MOTION_CFG.wobbleSpeed + state.seedA * Math.PI * 2) * MOTION_CFG.verticalBreathAmp;
  if (!target) {
    dir = applyStormAiBias(dir, mode);
    applyMovement(dragon, state, dir, speed, desiredY, ACCEL.roam, TURN.roam);
    return;
  }
  const toTarget = { x: dx / dist, z: dz / dist };
  const breath = Math.sin(tick * 0.045 + state.seedB * 9);
  const pauseScale = tick < state.pauseUntil ? 0.68 : 1;
  if (dist < DISENGAGE_DISTANCE && mode !== "travel") {
    const away = normalize2(-toTarget.x + organic.x * motionScale(0.35), -toTarget.z + organic.z * motionScale(0.35));
    applyMovement(dragon, state, away, SPEED.disengage, anchor.y + 16, ACCEL.disengage, TURN.disengage);
    return;
  }
  if (mode === "travel") {
    const sweep = Math.sin(tick * 0.035 + state.seedA * 12) * 0.26;
    const wave = rotate2(toTarget.x, toTarget.z, sweep);
    dir = normalize2(wave.x + organic.x * motionScale(0.12), wave.z + organic.z * motionScale(0.12));
    dir = applyStormAiBias(dir, mode);
    speed = (SPEED.travel + clamp((dist - TRAVEL_DISTANCE) / 900, 0, 0.05)) * alertBoost;
    desiredY = anchor.y + 16 + Math.sin(tick * 0.018 * MOTION_CFG.wobbleSpeed + state.seedB * 8) * (MOTION_CFG.verticalBreathAmp * 0.9);
    applyMovement(dragon, state, dir, speed * pauseScale, desiredY, ACCEL.travel, TURN.travel);
    return;
  }
  if (mode === "chase") {
    const lead = target.entity?.isValid?.() && target.entity.dimension.id === dragon.dimension.id ? copyLoc(target.entity.location) : anchor;
    if (distracted) {
      const sweep = rotate2(toTarget.x, toTarget.z, Math.sin(tick * 0.02 + state.seedA * 9) * 0.9);
      dir = normalize2(sweep.x * 0.3 + organic.x * motionScale(0.9), sweep.z * 0.3 + organic.z * motionScale(0.9));
      speed = SPEED.chase * 0.58;
      desiredY = lead.y + 13 + Math.sin(tick * 0.018 * MOTION_CFG.wobbleSpeed + state.seedB * 7) * (MOTION_CFG.verticalBreathAmp * 0.9);
      applyMovement(dragon, state, applyStormAiBias(dir, mode), speed * nearScale * alertBoost, desiredY, ACCEL.chase, TURN.chase);
      return;
    }
    const cx = lead.x - loc.x;
    const cz = lead.z - loc.z;
    const cLen = Math.hypot(cx, cz) || 1;
    if (cLen <= CHASE_STOP_DISTANCE + 1.5) {
      const rx = loc.x - lead.x;
      const rz = loc.z - lead.z;
      const rLen = Math.hypot(rx, rz) || 1;
      const rnx = rx / rLen;
      const rnz = rz / rLen;
      const tx = -rnz * state.orbitDir;
      const tz = rnx * state.orbitDir;
      const corr = clamp(-(rLen - CHASE_STOP_DISTANCE) * 0.16, -0.3, 0.3);
      dir = normalize2(tx * 0.86 + rnx * corr + organic.x * 0.06, tz * 0.86 + rnz * corr + organic.z * 0.06);
      speed = (target.aggressive ? SPEED.fixated : SPEED.chase) * 0.76;
      desiredY = lead.y + 10 + Math.sin(tick * 0.02 + state.seedA * 4) * 1.4;
      state.confidence = clamp(state.confidence + 0.002, 0, 1);
      state.frustration = clamp(state.frustration - 0.004, 0, 1);
      applyMovement(dragon, state, applyStormAiBias(dir, mode), speed * nearScale * alertBoost, desiredY, ACCEL.chase, target.aggressive ? TURN.fixated : TURN.chase);
      return;
    }
    dir = normalize2(cx / cLen + organic.x * motionScale(0.06), cz / cLen + organic.z * motionScale(0.06));
    speed = (target.aggressive ? SPEED.fixated : SPEED.chase) + state.confidence * 0.03 + state.alert * 0.02;
    desiredY = lead.y + 10 + Math.sin(tick * 0.02 * MOTION_CFG.wobbleSpeed + state.seedA * 4) * (MOTION_CFG.verticalBreathAmp * 0.8);
    state.confidence = clamp(state.confidence + 0.004, 0, 1);
    state.frustration = clamp(state.frustration - 0.006, 0, 1);
    applyMovement(dragon, state, applyStormAiBias(dir, mode), speed * nearScale * alertBoost, desiredY, ACCEL.chase, target.aggressive ? TURN.fixated : TURN.chase);
    return;
  }
  if (mode === "fixated") {
    if (dist > FIXATED_RADIUS + 6) {
      dir = normalize2(toTarget.x + organic.x * motionScale(0.04), toTarget.z + organic.z * motionScale(0.04));
      dir = applyStormAiBias(dir, mode);
      speed = (SPEED.fixated + state.alert * 0.03) * nearScale;
      desiredY = anchor.y + 9 + Math.sin(tick * 0.022 * MOTION_CFG.wobbleSpeed + state.seedA * 7) * (MOTION_CFG.verticalBreathAmp * 0.78);
      applyMovement(dragon, state, dir, speed * alertBoost, desiredY, ACCEL.fixated, TURN.fixated);
      return;
    }
    const ring = FIXATED_RADIUS + breath * 2.2;
    const rx = loc.x - anchor.x;
    const rz = loc.z - anchor.z;
    const rLen = Math.hypot(rx, rz) || 1;
    const rnx = rx / rLen;
    const rnz = rz / rLen;
    const tx = -rnz * state.orbitDir;
    const tz = rnx * state.orbitDir;
    const corr = clamp(-(rLen - ring) * 0.12, -0.3, 0.3);
    dir = normalize2(tx * 1.05 + rnx * corr + organic.x * motionScale(0.06), tz * 1.05 + rnz * corr + organic.z * motionScale(0.06));
    dir = applyStormAiBias(dir, mode);
    speed = SPEED.fixated * 0.82 * nearScale;
    desiredY = anchor.y + 10 + Math.sin(tick * 0.03 * MOTION_CFG.wobbleSpeed + state.seedB * 9) * (MOTION_CFG.verticalBreathAmp * 0.65);
    applyMovement(dragon, state, dir, speed * pauseScale, desiredY, ACCEL.fixated, TURN.fixated);
    return;
  }
  if (mode === "lost") {
    const ring = LOST_RADIUS + breath * 6;
    const rx = loc.x - anchor.x;
    const rz = loc.z - anchor.z;
    const rLen = Math.hypot(rx, rz) || 1;
    const rnx = rx / rLen;
    const rnz = rz / rLen;
    const tx = -rnz * state.orbitDir;
    const tz = rnx * state.orbitDir;
    const corr = clamp(-(rLen - ring) * 0.09, -0.24, 0.24);
    dir = normalize2(tx * 0.9 + rnx * corr + organic.x * motionScale(0.08), tz * 0.9 + rnz * corr + organic.z * motionScale(0.08));
    dir = applyStormAiBias(dir, mode);
    speed = SPEED.lost * pauseScale;
    desiredY = anchor.y + 12 + Math.sin(tick * 0.028 * MOTION_CFG.wobbleSpeed + state.seedA * 9) * MOTION_CFG.verticalBreathAmp;
    applyMovement(dragon, state, dir, speed, desiredY, ACCEL.lost, TURN.lost);
    return;
  }
  if (tick >= state.nextSniffPauseTick) {
    state.nextSniffPauseTick = tick + 120 + Math.floor(Math.random() * 120);
    state.sniffPauseUntil = Math.random() < 0.28 ? tick + 8 + Math.floor(Math.random() * 15) : 0;
  }
  if (tick >= state.nextSniffCutTick) {
    state.nextSniffCutTick = tick + 80 + Math.floor(Math.random() * 140);
    if (Math.random() < 0.37) state.sniffCutUntil = tick + 10 + Math.floor(Math.random() * 16);
    if (Math.random() < 0.24) state.orbitDir *= -1;
  }
  const sniffProgress = clamp((tick - state.sniffStartTick) / (20 * 36), 0, 1);
  const tightenPerTick = distracted ? 0 : 0.24 + state.confidence * 0.06 + sniffProgress * 0.04;
  const expandPerTick = distracted ? 0 : 0.19 + state.frustration * 0.05;
  state.sniffMaxRadius = clamp(Math.max(state.sniffMaxRadius || SNIFF_RADIUS_START, state.sniffRadius), SNIFF_RADIUS_MIN + 1, SNIFF_RADIUS_START * 4);
  if (state.sniffBreathDir < 0) {
    state.sniffRadius -= tightenPerTick;
    state.orbitTightenPerSec = tightenPerTick * 20;
    if (state.sniffRadius <= SNIFF_RADIUS_MIN) {
      state.sniffRadius = SNIFF_RADIUS_MIN;
      state.sniffBreathDir = 1;
    }
  } else {
    state.sniffRadius += expandPerTick;
    state.orbitTightenPerSec = -expandPerTick * 20;
    if (state.sniffRadius >= state.sniffMaxRadius) {
      state.sniffRadius = state.sniffMaxRadius;
      state.sniffBreathDir = -1;
    }
  }
  state.sniffRadius = clamp(state.sniffRadius, SNIFF_RADIUS_MIN, SNIFF_RADIUS_START * 4);
  state.sniffBreathRatePerSec = Math.abs(state.orbitTightenPerSec);
  const orbitSpeed = (0.028 + clamp((state.sniffRadius - SNIFF_RADIUS_MIN) / Math.max(1, state.sniffMaxRadius - SNIFF_RADIUS_MIN), 0, 1) * 0.012) * state.orbitDir;
  state.orbitAngularSpeed = orbitSpeed;
  state.orbitAngle += orbitSpeed;
  const wobble = Math.sin(tick * 0.02 * MOTION_CFG.wobbleSpeed + state.seedB * 10) * (5 * MOTION_CFG.motionStyleIntensity);
  const ring = clamp(state.sniffRadius + wobble, SNIFF_RADIUS_MIN, SNIFF_RADIUS_START * 4);
  let orbitX = anchor.x + Math.cos(state.orbitAngle) * ring;
  let orbitZ = anchor.z + Math.sin(state.orbitAngle) * ring;
  if (distracted) {
    orbitX += organic.x * (38 * MOTION_CFG.randomOffsetStrength) + Math.sin(tick * 0.011 * MOTION_CFG.wobbleSpeed + state.seedA * 5) * (26 * MOTION_CFG.randomOffsetStrength);
    orbitZ += organic.z * (38 * MOTION_CFG.randomOffsetStrength) + Math.cos(tick * 0.013 * MOTION_CFG.wobbleSpeed + state.seedB * 5) * (26 * MOTION_CFG.randomOffsetStrength);
  }
  const ox = orbitX - loc.x;
  const oz = orbitZ - loc.z;
  const oLen = Math.hypot(ox, oz) || 1;
  const radial = normalize2(ox, oz);
  const tangent = normalize2(-Math.sin(state.orbitAngle) * state.orbitDir, Math.cos(state.orbitAngle) * state.orbitDir);
  dir = normalize2(tangent.x * 0.65 + radial.x * 0.35 + organic.x * motionScale(0.03), tangent.z * 0.65 + radial.z * 0.35 + organic.z * motionScale(0.03));
  dir = normalize2(lerp(state.lastFaceX, dir.x, MOTION_CFG.randomOffsetLerp), lerp(state.lastFaceZ, dir.z, MOTION_CFG.randomOffsetLerp));
  dir = applyStormAiBias(dir, mode);
  const sniffPauseScale = tick < state.sniffPauseUntil ? 0.58 : 1;
  speed = SPEED.sniff * nearScale * clamp(oLen / Math.max(1, ring), 0.62, 0.96) * (distracted ? 0.72 : 1);
  desiredY = anchor.y + 12 + Math.sin(tick * 0.028 * MOTION_CFG.wobbleSpeed + state.seedB * 8) * MOTION_CFG.verticalBreathAmp;
  applyMovement(dragon, state, dir, speed * pauseScale * sniffPauseScale * alertBoost, desiredY, ACCEL.sniff, TURN.sniff);
  const delta = Math.sqrt(distSqXZ(loc, state.lastMoveLoc));
  state.stuckTicks = delta < 0.06 ? state.stuckTicks + 1 : 0;
  state.stuck = state.stuckTicks > 25;
  if (state.stuck) {
    state.orbitAngle += 0.26 * state.orbitDir;
    state.sniffRadius = clamp(state.sniffRadius + 20, SNIFF_RADIUS_MIN, state.sniffMaxRadius);
    state.stuckTicks = 12;
  }
  state.lastMoveLoc = copyLoc(loc);
}

function samplePlayers() {
  const live = new Set();
  const now = system.currentTick;
  const storms = getManagedStorms();
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || isSpectator(player)) continue;
    live.add(player.id);
    const st = getPlayerState(player);
    const loc = copyLoc(player.location);
    if (st.dimId && st.dimId !== player.dimension.id && st.loc) {
      addNode(st.dimId, st.loc, {
        kind: "lost",
        reason: "dimension_shift",
        ownerId: player.id,
        entityId: player.id,
        strength: Math.max(12, st.noise * 0.7 + 8),
        scent: 6,
        noise: st.noise * 0.45,
        priority: 1.08,
        ttl: LOST_TTL,
        mergeRadius: 24,
      });
    }
    const moved = Math.sqrt(distSq3(st.loc, loc));
    if (now - st.amuletScanTick >= AMULET_SCAN_TICKS) {
      st.amuletAny = playerHoldsAmulet(player);
      st.creative = isCreative(player);
      st.amuletScanTick = now;
    }
    st.heldAmulet = st.amuletAny;
    const preDecayNoise = st.noise;
    st.noise = Math.max(0, st.noise * 0.96 - 0.05);
    if (st.noise !== preDecayNoise) {
      st.lastDecayAmount = preDecayNoise - st.noise;
      st.lastDecayTick = now;
      if (noiseDebug.enabled && eventReady(`noise_decay:${player.id}`, 40)) {
        try { player.sendMessage(`§7[StormNoise] decay -${st.lastDecayAmount.toFixed(2)} -> ${st.noise.toFixed(1)}`); } catch {}
      }
    }
    st.scent = clamp(st.scent * 0.95 + 1 + Math.min(moved * 0.18, 3), 0, 400);
    let nearestState = null;
    let nearestD2 = Infinity;
    for (const dragon of storms) {
      if (!dragon?.isValid?.() || dragon.dimension.id !== player.dimension.id) continue;
      const d2 = distSqXZ(dragon.location, loc);
      if (d2 < nearestD2) {
        nearestD2 = d2;
        nearestState = getStormState(dragon);
      }
    }
    const nearestDist = nearestD2 === Infinity ? Infinity : Math.sqrt(nearestD2);
    const interval = passiveIntervalTicks(nearestState, st, nearestDist);
    if (st.heldAmulet) {
      if (now - st.lastAmuletNodeTick >= AMULET_NODE_MIN_TICKS) {
        const strength = NOISE_GAIN.ambient + Math.min(moved * 0.2, 2.5) + st.noise * 0.06 + 3.2;
        addNode(player.dimension, loc, {
          kind: "amulet",
          reason: "amulet_held",
          ownerId: player.id,
          entityId: player.id,
          strength: strength + 8,
          scent: strength + st.scent * 0.2,
          noise: st.noise * 0.16 + 4,
          priority: 1.75,
          ttl: SCENT_TTL,
          mergeRadius: 24,
          tier: "strong",
        });
        st.lastAmuletNodeTick = now;
        st.lastNodeTick = now;
        st.lastNodeType = "amulet";
      }
    } else if (st.creative) {
      if (now - st.lastPassiveNodeTick >= CREATIVE_NODE_TICKS) {
        const precise = jitteredLoc(loc, now + Math.floor(st.scent), hash01(player.id), 0.35);
        const strength = NOISE_GAIN.ambient + Math.min(moved * 0.35, 5) + st.noise * 0.1 + 4;
        addNode(player.dimension, precise, {
          kind: "scent",
          reason: "creative_precision",
          ownerId: player.id,
          entityId: player.id,
          strength,
          scent: strength + st.scent * 0.24,
          noise: st.noise * 0.22 + 4,
          priority: 1.35,
          ttl: 20 * 45,
          mergeRadius: 6,
          tier: "strong",
        });
        st.lastPassiveNodeTick = now;
        st.lastNodeTick = now;
        st.lastNodeType = "creative";
      }
    } else if (now >= (st.nextRoamNodeTick || 0)) {
      const strength = NOISE_GAIN.ambient + Math.min(moved * 0.18, 2.1) + st.noise * 0.03;
      const jitter = 18 + Math.random() * 22;
      const approx = jitteredLoc(loc, now + Math.floor(st.scent), hash01(player.id), jitter);
      addNode(player.dimension, approx, {
        kind: "scent",
        reason: "roam_passive",
        ownerId: player.id,
        entityId: player.id,
        strength,
        scent: strength + st.scent * 0.1,
        noise: st.noise * 0.08,
        priority: 0.85,
        ttl: AMBIENT_TTL,
        mergeRadius: MERGE_RADIUS + 8,
        tier: "passive",
      });
      st.lastPassiveNodeTick = now;
      st.lastNodeTick = now;
      st.lastNodeType = "roam";
      st.nextRoamNodeTick = now + SURVIVAL_NODE_MIN_TICKS + Math.floor(Math.random() * (SURVIVAL_NODE_MAX_TICKS - SURVIVAL_NODE_MIN_TICKS + 1));
    }
    if (st.noise >= STRONG_NOISE_THRESHOLD && now - st.lastStrongNodeTick >= STRONG_NODE_COOLDOWN_TICKS) {
      addNode(player.dimension, loc, {
        kind: "strong",
        reason: "strong_noise_peak",
        ownerId: player.id,
        entityId: player.id,
        strength: 70 + st.noise * 0.7 + st.scent * 0.12,
        scent: 48 + st.scent * 0.32,
        noise: 36 + st.noise * 0.5,
        priority: 2.35,
        ttl: STRONG_NODE_TTL,
        mergeRadius: 16,
        tier: "strong",
      });
      st.lastStrongNodeTick = now;
      st.lastNodeTick = now;
      st.lastNodeType = "strong";
      if (noiseDebug.enabled) {
        try { player.sendMessage(`§7[StormNoise] strong node created (noise>=${STRONG_NOISE_THRESHOLD}) cd=${Math.floor(STRONG_NODE_COOLDOWN_TICKS / 20)}s`); } catch {}
      }
    }
    st.loc = loc;
    st.dimId = player.dimension.id;
    st.lastTick = now;
  }
  for (const id of playerStates.keys()) if (!live.has(id)) playerStates.delete(id);
}

function decayPools() {
  const now = system.currentTick;
  for (const [dimId, pool] of scentPools) {
    for (let i = pool.length - 1; i >= 0; i--) {
      const node = pool[i];
      const k = node.kind === "firework" ? 0.76 : node.kind === "lost" ? 0.88 : node.kind === "amulet" ? 0.91 : node.kind === "strong" ? 0.95 : 0.93;
      node.strength *= k;
      node.scent *= node.kind === "firework" ? 0.78 : node.kind === "strong" ? 0.965 : 0.94;
      node.noise *= 0.9;
      if (now - node.lastTick > node.ttl || node.strength < 0.45) pool.splice(i, 1);
    }
    if (pool.length > MAX_NODES_PER_DIM) {
      pool.sort((a, b) => {
        const score = nodeBaseScore(b, now) - nodeBaseScore(a, now);
        if (Math.abs(score) > 0.0001) return score;
        return b.lastTick - a.lastTick;
      });
      pool.length = MAX_NODES_PER_DIM;
    }
    if (!pool.length) scentPools.delete(dimId);
  }
  if (deathStamp.size > 256 && now % 200 === 0) {
    const cutoff = now - 200;
    for (const [k, t] of deathStamp) if (t < cutoff) deathStamp.delete(k);
  }
  if (eventStamp.size > 512 && now % 200 === 0) {
    const cutoff = now - 120;
    for (const [k, t] of eventStamp) if (t < cutoff) eventStamp.delete(k);
  }
}

system.runInterval(() => {
  samplePlayers();
}, PLAYER_SAMPLE_TICKS);

system.runInterval(() => {
  decayPools();
}, NODE_DECAY_TICKS);

system.runInterval(() => {
  const dragons = getManagedStorms();
  if (!dragons.length) {
    stormStates.clear();
    reconcileAwarenessFog([]);
    return;
  }
  const alive = new Set();
  const active = [];
  for (const dragon of dragons) {
    alive.add(dragon.id);
    const st = getStormState(dragon);
    const target = resolveStormTarget(dragon, st);
    updateStormMovement(dragon, st, target);
    if (st.mode === "travel" || st.mode === "chase" || st.mode === "fixated" || st.mode === "lost") {
      active.push({ dimensionId: dragon.dimension.id, location: dragon.location });
    }
  }
  for (const id of stormStates.keys()) if (!alive.has(id)) stormStates.delete(id);
  reconcileAwarenessFog(active);
}, TICK_INTERVAL);

system.runInterval(() => {
  for (const dragon of getManagedStorms()) {
    try {
      const health = dragon.getComponent("minecraft:health");
      if (!health) continue;
      const cur = health.currentValue;
      const max = health.defaultValue;
      if (cur <= 0 || cur >= max) continue;
      health.setCurrentValue(Math.min(max, cur + STORM_REGEN_AMOUNT));
    } catch {}
  }
}, STORM_REGEN_TICKS);

system.runInterval(() => {
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || !hasTag(player, OVERLAY_TAG)) continue;
    const storms = getManagedStorms().filter((s) => s.dimension.id === player.dimension.id);
    if (!storms.length) {
      showActionbar(player, "WS no storm");
      continue;
    }
    storms.sort((a, b) => distSqXZ(a.location, player.location) - distSqXZ(b.location, player.location));
    const storm = storms[0];
    showActionbar(player, overlayLine(storm, getStormState(storm)));
  }
}, DEBUG_TICKS);

try {
  world.afterEvents.playerBreakBlock.subscribe((ev) => {
    try {
      pushPlayerNoise(ev.player, ev.block?.location ?? ev.player.location, NOISE_GAIN.break, "break_block", { ttl: 20 * 90 });
    } catch {}
  });
} catch {}

try {
  world.afterEvents.playerPlaceBlock.subscribe((ev) => {
    try {
      pushPlayerNoise(ev.player, ev.block?.location ?? ev.player.location, NOISE_GAIN.place, "place_block", { ttl: 20 * 80 });
    } catch {}
  });
} catch {}

try {
  world.afterEvents.entityHitEntity.subscribe((ev) => {
    try {
      let source = ev.damagingEntity;
      if (!source?.isValid?.()) return;
      const owner = resolveOwner(source);
      if (!owner?.isValid?.() || owner.typeId !== "minecraft:player") return;
      if (!eventReady(`hit:${owner.id}`, 4)) return;
      pushPlayerNoise(owner, ev.hitEntity?.location ?? owner.location, NOISE_GAIN.hit, "entity_hit", { ttl: 20 * 90 });
    } catch {}
  });
} catch {}

try {
  world.afterEvents.explosion.subscribe((ev) => {
    try {
      let loc = ev.source?.location;
      if (!loc) {
        const first = ev.getImpactedBlocks?.()?.[0];
        loc = first?.location ?? first;
      }
      if (!loc) return;
      const owner = resolveOwner(ev.source);
      if (owner?.isValid?.() && owner.typeId === "minecraft:player") {
        pushPlayerNoise(owner, loc, NOISE_GAIN.explosion, "explosion", { ttl: 20 * 120, priority: 1.08 });
      } else {
        pushGlobalNoise(ev.dimension, loc, NOISE_GAIN.explosion, "explosion", { ttl: 20 * 120, priority: 1.08 });
      }
      addNoiseAtLocation(ev.dimension, loc, NOISE_GAIN.explosion, 180);
    } catch {}
  });
} catch {}

try {
  world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    try {
      if (!entity?.isValid?.()) return;
      if (entity.typeId === FIREWORK_ID) {
        const owner = resolveOwner(entity);
        if (owner?.isValid?.() && owner.typeId === "minecraft:player") {
          pushPlayerNoise(owner, entity.location, NOISE_GAIN.firework, "firework", { kind: "firework", ttl: FIREWORK_TTL, priority: 1.7, mergeRadius: 22 });
        } else {
          pushGlobalNoise(entity.dimension, entity.location, NOISE_GAIN.firework, "firework", { kind: "firework", ttl: FIREWORK_TTL, priority: 1.7, mergeRadius: 22 });
        }
        return;
      }
      if (isAmuletItemEntity(entity)) {
        addNode(entity.dimension, entity.location, {
          kind: "amulet",
          reason: "amulet_drop",
          entityId: entity.id,
          strength: 34,
          scent: 18,
          noise: 10,
          priority: 1.85,
          ttl: SCENT_TTL,
          mergeRadius: 24,
        });
      }
    } catch {}
  });
} catch {}

try {
  const dieBus = world.afterEvents?.entityDie;
  if (dieBus?.subscribe) {
    dieBus.subscribe((ev) => {
      try {
        const dead = ev.deadEntity;
        if (!dead?.isValid?.()) return;
        const now = system.currentTick;
        const last = deathStamp.get(dead.id) ?? -99999;
        if (now - last < 20) return;
        deathStamp.set(dead.id, now);
        const killer = resolveOwner(ev.damageSource?.damagingEntity ?? ev.damageSource?.damagingProjectile ?? null);
        if (killer?.isValid?.() && killer.typeId === "minecraft:player") {
          pushPlayerNoise(killer, dead.location, dead.typeId === "minecraft:player" ? NOISE_GAIN.playerDeath : NOISE_GAIN.mobKill, dead.typeId === "minecraft:player" ? "player_kill" : "mob_kill", { ttl: 20 * 110, priority: 1.06 });
        }
        if (dead.typeId === "minecraft:player") {
          pushGlobalNoise(dead.dimension, dead.location, NOISE_GAIN.playerDeath, "player_death", { ttl: 20 * 120, priority: 1.1 });
        } else {
          pushGlobalNoise(dead.dimension, dead.location, NOISE_GAIN.mobKill, "mob_death", { ttl: 20 * 80 });
        }
      } catch {}
    });
  }
} catch {}

try {
  world.afterEvents.entityHurt.subscribe((ev) => {
    try {
      const hurt = ev.hurtEntity;
      if (!hurt?.isValid?.()) return;
      const health = hurt.getComponent?.("minecraft:health");
      if (!health || health.currentValue > 0) return;
      const now = system.currentTick;
      const last = deathStamp.get(hurt.id) ?? -99999;
      if (now - last < 20) return;
      deathStamp.set(hurt.id, now);
      if (hurt.typeId === "minecraft:player") {
        pushGlobalNoise(hurt.dimension, hurt.location, NOISE_GAIN.playerDeath, "player_death_fallback", { ttl: 20 * 120, priority: 1.1 });
      } else {
        pushGlobalNoise(hurt.dimension, hurt.location, NOISE_GAIN.mobKill, "mob_death_fallback", { ttl: 20 * 80 });
      }
    } catch {}
  });
} catch {}

try {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    const id = String(ev.id ?? "");
    if (
      id !== "decayed:storm_noise" &&
      id !== "decayed:storm_noise_add" &&
      id !== "decayed:storm_noise_sub" &&
      id !== "decayed:storm_noise_debug" &&
      id !== "decayed:storm_noise_read" &&
      id !== "decayed:storm_debug_sniff" &&
      id !== "decayed:storm_debug_straight" &&
      id !== "decayed:storm_debug_distracted" &&
      id !== "decayed:storm_debug_clear" &&
      id !== "decayed:storm_debug_read" &&
      id !== "decayed:storm_debug_state" &&
      id !== "decayed:storm_debug_dump" &&
      id !== "decayed:storm_debug_overlay"
    ) return;
    if (id === "decayed:storm_debug_sniff" || id === "decayed:storm_debug_straight" || id === "decayed:storm_debug_distracted") {
      const ticks = parseDebugDurationTicks(ev.message);
      const mode = id === "decayed:storm_debug_sniff" ? "sniff" : id === "decayed:storm_debug_straight" ? "straight" : "distracted";
      const count = forceStormDebugMode(mode, ticks, ev.sourceEntity ?? null);
      if (ev.sourceEntity?.isValid?.() && ev.sourceEntity.typeId === "minecraft:player") {
        try { ev.sourceEntity.sendMessage(`[StormDebug] forced ${mode} on ${count} storm(s)`); } catch {}
      }
      return;
    }
    if (id === "decayed:storm_debug_clear") {
      const count = clearStormDebugMode(ev.sourceEntity ?? null);
      if (ev.sourceEntity?.isValid?.() && ev.sourceEntity.typeId === "minecraft:player") {
        try { ev.sourceEntity.sendMessage(`[StormDebug] cleared ${count} storm(s)`); } catch {}
      }
      return;
    }
    if (id === "decayed:storm_debug_overlay") {
      const player = ev.sourceEntity;
      if (!player?.isValid?.() || player.typeId !== "minecraft:player") return;
      const cmd = String(ev.message ?? "").trim().toLowerCase();
      const enabled = hasTag(player, OVERLAY_TAG);
      try {
        if (cmd === "on" || (!cmd && !enabled) || cmd === "toggle" && !enabled) player.addTag(OVERLAY_TAG);
        else if (cmd === "off" || cmd === "toggle") player.removeTag(OVERLAY_TAG);
      } catch {}
      try { player.sendMessage(`[StormDebug] overlay ${hasTag(player, OVERLAY_TAG) ? "ON" : "OFF"}`); } catch {}
      return;
    }
    if (id === "decayed:storm_debug_read") {
      readStormDebug(ev.sourceEntity, false);
      return;
    }
    if (id === "decayed:storm_debug_state" || id === "decayed:storm_debug_dump") {
      readStormDebug(ev.sourceEntity, true);
      return;
    }
    if (id === "decayed:storm_noise_debug") {
      const cmd = String(ev.message ?? "").trim().toLowerCase();
      if (cmd === "on") noiseDebug.enabled = true;
      else if (cmd === "off") noiseDebug.enabled = false;
      else noiseDebug.enabled = !noiseDebug.enabled;
      if (ev.sourceEntity?.isValid?.() && ev.sourceEntity.typeId === "minecraft:player") {
        try { ev.sourceEntity.sendMessage(`§7[StormNoise] debug ${noiseDebug.enabled ? "ON" : "OFF"}`); } catch {}
      }
      return;
    }
    if (id === "decayed:storm_noise_read") {
      const player = ev.sourceEntity;
      if (!player?.isValid?.() || player.typeId !== "minecraft:player") return;
      const self = getPlayerState(player);
      const near = nearestStormInfo(player.dimension, player.location);
      const stormState = near?.state ?? null;
      const interval = passiveIntervalTicks(stormState, self);
      const nextPassive = Math.max(0, interval - (system.currentTick - self.lastPassiveNodeTick));
      const strongCd = Math.max(0, self.lastStrongNodeTick + STRONG_NODE_COOLDOWN_TICKS - system.currentTick);
      const selfMsg = `§7[StormNoise] you noise=${self.noise.toFixed(1)} scent=${self.scent.toFixed(1)} amulet=${self.heldAmulet ? "on" : "off"} last=${self.lastNoiseReason}(${self.lastNoiseDelta >= 0 ? "+" : ""}${self.lastNoiseDelta.toFixed(1)})`;
      const nearMsg = near
        ? `§7[StormNoise] storm mode=${near.state.mode} alert=${near.state.alert.toFixed(2)} strongest=${describeNode(near.state.strongestNode)} tier=${near.state.targetTier} orbit=${near.state.sniffRadius.toFixed(1)}`
        : "§7[StormNoise] no storm nearby";
      const nodeMsg = `§7[StormNoise] passive_int=${(interval / 20).toFixed(1)}s next=${(nextPassive / 20).toFixed(1)}s strong_cd=${(strongCd / 20).toFixed(1)}s decay=-${self.lastDecayAmount.toFixed(2)}`;
      try { player.sendMessage(selfMsg); } catch {}
      try { player.sendMessage(nearMsg); } catch {}
      try { player.sendMessage(nodeMsg); } catch {}
      return;
    }
    const parsed = parseNoiseMessage(ev.message);
    let amount = parsed.amount;
    if (id === "decayed:storm_noise_add") amount = Math.abs(amount);
    if (id === "decayed:storm_noise_sub") amount = -Math.abs(amount);
    if (ev.sourceEntity?.isValid?.()) {
      const owner = ev.sourceEntity.typeId === "minecraft:player" ? ev.sourceEntity : resolveOwner(ev.sourceEntity);
      if (amount > 0) {
        if (owner?.isValid?.() && owner.typeId === "minecraft:player") {
          pushPlayerNoise(owner, owner.location, amount, "script_event", { ttl: 20 * 90 });
        } else {
          pushGlobalNoise(ev.sourceEntity.dimension, ev.sourceEntity.location, amount, "script_event", { ttl: 20 * 90 });
        }
      }
      addNoiseAtLocation(ev.sourceEntity.dimension, ev.sourceEntity.location, amount, parsed.radius);
      return;
    }
    for (const dragon of getManagedStorms()) {
      addNode(dragon.dimension, dragon.location, {
        kind: "scent",
        reason: "global_script_event",
        strength: Math.abs(amount),
        scent: Math.abs(amount) * 0.65,
        noise: Math.abs(amount),
        ttl: 20 * 90,
      });
    }
  });
} catch {}

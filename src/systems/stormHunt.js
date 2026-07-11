import { system, world } from "@minecraft/server";
import { cache } from "../clusters/cache";
import { dimensions } from "../core/world.js";
import { StormAI } from "./stormAI.js";
import { FLIGHT_STYLE_DEFAULTS, resolveTerrainFlight, sampleFlightOffsets } from "./stormHuntFlight.js";
import { STORM_MOTION_OWNER, claimStormMotionOwner, isMainStormBody } from "./stormMotionOwnership.js";

const STORM_REGEN_TICKS = 180;
const STORM_REGEN_AMOUNT = 5;
const TICK_INTERVAL = 1;
const TARGET_REFRESH_TICKS = 8;
const PLAYER_SAMPLE_TICKS = 10;
const NODE_DECAY_TICKS = 20;
const DEBUG_TICKS = 10;
const SNIFF_RADIUS = 4200;
const MERGE_RADIUS = 16;
const MAX_NODES_TOTAL = 10;
const NODE_TTL = 20 * 30;
const LOST_TTL = NODE_TTL;
const FIREWORK_TTL = NODE_TTL;
const SNIFF_START_DISTANCE = 2000;


const TRAVEL_START_DISTANCE = 2200;
const CHASE_TRIGGER_DISTANCE = 30;
const CHASE_TRIGGER_NOISE = 200;
const CHASE_MIN_TICKS = 20 * 15;
const CHASE_TIMEOUT_TICKS = 20 * 60;
const CHASE_RELEASE_DISTANCE = 120;
const CHASE_RELEASE_NOISE = 110;
const CHASE_RELEASE_TICKS = 20 * 6;
const CHASE_COOLDOWN_MIN_TICKS = 20 * 15;
const CHASE_COOLDOWN_MAX_TICKS = 20 * 30;
const CHASE_REACH_DISTANCE = 62;
const CHASE_REACH_ROAM_TICKS = 20 * 10;
const CHASE_ROAM_RADIUS_MIN = 15;
const CHASE_ROAM_RADIUS_MAX = 45;
const CHASE_ROAM_DIR_FLIP_TICKS = 20 * 6;


const GROUP_LINK_DISTANCE = 32;
const SNAP_DISTANCE = 48;
const DISENGAGE_DISTANCE = 14;
const LOST_RADIUS = 120;
const SNIFF_RADIUS_START = 280;
const SNIFF_RADIUS_MIN = 140;
const SNIFF_RADIUS_CAP = 520;
const SNIFF_TIGHTEN_RATE = 0.42;
const SNIFF_EXPAND_RATE = 0.3;
const SNIFF_ORBIT_SPEED = 0.078;
const SNIFF_DRIFT_FAIL_TICKS = 20 * 5;
const FIXATED_RADIUS = 42;
const SLOW_NEAR_DISTANCE = 160;
const MIN_NEAR_SCALE = 0.78;
const AMULET_SCAN_MIN_TICKS = 20;
const AMULET_SCAN_MAX_TICKS = 40;
const HIGH_NOISE_NODE_COOLDOWN_MIN = 20 * 20;
const HIGH_NOISE_NODE_COOLDOWN_MAX = 20 * 40;

const DISTRACTION_MIN_TICKS = 20 * 15;
const DISTRACTION_MAX_TICKS = 20 * 300;
const DISTRACTION_COOLDOWN_MIN = 20 * 430;
const DISTRACTION_COOLDOWN_MAX = 20 * 1120;
const DISTRACT_ROAM_RADIUS_MIN = 10;
const DISTRACT_ROAM_RADIUS_MAX = 30;
const DISTRACT_ROAM_WANDER_MAX = 8;
const SNIFF_RADIUS_INIT_MIN = 70;
const SNIFF_RADIUS_INIT_MAX = 140;
const SNIFF_RADIUS_TARGET_MIN = 10;
const SNIFF_RADIUS_TARGET_MAX = 25;
const SNIFF_COLLAPSE_MIN = 0.08;
const SNIFF_COLLAPSE_MAX = 0.25;
const SNIFF_FLIP_MIN_TICKS = 60;
const SNIFF_FLIP_MAX_TICKS = 160;
const SNIFF_NOISE_INTERVAL = 8;
const SNIFF_REACHED_DIST = 15;
const SNIFF_UPDATE_INTERVAL = 2;
const OVERSHOOT_THRESHOLD = 8;
const OVERSHOOT_CORRECT_TICKS = 28;

const HUNT_RUNTIME_DEFAULTS = Object.freeze({
  enabled: true,
  huntRadius: SNIFF_RADIUS,
  searchDistance: SNIFF_RADIUS,
  targetTimeout: TARGET_REFRESH_TICKS,
  searchInterval: PLAYER_SAMPLE_TICKS,
  maxChaseDistance: TRAVEL_START_DISTANCE,
  targetSwitchChance: 0.15,
  verticalTolerance: 80,
  mode: "aggressive",
  forcedPlayerId: "",
});
const HUNT_RUNTIME = { ...HUNT_RUNTIME_DEFAULTS };
let huntSampleTick = -1;

const OVERLAY_TAG = "storm_debug_overlay";
const AWARENESS_FOG_ID = "decayed:storm_awareness";
const AWARENESS_FOG_LAYER = "decayed_storm_awareness";
const AWARENESS_FOG_RADIUS = 18;
const AWARENESS_FOG_RADIUS_SQ = AWARENESS_FOG_RADIUS * AWARENESS_FOG_RADIUS;
const FIREWORK_ID = "minecraft:fireworks_rocket";
const AMULET_ID = "decayed:amulet";

const SPEED = {
  roam: 0.385,
  sniff: 0.17,
  chase: 0.222,
  travel: 0.63,
  fixated: 0.32,
  lost: 0.39,
  disengage: 0.312,
  distracted: 0.4,
};

const TURN = {
  roam: 0.18,
  sniff: 0.56,
  chase: 0.6,
  travel: 0.24,
  fixated: 0.34,
  lost: 0.24,
  disengage: 0.3,
  distracted: 0.2,
};

const ACCEL = {
  roam: 0.045,
  sniff: 0.092,
  chase: 0.132,
  travel: 0.056,
  fixated: 0.072,
  lost: 0.052,
  disengage: 0.07,
  distracted: 0.05,
};

const NOISE_GAIN = {
  ambient: 0.45,
  break: 4,
  place: 3,
  hit: 5,
  explosion: 22,
  firework: 28,
  mobKill: 8,
  playerDeath: 26,
  manual: 10,
};

const MOTION_STYLE = {
  ...FLIGHT_STYLE_DEFAULTS,
  motionStyleIntensity: 1,
  verticalBreathAmp: 0.3,
  horizontalSwayAmp: 0.8,
  wobbleSpeed: 0.021,
  randomOffsetStrength: 0.095,
  randomOffsetLerp: 0.06,
};

const YAW_STYLE = {
  yawJitterStrength: 0.8,
  yawJitterFrequency: 0.006,
};

const IDLE_DRIFT_STYLE = {
  verticalStep: 0.16,
  horizontalStep: 0.034,
  wobbleStep: 0.02,
  lerp: 1.4,
};

const stormStates = new Map();
const playerStates = new Map();
const scentPools = new Map();
const deathStamp = new Map();
const eventStamp = new Map();
const foggedPlayers = new Set();
const noiseDebug = { enabled: false };
let nodeSeq = 0;
let _managedStormsCache = [];
let _managedStormsTick = -1;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const randRange = (a, b) => a + Math.random() * (b - a);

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
  if (!entity?.isValid || !tag) return false;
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

function getVariant(entity) {
  try {
    return entity.getComponent("minecraft:variant")?.value ?? 0;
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

function isSpectatorPlayer(entity) {
  return entity?.isValid && entity.typeId === "minecraft:player" && isSpectator(entity);
}

function isCreative(player) {
  try {
    return player.getGameMode?.() === "creative";
  } catch {
    return false;
  }
}

function isTargetablePlayer(player, dimId = "") {
  return !!player?.isValid && player.typeId === "minecraft:player" && !isSpectator(player) && (!dimId || player.dimension.id === dimId);
}

function livePlayers() {
  try { return world.getPlayers() || []; } catch { return cache.players || []; }
}

function isManagedStormDragon(dragon) {
  return isMainStormBody(dragon);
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
  return kind === "firework" || kind === "amulet" || kind === "lost" ? kind : "scent";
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
    best.strength = clamp(best.strength + strength * 0.85, 0, 320);
    best.scent = clamp(best.scent + scent * 0.75, 0, 320);
    best.noise = clamp(best.noise + noise * 0.75, 0, 320);
    best.priority = Math.max(best.priority, opts.priority ?? 1);
    best.reason = opts.reason ?? best.reason;
    best.ttl = Math.max(best.ttl, opts.ttl ?? best.ttl);
    best.lastTick = now;
    best.count = Math.min(99, best.count + (opts.count ?? 1));
    if (best.ownerId && opts.ownerId && best.ownerId !== opts.ownerId) best.ownerId = "";
    else if (!best.ownerId) best.ownerId = opts.ownerId ?? "";
    if (best.entityId && opts.entityId && best.entityId !== opts.entityId) best.entityId = "";
    else if (!best.entityId) best.entityId = opts.entityId ?? "";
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
    ttl: opts.ttl ?? NODE_TTL,
  };
  pool.push(node);
  enforceNodeBudget();
  return node;
}

function enforceNodeBudget() {
  const now = system.currentTick;
  const all = [];
  for (const [dimId, pool] of scentPools) {
    for (const node of pool) all.push({ dimId, node });
  }
  if (all.length <= MAX_NODES_TOTAL) return;
  all.sort((a, b) => {
    const sa = nodeBaseScore(a.node, now);
    const sb = nodeBaseScore(b.node, now);
    if (sa !== sb) return sa - sb;
    return a.node.bornTick - b.node.bornTick;
  });
  const removeIds = new Set();
  for (let i = 0; i < all.length - MAX_NODES_TOTAL; i++) removeIds.add(all[i].node.id);
  for (const [dimId, pool] of scentPools) {
    for (let i = pool.length - 1; i >= 0; i--) if (removeIds.has(pool[i].id)) pool.splice(i, 1);
    if (!pool.length) scentPools.delete(dimId);
  }
}

function removePlayerOwnedNodes(ids) {
  if (!ids?.size) return;
  for (const [dimId, pool] of scentPools) {
    for (let i = pool.length - 1; i >= 0; i--) {
      const n = pool[i];
      if (ids.has(n.ownerId) || ids.has(n.entityId)) pool.splice(i, 1);
    }
    if (!pool.length) scentPools.delete(dimId);
  }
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
    hasAmuletAnywhere: false,
    nextAmuletInventoryScan: 0,
    nextRoamNodeTick: 0,
    highNoiseNodeCooldownUntil: 0,
    lastStormDistance: Infinity,
    lastTick: system.currentTick,
  };
  playerStates.set(player.id, st);
  return st;
}

function scanPlayerInventoryForAmulet(player) {
  try {
    const inv = player.getComponent("inventory")?.container;
    if (!inv) return false;
    for (let i = 0; i < inv.size; i++) {
      if (inv.getItem(i)?.typeId === AMULET_ID) return true;
    }
  } catch {}
  return false;
}

function playerHasAmulet(player, st) {
  const now = system.currentTick;
  if (now >= st.nextAmuletInventoryScan) {
    st.hasAmuletAnywhere = scanPlayerInventoryForAmulet(player);
    st.nextAmuletInventoryScan = now + randInt(AMULET_SCAN_MIN_TICKS, AMULET_SCAN_MAX_TICKS);
  }
  st.heldAmulet = st.hasAmuletAnywhere;
  return st.hasAmuletAnywhere;
}

function isAmuletItemEntity(entity) {
  if (!entity?.isValid || entity.typeId !== "minecraft:item") return false;
  try {
    return entity.getComponent("item")?.itemStack?.typeId === AMULET_ID;
  } catch {
    return false;
  }
}

function resolveOwner(entity) {
  if (!entity?.isValid) return null;
  if (entity.typeId === "minecraft:player") return entity;
  try {
    const proj = entity.getComponent("minecraft:projectile") ?? entity.getComponent("projectile");
    const owner = proj?.owner;
    if (owner?.isValid && owner.typeId === "minecraft:player") return owner;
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

function scanManagedStorms() {
  const out = [];
  const seen = new Set();
  for (const dim of dimensions()) {
    if (!dim?.id) continue;
    try {
      for (const dragon of dim.getEntities({ type: "minecraft:ender_dragon" })) {
        if (!isManagedStormDragon(dragon) || seen.has(dragon.id)) continue;
        seen.add(dragon.id);
        out.push(dragon);
      }
    } catch {}
  }
  return out;
}

function getManagedStorms() {
  const tick = system.currentTick;
  if (tick === _managedStormsTick) return _managedStormsCache;
  const out = scanManagedStorms();
  _managedStormsCache = out;
  _managedStormsTick = tick;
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
  if (player?.isValid && player.typeId === "minecraft:player") {
    try { player.sendMessage(msg); } catch {}
    return;
  }
  for (const p of cache.players || []) {
    if (!p?.isValid || p.dimension.id !== dimension.id) continue;
    if (distSqXZ(p.location, location) > 120 * 120) continue;
    try { p.sendMessage(msg); } catch {}
  }
}

function pushPlayerNoise(player, loc, amount, reason, opts = {}) {
  if (!player?.isValid || isSpectator(player)) return;
  const st = getPlayerState(player);
  const now = system.currentTick;
  st.noise = clamp(st.noise + amount, 0, 220);
  st.scent = clamp(st.scent + amount * 0.2, 0, 220);
  addNode(player.dimension, loc ?? player.location, {
    kind: opts.kind ?? "scent",
    reason,
    ownerId: player.id,
    entityId: player.id,
    strength: amount * 1.1 + st.noise * 0.45 + 2,
    scent: amount * 0.65 + st.scent * 0.2,
    noise: amount + st.noise * 0.25,
    priority: opts.priority ?? 1,
    ttl: opts.ttl ?? NODE_TTL,
    mergeRadius: opts.mergeRadius,
  });
  if (st.noise >= CHASE_TRIGGER_NOISE && now >= st.highNoiseNodeCooldownUntil) {
    addNode(player.dimension, loc ?? player.location, {
      kind: "scent",
      reason: "high_noise_pulse",
      ownerId: player.id,
      entityId: player.id,
      strength: 130 + st.noise * 0.35,
      scent: 90 + st.scent * 0.4,
      noise: st.noise,
      priority: 2.5,
      ttl: NODE_TTL,
      mergeRadius: 8,
    });
    st.highNoiseNodeCooldownUntil = now + randInt(HIGH_NOISE_NODE_COOLDOWN_MIN, HIGH_NOISE_NODE_COOLDOWN_MAX);
  }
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
    ttl: opts.ttl ?? NODE_TTL,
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
    node.strength = clamp(node.strength + amount * 0.25 * falloff, 0, 320);
    node.noise = clamp(node.noise + amount * 0.35 * falloff, 0, 320);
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
  for (const player of livePlayers()) {
    if (!isTargetablePlayer(player, dimId) || player.id !== id) continue;
    return player;
  }
  return null;
}

function findEntityForNode(node, dimensionId, anchor) {
  if (!node) return null;
  if (node.ownerId) {
    const player = findPlayerById(node.ownerId, dimensionId);
    if (isTargetablePlayer(player, dimensionId)) return player;
  }
  let best = null;
  let bestD2 = SNAP_DISTANCE * SNAP_DISTANCE;
  for (const player of livePlayers()) {
    if (!isTargetablePlayer(player, dimensionId)) continue;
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
  const rot = dragon.getRotation();
  st = {
    seedA: hash01(`${dragon.id}_a`),
    seedB: hash01(`${dragon.id}_b`),
    motionX: 0,
    motionY: 0,
    motionZ: 0,
    idleX: 0,
    idleY: 0,
    idleZ: 0,
    motionOwner: "",
    randOffsetX: 0,
    randOffsetZ: 0,
    lastYaw: rot?.y ?? 0,
    mode: "roam",
    modeReason: "init",
    orbitRadius: SNIFF_RADIUS_START,
    orbitState: "TIGHTENING",
    orbitDir: hash01(`${dragon.id}_orbit`) > 0.5 ? 1 : -1,
    orbitAngle: hash01(`${dragon.id}_orbit_angle`) * Math.PI * 2,
    sniffAngle: hash01(`${dragon.id}_sniff_angle`) * Math.PI * 2,
    sniffRadius: SNIFF_RADIUS_INIT_MIN + hash01(`${dragon.id}_sniff_r`) * (SNIFF_RADIUS_INIT_MAX - SNIFF_RADIUS_INIT_MIN),
    sniffRadiusTarget: SNIFF_RADIUS_TARGET_MIN + hash01(`${dragon.id}_sniff_rt`) * (SNIFF_RADIUS_TARGET_MAX - SNIFF_RADIUS_TARGET_MIN),
    sniffCollapseSpeed: SNIFF_COLLAPSE_MIN + hash01(`${dragon.id}_sniff_cs`) * (SNIFF_COLLAPSE_MAX - SNIFF_COLLAPSE_MIN),
    sniffDir: hash01(`${dragon.id}_sniff_dir`) > 0.5 ? 1 : -1,
    sniffSeed: hash01(`${dragon.id}_sniff_seed`),
    sniffStartTick: 0,
    sniffFlipTick: 0,
    sniffNoiseTick: -99999,
    sniffNoiseX: 0,
    sniffNoiseZ: 0,
    sniffMoveX: 0,
    sniffMoveZ: 0,
    orbitCenterKey: "",
    lastSniffNodeDist: Infinity,
    sniffDriftTicks: 0,
    nextOrbitFlip: 0,
    pauseUntil: 0,
    nextPauseTick: 0,
    nextTargetTick: 0,
    nextAmuletScan: 0,
    target: null,
    targetNodeId: "",
    targetWhy: "",
    targetNoise: 0,
    strongestNode: null,
    strongestNodeScore: 0,
    confidence: 0.2,
    alert: 0.15,
    frustration: 0,
    chaseActive: false,
    chaseStartTick: 0,
    chaseUntil: 0,
    chaseLowNoiseTicks: 0,
    chaseReachedTick: 0,
    chaseRoamActive: false,
    chaseRoamAngle: hash01(`${dragon.id}_chase_roam_angle`) * Math.PI * 2,
    chaseRoamRadius: CHASE_ROAM_RADIUS_MIN + hash01(`${dragon.id}_chase_roam_radius`) * (CHASE_ROAM_RADIUS_MAX - CHASE_ROAM_RADIUS_MIN),
    chaseRoamSeed: hash01(`${dragon.id}_chase_roam_seed`),
    chaseCooldownUntil: 0,
    forcedCalmUntil: 0,
    distractionUntil: 0,
    distractionCooldownUntil: 0,
    nextDistractionRoll: 0,
    distractRoamAngle: hash01(`${dragon.id}_distract_angle`) * Math.PI * 2,
    distractRoamRadius: DISTRACT_ROAM_RADIUS_MIN + hash01(`${dragon.id}_distract_radius`) * 36,
    distractRoamDir: hash01(`${dragon.id}_distract_dir`) > 0.5 ? 1 : -1,
    distractRoamWobbleSeed: hash01(`${dragon.id}_distract_seed`),
    lastDistToAnchor: Infinity,
    overshootCorrectUntil: 0,
    amuletActive: false,
    netherLost: false,
    lostUntil: 0,
    lostAnchor: null,
    lostOwnerId: "",
    lostReason: "",
    lastAnchor: copyLoc(dragon.location),
    debugMode: "",
    debugUntil: 0,
  };
  stormStates.set(dragon.id, st);
  return st;
}

function computeOrganicVector(dragon, state, tick) {
  const t = tick * 0.005;
  const waveX = Math.sin(t * 3.7 + state.seedA * Math.PI * 2) * 0.55;
  const waveZ = Math.cos(t * 3.1 + state.seedB * Math.PI * 2) * 0.55;
  const waveX2 = Math.sin(t * 1.8 + state.seedB * Math.PI * 2) * 0.35;
  const waveZ2 = Math.cos(t * 2.2 + state.seedA * Math.PI * 2) * 0.35;
  return normalize2(waveX + waveX2, waveZ + waveZ2);
}

function sampleIdleDrift(dragon, state, tick, phase = "normal") {
  const s = IDLE_DRIFT_STYLE;
  const variant = getVariant(dragon);
  const horizontal = variant >= 10 && variant < 16;
  const big = phase === "devour" ? 1.35 : phase === "huge" ? 1.18 : phase === "commanded" ? 0.72 : 1;
  const phaseA = state.seedA * Math.PI * 2;
  const phaseB = state.seedB * Math.PI * 2;
  const yWave = Math.sin(tick * 0.018 + phaseA) * 0.62 + Math.sin(tick * 0.007 + phaseB) * 0.38;
  const xWave = horizontal ? Math.sin(tick * 0.011 + phaseB) * 0.7 + Math.cos(tick * 0.004 + phaseA) * 0.3 : 0;
  const zWave = horizontal ? Math.cos(tick * 0.01 + phaseA) * 0.64 + Math.sin(tick * 0.005 + phaseB) * 0.36 : 0;
  const wobX = (Math.sin(tick * 0.043 + phaseA) * 0.5 + Math.sin(tick * 0.019 + phaseB) * 0.5) * s.wobbleStep;
  const wobZ = (Math.cos(tick * 0.039 + phaseB) * 0.5 + Math.cos(tick * 0.017 + phaseA) * 0.5) * s.wobbleStep;
  state.idleX = lerp(state.idleX, (xWave * s.horizontalStep + wobX) * big, s.lerp);
  state.idleY = lerp(state.idleY, yWave * s.verticalStep * big, s.lerp);
  state.idleZ = lerp(state.idleZ, (zWave * s.horizontalStep + wobZ) * big, s.lerp);
  return { x: state.idleX, y: state.idleY, z: state.idleZ };
}

function nearestPlayerDistance(dragon) {
  let best = Infinity;
  for (const player of livePlayers()) {
    if (!player?.isValid || isSpectator(player) || player.dimension.id !== dragon.dimension.id) continue;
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

function updateOvershootCorrection(state, dist, tick) {
  if (!Number.isFinite(state.lastDistToAnchor) || state.lastDistToAnchor === Infinity) {
    state.lastDistToAnchor = dist;
    return;
  }
  if (dist > state.lastDistToAnchor + OVERSHOOT_THRESHOLD) {
    state.overshootCorrectUntil = Math.max(state.overshootCorrectUntil, tick + OVERSHOOT_CORRECT_TICKS);
  }
  state.lastDistToAnchor = dist;
}

function computeFlowDir(loc, state, tick, scale = 0.0115) {
  const ang = Math.sin((loc.x + loc.z) * scale + tick * 0.004 + state.seedA * 9) * Math.PI * 0.95 + Math.sin(tick * 0.003 + state.seedB * 11) * 0.45;
  return { x: Math.cos(ang), z: Math.sin(ang) };
}

function computeOrganicPathDir(loc, anchor, toTarget, dist, state, tick, organic, flight, mode, sideMul = 0.3, randomMul = 1, directAdd = 0) {
  const farBlend = clamp(dist / 500, 0.1, 0.8);
  const curveAmp = clamp(0.06 + farBlend * 0.4, 0.06, 0.54);
  const curveAng = Math.sin(tick * 0.014 + state.seedA * 12 + dist * 0.003) * curveAmp;
  const curved = rotate2(toTarget.x, toTarget.z, curveAng * (state.orbitDir || 1));
  const side = normalize2(-toTarget.z, toTarget.x);
  const midX = (loc.x + anchor.x) * 0.5;
  const midZ = (loc.z + anchor.z) * 0.5;
  const midNoise = Math.sin((midX + midZ) * 0.015 + tick * 0.003 + state.seedB * 4);
  const midShift = clamp(dist * 0.18, 5, 44) * midNoise;
  const midTarget = { x: midX + side.x * midShift, z: midZ + side.z * midShift };
  const midDir = normalize2(midTarget.x - loc.x, midTarget.z - loc.z);
  const flow = computeFlowDir(loc, state, tick);
  let directW = 1 - farBlend + directAdd;
  let organicW = farBlend;
  if (state.overshootCorrectUntil > tick) {
    directW += 0.5;
    organicW *= 0.45;
  }
  const close = clamp(1 - dist / 160, 0, 1);
  directW += close * 0.48;
  organicW *= 1 - close * 0.65;
  const midW = dist > 90 ? 0.68 : 0.18;
  const x = toTarget.x * directW
    + curved.x * organicW * 0.52
    + midDir.x * organicW * midW
    + flow.x * organicW * 0.62
    + organic.x * 0.06
    + flight.swayX * sideMul
    + flight.randomX * randomMul;
  const z = toTarget.z * directW
    + curved.z * organicW * 0.52
    + midDir.z * organicW * midW
    + flow.z * organicW * 0.62
    + organic.z * 0.06
    + flight.swayZ * sideMul
    + flight.randomZ * randomMul;
  return normalize2(x, z);
}

function weightedNodePick(dragon, state) {
  const now = system.currentTick;
  const pool = scentPools.get(dragon.dimension.id) ?? [];
  if (!pool.length) return null;
  const huntRadiusSq = Math.max(1, HUNT_RUNTIME.huntRadius) ** 2;
  const candidates = [];
  for (const node of pool) {
    if (node.kind === "amulet") continue;
    const age = now - node.lastTick;
    if (age > node.ttl) continue;
    const d2 = distSqXZ(dragon.location, node);
    if (d2 > huntRadiusSq) continue;
    if (Math.abs((node.y ?? dragon.location.y) - dragon.location.y) > HUNT_RUNTIME.verticalTolerance) continue;
    const dist = Math.sqrt(d2);
    const freshness = clamp(1 - age / Math.max(1, node.ttl), 0, 1);
    const continuity = state.targetNodeId && state.targetNodeId === node.id ? 1.3 : 1;
    const ownerBoost = node.ownerId && findPlayerById(node.ownerId, dragon.dimension.id) ? 1.1 : 1;
    const kindBoost = node.kind === "firework" ? 1.18 : node.kind === "lost" ? 0.88 : 1;
    const weight = (nodeBaseScore(node, now) * freshness * continuity * ownerBoost * kindBoost) / (dist + 1);
    if (weight <= 0.1) continue;
    const cand = { node, weight, dist };
    candidates.push(cand);
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.weight - a.weight);
  const best = candidates[0];
  const current = state.targetNodeId ? candidates.find((c) => c.node.id === state.targetNodeId) : null;
  if (current && current.weight >= best.weight * 0.82) {
    return { chosen: current, strongest: candidates[0] };
  }
  return { chosen: best, strongest: best };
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

function resolveDroppedAmuletTarget(dragon, state, now) {
  if (now < state.nextAmuletScan && state.target?.kind === "amulet_item" && state.target.entity?.isValid) return state.target;
  state.nextAmuletScan = now + randInt(AMULET_SCAN_MIN_TICKS, AMULET_SCAN_MAX_TICKS);
  let bestItem = null;
  let bestD2 = Infinity;
  try {
    const items = dragon.dimension.getEntities({ type: "minecraft:item", location: dragon.location, maxDistance: Math.min(HUNT_RUNTIME.searchDistance, 4096) });
    for (const item of items) {
      if (!isAmuletItemEntity(item)) continue;
      const d2 = distSqXZ(dragon.location, item.location);
      if (d2 > bestD2) continue;
      bestD2 = d2;
      bestItem = item;
    }
  } catch {}
  if (!bestItem) return null;
  addNode(dragon.dimension, bestItem.location, {
    kind: "amulet",
    reason: "amulet_drop",
    entityId: bestItem.id,
    strength: 120,
    scent: 100,
    noise: 220,
    priority: 3,
    ttl: NODE_TTL,
    mergeRadius: 18,
  });
  return {
    kind: "amulet_item",
    targetType: "AMULET_ITEM",
    reason: "amulet_override_drop",
    why: "dropped amulet override",
    anchor: copyLoc(bestItem.location),
    entity: bestItem,
    entityId: bestItem.id,
    aggressive: true,
    noise: CHASE_TRIGGER_NOISE,
  };
}

function resolveAmuletHolderTarget(dragon) {
  let best = null;
  let bestD2 = Infinity;
  let bestNoise = -1;
  for (const player of livePlayers()) {
    if (!isTargetablePlayer(player, dragon.dimension.id)) continue;
    const st = getPlayerState(player);
    if (!playerHasAmulet(player, st)) continue;
    const d2 = distSqXZ(dragon.location, player.location);
    const noise = st.noise;
    if (d2 < bestD2 - 1 || (Math.abs(d2 - bestD2) <= 16 && noise > bestNoise)) {
      best = { player, st };
      bestD2 = d2;
      bestNoise = noise;
    }
  }
  if (!best) return null;
  return {
    kind: "amulet_player",
    targetType: "AMULET_PLAYER",
    reason: "amulet_override_holder",
    why: "closest inventory amulet holder",
    anchor: copyLoc(best.player.location),
    entity: best.player,
    ownerId: best.player.id,
    entityId: best.player.id,
    aggressive: true,
    noise: Math.max(CHASE_TRIGGER_NOISE, best.st.noise),
  };
}

function resolveGroupTarget(dragon) {
  const members = [];
  for (const player of livePlayers()) {
    if (!isTargetablePlayer(player, dragon.dimension.id)) continue;
    const st = getPlayerState(player);
    members.push({ player, st, loc: player.location });
  }
  if (!members.length) return null;
  const used = new Array(members.length).fill(false);
  const maxLinkSq = GROUP_LINK_DISTANCE * GROUP_LINK_DISTANCE;
  let best = null;
  for (let i = 0; i < members.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const queue = [i];
    let count = 0;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let groupNoise = 0;
    while (queue.length) {
      const idx = queue.pop();
      const m = members[idx];
      count++;
      sx += m.loc.x;
      sy += m.loc.y;
      sz += m.loc.z;
      groupNoise = Math.max(groupNoise, m.st.noise);
      for (let j = 0; j < members.length; j++) {
        if (used[j]) continue;
        if (distSqXZ(m.loc, members[j].loc) > maxLinkSq) continue;
        used[j] = true;
        queue.push(j);
      }
    }
    const centroid = { x: sx / count, y: sy / count, z: sz / count };
    const dist = Math.sqrt(distSqXZ(dragon.location, centroid));
    const score = (count * count) / (dist + 1);
    if (!best || score > best.score || (score === best.score && dist < best.dist)) {
      best = { centroid, dist, score, size: count, noise: groupNoise };
    }
  }
  if (!best) return null;
  return {
    kind: "group",
    targetType: "GROUP",
    reason: "largest_closest_group",
    why: `cluster size=${best.size} score=${best.score.toFixed(3)}`,
    anchor: best.centroid,
    aggressive: best.noise >= CHASE_TRIGGER_NOISE,
    noise: best.noise,
    groupSize: best.size,
  };
}

function resolveNodeTarget(dragon, state, picked) {
  if (!picked?.chosen) return null;
  const node = picked.chosen.node;
  const anchor = { x: node.x, y: node.y, z: node.z };
  const entity = findEntityForNode(node, dragon.dimension.id, anchor);
  const noise = entity?.isValid && entity.typeId === "minecraft:player"
    ? Math.max(node.noise ?? 0, getPlayerState(entity).noise)
    : node.noise ?? 0;
  return {
    kind: entity ? "player" : "node",
    targetType: entity ? "NODE_PLAYER" : "NODE",
    reason: node.reason,
    why: `strongest node ${node.reason}`,
    anchor: entity ? copyLoc(entity.location) : anchor,
    entity,
    ownerId: node.ownerId,
    entityId: entity?.id ?? node.entityId,
    node,
    aggressive: false,
    noise,
    weight: picked.chosen.weight,
  };
}

function resolveLostTarget(state) {
  if (!state.netherLost || !state.lostAnchor || system.currentTick > state.lostUntil) return null;
  return {
    kind: "lost",
    targetType: "NODE",
    reason: state.lostReason || "lost_target",
    why: "target changed dimension",
    anchor: copyLoc(state.lostAnchor),
    aggressive: false,
    noise: 0,
  };
}

function resolveForcedPlayerTarget(dragon) {
  const forcedId = HUNT_RUNTIME.forcedPlayerId;
  if (!forcedId) return null;
  const player = findPlayerById(forcedId, dragon.dimension.id);
  if (!isTargetablePlayer(player, dragon.dimension.id)) return null;
  const st = getPlayerState(player);
  return {
    kind: "player",
    targetType: "FORCED_PLAYER",
    reason: "forced_player",
    why: "command override",
    anchor: copyLoc(player.location),
    entity: player,
    ownerId: player.id,
    entityId: player.id,
    aggressive: st.noise >= CHASE_TRIGGER_NOISE,
    noise: Math.max(st.noise, CHASE_TRIGGER_NOISE),
  };
}

function resolveStormTarget(dragon, state) {
  const now = system.currentTick;
  if (!HUNT_RUNTIME.enabled) {
    state.target = null;
    state.targetNodeId = "";
    state.targetWhy = "hunt_disabled";
    state.targetNoise = 0;
    return null;
  }
  const forcedTarget = resolveForcedPlayerTarget(dragon);
  if (forcedTarget) {
    state.strongestNode = null;
    state.strongestNodeScore = 0;
    state.amuletActive = false;
    state.netherLost = false;
    state.target = forcedTarget;
    state.targetNoise = forcedTarget.noise ?? 0;
    state.targetNodeId = "";
    state.targetWhy = forcedTarget.why ?? forcedTarget.reason;
    state.lastAnchor = copyLoc(forcedTarget.anchor);
    state.nextTargetTick = now + Math.max(1, HUNT_RUNTIME.targetTimeout);
    return forcedTarget;
  }
  if (isSpectatorPlayer(state.target?.entity)) {
    state.target = null;
    state.nextTargetTick = 0;
  }
  if (state.target?.entity?.isValid && state.target.entity.typeId === "minecraft:player" && state.target.entity.dimension.id !== dragon.dimension.id) {
    markLost(dragon, state, state.lastAnchor ?? state.target.anchor, state.target.entity.id, "nether_lost");
    state.target = null;
    state.nextTargetTick = 0;
  }
  const strongest = weightedNodePick(dragon, state);
  if (now < state.nextTargetTick && state.target) {
    if (state.target.kind === "amulet_item" && !state.target.entity?.isValid) state.nextTargetTick = 0;
    else {
      const strongChanged = strongest?.chosen?.node?.id && strongest.chosen.node.id !== state.targetNodeId;
      const currentWeight = state.target.weight ?? 0.1;
      const profile = getHuntModeProfile();
      const switchChance = clamp(HUNT_RUNTIME.targetSwitchChance * profile.switchChance, 0, 1);
      const canBreakLock = !state.amuletActive && strongChanged && (strongest.chosen.weight > currentWeight * 1.2 || Math.random() < switchChance);
      if (!canBreakLock) return state.target;
    }
  }
  state.strongestNode = strongest?.strongest?.node ?? null;
  state.strongestNodeScore = strongest?.strongest?.weight ?? 0;
  let target = resolveDroppedAmuletTarget(dragon, state, now);
  if (!target) target = resolveAmuletHolderTarget(dragon);
  state.amuletActive = !!target;
  if (!target) target = resolveGroupTarget(dragon);
  if (!target) target = resolveLostTarget(state);
  if (!target) target = resolveNodeTarget(dragon, state, strongest);
  if (!target) {
    state.amuletActive = false;
    state.target = null;
    state.targetNodeId = "";
    state.targetWhy = "none";
    state.targetNoise = 0;
    state.nextTargetTick = now + Math.max(1, HUNT_RUNTIME.targetTimeout);
    return null;
  }
  if (target.entity?.isValid && target.entity.dimension.id !== dragon.dimension.id) {
    markLost(dragon, state, state.lastAnchor ?? target.anchor, target.entity.id, "nether_lost");
    target = resolveLostTarget(state);
  }
  if (isSpectatorPlayer(target?.entity)) {
    state.amuletActive = false;
    state.target = null;
    state.targetNodeId = "";
    state.targetWhy = "spectator_ignored";
    state.targetNoise = 0;
    state.nextTargetTick = now + Math.max(1, HUNT_RUNTIME.targetTimeout);
    return null;
  }
  state.amuletActive = target?.kind === "amulet_item" || target?.kind === "amulet_player";
  state.netherLost = target.kind === "lost";
  state.target = target;
  state.targetNoise = target.noise ?? 0;
  state.targetNodeId = target.node?.id ?? "";
  state.targetWhy = target.why ?? target.reason;
  state.lastAnchor = copyLoc(target.anchor);
  state.nextTargetTick = now + Math.max(1, HUNT_RUNTIME.targetTimeout);
  return target;
}

function nearestTrackedNodeCount(dimId) {
  return (scentPools.get(dimId) ?? []).length;
}

function describeNode(node) {
  if (!node) return "none";
  return `${node.reason}@${Math.floor(node.strength)} age=${Math.floor((system.currentTick - node.lastTick) / 20)}s`;
}

function debugTargetType(target) {
  if (!target) return "NONE";
  return target.targetType ?? target.kind?.toUpperCase?.() ?? "NODE";
}

function describeStormAiMode(storm) {
  const action = storm?.getDynamicProperty?.("q_last_action");
  if (action === 0) return "aggressive";
  if (action === 1) return "defensive";
  if (action === 2) return "siege";
  return "none";
}

function nearestManagedStormForPlayer(player) {
  if (!player?.isValid || player.typeId !== "minecraft:player") return null;
  const storms = getManagedStorms().filter((s) => s.dimension.id === player.dimension.id);
  if (!storms.length) return null;
  storms.sort((a, b) => distSqXZ(a.location, player.location) - distSqXZ(b.location, player.location));
  return storms[0] ?? null;
}

function buildStormHuntSnapshot(storm) {
  if (!storm?.isValid) return null;
  const st = getStormState(storm);
  const target = st.target;
  const mode = st.mode;
  const aiMode = describeStormAiMode(storm);
  const targetPos = target?.anchor ? copyLoc(target.anchor) : null;
  const targetDist = targetPos ? Math.sqrt(distSq3(storm.location, targetPos)) : -1;
  return {
    storm,
    state: st,
    target,
    mode,
    aiMode,
    stormPos: copyLoc(storm.location),
    targetPos,
    targetDist,
    huntRuntime: { ...HUNT_RUNTIME },
    chaseRemaining: mode === "chase" ? Math.max(0, Math.min(st.chaseUntil - system.currentTick, st.chaseStartTick + CHASE_TIMEOUT_TICKS - system.currentTick)) : 0,
  };
}

export function getStormHuntSnapshot(source = null) {
  const storm = source?.isValid && source.typeId !== "minecraft:player" ? source : nearestManagedStormForPlayer(source) ?? (getManagedStorms()[0] ?? null);
  return storm ? buildStormHuntSnapshot(storm) : null;
}

export function scanStormHuntTargets(source = null) {
  const snapshot = getStormHuntSnapshot(source);
  if (!snapshot) return null;
  const storm = snapshot.storm;
  const dimId = storm.dimension.id;
  const loc = storm.location;
  const profile = getHuntModeProfile();
  const players = [];
  for (const player of cache.players || []) {
    const valid = isTargetablePlayer(player, dimId);
    const st = player?.isValid ? getPlayerState(player) : null;
    const dist = player?.isValid ? Math.sqrt(distSq3(loc, player.location)) : Infinity;
    const noise = st?.noise ?? 0;
    const hasAmulet = st ? playerHasAmulet(player, st) : false;
    const reasons = [];
    if (!player?.isValid) reasons.push("invalid");
    else {
      if (player.dimension.id !== dimId) reasons.push("wrong_dimension");
      if (isSpectator(player)) reasons.push("spectator");
      if (dist > HUNT_RUNTIME.searchDistance) reasons.push("outside_search_distance");
      if (Math.abs(player.location.y - loc.y) > HUNT_RUNTIME.verticalTolerance) reasons.push("outside_vertical_tolerance");
      if (!reasons.length) reasons.push(valid ? "accepted" : "rejected");
    }
    players.push({
      id: player?.id ?? "unknown",
      name: player?.name ?? "unknown",
      distance: Number.isFinite(dist) ? Math.floor(dist) : -1,
      noise: Math.floor(noise),
      amulet: hasAmulet,
      valid,
      accepted: valid && reasons.length === 1 && reasons[0] === "accepted",
      reasons,
    });
  }
  const nodes = [];
  const pool = scentPools.get(dimId) ?? [];
  for (const node of pool) {
    const dist = Math.sqrt(distSqXZ(loc, node));
    const vertical = Math.abs((node.y ?? loc.y) - loc.y);
    const reasons = [];
    if (node.kind === "amulet") reasons.push("amulet_node");
    if (dist > HUNT_RUNTIME.huntRadius) reasons.push("outside_hunt_radius");
    if (vertical > HUNT_RUNTIME.verticalTolerance) reasons.push("outside_vertical_tolerance");
    if (node.kind === "lost" && snapshot.state.netherLost) reasons.push("lost_target");
    nodes.push({
      id: node.id,
      kind: node.kind,
      reason: node.reason,
      distance: Math.floor(dist),
      vertical: Math.floor(vertical),
      noise: Math.floor(node.noise ?? 0),
      strength: Math.floor(node.strength ?? 0),
      accepted: !reasons.length || reasons.includes("lost_target"),
      reasons,
    });
  }
  nodes.sort((a, b) => a.distance - b.distance);
  return {
    snapshot,
    profile,
    players,
    nodes,
  };
}

export function setStormHuntSetting(key, value) {
  const k = String(key ?? "").trim();
  if (!k) return false;
  const boolish = (v) => v === true || v === "true" || v === "on" || v === 1 || v === "1";
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  if (k === "enabled") HUNT_RUNTIME.enabled = boolish(value);
  else if (k === "hunt_radius") { const n = num(value); if (n === null) return false; HUNT_RUNTIME.huntRadius = Math.max(1, n); }
  else if (k === "search_distance") { const n = num(value); if (n === null) return false; HUNT_RUNTIME.searchDistance = Math.max(1, n); }
  else if (k === "target_timeout") { const n = num(value); if (n === null) return false; HUNT_RUNTIME.targetTimeout = Math.max(1, Math.floor(n)); }
  else if (k === "search_interval") { const n = num(value); if (n === null) return false; HUNT_RUNTIME.searchInterval = Math.max(1, Math.floor(n)); }
  else if (k === "max_chase_distance") { const n = num(value); if (n === null) return false; HUNT_RUNTIME.maxChaseDistance = Math.max(1, n); }
  else if (k === "target_switch_chance") { const n = num(value); if (n === null) return false; HUNT_RUNTIME.targetSwitchChance = clamp(n, 0, 1); }
  else if (k === "vertical_tolerance") { const n = num(value); if (n === null) return false; HUNT_RUNTIME.verticalTolerance = Math.max(0, n); }
  else if (k === "mode") {
    const mode = String(value ?? "").toLowerCase();
    if (!["aggressive", "defensive", "siege"].includes(mode)) return false;
    HUNT_RUNTIME.mode = mode;
  } else if (k === "forced_player") {
    HUNT_RUNTIME.forcedPlayerId = String(value ?? "").trim();
  } else return false;
  return true;
}

export function forceStormHuntAcquire() {
  let count = 0;
  for (const storm of getManagedStorms()) {
    if (!storm?.isValid) continue;
    const st = getStormState(storm);
    st.nextTargetTick = 0;
    st.target = null;
    st.targetNodeId = "";
    st.targetWhy = "force_acquire";
    st.targetNoise = 0;
    count++;
  }
  return count;
}

export function resetStormHuntRuntime() {
  Object.assign(HUNT_RUNTIME, HUNT_RUNTIME_DEFAULTS);
  stormStates.clear();
  playerStates.clear();
  scentPools.clear();
  deathStamp.clear();
  eventStamp.clear();
  foggedPlayers.clear();
  huntSampleTick = -1;
}

export function readStormDebug(player, dump = false) {
  if (!player?.isValid || player.typeId !== "minecraft:player") return;
  const storm = nearestManagedStormForPlayer(player);
  if (!storm) {
    try { player.sendMessage("[StormDebug] no storms in this dimension"); } catch {}
    return;
  }
  const snap = buildStormHuntSnapshot(storm);
  const st = snap.state;
  const target = st.target;
  const pos = target?.anchor ? `${Math.floor(target.anchor.x)} ${Math.floor(target.anchor.y)} ${Math.floor(target.anchor.z)}` : "none";
  const dist = target?.anchor ? Math.floor(Math.sqrt(distSq3(storm.location, target.anchor))) : -1;
  const now = system.currentTick;
  const chaseRemain = st.mode === "chase"
    ? Math.max(0, Math.min(st.chaseUntil - now, st.chaseStartTick + CHASE_TIMEOUT_TICKS - now))
    : 0;
  if (!dump) {
    try {
      player.sendMessage(`[StormDebug] ${storm.id.slice(0, 8)} mode=${st.mode} ai=${describeStormAiMode(storm)} target=${debugTargetType(target)} dist=${dist} noise=${Math.floor(st.targetNoise)} amulet=${st.amuletActive ? "true" : "false"} nodes=${nearestTrackedNodeCount(storm.dimension.id)}`);
    } catch {}
    return;
  }
  const lines = [
    `[StormDebug] ${storm.id.slice(0, 8)}`,
    `mode=${st.mode} ai=${describeStormAiMode(storm)} target=${debugTargetType(target)} why=${st.targetWhy || "none"}`,
    `storm_pos=${Math.floor(storm.location.x)} ${Math.floor(storm.location.y)} ${Math.floor(storm.location.z)}`,
    `target_pos=${pos} dist=${dist}`,
    `noise=${Math.floor(st.targetNoise)} amulet=${st.amuletActive ? "true" : "false"} nodes=${nearestTrackedNodeCount(storm.dimension.id)}`,
    `orbit=${Math.floor(st.orbitRadius)} min=${SNIFF_RADIUS_MIN} state=${st.orbitState}`,
    `chase_remaining=${Math.max(0, Math.floor(chaseRemain / 20))}s cooldown=${Math.max(0, Math.floor((st.chaseCooldownUntil - now) / 20))}s`,
    `strongest=${describeNode(st.strongestNode)} mode_reason=${st.modeReason || "none"}`,
    `hunt=${HUNT_RUNTIME.enabled ? "on" : "off"} mode=${HUNT_RUNTIME.mode} radius=${Math.floor(HUNT_RUNTIME.huntRadius)} search=${Math.floor(HUNT_RUNTIME.searchDistance)} timeout=${Math.floor(HUNT_RUNTIME.targetTimeout)} interval=${Math.floor(HUNT_RUNTIME.searchInterval)}`,
  ];
  const fd = st.flightDebug ?? st.flight?.debug;
  if (fd) lines.push(`flight_ground=${Math.floor(fd.groundY)} clearance=${Math.floor(fd.actualClearance)}/${Math.floor(fd.clearance)} desired_y=${Math.floor(fd.y ?? fd.targetY)} profile=${fd.profile || "none"} emergency=${fd.emergency ? "true" : "false"}`);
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
  if (!sourceEntity?.isValid) return storms;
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

export function forceStormDebugMode(mode, ticks, sourceEntity = null) {
  const storms = getDebugStormCandidates(sourceEntity);
  const until = system.currentTick + ticks;
  for (const storm of storms) {
    const st = getStormState(storm);
    st.debugMode = mode;
    st.debugUntil = until;
  }
  return storms.length;
}

export function clearStormDebugMode(sourceEntity = null) {
  const storms = getDebugStormCandidates(sourceEntity);
  for (const storm of storms) {
    const st = getStormState(storm);
    st.debugMode = "";
    st.debugUntil = 0;
  }
  return storms.length;
}

export function setStormDebugOverlay(player, enabled = true) {
  if (!player?.isValid || player.typeId !== "minecraft:player") return false;
  try {
    if (enabled) player.addTag(OVERLAY_TAG);
    else player.removeTag(OVERLAY_TAG);
  } catch {}
  return hasTag(player, OVERLAY_TAG);
}

function overlayLine(storm, st) {
  const target = st.target;
  const dist = target?.anchor ? Math.floor(Math.sqrt(distSq3(storm.location, target.anchor))) : -1;
  const parts = [
    `M:${st.mode.toUpperCase()}`,
    `T:${debugTargetType(target)}`,
    `D:${dist >= 0 ? dist : "--"}`,
    `N:${Math.floor(st.targetNoise)}`,
    `A:${st.amuletActive ? "true" : "false"}`,
    `Nodes:${nearestTrackedNodeCount(storm.dimension.id)}`,
  ];
  if (st.mode === "sniff") parts.push(`R:${Math.floor(st.orbitRadius)}/${SNIFF_RADIUS_MIN} ${st.orbitState}`);
  if (st.mode === "chase") {
    const now = system.currentTick;
    const remain = Math.max(0, Math.min(st.chaseUntil - now, st.chaseStartTick + CHASE_TIMEOUT_TICKS - now));
    parts.push(`Chase:${Math.floor(remain / 20)}s`);
    if (st.chaseRoamActive) parts.push(`Roam:${Math.floor(st.chaseRoamRadius)}`);
  }
  const fd = st.flightDebug ?? st.flight?.debug;
  if (fd) parts.push(`Y:${Math.floor(fd.actualClearance)}/${Math.floor(fd.clearance)} G:${Math.floor(fd.groundY)}${fd.emergency ? " !" : ""}`);
  parts.push(`Why:${st.modeReason || "none"}`);
  return parts.join(" | ");
}

function showActionbar(player, text) {
  try {
    player.onScreenDisplay?.setActionBar?.(text);
  } catch {}
}

function reconcileAwarenessFog(activeStorms) {
  if (system.currentTick % 20 !== 0) return;
  const shouldFog = new Set();
  for (const player of cache.players || []) {
    if (!player?.isValid || isSpectator(player)) continue;
    for (const storm of activeStorms) {
      if (storm.dimensionId !== player.dimension.id) continue;
      if (distSqXZ(player.location, storm.location) <= AWARENESS_FOG_RADIUS_SQ) {
        shouldFog.add(player.id);
        break;
      }
    }
  }
  for (const player of cache.players || []) {
    if (!player?.isValid) continue;
    const should = shouldFog.has(player.id);
    const had = foggedPlayers.has(player.id);
    if (should && !had) {
      try { player.runCommand(`fog @s push ${AWARENESS_FOG_ID} ${AWARENESS_FOG_LAYER}`); } catch {}
    } else if (!should && had) {
      try { player.runCommand(`fog @s pop ${AWARENESS_FOG_LAYER}`); } catch {}
    }
  }
  foggedPlayers.clear();
  for (const id of shouldFog) foggedPlayers.add(id);
}

function applyMovement(dragon, state, dir, speed, desiredY, accel, turnSpeed) {
  const loc = dragon.location;
  const rot = dragon.getRotation();
  const tick = system.currentTick;
  if (!claimStormMotionOwner(dragon, STORM_MOTION_OWNER.HUNT, tick)) return;
  state.motionOwner = STORM_MOTION_OWNER.HUNT;
  const terrainFlight = resolveTerrainFlight(dragon, state, {
    tick,
    mode: state.mode,
    target: state.target,
    anchor: state.lastAnchor,
    distance: state.flightTargetDistance,
    dir,
  });
  const wobble = state.flightWobble ?? { vertical: 0, swayX: 0, swayZ: 0, randomX: 0, randomZ: 0 };
  const phaseMul = terrainFlight?.phase === "devour" ? 1.35 : terrainFlight?.phase === "huge" ? 1.18 : terrainFlight?.phase === "commanded" ? 1.08 : 1;
  if (terrainFlight) state.flightDebug = terrainFlight;
  desiredY = terrainFlight ? terrainFlight.y + wobble.vertical * 0.42 * phaseMul : desiredY;
  const targetVx = dir.x * speed;
  const targetVz = dir.z * speed;
  const inertia = clamp(1 - accel, 0.72, 0.965);
  const driftX = (terrainFlight?.swayX ?? 0) * 0.04 + wobble.swayX * 0.012 + wobble.randomX * 0.01;
  const driftZ = (terrainFlight?.swayZ ?? 0) * 0.04 + wobble.swayZ * 0.012 + wobble.randomZ * 0.01;
  state.motionX = state.motionX * inertia + (targetVx + driftX) * (1 - inertia);
  state.motionZ = state.motionZ * inertia + (targetVz + driftZ) * (1 - inertia);
  const maxUp = terrainFlight?.climbSpeed ?? 0.32;
  const maxDown = terrainFlight?.fallSpeed ?? 0.32;
  const yTarget = clamp((desiredY - loc.y) * (terrainFlight?.emergency ? 0.18 : 0.08), -maxDown, maxUp);
  state.motionY += (yTarget - state.motionY) * (terrainFlight?.emergency ? 0.24 : 0.1);
  const moveMag = Math.hypot(state.motionX, state.motionZ);
  const face = moveMag > 0.012 ? normalize2(state.motionX, state.motionZ) : null;
  const aiTurn = clamp(Number(StormAI.alertness ?? 0), 0, 4) * 0.05;
  let yaw = state.lastYaw ?? rot.y ?? 0;
  if (face) {
    const look = { x: loc.x + face.x * 8, y: loc.y + 0.5, z: loc.z + face.z * 8 };
    const jitter = Math.sin(system.currentTick * YAW_STYLE.yawJitterFrequency + state.seedA * Math.PI * 2) * YAW_STYLE.yawJitterStrength;
    yaw = stepYaw(yaw, yawToTarget(loc, look) + jitter, turnSpeed + aiTurn);
    state.lastYaw = yaw;
  } else {
    state.lastYaw = stepYaw(yaw, state.lastYaw ?? yaw, Math.max(0.02, turnSpeed * 0.72));
    yaw = state.lastYaw;
  }
  try {
    const nextY = terrainFlight?.teleportY !== null && terrainFlight?.teleportY !== undefined ? terrainFlight.teleportY : loc.y + state.motionY;
    const idle = sampleIdleDrift(dragon, state, tick, terrainFlight?.phase ?? "normal");
    dragon.teleport(
      {
        x: loc.x + state.motionX + (terrainFlight?.swayX ?? 0) * 0.04 + idle.x,
        y: nextY + idle.y,
        z: loc.z + state.motionZ + (terrainFlight?.swayZ ?? 0) * 0.04 + idle.z,
      },
      { rotation: { x: rot.x, y: yaw }, keepVelocity: false }
    );
  } catch {}
}

function resetSniffOrbit(state, tick, forceAngle = false) {
  state.sniffRadius = randRange(SNIFF_RADIUS_INIT_MIN, SNIFF_RADIUS_INIT_MAX);
  state.sniffRadiusTarget = randRange(SNIFF_RADIUS_TARGET_MIN, SNIFF_RADIUS_TARGET_MAX);
  state.sniffCollapseSpeed = randRange(SNIFF_COLLAPSE_MIN, SNIFF_COLLAPSE_MAX);
  if (forceAngle) state.sniffAngle = randRange(0, Math.PI * 2);
  state.sniffDir = Math.random() < 0.5 ? -1 : 1;
  state.sniffStartTick = tick;
  state.sniffFlipTick = tick + randInt(60, 120);
  state.sniffNoiseTick = -99999;
  state.sniffNoiseX = 0;
  state.sniffNoiseZ = 0;
  state.sniffDriftTicks = 0;
  state.lastSniffNodeDist = Infinity;
}

function updateSniffNoise(state, anchor, tick) {
  if (tick - state.sniffNoiseTick < SNIFF_NOISE_INTERVAL) return;
  const n1 = valueNoise2(anchor.x * 0.019 + tick * 0.002 + state.sniffSeed * 7, anchor.z * 0.019 + tick * 0.002 + state.seedA * 5, state.seedA);
  const n2 = valueNoise2(anchor.x * 0.019 + tick * 0.002 + state.seedB * 5, anchor.z * 0.019 + tick * 0.002 + state.sniffSeed * 9, state.seedB);
  state.sniffNoiseX = n1 * 7;
  state.sniffNoiseZ = n2 * 7;
  state.sniffNoiseTick = tick;
}

function getHuntModeProfile() {
  if (HUNT_RUNTIME.mode === "defensive") return { chaseNoise: 1.22, chaseDistance: 0.88, switchChance: 0.75, radius: 0.92 };
  if (HUNT_RUNTIME.mode === "siege") return { chaseNoise: 1.06, chaseDistance: 0.98, switchChance: 0.9, radius: 1.08 };
  return { chaseNoise: 0.9, chaseDistance: 1.05, switchChance: 1.15, radius: 1.02 };
}

function decideMode(state, target, dist) {
  const now = system.currentTick;
  const forced = state.debugUntil > system.currentTick ? state.debugMode : "";
  if (forced === "sniff") return { mode: "sniff", reason: "forced_sniff" };
  if (forced === "straight") return { mode: dist > TRAVEL_START_DISTANCE ? "travel" : "chase", reason: "forced_straight" };
  if (forced === "distracted") return { mode: "distracted", reason: "forced_distracted" };
  if (!HUNT_RUNTIME.enabled) {
    state.chaseActive = false;
    return { mode: "roam", reason: "hunt_disabled" };
  }
  if (!target) {
    state.chaseActive = false;
    return { mode: "roam", reason: "no_target" };
  }
  if (target.kind === "lost") {
    state.chaseActive = false;
    return { mode: "lost", reason: "lost_target" };
  }
  const noise = target.noise ?? state.targetNoise ?? 0;
  const profile = getHuntModeProfile();
  const chaseTrigger = noise >= CHASE_TRIGGER_NOISE * profile.chaseNoise || dist <= CHASE_TRIGGER_DISTANCE * profile.chaseDistance;
  if (!state.amuletActive && now >= state.distractionCooldownUntil && now >= state.nextDistractionRoll) {
    state.nextDistractionRoll = now + randInt(20 * 8, 20 * 20);
    if (Math.random() < 0.075) {
      state.distractionUntil = now + randInt(DISTRACTION_MIN_TICKS, DISTRACTION_MAX_TICKS);
      state.distractionCooldownUntil = state.distractionUntil + randInt(DISTRACTION_COOLDOWN_MIN, DISTRACTION_COOLDOWN_MAX);
    }
  }
  const chaseBlocked = now < state.chaseCooldownUntil || now < state.forcedCalmUntil;
  if (chaseTrigger && !chaseBlocked) {
    if (!state.chaseActive) {
      state.chaseActive = true;
      state.chaseStartTick = now;
    }
    state.chaseUntil = Math.max(state.chaseUntil, now + CHASE_MIN_TICKS);
    state.chaseLowNoiseTicks = 0;
  }
  if (state.chaseActive) {
    const chaseElapsed = now - state.chaseStartTick;
    if (chaseElapsed >= CHASE_TIMEOUT_TICKS) {
      state.chaseActive = false;
      state.chaseLowNoiseTicks = 0;
      state.chaseCooldownUntil = now + randInt(CHASE_COOLDOWN_MIN_TICKS, CHASE_COOLDOWN_MAX_TICKS);
      state.forcedCalmUntil = state.chaseCooldownUntil;
      return { mode: "sniff", reason: "chase_timeout_cooldown" };
    }
    if (!state.amuletActive && now < state.distractionUntil && !chaseTrigger && now >= state.chaseUntil) {
      state.chaseActive = false;
      return { mode: "distracted", reason: "chase_distraction" };
    }
    if (noise <= CHASE_RELEASE_NOISE && dist > CHASE_RELEASE_DISTANCE) state.chaseLowNoiseTicks++;
    else state.chaseLowNoiseTicks = 0;
    if (now < state.chaseUntil || state.chaseLowNoiseTicks < CHASE_RELEASE_TICKS) {
      return { mode: "chase", reason: chaseTrigger ? "priority_chase_trigger" : "chase_hysteresis" };
    }
    state.chaseActive = false;
    state.chaseCooldownUntil = now + randInt(CHASE_COOLDOWN_MIN_TICKS, CHASE_COOLDOWN_MAX_TICKS);
    state.forcedCalmUntil = state.chaseCooldownUntil;
    return { mode: "sniff", reason: "chase_release_low_noise" };
  }
  if (!state.amuletActive && now < state.distractionUntil) {
    return { mode: "distracted", reason: "random_distraction" };
  }
  if (now < state.forcedCalmUntil && !state.amuletActive) {
    return { mode: "sniff", reason: "post_chase_cooldown" };
  }
  if (state.amuletActive && dist <= FIXATED_RADIUS) {
    return { mode: "fixated", reason: "amulet_fixated" };
  }
  if (dist > HUNT_RUNTIME.maxChaseDistance * profile.radius && target.kind !== "amulet_item" && target.kind !== "amulet_player") {
    return { mode: "travel", reason: "target_beyond_max_chase_distance" };
  }
  const travelAllowed = dist > TRAVEL_START_DISTANCE || (state.mode === "travel" && dist > SNIFF_START_DISTANCE);
  if (travelAllowed) {
    return {
      mode: "travel",
      reason: dist > TRAVEL_START_DISTANCE ? "distance_gt_2200" : "travel_hysteresis_gt_2000",
    };
  }
  if (dist <= SNIFF_START_DISTANCE) return { mode: "sniff", reason: "distance_lte_2000" };
  return { mode: "sniff", reason: "default_sniff" };
}

function updateStormMovement(dragon, state, target) {
  const tick = system.currentTick;
  const loc = dragon.location;
  const organic = computeOrganicVector(dragon, state, tick);
  const flight = sampleFlightOffsets(state, tick, MOTION_STYLE);
  state.flightWobble = flight;
  const alertBoost = 1 + clamp(state.alert + Number(StormAI.alertness ?? 0) * 0.12, 0, 1.2) * 0.12;
  const nearest = nearestPlayerDistance(dragon);
  const nearT = nearest === Infinity ? 0 : clamp((SLOW_NEAR_DISTANCE - nearest) / SLOW_NEAR_DISTANCE, 0, 1);
  const nearScale = lerp(1, MIN_NEAR_SCALE, nearT);
  state.alert = clamp(state.alert - 0.002 + (target?.aggressive ? 0.003 : 0), 0, 1);
  state.confidence = clamp(state.confidence - 0.0012 + (target?.entity?.isValid ? 0.002 : 0), 0, 1);
  state.frustration = clamp(state.frustration + (state.netherLost ? 0.0018 : -0.0011), 0, 1);
  let anchor = target?.anchor ? copyLoc(target.anchor) : copyLoc(state.lastAnchor ?? loc);
  if (target?.entity?.isValid && target.entity.dimension.id === dragon.dimension.id && (target.kind === "amulet_player" || target.kind === "amulet_item" || target.kind === "player")) {
    anchor = copyLoc(target.entity.location);
  }
  const dx = anchor.x - loc.x;
  const dz = anchor.z - loc.z;
  const dist = Math.hypot(dx, dz) || 1;
  state.flightTargetDistance = target ? dist : Infinity;
  const modeDecision = decideMode(state, target, dist);
  const mode = modeDecision.mode;
  const prevMode = state.mode;
  state.mode = mode;
  state.modeReason = modeDecision.reason;
  state.lastAnchor = copyLoc(anchor);
  if (prevMode !== mode) {
    if (mode !== "chase") {
      state.chaseReachedTick = 0;
      state.chaseRoamActive = false;
    }
    if (mode !== "distracted") {
      state.distractRoamRadius = clamp(state.distractRoamRadius || DISTRACT_ROAM_RADIUS_MIN, DISTRACT_ROAM_RADIUS_MIN, DISTRACT_ROAM_RADIUS_MAX);
    }
    state.lastDistToAnchor = dist;
  } else {
    if (mode !== "sniff") updateOvershootCorrection(state, dist, tick);
    else state.lastDistToAnchor = dist;
  }
  if (tick >= state.nextOrbitFlip) {
    state.nextOrbitFlip = tick + 260 + Math.floor(Math.random() * 280);
    if (Math.random() < 0.24) state.orbitDir *= -1;
  }
  let dir = normalize2(organic.x + flight.swayX * 0.5 + flight.randomX, organic.z + flight.swayZ * 0.5 + flight.randomZ);
  let speed = SPEED.roam * nearScale;
  let desiredY = anchor.y + 14 + flight.vertical;
  if (!target) {
    dir = applyStormAiBias(dir, mode);
    applyMovement(dragon, state, dir, speed, desiredY, ACCEL.roam, TURN.roam);
    return;
  }
  const toTarget = { x: dx / dist, z: dz / dist };
  const pauseScale = tick < state.pauseUntil ? 0.82 : 1;
  const calmScale = tick < state.forcedCalmUntil ? 0.82 : 1;
  if (dist < DISENGAGE_DISTANCE && mode !== "travel") {
    const away = normalize2(-toTarget.x + organic.x * 0.26 + flight.swayX * 0.4, -toTarget.z + organic.z * 0.26 + flight.swayZ * 0.4);
    applyMovement(dragon, state, away, SPEED.disengage, anchor.y + 16, ACCEL.disengage, TURN.disengage);
    return;
  }
  if (mode === "travel") {
    dir = computeOrganicPathDir(loc, anchor, toTarget, dist, state, tick, organic, flight, mode, 0.36, 1, 0);
    dir = applyStormAiBias(dir, mode);
    speed = (SPEED.travel + clamp((dist - TRAVEL_START_DISTANCE) / 1800, 0, 0.04)) * alertBoost * nearScale;
    desiredY = anchor.y + 16 + flight.vertical * 0.7;
    applyMovement(dragon, state, dir, speed * pauseScale * calmScale, desiredY, ACCEL.travel, TURN.travel);
    return;
  }
  if (mode === "chase") {
    const lead = target.entity?.isValid && target.entity.dimension.id === dragon.dimension.id ? copyLoc(target.entity.location) : anchor;
    const cx = lead.x - loc.x;
    const cz = lead.z - loc.z;
    const cLen = Math.hypot(cx, cz) || 1;
    updateOvershootCorrection(state, cLen, tick);
    if (cLen <= CHASE_REACH_DISTANCE) {
      if (!state.chaseReachedTick) state.chaseReachedTick = tick;
      if (tick - state.chaseReachedTick >= CHASE_REACH_ROAM_TICKS) state.chaseRoamActive = true;
    } else {
      state.chaseReachedTick = 0;
      state.chaseRoamActive = false;
    }
    if (state.chaseRoamActive) {
      if (tick % CHASE_ROAM_DIR_FLIP_TICKS === 0) {
        const flipNoise = Math.sin((lead.x + lead.z) * 0.03 + tick * 0.002 + state.chaseRoamSeed * 13);
        if (flipNoise > 0.42) state.orbitDir *= -1;
      }
      state.chaseRoamAngle += (0.063 + Math.sin(tick * 0.014 + state.seedA * 5) * 0.012) * state.orbitDir;
      const targetRoamR = clamp(
        28
          + Math.sin((lead.x + lead.z) * 0.018 + tick * 0.003 + state.chaseRoamSeed * 17) * 11
          + Math.sin(tick * 0.01 + state.chaseRoamSeed * 19) * 8,
        CHASE_ROAM_RADIUS_MIN,
        CHASE_ROAM_RADIUS_MAX
      );
      state.chaseRoamRadius = lerp(state.chaseRoamRadius || targetRoamR, targetRoamR, 0.1);
      const a = state.chaseRoamAngle;
      const r = state.chaseRoamRadius;
      const roamTarget = {
        x: lead.x + Math.cos(a) * r + Math.sin(a * 2.1 + state.chaseRoamSeed * 11) * r * 0.28,
        y: lead.y,
        z: lead.z + Math.sin(a * state.orbitDir) * r * 0.76 + Math.cos(a * 1.6 + state.chaseRoamSeed * 13) * r * 0.34,
      };
      const rdx = roamTarget.x - loc.x;
      const rdz = roamTarget.z - loc.z;
      const rLen = Math.hypot(rdx, rdz) || 1;
      const roamToX = rdx / rLen;
      const roamToZ = rdz / rLen;
      const tangent = { x: -roamToZ * state.orbitDir, z: roamToX * state.orbitDir };
      const lunge = Math.sin(tick * 0.08 + state.chaseRoamSeed * 15) > 0.82 ? 0.44 : 0.14;
      dir = normalize2(
        roamToX * 0.85 + tangent.x * 0.78 + (cx / cLen) * lunge + organic.x * 0.08 + flight.swayX * 0.2 + flight.randomX * 0.35,
        roamToZ * 0.85 + tangent.z * 0.78 + (cz / cLen) * lunge + organic.z * 0.08 + flight.swayZ * 0.2 + flight.randomZ * 0.35
      );
      desiredY = lead.y + 10 + flight.vertical * 0.48;
      speed = (target.aggressive ? SPEED.fixated : SPEED.chase) + state.confidence * 0.022 + state.alert * 0.016 + 0.006;
    } else {
      const chaseToX = cx / cLen;
      const chaseToZ = cz / cLen;
      const side = { x: -chaseToZ, z: chaseToX };
      const bend = Math.sin(tick * 0.018 + state.seedA * 11) * 0.28;
      dir = normalize2(
        chaseToX * 0.9 + side.x * bend + organic.x * 0.08 + flight.swayX * 0.22 + flight.randomX * 0.3,
        chaseToZ * 0.9 + side.z * bend + organic.z * 0.08 + flight.swayZ * 0.22 + flight.randomZ * 0.3
      );
      desiredY = lead.y + 11 + flight.vertical * 0.48;
      speed = (target.aggressive ? SPEED.fixated : SPEED.chase) + state.confidence * 0.022 + state.alert * 0.016;
    }
    dir = applyStormAiBias(dir, mode);
    state.confidence = clamp(state.confidence + 0.004, 0, 1);
    state.frustration = clamp(state.frustration - 0.006, 0, 1);
    applyMovement(dragon, state, dir, speed * nearScale * alertBoost * calmScale, desiredY, ACCEL.chase, target.aggressive ? TURN.fixated : TURN.chase);
    return;
  }
  if (mode === "fixated") {
    if (dist > FIXATED_RADIUS + 8) {
      const side = { x: -toTarget.z, z: toTarget.x };
      const bend = Math.sin(tick * 0.02 + state.seedB * 7) * 0.2;
      dir = normalize2(
        toTarget.x * 0.9 + side.x * bend + organic.x * 0.06 + flight.swayX * 0.18,
        toTarget.z * 0.9 + side.z * bend + organic.z * 0.06 + flight.swayZ * 0.18
      );
      dir = applyStormAiBias(dir, mode);
      speed = (SPEED.fixated + state.alert * 0.03) * nearScale;
      desiredY = anchor.y + 9 + flight.vertical * 0.34;
      applyMovement(dragon, state, dir, speed * alertBoost, desiredY, ACCEL.fixated, TURN.fixated);
      return;
    }
    state.orbitAngle += SNIFF_ORBIT_SPEED * 0.72 * state.orbitDir;
    const ring = FIXATED_RADIUS + Math.sin(tick * 0.02 + state.seedA * 6) * 2.4;
    const orbitTarget = {
      x: anchor.x + Math.cos(state.orbitAngle) * ring,
      y: anchor.y,
      z: anchor.z + Math.sin(state.orbitAngle) * ring,
    };
    const tx = orbitTarget.x - loc.x;
    const tz = orbitTarget.z - loc.z;
    const tLen = Math.hypot(tx, tz) || 1;
    dir = normalize2(tx / tLen + organic.x * 0.03 + flight.swayX * 0.2, tz / tLen + organic.z * 0.03 + flight.swayZ * 0.2);
    dir = applyStormAiBias(dir, mode);
    speed = SPEED.fixated * 0.8 * nearScale;
    desiredY = anchor.y + 10 + flight.vertical * 0.3;
    applyMovement(dragon, state, dir, speed * pauseScale, desiredY, ACCEL.fixated, TURN.fixated);
    return;
  }
  if (mode === "distracted") {
    const wobbleSeed = state.distractRoamWobbleSeed || state.seedB;
    if (tick % (80 + ((state.seedA * 1000) | 0) % 40) === 0 && Math.sin((anchor.x + anchor.z) * 0.014 + tick * 0.004 + wobbleSeed * 13) > 0.45) {
      state.distractRoamDir *= -1;
    }
    const radiusTarget = clamp(
      18
        + Math.sin((anchor.x + anchor.z) * 0.018 + tick * 0.004 + wobbleSeed * 9) * 8
        + Math.sin(tick * 0.02 + wobbleSeed * 19) * 6,
      DISTRACT_ROAM_RADIUS_MIN,
      DISTRACT_ROAM_RADIUS_MAX
    );
    state.distractRoamRadius = lerp(state.distractRoamRadius || radiusTarget, radiusTarget, 0.12);
    state.distractRoamAngle += (SNIFF_ORBIT_SPEED * (1.9 + Math.abs(Math.sin(tick * 0.01 + wobbleSeed * 31)) * 0.9)) * state.distractRoamDir;
    const wanderX = Math.sin((anchor.x + tick) * 0.022 + wobbleSeed * 7) * DISTRACT_ROAM_WANDER_MAX;
    const wanderZ = Math.cos((anchor.z + tick) * 0.022 + wobbleSeed * 5) * DISTRACT_ROAM_WANDER_MAX;
    const a = state.distractRoamAngle;
    const overshoot = 1 + Math.sin(tick * 0.05 + wobbleSeed * 23) * 0.34;
    const driftRadius = clamp(state.distractRoamRadius * overshoot, DISTRACT_ROAM_RADIUS_MIN, DISTRACT_ROAM_RADIUS_MAX);
    const orbitTarget = {
      x: anchor.x + wanderX + Math.cos(a) * driftRadius + Math.sin(a * 2.3 + wobbleSeed * 17) * driftRadius * 0.32,
      y: anchor.y,
      z: anchor.z + wanderZ + Math.sin(a * state.distractRoamDir) * driftRadius * 0.72 + Math.cos(a * 1.65 + wobbleSeed * 13) * driftRadius * 0.34,
    };
    const tx = orbitTarget.x - loc.x;
    const tz = orbitTarget.z - loc.z;
    const tLen = Math.hypot(tx, tz) || 1;
    const driftX = tx / tLen;
    const driftZ = tz / tLen;
    const tangent = { x: -driftZ * state.distractRoamDir, z: driftX * state.distractRoamDir };
    dir = normalize2(
      driftX * 0.84 + tangent.x * 0.82 + organic.x * 0.14 + flight.swayX * 0.48 + flight.randomX * 0.7,
      driftZ * 0.84 + tangent.z * 0.82 + organic.z * 0.14 + flight.swayZ * 0.48 + flight.randomZ * 0.7
    );
    dir = applyStormAiBias(dir, mode);
    desiredY = anchor.y + 13 + flight.vertical * 0.62;
    applyMovement(dragon, state, dir, SPEED.distracted * nearScale, desiredY, ACCEL.distracted, TURN.distracted);
    return;
  }
  if (mode === "lost") {
    state.orbitAngle += SNIFF_ORBIT_SPEED * 0.68 * state.orbitDir;
    const ring = LOST_RADIUS + Math.sin(tick * 0.018 + state.seedA * 4) * 12;
    const orbitTarget = {
      x: anchor.x + Math.cos(state.orbitAngle) * ring,
      y: anchor.y,
      z: anchor.z + Math.sin(state.orbitAngle) * ring,
    };
    const tx = orbitTarget.x - loc.x;
    const tz = orbitTarget.z - loc.z;
    const tLen = Math.hypot(tx, tz) || 1;
    dir = normalize2(tx / tLen + organic.x * 0.06 + flight.swayX * 0.3, tz / tLen + organic.z * 0.06 + flight.swayZ * 0.3);
    dir = applyStormAiBias(dir, mode);
    speed = SPEED.lost * pauseScale;
    desiredY = anchor.y + 12 + flight.vertical * 0.56;
    applyMovement(dragon, state, dir, speed, desiredY, ACCEL.lost, TURN.lost);
    return;
  }
  const centerKey = target.node?.id ? `node:${target.node.id}` : `${target.kind}:${Math.floor(anchor.x / 10)}:${Math.floor(anchor.z / 10)}`;
  if (centerKey !== state.orbitCenterKey || prevMode !== "sniff") {
    state.orbitCenterKey = centerKey;
    resetSniffOrbit(state, tick, true);
  }
  if (tick % SNIFF_UPDATE_INTERVAL !== 0 && (state.sniffMoveX || state.sniffMoveZ)) {
    dir = applyStormAiBias(normalize2(state.sniffMoveX, state.sniffMoveZ), mode);
    speed = SPEED.sniff * nearScale;
    desiredY = anchor.y + flight.vertical * 0.42;
    applyMovement(dragon, state, dir, speed * pauseScale * alertBoost * calmScale, desiredY, ACCEL.sniff, TURN.sniff);
    return;
  }
  if (tick >= state.sniffFlipTick) {
    if (Math.random() < 0.4) state.sniffDir *= -1;
    else state.sniffRadiusTarget = randRange(SNIFF_RADIUS_TARGET_MIN, SNIFF_RADIUS_TARGET_MAX);
    state.sniffFlipTick = tick + randInt(SNIFF_FLIP_MIN_TICKS, SNIFF_FLIP_MAX_TICKS);
  }
  state.sniffRadius = Math.max(state.sniffRadiusTarget, state.sniffRadius - state.sniffCollapseSpeed);
  const angSpeed = clamp(0.48 / Math.max(8, state.sniffRadius), 0.012, 0.06);
  state.sniffAngle += state.sniffDir * angSpeed;
  const a = state.sniffAngle;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const wobY = Math.sin(a * 0.6 + state.sniffSeed * Math.PI * 2) * 3;
  updateSniffNoise(state, anchor, tick);
  const forward = toTarget;
  const right = { x: -forward.z, z: forward.x };
  const orbitX = right.x * ca * state.sniffRadius + forward.x * sa * state.sniffRadius;
  const orbitZ = right.z * ca * state.sniffRadius + forward.z * sa * state.sniffRadius;
  const orbitXPos = anchor.x + orbitX + state.sniffNoiseX;
  const orbitZPos = anchor.z + orbitZ + state.sniffNoiseZ;
  const tox = orbitXPos - loc.x;
  const toz = orbitZPos - loc.z;
  const toLenSq = tox * tox + toz * toz;
  const invTo = toLenSq > 0.0001 ? 1 / Math.sqrt(toLenSq) : 1;
  const toOrbitX = tox * invTo;
  const toOrbitZ = toz * invTo;
  const tangent = { x: -toOrbitZ * state.sniffDir, z: toOrbitX * state.sniffDir };
  const noiseLenSq = state.sniffNoiseX * state.sniffNoiseX + state.sniffNoiseZ * state.sniffNoiseZ;
  const noiseInv = noiseLenSq > 0.0001 ? 1 / Math.sqrt(noiseLenSq) : 1;
  const noiseX = state.sniffNoiseX * noiseInv;
  const noiseZ = state.sniffNoiseZ * noiseInv;
  const directW = state.sniffRadius < 25 ? clamp((25 - state.sniffRadius) / 15, 0.08, 0.55) : 0.06;
  dir = normalize2(
    toOrbitX * 0.85 + tangent.x * 0.9 + noiseX * 0.5 + forward.x * directW + flight.swayX * 0.12 + flight.randomX * 0.25,
    toOrbitZ * 0.85 + tangent.z * 0.9 + noiseZ * 0.5 + forward.z * directW + flight.swayZ * 0.12 + flight.randomZ * 0.25
  );
  state.sniffMoveX = dir.x;
  state.sniffMoveZ = dir.z;
  const targetDistSq = distSqXZ(loc, anchor);
  if (state.sniffRadius <= state.sniffRadiusTarget + 2 && targetDistSq < SNIFF_REACHED_DIST * SNIFF_REACHED_DIST) {
    resetSniffOrbit(state, tick, false);
  }
  dir = applyStormAiBias(dir, mode);
  speed = SPEED.sniff * nearScale * clamp(0.9 + state.sniffRadius / 140, 0.9, 1.32);
  desiredY = anchor.y + wobY + flight.vertical * 0.42;
  applyMovement(dragon, state, dir, speed * pauseScale * alertBoost * calmScale, desiredY, ACCEL.sniff, TURN.sniff);
}

function samplePlayers() {
  const now = system.currentTick;
  const live = new Set();
  const spectators = new Set();
  for (const player of livePlayers()) {
    if (!player?.isValid) continue;
    if (isSpectator(player)) {
      spectators.add(player.id);
      continue;
    }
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
    const creative = isCreative(player);
    const hasAmulet = playerHasAmulet(player, st);
    st.noise = Math.max(0, st.noise * 0.955 - 0.05);
    st.scent = clamp(st.scent * 0.94 + 0.85 + Math.min(moved * 0.15, 2.8), 0, 220);
    const nearest = nearestStormInfo(player.dimension, loc);
    const stormDist = nearest?.dist ?? Infinity;
    st.lastStormDistance = stormDist;
    let gap = randInt(20 * 15, 20 * 30);
    if (creative) gap = randInt(20 * 2, 20 * 4);
    else if (stormDist < 150) gap = 20 * 5;
    else if (stormDist > 1200) gap = 20 * 45;
    else if (stormDist > 500) gap = randInt(20 * 18, 20 * 36);
    if (now >= st.nextRoamNodeTick) {
      const precision = creative ? 1.2 : clamp(stormDist / 55, 8, 26);
      const jitterX = (Math.random() * 2 - 1) * precision;
      const jitterZ = (Math.random() * 2 - 1) * precision;
      const nodeLoc = { x: loc.x + jitterX, y: loc.y, z: loc.z + jitterZ };
      const strength = NOISE_GAIN.ambient + Math.min(moved * 0.2, 4) + st.noise * 0.12 + (hasAmulet ? 5 : 0);
      addNode(player.dimension, nodeLoc, {
        kind: "scent",
        reason: creative ? "creative_probe" : hasAmulet ? "amulet_scent" : "ambient_scent",
        ownerId: player.id,
        entityId: player.id,
        strength,
        scent: strength + st.scent * 0.25,
        noise: st.noise * 0.2,
        priority: hasAmulet ? 1.3 : creative ? 1.15 : 1,
        ttl: NODE_TTL,
        mergeRadius: creative ? 10 : MERGE_RADIUS,
      });
      st.nextRoamNodeTick = now + gap;
    }
    if (st.noise >= CHASE_TRIGGER_NOISE && now >= st.highNoiseNodeCooldownUntil) {
      addNode(player.dimension, loc, {
        kind: "scent",
        reason: "high_noise_pulse",
        ownerId: player.id,
        entityId: player.id,
        strength: 130 + st.noise * 0.35,
        scent: 90 + st.scent * 0.45,
        noise: st.noise,
        priority: 2.4,
        ttl: NODE_TTL,
        mergeRadius: 8,
      });
      st.highNoiseNodeCooldownUntil = now + randInt(HIGH_NOISE_NODE_COOLDOWN_MIN, HIGH_NOISE_NODE_COOLDOWN_MAX);
    }
    st.loc = loc;
    st.dimId = player.dimension.id;
    st.lastTick = now;
  }
  removePlayerOwnedNodes(spectators);
  for (const id of playerStates.keys()) if (!live.has(id)) playerStates.delete(id);
}

function decayPools() {
  const now = system.currentTick;
  const allNodes = [];
  for (const [dimId, pool] of scentPools) {
    for (let i = pool.length - 1; i >= 0; i--) {
      const node = pool[i];
      const k = node.kind === "firework" ? 0.9 : node.kind === "lost" ? 0.93 : node.kind === "amulet" ? 0.95 : 0.94;
      node.strength *= k;
      node.scent *= node.kind === "firework" ? 0.9 : 0.95;
      node.noise *= 0.92;
      if (now - node.lastTick > node.ttl || node.strength < 0.45) pool.splice(i, 1);
    }
    for (const node of pool) allNodes.push({ dimId, node });
    if (!pool.length) scentPools.delete(dimId);
  }
  if (allNodes.length > MAX_NODES_TOTAL) {
    const overflow = allNodes.length - MAX_NODES_TOTAL;
    allNodes.sort((a, b) => {
      const sa = nodeBaseScore(a.node, now);
      const sb = nodeBaseScore(b.node, now);
      if (sa !== sb) return sa - sb;
      return a.node.bornTick - b.node.bornTick;
    });
    const removeIds = new Set();
    for (let i = 0; i < overflow; i++) removeIds.add(allNodes[i].node.id);
    for (const [dimId, pool] of scentPools) {
      for (let i = pool.length - 1; i >= 0; i--) if (removeIds.has(pool[i].id)) pool.splice(i, 1);
      if (!pool.length) scentPools.delete(dimId);
    }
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
  if (huntSampleTick >= 0 && system.currentTick - huntSampleTick < HUNT_RUNTIME.searchInterval) return;
  huntSampleTick = system.currentTick;
  samplePlayers();
}, PLAYER_SAMPLE_TICKS);

system.runInterval(() => {
  decayPools();
}, NODE_DECAY_TICKS);

system.runInterval(() => {
  const players = livePlayers();
  if (!players.length) return;
  if (!HUNT_RUNTIME.enabled) {
    reconcileAwarenessFog([]);
    return;
  }
  const dragons = getManagedStorms();
  if (!dragons.length) {
    stormStates.clear();
    reconcileAwarenessFog([]);
    return;
  }
  const alive = new Set();
  const active = [];
  for (const dragon of dragons) alive.add(dragon.id);
  for (const dragon of dragons) {
    if (!dragon?.isValid) {
      stormStates.delete(dragon?.id);
      continue;
    }
    alive.add(dragon.id);
    const st = getStormState(dragon);
    const target = resolveStormTarget(dragon, st);
    updateStormMovement(dragon, st, target);
    if (st.mode === "travel" || st.mode === "chase" || st.mode === "fixated" || st.mode === "lost" || st.mode === "distracted") {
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
    if (!player?.isValid || !hasTag(player, OVERLAY_TAG)) continue;
    const storms = getManagedStorms().filter((s) => s.dimension.id === player.dimension.id);
    let nearestManaged = null;
    let managedDistSq = Infinity;
    if (storms.length) {
      storms.sort((a, b) => distSqXZ(a.location, player.location) - distSqXZ(b.location, player.location));
      nearestManaged = storms[0];
      managedDistSq = distSqXZ(nearestManaged.location, player.location);
    }
    if (!nearestManaged) {
      showActionbar(player, "WS no storm");
      continue;
    }
    showActionbar(player, overlayLine(nearestManaged, getStormState(nearestManaged)));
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
      if (!source?.isValid) return;
      const owner = resolveOwner(source);
      if (!owner?.isValid || owner.typeId !== "minecraft:player") return;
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
      if (owner?.isValid && owner.typeId === "minecraft:player") {
        if (isSpectator(owner)) return;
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
      if (!entity?.isValid) return;
      if (entity.typeId === FIREWORK_ID) {
        const owner = resolveOwner(entity);
        if (owner?.isValid && owner.typeId === "minecraft:player") {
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
          ttl: NODE_TTL,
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
        if (!dead?.isValid) return;
        const now = system.currentTick;
        const last = deathStamp.get(dead.id) ?? -99999;
        if (now - last < 20) return;
        deathStamp.set(dead.id, now);
        const killer = resolveOwner(ev.damageSource?.damagingEntity ?? ev.damageSource?.damagingProjectile ?? null);
        if (killer?.isValid && killer.typeId === "minecraft:player") {
          if (isSpectator(killer)) return;
          pushPlayerNoise(killer, dead.location, dead.typeId === "minecraft:player" ? NOISE_GAIN.playerDeath : NOISE_GAIN.mobKill, dead.typeId === "minecraft:player" ? "player_kill" : "mob_kill", { ttl: 20 * 110, priority: 1.06 });
        }
        if (isSpectatorPlayer(dead)) return;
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
      if (!hurt?.isValid) return;
      if (isSpectatorPlayer(hurt)) return;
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
      if (ev.sourceEntity?.isValid && ev.sourceEntity.typeId === "minecraft:player") {
        try { ev.sourceEntity.sendMessage(`[StormDebug] forced ${mode} on ${count} storm(s)`); } catch {}
      }
      return;
    }
    if (id === "decayed:storm_debug_clear") {
      const count = clearStormDebugMode(ev.sourceEntity ?? null);
      if (ev.sourceEntity?.isValid && ev.sourceEntity.typeId === "minecraft:player") {
        try { ev.sourceEntity.sendMessage(`[StormDebug] cleared ${count} storm(s)`); } catch {}
      }
      return;
    }
    if (id === "decayed:storm_debug_overlay") {
      const player = ev.sourceEntity;
      if (!player?.isValid || player.typeId !== "minecraft:player") return;
      const cmd = String(ev.message ?? "").trim().toLowerCase();
      const enabled = hasTag(player, OVERLAY_TAG);
      if (cmd === "on" || (!cmd && !enabled) || cmd === "toggle" && !enabled) setStormDebugOverlay(player, true);
      else if (cmd === "off" || cmd === "toggle") setStormDebugOverlay(player, false);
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
      if (ev.sourceEntity?.isValid && ev.sourceEntity.typeId === "minecraft:player") {
        try { ev.sourceEntity.sendMessage(`§7[StormNoise] debug ${noiseDebug.enabled ? "ON" : "OFF"}`); } catch {}
      }
      return;
    }
    if (id === "decayed:storm_noise_read") {
      const player = ev.sourceEntity;
      if (!player?.isValid || player.typeId !== "minecraft:player") return;
      const self = getPlayerState(player);
      const near = nearestStormInfo(player.dimension, player.location);
      const selfMsg = `§7[StormNoise] you noise=${self.noise.toFixed(1)} scent=${self.scent.toFixed(1)} amulet=${self.heldAmulet ? "on" : "off"}`;
      const nearMsg = near
        ? `§7[StormNoise] storm mode=${near.state.mode} alert=${near.state.alert.toFixed(2)} strongest=${describeNode(near.state.strongestNode)}`
        : "§7[StormNoise] no storm nearby";
      try { player.sendMessage(selfMsg); } catch {}
      try { player.sendMessage(nearMsg); } catch {}
      return;
    }
    const parsed = parseNoiseMessage(ev.message);
    let amount = parsed.amount;
    if (id === "decayed:storm_noise_add") amount = Math.abs(amount);
    if (id === "decayed:storm_noise_sub") amount = -Math.abs(amount);
    if (ev.sourceEntity?.isValid) {
      if (isSpectatorPlayer(ev.sourceEntity)) return;
      const owner = ev.sourceEntity.typeId === "minecraft:player" ? ev.sourceEntity : resolveOwner(ev.sourceEntity);
      if (amount > 0) {
        if (owner?.isValid && owner.typeId === "minecraft:player") {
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

import { system, world } from "@minecraft/server";
import { cache } from "./cache.js";
import { StormAI } from "./stormAI.js";
import { FLIGHT_STYLE_DEFAULTS, sampleFlightOffsets } from "./stormHuntFlight.js";

const STORM_REGEN_TICKS = 180;
const STORM_REGEN_AMOUNT = 5;
const TICK_INTERVAL = 1;
const TARGET_REFRESH_TICKS = 8;
const PLAYER_SAMPLE_TICKS = 10;
const NODE_DECAY_TICKS = 20;
const DEBUG_TICKS = 10;
const SNIFF_RADIUS = 4200;
const MERGE_RADIUS = 12;
const MERGE_RADIUS_STRICT = 10;
const MAX_NODES_TOTAL = 20;
const NODE_TTL = 20 * 30;
const LOST_TTL = NODE_TTL;
const FIREWORK_TTL = NODE_TTL;
const GLOBAL_NODE_THROTTLE_TICKS = 20 * 10; //node cooldown
const SNIFF_START_DISTANCE = 2000;
const TRAVEL_START_DISTANCE = 2200;
const CHASE_TRIGGER_DISTANCE = 30;
const CHASE_TRIGGER_NOISE = 200;
const CHASE_MIN_TICKS = 20 * 20;
const CHASE_TIMEOUT_TICKS = 20 * 60;
const CHASE_RELEASE_DISTANCE = 120;
const CHASE_RELEASE_NOISE = 110;
const CHASE_RELEASE_TICKS = 20 * 6;
const CHASE_COOLDOWN_MIN_TICKS = 20 * 15;
const CHASE_COOLDOWN_MAX_TICKS = 20 * 30;
const PLAYER_NOISE_MAX = 600;
const PLAYER_SCENT_MAX = 600;
const NOISE_DECAY_PER_SECOND = 1.5;
const NOISE_DECAY_PER_SAMPLE = (NOISE_DECAY_PER_SECOND * PLAYER_SAMPLE_TICKS) / 20;
const GROUP_LINK_DISTANCE = 32;
const SNAP_DISTANCE = 48;
const DISENGAGE_DISTANCE = 14;
const LOST_RADIUS = 120;
const SNIFF_RADIUS_START = 320;
const SNIFF_RADIUS_MIN = 40;
const SNIFF_RADIUS_CAP = 400;
const SNIFF_RADIUS_WIDE_MIN = 250;
const SNIFF_RADIUS_WIDE_MAX = 400;
const SNIFF_BREATH_MAX_RADIUS = 220;
const SNIFF_TIGHTEN_RATE = 0.26;
const SNIFF_EXPAND_RATE = 0.22;
const SNIFF_ORBIT_SPEED = 0.016;
const SNIFF_DRIFT_FAIL_TICKS = 20 * 4;
const SNIFF_TIGHTEN_MULT_MIN = 0.8;
const SNIFF_TIGHTEN_MULT_MAX = 1.2;
const SNIFF_PAUSE_MIN_TICKS = 20;
const SNIFF_PAUSE_MAX_TICKS = 20 * 3;
const HESITATION_GROUP_SIZE = 4;
const HESITATION_MIN_TICKS = 20;
const HESITATION_MAX_TICKS = 20 * 2;
const FALSE_TRAIL_MIN_TICKS = 20 * 3;
const FALSE_TRAIL_MAX_TICKS = 20 * 6;
const FALSE_TRAIL_OFFSET_MIN = 55;
const FALSE_TRAIL_OFFSET_MAX = 120;
const REPOSITION_MIN_TICKS = 20;
const REPOSITION_MAX_TICKS = 20 * 2;
const ENERGY_DRAIN_CHASE = 0.0032;
const ENERGY_REGEN_SNIFF = 0.0018;
const ENERGY_REGEN_ROAM = 0.001;
const NODE_COOLDOWN_SCALE = 2;
const FIXATED_RADIUS = 42;
const SLOW_NEAR_DISTANCE = 160;
const MIN_NEAR_SCALE = 0.78;
const AMULET_SCAN_MIN_TICKS = 20;
const AMULET_SCAN_MAX_TICKS = 40;
const HIGH_NOISE_NODE_COOLDOWN_MIN = 20 * 40;
const HIGH_NOISE_NODE_COOLDOWN_MAX = 20 * 80; //node cooldowns, higher> more time
const DISTRACTION_MIN_TICKS = 20 * 15;
const DISTRACTION_MAX_TICKS = 20 * 300;
const DISTRACTION_COOLDOWN_MIN = 20 * 530;
const DISTRACTION_COOLDOWN_MAX = 20 * 1120;
const OVERLAY_TAG = "storm_debug_overlay";
const FIREWORK_ID = "minecraft:fireworks_rocket";
const AMULET_ID = "decayed:amulet";

const SPEED = {
  roam: 0.25,
  sniff: 0.25,
  chase: 0.352,
  travel: 0.13,
  fixated: 0.12,
  lost: 0.09,
  disengage: 0.112,
  distracted: 0.096,
};

const TURN = {
  roam: 0.18,
  sniff: 0.46,
  chase: 0.4,
  travel: 0.24,
  fixated: 0.34,
  lost: 0.24,
  disengage: 0.3,
  distracted: 0.2,
};

const ACCEL = {
  roam: 0.045,
  sniff: 0.062,
  chase: 0.082,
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
  verticalBreathAmp: 0.2,
  horizontalSwayAmp: 0.8,
  wobbleSpeed: 0.021,
  randomOffsetStrength: 0.095,
  randomOffsetLerp: 0.06,
};

const YAW_STYLE = {
  yawJitterStrength: 0.8,
  yawJitterFrequency: 0.006,
};

const stormStates = new Map();
const playerStates = new Map();
const scentPools = new Map();
const deathStamp = new Map();
const eventStamp = new Map();
const groupCache = new Map();
const topNoiseByDim = new Map();
const noiseDebug = { enabled: false };
let nodeSeq = 0;
let nextGlobalNodeCreateTick = 0;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const rand = (a, b) => a + Math.random() * (b - a);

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
  return kind === "firework" || kind === "amulet" || kind === "lost" ? kind : "scent";
}

function nodeTierWeight(tier) {
  if (tier === "HIGH") return 3.2;
  if (tier === "MID") return 1.2;
  return 0.45;
}

function resolveNodeTier(opts = {}, strength = 1, noise = 0) {
  if (opts.tier === "HIGH" || opts.tier === "MID" || opts.tier === "LOW") return opts.tier;
  const kind = opts.kind ?? "scent";
  const reason = String(opts.reason ?? "").toLowerCase();
  if (kind === "firework" || reason.includes("explosion") || reason.includes("death") || noise >= 170 || strength >= 90) return "HIGH";
  if (kind === "amulet" || reason.includes("break") || reason.includes("place") || reason.includes("hit") || noise >= 55 || strength >= 24) return "MID";
  return "LOW";
}

function stormChasingNow() {
  for (const st of stormStates.values()) if (st.mode === "chase" || st.chaseActive) return true;
  return false;
}

function nodeBaseScore(node, now) {
  const freshness = clamp(1 - (now - node.lastTick) / Math.max(1, node.ttl), 0, 1);
  return node.strength * freshness * node.priority * nodeTierWeight(node.tier) * (1 + (node.count - 1) * 0.15);
}

function addNode(dim, loc, opts = {}) {
  const pool = poolFor(dim);
  if (!pool || !loc) return null;
  const now = system.currentTick;
  const kind = opts.kind ?? "scent";
  const cls = nodeClass(kind);
  const mergeR = Math.min(opts.mergeRadius ?? MERGE_RADIUS, MERGE_RADIUS_STRICT);
  let best = null;
  let bestD2 = mergeR * mergeR;
  for (const node of pool) {
    if (node.cls !== cls) continue;
    if (node.tier && opts.tier && node.tier !== opts.tier) continue;
    if (cls !== "scent" && opts.entityId && node.entityId && node.entityId !== opts.entityId) continue;
    const d2 = distSqXZ(node, loc);
    if (d2 > bestD2) continue;
    bestD2 = d2;
    best = node;
  }
  const strength = Math.max(0.1, opts.strength ?? 1);
  const scent = Math.max(0, opts.scent ?? strength * 0.6);
  const noise = Math.max(0, opts.noise ?? strength * 0.5);
  const tier = resolveNodeTier(opts, strength, noise);
  if (best) {
    const blend = opts.blend ?? 0.35;
    best.x = lerp(best.x, loc.x, blend);
    best.y = lerp(best.y, loc.y, blend);
    best.z = lerp(best.z, loc.z, blend);
    best.strength = clamp(best.strength + strength * 0.85, 0, 320);
    best.scent = clamp(best.scent + scent * 0.75, 0, 320);
    best.noise = clamp(best.noise + noise * 0.75, 0, 320);
    best.priority = Math.max(best.priority, opts.priority ?? 1);
    if (nodeTierWeight(tier) > nodeTierWeight(best.tier)) best.tier = tier;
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
  if (!opts.bypassThrottle && !stormChasingNow() && now < nextGlobalNodeCreateTick) return null;
  if (!opts.bypassThrottle && !stormChasingNow()) nextGlobalNodeCreateTick = now + GLOBAL_NODE_THROTTLE_TICKS;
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
    tier,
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
  const now = system.currentTick;
  st.noise = clamp(st.noise + amount, 0, PLAYER_NOISE_MAX);
  st.scent = clamp(st.scent + amount * 0.2, 0, PLAYER_SCENT_MAX);
  const tier = opts.tier ?? (amount >= 20 ? "HIGH" : amount >= 4 ? "MID" : "LOW");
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
    tier,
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
      tier: "HIGH",
    });
    st.highNoiseNodeCooldownUntil = now + randInt(HIGH_NOISE_NODE_COOLDOWN_MIN, HIGH_NOISE_NODE_COOLDOWN_MAX);
  }
  reportNoiseDebug(player.dimension, loc ?? player.location, amount, reason, player);
}

function pushGlobalNoise(dimension, loc, amount, reason, opts = {}) {
  if (!dimension || !loc) return;
  const tier = opts.tier ?? (amount >= 20 ? "HIGH" : amount >= 4 ? "MID" : "LOW");
  addNode(dimension, loc, {
    kind: opts.kind ?? "scent",
    reason,
    strength: amount * 1.15,
    scent: amount * 0.75,
    noise: amount,
    priority: opts.priority ?? 1,
    ttl: opts.ttl ?? NODE_TTL,
    mergeRadius: opts.mergeRadius,
    tier,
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
  const rot = dragon.getRotation();
  st = {
    seedA: hash01(`${dragon.id}_a`),
    seedB: hash01(`${dragon.id}_b`),
    motionX: 0,
    motionY: 0,
    motionZ: 0,
    randOffsetX: 0,
    randOffsetZ: 0,
    lastYaw: rot?.y ?? 0,
    mode: "roam",
    modeReason: "init",
    sniffRadius: SNIFF_RADIUS_START,
    orbitRadius: SNIFF_RADIUS_START,
    orbitState: "WIDE",
    orbitDir: hash01(`${dragon.id}_orbit`) > 0.5 ? 1 : -1,
    orbitAngle: hash01(`${dragon.id}_orbit_angle`) * Math.PI * 2,
    orbitCenterKey: "",
    sniffPhase: "WIDE",
    sniffPhaseUntil: 0,
    sniffMinRadius: rand(SNIFF_RADIUS_MIN, 60),
    tightenMult: 1,
    nextTightenShift: 0,
    lastSniffNodeDist: Infinity,
    sniffDriftTicks: 0,
    sniffStuckUntil: 0,
    falseTrailUntil: 0,
    falseTrailAnchor: null,
    nextFalseTrailTick: 0,
    hesitationUntil: 0,
    repositionUntil: 0,
    repositionAnchor: null,
    nextOrbitFlip: 0,
    pauseUntil: 0,
    nextPauseTick: 0,
    windAngle: hash01(`${dragon.id}_wind`) * Math.PI * 2,
    windStrength: 0,
    nextWindShift: 0,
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
    chaseCooldownUntil: 0,
    forcedCalmUntil: 0,
    chaseReason: "",
    chaseTimeoutFlag: false,
    distractionUntil: 0,
    distractionCooldownUntil: 0,
    nextDistractionRoll: 0,
    energy: 1,
    amuletActive: false,
    netherLost: false,
    lostUntil: 0,
    lostAnchor: null,
    lostOwnerId: "",
    lostReason: "",
    lastAnchor: copyLoc(dragon.location),
    movementYaw: rot?.y ?? 0,
    facingYaw: rot?.y ?? 0,
    yawDiff: 0,
    debugMode: "",
    debugUntil: 0,
  };
  stormStates.set(dragon.id, st);
  return st;
}

function computeOrganicVector(dragon, state, tick) {
  const p = dragon.location;
  const t = tick * 0.005;
  const n1 = valueNoise2(p.x * 0.017 + t + state.seedA * 11, p.z * 0.017, state.seedA);
  const n2 = valueNoise2(p.x * 0.017, p.z * 0.017 + t + state.seedB * 13, state.seedB);
  const waveX = Math.sin(t * 3.7 + state.seedA * Math.PI * 2) * 0.55;
  const waveZ = Math.cos(t * 3.1 + state.seedB * Math.PI * 2) * 0.55;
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
  for (const node of pool) {
    if (node.kind === "amulet") continue;
    const age = now - node.lastTick;
    if (age > node.ttl) continue;
    const d2 = distSqXZ(dragon.location, node);
    if (d2 > SNIFF_RADIUS * SNIFF_RADIUS) continue;
    const dist = Math.sqrt(d2);
    const freshness = clamp(1 - age / Math.max(1, node.ttl), 0, 1);
    const continuity = state.targetNodeId && state.targetNodeId === node.id ? 1.3 : 1;
    const ownerBoost = node.ownerId && findPlayerById(node.ownerId, dragon.dimension.id) ? 1.1 : 1;
    const kindBoost = node.kind === "firework" ? 1.18 : node.kind === "lost" ? 0.88 : 1;
    const tierBoost = node.tier === "HIGH" ? 2.9 : node.tier === "MID" ? 1.12 : 0.38;
    const highNoiseBias = node.tier === "HIGH" ? 1 + clamp((node.noise ?? 0) / 260, 0, 1.2) : 1;
    const weight = (nodeBaseScore(node, now) * freshness * continuity * ownerBoost * kindBoost * tierBoost * highNoiseBias) / (dist + 1);
    if (weight <= 0.1) continue;
    const cand = { node, weight, dist };
    candidates.push(cand);
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.weight - a.weight);
  const best = candidates[0];
  const bestHigh = candidates.find((c) => c.node.tier === "HIGH");
  const preferred = bestHigh && bestHigh.weight >= best.weight * 0.45 ? bestHigh : best;
  const current = state.targetNodeId ? candidates.find((c) => c.node.id === state.targetNodeId) : null;
  if (current && current.weight >= preferred.weight * 0.82) {
    return { chosen: current, strongest: preferred };
  }
  return { chosen: preferred, strongest: preferred };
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
    tier: "MID",
  });
}

function resolveDroppedAmuletTarget(dragon, state, now) {
  if (now < state.nextAmuletScan && state.target?.kind === "amulet_item" && state.target.entity?.isValid?.()) return state.target;
  state.nextAmuletScan = now + randInt(AMULET_SCAN_MIN_TICKS, AMULET_SCAN_MAX_TICKS);
  let bestItem = null;
  let bestD2 = Infinity;
  try {
    const items = dragon.dimension.getEntities({ type: "minecraft:item", location: dragon.location, maxDistance: Math.min(SNIFF_RADIUS, 4096) });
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
    tier: "HIGH",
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
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || isSpectator(player) || player.dimension.id !== dragon.dimension.id) continue;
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

function topNoisyPlayers(dimId, count = 3) {
  const top = topNoiseByDim.get(dimId);
  if (top?.length) return top.slice(0, count);
  const rows = [];
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || isSpectator(player) || player.dimension.id !== dimId) continue;
    const st = getPlayerState(player);
    rows.push({ name: player.name ?? player.id.slice(0, 6), noise: st.noise });
  }
  rows.sort((a, b) => b.noise - a.noise);
  return rows.slice(0, count);
}

function getGroupSnapshot(dragon) {
  const dimId = dragon.dimension.id;
  const now = system.currentTick;
  const cached = groupCache.get(dimId);
  if (cached && now < cached.nextTick) return cached.groups;
  const members = [];
  for (const player of cache.players || []) {
    if (!player?.isValid?.() || isSpectator(player) || player.dimension.id !== dimId) continue;
    const st = getPlayerState(player);
    members.push({ loc: player.location, st });
  }
  const groups = [];
  if (members.length) {
    const used = new Array(members.length).fill(false);
    const maxLinkSq = GROUP_LINK_DISTANCE * GROUP_LINK_DISTANCE;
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
      groups.push({ centroid: { x: sx / count, y: sy / count, z: sz / count }, size: count, noise: groupNoise });
    }
  }
  groupCache.set(dimId, { nextTick: now + 20, groups });
  return groups;
}

function resolveGroupTarget(dragon) {
  const groups = getGroupSnapshot(dragon);
  if (!groups.length) return null;
  let best = null;
  for (const g of groups) {
    const centroid = g.centroid;
    const dist = Math.sqrt(distSqXZ(dragon.location, centroid));
    const score = (g.size * g.size) / (dist + 1);
    if (!best || score > best.score || (score === best.score && dist < best.dist)) {
      best = { centroid, dist, score, size: g.size, noise: g.noise };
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
  const noise = entity?.isValid?.() && entity.typeId === "minecraft:player"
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

function resolveStormTarget(dragon, state) {
  const now = system.currentTick;
  if (state.target?.entity?.isValid?.() && state.target.entity.typeId === "minecraft:player" && state.target.entity.dimension.id !== dragon.dimension.id) {
    const lostReason = state.target.kind === "amulet_player" ? "amulet_nether_lost" : "nether_lost";
    markLost(dragon, state, state.lastAnchor ?? state.target.anchor, state.target.entity.id, lostReason);
    if (lostReason === "amulet_nether_lost") state.distractionUntil = now + randInt(DISTRACTION_MIN_TICKS, DISTRACTION_MAX_TICKS);
    state.target = null;
    state.nextTargetTick = 0;
  }
  const strongest = weightedNodePick(dragon, state);
  if (now < state.nextTargetTick && state.target) {
    if (state.target.kind === "amulet_item" && !state.target.entity?.isValid?.()) state.nextTargetTick = 0;
    else {
      const strongChanged = strongest?.chosen?.node?.id && strongest.chosen.node.id !== state.targetNodeId;
      const currentWeight = state.target.weight ?? 0.1;
      const canBreakLock = !state.amuletActive && strongChanged && strongest.chosen.weight > currentWeight * 1.2;
      if (!canBreakLock) return state.target;
    }
  }
  state.strongestNode = strongest?.strongest?.node ?? null;
  state.strongestNodeScore = strongest?.strongest?.weight ?? 0;
  const lostTarget = resolveLostTarget(state);
  let target = resolveDroppedAmuletTarget(dragon, state, now);
  if (!target) target = resolveAmuletHolderTarget(dragon);
  state.amuletActive = !!target;
  if (!target && lostTarget?.reason === "amulet_nether_lost") target = lostTarget;
  if (!target) target = resolveGroupTarget(dragon);
  if (!target) target = lostTarget;
  if (!target) target = resolveNodeTarget(dragon, state, strongest);
  if (!target) {
    state.amuletActive = false;
    state.target = null;
    state.targetNodeId = "";
    state.targetWhy = "none";
    state.targetNoise = 0;
    state.nextTargetTick = now + TARGET_REFRESH_TICKS;
    return null;
  }
  if (target.entity?.isValid?.() && target.entity.dimension.id !== dragon.dimension.id) {
    const lostReason = target.kind === "amulet_player" ? "amulet_nether_lost" : "nether_lost";
    markLost(dragon, state, state.lastAnchor ?? target.anchor, target.entity.id, lostReason);
    if (lostReason === "amulet_nether_lost") state.distractionUntil = now + randInt(DISTRACTION_MIN_TICKS, DISTRACTION_MAX_TICKS);
    target = resolveLostTarget(state);
  }
  state.amuletActive = target?.kind === "amulet_item" || target?.kind === "amulet_player";
  state.netherLost = target.kind === "lost";
  state.target = target;
  state.targetNoise = target.noise ?? 0;
  state.targetNodeId = target.node?.id ?? "";
  state.targetWhy = target.why ?? target.reason;
  state.lastAnchor = copyLoc(target.anchor);
  state.nextTargetTick = now + TARGET_REFRESH_TICKS;
  return target;
}

function nearestTrackedNodeCount(dimId) {
  return (scentPools.get(dimId) ?? []).length;
}

function describeNode(node) {
  if (!node) return "none";
  return `${node.reason}:${node.tier ?? "LOW"}@${Math.floor(node.strength)} age=${Math.floor((system.currentTick - node.lastTick) / 20)}s`;
}

function debugTargetType(target) {
  if (!target) return "NONE";
  return target.targetType ?? target.kind?.toUpperCase?.() ?? "NODE";
}

function formatTopNoise(dimId) {
  const top = topNoisyPlayers(dimId, 3);
  if (!top.length) return "none";
  return top.map((p) => `${p.name}:${Math.floor(p.noise)}`).join(", ");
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
  const target = st.target;
  const pos = target?.anchor ? `${Math.floor(target.anchor.x)} ${Math.floor(target.anchor.y)} ${Math.floor(target.anchor.z)}` : "none";
  const dist = target?.anchor ? Math.floor(Math.sqrt(distSq3(storm.location, target.anchor))) : -1;
  const now = system.currentTick;
  const chaseRemain = st.mode === "chase"
    ? Math.max(0, Math.min(st.chaseUntil - now, st.chaseStartTick + CHASE_TIMEOUT_TICKS - now))
    : 0;
  const distractionRemain = Math.max(0, Math.floor((st.distractionUntil - now) / 20));
  const timeoutCooldown = Math.max(0, Math.floor((st.chaseCooldownUntil - now) / 20));
  if (!dump) {
    try {
      player.sendMessage(
        `[StormDebug] ${storm.id.slice(0, 8)} mode=${st.mode} target=${debugTargetType(target)} dist=${dist} noise=${Math.floor(st.targetNoise)} amulet=${st.amuletActive ? "true" : "false"} nodes=${nearestTrackedNodeCount(storm.dimension.id)} chase=${st.chaseReason || "-"}`
      );
    } catch {}
    return;
  }
  const lines = [
    `[StormDebug] ${storm.id.slice(0, 8)}`,
    `mode=${st.mode} target=${debugTargetType(target)} why=${st.targetWhy || "none"}`,
    `target_pos=${pos} dist=${dist}`,
    `noise=${Math.floor(st.targetNoise)} top3=${formatTopNoise(storm.dimension.id)} amulet=${st.amuletActive ? "true" : "false"} nodes=${nearestTrackedNodeCount(storm.dimension.id)}`,
    `orbit=${Math.floor(st.orbitRadius)} phase=${st.sniffPhase} state=${st.orbitState} stuck=${now < st.sniffStuckUntil ? "true" : "false"}`,
    `chase_remaining=${Math.max(0, Math.floor(chaseRemain / 20))}s cooldown=${timeoutCooldown}s reason=${st.chaseReason || "none"} timeout=${st.chaseTimeoutFlag ? "true" : "false"}`,
    `distraction=${distractionRemain}s energy=${st.energy.toFixed(2)} yaw m=${st.movementYaw.toFixed(1)} f=${st.facingYaw.toFixed(1)} d=${st.yawDiff.toFixed(1)}`,
    `strongest=${describeNode(st.strongestNode)} mode_reason=${st.modeReason || "none"}`,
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

function overlayLine(storm, st) {
  const target = st.target;
  const now = system.currentTick;
  const dist = target?.anchor ? Math.floor(Math.sqrt(distSq3(storm.location, target.anchor))) : -1;
  const chaseRemain = st.mode === "chase" ? Math.max(0, Math.min(st.chaseUntil - now, st.chaseStartTick + CHASE_TIMEOUT_TICKS - now)) : 0;
  const distractionRemain = Math.max(0, Math.floor((st.distractionUntil - now) / 20));
  const noiseTop = formatTopNoise(storm.dimension.id);
  const line1 = `Mode ${st.mode.toUpperCase()} | Target ${debugTargetType(target)} | Dist ${dist >= 0 ? dist : "--"} | Nodes ${nearestTrackedNodeCount(storm.dimension.id)}`;
  const line2 = `Noise ${Math.floor(st.targetNoise)} | Top3 ${noiseTop} | Amulet ${st.amuletActive ? "true" : "false"} | Chase ${Math.floor(chaseRemain / 20)}s`;
  const line3 = `Orbit ${Math.floor(st.orbitRadius)} ${st.sniffPhase} | Distract ${distractionRemain}s | Reason ${st.chaseReason || st.modeReason || "none"}`;
  const line4 = `Yaw m:${st.movementYaw.toFixed(1)} f:${st.facingYaw.toFixed(1)} d:${st.yawDiff.toFixed(1)}${now < st.sniffStuckUntil ? " | stuck" : ""}`;
  return `${line1}\n${line2}\n${line3}\n${line4}`;
}

function showActionbar(player, text) {
  try {
    player.onScreenDisplay?.setActionBar?.(text);
  } catch {}
}

function applyMovement(dragon, state, dir, speed, desiredY, accel, turnSpeed) {
  const loc = dragon.location;
  const rot = dragon.getRotation();
  const movementYaw = (Math.atan2(-dir.x, dir.z) * 180) / Math.PI;
  const targetVx = dir.x * speed;
  const targetVz = dir.z * speed;
  const inertia = clamp(1 - accel, 0.72, 0.965);
  state.motionX = state.motionX * inertia + targetVx * (1 - inertia);
  state.motionZ = state.motionZ * inertia + targetVz * (1 - inertia);
  const yTarget = clamp((desiredY - loc.y) * 0.08, -0.32, 0.32);
  state.motionY += (yTarget - state.motionY) * 0.1;
  const moveMag = Math.hypot(state.motionX, state.motionZ);
  const face = moveMag > 0.012 ? normalize2(state.motionX, state.motionZ) : null;
  const aiTurn = clamp(Number(StormAI.alertness ?? 0), 0, 4) * 0.05;
  let yaw = state.lastYaw ?? rot.y ?? 0;
  if (face) {
    const look = { x: loc.x + face.x * 8, y: loc.y + 0.5, z: loc.z + face.z * 8 };
    const jitter = Math.sin(system.currentTick * YAW_STYLE.yawJitterFrequency + state.seedA * Math.PI * 2) * YAW_STYLE.yawJitterStrength;
    const facingYaw = yawToTarget(loc, look) + jitter;
    yaw = stepYaw(yaw, facingYaw, turnSpeed + aiTurn);
    state.facingYaw = facingYaw;
    state.lastYaw = yaw;
  } else {
    state.facingYaw = state.lastYaw ?? yaw;
    state.lastYaw = stepYaw(yaw, state.lastYaw ?? yaw, Math.max(0.02, turnSpeed * 0.72));
    yaw = state.lastYaw;
  }
  state.movementYaw = movementYaw;
  state.yawDiff = wrapYawDiff(state.facingYaw ?? yaw, yaw);
  try {
    dragon.teleport(
      { x: loc.x + state.motionX, y: loc.y + state.motionY, z: loc.z + state.motionZ },
      { rotation: { x: rot.x, y: yaw }, keepVelocity: false }
    );
  } catch {}
}

function resetSniffOrbit(state, dist, forceAngle = false) {
  const large = clamp(Math.max(SNIFF_RADIUS_WIDE_MIN, dist * 0.18), SNIFF_RADIUS_WIDE_MIN, SNIFF_RADIUS_WIDE_MAX);
  state.sniffRadius = large;
  state.orbitRadius = large;
  state.orbitState = "WIDE";
  state.sniffPhase = "WIDE";
  state.sniffPhaseUntil = system.currentTick + randInt(20 * 4, 20 * 9);
  state.sniffMinRadius = rand(SNIFF_RADIUS_MIN, 60);
  if (forceAngle) state.orbitAngle = Math.random() * Math.PI * 2;
  state.sniffDriftTicks = 0;
  state.lastSniffNodeDist = Infinity;
  state.falseTrailUntil = 0;
  state.falseTrailAnchor = null;
  state.repositionUntil = 0;
  state.repositionAnchor = null;
}

function decideMode(state, target, dist) {
  const now = system.currentTick;
  const forced = state.debugUntil > system.currentTick ? state.debugMode : "";
  if (!target) {
    state.chaseActive = false;
    state.chaseReason = "";
    if (forced === "sniff") return { mode: "sniff", reason: "forced_sniff" };
    if (forced === "straight") return { mode: "travel", reason: "forced_straight" };
    if (forced === "distracted") return { mode: "distracted", reason: "forced_distracted" };
    return { mode: "roam", reason: "no_target" };
  }
  const forcedSniff = forced === "sniff";
  if (forced === "straight") return { mode: dist > TRAVEL_START_DISTANCE ? "travel" : "chase", reason: "forced_straight" };
  if (forced === "distracted") return { mode: "distracted", reason: "forced_distracted" };
  if (target.kind === "lost") {
    state.chaseActive = false;
    state.chaseReason = "";
    if (state.lostReason === "amulet_nether_lost") return { mode: "distracted", reason: "amulet_nether_lost_roam" };
    return { mode: "lost", reason: "lost_target" };
  }
  const noise = target.noise ?? state.targetNoise ?? 0;
  const chaseNoiseTrigger = noise >= CHASE_TRIGGER_NOISE;
  const chaseDistTrigger = dist <= CHASE_TRIGGER_DISTANCE;
  const hardChase = chaseNoiseTrigger || chaseDistTrigger;
  const chaseTrigger = hardChase || (target.aggressive && noise >= CHASE_RELEASE_NOISE);
  if (forcedSniff && !hardChase) return { mode: "sniff", reason: "forced_sniff" };
  if (!state.amuletActive && now >= state.distractionCooldownUntil && now >= state.nextDistractionRoll) {
    state.nextDistractionRoll = now + randInt(20 * 8, 20 * 20);
    if (Math.random() < 0.075) {
      state.distractionUntil = now + randInt(DISTRACTION_MIN_TICKS, DISTRACTION_MAX_TICKS);
      state.distractionCooldownUntil = state.distractionUntil + randInt(DISTRACTION_COOLDOWN_MIN, DISTRACTION_COOLDOWN_MAX);
    }
  }
  const chaseBlocked = (now < state.chaseCooldownUntil || now < state.forcedCalmUntil) && !hardChase;
  if (chaseTrigger && !chaseBlocked) {
    if (!state.chaseActive) {
      state.chaseActive = true;
      state.chaseStartTick = now;
      state.chaseTimeoutFlag = false;
    }
    state.chaseUntil = Math.max(state.chaseUntil, now + CHASE_MIN_TICKS);
    if (chaseNoiseTrigger) state.chaseReason = "CHASE: noise>=200";
    else if (chaseDistTrigger) state.chaseReason = "CHASE: distance<=50";
    else state.chaseReason = "CHASE: aggressive target";
    state.chaseLowNoiseTicks = 0;
  }
  if (state.chaseActive) {
    const chaseElapsed = now - state.chaseStartTick;
    if (chaseElapsed >= CHASE_TIMEOUT_TICKS) {
      state.chaseActive = false;
      state.chaseLowNoiseTicks = 0;
      state.chaseTimeoutFlag = true;
      state.chaseCooldownUntil = now + randInt(CHASE_COOLDOWN_MIN_TICKS, CHASE_COOLDOWN_MAX_TICKS);
      state.forcedCalmUntil = state.chaseCooldownUntil;
      state.chaseReason = "CHASE timeout -> sniff";
      return { mode: "sniff", reason: "chase_timeout_cooldown" };
    }
    if (!state.amuletActive && now < state.distractionUntil && !chaseTrigger && now >= state.chaseUntil) {
      state.chaseActive = false;
      state.chaseReason = "";
      return { mode: "distracted", reason: "chase_distraction" };
    }
    if (hardChase) state.chaseLowNoiseTicks = 0;
    else if (noise < CHASE_RELEASE_NOISE && dist > CHASE_RELEASE_DISTANCE) state.chaseLowNoiseTicks++;
    else state.chaseLowNoiseTicks = 0;
    if (now < state.chaseUntil || state.chaseLowNoiseTicks < CHASE_RELEASE_TICKS || hardChase) {
      return { mode: "chase", reason: state.chaseReason || "CHASE: hold" };
    }
    state.chaseActive = false;
    state.chaseCooldownUntil = now + randInt(CHASE_COOLDOWN_MIN_TICKS, CHASE_COOLDOWN_MAX_TICKS);
    state.forcedCalmUntil = state.chaseCooldownUntil;
    state.chaseReason = "CHASE release low noise";
    return { mode: "sniff", reason: "chase_release_low_noise" };
  }
  state.chaseTimeoutFlag = false;
  if (hardChase) return { mode: "chase", reason: state.chaseReason || "CHASE: noise>=200" };
  if (!state.amuletActive && now < state.distractionUntil) {
    return { mode: "distracted", reason: "random_distraction" };
  }
  if (now < state.forcedCalmUntil && !state.amuletActive) {
    return { mode: "sniff", reason: "post_chase_cooldown" };
  }
  if (state.amuletActive && dist <= FIXATED_RADIUS) {
    return { mode: "fixated", reason: "amulet_fixated" };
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
  const alertBoost = 1 + clamp(state.alert + Number(StormAI.alertness ?? 0) * 0.12, 0, 1.2) * 0.12;
  const nearest = nearestPlayerDistance(dragon);
  const nearT = nearest === Infinity ? 0 : clamp((SLOW_NEAR_DISTANCE - nearest) / SLOW_NEAR_DISTANCE, 0, 1);
  const nearScale = lerp(1, MIN_NEAR_SCALE, nearT);
  state.alert = clamp(state.alert - 0.002 + (target?.aggressive ? 0.003 : 0), 0, 1);
  state.confidence = clamp(state.confidence - 0.0012 + (target?.entity?.isValid?.() ? 0.002 : 0), 0, 1);
  state.frustration = clamp(state.frustration + (state.netherLost ? 0.0018 : -0.0011), 0, 1);
  if (tick >= state.nextWindShift) {
    state.nextWindShift = tick + randInt(20 * 3, 20 * 8);
    state.windAngle += rand(-0.4, 0.4);
    state.windStrength = lerp(state.windStrength, rand(0.08, 0.24), 0.5);
  }
  const wind = { x: Math.cos(state.windAngle) * state.windStrength, z: Math.sin(state.windAngle) * state.windStrength };
  let anchor = target?.anchor ? copyLoc(target.anchor) : copyLoc(state.lastAnchor ?? loc);
  if (target?.entity?.isValid?.() && target.entity.dimension.id === dragon.dimension.id && (target.kind === "amulet_player" || target.kind === "amulet_item" || target.kind === "player")) {
    anchor = copyLoc(target.entity.location);
  }
  const dx = anchor.x - loc.x;
  const dz = anchor.z - loc.z;
  const dist = Math.hypot(dx, dz) || 1;
  const modeDecision = decideMode(state, target, dist);
  const mode = modeDecision.mode;
  const prevMode = state.mode;
  state.mode = mode;
  state.modeReason = modeDecision.reason;
  state.lastAnchor = copyLoc(anchor);
  if (mode === "chase") state.energy = clamp(state.energy - ENERGY_DRAIN_CHASE, 0.2, 1);
  else if (mode === "sniff") state.energy = clamp(state.energy + ENERGY_REGEN_SNIFF, 0, 1);
  else state.energy = clamp(state.energy + ENERGY_REGEN_ROAM, 0, 1);
  if (tick >= state.nextOrbitFlip) {
    state.nextOrbitFlip = tick + 260 + Math.floor(Math.random() * 280);
    if (Math.random() < 0.24) state.orbitDir *= -1;
  }
  let dir = normalize2(organic.x + flight.swayX * 0.5 + flight.randomX, organic.z + flight.swayZ * 0.5 + flight.randomZ);
  let speed = SPEED.roam * nearScale;
  let desiredY = anchor.y + 14 + flight.vertical;
  if (!target) {
    dir = applyStormAiBias(dir, mode);
    applyMovement(dragon, state, dir, speed * (0.88 + state.energy * 0.25), desiredY, ACCEL.roam, TURN.roam);
    return;
  }
  const toTarget = { x: dx / dist, z: dz / dist };
  const pauseScale = tick < state.pauseUntil ? 0.3 : 1;
  const calmScale = tick < state.forcedCalmUntil ? 0.82 : 1;
  if (dist < DISENGAGE_DISTANCE && mode !== "travel") {
    const away = normalize2(-toTarget.x + organic.x * 0.26 + flight.swayX * 0.4, -toTarget.z + organic.z * 0.26 + flight.swayZ * 0.4);
    applyMovement(dragon, state, away, SPEED.disengage, anchor.y + 16, ACCEL.disengage, TURN.disengage);
    return;
  }
  if (mode === "travel") {
    const sweep = Math.sin(tick * 0.03 + state.seedA * 12) * 0.18;
    const wave = rotate2(toTarget.x, toTarget.z, sweep);
    dir = normalize2(wave.x + organic.x * 0.08 + wind.x * 0.35 + flight.swayX * 0.35 + flight.randomX, wave.z + organic.z * 0.08 + wind.z * 0.35 + flight.swayZ * 0.35 + flight.randomZ);
    dir = applyStormAiBias(dir, mode);
    speed = (SPEED.travel + clamp((dist - TRAVEL_START_DISTANCE) / 1800, 0, 0.04)) * alertBoost * nearScale;
    desiredY = anchor.y + 16 + flight.vertical * 0.7;
    applyMovement(dragon, state, dir, speed * pauseScale * calmScale * (0.82 + state.energy * 0.26), desiredY, ACCEL.travel, TURN.travel);
    return;
  }
  if (mode === "chase") {
    const lead = target.entity?.isValid?.() && target.entity.dimension.id === dragon.dimension.id ? copyLoc(target.entity.location) : anchor;
    const cx = lead.x - loc.x;
    const cz = lead.z - loc.z;
    const cLen = Math.hypot(cx, cz) || 1;
    dir = normalize2(cx / cLen + organic.x * 0.04 + wind.x * 0.16 + flight.swayX * 0.25 + flight.randomX * 0.5, cz / cLen + organic.z * 0.04 + wind.z * 0.16 + flight.swayZ * 0.25 + flight.randomZ * 0.5);
    dir = applyStormAiBias(dir, mode);
    speed = (target.aggressive ? SPEED.fixated : SPEED.chase) + state.confidence * 0.022 + state.alert * 0.016;
    desiredY = lead.y + 11 + flight.vertical * 0.48;
    state.confidence = clamp(state.confidence + 0.004, 0, 1);
    state.frustration = clamp(state.frustration - 0.006, 0, 1);
    applyMovement(dragon, state, dir, speed * nearScale * alertBoost * calmScale * (0.72 + state.energy * 0.52), desiredY, ACCEL.chase, target.aggressive ? TURN.fixated : TURN.chase);
    return;
  }
  if (mode === "fixated") {
    if (dist > FIXATED_RADIUS + 8) {
      dir = normalize2(toTarget.x + organic.x * 0.035 + wind.x * 0.12 + flight.swayX * 0.28, toTarget.z + organic.z * 0.035 + wind.z * 0.12 + flight.swayZ * 0.28);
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
    state.orbitState = "WIDE";
    state.orbitRadius = clamp(Math.max(160, state.orbitRadius), 160, SNIFF_RADIUS_CAP);
    state.orbitAngle += SNIFF_ORBIT_SPEED * 0.54 * state.orbitDir;
    const driftRadius = state.orbitRadius * 0.86;
    const orbitTarget = {
      x: anchor.x + Math.cos(state.orbitAngle) * driftRadius,
      y: anchor.y,
      z: anchor.z + Math.sin(state.orbitAngle) * driftRadius,
    };
    const tx = orbitTarget.x - loc.x;
    const tz = orbitTarget.z - loc.z;
    const tLen = Math.hypot(tx, tz) || 1;
    dir = normalize2(tx / tLen + organic.x * 0.12 + wind.x * 0.42 + flight.swayX * 0.6 + flight.randomX, tz / tLen + organic.z * 0.12 + wind.z * 0.42 + flight.swayZ * 0.6 + flight.randomZ);
    dir = applyStormAiBias(dir, mode);
    desiredY = anchor.y + 13 + flight.vertical * 0.62;
    applyMovement(dragon, state, dir, SPEED.distracted * nearScale * (0.8 + state.energy * 0.25), desiredY, ACCEL.distracted, TURN.distracted);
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
    dir = normalize2(tx / tLen + organic.x * 0.06 + wind.x * 0.26 + flight.swayX * 0.3, tz / tLen + organic.z * 0.06 + wind.z * 0.26 + flight.swayZ * 0.3);
    dir = applyStormAiBias(dir, mode);
    speed = SPEED.lost * pauseScale;
    desiredY = anchor.y + 12 + flight.vertical * 0.56;
    applyMovement(dragon, state, dir, speed, desiredY, ACCEL.lost, TURN.lost);
    return;
  }
  const centerKey = target.node?.id ? `node:${target.node.id}` : `${target.kind}:${Math.floor(anchor.x / 10)}:${Math.floor(anchor.z / 10)}`;
  if (centerKey !== state.orbitCenterKey || prevMode !== "sniff") {
    state.orbitCenterKey = centerKey;
    resetSniffOrbit(state, dist, true);
  }
  if (tick >= state.nextTightenShift) {
    state.nextTightenShift = tick + randInt(20 * 3, 20 * 6);
    state.tightenMult = rand(SNIFF_TIGHTEN_MULT_MIN, SNIFF_TIGHTEN_MULT_MAX);
  }
  if (target.groupSize >= HESITATION_GROUP_SIZE && tick > state.hesitationUntil) state.hesitationUntil = tick + randInt(HESITATION_MIN_TICKS, HESITATION_MAX_TICKS);
  if (tick >= state.nextPauseTick) {
    state.nextPauseTick = tick + randInt(20 * 4, 20 * 9);
    if (Math.random() < 0.24) state.pauseUntil = tick + randInt(SNIFF_PAUSE_MIN_TICKS, SNIFF_PAUSE_MAX_TICKS);
  }
  if (tick >= state.nextFalseTrailTick) {
    state.nextFalseTrailTick = tick + randInt(20 * 7, 20 * 15);
    if (Math.random() < 0.18) {
      const a = state.orbitAngle + rand(-1.4, 1.4);
      const r = rand(FALSE_TRAIL_OFFSET_MIN, FALSE_TRAIL_OFFSET_MAX);
      state.falseTrailAnchor = { x: anchor.x + Math.cos(a) * r, y: anchor.y, z: anchor.z + Math.sin(a) * r };
      state.falseTrailUntil = tick + randInt(FALSE_TRAIL_MIN_TICKS, FALSE_TRAIL_MAX_TICKS);
      state.orbitRadius = Math.max(state.orbitRadius, rand(180, 260));
      state.sniffPhase = "WIDE";
      state.orbitState = "WIDE";
    }
  }
  const falseTrailActive = !!state.falseTrailAnchor && tick < state.falseTrailUntil;
  const sniffAnchor = falseTrailActive ? state.falseTrailAnchor : anchor;
  if (target.groupSize >= HESITATION_GROUP_SIZE && tick < state.hesitationUntil) {
    state.sniffPhase = "WIDE";
    state.orbitState = "WIDE";
    state.orbitRadius = clamp(Math.max(state.orbitRadius, rand(280, SNIFF_RADIUS_WIDE_MAX)), SNIFF_RADIUS_WIDE_MIN, SNIFF_RADIUS_WIDE_MAX);
  } else if (state.sniffPhase === "WIDE") {
    if (tick >= state.sniffPhaseUntil) {
      state.sniffPhase = "TIGHTEN";
      state.orbitState = "TIGHTEN";
    } else {
      state.orbitRadius = clamp(lerp(state.orbitRadius, rand(SNIFF_RADIUS_WIDE_MIN, SNIFF_RADIUS_WIDE_MAX), 0.02), SNIFF_RADIUS_WIDE_MIN, SNIFF_RADIUS_WIDE_MAX);
    }
  } else if (state.sniffPhase === "TIGHTEN") {
    state.orbitState = "TIGHTEN";
    state.orbitRadius = Math.max(state.sniffMinRadius, state.orbitRadius - SNIFF_TIGHTEN_RATE * state.tightenMult);
    if (state.orbitRadius <= state.sniffMinRadius + 0.3) {
      state.sniffPhase = "EXPAND";
      state.orbitState = "EXPAND";
    }
  } else {
    state.orbitState = "EXPAND";
    state.orbitRadius = Math.min(SNIFF_BREATH_MAX_RADIUS, state.orbitRadius + SNIFF_EXPAND_RATE * (2 - state.tightenMult));
    if (state.orbitRadius >= SNIFF_BREATH_MAX_RADIUS - 0.4) {
      state.sniffPhase = "TIGHTEN";
      state.orbitState = "TIGHTEN";
      state.sniffMinRadius = rand(SNIFF_RADIUS_MIN, 60);
    }
  }
  if (tick > state.repositionUntil && Math.random() < 0.012) {
    const side = state.orbitDir > 0 ? 1 : -1;
    const a = state.orbitAngle + side * rand(0.7, 1.4);
    const r = clamp(state.orbitRadius * rand(0.7, 1.1), 45, 230);
    state.repositionAnchor = { x: sniffAnchor.x + Math.cos(a) * r, y: sniffAnchor.y, z: sniffAnchor.z + Math.sin(a) * r };
    state.repositionUntil = tick + randInt(REPOSITION_MIN_TICKS, REPOSITION_MAX_TICKS);
  }
  state.orbitAngle += SNIFF_ORBIT_SPEED * (tick < state.pauseUntil ? 0.35 : 1) * state.orbitDir;
  const orbitTarget = {
    x: sniffAnchor.x + Math.cos(state.orbitAngle) * state.orbitRadius,
    y: sniffAnchor.y,
    z: sniffAnchor.z + Math.sin(state.orbitAngle) * state.orbitRadius,
  };
  const nodeDist = Math.sqrt(distSqXZ(loc, sniffAnchor));
  if (nodeDist > state.lastSniffNodeDist + 0.7) state.sniffDriftTicks++;
  else state.sniffDriftTicks = Math.max(0, state.sniffDriftTicks - 2);
  state.lastSniffNodeDist = nodeDist;
  let sniffTarget = orbitTarget;
  if (tick < state.repositionUntil && state.repositionAnchor) sniffTarget = state.repositionAnchor;
  if (state.sniffDriftTicks > SNIFF_DRIFT_FAIL_TICKS) {
    state.sniffDriftTicks = 0;
    state.orbitAngle += rand(-0.9, 0.9);
    state.sniffStuckUntil = tick + 20 * 3;
    sniffTarget = {
      x: sniffAnchor.x + Math.cos(state.orbitAngle) * Math.max(46, state.orbitRadius * 0.72),
      y: sniffAnchor.y,
      z: sniffAnchor.z + Math.sin(state.orbitAngle) * Math.max(46, state.orbitRadius * 0.72),
    };
  }
  const tx = sniffTarget.x - loc.x;
  const tz = sniffTarget.z - loc.z;
  const tLen = Math.hypot(tx, tz) || 1;
  dir = normalize2(tx / tLen + organic.x * 0.035 + wind.x * 0.5 + flight.swayX * 0.22 + flight.randomX * 0.8, tz / tLen + organic.z * 0.035 + wind.z * 0.5 + flight.swayZ * 0.22 + flight.randomZ * 0.8);
  dir = applyStormAiBias(dir, mode);
  speed = SPEED.sniff * nearScale * clamp(tLen / Math.max(1, state.orbitRadius), 0.84, 1.22);
  if (tick < state.pauseUntil) desiredY = sniffAnchor.y + 12 + flight.vertical * 0.35;
  else desiredY = sniffAnchor.y + 12 + flight.vertical * 0.54;
  applyMovement(dragon, state, dir, speed * pauseScale * alertBoost * calmScale * (0.66 + state.energy * 0.52), desiredY, ACCEL.sniff, TURN.sniff);
}

function samplePlayers() {
  const now = system.currentTick;
  const live = new Set();
  const noiseBuckets = new Map();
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
        tier: "MID",
      });
    }
    const moved = Math.sqrt(distSq3(st.loc, loc));
    const creative = isCreative(player);
    const hasAmulet = playerHasAmulet(player, st);
    st.noise = clamp(st.noise - NOISE_DECAY_PER_SAMPLE, 0, PLAYER_NOISE_MAX);
    st.scent = clamp(st.scent * 0.97 + 0.85 + Math.min(moved * 0.15, 2.8), 0, PLAYER_SCENT_MAX);
    const nearest = nearestStormInfo(player.dimension, loc);
    const stormDist = nearest?.dist ?? Infinity;
    st.lastStormDistance = stormDist;
    let gap = randInt(20 * 15, 20 * 30) * NODE_COOLDOWN_SCALE;
    if (creative) gap = randInt(20 * 2, 20 * 4) * NODE_COOLDOWN_SCALE;
    else if (stormDist < 150) gap = 20 * 5 * NODE_COOLDOWN_SCALE;
    else if (stormDist > 1200) gap = 20 * 45 * NODE_COOLDOWN_SCALE;
    else if (stormDist > 500) gap = randInt(20 * 18, 20 * 36) * NODE_COOLDOWN_SCALE;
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
        tier: "LOW",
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
        tier: "HIGH",
      });
      st.highNoiseNodeCooldownUntil = now + randInt(HIGH_NOISE_NODE_COOLDOWN_MIN, HIGH_NOISE_NODE_COOLDOWN_MAX);
    }
    const dimNoise = noiseBuckets.get(player.dimension.id) ?? [];
    dimNoise.push({ name: player.name ?? player.id.slice(0, 6), noise: st.noise });
    noiseBuckets.set(player.dimension.id, dimNoise);
    st.loc = loc;
    st.dimId = player.dimension.id;
    st.lastTick = now;
  }
  for (const id of playerStates.keys()) if (!live.has(id)) playerStates.delete(id);
  topNoiseByDim.clear();
  for (const [dimId, rows] of noiseBuckets) {
    rows.sort((a, b) => b.noise - a.noise);
    topNoiseByDim.set(dimId, rows.slice(0, 3));
  }
  for (const dimId of groupCache.keys()) if (!noiseBuckets.has(dimId)) groupCache.delete(dimId);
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
  samplePlayers();
}, PLAYER_SAMPLE_TICKS);

system.runInterval(() => {
  decayPools();
}, NODE_DECAY_TICKS);

system.runInterval(() => {
  const dragons = getManagedStorms();
  if (!dragons.length) {
    stormStates.clear();
    return;
  }
  const alive = new Set();
  for (const dragon of dragons) {
    alive.add(dragon.id);
    const st = getStormState(dragon);
    const target = resolveStormTarget(dragon, st);
    updateStormMovement(dragon, st, target);
  }
  for (const id of stormStates.keys()) if (!alive.has(id)) stormStates.delete(id);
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
      pushPlayerNoise(ev.player, ev.block?.location ?? ev.player.location, NOISE_GAIN.break, "break_block", { ttl: 20 * 90, tier: "MID" });
    } catch {}
  });
} catch {}

try {
  world.afterEvents.playerPlaceBlock.subscribe((ev) => {
    try {
      pushPlayerNoise(ev.player, ev.block?.location ?? ev.player.location, NOISE_GAIN.place, "place_block", { ttl: 20 * 80, tier: "MID" });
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
      pushPlayerNoise(owner, ev.hitEntity?.location ?? owner.location, NOISE_GAIN.hit, "entity_hit", { ttl: 20 * 90, tier: "MID" });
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
        pushPlayerNoise(owner, loc, NOISE_GAIN.explosion, "explosion", { ttl: 20 * 120, priority: 1.08, tier: "HIGH" });
      } else {
        pushGlobalNoise(ev.dimension, loc, NOISE_GAIN.explosion, "explosion", { ttl: 20 * 120, priority: 1.08, tier: "HIGH" });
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
          pushPlayerNoise(owner, entity.location, NOISE_GAIN.firework, "firework", { kind: "firework", ttl: FIREWORK_TTL, priority: 1.7, mergeRadius: 22, tier: "HIGH" });
        } else {
          pushGlobalNoise(entity.dimension, entity.location, NOISE_GAIN.firework, "firework", { kind: "firework", ttl: FIREWORK_TTL, priority: 1.7, mergeRadius: 22, tier: "HIGH" });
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
          tier: "MID",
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
          pushPlayerNoise(killer, dead.location, dead.typeId === "minecraft:player" ? NOISE_GAIN.playerDeath : NOISE_GAIN.mobKill, dead.typeId === "minecraft:player" ? "player_kill" : "mob_kill", { ttl: 20 * 110, priority: 1.06, tier: dead.typeId === "minecraft:player" ? "HIGH" : "MID" });
        }
        if (dead.typeId === "minecraft:player") {
          pushGlobalNoise(dead.dimension, dead.location, NOISE_GAIN.playerDeath, "player_death", { ttl: 20 * 120, priority: 1.1, tier: "HIGH" });
        } else {
          pushGlobalNoise(dead.dimension, dead.location, NOISE_GAIN.mobKill, "mob_death", { ttl: 20 * 80, tier: "MID" });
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
        pushGlobalNoise(hurt.dimension, hurt.location, NOISE_GAIN.playerDeath, "player_death_fallback", { ttl: 20 * 120, priority: 1.1, tier: "HIGH" });
      } else {
        pushGlobalNoise(hurt.dimension, hurt.location, NOISE_GAIN.mobKill, "mob_death_fallback", { ttl: 20 * 80, tier: "MID" });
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
      const selfMsg = `§7[StormNoise] you noise=${self.noise.toFixed(1)} scent=${self.scent.toFixed(1)} amulet=${self.heldAmulet ? "on" : "off"}`;
      const nearMsg = near
        ? `§7[StormNoise] storm mode=${near.state.mode} chase=${near.state.chaseReason || "-"} top3=${formatTopNoise(player.dimension.id)} strongest=${describeNode(near.state.strongestNode)}`
        : "§7[StormNoise] no storm nearby";
      try { player.sendMessage(selfMsg); } catch {}
      try { player.sendMessage(nearMsg); } catch {}
      return;
    }
    const parsed = parseNoiseMessage(ev.message);
    let amount = parsed.amount;
    if (id === "decayed:storm_noise_add") amount = Math.abs(amount);
    if (id === "decayed:storm_noise_sub") amount = -Math.abs(amount);
    if (ev.sourceEntity?.isValid?.()) {
      const owner = ev.sourceEntity.typeId === "minecraft:player" ? ev.sourceEntity : resolveOwner(ev.sourceEntity);
      if (amount > 0) {
        const tier = amount >= 20 ? "HIGH" : amount >= 4 ? "MID" : "LOW";
        if (owner?.isValid?.() && owner.typeId === "minecraft:player") {
          pushPlayerNoise(owner, owner.location, amount, "script_event", { ttl: 20 * 90, tier });
        } else {
          pushGlobalNoise(ev.sourceEntity.dimension, ev.sourceEntity.location, amount, "script_event", { ttl: 20 * 90, tier });
        }
      }
      addNoiseAtLocation(ev.sourceEntity.dimension, ev.sourceEntity.location, amount, parsed.radius);
      return;
    }
    for (const dragon of getManagedStorms()) {
      const abs = Math.abs(amount);
      addNode(dragon.dimension, dragon.location, {
        kind: "scent",
        reason: "global_script_event",
        strength: abs,
        scent: abs * 0.65,
        noise: abs,
        tier: abs >= 20 ? "HIGH" : abs >= 4 ? "MID" : "LOW",
        ttl: 20 * 90,
      });
    }
  });
} catch {}


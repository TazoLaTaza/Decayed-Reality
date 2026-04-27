import { system, world } from "@minecraft/server";
import "./severedOrbit.js";
import { cache } from "./cache";
import { StormAI } from "./stormAI.js";

const STORM_REGEN_INTERVAL = 180;
const STORM_REGEN_AMOUNT = 5;

const TICK_INTERVAL = 1;
const TARGET_REFRESH_TICKS = 20;
const AMULET_SCAN_TICKS = 20;

const SNIFF_RADIUS = 1500;
const SNIFF_RADIUS_SQ = SNIFF_RADIUS * SNIFF_RADIUS;
const GROUP_LINK_DISTANCE = 36;
const GROUP_LINK_D2 = GROUP_LINK_DISTANCE * GROUP_LINK_DISTANCE;

const ORBIT_TRIGGER_DISTANCE = 50;
const PURSUE_STOP_DISTANCE = 30; 
const DISENGAGE_DISTANCE = 10;
const DISENGAGE_RELEASE_DISTANCE = 16;
const DISENGAGE_TICKS = 80;
const SNIFF_RADIUS_START = 72;
const SNIFF_RADIUS_MIN = ORBIT_TRIGGER_DISTANCE + 4;
const SNIFF_TIGHTEN_PER_TICK = 0.15; //test
const SNIFF_ORBIT_SPEED = 0.71; //test
const SNIFF_RADIAL_CORR = 0.065;
const DISTRACT_AREA_RADIUS = 34;
const SNIFF_PLAYER_AHEAD = 32;

const ROAM_SPEED = 0.07;
const APPROACH_SPEED = 0.30;
const ORBIT_SPEED = 0.10;
const PURSUE_SPEED = 0.26;
const DISENGAGE_SPEED = 0.14;

const SLOWDOWN_NEAR_DISTANCE = 120;
const MIN_NEAR_SPEED_SCALE = 0.62;

const ORBIT_RADIUS_MAX = 30;
const ORBIT_RADIUS_MIN = 20;
const ORBIT_TIGHTEN_PER_TICK = 0.152;

const HOVER_APPROACH = 10;
const HOVER_ORBIT = 12;
const HOVER_PURSUE = 8;

const BASE_TURN_SPEED = 0.45;
const MOTION_LERP = 0.14;
const VERTICAL_LERP = 0.14;
const MAX_VERTICAL_STEP = 0.28;
// Facing and orbit tuning
const SNIFF_FACE_TURN_SPEED = 0.28; // slower yaw step when sniffing/orbiting
const LOOK_AHEAD_DISTANCE = 8; // how far ahead to look along tangent
const ORBIT_ANGLE_JITTER = 0.38; // radians of angular jitter for more organic circling
const ORBIT_RADIUS_JITTER = 2.4; // blocks of radius jitter

const DISTRACTION_ROLL_MIN = 120;
const DISTRACTION_ROLL_JITTER = 220;
const DISTRACTION_CHANCE = 0.06;
const DISTRACTION_DURATION = 12 * 20;
const DISTRACTION_FORCE_TICKS = 20 * 180;

const NOISE_CAP = 600;
const NOISE_DECAY_PER_TICK = 0.04;
const NOISE_TRIGGER_SCALE = 80;
const NOISE_MIN_TO_TRIGGER = 4;
const NOISE_TRIGGER_MIN_CHANCE = 0.03;
const NOISE_TRIGGER_MAX_CHANCE = 0.65;
const NOISE_CHASE_TICKS = 60 * 20;
const NOISE_AFTER_TRIGGER_FACTOR = 0.45;

// Noise-based pursuit tuning
const NOISE_PURSUIT_THRESHOLD = 400; // below -> always sniff; above -> pursue
const NOISE_PURSUIT_MAX_REF = 600; // noise value at which pursuit speed reaches max
const MAX_PURSUIT_SPEED = 0.45; // top speed when noise is very high

const NOISE_GAIN_EXPLOSION = 38;
const NOISE_GAIN_FIREWORK = 8;
const NOISE_GAIN_MOB_DEATH = 6;
const NOISE_GAIN_PLAYER_DEATH = 18;
const NOISE_GAIN_SCRIPTED = 20;

// radius used by world events to add noise (smaller than full sniff radius)
const NOISE_EVENT_RADIUS = 90;

const ENABLE_AWARENESS_FOG = true;
const AWARENESS_FOG_ID = "decayed:storm_awareness";
const AWARENESS_FOG_LAYER = "decayed_storm_awareness";
const AWARENESS_FOG_RADIUS = 180;
const AWARENESS_FOG_RADIUS_SQ = AWARENESS_FOG_RADIUS * AWARENESS_FOG_RADIUS;
const AWARENESS_FOG_SYNC_TICKS = 20;

const NOISE_DEBUG_RANGE = 120;
const DEBUG_FORCE_DEFAULT_TICKS = 20 * 20;
const DEBUG_FORCE_MAX_TICKS = 20 * 300;

const stormStates = new Map();
const amuletPlayers = new Set();
const foggedPlayers = new Set();
const deathNoiseSeenTick = new Map();
const noiseDebug = {
  enabled: false,
};

const getSkinId = (entity) => {
  try {
    return entity.getComponent("minecraft:skin_id")?.value ?? 0;
  } catch {
    return 0;
  }
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function distSq3(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function distSqXZ(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

function hash01(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return (h >>> 0) / 0xffffffff;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const tt = clamp(t, 0, 1);
  return tt * tt * (3 - 2 * tt);
}

function yawToTarget(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return (Math.atan2(-dx, dz) * 180) / Math.PI;
}

function wrapYawDiff(targetYaw, currentYaw) {
  return ((targetYaw - currentYaw + 540) % 360) - 180;
}

function stepYaw(currentYaw, targetYaw, stepDeg) {
  const diff = wrapYawDiff(targetYaw, currentYaw);
  const step = Math.abs(diff) < stepDeg ? diff : Math.sign(diff) * stepDeg;
  return (currentYaw + step + 360) % 360;
}

function normalize2(x, z) {
  const len = Math.hypot(x, z) || 1;
  return { x: x / len, z: z / len };
}

function normalize3(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

function rotate2(x, z, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: x * c - z * s, z: x * s + z * c };
}

function hasFamily(entity, family) {
  try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily?.(family);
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

function isSpectator(player) {
  try {
    return player.getGameMode?.() === "spectator";
  } catch {
    return false;
  }
}

function isManagedStormDragon(dragon) {
  if (!dragon?.isValid?.()) return false;
  if (dragon.typeId !== "minecraft:ender_dragon") return false;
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

function playerHasAmulet(player) {
  try {
    const container = player.getComponent("inventory")?.container;
    if (!container) return false;
    const size = container.size ?? 0;
    for (let i = 0; i < size; i++) {
      const item = container.getItem(i);
      if (item?.typeId === "decayed:amulet") return true;
    }
  } catch {}
  return false;
}

function isAmuletItemEntity(entity) {
  if (!entity?.isValid?.()) return false;
  try {
    const stack = entity.getComponent("item")?.itemStack;
    return stack?.typeId === "decayed:amulet";
  } catch {
    return false;
  }
}

function buildPlayerGroups(players) {
  const groups = [];
  const visited = new Set();

  for (let i = 0; i < players.length; i++) {
    if (visited.has(i)) continue;
    visited.add(i);

    const queue = [i];
    const members = [];

    while (queue.length) {
      const idx = queue.pop();
      const a = players[idx];
      members.push(a);

      for (let j = 0; j < players.length; j++) {
        if (visited.has(j)) continue;
        const b = players[j];
        if (distSqXZ(a.location, b.location) > GROUP_LINK_D2) continue;
        visited.add(j);
        queue.push(j);
      }
    }

    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const p of members) {
      sx += p.location.x;
      sy += p.location.y;
      sz += p.location.z;
    }

    const centroid = {
      x: sx / members.length,
      y: sy / members.length,
      z: sz / members.length,
    };

    const sortedIds = members.map((p) => p.id).sort();
    groups.push({
      id: sortedIds.join("|"),
      players: members,
      size: members.length,
      centroid,
    });
  }

  return groups;
}

function findLargestNearbyGroup(groups, origin) {
  let best = null;
  for (const g of groups) {
    const d2 = distSqXZ(origin, g.centroid);

    if (!best) {
      best = g;
      continue;
    }

    if (g.size > best.size) {
      best = g;
      continue;
    }

    if (g.size === best.size && d2 < distSqXZ(origin, best.centroid)) {
      best = g;
    }
  }
  return best;
}

function findNearestPlayer(players, origin) {
  let best = null;
  let bestD2 = Infinity;
  for (const p of players) {
    const d2 = distSqXZ(p.location, origin);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = p;
    }
  }
  if (!best) return null;
  return { player: best, distSq: bestD2 };
}

function asGroupTarget(group, source, forcePursuit = false) {
  return {
    kind: "group",
    source,
    focusId: group.id,
    anchor: group.centroid,
    groupSize: group.size,
    forcePursuit,
    tightenOrbit: true,
    holdArea: false,
  };
}

function asPlayerTarget(player, source, forcePursuit = false) {
  return {
    kind: "player",
    source,
    focusId: player.id,
    anchor: player.location,
    entity: player,
    groupSize: 1,
    forcePursuit,
    tightenOrbit: true,
    holdArea: false,
  };
}

function asPointTarget(point, source, forcePursuit = false) {
  return {
    kind: "point",
    source,
    focusId: `${source}_${Math.floor(point.x)}_${Math.floor(point.z)}`,
    anchor: point,
    groupSize: 1,
    forcePursuit,
    tightenOrbit: true,
    holdArea: false,
  };
}

function pickAmuletTarget(dragon, playersInDim, groups) {
  if (dragon.dimension.id === "minecraft:nether") return null;

  const carriers = playersInDim.filter((p) => amuletPlayers.has(p.id));
  if (carriers.length) {
    let bestCarrierGroup = null;
    for (const g of groups) {
      let hasCarrier = false;
      for (const p of g.players) {
        if (amuletPlayers.has(p.id)) {
          hasCarrier = true;
          break;
        }
      }
      if (!hasCarrier) continue;

      if (!bestCarrierGroup) {
        bestCarrierGroup = g;
        continue;
      }

      const d2 = distSqXZ(dragon.location, g.centroid);
      const bestD2 = distSqXZ(dragon.location, bestCarrierGroup.centroid);
      if (g.size > bestCarrierGroup.size || (g.size === bestCarrierGroup.size && d2 < bestD2)) {
        bestCarrierGroup = g;
      }
    }

    if (bestCarrierGroup) return asGroupTarget(bestCarrierGroup, "amulet_group", true);

    let nearestCarrier = null;
    let bestD2 = Infinity;
    for (const p of carriers) {
      const d2 = distSqXZ(dragon.location, p.location);
      if (d2 < bestD2) {
        bestD2 = d2;
        nearestCarrier = p;
      }
    }

    if (nearestCarrier) return asPlayerTarget(nearestCarrier, "amulet_holder", true);
  }

  try {
    const items = dragon.dimension.getEntities({
      type: "item",
      location: dragon.location,
      maxDistance: SNIFF_RADIUS,
    });

    let nearestItem = null;
    let bestD2 = Infinity;

    for (const item of items) {
      if (!isAmuletItemEntity(item)) continue;
      const d2 = distSqXZ(dragon.location, item.location);
      if (d2 < bestD2) {
        bestD2 = d2;
        nearestItem = item;
      }
    }

    if (!nearestItem) return null;

    let nearestGroup = null;
    let nearestGroupD2 = Infinity;
    for (const g of groups) {
      const d2 = distSqXZ(nearestItem.location, g.centroid);
      if (d2 < nearestGroupD2) {
        nearestGroupD2 = d2;
        nearestGroup = g;
      }
    }

    if (nearestGroup && nearestGroupD2 <= 90 * 90) return asGroupTarget(nearestGroup, "amulet_drop_group", true);

    return asPointTarget(nearestItem.location, "amulet_drop", true);
  } catch {
    return null;
  }
}

function forwardPointFromPlayer(player, ahead = SNIFF_PLAYER_AHEAD) {
  try {
    if (!player?.isValid?.()) return { x: player.location.x, y: player.location.y, z: player.location.z };
    const rot = player.getRotation?.() ?? { x: 0, y: 0 };
    const yawRad = ((rot.y ?? 0) * Math.PI) / 180;
    const fx = -Math.sin(yawRad);
    const fz = Math.cos(yawRad);
    return { x: player.location.x + fx * ahead, y: player.location.y, z: player.location.z + fz * ahead };
  } catch {
    return { x: player.location.x, y: player.location.y, z: player.location.z };
  }
}

function pickDistractionTarget(baseTarget, groups, players, dragon) {
  const altGroups = groups.filter((g) => g.id !== baseTarget.focusId);
  let anchor = null;

  if (altGroups.length && Math.random() < 0.7) {
    altGroups.sort((a, b) => {
      if (b.size !== a.size) return b.size - a.size;
      return distSqXZ(dragon.location, a.centroid) - distSqXZ(dragon.location, b.centroid);
    });
    anchor = altGroups[0].centroid;
  }

  if (!anchor) {
    const altPlayers = players.filter((p) => p.id !== baseTarget.focusId);
    if (!altPlayers.length) return null;
    const idx = Math.floor(Math.random() * altPlayers.length);
    const ap = altPlayers[idx];
    anchor = forwardPointFromPlayer(ap, Math.max(12, DISTRACT_AREA_RADIUS));
  }

  const p = asPointTarget({ x: anchor.x, y: anchor.y, z: anchor.z }, "distraction_area");
  p.tightenOrbit = false;
  p.holdArea = true;
  return p;
}

function resolveStormTarget(dragon, state) {
  const now = system.currentTick;
  if (state.debugForceUntil <= now && state.debugForceMode !== null) {
    state.debugForceMode = null;
    state.debugForceUntil = 0;
  }
  const forcedMode = state.debugForceUntil > now ? state.debugForceMode : null;

  if (now < state.nextTargetTick && state.target) return state.target;

  const playersInDim = (cache.players || []).filter(
    (p) => p?.isValid?.() && p.dimension.id === dragon.dimension.id && !isSpectator(p)
  );

  if (!playersInDim.length) {
    state.target = null;
    state.nextTargetTick = now + TARGET_REFRESH_TICKS;
    state.distraction = null;
    state.distractionUntil = 0;
    return null;
  }

  const groups = buildPlayerGroups(playersInDim);
  const defaultGroup = findLargestNearbyGroup(groups, dragon.location);

  let target = null;
  if (defaultGroup) {
    target = asGroupTarget(defaultGroup, "largest_group");
  } else {
    const nearest = findNearestPlayer(playersInDim, dragon.location);
    if (nearest) target = asPlayerTarget(nearest.player, "nearest_player");
  }

  const amuletTarget = pickAmuletTarget(dragon, playersInDim, groups);
  if (amuletTarget) target = amuletTarget;

  if (target) {
    if (forcedMode === "distracted") {
      if (!state.debugDistractAnchor || now >= state.debugDistractAnchorUntil) {
        let debugDistracted = pickDistractionTarget(target, groups, playersInDim, dragon);
        if (!debugDistracted) {
          const ang = hash01(`${dragon.id}_dbg_d_${now}`) * Math.PI * 2;
          const off = DISTRACT_AREA_RADIUS;
          debugDistracted = asPointTarget(
            {
              x: target.anchor.x + Math.cos(ang) * off,
              y: target.anchor.y,
              z: target.anchor.z + Math.sin(ang) * off,
            },
            "debug_distracted"
          );
          debugDistracted.tightenOrbit = false;
          debugDistracted.holdArea = true;
        }
        state.debugDistractAnchor = {
          x: debugDistracted.anchor.x,
          y: debugDistracted.anchor.y,
          z: debugDistracted.anchor.z,
        };
        state.debugDistractAnchorUntil = state.debugForceUntil;
      }
      const fixed = asPointTarget(
        {
          x: state.debugDistractAnchor.x,
          y: state.debugDistractAnchor.y,
          z: state.debugDistractAnchor.z,
        },
        "debug_distracted_area"
      );
      fixed.tightenOrbit = false;
      fixed.holdArea = true;
      target = fixed;
    } else {
      state.debugDistractAnchor = null;
      state.debugDistractAnchorUntil = 0;
      const hasAlternatives = playersInDim.length > 1;
      const forceDistract = hasAlternatives && (now - (state.lastDistractionTick ?? 0) >= DISTRACTION_FORCE_TICKS);

      if (now >= state.nextDistractionRoll || forceDistract) {
        state.nextDistractionRoll =
          now + DISTRACTION_ROLL_MIN + Math.floor(Math.random() * DISTRACTION_ROLL_JITTER);

        if (forceDistract || (hasAlternatives && Math.random() < DISTRACTION_CHANCE)) {
          const distraction = pickDistractionTarget(target, groups, playersInDim, dragon);
          if (distraction) {
            state.distraction = distraction;
            state.distractionUntil = now + DISTRACTION_DURATION;
            state.lastDistractionTick = now;
          }
        }
      }

      if (state.distraction && now < state.distractionUntil) {
        target = state.distraction;
      } else if (state.distraction && now >= state.distractionUntil) {
        state.distraction = null;
      }
    }
  }

  state.target = target;
  state.nextTargetTick = now + TARGET_REFRESH_TICKS;
  return target;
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

  const nx0 = lerp(n00, n10, tx);
  const nx1 = lerp(n01, n11, tx);
  return lerp(nx0, nx1, tz) * 2 - 1;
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

function getNearestPlayerDistance(dragon) {
  const players = cache.players || [];
  let best = Infinity;

  for (const p of players) {
    if (!p?.isValid?.() || isSpectator(p)) continue;
    if (p.dimension.id !== dragon.dimension.id) continue;
    const d2 = distSqXZ(dragon.location, p.location);
    if (d2 < best) best = d2;
  }

  return best === Infinity ? Infinity : Math.sqrt(best);
}

function getStormState(dragon) {
  let st = stormStates.get(dragon.id);
  if (st) return st;

  const seedA = hash01(`${dragon.id}_a`);
  const seedB = hash01(`${dragon.id}_b`);

  st = {
    seedA,
    seedB,
    motionX: 0,
    motionY: 0,
    motionZ: 0,
    orbitRadius: ORBIT_RADIUS_MAX,
    sniffRadius: SNIFF_RADIUS_START,
    orbitDir: hash01(`${dragon.id}_orbit`) > 0.5 ? 1 : -1,
    nextOrbitFlip: 0,
    disengageUntil: 0,
    chaseUntil: 0,
    noise: 0,
    nextTargetTick: 0,
    target: null,
    nextDistractionRoll: 0,
    lastDistractionTick: system.currentTick,
    distraction: null,
    distractionUntil: 0,
    debugDistractAnchor: null,
    debugDistractAnchorUntil: 0,
    debugForceMode: null,
    debugForceUntil: 0,
    baseHoverY: dragon.location.y,
    mode: "roam",
  };

  stormStates.set(dragon.id, st);
  return st;
}

function addNoiseToStorm(dragon, amount) {
  if (!dragon?.isValid?.()) return;
  const state = getStormState(dragon);
  state.noise = clamp(state.noise + amount, 0, NOISE_CAP);
}

function findNearestStormInfo(dimension, location) {
  if (!dimension || !location) return null;
  let best = null;
  let bestD2 = Infinity;

  for (const dragon of cache.dragons || []) {
    if (!isManagedStormDragon(dragon)) continue;
    if (dragon.dimension.id !== dimension.id) continue;
    const d2 = distSqXZ(dragon.location, location);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = dragon;
    }
  }

  if (!best) return null;
  return {
    dragon: best,
    dist: Math.sqrt(bestD2),
    noise: getStormState(best).noise,
  };
}

function reportNoiseDebug(dimension, location, amount, reason, sourceEntity = null) {
  if (!noiseDebug.enabled) return;

  const nearest = findNearestStormInfo(dimension, location);
  const signed = amount >= 0 ? `+${amount}` : `${amount}`;
  const msg = nearest
    ? `§7[StormNoise] ${signed} (${reason}) -> ${nearest.noise.toFixed(1)} at ${Math.floor(nearest.dist)}b`
    : `§7[StormNoise] ${signed} (${reason}) -> no storm in sniff range`;

  if (sourceEntity?.isValid?.() && sourceEntity.typeId === "minecraft:player") {
    try { sourceEntity.sendMessage(msg); } catch {}
    return;
  }

  if (!dimension || !location) return;
  const players = cache.players || [];
  for (const p of players) {
    if (!p?.isValid?.() || p.dimension.id !== dimension.id) continue;
    if (distSqXZ(p.location, location) > NOISE_DEBUG_RANGE * NOISE_DEBUG_RANGE) continue;
    try { p.sendMessage(msg); } catch {}
  }
}

function addNoiseAtLocation(dimension, location, amount, radius = NOISE_EVENT_RADIUS) {
  if (!dimension || !location) return;
  const effectiveRadius = clamp(radius, 10, SNIFF_RADIUS);
  const radiusSq = effectiveRadius * effectiveRadius;

  const dragons = cache.dragons || [];
  for (const dragon of dragons) {
    if (!isManagedStormDragon(dragon)) continue;
    if (dragon.dimension.id !== dimension.id) continue;
    if (distSqXZ(dragon.location, location) > radiusSq) continue;
    addNoiseToStorm(dragon, amount);
  }
}

function parseNoiseMessage(message) {
  const raw = String(message ?? "").trim();
  if (!raw) return { amount: NOISE_GAIN_SCRIPTED, radius: SNIFF_RADIUS };

  const parts = raw.split(/\s+/);
  const amount = Number(parts[0]);
  const radius = Number(parts[1]);

  return {
    amount: Number.isFinite(amount) ? amount : NOISE_GAIN_SCRIPTED,
    radius: Number.isFinite(radius) ? clamp(radius, 20, SNIFF_RADIUS) : SNIFF_RADIUS,
  };
}

function reportNoiseStatusToPlayer(player) {
  if (!player?.isValid?.()) return;
  const nearest = findNearestStormInfo(player.dimension, player.location);
  const msg = nearest
    ? `§7[StormNoise] nearest=${nearest.noise.toFixed(1)} distance=${Math.floor(nearest.dist)}`
    : "§7[StormNoise] no storm nearby";
  try { player.sendMessage(msg); } catch {}
}

function addDeathNoise(entity, amount, reason) {
  if (!entity?.isValid?.()) return;
  const now = system.currentTick;
  const key = entity.id;
  const last = deathNoiseSeenTick.get(key) ?? -99999;
  if (now - last < 20) return;
  deathNoiseSeenTick.set(key, now);
  addNoiseAtLocation(entity.dimension, entity.location, amount, NOISE_EVENT_RADIUS);
  reportNoiseDebug(entity.dimension, entity.location, amount, reason);
}

function parseDebugDurationTicks(message, defaultTicks = DEBUG_FORCE_DEFAULT_TICKS) {
  const raw = String(message ?? "").trim();
  if (!raw) return defaultTicks;
  const sec = Number(raw.split(/\s+/)[0]);
  if (!Number.isFinite(sec)) return defaultTicks;
  return clamp(Math.floor(sec * 20), 20, DEBUG_FORCE_MAX_TICKS);
}

function getManagedStorms() {
  const out = [];
  for (const dragon of cache.dragons || []) {
    if (!isManagedStormDragon(dragon)) continue;
    out.push(dragon);
  }
  return out;
}

function getDebugStormCandidates(sourceEntity) {
  const storms = getManagedStorms();
  if (!sourceEntity?.isValid?.()) return storms;

  const sameDim = storms.filter((s) => s.dimension.id === sourceEntity.dimension.id);
  if (!sameDim.length) return [];

  if (sourceEntity.typeId === "minecraft:player") {
    let best = null;
    let bestD2 = Infinity;
    for (const s of sameDim) {
      const d2 = distSqXZ(s.location, sourceEntity.location);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = s;
      }
    }
    return best ? [best] : [];
  }

  return sameDim;
}

function forceStormDebugMode(mode, durationTicks, sourceEntity = null) {
  const storms = getDebugStormCandidates(sourceEntity);
  const until = system.currentTick + durationTicks;
  for (const storm of storms) {
    const state = getStormState(storm);
    state.debugForceMode = mode;
    state.debugForceUntil = until;
    if (mode === "straight") state.chaseUntil = Math.max(state.chaseUntil, until);
  }
  return storms.length;
}

function clearStormDebugMode(sourceEntity = null) {
  const storms = getDebugStormCandidates(sourceEntity);
  for (const storm of storms) {
    const state = getStormState(storm);
    state.debugForceMode = null;
    state.debugForceUntil = 0;
  }
  return storms.length;
}

function readStormDebug(sourceEntity) {
  if (!sourceEntity?.isValid?.() || sourceEntity.typeId !== "minecraft:player") return;
  const storms = getManagedStorms().filter((s) => s.dimension.id === sourceEntity.dimension.id);
  if (!storms.length) {
    try { sourceEntity.sendMessage("[StormDebug] no storms in this dimension"); } catch {}
    return;
  }

  storms.sort((a, b) => distSqXZ(a.location, sourceEntity.location) - distSqXZ(b.location, sourceEntity.location));
  const list = storms.slice(0, 3);

  for (const s of list) {
    const st = getStormState(s);
    const dist = Math.floor(Math.sqrt(distSqXZ(s.location, sourceEntity.location)));
    const forced = st.debugForceUntil > system.currentTick ? st.debugForceMode : "auto";
    try {
      sourceEntity.sendMessage(
        `[StormDebug] ${s.id.slice(0, 8)} dist=${dist} mode=${st.mode} forced=${forced} noise=${st.noise.toFixed(1)}`
      );
    } catch {}
  }
}

function applyMovement(dragon, state, desired, desiredY, targetAnchor, turnSpeed) {
  const loc = dragon.location;
  const rot = dragon.getRotation();

  state.motionX += (desired.x - state.motionX) * MOTION_LERP;
  state.motionZ += (desired.z - state.motionZ) * MOTION_LERP;

  const yVelTarget = clamp((desiredY - loc.y) * 0.08, -MAX_VERTICAL_STEP, MAX_VERTICAL_STEP);
  state.motionY += (yVelTarget - state.motionY) * VERTICAL_LERP;

  const lookPoint = targetAnchor ?? {
    x: loc.x + state.motionX * 6,
    y: loc.y,
    z: loc.z + state.motionZ * 6,
  };

  const baseYaw = yawToTarget(loc, lookPoint);
  const turnBoost = clamp(StormAI.alertness ?? 0, 0, 3) * 0.18;
  const bias = StormAI.currentRotationBias ?? 0;
  const useTurn = (typeof turnSpeed === "number" ? turnSpeed : BASE_TURN_SPEED) + turnBoost;
  const newYaw = stepYaw(rot.y, baseYaw + bias, useTurn);

  try {
    dragon.teleport(
      {
        x: loc.x + state.motionX,
        y: loc.y + state.motionY,
        z: loc.z + state.motionZ,
      },
      {
        rotation: { x: rot.x, y: newYaw },
        keepVelocity: false,
      }
    );
  } catch {}
}

function updateStormMovement(dragon, state, target) {
  const tick = system.currentTick;
  const loc = dragon.location;
  const organic = computeOrganicVector(dragon, state, tick);
  const forcedMode = state.debugForceUntil > tick ? state.debugForceMode : null;

  state.noise = Math.max(0, state.noise - NOISE_DECAY_PER_TICK);

  const nearestPlayerDistance = getNearestPlayerDistance(dragon);
  const nearT = nearestPlayerDistance === Infinity
    ? 0
    : clamp((SLOWDOWN_NEAR_DISTANCE - nearestPlayerDistance) / SLOWDOWN_NEAR_DISTANCE, 0, 1);
  const nearScale = lerp(1, MIN_NEAR_SPEED_SCALE, nearT);

  let mode = "roam";
  let desiredDir = { x: organic.x, z: organic.z };
  let desiredSpeed = ROAM_SPEED * nearScale;
  let desiredY = state.baseHoverY + Math.sin(tick * 0.02 + state.seedA * Math.PI * 2) * 4;
  let anchor = null;
  let tangent = null;

  if (target) {
    anchor = target.anchor;
    const forcePursuit = target.forcePursuit === true;
    const forceStraight = forcedMode === "straight";
    const isDistractedArea = target.holdArea === true || forcedMode === "distracted";
    const allowSniffTighten = target.tightenOrbit !== false;

    // Noise-driven behavior: below threshold => force sniff; above => force pursue
    const noiseHigh = state.noise >= NOISE_PURSUIT_THRESHOLD;
    const noiseLow = state.noise < NOISE_PURSUIT_THRESHOLD;
    const forceSniff = forcedMode === "sniff" || noiseLow;

    // when sniffing or distracted, prefer a point ahead of the player (direction they're facing)
    if ((isDistractedArea || forceSniff) && target.entity?.isValid?.()) {
      try {
        const p = target.entity;
        if (p.dimension.id === dragon.dimension.id) {
          anchor = forwardPointFromPlayer(p, Math.max(12, Math.min(SNIFF_PLAYER_AHEAD, 48)));
        }
      } catch {}
    }

    const dx = anchor.x - loc.x;
    const dz = anchor.z - loc.z;
    const dist = Math.hypot(dx, dz) || 1;
    const toTarget = { x: dx / dist, z: dz / dist };

    if (dist < DISENGAGE_DISTANCE) state.disengageUntil = tick + DISENGAGE_TICKS;

    if (tick % 20 === 0 && tick >= state.chaseUntil && dist <= SNIFF_RADIUS) {
      const triggerChance = clamp(
        NOISE_TRIGGER_MIN_CHANCE + state.noise / NOISE_TRIGGER_SCALE,
        0,
        NOISE_TRIGGER_MAX_CHANCE
      );
      if (state.noise >= NOISE_MIN_TO_TRIGGER && Math.random() < triggerChance) {
        state.chaseUntil = tick + NOISE_CHASE_TICKS;
        state.noise *= NOISE_AFTER_TRIGGER_FACTOR;
      }
    }

    const inStraightPursuit = forceStraight
      ? true
      : (state.chaseUntil > tick || forcePursuit) && dist > PURSUE_STOP_DISTANCE;

    if (state.disengageUntil > tick || dist < DISENGAGE_RELEASE_DISTANCE) {
      mode = "disengage";
      const away = normalize2(-toTarget.x + organic.x * 0.25, -toTarget.z + organic.z * 0.25);
      desiredDir = away;
      desiredSpeed = DISENGAGE_SPEED;
      desiredY = anchor.y + HOVER_ORBIT + 2;
      state.orbitRadius = ORBIT_RADIUS_MAX;
    } else if (noiseHigh && !isDistractedArea) {
      // noise above threshold: pursue and scale speed by noise amount
      mode = "pursue";
      desiredDir = toTarget;
      const noiseT = clamp(
        (state.noise - NOISE_PURSUIT_THRESHOLD) / Math.max(1, NOISE_PURSUIT_MAX_REF - NOISE_PURSUIT_THRESHOLD),
        0,
        1
      );
      desiredSpeed = lerp(PURSUE_SPEED, MAX_PURSUIT_SPEED, noiseT) * nearScale;
      desiredY = anchor.y + HOVER_PURSUE;
    } else if (inStraightPursuit && !forceSniff && !isDistractedArea) {
      mode = "pursue";
      desiredDir = toTarget;
      desiredSpeed = PURSUE_SPEED;
      desiredY = anchor.y + HOVER_PURSUE;
    } else if (forceSniff || isDistractedArea || dist > ORBIT_TRIGGER_DISTANCE) {
      mode = isDistractedArea ? "distracted" : (forceSniff ? "sniff_debug" : "sniff");

      const wasSniffLike = state.mode === "sniff" || state.mode === "sniff_debug" || state.mode === "distracted";
      if (!wasSniffLike) {
        state.sniffRadius = clamp(
          Math.max(dist * 0.72, ORBIT_TRIGGER_DISTANCE + 10),
          SNIFF_RADIUS_MIN + 4,
          SNIFF_RADIUS_START
        );
      }

      if (isDistractedArea) {
        state.sniffRadius = DISTRACT_AREA_RADIUS;
      } else if (allowSniffTighten || forceSniff) {
        state.sniffRadius = Math.max(
          SNIFF_RADIUS_MIN,
          state.sniffRadius - SNIFF_TIGHTEN_PER_TICK * Math.max(1, target.groupSize * 0.4)
        );
      }

      if (tick >= state.nextOrbitFlip) {
        state.nextOrbitFlip = tick + 220 + Math.floor(Math.random() * 260);
        if (Math.random() < 0.28) state.orbitDir *= -1;
      }

      const desiredRadius = isDistractedArea ? DISTRACT_AREA_RADIUS : state.sniffRadius;
      const rx = loc.x - anchor.x;
      const rz = loc.z - anchor.z;
      const rLen = Math.hypot(rx, rz) || 1;
      const rnx = rx / rLen;
      const rnz = rz / rLen;

      const tx = -rnz * state.orbitDir;
      const tz = rnx * state.orbitDir;
      tangent = { x: tx, z: tz };

      const radialErr = rLen - desiredRadius;
      const radialCorr = clamp(-radialErr * SNIFF_RADIAL_CORR, -0.24, 0.24);

      const sniffVec = normalize2(
        tx * SNIFF_ORBIT_SPEED + rnx * radialCorr + organic.x * 0.035,
        tz * SNIFF_ORBIT_SPEED + rnz * radialCorr + organic.z * 0.035
      );

      desiredDir = sniffVec;
      const farScale = clamp(rLen / Math.max(1, desiredRadius), 0.9, 1.35);
      desiredSpeed = (isDistractedArea ? ROAM_SPEED * 1.2 : APPROACH_SPEED) * nearScale * farScale;
      desiredY = anchor.y + HOVER_ORBIT + Math.sin(tick * 0.028 + state.seedB * 8) * 1.6;
      state.orbitRadius = clamp(desiredRadius, ORBIT_RADIUS_MIN, ORBIT_RADIUS_MAX);
    } else {
      mode = "orbit";

      if (state.mode !== "orbit") {
        state.orbitRadius = clamp(dist + 8, ORBIT_RADIUS_MIN, ORBIT_RADIUS_MAX);
      }

      if (tick >= state.nextOrbitFlip) {
        state.nextOrbitFlip = tick + 200 + Math.floor(Math.random() * 220);
        if (Math.random() < 0.35) state.orbitDir *= -1;
      }

      state.orbitRadius = Math.max(
        ORBIT_RADIUS_MIN,
        state.orbitRadius - ORBIT_TIGHTEN_PER_TICK * Math.max(1, target.groupSize * 0.4)
      );

      const rx = loc.x - anchor.x;
      const rz = loc.z - anchor.z;
      const rLen = Math.hypot(rx, rz) || 1;
      const rnx = rx / rLen;
      const rnz = rz / rLen;

      const tx = -rnz * state.orbitDir;
      const tz = rnx * state.orbitDir;
      tangent = { x: tx, z: tz };

      const radialErr = rLen - state.orbitRadius;
      const radialCorr = clamp(-radialErr * 0.07, -0.26, 0.26);

      const orbitVec = normalize2(
        tx * ORBIT_SPEED + rnx * radialCorr + organic.x * 0.05,
        tz * ORBIT_SPEED + rnz * radialCorr + organic.z * 0.05
      );

      desiredDir = orbitVec;
      desiredSpeed = ORBIT_SPEED * nearScale;
      desiredY = anchor.y + HOVER_ORBIT + Math.sin(tick * 0.03 + state.seedB * 8) * 2.2;
    }
  }

  state.mode = mode;

  // compute lookTarget and optional slower turn speed when circling/sniffing
  let lookTarget = anchor;
  let turnSpeed = undefined;
  if (
    tangent &&
    (mode === "sniff" || mode === "sniff_debug" || mode === "distracted" || mode === "orbit")
  ) {
    try {
      const tNoise = valueNoise2(loc.x * 0.03 + tick * 0.006, loc.z * 0.03 + tick * 0.006, state.seedA + 7);
      const jitterAngle = tNoise * ORBIT_ANGLE_JITTER;
      const rotated = rotate2(tangent.x, tangent.z, jitterAngle);
      const rv = normalize2(rotated.x, rotated.z);

      const rNoise = valueNoise2(loc.x * 0.05 + tick * 0.01, loc.z * 0.05 + tick * 0.01, state.seedB + 13);
      const radiusJ = rNoise * ORBIT_RADIUS_JITTER;

      const lookAhead = Math.max(LOOK_AHEAD_DISTANCE, Math.abs(radiusJ) + LOOK_AHEAD_DISTANCE);
      lookTarget = { x: loc.x + rv.x * lookAhead, y: loc.y + 0.5, z: loc.z + rv.z * lookAhead };
      turnSpeed = SNIFF_FACE_TURN_SPEED;
    } catch {}
  }

  const desired = normalize3(desiredDir.x, 0, desiredDir.z);
  applyMovement(
    dragon,
    state,
    { x: desired.x * desiredSpeed, z: desired.z * desiredSpeed },
    desiredY,
    lookTarget,
    turnSpeed
  );
}

function reconcileAwarenessFog(chasingStorms) {
  if (!ENABLE_AWARENESS_FOG) return;
  if (system.currentTick % AWARENESS_FOG_SYNC_TICKS !== 0) return;

  const players = (cache.players || []).filter((p) => p?.isValid?.() && !isSpectator(p));
  const shouldFog = new Set();

  for (const p of players) {
    const pLoc = p.location;
    let needsFog = false;

    for (const s of chasingStorms) {
      if (s.dimensionId !== p.dimension.id) continue;
      if (distSqXZ(pLoc, s.location) <= AWARENESS_FOG_RADIUS_SQ) {
        needsFog = true;
        break;
      }
    }

    if (needsFog) {
      shouldFog.add(p.id);
      if (!foggedPlayers.has(p.id)) {
        try {
          p.runCommandAsync(`fog @s push ${AWARENESS_FOG_ID} ${AWARENESS_FOG_LAYER}`);
        } catch {}
      }
    }
  }

  for (const id of foggedPlayers) {
    if (shouldFog.has(id)) continue;
    const player = players.find((p) => p.id === id);
    if (player) {
      try {
        player.runCommandAsync(`fog @s pop ${AWARENESS_FOG_LAYER}`);
      } catch {}
    }
  }

  foggedPlayers.clear();
  for (const id of shouldFog) foggedPlayers.add(id);
}

system.runInterval(() => {
  const dragons = cache.dragons || [];
  if (!dragons.length) {
    stormStates.clear();
    reconcileAwarenessFog([]);
    return;
  }

  const aliveStormIds = new Set();
  const chasingStorms = [];

  for (const dragon of dragons) {
    if (!isManagedStormDragon(dragon)) continue;
    aliveStormIds.add(dragon.id);

    const state = getStormState(dragon);
    const target = resolveStormTarget(dragon, state);

    updateStormMovement(dragon, state, target);

    if (state.chaseUntil > system.currentTick) {
      chasingStorms.push({ dimensionId: dragon.dimension.id, location: dragon.location });
    }
  }

  for (const id of stormStates.keys()) {
    if (!aliveStormIds.has(id)) stormStates.delete(id);
  }

  if (deathNoiseSeenTick.size > 512 && system.currentTick % 100 === 0) {
    const cutoff = system.currentTick - 200;
    for (const [id, t] of deathNoiseSeenTick.entries()) {
      if (t < cutoff) deathNoiseSeenTick.delete(id);
    }
  }

  reconcileAwarenessFog(chasingStorms);
}, TICK_INTERVAL);

system.runInterval(() => {
  amuletPlayers.clear();
  const players = cache.players || [];
  for (const p of players) {
    if (!p?.isValid?.() || isSpectator(p)) continue;
    if (playerHasAmulet(p)) amuletPlayers.add(p.id);
  }
}, AMULET_SCAN_TICKS);

system.runInterval(() => {
  const dragons = cache.dragons || [];
  if (!dragons.length) return;

  for (const dragon of dragons) {
    if (!dragon?.isValid?.()) continue;
    if (dragon.typeId !== "minecraft:ender_dragon") continue;

    try {
      const health = dragon.getComponent("minecraft:health");
      if (!health) continue;

      const cur = health.currentValue;
      const max = health.defaultValue;
      if (cur <= 0 || cur >= max) continue;

      health.setCurrentValue(Math.min(max, cur + STORM_REGEN_AMOUNT));
    } catch {}
  }
}, STORM_REGEN_INTERVAL);

try {
  world.afterEvents.explosion.subscribe((ev) => {
    try {
      let loc = ev.source?.location;
      if (!loc) {
        const impacted = ev.getImpactedBlocks?.();
        const first = impacted?.[0];
        loc = first?.location ?? first;
      }
      if (!loc) return;
      addNoiseAtLocation(ev.dimension, loc, NOISE_GAIN_EXPLOSION, NOISE_EVENT_RADIUS);
      reportNoiseDebug(ev.dimension, loc, NOISE_GAIN_EXPLOSION, "explosion", ev.source);
    } catch {}
  });
} catch {}

try {
  world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    try {
      if (!entity?.isValid?.()) return;
      if (entity.typeId !== "minecraft:fireworks_rocket") return;
      addNoiseAtLocation(entity.dimension, entity.location, NOISE_GAIN_FIREWORK, NOISE_EVENT_RADIUS);
      reportNoiseDebug(entity.dimension, entity.location, NOISE_GAIN_FIREWORK, "firework");
    } catch {}
  });
} catch {}

try {
  const dieBus = world.afterEvents?.entityDie;
  if (dieBus?.subscribe) {
    dieBus.subscribe((ev) => {
      try {
        const dead = ev.deadEntity;
        if (!dead) return;
        const amount = dead.typeId === "minecraft:player" ? NOISE_GAIN_PLAYER_DEATH : NOISE_GAIN_MOB_DEATH;
        addDeathNoise(dead, amount, dead.typeId === "minecraft:player" ? "player_death" : "mob_death");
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
      if (!health) return;
      if (health.currentValue > 0) return;
      const amount = hurt.typeId === "minecraft:player" ? NOISE_GAIN_PLAYER_DEATH : NOISE_GAIN_MOB_DEATH;
      addDeathNoise(hurt, amount, hurt.typeId === "minecraft:player" ? "player_death_fallback" : "mob_death_fallback");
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
      id !== "decayed:storm_debug_state"
    ) return;

    if (id === "decayed:storm_debug_sniff" || id === "decayed:storm_debug_straight" || id === "decayed:storm_debug_distracted") {
      const ticks = parseDebugDurationTicks(ev.message, DEBUG_FORCE_DEFAULT_TICKS);
      const mode = id === "decayed:storm_debug_sniff"
        ? "sniff"
        : id === "decayed:storm_debug_straight"
          ? "straight"
          : "distracted";
      const count = forceStormDebugMode(mode, ticks, ev.sourceEntity ?? null);
      if (ev.sourceEntity?.isValid?.() && ev.sourceEntity.typeId === "minecraft:player") {
        const sec = (ticks / 20).toFixed(1);
        try { ev.sourceEntity.sendMessage(`[StormDebug] forced '${mode}' for ${sec}s on ${count} storm(s)`); } catch {}
      }
      return;
    }

    if (id === "decayed:storm_debug_clear") {
      const count = clearStormDebugMode(ev.sourceEntity ?? null);
      if (ev.sourceEntity?.isValid?.() && ev.sourceEntity.typeId === "minecraft:player") {
        try { ev.sourceEntity.sendMessage(`[StormDebug] cleared forced mode on ${count} storm(s)`); } catch {}
      }
      return;
    }

    if (id === "decayed:storm_debug_read" || id === "decayed:storm_debug_state") {
      readStormDebug(ev.sourceEntity ?? null);
      return;
    }

    if (id === "decayed:storm_noise_debug") {
      const cmd = String(ev.message ?? "").trim().toLowerCase();
      if (cmd === "on") noiseDebug.enabled = true;
      else if (cmd === "off") noiseDebug.enabled = false;
      else if (cmd === "toggle") noiseDebug.enabled = !noiseDebug.enabled;
      if (ev.sourceEntity?.isValid?.() && ev.sourceEntity.typeId === "minecraft:player") {
        try {
          ev.sourceEntity.sendMessage(`§7[StormNoise] debug ${noiseDebug.enabled ? "ON" : "OFF"}`);
        } catch {}
      }
      return;
    }

    if (id === "decayed:storm_noise_read") {
      if (ev.sourceEntity?.isValid?.() && ev.sourceEntity.typeId === "minecraft:player") {
        reportNoiseStatusToPlayer(ev.sourceEntity);
      }
      return;
    }

    const parsed = parseNoiseMessage(ev.message);
    let amount = parsed.amount;
    if (id === "decayed:storm_noise_add") amount = Math.abs(amount);
    if (id === "decayed:storm_noise_sub") amount = -Math.abs(amount);

    if (ev.sourceEntity?.isValid?.()) {
      addNoiseAtLocation(ev.sourceEntity.dimension, ev.sourceEntity.location, amount, parsed.radius);
      reportNoiseDebug(ev.sourceEntity.dimension, ev.sourceEntity.location, amount, "script_event", ev.sourceEntity);
      return;
    }

    for (const dragon of cache.dragons || []) {
      if (!isManagedStormDragon(dragon)) continue;
      addNoiseToStorm(dragon, amount);
    }
    if (noiseDebug.enabled) {
      const players = cache.players || [];
      for (const p of players) {
        if (!p?.isValid?.()) continue;
        try { p.sendMessage(`§7[StormNoise] global ${amount >= 0 ? "+" : ""}${amount}`); } catch {}
      }
    }
  });
} catch {}

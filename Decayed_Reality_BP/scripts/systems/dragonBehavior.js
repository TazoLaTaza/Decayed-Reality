import { system } from "@minecraft/server";
import { cache } from "./cache";
import { StormAI } from "./stormAI.js";

// -------------------- Severed / orbiting side dragons --------------------

const TARGET_CACHE_TICKS = 20; // reuse target resolution for 1s per dragon
const targetCache = new Map();

const orbitConfig = {
  amplitude: { x: 10, y: 4, z: 10 },
  frequency: {
    x: Math.random() * (0.01125 - 0.005625) + 0.005625,
    y: Math.random() * (0.01125 - 0.005625) + 0.055625,
    z: Math.random() * (0.01125 - 0.005625) + 0.005625
  },
  frequency2: {
    x: Math.random() * (0.01125 - 0.005625) + 0.005625,
    y: Math.random() * (0.01125 - 0.005625) + 0.005625,
    z: Math.random() * (0.01125 - 0.005625) + 0.005625
  }
};

const dragonPhases = new Map();

system.runInterval(() => {
  const dragons = cache.dragons;
  const rightBaseEntity = cache.s_r2[0];
  const leftBaseEntity = cache.s_l2[0];
  const facing = cache.directionHelpers[0];

  if (!facing) return;

  for (const dragon of dragons) {
    if (!dragon || !dragon.isValid?.()) continue;
    if (dragon.hasTag("devour") || dragon.hasTag("splitted") || dragon.hasTag("rage")) continue;

    let origin;
    let frequency;

    if (dragon.hasTag("s_r") && rightBaseEntity) {
      origin = rightBaseEntity.location;
      frequency = orbitConfig.frequency;
    } else if (dragon.hasTag("s_l") && leftBaseEntity) {
      origin = leftBaseEntity.location;
      frequency = orbitConfig.frequency2;
    } else {
      continue;
    }

    let phase = dragonPhases.get(dragon) ?? { x: 0, y: 0, z: 0 };
    const offsetX = Math.sin(phase.x) * orbitConfig.amplitude.x;
    const offsetY = Math.sin(phase.y) * orbitConfig.amplitude.y;
    const offsetZ = Math.sin(phase.z) * orbitConfig.amplitude.z;

    const targetPos = {
      x: origin.x + offsetX,
      y: origin.y + offsetY,
      z: origin.z + offsetZ
    };

    try {
      dragon.teleport(targetPos, { facingLocation: facing.location });
      phase.x += frequency.x;
      phase.y += frequency.y;
      phase.z += frequency.z;
      dragonPhases.set(dragon, phase);
    } catch (err) {
      console.warn("Failed to move severed dragon:", err);
      dragonPhases.delete(dragon);
    }
  }
}, 1);

// -------------------- Wave motion (destroyer-like body + commanded wither high phase) --------------------

function runVariantRide(dragon, variant) {
  // Kept for compatibility; currently not called directly here.
  switch (true) {
    case variant >= 1 && variant <= 12:
      dragon.runCommand("ride @e[type=decayed:storm_head] start_riding @s");
      break;
    case variant === 14:
      dragon.runCommand(
        "ride @e[type=decayed:storm_head,name=bm3,c=1] start_riding @s"
      );
      break;
    case variant === 15:
      dragon.runCommand(
        "ride @e[type=decayed:storm_head,name=bm2,c=1] start_riding @s"
      );
      break;
    case variant >= 16 && variant <= 22:
      dragon.runCommand(
        "ride @e[type=decayed:storm_head,name=bm1,c=1] start_riding @s"
      );
      break;
    default:
      break;
  }
}

const ROT_FACTOR = 0.07;
const STRETCH = 6;
const TIME_SCALE = 0.5;
const IMMUNE_TICKS = 20 * 20;

let t = 0;
const spawnTimes = new WeakMap();

system.runInterval(() => {
  /** @type {any[]} */
  const moving = [];

  // Main storm dragons (ender dragons) excluding management/unused variants
  for (const e of cache.dragons) {
    if (!e || !e.isValid?.()) continue;
    try {
      const variant = e.getComponent("minecraft:variant")?.value;
      if (![0, 13, 14, 15].includes(variant)) {
        moving.push(e);
      }
    } catch {
      // ignore
    }
  }

  // Commanded withers: reuse wave motion when mark_variant is 29–38
  const commandedWithers = cache.commandedWithers ?? [];
  for (const w of commandedWithers) {
    if (!w || !w.isValid?.()) continue;
    try {
      const mark = w.getComponent("minecraft:mark_variant")?.value ?? 0;
      if (mark >= 29 && mark <= 38) {
        moving.push(w);
      }
    } catch {
      // ignore
    }
  }

  if (!moving.length) {
    t += TIME_SCALE;
    return;
  }

  for (const dragon of moving) {
    if (!dragon || !dragon.isValid?.()) continue;

    if (!spawnTimes.has(dragon)) {
      spawnTimes.set(dragon, system.currentTick);
    }

    const spawnTick = spawnTimes.get(dragon);
    if (system.currentTick - spawnTick < IMMUNE_TICKS) continue;

    const tt = t;

    const wave1 =
      Math.sin(tt / (10 * STRETCH + Math.sin(tt / (80 * STRETCH)) * (5 * STRETCH))) *
      (10 + Math.sin(tt / (45 * STRETCH)) * 8);
    const wave2 =
      Math.sin(tt / (25 * STRETCH + Math.sin(tt / (120 * STRETCH)) * (10 * STRETCH))) *
      (20 + Math.sin(tt / (70 * STRETCH)) * 12);
    const wave3 =
      Math.sin(tt / (60 * STRETCH + Math.sin(tt / (200 * STRETCH)) * (25 * STRETCH))) *
      (15 + Math.sin(tt / (90 * STRETCH)) * 6);

    const number = wave1 + wave2 + wave3;

    try {
      const rot = dragon.getRotation();
      const newYaw = rot.y + number * 0.02;
      const yawRad = (newYaw * Math.PI) / 180;
      const dirX = -Math.sin(yawRad);
      const dirZ = Math.cos(yawRad);
      const loc = dragon.location;

      const newPos = {
        x: loc.x + dirX * ROT_FACTOR,
        y: loc.y,
        z: loc.z + dirZ * ROT_FACTOR
      };

      dragon.teleport(newPos, { rotation: { x: rot.x, y: newYaw } });
    } catch (err) {
      console.warn("Wave motion teleport failed:", err);
    }
  }

  t += TIME_SCALE;
}, 1);

// -------------------- Target helpers (amulet + nearest player) --------------------

/**
 * Returns true if the player has decayed:amulet in their inventory.
 */
function playerHasAmulet(player) {
  try {
    const inv = player.getComponent("inventory");
    const container = inv?.container;
    if (!container) return false;
    const size = container.size ?? 0;
    for (let i = 0; i < size; i++) {
      const it = container.getItem(i);
      if (!it) continue;
      if (it.typeId === "decayed:amulet") return true;
    }
  } catch {
    // ignore
  }
  return false;
}

/**
 * Returns true if this item entity represents an amulet.
 * Either by stack type or by custom name "Amulet".
 */
function isAmuletItemEntity(entity) {
  if (!entity || !entity.isValid?.()) return false;
  try {
    const itemComp = entity.getComponent("item");
    const stack = itemComp?.itemStack;
    if (stack && stack.typeId === "decayed:amulet") return true;
  } catch {
    // ignore
  }
  try {
    const nameComp = entity.getComponent("nameable");
    const tag = nameComp?.nameTag;
    if (tag && tag.trim() === "Amulet") return true;
  } catch {
    // ignore
  }
  return false;
}

function resolveCachedTarget(dragon, players, resolver) {
  const now = system.currentTick;
  const id = dragon.id;

  const cached = targetCache.get(id);
  if (cached && now - cached.tick < TARGET_CACHE_TICKS) {
    const candidate = cached.result;
    if (candidate?.entity?.isValid?.()) {
      return candidate;
    }
  }

  const result = resolver(dragon, players);
  targetCache.set(id, { tick: now, result });
  return result;
}

/**
 * Chooses the current target for the main Wither Storm dragon.
 * Priority:
 *  1) Players holding an amulet.
 *  2) Dropped amulet item entities.
 *  3) Closest player.
 *
 * Returns { entity, distSq } or null.
 */
function findStormTarget(dragon, players) {
  if (!players.length) return null;
  const dLoc = dragon.location;
  const dim = dragon.dimension;
  if (!dim) return null;

  /** @type {{ entity: any, distSq: number } | null} */
  let best = null;

  // 1) Players with an amulet
  for (const p of players) {
    if (!p || !p.isValid?.()) continue;
    if (!playerHasAmulet(p)) continue;
    const dx = p.location.x - dLoc.x;
    const dy = p.location.y - dLoc.y;
    const dz = p.location.z - dLoc.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (!best || distSq < best.distSq) {
      best = { entity: p, distSq };
    }
  }

  // 2) Dropped amulet items around the storm
  try {
    const searchRadius = 160;
    const items = dim.getEntities({
      type: "item",
      location: dLoc,
      maxDistance: searchRadius
    });
    for (const it of items) {
      if (!it || !it.isValid?.()) continue;
      if (!isAmuletItemEntity(it)) continue;
      const dx = it.location.x - dLoc.x;
      const dy = it.location.y - dLoc.y;
      const dz = it.location.z - dLoc.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (!best || distSq < best.distSq) {
        best = { entity: it, distSq };
      }
    }
  } catch {
    // ignore
  }

  if (best) {
    return best;
  }

  // 3) Fallback: closest player
  return findNearestPlayer(dragon, players);
}

/**
 * Returns the closest player to this entity.
 * Returns { entity, distSq } or null.
 */
function findNearestPlayer(entity, players) {
  if (!players.length) return null;
  const loc = entity.location;

  let bestPlayer = null;
  let bestSq = Infinity;

  for (const p of players) {
    if (!p || !p.isValid?.()) continue;
    const dx = p.location.x - loc.x;
    const dy = p.location.y - loc.y;
    const dz = p.location.z - loc.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < bestSq) {
      bestSq = distSq;
      bestPlayer = p;
    }
  }

  if (!bestPlayer) return null;
  return { entity: bestPlayer, distSq: bestSq };
}

// -------------------- Dragon + commanded wither pursue logic --------------------

const MAX_DISTANCE = 90;
const STOP_DISTANCE = 50;
const MOVE_AMOUNT = 0.36;
const ROTATION_SPEED = 0.7; // degrees per tick
const PURSUE_TICK_INTERVAL = 2;
const RAGE_STOP_DISTANCE = 100;

system.runInterval(() => {
  const players = cache.players;
  if (!players.length) return;

  /** @type {any[]} */
  const moving = [];

  // Main storm dragons
  for (const e of cache.dragons) {
    if (!e || !e.isValid?.()) continue;
    try {
      const variant = e.getComponent("minecraft:variant")?.value;
      if (![0, 13, 14, 15].includes(variant)) {
        moving.push(e);
      }
    } catch {
      // ignore
    }
  }

  // Commanded withers use the same "orbit" style when mark_variant is 29–38
  const commandedWithers = cache.commandedWithers ?? [];
  for (const w of commandedWithers) {
    if (!w || !w.isValid?.()) continue;
    try {
      const mark = w.getComponent("minecraft:mark_variant")?.value ?? 0;
      if (mark >= 29 && mark <= 38) {
        moving.push(w);
      }
    } catch {
      // ignore
    }
  }

  if (!moving.length) return;

  for (const dragon of moving) {
    if (!dragon || !dragon.isValid?.()) continue;

    const isStormDragon = dragon.typeId === "minecraft:ender_dragon";

    // Target selection:
    // - Storm dragon: full amulet logic
    // - Commanded wither: closest player only (no amulet priority)
    let targetInfo;
    if (isStormDragon) {
      targetInfo = resolveCachedTarget(dragon, players, findStormTarget);
    } else {
      targetInfo = resolveCachedTarget(dragon, players, findNearestPlayer);
    }

    if (!targetInfo) continue;

    const target = targetInfo.entity;
    const distSq = targetInfo.distSq;
    const dist = Math.sqrt(distSq);

    const dx = target.location.x - dragon.location.x;
    const dz = target.location.z - dragon.location.z;
    let targetYaw = (Math.atan2(-dx, dz) * 180) / Math.PI;

    // --- APPLY AI BIAS (Sector Learning) ---
    // If the Storm has learned a weak side, it offsets its aim to cover it.
    targetYaw += StormAI.currentRotationBias;
    // --------------------------------------

    const rot = dragon.getRotation();
    const currentYaw = rot.y;
    const pitch = rot.x;

    let yawDiff = ((targetYaw - currentYaw + 540) % 360) - 180;
    const yawStep =
      Math.abs(yawDiff) < ROTATION_SPEED
        ? yawDiff
        : Math.sign(yawDiff) * ROTATION_SPEED;
    const newYaw = (currentYaw + yawStep + 360) % 360;

    // Rage only applies to the main storm dragon:
    const isRaging = isStormDragon && dragon.hasTag("rage");

    // If raging and still far away, move straight faster and ignore orbit softening
    if (isRaging && dist > RAGE_STOP_DISTANCE) {
      const yawRad = (newYaw * Math.PI) / 180;
      const dirX = -Math.sin(yawRad);
      const dirZ = Math.cos(yawRad);
      const loc = dragon.location;
      const rageMove = MOVE_AMOUNT * 1.3;

      const newPos = {
        x: loc.x + dirX * rageMove,
        y: loc.y,
        z: loc.z + dirZ * rageMove
      };

      dragon.setRotation({ x: pitch, y: newYaw });
      dragon.teleport(newPos);
      continue;
    }

    // Normal orbit-like behavior: only move when outside STOP_DISTANCE
    if (dist <= STOP_DISTANCE) {
      // Close enough: let wave + bites + other systems handle fine movement
      dragon.setRotation({ x: pitch, y: newYaw });
      continue;
    }

    // Distance-based speed scaling for cinematic approach
    let scale = (dist - STOP_DISTANCE) / (MAX_DISTANCE - STOP_DISTANCE);
    if (scale < 0) scale = 0;
    if (scale > 1) scale = 1;

    // Only move forward when mostly facing the target
    if (Math.abs(yawDiff) < 2) {
      const move = MOVE_AMOUNT * scale;
      if (move > 0) {
        const yawRad = (newYaw * Math.PI) / 180;
        const dirX = -Math.sin(yawRad);
        const dirZ = Math.cos(yawRad);
        const loc = dragon.location;

        const newPos = {
          x: loc.x + dirX * move,
          y: loc.y,
          z: loc.z + dirZ * move
        };

        dragon.setRotation({ x: pitch, y: newYaw });
        dragon.teleport(newPos);
      } else {
        // Only rotate in place
        dragon.setRotation({ x: pitch, y: newYaw });
      }
    } else {
      // Only rotate towards the target this tick
      dragon.setRotation({ x: pitch, y: newYaw });
    }
  }

  if (targetCache.size > 256 && system.currentTick % 200 === 0) {
    targetCache.clear();
  }
}, PURSUE_TICK_INTERVAL);

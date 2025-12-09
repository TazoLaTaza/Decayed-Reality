import { system, world } from "@minecraft/server";
import { cache } from "./cache";

// -------------------- Severed / orbiting side dragons --------------------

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

// -------------------- Rage + amulet target helpers --------------------

const RAGE_STOP_DISTANCE = 100; // distance at which rage pursuit stops and normal behavior resumes

function playerHasAmulet(player) {
  try {
    const inv = player.getComponent("minecraft:inventory");
    const container = inv?.container;
    if (!container) return false;
    for (let i = 0; i < container.size; i++) {
      const item = container.getItem(i);
      if (!item) continue;
      if (item.typeId === "decayed:amulet") return true;
    }
  } catch {}
  return false;
}

function isAmuletItemEntity(entity) {
  if (!entity || !entity.isValid?.()) return false;
  // Check by item stack id and/or custom name tag "Amulet"
  try {
    const itemComp = entity.getComponent("minecraft:item");
    const stack = itemComp?.itemStack;
    if (stack && stack.typeId === "decayed:amulet") return true;
  } catch {}
  try {
    const nameComp = entity.getComponent("minecraft:nameable");
    const tag = nameComp?.nameTag;
    if (tag && tag.trim() === "Amulet") return true;
  } catch {}
  return false;
}

/**
 * Chooses the current target for a storm dragon.
 * Priority: players/items with an amulet, otherwise closest player.
 */
function findDragonTarget(dragon, players) {
  if (!players.length) return null;

  const dLoc = dragon.location;
  const dim = dragon.dimension ?? world.getDimension("overworld");

  /** @type {{ entity: any, distSq: number } | null} */
  let bestAmuletTarget = null;

  // 1) Players carrying the amulet
  for (const p of players) {
    if (!p || !p.isValid?.()) continue;
    if (!playerHasAmulet(p)) continue;
    const dx = p.location.x - dLoc.x;
    const dy = p.location.y - dLoc.y;
    const dz = p.location.z - dLoc.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (!bestAmuletTarget || distSq < bestAmuletTarget.distSq) {
      bestAmuletTarget = { entity: p, distSq };
    }
  }

  // 2) Dropped amulet items around the dragon
  try {
    const searchRadius = 160; // generous, but still bounded
    const items = dim.getEntities({
      type: "minecraft:item",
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
      if (!bestAmuletTarget || distSq < bestAmuletTarget.distSq) {
        bestAmuletTarget = { entity: it, distSq };
      }
    }
  } catch {}

  if (bestAmuletTarget) {
    return bestAmuletTarget;
  }

  // 3) Fallback: closest player
  let closestPlayer = null;
  let closestDistanceSq = Infinity;

  for (const p of players) {
    if (!p || !p.isValid?.()) continue;
    const dx = p.location.x - dLoc.x;
    const dy = p.location.y - dLoc.y;
    const dz = p.location.z - dLoc.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < closestDistanceSq) {
      closestDistanceSq = distSq;
      closestPlayer = p;
    }
  }

  if (!closestPlayer) return null;

  return { entity: closestPlayer, distSq: closestDistanceSq };
}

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

// -------------------- Wave motion (destroyer-like body) --------------------

function runVariantRide(dragon, variant) {
  // Kept for compatibility; currently not used directly here.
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
  const dragons = cache.dragons.filter(e => {
    try {
      const variant = e.getComponent("minecraft:variant")?.value;
      return ![0, 13, 14, 15].includes(variant);
    } catch {
      return false;
    }
  });

  if (!dragons.length) {
    t += TIME_SCALE;
    return;
  }

  for (const dragon of dragons) {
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

// -------------------- Dragon pursue nearest player (with rage + amulet logic) --------------------

const MAX_DISTANCE = 90;
const PURSUE_UNTIL_DISTANCE = 50;
const MOVE_AMOUNT = 0.36;
const ROTATION_SPEED = 0.7; // degrees per tick
const PURSUE_TICK_INTERVAL = 2;
const pursuingDragons = new Set();

system.runInterval(() => {
  const players = cache.players;
  if (!players.length) return;

  const dragons = cache.dragons.filter(e => {
    try {
      const variant = e.getComponent("minecraft:variant")?.value;
      return ![0, 13, 14, 15].includes(variant);
    } catch {
      return false;
    }
  });

  for (const dragon of dragons) {
    if (!dragon || !dragon.isValid?.()) continue;

    const targetInfo = findDragonTarget(dragon, players);
    if (!targetInfo) continue;

    const target = targetInfo.entity;
    const distSq = targetInfo.distSq;

    const dx = target.location.x - dragon.location.x;
    const dy = target.location.y - dragon.location.y;
    const dz = target.location.z - dragon.location.z;

    const targetYaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
    const rot = dragon.getRotation();
    const currentYaw = rot.y;
    const pitch = rot.x;

    let yawDiff = ((targetYaw - currentYaw + 540) % 360) - 180;
    const yawStep =
      Math.abs(yawDiff) < ROTATION_SPEED
        ? yawDiff
        : Math.sign(yawDiff) * ROTATION_SPEED;
    const newYaw = (currentYaw + yawStep + 360) % 360;

    dragon.setRotation({ x: pitch, y: newYaw });

    const dist = Math.sqrt(distSq);
    const id = dragon.id;
    const isRaging = dragon.hasTag("rage");

    // Rage: ignore cinematic distance scaling and charge straight
    if (isRaging && dist > RAGE_STOP_DISTANCE) {
      pursuingDragons.delete(id); // let rage ignore the normal pursue state

      const yawRad = (newYaw * Math.PI) / 180;
      const dirX = -Math.sin(yawRad);
      const dirZ = Math.cos(yawRad);
      const loc = dragon.location;

      // Slightly faster than normal move to feel aggressive
      const rageMove = MOVE_AMOUNT * 1.3;

      const newPos = {
        x: loc.x + dirX * rageMove,
        y: loc.y,
        z: loc.z + dirZ * rageMove
      };

      dragon.teleport(newPos);
      continue;
    }

    // Normal cinematic pursue behavior
    const inStartRange = distSq <= MAX_DISTANCE * MAX_DISTANCE;
    const inEndRange = distSq <= PURSUE_UNTIL_DISTANCE * PURSUE_UNTIL_DISTANCE;

    if (!inStartRange && !pursuingDragons.has(id)) {
      pursuingDragons.add(id);
    }

    if (pursuingDragons.has(id) && inEndRange) {
      pursuingDragons.delete(id);
      continue;
    }
    if (!pursuingDragons.has(id)) continue;

    if (Math.abs(yawDiff) < 2) {
      let scale =
        (dist - PURSUE_UNTIL_DISTANCE) / (MAX_DISTANCE - PURSUE_UNTIL_DISTANCE);
      scale = Math.max(0, Math.min(1, scale));
      const scaledMove = MOVE_AMOUNT * scale;

      if (scaledMove > 0) {
        const yawRad = (newYaw * Math.PI) / 180;
        const dirX = -Math.sin(yawRad);
        const dirZ = Math.cos(yawRad);
        const loc = dragon.location;

        const newPos = {
          x: loc.x + dirX * scaledMove,
          y: loc.y,
          z: loc.z + dirZ * scaledMove
        };

        dragon.teleport(newPos);
      }
    }
  }
}, PURSUE_TICK_INTERVAL);

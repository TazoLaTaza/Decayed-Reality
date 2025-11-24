import { system } from "@minecraft/server";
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

system.runInterval(() => {
  const dragons = cache.dragons;
  const rightBaseEntity = cache.s_r2[0];
  const leftBaseEntity = cache.s_l2[0];
  const facing = cache.directionHelpers[0];

  if (!facing) return;

  for (const dragon of dragons) {
    if (!dragon || !dragon.isValid?.()) continue;
    if (dragon.hasTag("devour") || dragon.hasTag("splitted")) continue;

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

// -------------------- Dragon pursue nearest player --------------------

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

    let closestPlayer = null;
    let closestDistanceSq = Infinity;

    for (const player of players) {
      if (!player || !player.isValid?.()) continue;
      const dx = player.location.x - dragon.location.x;
      const dy = player.location.y - dragon.location.y;
      const dz = player.location.z - dragon.location.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < closestDistanceSq) {
        closestDistanceSq = distSq;
        closestPlayer = player;
      }
    }

    if (!closestPlayer) continue;

    const distSq = closestDistanceSq;
    const inStartRange = distSq <= MAX_DISTANCE * MAX_DISTANCE;
    const inEndRange = distSq <= PURSUE_UNTIL_DISTANCE * PURSUE_UNTIL_DISTANCE;
    const id = dragon.id;

    if (!inStartRange && !pursuingDragons.has(id)) {
      pursuingDragons.add(id);
    }

    if (pursuingDragons.has(id) && inEndRange) {
      pursuingDragons.delete(id);
      continue;
    }
    if (!pursuingDragons.has(id)) continue;

    const dx2 = closestPlayer.location.x - dragon.location.x;
    const dz2 = closestPlayer.location.z - dragon.location.z;
    const targetYaw = (Math.atan2(-dx2, dz2) * 180) / Math.PI;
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

    if (Math.abs(yawDiff) < 2) {
      const dist = Math.sqrt(distSq);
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

import { system, world } from "@minecraft/server";
import { cache } from "./clusters/cache";
import { overworld as getOverworld } from "./core/world.js";

const TREMOR_INTERVAL = 160;
const STORM_RADIUS = 120;
const STAGE_MED = 55;
const STAGE_VIOLENT = 28;
const TIMER_SLOW = 380;
const TIMER_MED = 290;
const TIMER_VIOLENT = 180;
const SHAKE_SLOW = 0.09;
const SHAKE_MED = 0.17;
const SHAKE_VIOLENT = 0.28;
const PARTICLE_RADIUS = 2.2;
const PARTICLES_PER_TICK = 6;
const OVERHEAD_SCAN = 24;
const r2Storm = STORM_RADIUS * STORM_RADIUS;
const r2Med = STAGE_MED * STAGE_MED;
const r2Violent = STAGE_VIOLENT * STAGE_VIOLENT;
const tremorTimers = new Map();

function isUnderground(player) {
  try {
    const dim = player.dimension;
    const px = Math.floor(player.location.x), py = Math.floor(player.location.y), pz = Math.floor(player.location.z);
    for (let i = 1; i <= OVERHEAD_SCAN; i++) {
      const b = dim.getBlock({ x: px, y: py + i, z: pz });
      if (b && !b.isAir && !b.isLiquid) return true;
    }
  } catch {}
  return false;
}

function applyTremor(player, intensity, underground) {
  try { player.runCommand(`camerashake add @s ${intensity} 3 positional`); } catch {}
  try {
    if (underground) {
      player.runCommand("playsound ambient.world.rumble @s ~ ~ ~ 1 1");
      player.runCommand("playsound bowels.ambient @s ~ ~ ~ 0.6 1");
    } else {
      player.runCommand("playsound ambient.world.rumble @s ~ ~ ~ 0.1 1.3");
    }
  } catch {}
  if (!underground) return;
  for (let i = 0; i < PARTICLES_PER_TICK; i++) {
    try {
      const l = player.location;
      getOverworld()?.spawnParticle("decayed:falling_ash", {
        x: l.x + (Math.random() - 0.5) * PARTICLE_RADIUS,
        y: l.y + 1 + Math.random() * 1.4,
        z: l.z + (Math.random() - 0.5) * PARTICLE_RADIUS
      });
    } catch {}
  }
}

system.runInterval(() => {
  const alive = new Set();
  const players = world.getPlayers();
  for (const p of players) if (p?.isValid) alive.add(p.id);
  for (const id of tremorTimers.keys()) if (!alive.has(id)) tremorTimers.delete(id);

  const storm = (cache.dragons || []).find(d => {
    try { return d?.isValid && d.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm"); } catch { return false; }
  });
  if (!storm) return;

  let s;
  try {
    if (!storm.isValid) return;
    const p = storm.location;
    s = { x: p.x, y: p.y, z: p.z };
  } catch {
    return;
  }
  for (const p of players) {
    if (!p?.isValid) continue;
    let l;
    try {
      if (!p.isValid) continue;
      const q = p.location;
      l = { x: q.x, y: q.y, z: q.z };
    } catch {
      continue;
    }
    const dx = l.x - s.x, dy = l.y - s.y, dz = l.z - s.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > r2Storm) continue;

    let timerMax = TIMER_SLOW;
    let intensity = SHAKE_SLOW;
    if (d2 <= r2Med) { timerMax = TIMER_MED; intensity = SHAKE_MED; }
    if (d2 <= r2Violent) { timerMax = TIMER_VIOLENT; intensity = SHAKE_VIOLENT; }

    const id = p.id;
    const timer = (tremorTimers.get(id) ?? 0) + TREMOR_INTERVAL;
    if (timer >= timerMax) {
      applyTremor(p, intensity, isUnderground(p));
      tremorTimers.set(id, 0);
    } else tremorTimers.set(id, timer);
  }
}, TREMOR_INTERVAL);

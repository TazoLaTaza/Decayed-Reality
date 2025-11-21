
// ---------------------------
// Underground Shake
// ---------------------------

import { world, system } from "@minecraft/server";

const SHAKE_TICK_INTERVAL = 55;
const EFFECT_DELAY = 5;
const PLAYER_DETECT_RADIUS = 80;
const PARTICLE_COUNT = 6;
const PARTICLE_RADIUS = 2.2;
const BASE_DENOM = 10;
const MIN_DENOM = 4;
const BASE_COOLDOWN_TICKS = 45;
const COOLDOWN_VARIANT_REDUCTION = 1.5;
const COOLDOWN_MARKVAR_REDUCTION = 0.4;
const playerNextAllowedTick = new Map();

function isPlayerUndergroundFast(player) {
  try {
    if (!player || !player.dimension || player.dimension.id !== "minecraft:overworld") return false;
    if (player.location.y > 62) return false;
    const top = player.dimension.getTopmostBlock(player.location);
    return top && !top.isAir && !top.isLiquid && player.location.y < top.location.y;
  } catch {
    return false;
  }
}

function scheduleShakeEffect(player, storm, tickDelay) {
  const targetName = player.name;
  system.runTimeout(() => {
    const overworld = world.getDimension("overworld");
    const pl = world.getPlayers().find(p => p.name === targetName);
    if (!pl || !pl.isValid()) return;

    try {
      pl.runCommand("playsound ambient.world.rumble @s");
    } catch {}

    try {
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const rx = pl.location.x + (Math.random() - 0.5) * PARTICLE_RADIUS;
        const ry = pl.location.y + 1.0 + Math.random() * 1.4;
        const rz = pl.location.z + (Math.random() - 0.5) * PARTICLE_RADIUS;
        overworld.spawnParticle("decayed:falling_ash", { x: rx, y: ry, z: rz });
      }
    } catch {}

    try {
      const sLoc = storm.location;
      overworld.runCommandAsync(`execute positioned ${sLoc.x.toFixed(2)} ${sLoc.y.toFixed(2)} ${sLoc.z.toFixed(2)} run camerashake add @a[r=16] 0.18 2 positional`);
    } catch {}
  }, tickDelay);
}

system.afterEvents.scriptEventReceive.subscribe(ev => {
  if (ev.id === "decayed:test_underground_shake" && ev.sourceEntity?.typeId === "minecraft:player") {
    scheduleShakeEffect(ev.sourceEntity, ev.sourceEntity, 0);
  }
});

let _shakeTick = 0;
system.runInterval(() => {
  _shakeTick++;
  if (_shakeTick % SHAKE_TICK_INTERVAL !== 0) return;

  const overworld = world.getDimension("overworld");
  const storm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  if (!storm) return;

  const sLoc = storm.location;
  const detectRadSq = PLAYER_DETECT_RADIUS ** 2;
  const stormVariant = storm.getComponent?.("minecraft:variant")?.value ?? 0;
  const stormMarkVar = storm.getComponent?.("minecraft:mark_variant")?.value ?? 0;

  for (const player of world.getPlayers()) {
    try {
      if (!player.isValid()) continue;
      const dx = player.location.x - sLoc.x;
      const dy = player.location.y - sLoc.y;
      const dz = player.location.z - sLoc.z;
      if ((dx * dx + dy * dy + dz * dz) > detectRadSq) continue;
      if (!isPlayerUndergroundFast(player)) continue;

      const nowTick = system.currentTick ?? _shakeTick;
      const next = playerNextAllowedTick.get(player.name) ?? 0;
      if (nowTick < next) continue;

      const denomReduction = (stormVariant * 2.5) + (stormMarkVar * 1.4);
      let denom = Math.max(MIN_DENOM, BASE_DENOM - denomReduction);
      if (Math.floor(Math.random() * denom) !== 0) continue;

      scheduleShakeEffect(player, storm, EFFECT_DELAY);

      const cd = Math.max(10, Math.floor(BASE_COOLDOWN_TICKS - (stormVariant * COOLDOWN_VARIANT_REDUCTION) - (stormMarkVar * COOLDOWN_MARKVAR_REDUCTION)));
      playerNextAllowedTick.set(player.name, nowTick + cd);
    } catch {}
  }
}, SHAKE_TICK_INTERVAL);
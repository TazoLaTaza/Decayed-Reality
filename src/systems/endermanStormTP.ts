// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import {angeredStormFor,damageAngeredStorm} from "./endermanStormAnger.js";

const EVENT_ID = "enderman:tp";
const PULSE_BLOCK = "decayed:pulse";
const RANGE = 35;
const VERTICAL_OFFSET = 0;
const STICKY_TELEPORTS = 4;
const STICKY_STEP = 10;
const AFTER_DELAY = 40;

const CRITICAL_HP = 400;
const CRITICAL_TAG = "critical_health";
const HEARTBEAT_HP_THRESHOLD = 900;
const HEARTBEAT_EVENT = "decayed:pulse_heartbeat";
const HEARTBEAT_CALM_EVENT = "decayed:pulse_heartbeat_calm";
const IGNORE_VARIANTS = new Set([0, 13, 14, 15]);

const TP_COOLDOWN_TICKS = 2;
const recentTPCooldown = new Map();

const FLESH_BLOCKS = [
  "decayed:storm_flesh_a",
  "decayed:storm_flesh_b",
  "decayed:storm_flesh_c",
  "decayed:storm_flesh_d",
  "decayed:storm_flesh_e",
  "decayed:storm_flesh_f",
  "decayed:storm_flesh_g",
];

const irand = (r) => Math.floor(Math.random() * (r * 2 + 1)) - r;
const floorBlockPos = (v) => ({ x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z) });

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const isAirLike = (id) =>
  id === "minecraft:air" || id === "minecraft:cave_air" || id === "minecraft:void_air";
const isFluid = (id) =>
  id === "minecraft:water" ||
  id === "minecraft:flowing_water" ||
  id === "minecraft:lava" ||
  id === "minecraft:flowing_lava";

function findGroundY(dim, x, y, z, maxDrop = 96, minY = -64) {
  let yy = Math.floor(y);
  for (let i = 0; i <= maxDrop; i++) {
    const cy = yy - i;
    if (cy < minY) break;
    let b;
    try {
      b = dim.getBlock({ x, y: cy, z });
    } catch (error) {
      reportCaughtError("systems/endermanStormTP", "b=dim.getBlock({x,y:cy,z}); at source line 45", error);
      b = null;
    }
    if (!b) continue;
    const id = b.typeId;
    if (!isAirLike(id) && !isFluid(id)) return cy;
  }
  return null;
}

function placeRandomFleshOnGround(dim, loc) {
  const pick = FLESH_BLOCKS[(Math.random() * FLESH_BLOCKS.length) | 0];
  const x = Math.floor(loc.x),
    z = Math.floor(loc.z);
  const gy = findGroundY(dim, x, loc.y, z);
  if (gy === null) return;
  for (let up = 1; up <= 4; up++) {
    const pos = { x, y: gy + up, z };
    try {
      const b = dim.getBlock(pos);
      if (!b) continue;
      if (!isAirLike(b.typeId)) continue;
      b.setType(pick);
      return;
    } catch (error) {
      reportCaughtError(
        "systems/endermanStormTP",
        "const b=dim.getBlock(pos); if(!b) continue; if(!isAirLike(b.typeId)) continue; b.setType(pick); return; at source line 66",
        error,
      );
    }
  }
}

function hasShearedComponentTrue(e) {
  try {
    const c = e.getComponent("minecraft:is_sheared");
    if (!c) return false;
    if (typeof c.value === "boolean") return c.value === true;
    return true;
  } catch (error) {
    reportCaughtError(
      "systems/endermanStormTP",
      'const c=e.getComponent("minecraft:is_sheared"); if(!c) return false; if(typeof c.value==="boolean") return c.value===true; return true; at source line 76',
      error,
    );
    return false;
  }
}

function isWitherStormDragon(d) {
  if (!d || !d.isValid || d.typeId !== "minecraft:ender_dragon") return false;
  try {
    const variant = d.getComponent("minecraft:variant")?.value ?? 0;
    if (IGNORE_VARIANTS.has(variant)) return false;
    const skin = d.getComponent("minecraft:skin_id")?.value ?? 0;
    if (skin !== 1 && skin !== 3) return false;
    return true;
  } catch (error) {
    reportCaughtError(
      "systems/endermanStormTP",
      'const variant=d.getComponent("minecraft:variant")?.value??0; if(IGNORE_VARIANTS.has(variant)) return false; const skin=d.getComponent("minec at source line 87',
      error,
    );
    return false;
  }
}

function updateCriticalHealthTag(storm) {
  try {
    const hp = storm.getComponent("minecraft:health");
    if (!hp) return;
    const cur = hp.currentValue ?? hp.value ?? 0;
    if (cur < CRITICAL_HP) {
      if (!storm.hasTag(CRITICAL_TAG)) storm.addTag(CRITICAL_TAG);
    } else {
      if (storm.hasTag(CRITICAL_TAG)) storm.removeTag(CRITICAL_TAG);
    }
  } catch (error) {
    reportCaughtError(
      "systems/endermanStormTP",
      'const hp=storm.getComponent("minecraft:health"); if(!hp) return; const cur=hp.currentValue??hp.value??0; if(cur<CRITICAL_HP){if(!storm.hasTa at source line 97',
      error,
    );
  }
}

function placePulse(dim, pos) {
  try {
    const b = dim.getBlock(pos);
    if (b) b.setType(PULSE_BLOCK);
  } catch (error) {
    reportCaughtError(
      "systems/endermanStormTP",
      "const b=dim.getBlock(pos); if(b)b.setType(PULSE_BLOCK); at source line 108",
      error,
    );
  }
}

function endermanHatredAttack(ent, storm) {
  if (!damageAngeredStorm(ent, storm)) return;
  const dim = ent.dimension,
    loc = ent.location;
  try {
    ent.runCommand("function enderman_hatred_attack");
  } catch (error) {
    reportCaughtError(
      "systems/endermanStormTP",
      'ent.runCommand("function enderman_hatred_attack"); at source line 113',
      error,
    );
  }
  try {
    dim.spawnParticle("decayed:enderman_halo", loc);
  } catch (error) {
    reportCaughtError(
      "systems/endermanStormTP",
      'dim.spawnParticle("decayed:enderman_halo",loc); at source line 114',
      error,
    );
  }
}

let cachedStorm = null;

scheduleInterval(
  "systems/endermanStormTP",
  "gameplay",
  () => {
    const dragons = cache.dragons ?? [];
    let found = null;
    for (let i = 0; i < dragons.length; i++) {
      const d = dragons[i];
      if (isWitherStormDragon(d)) {
        found = d;
        break;
      }
    }
    cachedStorm = found;

    if (!cachedStorm) return;
    updateCriticalHealthTag(cachedStorm);

    try {
      const hp = cachedStorm.getComponent("minecraft:health");
      if (!hp) return;
      const cur = hp.currentValue ?? hp.value ?? 0;
      const dim = cachedStorm.dimension,
        stormloc = cachedStorm.location;
      const ev = cur < HEARTBEAT_HP_THRESHOLD ? HEARTBEAT_EVENT : HEARTBEAT_CALM_EVENT;
      for (const e of cache.dragons || []) {
        if (e?.isValid && e.dimension?.id === dim.id)
          try {
            e.triggerEvent(ev);
          } catch (error) {
            reportCaughtError("systems/endermanStormTP", "e.triggerEvent(ev); at source line 137", error);
          }
      }
      for (const e of cache.commandedWithers || []) {
        if (e?.isValid && e.dimension?.id === dim.id)
          try {
            e.triggerEvent(ev);
          } catch (error) {
            reportCaughtError("systems/endermanStormTP", "e.triggerEvent(ev); at source line 138", error);
          }
      }
    } catch (error) {
      reportCaughtError(
        "systems/endermanStormTP",
        'const hp=cachedStorm.getComponent("minecraft:health"); if(!hp) return; const cur=hp.currentValue??hp.value??0; const dim=cachedStorm.dimensi at source line 139',
        error,
      );
    }
  },
  20,
);

// storm AI modes (q_last_action), same numbers as StormAI
const AI_AGGRESSIVE = 0;
const AI_SIEGE = 2;

// aggressive: land close to the storm
// siege: land under the storm
// anything else: normal random spot around it
const teleportTargetNear = (center, aiAction) => {
  if (aiAction === AI_AGGRESSIVE) {
    const range = (RANGE / 2) | 0;
    return {
      x: center.x + irand(range),
      y: center.y + irand(range) + VERTICAL_OFFSET,
      z: center.z + irand(range),
    };
  }
  if (aiAction === AI_SIEGE) {
    return {
      x: center.x + irand(RANGE),
      y: center.y - Math.abs(irand(10)) - 10,
      z: center.z + irand(RANGE),
    };
  }
  return {
    x: center.x + irand(RANGE),
    y: center.y + irand(RANGE) + VERTICAL_OFFSET,
    z: center.z + irand(RANGE),
  };
};

system.afterEvents.scriptEventReceive.subscribe(
  profileCallback(
    "systems/endermanStormTP/event:ScriptEventCommandMessageAfterEventSignal",
    ({ id, sourceEntity: entity }) => {
      if (id !== EVENT_ID) return;
      if (!entity || !entity.isValid) return;
      if (!hasShearedComponentTrue(entity)) return;

      const storm = angeredStormFor(entity);
      if (!storm || !storm.isValid) return;

      try {
        const nextOk = recentTPCooldown.get(storm.id) ?? 0;
        if (system.currentTick < nextOk) return;
        recentTPCooldown.set(storm.id, system.currentTick + TP_COOLDOWN_TICKS);
      } catch (error) {
        reportCaughtError(
          "systems/endermanStormTP",
          "const nextOk=recentTPCooldown.get(storm.id)??0; if(system.currentTick<nextOk) return; recentTPCooldown.set(storm.id,system.currentTick+TP_CO at source line 154",
          error,
        );
      }

      const aiAction = storm.getDynamicProperty("q_last_action") ?? 0;

      const fromPos = floorBlockPos(entity.location);
      const dim = entity.dimension;

      const target = teleportTargetNear(storm.location, aiAction);

      try {
        entity.teleport(target);

        placeRandomFleshOnGround(dim, entity.location);

        const toPos = floorBlockPos(target);
        placePulse(dim, toPos);

        for (let k = 1; k <= STICKY_TELEPORTS; k++) {
          deferTimeout(
            "systems/endermanStormTP",
            "gameplay",
            () => {
              try {
                if (angeredStormFor(entity)?.id === storm.id) entity.teleport(target);
              } catch (error) {
                reportCaughtError(
                  "systems/endermanStormTP",
                  "if(entity&&entity.isValid) entity.teleport(target); at source line 181",
                  error,
                );
              }
            },
            k * STICKY_STEP,
          );
        }

        deferTimeout(
          "systems/endermanStormTP",
          "gameplay",
          () => {
            if (!entity || !entity.isValid) return;
            endermanHatredAttack(entity, storm);
          },
          AFTER_DELAY,
        );
      } catch (e) {
        console.error(`endermanStormTP failed: ${e}`);
      }
    },
  ),
);

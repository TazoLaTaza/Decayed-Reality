import { system } from "@minecraft/server";
import { cache } from "./cache.js";
import { StormAI } from "./stormAI.js";

// -------------------- TUNING --------------------
const EVENT_ID = "enderman:tp";
const PULSE_BLOCK = "decayed:pulse";

const RANGE = 35;              // random offset around storm
// Vertical bias applied to teleport Y for non-siege modes
const VERTICAL_OFFSET = 0;
// Reduce sticky teleports to slow down repeated teleports
const STICKY_TELEPORTS = 4;    // how many extra "hold position" teleports
const STICKY_STEP = 10;        // ticks between extra teleports (1 * 10 = 10 ticks)

const REMOVE_PULSE_DELAY = 20; // 1s
const AFTER_DELAY = 40;       // 1.5s after spawn (slower)

const CRITICAL_HP = 400;
const CRITICAL_TAG = "critical_health";
const HEARTBEAT_HP_THRESHOLD = 900;
const HEARTBEAT_EVENT = "decayed:pulse_heartbeat";
const HEARTBEAT_CALM_EVENT = "decayed:pulse_heartbeat_calm";

// Storm variants to ignore (your old filter)
const IGNORE_VARIANTS = new Set([0, 13, 14, 15]);

// Per-storm cooldown so the TP happens once per storm within this window
const TP_COOLDOWN_TICKS = 2; // 8 seconds
const recentTPCooldown = new Map(); // stormId -> tick when next allowed

const FLESH_VARIANTS = [
  "decayed:storm_flesh_a",
  "decayed:storm_flesh_b",
  "decayed:storm_flesh_c",
  "decayed:storm_flesh_d",
  "decayed:storm_flesh_e",
  "decayed:storm_flesh_f",
  "decayed:storm_flesh_g"
];

////

function giveRandomFlesh(entity) {
  const pick = FLESH_VARIANTS[Math.floor(Math.random() * FLESH_VARIANTS.length)];
  try {
    entity.runCommandAsync(
      `replaceitem entity @s slot.weapon.mainhand 0 ${pick} 1`
    );
  } catch {}
}

// -------------------- SMALL HELPERS --------------------
function irand(range) {
  // [-range, +range]
  return Math.floor(Math.random() * (range * 2 + 1)) - range;
}

function floorBlockPos(v) {
  return { x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z) };
}

function hasShearedComponentTrue(entity) {
  // “angry endermen” = has minecraft:is_sheared
  // If it's a boolean component, require it to be true.
  try {
    const c = entity.getComponent("minecraft:is_sheared");
    if (!c) return false;
    // Some boolean components expose .value
    if (typeof c.value === "boolean") return c.value === true;
    return true;
  } catch {
    return false;
  }
}

function isWitherStormDragon(dragon) {
  if (!dragon || !dragon.isValid?.()) return false;
  if (dragon.typeId !== "minecraft:ender_dragon") return false;

  try {
    const variant = dragon.getComponent("minecraft:variant")?.value ?? 0;
    if (IGNORE_VARIANTS.has(variant)) return false;

    // If you use skin_id to mark Wither Storm, keep it strict:
    const skin = dragon.getComponent("minecraft:skin_id")?.value ?? 0;
    if (skin !== 1 && skin !== 3) return false;

    return true;
  } catch {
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
  } catch {
    // ignore
  }
}

function removeBlockAfterDelay(dim, pos) {
  system.runTimeout(() => {
    try {
      const b = dim.getBlock(pos);
      if (b) b.setType("minecraft:air");
    } catch {
      // ignore
    }
  }, REMOVE_PULSE_DELAY);
}

// -------------------- STORM CACHE --------------------
// Cached best storm reference (updated out-of-band)
let cachedStorm = null;

// Refresh storm ref + health tag every ~1s (cache itself refreshes every 20 ticks) :contentReference[oaicite:0]{index=0}
system.runInterval(() => {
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

  if (cachedStorm) {
    updateCriticalHealthTag(cachedStorm);
    
    // Trigger heartbeat event if HP < 900, calm if >= 900
    try {
      const hp = cachedStorm.getComponent("minecraft:health");
      if (hp) {
        const cur = hp.currentValue ?? hp.value ?? 0;
        const dim = cachedStorm.dimension;
        const stormloc = cachedStorm.location;
        const witherStorms = dim.getEntities({
          families: ["wither_storm"],
          location: stormloc,
          maxDistance: 200
        });
        
        const eventToTrigger = cur < HEARTBEAT_HP_THRESHOLD ? HEARTBEAT_EVENT : HEARTBEAT_CALM_EVENT;
        for (const entity of witherStorms) {
          try {
            entity.triggerEvent(eventToTrigger);
          } catch {}
        }
      }
    } catch {}
  }
}, 20);

// -------------------- MAIN EVENT --------------------
system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity: entity }) => {
  if (id !== EVENT_ID) return;
  if (!entity || !entity.isValid?.()) return;

  // Only “angry endermen” (your rule): minecraft:is_sheared component
  if (!hasShearedComponentTrue(entity)) return;

  const storm = cachedStorm;
  if (!storm || !storm.isValid?.()) return;

  // Rate-limit: only allow one TP per storm within cooldown window
  try {
    const nextOk = recentTPCooldown.get(storm.id) ?? 0;
    if (system.currentTick < nextOk) return;
    recentTPCooldown.set(storm.id, system.currentTick + TP_COOLDOWN_TICKS);
  } catch {}

  // --- AI INTEGRATION ---
  // 0=Aggressive, 1=Defensive, 2=Siege
  const aiAction = storm.getDynamicProperty("q_last_action") ?? 0;

  const sLoc = storm.location;
  let target;

  if (aiAction === 0) {
      // Aggressive: Swarm tight (Bodyguards)
      const tightRange = Math.floor(RANGE / 2);
      target = {
        x: sLoc.x + irand(tightRange),
        y: sLoc.y + irand(tightRange) + VERTICAL_OFFSET,
        z: sLoc.z + irand(tightRange)
      };
  } else if (aiAction === 2) {
      // Siege: Ground Troops (Drop below)
      target = {
        x: sLoc.x + irand(RANGE),
        y: sLoc.y - Math.abs(irand(10)) - 10, // Force 10-20 blocks below
        z: sLoc.z + irand(RANGE)
      };
  } else {
      // Defensive / Default: Chaotic Cloud
      target = {
        x: sLoc.x + irand(RANGE),
        y: sLoc.y + irand(RANGE) + VERTICAL_OFFSET,
        z: sLoc.z + irand(RANGE)
      };
  }

  const dim = entity.dimension;

  try {
    // 1) Teleport immediately
    entity.teleport(target);

    // 2) Place pulse block at floored block pos (avoid weird fractional lookups)
    const blockPos = floorBlockPos(target);
    try {
      const b = dim.getBlock(blockPos);
      if (b) {
        b.setType(PULSE_BLOCK);
        removeBlockAfterDelay(dim, blockPos);
      }
    } catch {
      // ignore
    }

    for (let k = 1; k <= STICKY_TELEPORTS; k++) {
      system.runTimeout(() => {
        try {
          if (entity && entity.isValid?.()) entity.teleport(target);
        } catch {
          // ignore
        }
      }, k * STICKY_STEP);
    }

    function endermanHatredAttack(entity) {
  const dim = entity.dimension;
  const loc = entity.location;

  // Damage nearby entities
  const targets = dim.getEntities({
    location: loc,
    maxDistance: 6,
    excludeTypes: ["minecraft:enderman"],
    excludeFamilies: ["wither_storm"]
  });


  try {
    entity.runCommandAsync(
      `damage @e[type=ender_dragon,c=1] 5 entity_attack entity @p`
    );
    } catch {}

  // Particles
  try {
    dim.spawnParticle("decayed:enderman_halo", loc);
  } catch {}
  // Sound
  try {
    dim.playSound("mob.wither_storm.enderman_damage", loc);
    } catch {}
    try {
    dim.playSound("mob.wither_storm.enderman_idle", loc);
  } catch {}
}


system.runTimeout(() => {
  if (!entity || !entity.isValid?.()) return;

  endermanHatredAttack(entity);
  giveRandomFlesh(entity);

}, AFTER_DELAY);

  } catch (e) {
    console.error(`endermanStormTP failed: ${e}`);
  }
});
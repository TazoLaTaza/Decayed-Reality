import { system, world } from "@minecraft/server";
import { cache } from "./systems/cache.js";

const overworld = world.getDimension("overworld");
const TICK_INTERVAL = 3; // ~0.15s
let dragonPassiveTimer = 0;

// Cache for the main storm entity
let cachedMainStorm = null;

// ---------------------- VECTOR HELPERS ----------------------
function norm(v) {
  const len = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  return len === 0 ? { x: 0, y: 0, z: 0 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(v, s) {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

// Build caret axes (^X ^Y ^Z) from a forward direction vector.
function caretAxesFromForward(forwardDir) {
  const forward = norm(forwardDir);
  const pitch = -Math.asin(forward.y);
  const yaw = Math.atan2(forward.x, forward.z);

  const forwardAxis = norm({
    x: Math.cos(pitch) * Math.sin(yaw),
    y: -Math.sin(pitch),
    z: Math.cos(pitch) * Math.cos(yaw)
  });

  let rightAxis = norm({
    x: Math.sin(yaw - Math.PI / 2),
    y: 0,
    z: Math.cos(yaw - Math.PI / 2)
  });

  // Fallback if rightAxis degenerates
  if (
    Math.abs(rightAxis.x) < 1e-6 &&
    Math.abs(rightAxis.y) < 1e-6 &&
    Math.abs(rightAxis.z) < 1e-6
  ) {
    rightAxis = { x: 1, y: 0, z: 0 };
  }

  const upAxis = norm({
    x: -Math.sin(pitch) * Math.sin(yaw),
    y: Math.cos(pitch),
    z: -Math.sin(pitch) * Math.cos(yaw)
  });

  return { forward: forwardAxis, right: rightAxis, up: upAxis };
}

// ---------------- Storm growth stages ----------------
const STAGES = [
  [2, "decayed:stage0.1"],
  [4, "decayed:stage0.2"],
  [6, "decayed:stage0.3"],
  [8, "decayed:stage0.4"],
  [12, "decayed:stage0.5"],
  [18, "decayed:stage0.6"],
  [20, "decayed:stage0.7"],
  [22, "decayed:stage0.8"],
  [24, "decayed:stage0.9"],
  [30, "decayed:stage1.0"],
  [52, "decayed:stage1.0_covered1"],
  [53, "decayed:stage1.0_covered2"],
  [54, "decayed:stage1.0_covered3"],
  [55, "decayed:stage1.0_covered4"],
  [57, "decayed:stage1.1"],
  [62, "decayed:stage1.2"],
  [74, "decayed:stage1.3"],
  [84, "decayed:stage1.4"],
  [99, "decayed:stage1.5"],
  [113, "decayed:stage1.6"],
  [118, "decayed:stage1.7"],
  [132, "decayed:stage1.8"],
  [136, "decayed:stage1.9"],
  [152, "decayed:stage2.0"],
  [156, "decayed:stage2.1"],
  [159, "decayed:stage2.2"],
  [165, "decayed:stage2.3"],
  [174, "decayed:stage2.4"],
  [184, "decayed:stage2.5"],
  [196, "decayed:stage2.6"],
  [210, "decayed:stage2.7"],
  [215, "decayed:stage2.8"],
  [219, "decayed:stage2.8"],
  [223, "decayed:stage2.9"],
  [229, "decayed:stage3.0"],
  [233, "decayed:stage3.1"],
  [236, "decayed:stage3.2"],
  [239, "decayed:stage3.3"],
  [241, "decayed:stage3.4"],
  [245, "decayed:stage3.5"],
  [248, "decayed:stage3.6"],
  [253, "decayed:stage3.7"],
  [265, "decayed:stage3.8"],
  [269, "decayed:stage3.8"],
  [273, "decayed:stage3.9"],
  [301, "decayed:destroyer_stage"]
];

// Triggered ONLY when entity is the main_wither_storm AND skin_id = 1
const DRAGON_STAGES = [
  [10, "decayed:phase4.1"],
  [20, "decayed:phase4.2"],
  [30, "decayed:phase4.3"],
  [40, "decayed:phase4.4"],
  [50, "decayed:phase4.5"],
  [60, "decayed:phase5"],
  [70, "decayed:phase5.1"],
  [80, "decayed:phase5.2"],
  [90, "decayed:phase5.3"],
  [100, "decayed:phase5.4"],
  [110, "decayed:phase5.5"]
];
const DRAGON_PASSIVE_INTERVAL = 400;

// ---------------- Devour Storm Stages (skin_id 3) ----------------
const DEVOUR_STAGES = [
  [10, "decayed:devour_phase1"],
  [20, "decayed:devour_phase2"],
  [25, "devour:vortex_ring_level_1"],
  [30, "decayed:devour_phase3"],
  [40, "decayed:devour_phase4"],
  [45, "devour:vortex_ring_level_2"],
  [50, "decayed:devour_phase5"],
  [60, "decayed:devour_phase6"],
  [65, "devour:vortex_ring_level_3"],
  [70, "decayed:devour_phase7"],
  [86, "devour:vortex_ring_level_4"],
  [90, "devour:vortex_ring_level_5"]
];

// Kill aura radius for clusters around each storm
const CLUSTER_ABSORB_RADIUS = 1.5;

// Commanded Wither chase
const CHASE_DISTANCE = 40;
const CMD_BASE_SPEED = 0.08;
const CMD_MAX_SPEED = 0.10;
const CMD_FAR_DISTANCE = 45;

// =======================================================
// ADAPTIVE AI SYSTEM
// =======================================================
const StormAI = {
  // Config
  BURST_DAMAGE_THRESHOLD: 15, // damage taken in short window to trigger shield
  BURST_WINDOW_TICKS: 60, // 3 seconds
  HUNGER_TIMEOUT_TICKS: 900, // 45 seconds without eating = Speed I
  ENRAGE_HEALTH_PCT: 0.30, // 30% health = Enrage

  // Runtime State (Reset on reload, but that's fine for short-term memory)
  recentDamage: new Map(), // entityId -> { amount: number, lastHitTick: number }

  trackDamage(entity, amount) {
    if (!entity || !entity.isValid?.()) return;
    const tick = system.currentTick;
    
    let data = this.recentDamage.get(entity.id);
    if (!data || (tick - data.lastHitTick) > this.BURST_WINDOW_TICKS) {
      data = { amount: 0, lastHitTick: tick };
    }
    
    data.amount += amount;
    data.lastHitTick = tick;
    this.recentDamage.set(entity.id, data);
  },

  update(storm) {
    if (!storm || !storm.isValid?.()) return;

    const tick = system.currentTick;
    
    // 1. ADAPTIVE DEFENSE (Burst Damage Reaction)
    const dmgData = this.recentDamage.get(storm.id);
    if (dmgData && (tick - dmgData.lastHitTick) < this.BURST_WINDOW_TICKS) {
      if (dmgData.amount >= this.BURST_DAMAGE_THRESHOLD) {
        // Trigger Defense
        try {
          storm.addEffect("resistance", 100, { amplifier: 1, showParticles: true }); // 5 seconds of Resistance II
          // Optional: Trigger a custom event if defined in JSON
          // storm.triggerEvent("decayed:adaptive_shield_activate"); (This is on you, Tazo)
          
          // Reset accumulator to prevent spamming
          dmgData.amount = 0; 
        } catch {}
      }
    }

    // 2. HUNGER SYSTEM (Speed when starving)
    // We rely on "last_fed_tick" dynamic property
    const lastFed = storm.getDynamicProperty("last_fed_tick") ?? tick;
    if ((tick - lastFed) > this.HUNGER_TIMEOUT_TICKS) {
      try {
        // Hunter Mode: Move faster to find clusters/players
        storm.addEffect("speed", 60, { amplifier: 0, showParticles: false });
      } catch {}
    }

    // 3. ENRAGE (Low Health)
    const hpComp = storm.getComponent("minecraft:health");
    if (hpComp) {
      const pct = hpComp.currentValue / hpComp.effectiveMax;
      if (pct < this.ENRAGE_HEALTH_PCT) {
        // Apply permanent strength/aggression until healed
        try {
          storm.addEffect("strength", 60, { amplifier: 1, showParticles: true });
          // storm.triggerEvent("decayed:enrage_mode");
        } catch {}
      }
    }
  },

  // Call this when storm absorbs a cluster
  onFed(storm) {
    if (!storm || !storm.isValid?.()) return;
    try {
      storm.setDynamicProperty("last_fed_tick", system.currentTick);
    } catch {}
  }
};

// Listen for damage events
world.afterEvents.entityHurt.subscribe((ev) => {
  const { hurtEntity, damage } = ev;
  if (!hurtEntity.isValid()) return;
  
  // Check if it's part of the storm family
  if (hurtEntity.typeId === "decayed:wither_storm" || 
      hurtEntity.typeId === "minecraft:ender_dragon" || // Covers phases 4-6
      hurtEntity.typeId === "decayed:commanded_wither") {
     
     StormAI.trackDamage(hurtEntity, damage);
  }
});


// =======================================================
// MAIN LOOP
// =======================================================
system.runInterval(() => {
  // 1) Main storm & storm family
  // Optimized: Cache the main storm reference
  if (!cachedMainStorm || !cachedMainStorm.isValid?.()) {
    cachedMainStorm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  }
  const mainStorm = cachedMainStorm;
  
  if (!mainStorm) return;

  // Run AI Logic for the Main Storm
  StormAI.update(mainStorm);

  const allStorms = overworld.getEntities({ families: ["wither_storm"] });

  // 2) Commanded Wither logic (chase + particles)
  try {
    const commandedWithers = overworld.getEntities({
      type: "decayed:commanded_wither"
    });
    const players = cache.players || [];

    if (players.length) {
      for (const w of commandedWithers) {
        if (!w || !w.isValid?.()) continue;
        
        // Also run AI for commanded withers (they benefit from enrage/defense too)
        StormAI.update(w);

        const wLoc = w.location;

        // --- find nearest player ---
        let nearest = null;
        let nearestDistSq = Infinity;

        for (const pl of players) {
          if (!pl || !pl.isValid?.()) continue;
          const dx = pl.location.x - wLoc.x;
          const dy = pl.location.y - wLoc.y;
          const dz = pl.location.z - wLoc.z;
          const distSq = dx * dx + dy * dy + dz * dz;
          if (distSq < nearestDistSq) {
            nearestDistSq = distSq;
            nearest = pl;
          }
        }

        if (nearest) {
          const pLoc = nearest.location;
          const dist = Math.sqrt(nearestDistSq);

          if (dist >= CHASE_DISTANCE) {
            let vx = pLoc.x - wLoc.x;
            let vy = pLoc.y - wLoc.y;
            let vz = pLoc.z - wLoc.z;

            if (dist > 0.0001) {
              vx /= dist;
              vy /= dist;
              vz /= dist;
            }

            let speed =
              CMD_BASE_SPEED +
              (dist / CMD_FAR_DISTANCE) * (CMD_MAX_SPEED - CMD_BASE_SPEED);
            if (speed > CMD_MAX_SPEED) speed = CMD_MAX_SPEED;

            try {
              w.applyImpulse({
                x: vx * speed,
                y: vy * 0.14,
                z: vz * speed
              });
            } catch {}

            // Face the player
            try {
              const yaw = Math.atan2(-vx, vz) * (180 / Math.PI);
              const rot = w.getRotation();
              w.setRotation({ x: rot.x, y: yaw });
            } catch {}
          }
        }

        // --- particles / aura by variant ---
        try {
          const variant =
            w.getComponent("minecraft:mark_variant")?.value ??
            w.getComponent("minecraft:variant")?.value ??
            0;

          if (variant > 2 && system.currentTick % 15 === 0) {
            overworld.spawnParticle("decayed:decay_aura_commanded", {
              x: wLoc.x,
              y: wLoc.y + 0.5,
              z: wLoc.z
            });
          }

          if (variant > 12 && system.currentTick % 40 === 0) {
            overworld.spawnParticle("decayed:commanded_wither_detectorB", {
              x: wLoc.x,
              y: wLoc.y - 3.5,
              z: wLoc.z
            });
          }
        } catch {}
      }
    }
  } catch {}

  // 3) ABSORB clusters & GROW storm
  for (const storm of allStorms) {
    if (!storm || !storm.isValid?.()) continue;

    try {
      const nearby = overworld.getEntities({
        type: "decayed:cluster",
        location: storm.location,
        maxDistance: CLUSTER_ABSORB_RADIUS
      });

      // Optimization: Fetch skin ID once
      let skinId = 0;
      let isDragon = storm.typeId === "minecraft:ender_dragon" && storm.hasFamily("main_wither_storm");
      if (isDragon) {
        skinId = storm.getComponent("minecraft:skin_id")?.value ?? 0;
      }
      
      const isDragonSkin1 = isDragon && skinId === 1;
      const isDragonSkin3 = isDragon && skinId === 3;

      for (const cl of nearby) {
        try {
          // Notify AI of feeding
          StormAI.onFed(storm);

          // 1) Commanded Wither (normal growth)
          if (!isDragonSkin1 && !isDragonSkin3) {
            let growth = storm.getDynamicProperty("smallWitherGrowth") ?? 0;
            growth++;
            storm.setDynamicProperty("smallWitherGrowth", growth);

            const stageHit = STAGES.find(([limit]) => growth === limit);
            if (stageHit) {
              const eventName = stageHit[1];
              storm.triggerEvent(eventName);

              if (eventName === "decayed:destroyer_stage") {
                try {
                  storm.dimension.spawnEntity("decayed:wither_storm", {
                    x: storm.location.x,
                    y: storm.location.y,
                    z: storm.location.z
                  });
                } catch (e) {
                  console.warn("Failed to spawn decayed:wither_storm:", e);
                }
              }
            }
          }

          // 2) Dragon Storm (skin_id = 1)
          else if (isDragonSkin1) {
            let growth = storm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
            growth++;
            storm.setDynamicProperty("destroyerWitherGrowth", growth);

            const stageHit = DRAGON_STAGES.find(([limit]) => growth === limit);
            if (stageHit) {
              storm.triggerEvent(stageHit[1]);
            }
          }

          // 3) Devour Storm (skin_id = 3)
          else if (isDragonSkin3) {
            let growth = storm.getDynamicProperty("DevourWitherGrowth") ?? 0;
            growth++;
            storm.setDynamicProperty("DevourWitherGrowth", growth);

            const stageHit = DEVOUR_STAGES.find(([limit]) => growth === limit);
            if (stageHit) {
              storm.triggerEvent(stageHit[1]);
            }
          }

          // Remove absorbed cluster
          cl.kill();
        } catch {}
      }
    } catch {}
  }

  // 4) PASSIVE EVOLUTION FOR WITHER STORM (dragon forms)
  dragonPassiveTimer++;

  if (mainStorm && mainStorm.typeId === "minecraft:ender_dragon") {
    try {
      const skinComp = mainStorm.getComponent("minecraft:skin_id");
      const skinId = skinComp?.value ?? 0;

      // Passive growth for skin 1
      if (skinId === 1) {
        if (dragonPassiveTimer >= DRAGON_PASSIVE_INTERVAL) {
          dragonPassiveTimer = 0;

          let growth = mainStorm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
          growth += 2;
          mainStorm.setDynamicProperty("destroyerWitherGrowth", growth);

          const stageHit = DRAGON_STAGES.find(([limit]) => growth === limit);
          if (stageHit) {
            mainStorm.triggerEvent(stageHit[1]);
          }
        }
      }

      // Passive growth for skin 3 (devour form)
      else if (skinId === 3) {
        if (dragonPassiveTimer >= DRAGON_PASSIVE_INTERVAL) {
          dragonPassiveTimer = 0;

          let growth = mainStorm.getDynamicProperty("DevourWitherGrowth") ?? 0;
          growth += 2;
          mainStorm.setDynamicProperty("DevourWitherGrowth", growth);

          const stageHit = DEVOUR_STAGES.find(([limit]) => growth === limit);
          if (stageHit) {
            mainStorm.triggerEvent(stageHit[1]);
          }
        }
      }
    } catch (e) {
      console.warn("Passive evolution error:", e);
    }
  }

  // 5) Riding setup (throttled to cut command spam)
  if (system.currentTick % 10 === 0) {
    try {
      const rc = overworld.runCommandAsync.bind(overworld);
      rc("ride @e[name=head3] start_riding @e[tag=s_r]");
      rc("ride @e[name=head2] start_riding @e[tag=s_l]");
      rc(
        "ride @e[type=decayed:storm_head] start_riding @e[type=minecraft:ender_dragon]"
      );
      rc("ride @e[name=head1] start_riding @e[tag=splitted]");
    } catch {}
  }

  // 6) Splitted dragon caret teleports (heads & direction helpers)
  try {
    const splitted = overworld.getEntities({
      type: "ender_dragon",
      tags: ["splitted"]
    });

    const helpersLeft = cache.s_l2 || [];
    const helpersRight = cache.s_r2 || [];
    const dirHelpers = cache.directionHelpers || [];

    for (const dragon of splitted) {
      if (!dragon || !dragon.isValid?.()) continue;

      const forward = dragon.getViewDirection();
      const axes = caretAxesFromForward(forward);
      const loc = dragon.location;

      const faceFar = add(loc, scale(axes.forward, 500));

      const s_l2_dest = add(
        loc,
        add(scale(axes.right, -25), scale(axes.up, -13))
      );
      const s_r2_dest = add(
        loc,
        add(scale(axes.right, 25), scale(axes.up, -13))
      );
      const dir_dest = add(
        loc,
        add(scale(axes.up, 90), scale(axes.forward, 50))
      );

      for (const e of helpersLeft) {
        if (!e || !e.isValid?.()) continue;
        e.teleport(s_l2_dest, { facingLocation: faceFar });
      }
      for (const e of helpersRight) {
        if (!e || !e.isValid?.()) continue;
        e.teleport(s_r2_dest, { facingLocation: faceFar });
      }
      for (const e of dirHelpers) {
        if (!e || !e.isValid?.()) continue;
        e.teleport(dir_dest, { facingLocation: faceFar });
      }
    }
  } catch {}
}, TICK_INTERVAL);

// ----------------------------------------------------------
// SCRIPT EVENTS TO MANUALLY SIMULATE CLUSTER ABSORPTION (+1)
// ----------------------------------------------------------
system.afterEvents.scriptEventReceive.subscribe(ev => {
  const overworld = world.getDimension("overworld");

  // Find the active main Wither Storm body
  const storm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  if (!storm) return;

  const skinId = storm.getComponent("minecraft:skin_id")?.value ?? 0;

  // 1) DRAGON (skin 1): simulate absorbing 1 cluster
  if (ev.id === "decayed:storm_cluster_absorb" && skinId === 1) {
    let growth = storm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
    growth += 1; // behave like a real cluster
    storm.setDynamicProperty("destroyerWitherGrowth", growth);

    // catch-up logic so nothing is skipped
    for (const [limit, eventName] of DRAGON_STAGES) {
      const key = "phase_reached_" + eventName;
      const already = storm.getDynamicProperty(key) ?? false;

      if (growth >= limit && !already) {
        storm.triggerEvent(eventName);
        storm.setDynamicProperty(key, true);
      }
    }
  }

  // 2) DEVOUR FORM (skin 3): simulate absorbing 1 cluster
  if (ev.id === "decayed:devour_cluster_absorb" && skinId === 3) {
    let growth = storm.getDynamicProperty("DevourWitherGrowth") ?? 0;
    growth += 1; // behave like a real cluster
    storm.setDynamicProperty("DevourWitherGrowth", growth);

    // catch-up logic for devour phases
    for (const [limit, eventName] of DEVOUR_STAGES) {
      const key = "phase_reached_" + eventName;
      const already = storm.getDynamicProperty(key) ?? false;

      if (growth >= limit && !already) {
        storm.triggerEvent(eventName);
        storm.setDynamicProperty(key, true);
      }
    }
  }
});

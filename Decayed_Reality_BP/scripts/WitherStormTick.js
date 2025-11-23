import { system, world } from "@minecraft/server";

const overworld = world.getDimension("overworld");
const TICK_INTERVAL = 3; // ~0.15s
let dragonPassiveTimer = 0;

// ---------------- Vector helpers ----------------
function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function scale(v, s) {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}
function len(v) {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}
function norm(v) {
  const L = len(v);
  if (L === 0) return { x: 0, y: 0, z: 0 };
  return { x: v.x / L, y: v.y / L, z: v.z / L };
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
  [4, "decayed:stage0.1"],
  [8, "decayed:stage0.2"],
  [10, "decayed:stage0.3"],
  [12, "decayed:stage0.4"],
  [16, "decayed:stage0.5"],
  [20, "decayed:stage0.6"],
  [26, "decayed:stage0.7"],
  [30, "decayed:stage0.8"],
  [40, "decayed:stage0.9"],
  [56, "decayed:stage1.0"],
  [68, "decayed:stage1.0_covered1"],
  [69, "decayed:stage1.0_covered2"],
  [70, "decayed:stage1.0_covered3"],
  [71, "decayed:stage1.0_covered4"],
  [75, "decayed:stage1.1"],
  [78, "decayed:stage1.2"],
  [80, "decayed:stage1.3"],
  [90, "decayed:stage1.4"],
  [105, "decayed:stage1.5"],
  [119, "decayed:stage1.6"],
  [124, "decayed:stage1.7"],
  [138, "decayed:stage1.8"],
  [142, "decayed:stage1.9"],
  [158, "decayed:stage2.0"],
  [162, "decayed:stage2.1"],
  [170, "decayed:destroyer_stage"]
];
// Triggered ONLY when entity is the main_wither_storm AND skin_id = 1
const DRAGON_STAGES = [
  [10,  "decayed:phase4.1"],
  [20,  "decayed:phase4.2"],
  [30,  "decayed:phase4.3"],
  [40,  "decayed:phase4.4"],
  [50,  "decayed:phase4.5"],
  [60,  "decayed:phase5"],
  [70,  "decayed:phase5.1"],
  [80,  "decayed:phase5.2"],
  [90,  "decayed:phase5.3"],
  [100, "decayed:phase5.4"],
  [110, "decayed:phase5.5"]
];
const DRAGON_PASSIVE_INTERVAL = 400;

// ---------------- Devour Storm Stages (skin_id 3) ----------------
const DEVOUR_STAGES = [
  [10,  "decayed:devour_phase1"],
  [20,  "decayed:devour_phase2"],
  [30,  "decayed:devour_phase3"],
  [40,  "decayed:devour_phase4"],
  [50,  "decayed:devour_phase5"],
  [60,  "decayed:devour_phase6"],
  [70,  "decayed:devour_phase7"],
  [74,  "devour:vortex_ring_level1"],
  [78,  "devour:vortex_ring_level2"],
  [82,  "devour:vortex_ring_level3"],
  [86,  "devour:vortex_ring_level4"],
  [90,  "devour:vortex_ring_level5"]
];

// ---------------- Cluster vortex config ----------------
// how far clusters can be pulled from
const CLUSTER_MAX_PULL_DISTANCE = 140;
// base pull impulse
const CLUSTER_BASE_PULL = 0.7;
// max pull (hard cap)
const CLUSTER_MAX_PULL = 1;
// when closer than this, they start slowing down so they don't overshoot
const CLUSTER_NEAR_RADIUS = 3;
// gentle vertical pull towards storm Y
const CLUSTER_VERTICAL_PULL = 0.06;
// beam clusters: strong 3D pull
const CLUSTER_BEAM_PULL = 0.09;

// ---------------- Other tunables ----------------

// Kill aura radius for clusters around each storm
const CLUSTER_ABSORB_RADIUS = 3

// Commanded Wither chase
const CHASE_DISTANCE = 40;
const CMD_BASE_SPEED = 0.08;
const CMD_MAX_SPEED = 0.10;
const CMD_FAR_DISTANCE = 45;

// =======================================================
// MAIN LOOP
// =======================================================
system.runInterval(() => {
  // 1) Main storm & storm family
  const mainStorm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  if (!mainStorm) return;

  const allStorms = overworld.getEntities({ families: ["wither_storm"] });

  // Clusters that finished shaking (these are the ones vortex will move)
  const shakingClusters = overworld.getEntities({
    type: "decayed:cluster",
    tags: ["cluster_finished_shaking"]
  });

  // 2) CLUSTER VORTEX IMPULSE — spiral into the storm, with speed cap
try {
  const sLoc = mainStorm.location;

  for (const c of shakingClusters) {
    try {
      const cLoc = c.location;

      // 3D vector from cluster to storm
      const raw = sub(sLoc, cLoc);
      const dist3d = len(raw);
      if (dist3d > CLUSTER_MAX_PULL_DISTANCE) continue;

      // Horizontal vector (XZ)
      const horiz = { x: raw.x, y: 0, z: raw.z };
      const horizDist = len(horiz);
      if (horizDist < 0.001) continue;

      const radialDir = norm(horiz); // straight toward storm (XZ)
      // Tangent = perpendicular around Y axis → circular motion
      const tangentDir = norm({
        x: -radialDir.z,
        y: 0,
        z: radialDir.x
      });

      // Normalize horizontal distance 0..1 (0 = on top, 1 = max range)
      const dNorm = Math.min(horizDist / CLUSTER_MAX_PULL_DISTANCE, 1);

      // Far away: more tangential (wide orbit)
      // Closer: more radial (funnel inward)
      const radialWeight     = 0.6 + 0.4 * (1 - dNorm); // ~1.0 near center, ~0.6 far
      const tangentialWeight = 0.8 + 0.4 * dNorm;       // ~0.8 near center, ~1.2 far

      let vortexDir = norm({
        x: radialDir.x * radialWeight + tangentDir.x * tangentialWeight,
        y: 0,
        z: radialDir.z * radialWeight + tangentDir.z * tangentialWeight
      });

      // Base pull speed
      let pullMag = CLUSTER_BASE_PULL;

      // --------------------------------------------------------------
// SPEED MODIFIERS based on storm type (pulling entity)
// --------------------------------------------------------------
let stormType_isCommanded = false;
let stormType_isDragonBoost = false;

try {
    // Commanded wither
    if (mainStorm.typeId === "decayed:commanded_wither") {
        stormType_isCommanded = true;
    }

    // Dragon forms (super-strong pull)
    if (mainStorm.typeId === "minecraft:ender_dragon") {
        const skinId = mainStorm.getComponent("minecraft:skin_id")?.value ?? 0;

        
        if (skinId === 1 || skinId === 3) {
            stormType_isDragonBoost = true;
        }
    }
} catch {}

if (stormType_isCommanded) {
    // MUCH slower pull for commanded wither
    pullMag *= 1.0;       // 60% weaker
}

if (stormType_isDragonBoost) {
    // Much faster pull for storm-dragon
    pullMag *= 1.50;       // 300% stronger
}

      // Slightly stronger if far away
      if (horizDist > CLUSTER_NEAR_RADIUS * 2) {
        pullMag *= 1.4;
      }

      // Slow down near the storm so they don't overshoot
      if (horizDist < CLUSTER_NEAR_RADIUS) {
        const factor = horizDist / CLUSTER_NEAR_RADIUS; // 1 → 0
        pullMag *= Math.max(factor, 0.25); // never go to 0, but much slower
      }

      // Hard cap
      if (pullMag > CLUSTER_MAX_PULL) pullMag = CLUSTER_MAX_PULL;

      // Full 3D direction to storm (for vertical follow)
      const fullDir = norm(raw);

      // Vertical: move up/down toward storm height
      let vy = fullDir.y * CLUSTER_VERTICAL_PULL;

      // Build final impulse: vortex in XZ, follow in Y
      let impulse = {
        x: vortexDir.x * pullMag,
        y: vy,
        z: vortexDir.z * pullMag
      };

      // Beam clusters: full 3D pull, but still capped
      if (c.hasTag("beam")) {
        const beamDir = norm(raw);
        let beamMag = CLUSTER_BEAM_PULL;

        if (horizDist < CLUSTER_NEAR_RADIUS) {
          const factor = horizDist / CLUSTER_NEAR_RADIUS;
          beamMag *= Math.max(factor, 0.35);
        }
        if (beamMag > CLUSTER_MAX_PULL * 1.6) beamMag = CLUSTER_MAX_PULL * 1.6;

        impulse = scale(beamDir, beamMag);
      }

      c.applyImpulse(impulse);
    } catch {}
  }
} catch {}

/////////////////////////////////////////////////////////

  // 3) Commanded Wither logic (chase + particles)
  try {
    const commandedWithers = overworld.getEntities({ type: "decayed:commanded_wither" });
    const players = world.getPlayers();
    if (players.length) {
      for (const w of commandedWithers) {
        const wLoc = w.location;

        // --- find nearest player ---
        let nearest = null;
        let nearestDistSq = Infinity;

        for (const pl of players) {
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

            let speed = CMD_BASE_SPEED + (dist / CMD_FAR_DISTANCE) * (CMD_MAX_SPEED - CMD_BASE_SPEED);
            if (speed > CMD_MAX_SPEED) speed = CMD_MAX_SPEED;

            w.applyImpulse({ x: vx * speed, y: vy * 0.14, z: vz * speed });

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
// ---------------- 2) ABSORB clusters & GROW storm ----------------
for (const storm of allStorms) {
  try {
    const nearby = overworld.getEntities({
      type: "decayed:cluster",
      location: storm.location,
      maxDistance: 1
    });

    for (const cl of nearby) {
      try {
        // -------------------------------------------------------
        // Determine storm type:
        // 1) commanded wither (smallWitherGrowth)
        // 2) dragon storm phase (skin_id = 1 → DRAGON_STAGES)
        // 3) dragon devour form (skin_id = 3 → DEVOUR_STAGES)
        // -------------------------------------------------------

        let isDragonSkin1 = false;
        let isDragonSkin3 = false;

        if (storm.typeId === "minecraft:ender_dragon" &&
            storm.hasFamily("main_wither_storm")) {

          const skinId = storm.getComponent("minecraft:skin_id")?.value ?? 0;

          if (skinId === 1) {
            isDragonSkin1 = true;
          } else if (skinId === 3) {
            isDragonSkin3 = true;
          }
        }

        // ------------------------------------
        // 1) Commanded Wither (normal growth)
        // ------------------------------------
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

        // ------------------------------------
        // 2) Dragon Storm (skin_id = 1)
        // ------------------------------------
        else if (isDragonSkin1) {
          let growth = storm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
          growth++;
          storm.setDynamicProperty("destroyerWitherGrowth", growth);

          const stageHit = DRAGON_STAGES.find(([limit]) => growth === limit);
          if (stageHit) {
            storm.triggerEvent(stageHit[1]);
          }
        }

        // ------------------------------------
        // 3) Devour Storm (skin_id = 3)
        // ------------------------------------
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

      } catch (_) {}
    }
  } catch (_) {}
}
// -------------------------------------------
// PASSIVE EVOLUTION FOR WITHER STORM
// -------------------------------------------
dragonPassiveTimer++;

if (mainStorm && mainStorm.typeId === "minecraft:ender_dragon") {
  try {
    const skinComp = mainStorm.getComponent("minecraft:skin_id");
    const skinId = skinComp?.value ?? 0;

    // ---------------------------
    // PASSIVE GROWTH FOR SKIN 1
    // ---------------------------
    if (skinId === 1) {
      if (dragonPassiveTimer >= DRAGON_PASSIVE_INTERVAL) {
        dragonPassiveTimer = 0;

        // increase growth by 2
        let growth = mainStorm.getDynamicProperty("destroyerWitherGrowth") ?? 0;
        growth += 2;
        mainStorm.setDynamicProperty("destroyerWitherGrowth", growth);

        // check if this triggers a stage
        const stageHit = DRAGON_STAGES.find(([limit]) => growth === limit);
        if (stageHit) {
          mainStorm.triggerEvent(stageHit[1]);
        }
      }
    }

    // ---------------------------
    // PASSIVE GROWTH FOR SKIN 3
    // ---------------------------
    else if (skinId === 3) {
      if (dragonPassiveTimer >= DRAGON_PASSIVE_INTERVAL) {
        dragonPassiveTimer = 0;

        // increase devour growth by 2
        let growth = mainStorm.getDynamicProperty("DevourWitherGrowth") ?? 0;
        growth += 2;
        mainStorm.setDynamicProperty("DevourWitherGrowth", growth);

        // check if this triggers a devour stage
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

///////////////////////////////////////////

// ----------------------------------------------------------
// SCRIPT EVENTS TO MANUALLY SIMULATE CLUSTER ABSORPTION (+1)
// ----------------------------------------------------------
system.afterEvents.scriptEventReceive.subscribe(ev => {
  const overworld = world.getDimension("overworld");

  // Find the active main Wither Storm body
  const storm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  if (!storm) return;

  const skinId = storm.getComponent("minecraft:skin_id")?.value ?? 0;

  // ---------------------------------------------------
  // 1) DRAGON (skin 1): simulate absorbing 1 cluster
  // ---------------------------------------------------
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

  // ---------------------------------------------------
  // 2) DEVOUR FORM (skin 3): simulate absorbing 1 cluster
  // ---------------------------------------------------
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


////////////////////////////////////////////////////
  // 5) Riding setup
  try {
    const rc = overworld.runCommandAsync.bind(overworld);
    rc("ride @e[name=head3] start_riding @e[tag=s_r]");
    rc("ride @e[name=head2] start_riding @e[tag=s_l]");
    rc("ride @e[type=decayed:storm_head] start_riding @e[type=minecraft:ender_dragon]");
    rc("ride @e[name=head1] start_riding @e[tag=splitted]");
  } catch {}

  // 6) Splitted dragon caret teleports (heads & direction helpers)
  try {
    const splitted = overworld.getEntities({ type: "ender_dragon", tags: ["splitted"] });

    for (const dragon of splitted) {
      const forward = dragon.getViewDirection();
      const axes = caretAxesFromForward(forward);
      const loc = dragon.location;

      const faceFar = add(loc, scale(axes.forward, 500));

      const s_l2_dest = add(loc, add(scale(axes.right, -25), scale(axes.up, -13)));
      const s_r2_dest = add(loc, add(scale(axes.right, 25), scale(axes.up, -13)));
      const dir_dest  = add(loc, add(scale(axes.up, 90), scale(axes.forward, 50)));

      for (const e of overworld.getEntities({ tags: ["s_l2"] })) {
        e.teleport(s_l2_dest, { facingLocation: faceFar });
      }
      for (const e of overworld.getEntities({ tags: ["s_r2"] })) {
        e.teleport(s_r2_dest, { facingLocation: faceFar });
      }
      for (const e of overworld.getEntities({ tags: ["direction"] })) {
        e.teleport(dir_dest, { facingLocation: faceFar });
      }
    }
  } catch {}
}, TICK_INTERVAL);

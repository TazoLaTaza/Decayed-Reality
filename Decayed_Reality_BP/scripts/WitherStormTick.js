
import { system, world } from "@minecraft/server";

const overworld = world.getDimension("overworld");
const TICK_INTERVAL = 3; // 0.2s

// ---------------- vector helpers ----------------
function add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function scale(v, s) { return { x: v.x * s, y: v.y * s, z: v.z * s }; }
function length(v) { return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); }
function normalize(v) {
  const m = length(v);
  return m === 0 ? { x: 0, y: 0, z: 0 } : { x: v.x / m, y: v.y / m, z: v.z / m };
}

// Build caret axes (^X ^Y ^Z) from a forward direction vector.
function caretAxesFromForward(forwardDir) {
  const forward = normalize(forwardDir);
  const pitch = -Math.asin(forward.y);
  const yaw = Math.atan2(forward.x, forward.z);

  const forwardAxis = normalize({
    x: Math.cos(pitch) * Math.sin(yaw),
    y: -Math.sin(pitch),
    z: Math.cos(pitch) * Math.cos(yaw)
  });

  let rightAxis = normalize({
    x: Math.sin(yaw - Math.PI / 2),
    y: 0,
    z: Math.cos(yaw - Math.PI / 2)
  });

  if (Math.abs(rightAxis.x) < 1e-6 && Math.abs(rightAxis.y) < 1e-6 && Math.abs(rightAxis.z) < 1e-6) {
    rightAxis = { x: 1, y: 0, z: 0 };
  }

  const upAxis = normalize({
    x: -Math.sin(pitch) * Math.sin(yaw),
    y: Math.cos(pitch),
    z: -Math.sin(pitch) * Math.cos(yaw)
  });

  return { forward: forwardAxis, right: rightAxis, up: upAxis };
}

// ==================== STAGE TABLE =====================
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
  [84, "decayed:stage1.1"],
  [96, "decayed:stage1.2"],
  [118, "decayed:stage1.3"],
  [120, "decayed:stage1.4"],
  [135, "decayed:stage1.5"],
  [139, "decayed:stage1.6"],
  [144, "decayed:stage1.7"],
  [158, "decayed:stage1.8"],
  [162, "decayed:stage1.9"],
  [168, "decayed:stage2.0"],
  [172, "decayed:stage2.1"],
  [180, "decayed:destroyer_stage"]
];

// =======================================================
// MAIN LOOP
// =======================================================
system.runInterval(() => {

  // Get main storm
  const mainStorm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
  if (!mainStorm) return;

  const allStorms = overworld.getEntities({ families: ["wither_storm"] });
  const shakingClusters = overworld.getEntities({ tags: ["cluster_finished_shaking"] });
  const distractedHeads = overworld.getEntities({ type: "decayed:storm_head", tags: ["distracted"] });

// =======================================================
// UNIFIED Commanded Wither query
// =======================================================
const commandedWithers = overworld.getEntities({ type: "decayed:commanded_wither" });

  // ---------------- 1) CLUSTER MOVEMENT ----------------
  for (const cluster of shakingClusters) {
    try {
      const toStorm = sub(mainStorm.location, cluster.location);
      const dist = length(toStorm);
      const forwardToStorm = dist === 0 ? { x: 0, y: 0, z: 0 } : normalize(toStorm);

      const axes = caretAxesFromForward(forwardToStorm);

      const offset = add(scale(axes.right, 0.4), scale(axes.forward, 0.55));
      const dest = add(cluster.location, offset);

      cluster.teleport(dest, { facingLocation: mainStorm.location });

      if (cluster.hasTag("beam")) {
        const forwardOffset = scale(axes.forward, 0.25);
        const destBeam = add(cluster.location, forwardOffset);
        const targetHead = distractedHeads[0];
        if (targetHead) cluster.teleport(destBeam, { facingLocation: targetHead.location });
        else cluster.teleport(destBeam);
      }
    } catch (_) {}
  }

// ======================================================================
// Commanded Wither — FOLLOW PLAYER *only if far away* (> 70 blocks)
// ======================================================================
try {
    const players = world.getPlayers();
    if (!players.length) return;

    for (const w of commandedWithers) {
        const wLoc = w.location;

        // ---------------- find nearest player ----------------
        let nearest = null;
        let nearestDistSq = Infinity;

        for (const pl of players) {
            const dx = pl.location.x - wLoc.x;
            const dy = pl.location.y - wLoc.y;
            const dz = pl.location.z - wLoc.z;
            const distSq = dx*dx + dy*dy + dz*dz;

            if (distSq < nearestDistSq) {
                nearestDistSq = distSq;
                nearest = pl;
            }
        }

        if (!nearest) continue;

        const pLoc = nearest.location;
        const dist = Math.sqrt(nearestDistSq);

        // =======================================================
        // 1) ONLY CHASE IF PLAYER IS FAR (>= 70 blocks)
        // =======================================================
        const CHASE_DISTANCE = 40;

        if (dist >= CHASE_DISTANCE) {

            // ---- direction toward player ----
            let dx = pLoc.x - wLoc.x;
            let dy = pLoc.y - wLoc.y;
            let dz = pLoc.z - wLoc.z;

            if (dist > 0.0001) {
                dx /= dist;
                dy /= dist;
                dz /= dist;
            }

            // ---- chase speed scaling ----
            const BASE_SPEED = 0.08;
            const MAX_SPEED  = 0.16;
            const FAR_DISTANCE = 45;

            let speed = BASE_SPEED + (dist / FAR_DISTANCE) * (MAX_SPEED - BASE_SPEED);
            if (speed > MAX_SPEED) speed = MAX_SPEED;

            // ---- apply impulse to catch up ----
            w.applyImpulse({
                x: dx * speed,
                y: dy * 0.14,
                z: dz * speed
            });

            // ---- face the player while chasing ----
            try {
                const yaw = Math.atan2(-dx, dz) * (180 / Math.PI);
                const rot = w.getRotation();
                w.setRotation({ x: rot.x, y: yaw });
            } catch (_) {}
        }

        // =======================================================
        //      COMMAND WITHER PARTICLES (merged in same loop)
        // =======================================================
        const variant =
            w.getComponent("minecraft:mark_variant")?.value ??
            w.getComponent("minecraft:variant")?.value ??
            0;

        // AURA + debris
        if (variant > 2 && system.currentTick % 15 === 0) {
            overworld.spawnParticle("decayed:decay_aura_commanded", {
                x: wLoc.x, y: wLoc.y + 0.5, z: wLoc.z
            });
        }

        // Detector burst
        if (variant > 12 && system.currentTick % 40 === 0) {
            overworld.spawnParticle("decayed:commanded_wither_detectorB", {
                x: wLoc.x,
                y: wLoc.y - 3.5,
                z: wLoc.z
            });
        }
    }
} catch (_) {}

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
          let growth = storm.getDynamicProperty("smallWitherGrowth") ?? 0;
          growth++;
          storm.setDynamicProperty("smallWitherGrowth", growth);

const stageHit = STAGES.find(([limit]) => growth === limit);

if (stageHit) {
    storm.triggerEvent(stageHit[1]);

    // --- CUSTOM: summon full wither storm when reaching destroyer stage ---
    if (stageHit[1] === "decayed:destroyer_stage") {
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

          cl.kill();
        } catch (_) {}
      }
    } catch (_) {}
  }



  // ---------------- 4) Riding ----------------
  try {
    const rc = overworld.runCommandAsync.bind(overworld);
    rc("ride @e[name=head3] start_riding @e[tag=s_r]");
    rc("ride @e[name=head2] start_riding @e[tag=s_l]");
    rc("ride @e[name=head1] start_riding @e[tag=splitted]");
  } catch (_) {}

  // ---------------- 5) Splitted dragon caret teleports ----------------
  const splitted = overworld.getEntities({ type: "ender_dragon", tags: ["splitted"] });

  for (const dragon of splitted) {
    try {
      const forward = dragon.getViewDirection();
      const axes = caretAxesFromForward(forward);
      const loc = dragon.location;

      const faceFar = add(loc, scale(axes.forward, 500));

      const s_l2_dest = add(loc, add(scale(axes.right, -25), scale(axes.up, -13)));
      const s_r2_dest = add(loc, add(scale(axes.right, 25), scale(axes.up, -13)));
      const dir_dest  = add(loc, add(scale(axes.up, 90), scale(axes.forward, 50)));

      for (const e of overworld.getEntities({ tags: ["s_l2"] })) e.teleport(s_l2_dest, { facingLocation: faceFar });
      for (const e of overworld.getEntities({ tags: ["s_r2"] })) e.teleport(s_r2_dest, { facingLocation: faceFar });
      for (const e of overworld.getEntities({ tags: ["direction"] })) e.teleport(dir_dest, { facingLocation: faceFar });

    } catch (_) {}
  }

  // ---------------- 6) Underground shake & rumble (new) ----------------
  try {
    // Check all players in the world and trigger underground shake if conditions meet.
    const allPlayers = world.getPlayers();
    for (const player of allPlayers) {
      // nearbyStorm is the mainStorm for now; you may want to choose a different storm entity in future
      maybeTriggerUndergroundShake(player, mainStorm);
    }
  } catch (_) {}

}, TICK_INTERVAL);

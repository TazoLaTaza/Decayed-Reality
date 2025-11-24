import { system, world } from "@minecraft/server";
import { cache } from "./cache";   // shared entity cache

// ---------------- Vector helpers ----------------
function len(v) {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}
function norm(v) {
  const L = len(v);
  if (L === 0) return { x: 0, y: 0, z: 0 };
  return { x: v.x / L, y: v.y / L, z: v.z / L };
}
function scale(v, s) {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

// Simple deterministic pseudo-random from entity.id
function pseudoAngleFromId(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return ((hash >>> 0) / 0xffffffff) * Math.PI * 2; // 0 .. 2π
}

// ---------------------- CONFIG ----------------------

const CLUSTER_MAX_PULL_DISTANCE = 140;
const CLUSTER_BASE_PULL = 0.3;
const CLUSTER_MAX_PULL = 0.6;
const CLUSTER_BEAM_PULL = 0.09;

// Vortex phases (3D distance)
const FAR_RADIUS = 5;   // >5 → wide orbit
const INNER_RADIUS = 2; // ≤2 → final alignment

const VERTICAL_BASE = 0.05;

// Preallocated temporary vectors
const TMP_RAW = { x: 0, y: 0, z: 0 };
const TMP_HORIZ = { x: 0, y: 0, z: 0 };

// Per-cluster state (WeakMap so GC can clean up)
const clusterState = new WeakMap();

// ---------------------- CACHED CLUSTERS ----------------------
// Refresh cluster list every 20 ticks (~1s)
system.runInterval(() => {
  try {
    cache.shakingClusters = world
      .getDimension("overworld")
      .getEntities({
        type: "decayed:cluster",
        tags: ["cluster_finished_shaking"]
      });
  } catch {
    cache.shakingClusters = [];
  }
}, 20);

// ---------------------- MAIN VORTEX LOOP ----------------------
system.runInterval(() => {
  const overworld = world.getDimension("overworld");

  // 1. Find main Storm body
  const mainStorm = overworld.getEntities({
    families: ["main_wither_storm"]
  })[0];

  if (!mainStorm || !mainStorm.isValid?.()) return;

  const sLoc = mainStorm.location;
  const clusters = cache.shakingClusters;
  if (!clusters || clusters.length === 0) return;

  // Determine pull multiplier based on storm form
  let stormMultiplier = 1;
  try {
    if (mainStorm.typeId === "decayed:commanded_wither") {
      stormMultiplier = 1.0; // default
    } else if (mainStorm.typeId === "minecraft:ender_dragon") {
      const skinId = mainStorm.getComponent("minecraft:skin_id")?.value ?? 0;
      if (skinId === 1 || skinId === 3) {
        stormMultiplier = 2.0; // stronger for dragon forms
      }
    }
  } catch {}

  // 2. Process each cluster
  for (const c of clusters) {
    if (!c || !c.isValid?.()) continue;

    const cLoc = c.location;

    // raw = sLoc - cLoc (vector towards storm)
    TMP_RAW.x = sLoc.x - cLoc.x;
    TMP_RAW.y = sLoc.y - cLoc.y;
    TMP_RAW.z = sLoc.z - cLoc.z;

    const dist3d = len(TMP_RAW);
    if (dist3d > CLUSTER_MAX_PULL_DISTANCE || dist3d === 0) continue;

    const fullDir = norm(TMP_RAW);

    // Horizontal vector
    TMP_HORIZ.x = TMP_RAW.x;
    TMP_HORIZ.y = 0;
    TMP_HORIZ.z = TMP_RAW.z;

    let horizDist = len(TMP_HORIZ);

    // Per-cluster state for "stuck near center" detection
    let state = clusterState.get(c);
    if (!state) {
      state = { nearTicks: 0 };
      clusterState.set(c, state);
    }

    if (dist3d < 6) {
      state.nearTicks++;
    } else {
      state.nearTicks = 0;
    }

    // If cluster is almost exactly under the storm, give it
    // a fake horizontal direction based on its id + time so
    // it still orbits instead of going straight up.
    let radialDir;
    if (horizDist < 0.05) {
      const baseAngle = pseudoAngleFromId(c.id);
      const t = system.currentTick * 0.05;
      const angle = baseAngle + t;

      radialDir = { x: Math.cos(angle), y: 0, z: Math.sin(angle) };
      horizDist = 1; // pretend some horizontal radius
    } else {
      radialDir = {
        x: TMP_HORIZ.x / horizDist,
        y: 0,
        z: TMP_HORIZ.z / horizDist
      };
    }

    const tangentDir = norm({
      x: -radialDir.z,
      y: 0,
      z: radialDir.x
    });

    // ----------------- PHASES BY 3D DISTANCE -----------------

    let orbitWeight;    // tangential strength
    let radialWeight;   // inward strength
    let pullMag;        // horizontal impulse magnitude
    let verticalScale;  // multiplier for vertical pull

    if (dist3d > FAR_RADIUS) {
      // FAR PHASE: wide orbit, slow inward movement
      orbitWeight = 1.0;
      radialWeight = 0.35;
      pullMag = CLUSTER_BASE_PULL * 0.7 * stormMultiplier;
      verticalScale = 0.2;
    } else if (dist3d > INNER_RADIUS) {
      // MID PHASE: tighter orbit, stronger inward pull
      orbitWeight = 0.7;
      radialWeight = 0.8;
      pullMag = CLUSTER_BASE_PULL * 1.0 * stormMultiplier;
      verticalScale = 0.7;
    } else {
      // INNER PHASE: almost full alignment towards center
      orbitWeight = 0.1;
      radialWeight = 1.1;
      pullMag = CLUSTER_BASE_PULL * 1.3 * stormMultiplier;
      verticalScale = 1.4;
    }

    // Safety: if a cluster has been near the storm for a long time,
    // progressively force it inward & upward so it cannot get "stuck".
    if (state.nearTicks > 40) {       // ~4s
      radialWeight *= 1.3;
      orbitWeight *= 0.8;
      verticalScale *= 1.25;
    }
    if (state.nearTicks > 80) {       // ~8s
      radialWeight *= 1.7;
      orbitWeight *= 0.4;
      verticalScale *= 1.6;
    }

    if (pullMag > CLUSTER_MAX_PULL) pullMag = CLUSTER_MAX_PULL;

    // Mixed horizontal direction: orbit + inward
    const mixDir = norm({
      x: radialDir.x * radialWeight + tangentDir.x * orbitWeight,
      y: 0,
      z: radialDir.z * radialWeight + tangentDir.z * orbitWeight
    });

    // Vertical pull based on 3D direction, scaled by phase
    let vy = fullDir.y * VERTICAL_BASE * verticalScale;

    // Slight damping to avoid hard oscillation
    vy *= 0.92;

    // Build final impulse
    let impulse = {
      x: mixDir.x * pullMag,
      y: vy,
      z: mixDir.z * pullMag
    };

    // Beam clusters: stronger, full 3D pull inwards
    if (c.hasTag("beam")) {
      let beamMag = CLUSTER_BEAM_PULL * stormMultiplier;

      if (dist3d < FAR_RADIUS) {
        // boost when closer
        beamMag *= 1.3;
      }

      if (beamMag > CLUSTER_MAX_PULL * 1.6) {
        beamMag = CLUSTER_MAX_PULL * 1.6;
      }

      impulse = scale(fullDir, beamMag);
    }

    try {
      c.applyImpulse(impulse);
    } catch {}
  }
}, 2);

// clusterPull v4.2 — Decayed Reality (tag-gated, English comments)

import { system, world } from "@minecraft/server";
import { cache } from "./cache";
import { clusterHierarchy } from "./clusterData.js";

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
function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
// Pseudo-random but deterministic value per entity
function pseudoAngleFromId(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return ((hash >>> 0) / 0xffffffff) * Math.PI * 2;
}

// ---------------- CONFIG ----------------
const CLUSTER_MAX_PULL_DISTANCE = 140;
const CLUSTER_BASE_PULL = 0.6;
const CLUSTER_MAX_PULL = 0.8;
const CLUSTER_BEAM_PULL = 0.09;

const FAR_RADIUS = 5;    // >5: wide orbit
const INNER_RADIUS = 2;  // ≤2: alignment zone

// Radius where the vortex starts forcing hard collapse toward the core
const COLLAPSE_RADIUS = 3;
const COLLAPSE_RANGE = 10;
const VERTICAL_BASE = 0.05;

// Vertical limits to avoid excessive upward/downward motion
const VERTICAL_MAX_UP = 0.05;
const VERTICAL_MAX_DOWN = -0.22;

// Temps to reduce GC churn
const TMP_RAW = { x: 0, y: 0, z: 0 };
const TMP_HORIZ = { x: 0, y: 0, z: 0 };

// Per-cluster state
const clusterState = new WeakMap();

// ---------------- CACHED CLUSTERS ----------------
system.runInterval(() => {
  const dim = world.getDimension("overworld");

  try {
cache.shakingClusters = dim.getEntities({ type: "decayed:cluster" });
  } catch {
    cache.shakingClusters = [];
  }
}, 8);

// ---------------- MAIN VORTEX ----------------
system.runInterval(() => {
  const overworld = world.getDimension("overworld");
  if (!overworld) return;

  // Find the main storm (commanded wither or main dragon)
  const mainStorm = overworld.getEntities({
    families: ["main_wither_storm"]
  })[0];
  if (!mainStorm || !mainStorm.isValid?.()) return;

  const sLoc = mainStorm.location;
  const clusters = cache.shakingClusters;
  if (!clusters || clusters.length === 0) return;

  // Storm multiplier (commanded vs dragon)
  let stormMult = 1;
  try {
    if (mainStorm.typeId === "minecraft:ender_dragon") {
      const skin = mainStorm.getComponent("minecraft:skin_id")?.value ?? 0;
      if (skin === 1 || skin === 3) stormMult = 4.0;
    }
  } catch {}

  // Vertical core position of the vortex (slightly adjusted per model)
  let vortexY = sLoc.y;
  try {
    if (mainStorm.typeId === "minecraft:ender_dragon") {
      vortexY = sLoc.y + 1;
    } else if (mainStorm.typeId === "decayed:commanded_wither") {
      vortexY = sLoc.y - 0.5;
    }
  } catch {}

  // Distance at which collapse logic starts blending in
  const collapseStart = FAR_RADIUS + COLLAPSE_RANGE;

  // Process clusters
  for (const c of clusters) {
    if (!c || !c.isValid?.()) continue;

    let hasSheared = false;
    try {
      // Prefer hasComponent() when available (fast + boolean)
      hasSheared = c.hasComponent?.("minecraft:is_sheared") === true;
      // Fallback for older API builds: treat "component exists" as true
      if (!hasSheared) hasSheared = !!c.getComponent?.("minecraft:is_sheared");
    } catch {
      hasSheared = false;
    }
    if (!hasSheared) continue;

    // ========= PARENT-CHILD LOGIC =========
    if (c.hasTag("cluster_child")) {
      // Guard: if hierarchy isn't available or isn't a Map, don't hard-crash the interval.
      const rel = clusterHierarchy?.get?.(c.id);
      if (rel) {
        const leader = rel.leader;
        if (leader && leader.isValid?.()) {
          // Teleport to relative position
          try {
            const lLoc = leader.location;
            const off = rel.offset;
            const target = { 
              x: lLoc.x + off.x, 
              y: lLoc.y + off.y, 
              z: lLoc.z + off.z 
            };
            c.teleport(target);
            c.clearVelocity(); // Ensure physics doesn't fight the teleport
          } catch (e) {}
          continue; // Skip physics for children
        } else {
            // If leader is missing, remove child from hierarchy so it acts independently next tick
            clusterHierarchy.delete(c.id);
            c.removeTag("cluster_child");
        }
      }
    }

    const cLoc = c.location;

    // ========= RAW VECTOR =========
    TMP_RAW.x = sLoc.x - cLoc.x;
    TMP_RAW.y = vortexY - cLoc.y;
    TMP_RAW.z = sLoc.z - cLoc.z;

    const dist = len(TMP_RAW);
    if (!dist || dist > CLUSTER_MAX_PULL_DISTANCE) continue;

    // --- EVENT HORIZON: SINGULARITY EATS MATTER ---
    // If the block touches the core, it is instantly consumed.
    // This clears entity slots for the constant stream of incoming blocks.
    if (dist < 2.5) {
        try { c.remove(); } catch {}
        continue;
    }

    const fullDir = norm(TMP_RAW);

    // ========= HORIZONTAL COMPONENT =========
    TMP_HORIZ.x = sLoc.x - cLoc.x;
    TMP_HORIZ.y = 0;
    TMP_HORIZ.z = sLoc.z - cLoc.z;

    let horizDist = len(TMP_HORIZ);

    // Load cluster state
    let state = clusterState.get(c);
    if (!state) {
      state = { nearTicks: 0, mustMove: false, lastPos: cLoc, lastVy: 0 };
      clusterState.set(c, state);
    }

    // Track near-core time for extra anti-stuck force
    if (dist < 6) state.nearTicks++;
    else state.nearTicks = 0;

    // ========= RADIAL DIRECTION (HORIZONTAL) =========
    let radialDir;
    if (horizDist < 0.05) {
      // Avoid pure vertical alignment glitches by forcing a stable orbit direction
      const baseAngle = pseudoAngleFromId(c.id);
      const t = system.currentTick * 0.05;
      const angle = baseAngle + t;

      radialDir = { x: Math.cos(angle), y: 0, z: Math.sin(angle) };
      horizDist = 1;
    } else {
      radialDir = {
        x: TMP_HORIZ.x / horizDist,
        y: 0,
        z: TMP_HORIZ.z / horizDist
      };
    }

    const tangentDir = norm({ x: -radialDir.z, y: 0, z: radialDir.x });

    // ========= BASE PHASE SETTINGS =========
    let orbitW, radialW, pullMag, vertScale;

    if (dist > FAR_RADIUS) {
      orbitW = 1.0;
      radialW = 0.35;
      pullMag = CLUSTER_BASE_PULL * 0.7 * stormMult;
      vertScale = 0.2;
    } else if (dist > INNER_RADIUS) {
      orbitW = 0.7;
      radialW = 0.8;
      pullMag = CLUSTER_BASE_PULL * 1.0 * stormMult;
      vertScale = 0.7;
    } else {
      // Very close: minimal orbit, max pull
      orbitW = 0.1;
      radialW = 1.1;
      pullMag = CLUSTER_BASE_PULL * 1.3 * stormMult;
      vertScale = 1.4;
    }

    // --- HYPER-GRAVITY (SINGULARITY ACCELERATION) ---
    // If close, rip the block into the core at high speed
    if (dist < 8) {
        pullMag *= 1.5; 
        vertScale *= 1.5;
        // Kill orbit completely, go straight in
        if (dist < 5) {
            orbitW = 0;
            radialW = 1.0;
            pullMag *= 1.8; // Terminal velocity
        }
    }

    // ========= COLLAPSE CURVE TOWARD CORE =========
    let collapse = 0;
    if (dist < collapseStart) {
      const t = clamp(
        (collapseStart - dist) / (collapseStart - COLLAPSE_RADIUS),
        0,
        1
      );
      // smoothstep for a gentle but firm falloff
      collapse = t * t * (3 - 2 * t);
    }

    const collapseBoost = 0.9 * collapse;
    // Push harder toward radial (center) and kill orbit near the core
    radialW *= 1 + 1.8 * collapseBoost;
    orbitW *= 1 - 0.85 * collapseBoost;
    if (orbitW < 0) orbitW = 0;

    // ========= NEAR-CORE UNSTUCK BOOST =========
    if (state.nearTicks > 40) {
      radialW *= 1.3;
      orbitW *= 0.8;
      vertScale *= 1.25;
    }
    if (state.nearTicks > 80) {
      radialW *= 1.7;
      orbitW *= 0.4;
      vertScale *= 1.6;
    }

    if (pullMag > CLUSTER_MAX_PULL) pullMag = CLUSTER_MAX_PULL;

    // ========= BLENDED HORIZONTAL DIRECTION =========
    const mixDir = norm({
      x: radialDir.x * radialW + tangentDir.x * orbitW,
      y: 0,
      z: radialDir.z * radialW + tangentDir.z * orbitW
    });

    // ========= CONTROLLED VERTICAL MOTION TOWARD CORE =========
    const dyToCore = vortexY - cLoc.y;

    // Compute a target vertical impulse toward the vortex Y, then clamp
    // and blend with the previous tick to avoid jitter/up-down wobble.
    let vy = dyToCore * (VERTICAL_BASE * 1.2) * vertScale;
    vy = clamp(vy, VERTICAL_MAX_DOWN, VERTICAL_MAX_UP);

    let impulse = {
      x: mixDir.x * pullMag,
      y: vy,
      z: mixDir.z * pullMag
    };

    // ========= BEAM BOOST =========
    if (c.hasTag("beam")) {
      // beams go almost straight toward the 3D center
      let b = CLUSTER_BEAM_PULL * stormMult;
      if (dist < FAR_RADIUS) b *= 1.3;
      if (b > CLUSTER_MAX_PULL * 1.6) b = CLUSTER_MAX_PULL * 1.6;
      impulse = scale(fullDir, b);

      // still respect vertical limits
      impulse.y = clamp(impulse.y, VERTICAL_MAX_DOWN, VERTICAL_MAX_UP);
    }

    // ========= ANTI-STALLED CLUSTERS =========
    if (Math.abs(impulse.x) < 0.01 && Math.abs(impulse.z) < 0.01) {
      const angle = pseudoAngleFromId(c.id);
      const n = 0.08;
      impulse.x = Math.cos(angle) * n;
      impulse.z = Math.sin(angle) * n;

      // smaller vertical nudge toward the core to reduce oscillation
      const signY = Math.sign(dyToCore || fullDir.y || 1);
      impulse.y += 0.008 * signY;

      state.mustMove = true;
    }

    // Retry logic if the last tick did not move the cluster enough
    if (state.mustMove) {
      impulse.x *= 1.15;
      impulse.z *= 1.15;

      const signY = Math.sign(dyToCore || fullDir.y || 1);
      impulse.y += 0.006 * signY;
    }

    // ========= HARD COLLAPSE VERY CLOSE TO CORE =========
    if (dist < COLLAPSE_RADIUS * 0.8) {
      const minCorePull = Math.max(pullMag, 0.32 * stormMult);
      impulse.x = fullDir.x * minCorePull;
      impulse.z = fullDir.z * minCorePull;

      let snapVy = dyToCore * 0.18;
      snapVy = clamp(snapVy, VERTICAL_MAX_DOWN, VERTICAL_MAX_UP);
      impulse.y = snapVy;
    }

    // Blend vertical impulse with last tick to smooth rapid direction changes
    const blendedY = lerp(state.lastVy ?? 0, impulse.y, 0.12);
    impulse.y = clamp(blendedY, VERTICAL_MAX_DOWN, VERTICAL_MAX_UP);
    state.lastVy = impulse.y;

    // ========= APPLY IMPULSE =========
    const before = c.location;
    try {
      c.applyImpulse(impulse);
    } catch {}

    const after = c.location;
    const moved =
      Math.abs(after.x - before.x) +
      Math.abs(after.y - before.y) +
      Math.abs(after.z - before.z) >
      0.001;

    state.mustMove = !moved;
  }
}, 3);

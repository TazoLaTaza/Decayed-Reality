

import { system, world } from "@minecraft/server";
import { cache } from "./cache";
import { clusterHierarchy } from "./clusterData.js";

// ---------------- CONFIG ----------------
const CFG = {
  // tick rates
  CLUSTER_CACHE_EVERY: 8,
  VORTEX_EVERY: 3,

  // gating
  REQUIRE_SHEARED: true,
  STRICT_SHEARED_VALUE: true, 

  // pull tuning
  MAX_DIST: 140,
  PULL_BASE: 0.6,
  PULL_MAX: 0.8,
  BEAM_PULL: 0.09,

  FAR_R: 5,
  INNER_R: 2,
  COLLAPSE_R: 3,
  COLLAPSE_RANGE: 10,

  // vertical
  V_BASE: 0.05,
  V_UP: 0.05,
  V_DOWN: -0.22,

  // smoothing
  SMOOTH_Y: 0.12, // 0..1 (higher = less jitter but less responsive)
};

// ---------------- tiny math helpers ----------------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

function len3(x, y, z) { return Math.sqrt(x * x + y * y + z * z); }
function norm3(x, y, z) {
  const L = len3(x, y, z);
  if (!L) return { x: 0, y: 0, z: 0, L: 0 };
  return { x: x / L, y: y / L, z: z / L, L };
}

// Deterministic-ish angle per id (for stable orbit fallback)
function pseudoAngleFromId(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h >>> 0) / 0xffffffff) * Math.PI * 2;
}

// TRUE only if entity is actually in "sheared" state (not just shearable).
function isSheared(ent) {
  if (!ent) return false;
  try {
    const c = ent.getComponent("minecraft:is_sheared");
    if (!c) return false;

    // Some builds expose boolean state as `value`
    if (typeof c.value === "boolean") return c.value;

    // Some builds might expose `isSheared`
    if (typeof c.isSheared === "boolean") return c.isSheared;

    // If we cannot read a state boolean, STRICT mode treats it as NOT sheared.
    return CFG.STRICT_SHEARED_VALUE ? false : true;
  } catch {
    return false;
  }
}

// ---------------- state ----------------
const clusterState = new WeakMap(); // per-cluster motion memory

// cache clusters once in a while (avoid scanning every tick)
system.runInterval(() => {
  const dim = world.getDimension("overworld");
  try {
    cache.shakingClusters = dim.getEntities({ type: "decayed:cluster" });
  } catch {
    cache.shakingClusters = [];
  }
}, CFG.CLUSTER_CACHE_EVERY);

// ---------------- main vortex ----------------
system.runInterval(() => {
  const dim = world.getDimension("overworld");
  if (!dim) return;

  // "main storm": whatever entity holds the vortex center
  let storm;
  try {
    storm = dim.getEntities({ families: ["main_wither_storm"] })[0];
  } catch {
    storm = null;
  }
  if (!storm || !storm.isValid?.()) return;

  const sLoc = storm.location;
  const clusters = cache.shakingClusters;
  if (!clusters || !clusters.length) return;

  // storm multiplier (dragon forms stronger suction)
  let stormMult = 1;
  let vortexY = sLoc.y;

  try {
    if (storm.typeId === "minecraft:ender_dragon") {
      const skin = storm.getComponent("minecraft:skin_id")?.value ?? 0;
      if (skin === 1 || skin === 3) stormMult = 4.0;
      vortexY = sLoc.y + 1;
    } else if (storm.typeId === "decayed:commanded_wither") {
      vortexY = sLoc.y - 0.5;
    }
  } catch {}

  const collapseStart = CFG.FAR_R + CFG.COLLAPSE_RANGE;

  for (const c of clusters) {
    if (!c || !c.isValid?.()) continue;

    // ---- HARD GATE: must be sheared if required ----
    if (CFG.REQUIRE_SHEARED && !isSheared(c)) continue;

    // ---- Parent/child: children get positioned relative to leader ----
    if (c.hasTag?.("cluster_child")) {
      const rel = clusterHierarchy?.get?.(c.id);
      if (rel) {
        const leader = rel.leader;
        if (leader && leader.isValid?.()) {
          // Optional: also require leader is sheared (prevents "free ride" via leader motion)
          if (CFG.REQUIRE_SHEARED && !isSheared(leader)) continue;

          try {
            const l = leader.location, o = rel.offset;
            c.teleport({ x: l.x + o.x, y: l.y + o.y, z: l.z + o.z }, { keepVelocity: false });
            c.clearVelocity?.();
          } catch {}
          continue;
        }
        // leader missing -> detach
        try { clusterHierarchy.delete(c.id); } catch {}
        try { c.removeTag("cluster_child"); } catch {}
      }
      // If no rel exists, treat as normal cluster (falls through)
    }

    const p = c.location;

    // vector to vortex 3D center (raw)
    const rx = sLoc.x - p.x, ry = vortexY - p.y, rz = sLoc.z - p.z;
    const full = norm3(rx, ry, rz);
    const dist = full.L;
    if (!dist || dist > CFG.MAX_DIST) continue;

    // horizontal to center (for orbit mixing)
    let hx = rx, hz = rz;
    let hL = len3(hx, 0, hz);

    // per-cluster state
    let st = clusterState.get(c);
    if (!st) {
      st = { near: 0, must: false, vy: 0 };
      clusterState.set(c, st);
    }

    st.near = dist < 6 ? (st.near + 1) : 0;

    // radial (horizontal) + tangent
    let rdx, rdz;
    if (hL < 0.05) {
      // avoid pure-vertical lock: stable orbit direction
      const a = pseudoAngleFromId(c.id) + system.currentTick * 0.05;
      rdx = Math.cos(a); rdz = Math.sin(a);
      hL = 1;
    } else {
      rdx = hx / hL; rdz = hz / hL;
    }
    const tdx = -rdz, tdz = rdx; // tangent (already unit)

    // phase settings
    let orbitW, radialW, pullMag, vScale;
    if (dist > CFG.FAR_R) {
      orbitW = 1.0; radialW = 0.35; pullMag = CFG.PULL_BASE * 0.7 * stormMult; vScale = 0.2;
    } else if (dist > CFG.INNER_R) {
      orbitW = 0.7; radialW = 0.8;  pullMag = CFG.PULL_BASE * 1.0 * stormMult; vScale = 0.7;
    } else {
      orbitW = 0.1; radialW = 1.1;  pullMag = CFG.PULL_BASE * 1.3 * stormMult; vScale = 1.4;
    }

    // collapse curve toward core
    let collapse = 0;
    if (dist < collapseStart) {
      const t = clamp((collapseStart - dist) / (collapseStart - CFG.COLLAPSE_R), 0, 1);
      collapse = t * t * (3 - 2 * t); // smoothstep
    }
    const boost = 0.9 * collapse;
    radialW *= 1 + 1.8 * boost;
    orbitW *= 1 - 0.85 * boost;
    if (orbitW < 0) orbitW = 0;

    // unstuck boost
    if (st.near > 40) { radialW *= 1.3; orbitW *= 0.8; vScale *= 1.25; }
    if (st.near > 80) { radialW *= 1.7; orbitW *= 0.4; vScale *= 1.6; }

    if (pullMag > CFG.PULL_MAX) pullMag = CFG.PULL_MAX;

    // blended horizontal dir (normalize)
    const mix = norm3(rdx * radialW + tdx * orbitW, 0, rdz * radialW + tdz * orbitW);

    // vertical impulse toward vortexY, clamped + smoothed
    const dy = vortexY - p.y;
    let vy = clamp(dy * (CFG.V_BASE * 1.2) * vScale, CFG.V_DOWN, CFG.V_UP);

    // compose impulse
    let imp = { x: mix.x * pullMag, y: vy, z: mix.z * pullMag };

    // beam boost: nearly straight to center
    if (c.hasTag?.("beam")) {
      let b = CFG.BEAM_PULL * stormMult;
      if (dist < CFG.FAR_R) b *= 1.3;
      if (b > CFG.PULL_MAX * 1.6) b = CFG.PULL_MAX * 1.6;
      imp = { x: full.x * b, y: clamp(full.y * b, CFG.V_DOWN, CFG.V_UP), z: full.z * b };
    }

    // anti-stall (tiny sideways kick)
    if (Math.abs(imp.x) < 0.01 && Math.abs(imp.z) < 0.01) {
      const a = pseudoAngleFromId(c.id), n = 0.08;
      imp.x = Math.cos(a) * n;
      imp.z = Math.sin(a) * n;
      imp.y += 0.008 * Math.sign(dy || full.y || 1);
      st.must = true;
    }

    // retry boost if previous tick looked stuck
    if (st.must) {
      imp.x *= 1.15; imp.z *= 1.15;
      imp.y += 0.006 * Math.sign(dy || full.y || 1);
    }

    // hard snap very close
    if (dist < CFG.COLLAPSE_R * 0.8) {
      const minPull = Math.max(pullMag, 0.32 * stormMult);
      imp.x = full.x * minPull;
      imp.z = full.z * minPull;
      imp.y = clamp(dy * 0.18, CFG.V_DOWN, CFG.V_UP);
    }

    // smooth Y to kill jitter
    imp.y = clamp(lerp(st.vy ?? 0, imp.y, CFG.SMOOTH_Y), CFG.V_DOWN, CFG.V_UP);
    st.vy = imp.y;

    // apply impulse + detect movement
    const before = c.location;
    try { c.applyImpulse(imp); } catch {}

    const after = c.location;
    st.must = (Math.abs(after.x - before.x) + Math.abs(after.y - before.y) + Math.abs(after.z - before.z)) <= 0.001;
  }
}, CFG.VORTEX_EVERY);
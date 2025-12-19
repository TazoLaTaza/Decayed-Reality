// clusterPull — Decayed Reality (compact, commanded-first, strict gating)
// Leaders use applyImpulse; children stay glued to leader+offset.

import { system, world } from "@minecraft/server";
import { cache } from "./cache";
import { clusterHierarchy } from "./clusterData.js";

const CFG = {
  CLUSTER_CACHE_EVERY: 8,
  VORTEX_EVERY: 3,

  REQUIRE_SHEARED: true,
  // If true: must read boolean value. If false: component presence counts as "sheared".
  STRICT_SHEARED_VALUE: false,

  MAX_DIST: 140,
  PULL_BASE: 0.60,
  PULL_MAX: 0.70,
  BEAM_PULL: 0.09,

  FAR_R: 15,
  INNER_R: 4,
  COLLAPSE_R: 3,
  COLLAPSE_RANGE: 4,

  // child follow tuning
  CHILD_PULL: 0.6, // multiplier applied to distance -> impulse magnitude
  CHILD_MAX_IMPULSE: 0.7, // clamp per-axis impulse magnitude
  CHILD_TELEPORT_DIST: 100, // if child is farther than this from leader, teleport it

  V_BASE: 0.01,
  V_UP: 0.02,
  V_DOWN: -0.1,

  SMOOTH_Y: 0.03,
  // Leader tuning (horizontal boost for leaders so they move faster)
  LEADER_H_MULT: 1.2,
  LEADER_H_MAX: 1.6,
  LEADER_V_MULT: 1.0,
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const norm3 = (x, y, z) => {
  const L = len3(x, y, z);
  return L ? { x: x / L, y: y / L, z: z / L, L } : { x: 0, y: 0, z: 0, L: 0 };
};

function pseudoAngleFromId(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h >>> 0) / 0xffffffff) * Math.PI * 2;
}

function isSheared(ent) {
  if (!ent) return false;
  let c;
  try { c = ent.getComponent("minecraft:is_sheared"); } catch { c = null; }
  if (!c) return false;

  if (typeof c.value === "boolean") return c.value;
  if (typeof c.isSheared === "boolean") return c.isSheared;

  // For custom entities: if the component only exists AFTER shearing, presence == sheared.
  return CFG.STRICT_SHEARED_VALUE ? false : true;
}

function pickStorm(storms) {
  if (!storms?.length) return null;
  // Prefer commanded wither if present; otherwise any valid.
  for (const s of storms) if (s?.isValid?.() && s.typeId === "decayed:commanded_wither") return s;
  for (const s of storms) if (s?.isValid?.()) return s;
  return null;
}

const stMap = new WeakMap(); // per cluster state: { near, must, vy }

// Cache clusters
system.runInterval(() => {
  const dim = world.getDimension("overworld");
  try { cache.shakingClusters = dim.getEntities({ type: "decayed:cluster" }); }
  catch { cache.shakingClusters = []; }
}, CFG.CLUSTER_CACHE_EVERY);

// Vortex
system.runInterval(() => {
  const dim = world.getDimension("overworld");
  if (!dim) return;

  let storms = [];
  try { storms = dim.getEntities({ families: ["main_wither_storm"] }); } catch {}
  const storm = pickStorm(storms);
  if (!storm?.isValid?.()) return;

  const sLoc = storm.location;
  const clusters = cache.shakingClusters;
  if (!clusters?.length) return;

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
    if (!c?.isValid?.()) continue;

    if (CFG.REQUIRE_SHEARED && !isSheared(c)) continue;

    // CHILDREN: follow leader via impulses instead of teleporting.
    if (c.hasTag?.("cluster_child")) {
      const rel = clusterHierarchy?.get?.(c.id);
      if (rel) {
        const leader = rel.leader;
        if (leader?.isValid?.()) {
          // require leader sheared if configured
          if (CFG.REQUIRE_SHEARED && !isSheared(leader)) continue;

          try {
            const l = leader.location, o = rel.offset;
            const target = { x: l.x + o.x, y: l.y + o.y, z: l.z + o.z };
            const cur = c.location;
            const dx = target.x - cur.x, dy = target.y - cur.y, dz = target.z - cur.z;
            const dist = len3(dx, dy, dz);

            // If child is very far from leader, teleport as a safety fallback.
            if (dist > CFG.CHILD_TELEPORT_DIST) {
              try {
                c.teleport(target, { keepVelocity: false });
                c.clearVelocity?.();
              } catch {}
              continue;
            }

            // Direction + magnitude based on distance
            const n = norm3(dx, dy, dz);
            let mag = clamp(dist * CFG.CHILD_PULL, 0, CFG.CHILD_MAX_IMPULSE);

            // vertical component: follow with V_BASE scaling, clamped
            const vy = clamp(dy * (CFG.V_BASE * 1.2), CFG.V_DOWN, CFG.V_UP);

            const imp = { x: n.x * mag, y: vy, z: n.z * mag };

            // tiny sideways kick to avoid stall
            if (Math.abs(imp.x) < 0.01 && Math.abs(imp.z) < 0.01) {
              const a = pseudoAngleFromId(c.id);
              imp.x = Math.cos(a) * 0.04;
              imp.z = Math.sin(a) * 0.04;
              imp.y += 0.004 * Math.sign(dy || n.y || 1);
            }

            try { c.applyImpulse(imp); } catch {}
          } catch {}
          continue;
        }
        // Leader missing: detach
        try { clusterHierarchy.delete(c.id); } catch {}
        try { c.removeTag("cluster_child"); } catch {}
      }
    }

    const p = c.location;
    const rx = sLoc.x - p.x, ry = vortexY - p.y, rz = sLoc.z - p.z;
    const full = norm3(rx, ry, rz);
    const dist = full.L;
    if (!dist || dist > CFG.MAX_DIST) continue;

    let hx = rx, hz = rz;
    let hL = len3(hx, 0, hz);

    let st = stMap.get(c);
    if (!st) { st = { near: 0, must: false, vy: 0 }; stMap.set(c, st); }
    st.near = dist < 6 ? (st.near + 1) : 0;

    let rdx, rdz;
    if (hL < 0.05) {
      const a = pseudoAngleFromId(c.id) + system.currentTick * 0.05;
      rdx = Math.cos(a); rdz = Math.sin(a);
      hL = 1;
    } else { rdx = hx / hL; rdz = hz / hL; }
    const tdx = -rdz, tdz = rdx;

    let orbitW, radialW, pullMag, vScale;
    if (dist > CFG.FAR_R) { orbitW = 1.0; radialW = 0.35; pullMag = CFG.PULL_BASE * 0.70 * stormMult; vScale = 0.20; }
    else if (dist > CFG.INNER_R) { orbitW = 0.7; radialW = 0.80; pullMag = CFG.PULL_BASE * 1.00 * stormMult; vScale = 0.70; }
    else { orbitW = 0.1; radialW = 1.10; pullMag = CFG.PULL_BASE * 1.30 * stormMult; vScale = 1.40; }

    let collapse = 0;
    if (dist < collapseStart) {
      const t = clamp((collapseStart - dist) / (collapseStart - CFG.COLLAPSE_R), 0, 1);
      collapse = t * t * (3 - 2 * t);
    }

    const boost = 0.9 * collapse;
    radialW *= 1 + 1.8 * boost;
    orbitW *= 1 - 0.85 * boost;
    if (orbitW < 0) orbitW = 0;

    if (st.near > 40) { radialW *= 1.3; orbitW *= 0.8; vScale *= 1.25; }
    if (st.near > 80) { radialW *= 1.7; orbitW *= 0.4; vScale *= 1.6; }

    pullMag = Math.min(pullMag, CFG.PULL_MAX);

    const mix = norm3(rdx * radialW + tdx * orbitW, 0, rdz * radialW + tdz * orbitW);

    const dy = vortexY - p.y;
    let vy = clamp(dy * (CFG.V_BASE * 1.2) * vScale, CFG.V_DOWN, CFG.V_UP);

    let imp = { x: mix.x * pullMag, y: vy, z: mix.z * pullMag };

    if (c.hasTag?.("beam")) {
      let b = CFG.BEAM_PULL * stormMult;
      if (dist < CFG.FAR_R) b *= 1.3;
      b = Math.min(b, CFG.PULL_MAX * 1.6);
      imp = { x: full.x * b, y: clamp(full.y * b, CFG.V_DOWN, CFG.V_UP), z: full.z * b };
    }

    // Leaders should feel stronger pull than small children so they move faster.
    if (!c.hasTag?.("cluster_child")) {
      const hm = CFG.LEADER_H_MULT ?? 1.0;
      imp.x *= hm; imp.z *= hm;
      const hcap = CFG.LEADER_H_MAX ?? (CFG.PULL_MAX * 1.8);
      imp.x = clamp(imp.x, -hcap, hcap);
      imp.z = clamp(imp.z, -hcap, hcap);
      imp.y = clamp(imp.y * (CFG.LEADER_V_MULT ?? 1.0), CFG.V_DOWN, CFG.V_UP);
    }

    if (Math.abs(imp.x) < 0.01 && Math.abs(imp.z) < 0.01) {
      const a = pseudoAngleFromId(c.id);
      imp.x = Math.cos(a) * 0.08;
      imp.z = Math.sin(a) * 0.08;
      imp.y += 0.008 * Math.sign(dy || full.y || 1);
      st.must = true;
    }

    if (st.must) {
      imp.x *= 1.15; imp.z *= 1.15;
      imp.y += 0.006 * Math.sign(dy || full.y || 1);
    }

    if (dist < CFG.COLLAPSE_R * 0.8) {
      const minPull = Math.max(pullMag, 0.32 * stormMult);
      imp.x = full.x * minPull;
      imp.z = full.z * minPull;
      imp.y = clamp(dy * 0.18, CFG.V_DOWN, CFG.V_UP);
    }

    imp.y = clamp(lerp(st.vy ?? 0, imp.y, CFG.SMOOTH_Y), CFG.V_DOWN, CFG.V_UP);
    st.vy = imp.y;

    const before = c.location;
    try { c.applyImpulse(imp); } catch {}
    const after = c.location;
    st.must = (Math.abs(after.x - before.x) + Math.abs(after.y - before.y) + Math.abs(after.z - before.z)) < 0.001;
  }
}, CFG.VORTEX_EVERY);

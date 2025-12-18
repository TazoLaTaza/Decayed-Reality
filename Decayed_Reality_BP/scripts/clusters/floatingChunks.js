import { world, system } from "@minecraft/server";
import { createDisplayEntity } from "./displayEntity.js";
import { clusterHierarchy } from "../systems/clusterData.js";
import { cache } from "../systems/cache.js";

const O = world.getDimension("overworld"), TAU = Math.PI * 2;

// ---------- tiny math ----------
const L = (v) => Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z);
const S = (a,b) => ({ x:a.x-b.x, y:a.y-b.y, z:a.z-b.z });
const N = (v) => { const l=L(v); return l ? {x:v.x/l,y:v.y/l,z:v.z/l} : {x:0,y:0,z:0}; };
const R = (a,b) => a + Math.floor(Math.random()*(b-a+1));
const F = (a,b) => a + Math.random()*(b-a);
const clamp = (v,a,b) => (v<a?a:(v>b?b:v));
const lerp = (a,b,t) => a + (b-a)*t;

const IGN = new Set([
  "minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava",
  "minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"
]);

// ------------ config ------------
const CFG = {
  T: 2,           // loop tick
  EVERY: 90,      // spawn wave every 3s

  GROUPS_CMD: 2,  // clusters per wave per commanded wither
  GROUPS_DRAGON: 3, // clusters per wave per dragon storm

  SCAN_R: 26, SCAN_D: 140, TRIES: 520,

  ASM_H: 42, RISE_H: 10,
  RISE_S: 0.55, ASM_S: 0.45,

  // leader target distribution (NOT a perfect ring)
  LEADER_R_MIN: 4.0,
  LEADER_R_MAX: 9.0,

  // dense chunk packing
  NOISE: 0.14,         // per-block jitter
  SPACING_MIN: 0.62,   // smaller = tighter packing
  SPACING_MAX: 0.74,
  Y_SQUASH: 0.80,
};

// size tiers (total blocks/entities, leader included)
const SIZE = { RS: 4, S: 5, M: 8, B: 12, RB: 16 };

let tick = 0, force = false;

// ent -> { s:0 rising / 1 assembling, t:target, r:rise }
const anim = new Map();

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id === "decayed:force_chunks") { force = true; tick = CFG.EVERY; }
});

// ---------------- target selection (uses cache.js) ----------------
function safeArr(v) { return Array.isArray(v) ? v : []; }
function getMarkVariant(e) {
  try { return e.getComponent("minecraft:mark_variant")?.value ?? e.getComponent("minecraft:variant")?.value ?? 0; } catch { return 0; }
}
function getSkinId(e) {
  try { return e.getComponent("minecraft:skin_id")?.value ?? 0; } catch { return 0; }
}

function getTargets() {
  const out = [];
  const ds = safeArr(cache?.dragons);
  const cs = safeArr(cache?.commandedWithers);

  for (const d of ds) {
    if (!d?.isValid?.()) continue;
    const skin = getSkinId(d);
    if (skin !== 1 && skin !== 3) continue; // only storm dragons
    out.push({ e: d, kind: "dragon" });
  }
  for (const w of cs) {
    if (!w?.isValid?.()) continue;
    out.push({ e: w, kind: "cmd" });
  }

  // fallback if cache isn't populated for some reason
  if (!out.length) {
    try {
      const dragons = O.getEntities({ type: "ender_dragon" }) || [];
      for (const d of dragons) {
        const skin = getSkinId(d);
        if ((skin === 1 || skin === 3) && d?.isValid?.()) out.push({ e: d, kind: "dragon" });
      }
    } catch {}
    try {
      const ws = O.getEntities({ type: "decayed:commanded_wither" }) || [];
      for (const w of ws) if (w?.isValid?.()) out.push({ e: w, kind: "cmd" });
    } catch {}
  }

  return out;
}

// ---------------- block picking ----------------
function pickBlocksAround(loc, needed) {
  const out = [], y0 = Math.floor(loc.y);
  for (let k = 0; k < CFG.TRIES && out.length < needed; k++) {
    const ang = Math.random() * TAU, r = Math.random() * CFG.SCAN_R;
    const bx = Math.floor(loc.x + Math.cos(ang) * r), bz = Math.floor(loc.z + Math.sin(ang) * r);
    for (let dy = 0; dy < CFG.SCAN_D; dy++) {
      const y = y0 - dy; if (y < -64) break;
      try {
        const b = O.getBlock({ x: bx, y, z: bz });
        if (b && !IGN.has(b.typeId)) { out.push(b); break; }
      } catch {}
    }
  }
  return out;
}

function spawnFromBlock(block, typeId, target) {
  const o = block.location, rise = { x: o.x, y: o.y + CFG.RISE_H, z: o.z };
  try { block.setType("minecraft:air"); } catch {}
  try {
    const e = createDisplayEntity(O, o, typeId);
    if (!e) return null;
    anim.set(e, { s: 0, t: target, r: rise });
    return e;
  } catch { return null; }
}

// ---------------- size selection ----------------
function pickWeighted(pairs) {
  let sum = 0;
  for (const [, w] of pairs) sum += Math.max(0, w);
  if (sum <= 0) return pairs[0][0];
  let r = Math.random() * sum;
  for (const [val, w0] of pairs) {
    const w = Math.max(0, w0);
    r -= w;
    if (r <= 0) return val;
  }
  return pairs[pairs.length - 1][0];
}

// Commanded Wither: starts at mark>=6, ramps to Mid by 39, caps at Mid.
function pickSizeCommanded(mark) {
  if (mark < 6) return 0;
  if (mark >= 39) return SIZE.M;
  const t = clamp((mark - 6) / 33, 0, 1); // 6..39
  const wRS = (1 - t) * (1 - t);
  const wS  = 2 * (1 - t) * t;
  const wM  = t * t;
  return pickWeighted([[SIZE.RS, wRS], [SIZE.S, wS], [SIZE.M, wM]]);
}

// Dragon (skin 1 or 3 only): Small/Mid always, Big unlocks at 12, ReallyBig rare at high variants.
function pickSizeDragon(mark) {
  const t = clamp(mark / 40, 0, 1);
  let wS = lerp(0.68, 0.26, t);
  let wM = lerp(0.30, 0.46, t);
  let wB = 0;
  if (mark >= 12) {
    const tb = clamp((mark - 12) / 28, 0, 1);
    wB = lerp(0.06, 0.30, tb);
    wS *= lerp(1.0, 0.85, tb);
    wM *= lerp(1.0, 0.92, tb);
  }
  let wRB = 0;
  if (mark >= 28) {
    const tr = clamp((mark - 28) / 22, 0, 1);
    wRB = lerp(0.00, 0.08, tr);
  }
  const list = [[SIZE.S, wS], [SIZE.M, wM]];
  if (wB > 0) list.push([SIZE.B, wB]);
  if (wRB > 0) list.push([SIZE.RB, wRB]);
  return pickWeighted(list);
}

// ---------------- compact formation offsets ----------------
function compactOffsets(count, totalSize) {
  if (count <= 0) return [];
  const r = totalSize <= SIZE.M ? 1 : 2;
  const pts = [];
  for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
    if (!x && !y && !z) continue;
    const dy = y * 1.35; // squash vertical to look like a chunk
    const d = Math.sqrt(x*x + dy*dy + z*z);
    pts.push({ x, y, z, d, j: Math.random() });
  }
  pts.sort((a, b) => (a.d + a.j*0.35) - (b.d + b.j*0.35));

  const tt = clamp((totalSize - SIZE.RS) / (SIZE.RB - SIZE.RS), 0, 1);
  const spacing = lerp(CFG.SPACING_MIN, CFG.SPACING_MAX, tt);
  const yScale = spacing * CFG.Y_SQUASH;
  const nz = CFG.NOISE;

  const out = [];
  for (let i = 0; i < count; i++) {
    const p = pts[i % pts.length];
    out.push({
      x: p.x * spacing + F(-nz, nz),
      y: p.y * yScale + F(-nz*0.8, nz*0.8),
      z: p.z * spacing + F(-nz, nz)
    });
  }
  return out;
}

function leaderTarget(core, totalSize, gi) {
  // Slightly tighter radius for smaller clusters so they read as "chunks".
  const t = clamp((totalSize - SIZE.RS) / (SIZE.RB - SIZE.RS), 0, 1);
  const rMin = CFG.LEADER_R_MIN + lerp(-0.6, 0.8, t);
  const rMax = CFG.LEADER_R_MAX + lerp(-1.0, 0.6, t);

  const ang = (gi * 0.61803398875) * TAU + F(-0.35, 0.35); // golden-angle-ish, not a ring
  const rr = F(rMin, rMax);
  return { x: core.x + Math.cos(ang) * rr, y: core.y + F(-0.8, 0.8), z: core.z + Math.sin(ang) * rr };
}

function spawnCluster(potential, core, gi, src) {
  if (!potential.length) return;

  const mark = getMarkVariant(src.e);
  const total = (src.kind === "cmd") ? pickSizeCommanded(mark) : pickSizeDragon(mark);
  if (!total) return; // commanded wither before mark>=6
  if (potential.length < total) return;

  const lt = leaderTarget(core, total, gi);
  const b = potential.pop(); if (!b) return;
  const leader = spawnFromBlock(b, b.typeId, lt);
  if (!leader) return;

  const kids = total - 1;
  const offs = compactOffsets(kids, total);

  for (let k = 0; k < kids; k++) {
    const b2 = potential.pop(); if (!b2) break;
    const off = offs[k] ?? { x: 0, y: 0, z: 0 };
    const ct = { x: lt.x + off.x, y: lt.y + off.y, z: lt.z + off.z };

    const child = spawnFromBlock(b2, b2.typeId, ct);
    if (!child) continue;
    try { child.addTag("cluster_child"); } catch {}
    try { clusterHierarchy.set(child.id, { leader, leaderId: leader.id, offset: off }); } catch {}
  }
}

// ---------------- main loop ----------------
system.runInterval(() => {
  tick++;

  const targets = getTargets();
  if (!targets.length && !force) return;

  // spawn wave
  if (tick >= CFG.EVERY) {
    tick = 0; force = false;

    for (const src of targets.length ? targets : [{ e: { location: { x: 0, y: 80, z: 0 } }, kind: "dragon" }]) {
      const sLoc = src.e.location;

      // core slightly above the storm so the "chunk" forms in the air before pull takes over
      const core = { x: sLoc.x, y: sLoc.y + CFG.ASM_H, z: sLoc.z };

      const groups = (src.kind === "cmd") ? CFG.GROUPS_CMD : CFG.GROUPS_DRAGON;
      const maxSize = (src.kind === "cmd") ? SIZE.M : SIZE.RB;
      const need = groups * maxSize;

      const potential = pickBlocksAround(sLoc, need * 3);

      // shuffle
      for (let i = potential.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = potential[i]; potential[i] = potential[j]; potential[j] = tmp;
      }

      for (let g = 0; g < groups; g++) {
        if (potential.length < SIZE.RS) break;
        spawnCluster(potential, core, g, src);
      }
    }
  }

  // animate rise -> assemble
  if (!anim.size) return;
  for (const [e, d] of anim) {
    try {
      if (!e?.isValid?.()) { anim.delete(e); continue; }
      const p = e.location;
      let tgt = null, sp = 0;

      if (d.s === 0) {
        tgt = d.r; sp = CFG.RISE_S;
        if (L(S(p, tgt)) < sp) d.s = 1;
      } else {
        tgt = d.t; sp = CFG.ASM_S;
        if (L(S(p, tgt)) < sp) { anim.delete(e); continue; }
      }

      const dir = N(S(tgt, p));
      e.teleport({ x: p.x + dir.x * sp, y: p.y + dir.y * sp, z: p.z + dir.z * sp });
    } catch { anim.delete(e); }
  }
}, CFG.T);
import { world, system } from "@minecraft/server";
import { cache } from "../systems/cache.js";
import { clusterHierarchy } from "../systems/clusterData.js";
import { createDisplayEntity } from "./displayEntity.js";

const O = world.getDimension("overworld"), TAU = Math.PI * 2;
const L = v => Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z);
const S = (a,b) => ({ x:a.x-b.x, y:a.y-b.y, z:a.z-b.z });
const N = v => { const l = L(v); return l ? { x:v.x/l, y:v.y/l, z:v.z/l } : { x:0, y:0, z:0 }; };
const R = (a,b) => a + Math.floor(Math.random() * (b - a + 1));
const F = (a,b) => a + Math.random() * (b - a);
const clamp = (v,a,b) => (v < a ? a : (v > b ? b : v));
const lerp = (a,b,t) => a + (b - a) * t;

const CFG = {
  T: 2,
  EVERY_CMD: 120,
  EVERY_DRAGON: 180,

  GROUPS_CMD_MIN: 1,
  GROUPS_CMD_MAX: 2,
  GROUPS_DRAGON_MIN: 1,
  GROUPS_DRAGON_MAX: 3,

  MAX_ACTIVE: 80,
  MAX_SPAWNS_PER_TICK: 40,

  SOURCE_R: 26,
  TRIES: 520,

  // Prevent "sky storms" from failing to find ground blocks, without scanning hundreds of blocks every try.
  Y0_CLAMP: 180,
  MIN_Y: -64,
  MAX_SCAN: 320,

  ASM_H: 0,
  RISE_H: 0,
  RISE_S: 0,
  ASM_S: 2,

  LEADER_R_MIN: 4.0,
  LEADER_R_MAX: 9.0,

  // Dense chunk packing
  NOISE: 0.14,
  SPACING_MIN: 1,
  SPACING_MAX: 1,
  Y_SQUASH: 1,

  PLAYER_NEAR_CMD: 100,
  PLAYER_NEAR_DRAGON: 100,

  LEADER_RETRIES: 16,
  CHILD_RETRIES: 8
};

// Size tiers (leader included)
const SIZE = { RS: 4, S: 5, M: 8, B: 12, RB: 16 };

const IGN = new Set([
  "minecraft:air","minecraft:cave_air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava",
  "minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:structure_block","minecraft:command_block","minecraft:chain_command_block",
  "minecraft:repeating_command_block","minecraft:allow","minecraft:deny","minecraft:light_block","minecraft:end_portal","minecraft:end_portal_frame"
]);

// --- cache-friendly helpers ---
const safeArr = v => Array.isArray(v) ? v : [];
const players = () => cache?.players ?? world.getAllPlayers?.() ?? world.getPlayers?.() ?? [];
const nearXZ = (loc, r) => {
  const r2 = r * r;
  for (const p of players()) {
    if (!p?.isValid?.()) continue;
    if (p.dimension?.id !== "minecraft:overworld") continue;
    const dx = p.location.x - loc.x, dz = p.location.z - loc.z;
    if (dx * dx + dz * dz <= r2) return true;
  }
  return false;
};

const getMark = e => { try { return e?.getComponent?.("minecraft:mark_variant")?.value ?? e?.getComponent?.("minecraft:variant")?.value ?? 0; } catch { return 0; } };
const getSkin = e => { try { return e?.getComponent?.("minecraft:skin_id")?.value ?? 0; } catch { return 0; } };
const isCmd = e => !!e && e.isValid?.() && e.typeId === "decayed:commanded_wither";
const isStormDragon = e => !!e && e.isValid?.() && e.typeId === "minecraft:ender_dragon" && (getSkin(e) === 1 || getSkin(e) === 3);

function activeClusters() {
  const c = cache?.shakingClusters;
  if (Array.isArray(c)) return c.length;
  try { return O.getEntities({ type: "decayed:cluster" }).length; } catch { return 0; }
}

// --- size selection ---
const pickWeighted = pairs => {
  let sum = 0;
  for (const [, w] of pairs) sum += Math.max(0, w);
  if (sum <= 0) return pairs[0][0];
  let r = Math.random() * sum;
  for (const [val, w0] of pairs) { r -= Math.max(0, w0); if (r <= 0) return val; }
  return pairs[pairs.length - 1][0];
};

// Commanded Wither: starts at mark>=6, ramps to Mid by 39, caps at Mid.
function pickSizeCommanded(mark) {
  if (mark < 6) return 0;
  if (mark >= 39) return SIZE.M;
  const t = clamp((mark - 6) / 33, 0, 1);
  const wRS = (1 - t) * (1 - t);
  const wS = 2 * (1 - t) * t;
  const wM = t * t;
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

// --- dense offsets (precomputed lattice, nearest-first) ---
const PTS = (() => {
  const a = [];
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
    if (!x && !y && !z) continue;
    a.push({ x, y, z, d2: x*x + y*y + z*z });
  }
  a.sort((p, q) => p.d2 - q.d2);
  return a;
})();

function compactOffsets(kids, total) {
  const t = clamp((total - SIZE.RS) / (SIZE.RB - SIZE.RS), 0, 1);
  const spacing = lerp(CFG.SPACING_MIN, CFG.SPACING_MAX, t);
  const yScale = CFG.Y_SQUASH;
  const nz = CFG.NOISE * lerp(0.75, 1.05, t);
  const out = [];
  for (let i = 0; i < kids; i++) {
    const p = PTS[i] ?? PTS[PTS.length - 1];
    out.push({
      x: p.x * spacing + F(-nz, nz),
      y: p.y * yScale + F(-nz * 0.8, nz * 0.8),
      z: p.z * spacing + F(-nz, nz)
    });
  }
  return out;
}

function leaderTarget(core, total, gi) {
  const t = clamp((total - SIZE.RS) / (SIZE.RB - SIZE.RS), 0, 1);
  const rMin = CFG.LEADER_R_MIN + lerp(-0.6, 0.8, t);
  const rMax = CFG.LEADER_R_MAX + lerp(-1.0, 0.6, t);
  const ang = (gi * 0.61803398875) * TAU + F(-0.35, 0.35);
  const rr = F(rMin, rMax);
  return { x: core.x + Math.cos(ang) * rr, y: core.y + F(-0.8, 0.8), z: core.z + Math.sin(ang) * rr };
}

// --- block sampling + safe spawn ---
function pickBlocksAround(loc, needed) {
  const out = [];
  const y0 = Math.min(Math.floor(loc.y), CFG.Y0_CLAMP);
  for (let k = 0; k < CFG.TRIES && out.length < needed; k++) {
    const ang = Math.random() * TAU, r = Math.random() * CFG.SOURCE_R;
    const x = Math.floor(loc.x + Math.cos(ang) * r), z = Math.floor(loc.z + Math.sin(ang) * r);
    for (let dy = 0; dy < CFG.MAX_SCAN; dy++) {
      const y = y0 - dy; if (y < CFG.MIN_Y) break;
      try {
        const b = O.getBlock({ x, y, z });
        const t = b?.typeId;
        if (t && !IGN.has(t)) { out.push({ p: { x, y, z }, t }); break; }
      } catch {}
    }
  }
  return out;
}

const anim = new Map(); // entity -> { s:0 rising / 1 assembling, t:target, r:rise }
function spawnFrom(b, target, state) {
  if (state.budget <= 0 || state.active >= CFG.MAX_ACTIVE) return null;
  state.budget--;

  let blk;
  try { blk = O.getBlock(b.p); } catch { return null; }
  if (!blk) return null;

  const nowType = blk.typeId;
  if (!nowType || nowType !== b.t || IGN.has(nowType)) return null;

  let e = null;
  try { e = createDisplayEntity(O, blk.location, nowType); } catch { e = null; }
  if (!e) return null;

  try { blk.setType("minecraft:air"); }
  catch { try { e.remove(); } catch {} return null; }

    state.active++;
    // Wait for the entity to become "sheared" before starting the rise/assemble
    // animation. Use s = -1 as "waiting for sheared" state. v/vr set when
    // phases actually start.
    anim.set(e, { s: -1, t: target, r: { x: b.p.x, y: b.p.y + CFG.RISE_H, z: b.p.z }, v: null, vr: null });
  return e;
}

const shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const t = arr[i]; arr[i] = arr[j]; arr[j] = t; } };

// --- wave scheduling ---
let forceWave = false;
const nextWave = new Map(); // id -> tick

system.afterEvents.scriptEventReceive.subscribe(ev => {
  if (ev.id === "decayed:force_chunks") forceWave = true;
});

function getTargets() {
  const out = [];
  for (const w of safeArr(cache?.commandedWithers)) if (isCmd(w) && nearXZ(w.location, CFG.PLAYER_NEAR_CMD)) out.push({ e: w, kind: "cmd" });
  for (const d of safeArr(cache?.dragons)) if (isStormDragon(d) && nearXZ(d.location, CFG.PLAYER_NEAR_DRAGON)) out.push({ e: d, kind: "dragon" });

  // Fallback if cache isn't ready.
  if (!out.length) {
    try { for (const w of (O.getEntities({ type: "decayed:commanded_wither" }) || [])) if (isCmd(w) && nearXZ(w.location, CFG.PLAYER_NEAR_CMD)) out.push({ e: w, kind: "cmd" }); } catch {}
    try { for (const d of (O.getEntities({ type: "minecraft:ender_dragon" }) || [])) if (isStormDragon(d) && nearXZ(d.location, CFG.PLAYER_NEAR_DRAGON)) out.push({ e: d, kind: "dragon" }); } catch {}
  }
  return out;
}

function spawnCluster(potential, core, gi, src, state) {
  const mark = getMark(src.e);
  const total = src.kind === "cmd" ? pickSizeCommanded(mark) : pickSizeDragon(mark);
  if (!total || potential.length < total) return;

  const lt = leaderTarget(core, total, gi);
  let leader = null;

  for (let i = 0; i < CFG.LEADER_RETRIES && potential.length && !leader; i++) {
    const b = potential.pop();
    if (!b) break;
    leader = spawnFrom(b, lt, state);
  }
  if (!leader) return;

  const kids = total - 1;
  const offs = compactOffsets(kids, total);

  for (let k = 0; k < kids && potential.length; k++) {
    let child = null;
    const off = offs[k] ?? { x: 0, y: 0, z: 0 };
    const ct = { x: lt.x + off.x, y: lt.y + off.y, z: lt.z + off.z };

    for (let i = 0; i < CFG.CHILD_RETRIES && potential.length && !child; i++) {
      const b2 = potential.pop();
      if (!b2) break;
      child = spawnFrom(b2, ct, state);
    }
    if (!child) continue;

    try { child.addTag("cluster_child"); } catch {}
    try { clusterHierarchy.set(child.id, { leader, leaderId: leader.id, offset: off }); } catch {}
  }
}

// --- main tick ---
system.runInterval(() => {
  const targets = getTargets();
  if (!targets.length && !anim.size) { forceWave = false; return; }

  const now = system.currentTick;
  const state = { budget: CFG.MAX_SPAWNS_PER_TICK, active: activeClusters() };

  if (targets.length && state.active < CFG.MAX_ACTIVE) {
    for (const src of targets) {
      if (state.budget <= 0 || state.active >= CFG.MAX_ACTIVE) break;

      const id = src.e.id ?? `${src.kind}:${src.e.typeId}`;
      const every = src.kind === "cmd" ? CFG.EVERY_CMD : CFG.EVERY_DRAGON;
      const nxt = nextWave.get(id) ?? 0;
      if (!forceWave && now < nxt) continue;

      nextWave.set(id, now + every);

      const sLoc = src.e.location;
      const core = { x: sLoc.x, y: sLoc.y + CFG.ASM_H, z: sLoc.z };
      const groups = src.kind === "cmd" ? R(CFG.GROUPS_CMD_MIN, CFG.GROUPS_CMD_MAX) : R(CFG.GROUPS_DRAGON_MIN, CFG.GROUPS_DRAGON_MAX);

      const maxSize = src.kind === "cmd" ? SIZE.M : SIZE.RB;
      const need = groups * maxSize;
      const potential = pickBlocksAround(sLoc, need * 3);
      if (!potential.length) continue;
      // For coordinated waves: bias each group's block picks toward a planned
      // leader location so groups spawn close to each other instead of totally random.
      for (let g = 0; g < groups && state.budget > 0 && state.active < CFG.MAX_ACTIVE; g++) {
        if (potential.length < SIZE.RS) break;

        // Plan a leader position for this group and sort candidates so the
        // nearest blocks are consumed first. We sort descending so that
        // spawnCluster's `pop()` will take the closest candidate.
        const plannedCenter = leaderTarget(core, src.kind === "cmd" ? SIZE.M : SIZE.RB, g);
        potential.sort((a, b) => {
          const da = (a.p.x - plannedCenter.x) ** 2 + (a.p.y - plannedCenter.y) ** 2 + (a.p.z - plannedCenter.z) ** 2;
          const db = (b.p.x - plannedCenter.x) ** 2 + (b.p.y - plannedCenter.y) ** 2 + (b.p.z - plannedCenter.z) ** 2;
          return db - da;
        });

        spawnCluster(potential, core, g, src, state);
      }
    }
  }
  forceWave = false;

  if (!anim.size) return;
  for (const [e, d] of anim) {
    try {
      if (!e?.isValid?.()) { anim.delete(e); continue; }
      const p = e.location;
      // If we're waiting for the cluster to become "sheared", check the
      // component and only proceed to rise/assembly once it's present.
      if (d.s === -1) {
        try {
          const comp = e.getComponent?.("minecraft:is_sheared");
          if (!comp) continue; // still waiting
          // Component present -> start rise phase
          d.s = 0;
          d.v = null;
          d.vr = null;
        } catch {
          continue;
        }
      }
      let tgt = null, sp = 0;
      if (d.s === 0) {
        // Rise phase: use a persistent rise velocity so speed doesn't decay
        tgt = d.r;
        const toT = S(tgt, p);
        const dist = L(toT);
        if (dist <= 0) {
          d.s = 1;
          d.v = null; // will initialize assembly velocity below
        } else {
          if (!d.vr) {
            const nd = N(toT);
            d.vr = { x: nd.x * CFG.RISE_S, y: nd.y * CFG.RISE_S, z: nd.z * CFG.RISE_S };
          }
          const stepLen = Math.sqrt(d.vr.x * d.vr.x + d.vr.y * d.vr.y + d.vr.z * d.vr.z) || 0;
          if (dist <= stepLen) {
            // finish rise and switch to assembly
            d.s = 1;
            d.v = null; // will be set by assembly branch
          } else {
            try { e.teleport({ x: p.x + d.vr.x, y: p.y + d.vr.y, z: p.z + d.vr.z }); } catch {}
            continue;
          }
        }
      }

      // Assembly phase: use persistent assembly velocity `d.v`
      tgt = d.t;
      if (!d.v) {
        const toA = S(tgt, p);
        const nd = N(toA);
        d.v = { x: nd.x * CFG.ASM_S, y: nd.y * CFG.ASM_S, z: nd.z * CFG.ASM_S };
      }
      const rem = L(S(tgt, p));
      const vlen = Math.sqrt(d.v.x * d.v.x + d.v.y * d.v.y + d.v.z * d.v.z) || 0;
      if (rem <= vlen) {
        try { e.teleport(tgt); } catch {}
        anim.delete(e);
        continue;
      } else {
        try { e.teleport({ x: p.x + d.v.x, y: p.y + d.v.y, z: p.z + d.v.z }); } catch {}
        continue;
      }
    } catch { anim.delete(e); }
  }
}, CFG.T);
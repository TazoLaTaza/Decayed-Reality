
import { world, system } from "@minecraft/server";
import { createDisplayEntity } from "./displayEntity.js";
import { clusterHierarchy } from "../systems/clusterData.js";

const O = world.getDimension("overworld");

// ---------- tiny math helpers ----------
const len = v => Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z);
const sub = (a,b) => ({ x:a.x-b.x, y:a.y-b.y, z:a.z-b.z });
const norm = v => { const L=len(v); return L?{x:v.x/L,y:v.y/L,z:v.z/L}:{x:0,y:0,z:0}; };
const rint = (a,b) => a + Math.floor(Math.random() * (b - a + 1));
const clamp = (v,a,b) => v<a?a:(v>b?b:v);

// ---------- CONFIG ----------
const CFG = {
  TICK: 20,                 // runInterval ticks (20 = 1s)
  EV_MIN: 10, EV_MAX: 18,   // event interval in loop-steps (so 10–18s with TICK=20)
  SCAN_R: 24,
  ASM_H: 40,
  RISE_H: 10,
  RISE_S: 0.5,
  ASM_S: 0.4,
  SCAN_D: 128,
  MIN_PER: 2,
  MAX_PER: 6,

  // --- Multi-Cluster rules ---
  MULTI: {
    BASE_CHANCE: 0.20,
    MAX_CHANCE: 0.95,

    // Commanded: +0.5% per mark_variant
    CMD_ADD_PER_MARK: 0.005,

    // Storm: +4% per variant
    STORM_ADD_PER_VAR: 0.04,

    // Default group radius (storm stays fixed)
    DEFAULT_RADIUS: 2.0,

    // Commanded radius: starts at 30% of default (-70%), then +0.5% of default per mark (clamped to default)
    CMD_RADIUS_BASE: 0.30,
    CMD_RADIUS_ADD_PER_MARK: 0.005,
    MIN_RADIUS: 0.45,

    // Children count (clamped by event max)
    CHILD_MIN: 2,
    CHILD_MAX: 5,
    Y_JITTER: 0.25
  }
};

const IGNORED = new Set([
  "minecraft:air","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava",
  "minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:end_portal_frame"
]);

// ---------- STATE ----------
let timer = 0;
let interval = rint(CFG.EV_MIN, CFG.EV_MAX);
let assembling = false;
let center = null;
const anim = new Map(); // ent -> { state, targetPos, risePos }
let force = false;

// Debug: force the next cycle to trigger generation
system.afterEvents.scriptEventReceive.subscribe(ev => {
  if (ev.id === "decayed:force_chunks") { force = true; timer = interval; assembling = false; }
});

// ---------- storm selection ----------
function getVariant(ent) {
  try {
    return ent?.getComponent("minecraft:mark_variant")?.value ??
           ent?.getComponent("minecraft:variant")?.value ??
           0;
  } catch { return 0; }
}

function getStormInfo() {
  let mains = [];
  try { mains = O.getEntities({ families: ["main_wither_storm"] }) ?? []; } catch { mains = []; }

  for (const m of mains) {
    if (!m || !m.isValid?.()) continue;

    // Real storm body (ender dragon, etc.)
    if (m.typeId !== "decayed:commanded_wither") return { entity: m, mode: "storm" };

    // Commanded wither: only active after marks
    try {
      const mark = getVariant(m);
      if (mark >= 8) return { entity: m, mode: "commanded_v6" };
    } catch {}
  }
  return null;
}

// ---------- multi-cluster math ----------
function multiChance(storm, mode) {
  const v = getVariant(storm);
  const add = mode === "commanded_v6" ? CFG.MULTI.CMD_ADD_PER_MARK * v : CFG.MULTI.STORM_ADD_PER_VAR * v;
  return clamp(CFG.MULTI.BASE_CHANCE + add, 0, CFG.MULTI.MAX_CHANCE);
}

function multiRadius(storm, mode) {
  if (mode !== "commanded_v6") return CFG.MULTI.DEFAULT_RADIUS;

  const v = getVariant(storm);
  const factor = clamp(CFG.MULTI.CMD_RADIUS_BASE + CFG.MULTI.CMD_RADIUS_ADD_PER_MARK * v, 0.05, 1.0);
  return clamp(CFG.MULTI.DEFAULT_RADIUS * factor, CFG.MULTI.MIN_RADIUS, CFG.MULTI.DEFAULT_RADIUS);
}

// ---------- spawn helpers ----------
function spawnFromBlock(block, typeId, targetPos) {
  const original = block.location;
  const risePos = { x: original.x, y: original.y + CFG.RISE_H, z: original.z };
  try { block.setType("minecraft:air"); } catch {}
  try {
    const ent = createDisplayEntity(O, original, typeId);
    if (!ent) return null;
    anim.set(ent, { state: "rising", targetPos, risePos });
    return ent;
  } catch { return null; }
}

// ======================================================
// MAIN LOOP
// ======================================================
system.runInterval(() => {
  timer++;

  const info = getStormInfo();
  let storm = info?.entity ?? null;
  const mode = info?.mode ?? null;

  if (!storm && !force) {
    if (!anim.size) { assembling = false; center = null; }
    return;
  }

  // fallback "storm" if forced
  if (!storm && force) storm = { location: { x: 0, y: 80, z: 0 }, dimension: O };

  const sLoc = storm.location;

  // ====================================================
  // 1) GENERATE NEW CHUNKS
  // ====================================================
  if (!assembling && timer >= interval) {
    force = false;
    timer = 0;
    interval = rint(CFG.EV_MIN, CFG.EV_MAX);
    assembling = true;

    center = { x: sLoc.x, y: sLoc.y + CFG.ASM_H, z: sLoc.z };

    const ringCount = rint(1, 3);
    const groundYStart = Math.floor(sLoc.y);

    // scan for candidate blocks
    const potential = [];
    for (let k = 0; k < 200; k++) {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * CFG.SCAN_R;

      const bx = Math.floor(sLoc.x + Math.cos(ang) * r);
      const bz = Math.floor(sLoc.z + Math.sin(ang) * r);

      for (let dy = 0; dy < CFG.SCAN_D; dy++) {
        const y = groundYStart - dy;
        if (y < -64) break;

        try {
          const b = O.getBlock({ x: bx, y, z: bz });
          if (b && !IGNORED.has(b.typeId)) { potential.push(b); break; }
        } catch {}
      }
    }

    if (!potential.length) assembling = false;
    else {
      // How many blocks this event can consume
      let maxThisEvent;
      if (mode === "commanded_v6") {
        // FIX: allow >2 so multi-groups can exist, but keep it smaller than storm
        maxThisEvent = rint(CFG.MIN_PER, Math.min(CFG.MAX_PER, 4));
      } else {
        maxThisEvent = rint(CFG.MIN_PER, CFG.MAX_PER);
      }

      let placed = 0;
      let groupSpawned = false;
      const groupChance = multiChance(storm, mode);
      const groupR = multiRadius(storm, mode);

      for (let ring = 1; ring <= ringCount && placed < maxThisEvent; ring++) {
        const onRing = 8 * ring;

        for (let i = 0; i < onRing && placed < maxThisEvent; i++) {
          if (!potential.length) break;

          const idx = Math.floor(Math.random() * potential.length);
          const block = potential.splice(idx, 1)[0];
          const typeId = block.typeId;

          const ang = (i / onRing) * Math.PI * 2;
          const leaderTarget = {
            x: center.x + Math.cos(ang) * ring,
            y: center.y + (ring - 1) * 0.7,
            z: center.z + Math.sin(ang) * ring
          };

          const leader = spawnFromBlock(block, typeId, leaderTarget);
          if (!leader) continue;
          placed++;

          // Multi-cluster group (only one group per event)
          if (!groupSpawned && Math.random() < groupChance && potential.length && placed < maxThisEvent) {
            groupSpawned = true;

            let childCount = rint(CFG.MULTI.CHILD_MIN, CFG.MULTI.CHILD_MAX);
            childCount = Math.min(childCount, potential.length, maxThisEvent - placed);

            for (let c = 0; c < childCount; c++) {
              const j = Math.floor(Math.random() * potential.length);
              const b2 = potential.splice(j, 1)[0];
              const t2 = b2.typeId;

              const a = (c / Math.max(1, childCount)) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
              const rr = (0.35 + Math.random() * 0.65) * groupR;
              const off = {
                x: Math.cos(a) * rr,
                y: (Math.random() * 2 - 1) * CFG.MULTI.Y_JITTER,
                z: Math.sin(a) * rr
              };

              const childTarget = { x: leaderTarget.x + off.x, y: leaderTarget.y + off.y, z: leaderTarget.z + off.z };
              const child = spawnFromBlock(b2, t2, childTarget);
              if (!child) continue;

              try { child.addTag("cluster_child"); } catch {}
              // clusterPull.js expects rel.leader (Entity) + rel.offset
              try { clusterHierarchy.set(child.id, { leader, offset: off }); } catch {}

              placed++;
              if (placed >= maxThisEvent) break;
            }
          }
        }
      }
    }
  }

  // ====================================================
  // 2) ANIMATE (rise -> assemble -> freeze)
  // ====================================================
  if (!anim.size) {
    if (assembling) { assembling = false; center = null; }
    return;
  }

  for (const [ent, data] of anim.entries()) {
    try {
      if (!ent.isValid?.()) { anim.delete(ent); continue; }

      const pos = ent.location;
      let target = null, speed = 0;

      if (data.state === "rising") {
        target = data.risePos; speed = CFG.RISE_S;
        if (len(sub(pos, target)) < speed) data.state = "assembling";
      } else if (data.state === "assembling") {
        target = data.targetPos; speed = CFG.ASM_S;
        if (len(sub(pos, target)) < speed) data.state = "assembled";
      } else { // assembled
        anim.delete(ent);
        continue;
      }

      if (target) {
        const d = norm(sub(target, pos));
        ent.teleport({ x: pos.x + d.x * speed, y: pos.y + d.y * speed, z: pos.z + d.z * speed });
      }
    } catch { anim.delete(ent); }
  }
}, CFG.TICK);

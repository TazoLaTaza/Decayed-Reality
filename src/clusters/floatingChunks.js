import { system } from "@minecraft/server";
import { cache } from "../systems/cache.js";
import { createDisplayEntity } from "./displayEntity.js";
import { clusterHierarchy } from "../systems/clusterData.js";


// ---- Tuning (kept small to avoid lag spikes) ----
const SPAWN_RADIUS = 60;
const MAX_PRECOMP_RADIUS = 8;
const OPS_PER_TICK = 28;
const MAX_BLOCKS_PER_GROUP = 9999;
const PICK_TRIES = 30;
const VERTICAL_SCAN = 24;

// Default (Ender Dragon) — keep as-is
const DRAGON = { every: 300, groups: 3, clusterRadius: 5, maxEntities: 25 }; // 5s

// Commanded Wither — smaller + faster
const CMD = { every: 140, groups: 2, clusterRadius: 2, maxEntities: 10 }; // 2s

const IGNORED = new Set([
  "minecraft:air", "minecraft:water", "minecraft:flowing_water",
  "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire",
  "minecraft:bedrock", "minecraft:barrier", "minecraft:end_portal_frame",
]);

const GROUP_ITEM_RADIUS = 5;
const SINGLE_ITEM_RADIUS = 2;

function clearItemsForCluster(dim, center, clusterCount) {
  const radius = clusterCount > 1 ? GROUP_ITEM_RADIUS : SINGLE_ITEM_RADIUS;
  let items;
  try { items = dim.getEntities({ type: "minecraft:item", location: center, maxDistance: radius }); } catch { return; }
  for (const item of items) {
    try { if (item?.isValid) item.remove(); } catch {}
  }
}

// ---- Precomputed sphere offsets (center-out) ----
const SPHERE_OFFSETS = [];
for (let x = -MAX_PRECOMP_RADIUS; x <= MAX_PRECOMP_RADIUS; x++)
for (let y = -MAX_PRECOMP_RADIUS; y <= MAX_PRECOMP_RADIUS; y++)
for (let z = -MAX_PRECOMP_RADIUS; z <= MAX_PRECOMP_RADIUS; z++) {
  const d2 = x * x + y * y + z * z;
  if (d2 <= MAX_PRECOMP_RADIUS * MAX_PRECOMP_RADIUS) SPHERE_OFFSETS.push({ x, y, z, d2 });
}
SPHERE_OFFSETS.sort((a, b) => a.d2 - b.d2);

const clamp = (n, a, b) => (n < a ? a : n > b ? b : n);
const rand = (a, b) => a + Math.random() * (b - a);
const isUnloaded = (e) => ("" + e).toLowerCase().includes("chunk") && ("" + e).toLowerCase().includes("loaded");

function diskOffset(r) {
  const a = Math.random() * Math.PI * 2;
  const d = Math.sqrt(Math.random()) * r;
  return { x: Math.cos(a) * d, z: Math.sin(a) * d };
}

function getSkinId(e) {
  try { return e?.getComponent?.("minecraft:skin_id")?.value ?? 0; } catch { return 0; }
}

function getVariant(e) {
  try { return e?.getComponent?.("minecraft:variant")?.value ?? 0; } catch { return 0; }
}

function getMarkVariant(e) {
  // Commanded Wither uses mark_variant for stage/growth.
  // Dragons sometimes use variant, but some systems use mark_variant too.
  try {
    const mv = e?.getComponent?.("minecraft:mark_variant")?.value;
    if (mv !== undefined) return mv;
  } catch {}
  return getVariant(e);
}

function hasFamily(e, family) {
  try {
    const fam = e?.getComponent?.("minecraft:type_family");
    return !!fam?.hasTypeFamily?.(family);
  } catch {
    return false;
  }
}

function isAlive(e) {
  if (!e || !e.isValid) return false;
  try {
    const hp = e.getComponent?.("minecraft:health");
    if (hp && hp.currentValue <= 0) return false;
  } catch {}
  return true;
}

// We treat these as "not a spawning source":
// - 13: playdead/death state
// - 14/15: severed left/right (s_l / s_r)
function isDragonSpawnerSource(d) {
  if (!isAlive(d)) return false;

  if (!hasFamily(d, "main_wither_storm")) return false;
  if (getSkinId(d) === 2) return false;

  const v = getMarkVariant(d);
  if (v === 13 || v === 14 || v === 15) return false;
  return true;
}

function isCmdSpawnerSource(c) {
  if (!isAlive(c)) return false;

  // User requirement: only start spawning once mark_variant > 10
  if (getMarkVariant(c) <= 10) return false;

  // Keep the old "variant != 1" gate as a safety switch if you use it for disabled states.
  if (getVariant(c) === 1) return false;
  return true;
}

function pickBlockNear(dim, center) {
  for (let t = 0; t < PICK_TRIES; t++) {
    const off = diskOffset(SPAWN_RADIUS);
    const x = Math.floor(center.x + off.x);
    const z = Math.floor(center.z + off.z);
    const y0 = Math.floor(center.y + rand(-6, 6));

    for (let i = 0; i <= VERTICAL_SCAN; i++) {
      const yDn = y0 - i, yUp = y0 + i;

      try {
        const b1 = dim.getBlock({ x, y: yDn, z });
        if (b1 && !IGNORED.has(b1.typeId)) return { x, y: yDn, z };
      } catch (e) { if (isUnloaded(e)) break; }

      if (i === 0) continue;
      try {
        const b2 = dim.getBlock({ x, y: yUp, z });
        if (b2 && !IGNORED.has(b2.typeId)) return { x, y: yUp, z };
      } catch (e) { if (isUnloaded(e)) break; }
    }
  }
  return null;
}

// Job queue: steals blocks in a sphere and spawns display entities.
const jobs = [];
function enqueueJob(dim, blockPos, spec) {
  jobs.push({
    dim, blockPos,
    radius: clamp(spec.clusterRadius, 1, MAX_PRECOMP_RADIUS),
    maxEntities: spec.maxEntities,
    idx: 0, processed: 0, spawned: 0,
    leader: null, leaderId: null, leaderRel: null,
  });
}

function spawnWaveFor(sources, spec, allow) {
  if (!sources?.length) return;
  for (const s of sources) {
    if (!s?.isValid) continue;
    if (allow && !allow(s)) continue;

    const dim = s.dimension;
    const center = s.location;
    if (!dim || !center) continue;

    for (let g = 0; g < spec.groups; g++) {
      const bp = pickBlockNear(dim, center);
      if (bp) enqueueJob(dim, bp, spec);
    }
  }
}

let nextDragonWave = system.currentTick + DRAGON.every;
let nextCmdWave = system.currentTick + CMD.every;

system.runInterval(() => {
  const tick = system.currentTick;

  // --- HARD GATE ---
  // If there is no active storm source, we must:
  //  1) stop scheduling new jobs
  //  2) stop processing queued jobs (otherwise it still "spawns" after death)
  // This fixes the bug where clusters kept spawning after the storm dies.
  const dragonsAll = cache.dragons ?? [];
  const cmdsAll = cache.commandedWithers ?? [];
  const dragons = dragonsAll.filter(isDragonSpawnerSource);
  const cmds = cmdsAll.filter(isCmdSpawnerSource);

  if (dragons.length === 0 && cmds.length === 0) {
    if (jobs.length) jobs.length = 0;
    // Re-sync timers so the next storm starts fresh.
    nextDragonWave = tick + DRAGON.every;
    nextCmdWave = tick + CMD.every;
    return;
  }

  // Spawn waves (separate timers)
  if (tick >= nextDragonWave) {
    nextDragonWave = tick + DRAGON.every;
    spawnWaveFor(dragons, DRAGON);
  }

  if (tick >= nextCmdWave) {
    nextCmdWave = tick + CMD.every;
    spawnWaveFor(cmds, CMD);
  }

  // cheap leak guards
  if (jobs.length > 64) jobs.splice(0, jobs.length - 64);
  if (clusterHierarchy.size > 8000) clusterHierarchy.clear();

  // Process jobs (shared ops budget)
  let opsLeft = OPS_PER_TICK;
  for (let j = jobs.length - 1; j >= 0 && opsLeft > 0; j--) {
    const job = jobs[j];
    const dim = job.dim;
    if (!dim) { jobs.splice(j, 1); continue; }

    const r2 = job.radius * job.radius;
    let idx = job.idx;

    while (idx < SPHERE_OFFSETS.length && opsLeft > 0 && job.processed < MAX_BLOCKS_PER_GROUP) {
      opsLeft--;
      const off = SPHERE_OFFSETS[idx++];
      if (off.d2 > r2) continue;

      const tp = { x: job.blockPos.x + off.x, y: job.blockPos.y + off.y, z: job.blockPos.z + off.z };

      try {
        const blk = dim.getBlock(tp);
        if (!blk || IGNORED.has(blk.typeId)) continue;

        const typeId = blk.typeId;
        blk.setType("minecraft:air");

        if (job.spawned < job.maxEntities) {
          const ent = createDisplayEntity(dim, { x: tp.x + 0.5, y: tp.y + 0.5, z: tp.z + 0.5 }, typeId);
          if (ent?.id) {
            if (!job.leader) {
              job.leader = ent;
              job.leaderId = ent.id;
              job.leaderRel = { x: off.x, y: off.y, z: off.z };
            } else {
              ent.addTag("cluster_child");
              clusterHierarchy.set(ent.id, {
                leader: job.leader,
                leaderId: job.leaderId,
                offset: { x: off.x - job.leaderRel.x, y: off.y - job.leaderRel.y, z: off.z - job.leaderRel.z },
              });
            }
            job.spawned++;
          }
        }

        job.processed++;
      } catch (e) {
        if (isUnloaded(e)) break;
      }
    }

    job.idx = idx;

    // Finish once per generation job. A multi-entity job clears items once at radius 5;
    // a genuine single-cluster job uses radius 2.
    if (idx >= SPHERE_OFFSETS.length || job.processed >= MAX_BLOCKS_PER_GROUP) {
      if (!job.leader) {
        try {
          const blk = dim.getBlock(job.blockPos);
          if (blk && !IGNORED.has(blk.typeId)) {
            const typeId = blk.typeId;
            const pos = { x: job.blockPos.x + 0.5, y: job.blockPos.y + 0.5, z: job.blockPos.z + 0.5 };
            blk.setType("minecraft:air");
            const ent = createDisplayEntity(dim, pos, typeId);
            if (ent?.id) {
              job.leader = ent;
              job.leaderId = ent.id;
              job.spawned = 1;
            }
          }
        } catch {}
      }
      if (job.spawned > 0) {
        let cleanupCenter = { x: job.blockPos.x + 0.5, y: job.blockPos.y + 0.5, z: job.blockPos.z + 0.5 };
        try { if (job.leader?.isValid) cleanupCenter = job.leader.location; } catch {}
        clearItemsForCluster(dim, cleanupCenter, job.spawned);
      }
      jobs.splice(j, 1);
    }
  }
}, 2);

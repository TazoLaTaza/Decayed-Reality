
import { world, system } from "@minecraft/server";
import { cache } from "../systems/cache.js";
import { clusterHierarchy } from "../systems/clusterData.js";
import { createDisplayEntity } from "./displayEntity.js";

const O = world.getDimension("overworld");

// -------------------- CONFIG --------------------
const CFG = {
  // How often to attempt a wave per storm (ticks)
  EVERY_CMD: 80,     
  EVERY_DRAGON: 180,  

  // How many clusters to attempt per wave (min/max inclusive)
  GROUPS_CMD_MIN: 1,
  GROUPS_CMD_MAX: 3,
  GROUPS_DRAGON_MIN: 1,
  GROUPS_DRAGON_MAX: 2,

  // Hard safety caps
  MAX_ACTIVE_CLUSTERS: 80,     // leaders + children combined
  MAX_BLOCKS_PER_TICK: 20,     // blocks destroyed + display entities created per tick (global)

  // Source sampling
  SOURCE_RADIUS: 9,            // where we look for blocks (around storm)
  SOURCE_Y_UP: 6,
  SOURCE_Y_DOWN: 8,

  // If true, we will try to force "is_sheared" via events on spawned entities (required if clusterPull requires sheared).
  REQUIRE_SHEARED: true,

  // Optional: tag leaders so clusterPull can apply the "beam" straight-pull profile too.
  TAG_AS_BEAM: false
};

// Size tiers (total blocks/entities, leader included)
const SIZE = { RS: 2, S: 3, M: 4, B: 5, RB: 6 };

// Commanded wither scaling
const CMD_START_MARK = 6;
const CMD_FULL_MID_MARK = 39;

// Dragon scaling
const DRAGON_BIG_MARK = 12;
const DRAGON_RB_MARK = 28;

// Blocks that should never become clusters
const IGNORED = new Set([
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
  "minecraft:bedrock",
  "minecraft:barrier",
  "minecraft:structure_block",
  "minecraft:command_block",
  "minecraft:chain_command_block",
  "minecraft:repeating_command_block",
  "minecraft:allow",
  "minecraft:deny",
  "minecraft:light_block",
  "minecraft:end_portal",
  "minecraft:end_portal_frame"
]);

const MAX_R = 5;
const SPHERE = [];
(function initSphere() {
  for (let x = -MAX_R; x <= MAX_R; x++) for (let y = -MAX_R; y <= MAX_R; y++) for (let z = -MAX_R; z <= MAX_R; z++) {
    const d2 = x * x + y * y + z * z;
    if (d2 <= MAX_R * MAX_R) SPHERE.push({ x, y, z, d2 });
  }
  SPHERE.sort((a, b) => a.d2 - b.d2);
})();

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

function isUnloadedChunkError(e) {
  const msg = (e?.message ?? String(e ?? "")).toLowerCase();
  return msg.includes("chunk") && (msg.includes("not loaded") || msg.includes("unloaded"));
}

// -------------------- STORM HELPERS --------------------
function getMarkVariant(ent) {
  try { return ent.getComponent("minecraft:mark_variant")?.value ?? ent.getComponent("minecraft:variant")?.value ?? 0; } catch { return 0; }
}
function getSkin(ent) {
  try { return ent.getComponent("minecraft:skin_id")?.value ?? 0; } catch { return 0; }
}
function isMainStormDragon(ent) {
  if (!ent || !ent.isValid?.()) return false;
  if (ent.typeId !== "minecraft:ender_dragon") return false;
  const skin = getSkin(ent);
  return skin === 1 || skin === 3;
}
function isCommandedWither(ent) {
  return !!ent && ent.isValid?.() && ent.typeId === "decayed:commanded_wither";
}

// -------------------- WEIGHTED SIZE PICKS --------------------
function pickWeighted(pairs) {
  let total = 0;
  for (const [, w] of pairs) total += w;
  if (total <= 0) return null;
  let r = Math.random() * total;
  for (const [v, w] of pairs) { if ((r -= w) <= 0) return v; }
  return pairs[pairs.length - 1][0];
}


function pickSizeCommanded(mark) {
  // Treat commanded withers like dragons for size selection (skin=1)
  if (mark < CMD_START_MARK) return null;
  try { return pickSizeDragon(mark, 1); } catch { return null; }
}

function pickSizeDragon(mark, skin) {
  const t = clamp(mark / 45, 0, 1);

  const wS = (1 - t) * 2.2 + 0.2;
  const wM = 1.2 + t * 2.0;

  let wB = 0;
  if (mark >= DRAGON_BIG_MARK) {
    const tb = clamp((mark - DRAGON_BIG_MARK) / 25, 0, 1);
    wB = 0.6 + tb * 2.2;
  }

  let wRB = 0;
  if ((skin === 1 || skin === 3) && mark >= DRAGON_RB_MARK) {
    const tr = clamp((mark - DRAGON_RB_MARK) / 20, 0, 1);
    wRB = 0.05 + tr * 0.35; // stays rare
  }

  return pickWeighted([
    [SIZE.S,  wS],
    [SIZE.M,  wM],
    [SIZE.B,  wB],
    [SIZE.RB, wRB]
  ]);
}

const jobs = [];
const nextWaveTick = new Map(); // storm.id -> tick

function approxActiveClusterCount() {
  // Prefer clusterPull cache if available (cheap), fallback to periodic query.
  const c = cache.shakingClusters;
  if (Array.isArray(c)) return c.length;

  try { return O.getEntities({ type: "decayed:cluster" }).length; } catch { return 0; }
}

function anyPlayerNear(loc, r) {
  const ps = cache.players ?? world.getAllPlayers();
  const r2 = r * r;
  for (const p of ps) {
    if (!p || !p.isValid?.()) continue;
    if (p.dimension?.id !== "minecraft:overworld") continue;
    const dx = p.location.x - loc.x, dz = p.location.z - loc.z;
    if (dx * dx + dz * dz <= r2) return true;
  }
  return false;
}

function pickSourceBlockPos(storm) {
  const s = storm.location;
  const x = Math.floor(s.x) + randInt(-CFG.SOURCE_RADIUS, CFG.SOURCE_RADIUS);
  const z = Math.floor(s.z) + randInt(-CFG.SOURCE_RADIUS, CFG.SOURCE_RADIUS);
  const y = Math.floor(s.y) + randInt(-CFG.SOURCE_Y_DOWN, CFG.SOURCE_Y_UP);
  return { x, y, z };
}

function enqueueCluster(storm, kind) {
  if (!storm || !storm.isValid?.()) return;

  const mark = getMarkVariant(storm);

  let total = null;
  if (kind === "cmd") total = pickSizeCommanded(mark);
  else {
    const skin = getSkin(storm);
    total = pickSizeDragon(mark, skin);
  }
  if (!total) return;

  const basePos = pickSourceBlockPos(storm);

  jobs.push({
    stormId: storm.id,
    dim: storm.dimension,
    basePos,
    total,
    created: 0,
    offsetIndex: 0,
    leader: null,
    leaderRel: null
  });
}

// -------------------- MAIN WAVE SCHEDULER --------------------
function schedulerTick() {
  const now = system.currentTick;

  // Global cluster cap
  if (approxActiveClusterCount() >= CFG.MAX_ACTIVE_CLUSTERS) return;

  // Commanded withers
  for (const w of (cache.commandedWithers ?? [])) {
    if (!isCommandedWither(w)) continue;
    if (!anyPlayerNear(w.location, 220)) continue;

    const nxt = nextWaveTick.get(w.id) ?? 0;
    if (now < nxt) continue;

    nextWaveTick.set(w.id, now + CFG.EVERY_CMD);

    const groupsCmd = randInt(CFG.GROUPS_CMD_MIN, CFG.GROUPS_CMD_MAX);
    for (let i = 0; i < groupsCmd; i++) enqueueCluster(w, "cmd");
  }

  // Main storm dragons (skin 1 or 3)
  for (const d of (cache.dragons ?? [])) {
    if (!isMainStormDragon(d)) continue;
    if (!anyPlayerNear(d.location, 260)) continue;

    const nxt = nextWaveTick.get(d.id) ?? 0;
    if (now < nxt) continue;

    nextWaveTick.set(d.id, now + CFG.EVERY_DRAGON);

    const groupsDragon = randInt(CFG.GROUPS_DRAGON_MIN, CFG.GROUPS_DRAGON_MAX);
    for (let i = 0; i < groupsDragon; i++) enqueueCluster(d, "dragon");
  }
}

// -------------------- JOB PROCESSOR --------------------
function processJobs() {
  let blocksBudget = CFG.MAX_BLOCKS_PER_TICK;

  for (let j = jobs.length - 1; j >= 0; j--) {
    const job = jobs[j];
    if (blocksBudget <= 0) break;

    const dim = job.dim;
    if (!dim) { jobs.splice(j, 1); continue; }

    // If leader exists but got invalid, drop the job.
    if (job.leader && !job.leader.isValid?.()) { jobs.splice(j, 1); continue; }

    // Work on this job until budget runs out or it completes
    while (blocksBudget > 0 && job.created < job.total && job.offsetIndex < SPHERE.length) {
      const off = SPHERE[job.offsetIndex++];
      const p = { x: job.basePos.x + off.x, y: job.basePos.y + off.y, z: job.basePos.z + off.z };

      let blk;
      try {
        blk = dim.getBlock(p);
      } catch (e) {
        if (isUnloadedChunkError(e)) continue;
        // Other errors: just skip this offset
        continue;
      }

      if (!blk) continue;

      const typeId = blk.typeId;
      if (!typeId || IGNORED.has(typeId)) continue;

      // Destroy block (beam-style)
      try { blk.setType("minecraft:air"); } catch { continue; }

      // Spawn display entity centered in block
      let ent = null;
      try {
        ent = createDisplayEntity(dim, { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 }, typeId);
      } catch {
        ent = null;
      }

      if (!ent || !ent.id) { blocksBudget--; continue; }

      // First created entity becomes the leader
      if (!job.leader) {
        job.leader = ent;
        job.leaderRel = { x: off.x, y: off.y, z: off.z };
        if (CFG.TAG_AS_BEAM) try { ent.addTag("beam"); } catch {}
      } else {
        // Child offset relative to leader's local offset
        const rel = job.leaderRel ?? { x: 0, y: 0, z: 0 };
        const offset = { x: off.x - rel.x, y: off.y - rel.y, z: off.z - rel.z };
        try { ent.addTag("cluster_child"); } catch {}
        try { clusterHierarchy.set(ent.id, { leader: job.leader, offset }); } catch {}
      }


      job.created++;
      blocksBudget--;
    }

    // Finish: if we never got a leader, discard
    if (!job.leader) { jobs.splice(j, 1); continue; }

    // If completed or ran out of offsets, remove job (cluster exists as-is)
    if (job.created >= job.total || job.offsetIndex >= SPHERE.length) {
      jobs.splice(j, 1);
    }
  }
}

// -------------------- MAIN LOOP --------------------
// We split scheduling (slow) from block processing (fast) so you can tune independently.
system.runInterval(() => {
  schedulerTick();
}, 10);

system.runInterval(() => {
  if (!jobs.length) return;
  processJobs();
}, 2);

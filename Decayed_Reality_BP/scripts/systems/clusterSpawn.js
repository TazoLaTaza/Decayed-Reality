// scripts/systems/clusterSpawn.js
import { system, world } from "@minecraft/server";
import { clusterHierarchy } from "./clusterData.js";

const overworld = world.getDimension("overworld");

// ---- group spawn tuning (feel free to tweak) ----
const GROUP_BASE_CHANCE = 0.20;       // 1 in 5
const GROUP_DRAGON_BONUS = 0.12;      // extra chance when main storm is ender_dragon
const GROUP_MARK_START = 15;          // start counting bonus from here
const GROUP_MARK_STEP = 0.015;        // +1.5% per mark_variant above start
const GROUP_MAX_CHANCE = 0.80;        // clamp

const GROUP_MIN_CHILDREN = 3;         // +3..+7 children (so 4..8 total)
const GROUP_MAX_CHILDREN = 7;
const GROUP_RADIUS_MIN = 0.8;         // child offsets ring radius
const GROUP_RADIUS_MAX = 1.8;

const IGNORED_BLOCKS = new Set([
  "minecraft:water","minecraft:flowing_water","minecraft:fire",
  "minecraft:bedrock","minecraft:barrier","minecraft:air","minecraft:end_portal_frame"
]);

const skipGroupRoll = new Set(); // ids we just spawned as children (avoid recursion)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const randi = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const randf = (a, b) => a + Math.random() * (b - a);

function getGroupChance() {
  let chance = GROUP_BASE_CHANCE;

  // main storm present + is ender dragon? -> bonus
  try {
    const main = overworld.getEntities({ families: ["main_wither_storm"] })?.[0];
    if (main?.isValid?.() && main.typeId === "minecraft:ender_dragon") chance += GROUP_DRAGON_BONUS;
  } catch {}

  // commanded wither mark_variant -> ramps chance up
  try {
    const list = overworld.getEntities({ type: "decayed:commanded_wither" }) || [];
    let maxMark = -999;
    for (const w of list) {
      if (!w?.isValid?.()) continue;
      const m = w.getComponent("minecraft:mark_variant")?.value ?? 0;
      if (m > maxMark) maxMark = m;
    }
    if (maxMark >= GROUP_MARK_START) chance += (maxMark - GROUP_MARK_START) * GROUP_MARK_STEP;
  } catch {}

  return clamp(chance, 0, GROUP_MAX_CHANCE);
}

function spawnClusterGroup(leader) {
  if (!leader?.isValid?.()) return;

  // mark leader so we never try to group it again
  try { leader.addTag("cluster_group_leader"); } catch {}

  const dim = leader.dimension;
  const base = leader.location;

  // spawn children around leader in a loose ring (looks like MCSM “chunk mass”)
  const kids = randi(GROUP_MIN_CHILDREN, GROUP_MAX_CHILDREN);
  for (let i = 0; i < kids; i++) {
    const ang = (Math.PI * 2) * (i / kids) + randf(-0.35, 0.35);
    const r = randf(GROUP_RADIUS_MIN, GROUP_RADIUS_MAX);

    const off = { x: Math.cos(ang) * r, y: randf(-0.35, 0.35), z: Math.sin(ang) * r };
    let child;
    try {
      child = dim.spawnEntity("decayed:cluster", { x: base.x + off.x, y: base.y + off.y, z: base.z + off.z });
    } catch { child = null; }

    if (!child?.isValid?.()) continue;

    // IMPORTANT: stop recursion + stop normal clusterSpawn behavior for children
    skipGroupRoll.add(child.id);

    try { child.addTag("cluster_child"); } catch {}
    try { child.addTag("cluster_group_child"); } catch {}

    // lock child to leader so clusterPull moves it as a single mass
    try { clusterHierarchy.set(child.id, { leader, offset: off }); } catch {}
  }
}

world.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (entity.typeId !== "decayed:cluster") return;

  const isChild = entity.hasTag?.("cluster_child"); // <- IMPORTANT

  const isBeam = entity.hasTag("beam") && entity.hasTag("sm");
  const min = isBeam ? 1 : 1;
  const max = isBeam ? 3 : 5;

  // Only scatter leaders/solo clusters, NEVER children
  if (!isChild) {
    try { entity.runCommand(`spreadplayers ~ ~ ${min} ${max} @s`); } catch {}
  }

  system.runTimeout(() => {
    if (!entity || !entity.isValid?.()) return;

    const pos = entity.location;
    const firstPos = { x: pos.x, y: pos.y - 2, z: pos.z };
    const secondPos = { x: pos.x + 1, y: pos.y - 2, z: pos.z - 1 };

    let firstBlock = null;
    let secondBlock = null;
    try {
      firstBlock = overworld.getBlock(firstPos);
    } catch { firstBlock = null; }
    try {
      secondBlock = overworld.getBlock(secondPos);
    } catch { secondBlock = null; }

    let mainId = null, offId = null;

    if (firstBlock && !IGNORED_BLOCKS.has(firstBlock.typeId)) {
      mainId = firstBlock.typeId;
      try { firstBlock.setType("minecraft:air"); } catch {}
    }

    if (Math.random() < 0.3) {
      if (secondBlock && !IGNORED_BLOCKS.has(secondBlock.typeId)) {
        offId = secondBlock.typeId;
        try { secondBlock.setType("minecraft:air"); } catch {}
      }
    }

    try {
      if (mainId) entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${mainId}`);
      if (offId) entity.runCommand(`replaceitem entity @s slot.weapon.offhand 0 ${offId}`);
    } catch {}
  }, 1);
});

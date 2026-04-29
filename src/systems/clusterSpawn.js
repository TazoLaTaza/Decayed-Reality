import { system, world } from "@minecraft/server";
import { clusterHierarchy } from "./clusterData.js";
import { cache } from "./cache.js";

let overworld; system.run(() => { overworld = world.getDimension("overworld"); });
const GROUP_BASE_CHANCE = 0.20;
const GROUP_DRAGON_BONUS = 0.12;
const GROUP_MARK_START = 15;
const GROUP_MARK_STEP = 0.015;
const GROUP_MAX_CHANCE = 0.80;
const GROUP_MIN_CHILDREN = 3;
const GROUP_MAX_CHILDREN = 7;
const GROUP_RADIUS_MIN = 0.8;
const GROUP_RADIUS_MAX = 1.8;
const GROUP_CHANCE_REFRESH = 20;

const IGNORED_BLOCKS = new Set(["minecraft:water","minecraft:flowing_water","minecraft:fire","minecraft:bedrock","minecraft:barrier","minecraft:air","minecraft:end_portal_frame"]);
const skipGroupRoll = new Set();
let groupChance = GROUP_BASE_CHANCE;

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const randi=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const randf=(a,b)=>a+Math.random()*(b-a);

function recomputeGroupChance() {
  let chance = GROUP_BASE_CHANCE;
  try {
    const hasMainDragon = (cache.dragons || []).some(d => {
      try { return d?.isValid && d.typeId === "minecraft:ender_dragon" && d.getComponent("minecraft:type_family")?.hasTypeFamily("main_wither_storm"); } catch { return false; }
    });
    if (hasMainDragon) chance += GROUP_DRAGON_BONUS;
  } catch {}

  try {
    let maxMark = -999;
    for (const w of (cache.commandedWithers || [])) {
      if (!w?.isValid) continue;
      const m = w.getComponent("minecraft:mark_variant")?.value ?? 0;
      if (m > maxMark) maxMark = m;
    }
    if (maxMark >= GROUP_MARK_START) chance += (maxMark - GROUP_MARK_START) * GROUP_MARK_STEP;
  } catch {}

  groupChance = clamp(chance, 0, GROUP_MAX_CHANCE);
}

function spawnClusterGroup(leader) {
  if (!leader?.isValid) return;
  try { leader.addTag("cluster_group_leader"); } catch {}
  const dim = leader.dimension, base = leader.location;
  const kids = randi(GROUP_MIN_CHILDREN, GROUP_MAX_CHILDREN);

  for (let i = 0; i < kids; i++) {
    const ang = (Math.PI * 2) * (i / kids) + randf(-0.35, 0.35);
    const r = randf(GROUP_RADIUS_MIN, GROUP_RADIUS_MAX);
    const off = { x: Math.cos(ang) * r, y: randf(-0.35, 0.35), z: Math.sin(ang) * r };
    let child;
    try { child = dim.spawnEntity("decayed:cluster", { x: base.x + off.x, y: base.y + off.y, z: base.z + off.z }); } catch { child = null; }
    if (!child?.isValid) continue;
    skipGroupRoll.add(child.id);
    try { child.addTag("cluster_child"); child.addTag("cluster_group_child"); } catch {}
    try { clusterHierarchy.set(child.id, { leader, offset: off }); } catch {}
  }
}

system.runInterval(recomputeGroupChance, GROUP_CHANCE_REFRESH);
recomputeGroupChance();

world.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (entity?.typeId !== "decayed:cluster") return;

  const id = entity.id;
  const isChild = (() => { try { return entity.hasTag("cluster_child"); } catch { return false; } })();
  const isBeam = (() => { try { return entity.hasTag("beam") && entity.hasTag("sm"); } catch { return false; } })();

  if (!isChild) {
    try { entity.runCommand(`spreadplayers ~ ~ ${isBeam ? 1 : 1} ${isBeam ? 3 : 5} @s`); } catch {}
  }

  if (!isChild && !skipGroupRoll.has(id) && Math.random() < groupChance) {
    try { spawnClusterGroup(entity); } catch {}
  }
  skipGroupRoll.delete(id);

  system.runTimeout(() => {
    if (!entity?.isValid) return;
    const pos = entity.location;
    const firstPos = { x: pos.x, y: pos.y - 2, z: pos.z };
    const secondPos = { x: pos.x + 1, y: pos.y - 2, z: pos.z - 1 };

    let firstBlock = null, secondBlock = null;
    try { firstBlock = overworld.getBlock(firstPos); } catch {}
    try { secondBlock = overworld.getBlock(secondPos); } catch {}

    let mainId = null, offId = null;
    if (firstBlock && !IGNORED_BLOCKS.has(firstBlock.typeId)) {
      mainId = firstBlock.typeId;
      try { firstBlock.setType("minecraft:air"); } catch {}
    }

    if (Math.random() < 0.3 && secondBlock && !IGNORED_BLOCKS.has(secondBlock.typeId)) {
      offId = secondBlock.typeId;
      try { secondBlock.setType("minecraft:air"); } catch {}
    }

    try {
      if (mainId) entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${mainId}`);
      if (offId) entity.runCommand(`replaceitem entity @s slot.weapon.offhand 0 ${offId}`);
    } catch {}
  }, 1);
});

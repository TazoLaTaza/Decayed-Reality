// systems/formidibomb.js
import { system, world, GameMode, BlockPermutation } from "@minecraft/server";

const FORMIDIBOMB_ID = "decayed:formidibomb";
const PRIMED_FORMIDIBOMB_ID = "decayed:primed_formidibomb";
const EXPLOSION_ENTITY_ID = "decayed:formidi_explosion";

const AIR_PERM = BlockPermutation.resolve("minecraft:air");

// Scan interval
const CHECK_INTERVAL = 20; // 1 second

// Search tuning (your old radius was easy to miss if player moved slightly)
const CRAFTING_TABLE_RADIUS = 6;
const CRAFTING_TABLE_Y_RANGE = 4;

// ---------------- durability helper ----------------
function itemDurabilityDecrease(itemStack, player, decreaseAmount = 1) {
  try {
    const enchantComp = itemStack.getComponent("enchantable");
    const unbreakingLvl = enchantComp?.getEnchantment("unbreaking")?.level ?? 0;

    const breakChance = 100 / (unbreakingLvl + 1);
    const randomChance = Math.random() * 100;
    if (breakChance < randomChance) return itemStack;

    const durability = itemStack.getComponent("durability");
    if (!durability) return itemStack;

    try {
      durability.damage += decreaseAmount;
      return itemStack;
    } catch {
      try { player.dimension.playSound("random.break", player.location); } catch {}
      return null;
    }
  } catch {
    return itemStack;
  }
}

// ---------------- inventory helpers ----------------
function getInvContainer(player) {
  try {
    return player.getComponent("inventory")?.container ?? null;
  } catch {
    return null;
  }
}

function findNearestCraftingTable(player, radius = CRAFTING_TABLE_RADIUS) {
  const dim = player.dimension;
  if (!dim) return null;

  const base = player.location;
  const baseX = Math.floor(base.x);
  const baseY = Math.floor(base.y);
  const baseZ = Math.floor(base.z);

  let best = null;
  let bestDistSq = Infinity;

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -CRAFTING_TABLE_Y_RANGE; dy <= CRAFTING_TABLE_Y_RANGE; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const pos = { x: baseX + dx, y: baseY + dy, z: baseZ + dz };
        let block;
        try { block = dim.getBlock(pos); } catch { continue; }
        if (!block) continue;
        if (block.typeId !== "minecraft:crafting_table") continue;

        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          best = { block, location: block.location };
        }
      }
    }
  }
  return best;
}

function isSurvivalMode(gm) {
  // Works with enum OR string
  return (
    gm === GameMode.survival ||
    gm === GameMode.Survival ||   // just in case your runtime exposes this
    gm === "survival"
  );
}
function handlePlayerFormidibomb(player) {
  const dim = player.dimension;
  if (!dim) return;

  let gm;
  try { gm = player.getGameMode(); } catch { gm = undefined; }

  const container = getInvContainer(player);
  if (!container) return;

  const survival = isSurvivalMode(gm);

  const size = container.size ?? 0;
  for (let i = 0; i < size; i++) {
    const item = container.getItem(i);
    if (!item) continue;
    if (item.typeId !== FORMIDIBOMB_ID) continue;

// ---------------- SURVIVAL: prime immediately ----------------
if (survival) {
  const tableInfo = findNearestCraftingTable(player);

  let spawnPos;
  let tableBlock = null;

  if (tableInfo) {
    tableBlock = tableInfo.block;
    const bLoc = tableInfo.location;

    // spawn exactly where the crafting table was
    spawnPos = { x: bLoc.x + 0.5, y: bLoc.y, z: bLoc.z + 0.5 };
  } else {
    // fallback: spawn on the player
    const loc = player.location;
    spawnPos = {
      x: Math.floor(loc.x) + 0.5,
      y: Math.floor(loc.y),
      z: Math.floor(loc.z) + 0.5
    };
  }

  // Spawn primed bomb
  try {
    dim.spawnEntity(PRIMED_FORMIDIBOMB_ID, spawnPos);
  } catch {
    // If primed entity fails to spawn, do nothing (keep item)
    continue;
  }

  // Remove crafting table ONLY if we found one
  if (tableBlock) {
    try { tableBlock.setPermutation(AIR_PERM); } catch {}
  }

  // Consume one item from the stack (safer than deleting the whole slot)
  if ((item.amount ?? 1) > 1) {
    item.amount -= 1;
    try { container.setItem(i, item); } catch {}
  } else {
    try { container.setItem(i, undefined); }
    catch { try { container.setItem(i, null); } catch {} }
  }

  continue;
}

    // ---------------- NON-SURVIVAL: durability ticking ----------------
    const updated = itemDurabilityDecrease(item, player, 1);

    if (!updated) {
      try {
        dim.spawnEntity(EXPLOSION_ENTITY_ID, {
          x: player.location.x,
          y: player.location.y,
          z: player.location.z
        });
      } catch {}

      try { container.setItem(i, undefined); }
      catch { try { container.setItem(i, null); } catch {} }
    } else {
      try { container.setItem(i, updated); } catch {}
    }
  }
}

// Main loop
system.runInterval(() => {
  for (const player of world.getPlayers()) {
    if (!player || !player.isValid?.()) continue;
    handlePlayerFormidibomb(player);
  }
}, CHECK_INTERVAL);

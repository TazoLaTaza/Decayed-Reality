import { countRuntimeOperation, profileCallback } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval, scheduleTimeout } from "../core/Scheduler.js";
// systems/formidibomb.js
import { system, GameMode, BlockPermutation } from "@minecraft/server";
import type { Block, Container, ItemStack, Player, Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { cache } from "../clusters/cache.js";
import "./formidibombImpact.js";

const FORMIDIBOMB_ID = "decayed:formidibomb";
const PRIMED_FORMIDIBOMB_ID = "decayed:primed_formidibomb";
const EXPLOSION_ENTITY_ID = "decayed:formidi_explosion";

system.afterEvents.scriptEventReceive.subscribe(
  profileCallback(
    "systems/formidibomb/event:ScriptEventCommandMessageAfterEventSignal",
    ({ id, sourceEntity }) => {
      if (
        id !== "decayed:formidibomb_complete" ||
        !sourceEntity?.isValid ||
        sourceEntity.typeId !== PRIMED_FORMIDIBOMB_ID
      )
        return;
      const dimension = sourceEntity.dimension;
      // Keep the 24.8-second cleanup after removing the animation owner at 23.1 seconds.
      scheduleTimeout(
        "systems/formidibomb/craterCleanup",
        "gameplay",
        () => {
          try {
            dimension.runCommand("tickingarea remove_all");
          } catch (error) {
            reportCaughtError("systems/formidibomb", "clean up crater ticking areas", error, {
              level: "error",
            });
          }
        },
        34,
      );
      try {
        sourceEntity.remove();
      } catch (error) {
        reportCaughtError("systems/formidibomb", "remove detonated Formidibomb", error, { level: "error" });
      }
    },
  ),
);

let airPermutationCache: BlockPermutation | undefined;
const airPermutation = (): BlockPermutation =>
  (airPermutationCache ??= BlockPermutation.resolve("minecraft:air"));

// Default values (only used if config is not set)
const DEF = {
  checkInterval: 20, // ticks
  radius: 6,
  yRange: 4,
  survivalRequireTable: true,
  survivalRemoveTable: true,
  nonSurvivalExplosionOnBreak: true,
  nonSurvivalDurabilityPerCheck: 1,
};

// ---------------- durability helper ----------------
function itemDurabilityDecrease(itemStack: ItemStack, player: Player, decreaseAmount = 1): ItemStack | null {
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
    } catch (error) {
      reportCaughtError(
        "systems/formidibomb",
        "durability.damage += decreaseAmount; return itemStack; at source line 40",
        error,
      );
      try {
        player.dimension.playSound("random.break", player.location);
      } catch (error) {
        reportCaughtError(
          "systems/formidibomb",
          'player.dimension.playSound("random.break", player.location); at source line 41',
          error,
        );
      }
      return null;
    }
  } catch (error) {
    reportCaughtError(
      "systems/formidibomb",
      'const enchantComp = itemStack.getComponent("enchantable"); const unbreakingLvl = enchantComp?.getEnchantment("unbreaking")?.level ?? 0; cons at source line 44',
      error,
    );
    return itemStack;
  }
}

// ---------------- inventory helpers ----------------
function getInvContainer(player: Player): Container | null {
  try {
    return player.getComponent("inventory")?.container ?? null;
  } catch (error) {
    reportCaughtError(
      "systems/formidibomb",
      'return player.getComponent("inventory")?.container ?? null; at source line 53',
      error,
    );
    return null;
  }
}

interface CraftingTableMatch {
  block: Block;
  location: Vector3;
}
function findNearestCraftingTable(player: Player, radius: number, yRange: number): CraftingTableMatch | null {
  const dim = player.dimension;
  if (!dim) return null;

  const base = player.location;
  const baseX = Math.floor(base.x);
  const baseY = Math.floor(base.y);
  const baseZ = Math.floor(base.z);

  let best: CraftingTableMatch | null = null;
  let bestDistSq = Infinity;

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -yRange; dy <= yRange; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const pos = { x: baseX + dx, y: baseY + dy, z: baseZ + dz };
        let block;
        try {
          block = (countRuntimeOperation("blockQueries"), dim.getBlock(pos));
        } catch (error) {
          reportCaughtError("systems/formidibomb", "block = dim.getBlock(pos); at source line 75", error);
          continue;
        }
        if (!block) continue;
        if (
          block.typeId !== "minecraft:crafting_table" &&
          block.typeId !== "decayed:storymode_crafting_table"
        )
          continue;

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

function isSurvivalMode(gm: GameMode | undefined): boolean {
  return gm === GameMode.Survival;
}
function handlePlayerFormidibomb(player: Player): void {
  const dim = player.dimension;
  if (!dim) return;

  // Pull config once per player-run (cheap) to keep behavior consistent inside the loop.
  const radius = Math.max(1, Math.floor(Config.get("formidibomb.crafting_table_radius", DEF.radius)));
  const yRange = Math.max(0, Math.floor(Config.get("formidibomb.crafting_table_y_range", DEF.yRange)));
  const survivalRequireTable =
    Config.get("formidibomb.survival.require_table", DEF.survivalRequireTable) === true;
  const survivalRemoveTable =
    Config.get("formidibomb.survival.remove_table", DEF.survivalRemoveTable) !== false;
  const nonSurvivalExplosionOnBreak =
    Config.get("formidibomb.non_survival.spawn_explosion_on_break", DEF.nonSurvivalExplosionOnBreak) !==
    false;
  const nonSurvivalDurabilityPerCheck = Math.max(
    0,
    Math.floor(
      Config.get("formidibomb.non_survival.durability_per_check", DEF.nonSurvivalDurabilityPerCheck),
    ),
  );

  let gm: GameMode | undefined;
  try {
    gm = player.getGameMode();
  } catch (error) {
    reportCaughtError("systems/formidibomb", "gm = player.getGameMode(); at source line 111", error);
    gm = undefined;
  }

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
      const tableInfo = findNearestCraftingTable(player, radius, yRange);

      // If configured, a crafting table is mandatory to prime.
      if (!tableInfo && survivalRequireTable) continue;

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
          z: Math.floor(loc.z) + 0.5,
        };
      }

      // Spawn primed bomb
      try {
        dim.spawnEntity(PRIMED_FORMIDIBOMB_ID, spawnPos);
      } catch (error) {
        reportCaughtError(
          "systems/formidibomb",
          "dim.spawnEntity(PRIMED_FORMIDIBOMB_ID, spawnPos); at source line 153",
          error,
        );
        // If primed entity fails to spawn, do nothing (keep item)
        continue;
      }

      // Remove crafting table ONLY if we found one and removal is enabled
      if (tableBlock && survivalRemoveTable) {
        try {
          tableBlock.setPermutation(airPermutation());
        } catch (error) {
          reportCaughtError("systems/formidibomb", "remove consumed crafting table", error);
        }
      }

      // Consume one item from the stack (safer than deleting the whole slot)
      if ((item.amount ?? 1) > 1) {
        item.amount -= 1;
        try {
          container.setItem(i, item);
        } catch (error) {
          reportCaughtError("systems/formidibomb", "container.setItem(i, item); at source line 166", error);
        }
      } else {
        try {
          container.setItem(i, undefined);
        } catch (error) {
          reportCaughtError("systems/formidibomb", "consume final Formidibomb item", error, {
            level: "error",
          });
        }
      }

      continue;
    }

    // ---------------- NON-SURVIVAL: durability ticking ----------------
    const updated = itemDurabilityDecrease(item, player, nonSurvivalDurabilityPerCheck);

    if (!updated) {
      if (nonSurvivalExplosionOnBreak) {
        try {
          dim.spawnEntity(EXPLOSION_ENTITY_ID, {
            x: player.location.x,
            y: player.location.y,
            z: player.location.z,
          });
        } catch (error) {
          reportCaughtError(
            "systems/formidibomb",
            "dim.spawnEntity(EXPLOSION_ENTITY_ID, { x: player.location.x, y: player.location.y, z: player.location.z }); at source line 186",
            error,
          );
        }
      }

      try {
        container.setItem(i, undefined);
      } catch (error) {
        reportCaughtError("systems/formidibomb", "remove broken Formidibomb item", error, { level: "error" });
      }
    } else {
      try {
        container.setItem(i, updated);
      } catch (error) {
        reportCaughtError("systems/formidibomb", "container.setItem(i, updated); at source line 192", error);
      }
    }
  }
}

// Main loop (dynamic interval)
let nextRunTick = 0;
scheduleInterval(
  "systems/formidibomb",
  "gameplay",
  () => {
    const now = system.currentTick;
    const interval = Math.max(1, Math.floor(Config.get("formidibomb.check_interval", DEF.checkInterval)));
    if (now < nextRunTick) return;
    nextRunTick = now + interval;

    for (const player of cache.players || []) {
      if (!player || !player.isValid) continue;
      handlePlayerFormidibomb(player);
    }
  },
  10,
);

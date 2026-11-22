import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { ItemStack, Player, system, world } from "@minecraft/server";
import type { Block, Entity } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { center, containerOf, dropInventory, ensureInventory, fits } from "./inventory.js";
const BLOCK = "decayed:wither_slime",
  ENTITY = "decayed:phlegm_container";
const hitboxStates = new WeakMap<Entity, boolean>();
world.afterEvents.entityLoad.subscribe(
  profileCallback("content/phlegm/event:EntityLoadAfterEventSignal", ({ entity }) => {
    if (entity.typeId === ENTITY) hitboxStates.delete(entity);
  }),
);
const loot = [
  "diamond",
  "emerald",
  "gold_ingot",
  "redstone",
  "iron_axe",
  "diamond_chestplate",
  "iron_boots",
  "iron_ingot",
  "iron_helmet",
  "carrot",
  "wheat_seeds",
  "wheat",
  "potato",
  "golden_carrot",
  "golden_apple",
  "enchanted_golden_apple",
  "glow_berries",
  "obsidian",
  "slime_ball",
  "arrow",
  "name_tag",
];
const ensure = (block: Block, natural: boolean): Entity => {
  const entity = ensureInventory(block, ENTITY),
    inventory = containerOf(entity);
  if (
    inventory &&
    (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty("decayed:loot_initialized")) !== true
  ) {
    (countRuntimeOperation("dynamicWrites"), entity.setDynamicProperty("decayed:loot_initialized", true));
    if (natural)
      for (let i = 0; i < inventory.size; i++)
        if (Math.random() < 0.4) {
          const item = new ItemStack("minecraft:" + loot[Math.floor(Math.random() * loot.length)]);
          item.amount = Math.min(item.maxAmount, 1 + Math.floor(Math.random() * 7));
          inventory.setItem(i, item);
        }
  }
  return entity;
};
world.afterEvents.playerPlaceBlock.subscribe(
  profileCallback("content/phlegm/event:PlayerPlaceBlockAfterEventSignal", ({ block }) => {
    if (block.typeId === BLOCK) ensure(block, false);
  }),
);
world.afterEvents.playerBreakBlock.subscribe(
  profileCallback(
    "content/phlegm/event:PlayerBreakBlockAfterEventSignal",
    ({ block, brokenBlockPermutation }) => {
      if (brokenBlockPermutation.type.id !== BLOCK) return;
      for (const entity of (countRuntimeOperation("entityQueries"),
      block.dimension.getEntities({ type: ENTITY, location: center(block.location), maxDistance: 0.2 }))) {
        dropInventory(entity);
        entity.remove();
      }
    },
  ),
);
system.beforeEvents.startup.subscribe(
  profileCallback("content/phlegm/event:StartupBeforeEventSignal", ({ blockComponentRegistry: registry }) =>
    registry.registerCustomComponent(
      BLOCK,
      profileBlockComponent("content/phlegm/block", {
        onTick: ({ block }) => {
          if (
            !(countRuntimeOperation("entityQueries"),
            block.dimension.getPlayers({ location: block.location, maxDistance: 16 })).length
          )
            return;
          const entity = ensure(block, true),
            inventory = containerOf(entity);
          if (!inventory) return;
          const pos = { ...center(block.location), y: block.location.y + 0.5 };
          for (const drop of (countRuntimeOperation("entityQueries"),
          block.dimension.getEntities({
            type: "minecraft:item",
            location: pos,
            maxDistance: 8,
            closest: 32,
          }))) {
            const item = drop.getComponent("minecraft:item")?.itemStack;
            if (!item || !fits(inventory, item)) continue;
            const dx = pos.x - drop.location.x,
              dy = pos.y - drop.location.y,
              dz = pos.z - drop.location.z,
              distance = Math.hypot(dx, dy, dz);
            if (distance > 1.1) {
              drop.applyImpulse({
                x: (dx / distance) * 0.12,
                y: (dy / distance) * 0.12,
                z: (dz / distance) * 0.12,
              });
              continue;
            }
            const remaining = inventory.addItem(item);
            if (remaining) throw new Error("Phlegm capacity changed during pickup");
            drop.remove();
            block.dimension.playSound("random.pop", pos);
          }
        },
      }),
    ),
  ),
);
world.afterEvents.entityContainerOpened.subscribe(
  profileCallback("content/phlegm/event:EntityContainerOpenedAfterEventSignal", ({ entity, openSource }) => {
    if (entity.typeId === ENTITY && openSource.entity instanceof Player)
      entity.dimension.playSound("decayed:withered_phlegm_block.open", entity.location);
  }),
);
world.afterEvents.entityContainerClosed.subscribe(
  profileCallback("content/phlegm/event:EntityContainerClosedAfterEventSignal", ({ entity, closeSource }) => {
    if (entity.isValid && entity.typeId === ENTITY && closeSource.entity instanceof Player)
      entity.dimension.playSound("decayed:withered_phlegm_block.close", entity.location);
  }),
);
scheduleInterval(
  "content/phlegm",
  "gameplay",
  () => {
    for (const dimension of cache.dimensions)
      for (const entity of (countRuntimeOperation("entityQueries"), dimension.getEntities({ type: ENTITY })))
        try {
          const block = (countRuntimeOperation("blockQueries"), dimension.getBlock(entity.location));
          if (!block) continue;
          if (block.typeId !== BLOCK) {
            dropInventory(entity);
            entity.remove();
            continue;
          }
          const player = (countRuntimeOperation("entityQueries"),
          dimension.getPlayers({ location: entity.location, maxDistance: 4, closest: 1 }))[0];
          const enabled = player?.isSneaking ?? false;
          if (hitboxStates.get(entity) !== enabled) {
            entity.triggerEvent(enabled ? "enable_hitbox" : "disable_hitbox");
            hitboxStates.set(entity, enabled);
          }
        } catch (error) {
          reportCaughtError("content/phlegm", "maintain container", error);
        }
  },
  20,
);

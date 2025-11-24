// scripts/systems/clusterSpawn.js
import { system, world } from "@minecraft/server";

const overworld = world.getDimension("overworld");

const IGNORED_BLOCKS = new Set([
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:fire",
  "minecraft:bedrock",
  "minecraft:barrier",
  "minecraft:air",
  "minecraft:end_portal_frame"
]);

world.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (entity.typeId !== "decayed:cluster") return;

  // ---------------------------------------------------------
  // 1) Spreadplayers (beam clusters use shorter range)
  // ---------------------------------------------------------
  const isBeam = entity.hasTag("beam") && entity.hasTag("sm");
  const min = isBeam ? 1 : 1;
  const max = isBeam ? 3 : 5;

  // Direct spread (no nesting, no useless system.run)
  try {
    entity.runCommand(`spreadplayers ~ ~ ${min} ${max} @s`);
  } catch {}

  // ---------------------------------------------------------
  // 2) Wait one tick to allow cluster to fall / settle
  // ---------------------------------------------------------
  system.runTimeout(() => {
    if (!entity || !entity.isValid?.()) return;

    const pos = entity.location;

    const firstPos = { x: pos.x, y: pos.y - 2, z: pos.z };
    const secondPos = { x: pos.x + 1, y: pos.y - 2, z: pos.z - 1 };

    const dim = overworld;

    const firstBlock = dim.getBlock(firstPos);
    const secondBlock = dim.getBlock(secondPos);

    let mainId = null;
    let offId = null;

    // Pick main-hand block
    if (firstBlock && !IGNORED_BLOCKS.has(firstBlock.typeId)) {
      mainId = firstBlock.typeId;
      try {
        firstBlock.setType("minecraft:air");
      } catch {}
    }

    // 30% chance of off-hand block
    if (Math.random() < 0.3) {
      if (secondBlock && !IGNORED_BLOCKS.has(secondBlock.typeId)) {
        offId = secondBlock.typeId;
        try {
          secondBlock.setType("minecraft:air");
        } catch {}
      }
    }

    // Apply items safely
    try {
      if (mainId) {
        entity.runCommand(
          `replaceitem entity @s slot.weapon.mainhand 0 ${mainId}`
        );
      }
      if (offId) {
        entity.runCommand(
          `replaceitem entity @s slot.weapon.offhand 0 ${offId}`
        );
      }
    } catch {}
  }, 1);
});

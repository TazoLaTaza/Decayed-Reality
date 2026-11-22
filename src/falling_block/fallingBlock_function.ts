import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { BlockPermutation } from '@minecraft/server';
import type { Block, Entity, ItemStack } from '@minecraft/server';
import { fallingBlocks } from './fallingBlocksList.js';
import {fallingTerrainChanged} from './terrainChanged.js';
/*
 * There is no need to change anything here
 * the changes are only in the >>> fallingBlocksList.js <<< file
 */
const fallingByIdentifier = new Map(fallingBlocks.map((entry) => [String(entry.identifier), entry] as const));
const fallingByEntity = new Map(fallingBlocks.map((entry) => [String(entry.entity), entry] as const));
type FallingDefinition = (typeof fallingBlocks)[number];

const makeBlockFall = (block: Block, definition: FallingDefinition, fallingEntity: string): void => {
  const location = { ...block.location };
  const original = block.permutation;
  let entity: Entity | undefined;
  block.setPermutation(BlockPermutation.resolve("minecraft:air"));
  try {
    entity = block.dimension.spawnEntity(fallingEntity, {
      x: location.x + 0.5,
      y: location.y,
      z: location.z + 0.5,
    });
    entity.setDynamicProperty("decayed:falling_states", JSON.stringify(original.getAllStates()));
    if (definition.type === "layers" && definition.layerProperty) {
      const state = original.getState(definition.layerState as never);
      if (state !== undefined) {
        countRuntimeOperation("propertyWrites");
        entity.setProperty(definition.layerProperty, state);
      }
    }
  } catch (error) {
    if (entity?.isValid) entity.remove();
    block.setPermutation(original);
    throw error;
  }
  fallingTerrainChanged(block.dimension.id, location);
};

export function checkBlocksToFall(
  block: Block | undefined,
  fallingBlock: string,
  fallingEntity: string,
): void {
  if (!block) return;
  try {
    const below = block.below();
    if (!block.hasTag("isFallingBlock") || !below || !blockList.includes(below.typeId)) return;
  } catch (error) {
    reportCaughtError(
      "falling_block/fallingBlock_function",
      'if (!block.hasTag("isFallingBlock") || !blockList.includes(block.below().typeId)) return; at source line 12',
      error,
    );
    return; // Unloaded chunk or invalid block
  }
  if (block.typeId === `${fallingBlock}`) {
    const above = block.above();
    if (above?.hasTag("isFallingBlock")) {
      const aboveDefinition = fallingByIdentifier.get(above.typeId);
      if (aboveDefinition)
        forceBlocksToFall(above, String(aboveDefinition.identifier), String(aboveDefinition.entity));
    }
    const definition = fallingByIdentifier.get(fallingBlock);
    if (definition) makeBlockFall(block, definition, fallingEntity);
  }
}
export function checkBlocksAroundToFall(block: Block, fallingBlock: string, fallingEntity: string): void {
  try {
    checkBlocksToFall(block.above(), `${fallingBlock}`, `${fallingEntity}`);
  } catch (error) {
    reportCaughtError(
      "falling_block/fallingBlock_function",
      "checkBlocksToFall(block.above(), `${fallingBlock}`, `${fallingEntity}`); at source line 37",
      error,
    );
  }
  try {
    checkBlocksToFall(block.north(), `${fallingBlock}`, `${fallingEntity}`);
  } catch (error) {
    reportCaughtError(
      "falling_block/fallingBlock_function",
      "checkBlocksToFall(block.north(), `${fallingBlock}`, `${fallingEntity}`); at source line 38",
      error,
    );
  }
  try {
    checkBlocksToFall(block.south(), `${fallingBlock}`, `${fallingEntity}`);
  } catch (error) {
    reportCaughtError(
      "falling_block/fallingBlock_function",
      "checkBlocksToFall(block.south(), `${fallingBlock}`, `${fallingEntity}`); at source line 39",
      error,
    );
  }
  try {
    checkBlocksToFall(block.east(), `${fallingBlock}`, `${fallingEntity}`);
  } catch (error) {
    reportCaughtError(
      "falling_block/fallingBlock_function",
      "checkBlocksToFall(block.east(), `${fallingBlock}`, `${fallingEntity}`); at source line 40",
      error,
    );
  }
  try {
    checkBlocksToFall(block.west(), `${fallingBlock}`, `${fallingEntity}`);
  } catch (error) {
    reportCaughtError(
      "falling_block/fallingBlock_function",
      "checkBlocksToFall(block.west(), `${fallingBlock}`, `${fallingEntity}`); at source line 41",
      error,
    );
  }
}
export function forceBlocksToFall(block: Block, fallingBlock: string, fallingEntity: string): void {
  deferTimeout(
    "falling_block/fallingBlock_function",
    "gameplay",
    () => {
      if (block.typeId !== `${fallingBlock}`) return;
      const above = block.above();
      if (above?.hasTag("isFallingBlock")) {
        const aboveDefinition = fallingByIdentifier.get(above.typeId);
        if (aboveDefinition)
          forceBlocksToFall(above, String(aboveDefinition.identifier), String(aboveDefinition.entity));
      }
      const definition = fallingByIdentifier.get(fallingBlock);
      if (definition) makeBlockFall(block, definition, fallingEntity);
    },
    5,
  );
}
export function dropFallingEntity(entity: Entity, item?: ItemStack): void {
  const fallingBlock = fallingByEntity.get(entity.typeId);
  if (!fallingBlock) return;
  try {
    const location = { ...entity.location },
      dimension = entity.dimension;
    if (item !== undefined) {
      if (entity.getDynamicProperty("decayed:falling_drop") === true) {
        entity.remove();
        return;
      }
      entity.setDynamicProperty("decayed:falling_drop", true);
      try {
        dimension.spawnItem(item, { x: location.x, y: location.y + 0.5, z: location.z });
      } catch (error) {
        entity.setDynamicProperty("decayed:falling_drop", undefined);
        throw error;
      }
    }
    if (fallingBlock.particle !== undefined && fallingBlock.particle !== "none") {
      dimension.spawnParticle(`${fallingBlock.particle}`, {
        x: location.x,
        y: location.y + 0.5,
        z: location.z,
      });
    }
    if (fallingBlock.sound !== "none" && fallingBlock.sound !== undefined) {
      const name = typeof fallingBlock.sound === "string" ? fallingBlock.sound : fallingBlock.sound.name;
      const volume = typeof fallingBlock.sound === "string" ? 100 : fallingBlock.sound.volume;
      const pitch = typeof fallingBlock.sound === "string" ? 1 : fallingBlock.sound.pitch;
      entity.runCommand(`playsound ${name} @a ~~~ ${volume} ${pitch}`);
    }
    entity.remove();
  } catch (error) {
    reportCaughtError("falling_block/fallingBlock_function", "drop falling entity", error, {
      cooldownTicks: 40,
      details: { entityId: entity.id },
    });
  }
}
export const blockList = [
  "decayed:withered_vine",
  "decayed:rotted_vine",
  "decayed:withered_flesh_veins",
  "decayed:tormented_flesh_veins",
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
  "minecraft:fire",
  "minecraft:vine",
  "minecraft:glow_lichen",
  "minecraft:deadbush",
  "minecraft:short_grass",
  "minecraft:tall_grass",
  "minecraft:large_fern",
  "minecraft:fern",
  "minecraft:kelp",
  "minecraft:seagrass",
  "minecraft:warped_roots",
  "minecraft:crimson_roots",
  "minecraft:nether_sprouts",
];

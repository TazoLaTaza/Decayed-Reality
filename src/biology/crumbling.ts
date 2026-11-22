import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { BlockPermutation,EquipmentSlot,ItemStack,world } from "@minecraft/server";
import type { Block,Entity,Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { crumblingBlocks } from "./rules.js";
import {NATURAL_COLLAPSE_TYPES} from "../decadence/naturalCollapse.js";
const PAYLOAD = "decayed:cave_payload",
  DONE = "decayed:cave_landed";
const live = new Map<string, Entity>();
world.afterEvents.entityLoad.subscribe(
  profileCallback("biology/crumbling/event:EntityLoadAfterEventSignal", ({ entity }) => {
    if (entity.typeId === "decayed:falling_block" && isCrumblingBlock(entity)) live.set(entity.id, entity);
  }),
);
export const isCrumblingBlock = (entity: Entity): boolean =>
  typeof (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(PAYLOAD)) === "string";
export const spawnCrumblingBlock = (
  block: Block,
  natural = false,
  support?: Block,
  payload?: BlockPermutation,
  release?: Vector3,
): boolean => {
  for (const [id, e] of live) if (!e.isValid) live.delete(id);
  if (
    live.size >= 32 ||
    !world.gameRules.mobGriefing ||
    !(natural ? NATURAL_COLLAPSE_TYPES : crumblingBlocks).has(block.typeId) ||
    (!natural && !(support ?? block.below())?.isAir) ||
    block.isWaterlogged ||
    block.getComponent("minecraft:inventory")
  )
    return false;
  const permutation = block.permutation,
    type = block.typeId,
    states = permutation.getAllStates();
  let entity: Entity | undefined;
  try {
    const target = payload ?? permutation,
      item = new ItemStack(target.type.id);
    if (release) {
      if (!block.dimension.isChunkLoaded(release)) return false;
      const opening = block.dimension.getBlock(release);
      if (
        !opening?.isAir ||
        !opening.below()?.isAir ||
        (Math.abs(release.x - block.x) + Math.abs(release.y - block.y) + Math.abs(release.z - block.z) !==
          1 &&
          !(natural && release.x === block.x && release.z === block.z && release.y === block.y + 2))
      )
        return false;
    }
    entity = block.dimension.spawnEntity(
      "decayed:falling_block",
      { x: (release?.x ?? block.x) + 0.5, y: release?.y ?? block.y, z: (release?.z ?? block.z) + 0.5 },
      { spawnEvent: "cave_blocks" },
    );
    (countRuntimeOperation("dynamicWrites"),
      entity.setDynamicProperty(
        PAYLOAD,
        JSON.stringify({
          type: target.type.id,
          states: target.getAllStates(),
          ...(natural && support && !support.isAir ? { rubble: true } : {}),
        }),
      ));
    (countRuntimeOperation("dynamicWrites"),
      entity.setDynamicProperty("decayed:storm_falling_block_type", target.type.id));
    if (!entity.getComponent("minecraft:equippable")?.setEquipment(EquipmentSlot.Mainhand, item)) {
      if (
        entity.runCommand("replaceitem entity @s slot.weapon.mainhand 0 " + target.type.id).successCount < 1
      )
        throw new Error("Falling payload could not be equipped");
    }
    entity.clearVelocity();
    entity.applyImpulse({ x: 0, y: -0.02, z: 0 });
    if (block.typeId !== type || JSON.stringify(block.permutation.getAllStates()) !== JSON.stringify(states))
      throw new Error("Ceiling changed during conversion");
    block.setType("minecraft:air");
    live.set(entity.id, entity);
    return true;
  } catch (error) {
    if (entity?.isValid) entity.remove();
    reportCaughtError("biology/crumbling", "create ceiling debris before removing source", error);
    return false;
  }
};
export const landCrumblingBlock = (entity: Entity): void => {
  if (!entity.isValid) return;
  try {
    if (entity.hasTag(DONE)) {
      entity.remove();
      return;
    }
    const payload = JSON.parse(
      String((countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(PAYLOAD))),
    );
    if (!crumblingBlocks.has(payload.type) && !NATURAL_COLLAPSE_TYPES.has(payload.type))
      throw new Error("Unknown cave payload");
    const permutation = BlockPermutation.resolve(payload.type, payload.states),
      location = entity.location;
    const base = { x: Math.floor(location.x), y: Math.floor(location.y + 0.05), z: Math.floor(location.z) };
    let placed = false;
    if (world.gameRules.mobGriefing && !payload.rubble)
      for (const dy of [0, 1, -1]) {
        const target =
            (countRuntimeOperation("blockQueries"), entity.dimension.getBlock({ ...base, y: base.y + dy })),
          support = target?.below();
        if (target?.isAir && support && !support.isAir && !support.isLiquid) {
          target.setPermutation(permutation);
          placed = true;
          break;
        }
      }
    if (!placed) entity.dimension.spawnItem(new ItemStack(payload.type), location);
    try {
      entity.dimension.playSound("dig.stone", location, { volume: 0.4, pitch: 0.8 + Math.random() * 0.4 });
      entity.dimension.spawnParticle("decayed:falling_ash", location);
    } catch (error) {
      reportCaughtError("biology/crumbling", "impact feedback", error);
    }
    entity.addTag(DONE);
    live.delete(entity.id);
    entity.remove();
  } catch (error) {
    reportCaughtError("biology/crumbling", "land or drop exact cave payload", error);
  }
};

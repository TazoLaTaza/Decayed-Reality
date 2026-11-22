import {BlockPermutation,ItemStack,system,world} from "@minecraft/server";
import type {Block,Entity,Vector3} from "@minecraft/server";
import {cache} from "./cache.js";
import {CLUSTER_TUNING} from "./clusterConfig.js";
import {createClusterFromBlock} from "./displayEntity.js";
import {beginClusterFall,claimTerrainClusterSpawnBudget,consumeClusterGroup,markClusterActivated} from "./clusterData.js";
import {commitClusterFootprint,prepareClusterFootprint} from "./atomicFootprint.js";
import {crumblingBlocks} from "../biology/rules.js";
import {countRuntimeOperation,profileCallback,setRuntimeGauge} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
const PAYLOAD = "decayed:rumble_payload",
  active = new Map<string, Entity>();
const LANDED = "decayed:rumble_landed";
export const isRumbleBlock = (type: string): boolean =>
  crumblingBlocks.has(type) || type === "minecraft:grass" || type === "minecraft:grass_block";
export const rumbleClusterDiagnostics = () => ({
  active: [...active.values()].filter((e) => e.isValid).length,
  limit: 8,
});
export const expireRumbleCluster = (entity: Entity): boolean => {
  if (
    !entity.hasTag("decayed:rumble_debris") ||
    Number(entity.getDynamicProperty("decayed:rumble_expiry")) >= Date.now()
  )
    return false;
  landRumbleCluster(entity, entity.location);
  return true;
};
export const spawnRumbleCluster = (block: Block, release?: Vector3): boolean => {
  for (const [id, entity] of active) if (!entity.isValid) active.delete(id);
  if (
    !world.gameRules.mobGriefing ||
    active.size >= 8 ||
    cache.clusterEntities.length >= CLUSTER_TUNING.maxActive ||
    !isRumbleBlock(block.typeId) ||
    block.isWaterlogged ||
    block.getComponent("minecraft:inventory")
  )
    return false;
  if (release) {
    const opening = block.dimension.getBlock(release);
    if (!opening?.isAir || !opening.below()?.isAir) return false;
  } else if (!block.below()?.isAir) return false;
  const offsets = [{ x: 0, y: 0, z: 0 }],
    prepared = prepareClusterFootprint(block.dimension, block.location, offsets, 3, false);
  if (
    !prepared?.blocks.length ||
    prepared.blocks.some((b) => !isRumbleBlock(b.typeId) || b.isWaterlogged) ||
    !claimTerrainClusterSpawnBudget()
  )
    return false;
  const payload = prepared.blocks.map((b, i) => ({
      type: b.typeId,
      states: prepared.permutations[i].getAllStates(),
      offset: { x: b.x - block.x, y: b.y - block.y, z: b.z - block.z },
    })),
    p = release ?? block.location;
  try {
    const entity = commitClusterFootprint(
      prepared,
      () => createClusterFromBlock(block, { x: p.x + 0.5, y: p.y + 1, z: p.z + 0.5 }, 1),
      (entity) => {
        entity.addTag("decayed:rumble_debris");
        entity.setDynamicProperty(PAYLOAD, JSON.stringify(payload));
        entity.setDynamicProperty("decayed:rumble_expiry", Date.now() + 30000);
        markClusterActivated(entity);
        beginClusterFall(entity);
        entity.clearVelocity();
        entity.applyImpulse({ x: Math.random() * 0.76 - 0.38, y: -0.08, z: Math.random() * 0.76 - 0.38 });
        active.set(entity.id, entity);
      },
    );
    if (entity) {
      setRuntimeGauge("shake/clusters", "activeEntities", active.size);
      countRuntimeOperation("blockWrites");
      return true;
    }
  } catch (error) {
    reportCaughtError("shake/clusters", "detach small footprint", error);
  }
  return false;
};
export const landRumbleCluster = (entity: Entity, ground: Vector3): boolean => {
  if (!entity.isValid) return false;
  if (entity.hasTag(LANDED)) {
    try {
      consumeClusterGroup(entity);
      active.delete(entity.id);
    } catch (error) {
      reportCaughtError("shake/clusters", "retire landed debris", error);
    }
    return true;
  }
  const raw = entity.getDynamicProperty(PAYLOAD);
  if (typeof raw !== "string") return false;
  try {
    const payload = JSON.parse(raw);
    if (!Array.isArray(payload) || payload.length > 3) throw Error("Invalid rumble payload");
    const placements = payload.map((cell) => {
      if (
        !isRumbleBlock(cell.type) ||
        ![cell.offset?.x, cell.offset?.y, cell.offset?.z].every(
          (value) => Number.isSafeInteger(value) && Math.abs(value) <= 3,
        )
      )
        throw Error("Invalid rumble cell");
      return {
        pos: {
          x: Math.floor(ground.x) + cell.offset.x,
          y: Math.floor(ground.y) + 1 + cell.offset.y,
          z: Math.floor(ground.z) + cell.offset.z,
        },
        type: cell.type,
        permutation: BlockPermutation.resolve(cell.type, cell.states),
      };
    });
    if (placements.some((cell) => !entity.dimension.isChunkLoaded(cell.pos))) return false;
    entity.addTag(LANDED);
    for (const cell of placements) {
      const block = entity.dimension.getBlock(cell.pos),
        support = block?.below();
      if (world.gameRules.mobGriefing && block?.isAir && support && !support.isAir && !support.isLiquid) {
        countRuntimeOperation("blockWrites");
        block.setPermutation(cell.permutation);
      } else entity.dimension.spawnItem(new ItemStack(cell.type), { ...ground, y: ground.y + 1 });
    }
    entity.dimension.playSound("dig.stone", ground, { volume: 0.6, pitch: 0.8 });
    entity.dimension.spawnParticle("decayed:falling_ash", { ...ground, y: ground.y + 1 });
    return true;
  } catch (error) {
    entity.addTag(LANDED);
    reportCaughtError("shake/clusters", "land small footprint", error);
    return true;
  } finally {
    if (entity.isValid && entity.hasTag(LANDED))
      try {
        consumeClusterGroup(entity);
        active.delete(entity.id);
      } catch (error) {
        reportCaughtError("shake/clusters", "retire landed debris", error);
      }
  }
};
world.afterEvents.entityLoad.subscribe(
  profileCallback("shake/clusters/load", ({ entity }) => {
    if (entity.typeId !== "decayed:cluster" || typeof entity.getDynamicProperty(PAYLOAD) !== "string") return;
    if (Number(entity.getDynamicProperty("decayed:rumble_expiry")) < Date.now()) {
      landRumbleCluster(entity, entity.location);
      return;
    }
    active.set(entity.id, entity);
    markClusterActivated(entity);
    beginClusterFall(entity);
  }),
);

// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { countRuntimeOperation, setRuntimeGauge } from "../core/RuntimePerformance.js";
import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { getSchedulerHealth, scheduleInterval, scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { logDiagnostic, reportCaughtError } from "../core/diagnostics.js";
import { world, system, BlockPermutation, ItemStack } from '@minecraft/server';
import type { Block, Dimension, Vector3 } from '@minecraft/server';
import { fallingBlocks } from './fallingBlocksList.js';
import { checkBlocksToFall, forceBlocksToFall, dropFallingEntity, blockList } from './fallingBlock_function.js';
import { FALLING_EXPLOSION_STATS } from './explosionDiagnostics.js';
import {onFallingTerrainChanged,fallingTerrainChanged} from './terrainChanged.js';
export { FALLING_EXPLOSION_STATS } from "./explosionDiagnostics.js";
const fallingByIdentifier = new Map(fallingBlocks.map((entry) => [String(entry.identifier), entry] as const));
const AROUND_OFFSETS: readonly Vector3[] = [
  { x: 0, y: 1, z: 0 },
  { x: 0, y: 0, z: -1 },
  { x: 0, y: 0, z: 1 },
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
];
const EXPLOSION_QUEUE_LIMIT = 4096;
type PendingExplosionBlock = { dimension: Dimension; location: Vector3; key: string; storm: boolean };
const pendingExplosionBlocks: PendingExplosionBlock[] = [];
const pendingExplosionKeys = new Set<string>();
const recentStormKeys = new Map<string, number>();
let explosionQueueCursor = 0,
  lastDropWarningTick = -200,
  stormIntakeTick = -1,
  stormIntake = 0;
const fallingBudget = () => {
  const pressure = getSchedulerHealth().pressure;
  return pressure >= 2 ? 1 : pressure === 1 ? 4 : 8;
};

const definitionFor = (block: Block | undefined) =>
  block ? fallingByIdentifier.get(block.typeId) : undefined;
const checkFallingBlock = (block: Block | undefined): void => {
  if (!block) return;
  const definition = definitionFor(block);
  if (!definition) return;
  checkBlocksToFall(block, String(definition.identifier), String(definition.entity));
};
const blockKey = (dimension: Dimension, location: Vector3): string =>
  `${dimension.id}:${Math.floor(location.x)},${Math.floor(location.y)},${Math.floor(location.z)}`;
const enqueueExplosionBlock = (block: Block, storm: boolean): boolean => {
  try {
    const dimension = block.dimension,
      location = { x: Math.floor(block.x), y: Math.floor(block.y), z: Math.floor(block.z) },
      key = blockKey(dimension, location);
    if (pendingExplosionKeys.has(key) || (storm && (recentStormKeys.get(key) ?? -1) >= system.currentTick)) {
      FALLING_EXPLOSION_STATS.duplicates++;
      return false;
    }
    if (
      (storm && (stormIntake >= fallingBudget() || FALLING_EXPLOSION_STATS.stormPending >= 256)) ||
      pendingExplosionBlocks.length - explosionQueueCursor >= EXPLOSION_QUEUE_LIMIT
    ) {
      FALLING_EXPLOSION_STATS.dropped++;
      if (storm) FALLING_EXPLOSION_STATS.stormDropped++;
      if (system.currentTick - lastDropWarningTick >= 100) {
        lastDropWarningTick = system.currentTick;
        logDiagnostic("FallingBlocks", "warn", "explosion work limited", FALLING_EXPLOSION_STATS);
      }
      return false;
    }
    pendingExplosionKeys.add(key);
    pendingExplosionBlocks.push({ dimension, location, key, storm });
    FALLING_EXPLOSION_STATS.added++;
    FALLING_EXPLOSION_STATS.pending = pendingExplosionBlocks.length - explosionQueueCursor;
    FALLING_EXPLOSION_STATS.peak = Math.max(FALLING_EXPLOSION_STATS.peak, FALLING_EXPLOSION_STATS.pending);
    if (storm) {
      stormIntake++;
      FALLING_EXPLOSION_STATS.stormAdded++;
      FALLING_EXPLOSION_STATS.stormPending++;
      FALLING_EXPLOSION_STATS.stormPeak = Math.max(
        FALLING_EXPLOSION_STATS.stormPeak,
        FALLING_EXPLOSION_STATS.stormPending,
      );
      recentStormKeys.set(key, system.currentTick + 20);
    }
    return true;
  } catch (error) {
    reportCaughtError("falling_block/startFalling", "snapshot impacted explosion block", error, {
      cooldownTicks: 100,
    });
  }
  return false;
};
const processAround = (dimension: Dimension, location: Vector3): void => {
  for (const offset of AROUND_OFFSETS)
    try {
      checkFallingBlock(
        (countRuntimeOperation("blockQueries"),
        dimension.getBlock({ x: location.x + offset.x, y: location.y + offset.y, z: location.z + offset.z })),
      );
    } catch (error) {
      reportCaughtError("falling_block/startFalling", "process queued explosion neighbor", error, {
        cooldownTicks: 100,
      });
    }
};
onFallingTerrainChanged((id, point) => {
  const dimension = world.getDimension(id);
  for (const dy of [0, 1])
    enqueueExplosionBlock({ dimension, x: point.x, y: point.y + dy, z: point.z } as Block, false);
});
world.afterEvents.playerPlaceBlock.subscribe(
  profileCallback("falling_block/placement-neighbors", ({ block }) =>
    processAround(block.dimension, block.location),
  ),
);
const processExplosionQueue = (): void => {
  const at = Date.now(),
    budget = fallingBudget();
  for (const [key, until] of recentStormKeys) if (until < system.currentTick) recentStormKeys.delete(key);
  for (
    let processed = 0;
    processed < budget && explosionQueueCursor < pendingExplosionBlocks.length;
    processed++
  ) {
    const pending = pendingExplosionBlocks[explosionQueueCursor++];
    pendingExplosionKeys.delete(pending.key);
    if (pending.storm) {
      FALLING_EXPLOSION_STATS.stormPending--;
      FALLING_EXPLOSION_STATS.stormProcessed++;
    }
    FALLING_EXPLOSION_STATS.processed++;
    try {
      checkFallingBlock(
        (countRuntimeOperation("blockQueries"), pending.dimension.getBlock(pending.location)),
      );
    } catch (error) {
      reportCaughtError("falling_block/startFalling", "process queued falling block", error, {
        cooldownTicks: 100,
      });
    }
  }
  if (explosionQueueCursor >= pendingExplosionBlocks.length) {
    pendingExplosionBlocks.length = 0;
    explosionQueueCursor = 0;
  } else if (explosionQueueCursor >= 512 && explosionQueueCursor * 2 >= pendingExplosionBlocks.length) {
    pendingExplosionBlocks.splice(0, explosionQueueCursor);
    explosionQueueCursor = 0;
  }
  FALLING_EXPLOSION_STATS.pending = pendingExplosionBlocks.length - explosionQueueCursor;
  setRuntimeGauge("falling_block/explosion-queue", "queueDepth", FALLING_EXPLOSION_STATS.pending);
  setRuntimeGauge("falling_block/explosion-queue/storm", "queueDepth", FALLING_EXPLOSION_STATS.stormPending);
  FALLING_EXPLOSION_STATS.workerMs = Date.now() - at;
  FALLING_EXPLOSION_STATS.peakWorkerMs = Math.max(
    FALLING_EXPLOSION_STATS.peakWorkerMs,
    FALLING_EXPLOSION_STATS.workerMs,
  );
};

// Queue surviving registered neighbors; recheck support when the worker drains.
scheduleInterval("falling_block/explosion-queue", "gameplay", processExplosionQueue, 1, 68);

system.beforeEvents.startup.subscribe(
  profileCallback("falling_block/startFalling/event:StartupBeforeEventSignal", (initEvent) => {
    initEvent.blockComponentRegistry.registerCustomComponent(
      "falling_block:custom_component",
      profileBlockComponent("falling_block/startFalling/block:falling_block:custom_component", {
        onPlace: ({ block }) => fallingTerrainChanged(block.dimension.id, block.location),
        beforeOnPlayerPlace: (e) => {
          const { block } = e;
          if (block.typeId === "minecraft:water") {
            deferNextTick("falling_block/startFalling", "gameplay", () => {
              const fallingBlock = definitionFor(block);
              if (fallingBlock?.type == "concrete_powder") {
                if (fallingBlock.inWaterBlock !== undefined) {
                  block.setPermutation(BlockPermutation.resolve(`${fallingBlock.inWaterBlock}`));
                } else {
                  checkBlocksToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
                }
              }
            });
          }
          deferNextTick("falling_block/startFalling", "gameplay", () => {
            const fallingBlock = definitionFor(block);
            if (fallingBlock) {
              if (fallingBlock.type == "layers" && block.below().typeId === block.typeId) {
                const layerState = block.below().permutation.getState(`${fallingBlock.layerState}`);
                if (layerState + 1 < fallingBlock.maxLayers) {
                  forceBlocksToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
                }
              } else {
                checkBlocksToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
              }
            }
          });
        },
      }),
    );
  }),
);
world.afterEvents.playerBreakBlock.subscribe(
  profileCallback("falling_block/startFalling/event:PlayerBreakBlockAfterEventSignal", ({ block }) => {
    try {
      checkFallingBlock(block.above());
      checkFallingBlock(block.above(2));
    } catch (error) {
      reportCaughtError("falling_block/startFalling", "check blocks above player break", error);
    }
  }),
);
world.afterEvents.explosion.subscribe(
  profileCallback("falling_block/startFalling/event:ExplosionAfterEventSignal", (data) => {
    const at = Date.now();
    try {
      const blocks = data.getImpactedBlocks(),
        storm = data.source?.typeId === "decayed:storm_explosion",
        scanLimit = storm ? 64 : 256,
        limit = storm ? 8 : 128;
      if (stormIntakeTick !== system.currentTick) {
        stormIntakeTick = system.currentTick;
        stormIntake = 0;
      }
      FALLING_EXPLOSION_STATS.affected += blocks.length;
      const scannedBefore = FALLING_EXPLOSION_STATS.scanned;
      let added = 0;
      for (let i = 0, count = Math.min(blocks.length, scanLimit); i < count && added < limit; i++) {
        if (storm && stormIntake >= fallingBudget()) break;
        const block = blocks[Math.floor((i * blocks.length) / count)];
        FALLING_EXPLOSION_STATS.scanned++;
        for (const offset of AROUND_OFFSETS) {
          let candidate: Block | undefined;
          try {
            candidate =
              (countRuntimeOperation("blockQueries"),
              block.dimension.getBlock({
                x: block.x + offset.x,
                y: block.y + offset.y,
                z: block.z + offset.z,
              }));
          } catch (error) {
            reportCaughtError("falling_block/startFalling", "read explosion neighbor", error, {
              cooldownTicks: 100,
            });
            continue;
          }
          if (!definitionFor(candidate)) continue;
          FALLING_EXPLOSION_STATS.relevant++;
          if (enqueueExplosionBlock(candidate!, storm)) added++;
          if (added >= limit || (storm && stormIntake >= fallingBudget())) break;
        }
      }
      FALLING_EXPLOSION_STATS.sampledOut += blocks.length - (FALLING_EXPLOSION_STATS.scanned - scannedBefore);
      if (storm && stormIntake >= fallingBudget()) FALLING_EXPLOSION_STATS.stormLimitedEvents++;
    } catch (error) {
      reportCaughtError("falling_block/startFalling", "queue explosion blocks", error, {
        level: "error",
        cooldownTicks: 40,
      });
    }
    FALLING_EXPLOSION_STATS.scanMs = Date.now() - at;
    FALLING_EXPLOSION_STATS.peakScanMs = Math.max(
      FALLING_EXPLOSION_STATS.peakScanMs,
      FALLING_EXPLOSION_STATS.scanMs,
    );
  }),
);
world.afterEvents.pistonActivate.subscribe(
  profileCallback("falling_block/startFalling/event:PistonActivateAfterEventSignal", ({ piston, block }) => {
    const locations = piston.getAttachedBlocksLocations().map((loc) => ({ x: loc.x, y: loc.y, z: loc.z }));
    const facingDirection = piston.block.permutation.getState("facing_direction");
    deferTimeout(
      "falling_block/startFalling",
      "gameplay",
      () => {
        for (const loc of locations) processAround(block.dimension, loc);
        if (facingDirection == 1) {
          const fBlock =
            (countRuntimeOperation("blockQueries"),
            piston.block.dimension.getBlock(piston.block.offset({ x: 0, y: 1, z: 0 })));
          if (fBlock) processAround(block.dimension, fBlock.location);
        }
      },
      7,
    );
  }),
);
system.afterEvents.scriptEventReceive.subscribe(
  profileCallback(
    "falling_block/startFalling/event:ScriptEventCommandMessageAfterEventSignal",
    ({ id, message, sourceEntity: entity }) => {
      if (id === "id:turnIntoBlock") {
        if (!entity?.isValid) return;
        if (entity.getDynamicProperty("decayed:falling_settled") === true) {
          entity.remove();
          return;
        }
        const block =
          (countRuntimeOperation("blockQueries"),
          entity.dimension.getBlock({ ...entity.location, y: entity.location.y + 0.01 }));
        fallingBlocks.forEach((fallingBlock) => {
          if (entity.typeId !== `${fallingBlock.entity}`) return;
          let item = undefined;
          if (fallingBlock.item !== undefined && `${fallingBlock.item}` !== "minecraft:air") {
            item = new ItemStack(`${fallingBlock.item}`);
          }
          if (fallingBlock.type == "concrete_powder") {
            if (entity.isInWater) {
              if (blockList.includes(block?.typeId)) {
                block.setPermutation(BlockPermutation.resolve(`${fallingBlock.inWaterBlock}`));
                entity.remove();
              } else {
                dropFallingEntity(entity, item);
              }
            } else {
              if (blockList.includes(block?.typeId)) {
                block.setPermutation(BlockPermutation.resolve(`${fallingBlock.identifier}`));
                entity.remove();
              } else {
                dropFallingEntity(entity, item);
              }
            }
          } // concrete_powder
          else if (fallingBlock.type == "layers") {
            const layerProperty = 1 + entity.getProperty(`${fallingBlock.layerProperty}`);
            const layerState = 1 + block.permutation.getState(`${fallingBlock.layerState}`);
            const sum = layerState + layerProperty;
            let remaining = sum - 1 <= fallingBlock.maxLayers ? 0 : sum - fallingBlock.maxLayers;
            remaining = remaining < 0 ? remaining * -1 : remaining;
            if (
              (block.typeId !== `${fallingBlock.identifier}` && blockList.includes(block?.typeId)) ||
              block.hasTag("minecraft:crop")
            ) {
              block.setPermutation(
                BlockPermutation.resolve(`${fallingBlock.identifier}`).withState(
                  `${fallingBlock.layerState}`,
                  layerProperty - 1,
                ),
              );
              entity.remove();
            } else if (block.typeId === `${fallingBlock.identifier}`) {
              if (sum - 1 < fallingBlock.maxLayers) {
                block.setPermutation(block.permutation.withState(`${fallingBlock.layerState}`, sum - 1));
                entity.remove();
              } else {
                const aboveBlock =
                  (countRuntimeOperation("blockQueries"), block.dimension.getBlock(block.above()));
                block.setPermutation(
                  block.permutation.withState(`${fallingBlock.layerState}`, fallingBlock.maxLayers - 1),
                );
                aboveBlock.setPermutation(
                  BlockPermutation.resolve(`${fallingBlock.identifier}`).withState(
                    `${fallingBlock.layerState}`,
                    remaining <= 1 ? 0 : remaining - 1,
                  ),
                );
                entity.remove();
              }
            } else {
              dropFallingEntity(entity, item);
            }
            return;
          } // layers
          else {
            if (blockList.includes(block?.typeId) || block.hasTag("minecraft:crop")) {
              const saved = entity.getDynamicProperty("decayed:falling_states"),
                states = typeof saved === "string" ? JSON.parse(saved) : {};
              entity.setDynamicProperty("decayed:falling_settled", true);
              try {
                block.setPermutation(BlockPermutation.resolve(`${fallingBlock.identifier}`, states));
              } catch (error) {
                entity.setDynamicProperty("decayed:falling_settled", undefined);
                throw error;
              }
              entity.remove();
            } else {
              dropFallingEntity(entity, item);
            }
          } // default
        });
      }
    },
  ),
);

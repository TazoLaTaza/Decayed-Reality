import {
  BlockPermutation,
  Direction,
  EntityComponentTypes,
  GameMode,
  ItemStack,
  LiquidType,
  system,
  world,
} from "@minecraft/server";
import type { Block, Dimension, Entity, Player, Vector3 } from "@minecraft/server";
import {
  fluidAt,
  findFluidSourceInView,
  notifyFluids,
  pickupFluidSource,
  placeFluidSource,
  startJavaFluids,
} from "../fluids/fluid_bedrock.js";
import { FLUID_DEFS, FLUID_NS, FLUID_STATES, WASHABLE } from "../fluids/fluids.gen.js";
import { state, withState } from "../content/blockState.js";
import { countRuntimeOperation, profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import {scheduleNextTick} from "../core/Scheduler.js";

const SCOPE = "content/fluids";
const CAULDRON_LEVEL_STATE = "decayed:level";
const CAULDRON_MAX_LEVEL = 3;
const CAULDRON_COOLDOWN_TICKS = 5;
const BUCKET_REACH = 6;

interface CauldronConfig {
  block: string;
  bucketId: string;
}

const BUCKET_TO_FLUID: Readonly<Record<string, string>> = {
  "decayed:stormed_blood_bucket": "decayed:stormed_blood",
  "decayed:liquified_decadence_bucket": "decayed:liquified_decadence",
  "decayed:concentrated_decay_bucket": "decayed:concentrated_decay",
  "decayed:stormed_stomach_acid_bucket": "decayed:stormed_stomach_acid",
};

const FLUID_TO_BUCKET: Readonly<Record<string, string>> = {
  "decayed:stormed_blood": "decayed:stormed_blood_bucket",
  "decayed:liquified_decadence": "decayed:liquified_decadence_bucket",
  "decayed:concentrated_decay": "decayed:concentrated_decay_bucket",
  "decayed:stormed_stomach_acid": "decayed:stormed_stomach_acid_bucket",
};

const CAULDRON_STORMED_BLOOD: CauldronConfig = {
  block: "decayed:stormed_blood_cauldron",
  bucketId: "decayed:stormed_blood_bucket",
};
const CAULDRON_LIQUIFIED_DECADENCE: CauldronConfig = {
  block: "decayed:liquified_decadence_cauldron",
  bucketId: "decayed:liquified_decadence_bucket",
};
const CAULDRON_STOMACH_ACID: CauldronConfig = {
  block: "decayed:stormed_stomach_acid_cauldron",
  bucketId: "decayed:stormed_stomach_acid_bucket",
};

const CAULDRON_BY_BUCKET: Readonly<Record<string, CauldronConfig>> = {
  "decayed:stormed_blood_bucket": CAULDRON_STORMED_BLOOD,
  "decayed:liquified_decadence_bucket": CAULDRON_LIQUIFIED_DECADENCE,
  "decayed:concentrated_decay_bucket": CAULDRON_LIQUIFIED_DECADENCE,
  "decayed:stormed_stomach_acid_bucket": CAULDRON_STOMACH_ACID,
};

const CAULDRON_BY_BLOCK: Readonly<Record<string, CauldronConfig>> = {
  [CAULDRON_STORMED_BLOOD.block]: CAULDRON_STORMED_BLOOD,
  [CAULDRON_LIQUIFIED_DECADENCE.block]: CAULDRON_LIQUIFIED_DECADENCE,
  [CAULDRON_STOMACH_ACID.block]: CAULDRON_STOMACH_ACID,
};

const VANILLA_LIQUIDS = new Set([
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
]);

const FACE_OFFSETS: Readonly<Record<Direction, Vector3>> = {
  [Direction.Up]: { x: 0, y: 1, z: 0 },
  [Direction.Down]: { x: 0, y: -1, z: 0 },
  [Direction.North]: { x: 0, y: 0, z: -1 },
  [Direction.South]: { x: 0, y: 0, z: 1 },
  [Direction.West]: { x: -1, y: 0, z: 0 },
  [Direction.East]: { x: 1, y: 0, z: 0 },
};

const WASHABLE_SET = new Set<string>(WASHABLE);
const cauldronCooldowns = new Map<string, number>();
const blockInteractTicks = new Map<string, number>();
const lastBucketTicks = new Map<string, number>();

// Must run synchronously at module top-level so startJavaFluids subscribes system.beforeEvents.startup.
startJavaFluids({
  ns: FLUID_NS,
  states: FLUID_STATES,
  defs: FLUID_DEFS,
  washable: WASHABLE,
  isWashable: (block: Block): boolean => {
    try {
      return block.hasComponent("minecraft:replaceable");
    } catch {
      return false;
    }
  },
});

const isCustomCauldron = (typeId: string): boolean => Object.prototype.hasOwnProperty.call(CAULDRON_BY_BLOCK, typeId);
const isCustomFluid = (fluidId: string): boolean => Object.prototype.hasOwnProperty.call(FLUID_TO_BUCKET, fluidId);

const isFluidSurfaceEntity = (entity: Entity): boolean => {
  if (entity.typeId.startsWith("decayed:fluid_")) return true;
  try {
    return entity.matches({ families: ["fluid_surface"] });
  } catch {
    return false;
  }
};

const safeState = (permutation: BlockPermutation, key: string): boolean | number | string | undefined => {
  try {
    return state(permutation, key);
  } catch {
    return undefined;
  }
};

const safeIntState = (permutation: BlockPermutation, key: string): number => {
  const value = Number(safeState(permutation, key) ?? 0);
  return Number.isFinite(value) ? value : 0;
};

const center = (loc: Vector3): Vector3 => ({ x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 });

const offsetByFace = (loc: Vector3, face: Direction): Vector3 => {
  const offset = FACE_OFFSETS[face] ?? FACE_OFFSETS[Direction.Up];
  return { x: loc.x + offset.x, y: loc.y + offset.y, z: loc.z + offset.z };
};

const readBlockSafe = (dimension: Dimension, loc: Vector3): Block | undefined => {
  if (loc.y < dimension.heightRange.min || loc.y >= dimension.heightRange.max) return undefined;
  try {
    if (!dimension.isChunkLoaded(loc)) return undefined;
    countRuntimeOperation("blockQueries");
    return dimension.getBlock(loc);
  } catch {
    return undefined;
  }
};

const getHeldItem = (player: Player, expectedSlot = player.selectedSlotIndex) => {
  if (!player.isValid || player.selectedSlotIndex !== expectedSlot) return undefined;
  const inventory = player.getComponent(EntityComponentTypes.Inventory);
  return inventory?.container?.getItem(expectedSlot);
};

const exchangeSelectedItem = (
  player: Player,
  consumeTypeId: string,
  giveTypeId: string,
  expectedSlot = player.selectedSlotIndex
): boolean => {
  if (!player.isValid) return false;
  if (player.getGameMode() === GameMode.Creative) return true;
  if (player.selectedSlotIndex !== expectedSlot) return false;

  const container = player.getComponent(EntityComponentTypes.Inventory)?.container;
  if (!container) return false;

  const item = container.getItem(expectedSlot);
  if (!item || item.typeId !== consumeTypeId) return false;

  if (item.amount === 1) {
    container.setItem(expectedSlot, new ItemStack(giveTypeId, 1));
  } else {
    item.amount -= 1;
    container.setItem(expectedSlot, item);
    const leftover = container.addItem(new ItemStack(giveTypeId, 1));
    if (leftover) {
      player.dimension.spawnItem(leftover, player.location);
    }
  }
  return true;
};

const canFluidReplaceBlock = (dimension: Dimension, loc: Vector3, fluidId: string): boolean => {
  const block = readBlockSafe(dimension, loc);
  if (!block) return false;
  if (block.isAir) return true;

  const id = block.typeId;
  if (VANILLA_LIQUIDS.has(id)) return true;

  const fs = fluidAt(dimension, loc);
  if (fs) {
    return fs.type === fluidId && !fs.source;
  }

  if (WASHABLE_SET.has(id)) return true;
  try {
    if (block.hasComponent("minecraft:replaceable")) return true;
  } catch {
    /* ignore */
  }
  try {
    if (block.canBeDestroyedByLiquidSpread(LiquidType.Water)) return true;
    if (block.liquidSpreadCausesSpawn(LiquidType.Water)) return true;
  } catch {
    /* ignore */
  }
  return false;
};

const resolvePourTarget = (dimension: Dimension, hitLoc: Vector3, face: Direction, fluidId: string): Vector3 | undefined => {
  if (canFluidReplaceBlock(dimension, hitLoc, fluidId)) return { ...hitLoc };
  const adjacent = offsetByFace(hitLoc, face);
  return canFluidReplaceBlock(dimension, adjacent, fluidId) ? adjacent : undefined;
};

const hasCloserVanillaLiquid = (player: Player, targetLoc: Vector3): boolean => {
  try {
    const hit = player.getBlockFromViewDirection({
      maxDistance: BUCKET_REACH,
      includeLiquidBlocks: true,
      includePassableBlocks: false,
    });
    if (!hit || !VANILLA_LIQUIDS.has(hit.block.typeId)) return false;
    const eye = player.getHeadLocation();
    const hc = center(hit.block.location);
    const tc = center(targetLoc);
    const hitDistSq = (hc.x - eye.x) ** 2 + (hc.y - eye.y) ** 2 + (hc.z - eye.z) ** 2;
    const targetDistSq = (tc.x - eye.x) ** 2 + (tc.y - eye.y) ** 2 + (tc.z - eye.z) ** 2;
    return hitDistSq < targetDistSq;
  } catch {
    return false;
  }
};

const resolveCustomSourceInView = (player: Player, clickedBlock?: Block): Vector3 | undefined => {
  if (clickedBlock) {
    const direct = fluidAt(clickedBlock.dimension, clickedBlock.location);
    if (direct && isCustomFluid(direct.type) && direct.source) {
      return { ...clickedBlock.location };
    }
  }
  const viewed = findFluidSourceInView(player, BUCKET_REACH);
  if (!viewed) return undefined;
  const fs = fluidAt(player.dimension, viewed);
  if (!fs || !isCustomFluid(fs.type) || !fs.source) return undefined;
  if (hasCloserVanillaLiquid(player, viewed)) return undefined;
  return viewed;
};

const queueWorldPour = (
  player: Player,
  dimension: Dimension,
  slot: number,
  bucketId: string,
  fluidId: string,
  targetLoc: Vector3
): void => {
  const loc = { ...targetLoc };
  scheduleNextTick(`${SCOPE}/pour`,"gameplay",() => {
    try {
      if (!player.isValid || player.dimension.id !== dimension.id) return;
      const mode = player.getGameMode();
      if (mode === GameMode.Adventure || mode === GameMode.Spectator) return;
      if (getHeldItem(player, slot)?.typeId !== bucketId) return;
      if (!canFluidReplaceBlock(dimension, loc, fluidId)) return;

      const block = readBlockSafe(dimension, loc);
      const existingFs = fluidAt(dimension, loc);
      if (block && !block.isAir && !existingFs) {
        try {
          dimension.runCommand(`setblock ${loc.x} ${loc.y} ${loc.z} air destroy`);
        } catch {
          /* ignore */
        }
      }

      let placed = placeFluidSource(dimension, loc, fluidId);
      if (!placed && fluidId === "decayed:concentrated_decay") {
        placed = placeFluidSource(dimension, loc, "decayed:liquified_decadence");
      }
      if (!placed) {
        notifyFluids(dimension, loc);
        return;
      }

      if (mode !== GameMode.Creative) {
        exchangeSelectedItem(player, bucketId, "minecraft:bucket", slot);
      }
      try {
        dimension.playSound("bucket.empty_water", center(loc));
      } catch {
        /* ignore */
      }
    } catch (error) {
      reportCaughtError(SCOPE, "pour fluid bucket", error);
    }
  });
};

const queueWorldPickup = (player: Player, dimension: Dimension, slot: number, srcLoc: Vector3): void => {
  const loc = { ...srcLoc };
  scheduleNextTick(`${SCOPE}/pickup`,"gameplay",() => {
    try {
      if (!player.isValid || player.dimension.id !== dimension.id) return;
      const mode = player.getGameMode();
      if (mode === GameMode.Adventure || mode === GameMode.Spectator) return;
      if (getHeldItem(player, slot)?.typeId !== "minecraft:bucket") return;

      const pickedFluid = pickupFluidSource(dimension, loc);
      if (!pickedFluid) return;

      const bucketId = FLUID_TO_BUCKET[pickedFluid];
      if (!bucketId) return;

      if (mode !== GameMode.Creative) {
        exchangeSelectedItem(player, "minecraft:bucket", bucketId, slot);
      }
      try {
        dimension.playSound("bucket.fill_water", center(loc));
      } catch {
        /* ignore */
      }
    } catch (error) {
      reportCaughtError(SCOPE, "pickup fluid source", error);
    }
  });
};

const queueCustomCauldronMutation = (
  player: Player,
  block: Block,
  cauldronCfg: CauldronConfig,
  slot: number,
  heldTypeId: string,
  action: "scoop" | "topoff"
): void => {
  const dimension = block.dimension;
  const loc = { ...block.location };
  scheduleNextTick(`${SCOPE}/cauldron`,"gameplay",() => {
    try {
      if (!player.isValid || player.dimension.id !== dimension.id) return;
      if (player.getGameMode() === GameMode.Spectator) return;
      const liveBlock = readBlockSafe(dimension, loc);
      if (!liveBlock || liveBlock.typeId !== cauldronCfg.block) return;

      const level = safeIntState(liveBlock.permutation, CAULDRON_LEVEL_STATE);
      if (action === "scoop") {
        if (level !== CAULDRON_MAX_LEVEL) return;
        if (!exchangeSelectedItem(player, "minecraft:bucket", cauldronCfg.bucketId, slot)) return;
        liveBlock.setType("minecraft:cauldron");
        try {
          dimension.playSound("bucket.fill_water", center(loc));
        } catch {
          /* ignore */
        }
        return;
      }

      if (level <= 0 || level >= CAULDRON_MAX_LEVEL) return;
      if (!exchangeSelectedItem(player, heldTypeId, "minecraft:bucket", slot)) return;
      liveBlock.setPermutation(withState(BlockPermutation.resolve(cauldronCfg.block), CAULDRON_LEVEL_STATE, CAULDRON_MAX_LEVEL));
      try {
        dimension.playSound("cauldron.fillwater", center(loc));
      } catch {
        /* ignore */
      }
    } catch (error) {
      reportCaughtError(SCOPE, `custom cauldron ${action}`, error);
    }
  });
};

const handleCustomCauldronInteract = (player: Player, block: Block): void => {
  if (!player.isValid || !block.isValid) return;
  if (player.getGameMode() === GameMode.Spectator) return;

  const cauldronCfg = CAULDRON_BY_BLOCK[block.typeId];
  if (!cauldronCfg) return;

  const tick = system.currentTick;
  if (tick - (cauldronCooldowns.get(player.id) ?? -999) < CAULDRON_COOLDOWN_TICKS) return;

  const slot = player.selectedSlotIndex;
  const held = getHeldItem(player, slot);
  if (!held) return;

  const level = safeIntState(block.permutation, CAULDRON_LEVEL_STATE);
  if (held.typeId === "minecraft:bucket") {
    if (level !== CAULDRON_MAX_LEVEL) return;
    cauldronCooldowns.set(player.id, tick);
    queueCustomCauldronMutation(player, block, cauldronCfg, slot, held.typeId, "scoop");
    return;
  }

  const bucketCauldron = CAULDRON_BY_BUCKET[held.typeId];
  if (bucketCauldron?.block === cauldronCfg.block && level > 0 && level < CAULDRON_MAX_LEVEL) {
    cauldronCooldowns.set(player.id, tick);
    queueCustomCauldronMutation(player, block, cauldronCfg, slot, held.typeId, "topoff");
  }
};

// Custom cauldrons use onPlayerInteract so native first-person hand/item swing plays;
// itemComponentRegistry binds decayed:fluid_bucket without warnings while beforeEvents manage pours.
system.beforeEvents.startup.subscribe(
  profileCallback(`${SCOPE}/startup`, ({ blockComponentRegistry, itemComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent(
      "decayed:fluid_cauldron",
      profileBlockComponent(`${SCOPE}/cauldron`, {
        onPlayerInteract({ player, block }) {
          if (!player) return;
          handleCustomCauldronInteract(player, block);
        },
      })
    );
    itemComponentRegistry.registerCustomComponent("decayed:fluid_bucket", {});
  })
);

world.beforeEvents.playerInteractWithEntity.subscribe(
  profileCallback(`${SCOPE}/entity-interact`, (event) => {
    if (!isFluidSurfaceEntity(event.target)) {
      blockInteractTicks.set(event.player.id, system.currentTick);
    }
  })
);

world.beforeEvents.playerInteractWithBlock.subscribe(
  profileCallback(`${SCOPE}/interact`, (event) => {
    const itemId = event.itemStack?.typeId;
    if (!itemId) return;
    const isOurBucket = Object.prototype.hasOwnProperty.call(BUCKET_TO_FLUID, itemId);
    const isEmptyBucket = itemId === "minecraft:bucket";
    if (!isOurBucket && !isEmptyBucket) return;

    const player = event.player;
    const tick = system.currentTick;
    blockInteractTicks.set(player.id, tick);

    // Never cancel beforeEvents on custom cauldrons so onPlayerInteract drives native client swing.
    if (isCustomCauldron(event.block.typeId)) return;

    if (event.block.typeId === "minecraft:cauldron") {
      if (isOurBucket) {
        const fillLevel = safeIntState(event.block.permutation, "fill_level");
        const cauldronCfg = CAULDRON_BY_BUCKET[itemId];
        if (fillLevel === 0 && cauldronCfg) {
          if (player.getGameMode() === GameMode.Spectator) return;
          event.cancel = true;
          if (tick - (cauldronCooldowns.get(player.id) ?? -999) < CAULDRON_COOLDOWN_TICKS) return;
          cauldronCooldowns.set(player.id, tick);

          const dimension = event.block.dimension;
          const loc = { ...event.block.location };
          const slot = player.selectedSlotIndex;
          scheduleNextTick(`${SCOPE}/fill-cauldron`,"gameplay",() => {
            try {
              if (!player.isValid || player.dimension.id !== dimension.id) return;
              if (player.getGameMode() === GameMode.Spectator) return;
              const liveBlock = readBlockSafe(dimension, loc);
              if (!liveBlock || liveBlock.typeId !== "minecraft:cauldron") return;
              if (safeIntState(liveBlock.permutation, "fill_level") !== 0) return;
              if (!exchangeSelectedItem(player, itemId, "minecraft:bucket", slot)) return;
              liveBlock.setPermutation(withState(BlockPermutation.resolve(cauldronCfg.block), CAULDRON_LEVEL_STATE, CAULDRON_MAX_LEVEL));
              try {
                dimension.playSound("cauldron.fillwater", center(loc));
              } catch {
                /* ignore */
              }
            } catch (error) {
              reportCaughtError(SCOPE, "fill empty vanilla cauldron", error);
            }
          });
          return;
        }
        if (!player.isSneaking) return;
      } else {
        return;
      }
    }

    if (event.isFirstEvent === false) return;
    if (tick - (lastBucketTicks.get(player.id) ?? -999) < 2) return;

    const mode = player.getGameMode();
    if (mode === GameMode.Adventure || mode === GameMode.Spectator) return;

    const dimension = event.block.dimension;
    if (isOurBucket) {
      const fluidId = BUCKET_TO_FLUID[itemId];
      const targetLoc = resolvePourTarget(dimension, event.block.location, event.blockFace, fluidId);
      if (!targetLoc) return;
      event.cancel = true;
      lastBucketTicks.set(player.id, tick);
      queueWorldPour(player, dimension, player.selectedSlotIndex, itemId, fluidId, targetLoc);
      return;
    }

    const srcLoc = resolveCustomSourceInView(player, event.block);
    if (!srcLoc) return;
    event.cancel = true;
    lastBucketTicks.set(player.id, tick);
    queueWorldPickup(player, dimension, player.selectedSlotIndex, srcLoc);
  })
);

world.beforeEvents.itemUse.subscribe(
  profileCallback(`${SCOPE}/use`, (event) => {
    const itemId = event.itemStack.typeId;
    const isOurBucket = Object.prototype.hasOwnProperty.call(BUCKET_TO_FLUID, itemId);
    const isEmptyBucket = itemId === "minecraft:bucket";
    if (!isOurBucket && !isEmptyBucket) return;

    const player = event.source;
    const tick = system.currentTick;
    if (blockInteractTicks.get(player.id) === tick) return;
    if (tick - (lastBucketTicks.get(player.id) ?? -999) < 2) return;

    const mode = player.getGameMode();
    if (mode === GameMode.Adventure || mode === GameMode.Spectator) return;

    if (isOurBucket) {
      let hit;
      try {
        hit = player.getBlockFromViewDirection({
          maxDistance: BUCKET_REACH,
          includeLiquidBlocks: false,
          includePassableBlocks: true,
        });
      } catch {
        return;
      }
      if (!hit) return;
      if (hit.block.typeId === "minecraft:cauldron" || isCustomCauldron(hit.block.typeId)) return;

      const fluidId = BUCKET_TO_FLUID[itemId];
      const targetLoc = resolvePourTarget(player.dimension, hit.block.location, hit.face, fluidId);
      if (!targetLoc) return;

      event.cancel = true;
      lastBucketTicks.set(player.id, tick);
      queueWorldPour(player, player.dimension, player.selectedSlotIndex, itemId, fluidId, targetLoc);
      return;
    }

    const srcLoc = resolveCustomSourceInView(player);
    if (!srcLoc) return;

    try {
      const hit = player.getBlockFromViewDirection({
        maxDistance: BUCKET_REACH,
        includeLiquidBlocks: false,
        includePassableBlocks: true,
      });
      if (hit && (hit.block.typeId === "minecraft:cauldron" || isCustomCauldron(hit.block.typeId))) {
        const eye = player.getHeadLocation();
        const hc = center(hit.block.location);
        const sc = center(srcLoc);
        const hitDistSq = (hc.x - eye.x) ** 2 + (hc.y - eye.y) ** 2 + (hc.z - eye.z) ** 2;
        const srcDistSq = (sc.x - eye.x) ** 2 + (sc.y - eye.y) ** 2 + (sc.z - eye.z) ** 2;
        if (hitDistSq <= srcDistSq) return;
      }
    } catch {
      /* ignore */
    }

    event.cancel = true;
    lastBucketTicks.set(player.id, tick);
    queueWorldPickup(player, player.dimension, player.selectedSlotIndex, srcLoc);
  })
);

world.afterEvents.playerLeave.subscribe(
  profileCallback(`${SCOPE}/leave`, ({ playerId }) => {
    cauldronCooldowns.delete(playerId);
    blockInteractTicks.delete(playerId);
    lastBucketTicks.delete(playerId);
  })
);

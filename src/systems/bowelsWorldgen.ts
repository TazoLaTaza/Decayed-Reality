import { BlockPermutation, BlockVolume, world } from "@minecraft/server";
import type { Dimension, Player, ScoreboardObjective, Vector3 } from "@minecraft/server";
import { countRuntimeOperation, setRuntimeGauge } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import {
  BOWELS_CAVERN_TILES,
  BOWELS_COMMAND_BLOCK_REL,
  BOWELS_DIMENSION,
  bowelsOrigin,
  bowelsTile
} from "./bowelsLayout.js";
import type { BowelsCavernTileMeta, BowelsMetrics, BowelsTier } from "./bowelsLayout.js";

const SCOPE = "systems/bowelsWorldgen";
const BOWELS_GEN_OBJECTIVE = "decayed_bwl_gen";
const SENTINEL_Y = 44;
const MAX_TICK_BUDGET_MS = 2.0;
const LRU_CAPACITY = 4096;
const VERIFIED_CAPACITY = 8192;

export interface BowelsWorldgenInstanceRef {
  id: string;
  index: number;
  completed: string[];
  protected: string[];
}

export interface BowelsPlayerGenTarget {
  player: Player;
  instance: BowelsWorldgenInstanceRef;
  metrics: BowelsMetrics;
  saveInstance: () => void;
  onRingZeroReady?: (player: Player, arrivalPos: Vector3) => void;
}

class LruMap<K, V> {
  private readonly map = new Map<K, V>();
  private readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  get size(): number {
    return this.map.size;
  }

  get(key: K): V | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.capacity) {
      const oldest = this.map.keys().next();
      if (!oldest.done) this.map.delete(oldest.value);
    }
    this.map.set(key, value);
  }

  delete(key: K): void {
    this.map.delete(key);
  }
}

interface QueuedChunkCandidate {
  instanceId: string;
  cx: number;
  cz: number;
  ring: number;
  priority: number;
  tier: BowelsTier;
  origin: Vector3;
  instance: BowelsWorldgenInstanceRef;
}

const chunkTierCache = new LruMap<string, number>(LRU_CAPACITY);
const verifiedChunks = new Set<string>();
const playerChunkPositions = new Map<string, { cx: number; cz: number }>();
const chunkGenerationQueue: QueuedChunkCandidate[] = [];

let genObjective: ScoreboardObjective | undefined;
let permAir: BlockPermutation | undefined;
let permHardenedFlesh: BlockPermutation | undefined;
let permBleedingFlesh: BlockPermutation | undefined;
let permWitheredPlanks: BlockPermutation | undefined;
let permWitheredStone: BlockPermutation | undefined;
let permObsidian: BlockPermutation | undefined;

const clockNow = (): number => {
  try {
    const perf = (globalThis as typeof globalThis & { performance?: { now?: () => number } }).performance;
    if (typeof perf?.now === "function") return perf.now();
  } catch {}
  return Date.now();
};

const airPerm = (): BlockPermutation => (permAir ??= BlockPermutation.resolve("minecraft:air"));
const hardenedFleshPerm = (): BlockPermutation => (permHardenedFlesh ??= BlockPermutation.resolve("decayed:hardened_storm_flesh"));
const bleedingFleshPerm = (): BlockPermutation => (permBleedingFlesh ??= BlockPermutation.resolve("decayed:bleeding_storm_flesh"));
const witheredPlanksPerm = (): BlockPermutation => (permWitheredPlanks ??= BlockPermutation.resolve("decayed:withered_planks"));
const witheredStonePerm = (): BlockPermutation => (permWitheredStone ??= BlockPermutation.resolve("decayed:withered_stone"));
const obsidianPerm = (): BlockPermutation => (permObsidian ??= BlockPermutation.resolve("minecraft:obsidian"));

const markVerified = (memKey: string): void => {
  if (verifiedChunks.has(memKey)) return;
  if (verifiedChunks.size >= VERIFIED_CAPACITY) {
    const oldest = verifiedChunks.values().next();
    if (!oldest.done) verifiedChunks.delete(oldest.value);
  }
  verifiedChunks.add(memKey);
};

export const packChunkKey = (cx: number, cz: number): string => {
  const ux = BigInt.asUintN(32, BigInt(Math.trunc(cx)));
  const uz = BigInt.asUintN(32, BigInt(Math.trunc(cz)));
  return (ux | (uz << 32n)).toString(16);
};

const getBowelsGenObjective = (): ScoreboardObjective | undefined => {
  if (genObjective?.isValid) return genObjective;
  try {
    genObjective = world.scoreboard.getObjective(BOWELS_GEN_OBJECTIVE)
      ?? world.scoreboard.addObjective(BOWELS_GEN_OBJECTIVE, "Bowels Gen");
    return genObjective;
  } catch (error) {
    reportCaughtError(SCOPE, "resolve bowels worldgen scoreboard", error, { cooldownTicks: 200 });
    return undefined;
  }
};

export const getRecordedChunkTier = (cx: number, cz: number): number | undefined => {
  const memKey = cx + "," + cz;
  const cached = chunkTierCache.get(memKey);
  if (cached !== undefined) return cached;

  const obj = getBowelsGenObjective();
  if (!obj) return undefined;

  const hexKey = packChunkKey(cx, cz);
  try {
    if (!obj.hasParticipant(hexKey)) return undefined;
    const score = obj.getScore(hexKey);
    if (typeof score === "number" && Number.isInteger(score) && score >= 1 && score <= 9) {
      const tier = score - 1;
      chunkTierCache.set(memKey, tier);
      return tier;
    }
  } catch (error) {
    reportCaughtError(SCOPE, "read bowels worldgen chunk score", error, { cooldownTicks: 200 });
  }
  return undefined;
};

const recordChunkTier = (cx: number, cz: number, tier: BowelsTier): void => {
  const memKey = cx + "," + cz;
  chunkTierCache.set(memKey, tier);
  markVerified(memKey);
  const obj = getBowelsGenObjective();
  if (!obj) return;
  try {
    obj.setScore(packChunkKey(cx, cz), tier + 1);
  } catch (error) {
    reportCaughtError(SCOPE, "write bowels worldgen chunk score", error, { cooldownTicks: 200 });
  }
};

export const purgeChunkTier = (cx: number, cz: number): void => {
  const memKey = cx + "," + cz;
  chunkTierCache.delete(memKey);
  verifiedChunks.delete(memKey);
  const obj = getBowelsGenObjective();
  if (!obj) return;
  try {
    const hexKey = packChunkKey(cx, cz);
    if (obj.hasParticipant(hexKey)) obj.removeParticipant(hexKey);
  } catch (error) {
    reportCaughtError(SCOPE, "purge bowels worldgen chunk score", error, { cooldownTicks: 200 });
  }
};

const isChunkProtected = (
  origin: Vector3,
  instance: BowelsWorldgenInstanceRef,
  cx: number,
  cz: number
): boolean => {
  if (instance.protected.length === 0) return false;
  const tileKey = bowelsTile(origin, { x: cx * 16 + 8, z: cz * 16 + 8 });
  return instance.protected.includes(tileKey);
};

const overlapsStampedSanctumTile = (
  origin: Vector3,
  instance: BowelsWorldgenInstanceRef,
  cx: number,
  cz: number
): boolean => {
  const chunkMinX = cx * 16;
  const chunkMaxX = chunkMinX + 15;
  const chunkMinZ = cz * 16;
  const chunkMaxZ = chunkMinZ + 15;
  for (let i = 0; i < BOWELS_CAVERN_TILES.length; i++) {
    const tile = BOWELS_CAVERN_TILES[i];
    if (!instance.completed.includes(tile.name)) continue;
    const minX = origin.x + tile.offset[0];
    const maxX = minX + tile.size[0] - 1;
    const minZ = origin.z + tile.offset[2];
    const maxZ = minZ + tile.size[2] - 1;
    if (chunkMaxX >= minX && chunkMinX <= maxX && chunkMaxZ >= minZ && chunkMinZ <= maxZ) {
      return true;
    }
  }
  return false;
};

const probeSentinelNonAir = (dim: Dimension, cx: number, cz: number): boolean => {
  try {
    countRuntimeOperation("blockQueries");
    const sentinel = dim.getBlock({ x: cx * 16 + 8, y: SENTINEL_Y, z: cz * 16 + 8 });
    return !!sentinel && !sentinel.isAir;
  } catch {
    return false;
  }
};

export const isChunkUpToDate = (
  dim: Dimension,
  cx: number,
  cz: number,
  targetTier: BowelsTier,
  verifyPhysical = false
): boolean => {
  let recorded = getRecordedChunkTier(cx, cz);
  if (recorded === undefined) return false;

  const memKey = cx + "," + cz;
  if (verifyPhysical && !verifiedChunks.has(memKey)) {
    const probePos = { x: cx * 16, y: 64, z: cz * 16 };
    if (dim.isChunkLoaded(probePos)) {
      if (!probeSentinelNonAir(dim, cx, cz)) {
        purgeChunkTier(cx, cz);
        return false;
      }
      markVerified(memKey);
    }
  }

  return recorded >= targetTier;
};

export const generateChunk = (
  dim: Dimension,
  cx: number,
  cz: number,
  tier: BowelsTier,
  origin: Vector3,
  instance: BowelsWorldgenInstanceRef
): boolean => {
  const loadPos = { x: cx * 16, y: 64, z: cz * 16 };
  if (!dim.isChunkLoaded(loadPos)) return false;

  if (isChunkProtected(origin, instance, cx, cz) || overlapsStampedSanctumTile(origin, instance, cx, cz)) {
    const sentinelPos = { x: cx * 16 + 8, y: SENTINEL_Y, z: cz * 16 + 8 };
    try {
      countRuntimeOperation("blockQueries");
      const existing = dim.getBlock(sentinelPos);
      if (existing?.isAir) {
        existing.setPermutation(hardenedFleshPerm());
      }
      if (probeSentinelNonAir(dim, cx, cz)) {
        recordChunkTier(cx, cz, tier);
        return true;
      }
    } catch (error) {
      reportCaughtError(SCOPE, "preserve stamped or protected bowels chunk", error, { cooldownTicks: 200 });
    }
    return false;
  }

  try {
    const placed = dim.placeFeature("decayed:bowels/chunk_s" + tier, { x: cx * 16, y: 0, z: cz * 16 }, false);
    if (!placed) return false;
    if (!probeSentinelNonAir(dim, cx, cz)) return false;
    recordChunkTier(cx, cz, tier);
    return true;
  } catch (error) {
    reportCaughtError(SCOPE, "place bowels chunk feature s" + tier, error, { cooldownTicks: 100 });
    return false;
  }
};

export const isFootprintLoaded = (dim: Dimension, from: Vector3, to: Vector3): boolean => {
  const minCx = Math.floor(from.x / 16);
  const maxCx = Math.floor(to.x / 16);
  const minCz = Math.floor(from.z / 16);
  const maxCz = Math.floor(to.z / 16);
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      if (!dim.isChunkLoaded({ x: cx * 16, y: 64, z: cz * 16 })) return false;
    }
  }
  return true;
};

export const isTile1FootprintLoaded = (dim: Dimension, origin: Vector3): boolean => {
  const tile1 = BOWELS_CAVERN_TILES[1];
  const from = { x: origin.x + tile1.offset[0], y: origin.y, z: origin.z + tile1.offset[2] };
  const to = { x: from.x + tile1.size[0] - 1, y: origin.y, z: from.z + tile1.size[2] - 1 };
  return isFootprintLoaded(dim, from, to);
};

const ensureSolidFloorRun = (
  dim: Dimension,
  minX: number,
  maxX: number,
  floorY: number,
  minZ: number,
  maxZ: number,
  perm: BlockPermutation
): void => {
  for (let x = minX; x <= maxX; x++) {
    for (let z = minZ; z <= maxZ; z++) {
      countRuntimeOperation("blockQueries");
      const block = dim.getBlock({ x, y: floorY, z });
      if (block && (block.isAir || block.isLiquid)) {
        block.setPermutation(perm);
      }
    }
  }
};

const postProcessStampedTile = (dim: Dimension, origin: Vector3, tile: BowelsCavernTileMeta): void => {
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;

  if (tile.name === "tile_1") {
    dim.fillBlocks(
      new BlockVolume({ x: ox + 103, y: oy + 44, z: oz + 39 }, { x: ox + 104, y: oy + 44, z: oz + 43 }),
      witheredStonePerm()
    );

    ensureSolidFloorRun(dim, ox + 108, ox + 120, oy + 5, oz + 38, oz + 47, hardenedFleshPerm());
    ensureSolidFloorRun(dim, ox + 108, ox + 120, oy + 6, oz + 38, oz + 47, witheredPlanksPerm());
    ensureSolidFloorRun(dim, ox + 64, ox + 86, oy + 6, oz + 30, oz + 34, witheredPlanksPerm());

    ensureSolidFloorRun(dim, ox + 112, ox + 116, oy + 6, oz + 0, oz + 8, hardenedFleshPerm());
    dim.fillBlocks(
      new BlockVolume({ x: ox + 112, y: oy + 7, z: oz + 0 }, { x: ox + 116, y: oy + 12, z: oz + 8 }),
      airPerm()
    );

    ensureSolidFloorRun(dim, ox + 112, ox + 116, oy + 6, oz + 48, oz + 59, hardenedFleshPerm());
    dim.fillBlocks(
      new BlockVolume({ x: ox + 112, y: oy + 7, z: oz + 48 }, { x: ox + 116, y: oy + 12, z: oz + 59 }),
      airPerm()
    );

    countRuntimeOperation("blockQueries");
    const coreVoxel = dim.getBlock({
      x: ox + BOWELS_COMMAND_BLOCK_REL.x,
      y: oy + BOWELS_COMMAND_BLOCK_REL.y,
      z: oz + BOWELS_COMMAND_BLOCK_REL.z
    });
    if (coreVoxel && !coreVoxel.isAir) {
      coreVoxel.setPermutation(airPerm());
    }
    return;
  }

  if (tile.name === "tile_0") {
    ensureSolidFloorRun(dim, ox + 0, ox + 63, oy + 6, oz + 30, oz + 34, hardenedFleshPerm());
    dim.fillBlocks(
      new BlockVolume({ x: ox + 0, y: oy + 7, z: oz + 30 }, { x: ox + 10, y: oy + 12, z: oz + 34 }),
      airPerm()
    );
    return;
  }

  if (tile.name === "tile_2") {
    ensureSolidFloorRun(dim, ox + 128, ox + 191, oy + 6, oz + 30, oz + 34, witheredPlanksPerm());
    dim.fillBlocks(
      new BlockVolume({ x: ox + 128, y: oy + 7, z: oz + 30 }, { x: ox + 132, y: oy + 11, z: oz + 34 }),
      airPerm()
    );
    dim.fillBlocks(
      new BlockVolume({ x: ox + 187, y: oy + 7, z: oz + 30 }, { x: ox + 191, y: oy + 11, z: oz + 34 }),
      airPerm()
    );
    return;
  }

  if (tile.name === "tile_3") {
    ensureSolidFloorRun(dim, ox + 192, ox + 228, oy + 6, oz + 30, oz + 34, hardenedFleshPerm());
    dim.fillBlocks(
      new BlockVolume({ x: ox + 218, y: oy + 7, z: oz + 30 }, { x: ox + 228, y: oy + 12, z: oz + 34 }),
      airPerm()
    );
  }
};

const stampSanctumTile = (
  dim: Dimension,
  origin: Vector3,
  tier: BowelsTier,
  tile: BowelsCavernTileMeta,
  instance: BowelsWorldgenInstanceRef,
  saveInstance: () => void
): boolean => {
  if (instance.completed.includes(tile.name)) return true;

  const slicePos = {
    x: origin.x + tile.offset[0],
    y: origin.y + tile.offset[1],
    z: origin.z + tile.offset[2]
  };
  const cornerEnd = {
    x: slicePos.x + tile.size[0] - 1,
    y: slicePos.y,
    z: slicePos.z + tile.size[2] - 1
  };

  if (!isFootprintLoaded(dim, slicePos, cornerEnd)) return false;

  const minCx = Math.floor(slicePos.x / 16);
  const maxCx = Math.floor(cornerEnd.x / 16);
  const minCz = Math.floor(slicePos.z / 16);
  const maxCz = Math.floor(cornerEnd.z / 16);

  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      if (!isChunkUpToDate(dim, cx, cz, tier, false)) {
        generateChunk(dim, cx, cz, tier, origin, instance);
      }
    }
  }

  try {
    world.structureManager.place(tile.id, dim, slicePos, {
      includeEntities: false,
      waterlogged: false
    });
    postProcessStampedTile(dim, origin, tile);
    if (!instance.completed.includes(tile.name)) {
      instance.completed[instance.completed.length] = tile.name;
    }
    if (tile.name === "tile_1" && !instance.completed.includes("0,0")) {
      instance.completed[instance.completed.length] = "0,0";
    }
    saveInstance();
    return true;
  } catch (error) {
    reportCaughtError(SCOPE, "stamp bowels sanctum " + tile.id, error, { cooldownTicks: 60 });
    return false;
  }
};

export const ensureCorePedestal = (
  dim: Dimension,
  origin: Vector3,
  metrics: BowelsMetrics,
  instance: BowelsWorldgenInstanceRef
): void => {
  const px = origin.x + BOWELS_COMMAND_BLOCK_REL.x;
  const pz = origin.z + BOWELS_COMMAND_BLOCK_REL.z;
  const coreBlockPos = { x: px, y: 74, z: pz };
  if (!dim.isChunkLoaded(coreBlockPos)) return;

  try {
    if (!metrics.useSanctumStructure || !instance.completed.includes("tile_1")) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const x = px + dx;
          const z = pz + dz;
          const manhattan = Math.abs(dx) + Math.abs(dz);
          dim.getBlock({ x, y: 69, z })?.setPermutation(hardenedFleshPerm());
          dim.getBlock({ x, y: 70, z })?.setPermutation(manhattan >= 3 ? hardenedFleshPerm() : bleedingFleshPerm());
          for (let y = 71; y <= 77; y++) {
            if (dx === 0 && dz === 0 && y <= 73) {
              dim.getBlock({ x, y, z })?.setPermutation(obsidianPerm());
            } else if (manhattan === 1 && y <= 72) {
              dim.getBlock({ x, y, z })?.setPermutation(y === 71 ? bleedingFleshPerm() : obsidianPerm());
            } else if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1 && y === 71) {
              dim.getBlock({ x, y, z })?.setPermutation(bleedingFleshPerm());
            } else {
              countRuntimeOperation("blockQueries");
              const above = dim.getBlock({ x, y, z });
              if (above && !above.isAir) above.setPermutation(airPerm());
            }
          }
        }
      }
      dim.getBlock({ x: px, y: 70, z: pz })?.setPermutation(obsidianPerm());
    } else {
      countRuntimeOperation("blockQueries");
      const pedestalTop = dim.getBlock({ x: px, y: 73, z: pz });
      if (pedestalTop && (pedestalTop.isAir || pedestalTop.isLiquid)) {
        pedestalTop.setPermutation(obsidianPerm());
      }
      countRuntimeOperation("blockQueries");
      const coreBlock = dim.getBlock(coreBlockPos);
      if (coreBlock && !coreBlock.isAir) {
        coreBlock.setPermutation(airPerm());
      }
    }
  } catch (error) {
    reportCaughtError(SCOPE, "ensure command block core pedestal", error, { cooldownTicks: 100 });
  }
};

export const ensureSafeArrivalPlatform = (
  dim: Dimension,
  origin: Vector3,
  arrivalPos: Vector3,
  instance: BowelsWorldgenInstanceRef
): boolean => {
  const ax = Math.floor(arrivalPos.x);
  const ay = Math.floor(arrivalPos.y);
  const az = Math.floor(arrivalPos.z);
  if (!dim.isChunkLoaded({ x: ax, y: ay, z: az })) return false;

  const floorPerm = instance.completed.includes("tile_1") && az <= origin.z + 47
    ? witheredPlanksPerm()
    : hardenedFleshPerm();
  const subFloorPerm = hardenedFleshPerm();
  const air = airPerm();

  try {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const x = ax + dx;
        const z = az + dz;
        if (!dim.isChunkLoaded({ x, y: ay, z })) continue;

        countRuntimeOperation("blockQueries");
        const subFloor = dim.getBlock({ x, y: ay - 2, z });
        if (subFloor && (subFloor.isAir || subFloor.isLiquid)) {
          subFloor.setPermutation(subFloorPerm);
        }

        countRuntimeOperation("blockQueries");
        const floor = dim.getBlock({ x, y: ay - 1, z });
        if (floor && (floor.isAir || floor.isLiquid)) {
          floor.setPermutation(floorPerm);
        }

        for (let y = ay; y <= ay + 3; y++) {
          countRuntimeOperation("blockQueries");
          const headBlock = dim.getBlock({ x, y, z });
          if (headBlock && !headBlock.isAir) {
            headBlock.setPermutation(air);
          }
        }
      }
    }
    return true;
  } catch (error) {
    reportCaughtError(SCOPE, "ensure arrival landing floor and headroom", error, { cooldownTicks: 100 });
    return false;
  }
};

export const primeBowelsArrival = (
  dim: Dimension,
  origin: Vector3,
  metrics: BowelsMetrics,
  instance: BowelsWorldgenInstanceRef,
  saveInstance: () => void
): boolean => {
  const arrivalPos: Vector3 = {
    x: origin.x + metrics.arrivalRel.x,
    y: origin.y + metrics.arrivalRel.y,
    z: origin.z + metrics.arrivalRel.z
  };
  const arrivalCx = Math.floor(arrivalPos.x / 16);
  const arrivalCz = Math.floor(arrivalPos.z / 16);
  const coreCx = Math.floor((origin.x + BOWELS_COMMAND_BLOCK_REL.x) / 16);
  const coreCz = Math.floor((origin.z + BOWELS_COMMAND_BLOCK_REL.z) / 16);

  if (!isChunkUpToDate(dim, arrivalCx, arrivalCz, metrics.tier, true)) {
    generateChunk(dim, arrivalCx, arrivalCz, metrics.tier, origin, instance);
  }

  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      const cx = arrivalCx + dx;
      const cz = arrivalCz + dz;
      if (Math.max(Math.abs(cx - coreCx), Math.abs(cz - coreCz)) > metrics.chunkRadius) continue;
      if (!isChunkUpToDate(dim, cx, cz, metrics.tier, true)) {
        generateChunk(dim, cx, cz, metrics.tier, origin, instance);
      }
    }
  }

  if (!isChunkUpToDate(dim, coreCx, coreCz, metrics.tier, true)) {
    generateChunk(dim, coreCx, coreCz, metrics.tier, origin, instance);
  }

  if (metrics.useSanctumStructure && !instance.completed.includes("tile_1")) {
    stampSanctumTile(dim, origin, metrics.tier, BOWELS_CAVERN_TILES[1], instance, saveInstance);
  }

  ensureCorePedestal(dim, origin, metrics, instance);
  return ensureSafeArrivalPlatform(dim, origin, arrivalPos, instance);
};

const computePlayerHeading = (player: Player): { x: number; z: number; hasHeading: boolean } => {
  let nvx = 0;
  let nvz = 0;
  let hasVel = false;
  try {
    const vel = player.getVelocity();
    const lenSq = vel.x * vel.x + vel.z * vel.z;
    if (lenSq > 0.0004) {
      const inv = 1 / Math.sqrt(lenSq);
      nvx = vel.x * inv;
      nvz = vel.z * inv;
      hasVel = true;
    }
  } catch {}

  let nwx = 0;
  let nwz = 0;
  let hasView = false;
  try {
    const view = player.getViewDirection();
    const lenSq = view.x * view.x + view.z * view.z;
    if (lenSq > 0.0004) {
      const inv = 1 / Math.sqrt(lenSq);
      nwx = view.x * inv;
      nwz = view.z * inv;
      hasView = true;
    }
  } catch {}

  if (hasVel && hasView) {
    const fx = 0.65 * nvx + 0.35 * nwx;
    const fz = 0.65 * nvz + 0.35 * nwz;
    const fLenSq = fx * fx + fz * fz;
    if (fLenSq > 0.0001) {
      const inv = 1 / Math.sqrt(fLenSq);
      return { x: fx * inv, z: fz * inv, hasHeading: true };
    }
  }
  if (hasVel) return { x: nvx, z: nvz, hasHeading: true };
  if (hasView) return { x: nwx, z: nwz, hasHeading: true };
  return { x: 0, z: 0, hasHeading: false };
};

export const forgetBowelsWorldgenPlayer = (playerId: string): void => {
  playerChunkPositions.delete(playerId);
};

const SANCTUM_STAMP_ORDER = [1, 0, 2, 3] as const;

export const tickBowelsWorldgen = (targets: readonly BowelsPlayerGenTarget[]): number => {
  if (targets.length === 0) {
    chunkGenerationQueue.length = 0;
    setRuntimeGauge(SCOPE, "queueDepth", 0);
    return 0;
  }

  let dim: Dimension;
  try {
    dim = world.getDimension(BOWELS_DIMENSION);
  } catch {
    return 0;
  }

  const tickStart = clockNow();
  let placedCount = 0;
  chunkGenerationQueue.length = 0;

  for (let tIdx = 0; tIdx < targets.length; tIdx++) {
    const target = targets[tIdx];
    const player = target.player;
    if (!player.isValid || player.dimension.id !== BOWELS_DIMENSION) continue;

    const { instance, metrics, saveInstance } = target;
    const origin = bowelsOrigin(instance.index);
    const coreCx = Math.floor((origin.x + BOWELS_COMMAND_BLOCK_REL.x) / 16);
    const coreCz = Math.floor((origin.z + BOWELS_COMMAND_BLOCK_REL.z) / 16);
    const maxChunkRadius = metrics.chunkRadius;

    const centerCx = Math.floor(player.location.x / 16);
    const centerCz = Math.floor(player.location.z / 16);

    if (Math.max(Math.abs(centerCx - coreCx), Math.abs(centerCz - coreCz)) <= maxChunkRadius) {
      if (!isChunkUpToDate(dim, centerCx, centerCz, metrics.tier, true)) {
        if (generateChunk(dim, centerCx, centerCz, metrics.tier, origin, instance)) {
          placedCount++;
        }
      }
      if (target.onRingZeroReady && dim.isChunkLoaded({ x: centerCx * 16, y: 64, z: centerCz * 16 })) {
        const arrivalPos = {
          x: origin.x + metrics.arrivalRel.x,
          y: origin.y + metrics.arrivalRel.y,
          z: origin.z + metrics.arrivalRel.z
        };
        ensureCorePedestal(dim, origin, metrics, instance);
        if (ensureSafeArrivalPlatform(dim, origin, arrivalPos, instance)) {
          target.onRingZeroReady(player, arrivalPos);
        }
      }
    }

    if (metrics.useSanctumStructure && (clockNow() - tickStart < MAX_TICK_BUDGET_MS || placedCount === 0)) {
      for (let s = 0; s < SANCTUM_STAMP_ORDER.length; s++) {
        const tile = BOWELS_CAVERN_TILES[SANCTUM_STAMP_ORDER[s]];
        if (instance.completed.includes(tile.name)) continue;
        if (stampSanctumTile(dim, origin, metrics.tier, tile, instance, saveInstance)) {
          ensureCorePedestal(dim, origin, metrics, instance);
          placedCount++;
          break;
        }
      }
    }

    const scanRadius = Math.min(maxChunkRadius, 12);
    let minUngeneratedRing = maxChunkRadius + 1;

    for (let dx = -scanRadius; dx <= scanRadius; dx++) {
      for (let dz = -scanRadius; dz <= scanRadius; dz++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        if (Math.max(Math.abs(cx - coreCx), Math.abs(cz - coreCz)) > maxChunkRadius) continue;
        if (!dim.isChunkLoaded({ x: cx * 16, y: 64, z: cz * 16 })) continue;
        const ring = Math.max(Math.abs(dx), Math.abs(dz));
        if (!isChunkUpToDate(dim, cx, cz, metrics.tier, ring <= 1)) {
          if (ring < minUngeneratedRing) minUngeneratedRing = ring;
        }
      }
    }

    const lastPos = playerChunkPositions.get(player.id);
    const hasMovedChunks = !lastPos || lastPos.cx !== centerCx || lastPos.cz !== centerCz;
    playerChunkPositions.set(player.id, { cx: centerCx, cz: centerCz });

    if (minUngeneratedRing > maxChunkRadius) {
      if (hasMovedChunks && chunkGenerationQueue.length > 0) {
        let writeIdx = 0;
        for (let i = 0; i < chunkGenerationQueue.length; i++) {
          const item = chunkGenerationQueue[i];
          if (item.instanceId !== instance.id) {
            chunkGenerationQueue[writeIdx++] = item;
          }
        }
        chunkGenerationQueue.length = writeIdx;
      }
      continue;
    }

    const maxActiveRing = minUngeneratedRing <= 1 ? 1 : (minUngeneratedRing === 2 ? 2 : maxChunkRadius);

    if (hasMovedChunks && chunkGenerationQueue.length > 0) {
      let writeIdx = 0;
      for (let i = 0; i < chunkGenerationQueue.length; i++) {
        const queued = chunkGenerationQueue[i];
        if (queued.instanceId !== instance.id) {
          chunkGenerationQueue[writeIdx++] = queued;
          continue;
        }
        const dist = Math.max(Math.abs(queued.cx - centerCx), Math.abs(queued.cz - centerCz));
        if (dist <= maxActiveRing) {
          chunkGenerationQueue[writeIdx++] = queued;
        }
      }
      chunkGenerationQueue.length = writeIdx;
    }

    const activeScan = Math.min(scanRadius, maxActiveRing);
    const heading = computePlayerHeading(player);

    for (let dx = -activeScan; dx <= activeScan; dx++) {
      for (let dz = -activeScan; dz <= activeScan; dz++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        if (Math.max(Math.abs(cx - coreCx), Math.abs(cz - coreCz)) > maxChunkRadius) continue;
        if (!dim.isChunkLoaded({ x: cx * 16, y: 64, z: cz * 16 })) continue;

        const ring = Math.max(Math.abs(dx), Math.abs(dz));
        if (ring > maxActiveRing) continue;
        if (isChunkUpToDate(dim, cx, cz, metrics.tier, ring <= 1)) continue;

        let alreadyQueued = false;
        for (let q = 0; q < chunkGenerationQueue.length; q++) {
          if (chunkGenerationQueue[q].cx === cx && chunkGenerationQueue[q].cz === cz) {
            if (ring < chunkGenerationQueue[q].ring) {
              chunkGenerationQueue[q].ring = ring;
            }
            alreadyQueued = true;
            break;
          }
        }
        if (alreadyQueued) continue;

        const rawDistSq = dx * dx + dz * dz;
        let fovBonus = 0;
        if (heading.hasHeading && rawDistSq > 0) {
          const cosAngle = (heading.x * dx + heading.z * dz) / Math.sqrt(rawDistSq);
          if (cosAngle >= 0.5) {
            fovBonus = 60;
          } else if (cosAngle >= 0.0) {
            fovBonus = 30;
          }
        }
        const priority = ring * 1000 + rawDistSq - fovBonus;

        chunkGenerationQueue[chunkGenerationQueue.length] = {
          instanceId: instance.id,
          cx,
          cz,
          ring,
          priority,
          tier: metrics.tier,
          origin,
          instance
        };
      }
    }
  }

  if (chunkGenerationQueue.length > 1) {
    chunkGenerationQueue.sort((a, b) => a.priority - b.priority);
  }

  for (let i = 0; i < chunkGenerationQueue.length; i++) {
    if (clockNow() - tickStart >= MAX_TICK_BUDGET_MS && placedCount > 0) break;
    const candidate = chunkGenerationQueue[i];
    if (generateChunk(dim, candidate.cx, candidate.cz, candidate.tier, candidate.origin, candidate.instance)) {
      placedCount++;
    }
  }

  setRuntimeGauge(SCOPE, "queueDepth", Math.max(0, chunkGenerationQueue.length - placedCount));
  setRuntimeGauge(SCOPE, "retainedEntries", chunkTierCache.size);
  return placedCount;
};

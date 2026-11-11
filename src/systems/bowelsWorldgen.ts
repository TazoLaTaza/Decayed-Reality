import { BlockPermutation, BlockVolume, system, world } from "@minecraft/server";
import type { Dimension, Player, ScoreboardObjective, Vector3 } from "@minecraft/server";
import { countRuntimeOperation, setRuntimeGauge } from "../core/RuntimePerformance.js";
import { getSchedulerHealth } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import {
  BOWELS_COMMAND_BLOCK_REL,
  BOWELS_DIMENSION,
  BOWELS_SANCTUM_SLICE_BY_CHUNK,
  bowelsOrigin,
  bowelsTile
} from "./bowelsLayout.js";
import type { BowelsMetrics, BowelsSanctumSliceMeta, BowelsTier } from "./bowelsLayout.js";

const SCOPE = "systems/bowelsWorldgen";
const BOWELS_GEN_OBJECTIVE = "decayed_bwl_gen";
const SENTINEL_Y = 44;
const MAX_TICK_BUDGET_MS = 1.6;
const MAX_SCAN_RADIUS = 5;
const QUEUE_REFRESH_TICKS = 12;
const LRU_CAPACITY = 4096;
const VERIFIED_CAPACITY = 8192;
const SANCTUM_SCORE_BIT = 16;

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

interface ChunkGenRecord {
  tier: number;
  sanctum: boolean;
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
  useSanctum: boolean;
  origin: Vector3;
  instance: BowelsWorldgenInstanceRef;
  saveInstance: () => void;
}

const chunkRecordCache = new LruMap<string, ChunkGenRecord>(LRU_CAPACITY);
const verifiedChunks = new Set<string>();
const playerScanState = new Map<string, { cx: number; cz: number; tier: BowelsTier; useSanctum: boolean; untilTick: number }>();
const chunkGenerationQueue: QueuedChunkCandidate[] = [];

let genObjective: ScoreboardObjective | undefined;
let permAir: BlockPermutation | undefined;
let permHardenedFlesh: BlockPermutation | undefined;
let permBleedingFlesh: BlockPermutation | undefined;
let permWitheredPlanks: BlockPermutation | undefined;
let permObsidian: BlockPermutation | undefined;
let cooldownUntilTick = 0;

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

const decodeChunkScore = (score: number): ChunkGenRecord | undefined => {
  if (!Number.isInteger(score) || score <= 0) return undefined;
  const rawTier = (score & 15) - 1;
  if (rawTier < 0 || rawTier > 8) return undefined;
  return {
    tier: rawTier,
    sanctum: (score & SANCTUM_SCORE_BIT) !== 0
  };
};

export const getRecordedChunkRecord = (cx: number, cz: number): ChunkGenRecord | undefined => {
  const memKey = cx + "," + cz;
  const cached = chunkRecordCache.get(memKey);
  if (cached !== undefined) return cached;

  const obj = getBowelsGenObjective();
  if (!obj) return undefined;

  const hexKey = packChunkKey(cx, cz);
  try {
    if (!obj.hasParticipant(hexKey)) return undefined;
    const score = obj.getScore(hexKey);
    if (typeof score === "number") {
      const rec = decodeChunkScore(score);
      if (rec) {
        chunkRecordCache.set(memKey, rec);
        return rec;
      }
    }
  } catch (error) {
    reportCaughtError(SCOPE, "read bowels worldgen chunk score", error, { cooldownTicks: 200 });
  }
  return undefined;
};

export const getRecordedChunkTier = (cx: number, cz: number): number | undefined =>
  getRecordedChunkRecord(cx, cz)?.tier;

const recordChunkState = (cx: number, cz: number, tier: BowelsTier, sanctum: boolean): void => {
  const memKey = cx + "," + cz;
  chunkRecordCache.set(memKey, { tier, sanctum });
  markVerified(memKey);
  const obj = getBowelsGenObjective();
  if (!obj) return;
  try {
    obj.setScore(packChunkKey(cx, cz), (tier + 1) | (sanctum ? SANCTUM_SCORE_BIT : 0));
  } catch (error) {
    reportCaughtError(SCOPE, "write bowels worldgen chunk score", error, { cooldownTicks: 200 });
  }
};

export const purgeChunkTier = (cx: number, cz: number): void => {
  const memKey = cx + "," + cz;
  chunkRecordCache.delete(memKey);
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

const hasLegacyCompletedSlice = (instance: BowelsWorldgenInstanceRef, relCx: number, relCz: number): boolean => {
  if (relCx < 0 || relCx > 14 || relCz < 0 || relCz > 3) return false;
  const tileName = "tile_" + Math.floor(relCx / 4);
  return instance.completed.includes(tileName);
};

const isSpireChunk = (relCx: number, relCz: number): boolean =>
  relCx >= 6 && relCx <= 7 && relCz >= 1 && relCz <= 3;

const probeSentinelNonAir = (dim: Dimension, cx: number, cz: number): boolean => {
  try {
    countRuntimeOperation("blockQueries");
    const sentinel = dim.getBlock({ x: cx * 16 + 8, y: SENTINEL_Y, z: cz * 16 + 8 });
    return !!sentinel && !sentinel.isAir;
  } catch {
    return false;
  }
};

const getSanctumSliceForChunk = (
  origin: Vector3,
  cx: number,
  cz: number,
  useSanctum: boolean
): BowelsSanctumSliceMeta | undefined => {
  if (!useSanctum) return undefined;
  const relCx = cx - Math.floor(origin.x / 16);
  const relCz = cz - Math.floor(origin.z / 16);
  if (relCx < 0 || relCx > 14 || relCz < 0 || relCz > 3) return undefined;
  return BOWELS_SANCTUM_SLICE_BY_CHUNK.get(relCx + "," + relCz);
};

const isChunkBeyondCavern = (origin: Vector3, cx: number, cz: number, activeRadius: number): boolean => {
  const centerX = origin.x + BOWELS_COMMAND_BLOCK_REL.x + 0.5;
  const centerZ = origin.z + BOWELS_COMMAND_BLOCK_REL.z + 0.5;
  const minX = cx * 16;
  const maxX = minX + 15;
  const minZ = cz * 16;
  const maxZ = minZ + 15;
  const nearX = Math.max(minX, Math.min(centerX, maxX));
  const nearZ = Math.max(minZ, Math.min(centerZ, maxZ));
  const dx = nearX - centerX;
  const dz = nearZ - centerZ;
  const limit = activeRadius + 24;
  return dx * dx + dz * dz > limit * limit;
};

export const isChunkUpToDate = (
  dim: Dimension,
  cx: number,
  cz: number,
  targetTier: BowelsTier,
  verifyPhysical = false,
  origin?: Vector3,
  instance?: BowelsWorldgenInstanceRef,
  useSanctum = false
): boolean => {
  const rec = getRecordedChunkRecord(cx, cz);
  if (rec === undefined) return false;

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

  if (rec.tier < targetTier) return false;

  if (useSanctum && origin && instance) {
    const slice = getSanctumSliceForChunk(origin, cx, cz, true);
    if (slice && !rec.sanctum && !hasLegacyCompletedSlice(instance, slice.cx, slice.cz) && !instance.completed.includes(slice.name)) {
      return false;
    }
  }

  return true;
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

const clampRangeToChunk = (
  chunkMin: number,
  chunkMax: number,
  rangeMin: number,
  rangeMax: number
): [number, number] | undefined => {
  const min = Math.max(chunkMin, rangeMin);
  const max = Math.min(chunkMax, rangeMax);
  return min <= max ? [min, max] : undefined;
};

const postProcessSanctumChunk = (
  dim: Dimension,
  origin: Vector3,
  slice: BowelsSanctumSliceMeta
): void => {
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;
  const cMinX = ox + slice.cx * 16;
  const cMaxX = cMinX + 15;
  const cMinZ = oz + slice.cz * 16;
  const cMaxZ = cMinZ + 15;

  // Main horizontal walkway floor strip (X = 0..228, Z = 30..34) clipped to this single chunk
  if (slice.cz === 1 || slice.cz === 2) {
    const xSpan = clampRangeToChunk(cMinX, cMaxX, ox + 0, ox + 228);
    const zSpan = clampRangeToChunk(cMinZ, cMaxZ, oz + 30, oz + 34);
    if (xSpan && zSpan) {
      const floorPerm = slice.cx >= 4 && slice.cx <= 11 ? witheredPlanksPerm() : hardenedFleshPerm();
      ensureSolidFloorRun(dim, xSpan[0], xSpan[1], oy + 6, zSpan[0], zSpan[1], floorPerm);
    }

    if (slice.cx === 0) {
      const clearZ = clampRangeToChunk(cMinZ, cMaxZ, oz + 30, oz + 34);
      if (clearZ) {
        dim.fillBlocks(
          new BlockVolume({ x: ox + 0, y: oy + 7, z: clearZ[0] }, { x: ox + 10, y: oy + 12, z: clearZ[1] }),
          airPerm()
        );
      }
    } else if (slice.cx === 14) {
      const clearZ = clampRangeToChunk(cMinZ, cMaxZ, oz + 30, oz + 34);
      if (clearZ) {
        dim.fillBlocks(
          new BlockVolume({ x: ox + 218, y: oy + 7, z: clearZ[0] }, { x: ox + 228, y: oy + 12, z: clearZ[1] }),
          airPerm()
        );
      }
    }
  }

  // Central landing & north/south cross corridor (X = 108..120)
  if (slice.cx === 6 || slice.cx === 7) {
    const padX = clampRangeToChunk(cMinX, cMaxX, ox + 108, ox + 120);
    const padZ = clampRangeToChunk(cMinZ, cMaxZ, oz + 38, oz + 47);
    if (padX && padZ) {
      ensureSolidFloorRun(dim, padX[0], padX[1], oy + 5, padZ[0], padZ[1], hardenedFleshPerm());
      ensureSolidFloorRun(dim, padX[0], padX[1], oy + 6, padZ[0], padZ[1], witheredPlanksPerm());
    }

    const nsX = clampRangeToChunk(cMinX, cMaxX, ox + 112, ox + 116);
    if (nsX) {
      if (slice.cz === 0) {
        ensureSolidFloorRun(dim, nsX[0], nsX[1], oy + 6, oz + 0, oz + 8, hardenedFleshPerm());
        dim.fillBlocks(
          new BlockVolume({ x: nsX[0], y: oy + 7, z: oz + 0 }, { x: nsX[1], y: oy + 12, z: oz + 8 }),
          airPerm()
        );
      } else if (slice.cz === 3) {
        ensureSolidFloorRun(dim, nsX[0], nsX[1], oy + 6, oz + 48, oz + 59, hardenedFleshPerm());
        dim.fillBlocks(
          new BlockVolume({ x: nsX[0], y: oy + 7, z: oz + 48 }, { x: nsX[1], y: oy + 12, z: oz + 59 }),
          airPerm()
        );
      }
    }
  }

  if (slice.cx === 7 && slice.cz === 2) {
    countRuntimeOperation("blockQueries");
    const coreVoxel = dim.getBlock({
      x: ox + BOWELS_COMMAND_BLOCK_REL.x,
      y: oy + BOWELS_COMMAND_BLOCK_REL.y,
      z: oz + BOWELS_COMMAND_BLOCK_REL.z
    });
    if (coreVoxel && !coreVoxel.isAir) {
      coreVoxel.setPermutation(airPerm());
    }
  }
};

const stampSanctumSlice = (
  dim: Dimension,
  origin: Vector3,
  tier: BowelsTier,
  slice: BowelsSanctumSliceMeta,
  instance: BowelsWorldgenInstanceRef,
  saveInstance: () => void
): boolean => {
  const cx = Math.floor(origin.x / 16) + slice.cx;
  const cz = Math.floor(origin.z / 16) + slice.cz;
  const slicePos = {
    x: origin.x + slice.offset[0],
    y: origin.y + slice.offset[1],
    z: origin.z + slice.offset[2]
  };

  if (!dim.isChunkLoaded({ x: cx * 16, y: 64, z: cz * 16 })) return false;

  try {
    if (isSpireChunk(slice.cx, slice.cz)) {
      dim.fillBlocks(
        new BlockVolume({ x: cx * 16, y: 44, z: cz * 16 }, { x: cx * 16 + 15, y: 63, z: cz * 16 + 15 }),
        hardenedFleshPerm()
      );
    }

    world.structureManager.place(slice.id, dim, slicePos, {
      includeEntities: false,
      waterlogged: false
    });
    postProcessSanctumChunk(dim, origin, slice);
    recordChunkState(cx, cz, tier, true);

    if (slice.cx === 7 && slice.cz === 2 && !instance.completed.includes("0,0")) {
      instance.completed[instance.completed.length] = "0,0";
      saveInstance();
    }
    return true;
  } catch (error) {
    reportCaughtError(SCOPE, "stamp bowels sanctum slice " + slice.id, error, { cooldownTicks: 60 });
    return false;
  }
};

const recordAdaptiveCooldown = (elapsedMs: number): void => {
  if (elapsedMs >= 8.0) {
    cooldownUntilTick = system.currentTick + 4;
  } else if (elapsedMs >= 4.0) {
    cooldownUntilTick = system.currentTick + 2;
  } else if (elapsedMs >= 2.0) {
    cooldownUntilTick = system.currentTick + 1;
  }
};

export const generateChunk = (
  dim: Dimension,
  cx: number,
  cz: number,
  tier: BowelsTier,
  origin: Vector3,
  instance: BowelsWorldgenInstanceRef,
  saveInstance?: () => void,
  useSanctum = false,
  tickStartMs?: number
): boolean => {
  const loadPos = { x: cx * 16, y: 64, z: cz * 16 };
  if (!dim.isChunkLoaded(loadPos)) return false;

  const existingRec = getRecordedChunkRecord(cx, cz);

  if (isChunkProtected(origin, instance, cx, cz)) {
    const sentinelPos = { x: cx * 16 + 8, y: SENTINEL_Y, z: cz * 16 + 8 };
    try {
      countRuntimeOperation("blockQueries");
      const existing = dim.getBlock(sentinelPos);
      if (existing?.isAir) {
        existing.setPermutation(hardenedFleshPerm());
      }
      if (probeSentinelNonAir(dim, cx, cz)) {
        recordChunkState(cx, cz, tier, existingRec?.sanctum ?? false);
        return true;
      }
    } catch (error) {
      reportCaughtError(SCOPE, "preserve protected bowels chunk", error, { cooldownTicks: 200 });
    }
    return false;
  }

  const slice = getSanctumSliceForChunk(origin, cx, cz, useSanctum);
  const needsSanctum =
    !!slice
    && !(existingRec?.sanctum ?? false)
    && !hasLegacyCompletedSlice(instance, slice.cx, slice.cz)
    && !instance.completed.includes(slice.name);

  if (slice && isSpireChunk(slice.cx, slice.cz)) {
    if (!needsSanctum && existingRec && existingRec.tier >= tier) {
      return false;
    }
    const opStart = clockNow();
    const ok = stampSanctumSlice(dim, origin, tier, slice, instance, saveInstance ?? (() => {}));
    if (ok) recordAdaptiveCooldown(clockNow() - opStart);
    return ok;
  }

  let didWork = false;

  if (existingRec === undefined || existingRec.tier < tier) {
    const opStart = clockNow();
    try {
      if (existingRec !== undefined && existingRec.tier < tier) {
        dim.placeFeature("decayed:bowels/carve_s" + tier, { x: cx * 16, y: 0, z: cz * 16 }, false);
      }
      const placed = dim.placeFeature("decayed:bowels/chunk_s" + tier, { x: cx * 16, y: 0, z: cz * 16 }, false);
      if (!placed || !probeSentinelNonAir(dim, cx, cz)) return false;
      recordChunkState(cx, cz, tier, existingRec?.sanctum ?? false);
      didWork = true;
      recordAdaptiveCooldown(clockNow() - opStart);
    } catch (error) {
      reportCaughtError(SCOPE, "place bowels chunk feature s" + tier, error, { cooldownTicks: 100 });
      return false;
    }
  }

  if (needsSanctum && slice) {
    const withinBudget = tickStartMs === undefined || clockNow() - tickStartMs < MAX_TICK_BUDGET_MS;
    if (!didWork || withinBudget) {
      const opStart = clockNow();
      const stamped = stampSanctumSlice(dim, origin, tier, slice, instance, saveInstance ?? (() => {}));
      if (stamped) {
        didWork = true;
        recordAdaptiveCooldown(clockNow() - opStart);
      }
    }
  }

  return didWork;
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

  const coreCx = Math.floor(px / 16);
  const coreCz = Math.floor(pz / 16);
  const coreRec = getRecordedChunkRecord(coreCx, coreCz);
  const hasSanctumCore =
    metrics.useSanctumStructure
    && ((coreRec?.sanctum ?? false) || hasLegacyCompletedSlice(instance, 7, 2) || instance.completed.includes("tile_1"));

  try {
    if (!hasSanctumCore) {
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

  const arrivalCx = Math.floor(ax / 16);
  const arrivalCz = Math.floor(az / 16);
  const rec = getRecordedChunkRecord(arrivalCx, arrivalCz);
  const usePlanks =
    ((rec?.sanctum ?? false) || hasLegacyCompletedSlice(instance, 7, 2) || instance.completed.includes("tile_1"))
    && az <= origin.z + 47;
  const floorPerm = usePlanks ? witheredPlanksPerm() : hardenedFleshPerm();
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

/**
 * Primes strictly the single landing chunk (+ pedestal if in that chunk) so initial teleport
 * completes in a single minimal step with zero multi-chunk stall.
 */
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

  if (!isChunkUpToDate(dim, arrivalCx, arrivalCz, metrics.tier, true, origin, instance, metrics.useSanctumStructure)) {
    generateChunk(dim, arrivalCx, arrivalCz, metrics.tier, origin, instance, saveInstance, metrics.useSanctumStructure);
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
  playerScanState.delete(playerId);
};

const enqueueTargetChunks = (
  dim: Dimension,
  target: BowelsPlayerGenTarget,
  centerCx: number,
  centerCz: number
): void => {
  const { instance, metrics, saveInstance } = target;
  const origin = bowelsOrigin(instance.index);
  const scanRadius = Math.min(metrics.chunkRadius, MAX_SCAN_RADIUS);
  const heading = computePlayerHeading(target.player);

  let minUngeneratedRing = scanRadius + 1;
  for (let dx = -scanRadius; dx <= scanRadius; dx++) {
    for (let dz = -scanRadius; dz <= scanRadius; dz++) {
      const cx = centerCx + dx;
      const cz = centerCz + dz;
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      if (ring > 0 && isChunkBeyondCavern(origin, cx, cz, metrics.activeRadius)) continue;
      if (!dim.isChunkLoaded({ x: cx * 16, y: 64, z: cz * 16 })) continue;
      if (!isChunkUpToDate(dim, cx, cz, metrics.tier, ring <= 1, origin, instance, metrics.useSanctumStructure)) {
        if (ring < minUngeneratedRing) minUngeneratedRing = ring;
      }
    }
  }

  if (minUngeneratedRing > scanRadius) return;

  const maxActiveRing = minUngeneratedRing <= 1 ? 1 : minUngeneratedRing === 2 ? 2 : scanRadius;

  for (let dx = -maxActiveRing; dx <= maxActiveRing; dx++) {
    for (let dz = -maxActiveRing; dz <= maxActiveRing; dz++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      if (ring > maxActiveRing) continue;
      const cx = centerCx + dx;
      const cz = centerCz + dz;
      if (ring > 0 && isChunkBeyondCavern(origin, cx, cz, metrics.activeRadius)) continue;
      if (!dim.isChunkLoaded({ x: cx * 16, y: 64, z: cz * 16 })) continue;
      if (isChunkUpToDate(dim, cx, cz, metrics.tier, ring <= 1, origin, instance, metrics.useSanctumStructure)) continue;

      let duplicate = false;
      for (let q = 0; q < chunkGenerationQueue.length; q++) {
        const queued = chunkGenerationQueue[q];
        if (queued.instanceId === instance.id && queued.cx === cx && queued.cz === cz) {
          if (ring < queued.ring) queued.ring = ring;
          duplicate = true;
          break;
        }
      }
      if (duplicate) continue;

      const rawDistSq = dx * dx + dz * dz;
      let fovBonus = 0;
      if (heading.hasHeading && rawDistSq > 0) {
        const cosAngle = (heading.x * dx + heading.z * dz) / Math.sqrt(rawDistSq);
        if (cosAngle >= 0.5) fovBonus = 60;
        else if (cosAngle >= 0.0) fovBonus = 30;
      }

      chunkGenerationQueue[chunkGenerationQueue.length] = {
        instanceId: instance.id,
        cx,
        cz,
        ring,
        priority: ring * 1000 + rawDistSq - fovBonus,
        tier: metrics.tier,
        useSanctum: metrics.useSanctumStructure,
        origin,
        instance,
        saveInstance
      };
    }
  }
};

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
  const tick = system.currentTick;
  let placedCount = 0;
  let needQueueRebuild = false;

  // 1. Always guarantee Ring 0 underfoot immediately (ignores cooldown/pressure)
  for (let tIdx = 0; tIdx < targets.length; tIdx++) {
    const target = targets[tIdx];
    const player = target.player;
    if (!player.isValid || player.dimension.id !== BOWELS_DIMENSION) continue;

    const { instance, metrics, saveInstance } = target;
    const origin = bowelsOrigin(instance.index);
    const centerCx = Math.floor(player.location.x / 16);
    const centerCz = Math.floor(player.location.z / 16);

    if (!isChunkUpToDate(dim, centerCx, centerCz, metrics.tier, true, origin, instance, metrics.useSanctumStructure)) {
      if (generateChunk(dim, centerCx, centerCz, metrics.tier, origin, instance, saveInstance, metrics.useSanctumStructure, tickStart)) {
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

    const prev = playerScanState.get(player.id);
    if (
      !prev
      || prev.cx !== centerCx
      || prev.cz !== centerCz
      || prev.tier !== metrics.tier
      || prev.useSanctum !== metrics.useSanctumStructure
      || tick >= prev.untilTick
    ) {
      needQueueRebuild = true;
      playerScanState.set(player.id, {
        cx: centerCx,
        cz: centerCz,
        tier: metrics.tier,
        useSanctum: metrics.useSanctumStructure,
        untilTick: tick + QUEUE_REFRESH_TICKS
      });
    }
  }

  if (tick < cooldownUntilTick && chunkGenerationQueue.length > 0) {
    setRuntimeGauge(SCOPE, "queueDepth", chunkGenerationQueue.length);
    return placedCount;
  }

  if (needQueueRebuild || chunkGenerationQueue.length === 0) {
    chunkGenerationQueue.length = 0;
    for (let tIdx = 0; tIdx < targets.length; tIdx++) {
      const target = targets[tIdx];
      if (!target.player.isValid || target.player.dimension.id !== BOWELS_DIMENSION) continue;
      const centerCx = Math.floor(target.player.location.x / 16);
      const centerCz = Math.floor(target.player.location.z / 16);
      enqueueTargetChunks(dim, target, centerCx, centerCz);
    }
    if (chunkGenerationQueue.length > 1) {
      chunkGenerationQueue.sort((a, b) => a.priority - b.priority);
    }
  }

  const highPressure = getSchedulerHealth().pressure >= 2;
  const maxPlacementsThisTick = 1;
  let consumed = 0;

  for (let i = 0; i < chunkGenerationQueue.length; i++) {
    if (placedCount >= maxPlacementsThisTick) break;
    if (clockNow() - tickStart >= MAX_TICK_BUDGET_MS && placedCount > 0) break;

    const candidate = chunkGenerationQueue[i];
    if (highPressure && candidate.ring >= 2) {
      break;
    }

    consumed = i + 1;
    if (isChunkUpToDate(dim, candidate.cx, candidate.cz, candidate.tier, false, candidate.origin, candidate.instance, candidate.useSanctum)) {
      continue;
    }

    if (
      generateChunk(
        dim,
        candidate.cx,
        candidate.cz,
        candidate.tier,
        candidate.origin,
        candidate.instance,
        candidate.saveInstance,
        candidate.useSanctum,
        tickStart
      )
    ) {
      placedCount++;
      if (candidate.useSanctum && candidate.cx === Math.floor(candidate.origin.x / 16) + 7 && candidate.cz === Math.floor(candidate.origin.z / 16) + 2) {
        ensureCorePedestal(dim, candidate.origin, bowelsMetricsForQuickCheck(candidate), candidate.instance);
      }
      if (!isChunkUpToDate(dim, candidate.cx, candidate.cz, candidate.tier, false, candidate.origin, candidate.instance, candidate.useSanctum)) {
        // Feature ran first, slice stamp deferred to next tick cleanly
        consumed = i;
      }
      break;
    }
  }

  if (consumed > 0) {
    chunkGenerationQueue.splice(0, consumed);
  }

  setRuntimeGauge(SCOPE, "queueDepth", chunkGenerationQueue.length);
  setRuntimeGauge(SCOPE, "retainedEntries", chunkRecordCache.size);
  return placedCount;
};

const bowelsMetricsForQuickCheck = (candidate: QueuedChunkCandidate): BowelsMetrics => ({
  tier: candidate.tier,
  scale: 1,
  activeRadius: 128,
  chunkRadius: 9,
  arrivalOffsetZ: 10,
  arrivalRel: { x: 114.5, y: 7, z: 42.5 },
  useSanctumStructure: candidate.useSanctum,
  hazardCap: 12,
  coreMaxHealth: 80
});

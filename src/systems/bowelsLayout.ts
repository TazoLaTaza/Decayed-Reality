import type { Entity } from "@minecraft/server";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isCatalystState, isStormSegment } from "../core/stormIdentity.js";
import { sbGet } from "../core/world.js";

export const BOWELS_DIMENSION = "decayed:bowels";
export const BOWELS_SPACING = 8192;
export const BOWELS_TILE = 32;
export const BOWELS_Y = 64;
export const BOWELS_FALL_Y = 38;
export const BOWELS_MAX_EXTENT = 1024;
export const MAX_BOWELS_INSTANCES = 256;

export type BowelsTier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const BOWELS_TIER_RADII = [14, 26, 42, 38, 72, 128, 192, 272, 416] as const;
export const BOWELS_ARRIVAL_OFFSETS_Z = [6, 14, 24, 20, 38, 10, 56, 96, 144] as const;
export const BOWELS_CORE_MAX_HEALTH = [32, 44, 56, 48, 64, 80, 104, 136, 176] as const;
const TIER_MIN_SCALES = [0.15, 0.24, 0.36, 0.52, 0.62, 0.98, 1.40, 1.95, 2.65] as const;

export interface BowelsMetrics {
  readonly tier: BowelsTier;
  readonly scale: number;
  readonly activeRadius: number;
  readonly chunkRadius: number;
  readonly arrivalOffsetZ: number;
  readonly arrivalRel: { readonly x: number; readonly y: number; readonly z: number };
  readonly useSanctumStructure: boolean;
  readonly hazardCap: number;
  readonly coreMaxHealth: number;
}

export type BowelsModuleKind = "core" | "cavity" | "hall" | "cavern" | "organ" | "lobe";
export interface BowelsModule { id: string; x: number; z: number; level: number; kind: BowelsModuleKind; }
export interface BowelsReturn {
  version: 1;
  instance: string;
  owner: string;
  dimension: string;
  position: { x: number; y: number; z: number };
  pending?: number;
}

export const bowelsLevel = (skin: number, variant: number, catalyst = false): number =>
  catalyst ? 0 : skin === 3 ? 5 : variant >= 12 ? 4 : variant >= 7 ? 3 : variant >= 4 ? 2 : 1;

export const bowelsOrigin = (index: number) => ({
  x: (index % 16) * BOWELS_SPACING + 4096,
  y: BOWELS_Y,
  z: Math.floor(index / 16) * BOWELS_SPACING + 4096
});

const RADII = [0, 1, 2, 3, 4, 6] as const;
export const bowelsModules = (level: number): BowelsModule[] => {
  const modules: BowelsModule[] = [];
  const limit = RADII[Math.max(0, Math.min(5, Math.floor(level)))];
  for (let ring = 0; ring <= limit; ring++) {
    for (let x = -ring; x <= ring; x++) {
      for (let z = -ring; z <= ring; z++) {
        if (Math.abs(x) + Math.abs(z) !== ring) continue;
        const first = RADII.findIndex(radius => radius >= ring);
        const kind: BowelsModuleKind =
          ring === 0 ? "core"
          : first === 1 ? "cavity"
          : first === 2 ? "hall"
          : first === 3 ? "cavern"
          : first === 4 ? "organ"
          : "lobe";
        modules[modules.length] = { id: x + "," + z, x: x * BOWELS_TILE, z: z * BOWELS_TILE, level: first, kind };
      }
    }
  }
  return modules;
};

export const bowelsTile = (origin: { x: number; z: number }, position: { x: number; z: number }): string =>
  Math.floor((position.x - origin.x + 16) / 32) + "," + Math.floor((position.z - origin.z + 16) / 32);

export const parseBowelsReturn = (raw: unknown): BowelsReturn | undefined => {
  if (typeof raw !== "string") return undefined;
  try {
    const v = JSON.parse(raw) as BowelsReturn;
    if (
      v.version === 1
      && typeof v.instance === "string"
      && typeof v.owner === "string"
      && typeof v.dimension === "string"
      && v.dimension !== BOWELS_DIMENSION
      && v.position
      && [v.position.x, v.position.y, v.position.z].every(Number.isFinite)
      && Math.abs(v.position.x) < 30_000_000
      && Math.abs(v.position.z) < 30_000_000
      && (v.pending === undefined || Number.isFinite(v.pending))
    ) {
      return v;
    }
  } catch {}
  return undefined;
};

// Hand-built Bowels Cavern Metadata extracted from b.mcworld
export const BOWELS_CAVERN_ORIGIN_MIN = { x: 369, y: 62, z: 390 } as const;
export const BOWELS_CAVERN_ORIGIN_MAX = { x: 597, y: 202, z: 449 } as const;
export const BOWELS_CAVERN_SIZE = { x: 229, y: 141, z: 60 } as const;
export const BOWELS_COMMAND_BLOCK_REL = { x: 114, y: 10, z: 32 } as const;
export const BOWELS_LANDING_REL = { x: 114.5, y: 7, z: 42.5 } as const;

export interface BowelsCavernTileMeta {
  readonly id: string;
  readonly name: string;
  readonly file: string;
  readonly size: readonly [number, number, number];
  readonly offset: readonly [number, number, number];
  readonly nonAirBlocks: number;
}

export const BOWELS_CAVERN_TILES: readonly BowelsCavernTileMeta[] = [
  { id: "decayed:bowels/tile_0", name: "tile_0", file: "tile_0.mcstructure", size: [64, 141, 60], offset: [0, 0, 0], nonAirBlocks: 4070 },
  { id: "decayed:bowels/tile_1", name: "tile_1", file: "tile_1.mcstructure", size: [64, 141, 60], offset: [64, 0, 0], nonAirBlocks: 14371 },
  { id: "decayed:bowels/tile_2", name: "tile_2", file: "tile_2.mcstructure", size: [64, 141, 60], offset: [128, 0, 0], nonAirBlocks: 5261 },
  { id: "decayed:bowels/tile_3", name: "tile_3", file: "tile_3.mcstructure", size: [37, 141, 60], offset: [192, 0, 0], nonAirBlocks: 2745 }
] as const;

const clampTier = (value: number | undefined): BowelsTier => {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(8, Math.trunc(value))) as BowelsTier;
};

const safeNumberProperty = (entity: Entity, key: string): number => {
  try {
    const raw = entity.getProperty(key);
    return typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
  } catch {
    return 0;
  }
};

const safeDynamicNumber = (entity: Entity, key: string): number => {
  try {
    countRuntimeOperation("dynamicReads");
    const raw = entity.getDynamicProperty(key);
    return typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
  } catch {
    return 0;
  }
};

const safeDynamicBool = (entity: Entity, key: string): boolean => {
  try {
    countRuntimeOperation("dynamicReads");
    return entity.getDynamicProperty(key) === true;
  } catch {
    return false;
  }
};

export const bowelsMetricsForTier = (tierInput: number, scaleInput?: number): BowelsMetrics => {
  const tier = clampTier(tierInput);
  const minScale = TIER_MIN_SCALES[tier];
  const rawScale = typeof scaleInput === "number" && Number.isFinite(scaleInput) ? scaleInput : minScale;
  const scale = Math.round(Math.max(0.15, Math.min(4.00, Math.max(minScale, rawScale))) * 1000) / 1000;
  const activeRadius = BOWELS_TIER_RADII[tier];
  const chunkRadius = Math.ceil((activeRadius + 16) / 16);
  const arrivalOffsetZ = Math.min(BOWELS_ARRIVAL_OFFSETS_Z[tier], activeRadius - 8);
  const arrivalRel = {
    x: 114.5,
    y: 7,
    z: 32 + arrivalOffsetZ + 0.5
  } as const;
  const useSanctumStructure = tier >= 5;
  const hazardCap = tier === 0 ? 1 : Math.min(20, 2 + tier * 2);
  const coreMaxHealth = BOWELS_CORE_MAX_HEALTH[tier];
  return {
    tier,
    scale,
    activeRadius,
    chunkRadius,
    arrivalOffsetZ,
    arrivalRel,
    useSanctumStructure,
    hazardCap,
    coreMaxHealth
  };
};

export const computeStormBowelsMetrics = (parent: Entity, previousMaxTier?: number): BowelsMetrics => {
  let skin = 0;
  let variant = 0;
  let mark = 0;
  try { skin = Number(parent.getComponent("minecraft:skin_id")?.value ?? 0); } catch {}
  try { variant = Number(parent.getComponent("minecraft:variant")?.value ?? 0); } catch {}
  try { mark = Number(parent.getComponent("minecraft:mark_variant")?.value ?? 0); } catch {}

  const catalyst = isCatalystState(parent) || skin === 4;
  const segment = isStormSegment(parent) || variant === 14 || variant === 15;

  const pts = Math.max(0, sbGet(parent, "ws_pts"));
  const dg = Math.max(0, sbGet(parent, "ws_dg"));
  const vg = Math.max(0, sbGet(parent, "ws_vg"));
  const pp = Math.max(0, sbGet(parent, "ws_pp"));

  const procLevelProp = Math.max(0, Math.floor(safeDynamicNumber(parent, "decayed:procedural_level")));
  const massProp = Math.max(0, Math.floor(safeDynamicNumber(parent, "decayed:mass")));
  const nativeShellEnabled = safeDynamicBool(parent, "decayed:native_shell_enabled");

  const procScaleX = Math.max(0, safeNumberProperty(parent, "decayed:proc_scale_x"));
  const procScaleY = Math.max(0, safeNumberProperty(parent, "decayed:proc_scale_y"));
  const procScaleZ = Math.max(0, safeNumberProperty(parent, "decayed:proc_scale_z"));
  const avgAxisScale = Math.floor((procScaleX + procScaleY + procScaleZ) / 3);

  let procActive = false;
  let stormCycle = "";
  try { procActive = parent.getProperty("decayed:proc_active") === true; } catch {}
  try {
    const cycleProp = parent.getProperty("decayed:storm_cycles");
    if (typeof cycleProp === "string") stormCycle = cycleProp;
  } catch {}

  const procLevel = Math.max(procLevelProp, massProp, pp, avgAxisScale);

  let rawTier: BowelsTier = 0;
  let rawScale = 0.15;

  if (segment) {
    rawTier = 3;
    rawScale = 0.52 + Math.min(0.18, vg / 80000);
  } else if (catalyst) {
    const stageIdx = mark >= 101 && mark <= 104 ? 10 : Math.max(0, Math.min(39, mark));
    if (stageIdx >= 26 || pts >= 224) {
      rawTier = 2;
      const frac = Math.min(1, Math.max(0, (stageIdx - 26) / 13, (pts - 224) / 676));
      rawScale = 0.36 + 0.19 * frac;
    } else if (stageIdx >= 10 || pts >= 30) {
      rawTier = 1;
      const frac = Math.min(1, Math.max(0, (stageIdx - 10) / 15, (pts - 30) / 194));
      rawScale = 0.24 + 0.12 * frac;
    } else {
      rawTier = 0;
      const frac = Math.min(1, Math.max(stageIdx / 9, pts / 30));
      rawScale = 0.15 + 0.09 * frac;
    }
  } else if ((procActive || nativeShellEnabled || procLevel > 0) && procLevel >= 1) {
    if (procLevel > 2500) {
      rawTier = 8;
      const logFrac = Math.min(1, Math.log2(1 + (procLevel - 2500) / 2500) / 4);
      rawScale = 2.65 + 1.35 * logFrac;
    } else {
      rawTier = 7;
      rawScale = 1.95 + 0.70 * (procLevel / 2500);
    }
  } else if (skin === 3 || (variant >= 16 && variant <= 22)) {
    rawTier = 6;
    const varFrac = variant >= 16 ? Math.min(1, (variant - 16) / 6) : 0;
    const scoreFrac = Math.min(1, vg / 40000);
    rawScale = 1.40 + 0.55 * Math.max(varFrac, scoreFrac);
  } else if (skin === 2 || stormCycle === "play_dead" || variant === 13) {
    rawTier = 5;
    rawScale = 1.25;
  } else if ((variant >= 7 && variant <= 12) || dg >= 26080) {
    rawTier = 5;
    const varFrac = variant >= 7 ? Math.min(1, (variant - 7) / 5) : 0;
    const scoreFrac = Math.min(1, Math.max(0, dg - 26080) / 30000);
    rawScale = 0.98 + 0.40 * Math.max(varFrac, scoreFrac);
  } else {
    rawTier = 4;
    const varFrac = variant >= 1 ? Math.min(1, (variant - 1) / 5) : 0;
    const scoreFrac = Math.min(1, dg / 26080);
    rawScale = 0.62 + 0.36 * Math.max(varFrac, scoreFrac);
  }

  const preservedTier = previousMaxTier !== undefined ? clampTier(previousMaxTier) : 0;
  const finalTier = Math.max(rawTier, preservedTier) as BowelsTier;
  return bowelsMetricsForTier(finalTier, rawScale);
};

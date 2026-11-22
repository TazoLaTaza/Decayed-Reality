import {DECADENCE_PALETTE,DECADENCE_NATURAL_SOURCE_IDS} from "./palette.js";
import type {DecadencePaletteEntry} from "./palette.js";
import type {Position} from "./network.js";
import {decadenceNoise,decadenceTerrainBiome} from "./biomes.js";
export type DecadenceSourceFamily = "grass" | "soil" | "gravel" | "sand" | "stone" | "wood" | "other";
export const forbiddenDecadenceTerrain = (id: string): boolean =>
  /mushroom|root_patch|flesh|stalagmite/.test(id);
const soil = ["minecraft:dirt", "minecraft:clay", "minecraft:gravel", "minecraft:mud"];
export const DECADENCE_MATERIAL_RULES = {
  grass: { sources: ["minecraft:grass", "minecraft:grass_block", "minecraft:moss_block"], variants: soil },
  soil: {
    sources: [
      "minecraft:dirt",
      "minecraft:coarse_dirt",
      "minecraft:dirt_with_roots",
      "minecraft:podzol",
      "minecraft:mycelium",
      "minecraft:mud",
      "minecraft:clay",
    ],
    variants: soil,
  },
  gravel: { sources: ["minecraft:gravel"], variants: ["minecraft:dirt", "minecraft:mud"] },
  sand: { sources: ["minecraft:sand", "minecraft:red_sand"], variants: [] },
  stone: { sources: [], variants: ["minecraft:stone", "minecraft:andesite"] },
  wood: { sources: [], variants: [] },
  other: { sources: [], variants: [] },
} satisfies Record<DecadenceSourceFamily, { sources: string[]; variants: string[] }>;
export const decadenceSourceFamily = (source: string): DecadenceSourceFamily => {
  for (const [family, rule] of Object.entries(DECADENCE_MATERIAL_RULES))
    if ((rule.sources as string[]).includes(source)) return family as DecadenceSourceFamily;
  return DECADENCE_NATURAL_SOURCE_IDS.has(source)
    ? "stone"
    : /wood|log|plank|stem|hyphae/.test(source)
      ? "wood"
      : "other";
};
export const materialHash = (x: number, y: number, z: number, seed: number): number => {
  let h =
    Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(seed, 2654435761);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
};
const soilStainSeed = (pos: Position, seed: number): number | undefined => {
  const gx = Math.floor(pos.x / 24),
    gz = Math.floor(pos.z / 24);
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      const h = materialHash(gx + dx, 0, gz + dz, seed + 137);
      if (h % 3) continue;
      const x = (gx + dx) * 24 + 4 + ((h >>> 4) % 16),
        z = (gz + dz) * 24 + 4 + ((h >>> 12) % 16),
        angle = ((h % 360) * Math.PI) / 180,
        px = pos.x - x,
        pz = pos.z - z;
      const u =
          (px * Math.cos(angle) + pz * Math.sin(angle)) / 1.35 +
          (decadenceNoise(pos.x / 5, pos.z / 5, seed + 71) - 0.5) * 8,
        v =
          (-px * Math.sin(angle) + pz * Math.cos(angle)) * 1.35 +
          (decadenceNoise(pos.x / 4, pos.z / 4, seed + 83) - 0.5) * 7;
      const radius = (3 + ((h >>> 20) % 3)) * Math.sqrt(3),
        border = (decadenceNoise(pos.x / 2, pos.z / 2, seed + 19) - 0.5) * 5;
      if (Math.hypot(u, v) < radius + border) return h;
    }
};
export const soilStain = (pos: Position, seed: number): boolean => soilStainSeed(pos, seed) !== undefined;
export const selectDecadenceMaterial = (
  source: string,
  pos: Position,
  seed: number,
): { entry: DecadencePaletteEntry; family: DecadenceSourceFamily; variant: boolean } | undefined => {
  let primary = DECADENCE_PALETTE[source];
  const family = decadenceSourceFamily(source);
  if (!primary || forbiddenDecadenceTerrain(primary.id)) return;
  const biome =
    source === "minecraft:grass" || source === "minecraft:grass_block"
      ? decadenceTerrainBiome(pos, seed)
      : -1;
  if (biome >= 0) {
    const palettes = [
        ["minecraft:dirt", "minecraft:cobblestone"],
        ["minecraft:stone", "minecraft:dirt"],
        ["minecraft:stone", "minecraft:cobblestone"],
      ],
      blend = decadenceNoise(
        (pos.x + (decadenceNoise(pos.x / 3, pos.z / 3, seed + 51) - 0.5) * 5) / 4,
        pos.z / 4,
        seed + biome * 67,
      );
    return { entry: DECADENCE_PALETTE[palettes[biome][blend > 0.5 ? 1 : 0]], family, variant: true };
  }
  const variants = DECADENCE_MATERIAL_RULES[family].variants
    .map((id) => DECADENCE_PALETTE[id])
    .filter((entry) => entry && !forbiddenDecadenceTerrain(entry.id) && entry.id !== primary.id);
  if (
    (family === "grass" || family === "soil") &&
    (DECADENCE_NATURAL_SOURCE_IDS.has(source) || source === "minecraft:grass") &&
    !Object.keys(primary.states).length
  ) {
    const warp = (decadenceNoise(pos.x / 7, pos.z / 7, seed + 31) - 0.5) * 8;
    if (decadenceNoise((pos.x + warp) / 11, (pos.z - warp) / 9, seed + 317) > 0.72)
      return { entry: DECADENCE_PALETTE["minecraft:dirt"], family, variant: true };
  }
  const stain =
    variants.length && DECADENCE_NATURAL_SOURCE_IDS.has(source) && !Object.keys(primary.states).length
      ? soilStainSeed(pos, seed)
      : undefined;
  if (stain !== undefined) return { entry: variants[(stain >>> 8) % variants.length], family, variant: true };
  return { entry: primary, family, variant: false };
};

import type { Entity } from "@minecraft/server";
export const isGrassTerrain = (id: string): boolean =>
  id === "minecraft:grass_block" || id === "minecraft:grass";
export const isDestroyerClusterSource = (source: Entity): boolean =>
  source.typeId === "minecraft:ender_dragon" && source.getComponent("minecraft:skin_id")?.value === 1;
export type ClusterStage = { devour: boolean; phase: number; growth: number; commanded?: boolean };
export const NORMAL_CLUSTER_VARIANTS = 11,
  FLAT_CLUSTER_VARIANTS = 14;
export const destroyerProgress = (phase: number): number =>
  Math.max(0, Math.min(1, ((Number.isFinite(phase) ? phase : 1) - 1) / 11));
export const destroyerGrassKind = (
  phase: number,
  flat: boolean,
  seed: number,
): "flat" | "single" | "glue" | "normal" => {
  const roll = (seed >>> 0) / 4294967296;
  if (!flat) return roll < 0.65 ? "single" : roll < 0.98 ? "glue" : "normal";
  const chance = 0.75 + 0.2 * destroyerProgress(phase);
  if (roll < chance) return "flat";
  const remainder = (roll - chance) / (1 - chance);
  return remainder < 0.7 ? "single" : "glue";
};
export const catalystProgress = (raw: number): number =>
  Math.max(0, Math.min(1, (raw >= 101 && raw <= 104 ? 10 : raw) / 39));
export const clusterVariantRange = (stage: ClusterStage, flat = false): readonly [number, number] => {
  const last = flat ? FLAT_CLUSTER_VARIANTS : NORMAL_CLUSTER_VARIANTS;
  if (!stage.devour) {
    if (stage.commanded) return [1, 1 + Math.floor(catalystProgress(stage.phase) * 5)];
    return [1, 1 + Math.floor(destroyerProgress(stage.phase) * (last - 1))];
  }
  const phase = Math.max(1, Math.min(7, Math.floor(stage.phase)));
  return [[4, 5, 6, 7, 8, 8, 8][phase - 1], Math.min(last, 8 + phase - 1)];
};
export const selectPhaseClusterVariant = (stage: ClusterStage, flat: boolean, seed: number): number => {
  const [min, max] = clusterVariantRange(stage, flat),
    growth = Math.max(0, Number.isFinite(stage.growth) ? stage.growth : 0);
  const bias = stage.devour
    ? 1 + (Math.max(1, stage.phase) - 1) / 6 + (3 * growth) / (growth + 10)
    : stage.commanded
      ? 1 + 1.5 * catalystProgress(stage.phase)
      : 1 + 3 * destroyerProgress(stage.phase);
  const roll = (seed >>> 0) / 4294967296;
  return Math.min(max, min + Math.floor(Math.pow(roll, 1 / bias) * (max - min + 1))) - 1;
};

export const BROKEN_MIND_ITEM = "decayed:broken_mind";
export const BROKEN_MIND_OPACITIES = [0.1, 0.2, 0.35, 0.65, 1] as const;
export const brokenMindItemId = (stage: number, variant: number): string => {
  const s = Math.max(1, Math.min(5, Math.floor(stage) || 1)),
    v = Math.max(1, Math.min(3, Math.floor(variant) || 1));
  return s === 5 && v === 1 ? BROKEN_MIND_ITEM : BROKEN_MIND_ITEM + "_" + v + "_stage_" + s;
};
const items = new Set(
  BROKEN_MIND_OPACITIES.flatMap((_, stage) =>
    [1, 2, 3].map((variant) => brokenMindItemId(stage + 1, variant)),
  ),
);
export const isBrokenMindItem = (id: string): boolean => items.has(id);

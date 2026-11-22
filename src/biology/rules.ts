export const SICKNESS_EXPOSURE = 400,
  SICKNESS_STEP = 12000,
  SICKNESS_MAX = 19;
export const sicknessStage = (age: number): number =>
  Math.min(SICKNESS_MAX, 1 + Math.floor(Math.max(0, age) / SICKNESS_STEP));
export const sicknessCap = (age: number): number => 20 - sicknessStage(age);
export const sicknessDiseaseStage = (
  age: number,
  duration = SICKNESS_STEP * 4,
): number =>
  Math.min(5, 1 + Math.floor(Math.max(0, age) / Math.max(1, duration)));
export const sicknessStageProgress = (
  age: number,
  duration = SICKNESS_STEP * 4,
): number => {
  const stage = sicknessDiseaseStage(age, duration),
    lower = (stage - 1) * Math.max(1, duration),
    upper = stage * Math.max(1, duration);
  return stage === 5
    ? 1
    : Math.max(0, Math.min(1, (age - lower) / (upper - lower)));
};
export const sicknessMobTypes = new Map(
  [
    "cat",
    "chicken",
    "cow",
    "sheep",
    "creeper",
    "iron_golem",
    "mooshroom",
    "parrot",
    "pig",
    "pillager",
    "skeleton",
    "spider",
    "vindicator",
    "wolf",
    "zombie",
  ].map((name) => ["minecraft:" + name, "decayed:withered_" + name]),
);
const originalCorruptedGround = new Set([
  "decayed:decayed_sand",
  "decayed:decayed_wood_stairs",
  "decayed:decayed_wood",
  "decayed:decayed_stone_stair",
  "decayed:decayed_stone_slab",
  "decayed:decayed_stone",
  "decayed:decayed_sandstone_wall",
  "decayed:decayed_sandstone_stairs",
  "decayed:decayed_sandstone_slab",
  "decayed:decayed_sandstone",
  "decayed:decayed_plank_slab",
  "decayed:decayed_plank_fence",
  "decayed:decayed_planks",
  "decayed:decayed_mushroom",
  "decayed:decayed_log",
  "decayed:decayed_leaves",
  "decayed:decayed_dust",
  "decayed:decayed_dirt",
  "decayed:decayed_cobblestone_wall",
  "decayed:decayed_cobblestone_stairs",
  "decayed:decayed_cobblestone_slab",
  "decayed:decayed_cobblestone",
]);
export const corruptedGround = (id: string): boolean =>
  id.startsWith("decayed:withered_") || originalCorruptedGround.has(id);
export const crumblingBlocks = new Set(
  [
    "stone",
    "deepslate",
    "tuff",
    "andesite",
    "diorite",
    "granite",
    "dirt",
    "gravel",
    "sand",
    "red_sand",
  ].map((id) => "minecraft:" + id),
);
export const activeCycle = (cycle: string): boolean =>
  cycle === "destroyer" || cycle === "charged" || cycle === "devour";
export const distanceSquared = (
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

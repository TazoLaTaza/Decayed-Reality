import type {Position} from "./network.js";
import {DECADENCE_PALETTE} from "./palette.js";
import {corruptionHash} from "./stamps.js";
export type ReclamationCell = {
  type: string;
  states: Record<string, string | number | boolean>;
  wet?: boolean;
  solid: boolean;
};
export type ReclamationPlan = { type: string; states?: Record<string, string | number | boolean> };
const originals = new Map(Object.entries(DECADENCE_PALETTE).map(([source, entry]) => [entry.id, source]));
const soils = new Set([
  "minecraft:grass_block",
  "minecraft:dirt",
  "minecraft:coarse_dirt",
  "minecraft:dirt_with_roots",
  "minecraft:moss_block",
  "minecraft:mud",
  "minecraft:clay",
  "minecraft:podzol",
]);
export const reclamationPlan = (
  cell: ReclamationCell,
  kind: number,
  pos: Position,
  dimension: string,
  read: (pos: Position) => ReclamationCell | undefined,
): ReclamationPlan | "defer" => {
  const hash = corruptionHash(pos.x, pos.y, pos.z, 71),
    source = originals.get(cell.type),
    above = read({ ...pos, y: pos.y + 1 });
  if (!above) return "defer";
  if (cell.wet) return { type: "minecraft:water" };
  if (
    kind === 1 ||
    kind === 3 ||
    (/grass|vine|roots|root_patch|mushroom|stalagmite|flower|bush/.test(cell.type) && !cell.solid)
  ) {
    const below = read({ ...pos, y: pos.y - 1 });
    if (!below) return "defer";
    if (soils.has(below.type))
      return {
        type: [
          "minecraft:moss_carpet",
          "minecraft:short_grass",
          "minecraft:fern",
          "minecraft:azalea",
          "minecraft:flowering_azalea",
        ][hash % 5],
      };
    if (/vein|vine/.test(cell.type)) {
      let mask = 0;
      for (const [dx, dz, bit] of [
        [0, 1, 1],
        [-1, 0, 2],
        [0, -1, 4],
        [1, 0, 8],
      ]) {
        const support = read({ x: pos.x + dx, y: pos.y, z: pos.z + dz });
        if (!support) return "defer";
        if (support.solid) mask |= bit;
      }
      if (mask) return { type: "minecraft:vine", states: { vine_direction_bits: mask } };
    }
    return { type: "minecraft:air" };
  }
  if (source && /stairs|slab|wall|fence|button|pressure_plate|trapdoor|door/.test(source)) {
    if (source.includes("stairs"))
      return {
        type: source,
        states: {
          weirdo_direction: Math.max(
            0,
            ["east", "west", "south", "north"].indexOf(String(cell.states["minecraft:cardinal_direction"])),
          ),
          upside_down_bit: cell.states["minecraft:vertical_half"] === "top",
        },
      };
    return { type: source };
  }
  if (/log|wood|stem|hyphae/.test(cell.type))
    return { type: "minecraft:oak_log", states: { pillar_axis: cell.states.pillar_axis ?? "y" } };
  if (/leaves/.test(cell.type)) return { type: "minecraft:azalea_leaves", states: { persistent_bit: true } };
  if (dimension === "minecraft:nether")
    return { type: hash % 3 ? "minecraft:basalt" : "minecraft:blackstone" };
  if (dimension === "minecraft:the_end")
    return { type: hash % 4 ? "minecraft:end_stone" : "minecraft:moss_block" };
  if (/sand|gravel/.test(cell.type))
    return { type: /gravel/.test(cell.type) ? "minecraft:gravel" : "minecraft:sand" };
  if (/ice|snow/.test(cell.type)) return { type: "minecraft:packed_ice" };
  if (/solidified_decadence/.test(cell.type)) return { type: hash % 2 ? "minecraft:clay" : "minecraft:mud" };
  const exposed = above.type === "minecraft:air" || !above.solid;
  if (exposed)
    return {
      type: [
        "minecraft:grass_block",
        "minecraft:moss_block",
        "minecraft:coarse_dirt",
        "minecraft:dirt_with_roots",
        "minecraft:grass_block",
      ][hash % 5],
    };
  return {
    type: /dirt|grass|flesh/.test(cell.type)
      ? "minecraft:dirt"
      : source && /stone|andesite|diorite|granite|deepslate|tuff/.test(source)
        ? source
        : "minecraft:stone",
  };
};

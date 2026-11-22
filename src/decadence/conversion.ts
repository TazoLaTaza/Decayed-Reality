import {DECADENCE_PALETTE,DECADENCE_SLABS,DECADENCE_NATURAL_SOURCE_IDS} from "./palette.js";
import type {DecadencePaletteEntry} from "./palette.js";
import type {Position} from "./network.js";
import {selectDecadenceMaterial,forbiddenDecadenceTerrain} from "./materials.js";
import {WITHERING_GRASS} from "./config.js";
export type BlockStates = Record<string, string | number | boolean>;
export type ConversionPlan = { type: string; states: BlockStates; waterlogged: boolean };
const directions = ["east", "west", "south", "north"];
export const planDecadenceConversion = (
  type: string,
  source: BlockStates,
  waterlogged = false,
  region?: { pos: Position; seed: number },
): ConversionPlan | undefined => {
  if (type === WITHERING_GRASS) {
    type = "minecraft:grass_block";
    source = {};
  }
  if (/(?:^|_)(?:log|wood|leaves|stem|hyphae)(?:_|$)/.test(type.split(":")[1] ?? "")) return;
  let entry: DecadencePaletteEntry | undefined = DECADENCE_PALETTE[type];
  if (entry && forbiddenDecadenceTerrain(entry.id)) return;
  if (
    entry &&
    region &&
    !waterlogged &&
    DECADENCE_NATURAL_SOURCE_IDS.has(type) &&
    Object.keys(entry.states).every((key) => key === "decayed:variant")
  )
    entry = selectDecadenceMaterial(type, region.pos, region.seed)?.entry;
  const legacy = Object.keys(source).find((key) => /^stone_slab_type/.test(key));
  if (legacy && /^minecraft:(double_)?stone_block_slab[234]?$/.test(type)) {
    const family = String(source[legacy]);
    entry =
      DECADENCE_SLABS[
        family === "stone"
          ? "stone_slab"
          : family === "cobblestone"
            ? "cobblestone_slab"
            : family === "sandstone"
              ? "sandstone_slab"
              : family === "smooth_sandstone"
                ? "smooth_sandstone_slab"
                : family === "cut_sandstone"
                  ? "cut_sandstone_slab"
                  : ""
      ];
  }
  if (!entry || (waterlogged && !entry.waterloggable)) return;
  const states: BlockStates = {},
    supports = (key: string) => key in entry!.states;
  const put = (key: string, value: string | number | boolean): boolean => {
    const allowed = entry!.states[key];
    if (!allowed) return false;
    if (Array.isArray(allowed) && !allowed.includes(value)) return false;
    states[key] = value;
    return true;
  };
  for (const [key, value] of Object.entries(source)) put(key, value);
  if (
    type === "minecraft:snow_layer" &&
    (!Number.isInteger(source.height) ||
      Number(source.height) < 0 ||
      Number(source.height) > 7 ||
      !put("custom:layer_state", Number(source.height)))
  )
    return;
  if (
    source.weirdo_direction !== undefined &&
    !put("minecraft:cardinal_direction", directions[Number(source.weirdo_direction)])
  )
    return;
  if (
    source.upside_down_bit !== undefined &&
    !put("minecraft:vertical_half", source.upside_down_bit ? "top" : "bottom")
  )
    return;
  if (
    source.top_slot_bit !== undefined &&
    !put("minecraft:vertical_half", source.top_slot_bit ? "top" : "bottom")
  )
    return;
  if (source.pillar_axis !== undefined) {
    const face = source.pillar_axis === "x" ? "east" : source.pillar_axis === "z" ? "north" : "up";
    if (!put("minecraft:facing_direction", face) && !put("minecraft:block_face", face)) return;
  }
  if (type.includes("double_") && type.includes("slab") && !put("decayed:is_double", true)) return;
  if (source.redstone_signal !== undefined) {
    const signal = Number(source.redstone_signal);
    if ((signal !== 0 && signal !== 15) || !put("decayed:powered_bit", signal === 15)) return;
  }
  for (const side of ["north", "south", "east", "west"]) {
    const value = source["minecraft:connection_" + side];
    if (
      value !== undefined &&
      !supports("minecraft:connection_" + side) &&
      !put("decayed:connection_" + side, value)
    )
      return;
  }
  for (const side of ["north", "south", "east", "west"]) {
    const value = source["wall_connection_type_" + side];
    if (value !== undefined) {
      if (value === "tall") return;
      if (
        !put("minecraft:connection_" + side, value !== "none") &&
        !put("decayed:wall_connection_type_" + side, value !== "none")
      )
        return;
    }
  }
  if (source.wall_post_bit === false && !supports("decayed:wall_post_bit")) return;
  for (const key of ["open_bit", "powered_bit", "button_pressed_bit", "in_wall_bit"]) {
    if (source[key] !== undefined) {
      const target =
        key === "open_bit" && entry.id.endsWith("fence_gate") ? "decayed:gate_open_bit" : "decayed:" + key;
      if (!put(target, target.endsWith("gate_open_bit") ? Number(source[key]) : !!source[key])) return;
    }
  }
  if (source.direction !== undefined) {
    if (!put("minecraft:cardinal_direction", ["south", "west", "north", "east"][Number(source.direction)]))
      return;
  }
  if (source.facing_direction !== undefined) {
    if (
      !put(
        "minecraft:block_face",
        ["down", "up", "north", "south", "west", "east"][Number(source.facing_direction)],
      )
    )
      return;
  }
  if (source.torch_facing_direction !== undefined) {
    if (source.torch_facing_direction !== "top" || !put("minecraft:block_face", "up")) return;
  }
  if (source["minecraft:corner"] !== undefined && !supports("minecraft:corner")) return;
  return { type: entry.id, states, waterlogged };
};

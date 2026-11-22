import { system } from "@minecraft/server";
import {isDecadenceCorruptionBlock} from "../decadence/palette.js";
import {isStormAbsorptionProtectedBlock,isStormTerrainException} from "../clusters/sourceEligibility.js";
import type { Block } from "@minecraft/server";
import { Config } from "../customComponents/config.js";

export type StormBlockFilters = {
  eatObsidian: boolean;
  eatLiquids: boolean;
  eatBedrock: boolean;
  eatCmdBlocks: boolean;
  eatBarrier: boolean;
  eatStructureBlocks: boolean;
};
let nextTick = -1,
  cached: StormBlockFilters;
let lastFilters: StormBlockFilters | undefined,
  excluded: string[] = [];
export const getStormBlockFilters = (): StormBlockFilters => {
  if (cached && system.currentTick < nextTick) return cached;
  nextTick = system.currentTick + 40;
  const enabled = (key: string) => Config.get(`stormBehavior.destruction.filters.${key}`, false) !== false;
  return (cached = {
    eatObsidian: enabled("eat_obsidian"),
    eatLiquids: enabled("eat_liquids"),
    eatBedrock: enabled("eat_bedrock"),
    eatCmdBlocks: enabled("eat_command_blocks"),
    eatBarrier: enabled("eat_barrier"),
    eatStructureBlocks: enabled("eat_structure_blocks"),
  });
};
export const excludedStormBlocks = (filters: StormBlockFilters): string[] => {
  if (filters === lastFilters) return excluded;
  const out: string[] = ["decayed:super_beacon", "decayed:storm_catalyst_collision"];
  if (!filters.eatLiquids)
    out.push("minecraft:water", "minecraft:flowing_water", "minecraft:lava", "minecraft:flowing_lava");
  if (!filters.eatBedrock) out.push("minecraft:bedrock");
  if (!filters.eatCmdBlocks)
    out.push(
      "minecraft:command_block",
      "minecraft:chain_command_block",
      "minecraft:repeating_command_block",
      "decayed:command_block",
    );
  if (!filters.eatBarrier) out.push("minecraft:barrier");
  if (!filters.eatStructureBlocks) out.push("minecraft:structure_block", "minecraft:structure_void");
  if (!filters.eatObsidian) out.push("minecraft:obsidian");
  lastFilters = filters;
  return (excluded = out);
};
export const canStormDestroy = (
  block: Block | undefined,
  filters: StormBlockFilters = getStormBlockFilters(),
): boolean => {
  if (!block) return false;
  const id = block.typeId;
  return (
    id !== "minecraft:air" &&
    !isStormAbsorptionProtectedBlock(id) &&
    (!isDecadenceCorruptionBlock(id) || isStormTerrainException(id)) &&
    !excludedStormBlocks(filters).includes(id)
  );
};

import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { BlockPermutation } from "@minecraft/server";
import type { Dimension, Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";

const NON_SUPPORT =
  /(?:_leaves|_sapling|_flower|_torch|_vine|_candle|_rail|_carpet|_pressure_plate|_button|_door|_trapdoor|_fence|_wall|_slab|_sign|_banner)$/;
const PROTECTED = new Set([
  "minecraft:bedrock",
  "minecraft:barrier",
  "minecraft:structure_block",
  "minecraft:structure_void",
  "minecraft:command_block",
  "minecraft:chain_command_block",
  "minecraft:repeating_command_block",
  "minecraft:end_portal_frame",
  "minecraft:end_portal",
  "minecraft:nether_portal",
  "minecraft:reinforced_deepslate",
  "decayed:command_block",
]);

export const igniteTormentedCreeperBlast = (
  dimension: Dimension,
  location: Vector3,
  fireId: string,
  radius: number,
): number => {
  let fire: BlockPermutation;
  try {
    fire = BlockPermutation.resolve(fireId);
  } catch (error) {
    reportCaughtError("systems/tormentedCreeperFire", "resolve tormented fire", error);
    return 0;
  }
  const center = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) };
  const maxRadius = Math.max(0, Math.min(6, Math.floor(radius)));
  const seen = new Set<string>();
  let attempts = 0,
    placed = 0;
  for (let ring = 0; ring <= maxRadius && placed < 12 && attempts < 96; ring++) {
    for (let dx = -ring; dx <= ring && placed < 12 && attempts < 96; dx++) {
      for (let dz = -ring; dz <= ring && placed < 12 && attempts < 96; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring || dx * dx + dz * dz > maxRadius * maxRadius)
          continue;
        for (let dy = 2; dy >= -maxRadius - 2 && attempts < 96; dy--) {
          const at = { x: center.x + dx, y: center.y + dy, z: center.z + dz };
          const key = `${at.x},${at.y},${at.z}`;
          if (seen.has(key)) continue;
          seen.add(key);
          attempts++;
          try {
            const bounds = dimension.heightRange;
            if (at.y <= bounds.min || at.y > bounds.max) continue;
            const target = (countRuntimeOperation("blockQueries"), dimension.getBlock(at)),
              support =
                (countRuntimeOperation("blockQueries"),
                dimension.getBlock({ x: at.x, y: at.y - 1, z: at.z }));
            if (
              !target ||
              !support ||
              target.typeId !== "minecraft:air" ||
              support.isAir ||
              support.isLiquid ||
              support.isWaterlogged ||
              PROTECTED.has(support.typeId) ||
              NON_SUPPORT.test(support.typeId)
            )
              continue;
            target.setPermutation(fire);
            placed++;
            break;
          } catch (error) {
            reportCaughtError("systems/tormentedCreeperFire", "skip inaccessible fire placement", error, {
              cooldownTicks: 80,
            });
          }
        }
      }
    }
  }
  return placed;
};

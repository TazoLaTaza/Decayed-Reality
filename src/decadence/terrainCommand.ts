import {world} from "@minecraft/server";
import type {Dimension,Vector3} from "@minecraft/server";
import {Config} from "../customComponents/config.js";
import {planDecadenceConversion} from "./conversion.js";
import {DECADENCE_CORRUPTED_IDS} from "./palette.js";
import {DECADENCE_STARTER} from "./config.js";
import {decadenceReady,startDecadenceColony} from "./runtime.js";

export const startTerrainCorruption = (dimension: Dimension, location: Vector3, radius: number) => {
  decadenceReady();
  if (Config.get<boolean>("decadence.enabled", true) === false)
    throw new Error("Enable Decadence growth before starting terrain corruption.");
  if (!world.gameRules.mobGriefing) throw new Error("Terrain corruption requires mobGriefing.");
  if (![location.x, location.y, location.z].every(Number.isFinite))
    throw new Error("Invalid terrain location.");
  const origin = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) },
    height = dimension.heightRange;
  let probes = 0,
    unloaded = false;
  search: for (let ring = 0; ring <= radius; ring++)
    for (let x = -ring; x <= ring; x++)
      for (let z = -ring; z <= ring; z++) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== ring) continue;
        for (const dy of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7, -8, 8]) {
          if (++probes > 128) break search;
          const pos = { x: origin.x + x, y: origin.y + dy, z: origin.z + z };
          if (pos.y <= height.min || pos.y >= height.max) continue;
          if (!dimension.isChunkLoaded(pos)) {
            unloaded = true;
            continue;
          }
          const block = dimension.getBlock(pos),
            ground = dimension.getBlock({ ...pos, y: pos.y - 1 });
          if (
            !block ||
            !ground ||
            (!block.isAir && block.typeId !== DECADENCE_STARTER) ||
            ground.getComponent("minecraft:inventory")
          )
            continue;
          if (
            !DECADENCE_CORRUPTED_IDS.has(ground.typeId) &&
            !planDecadenceConversion(ground.typeId, ground.permutation.getAllStates(), ground.isWaterlogged)
          )
            continue;
          const colony = startDecadenceColony(dimension, pos);
          return `Decadence colony ${colony.id}: ground starter at ${colony.origin.x}, ${colony.origin.y}, ${colony.origin.z}. Veins, terrain and foliage grow through bounded patches. Progress: /decayed:decadence info; colony: /decayed:decadence info ${colony.id}.`;
        }
      }
  throw new Error(
    unloaded
      ? "No loaded, corruptible surface found nearby. Move into a loaded chunk and retry."
      : "No empty starter position above corruptible terrain within 8 vertical blocks. Aim near natural ground.",
  );
};

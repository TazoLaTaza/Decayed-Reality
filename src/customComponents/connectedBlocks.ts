import {BlockPermutation,system,world} from "@minecraft/server";
import type {Block,BlockCustomComponent} from "@minecraft/server";
import {connectedBlocks} from "../content/connectedBlocks.js";
import {state,withState} from "../content/blockState.js";
import {veinSupport,isSurfaceLayer} from "../decadence/fleshVeins.js";
import {corruptionHash} from "../decadence/stamps.js";
import {DECADENCE_CORRUPTED_IDS} from "../decadence/palette.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {profileCallback,countRuntimeOperation,setRuntimeGauge} from "../core/RuntimePerformance.js";
import {onFallingTerrainChanged} from "../falling_block/terrainChanged.js";
import {surfacePlants} from "../content/plantSupport.js";
onFallingTerrainChanged((dimension, pos) => connectedBlocks.changed(dimension, pos));
const changed = (block: Block) => connectedBlocks.changed(block.dimension.id, block.location);
export const plantSupportComponent: BlockCustomComponent = {
  onPlace: ({ block }) => changed(block),
  onBreak: ({ block }) => changed(block),
  onRandomTick: ({ block }) => connectedBlocks.enqueue(block.dimension.id, block.location),
};

export const grassVariantsComponent: BlockCustomComponent = {
  beforeOnPlayerPlace: (event) => {
    const p = event.block.location;
    event.permutationToPlace = withState(
      event.permutationToPlace,
      "decayed:variant",
      corruptionHash(p.x, p.y, p.z, 0) % 5,
    );
  },
  onPlace: ({ block }) => {
    const p = block.location,
      variant = corruptionHash(p.x, p.y, p.z, 0) % 5;
    if (state(block.permutation, "decayed:variant") !== variant)
      block.setPermutation(withState(block.permutation, "decayed:variant", variant));
  },
};
const onBlockChanged = profileCallback("blocks/connections/change", ({ block }: { block: Block }) =>
  changed(block),
);
for (const event of [
  world.afterEvents.playerPlaceBlock,
  world.afterEvents.playerBreakBlock,
  world.afterEvents.blockExplode,
])
  event.subscribe(onBlockChanged);
system.runInterval(
  profileCallback("blocks/connections", () => {
    if (!connectedBlocks.pending) return;
    const nativeBlocks = new Map<string, Block>();
    connectedBlocks.step({
      read: (id, pos) => {
        try {
          const dimension = world.getDimension(id);
          if (pos.y < dimension.heightRange.min || pos.y >= dimension.heightRange.max)
            return { type: "minecraft:air", states: {}, solid: false };
          if (!dimension.isChunkLoaded(pos)) return;
          countRuntimeOperation("blockQueries");
          const block = dimension.getBlock(pos),
            solid = !!block && veinSupport(block);
          if (block) nativeBlocks.set(id + ":" + pos.x + "," + pos.y + "," + pos.z, block);
          return block
            ? {
                type: block.typeId,
                states:
                  surfacePlants.has(block.typeId) ||
                  isSurfaceLayer(block.typeId) ||
                  block.typeId === "decayed:withered_tall_grass" ||
                  block.typeId === "decayed:decayed_leaves" ||
                  block.typeId === "decayed:withered_leaves"
                    ? block.permutation.getAllStates()
                    : {},
                solid,
                attachable: !block.isAir && !block.isLiquid,
                corrupted: DECADENCE_CORRUPTED_IDS.has(block.typeId),
                plantSupport: block.typeId === "minecraft:farmland" || solid,
              }
            : undefined;
        } catch (error) {
          reportCaughtError("blocks/connections", "read support", error);
          return;
        }
      },
      write: (id, pos, type, states, remove) => {
        try {
          const dimension = world.getDimension(id);
          if (!dimension.isChunkLoaded(pos)) return false;
          const block = nativeBlocks.get(id + ":" + pos.x + "," + pos.y + "," + pos.z);
          if (!block || block.typeId !== type) return false;
          const wet = block.isWaterlogged;
          if (remove) {
            if (wet) block.setPermutation(BlockPermutation.resolve("minecraft:water"));
            else dimension.runCommand(`setblock ${pos.x} ${pos.y} ${pos.z} air destroy`);
          } else {
            block.setPermutation(BlockPermutation.resolve(type, states));
            if (wet) block.setWaterlogged(true);
          }
          countRuntimeOperation("propertyWrites");
          return true;
        } catch (error) {
          reportCaughtError("blocks/connections", "update block", error);
          return false;
        }
      },
    });
    setRuntimeGauge("blocks/connections", "queueDepth", connectedBlocks.pending);
  }),
  1,
);

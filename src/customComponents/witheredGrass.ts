import {state,withState} from "../content/blockState.js";
import {BlockPermutation} from "@minecraft/server";
import type {BlockCustomComponent} from "@minecraft/server";
import {WITHERED_TALL_GRASS} from "../decadence/ecology.js";
import {veinSupport} from "../decadence/fleshVeins.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {connectedBlocks} from "../content/connectedBlocks.js";
export const witheredTallGrassComponent: BlockCustomComponent = {
  beforeOnPlayerPlace: (event) => {
    try {
      const p = event.block.location,
        above = event.block.dimension.getBlock({ ...p, y: p.y + 1 }),
        below = event.block.dimension.getBlock({ ...p, y: p.y - 1 });
      if (!above?.isAir || !below || !veinSupport(below)) {
        event.cancel = true;
        return;
      }
      event.permutationToPlace = withState(
        withState(event.permutationToPlace, "decayed:half", 0),
        "decayed:planted",
        true,
      );
    } catch (error) {
      event.cancel = true;
      reportCaughtError("decadence/grass", "preflight tall grass", error);
    }
  },
  onPlace: ({ block }) => {
    connectedBlocks.changed(block.dimension.id, block.location);
    try {
      if (
        state(block.permutation, "decayed:half") !== 0 ||
        state(block.permutation, "decayed:planted") !== true
      )
        return;
      const above = block.dimension.getBlock({ ...block.location, y: block.location.y + 1 });
      if (above?.isAir)
        above.setPermutation(
          BlockPermutation.resolve(WITHERED_TALL_GRASS, { "decayed:half": 1, "decayed:planted": true }),
        );
      else block.setPermutation(BlockPermutation.resolve("minecraft:air"));
    } catch (error) {
      reportCaughtError("decadence/grass", "place tall grass upper half", error);
    }
  },
  onBreak: ({ block, brokenBlockPermutation }) => {
    try {
      const half = Number(state(brokenBlockPermutation, "decayed:half")),
        other = block.dimension.getBlock({ ...block.location, y: block.location.y + (half ? -1 : 1) });
      if (other?.typeId === WITHERED_TALL_GRASS && state(other.permutation, "decayed:half") === 1 - half)
        other.setPermutation(BlockPermutation.resolve("minecraft:air"));
    } catch (error) {
      reportCaughtError("decadence/grass", "remove tall grass pair", error);
    }
  },
  onRandomTick: ({ block }) => {
    try {
      const half = Number(state(block.permutation, "decayed:half")),
        other = block.dimension.getBlock({ ...block.location, y: block.location.y + (half ? -1 : 1) }),
        support = half ? other : block.dimension.getBlock({ ...block.location, y: block.location.y - 1 });
      if (!other || !support) return;
      if (
        other.typeId !== WITHERED_TALL_GRASS ||
        state(other.permutation, "decayed:half") !== 1 - half ||
        (!half && !veinSupport(support))
      ) {
        if (other.typeId === WITHERED_TALL_GRASS && state(other.permutation, "decayed:half") === 1 - half)
          other.setPermutation(BlockPermutation.resolve("minecraft:air"));
        block.setPermutation(BlockPermutation.resolve("minecraft:air"));
      }
    } catch (error) {
      reportCaughtError("decadence/grass", "repair tall grass pair", error);
    }
  },
};

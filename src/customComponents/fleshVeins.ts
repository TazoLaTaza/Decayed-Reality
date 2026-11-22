import type {BlockCustomComponent} from "@minecraft/server";
import {FLESH_VEINS,TORMENTED_FLESH_VEINS,isFleshVeins,WITHERED_VINE,ROTTED_VINE,VEIN_FACES,veinMask,veinOffset,veinStates,veinSupport} from "../decadence/fleshVeins.js";
import {connectedBlocks} from "../content/connectedBlocks.js";
import {corruptionHash} from "../decadence/stamps.js";
import {reportCaughtError} from "../core/diagnostics.js";
const surfaceLayerComponent = (type: string): BlockCustomComponent => ({
  onPlace: ({ block }) => connectedBlocks.changed(block.dimension.id, block.location),
  onBreak: ({ block }) => connectedBlocks.changed(block.dimension.id, block.location),
  onRandomTick: ({ block }) => connectedBlocks.enqueue(block.dimension.id, block.location),
  beforeOnPlayerPlace: (event) => {
    try {
      // Kaioga's Block Templates: a replaceable layer reports Up; recover the clicked support through it.
      const hit =
        event.block.typeId === type && event.player
          ? event.player.getBlockFromViewDirection({
              excludeTypes: [TORMENTED_FLESH_VEINS, FLESH_VEINS, WITHERED_VINE, ROTTED_VINE],
              maxDistance: 8,
            })
          : undefined;
      const face = VEIN_FACES.indexOf((hit?.face ?? event.face).toLowerCase() as (typeof VEIN_FACES)[number]);
      if (face < 0) {
        event.cancel = true;
        return;
      }
      if (event.block.typeId === type && event.player && !hit) {
        event.cancel = true;
        return;
      }
      const supportFace = face ^ 1,
        support = event.block.dimension.getBlock(veinOffset(event.block.location, supportFace));
      if (
        hit &&
        (!support ||
          hit.block.location.x !== support.location.x ||
          hit.block.location.y !== support.location.y ||
          hit.block.location.z !== support.location.z)
      ) {
        event.cancel = true;
        return;
      }
      if (
        !support ||
        !(type === TORMENTED_FLESH_VEINS ? !support.isAir && !support.isLiquid : veinSupport(support))
      ) {
        event.cancel = true;
        return;
      }
      const mask = 1 << supportFace,
        existing = event.block.typeId === type ? veinMask(event.block.permutation.getAllStates()) : 0;
      if (existing & mask) {
        event.cancel = true;
        return;
      }
      let permutation = event.permutationToPlace;
      for (const [name, value] of Object.entries(veinStates(existing | mask)))
        permutation = permutation.withState(name as Parameters<typeof permutation.withState>[0], value);
      const p = event.block.location;
      permutation = permutation.withState(
        "decayed:variant" as Parameters<typeof permutation.withState>[0],
        corruptionHash(p.x, p.y, p.z, 0) % (isFleshVeins(type) ? 5 : 4),
      );
      if (isFleshVeins(type))
        permutation = permutation.withState(
          "decayed:style" as Parameters<typeof permutation.withState>[0],
          8 + (corruptionHash(p.x, p.y, p.z, 97) % 4),
        );
      event.permutationToPlace = permutation;
    } catch (error) {
      event.cancel = true;
      reportCaughtError("decadence/veins", "resolve manual attachment", error);
    }
  },
});
export const fleshVeinsComponent = surfaceLayerComponent(FLESH_VEINS);
export const witheredVineComponent = surfaceLayerComponent(WITHERED_VINE);
export const rottedVineComponent = surfaceLayerComponent(ROTTED_VINE);

export const tormentedFleshVeinsComponent = surfaceLayerComponent(TORMENTED_FLESH_VEINS);

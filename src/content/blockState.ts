import type { BlockPermutation } from "@minecraft/server";
type State = boolean | number | string;
export const state = (permutation: BlockPermutation, key: string): State | undefined =>
  permutation.getState(key as Parameters<BlockPermutation["getState"]>[0]);
export const withState = (permutation: BlockPermutation, key: string, value: State): BlockPermutation =>
  permutation.withState(key as Parameters<BlockPermutation["withState"]>[0], value);

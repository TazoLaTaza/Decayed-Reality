import { cache as rawCache } from "../systems/cache.js";
import type { Entity } from "@minecraft/server";

export type DecayedCache={
  players?:Entity[];
  dragons?:Entity[];
  commandedWithers?:Entity[];
  stormHeads?:Entity[];
  shakingClusters?:Entity[];
};

export const cache=rawCache as DecayedCache;

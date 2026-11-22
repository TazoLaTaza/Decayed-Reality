import { cache as rawCache } from "../clusters/cache.js";
import type { Dimension, Entity } from "@minecraft/server";

export type DecayedCache = {
  players?: Entity[];
  dragons?: Entity[];
  commandedWithers?: Entity[];
  stormHeads?: Entity[];
  shakingClusters?: Entity[];
  clusterEntities?: Entity[];
  clusterLikeEntities?: Entity[];
  vortexSources?: Entity[];
  beamSources?: Entity[];
  dimensions?: Dimension[];
};

export const cache = rawCache as DecayedCache;

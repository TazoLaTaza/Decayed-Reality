import { startCacheSystem } from "./cache.js";
import { startClusterDataCleanup } from "./clusterData.js";
import { startClusterLifecycle } from "./clusterSpawn.js";
import { startClusterPullSystem } from "./clusterPull.js";
import { startClusterDarknessSystem } from "./clusterDarkness.js";
import { startTerrainClusterJobs } from "./floatingChunks.js";
import { startStormDeathScatterSystem } from "./stormDeathScatter.js";

export { summonBeamCluster, summonStormCluster, summonStormGluedCluster, getPendingClusterJobCount } from "./floatingChunks.js";
export {
  launchStormDeathCluster,spawnStormFallingBlock,getStormDeathScatterState,refreshStormFallingBlockPayloads,
  setStormFallingDevourEnabled,STORM_DEATH_SCATTER_CONFIG,STORM_FALLING_BLOCK_DEV
} from "./stormDeathScatter.js";
export type { ClusterSummonOptions } from "./floatingChunks.js";
export type { ClusterPullMode, ClusterPullOwner } from "./clusterData.js";
export { clearDynamicPropertyCache } from "./clusterPull.js";

let started=false;

/** Starts every cluster subsystem once in dependency order. */
export const startClusterSystem=():void=>{
  if(started)return;started=true;
  startCacheSystem();
  startClusterDataCleanup();
  startClusterLifecycle();
  startClusterPullSystem();
  startClusterDarknessSystem();
  startTerrainClusterJobs();
  startStormDeathScatterSystem();
};

startClusterSystem();

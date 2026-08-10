import { startCacheSystem } from "./cache";
import { startClusterDataCleanup } from "./clusterData";
import { startClusterLifecycle } from "./clusterSpawn";
import { startClusterPullSystem } from "./clusterPull";
import { startClusterDarknessSystem } from "./clusterDarkness";
import { startTerrainClusterJobs } from "./floatingChunks";
import { startStormDeathScatterSystem } from "./stormDeathScatter";

export { summonBeamCluster, summonStormCluster, summonStormGluedCluster, getPendingClusterJobCount } from "./floatingChunks";
export {
  launchStormDeathCluster,spawnStormFallingBlock,getStormDeathScatterState,refreshStormFallingBlockPayloads,
  setStormFallingDevourEnabled,STORM_DEATH_SCATTER_CONFIG,STORM_FALLING_BLOCK_DEV
} from "./stormDeathScatter";
export type { ClusterSummonOptions } from "./floatingChunks";
export type { ClusterPullMode, ClusterPullOwner } from "./clusterData";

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

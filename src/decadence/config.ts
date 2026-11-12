export const DECADENCE_STARTER="decayed:admin_the_decadence_starter";
export const WITHERING_GRASS="decayed:withering_grass_block";
const COLONY_STORAGE_CAPACITY=64;
export const DECADENCE_CONFIG={
 directorPatches:20,directorSpacing:24,directorWidth:28,directorInterval:20,directorMinPlayerDistance:30,
 explorationInterval:2,maxColonies:COLONY_STORAGE_CAPACITY,maxStoredColonies:COLONY_STORAGE_CAPACITY,maxActiveFronts:24,maxFronts:32,maxNodes:128,maxMemoryCells:128,maxSignals:24,maxJobs:96,
 branchProbability:0.3,maxBranchesPerNode:3,explorationsPerTick:4,blockProbesPerTick:256,conversionsPerTick:4,wideningPerTick:2,resourcesPerTick:2,maintenancePerTick:2,visualsPerUpdate:8,
 resourceRadius:32,deathAttraction:8,xpToEnergy:4,fallbackMobXp:3,maxMobXp:50,maxEnergy:8192,initialEnergy:1200,ambientEnergyPerInterval:400,growthCost:1,
 reinforcementRate:2,routeDecay:0.1,maxStrength:8,maxWideningRadius:3,nodeSpacing:4,memoryCellSize:8,memoryDuration:12000,signalDuration:1200,maxUnrewardedSteps:480,maxFailures:6,
 mergeDistance:2,visualDistance:64,visualInterval:20,farInterval:20,chunkRetryInterval:100,maintenanceInterval:100,persistenceInterval:200,
 maxSaveChars:500000,savePartChars:24000,maxSaveParts:24,huntInterval:40,huntRadius:8,attackRadius:2,attackDamage:2,huntMinStrength:3,maxPreyChecks:8,
 headingBias:1.25,variation:1.5,exploredPenalty:0.7,deadEndPenalty:5,depletedPenalty:3,crowdingPenalty:3,verticalPenalty:0.08,strengthBias:0.03,
 reinforcedSpeedDivisor:4,resourceBranchMultiplier:1.5,junctionReward:0.5,monsterXp:5,animalXp:2,healthPerXp:10,
 bootstrapRadius:3,bootstrapProbesPerTick:8,bootstrapRetryInterval:100,vegetationChance:0.12,vegetationJobs:32,vegetationPerTick:1,
 patchWidth:16,patchMinWidth:8,patchMaxWidth:24,patchRetries:64,
 macroSegment:2,macroInterval:8,maxHorizontalReach:1536,macroWidth:7,matureWidth:23,strongWidth:31,centerWidth:31,gapRange:30,primaryAttempts:4,maxStamps:24,macroVerticalBias:.5,macroSurfaceBias:8,maxVisualDebt:8,cleanupPerTick:3,accentSeedModulus:47
} as const;

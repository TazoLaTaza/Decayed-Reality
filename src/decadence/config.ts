export const DECADENCE_STARTER="decayed:admin_the_decadence_starter";
export const DECADENCE_CONFIG={
 explorationInterval:4,maxColonies:8,maxStoredColonies:64,maxActiveFronts:16,maxFronts:32,maxNodes:128,maxMemoryCells:128,maxSignals:24,maxJobs:96,
 branchProbability:0.2,maxBranchesPerNode:3,explorationsPerTick:2,blockProbesPerTick:96,conversionsPerTick:2,wideningPerTick:1,resourcesPerTick:2,maintenancePerTick:2,visualsPerUpdate:8,
 resourceRadius:32,deathAttraction:8,xpToEnergy:4,fallbackMobXp:3,maxMobXp:50,maxEnergy:8192,initialEnergy:1200,growthCost:1,
 reinforcementRate:2,routeDecay:0.1,maxStrength:8,maxWideningRadius:3,nodeSpacing:4,memoryCellSize:8,memoryDuration:12000,signalDuration:1200,maxUnrewardedSteps:480,maxFailures:6,
 mergeDistance:2,visualDistance:64,visualInterval:20,farInterval:20,chunkRetryInterval:100,maintenanceInterval:100,persistenceInterval:200,
 maxSaveChars:500000,savePartChars:24000,maxSaveParts:24,huntInterval:40,huntRadius:8,attackRadius:2,attackDamage:2,huntMinStrength:3,maxPreyChecks:8,
 headingBias:1.25,variation:1.5,exploredPenalty:0.7,deadEndPenalty:5,depletedPenalty:3,crowdingPenalty:3,verticalPenalty:0.08,strengthBias:0.03,
 reinforcedSpeedDivisor:4,resourceBranchMultiplier:1.5,junctionReward:0.5,monsterXp:5,animalXp:2,healthPerXp:10,
 bootstrapRadius:3,bootstrapProbesPerTick:8,bootstrapRetryInterval:100,vegetationChance:0.12,vegetationJobs:32,vegetationPerTick:1,
 macroSegment:4,macroInterval:80,maxHorizontalReach:1536,macroWidth:7,matureWidth:23,strongWidth:31,centerWidth:31,gapRange:30,primaryAttempts:24,maxStamps:24,macroVerticalBias:.5,macroSurfaceBias:8,maxVisualDebt:8,cleanupPerTick:3,accentSeedModulus:47
} as const;

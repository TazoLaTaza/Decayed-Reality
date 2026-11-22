import {CommandPermissionLevel,Player,ScriptEventSource,system} from "@minecraft/server";
import {ActionFormData} from "@minecraft/server-ui";
import {decadenceDiagnostics,decadenceProfiler,setDecadenceDebug,decadenceDebug} from "../decadence/runtime.js";
import {gameplayTick} from "../core/GameplayClock.js";
import {profileCallback} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {scheduleNextTick} from "../core/Scheduler.js";
const open = new Set<string>();
export const diagnoseDecadence = (data: ReturnType<typeof JSON.parse>): string[] => {
  const causes: string[] = [];
  if (data.saveBlocked) causes.push("Persistence blocked; writes disabled to protect saved ownership.");
  if (data.persistenceState?.terrainPausedForCheckpoint)
    causes.push("Terrain waits for its durable graph/ownership checkpoint to commit.");
  if (!data.enabled || !data.mobGriefing) causes.push("Growth disabled by configuration or mobGriefing.");
  if (data.pressure >= 2)
    causes.push(
      "Scheduler pressure is elevated; reduced read/write credits prioritize live veins and terrain with service every tick; optional work retains bounded service.",
    );
  if (data.unloadedFronts || data.runtimeProfiler?.observedUnavailableChunks)
    causes.push("Some observed frontier chunks are unavailable; pending work waits for loading.");
  if (data.ecologyJobs >= 90)
    causes.push("Ecology queue near capacity; terrain waits for its required follow-up jobs.");
  if (data.connectivity?.deferred)
    causes.push("Vein proofs encountered unavailable cells or exhausted their bounded search/read budget.");
  if (data.runtimeProfiler?.subsystems?.terrain?.deferred)
    causes.push("Terrain has blocked passes; inspect proof, ownership and operation budgets.");
  if (data.patchPlanning?.blockedPatches)
    causes.push(
      data.patchPlanning.blockedPatches +
        " patches wait for invasion, chunks or operation credits; inspect snapshot patch reasons.",
    );
  if (data.massCandidateDebt > 1000)
    causes.push("Large pending terrain fields share fixed work limits across a growing perimeter.");
  if (!causes.length)
    causes.push(
      "No single blocking gate observed. Compare category costs, frontier radius and conversion rates over a capture.",
    );
  return causes;
};
const value = (n: unknown) =>
  typeof n === "number" ? (Number.isFinite(n) ? n.toFixed(2) : "unavailable") : String(n ?? "unavailable");
export const showDecadenceDiagnostics = async (player: Player): Promise<void> => {
  if (!player.isValid || player.commandPermissionLevel < CommandPermissionLevel.Admin || open.has(player.id))
    return;
  open.add(player.id);
  try {
    let page = 0;
    while (player.isValid && player.commandPermissionLevel >= CommandPermissionLevel.Admin) {
      const data = JSON.parse(decadenceDiagnostics()),
        profile = data.runtimeProfiler,
        cause = diagnoseDecadence(data),
        pages = [
          [
            "Overview",
            `${cause.join("\n\n")}\n\nColonies: ${data.activeColonies}/${data.colonies}\nAutomatic outbreaks active/details/completed: ${data.director?.activeOutbreaks ?? 0}/${data.director?.detailOutbreaks ?? 0}/${data.director?.completedPatches ?? 0}\nWorld decay growth: ${data.director?.growth ?? 0}/4\nSuspended outbreaks: ${data.director?.suspendedOutbreaks ?? 0}\nCores: ${data.virtualCores.activeCores}\nFrontiers: ${data.activeFronts}\nCore chunks: ${data.virtualCores.activeChunks}\nPending chunks: ${data.virtualCores.pendingChunks}\nUnavailable observed chunks: ${profile.observedUnavailableChunks}\nConversions/game second: ${value(data.blocksPerSecond)}\nConversions/wall second: ${value(profile.conversionsPerWallSecond)}\nVein placements/removals per wall second: ${value(profile.veinPlacementsPerWallSecond)}/${value(profile.veinRemovalsPerWallSecond)}\nEstimated radial speed: ${value(profile.radialBlocksPerWallSecond)} blocks/wall second\nOwned terrain/fluid cells: ${data.ownedByKind[0] + data.ownedByKind[4]} (area estimate)`,
          ],
          [
            "Queues and budgets",
            `Effective writes/probes: ${data.configuredBudgets.effectiveWrites}/${data.configuredBudgets.effectiveProbes}\nManual connection work: ${data.connectionWorker.pending}/512 (independent 4-write/64-probe cap)\nTerrain stamps: ${data.pendingStamps}\nPatches active/blocked/paused/completed: ${data.patchPlanning?.activePatches ?? 0}/${data.patchPlanning?.blockedPatches ?? 0}/${data.patchPlanning?.pausedPatches ?? 0}/${data.patchPlanning?.completedPatches ?? 0}\nConversion effects emitted/attempted: ${data.conversionParticles?.emitted ?? 0}/${data.conversionParticles?.attempts ?? 0}\nEffects distance/budget/unavailable/native failures: ${data.conversionParticles?.distanceCulled ?? 0}/${data.conversionParticles?.budgetSuppressed ?? 0}/${data.conversionParticles?.unavailable ?? 0}/${data.conversionParticles?.nativeFailures ?? 0}\nVeins: ${data.veinJobs}/${data.veinJobCapacity ?? 128}\nRetirement: ${data.retiringVeinJobs} pending; ${data.retiredVeinLayers} removed\nPersistent remnant chance: ${data.veinPersistenceChance * 100}%\nSpread speed: ${data.configuredBudgets.unlimited ? "Unlimited" : data.configuredBudgets.spreadSpeed + "x"}; normal soft allowance 4 ms per speed step; durability and native calls can overrun\nEcology: ${data.ecologyJobs}/96\nVegetation: ${data.vegetationJobs}/32\nCore jobs: ${data.virtualCores.pendingJobs}/${data.virtualCores.capacity}\nOldest waits (gameplay ticks): core ${data.virtualCores.oldestJobAge}; terrain ${data.oldestTerrainJobAge}; veins ${data.oldestVeinJobAge}; ecology ${data.oldestEcologyJobAge}\nBlock read attempts: ${profile.reads}\nPermutation attempts: ${profile.writes}\nCaught failures: ${profile.failures}\nOwnership pages: ${data.ownershipPages}\nDirty pages: ${data.dirtyOwnershipPages}\nSave blocked: ${data.saveBlocked}\nLoading anchors: 0; disabled pending native benefit measurement`,
          ],
          [
            "Timing and connectivity",
            `${profile.measurement}\n${profile.clock}\n${profile.resolution}\nHistory: ${profile.callbackMs.samples}/${profile.sampleCapacity}\np50/p95/p99/max ms: ${value(profile.callbackMs.p50)}/${value(profile.callbackMs.p95)}/${value(profile.callbackMs.p99)}/${value(profile.callbackMs.maximum)}\nCapture maximum: ${value(profile.callbackMs.captureMaximum)} ms\nScheduler gap: ${profile.schedulerGapTicks} gameplay ticks\n\n${Object.entries(
              profile.subsystems,
            )
              .map(([key, raw]) => {
                const lane = raw as Record<string, unknown>;
                return (
                  key +
                  ": p95 " +
                  value(lane.p95) +
                  " ms; reads/writes " +
                  lane.reads +
                  "/" +
                  lane.writes +
                  "; failed " +
                  lane.failed +
                  "; budget deferrals " +
                  lane.budgetDeferrals +
                  "; blocked passes " +
                  lane.blockedPasses +
                  "; max service wait " +
                  lane.maxSchedulerWaitTicks
                );
              })
              .join(
                "\n",
              )}\n\nCache hits/misses/invalidations: ${data.connectivity.hits}/${data.connectivity.misses}/${data.connectivity.invalidations}\nSearches/revalidations: ${data.connectivity.searches}/${data.connectivity.revalidations}\n\nOwnership/persistence costs: ${JSON.stringify(profile.externalCosts)}\nExternal engine profiler required for total script time, TPS, other addons and native operation latency.`,
          ],
        ];
      const form = new ActionFormData()
        .title("Decadence diagnostics")
        .body(pages[page][1])
        .button("Refresh " + pages[page][0])
        .button("Next page")
        .button(profile.enabled ? "Stop capture" : "Start capture")
        .button("Reset samples")
        .button("Capture current workload for 60 game seconds")
        .button(decadenceDebug ? "Hide frontier overlay" : "Show nearby frontier overlay")
        .button("Write snapshot to Content Log");
      const answer = await form.show(player);
      if (answer.canceled || answer.selection === undefined) return;
      if (answer.selection === 1) page = (page + 1) % pages.length;
      else if (answer.selection === 2) decadenceProfiler.enable(!profile.enabled);
      else if (answer.selection === 3) decadenceProfiler.reset();
      else if (answer.selection === 4) decadenceProfiler.stress(gameplayTick());
      else if (answer.selection === 5) setDecadenceDebug(!decadenceDebug);
      else if (answer.selection === 6)
        console.info(
          "[DecadenceRuntimeSnapshot] " +
            JSON.stringify({ principalCause: cause[0], causes: cause, ...data }),
        );
    }
  } finally {
    open.delete(player.id);
  }
};
system.afterEvents.scriptEventReceive.subscribe(
  profileCallback("decadence/debug-event", (event) => {
    if (event.id !== "decayed:decadence_debug") return;
    const player = event.sourceEntity instanceof Player ? event.sourceEntity : undefined;
    if (
      (event.sourceType !== ScriptEventSource.Server && event.sourceType !== ScriptEventSource.Entity) ||
      (player && !player.isValid)
    )
      return;
    if (
      player
        ? player.commandPermissionLevel < CommandPermissionLevel.Admin
        : event.sourceType !== ScriptEventSource.Server
    )
      return;
    try {
      const action = event.message.trim().toLowerCase();
      if (action === "on") decadenceProfiler.enable(true);
      else if (action === "off") {
        decadenceProfiler.enable(false);
        setDecadenceDebug(false);
      } else if (action === "reset") decadenceProfiler.reset();
      else if (action === "stress") decadenceProfiler.stress(gameplayTick());
      else if (action === "snapshot") {
        const data = JSON.parse(decadenceDiagnostics());
        console.info(
          "[DecadenceRuntimeSnapshot] " +
            JSON.stringify({
              principalCause: diagnoseDecadence(data)[0],
              causes: diagnoseDecadence(data),
              ...data,
            }),
        );
      } else if (action === "menu" && player) {
        scheduleNextTick("decadence/debug/menu", "background", () => {
          if (player.isValid)
            void showDecadenceDiagnostics(player).catch((error) =>
              reportCaughtError("decadence/debug", "show menu", error),
            );
        });
      } else throw Error("Use on, off, snapshot, reset, stress or menu.");
    } catch (error) {
      reportCaughtError("decadence/debug", "control profiler", error);
    }
  }),
);

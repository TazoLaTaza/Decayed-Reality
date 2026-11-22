import {sourceSpreadReady} from "./proximity.js";
import {AmbientDecay} from "./ambient.js";
import {registerOwnedMobDecay} from "./mobDecay.js";
import {insideTerritory,provenance,validProvenance,validStormId} from "./provenance.js";
import {OutbreakChunkLeases} from "./chunkLeases.js";
import type {Provenance} from "./provenance.js";
import {reclamationPlan} from "./reclamation.js";
import {isPermanentMainStormDeath,STORM_CORRUPTION_ID} from "../core/stormDefeat.js";
import {fallingTerrainChanged,onFallingTerrainChanged} from "../falling_block/terrainChanged.js";
import {DecadenceStructures,DECADENCE_STRUCTURE_RULES} from "./structures.js";
import type {StructureEnvironment} from "./structures.js";
import {decadenceSourceFamily} from "./materials.js";
import {decadenceCollapsePatch} from "./dissipation.js";
import {ListBlockVolume,BlockPermutation,EntityDamageCause,MolangVariableMap,Player,world} from "@minecraft/server";
import type {Block,Dimension,Entity} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {countRuntimeOperation,getRuntimeProfileReport,profileCallback,setRuntimeGauge} from "../core/RuntimePerformance.js";
import {reportCaughtError as reportDiagnosticError} from "../core/diagnostics.js";
import {gameplayTick,gameplayClockPaused,gameplayClockDiagnostics} from "../core/GameplayClock.js";
import {getSchedulerHealth,registerScheduledTask,scheduleInterval,scheduleNextTick} from "../core/Scheduler.js";
import {DECADENCE_CONFIG as C,DECADENCE_STARTER,WITHERING_GRASS} from "./config.js";
import {Config} from "../customComponents/config.js";
import {DECADENCE_PALETTE as PRIMARY_PALETTE} from "./palette.js";
import {planDecadenceConversion} from "./conversion.js";
import {DECADENCE_CORRUPTED_IDS,DECADENCE_NATURAL_SOURCE_IDS} from "./palette.js";
import {DecadenceNetwork,distanceSquared} from "./network.js";
import type {DecadenceEnvironment,Position,Sample} from "./network.js";
import {DecadencePersistence} from "./persistence.js";
import {findDecadenceAnchor} from "./bootstrap.js";
import {decadenceVegetationFor,decadenceFloraEligible} from "./vegetationPlacement.js";
import {decadenceBiomeAt,decadenceVegetationDensity} from "./biomes.js";
import {CorruptionOwnership} from "./ownership.js";
import {NaturalCollapse,NATURAL_COLLAPSE_TYPES} from "./naturalCollapse.js";
import {spawnCrumblingBlock} from "../biology/crumbling.js";
import {FoliageSupportRepair,groundFoliage} from "./foliageSupport.js";
import {corruptionHash} from "./stamps.js";
import {DecadenceBlockTendrils,BLOCK_TENDRIL_JOURNAL} from "./blockTendrils.js";
import type {TendrilEnvironment,TendrilPlayer} from "./blockTendrils.js";
import {eligibleBlockTendrilPlayer,strikeBlockTendrilPlayer} from "./blockTendrilStrike.js";
import type {DecadenceWork} from "./network.js";
import "./reactiveFlora.js";
import {rememberReactiveFlora,reactiveFloraDiagnostics} from "./floraInteraction.js";
import {DecadenceFleshVeins,FLESH_VEINS,WITHERED_VINE,ROTTED_VINE,decadenceVine,isSurfaceLayer,veinMask,veinStates,veinSupport,veinOffset,veinInnerBand} from "./fleshVeins.js";
import {DecadenceEcology,SOLIDIFIED_DECADENCE,WITHERED_SHORT_GRASS,WITHERED_TALL_GRASS,isCorruptibleFluid,vegetationKind} from "./ecology.js";
import type {EcologyJob,EcologyEnvironment} from "./ecology.js";
import {emitDecadenceParticle,conversionParticles} from "./surfaceHazards.js";
import {VeinProofCache} from "./veinProof.js";
import {VirtualDecadenceCores} from "./cores.js";
import {DecadenceWorkScheduler} from "./workScheduler.js";
import {connectedBlocks} from "../content/connectedBlocks.js";
import {DecadenceDirector} from "./director.js";
import type {DirectorEnvironment} from "./director.js";
import {isStormHostDragon,isActiveStormBody,isCatalystState} from "../core/stormIdentity.js";
export const veinProofs = new VeinProofCache(),
  virtualCores = new VirtualDecadenceCores(),
  decadenceProfiler = new DecadenceWorkScheduler();
onFallingTerrainChanged((dimension, pos) => veinProofs.invalidate(dimension, pos));
let blockReadAttempts = 0,
  permutationAttempts = 0,
  veinPlacements = 0,
  veinRemovals = 0;
const writePermutation = (block: Block, permutation: BlockPermutation): void => {
  countRuntimeOperation("blockWrites");
  permutationAttempts++;
  sampleCache.clear();
  deferredConversions.clear();
  veinCells.delete(
    block.dimension.id + ":" + block.location.x + "," + block.location.y + "," + block.location.z,
  );
  veinProofs.invalidate(block.dimension.id, block.location);
  const before = decadenceProfiler.active && block.typeId === FLESH_VEINS;
  block.setPermutation(permutation);
  if (decadenceProfiler.active) {
    if (before && permutation.type.id !== FLESH_VEINS) veinRemovals++;
    else if (!before && permutation.type.id === FLESH_VEINS) veinPlacements++;
  }
};
const reportCaughtError = (
  scope: string,
  operation: string,
  error: unknown,
  options?: Parameters<typeof reportDiagnosticError>[3],
): void => {
  decadenceProfiler.failure();
  reportDiagnosticError(scope, operation, error, options);
};
export const fleshVeins = new DecadenceFleshVeins();
const ecology = new DecadenceEcology(),
  frontierStarts = new Map<string, number>();
const proofDirections = new Map<string, { tick: number; index: number }>();
const foliageSupport = new FoliageSupportRepair();
export const decadence = new DecadenceNetwork();
export const corruptionDirector = new DecadenceDirector(decadence);
let hostDiscoveryCursor = 0,
  directorPlayerCursor = 0;
export let decadenceDebug = false;
export const setDecadenceDebug = (value: boolean): void => {
  decadenceDebug = value;
};
let checkpointRequired = false,
  checkpointRevision = 0,
  savingCheckpointRevision = 0;
const pendingStarters = new Map<
  string,
  { dimension: string; pos: Position; player: Player; atSource?: true; retryAt?: number }
>();
let loaded = false,
  graphLoaded = false,
  ownershipReconciled = false,
  huntCursor = 0,
  visualCursor = 0,
  probes = 0,
  nextSave = 0,
  terrainWrites = 0,
  starterCursor = 0,
  cleanupCursor = 0,
  quietUntil = 0;
let convertedSample = 0,
  blocksPerSecond = 0,
  lastSampleTick = 0,
  totalProbes = 0,
  probesSample = 0,
  probesPerSecond = 0;
const workLimits: Record<DecadenceWork, number> = {
    forward: 3,
    fill: 6,
    widening: 6,
    underground: 6,
    relief: 1,
    decoration: 6,
    tendril: 3,
  },
  workWrites: Record<DecadenceWork, number> = {
    forward: 0,
    fill: 0,
    widening: 0,
    underground: 0,
    relief: 0,
    decoration: 0,
    tendril: 0,
  },
  workTotals = { ...workWrites },
  workDeferrals = { ...workWrites };
let stormOwnedWork = false;
const unlimitedSpread = () =>
  !stormOwnedWork && Config.get<boolean>("decadence.unlimited_spread", false) === true;
const claimRoom = (dimension: string, pos: Position): boolean => {
  if (unlimitedSpread() && !corruptionOwnership.canClaim(dimension, pos)) corruptionOwnership.flush();
  return corruptionOwnership.canClaim(dimension, pos);
};
const spreadSpeed = () =>
  unlimitedSpread()
    ? Infinity
    : Math.max(0.25, Math.min(64, Number(Config.get("decadence.spread_multiplier", 1)) || 1));
const probeLimit = () =>
  unlimitedSpread()
    ? Infinity
    : Math.max(96, Math.floor((Number(Config.get("decadence.probe_budget", 256)) || 256) * spreadSpeed()));
let veinWriteLimit = Infinity;
const writeLimit = () =>
  unlimitedSpread()
    ? Infinity
    : Math.max(3, Math.floor((Number(Config.get("decadence.write_budget", 8)) || 8) * spreadSpeed()));
const canWrite = (work: DecadenceWork): boolean =>
  terrainWrites < writeLimit() && workWrites[work] < workLimits[work] * spreadSpeed();
const wrote = (work: DecadenceWork): void => {
  terrainWrites++;
  workWrites[work]++;
  workTotals[work]++;
};
let reclaimedBlocks = 0;
let primaryMaterialPlacements = 0,
  variantPlacements = 0,
  verticalProjectedConversions = 0,
  dissipationPatches = 0,
  dissipationBlocksRemoved = 0,
  floraEligible = 0,
  floraQueued = 0,
  floraPlaced = 0,
  tendrilsLoaded = false,
  tendrilPlayerCursor = 0;
const blockCache = new Map<string, Block | "unloaded" | "budget" | "obstacle">();
const sampleCache = new Map<string, Sample>();
const convertedSources = new Map<string, string>(),
  projectedSurfaces = new Set<string>();
const deferredConversions = new Set<string>();
const structuresEnabled = DECADENCE_STRUCTURE_RULES.some((rule) => rule.enabled),
  structures = new DecadenceStructures(),
  STRUCTURE_MARKS = "decayed:decadence_structures_v1";
const dimensions = new Map<string, Dimension>(),
  heightRanges = new Map<string, { min: number; max: number }>();
let probeBudgetDeferrals = 0,
  unavailableProbes = 0,
  heightRangeReads = 0;
const vegetation = decadence.vegetation;
const cleanup = new Map<
  number,
  {
    buckets: Map<number, string[]>;
    bucket: number;
    iterator: Iterator<string>;
    fallback?: Iterator<number>;
    collecting: boolean;
    cursor: number;
    patch?: Position[];
    patchCounted?: boolean;
    nextAt?: number;
  }
>();
const verifiedStarters = new Set<number>();
let lifecycleCursor: Iterator<number> | undefined;
const inactivePositions = new Map<number, Iterator<Position>>();
const pendingEdits = new Map<string, { dimension: string; pos: Position }>();
type DeathSnapshot = { id: string; dimension: string; pos: Position; reward: number; tick: number };
const deathSnapshots = new Map<string, DeathSnapshot>();
const pruneDeathSnapshots = (tick: number): void => {
  for (let count = 0; count < 8 && deathSnapshots.size; count++) {
    const [id, snapshot] = deathSnapshots.entries().next().value!;
    if (tick - snapshot.tick <= 200) break;
    deathSnapshots.delete(id);
  }
};
export const corruptionOwnership = new CorruptionOwnership({
  get: (key) => world.getDynamicProperty(key),
  set: (key, value) => {
    countRuntimeOperation("dynamicWrites");
    world.setDynamicProperty(key, value);
  },
  keys: () => world.getDynamicPropertyIds(),
});
export const blockTendrils = new DecadenceBlockTendrils(corruptionOwnership);
const naturalCollapse = new NaturalCollapse(),
  COLLAPSE_JOURNAL = "decayed:natural_collapse_v1";
let collapseLoaded = false,
  collapseBlocked = false,
  nextCollapseSave = 0,
  collapsePages: Iterator<string> | undefined;
const collapseStep = profileCallback("decadence/collapse", (tick: number, pressure: number): void => {
  if (
    collapseBlocked ||
    !environment.enabled() ||
    Config.get<boolean>("decadence.natural_collapse", true) === false ||
    pressure >= 2
  )
    return;
  if (!collapseLoaded) {
    try {
      countRuntimeOperation("dynamicReads");
      naturalCollapse.load(world.getDynamicProperty(COLLAPSE_JOURNAL));
      collapseLoaded = true;
    } catch (error) {
      collapseBlocked = true;
      reportCaughtError("decadence/collapse", "load journal", error, { level: "error" });
      return;
    }
  }
  if (tick % 20 === 0 && naturalCollapse.size < 64) {
    collapsePages ??= corruptionOwnership.pages.keys();
    let key = collapsePages.next().value;
    if (key === undefined) {
      collapsePages = corruptionOwnership.pages.keys();
      key = collapsePages.next().value;
    }
    const page = key === undefined ? undefined : corruptionOwnership.pages.get(key);
    if (page?.spans.length) {
      const first = corruptionOwnership.first(key!, page.spans[2]);
      if (first) {
        const index = Math.floor(Math.random() * 256),
          pos = {
            x: first.pos.x - (first.index % 16) + (index % 16),
            y: first.pos.y,
            z: first.pos.z - Math.floor(first.index / 16) + Math.floor(index / 16),
          },
          cell = corruptionOwnership.get(first.dimension, pos),
          min = Number(Config.get("decadence.collapse_min_ticks", 12000)),
          max = Number(Config.get("decadence.collapse_max_ticks", 36000));
        if (cell) {
          naturalCollapse.offer(cell, min, max);
          const side = axial[Math.floor(Math.random() * axial.length)],
            neighbor = { x: pos.x + side.x, y: pos.y + side.y, z: pos.z + side.z },
            block = blockAt(cell.dimension, neighbor);
          if (
            typeof block !== "string" &&
            NATURAL_COLLAPSE_TYPES.has(block.typeId) &&
            block.typeId.startsWith("minecraft:") &&
            !corruptionOwnership.get(cell.dimension, neighbor)
          )
            naturalCollapse.offer(
              {
                ...cell,
                pos: neighbor,
                type: block.typeId,
                key:
                  cell.dimension +
                  "|" +
                  Math.floor(neighbor.x / 16) +
                  "," +
                  neighbor.y +
                  "," +
                  Math.floor(neighbor.z / 16),
                index: (((neighbor.z % 16) + 16) % 16) * 16 + (((neighbor.x % 16) + 16) % 16),
              },
              min,
              max,
            );
        }
      }
    }
  }
  naturalCollapse.step(tick, {
    // Detached collapse debris cannot retain a fixed territory.
    current: (cell) => {
      const current = corruptionOwnership.get(cell.dimension, cell.pos),
        colony = decadence.colonies.get(cell.owner);
      return (
        !!colony &&
        !colony.territory &&
        !colony.paused &&
        !colony.dissipating &&
        verifiedStarters.has(cell.owner) &&
        (cell.type.startsWith("minecraft:")
          ? !current &&
            axial.some(
              (side) =>
                corruptionOwnership.get(cell.dimension, {
                  x: cell.pos.x + side.x,
                  y: cell.pos.y + side.y,
                  z: cell.pos.z + side.z,
                })?.owner === cell.owner,
            )
          : current?.owner === cell.owner && current.type === cell.type && current.kind === 0)
      );
    },
    loaded: (cell) => {
      const block = blockAt(cell.dimension, cell.pos);
      return block === "budget"
        ? undefined
        : typeof block === "string"
          ? false
          : block.typeId === cell.type
            ? true
            : "gone";
    },
    fall: (cell) => {
      if (!canWrite("decoration") || corruptionOwnership.hasPending(cell.owner)) return false;
      const block = blockAt(cell.dimension, cell.pos),
        below = blockAt(cell.dimension, { ...cell.pos, y: cell.pos.y - 1 });
      if (typeof block === "string" || typeof below === "string") return false;
      if (block.isWaterlogged || block.getComponent("minecraft:inventory")) return "skip";
      let exposed = below.isAir;
      if (!exposed)
        for (const side of axial) {
          const neighbor = blockAt(cell.dimension, {
            x: cell.pos.x + side.x,
            y: cell.pos.y + side.y,
            z: cell.pos.z + side.z,
          });
          if (typeof neighbor === "string") return false;
          if (neighbor.isAir) {
            exposed = true;
            break;
          }
        }
      if (!below.isAir && Math.random() > (exposed ? 0.2 : 0.03)) return false;
      const plan = cell.type.startsWith("minecraft:")
        ? planDecadenceConversion(block.typeId, block.permutation.getAllStates(), false, {
            pos: cell.pos,
            seed: cell.owner,
          })
        : undefined;
      if (cell.type.startsWith("minecraft:") && !plan) return "skip";
      if (
        !spawnCrumblingBlock(
          block,
          true,
          below,
          plan ? BlockPermutation.resolve(plan.type, plan.states) : undefined,
        )
      )
        return false;
      wrote("decoration");
      corruptionOwnership.release(cell.dimension, cell.pos);
      fleshVeins.changed(cell.dimension, cell.pos);
      fallingTerrainChanged(cell.dimension, cell.pos);
      foliageSupport.changed(cell.dimension, cell.pos);
      try {
        const dimension = getDimension(cell.dimension);
        dimension.spawnParticle("decayed:decadence_collapse", {
          x: cell.pos.x + 0.5,
          y: cell.pos.y + 0.5,
          z: cell.pos.z + 0.5,
        });
        dimension.playSound("dig.stone", cell.pos, { volume: 0.35, pitch: 0.9 });
      } catch (error) {
        reportCaughtError("decadence/collapse", "local debris feedback", error);
      }
      return true;
    },
  });
  if (naturalCollapse.dirty && tick >= nextCollapseSave) {
    nextCollapseSave = tick + 200;
    try {
      countRuntimeOperation("dynamicWrites");
      world.setDynamicProperty(COLLAPSE_JOURNAL, naturalCollapse.save());
      naturalCollapse.dirty = false;
    } catch (error) {
      collapseBlocked = true;
      reportCaughtError("decadence/collapse", "persist journal", error, { level: "error" });
    }
  }
  setRuntimeGauge("decadence/collapse", "queueDepth", naturalCollapse.size);
});
let pulseVariables: MolangVariableMap | undefined;
const getPulseVariables = (): MolangVariableMap => {
  if (!pulseVariables) {
    const variables = new MolangVariableMap();
    variables.setFloat("variable.decadence_pulse", 1);
    pulseVariables = variables;
  }
  return pulseVariables;
};
const getDimension = (id: string): Dimension => {
  let dimension = dimensions.get(id);
  if (!dimension) {
    dimension = world.getDimension(id);
    dimensions.set(id, dimension);
  }
  return dimension;
};
const now = gameplayTick;
const requireCheckpoint = (): void => {
  checkpointRequired = true;
  checkpointRevision++;
  nextSave = 0;
};
const outbreakChunks = new OutbreakChunkLeases(
  () => world.tickingAreaManager,
  (error) =>
    reportCaughtError("decadence/chunks", "maintain 50-second outbreak lease", error, { cooldownTicks: 100 }),
  () => now() * 50,
);
export const setDecadenceAtmosphereQuietUntil = (tick: number): void => {
  quietUntil = Math.max(quietUntil, tick);
};
export const requestCorruptionSurge = (
  dimension: string,
  location: Position,
  radius: number,
  durationTicks = 200,
): void => {
  for (const colony of decadence.colonies.values())
    if (
      colony.dimension === dimension &&
      !colony.paused &&
      !colony.dissipating &&
      colony.nodes.some((n) => distanceSquared(n.pos, location) <= radius ** 2)
    ) {
      colony.surgeUntil = now() + Math.max(1, Math.min(1200, durationTicks));
      for (const front of colony.fronts) front.nextTick = Math.min(front.nextTick, now());
      decadence.dirty = true;
    }
};
export const pulseDecadenceNodes = (dimension: string, location: Position, radius: number): void => {
  if (now() < quietUntil) return;
  let emitted = 0;
  for (const colony of decadence.colonies.values())
    if (colony.dimension === dimension && !colony.dissipating)
      for (const node of colony.nodes) {
        if (emitted >= C.visualsPerUpdate) return;
        if (
          node.strength < C.huntMinStrength ||
          distanceSquared(node.pos, location) > radius ** 2 ||
          !nearPlayer(dimension, node.pos)
        )
          continue;
        try {
          const d = getDimension(dimension);
          if (d.isChunkLoaded(node.pos)) {
            d.spawnParticle(
              "decayed:withered_bee_particle",
              { x: node.pos.x + 0.5, y: node.pos.y + 1, z: node.pos.z + 0.5 },
              getPulseVariables(),
            );
            emitted++;
          }
        } catch (error) {
          reportCaughtError("decadence", "pulse cyst", error);
        }
      }
};
const persistence = new DecadencePersistence(
  {
    get: (key) => (countRuntimeOperation("dynamicReads"), world.getDynamicProperty(key)),
    set: (key, value) => {
      countRuntimeOperation("dynamicWrites");
      world.setDynamicProperty(key, value);
    },
  },
  decadence,
);
export const decadenceReady = (): void => {
  if (!loaded) throw new Error("Decadence is still loading.");
  if (persistence.blocked || corruptionOwnership.blocked)
    throw new Error("Decadence saved data is invalid; writes are disabled. Saved data retained.");
};
const starterGround = (dimension: Dimension, pos: Position): Position => {
  for (const offset of [
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
  ]) {
    const point = { x: pos.x + offset.x, y: pos.y + offset.y, z: pos.z + offset.z };
    if (!dimension.isChunkLoaded(point)) continue;
    const block = dimension.getBlock(point);
    if (
      block &&
      !block.getComponent("minecraft:inventory") &&
      !corruptionOwnership.get(dimension.id, point) &&
      planDecadenceConversion(block.typeId, block.permutation.getAllStates(), block.isWaterlogged)
    )
      return point;
  }
  throw Error("Place the starter against corruptible natural ground.");
};
export const startDecadenceColony = (dimension: Dimension, pos: Position, source: Provenance = {}) => {
  if (!validProvenance(source) || source.reclaiming || source.dormant)
    throw Error("Invalid outbreak provenance.");
  decadenceReady();
  if (!dimension.isChunkLoaded(pos)) throw new Error("Decadence starter requires loaded terrain.");
  let candidate = source.storm ? blockAt(dimension.id, pos) : dimension.getBlock(pos);
  if (typeof candidate === "string")
    throw Error("Outbreak terrain is unavailable within the shared probe budget.");
  let block = candidate;
  if (block?.isAir) {
    pos = starterGround(dimension, pos);
    block = dimension.getBlock(pos);
  }
  if (
    !block ||
    block.getComponent("minecraft:inventory") ||
    (block.typeId !== DECADENCE_STARTER &&
      !planDecadenceConversion(block.typeId, block.permutation.getAllStates(), block.isWaterlogged))
  )
    throw new Error("Place the starter on corruptible natural ground.");
  const previous = corruptionOwnership.get(dimension.id, pos);
  if (
    previous &&
    (decadence.colonies.get(previous.owner)?.storm !== source.storm ||
      JSON.stringify(decadence.colonies.get(previous.owner)?.territory) !== JSON.stringify(source.territory))
  )
    throw Error("Starter belongs to a different origin.");
  if (previous && block.typeId !== DECADENCE_STARTER)
    throw Error("Ground already belongs to a corruption colony.");
  const existing = [...decadence.colonies.values()].find(
    (c) => c.dimension === dimension.id && distanceSquared(c.origin, pos) === 0,
  );
  if (
    existing &&
    (existing.dissipating ||
      existing.automatic ||
      existing.storm !== source.storm ||
      JSON.stringify(existing.territory) !== JSON.stringify(source.territory))
  )
    throw Error("Starter belongs to a different origin.");
  const existed = !!existing,
    colony = decadence.start(dimension.id, pos, source.storm);
  if (!existed) Object.assign(colony, provenance(source));
  const original = block.permutation,
    waterlogged = block.isWaterlogged;
  try {
    corruptionOwnership.registerOwner({
      id: colony.id,
      dimension: colony.dimension,
      origin: colony.origin,
      ...provenance(colony),
    });
    if (!previous && !corruptionOwnership.canClaim(dimension.id, pos)) corruptionOwnership.flush();
    if (!previous && !corruptionOwnership.claim(dimension.id, pos, colony.id, DECADENCE_STARTER, 4))
      throw Error("Unable to claim starter ground");
    if (block.typeId !== DECADENCE_STARTER)
      writePermutation(block, BlockPermutation.resolve(DECADENCE_STARTER));
    fleshVeins.seed(dimension.id, pos, colony.id, FLESH_VEINS, 0);
    nextSave = 0;
    return colony;
  } catch (error) {
    if (!previous) {
      try {
        writePermutation(block, original);
        if (waterlogged) block.setWaterlogged(true);
        corruptionOwnership.release(dimension.id, pos);
        if (!existed) corruptionOwnership.retireOwner(colony.id);
      } catch (rollback) {
        corruptionOwnership.blocked = true;
        reportCaughtError("decadence/starter", "restore ground", rollback, { level: "error" });
      }
      if (!existed && !corruptionOwnership.blocked) decadence.remove(colony.id, true);
    }
    throw error;
  }
};
export const startDecadenceOutbreak = (dimension: Dimension, location: Position) => {
  decadenceReady();
  if (!environment.enabled()) throw Error("Enable Decadence and mobGriefing before starting an outbreak.");
  if (![location.x, location.y, location.z].every(Number.isFinite))
    throw Error("Outbreak requires a valid location.");
  const center = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) },
    height = dimension.heightRange;
  for (const [dx, dz] of [
    [0, 0],
    [4, 0],
    [-4, 0],
    [0, 4],
    [0, -4],
    [4, 4],
    [-4, 4],
    [4, -4],
    [-4, -4],
  ]) {
    const column = {
      x: center.x + dx,
      y: Math.max(height.min, Math.min(height.max - 1, center.y)),
      z: center.z + dz,
    };
    if (!dimension.isChunkLoaded(column)) continue;
    const top = dimension.getTopmostBlock(column);
    if (!top) continue;
    for (let y = top.location.y; y >= Math.max(height.min, top.location.y - 15); y--) {
      const point = { x: column.x, y, z: column.z };
      if (!dimension.isChunkLoaded(point)) break;
      const block = dimension.getBlock(point);
      if (
        !block ||
        block.getComponent("minecraft:inventory") ||
        corruptionOwnership.get(dimension.id, point) ||
        !planDecadenceConversion(block.typeId, block.permutation.getAllStates(), block.isWaterlogged)
      )
        continue;
      const exposed = axial.some((offset) => {
        const neighbor = { x: point.x + offset.x, y: point.y + offset.y, z: point.z + offset.z };
        return (
          neighbor.y >= height.min &&
          neighbor.y < height.max &&
          dimension.isChunkLoaded(neighbor) &&
          dimension.getBlock(neighbor)?.isAir === true
        );
      });
      if (exposed) {
        const colony = startDecadenceColony(dimension, point);
        outbreakChunks.request("colony:" + colony.id, dimension, colony.origin);
        return colony;
      }
    }
  }
  throw Error(
    "No unowned, air-exposed natural ground found near the surface. Load nearby terrain or choose another location.",
  );
};
const blockAt = (dimensionId: string, pos: Position): Block | "unloaded" | "budget" | "obstacle" => {
  const key = dimensionId + ":" + pos.x + "," + pos.y + "," + pos.z,
    cached = blockCache.get(key);
  if (cached) return cached;
  if (decadenceProfiler.exhausted || probes >= probeLimit()) {
    probeBudgetDeferrals++;
    return "budget";
  }
  probes++;
  try {
    const dimension = getDimension(dimensionId);
    let height = heightRanges.get(dimensionId);
    if (!height) {
      height = dimension.heightRange;
      heightRanges.set(dimensionId, height);
      heightRangeReads++;
    }
    if (pos.y < height.min || pos.y >= height.max) return "obstacle";
    const available = dimension.isChunkLoaded(pos);
    decadenceProfiler.chunk(dimensionId, pos, available);
    if (!available) {
      unavailableProbes++;
      blockCache.set(key, "unloaded");
      return "unloaded";
    }
    countRuntimeOperation("blockQueries");
    blockReadAttempts++;
    const block = dimension.getBlock(pos);
    const result = block ?? "unloaded";
    blockCache.set(key, result);
    return result;
  } catch (error) {
    reportCaughtError("decadence", "read loaded surface", error);
    return "unloaded";
  }
};
const axial: Position[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
];
const sourceReady = (owner: number, pos: Position): boolean => {
  const colony = decadence.colonies.get(owner);
  if (!colony || colony.storm || colony.automatic || colony.outbreakStarter) return true;
  let distance = Infinity;
  for (const player of cache.players)
    if (player.isValid && player.dimension.id === colony.dimension)
      distance = Math.min(
        distance,
        Math.hypot(player.location.x - colony.origin.x, player.location.z - colony.origin.z),
        Math.hypot(player.location.x - pos.x, player.location.z - pos.z),
      );
  return sourceSpreadReady(now(), owner, distance);
};
const nearPlayer = (dimension: string, pos: Position): boolean =>
  outbreakChunks.contains(dimension, pos) ||
  cache.players.some(
    (p) =>
      p.isValid && p.dimension.id === dimension && distanceSquared(p.location, pos) <= C.visualDistance ** 2,
  ) ||
  (cache.dragons ?? [])
    .slice(0, 16)
    .some(
      (storm) =>
        storm.isValid &&
        storm.dimension.id === dimension &&
        massCorruptionGrowth(storm) > 0 &&
        Math.hypot(storm.location.x - pos.x, storm.location.z - pos.z) <= 128,
    );
const blockVegetation = (block: Block) =>
  vegetationKind(
    block.typeId,
    block.typeId === "minecraft:double_plant" ? block.permutation.getAllStates() : {},
  );
const ownedDecoration = (dimension: string, block: Block): boolean => {
  const owned = corruptionOwnership.get(dimension, block.location);
  return !!owned && owned.kind >= 1 && owned.kind !== 4 && owned.type === block.typeId;
};
const classify = (dimension: string, pos: Position, exposed = false): Sample => {
  const block = blockAt(dimension, pos);
  if (typeof block === "string") return block;
  if (
    !veinSupport(block) ||
    block.typeId === DECADENCE_STARTER ||
    ownedDecoration(dimension, block) ||
    (exposed &&
      block.typeId !== WITHERING_GRASS &&
      DECADENCE_CORRUPTED_IDS.has(block.typeId) &&
      !corruptionOwnership.get(dimension, pos))
  )
    return "obstacle";
  if (
    !DECADENCE_CORRUPTED_IDS.has(block.typeId) &&
    !planDecadenceConversion(block.typeId, block.permutation.getAllStates(), block.isWaterlogged)
  )
    return "obstacle";
  let unknown: Sample = "interior",
    side = false,
    ceiling = false;
  for (const offset of [{ x: 0, y: 1, z: 0 }, ...axial.filter((p) => p.y !== 1)]) {
    const neighbor = blockAt(dimension, { x: pos.x + offset.x, y: pos.y + offset.y, z: pos.z + offset.z });
    if (typeof neighbor === "string") {
      if (neighbor !== "obstacle") unknown = neighbor;
      continue;
    }
    if (
      !neighbor.isAir &&
      !isCorruptibleFluid(neighbor.typeId) &&
      !blockVegetation(neighbor) &&
      !ownedDecoration(dimension, neighbor)
    )
      continue;
    if (exposed) return "surface";
    if (offset.y === 1) return "top";
    if (offset.y === -1) ceiling = true;
    else side = true;
  }
  if (!exposed && (side || ceiling)) return side ? "side" : "ceiling";
  if (exposed && unknown === "interior") return "obstacle";
  return unknown;
};
const sample = (dimension: string, pos: Position, exposed = false): Sample => {
  const key = dimension + ":" + pos.x + "," + pos.y + "," + pos.z + ":" + exposed,
    cached = sampleCache.get(key);
  if (cached) return cached;
  const result = classify(dimension, pos, exposed);
  if (result !== "budget") sampleCache.set(key, result);
  return result;
};
const surface: NonNullable<DecadenceEnvironment["surface"]> = (dimension, pos) => {
  const candidates: Position[] = [];
  for (const dy of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
    const point = { x: pos.x, y: pos.y + dy, z: pos.z },
      block = blockAt(dimension, point);
    if (block === "budget" || block === "unloaded") return block;
    if (
      typeof block === "string" ||
      block.isAir ||
      block.isLiquid ||
      (block.typeId === DECADENCE_STARTER && corruptionOwnership.get(dimension, point)?.kind !== 4) ||
      ownedDecoration(dimension, block) ||
      (block.typeId !== DECADENCE_STARTER &&
        !DECADENCE_CORRUPTED_IDS.has(block.typeId) &&
        !planDecadenceConversion(block.typeId, block.permutation.getAllStates(), block.isWaterlogged))
    )
      continue;
    candidates.push(point);
    const above = blockAt(dimension, { ...point, y: point.y + 1 });
    if (above === "budget" || above === "unloaded") return above;
    if (
      typeof above !== "string" &&
      (above.isAir ||
        isCorruptibleFluid(above.typeId) ||
        !!blockVegetation(above) ||
        ownedDecoration(dimension, above) ||
        above.typeId === DECADENCE_STARTER)
    ) {
      if (dy) projectedSurfaces.add(dimension + ":" + point.x + "," + point.y + "," + point.z);
      return { pos: point, terrain: "top" };
    }
  }
  for (const point of candidates) {
    const exposed = sample(dimension, point);
    if (exposed === "budget" || exposed === "unloaded") return exposed;
    if (exposed === "side" || exposed === "ceiling") {
      if (point.y !== pos.y) projectedSurfaces.add(dimension + ":" + point.x + "," + point.y + "," + point.z);
      return { pos: point, terrain: exposed };
    }
  }
  return "blocked";
};
const decorationRequest = (pos: Position, colony: number, _fill = false) => ({
  flora:
    Config.get<boolean>("decadence.vegetation", true) !== false &&
    decadenceFloraEligible(
      pos,
      colony,
      Math.min(
        1,
        decadenceVegetationDensity(decadenceBiomeAt(pos, colony)) *
          Number(Config.get("decadence.foliage_density", 1)) *
          (decadence.colonies.get(colony)?.territory?.growth ?? 1),
      ),
    ),
});
export const qualifiesForMassCorruption = (storm: Entity): boolean => {
  if (
    !isStormHostDragon(storm) ||
    !isActiveStormBody(storm) ||
    isCatalystState(storm) ||
    storm.getProperty("decayed:catalyst") === true ||
    (storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
    Number(storm.getProperty("decayed:death") ?? 0) !== 0
  )
    return false;
  const phase = storm.getProperty("decayed:storm_phases"),
    cycle = storm.getProperty("decayed:storm_cycles");
  return (
    (cycle === "destroyer" && ["phase4", "phase4_extras", "phase5", "phase5_5"].includes(String(phase))) ||
    (cycle === "devour" && phase === "phase_devour")
  );
};
export const massCorruptionGrowth = (storm: Entity): number => {
  if (!qualifiesForMassCorruption(storm)) return 0;
  const phase = storm.getProperty("decayed:storm_phases");
  return phase === "phase_devour" || phase === "phase5_5"
    ? 4
    : phase === "phase5"
      ? 3
      : phase === "phase4_extras"
        ? 2
        : 1;
};
const numericSetting = (key: string, fallback: number, min: number, max: number): number => {
  const value = Number(Config.get(key, fallback));
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
};
const stormCorruptionId = (storm: Entity): string => {
  const saved = storm.getDynamicProperty(STORM_CORRUPTION_ID);
  if (saved !== undefined) {
    if (!validStormId(saved)) throw Error("Invalid saved Decadence Storm identity.");
    return saved;
  }
  if (!validStormId(storm.id)) throw Error("Invalid Storm entity identity.");
  storm.setDynamicProperty(STORM_CORRUPTION_ID, storm.id);
  return storm.id;
};
const DEFEAT_PREFIX = "decayed:decadence_defeated_",
  pendingDefeats = new Set<string>(),
  dyingStorms = new WeakMap<Entity, string>();
export const reclaimStormDecadence = (storm: string): void => {
  if (!validStormId(storm)) throw Error("Invalid defeated Storm identity.");
  pendingDefeats.add(storm);
  for (const colony of decadence.colonies.values())
    if (colony.storm === storm) {
      colony.reclaiming = true;
      decadence.dissipate(colony.id);
    }
  world.setDynamicProperty(DEFEAT_PREFIX + storm, true);
  if (!loaded) return;
  corruptionOwnership.reclaimStorm(storm);
  if (![...corruptionOwnership.registrations.values()].some((owner) => owner.storm === storm))
    world.setDynamicProperty(DEFEAT_PREFIX + storm);
  pendingDefeats.delete(storm);
  requireCheckpoint();
};
const activeColonyLimit = () =>
  Math.floor(numericSetting("decadence.max_active_nodes", C.maxColonies, 3, C.maxColonies));
const stepCorruptionDirector = (tick: number): boolean => {
  if (persistence.saving) return false;
  if (
    decadence.colonies.size >= C.maxStoredColonies - 8 &&
    ![...decadence.colonies.values()].some((c) => c.outbreakStarter && c.dissipating)
  ) {
    const old = [...decadence.colonies.values()].find(
      (c) => c.outbreakStarter && c.territory && (c.dormant || c.outbreakSuspended),
    );
    if (old) {
      old.dormant = true;
      decadence.dissipate(old.id);
      corruptionOwnership.registerOwner({
        id: old.id,
        dimension: old.dimension,
        origin: old.origin,
        ...provenance(old),
      });
      return true;
    }
  }
  const active = [...decadence.colonies.values()].filter((c) => !c.paused && !c.dissipating);
  if (active.length > activeColonyLimit()) {
    const pause = active.reverse().find((c) => c.outbreakStarter);
    if (pause) {
      decadence.setPaused(pause.id, true);
      pause.outbreakSuspended = true;
      return true;
    }
  }
  const observedHosts = new Set<string>();
  const bodies = cache.dragons ?? [],
    hosts: DirectorEnvironment["hosts"][number][] = [],
    players: NonNullable<DirectorEnvironment["players"]>[number][] = [];
  for (let n = 0; n < Math.min(4, bodies.length) && !decadenceProfiler.exhausted; n++) {
    const storm = bodies[hostDiscoveryCursor++ % bodies.length];
    try {
      const saved = storm.getDynamicProperty(STORM_CORRUPTION_ID),
        identity = validStormId(saved) ? saved : storm.id;
      observedHosts.add(identity);
      const growth = massCorruptionGrowth(storm);
      if (!growth)
        for (const colony of decadence.colonies.values())
          if (colony.storm === identity && colony.automatic?.host?.active) {
            colony.automatic.host.active = false;
            decadence.dirty = true;
          }
      if (growth) {
        const id = stormCorruptionId(storm);
        if (pendingDefeats.has(id) || world.getDynamicProperty(DEFEAT_PREFIX + id) === true) continue;
        const points = Number(storm.getDynamicProperty("decayed:procedural_level")) || 0,
          min = numericSetting("decadence.outbreak_growth_min", 1, 1, 4),
          max = Math.max(min, numericSetting("decadence.outbreak_growth_max", 4, 1, 4)),
          scaled = Math.floor(
            Math.max(
              min,
              Math.min(
                max,
                growth +
                  Math.max(0, points) / numericSetting("decadence.outbreak_growth_points", 4000, 100, 100000),
              ),
            ),
          );
        if (corruptionOwnership.raiseStormGrowth(id, scaled)) {
          for (const colony of decadence.colonies.values())
            if (colony.storm === id && colony.territory && !colony.reclaiming)
              colony.territory.growth = Math.max(colony.territory.growth, scaled);
          decadence.dirty = true;
        }
        hosts.push({
          storm: id,
          dimension: storm.dimension.id,
          pos: {
            x: Math.floor(storm.location.x),
            y: Math.floor(storm.location.y),
            z: Math.floor(storm.location.z),
          },
          growth: scaled,
        });
      }
    } catch (error) {
      reportCaughtError("decadence/director", "inspect loaded host", error);
    }
  }
  for (const colony of decadence.colonies.values()) {
    const host = colony.automatic?.host;
    if (
      colony.storm &&
      host?.active &&
      !colony.dissipating &&
      !observedHosts.has(colony.storm) &&
      !hosts.some((candidate) => candidate.storm === colony.storm) &&
      !pendingDefeats.has(colony.storm) &&
      world.getDynamicProperty(DEFEAT_PREFIX + colony.storm) !== true
    )
      hosts.push({
        loaded: false,
        storm: colony.storm,
        dimension: host.dimension,
        pos: host.pos,
        growth: host.growth,
      });
  }
  for (let n = 0; n < Math.min(4, cache.players.length) && !decadenceProfiler.exhausted; n++) {
    const player = cache.players[directorPlayerCursor++ % cache.players.length];
    try {
      if (player.isValid) {
        const pos = player.location;
        players.push({
          id: player.id,
          dimension: player.dimension.id,
          pos: { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) },
        });
      }
    } catch (error) {
      reportCaughtError("decadence/director", "inspect loaded player", error);
    }
  }
  const needsDistantSlot = (storm: string | undefined) =>
    players.some(
      (player) =>
        hosts.some(
          (host) =>
            host.storm === storm &&
            (player.dimension !== host.dimension || distanceSquared(player.pos, host.pos) > 200 * 200),
        ) &&
        [...decadence.colonies.values()].filter(
          (colony) =>
            colony.storm === storm &&
            colony.territory?.player === player.id &&
            !colony.paused &&
            !colony.dissipating,
        ).length < numericSetting("decadence.outbreak_per_player", 4, 1, 16),
    );
  const nearbyStarter = (colony: import("./network.js").Colony) =>
    outbreakChunks.contains(colony.dimension, colony.origin) ||
    hosts.some(
      (host) =>
        !!host.storm &&
        observedHosts.has(host.storm) &&
        host.storm === colony.storm &&
        host.dimension === colony.dimension &&
        getDimension(colony.dimension).isChunkLoaded(colony.origin) &&
        Math.hypot(host.pos.x - colony.origin.x, host.pos.z - colony.origin.z) <= 128,
    ) ||
    cache.players.some(
      (player) =>
        player.isValid &&
        player.dimension.id === colony.dimension &&
        Math.hypot(player.location.x - colony.origin.x, player.location.z - colony.origin.z) <=
          Math.max(128, Number(Config.get("decadence.outbreak_spacing", C.directorSpacing)) * 2),
    );
  for (const colony of decadence.colonies.values())
    if (colony.outbreakStarter && !colony.dissipating && !colony.dormant) {
      if (!colony.paused && !nearbyStarter(colony)) {
        decadence.setPaused(colony.id, true);
        colony.outbreakSuspended = true;
        return true;
      }
      if (
        colony.outbreakSuspended &&
        nearbyStarter(colony) &&
        (!!colony.territory?.player || !needsDistantSlot(colony.storm)) &&
        [...decadence.colonies.values()].filter((c) => !c.paused && !c.dissipating).length <
          activeColonyLimit()
      ) {
        decadence.setPaused(colony.id, false);
        return true;
      }
    }
  return corruptionDirector.step(tick, {
    owned: true,
    cooldown: numericSetting("decadence.outbreak_cooldown", 400, 100, 12000),
    hosts,
    players,
    planning: Config.get<boolean>("decadence.mass_corruption", true) !== false,
    register: (colony) =>
      corruptionOwnership.registerOwner({
        id: colony.id,
        dimension: colony.dimension,
        origin: colony.origin,
        ...provenance(colony),
        automatic: true,
      }),
    plant: (dimension, pos, controller, plan) => {
      if (!controller.storm || !hosts.some((host) => host.storm === controller.storm)) return false;
      const retained = [...decadence.colonies.values()].filter(
        (colony) => colony.territory && !colony.paused && !colony.dissipating,
      );
      if (
        retained.filter((colony) => colony.storm === controller.storm).length >=
          numericSetting("decadence.outbreak_per_storm", 16, 1, 48) ||
        retained.filter((colony) => colony.dimension === dimension).length >=
          numericSetting("decadence.outbreak_per_dimension", 24, 1, 48) ||
        (plan.player &&
          retained.filter(
            (colony) => colony.storm === controller.storm && colony.territory?.player === plan.player,
          ).length >= numericSetting("decadence.outbreak_per_player", 4, 1, 16))
      )
        return false;
      if (
        [...decadence.colonies.values()].some(
          (colony) =>
            !colony.automatic &&
            colony.dimension === dimension &&
            Math.hypot(colony.origin.x - pos.x, colony.origin.z - pos.z) <
              Math.max(24, numericSetting("decadence.outbreak_spacing", C.directorSpacing, 20, 96)),
        )
      )
        return false;
      if (
        [...decadence.colonies.values()].filter((colony) => !colony.paused && !colony.dissipating).length >=
        activeColonyLimit()
      ) {
        if (plan.player) {
          const donor = retained.find(
            (colony) =>
              colony.storm === controller.storm &&
              !colony.territory?.player &&
              !cache.players.some(
                (player) =>
                  player.isValid &&
                  player.dimension.id === colony.dimension &&
                  Math.hypot(player.location.x - colony.origin.x, player.location.z - colony.origin.z) <= 128,
              ),
          );
          if (donor) {
            decadence.setPaused(donor.id, true);
            donor.outbreakSuspended = true;
          }
        }
        return false;
      }
      if (decadence.colonies.size >= C.maxStoredColonies) return false;
      if (
        cache.players.some(
          (player) =>
            player.isValid &&
            player.dimension.id === dimension &&
            Math.hypot(player.location.x - pos.x, player.location.z - pos.z) < C.directorMinPlayerDistance,
        )
      )
        return false;
      if (!outbreakChunks.request("plan:" + controller.id + ":" + plan.id, getDimension(dimension), pos))
        return false;
      if (!canWrite("fill")) return false;
      try {
        const colony = startDecadenceColony(getDimension(dimension), pos, {
          storm: controller.storm,
          territory: {
            radius: Math.floor(numericSetting("decadence.outbreak_radius", 100, 16, 100)),
            growth: controller.automatic?.growth ?? 1,
            ...(plan.player ? { player: plan.player } : {}),
          },
        });
        colony.outbreakStarter = true;
        wrote("fill");
        decadence.dirty = true;
        seedWitheringZone(colony);
        return true;
      } catch (error) {
        reportCaughtError("decadence/director", "plant outbreak starter", error, { cooldownTicks: 100 });
        return false;
      }
    },
    spacing: Math.floor(
      Math.max(
        20,
        Math.min(
          96,
          Number(Config.get("decadence.outbreak_spacing", C.directorSpacing)) || C.directorSpacing,
        ),
      ),
    ),
    width: Math.floor(
      Math.max(
        16,
        Math.min(32, Number(Config.get("decadence.outbreak_width", C.directorWidth)) || C.directorWidth),
      ),
    ),
    interval:
      Math.floor(
        Math.max(
          20,
          Math.min(
            12000,
            Number(Config.get("decadence.outbreak_interval", C.directorInterval)) || C.directorInterval,
          ),
        ),
      ) / spreadSpeed(),
    surface: (dimension, pos, plan) => {
      if (decadenceProfiler.exhausted) return "budget";
      const d = getDimension(dimension),
        height = heightRanges.get(dimension) ?? d.heightRange;
      heightRanges.set(dimension, height);
      if (plan.underground && plan.scanY! < height.min) return "blocked";
      if (
        !d.isChunkLoaded({ ...pos, y: Math.max(height.min, Math.min(height.max - 1, plan.scanY ?? pos.y)) })
      )
        return "unloaded";
      if (plan.underground) {
        if (Config.get<boolean>("decadence.underground_details", true) === false) return "searching";
        for (let n = 0; n < 4 && plan.scanY! >= height.min; n++) {
          const point = { ...pos, y: plan.scanY! },
            block = blockAt(dimension, point);
          if (block === "budget" || block === "unloaded") return block;
          const exposed = sample(dimension, point);
          if (exposed === "budget" || exposed === "unloaded") return exposed;
          if (
            exposed === "top" &&
            typeof block !== "string" &&
            !corruptionOwnership.get(dimension, point) &&
            !block.getComponent("minecraft:inventory") &&
            planDecadenceConversion(block.typeId, block.permutation.getAllStates(), block.isWaterlogged)
          )
            return point;
          plan.scanY = point.y - 1;
          decadence.dirty = true;
        }
        return plan.scanY! < height.min ? "blocked" : "searching";
      }
      if (probes >= probeLimit()) return "budget";
      probes++;
      countRuntimeOperation("blockQueries");
      blockReadAttempts++;
      const top = d.getTopmostBlock(pos);
      if (!top) return "blocked";
      const point = surface(dimension, top.location);
      if (typeof point === "string") return point;
      const block = blockAt(dimension, point.pos);
      if (typeof block === "string") return block === "obstacle" ? "blocked" : block;
      if (
        corruptionOwnership.get(dimension, point.pos) ||
        block.getComponent("minecraft:inventory") ||
        !planDecadenceConversion(block.typeId, block.permutation.getAllStates(), block.isWaterlogged)
      )
        return "blocked";
      return point.pos;
    },
  });
};
const decorateOutbreak = (
  colony: import("./network.js").Colony,
  pos: Position,
  stamp: import("./stamps.js").CorruptionStamp,
): boolean => {
  const projected = surface(colony.dimension, pos);
  if (projected === "budget" || projected === "unloaded") return false;
  if (projected === "blocked") return true;
  const owned = corruptionOwnership.get(colony.dimension, projected.pos);
  if (owned?.owner !== colony.id || owned.kind !== 0) return true;
  const below = { ...projected.pos, y: projected.pos.y - 1 },
    ground = blockAt(colony.dimension, below);
  if (ground === "budget" || ground === "unloaded") return false;
  const soil = typeof ground !== "string" && DECADENCE_NATURAL_SOURCE_IDS.has(ground.typeId),
    request = decorationRequest(projected.pos, colony.id);
  if (
    (soil && !ecology.canSeed(colony.dimension, projected.pos, [below])) ||
    (request.flora && !decorationRoom(colony.id))
  )
    return false;
  if (soil) ecology.seed(colony.dimension, projected.pos, colony.id, [below]);
  if (request.flora) {
    vegetation.push({
      dimension: colony.dimension,
      pos: { ...projected.pos },
      strength: 1,
      colony: colony.id,
      heading: stamp.heading,
      kind: stamp.kind,
      ...request,
    });
    floraQueued++;
  }
  return true;
};
const ensureOutbreakNode: NonNullable<DecadenceEnvironment["node"]> = (colony, stamp) => {
  const block = blockAt(colony.dimension, stamp.center);
  if (block === "budget" || block === "unloaded") return "defer";
  if (typeof block === "string") return "blocked";
  const owned = corruptionOwnership.get(colony.dimension, stamp.center);
  if (block.typeId === DECADENCE_STARTER)
    return owned?.owner === colony.id && owned.kind === 4 ? "ready" : "blocked";
  if (
    stamp.rooted ||
    (owned && owned.owner !== colony.id) ||
    block.getComponent("minecraft:inventory") ||
    (!planDecadenceConversion(block.typeId, block.permutation.getAllStates(), block.isWaterlogged) &&
      !(owned?.owner === colony.id && owned.kind === 0 && owned.type === block.typeId))
  )
    return "blocked";
  if (!canWrite("fill") || !claimRoom(colony.dimension, stamp.center)) return "defer";
  const original = block.permutation,
    waterlogged = block.isWaterlogged;
  try {
    if (owned) corruptionOwnership.release(colony.dimension, stamp.center);
    if (!corruptionOwnership.claim(colony.dimension, stamp.center, colony.id, DECADENCE_STARTER, 4))
      throw Error("Unable to claim corruption node");
    writePermutation(block, BlockPermutation.resolve(DECADENCE_STARTER));
    wrote("fill");
    fleshVeins.seed(colony.dimension, stamp.center, colony.id, FLESH_VEINS, 0);
    emitDecadenceParticle(
      block.dimension,
      { x: stamp.center.x + 0.5, y: stamp.center.y + 0.5, z: stamp.center.z + 0.5 },
      "decayed:block_decay",
    );
    return "ready";
  } catch (error) {
    try {
      writePermutation(block, original);
      if (waterlogged) block.setWaterlogged(true);
      corruptionOwnership.release(colony.dimension, stamp.center);
      if (
        owned &&
        !corruptionOwnership.claim(colony.dimension, stamp.center, owned.owner, owned.type, owned.kind)
      )
        throw Error("Unable to restore corruption node ownership");
    } catch (rollback) {
      corruptionOwnership.blocked = true;
      reportCaughtError("decadence/node", "restore node", rollback, { level: "error" });
    }
    reportCaughtError("decadence/node", "place ground node", error);
    return "defer";
  }
};
const decorationRoom = (colony: number): boolean =>
  vegetation.length < C.vegetationJobs && vegetation.filter((job) => job.colony === colony).length < 4;
let conversionWaitReason: "veins" | "ecology" | "foliage" | "budget" | "prerequisites" = "budget";
const environment: DecadenceEnvironment = {
  node: ensureOutbreakNode,
  deferral: () => conversionWaitReason,
  settings: () => ({
    speed: spreadSpeed(),
    fronts: Math.max(
      4,
      Math.min(C.maxActiveFronts, Number(Config.get("decadence.active_frontiers", 24)) || 24),
    ),
    width: Math.max(0.5, Math.min(3, Number(Config.get("decadence.width_multiplier", 1)) || 1)),
    reach: Math.max(64, Math.min(8192, Number(Config.get("decadence.max_horizontal_reach", 1536)) || 1536)),
  }),
  sample,
  surface,
  nearPlayer,
  infected: (dimension, pos) => {
    const block = blockAt(dimension, pos);
    return typeof block === "string"
      ? block === "obstacle"
        ? false
        : block
      : DECADENCE_CORRUPTED_IDS.has(block.typeId) && block.typeId !== WITHERING_GRASS;
  },
  anchor: (dimension, origin, cursor) =>
    findDecadenceAnchor(origin, cursor, (pos) => sample(dimension, pos, true)),
  decorate: (dimension, pos, strength, colony = 0, heading = { x: 1, y: 0, z: 0 }, kind) => {
    const owner = decadence.colonies.get(colony);
    if (owner?.automatic) return;
    if (
      owner &&
      (!owner.territory || !!owner.territory.player) &&
      structuresEnabled &&
      structures.ready(now()) &&
      Config.get<boolean>("decadence.custom_structures", true) !== false
    )
      structures.consider(
        now(),
        {
          encounter: !!owner.territory?.player,
          colony,
          dimension,
          pos: { ...pos },
          origin: owner.origin,
          strength,
          region: decadenceBiomeAt(pos, colony),
          sourceFamily: decadenceSourceFamily(
            convertedSources.get(dimension + ":" + pos.x + "," + pos.y + "," + pos.z) ?? "",
          ),
          top: sample(dimension, pos) === "top",
          get proceduralPoints() {
            const nearest = cache.dragons
              .filter((storm) => storm.isValid && storm.dimension.id === dimension)
              .sort((a, b) => distanceSquared(a.location, pos) - distanceSquared(b.location, pos))[0];
            if (!nearest) return 0;
            const value = nearest.getDynamicProperty("decayed:procedural_level");
            return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
          },
        },
        structureEnvironment,
      );
    const request = decorationRequest(pos, colony, kind !== undefined && kind !== "vein" && kind !== "field");
    floraEligible++;
    if (!request.flora) return;
    if (decorationRoom(colony)) {
      vegetation.push({ dimension, pos: { ...pos }, strength, colony, heading, kind, ...request });
      floraQueued++;
    }
  },
  enabled: () => Config.get<boolean>("decadence.enabled", true) !== false && world.gameRules.mobGriefing,
  convert: (dimension, pos, colony = 0, kind = 0, work = "forward", lead) => {
    conversionWaitReason = "budget";
    if (colony) {
      const owner = decadence.colonies.get(colony);
      if (!owner || owner.dissipating || owner.dormant || !insideTerritory(owner, pos)) return "blocked";
      if (!verifiedStarters.has(colony)) return "unloaded";
      if (!sourceReady(colony, pos)) {
        conversionWaitReason = "budget";
        return "deferred";
      }
    }
    const conversionKey =
      dimension +
      ":" +
      colony +
      ":" +
      kind +
      ":" +
      pos.x +
      "," +
      pos.y +
      "," +
      pos.z +
      (lead ? ":" + lead.x + "," + lead.y + "," + lead.z : "");
    if (deferredConversions.has(conversionKey)) {
      conversionWaitReason = "veins";
      return "deferred";
    }
    if (terrainWrites >= writeLimit()) return "budget";
    if (!canWrite(work)) {
      workDeferrals[work]++;
      return "deferred";
    }
    const block = blockAt(dimension, pos);
    if (typeof block === "string") return block === "obstacle" ? "blocked" : block;
    if (block.typeId === DECADENCE_STARTER)
      return corruptionOwnership.get(dimension, pos)?.owner === colony ? "existing" : "blocked";
    if (block.getComponent("minecraft:inventory")) return "blocked";
    const owned = corruptionOwnership.get(dimension, pos);
    if (owned && owned.owner !== colony && block.typeId !== WITHERING_GRASS) return "blocked";
    if (DECADENCE_CORRUPTED_IDS.has(block.typeId) && block.typeId !== WITHERING_GRASS) return "existing";
    if (!colony || !claimRoom(dimension, pos)) return "budget";
    const owner = decadence.colonies.get(colony);
    if (!owner || owner.dissipating) return "blocked";
    const frontierKey = dimension + ":" + pos.x + "," + pos.y + "," + pos.z;
    if (kind === 5) {
      if (!lead || lead.x !== pos.x || lead.z !== pos.z || lead.y <= pos.y || lead.y - pos.y > 2)
        return "blocked";
      const anchor = corruptionOwnership.get(dimension, lead),
        surface = blockAt(dimension, lead);
      if (surface === "budget" || surface === "unloaded") return surface;
      if (
        anchor?.owner !== colony ||
        typeof surface !== "object" ||
        anchor.type !== surface.typeId ||
        !veinSupport(surface)
      )
        return "blocked";
    }
    if (kind !== 5) {
      const exposed = sample(dimension, pos);
      if (exposed === "budget" || exposed === "unloaded") return exposed;
      if (exposed === "interior" || exposed === "obstacle" || !veinSupport(block)) return "blocked";
      let advanceDirection: Position | undefined;
      const advanceDirections: Position[] = [];
      if (
        veinProofs.check(dimension, pos, colony, (point) => veinEnvironment.read(dimension, point)) !==
          true &&
        !(
          kind === 4 &&
          (distanceSquared(pos, owner.nodes[0].pos) === 0 ||
            mobOrigins.has(frontierKey) ||
            (!!owner.automatic &&
              decadence.stamps.some(
                (s) =>
                  s.colony === colony &&
                  s.outbreak !== undefined &&
                  s.detailCursor === undefined &&
                  distanceSquared(s.center, pos) === 0,
              )))
        )
      ) {
        let connected = false;
        for (const offset of [
          ...axial,
          ...[-1, 1].flatMap((y) =>
            [-1, 1].flatMap((a) => [
              { x: a, y, z: 0 },
              { x: 0, y, z: a },
            ]),
          ),
        ]) {
          const neighbor = blockAt(dimension, {
            x: pos.x + offset.x,
            y: pos.y + offset.y,
            z: pos.z + offset.z,
          });
          if (neighbor === "budget" || neighbor === "unloaded") return neighbor;
          if (
            typeof neighbor !== "string" &&
            veinSupport(neighbor) &&
            (DECADENCE_CORRUPTED_IDS.has(neighbor.typeId) || neighbor.typeId === DECADENCE_STARTER) &&
            corruptionOwnership.get(dimension, neighbor.location)?.owner === colony
          ) {
            connected = true;
            advanceDirections.push({ x: -offset.x, y: -offset.y, z: -offset.z });
          }
        }
        if (!connected) {
          if (owner.automatic) {
            conversionWaitReason = "prerequisites";
            return "deferred";
          }
          return "blocked";
        }
        let direction = proofDirections.get(frontierKey);
        if (!direction) {
          if (proofDirections.size >= 256) proofDirections.delete(proofDirections.keys().next().value!);
          direction = {
            tick: now(),
            index: corruptionHash(pos.x, pos.y, pos.z, colony) % advanceDirections.length,
          };
          proofDirections.set(frontierKey, direction);
        } else if (direction.tick !== now()) {
          direction.tick = now();
          direction.index = (direction.index + 1) % advanceDirections.length;
        }
        advanceDirection = advanceDirections[direction.index % advanceDirections.length];
      }
      const established = veinProofs.check(
        dimension,
        pos,
        colony,
        (point) => veinEnvironment.read(dimension, point),
        advanceDirection,
      );
      if (established !== true) {
        if (!frontierStarts.has(frontierKey) && frontierStarts.size < 96)
          frontierStarts.set(frontierKey, now());
        if (exposed === "top" && advanceDirection && !advanceDirection.y)
          fleshVeins.invade(dimension, pos, colony, advanceDirection);
        else
          fleshVeins.seed(
            dimension,
            pos,
            colony,
            FLESH_VEINS,
            exposed === "top" ? 0 : exposed === "ceiling" ? 1 : undefined,
          );
        deferredConversions.add(conversionKey);
        conversionWaitReason = "veins";
        return "deferred";
      }
    }
    if (!owner.automatic) {
      const request = decorationRequest(pos, colony, work === "fill");
      if (work !== "underground" && request.flora && !decorationRoom(colony)) {
        workDeferrals.decoration++;
        conversionWaitReason = "foliage";
        return "deferred";
      }
    }
    const plan = planDecadenceConversion(
      block.typeId === WITHERING_GRASS ? "minecraft:grass_block" : block.typeId,
      block.typeId === WITHERING_GRASS ? {} : block.permutation.getAllStates(),
      block.isWaterlogged,
      { pos, seed: colony },
    );
    if (!plan) return "blocked";
    corruptionOwnership.registerOwner({
      id: owner.id,
      dimension: owner.dimension,
      origin: owner.origin,
      ...provenance(owner),
      ...(owner.automatic ? { automatic: true as const } : {}),
    });
    const ecologyPoints =
      kind === 5
        ? []
        : axial
            .map((offset) => ({ x: pos.x + offset.x, y: pos.y + offset.y, z: pos.z + offset.z }))
            .filter((point) => {
              const cell = blockAt(dimension, point);
              return typeof cell === "string"
                ? cell !== "obstacle"
                : isCorruptibleFluid(cell.typeId) ||
                    !!blockVegetation(cell) ||
                    (!owner.automatic &&
                      point.x === pos.x &&
                      point.z === pos.z &&
                      point.y < pos.y &&
                      DECADENCE_NATURAL_SOURCE_IDS.has(cell.typeId));
            });
    if (kind !== 5 && !ecology.canSeed(dimension, pos, ecologyPoints)) {
      conversionWaitReason = "ecology";
      return "deferred";
    }
    const original = block.permutation,
      waterlogged = block.isWaterlogged;
    convertedSources.set(dimension + ":" + pos.x + "," + pos.y + "," + pos.z, block.typeId);
    try {
      const target = BlockPermutation.resolve(plan.type, plan.states);
      if (owned?.type === WITHERING_GRASS) corruptionOwnership.release(dimension, pos);
      if (
        !corruptionOwnership.claim(
          dimension,
          pos,
          colony,
          plan.type,
          owner.automatic && kind === 4 ? 0 : kind,
        )
      )
        throw Error("Conversion ownership claim rejected");
      writePermutation(block, target);
      wrote(work);
      if (kind !== 5) ambientDecay.seed(colony, pos, 16);
      if (
        (owner.territory?.growth ?? owner.automatic?.growth ?? 0) >= 3 &&
        corruptionHash(pos.x, pos.y, pos.z, colony) % 5 === 0
      )
        seedSecondaryDecay(dimension, pos, colony, now(), 4, false);
      frontierStarts.delete(frontierKey);
      proofDirections.delete(frontierKey);
      if (kind !== 5) ecology.seed(dimension, pos, colony, ecologyPoints);
      if (kind !== 5) fleshVeins.trail(dimension,pos,colony);
      fallingTerrainChanged(dimension, pos);
      foliageSupport.changed(dimension, pos);
      if (projectedSurfaces.has(dimension + ":" + pos.x + "," + pos.y + "," + pos.z))
        verticalProjectedConversions++;
      if (plan.type === PRIMARY_PALETTE[original.type.id]?.id) primaryMaterialPlacements++;
      else variantPlacements++;
      if (waterlogged) block.setWaterlogged(true);
      if (
        kind !== 5 &&
        corruptionHash(pos.x, 0, pos.z, colony) % (C.accentSeedModulus * 6) === 0 &&
        decorationRoom(colony)
      )
        vegetation.push({
          dimension,
          pos: { ...pos },
          strength: 1,
          colony,
          heading: { x: 1, y: 0, z: 0 },
          kind: "accent",
          flora: true,
        });
      emitDecadenceParticle(
        getDimension(dimension),
        { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 },
        "decayed:block_decay",
      );
      return "converted";
    } catch (error) {
      try {
        writePermutation(block, original);
        if (waterlogged) block.setWaterlogged(true);
        corruptionOwnership.release(dimension, pos);
        if (owned?.type === WITHERING_GRASS)
          corruptionOwnership.claim(dimension, pos, owned.owner, owned.type, owned.kind);
      } catch (rollback) {
        if (owner.automatic) corruptionOwnership.blocked = true;
        reportCaughtError("decadence", "restore conversion after failure", rollback, { level: "error" });
      }
      reportCaughtError("decadence", "convert block", error);
      return owner.automatic ? "deferred" : "blocked";
    }
  },
};
const placeOwned = (
  dimension: string,
  pos: Position,
  colony: number,
  type: string,
  kind: number,
  states: Record<string, string | number | boolean> = {},
  work: DecadenceWork = "decoration",
): "placed" | "blocked" | "defer" => {
  const owner = decadence.colonies.get(colony);
  if (!owner || owner.dissipating || owner.dormant || !insideTerritory(owner, pos)) return "blocked";
  if (!verifiedStarters.has(colony)) return "defer";
  if (!canWrite(work) || !claimRoom(dimension, pos)) {
    workDeferrals[work]++;
    return "defer";
  }
  const block = blockAt(dimension, pos);
  if (block === "budget" || block === "unloaded") return "defer";
  if (typeof block === "string") return "blocked";
  const previous = corruptionOwnership.get(dimension, pos),
    sprout =
      kind === 1 &&
      (groundFoliage.has(type) || type.endsWith("mushroom")) &&
      block.typeId === FLESH_VEINS &&
      previous?.owner === colony &&
      veinMask(block.permutation.getAllStates()) === 1 &&
      block.permutation.getState("minecraft:block_face") === "up";
  if (!sprout && (!block.isAir || previous)) return "blocked";
  const original = block.permutation;
  try {
    const permutation = BlockPermutation.resolve(type, states);
    if (sprout) corruptionOwnership.release(dimension, pos);
    if (!corruptionOwnership.claim(dimension, pos, colony, type, kind))
      throw Error("Unable to claim owned growth");
    writePermutation(block, permutation);
    wrote(work);
    if (sprout) {
      veinProofs.invalidate(dimension, pos);
      veinCells.clear();
      fleshVeins.changed(dimension, pos);
    }
    rememberReactiveFlora(dimension, pos, type);
    return "placed";
  } catch (error) {
    corruptionOwnership.release(dimension, pos);
    if (sprout && previous)
      try {
        writePermutation(block, original);
        corruptionOwnership.claim(dimension, pos, previous.owner, previous.type, previous.kind);
      } catch (rollback) {
        reportCaughtError("decadence", "restore replaced vein", rollback, { level: "error" });
      }
    reportCaughtError("decadence", "place owned growth", error);
    return "blocked";
  }
};
const readVeinCell = (dimension: string, pos: Position) => {
  const block = blockAt(dimension, pos);
  if (block === "budget" || block === "unloaded") return "defer" as const;
  if (typeof block === "string") return "blocked" as const;
  const natural = blockVegetation(block),
    states = isSurfaceLayer(block.typeId) || natural === "tall" ? block.permutation.getAllStates() : {};
  return {
    type: block.typeId,
    mask: isSurfaceLayer(block.typeId) ? veinMask(states) : 0,
    solid: veinSupport(block),
    corrupted: DECADENCE_CORRUPTED_IDS.has(block.typeId),
    style: typeof states["decayed:style"] === "number" ? Number(states["decayed:style"]) : undefined,
    replaceable: (natural === "short" || natural === "tall") && !states.upper_block_bit,
    terrain: DECADENCE_NATURAL_SOURCE_IDS.has(block.typeId),
    owner: corruptionOwnership.get(dimension, pos)?.owner,
  };
};
const veinCells = new Map<string, ReturnType<typeof readVeinCell>>();
const veinEnvironment = {
  retain: (dimension: string, pos: Position, owner?: number, face = 0): boolean | "defer" => {
    for (let depth = 1; depth <= 2; depth++) {
      const block = blockAt(dimension, { ...pos, y: pos.y - depth });
      if (block === "budget" || block === "unloaded") return "defer";
      if (typeof block !== "string" && DECADENCE_NATURAL_SOURCE_IDS.has(block.typeId)) return true;
    }
    if (ecology.retains(dimension, pos, owner)) return true;
    if (!owner) return false;
    return veinInnerBand(pos, owner, face, (point) => {
      const owned = corruptionOwnership.get(dimension, point);
      return owned && owned.kind !== 1 && owned.kind !== 3
        ? { type: owned.type, solid: true, corrupted: true, mask: 0 }
        : veinEnvironment.read(dimension, point);
    });
  },
  read: (dimension: string, pos: Position) => {
    const key = dimension + ":" + pos.x + "," + pos.y + "," + pos.z,
      cached = veinCells.get(key);
    if (cached) return cached;
    const cell = readVeinCell(dimension, pos);
    if (cell !== "defer") veinCells.set(key, cell);
    return cell;
  },
  valid: (id: number) => {
    const colony = decadence.colonies.get(id);
    return (
      !!colony && !colony.paused && !colony.dissipating && verifiedStarters.has(id) && environment.enabled()
    );
  },
  write: (
    dimension: string,
    pos: Position,
    owner: number,
    mask: number,
    type = FLESH_VEINS,
    style?: number,
  ): "placed" | "blocked" | "defer" => {
    const colony = decadence.colonies.get(owner);
    if (mask && (!colony || colony.dissipating || colony.dormant || !insideTerritory(colony, pos)))
      return "blocked";
    const block = blockAt(dimension, pos);
    if (
      block === "budget" ||
      block === "unloaded" ||
      !canWrite("decoration") ||
      workWrites.decoration >= veinWriteLimit
    )
      return "defer";
    if (typeof block === "string") return "blocked";
    // Explicit face masks leave the legacy placement face free to retain consumed grass without multiplying block states.
    const legacyFace =
        block.typeId === FLESH_VEINS ? block.permutation.getState("minecraft:block_face") : undefined,
      flora =
        type === FLESH_VEINS &&
        block.typeId === FLESH_VEINS &&
        corruptionOwnership.get(dimension, pos)?.owner === owner
          ? legacyFace === "down"
            ? 1
            : legacyFace === "north"
              ? 2
              : 0
          : 0;
    const states = {
      ...veinStates(mask),
      ...(type === FLESH_VEINS
        ? { "minecraft:block_face": flora === 2 ? "north" : flora === 1 ? "down" : "up" }
        : {}),
      "decayed:variant": corruptionHash(pos.x, pos.y, pos.z, owner) % (type === FLESH_VEINS ? 5 : 4),
      ...(type === FLESH_VEINS && style !== undefined ? { "decayed:style": style } : {}),
    };
    const natural = blockVegetation(block);
    if (mask && type === FLESH_VEINS && (natural === "short" || natural === "tall")) {
      if (corruptionOwnership.get(dimension, pos) || !claimRoom(dimension, pos)) return "defer";
      const upper = natural === "tall" ? blockAt(dimension, { ...pos, y: pos.y + 1 }) : undefined;
      if (upper === "budget" || upper === "unloaded" || (natural === "tall" && !canWrite("decoration")))
        return "defer";
      if (
        natural === "tall" &&
        (typeof upper === "string" ||
          !upper ||
          vegetationKind(upper.typeId, upper.permutation.getAllStates()) !== "tall" ||
          corruptionOwnership.get(dimension, upper.location) ||
          block.permutation.getState("upper_block_bit"))
      )
        return "blocked";
      if (
        natural === "tall" &&
        (terrainWrites + 2 > writeLimit() ||
          workWrites.decoration + 2 > workLimits.decoration * spreadSpeed())
      )
        return "defer";
      const original = block.permutation,
        upperOriginal = typeof upper === "object" ? upper.permutation : undefined;
      try {
        if (!corruptionOwnership.claim(dimension, pos, owner, type, 1)) return "blocked";
        writePermutation(
          block,
          BlockPermutation.resolve(type, {
            ...states,
            "minecraft:block_face": natural === "tall" ? "north" : "down",
          }),
        );
        wrote("decoration");
        if (upper && typeof upper !== "string") {
          writePermutation(upper, BlockPermutation.resolve("minecraft:air"));
          wrote("decoration");
        }
        return "placed";
      } catch (error) {
        try {
          writePermutation(block, original);
        } catch (rollback) {
          reportCaughtError("decadence/veins", "restore consumed grass", rollback, { level: "error" });
        }
        if (upper && typeof upper !== "string" && upperOriginal)
          try {
            writePermutation(upper, upperOriginal);
          } catch (rollback) {
            reportCaughtError("decadence/veins", "restore consumed tall grass upper half", rollback, {
              level: "error",
            });
          }
        if (block.typeId !== FLESH_VEINS) corruptionOwnership.release(dimension, pos);
        reportCaughtError("decadence/veins", "restore vegetation after failed vein placement", error);
        return "blocked";
      }
    }
    if (block.isAir) return mask ? placeOwned(dimension, pos, owner, type, 1, states) : "blocked";
    if (mask && /^minecraft:(flowing_)?water$/.test(block.typeId)) {
      if (!claimRoom(dimension, pos)) return "defer";
      const original = block.permutation;
      try {
        if (!corruptionOwnership.claim(dimension, pos, owner, type, 1)) return "blocked";
        writePermutation(block, BlockPermutation.resolve(type, states));
        block.setWaterlogged(true);
        wrote("decoration");
        return "placed";
      } catch (error) {
        try {
          writePermutation(block, original);
          corruptionOwnership.release(dimension, pos);
        } catch (rollback) {
          reportCaughtError("decadence/veins", "restore submerged layer", rollback, { level: "error" });
        }
        reportCaughtError("decadence/veins", "place submerged layer", error);
        return "blocked";
      }
    }
    const owned = corruptionOwnership.get(dimension, pos),
      upgrade =
        type === FLESH_VEINS &&
        isSurfaceLayer(block.typeId) &&
        block.typeId !== FLESH_VEINS &&
        owned?.owner === owner;
    if ((!upgrade && block.typeId !== type) || !isSurfaceLayer(type) || (owned?.owner ?? 0) !== owner)
      return "blocked";
    if (upgrade) {
      const original = block.permutation,
        previous = block.typeId,
        wet = block.isWaterlogged;
      try {
        corruptionOwnership.release(dimension, pos);
        if (!corruptionOwnership.claim(dimension, pos, owner, type, 1))
          throw Error("Unable to promote owned vine");
        writePermutation(block, BlockPermutation.resolve(type, states));
        if (wet) block.setWaterlogged(true);
        wrote("decoration");
        return "placed";
      } catch (error) {
        try {
          writePermutation(block, original);
          if (wet) block.setWaterlogged(true);
          corruptionOwnership.release(dimension, pos);
          corruptionOwnership.claim(dimension, pos, owner, previous, 1);
        } catch (rollback) {
          reportCaughtError("decadence/veins", "restore promoted vine", rollback, { level: "error" });
        }
        reportCaughtError("decadence/veins", "promote owned vine", error);
        return "defer";
      }
    }
    if (!mask && flora) {
      const below = blockAt(dimension, { ...pos, y: pos.y - 1 });
      if (below === "budget" || below === "unloaded") return "defer";
      if (typeof below !== "string" && veinSupport(below)) {
        const upper = flora === 2 ? blockAt(dimension, { ...pos, y: pos.y + 1 }) : undefined;
        if (upper === "budget" || upper === "unloaded") return "defer";
        const tall =
            flora === 2 &&
            typeof upper === "object" &&
            upper.isAir &&
            !corruptionOwnership.get(dimension, upper.location),
          restored = tall ? WITHERED_TALL_GRASS : WITHERED_SHORT_GRASS;
        if (
          tall &&
          (terrainWrites + 2 > writeLimit() ||
            workWrites.decoration + 2 > workLimits.decoration * spreadSpeed() ||
            !claimRoom(dimension, upper!.location))
        )
          return "defer";
        const original = block.permutation;
        let replaced = false,
          upperPlaced = false;
        try {
          corruptionOwnership.release(dimension, pos);
          replaced = true;
          if (!corruptionOwnership.claim(dimension, pos, owner, restored, 1))
            throw Error("Unable to reclaim consumed vegetation");
          if (tall && !corruptionOwnership.claim(dimension, upper!.location, owner, restored, 1))
            throw Error("Unable to claim restored tall grass");
          writePermutation(
            block,
            BlockPermutation.resolve(
              restored,
              tall
                ? { "decayed:half": 0 }
                : { "decayed:variant": corruptionHash(pos.x, pos.y, pos.z, owner) % 2 },
            ),
          );
          wrote("decoration");
          if (tall) {
            writePermutation(upper, BlockPermutation.resolve(restored, { "decayed:half": 1 }));
            upperPlaced = true;
            wrote("decoration");
          }
          fallingTerrainChanged(dimension, pos);
          return "placed";
        } catch (error) {
          if (upperPlaced && typeof upper === "object")
            try {
              writePermutation(upper, BlockPermutation.resolve("minecraft:air"));
            } catch (rollback) {
              reportCaughtError("decadence/veins", "roll back restored upper half", rollback, {
                level: "error",
              });
            }
          try {
            writePermutation(block, original);
            if (replaced) {
              corruptionOwnership.release(dimension, pos);
              corruptionOwnership.claim(dimension, pos, owner, type, 1);
            }
          } catch (rollback) {
            reportCaughtError("decadence/veins", "restore staged grass layer", rollback, { level: "error" });
          }
          if (tall && typeof upper === "object" && upper.typeId !== restored)
            corruptionOwnership.release(dimension, upper.location);
          reportCaughtError("decadence/veins", "restore paired vegetation", error);
          return "defer";
        }
      }
    }
    try {
      const wet = block.isWaterlogged,
        previousMask = veinMask(block.permutation.getAllStates());
      writePermutation(
        block,
        BlockPermutation.resolve(mask ? type : wet ? "minecraft:water" : "minecraft:air", mask ? states : {}),
      );
      if (mask && wet) block.setWaterlogged(true);
      wrote("decoration");
      if (!mask) {
        corruptionOwnership.release(dimension, pos);
        if (wet && owner)
          for (let face = 0; face < 6; face++)
            if (previousMask & (1 << face)) ecology.seed(dimension, veinOffset(pos, face), owner);
      }
      return "placed";
    } catch (error) {
      reportCaughtError("decadence/veins", "update attached faces", error);
      return "blocked";
    }
  },
};
const grassAsh: { dimension: string; pos: Position }[] = [];
let grassAshCursor = 0;
const mobOrigins = new Set<string>();
const mobDecayJobs: {
  owner: number;
  dimension: string;
  center: Position;
  radius: number;
  cursor: number;
  strong: boolean;
  expires: number;
}[] = [];
registerOwnedMobDecay((dimension, center, radius, cue) => {
  const colony = [...decadence.colonies.values()]
    .filter(
      (c) =>
        c.dimension === dimension.id &&
        !c.paused &&
        !c.dissipating &&
        !c.dormant &&
        insideTerritory(c, center) &&
        distanceSquared(c.origin, center) <= 100 * 100,
    )
    .sort((a, b) => distanceSquared(a.origin, center) - distanceSquared(b.origin, center))[0];
  if (!colony) return undefined;
  if (mobDecayJobs.some((j) => j.dimension === dimension.id && distanceSquared(j.center, center) < 4))
    return true;
  if (mobDecayJobs.length >= 32) return false;
  mobDecayJobs.push({
    owner: colony.id,
    dimension: dimension.id,
    center: { ...center },
    radius: Math.min(2, Math.max(0, radius)),
    cursor: 0,
    strong: cue !== "sickened",
    expires: now() + 200,
  });
  return true;
});
const mobDecayStep = (tick: number): void => {
  for (let n = 0; n < 2 && mobDecayJobs.length; n++) {
    const job = mobDecayJobs.shift()!,
      retry = () => {
        job.cursor--;
        if (!mobDecayJobs.includes(job)) mobDecayJobs.push(job);
      },
      owner = decadence.colonies.get(job.owner);
    if (!owner || owner.paused || owner.dissipating || tick > job.expires) continue;
    const width = job.radius * 2 + 1,
      i = job.cursor++,
      dx = (i % width) - job.radius,
      dz = Math.floor(i / width) - job.radius;
    if (job.cursor < width * width) mobDecayJobs.push(job);
    if (dx * dx + dz * dz > job.radius * job.radius) continue;
    const point = { x: job.center.x + dx, y: job.center.y, z: job.center.z + dz };
    if (!insideTerritory(owner, point)) continue;
    const projected = surface(job.dimension, point);
    if (typeof projected === "string") {
      if (projected === "budget" || projected === "unloaded") retry();
      continue;
    }
    const ground = blockAt(job.dimension, projected.pos);
    if (
      typeof ground !== "object" ||
      !veinSupport(ground) ||
      ground.isWaterlogged ||
      ground.getComponent("minecraft:inventory")
    )
      continue;
    fleshVeins.seed(job.dimension, projected.pos, job.owner, FLESH_VEINS, 0, true, true);
    if (job.strong) {
      const key = job.dimension + ":" + projected.pos.x + "," + projected.pos.y + "," + projected.pos.z;
      mobOrigins.add(key);
      try {
        const result = environment.convert(job.dimension, projected.pos, job.owner, 4, "forward");
        if (result === "budget" || result === "deferred" || result === "unloaded") retry();
      } finally {
        mobOrigins.delete(key);
      }
    }
  }
  setRuntimeGauge("decadence/mobDecay", "queueDepth", mobDecayJobs.length);
};
const ambientDecay = new AmbientDecay();
let ambientGround = 0,
  ambientLeaves = 0;
const seedWitheringZone = (colony: import("./network.js").Colony): void =>
  ambientDecay.seed(
    colony.id,
    colony.origin,
    24 + (colony.territory?.growth ?? colony.automatic?.growth ?? 1) * 4,
  );
const witheringZoneStep = (tick: number): void => {
  if (tick % 40 === 0 && grassAsh.length) {
    const sample = grassAsh[grassAshCursor++ % grassAsh.length];
    if (
      cache.players.some(
        (p) =>
          p.isValid &&
          p.dimension.id === sample.dimension &&
          distanceSquared(p.location, sample.pos) <= 32 * 32,
      )
    )
      emitDecadenceParticle(
        getDimension(sample.dimension),
        { ...sample.pos, y: sample.pos.y + 1 },
        "decayed:falling_ash",
      );
  }
  const deadline = Date.now() + numericSetting("decadence.ambient_budget_ms", 3, 1, 8),
    writeCap = Math.min(
      Math.max(1, Math.floor(writeLimit() / 2)),
      Math.floor(numericSetting("decadence.ambient_writes", 8, 1, 64)),
    ),
    probeCap = Math.min(probeLimit(), probes + 128);
  let writes = 0;
  ambientDecay.step(256, {
    available: () =>
      writes < writeCap && terrainWrites < writeLimit() && probes < probeCap && Date.now() < deadline,
    valid: (id, pos) => {
      const c = decadence.colonies.get(id);
      return !c || c.dissipating || c.dormant ? false : c.paused || !sourceReady(id, pos) ? "defer" : true;
    },
    top: (id, pos) => {
      const c = decadence.colonies.get(id)!;
      if (!insideTerritory(c, { ...pos, y: c.origin.y })) return "blocked";
      try {
        const d = getDimension(c.dimension);
        if (!d.isChunkLoaded({ ...pos, y: c.origin.y })) return "defer";
        countRuntimeOperation("blockQueries");
        blockReadAttempts++;
        probes++;
        const top = d.getTopmostBlock(pos);
        if (!top) return "blocked";
        if (probes >= probeCap) return "defer";
        countRuntimeOperation("blockQueries");
        blockReadAttempts++;
        probes++;
        const start = Math.min(d.heightRange.max - 1, top.location.y + 48),
          canopy = d.getBlockFromRay(
            { x: pos.x + 0.5, y: start, z: pos.z + 0.5 },
            { x: 0, y: -1, z: 0 },
            {
              maxDistance: start - top.location.y + 1,
              includePassableBlocks: true,
              includeLiquidBlocks: true,
            },
          );
        return canopy?.block.location.y ?? top.location.y;
      } catch (error) {
        reportCaughtError("decadence/ambient", "project loaded column", error);
        return "defer";
      }
    },
    cell: (id, pos) => {
      const c = decadence.colonies.get(id)!;
      if (!insideTerritory(c, pos)) return "column";
      let block: Block | undefined;
      try {
        const d = getDimension(c.dimension);
        if (pos.y < d.heightRange.min) return "column";
        if (!d.isChunkLoaded(pos)) return "defer";
        countRuntimeOperation("blockQueries");
        blockReadAttempts++;
        probes++;
        block = d.getBlock(pos);
      } catch (error) {
        reportCaughtError("decadence/ambient", "read loaded column", error);
        return "defer";
      }
      if (!block) return "defer";
      const type = block.typeId,
        leaf = /^minecraft:(?:[a-z_]+_)?leaves2?$/.test(type),
        ground = /^minecraft:(grass|grass_block|dirt|coarse_dirt|rooted_dirt|podzol)$/.test(type);
      if (!leaf && !ground)
        return block.isAir ||
          !!blockVegetation(block) ||
          isSurfaceLayer(type) ||
          type === WITHERED_SHORT_GRASS ||
          type === WITHERED_TALL_GRASS ||
          /^minecraft:(?:[a-z_]+_)?(?:log|wood)2?$/.test(type) ||
          type === "decayed:withered_leaves" ||
          type === "decayed:decayed_leaves"
          ? "next"
          : "column";
      if (
        block.isWaterlogged ||
        block.getComponent("minecraft:inventory") ||
        corruptionOwnership.get(c.dimension, pos)
      )
        return leaf ? "next" : "column";
      if (!claimRoom(c.dimension, pos)) return "defer";
      const above = ground ? blockAt(c.dimension, { ...pos, y: pos.y + 1 }) : undefined;
      if (above === "budget" || above === "unloaded") return "defer";
      const plants = typeof above === "object" && blockVegetation(above) ? [{ ...pos, y: pos.y + 1 }] : [];
      if (ground && !ecology.canSeed(c.dimension, pos, plants)) return "defer";
      const original = block.permutation,
        target = leaf ? "decayed:withered_leaves" : WITHERING_GRASS,
        foliage: { block: Block; permutation: BlockPermutation }[] = [];
      const kind = typeof above === "object" ? blockVegetation(above) : undefined;
      if (typeof above === "object" && (kind === "short" || kind === "tall")) {
        foliage.push({ block: above, permutation: above.permutation });
        if (kind === "tall") {
          const upper = blockAt(c.dimension, { ...pos, y: pos.y + 2 });
          if (upper === "budget" || upper === "unloaded") return "defer";
          if (
            typeof upper !== "object" ||
            blockVegetation(upper) !== "tall" ||
            !upper.permutation.getState("upper_block_bit") ||
            above.permutation.getState("upper_block_bit")
          )
            return "column";
          foliage.push({ block: upper, permutation: upper.permutation });
        }
        if (terrainWrites + foliage.length + 1 > writeLimit()) return "defer";
      }
      try {
        if (!corruptionOwnership.claim(c.dimension, pos, id, target, leaf ? 1 : 0)) return "defer";
        if (
          foliage.length &&
          ecologyEnvironment.convert(
            {
              dimension: c.dimension,
              pos: foliage[0].block.location,
              anchor: pos,
              owner: id,
              depth: 0,
              tries: 0,
            },
            { type: foliage[0].permutation.type.id, states: foliage[0].permutation.getAllStates() },
          ) !== "placed"
        ) {
          corruptionOwnership.release(c.dimension, pos);
          return "defer";
        }
        writePermutation(
          block,
          BlockPermutation.resolve(
            target,
            leaf ? { "decayed:persistent": original.getState("persistent_bit") === true } : {},
          ),
        );
        wrote("fill");
        writes++;
        decadence.dirty = true;
        if (leaf) ambientLeaves++;
        else {
          ambientGround++;
          if (grassAsh.length >= 64) grassAsh.shift();
          grassAsh.push({ dimension: c.dimension, pos: { ...pos } });
        }
      } catch (error) {
        try {
          writePermutation(block, original);
          corruptionOwnership.release(c.dimension, pos);
          for (const plant of foliage) {
            writePermutation(plant.block, plant.permutation);
            corruptionOwnership.release(c.dimension, plant.block.location);
          }
        } catch (rollback) {
          corruptionOwnership.blocked = true;
          reportCaughtError("decadence/ambient", "restore ambient terrain", rollback, { level: "error" });
        }
        reportCaughtError("decadence/ambient", "convert ambient terrain", error);
        return "defer";
      }
      if (ground) {
        ecology.seed(c.dimension, pos, id, plants);
        if (corruptionHash(pos.x, pos.y, pos.z, id) % 7 < 2)
          fleshVeins.seed(c.dimension, pos, id, FLESH_VEINS, 0, true, false);
      }
      return leaf ? "next" : "column";
    },
  });
  setRuntimeGauge("decadence/ambient", "queueDepth", ambientDecay.size);
};
const secondaryDecay = new Map<
  string,
  { owner: number; dimension: string; pos: Position; type: string; expires: number }
>();
let nextSecondary = 0,
  secondaryPlayer = 0;
const seedSecondaryDecay = (
  dimension: string,
  anchor: Position,
  owner: number,
  tick: number,
  attempts = 8,
  terrain = true,
): void => {
  for (let i = 0; i < attempts && secondaryDecay.size < 32; i++) {
    const pos = {
        x: anchor.x + Math.floor(Math.random() * 11) - 5,
        y: anchor.y + Math.floor(Math.random() * 7) - 1,
        z: anchor.z + Math.floor(Math.random() * 11) - 5,
      },
      block = blockAt(dimension, pos);
    if (typeof block !== "object" || block.isWaterlogged) continue;
    const leaf = /^minecraft:(?:[a-z_]+_)?leaves2?$/.test(block.typeId);
    if (
      (!leaf && (!terrain || !DECADENCE_NATURAL_SOURCE_IDS.has(block.typeId))) ||
      Math.random() >
        numericSetting(
          leaf ? "decadence.secondary_leaf_chance" : "decadence.secondary_terrain_chance",
          leaf ? 0.65 : 0.12,
          0,
          1,
        )
    )
      continue;
    const key = dimension + ":" + pos.x + "," + pos.y + "," + pos.z;
    if (!secondaryDecay.has(key))
      secondaryDecay.set(key, { dimension, pos, type: block.typeId, owner, expires: tick + 200 });
  }
};
const secondaryDecayStep = (tick: number): void => {
  for (let i = 0; i < 2 && secondaryDecay.size; i++) {
    const [key, job] = secondaryDecay.entries().next().value!;
    secondaryDecay.delete(key);
    const colony = decadence.colonies.get(job.owner);
    if (
      !colony ||
      colony.paused ||
      colony.dissipating ||
      !insideTerritory(colony, job.pos) ||
      tick > job.expires
    )
      continue;
    const block = blockAt(job.dimension, job.pos);
    if (block === "budget" || block === "unloaded") {
      secondaryDecay.set(key, job);
      continue;
    }
    if (
      typeof block !== "object" ||
      block.typeId !== job.type ||
      corruptionOwnership.get(job.dimension, job.pos) ||
      block.getComponent("minecraft:inventory")
    )
      continue;
    if (/^minecraft:(?:[a-z_]+_)?leaves2?$/.test(job.type)) {
      if (!canWrite("forward") || !claimRoom(job.dimension, job.pos)) {
        secondaryDecay.set(key, job);
        continue;
      }
      const original = block.permutation;
      try {
        if (!corruptionOwnership.claim(job.dimension, job.pos, job.owner, "decayed:withered_leaves", 1))
          continue;
        writePermutation(
          block,
          BlockPermutation.resolve("decayed:withered_leaves", {
            "decayed:persistent": original.getState("persistent_bit") === true,
          }),
        );
        wrote("forward");
        decadence.dirty = true;
      } catch (error) {
        try {
          writePermutation(block, original);
          corruptionOwnership.release(job.dimension, job.pos);
        } catch (rollback) {
          corruptionOwnership.blocked = true;
          reportCaughtError("decadence/secondary", "restore leaves", rollback);
        }
        reportCaughtError("decadence/secondary", "convert leaves", error);
      }
    } else {
      const result = environment.convert(job.dimension, job.pos, job.owner, 0, "forward");
      if (result === "budget" || result === "deferred" || result === "unloaded") secondaryDecay.set(key, job);
    }
  }
  if (tick < nextSecondary || secondaryDecay.size >= 24 || !cache.players.length) return;
  nextSecondary = tick + 10;
  const player = cache.players[secondaryPlayer++ % cache.players.length];
  if (!player.isValid) return;
  const dimension = player.dimension.id,
    p = player.location;
  let anchor: Position | undefined,
    owner = 0;
  for (let i = 0; i < 8; i++) {
    const point = {
        x: Math.floor(p.x) + Math.floor(Math.random() * 7) - 3,
        y: Math.floor(p.y),
        z: Math.floor(p.z) + Math.floor(Math.random() * 7) - 3,
      },
      cell = corruptionOwnership.get(dimension, point);
    if (!cell || cell.type !== FLESH_VEINS) continue;
    const colony = decadence.colonies.get(cell.owner),
      block = blockAt(dimension, point);
    if (
      colony &&
      !colony.paused &&
      !colony.dissipating &&
      (colony.territory?.growth ?? colony.automatic?.growth ?? 0) >= 3 &&
      typeof block === "object" &&
      block.typeId === FLESH_VEINS
    ) {
      anchor = point;
      owner = cell.owner;
      break;
    }
  }
  if (anchor) seedSecondaryDecay(dimension, anchor, owner, tick);
};
let bulkCalls = 0,
  bulkCells = 0;
const convertUndergroundBatch = (jobs: readonly EcologyJob[]): readonly EcologyJob[] => {
  const limit = Math.min(
    8,
    writeLimit() - terrainWrites,
    workLimits.underground * spreadSpeed() - workWrites.underground,
  );
  if (limit < 2) return [];
  const accepted: { job: EcologyJob; block: Block; original: BlockPermutation; target: BlockPermutation }[] =
    [];
  let owner = 0,
    dimension = "",
    chunkX = 0,
    chunkZ = 0,
    layerY = 0,
    targetKey = "";
  for (const job of jobs) {
    if (accepted.length >= limit) break;
    const colony = decadence.colonies.get(job.owner);
    if (
      !colony ||
      colony.paused ||
      colony.dissipating ||
      colony.dormant ||
      !verifiedStarters.has(job.owner) ||
      !insideTerritory(colony, job.pos) ||
      !sourceReady(job.owner, job.pos) ||
      (!colony.automatic && colony.energy < accepted.length + 1)
    )
      continue;
    if (
      owner &&
      (owner !== job.owner ||
        dimension !== job.dimension ||
        chunkX !== Math.floor(job.pos.x / 16) ||
        chunkZ !== Math.floor(job.pos.z / 16) ||
        layerY !== job.pos.y)
    )
      continue;
    const anchor = corruptionOwnership.get(job.dimension, job.anchor);
    if (anchor?.owner !== job.owner || job.anchor.y - job.pos.y < 1 || job.anchor.y - job.pos.y > 2) continue;
    const surface = blockAt(job.dimension, job.anchor);
    if (typeof surface !== "object" || surface.typeId !== anchor.type || !veinSupport(surface)) continue;
    const block = blockAt(job.dimension, job.pos);
    if (
      typeof block !== "object" ||
      !DECADENCE_NATURAL_SOURCE_IDS.has(block.typeId) ||
      block.isWaterlogged ||
      block.getComponent("minecraft:inventory") ||
      corruptionOwnership.get(job.dimension, job.pos) ||
      !claimRoom(job.dimension, job.pos)
    )
      continue;
    const plan = planDecadenceConversion(block.typeId, block.permutation.getAllStates(), false, {
      pos: job.pos,
      seed: job.owner,
    });
    if (!plan) continue;
    const key = JSON.stringify(plan);
    if (targetKey && targetKey !== key) continue;
    owner = job.owner;
    dimension = job.dimension;
    chunkX = Math.floor(job.pos.x / 16);
    chunkZ = Math.floor(job.pos.z / 16);
    layerY = job.pos.y;
    targetKey = key;
    accepted.push({
      job,
      block,
      original: block.permutation,
      target: BlockPermutation.resolve(plan.type, plan.states),
    });
  }
  if (
    accepted.length < 2 ||
    !corruptionOwnership.canClaimAll(
      dimension,
      accepted.map((entry) => entry.job.pos),
    )
  )
    return [];
  const dim = getDimension(dimension),
    claimed: Position[] = [];
  try {
    for (const entry of accepted) {
      if (!corruptionOwnership.claim(dimension, entry.job.pos, owner, entry.target.type.id, 5))
        throw Error("Bulk underground ownership rejected");
      claimed.push(entry.job.pos);
    }
    for (const _entry of accepted) countRuntimeOperation("blockWrites");
    dim.fillBlocks(new ListBlockVolume(accepted.map((entry) => entry.job.pos)), accepted[0].target, {
      blockFilter: { includePermutations: accepted.map((entry) => entry.original) },
    });
  } catch (error) {
    for (const entry of accepted)
      try {
        writePermutation(entry.block, entry.original);
      } catch (rollback) {
        corruptionOwnership.blocked = true;
        reportCaughtError("decadence/bulk", "restore partial native fill", rollback, { level: "error" });
      }
    for (const pos of claimed) corruptionOwnership.release(dimension, pos);
    reportCaughtError("decadence/bulk", "commit exact underground batch", error);
    return [];
  }
  bulkCalls++;
  bulkCells += accepted.length;
  permutationAttempts += accepted.length;
  sampleCache.clear();
  deferredConversions.clear();
  for (const { job } of accepted) {
    wrote("underground");
    veinCells.delete(dimension + ":" + job.pos.x + "," + job.pos.y + "," + job.pos.z);
    veinProofs.invalidate(dimension, job.pos);
    fallingTerrainChanged(dimension, job.pos);
    fleshVeins.changed(dimension, job.anchor);
  }
  const colony = decadence.colonies.get(owner)!;
  if (!colony.automatic) colony.energy -= accepted.length;
  decadence.metrics.converted += accepted.length;
  decadence.metrics.interiorConversions += accepted.length;
  decadence.dirty = true;
  return accepted.map((entry) => entry.job);
};
const ecologyEnvironment: EcologyEnvironment = {
  bulk: convertUndergroundBatch,
  valid: (owner) => {
    const colony = decadence.colonies.get(owner);
    return !colony || colony.dissipating ? false : veinEnvironment.valid(owner) ? true : "defer";
  },
  read: (dimension, pos) => {
    const block = blockAt(dimension, pos);
    return block === "budget" || block === "unloaded"
      ? "defer"
      : typeof block === "string"
        ? undefined
        : {
            type: block.typeId,
            states: block.permutation.getAllStates(),
            owner: corruptionOwnership.get(dimension, pos)?.owner,
          };
  },
  convert: (job, cell) => {
    const colony = decadence.colonies.get(job.owner);
    if (!colony || colony.dissipating || colony.dormant || !insideTerritory(colony, job.pos))
      return "blocked";
    if (DECADENCE_NATURAL_SOURCE_IDS.has(cell.type)) {
      const colony = decadence.colonies.get(job.owner);
      if (!colony || (!colony.automatic && colony.energy < C.growthCost)) return "defer";
      const result = environment.convert(job.dimension, job.pos, job.owner, 5, "underground", job.anchor);
      if (result === "converted") {
        if (!colony.automatic) colony.energy -= C.growthCost;
        decadence.metrics.converted++;
        decadence.metrics.interiorConversions++;
        decadence.dirty = true;
        fleshVeins.changed(job.dimension, job.anchor);
        return "placed";
      }
      return result === "budget" || result === "deferred" || result === "unloaded" ? "defer" : "blocked";
    }
    const fluid = isCorruptibleFluid(cell.type),
      kind = vegetationKind(cell.type, cell.states),
      lower = kind === "tall" && cell.states.upper_block_bit ? { ...job.pos, y: job.pos.y - 1 } : job.pos;
    if (!fluid && Config.get<boolean>("decadence.vegetation", true) === false) return "blocked";
    if (fluid) {
      let connected = false;
      for (const offset of axial) {
        const block = blockAt(job.dimension, {
          x: job.pos.x + offset.x,
          y: job.pos.y + offset.y,
          z: job.pos.z + offset.z,
        });
        if (block === "budget" || block === "unloaded") return "defer";
        if (
          typeof block !== "string" &&
          DECADENCE_CORRUPTED_IDS.has(block.typeId) &&
          corruptionOwnership.get(job.dimension, block.location)?.owner === job.owner
        )
          connected = true;
      }
      if (!connected) return "blocked";
    }
    const roots = kind === "roots" ? planDecadenceConversion(cell.type, cell.states) : undefined;
    if (kind === "roots" && !roots) return "blocked";
    const targets = [
      {
        pos: lower,
        type:
          roots?.type ??
          (fluid
            ? SOLIDIFIED_DECADENCE
            : kind === "vine"
              ? decadenceVine(lower, job.owner)
              : kind === "tall"
                ? WITHERED_TALL_GRASS
                : WITHERED_SHORT_GRASS),
        states:
          roots?.states ??
          ({
            ...(kind === "short" || kind === "vine"
              ? {
                  "decayed:variant":
                    corruptionHash(lower.x, lower.y, lower.z, job.owner) % (kind === "short" ? 2 : 4),
                }
              : {}),
          } as Record<string, string | number | boolean>),
      },
    ];
    if (kind === "tall") {
      targets[0].states = { "decayed:half": 0 };
      targets.push({
        pos: { ...lower, y: lower.y + 1 },
        type: WITHERED_TALL_GRASS,
        states: { "decayed:half": 1 },
      });
    }
    if (
      terrainWrites + targets.length > writeLimit() ||
      workWrites.decoration + targets.length > workLimits.decoration
    )
      return "defer";
    if (kind === "vine") {
      let mask = 0;
      for (let face = 0; face < 6; face++) {
        const support = blockAt(job.dimension, {
          x: lower.x + [0, 0, 0, 0, 1, -1][face],
          y: lower.y + [-1, 1, 0, 0, 0, 0][face],
          z: lower.z + [0, 0, -1, 1, 0, 0][face],
        });
        if (support === "budget" || support === "unloaded") return "defer";
        if (typeof support !== "string" && veinSupport(support)) mask |= 1 << face;
      }
      if (!mask) return "blocked";
      targets[0].states = { ...targets[0].states, ...veinStates(mask) };
    }
    if (!fluid && kind !== "vine" && kind !== "roots") {
      const support = blockAt(job.dimension, { ...lower, y: lower.y - 1 });
      if (support === "budget" || support === "unloaded") return "defer";
      if (typeof support === "string" || !veinSupport(support)) return "blocked";
    }
    const originals: { block: Block; permutation: BlockPermutation; wet: boolean }[] = [];
    for (const target of targets) {
      if (!insideTerritory(colony, target.pos)) return "blocked";
      const block = blockAt(job.dimension, target.pos);
      if (block === "budget" || block === "unloaded") return "defer";
      if (
        typeof block === "string" ||
        block.getComponent("minecraft:inventory") ||
        corruptionOwnership.get(job.dimension, target.pos)
      )
        return "blocked";
      if (fluid ? !isCorruptibleFluid(block.typeId) : blockVegetation(block) !== kind) return "blocked";
      if (
        kind === "tall" &&
        !!block.permutation.getState("upper_block_bit") !== !!target.states["decayed:half"]
      )
        return "blocked";
      if (!claimRoom(job.dimension, target.pos)) return "defer";
      originals.push({ block, permutation: block.permutation, wet: block.isWaterlogged });
    }
    const claimed: Position[] = [];
    try {
      if (
        !corruptionOwnership.canClaimAll(
          job.dimension,
          targets.map((target) => target.pos),
        )
      )
        return "defer";
      const permutations = targets.map((target) => BlockPermutation.resolve(target.type, target.states));
      for (const target of targets) {
        if (!corruptionOwnership.claim(job.dimension, target.pos, job.owner, target.type, fluid ? 0 : 1))
          throw new Error("Ecology ownership claim rejected");
        claimed.push(target.pos);
      }
      for (let i = targets.length - 1; i >= 0; i--) {
        writePermutation(originals[i].block, permutations[i]);
        wrote("decoration");
        fallingTerrainChanged(job.dimension, targets[i].pos);
      }
      for (const target of targets)
        emitDecadenceParticle(
          getDimension(job.dimension),
          { x: target.pos.x + 0.5, y: target.pos.y + 0.5, z: target.pos.z + 0.5 },
          "decayed:block_decay",
        );
      return "placed";
    } catch (error) {
      for (const original of originals)
        try {
          writePermutation(original.block, original.permutation);
          if (original.wet) original.block.setWaterlogged(true);
        } catch (rollback) {
          reportCaughtError("decadence/ecology", "restore vegetation/fluid", rollback, { level: "error" });
        }
      for (const pos of claimed) corruptionOwnership.release(job.dimension, pos);
      reportCaughtError("decadence/ecology", "convert vegetation/fluid", error);
      return "blocked";
    }
  },
};
const structureEnvironment: StructureEnvironment = {
  support: (dimension, pos) => {
    const block = blockAt(dimension, pos);
    return block === "budget" || block === "unloaded"
      ? "defer"
      : typeof block === "object" &&
          !block.isLiquid &&
          !block.getComponent("minecraft:inventory") &&
          (DECADENCE_NATURAL_SOURCE_IDS.has(block.typeId) || DECADENCE_CORRUPTED_IDS.has(block.typeId))
        ? "supported"
        : "blocked";
  },
  completed: (site) => {
    if (!site.encounter || String(world.getDifficulty()).toLowerCase() === "peaceful") return;
    const dimension = getDimension(site.dimension);
    for (const offset of [
      { x: -2, z: 0 },
      { x: 2, z: 0 },
      { x: 0, z: -2 },
    ]) {
      const pos = { x: site.pos.x + offset.x, y: site.pos.y + 1, z: site.pos.z + offset.z },
        ground = blockAt(site.dimension, { ...pos, y: pos.y - 1 }),
        feet = blockAt(site.dimension, pos),
        head = blockAt(site.dimension, { ...pos, y: pos.y + 1 });
      if (
        typeof ground !== "object" ||
        ground.isAir ||
        ground.isLiquid ||
        typeof feet !== "object" ||
        !feet.isAir ||
        typeof head !== "object" ||
        !head.isAir
      )
        continue;
      const entity = dimension.spawnEntity("decayed:withered_zombie", {
        x: pos.x + 0.5,
        y: pos.y,
        z: pos.z + 0.5,
      });
      entity.addTag("decayed:outbreak_encounter");
      entity.triggerEvent("decayed:storm_aggression_on");
    }
  },
  source: (id) => {
    const structure = world.structureManager.get(id);
    return structure
      ? {
          size: structure.size,
          cell: (pos) => {
            const permutation = structure.getBlockPermutation(pos);
            if (structure.getIsWaterlogged(pos))
              throw new Error("Waterlogged structures require a reviewed conversion rule.");
            if (!permutation) return undefined;
            if (permutation.type.id === "minecraft:air") return { type: "minecraft:air", states: {} };
            const plan = planDecadenceConversion(
              id === "decayed:outbreak_totem" && permutation.type.id === "minecraft:chiseled_stone_bricks"
                ? "minecraft:stone"
                : permutation.type.id,
              permutation.getAllStates(),
              false,
            );
            return plan
              ? { type: plan.type, states: plan.states }
              : { type: permutation.type.id, states: permutation.getAllStates() };
          },
        }
      : undefined;
  },
  read: (dimension, pos) => {
    const block = blockAt(dimension, pos);
    return block === "budget" || block === "unloaded"
      ? "defer"
      : typeof block === "string" || !block.isAir || corruptionOwnership.get(dimension, pos)
        ? "blocked"
        : "air";
  },
  place: (site, cell) => placeOwned(site.dimension, cell.pos, site.colony, cell.type, 2, cell.states, "fill"),
  save: (marks) => {
    countRuntimeOperation("dynamicWrites");
    world.setDynamicProperty(STRUCTURE_MARKS, JSON.stringify(marks));
  },
  allowed: (type) =>
    DECADENCE_CORRUPTED_IDS.has(type) &&
    !(/mushroom|root_patch|stalagmite|flesh/.test(type) && type !== "decayed:flesh_sprout"),
  valid: (id) => {
    const colony = decadence.colonies.get(id);
    return (
      !!colony &&
      !colony.paused &&
      !colony.dissipating &&
      verifiedStarters.has(id) &&
      environment.enabled() &&
      Config.get<boolean>("decadence.custom_structures", true) !== false
    );
  },
  error: (error) => reportCaughtError("decadence/structures", "bounded placement", error),
};
const decorate = (): void => {
  if (vegetation.length) decadence.dirty = true;
  if (terrainWrites >= writeLimit()) return;
  for (let i = 0; i < C.vegetationPerTick && vegetation.length; i++) {
    const job = vegetation.shift()!,
      colony = decadence.colonies.get(job.colony);
    if (!colony || colony.dissipating || colony.paused) continue;
    const hash = corruptionHash(job.pos.x, 0, job.pos.z, colony.id),
      biome = decadenceBiomeAt(job.pos, colony.id);
    if (!job.flora || Config.get<boolean>("decadence.vegetation", true) === false) continue;
    const support = blockAt(job.dimension, job.pos);
    if (support === "budget" || support === "unloaded") {
      vegetation.push(job);
      continue;
    }
    if (typeof support === "string" || !DECADENCE_CORRUPTED_IDS.has(support.typeId) || support.isWaterlogged)
      continue;
    if (job.kind === "mushroom" && job.mushroom) {
      const ground = { x: job.pos.x + (hash & 1 ? 1 : -1), y: job.pos.y, z: job.pos.z + (hash & 2 ? 1 : 0) },
        point = { ...ground, y: ground.y + 1 },
        base = blockAt(job.dimension, ground);
      if (base === "budget" || base === "unloaded") {
        vegetation.push(job);
        continue;
      }
      if (typeof base === "string" || !DECADENCE_CORRUPTED_IDS.has(base.typeId) || !veinSupport(base))
        continue;
      const result = placeOwned(
        job.dimension,
        point,
        job.colony,
        job.mushroom,
        1,
        job.mushroom === "decayed:twisted_withered_mushroom" ? { "minecraft:block_face": "up" } : {},
      );
      if (result === "defer") vegetation.push(job);
      else if (result === "placed") floraPlaced++;
      continue;
    }
    if (job.kind === "accent") {
      const index = job.rootIndex ?? 0,
        count = hash % 8 === 0 ? 1 : 2 + ((hash >>> 8) % 3),
        [a, b] = [
          [0, 0],
          [1, 0],
          [0, 2],
          [2, 1],
        ][index],
        dx = hash & 1 ? b : a,
        dz = hash & 1 ? a : b;
      let deferred = false,
        placed = false;
      for (const dy of [0, 1, -1, 2, -2]) {
        const ground = { x: job.pos.x + dx, y: job.pos.y + dy, z: job.pos.z + dz },
          base = blockAt(job.dimension, ground),
          point = { ...ground, y: ground.y + 1 };
        if (base === "budget" || base === "unloaded") {
          deferred = true;
          break;
        }
        if (typeof base === "string" || !DECADENCE_CORRUPTED_IDS.has(base.typeId) || !veinSupport(base))
          continue;
        const target = blockAt(job.dimension, point);
        if (target === "budget" || target === "unloaded") {
          deferred = true;
          break;
        }
        if (typeof target === "string" || !target.isAir) continue;
        const result = placeOwned(job.dimension, point, job.colony, "decayed:withered_roots", 1, {
          "custom:layer_state": 0,
        });
        deferred = result === "defer";
        placed = result === "placed";
        break;
      }
      if (placed) floraPlaced++;
      if (deferred) vegetation.push(job);
      else if (index + 1 < count) vegetation.push({ ...job, rootIndex: index + 1 });
      continue;
    }
    let defer = false;
    for (const index of [2, 0, 1, 4, 5, 3]) {
      const offset = axial[index];
      const point = { x: job.pos.x + offset.x, y: job.pos.y + offset.y, z: job.pos.z + offset.z },
        target = blockAt(job.dimension, point);
      if (target === "budget" || target === "unloaded") {
        defer = true;
        continue;
      }
      if (
        typeof target === "string" ||
        (!target.isAir &&
          !(
            index === 2 &&
            target.typeId === FLESH_VEINS &&
            corruptionOwnership.get(job.dimension, point)?.owner === job.colony
          ))
      )
        continue;
      const face = ["east", "west", "up", "down", "south", "north"][index],
        entry = decadenceVegetationFor(support.typeId, face, support.isWaterlogged, hash, biome);
      if (!entry) continue;
      const placed = placeOwned(job.dimension, point, job.colony, entry.id, 1, entry.placementStates);
      if (placed === "defer") {
        defer = true;
        break;
      }
      if (placed === "placed") {
        if (isSurfaceLayer(entry.id)) fleshVeins.seed(job.dimension, point, job.colony, entry.id);
        else if (entry.id.endsWith("mushroom") && hash % 8 === 0 && decorationRoom(job.colony))
          vegetation.push({ ...job, kind: "mushroom", mushroom: entry.id });
        floraPlaced++;
        defer = false;
        break;
      }
    }
    if (defer) vegetation.push(job);
  }
};
const tendrilPlayer = (player: Player): TendrilPlayer | undefined => {
  try {
    if (!player.isValid) return;
    return {
      id: player.id,
      dimension: player.dimension.id,
      position: { ...player.location },
      velocity: player.getVelocity(),
      eligible: eligibleBlockTendrilPlayer(player),
    };
  } catch (error) {
    reportCaughtError("decadence/tendrils", "read cached player", error);
    return;
  }
};
export const decadenceTendrilEnvironment: TendrilEnvironment = {
  sound: (dimension, pos, phase) => {
    try {
      getDimension(dimension).playSound(
        {
          emergence: "wither.tentacle_slice",
          growth: "mob.tentacle.idle",
          impact: "wither.tentacle_hit",
          completion: "mob.tentacle.hurt",
        }[phase],
        pos,
        { volume: phase === "growth" ? 0.35 : 0.8, pitch: phase === "completion" ? 0.75 : 1 },
      );
    } catch (error) {
      reportCaughtError("decadence/tendrils", "play registered sound", error);
    }
  },
  mature: (colony, node) =>
    decadence.colonies.get(colony)?.nodes.find((candidate) => candidate.id === node)?.mature === true,
  read: (dimension, pos) => {
    const block = blockAt(dimension, pos);
    if (typeof block === "string") return "defer";
    const owner = corruptionOwnership.get(dimension, pos);
    return { type: block.typeId, air: block.isAir, owner: owner?.owner, kind: owner?.kind };
  },
  placeAir: (dimension, pos, colony, type, kind) =>
    placeOwned(dimension, pos, colony, type, kind, {}, "tendril"),
  players: () => {
    const players: TendrilPlayer[] = [];
    for (let i = 0; i < Math.min(4, cache.players.length); i++) {
      const player = tendrilPlayer(cache.players[tendrilPlayerCursor++ % cache.players.length]);
      if (player) players.push(player);
    }
    return players;
  },
  player: (id) => {
    const player = cache.players.find((player) => player.isValid && player.id === id);
    return player ? tendrilPlayer(player) : undefined;
  },
  strike: (id, dimension, origin, tip, damage) => {
    const player = cache.players.find((player) => player.isValid && player.id === id);
    return player ? strikeBlockTendrilPlayer(player, dimension, origin, tip, damage) : false;
  },
  save: (value) => {
    countRuntimeOperation("dynamicWrites");
    world.setDynamicProperty(BLOCK_TENDRIL_JOURNAL, value);
    decadence.dirty = true;
  },
};
const validPrey = (entity: Entity): boolean => {
  if (
    !entity.isValid ||
    entity instanceof Player ||
    entity.typeId.startsWith("decayed:") ||
    entity.typeId === "minecraft:ender_dragon" ||
    entity.typeId === "minecraft:wither"
  )
    return false;
  return (
    (entity.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
    !entity.getComponent("minecraft:type_family")?.hasTypeFamily("inanimate")
  );
};
const hunt = (tick: number): void => {
  if (!world.gameRules.mobGriefing || getSchedulerHealth().pressure >= 2) return;
  const candidates = [...decadence.colonies.values()]
    .filter((c) => !c.paused && verifiedStarters.has(c.id))
    .flatMap((colony) =>
      colony.nodes
        .filter((n) => !n.dormant && n.strength >= C.huntMinStrength)
        .map((node) => ({ colony, node })),
    );
  if (!candidates.length) return;
  const { colony, node } = candidates[huntCursor++ % candidates.length];
  if (!nearPlayer(colony.dimension, node.pos)) return;
  const dimension = getDimension(colony.dimension);
  if (!dimension.isChunkLoaded(node.pos)) return;
  countRuntimeOperation("entityQueries");
  const prey = dimension.getEntities({
    location: node.pos,
    maxDistance: C.huntRadius,
    closest: C.maxPreyChecks,
  });
  for (const entity of prey)
    try {
      if (!validPrey(entity)) continue;
      const pos = {
        x: Math.floor(entity.location.x),
        y: Math.floor(entity.location.y),
        z: Math.floor(entity.location.z),
      };
      decadence.resource(colony.dimension, pos, 1, "prey", tick);
      if (distanceSquared(entity.location, node.pos) <= C.attackRadius ** 2) {
        const block = dimension.getBlock(node.pos),
          origin = { x: node.pos.x + 0.5, y: node.pos.y + 1, z: node.pos.z + 0.5 },
          delta = {
            x: entity.location.x - origin.x,
            y: entity.location.y + 0.5 - origin.y,
            z: entity.location.z - origin.z,
          },
          length = Math.sqrt(delta.x ** 2 + delta.y ** 2 + delta.z ** 2);
        if (!block || !DECADENCE_CORRUPTED_IDS.has(block.typeId)) continue;
        const obstruction =
          length > 0
            ? (countRuntimeOperation("raycasts"),
              dimension.getBlockFromRay(
                origin,
                { x: delta.x / length, y: delta.y / length, z: delta.z / length },
                { maxDistance: length, includeLiquidBlocks: false, includePassableBlocks: false },
              ))
            : undefined;
        if (!obstruction) entity.applyDamage(C.attackDamage, { cause: EntityDamageCause.wither });
      }
      break;
    } catch (error) {
      reportCaughtError("decadence", "process prey", error);
    }
};
const deathSnapshot = (entity: Entity, tick: number): DeathSnapshot | undefined => {
  if (
    !entity.isValid ||
    entity instanceof Player ||
    entity.typeId.startsWith("decayed:") ||
    [
      "minecraft:player",
      "minecraft:ender_dragon",
      "minecraft:wither",
      "minecraft:item",
      "minecraft:xp_orb",
    ].includes(entity.typeId)
  )
    return;
  const health = entity.getComponent("minecraft:health");
  if (!health) return;
  const family = entity.getComponent("minecraft:type_family");
  if (family?.hasTypeFamily("inanimate")) return;
  const reward = family?.hasTypeFamily("monster")
      ? C.monsterXp
      : family?.hasTypeFamily("animal")
        ? C.animalXp
        : Math.max(C.fallbackMobXp, Math.min(C.maxMobXp, Math.ceil(health.effectiveMax / C.healthPerXp))),
    pos = entity.location;
  if (![pos.x, pos.y, pos.z, reward].every(Number.isFinite)) return;
  return {
    id: entity.id,
    dimension: entity.dimension.id,
    pos: { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) },
    reward,
    tick,
  };
};
const deathSnapshotSignal = world.beforeEvents?.entityHurt;
deathSnapshotSignal?.subscribe(
  profileCallback("decadence/before-death", ({ hurtEntity, damage, cancel }) => {
    if (
      !loaded ||
      persistence.blocked ||
      corruptionOwnership.blocked ||
      !decadence.colonies.size ||
      cancel ||
      !Number.isFinite(damage) ||
      damage <= 0
    )
      return;
    try {
      const tick = now();
      pruneDeathSnapshots(tick);
      const snapshot = deathSnapshot(hurtEntity, tick);
      if (!snapshot) return;
      deathSnapshots.delete(snapshot.id);
      if (deathSnapshots.size >= 256) deathSnapshots.delete(deathSnapshots.keys().next().value!);
      deathSnapshots.set(snapshot.id, snapshot);
    } catch (error) {
      reportCaughtError("decadence", "snapshot living death resource", error);
    }
  }),
);
world.afterEvents.entityHealthChanged?.subscribe(
  profileCallback("decadence/capture-storm-death", ({ entity, newValue }) => {
    if (newValue > 0) {
      dyingStorms.delete(entity);
      return;
    }
    try {
      if (isPermanentMainStormDeath(entity)) {
        const id = entity.getDynamicProperty(STORM_CORRUPTION_ID);
        if (validStormId(id)) dyingStorms.set(entity, id);
      }
    } catch (error) {
      reportCaughtError("decadence", "capture final Storm death", error);
    }
  }),
);
world.afterEvents.entityDie.subscribe(
  profileCallback("decadence/death", ({ deadEntity }) => {
    try {
      const id = deadEntity.isValid
        ? isPermanentMainStormDeath(deadEntity)
          ? deadEntity.getDynamicProperty(STORM_CORRUPTION_ID)
          : undefined
        : dyingStorms.get(deadEntity);
      if (validStormId(id)) reclaimStormDecadence(id);
    } catch (error) {
      reportCaughtError("decadence", "queue final Storm reclamation", error, { level: "error" });
    }
    if (!loaded || persistence.blocked || corruptionOwnership.blocked || !decadence.colonies.size) return;
    try {
      const tick = now(),
        cached = deathSnapshots.get(deadEntity.id);
      deathSnapshots.delete(deadEntity.id);
      const snapshot =
        cached && tick >= cached.tick && tick - cached.tick <= 200 ? cached : deathSnapshot(deadEntity, tick);
      if (snapshot) decadence.resource(snapshot.dimension, snapshot.pos, snapshot.reward, "death", tick);
    } catch (error) {
      reportCaughtError("decadence", "capture mob death", error);
    }
  }),
);
const releasePlayerEdit = (dimension: string, pos: Position): void => {
  decadence.invalidateCompletion(dimension, pos);
  veinProofs.invalidate(dimension, pos);
  veinCells.clear();
  foliageSupport.changed(dimension, pos);
  if (loaded) {
    corruptionOwnership.release(dimension, pos);
    return;
  }
  if (pendingEdits.size >= 4096) {
    corruptionOwnership.blocked = true;
    reportCaughtError(
      "decadence",
      "retain startup player edit",
      new Error("Decadence startup edit limit exceeded; cleanup disabled."),
      { level: "error" },
    );
    return;
  }
  pendingEdits.set(dimension + ":" + pos.x + "," + pos.y + "," + pos.z, { dimension, pos: { ...pos } });
};
const activateStarter = (block: Block, player: Player, atSource = false, notify = true): void => {
  const key = block.dimension.id + ":" + block.location.x + "," + block.location.y + "," + block.location.z,
    queue = () => {
      if (pendingStarters.size >= 128 && !pendingStarters.has(key))
        throw Error("Decadence starter queue is full. Retry after pending sources register.");
      pendingStarters.set(key, {
        dimension: block.dimension.id,
        pos: { ...block.location },
        player,
        ...(atSource ? { atSource: true as const } : {}),
        retryAt: loaded ? now() + 100 : 0,
      });
    };
  try {
    if (!loaded && !corruptionOwnership.blocked && !persistence.blocked) {
      queue();
      if (player.isValid) player.sendMessage("Decadence is loading saved colonies. This starter is queued.");
      return;
    }
    decadenceReady();
    const colony = startDecadenceColony(
      block.dimension,
      atSource ? block.location : starterGround(block.dimension, block.location),
    );
    if (!atSource) writePermutation(block, BlockPermutation.resolve("minecraft:air"));
    pendingStarters.delete(key);
    if (player.isValid) player.sendMessage("The Decadence colony ID " + colony.id + " registered.");
  } catch (error) {
    if (String(error).includes("persistence capacity reached")) queue();
    if (notify && player.isValid) player.sendMessage(String(error));
    reportCaughtError("decadence", "register starter", error, { cooldownTicks: 1200 });
  }
};
world.afterEvents.playerPlaceBlock.subscribe(
  profileCallback("decadence/starter", ({ block, player }) => {
    releasePlayerEdit(block.dimension.id, block.location);
    fleshVeins.changed(block.dimension.id, block.location);
    if (block.typeId === WITHERED_TALL_GRASS)
      releasePlayerEdit(block.dimension.id, { ...block.location, y: block.location.y + 1 });
    if (isSurfaceLayer(block.typeId)) fleshVeins.refresh(block.dimension.id, block.location);
    if (block.typeId === DECADENCE_STARTER) activateStarter(block, player);
  }),
);
world.beforeEvents?.playerInteractWithBlock?.subscribe(
  profileCallback("decadence/starter-use", (event) => {
    const { block, player, isFirstEvent } = event;
    if (event.cancel || block.typeId !== DECADENCE_STARTER || !isFirstEvent) return;
    const owner = corruptionOwnership.get(block.dimension.id, block.location);
    if (owner && decadence.colonies.has(owner.owner)) return;
    const key = block.dimension.id + ":" + block.location.x + "," + block.location.y + "," + block.location.z;
    if (pendingStarters.size >= 128 && !pendingStarters.has(key)) return;
    event.cancel = true;
    pendingStarters.set(key, {
      dimension: block.dimension.id,
      pos: { ...block.location },
      player,
      atSource: true,
    });
  }),
);
world.afterEvents.explosion?.subscribe(
  profileCallback("decadence/vein-supports", (event) => {
    for (const block of event.getImpactedBlocks().slice(0, 64)) {
      fleshVeins.changed(event.dimension.id, block.location);
      foliageSupport.changed(event.dimension.id, block.location);
    }
  }),
);
world.afterEvents.playerBreakBlock.subscribe(
  profileCallback("decadence/break", ({ block, brokenBlockPermutation }) => {
    if (brokenBlockPermutation.type.id === WITHERED_TALL_GRASS)
      releasePlayerEdit(block.dimension.id, {
        ...block.location,
        y: block.location.y + (brokenBlockPermutation.getAllStates()["decayed:half"] ? -1 : 1),
      });
    releasePlayerEdit(block.dimension.id, block.location);
    fleshVeins.changed(block.dimension.id, block.location);
    if (brokenBlockPermutation.type.id !== DECADENCE_STARTER) return;
    for (const colony of decadence.colonies.values())
      if (
        !colony.automatic &&
        colony.dimension === block.dimension.id &&
        distanceSquared(colony.origin, block.location) === 0
      ) {
        verifiedStarters.delete(colony.id);
        decadence.dissipate(colony.id);
        collapseEffect(block.dimension.id, block.location);
        nextSave = 0;
      }
  }),
);
const collapseEffect = (dimension: string, pos: Position): void => {
  try {
    const target = getDimension(dimension);
    if (target.isChunkLoaded(pos))
      target.spawnParticle("decayed:decadence_collapse", { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
  } catch (error) {
    reportCaughtError("decadence", "collapse effect", error);
  }
};
const cleanupStep = (): void => {
  const colonies = [...decadence.colonies.values()].filter((c) => c.dissipating && !c.expired);
  if (!colonies.length) return;
  const colony = colonies[cleanupCursor++ % colonies.length];
  if (!(corruptionOwnership.counts.get(colony.id) ?? 0)) {
    if (corruptionOwnership.hasPending(colony.id)) return;
    structures.retire(colony.id, structureEnvironment);
    corruptionOwnership.retireOwner(colony.id);
    if (
      colony.reclaiming &&
      colony.storm &&
      ![...corruptionOwnership.registrations.values()].some((owner) => owner.storm === colony.storm)
    )
      world.setDynamicProperty(DEFEAT_PREFIX + colony.storm);
    cleanup.delete(colony.id);
    inactivePositions.delete(colony.id);
    verifiedStarters.delete(colony.id);
    decadence.remove(colony.id, true);
    nextSave = 0;
    return;
  }
  let state = cleanup.get(colony.id);
  if (!state) {
    state = {
      buckets: new Map(),
      bucket: 0,
      iterator: (corruptionOwnership.owners.get(colony.id) ?? new Set<string>()).values(),
      collecting: true,
      cursor: 0,
    };
    cleanup.set(colony.id, state);
  }
  if (state.collecting) {
    for (let i = 0; i < 64; i++) {
      const next = state.iterator.next();
      if (next.done) {
        state.collecting = false;
        break;
      }
      const bucket = corruptionOwnership.pageDistance(next.value, colony.origin),
        keys = state.buckets.get(bucket) ?? [];
      keys.push(next.value);
      state.buckets.set(bucket, keys);
      state.bucket = Math.max(state.bucket, bucket);
    }
    return;
  }
  if (!state.buckets.get(state.bucket)?.length) state.buckets.delete(state.bucket);
  let bucket: number | undefined = state.buckets.has(state.bucket)
    ? state.bucket
    : state.buckets.keys().next().value;
  const nextBucket = (): number | undefined => {
    let next = (state.fallback ??= state.buckets.keys()).next();
    if (next.done) {
      state.fallback = state.buckets.keys();
      next = state.fallback.next();
    }
    return next.done ? undefined : next.value;
  };
  const limit =
    environment.enabled() &&
    [...decadence.colonies.values()].some((colony) => !colony.dissipating && !colony.paused)
      ? vegetation.length
        ? 1
        : 2
      : 3;
  for (
    let attempts = 0;
    attempts < 6 &&
    terrainWrites <
      Math.min(
        limit,
        C.cleanupPerTick,
        Math.max(1, Math.min(3, Number(Config.get("decadence.cleanup_rate", 3)) || 3)),
      ) &&
    bucket !== undefined;
    attempts++
  ) {
    const keys = state.buckets.get(bucket);
    if (!keys?.length) {
      state.buckets.delete(bucket);
      bucket = nextBucket();
      continue;
    }
    const index = state.cursor % keys.length,
      key = keys[index],
      cell = corruptionOwnership.first(key, colony.id);
    if (!cell) {
      keys.splice(index, 1);
      continue;
    }
    if ((state.nextAt ?? 0) > now()) return;
    if (!state.patch?.length) {
      state.patch = decadenceCollapsePatch(cell.pos, colony.id + dissipationPatches, (pos) => {
        const owned = corruptionOwnership.get(colony.dimension, pos);
        return owned?.owner === colony.id && (owned.kind !== 4 || cell.kind === 4);
      });
      if (!state.patch.length) {
        state.cursor++;
        continue;
      }
      state.patchCounted = false;
    }
    const point = state.patch[0],
      owned = corruptionOwnership.get(colony.dimension, point);
    if (!owned || owned.owner !== colony.id) {
      state.patch.shift();
      continue;
    }
    const block = blockAt(colony.dimension, point);
    if (block === "budget") return;
    if (typeof block === "string") {
      if (block === "unloaded" && colony.dormant && colony.outbreakStarter)
        outbreakChunks.request(
          "retire:" + colony.id + ":" + Math.floor(point.x / 16) + ":" + Math.floor(point.z / 16),
          getDimension(colony.dimension),
          point,
        );
      state.cursor++;
      state.patch = undefined;
      bucket = nextBucket();
      continue;
    }
    if (block.typeId !== owned.type || block.getComponent("minecraft:inventory")) {
      corruptionOwnership.release(colony.dimension, point);
      state.patch.shift();
      continue;
    }
    let replacement: ReturnType<typeof reclamationPlan> = { type: "minecraft:air" };
    if (colony.reclaiming || colony.dormant) {
      replacement = reclamationPlan(
        {
          type: block.typeId,
          states: block.permutation.getAllStates(),
          wet: block.isWaterlogged,
          solid: veinSupport(block),
        },
        owned.kind,
        point,
        colony.dimension,
        (pos) => {
          const neighbor = blockAt(colony.dimension, pos);
          return neighbor === "obstacle"
            ? { type: "minecraft:air", states: {}, solid: false }
            : typeof neighbor === "string"
              ? undefined
              : {
                  type: neighbor.typeId,
                  states: neighbor.permutation.getAllStates(),
                  wet: neighbor.isWaterlogged,
                  solid: veinSupport(neighbor),
                };
        },
      );
      if (replacement === "defer") {
        state.cursor++;
        state.patch = undefined;
        bucket = nextBucket();
        continue;
      }
    }
    try {
      writePermutation(block, BlockPermutation.resolve(replacement.type, replacement.states));
      terrainWrites++;
      if (colony.reclaiming) reclaimedBlocks++;
      if (!state.patchCounted) {
        state.patchCounted = true;
        dissipationPatches++;
        collapseEffect(colony.dimension, point);
      }
      dissipationBlocksRemoved++;
      fleshVeins.changed(colony.dimension, point);
      fallingTerrainChanged(colony.dimension, point);
      foliageSupport.changed(colony.dimension, point);
      corruptionOwnership.release(colony.dimension, point);
      state.patch.shift();
      if (!state.patch.length)
        state.nextAt = now() + 1 + (corruptionHash(point.x, point.y, point.z, colony.id) % 4);
    } catch (error) {
      state.cursor++;
      bucket = nextBucket();
      reportCaughtError("decadence", "dissipate owned patch", error);
    }
  }
};
const inactiveLocations = function* (colony: import("./network.js").Colony): Generator<Position> {
  for (const node of colony.nodes) yield node.pos;
  for (const front of colony.fronts) {
    yield front.pos;
    if (front.planned) yield front.planned;
    for (const node of front.core?.path ?? []) yield node.support;
    if (front.core?.pending) yield front.core.pending.support;
  }
  for (const stamp of [...decadence.stamps, ...(colony.parked?.stamps ?? [])])
    if (stamp.colony === colony.id) yield stamp.center;
  for (const job of [...decadence.jobs, ...(colony.parked?.jobs ?? [])])
    if (job.colony === colony.id) yield job.pos;
  for (const plan of colony.automatic?.plans ?? []) yield plan.center;
  for (const key of corruptionOwnership.owners.get(colony.id) ?? []) {
    const cell = corruptionOwnership.first(key, colony.id);
    if (cell) yield cell.pos;
  }
};
const colonyLifecycleStep = (tick: number): void => {
  for (let turn = 0; turn < 2; turn++) {
    lifecycleCursor ??= corruptionOwnership.registrations.keys();
    let next = lifecycleCursor.next();
    if (next.done) {
      lifecycleCursor = corruptionOwnership.registrations.keys();
      next = lifecycleCursor.next();
    }
    if (next.done) return;
    const id = next.value,
      owner = corruptionOwnership.registrations.get(id)!,
      colony = decadence.colonies.get(id);
    if (owner.expired) {
      if (colony) {
        decadence.dissipate(id);
        colony.expired = true;
        colony.fronts.length = 0;
        colony.nodes.splice(1);
        decadence.dirty = true;
      }
      ambientDecay.forget(id);
      ecology.forget(id);
      fleshVeins.forget(id);
      naturalCollapse.forget(id);
      veinProofs.forget(id);
      virtualCores.forget(id);
      if (collapseLoaded && naturalCollapse.dirty) {
        world.setDynamicProperty(COLLAPSE_JOURNAL, naturalCollapse.save());
        naturalCollapse.dirty = false;
      }
      blockTendrils.forget(id, decadenceTendrilEnvironment, tick);
      for (let i = mobDecayJobs.length - 1; i >= 0; i--)
        if (mobDecayJobs[i].owner === id) mobDecayJobs.splice(i, 1);
      for (const [key, job] of secondaryDecay) if (job.owner === id) secondaryDecay.delete(key);
      verifiedStarters.delete(id);
      inactivePositions.delete(id);
      cleanup.delete(id);
      for (let n = 0; n < 2 && corruptionOwnership.forgetPage(id); n++);
      if (!(corruptionOwnership.counts.get(id) ?? 0) && !corruptionOwnership.hasPending(id)) {
        structures.retire(id, structureEnvironment);
        corruptionOwnership.retireOwner(id);
        decadence.remove(id, true);
        nextSave = 0;
      }
      continue;
    }
    if (!colony || colony.reclaiming) continue;
    const available = (pos: Position): boolean =>
      getDimension(colony.dimension).isChunkLoaded(pos) ||
      cache.players.some(
        (player) =>
          player.isValid &&
          player.dimension.id === colony.dimension &&
          Math.hypot(player.location.x - pos.x, player.location.z - pos.z) < 256,
      );
    const active =
      available(colony.origin) || (!!colony.automatic?.host && available(colony.automatic.host.pos));
    if (active) {
      if (colony.inactiveSince !== undefined) {
        delete colony.inactiveSince;
        decadence.dirty = true;
      }
      inactivePositions.delete(id);
      continue;
    }
    const positions = inactivePositions.get(id) ?? inactiveLocations(colony);
    inactivePositions.set(id, positions);
    let complete = false,
      loadedPage = false;
    for (let n = 0; n < 8; n++) {
      const point = positions.next();
      if (point.done) {
        complete = true;
        break;
      }
      if (available(point.value)) {
        loadedPage = true;
        break;
      }
    }
    if (loadedPage) {
      delete colony.inactiveSince;
      inactivePositions.delete(id);
      decadence.dirty = true;
      continue;
    }
    if (!complete) continue;
    inactivePositions.delete(id);
    if (colony.inactiveSince === undefined) {
      colony.inactiveSince = tick;
      decadence.dirty = true;
      continue;
    }
    if (
      tick - colony.inactiveSince <
      numericSetting("decadence.inactive_expiry_ticks", 72000, 1200, 12096000)
    )
      continue;
    corruptionOwnership.expireOwner(id);
    decadence.dissipate(id);
    colony.expired = true;
    colony.fronts.length = 0;
    colony.nodes.splice(1);
    requireCheckpoint();
  }
};
scheduleNextTick("decadence/load", "background", () => {
  if (!deathSnapshotSignal)
    reportCaughtError(
      "decadence",
      "subscribe living death snapshots",
      new Error("world.beforeEvents.entityHurt is unavailable; invalid dead entities cannot feed colonies."),
      { level: "error" },
    );
  try {
    persistence.load();
    corruptionOwnership.beginLoad();
    graphLoaded = true;
    if (persistence.warning) console.warn(persistence.warning);
  } catch (error) {
    loaded = true;
    corruptionOwnership.blocked = true;
    reportCaughtError("decadence", "load colonies", error, { level: "error" });
  }
});
registerScheduledTask({
  id: "decadence/simulation",
  scope: "decadence/simulation",
  lane: "background",
  interval: 1,
  budgetExempt: true,
  run: () => {
    if (loaded)
      try {
        outbreakChunks.step();
      } catch (error) {
        reportCaughtError("decadence/chunks", "expire temporary areas", error, { cooldownTicks: 100 });
      }
    let resumed = false;
    if (!loaded && graphLoaded && !corruptionOwnership.blocked)
      try {
        let complete = false;
        const started = Date.now();
        for (let pages = 0; pages < 32; pages++) {
          if (corruptionOwnership.loadStep()) {
            complete = true;
            break;
          }
          if (Date.now() - started >= 2) break;
        }
        if (complete) {
          if (!ownershipReconciled) {
            for (const owner of corruptionOwnership.owners.keys())
              if (corruptionOwnership.registryLoaded && !corruptionOwnership.registrations.has(owner))
                throw new Error("Decadence ownership has no registered starter; writes disabled.");
            if (!corruptionOwnership.registryLoaded)
              corruptionOwnership.registerOwners(
                [...decadence.colonies.values()].map((colony) => ({
                  id: colony.id,
                  dimension: colony.dimension,
                  origin: colony.origin,
                  ...provenance(colony),
                  ...(colony.automatic ? { automatic: true as const } : {}),
                })),
              );
            else
              for (const colony of decadence.colonies.values())
                if (!corruptionOwnership.registrations.has(colony.id)) decadence.remove(colony.id, true);
            for (const owner of corruptionOwnership.owners.keys())
              if (!corruptionOwnership.registrations.has(owner))
                throw new Error("Decadence ownership has no registered starter; writes disabled.");
            for (const owner of corruptionOwnership.registrations.values())
              if (owner.storm) {
                const defeated = world.getDynamicProperty(DEFEAT_PREFIX + owner.storm);
                if (defeated !== undefined && defeated !== true)
                  throw Error("Malformed Storm defeat marker.");
                if (defeated === true || decadence.colonies.get(owner.id)?.reclaiming)
                  corruptionOwnership.reclaimStorm(owner.storm);
              }
            decadence.reconcileOwners(
              [...corruptionOwnership.registrations.values()],
              corruptionOwnership.nextOwner,
            );
            ownershipReconciled = true;
          }
          for (let i = 0; i < 8 && pendingEdits.size; i++) {
            const [key, edit] = pendingEdits.entries().next().value!;
            corruptionOwnership.release(edit.dimension, edit.pos);
            pendingEdits.delete(key);
          }
          loaded = pendingEdits.size === 0;
          resumed = loaded;
        }
      } catch (error) {
        loaded = true;
        corruptionOwnership.blocked = true;
        reportCaughtError("decadence", "load ownership", error, { level: "error" });
      }
    if (!loaded || persistence.blocked || corruptionOwnership.blocked || gameplayClockPaused()) return;
    stormOwnedWork = [...decadence.colonies.values()].some((colony) => !!colony.storm);
    const tick = now(),
      pressure = getSchedulerHealth().pressure;
    for (const [key, started] of frontierStarts) if (tick - started > 1200) frontierStarts.delete(key);
    pruneDeathSnapshots(tick);
    probes = 0;
    terrainWrites = 0;
    permutationAttempts = 0;
    blockReadAttempts = 0;
    for (const key of Object.keys(workWrites) as DecadenceWork[]) workWrites[key] = 0;
    blockCache.clear();
    sampleCache.clear();
    heightRanges.clear();
    deferredConversions.clear();
    convertedSources.clear();
    projectedSurfaces.clear();
    fleshVeins.setTick(tick);
    fleshVeins.setCapacity(
      decadence.stamps.filter((stamp) => stamp.outbreak !== undefined && stamp.detailCursor === undefined)
        .length,
    );
    ecology.setTick(tick);
    veinProofs.begin();
    veinCells.clear();
    decadenceProfiler.begin(tick, unlimitedSpread() ? Infinity : 4 * spreadSpeed(), false);
    try {
      if (!tendrilsLoaded) {
        tendrilsLoaded = true;
        try {
          countRuntimeOperation("dynamicReads");
          try {
            ecology.load(decadence.ecologyState ?? world.getDynamicProperty("decayed:decadence_ecology_v1"));
          } catch (error) {
            corruptionOwnership.blocked = true;
            throw error;
          }
          structures.load(world.getDynamicProperty(STRUCTURE_MARKS));
          blockTendrils.load(world.getDynamicProperty(BLOCK_TENDRIL_JOURNAL), tick);
        } catch (error) {
          reportCaughtError("decadence/tendrils", "load journal", error, { level: "error" });
        }
      }
      for (const colony of decadence.colonies.values())
        if (!colony.dissipating && !verifiedStarters.has(colony.id)) {
          if (colony.automatic) {
            verifiedStarters.add(colony.id);
            continue;
          }
          const starter = blockAt(colony.dimension, colony.origin);
          if (typeof starter === "string") continue;
          if (starter.typeId === DECADENCE_STARTER) {
            verifiedStarters.add(colony.id);
            seedWitheringZone(colony);
          } else {
            decadence.dissipate(colony.id);
            nextSave = 0;
          }
        }
      if (tick % 20 === 0 && decadence.colonies.size) {
        const colonies = [...decadence.colonies.values()],
          colony = colonies[starterCursor++ % colonies.length];
        if (!colony.dissipating && !colony.automatic) {
          const starter = blockAt(colony.dimension, colony.origin);
          if (typeof starter !== "string" && starter.typeId !== DECADENCE_STARTER) {
            decadence.dissipate(colony.id);
            nextSave = 0;
          }
        }
      }
      if (resumed || corruptionOwnership.blocked) return;
      if (tick % 20 === 0) colonyLifecycleStep(tick);
      for (const [key, starter] of pendingStarters) {
        if (tick < (starter.retryAt ?? 0)) continue;
        const dimension = getDimension(starter.dimension);
        if (!dimension.isChunkLoaded(starter.pos)) continue;
        pendingStarters.delete(key);
        const block = dimension.getBlock(starter.pos);
        if (block?.typeId === DECADENCE_STARTER)
          activateStarter(block, starter.player, !!starter.atSource, false);
        break;
      }
      for (const storm of pendingDefeats) {
        try {
          reclaimStormDecadence(storm);
        } catch (error) {
          reportCaughtError("decadence", "retry persistent reclamation admission", error, { level: "error" });
        }
        break;
      }
      if (pendingDefeats.size) return;
      for (const colony of decadence.colonies.values())
        if (
          colony.territory &&
          !colony.paused &&
          !colony.dissipating &&
          colony.starterMass &&
          !ambientDecay.has(colony.id) &&
          !ecology.has(colony.id) &&
          !colony.parkedEcology?.length &&
          colony.fronts.every((front) => front.status === "dormant") &&
          !decadence.stamps.some((stamp) => stamp.colony === colony.id) &&
          !decadence.jobs.some((job) => job.colony === colony.id) &&
          !colony.parked
        ) {
          colony.dormant = true;
          colony.paused = true;
          decadence.dirty = true;
          requireCheckpoint();
        }
      if (ecology.transfer(decadence.colonies)) decadence.dirty = true;
      const registeredOwners = corruptionOwnership.registrations.size;
      if (
        environment.enabled() &&
        stepCorruptionDirector(tick) &&
        corruptionOwnership.registrations.size > registeredOwners
      )
        requireCheckpoint();
      const checkpointDue =
          checkpointRequired ||
          (persistence.hasCommitted && (persistence.saving || (tick >= nextSave && decadence.dirty))),
        terrainReady = persistence.hasCommitted && !checkpointDue;
      if (terrainReady) {
        collapseStep(tick, pressure);
        if (environment.enabled()) decadenceProfiler.measure("ambient", () => witheringZoneStep(tick));
        if (virtualCores.sync(decadence.colonies.values(), tick, environment.settings?.().reach))
          decadence.dirty = true;
        decadenceProfiler.run(
          {
            veins: () => {
              veinWriteLimit = workWrites.decoration + Math.max(1, Math.floor(writeLimit() / 2));
              try {
                if (environment.enabled())
                  fleshVeins.step(
                    veinEnvironment,
                    unlimitedSpread() ? 128 : Math.ceil(16 * spreadSpeed()),
                    "growth",
                    spreadSpeed() > 1,
                  );
              } finally {
                veinWriteLimit = Infinity;
              }
            },
            terrain: () => {
              if (environment.enabled())
                virtualCores.commit(
                  veinEnvironment.read,
                  (colony, pos) => {
                    const result = environment.convert(colony.dimension, pos, colony.id, 0, "forward");
                    if (result === "converted") {
                      colony.energy = Math.max(0, colony.energy - C.growthCost);
                      decadence.metrics.converted++;
                      decadence.metrics.surfaceConversions++;
                      decadence.dirty = true;
                    }
                    return result;
                  },
                  2,
                );
              decadence.tick(tick, environment, 0);
            },
            branches: () => {
              const advances = virtualCores.metrics.advances,
                pending = fleshVeins.pending;
              if (environment.enabled())
                virtualCores.step(
                  {
                    read: veinEnvironment.read,
                    valid: veinEnvironment.valid,
                    seed: (dimension, pos, owner, face) =>
                      fleshVeins.seed(dimension, pos, owner, FLESH_VEINS, face, true, false),
                    dirty: () => {
                      decadence.dirty = true;
                    },
                  },
                  2,
                );
              return (
                !environment.enabled() ||
                !virtualCores.activeChunkCount ||
                virtualCores.metrics.advances > advances ||
                fleshVeins.pending > pending
              );
            },
            ecology: () => {
              const pending = ecology.pending,
                writes = terrainWrites;
              if (environment.enabled()) {
                mobDecayStep(tick);
                secondaryDecayStep(tick);
                ecology.step(ecologyEnvironment, Number(Config.get("decadence.fluid_depth", 2)));
              }
              return !pending || ecology.pending < pending || terrainWrites > writes;
            },
            support: () => {
              const retired = fleshVeins.retired;
              if (pressure < 3) cleanupStep();
              if (environment.enabled()) fleshVeins.step(veinEnvironment, 8, "maintenance");
              foliageSupport.step(corruptionOwnership, {
                refresh: (dimension, pos) => fleshVeins.refresh(dimension, pos, true),
                read: (dimension, pos) => {
                  const block = blockAt(dimension, pos);
                  return typeof block === "string" ? undefined : block.typeId;
                },
                remove: (cell) => {
                  if (!canWrite("decoration")) return false;
                  const block = blockAt(cell.dimension, cell.pos);
                  if (typeof block === "string" || block.typeId !== cell.type) return false;
                  try {
                    writePermutation(block, BlockPermutation.resolve("minecraft:air"));
                    wrote("decoration");
                    corruptionOwnership.release(cell.dimension, cell.pos);
                    return true;
                  } catch (error) {
                    reportCaughtError("decadence/flora", "remove unsupported owned foliage", error);
                    return false;
                  }
                },
              });
              return !fleshVeins.diagnostics().retiringVeinJobs || fleshVeins.retired > retired;
            },
            decoration: () => {
              if (environment.enabled()) {
                corruptionDirector.details(
                  tick,
                  decorateOutbreak,
                  Config.get<boolean>("decadence.underground_details", true) !== false,
                );
                if (pressure < 2) {
                  const turns = Math.max(1, Math.min(3, blockTendrils.diagnostics().activeTendrils));
                  for (let i = 0; i < turns; i++)
                    blockTendrils.step(tick, decadence.colonies.values(), decadenceTendrilEnvironment, {
                      enabled:
                        environment.enabled() &&
                        Config.get<boolean>("decadence.block_tendrils", true) !== false,
                      pressure,
                      maxActive: Config.get<number>("decadence.tendril_max_active", 2),
                      maxPerColony: Config.get<number>("decadence.tendril_max_per_colony", 1),
                      cooldown: Config.get<number>("decadence.tendril_cooldown_ticks", 400),
                      minStrength: Config.get<number>("decadence.tendril_min_strength", 2),
                      minEnergy: Config.get<number>("decadence.tendril_min_energy", 100),
                      energyCost: Config.get<number>("decadence.tendril_energy_cost", 40),
                      range: Config.get<number>("decadence.tendril_range", 8),
                      damage: Config.get<number>("decadence.tendril_damage", 6),
                    });
                  structures.step(structureEnvironment);
                }
                decorate();
              }
            },
          },
          unlimitedSpread() ? 0 : pressure,
          () => ({ reads: blockReadAttempts, writes: permutationAttempts }),
          decadence.stamps.some((stamp) => stamp.rooted),
        );
      } else decadence.tick(tick, { ...environment, enabled: () => false }, pressure);
      try {
        decadenceProfiler.measure("ownership", () => {
          const credits = unlimitedSpread()
            ? 8
            : Math.min(
                8,
                Math.max(
                  1,
                  Math.ceil(
                    spreadSpeed() * Math.max(1, decadence.stamps.filter((stamp) => stamp.rooted).length / 2),
                  ),
                ),
              );
          for (let i = 0; i < credits && corruptionOwnership.flush(); i++);
        });
        servicePersistence();
      } catch (error) {
        corruptionOwnership.blocked = true;
        reportCaughtError("decadence", "save ownership page", error, { level: "error" });
      }
      totalProbes += probes;
      if (tick - lastSampleTick >= 20) {
        blocksPerSecond = ((decadence.metrics.converted - convertedSample) * 20) / (tick - lastSampleTick);
        probesPerSecond = ((totalProbes - probesSample) * 20) / (tick - lastSampleTick);
        convertedSample = decadence.metrics.converted;
        probesSample = totalProbes;
        lastSampleTick = tick;
      }
      if (environment.enabled() && tick % C.huntInterval === 0) hunt(tick);
      setRuntimeGauge("decadence", "queueDepth", decadence.jobs.length);
      setRuntimeGauge(
        "decadence",
        "activeEntities",
        [...decadence.colonies.values()].reduce(
          (n, c) => n + c.fronts.filter((f) => f.status !== "dormant").length,
          0,
        ),
      );
    } finally {
      decadenceProfiler.end(
        blockReadAttempts,
        permutationAttempts,
        decadenceProfiler.active
          ? {
              converted: decadence.metrics.converted,
              placed: veinPlacements,
              removed: veinRemovals,
              radius: Math.max(
                0,
                ...[...decadence.colonies.values()].flatMap((c) =>
                  c.fronts.map((f) =>
                    Math.hypot(
                      (f.core?.path[0]?.support ?? f.realized ?? f.pos).x - c.origin.x,
                      (f.core?.path[0]?.support ?? f.realized ?? f.pos).z - c.origin.z,
                    ),
                  ),
                ),
              ),
            }
          : undefined,
      );
    }
  },
});
let persistenceServiceTick = -1;
const servicePersistence = (): void => {
  if (
    !loaded ||
    persistence.blocked ||
    corruptionOwnership.blocked ||
    corruptionOwnership.dirty.size ||
    gameplayClockPaused()
  )
    return;
  const tick = now();
  if (persistenceServiceTick === tick) return;
  persistenceServiceTick = tick;
  if (!persistence.saving && tick < nextSave) return;
  try {
    if (ecology.dirty) {
      decadence.ecologyState = ecology.save();
      decadence.dirty = true;
      ecology.dirty = false;
    }
    if (!persistence.saving) savingCheckpointRevision = checkpointRevision;
    decadenceProfiler.measure("persistence", () => persistence.step());
    if (!persistence.saving) {
      if (savingCheckpointRevision === checkpointRevision) checkpointRequired = false;
      nextSave = checkpointRequired ? tick : tick + C.persistenceInterval;
    }
  } catch (error) {
    nextSave = tick + C.persistenceInterval;
    reportCaughtError("decadence", "persist colonies", error, { level: "error" });
  }
};
scheduleInterval("decadence/persistence", "gameplay", servicePersistence, 1);
scheduleInterval(
  "decadence/visual",
  "visual",
  () => {
    if (
      !loaded ||
      !decadence.colonies.size ||
      getSchedulerHealth().pressure >= 2 ||
      gameplayClockPaused() ||
      now() < quietUntil
    )
      return;
    const emitters: { dimension: string; pos: Position; particle: string }[] = [];
    for (const colony of decadence.colonies.values()) {
      if (colony.paused) continue;
      if (decadenceDebug) {
        emitters.push({
          dimension: colony.dimension,
          pos: colony.origin,
          particle: "decayed_debug:storm_yellow",
        });
        for (const front of colony.fronts) {
          emitters.push({
            dimension: colony.dimension,
            pos: front.pos,
            particle: front.status === "dormant" ? "decayed_debug:storm_red" : "decayed_debug:storm_green",
          });
          for (const pos of [front.planned, front.target])
            if (pos)
              emitters.push({ dimension: colony.dimension, pos, particle: "decayed_debug:storm_yellow" });
        }
      }
      for (const node of colony.nodes)
        if (decadenceDebug || node.pulse || (!node.dormant && node.strength >= C.huntMinStrength)) {
          const parent = colony.nodes.find((n) => n.id === node.parent);
          const phase = (now() % 80) / 80,
            pos =
              parent && !decadenceDebug && !node.pulse
                ? {
                    x: node.pos.x + (parent.pos.x - node.pos.x) * phase,
                    y: node.pos.y + (parent.pos.y - node.pos.y) * phase,
                    z: node.pos.z + (parent.pos.z - node.pos.z) * phase,
                  }
                : node.pos;
          emitters.push({
            dimension: colony.dimension,
            pos,
            particle: decadenceDebug
              ? node.dormant
                ? "decayed_debug:storm_red"
                : "decayed_debug:storm_blue"
              : "decayed:withered_bee_particle",
          });
        }
      for (const signal of colony.signals)
        if (decadenceDebug || signal.kind !== "prey")
          emitters.push({
            dimension: colony.dimension,
            pos: signal.pos,
            particle: decadenceDebug ? "decayed_debug:storm_yellow" : "decayed:withered_bee_particle",
          });
    }
    for (let i = 0; i < Math.min(C.visualsPerUpdate, emitters.length); i++) {
      const emitter = emitters[visualCursor++ % emitters.length];
      if (!nearPlayer(emitter.dimension, emitter.pos)) continue;
      try {
        const dimension = getDimension(emitter.dimension);
        if (dimension.isChunkLoaded(emitter.pos))
          dimension.spawnParticle(
            emitter.particle,
            { x: emitter.pos.x + 0.5, y: emitter.pos.y + 1, z: emitter.pos.z + 0.5 },
            emitter.particle === "decayed:withered_bee_particle" ? getPulseVariables() : undefined,
          );
      } catch (error) {
        reportCaughtError("decadence", "emit network pulse", error);
      }
    }
  },
  C.visualInterval,
);
export const decadenceDiagnostics = (): string => {
  const colonies = [...decadence.colonies.values()],
    fronts = colonies.flatMap((c) => c.fronts);
  const cleanupHints: { colony: number; dimension: string; pos: Position; remainingPages: number }[] = [],
    hintedPages = new Set<string>();
  let inspected = 0;
  for (const colony of colonies) {
    if (!colony.dissipating) continue;
    const pages = corruptionOwnership.owners.get(colony.id);
    if (!pages) continue;
    for (const key of pages) {
      inspected++;
      if (!hintedPages.has(key)) {
        hintedPages.add(key);
        const cell = corruptionOwnership.first(key, colony.id);
        if (cell)
          cleanupHints.push({
            colony: colony.id,
            dimension: cell.dimension,
            pos: cell.pos,
            remainingPages: pages.size,
          });
      }
      if (inspected >= 8) break;
    }
    if (inspected >= 8) break;
  }
  const profile = getRuntimeProfileReport(),
    timings = profile.systems
      .filter((s) => s.scope.startsWith("decadence/"))
      .map((s) => ({ scope: s.scope, perTick: s.perTick }));
  return JSON.stringify({
    runtimeRevision: "decadence-checkpoint-pacing-2",
    bulkUnderground: { calls: bulkCalls, cells: bulkCells, maxCells: 8 },
    ambient: {
      pending: ambientDecay.size,
      columns: ambientDecay.columns,
      ground: ambientGround,
      leaves: ambientLeaves,
      writeCap: Math.min(
        Math.max(1, Math.floor(writeLimit() / 2)),
        numericSetting("decadence.ambient_writes", 8, 1, 64),
      ),
      probeCap: 128,
      budgetMs: numericSetting("decadence.ambient_budget_ms", 3, 1, 8),
    },
    reclaimedBlocks,
    director: corruptionDirector.diagnostics(),
    conversionParticles,
    probeBudgetDeferrals,
    unavailableProbes,
    heightRangeReads,
    sharedScheduler: {
      measurement: "shared scheduler callback wall time; not native engine script_tick",
      health: getSchedulerHealth(),
    },
    persistenceState: {
      saving: persistence.saving,
      hasCommitted: persistence.hasCommitted,
      graphDirty: decadence.dirty,
      nextCheckpointTick: nextSave,
      terrainPausedForCheckpoint:
        checkpointRequired ||
        (persistence.hasCommitted && (persistence.saving || (now() >= nextSave && decadence.dirty))),
    },
    connectionWorker: {
      pending: connectedBlocks.pending,
      capacity: 512,
      probeCap: 64,
      writeCap: 4,
      measurement: "independent native callback, excluded from colony callback timings",
    },
    virtualCores: virtualCores.diagnostics(),
    connectivity: veinProofs.diagnostics(),
    runtimeProfiler: decadenceProfiler.snapshot(),
    configuredBudgets: {
      writes: Number(Config.get("decadence.write_budget", 8)),
      probes: Number(Config.get("decadence.probe_budget", 256)),
      effectiveWrites: unlimitedSpread() ? "unlimited" : writeLimit(),
      effectiveProbes: unlimitedSpread() ? "unlimited" : probeLimit(),
      unlimited: unlimitedSpread(),
      spreadSpeed: unlimitedSpread() ? "unlimited" : spreadSpeed(),
      pressureLimited: false,
    },
    chunkLoading: outbreakChunks.diagnostics(),
    colonies: colonies.length,
    activeColonies: colonies.filter((c) => !c.paused && !c.dissipating).length,
    activeColonyLimit: activeColonyLimit(),
    colonyState: colonies.map((c) => ({
      id: c.id,
      origin: c.origin,
      dimension: c.dimension,
      ...provenance(c),
      anchored: c.anchored,
      dissipating: c.dissipating,
      paused: c.paused,
      owned: corruptionOwnership.counts.get(c.id) ?? 0,
    })),
    enabled: environment.enabled(),
    mobGriefing: world.gameRules.mobGriefing,
    pressure: getSchedulerHealth().pressure,
    nodes: colonies.reduce((n, c) => n + c.nodes.length, 0),
    activeFronts: fronts.filter((f) => f.status === "active" || f.status === "queued").length,
    dormantFronts: fronts.filter((f) => f.status === "dormant").length,
    unloadedFronts: fronts.filter((f) => f.status === "unloaded").length,
    loadedFronts: fronts.filter((f) => f.status !== "unloaded").length,
    pendingConversions: decadence.jobs.length,
    pendingStamps: decadence.stamps.length,
    vegetationJobs: vegetation.length,
    ecologyJobs: ecology.pending,
    ...ecology.diagnostics(),
    frontierStages: frontierStarts.size,
    visualDebtLimit: C.maxVisualDebt,
    cleanupBacklog: colonies
      .filter((c) => c.dissipating)
      .reduce((n, c) => n + (corruptionOwnership.counts.get(c.id) ?? 0), 0),
    cleanupHints,
    blocksPerSecond,
    probesPerSecond,
    signals: colonies.reduce((n, c) => n + c.signals.length, 0),
    energy: colonies.reduce((n, c) => n + c.energy, 0),
    ...decadence.metrics,
    ...decadence.massDiagnostics(),
    ...decadence.fieldDiagnostics(),
    patchPlanning: decadence.patchDiagnostics(),
    workLimits,
    workWrites,
    workTotals,
    workDeferrals,
    ...structures.metrics,
    primaryMaterialPlacements,
    variantPlacements,
    verticalProjectedConversions,
    dissipationPatches,
    dissipationBlocksRemoved,
    floraRejected: floraEligible - floraPlaced,
    floraEligible,
    floraQueued,
    floraPlaced,
    ...blockTendrils.diagnostics(),
    ...reactiveFloraDiagnostics(),
    ...fleshVeins.diagnostics(),
    initialGraphCommitted: persistence.hasCommitted,
    ...corruptionOwnership.diagnostics(),
    gameplayClock: gameplayClockDiagnostics(),
    saveBlocked: persistence.blocked || corruptionOwnership.blocked,
    debug: decadenceDebug,
    clock: profile.clock,
    timings,
    profiling: profile.enabled,
  });
};

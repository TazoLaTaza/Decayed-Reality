import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import {scheduleNextTick} from "../core/Scheduler.js";
import "./legacyCatalyst.js";
import { isCatalystState } from "../core/stormIdentity.js";
import { registerStormFeeder } from "../storm_head/absorption.js";
import { world } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { GameMode, Player, system } from "@minecraft/server";
import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { consumeClusterGroup, isClusterPullable } from "../clusters/clusterData.js";
import { StormAI } from "../systems/stormAI.js";
import { getClusterPullOwner } from "../clusters/clusterData.js";
import { COMMANDED_CLUSTER_ABSORPTION,clusterAbsorptionTarget } from "../clusters/clusterConfig.js";
import { reconcileCommandedHeads,removeCommandedHeads,ensureStormBodyHeads } from "../storm_head/commandedHeads.js";
import { moveCommandedWither,clearCommandedMotion,pruneCommandedMotion } from "./commandedMovement.js";
import { sbGet, sbSet } from "../core/world.js";
import { registerTickTask, runtimeLog } from "./TickBus.js";
import { getTickingConfig } from "./TickingConfig.js";
import {Config} from "../customComponents/config.js";
import { stormCatalystDestination } from "../systems/stormCatalystAttraction.js";

export type CommandedStage = readonly [limit: number, event: string];
type StageQueueItem = { limit: number; event: string };
type StageQueueState = { queue: StageQueueItem[]; maxLimit: number };
type TargetInfo = { entity: Entity; distanceSquared: number };
type TargetCacheRecord = { tick: number; target: TargetInfo | null };

const O_SG = "ws_sg",
  O_SV = "ws_sv",
  O_PTS = "ws_pts";
const CFG = {
  scanRadius: 10,
  maxAbsorb: 20,
  destroyerPoints: 900,
  amuletId: "decayed:amulet",
  itemScanDistance: 160,
  targetCacheTicks: 20,
  stopDistance: 20,
  move: 1,
  hoverY: 6,
  turn: 0.04,
} as const;
const STAGES_RAW: readonly CommandedStage[] = [
  [2, "decayed:stage0.1"],
  [4, "decayed:stage0.2"],
  [6, "decayed:stage0.3"],
  [8, "decayed:stage0.4"],
  [12, "decayed:stage0.5"],
  [18, "decayed:stage0.6"],
  [20, "decayed:stage0.7"],
  [22, "decayed:stage0.8"],
  [24, "decayed:stage0.9"],
  [30, "decayed:stage1.0"],
  [52, "decayed:stage1.0_covered1"],
  [53, "decayed:stage1.0_covered2"],
  [54, "decayed:stage1.0_covered3"],
  [55, "decayed:stage1.0_covered4"],
  [57, "decayed:stage1.1"],
  [62, "decayed:stage1.2"],
  [74, "decayed:stage1.3"],
  [84, "decayed:stage1.4"],
  [99, "decayed:stage1.5"],
  [150, "decayed:stage1.6"],
  [157, "decayed:stage1.7"],
  [171, "decayed:stage1.8"],
  [179, "decayed:stage1.9"],
  [193, "decayed:stage2.0"],
  [200, "decayed:stage2.1"],
  [206, "decayed:stage2.2"],
  [211, "decayed:stage2.3"],
  [216, "decayed:stage2.4"],
  [220, "decayed:stage2.5"],
  [224, "decayed:stage2.6"],
  [229, "decayed:stage2.7"],
  [233, "decayed:stage2.8"],
  [237, "decayed:stage2.8"],
  [241, "decayed:stage2.9"],
  [246, "decayed:stage3.0"],
  [249, "decayed:stage3.1"],
  [302, "decayed:stage3.2"],
  [352, "decayed:stage3.3"],
  [420, "decayed:stage3.4"],
  [476, "decayed:stage3.5"],
  [532, "decayed:stage3.6"],
  [588, "decayed:stage3.7"],
  [642, "decayed:stage3.8"],
  [698, "decayed:stage3.8"],
  [738, "decayed:stage3.9"],
  [CFG.destroyerPoints, "decayed:destroyer_stage"],
];
const STAGES: CommandedStage[] = [];
for (const stage of STAGES_RAW)
  if (!STAGES.length || STAGES[STAGES.length - 1][1] !== stage[1]) STAGES.push(stage);
const DESTROYER_LIMIT = STAGES[STAGES.length - 1][0],
  DESTROYER_EVENT = STAGES[STAGES.length - 1][1];
const mismatch = new Map<string, number>(),
  stageQueues = new Map<string, StageQueueState>(),
  targetCache = new Map<string, TargetCacheRecord>();
let unregister: (() => void) | undefined;

const valid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("ticking/CommandedWitherTick", "return !!entity?.isValid at source line 26", error);
    return false;
  }
};
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const distSq = (a: Vector3, b: Vector3): number => {
  const x = a.x - b.x,
    y = a.y - b.y,
    z = a.z - b.z;
  return x * x + y * y + z * z;
};
const markOnly = (entity: Entity): number => {
  try {
    return Number(entity.getComponent("minecraft:mark_variant")?.value ?? 0);
  } catch (error) {
    reportCaughtError(
      "ticking/CommandedWitherTick",
      'return Number(entity.getComponent("minecraft:mark_variant")?.value??0) at source line 32',
      error,
    );
    return 0;
  }
};
const markVariant = (entity: Entity): number => {
  try {
    return Number(
      entity.getComponent("minecraft:mark_variant")?.value ??
        entity.getComponent("minecraft:variant")?.value ??
        0,
    );
  } catch (error) {
    reportCaughtError(
      "ticking/CommandedWitherTick",
      'return Number(entity.getComponent("minecraft:mark_variant")?.value??entity.getComponent("minecraft:variant")?.value??0) at source line 33',
      error,
    );
    return 0;
  }
};
const spectator = (player: Player): boolean => {
  try {
    return [GameMode.Spectator, GameMode.Creative].includes(player.getGameMode());
  } catch (error) {
    reportCaughtError(
      "ticking/CommandedWitherTick",
      "return player.getGameMode()===GameMode.Spectator at source line 34",
      error,
    );
    return false;
  }
};
const fireEvent = (entity: Entity, event: string): void => {
  try {
    entity.triggerEvent(event);
    return;
  } catch (error) {
    reportCaughtError(
      "ticking/CommandedWitherTick",
      "entity.triggerEvent(event);return at source line 35",
      error,
    );
  }
  try {
    entity.runCommand(`event entity @s ${event}`);
  } catch (error) {
    reportCaughtError(
      "ticking/CommandedWitherTick",
      "entity.runCommand(`event entity @s ${event}`) at source line 35",
      error,
    );
  }
};

const lastEventFromGrowth = (growth: number): string | undefined => {
  let last: string | undefined;
  for (const [limit, event] of STAGES) {
    if (growth >= limit) last = event;
    else break;
  }
  return last;
};
const maxLimitForEvent = (event: string): number => {
  let best = 0;
  for (const [limit, id] of STAGES) if (id === event && limit > best) best = limit;
  return best;
};
const stageIndexFromEvent = (event: string | undefined): number => {
  if (!event) return 0;
  if (event === DESTROYER_EVENT) return 40;
  const match = /^decayed:stage(\d+)\.(\d+)$/.exec(event);
  if (match) return Number.parseInt(match[1], 10) * 10 + Number.parseInt(match[2], 10);
  if (/^decayed:stage1\.0_covered\d+$/.test(event)) return 10;
  return 0;
};
const stageIndexFromVariant = (value: number, points: number): number => {
  if (value >= 0 && value <= 39) return value | 0;
  if (value >= 101 && value <= 104) return 10;
  if (value >= 40 && points >= DESTROYER_LIMIT) return 40;
  return -1;
};
const eventFromVariant = (value: number): string | undefined => {
  if (value >= 101 && value <= 104) return `decayed:stage1.0_covered${value - 100}`;
  if (value >= 1 && value <= 39) return `decayed:stage${(value / 10) | 0}.${value % 10}`;
  return undefined;
};

const queueState = (id: string, growth: number): StageQueueState => {
  let state = stageQueues.get(id);
  if (!state) {
    state = { queue: [], maxLimit: growth | 0 };
    stageQueues.set(id, state);
  }
  return state;
};
const queuePush = (state: StageQueueState, limit: number, event: string): void => {
  if (limit <= state.maxLimit) return;
  if (state.queue.length && state.queue[state.queue.length - 1].event === event) {
    state.maxLimit = limit;
    return;
  }
  state.queue.push({ limit, event });
  state.maxLimit = limit;
};
const pumpStage = (wither: Entity): void => {
  const state = stageQueues.get(wither.id);
  if (!state) return;
  const item = state.queue.shift();
  if (!item) {
    stageQueues.delete(wither.id);
    return;
  }
  if (item.event === DESTROYER_EVENT && sbGet(wither, O_PTS) < DESTROYER_LIMIT) {
    stageQueues.delete(wither.id);
    return;
  }
  if (item.event === DESTROYER_EVENT) {
    transformCommandedWither(wither);
    return;
  }
  fireEvent(wither, item.event);
  if (item.limit > sbGet(wither, O_SG)) sbSet(wither, O_SG, item.limit);
  if (item.limit > sbGet(wither, O_PTS)) sbSet(wither, O_PTS, item.limit);
  if (!state.queue.length) stageQueues.delete(wither.id);
};

const syncFromVariant = (wither: Entity): void => {
  const value = markVariant(wither),
    previous = sbGet(wither, O_SV);
  if (value === previous) return;
  sbSet(wither, O_SV, value);
  const points = sbGet(wither, O_PTS);
  if (value >= 40 && points < DESTROYER_LIMIT) {
    mismatch.delete(wither.id);
    return;
  }
  const event = eventFromVariant(value);
  if (!event) {
    mismatch.delete(wither.id);
    return;
  }
  const limit = maxLimitForEvent(event);
  if (limit > sbGet(wither, O_SG)) sbSet(wither, O_SG, limit);
  if (limit > points) sbSet(wither, O_PTS, limit);
  stageQueues.delete(wither.id);
  mismatch.delete(wither.id);
};

const correctOneBehind = (wither: Entity): void => {
  const growth = sbGet(wither, O_SG),
    points = sbGet(wither, O_PTS),
    expected = lastEventFromGrowth(growth);
  if (!expected) {
    mismatch.delete(wither.id);
    return;
  }
  const difference = stageIndexFromEvent(expected) - stageIndexFromVariant(markVariant(wither), points);
  if (difference <= 0 || difference > 1) {
    mismatch.delete(wither.id);
    return;
  }
  const count = (mismatch.get(wither.id) ?? 0) + 1;
  if (count >= 2) {
    if (expected === DESTROYER_EVENT) transformCommandedWither(wither);
    else fireEvent(wither, expected);
    mismatch.delete(wither.id);
  } else mismatch.set(wither.id, count);
};

const queueFromPoints = (wither: Entity): void => {
  let points = sbGet(wither, O_PTS),
    growth = sbGet(wither, O_SG);
  if (points < growth) {
    sbSet(wither, O_PTS, growth);
    points = growth;
  }
  const state = queueState(wither.id, growth);
  for (const [limit, event] of STAGES) {
    if (limit <= growth) continue;
    if (limit <= points) queuePush(state, limit, event);
    else break;
  }
  if (!state.queue.length) stageQueues.delete(wither.id);
};

export const feedCommandedWither= (wither: Entity, points = 1): void => {
  if (!isCatalystState(wither) || (wither.getComponent("minecraft:health")?.currentValue ?? 0) <= 1) return;
  if (!Number.isFinite(points) || points <= 0) return;
  const configured = Number(Config.get("evolution.catalyst_growth_multiplier", 0.25)),
    multiplier = Number.isFinite(configured) ? clamp(configured, 0.1, 1) : 0.25;
  const saved = wither.getDynamicProperty("decayed:catalyst_growth_remainder"),
    remainder = typeof saved === "number" && saved >= 0 && saved < 1 ? saved : 0,
    total = points * multiplier * 2 + remainder,
    amount = Math.floor(total);
  wither.setDynamicProperty("decayed:catalyst_growth_remainder", total - amount);
  if (!amount) return;
  const previous = sbGet(wither, O_PTS),
    next = previous + amount;
  sbSet(wither, O_PTS, next);
  queueFromPoints(wither);
};

const clusterCursors= new Map<string, number>();
const nearbyClusters = (id: string, dimension: Dimension, center: Vector3): Entity[] => {
  let clusterCursor = clusterCursors.get(id) ?? 0;
  const radiusSquared = CFG.scanRadius * CFG.scanRadius,
    out: Entity[] = [],
    clusters = cache.shakingClusters ?? [];
  for (let i = 0, n = Math.min(64, clusters.length); i < n; i++) {
    const cluster = clusters[clusterCursor++ % clusters.length];
    if (!valid(cluster) || cluster.dimension.id !== dimension.id) continue;
    if (distSq(cluster.location, center) <= radiusSquared) out.push(cluster);
  }
  clusterCursors.set(id, clusters.length ? clusterCursor % clusters.length : 0);
  return out;
};

const absorbClusters= (wither: Entity): void => {
  if (!valid(wither)) return;
  const center = clusterAbsorptionTarget(wither),
    radiusSquared = COMMANDED_CLUSTER_ABSORPTION.radius * COMMANDED_CLUSTER_ABSORPTION.radius;
  let eaten = 0;
  for (const cluster of nearbyClusters(wither.id, wither.dimension, center)) {
    if (!valid(cluster)) continue;
    const ownership = getClusterPullOwner(cluster);
    if (
      !isClusterPullable(cluster) ||
      ownership?.mode === "beam" ||
      (ownership?.sourceId && ownership.sourceId !== wither.id)
    )
      continue;
    const p = cluster.location,
      x = center.x - p.x,
      y = center.y - p.y,
      z = center.z - p.z;
    if (x * x + y * y + z * z > radiusSquared) continue;
    const represented = consumeClusterGroup(cluster);
    if (!represented) continue;
    feedCommandedWither(wither, represented);
    eaten += represented;
    if (eaten >= CFG.maxAbsorb) return;
  }
};

const playerHasAmulet= (player: Player): boolean => {
  try {
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return false;
    for (let i = 0; i < container.size; i++) if (container.getItem(i)?.typeId === CFG.amuletId) return true;
  } catch (error) {
    reportCaughtError(
      "ticking/CommandedWitherTick",
      'const container=player.getComponent("minecraft:inventory")?.container;if(!container)return false;for(let i=0;i<container.size;i++)if(contain at source line 114',
      error,
    );
  }
  return false;
};
const isAmuletEntity = (entity: Entity): boolean => {
  if (!valid(entity)) return false;
  try {
    if (entity.getComponent("minecraft:item")?.itemStack?.typeId === CFG.amuletId) return true;
  } catch (error) {
    reportCaughtError(
      "ticking/CommandedWitherTick",
      'if(entity.getComponent("minecraft:item")?.itemStack?.typeId===CFG.amuletId)return true at source line 119',
      error,
    );
  }
  try {
    if (entity.nameTag?.trim() === "Amulet") return true;
  } catch (error) {
    reportCaughtError(
      "ticking/CommandedWitherTick",
      'if(entity.nameTag?.trim()==="Amulet")return true at source line 120',
      error,
    );
  }
  return false;
};
const nearestPlayer = (wither: Entity): TargetInfo | null => {
  let best: TargetInfo | null = null;
  for (const player of cache.players ?? []) {
    if (!player?.isValid || spectator(player) || player.dimension.id !== wither.dimension.id) continue;
    const distanceSquared = distSq(wither.location, player.location);
    if (!best || distanceSquared < best.distanceSquared) best = { entity: player, distanceSquared };
  }
  return best;
};
const findTarget = (wither: Entity): TargetInfo | null => {
  const explicit =
      (countRuntimeOperation("dynamicReads"), wither.getDynamicProperty("decayed:follow_target")),
    entity = typeof explicit === "string" ? world.getEntity(explicit) : undefined;
  if (
    entity?.isValid &&
    entity.dimension.id === wither.dimension.id &&
    (!(entity instanceof Player) || !spectator(entity))
  )
    return { entity, distanceSquared: distSq(wither.location, entity.location) };
  let best: TargetInfo | null = null;
  for (const player of cache.players ?? []) {
    if (
      !player?.isValid ||
      spectator(player) ||
      player.dimension.id !== wither.dimension.id ||
      !playerHasAmulet(player)
    )
      continue;
    const distanceSquared = distSq(wither.location, player.location);
    if (!best || distanceSquared < best.distanceSquared) best = { entity: player, distanceSquared };
  }
  if (!best) {
    let items: Entity[] = [];
    try {
      items =
        (countRuntimeOperation("entityQueries"),
        wither.dimension.getEntities({
          type: "minecraft:item",
          location: wither.location,
          maxDistance: CFG.itemScanDistance,
          closest: 32,
        }));
    } catch (error) {
      reportCaughtError(
        "ticking/CommandedWitherTick",
        'items=wither.dimension.getEntities({type:"minecraft:item",location:wither.location,maxDistance:CFG.itemScanDistance}) at source line 141',
        error,
      );
    }
    for (const item of items) {
      if (!isAmuletEntity(item)) continue;
      const distanceSquared = distSq(wither.location, item.location);
      if (!best || distanceSquared < best.distanceSquared) best = { entity: item, distanceSquared };
    }
  }
  return best ?? nearestPlayer(wither);
};
const cachedTarget = (wither: Entity): TargetInfo | null => {
  const record = targetCache.get(wither.id);
  if (record && system.currentTick - record.tick < CFG.targetCacheTicks) {
    if (!record.target) return null;
    const e = record.target.entity;
    if (valid(e) && e.dimension.id === wither.dimension.id && (!(e instanceof Player) || !spectator(e)))
      return record.target;
  }
  const target = findTarget(wither);
  targetCache.set(wither.id, { tick: system.currentTick, target });
  return target;
};

const moveV1 = (wither: Entity): void =>
  moveCommandedWither(wither, cachedTarget(wither)?.entity, getTickingConfig().commandedInterval);

const cleanup = (active: Set<string>): void => {
  pruneCommandedMotion(active);
  for (const id of clusterCursors.keys()) if (!active.has(id)) clusterCursors.delete(id);
  for (const id of [...targetCache.keys()]) if (!active.has(id)) targetCache.delete(id);
  for (const id of [...mismatch.keys()]) if (!active.has(id)) mismatch.delete(id);
  for (const id of [...stageQueues.keys()]) if (!active.has(id)) stageQueues.delete(id);
};

export const startCommandedWitherTick = (): void => {
  if (unregister) return;
  unregister = registerTickTask({
    id: "commanded-wither",
    scope: "CommandedTick",
    lane: "critical",
    priority: 90,
    interval: () => getTickingConfig().commandedInterval,
    run: () => {
      const active = new Set<string>();
      for (const wither of cache.commandedWithers ?? []) {
        if (!valid(wither) || !isCatalystState(wither)) continue;
        if ((wither.getComponent("minecraft:health")?.currentValue ?? 0) <= 1) {
          clearCommandedMotion(wither.id);
          removeCommandedHeads(wither);
          continue;
        }
        active.add(wither.id);
        syncFromVariant(wither);
        correctOneBehind(wither);
        if (!isCatalystState(wither)) continue;
        if (getTickingConfig().stormAIEnabled)
          try {
            StormAI.update(wither);
          } catch (error) {
            runtimeLog("CommandedTick", "warn", "StormAI update failed", {
              storm: wither.id,
              error: String(error),
            });
          }
        const value = markOnly(wither);
        if (stormCatalystDestination(wither) || (value > 1 && value <= 39)) moveV1(wither);
        else if (value > 39) targetCache.delete(wither.id);
        absorbClusters(wither);
        queueFromPoints(wither);
        pumpStage(wither);
        reconcileCommandedHeads(wither);
      }
      cleanup(active);
    },
  });
};
export const stopCommandedWitherTick = (): void => {
  unregister?.();
  unregister = undefined;
};

export const setCommandedStage = (wither: Entity, stage: string): void => {
  if (!isCatalystState(wither)) throw new Error("Expected a Catalyst storm host.");
  const id = stage === "0" || stage === "0.0" ? "decayed:stage0" : "decayed:stage" + stage,
    entry = STAGES.find(([, event]) => event === id);
  if (id !== "decayed:stage0" && !entry)
    throw new Error("Catalyst stage must be 0 through 3.9, or an existing 1.0_covered1..4 stage.");
  wither.setDynamicProperty("decayed:catalyst_growth_remainder", undefined);
  wither.triggerEvent("decayed:admin_catalyst_reset");
  wither.triggerEvent(id);
  const points = entry?.[0] ?? 0;
  sbSet(wither, O_SG, points);
  sbSet(wither, O_PTS, points);
  sbSet(wither, O_SV, markVariant(wither));
  stageQueues.delete(wither.id);
  mismatch.delete(wither.id);
  targetCache.delete(wither.id);
  clearCommandedMotion(wither.id);
  reconcileCommandedHeads(wither, stageIndexFromEvent(id));
};

export const transformCommandedWither = (wither: Entity): Entity => {
  if (!isCatalystState(wither)) throw new Error("Expected a Catalyst storm host.");
  wither.triggerEvent("decayed:owned_storm_birth");
  scheduleNextTick("ticking/CommandedWitherTick/evolution-health", "critical", () => {
    if (!wither.isValid || isCatalystState(wither)) return;
    const health = wither.getComponent("minecraft:health");
    if (health && health.currentValue > 0) health.setCurrentValue(health.effectiveMax);
  });
  removeCommandedHeads(wither);
  stageQueues.delete(wither.id);
  targetCache.delete(wither.id);
  mismatch.delete(wither.id);
  clusterCursors.delete(wither.id);
  clearCommandedMotion(wither.id);
  for (const tag of ["command_block_exposed", "command_block_covered", "lefty", "righty"])
    if (wither.hasTag(tag)) wither.removeTag(tag);
  for (const [score, value] of [
    ["ws_dg", 0],
    ["ws_dv", 1],
    ["ws_pe", 0],
    ["ws_dl", 0],
    ["ws_ps", 1],
  ] as const)
    sbSet(wither, score, value);
  ensureStormBodyHeads(wither);
  return wither;
};
export const nextCommandedStage = (wither: Entity): string => {
  const current = markVariant(wither),
    event = eventFromVariant(current),
    index = event ? STAGES.findIndex(([, id]) => id === event) : -1;
  return STAGES[index + 1]?.[1] === DESTROYER_EVENT
    ? "4.0"
    : (STAGES[index + 1]?.[1].replace("decayed:stage", "") ?? "4.0");
};

registerStormFeeder("catalyst", feedCommandedWither);

system.afterEvents.scriptEventReceive.subscribe(
  profileCallback(
    "ticking/CommandedWitherTick/event:ScriptEventCommandMessageAfterEventSignal",
    ({ id, sourceEntity }) => {
      if (id === "decayed:catalyst_destroyer" && sourceEntity?.isValid && isCatalystState(sourceEntity))
        transformCommandedWither(sourceEntity);
    },
  ),
);
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    mismatch.delete(id);
    stageQueues.delete(id);
    targetCache.delete(id);
    clusterCursors.delete(id);
    clearCommandedMotion(id);
  }
});

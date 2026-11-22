import {system,world} from "@minecraft/server";
import type {Block,BlockCustomComponent} from "@minecraft/server";
import {cache} from "../clusters/cache.js";
import {scheduleInterval} from "../core/Scheduler.js";
import {countRuntimeOperation,profileBlockComponent} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {withState} from "../content/blockState.js";
import {rememberReactiveFlora,tickReactiveFlora,reactiveFloraDiagnostics} from "./floraInteraction.js";
import type {ReactiveFloraEnvironment} from "./floraInteraction.js";
import type {Position} from "./network.js";
const blocks = new Map<string, Block>();
let reads = 0,
  writes = 0;
const read = (dimension: string, pos: Position): Block | "budget" | "unloaded" | "obstacle" => {
  const key = dimension + ":" + pos.x + "," + pos.y + "," + pos.z,
    known = blocks.get(key);
  if (known) return known;
  if (reads >= 6) return "budget";
  const target = world.getDimension(dimension);
  if (pos.y < target.heightRange.min || pos.y >= target.heightRange.max) return "obstacle";
  if (!target.isChunkLoaded(pos)) return "unloaded";
  reads++;
  countRuntimeOperation("blockQueries");
  const block = target.getBlock(pos);
  if (!block) return "unloaded";
  blocks.set(key, block);
  return block;
};
const environment: ReactiveFloraEnvironment = {
  read: (dimension, pos) => {
    const block = read(dimension, pos);
    return typeof block === "string"
      ? block
      : { typeId: block.typeId, permutation: { getState: (name) => block.permutation.getAllStates()[name] } };
  },
  writeState: (dimension, pos, type, name, value) => {
    if (writes >= 2) return "defer";
    const block = read(dimension, pos);
    if (block === "budget" || block === "unloaded") return "defer";
    if (typeof block === "string" || block.typeId !== type) return "blocked";
    countRuntimeOperation("blockWrites");
    block.setPermutation(withState(block.permutation, name, value));
    writes++;
    return "placed";
  },
  living: (dimension, pos) => {
    if (!reactiveFloraDiagnostics().cached) return [];
    const target = world.getDimension(dimension);
    if (!target.isChunkLoaded(pos)) return [];
    countRuntimeOperation("entityQueries");
    return target
      .getEntities({ location: pos, maxDistance: 12, closest: 8 })
      .filter(
        (entity) =>
          entity.isValid &&
          (entity.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
          !entity.getComponent("minecraft:type_family")?.hasTypeFamily("inanimate"),
      )
      .map((entity) => ({ ...entity.location }));
  },
};
const remember = (block: Block) => rememberReactiveFlora(block.dimension.id, block.location, block.typeId);
export const reactiveFloraBlockComponent: BlockCustomComponent = {
  onPlace: ({ block }) => remember(block),
  onTick: ({ block }) => remember(block),
};
system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) =>
  blockComponentRegistry.registerCustomComponent(
    "decayed:reactive_flora",
    profileBlockComponent("decadence/reactiveFlora", reactiveFloraBlockComponent),
  ),
);
export const tickReactiveFloraBlocks = (): void => {
  reads = writes = 0;
  blocks.clear();
  try {
    tickReactiveFlora(
      system.currentTick,
      (cache.players ?? [])
        .filter((player) => player.isValid)
        .map((player) => ({ dimension: player.dimension.id, pos: player.location })),
      environment,
    );
  } catch (error) {
    reportCaughtError("decadence/reactiveFlora", "update local block reactions", error, {
      cooldownTicks: 100,
    });
  }
};
scheduleInterval("decadence/reactiveFlora", "visual", tickReactiveFloraBlocks, 5);

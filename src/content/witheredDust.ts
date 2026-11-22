import {BlockPermutation,ItemStack,system,world} from "@minecraft/server";
import type {Block,Dimension,Vector3} from "@minecraft/server";
import {scheduleInterval} from "../core/Scheduler.js";
import {profileBlockComponent,profileCallback,countRuntimeOperation,setRuntimeGauge} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {state} from "./blockState.js";
import {dustPower} from "./dustPower.js";
import type {DustInput} from "./dustPower.js";
import {onFallingTerrainChanged} from "../falling_block/terrainChanged.js";
const ID = "decayed:withered_dust",
  pending = new Map<string, { dimension: Dimension; pos: Vector3 }>();
let reads = 0,
  writes = 0;
export const dustDiagnostics = { deferred: 0, queueRefusals: 0, updates: 0 };
const directions = [
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
  ],
  offset = (p: Vector3, d: Vector3) => ({ x: p.x + d.x, y: p.y + d.y, z: p.z + d.z });
const enqueue = (dimension: Dimension, pos: Vector3): void => {
  const key = `${dimension.id}:${pos.x},${pos.y},${pos.z}`;
  if (pending.has(key)) return;
  if (pending.size < 1024) pending.set(key, { dimension, pos: { ...pos } });
  else dustDiagnostics.queueRefusals++;
};
const wakeAt = (dimension: Dimension, pos: Vector3): void => {
  enqueue(dimension, pos);
  for (const d of directions) for (const y of [-1, 0, 1]) enqueue(dimension, offset(pos, { ...d, y }));
};
const wake = (block: Block): void => wakeAt(block.dimension, block.location);
const read = (dimension: Dimension, pos: Vector3): Block | undefined => {
  if (reads >= 96 || pos.y < dimension.heightRange.min || pos.y >= dimension.heightRange.max) return;
  reads++;
  countRuntimeOperation("blockQueries");
  if (!dimension.isChunkLoaded(pos)) return;
  return dimension.getBlock(pos);
};
const step = (dimension: Dimension, pos: Vector3): boolean => {
  const block = read(dimension, pos);
  if (!block) return false;
  if (block.typeId !== ID) return true;
  const below = read(dimension, { ...pos, y: pos.y - 1 });
  if (!below) return false;
  if (below.isAir || below.isLiquid || below.typeId === ID || below.typeId === "minecraft:redstone_wire") {
    block.setPermutation(BlockPermutation.resolve("minecraft:air"));
    writes++;
    dimension.spawnItem(new ItemStack(ID), pos);
    wake(block);
    return true;
  }
  const above = read(dimension, { ...pos, y: pos.y + 1 });
  if (!above) return false;
  const states = block.permutation.getAllStates();
  const inputs: DustInput[] = [];
  for (const d of [...directions, { x: 0, y: -1, z: 0 }]) {
    const neighbor = read(dimension, offset(pos, d));
    if (!neighbor) return false;
    const name = d.x === 1 ? "east" : d.x === -1 ? "west" : d.z === 1 ? "south" : "north";
    let connection = 0;
    if (d.y === 0) {
      const high = read(dimension, { ...neighbor.location, y: pos.y + 1 }),
        low = read(dimension, { ...neighbor.location, y: pos.y - 1 });
      if (!high || !low) return false;
      if (neighbor.typeId === ID || neighbor.typeId === "minecraft:redstone_wire") connection = 1;
      for (const candidate of [above.isAir ? high : undefined, neighbor.isAir ? low : undefined])
        if (candidate?.typeId === ID || candidate?.typeId === "minecraft:redstone_wire") {
          inputs.push({
            power:
              Number(
                state(candidate.permutation, candidate.typeId === ID ? "decayed:power" : "redstone_signal"),
              ) || 0,
            wire: true,
            source: false,
          });
          connection = candidate === high ? 2 : 1;
        }
    }
    if (neighbor.typeId === ID) {
      inputs.push({
        power: Number(state(neighbor.permutation, "decayed:power")) || 0,
        wire: true,
        source: false,
      });
      if (!d.y) states["decayed:" + name] = connection;
      continue;
    }
    const wire = neighbor.typeId === "minecraft:redstone_wire",
      producer = neighbor.getComponent("minecraft:redstone_producer"),
      source =
        !!producer ||
        /:(?:redstone_block|redstone_torch|lit_redstone_torch|unpowered_repeater|powered_repeater|powered_comparator|lever|.*button|.*pressure_plate|daylight_detector)$/.test(
          neighbor.typeId,
        );
    if (d.y === 0) {
      if (source || neighbor.getComponent("minecraft:redstone_consumer")) connection ||= 1;
      states["decayed:" + name] = connection;
    }
    if (
      producer &&
      !producer
        .getConnectedFaces()
        .some(
          (face) =>
            face.toLowerCase() ===
            (d.x === 1 ? "west" : d.x === -1 ? "east" : d.z === 1 ? "north" : d.z === -1 ? "south" : "up"),
        )
    )
      continue;
    const power = wire
      ? Number(state(neighbor.permutation, "redstone_signal")) || 0
      : (producer?.power ?? neighbor.getRedstonePower() ?? 0);
    inputs.push({ power, wire, source });
  }
  states["decayed:power"] = dustPower(inputs);
  if (Object.entries(states).every(([key, value]) => state(block.permutation, key) === value)) return true;
  block.setPermutation(BlockPermutation.resolve(ID, states));
  writes++;
  dustDiagnostics.updates++;
  wake(block);
  return true;
};
onFallingTerrainChanged((dimension, pos) => wakeAt(world.getDimension(dimension), pos));
system.beforeEvents.startup.subscribe(({ blockComponentRegistry, itemComponentRegistry }) => {
  blockComponentRegistry.registerCustomComponent(
    ID,
    profileBlockComponent("content/withered-dust", {
      beforeOnPlayerPlace: (event) => {
        const below = event.block.below();
        if (
          !below ||
          below.isAir ||
          below.isLiquid ||
          below.typeId === ID ||
          below.typeId === "minecraft:redstone_wire"
        )
          event.cancel = true;
      },
      onPlace: ({ block }) => wake(block),
      onTick: ({ block }) => wake(block),
      onBreak: ({ block }) => wake(block),
    }),
  );
  itemComponentRegistry.registerCustomComponent(ID, {
    onUseOn: ({ block, blockFace }) => {
      const dimension = block.dimension,
        pos = { ...block.location },
        direction = blockFace.toLowerCase(),
        delta =
          direction === "up"
            ? { x: 0, y: 1, z: 0 }
            : direction === "down"
              ? { x: 0, y: -1, z: 0 }
              : direction === "east"
                ? directions[0]
                : direction === "west"
                  ? directions[1]
                  : direction === "south"
                    ? directions[2]
                    : directions[3];
      wakeAt(dimension, pos);
      wakeAt(dimension, offset(pos, delta));
    },
  });
});
world.afterEvents.playerPlaceBlock.subscribe(
  profileCallback("content/dust/place", ({ block }) => wake(block)),
);
world.afterEvents.playerBreakBlock.subscribe(
  profileCallback("content/dust/break", ({ block }) => wake(block)),
);
scheduleInterval(
  "content/withered-dust",
  "gameplay",
  () => {
    reads = 0;
    writes = 0;
    const batch: Array<[string, { dimension: Dimension; pos: Vector3 }]> = [];
    for (const entry of pending) {
      batch.push(entry);
      if (batch.length === 16) break;
    }
    for (const [key, { dimension, pos }] of batch) {
      if (reads >= 72 || writes >= 4) break;
      pending.delete(key);
      try {
        if (!step(dimension, pos)) {
          dustDiagnostics.deferred++;
          enqueue(dimension, pos);
        }
      } catch (error) {
        enqueue(dimension, pos);
        reportCaughtError("content/withered-dust", "update power", error);
      }
    }
    setRuntimeGauge("content/withered-dust", "retainedEntries", pending.size);
  },
  1,
);

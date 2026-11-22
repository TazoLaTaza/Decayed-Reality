import type {Position} from "./network.js";
import {corruptionHash} from "./stamps.js";
type Observer = { dimension: string; pos: Position };
type FloraBlock = { typeId: string; permutation: { getState: (name: string) => unknown } };
export type ReactiveFloraEnvironment = {
  read: (dimension: string, pos: Position) => FloraBlock | "budget" | "unloaded" | "obstacle";
  writeState: (
    dimension: string,
    pos: Position,
    type: string,
    state: string,
    value: number,
  ) => "placed" | "blocked" | "defer";
  living: (dimension: string, pos: Position) => readonly Position[];
};
const cells = new Map<string, { dimension: string; pos: Position; type: string }>(),
  offsets: Position[] = [];
for (const radius of [0, 1, 2])
  for (const y of [0, -1, 1])
    for (let x = -radius; x <= radius; x++)
      for (let z = -radius; z <= radius; z++)
        if (Math.max(Math.abs(x), Math.abs(z)) === radius) offsets.push({ x, y, z });
const discoveryCursors: number[] = [];
let observerCursor = 0,
  livingCursor = 0,
  nextLiving = 0,
  living: Observer[] = [];
const distance = (a: Position, b: Position): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
export const isReactiveFlora = (type: string): boolean =>
  type === "decayed:decayed_eye" || type === "decayed:tentacle_foliage";
export const rememberReactiveFlora = (dimension: string, pos: Position, type: string): void => {
  if (!isReactiveFlora(type)) return;
  const key = dimension + ":" + pos.x + "," + pos.y + "," + pos.z;
  if (!cells.has(key) && cells.size >= 128) cells.delete(cells.keys().next().value!);
  cells.set(key, { dimension, pos: { ...pos }, type });
};
export const reactiveFloraState = (
  type: string,
  pos: Position,
  tick: number,
  nearestSquared: number,
): { state: string; value: number } => {
  if (type === "decayed:tentacle_foliage")
    return { state: "decayed:reactivity", value: nearestSquared <= 2.25 ? 2 : nearestSquared <= 25 ? 1 : 0 };
  // A prime period prevents the rotating worker from locking onto one blink state.
  const phase = (Math.floor(tick) + corruptionHash(pos.x, pos.y, pos.z)) % 211,
    open = nearestSquared <= 36 || phase >= 179;
  return { state: "decayed:eye_state", value: !open || phase < 10 ? 0 : phase < 20 || phase >= 201 ? 1 : 2 };
};
export const tickReactiveFlora = (
  tick: number,
  observers: readonly Observer[],
  env: ReactiveFloraEnvironment,
): void => {
  if (!Number.isFinite(tick) || !observers.length) return;
  const observerIndex = observerCursor++ % observers.length,
    selected = observers[observerIndex];
  discoveryCursors.length = observers.length;
  if (tick >= nextLiving) {
    const observer = observers[livingCursor++ % observers.length];
    living = env
      .living(observer.dimension, observer.pos)
      .slice(0, 8)
      .map((pos) => ({ dimension: observer.dimension, pos: { ...pos } }));
    nextLiving = tick + 20;
  }
  for (let n = 0; n < 2; n++) {
    const cursor = discoveryCursors[observerIndex] ?? 0;
    discoveryCursors[observerIndex] = cursor + 1;
    const offset = offsets[cursor % offsets.length],
      pos = {
        x: Math.floor(selected.pos.x) + offset.x,
        y: Math.floor(selected.pos.y) + offset.y,
        z: Math.floor(selected.pos.z) + offset.z,
      },
      block = env.read(selected.dimension, pos);
    if (block === "budget") break;
    if (typeof block !== "string") rememberReactiveFlora(selected.dimension, pos, block.typeId);
  }
  let writes = 0;
  for (let n = 0; n < Math.min(4, cells.size); n++) {
    const [key, cell] = cells.entries().next().value!;
    cells.delete(key);
    const nearby = observers.some(
      (observer) => observer.dimension === cell.dimension && distance(observer.pos, cell.pos) <= 16 ** 2,
    );
    if (!nearby) continue;
    cells.set(key, cell);
    const block = env.read(cell.dimension, cell.pos);
    if (block === "budget") break;
    if (block === "unloaded") continue;
    if (typeof block === "string" || block.typeId !== cell.type) {
      cells.delete(key);
      continue;
    }
    let nearest = Infinity;
    for (const observer of [...observers, ...living])
      if (observer.dimension === cell.dimension)
        nearest = Math.min(
          nearest,
          distance(observer.pos, { x: cell.pos.x + 0.5, y: cell.pos.y + 0.5, z: cell.pos.z + 0.5 }),
        );
    const desired = reactiveFloraState(cell.type, cell.pos, tick, nearest);
    if (block.permutation.getState(desired.state) === desired.value || writes >= 2) continue;
    const result = env.writeState(cell.dimension, cell.pos, cell.type, desired.state, desired.value);
    if (result === "placed") writes++;
    else if (result === "blocked") cells.delete(key);
  }
};
export const reactiveFloraDiagnostics = () => ({
  cached: cells.size,
  maxCached: 128,
  readsPerUpdate: 6,
  stateWritesPerUpdate: 2,
  livingQueryInterval: 20,
});

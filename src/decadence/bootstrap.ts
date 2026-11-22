import {DECADENCE_CONFIG as C} from "./config.js";
import type {Position,Sample} from "./network.js";
const offsets: Position[] = [];
for (let x = -C.bootstrapRadius; x <= C.bootstrapRadius; x++)
  for (let y = -C.bootstrapRadius; y <= C.bootstrapRadius; y++)
    for (let z = -C.bootstrapRadius; z <= C.bootstrapRadius; z++)
      if (x * x + y * y + z * z <= C.bootstrapRadius ** 2) offsets.push({ x, y, z });
offsets.sort(
  (a, b) =>
    a.x * a.x + a.y * a.y + a.z * a.z - b.x * b.x - b.y * b.y - b.z * b.z ||
    a.y - b.y ||
    a.x - b.x ||
    a.z - b.z,
);
export const findDecadenceAnchor = (
  origin: Position,
  cursor: number,
  sample: (pos: Position) => Sample,
): { pos?: Position; cursor: number; done: boolean } => {
  for (let probes = 0; probes < C.bootstrapProbesPerTick && cursor < offsets.length; probes++) {
    const offset = offsets[cursor],
      pos = { x: origin.x + offset.x, y: origin.y + offset.y, z: origin.z + offset.z },
      result = sample(pos);
    if (result === "budget") return { cursor, done: false };
    cursor++;
    if (result === "surface") return { pos, cursor, done: true };
  }
  return { cursor, done: cursor >= offsets.length };
};

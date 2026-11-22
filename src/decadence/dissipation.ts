import type {Position} from "./network.js";
import {materialHash} from "./materials.js";
export const decadenceCollapsePatch = (
  start: Position,
  seed: number,
  owned: (pos: Position) => boolean,
): Position[] => {
  const size = 3 + (materialHash(start.x, start.y, start.z, seed) % 10),
    queue = [start],
    seen = new Set<string>(),
    result: Position[] = [];
  for (let cursor = 0; cursor < queue.length && cursor < 72 && result.length < size; cursor++) {
    const pos = queue[cursor],
      key = pos.x + "," + pos.y + "," + pos.z;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!owned(pos)) continue;
    result.push(pos);
    const directions = [
        { x: 1, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 },
        { x: -1, y: 0, z: 0 },
        { x: 0, y: 0, z: -1 },
        { x: 0, y: 1, z: 0 },
        { x: 0, y: -1, z: 0 },
      ],
      shift = materialHash(pos.x, pos.y, pos.z, seed) % 4;
    for (const index of [shift, (shift + 1) % 4, (shift + 2) % 4, 4, 5]) {
      const d = directions[index];
      queue.push({ x: pos.x + d.x, y: pos.y + d.y, z: pos.z + d.z });
    }
  }
  return result;
};

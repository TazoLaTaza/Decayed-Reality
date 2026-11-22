import type {Position} from "./network.js";
import {corruptionHash} from "./stamps.js";
type Mask = [number, number];
type Tile = {
  x: number;
  z: number;
  cursor: number;
  mask: Mask;
  order: readonly number[];
  y?: number;
  bottom?: number;
};
const columnOrders = Array.from({ length: 64 }, (_, anchor) =>
  Array.from({ length: 64 }, (_, i) => i).sort(
    (a, b) =>
      ((a % 8) - (anchor % 8)) ** 2 +
        (Math.floor(a / 8) - Math.floor(anchor / 8)) ** 2 -
        (((b % 8) - (anchor % 8)) ** 2 + (Math.floor(b / 8) - Math.floor(anchor / 8)) ** 2) ||
      corruptionHash(a, 0, anchor) - corruptionHash(b, 0, anchor),
  ),
);
export const ambientCoverage = (
  owner: number,
  center: Position,
  radius: number,
  x: number,
  z: number,
): boolean => {
  const gx = Math.floor(x / 8),
    gz = Math.floor(z / 8),
    fx = x / 8 - gx,
    fz = z / 8 - gz,
    sx = fx * fx * (3 - 2 * fx),
    sz = fz * fz * (3 - 2 * fz),
    noise = (dx: number, dz: number) => (corruptionHash(gx + dx, 0, gz + dz, owner) % 1024) / 1023;
  const a = noise(0, 0) * (1 - sx) + noise(1, 0) * sx,
    b = noise(0, 1) * (1 - sx) + noise(1, 1) * sx;
  return (
    Math.hypot(x - center.x, z - center.z) <=
    radius - 4 + (a * (1 - sz) + b * sz) * 7 + (corruptionHash(x, 0, z, owner) % 1024) / 1023
  );
};
export type AmbientEnvironment = {
  valid: (owner: number, pos: Position) => boolean | "defer";
  top: (owner: number, pos: Position) => number | "defer" | "blocked";
  cell: (owner: number, pos: Position) => "next" | "column" | "defer";
  available: () => boolean;
};
export class AmbientDecay {
  private pending = new Map<number, Map<string, Tile>>();
  private completed = new Map<string, Mask>();
  private count = 0;
  columns = 0;
  seed(owner: number, center: Position, radius: number): void {
    const tiles: { x: number; z: number; distance: number }[] = [];
    for (let z = Math.floor((center.z - radius - 4) / 8); z <= Math.floor((center.z + radius + 4) / 8); z++)
      for (
        let x = Math.floor((center.x - radius - 4) / 8);
        x <= Math.floor((center.x + radius + 4) / 8);
        x++
      ) {
        const distance = Math.hypot(x * 8 + 3.5 - center.x, z * 8 + 3.5 - center.z);
        if (distance <= radius + 10) tiles.push({ x, z, distance });
      }
    tiles.sort((a, b) => a.distance - b.distance);
    const jobs = this.pending.get(owner) ?? new Map<string, Tile>();
    for (const { x, z, distance } of tiles) {
      const key = owner + ":" + x + "," + z,
        done = this.completed.get(key) ?? [0, 0],
        old = jobs.get(key),
        mask: Mask = [0, 0];
      if ((done[0] | (old?.mask[0] ?? 0)) === -1 && (done[1] | (old?.mask[1] ?? 0)) === -1) continue;
      for (let i = 0; i < 64; i++) {
        const half = i >>> 5,
          bit = 1 << (i & 31);
        if ((done[half] | (old?.mask[half] ?? 0)) & bit) continue;
        if (
          distance <= radius - 10 ||
          ambientCoverage(owner, center, radius, x * 8 + (i % 8), z * 8 + Math.floor(i / 8))
        )
          mask[half] |= bit;
      }
      if (!mask[0] && !mask[1]) continue;
      if (old) {
        old.mask[0] |= mask[0];
        old.mask[1] |= mask[1];
        old.cursor = 0;
        old.y = undefined;
        continue;
      }
      if (this.count >= 4096) break;
      const anchor =
        Math.max(0, Math.min(7, center.x - x * 8)) + 8 * Math.max(0, Math.min(7, center.z - z * 8));
      jobs.set(key, { x: x * 8, z: z * 8, cursor: 0, mask, order: columnOrders[anchor] });
      this.count++;
    }
    if (jobs.size) this.pending.set(owner, jobs);
  }
  step(limit: number, env: AmbientEnvironment): void {
    const owners = this.pending.size;
    let reads = 0;
    for (let turn = 0; turn < owners && reads < limit && env.available(); turn++) {
      const [owner, jobs] = this.pending.entries().next().value!;
      this.pending.delete(owner);
      for (let burst = 0; burst < 32 && jobs.size && reads < limit && env.available(); burst++) {
        const [key, tile] = jobs.entries().next().value!,
          valid = env.valid(owner, { x: tile.x + 4, y: tile.y ?? 0, z: tile.z + 4 });
        if (!valid) {
          jobs.delete(key);
          this.count--;
          continue;
        }
        if (valid === "defer") {
          jobs.delete(key);
          jobs.set(key, tile);
          break;
        }
        while (
          tile.cursor < 64 &&
          !(tile.mask[tile.order[tile.cursor] >>> 5] & (1 << (tile.order[tile.cursor] & 31)))
        )
          tile.cursor++;
        if (tile.cursor >= 64) {
          jobs.delete(key);
          this.count--;
          continue;
        }
        const column = tile.order[tile.cursor],
          pos = { x: tile.x + (column % 8), y: tile.y ?? 0, z: tile.z + Math.floor(column / 8) };
        reads++;
        let result: "next" | "column" | "defer";
        if (tile.y === undefined) {
          const top = env.top(owner, pos);
          if (typeof top === "number") {
            tile.y = top;
            tile.bottom = top - 48;
            continue;
          }
          result = top === "defer" ? "defer" : "column";
        } else result = env.cell(owner, pos);
        if (result === "defer") {
          jobs.delete(key);
          jobs.set(key, tile);
          break;
        }
        if (result === "next") {
          tile.y = tile.y! - 1;
          if (tile.y! < tile.bottom!) result = "column";
        }
        if (result === "column") {
          const half = column >>> 5,
            bit = 1 << (column & 31),
            done = this.completed.get(key) ?? [0, 0];
          tile.mask[half] &= ~bit;
          done[half] |= bit;
          this.completed.set(key, done);
          if (this.completed.size > 4096) this.completed.delete(this.completed.keys().next().value!);
          tile.cursor++;
          tile.y = undefined;
          this.columns++;
        }
        if (!tile.mask[0] && !tile.mask[1]) {
          jobs.delete(key);
          this.count--;
        }
      }
      if (jobs.size) this.pending.set(owner, jobs);
    }
  }
  get size(): number {
    return this.count;
  }
  has(owner: number): boolean {
    return this.pending.has(owner);
  }
  forget(owner: number): void {
    this.count -= this.pending.get(owner)?.size ?? 0;
    this.pending.delete(owner);
    for (const key of this.completed.keys()) if (key.startsWith(owner + ":")) this.completed.delete(key);
  }
}

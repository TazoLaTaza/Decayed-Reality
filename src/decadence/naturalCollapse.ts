import type {OwnedCell} from "./ownership.js";
import {corruptionHash} from "./stamps.js";
import {DECADENCE_PALETTE} from "./palette.js";

export const NATURAL_COLLAPSE_TYPES = new Set([
  "decayed:decayed_stone",
  "decayed:decayed_cobblestone",
  "decayed:decayed_dirt",
  "decayed:decayed_grass",
  "decayed:withered_stone",
]);
for (const [source, entry] of Object.entries(DECADENCE_PALETTE))
  if (
    /(?:stone|brick|planks|concrete|terracotta|cobblestone|sandstone)/.test(source) &&
    !/(?:slab|stairs|wall|button|pressure|infested)/.test(source) &&
    Object.keys(entry.states).every((key) => key === "decayed:variant")
  ) {
    NATURAL_COLLAPSE_TYPES.add(source);
    NATURAL_COLLAPSE_TYPES.add(entry.id);
  }
const CAPACITY = 64;
type Candidate = { cell: OwnedCell; remaining: number; checked?: number; epoch?: number };
export type CollapseEnvironment = {
  current: (cell: OwnedCell) => boolean;
  loaded: (cell: OwnedCell) => boolean | undefined | "gone";
  fall: (cell: OwnedCell) => boolean | "skip";
};
export class NaturalCollapse {
  private readonly candidates = new Map<string, Candidate>();
  private lastStep = -1;
  private epoch = 0;
  private nextFall = 0;
  dirty = false;
  readonly metrics = { checked: 0, collapsed: 0, deferred: 0 };
  get size(): number {
    return this.candidates.size;
  }
  forget = (owner: number): void => {
    for (const [key, candidate] of this.candidates)
      if (candidate.cell.owner === owner) {
        this.candidates.delete(key);
        this.dirty = true;
      }
  };
  offer = (cell: OwnedCell, min: number, max: number): void => {
    if (cell.kind !== 0 || !NATURAL_COLLAPSE_TYPES.has(cell.type)) return;
    const key = cell.key + ":" + cell.index;
    if (this.candidates.has(key) || this.size >= CAPACITY) return;
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 1 || max < min || max > 72000)
      throw new Error("Invalid natural collapse delays.");
    const remaining =
      min + (corruptionHash(cell.pos.x, cell.pos.y, cell.pos.z, cell.owner) % (max - min + 1));
    this.candidates.set(key, { cell: { ...cell, pos: { ...cell.pos } }, remaining });
    this.dirty = true;
  };
  step = (tick: number, env: CollapseEnvironment): void => {
    if (tick !== this.lastStep + 1) this.epoch++;
    this.lastStep = tick;
    const entry = this.candidates.entries().next().value;
    if (!entry) return;
    const [key, candidate] = entry;
    this.candidates.delete(key);
    this.metrics.checked++;
    if (!env.current(candidate.cell)) {
      this.dirty = true;
      return;
    }
    const loaded = env.loaded(candidate.cell);
    if (loaded === "gone") {
      this.dirty = true;
      return;
    }
    if (loaded === undefined) {
      this.metrics.deferred++;
      candidate.checked = undefined;
    } else if (!loaded) {
      candidate.checked = undefined;
    } else {
      if (candidate.checked !== undefined && candidate.epoch === this.epoch) {
        candidate.remaining = Math.max(0, candidate.remaining - Math.min(CAPACITY, tick - candidate.checked));
        this.dirty = true;
      }
      candidate.checked = tick;
      candidate.epoch = this.epoch;
      if (candidate.remaining === 0 && tick >= this.nextFall) {
        const result = env.fall(candidate.cell);
        if (result === true) {
          this.nextFall = tick + 100;
          this.metrics.collapsed++;
          this.dirty = true;
          return;
        }
        if (result === "skip") {
          this.dirty = true;
          return;
        }
        candidate.remaining =
          200 +
          (corruptionHash(candidate.cell.pos.x, candidate.cell.pos.y, candidate.cell.pos.z, tick) % 401);
        this.dirty = true;
      }
    }
    this.candidates.set(key, candidate);
  };
  save = (): string => {
    const text = JSON.stringify({
      version: 1,
      candidates: [...this.candidates.values()].map(({ cell, remaining }) => ({ cell, remaining })),
    });
    if (text.length > 24000) throw new Error("Natural collapse journal exceeds save limit.");
    return text;
  };
  load = (raw: unknown): void => {
    if (raw === undefined) return;
    if (typeof raw !== "string" || raw.length > 24000) throw new Error("Malformed natural collapse journal.");
    const parsed = JSON.parse(raw) as { version: number; candidates: Candidate[] },
      next = new Map<string, Candidate>();
    if (parsed.version !== 1 || !Array.isArray(parsed.candidates) || parsed.candidates.length > CAPACITY)
      throw new Error("Malformed natural collapse journal.");
    for (const { cell, remaining } of parsed.candidates) {
      if (
        !cell ||
        !cell.pos ||
        typeof cell.dimension !== "string" ||
        !/^[a-zA-Z0-9_:.-]{1,128}$/.test(cell.dimension) ||
        !Number.isSafeInteger(cell.owner) ||
        cell.owner < 1 ||
        ![cell.pos.x, cell.pos.y, cell.pos.z].every(Number.isSafeInteger) ||
        Math.abs(cell.pos.x) > 30000000 ||
        Math.abs(cell.pos.z) > 30000000 ||
        cell.pos.y < -2048 ||
        cell.pos.y >= 2048 ||
        cell.kind !== 0 ||
        !NATURAL_COLLAPSE_TYPES.has(cell.type) ||
        !Number.isSafeInteger(remaining) ||
        remaining < 0 ||
        remaining > 72000
      )
        throw new Error("Malformed natural collapse candidate.");
      const key =
          cell.dimension +
          "|" +
          Math.floor(cell.pos.x / 16) +
          "," +
          cell.pos.y +
          "," +
          Math.floor(cell.pos.z / 16),
        index = (((cell.pos.z % 16) + 16) % 16) * 16 + (((cell.pos.x % 16) + 16) % 16);
      if (cell.key !== key || cell.index !== index || next.has(key + ":" + index))
        throw new Error("Malformed natural collapse address.");
      next.set(key + ":" + index, { cell, remaining });
    }
    this.candidates.clear();
    for (const [key, value] of next) this.candidates.set(key, value);
    this.dirty = false;
  };
}

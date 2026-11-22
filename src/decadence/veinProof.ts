import {FLESH_VEINS,veinProofPath} from "./fleshVeins.js";
import type {VeinProofNode,VeinEnvironment} from "./fleshVeins.js";
import type {Position} from "./network.js";
type Entry = { path: VeinProofNode[]; dimension: string; owner: number };
const key = (dimension: string, pos: Position) => dimension + ":" + pos.x + "," + pos.y + "," + pos.z;
export class VeinProofCache {
  private entries = new Map<string, Entry>();
  private negative = new Map<string, false | "defer">();
  private validated = new Set<string>();
  private dependencies = new Map<string, Set<string>>();
  readonly metrics = { hits: 0, misses: 0, invalidations: 0, searches: 0, revalidations: 0, deferred: 0 };
  private remove(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    this.validated.delete(id);
    for (const node of entry.path)
      for (const pos of [node.layer, node.support]) {
        const dependency = key(entry.dimension, pos),
          set = this.dependencies.get(dependency);
        set?.delete(id);
        if (!set?.size) this.dependencies.delete(dependency);
      }
  }
  begin(): void {
    this.negative.clear();
    this.validated.clear();
  }
  forget(owner: number): void {
    for (const [id, entry] of this.entries) if (entry.owner === owner) this.remove(id);
    this.negative.clear();
  }
  invalidate(dimension: string, pos: Position): void {
    this.negative.clear();
    for (const id of [...(this.dependencies.get(key(dimension, pos)) ?? [])]) {
      this.remove(id);
      this.metrics.invalidations++;
    }
  }
  clear(): void {
    this.metrics.invalidations += this.entries.size;
    this.entries.clear();
    this.dependencies.clear();
    this.negative.clear();
    this.validated.clear();
  }
  check(
    dimension: string,
    pos: Position,
    owner: number,
    read: (pos: Position) => ReturnType<VeinEnvironment["read"]>,
    heading?: Position,
  ): boolean | "defer" {
    const id =
        (heading ? heading.x + "," + heading.y + "," + heading.z : "surface") +
        ":" +
        owner +
        ":" +
        key(dimension, pos),
      entry = this.entries.get(id);
    if (entry && this.validated.has(id)) {
      this.metrics.hits++;
      return true;
    }
    const negative = this.negative.get(id);
    if (negative !== undefined) {
      this.metrics.hits++;
      return negative;
    }
    if (entry) {
      this.metrics.revalidations++;
      let valid = true;
      for (const node of entry.path) {
        const cell = read(node.layer),
          support = read(node.support);
        if (cell === "defer" || support === "defer") {
          this.metrics.deferred++;
          return "defer";
        }
        if (
          typeof cell === "string" ||
          typeof support === "string" ||
          cell.type !== FLESH_VEINS ||
          cell.owner !== owner ||
          !(cell.mask & (1 << node.face)) ||
          !support.solid
        ) {
          valid = false;
          break;
        }
      }
      if (valid) {
        this.metrics.hits++;
        this.validated.add(id);
        return true;
      }
      this.remove(id);
      this.metrics.invalidations++;
    }
    this.metrics.misses++;
    this.metrics.searches++;
    const path = veinProofPath(pos, owner, read, heading);
    if (!Array.isArray(path)) {
      if (path === "defer") this.metrics.deferred++;
      if (this.negative.size < 256) this.negative.set(id, path);
      return path;
    }
    if (this.entries.size >= 256) this.remove(this.entries.keys().next().value!);
    this.entries.set(id, { dimension, owner, path });
    this.validated.add(id);
    for (const node of path)
      for (const pos of [node.layer, node.support]) {
        const dependency = key(dimension, pos),
          set = this.dependencies.get(dependency) ?? new Set<string>();
        set.add(id);
        this.dependencies.set(dependency, set);
      }
    return true;
  }
  diagnostics() {
    return {
      ...this.metrics,
      entries: this.entries.size,
      capacity: 256,
      validation: "live witness per synchronous callback; invalidated on writes and relevant edits",
    };
  }
}

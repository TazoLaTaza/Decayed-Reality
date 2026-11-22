import {insideTerritory} from "./provenance.js";
import type {Colony,Front,Position,ConversionResult} from "./network.js";
import {FLESH_VEINS,isSurfaceLayer,VEIN_OFFSETS,veinOffset} from "./fleshVeins.js";
import type {VeinEnvironment,VeinProofNode} from "./fleshVeins.js";
import {corruptionHash} from "./stamps.js";
import {DECADENCE_CONFIG as C} from "./config.js";
export type VirtualCore = {
  path: VeinProofNode[];
  heading: Position;
  born: number;
  last: number;
  retry: number;
  wait?: number;
  pending?: VeinProofNode;
  steps: number;
  mergedWith?: number;
};
const distance = (a: Position, b: Position) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z);
const point = (p: unknown): p is Position =>
  !!p &&
  typeof p === "object" &&
  ["x", "y", "z"].every(
    (key) =>
      Number.isSafeInteger((p as Record<string, unknown>)[key]) &&
      Math.abs(Number((p as Record<string, unknown>)[key])) <= 30000000,
  );
export const validVirtualCore = (c: VirtualCore): boolean =>
  !!c &&
  (c.mergedWith === undefined || (Number.isSafeInteger(c.mergedWith) && c.mergedWith > 0)) &&
  Array.isArray(c.path) &&
  c.path.length > 0 &&
  c.path.length <= 25 &&
  c.path.every(
    (n) =>
      point(n.layer) &&
      point(n.support) &&
      Number.isInteger(n.face) &&
      n.face >= 0 &&
      n.face < 6 &&
      distance(veinOffset(n.layer, n.face), n.support) === 0,
  ) &&
  point(c.heading) &&
  distance(c.heading, { x: 0, y: 0, z: 0 }) === 1 &&
  [c.born, c.last, c.retry, c.steps, ...(c.wait === undefined ? [] : [c.wait])].every(
    (n) => Number.isSafeInteger(n) && n >= 0,
  ) &&
  (!c.pending ||
    (point(c.pending.layer) &&
      point(c.pending.support) &&
      Number.isInteger(c.pending.face) &&
      c.pending.face >= 0 &&
      c.pending.face < 6 &&
      distance(veinOffset(c.pending.layer, c.pending.face), c.pending.support) === 0)) &&
  c.path.every(
    (n, i) =>
      i === 0 ||
      distance(n.layer, c.path[i - 1].layer) <= 1 ||
      (n.face >> 1 !== c.path[i - 1].face >> 1 && distance(n.layer, c.path[i - 1].layer) <= 2),
  );
export type CoreEnvironment = Pick<VeinEnvironment, "read" | "valid"> & {
  seed: (dimension: string, pos: Position, owner: number, face: number) => void;
  dirty: () => void;
};
const chunk = (dimension: string, p: Position) =>
  dimension + ":" + Math.floor(p.x / 16) + "," + Math.floor(p.z / 16);
export class VirtualDecadenceCores {
  private cursor = 0;
  private conversionCursor = 0;
  private chunks = new Map<string, { colony: Colony; front: Front }[]>();
  private tick = 0;
  private storedCores = 0;
  private storedNodes = 0;
  private completed = new Map<string, number>();
  private reach: number = C.maxHorizontalReach;
  get activeChunkCount(): number {
    return this.chunks.size;
  }
  forget(owner: number): void {
    for (const key of this.completed.keys()) if (key.startsWith(owner + ":")) this.completed.delete(key);
    for (const [key, bucket] of this.chunks) {
      const remaining = bucket.filter((entry) => entry.colony.id !== owner);
      if (remaining.length) this.chunks.set(key, remaining);
      else this.chunks.delete(key);
    }
  }
  readonly metrics = {
    advances: 0,
    merges: 0,
    unavailable: 0,
    restarts: 0,
    widthDeferrals: 0,
    storageDeferrals: 0,
  };
  sync(colonies: Iterable<Colony>, tick: number, reach: number = C.maxHorizontalReach): boolean {
    this.tick = tick;
    this.reach = reach;
    this.chunks.clear();
    const all = [...colonies];
    let changed = false;
    this.storedCores = 0;
    this.storedNodes = 0;
    for (const colony of all)
      for (const front of colony.fronts)
        if (front.core) {
          this.storedCores++;
          this.storedNodes += front.core.path.length;
        }
    for (const colony of all) {
      if (colony.paused || colony.dissipating || colony.parked || !colony.anchored) continue;
      for (const front of colony.fronts) {
        if (front.status === "dormant") continue;
        if (front.core?.mergedWith !== undefined) {
          const target = colony.fronts.find((f) => f.id === front.core!.mergedWith);
          if (target?.core && target.status !== "dormant") continue;
          delete front.core.mergedWith;
          changed = true;
        }
        const id = chunk(
            colony.dimension,
            front.core?.pending?.support ??
              front.core?.path[front.core.path.length - 1]?.support ??
              front.pos,
          ),
          bucket = this.chunks.get(id) ?? [];
        bucket.push({ colony, front });
        this.chunks.set(id, bucket);
      }
    }
    return changed;
  }

  step(env: CoreEnvironment, attempts = 1): void {
    const buckets = [...this.chunks.values()];
    for (let count = 0; count < attempts && buckets.length; count++) {
      const index = this.cursor++,
        bucket = buckets[index % buckets.length],
        { colony, front } = bucket[Math.floor(index / buckets.length) % bucket.length];
      if (!env.valid(colony.id)) continue;
      let core = front.core;
      const owned = (node: VeinProofNode): boolean | "defer" => {
        const layer = env.read(colony.dimension, node.layer),
          support = env.read(colony.dimension, node.support);
        if (layer === "defer" || support === "defer") return "defer";
        return (
          typeof layer !== "string" &&
          typeof support !== "string" &&
          support.solid &&
          layer.type === FLESH_VEINS &&
          layer.owner === colony.id &&
          !!(layer.mask & (1 << node.face))
        );
      };
      const at = (layer: Position, preferred: number): VeinProofNode | "defer" | undefined => {
        if (!insideTerritory(colony, layer)) return;
        const cell = env.read(colony.dimension, layer);
        if (cell === "defer") return cell;
        if (
          typeof cell === "string" ||
          cell.solid ||
          (cell.owner && cell.owner !== colony.id) ||
          (isSurfaceLayer(cell.type) && cell.owner !== colony.id) ||
          (!cell.replaceable &&
            cell.type !== "minecraft:air" &&
            !/^minecraft:(?:flowing_)?water$/.test(cell.type) &&
            !isSurfaceLayer(cell.type))
        )
          return;
        for (const face of [preferred, ...[0, 1, 2, 3, 4, 5].filter((i) => i !== preferred)]) {
          const support = veinOffset(layer, face),
            block = env.read(colony.dimension, support);
          if (block === "defer") return block;
          if (
            typeof block !== "string" &&
            block.solid &&
            (block.terrain || block.corrupted) &&
            (!block.owner || block.owner === colony.id)
          )
            return { layer, support, face };
        }
      };
      if (!core) {
        if (this.storedCores >= 192 || this.storedNodes >= 1024) {
          this.metrics.storageDeferrals++;
          continue;
        }
        const anchor = front.realized ?? front.pos;
        for (let face = 0; face < 6; face++) {
          const node = at(veinOffset(anchor, face ^ 1), face);
          if (node === "defer") break;
          if (!node || distance(node.support, anchor)) continue;
          const ground = env.read(colony.dimension, anchor);
          if (typeof ground === "string" || ground.owner !== colony.id) continue;
          core = {
            path: [node],
            heading: { ...front.heading },
            born: this.tick,
            last: this.tick,
            retry: 0,
            steps: 0,
          };
          const tangents = VEIN_OFFSETS.filter((_, i) => i >> 1 !== face >> 1).sort(
            (a, b) => Math.abs(a.y) - Math.abs(b.y),
          );
          if (!tangents.some((p) => distance(p, core!.heading) === 0)) core.heading = { ...tangents[0] };
          front.core = core;
          this.storedCores++;
          this.storedNodes++;
          env.dirty();
          break;
        }
        if (!core) continue;
      }
      if (this.tick < core.retry) continue;
      if (colony.territory && core.steps >= Math.floor(48 * colony.territory.growth)) {
        front.status = "dormant";
        env.dirty();
        continue;
      }
      if (core.mergedWith !== undefined) {
        const other = colony.fronts.find((f) => f.id === core!.mergedWith);
        if (other?.core && other.status !== "dormant") {
          core.retry = this.tick + 20;
          continue;
        }
        delete core.mergedWith;
        env.dirty();
      }
      let invalid = false,
        unavailable = false,
        lastCorrupted = -1;
      for (let i = 0; i < core.path.length; i++) {
        const n = core.path[i],
          ground = env.read(colony.dimension, n.support);
        if (ground === "defer") {
          unavailable = true;
          break;
        }
        if (typeof ground !== "string" && ground.corrupted && ground.owner === colony.id) {
          lastCorrupted = i;
          continue;
        }
        const valid = owned(n);
        if (valid === "defer") {
          unavailable = true;
          break;
        }
        if (!valid) {
          invalid = true;
          break;
        }
      }
      if (unavailable) {
        core.wait ??= this.tick;
        core.retry = this.tick + 20;
        this.metrics.unavailable++;
        env.dirty();
        continue;
      }
      if (invalid) {
        this.storedCores--;
        this.storedNodes -= core.path.length;
        delete front.core;
        delete front.completedAnchor;
        this.metrics.restarts++;
        env.dirty();
        continue;
      }
      delete core.wait;
      if (lastCorrupted > 0) {
        core.path.splice(0, lastCorrupted);
        this.storedNodes -= lastCorrupted;
        env.dirty();
      }
      if (core.path.length >= 25 || this.storedNodes >= 1024) {
        core.retry = this.tick + 20;
        continue;
      }
      const tip = core.path[core.path.length - 1];
      let next = core.pending;
      if (!next) {
        let attachment: { node: VeinProofNode; heading: Position } | undefined;
        const turns = VEIN_OFFSETS.filter(
            (p, i) =>
              i >> 1 !== tip.face >> 1 &&
              distance(p, { x: -core!.heading.x, y: -core!.heading.y, z: -core!.heading.z }) > 0,
          ),
          hash = corruptionHash(
            tip.support.x,
            tip.support.y,
            tip.support.z,
            colony.id + front.id + core.steps,
          ),
          phase = ((corruptionHash(front.id, 0, colony.id) % 1024) / 1024) * Math.PI * 2,
          angle =
            Math.atan2(front.heading.z, front.heading.x) +
            1.6 * Math.sin(core.steps / 4 + phase) +
            0.7 * Math.sin(core.steps / 9 + phase),
          dx = Math.cos(angle),
          dz = Math.sin(angle),
          diagonal =
            hash % 100 < (100 * Math.abs(dx)) / (Math.abs(dx) + Math.abs(dz))
              ? { x: Math.sign(dx), y: 0, z: 0 }
              : { x: 0, y: 0, z: Math.sign(dz) },
          heading =
            diagonal.x * core.heading.x + diagonal.z * core.heading.z < 0
              ? (turns.find((p) => !p.y && p.x * core!.heading.x + p.z * core!.heading.z === 0) ??
                core.heading)
              : diagonal,
          headings = core.heading.y
            ? [core.heading, ...turns]
            : core.steps >= 4 && tip.face < 2
              ? [heading, core.heading, ...turns]
              : hash % 7 === 0
                ? [turns[hash % turns.length], core.heading, ...turns]
                : [core.heading, ...turns];
        if (!core.heading.y) headings.sort((a, b) => Math.abs(a.y) - Math.abs(b.y));
        for (const heading of headings) {
          const layer = {
            x: tip.layer.x + heading.x,
            y: tip.layer.y + heading.y,
            z: tip.layer.z + heading.z,
          };
          const direction = VEIN_OFFSETS.findIndex((p) => distance(p, heading) === 0),
            candidates: [Position, number][] = [
              [layer, tip.face],
              [veinOffset(layer, tip.face), direction ^ 1],
              [veinOffset(layer, tip.face ^ 1), direction ^ 1],
              [tip.layer, direction],
            ];
          for (const [point, face] of candidates) {
            const node = at(point, face);
            if (node === "defer") {
              unavailable = true;
              break;
            }
            if (
              !node ||
              !insideTerritory(colony, node.support) ||
              !insideTerritory(colony, node.layer) ||
              Math.hypot(node.support.x - colony.origin.x, node.support.z - colony.origin.z) > this.reach ||
              core.path.some(
                (p) => distance(p.support, node.support) === 0 && (p !== tip || p.face === node.face),
              )
            )
              continue;
            if (distance(node.layer, tip.layer) > 1 && node.face >> 1 === tip.face >> 1) continue;
            const nextHeading =
              node.face === tip.face
                ? { ...heading }
                : { ...VEIN_OFFSETS[distance(node.layer, tip.layer) === 0 ? tip.face ^ 1 : tip.face] };
            if (distance(node.support, tip.support) === 0) {
              if (heading === headings[0] && node.face !== tip.face) {
                next = node;
                core.heading = nextHeading;
                break;
              }
              attachment ??= { node, heading: nextHeading };
              continue;
            }
            next = node;
            core.heading = nextHeading;
            break;
          }
          if (next || unavailable) break;
        }
        if (!next && !unavailable && attachment) {
          next = attachment.node;
          core.heading = attachment.heading;
        }
        if (!next) {
          core.wait ??= this.tick;
          core.retry = this.tick + 20;
          if (unavailable) this.metrics.unavailable++;
          else if (colony.territory && ++front.failures >= C.maxFailures) {
            front.status = "dormant";
            env.dirty();
          }
          continue;
        }
        core.pending = next;
        env.dirty();
      }
      const valid = owned(next);
      if (valid !== true) {
        if (valid === "defer") {
          core.wait ??= this.tick;
          core.retry = this.tick + 20;
          this.metrics.unavailable++;
        } else env.seed(colony.dimension, next.support, colony.id, next.face);
        continue;
      }
      const side = VEIN_OFFSETS.find(
        (p, i) =>
          i >> 1 !== next!.face >> 1 &&
          p.x * core!.heading.x + p.y * core!.heading.y + p.z * core!.heading.z === 0,
      )!;
      let widthReady = true;
      for (const sign of [-4, -3, -2, -1, 1, 2, 3, 4].filter(
        (sign) => Math.abs(sign) <= Math.ceil(colony.territory?.growth ?? 1),
      )) {
        const layer = {
            x: next.layer.x + side.x * sign,
            y: next.layer.y + side.y * sign,
            z: next.layer.z + side.z * sign,
          },
          wing = at(layer, next.face);
        if (wing === "defer") {
          widthReady = false;
          core.wait ??= this.tick;
          continue;
        }
        if (!wing) continue;
        const ready = owned(wing);
        if (ready !== true) {
          widthReady = false;
          if (ready !== "defer") env.seed(colony.dimension, wing.support, colony.id, wing.face);
        }
      }
      if (!widthReady) {
        this.metrics.widthDeferrals++;
        continue;
      }
      const mergeKey =
          colony.id +
          ":" +
          colony.dimension +
          ":" +
          next.support.x +
          "," +
          next.support.y +
          "," +
          next.support.z,
        other = this.completed.get(mergeKey);
      if (
        other !== undefined &&
        other !== front.id &&
        colony.fronts.some((f) => f.id === other && f.core && f.status !== "dormant")
      ) {
        if (other < front.id) core.mergedWith = other;
        else {
          const merged = colony.fronts.find((f) => f.id === other);
          if (merged?.core) {
            merged.core.mergedWith = front.id;
            delete merged.core.pending;
            delete merged.core.wait;
          }
        }
        this.metrics.merges++;
      } else {
        if (this.completed.size >= 512) this.completed.delete(this.completed.keys().next().value!);
        this.completed.set(mergeKey, front.id);
      }
      core.path.push(next);
      this.storedNodes++;
      delete core.pending;
      delete core.wait;
      core.steps++;
      core.last = this.tick;
      core.retry = this.tick + 2;
      this.metrics.advances++;
      env.dirty();
    }
  }
  commit(
    read: VeinEnvironment["read"],
    convert: (colony: Colony, pos: Position) => ConversionResult,
    attempts = 2,
  ): boolean {
    const buckets = [...this.chunks.values()];
    let progress = false;
    for (let count = 0; count < attempts && buckets.length; count++) {
      const index = this.conversionCursor++,
        bucket = buckets[index % buckets.length],
        { colony, front } = bucket[Math.floor(index / buckets.length) % bucket.length],
        core = front.core;
      if (!core || core.path.length < 6 || colony.energy < 1) continue;
      for (const node of core.path.slice(1, -4)) {
        if (
          !insideTerritory(colony, node.support) ||
          Math.hypot(node.support.x - colony.origin.x, node.support.z - colony.origin.z) > this.reach
        )
          break;
        const cell = read(colony.dimension, node.support);
        if (cell === "defer") break;
        if (typeof cell === "string" || (cell.owner && cell.owner !== colony.id)) break;
        if (cell.corrupted) continue;
        const result = convert(colony, node.support);
        if (result === "converted") progress = true;
        break;
      }
    }
    return progress;
  }
  diagnostics() {
    const entries = [...this.chunks.values()].flat(),
      cores = entries.map(({ front }) => front.core).filter((c): c is VirtualCore => !!c),
      pending = entries.filter(({ front }) => front.core?.pending);
    return {
      configuredReach: this.reach,
      storedCores: this.storedCores,
      storedPathNodes: this.storedNodes,
      pathNodeCapacity: 1024,
      activeCores: cores.length,
      activeChunks: this.chunks.size,
      pendingChunks: new Set(
        pending.map(({ colony, front }) => chunk(colony.dimension, front.core!.pending!.support)),
      ).size,
      waitingCores: cores.filter((c) => c.wait !== undefined).length,
      oldestJobAge: Math.max(0, ...cores.map((c) => this.tick - (c.wait ?? c.last))),
      pendingJobs: pending.length,
      capacity: 192,
      ...this.metrics,
      deferMeasurement: "budget or chunk availability; use observed chunk status to distinguish",
    };
  }
}

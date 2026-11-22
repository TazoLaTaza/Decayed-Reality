import type {Colony} from "./network.js";
import {DECADENCE_NATURAL_SOURCE_IDS} from "./palette.js";
import type {Position} from "./network.js";
import {VEIN_OFFSETS} from "./fleshVeins.js";
export const SOLIDIFIED_DECADENCE = "decayed:solidified_decadence";
export const WITHERED_SHORT_GRASS = "decayed:withered_short_grass";
export const WITHERED_TALL_GRASS = "decayed:withered_tall_grass";
export const isCorruptibleFluid = (type: string): boolean =>
  /^minecraft:(?:flowing_)?(?:water|lava)$/.test(type);
export const vegetationKind = (
  type: string,
  states: Record<string, string | number | boolean>,
): "short" | "tall" | "vine" | "roots" | undefined => {
  if (type === "minecraft:snow_layer") return "roots";
  if (type === "minecraft:vine") return "vine";
  if (
    ["minecraft:tall_grass", "minecraft:large_fern"].includes(type) ||
    (type === "minecraft:double_plant" && ["grass", "fern"].includes(String(states.double_plant_type)))
  )
    return "tall";
  if (
    [
      "minecraft:short_grass",
      "minecraft:fern",
      "minecraft:deadbush",
      "minecraft:dead_bush",
      "minecraft:bush",
      "minecraft:firefly_bush",
      "minecraft:sweet_berry_bush",
      "minecraft:azalea",
      "minecraft:flowering_azalea",
      "minecraft:short_dry_grass",
      "minecraft:tall_dry_grass",
    ].includes(type) ||
    type === "minecraft:tallgrass"
  )
    return "short";
};
export type EcologyCell = { type: string; states: Record<string, string | number | boolean>; owner?: number };
export type EcologyJob = {
  queuedAt?: number;
  retryAt?: number;
  dimension: string;
  pos: Position;
  anchor: Position;
  owner: number;
  depth: number;
  tries: number;
};
export type EcologyEnvironment = {
  bulk?: (jobs: readonly EcologyJob[]) => readonly EcologyJob[];
  read: (dimension: string, pos: Position) => EcologyCell | "defer" | undefined;
  valid: (owner: number) => boolean | "defer";
  convert: (job: EcologyJob, cell: EcologyCell) => "placed" | "blocked" | "defer";
};
export class DecadenceEcology {
  private jobs = new Map<string, EcologyJob>();
  private transferCursor = 0;
  private tick = 0;
  private proofAnchors = new Map<string, Map<string, { pos: Position; owner: number; count: number }>>();
  private track(job: EcologyJob, delta: number): void {
    if (
      job.pos.x !== job.anchor.x ||
      job.pos.z !== job.anchor.z ||
      job.pos.y >= job.anchor.y ||
      job.depth > 2
    )
      return;
    const bucket = job.dimension + ":" + Math.floor(job.anchor.x / 16) + "," + Math.floor(job.anchor.z / 16),
      id = job.owner + ":" + job.anchor.x + "," + job.anchor.y + "," + job.anchor.z,
      entries = this.proofAnchors.get(bucket) ?? new Map(),
      entry = entries.get(id) ?? { pos: job.anchor, owner: job.owner, count: 0 };
    entry.count += delta;
    if (entry.count > 0) entries.set(id, entry);
    else entries.delete(id);
    if (entries.size) this.proofAnchors.set(bucket, entries);
    else this.proofAnchors.delete(bucket);
  }
  retains(dimension: string, pos: Position, owner?: number): boolean {
    for (let x = Math.floor((pos.x - 8) / 16); x <= Math.floor((pos.x + 8) / 16); x++)
      for (let z = Math.floor((pos.z - 8) / 16); z <= Math.floor((pos.z + 8) / 16); z++)
        for (const anchor of this.proofAnchors.get(dimension + ":" + x + "," + z)?.values() ?? [])
          if (
            (owner === undefined || anchor.owner === owner) &&
            Math.abs(anchor.pos.x - pos.x) +
              Math.abs(anchor.pos.y - pos.y) +
              Math.abs(anchor.pos.z - pos.z) <=
              8
          )
            return true;
    return false;
  }
  setTick(tick: number): void {
    this.tick = tick;
  }
  diagnostics() {
    return {
      oldestEcologyJobAge: Math.max(
        0,
        ...[...this.jobs.values()].map((job) => this.tick - (job.queuedAt ?? this.tick)),
      ),
      ecologyCapacity: 96,
    };
  }
  dirty = false;
  get pending(): number {
    return this.jobs.size;
  }
  has(owner: number): boolean {
    for (const job of this.jobs.values()) if (job.owner === owner) return true;
    return false;
  }
  forget(owner: number): void {
    for (const [key, job] of this.jobs)
      if (job.owner === owner) {
        this.jobs.delete(key);
        this.track(job, -1);
        this.dirty = true;
      }
  }
  private enqueue(job: EcologyJob): void {
    job.queuedAt ??= this.tick;
    const key = job.dimension + ":" + job.pos.x + "," + job.pos.y + "," + job.pos.z;
    if (!this.jobs.has(key) && this.jobs.size < 96) {
      this.jobs.set(key, job);
      this.track(job, 1);
      this.dirty = true;
    }
  }
  transfer(colonies: ReadonlyMap<number, Colony>): boolean {
    let changed = false;
    const retained = [...colonies.values()].reduce((n, colony) => n + (colony.parkedEcology?.length ?? 0), 0);
    let parked = retained;
    for (let n = 0; n < 4 && this.jobs.size; n++) {
      const [key, job] = this.jobs.entries().next().value!,
        colony = colonies.get(job.owner);
      this.jobs.delete(key);
      if (colony?.paused && !colony.dissipating && (colony.parkedEcology?.length ?? 0) < 96 && parked < 512) {
        this.track(job, -1);
        (colony.parkedEcology ??= []).push(job);
        parked++;
        changed = true;
        this.dirty = true;
      } else this.jobs.set(key, job);
    }
    const active = [...colonies.values()].filter(
      (colony) => !colony.paused && !colony.dissipating && colony.parkedEcology?.length,
    );
    if (active.length) {
      const colony = active[this.transferCursor++ % active.length],
        counts = new Map<number, number>();
      for (const job of this.jobs.values()) counts.set(job.owner, (counts.get(job.owner) ?? 0) + 1);
      const participants = new Set([
          ...active.map((owner) => owner.id),
          ...[...counts.keys()].filter((id) => {
            const owner = colonies.get(id);
            return owner && !owner.paused && !owner.dissipating;
          }),
        ]),
        share = Math.max(1, Math.floor(96 / participants.size));
      for (let n = 0; n < 4 && colony.parkedEcology!.length; n++) {
        if (this.jobs.size >= 96) {
          const donor = [...this.jobs].find(
            ([, job]) =>
              job.owner !== colony.id &&
              (counts.get(job.owner) ?? 0) > share &&
              colonies.has(job.owner) &&
              (colonies.get(job.owner)?.parkedEcology?.length ?? 0) < 96,
          );
          if (!donor) break;
          const [key, job] = donor,
            owner = colonies.get(job.owner)!;
          this.jobs.delete(key);
          this.track(job, -1);
          (owner.parkedEcology ??= []).push(job);
          counts.set(job.owner, counts.get(job.owner)! - 1);
          this.dirty = true;
        }
        const job = colony.parkedEcology!.shift()!;
        this.enqueue(job);
        counts.set(colony.id, (counts.get(colony.id) ?? 0) + 1);
        changed = true;
      }
      if (!colony.parkedEcology!.length) delete colony.parkedEcology;
    }
    for (const colony of colonies.values())
      if (colony.dissipating && colony.parkedEcology) {
        delete colony.parkedEcology;
        changed = true;
      }
    return changed;
  }
  save(): string {
    const text = JSON.stringify([...this.jobs.values()]);
    if (text.length > 24000) throw new Error("Decadence ecology queue exceeds its save limit");
    return text;
  }
  load(raw: unknown): void {
    if (raw === undefined) return;
    if (typeof raw !== "string" || raw.length > 24000) throw new Error("Malformed Decadence ecology queue");
    const jobs: EcologyJob[] = JSON.parse(raw),
      position = (p: Position) =>
        !!p &&
        [p.x, p.y, p.z].every(Number.isSafeInteger) &&
        Math.abs(p.x) <= 30000000 &&
        Math.abs(p.z) <= 30000000 &&
        p.y >= -2048 &&
        p.y < 2048;
    if (
      !Array.isArray(jobs) ||
      jobs.length > 96 ||
      jobs.some(
        (job) =>
          !job ||
          typeof job.dimension !== "string" ||
          !/^[-a-zA-Z0-9_:.]{1,128}$/.test(job.dimension) ||
          !position(job.pos) ||
          !position(job.anchor) ||
          !Number.isSafeInteger(job.owner) ||
          job.owner < 1 ||
          !Number.isInteger(job.depth) ||
          job.depth < 1 ||
          job.depth > 3 ||
          (job.retryAt !== undefined && (!Number.isSafeInteger(job.retryAt) || job.retryAt < 0)) ||
          (job.queuedAt !== undefined && (!Number.isSafeInteger(job.queuedAt) || job.queuedAt < 0)) ||
          !Number.isInteger(job.tries) ||
          job.tries < 0 ||
          job.tries >= 120 ||
          Math.abs(job.pos.x - job.anchor.x) +
            Math.abs(job.pos.y - job.anchor.y) +
            Math.abs(job.pos.z - job.anchor.z) >
            job.depth,
      )
    )
      throw new Error("Malformed Decadence ecology queue");
    const next = new Map<string, EcologyJob>();
    for (const job of jobs) {
      const key = job.dimension + ":" + job.pos.x + "," + job.pos.y + "," + job.pos.z;
      if (next.has(key)) throw new Error("Duplicate Decadence ecology job");
      next.set(key, job);
    }
    this.jobs = next;
    this.proofAnchors.clear();
    for (const job of next.values()) this.track(job, 1);
    this.dirty = false;
  }
  canSeed(
    dimension: string,
    pos: Position,
    points = VEIN_OFFSETS.map((offset) => ({
      x: pos.x + offset.x,
      y: pos.y + offset.y,
      z: pos.z + offset.z,
    })),
  ): boolean {
    return (
      this.jobs.size +
        points.filter((point) => !this.jobs.has(dimension + ":" + point.x + "," + point.y + "," + point.z))
          .length <=
      96
    );
  }
  seed(
    dimension: string,
    pos: Position,
    owner: number,
    points = VEIN_OFFSETS.map((offset) => ({
      x: pos.x + offset.x,
      y: pos.y + offset.y,
      z: pos.z + offset.z,
    })),
  ): void {
    for (const point of points)
      this.enqueue({ dimension, pos: { ...point }, anchor: { ...pos }, owner, depth: 1, tries: 0 });
  }
  step(env: EcologyEnvironment, fluidDepth = 2): void {
    const candidates = [...this.jobs.values()].filter(
      (job) =>
        job.pos.x === job.anchor.x &&
        job.pos.z === job.anchor.z &&
        job.pos.y < job.anchor.y &&
        job.depth <= 2 &&
        (job.retryAt ?? 0) <= this.tick,
    );
    for (const job of env.bulk?.(candidates) ?? []) {
      const key = job.dimension + ":" + job.pos.x + "," + job.pos.y + "," + job.pos.z;
      if (!this.jobs.delete(key)) continue;
      this.track(job, -1);
      this.dirty = true;
      if (job.depth < 2)
        this.enqueue({
          ...job,
          pos: { ...job.pos, y: job.pos.y - 1 },
          depth: job.depth + 1,
          tries: 0,
          retryAt: this.tick + 1,
        });
    }

    for (let n = 0; n < 4 && this.jobs.size; n++) {
      const [key, job] = this.jobs.entries().next().value!;
      this.jobs.delete(key);
      this.track(job, -1);
      this.dirty = true;
      const valid = env.valid(job.owner);
      if (valid === "defer") {
        this.enqueue(job);
        continue;
      }
      if (!valid) continue;
      if ((job.retryAt ?? 0) > this.tick) {
        this.enqueue(job);
        continue;
      }
      const retry = () => {
          job.tries = Math.min(119, job.tries + 1);
          job.retryAt = this.tick + Math.min(100, 2 + job.tries);
          this.enqueue(job);
        },
        cell = env.read(job.dimension, job.pos);
      if (cell === "defer") {
        retry();
        continue;
      }
      if (!cell) continue;
      const soil =
        DECADENCE_NATURAL_SOURCE_IDS.has(cell.type) &&
        job.pos.x === job.anchor.x &&
        job.pos.z === job.anchor.z &&
        job.pos.y < job.anchor.y &&
        job.depth <= 2;
      if (!soil && !isCorruptibleFluid(cell.type) && !vegetationKind(cell.type, cell.states)) continue;
      if (isCorruptibleFluid(cell.type) && job.depth > fluidDepth) continue;
      const anchor = env.read(job.dimension, job.anchor);
      if (anchor === "defer") {
        retry();
        continue;
      }
      if (!anchor || anchor.owner !== job.owner || anchor.type === SOLIDIFIED_DECADENCE) continue;
      if (isCorruptibleFluid(cell.type) && job.depth < fluidDepth && !this.canSeed(job.dimension, job.pos)) {
        retry();
        continue;
      }
      const result = env.convert(job, cell);
      if (result === "defer") {
        retry();
        continue;
      }
      if (result === "placed" && soil && job.depth < 2)
        this.enqueue({ ...job, pos: { ...job.pos, y: job.pos.y - 1 }, depth: job.depth + 1, tries: 0 });
      if (result === "placed" && isCorruptibleFluid(cell.type) && job.depth < fluidDepth)
        for (const offset of VEIN_OFFSETS)
          this.enqueue({
            ...job,
            pos: { x: job.pos.x + offset.x, y: job.pos.y + offset.y, z: job.pos.z + offset.z },
            depth: job.depth + 1,
            tries: 0,
          });
    }
  }
}
export class DecadenceContactLimits {
  private contacts = new Map<string, { damage: number; impact: number; seen: number }>();
  private particles = 0;
  private tick = -1;
  contact(
    id: string,
    tick: number,
    damageInterval: number,
    impactInterval: number,
  ): { damage: boolean; impact: boolean } {
    const previous = this.contacts.get(id),
      damage = !previous || tick - previous.damage >= damageInterval,
      impact = !previous || tick - previous.impact >= impactInterval;
    this.contacts.delete(id);
    if (this.contacts.size >= 256) this.contacts.delete(this.contacts.keys().next().value!);
    this.contacts.set(id, {
      damage: damage ? tick : previous!.damage,
      impact: impact ? tick : previous!.impact,
      seen: tick,
    });
    return { damage, impact };
  }
  particle(tick: number, limit: number): boolean {
    if (this.tick !== tick) {
      this.tick = tick;
      this.particles = 0;
    }
    return this.particles++ < limit;
  }
  prune(tick: number): void {
    for (const [id, value] of this.contacts) {
      if (tick - value.seen < 1200) break;
      this.contacts.delete(id);
    }
  }
}

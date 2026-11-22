import type {Colony,Position} from "./network.js";
import {distanceSquared} from "./network.js";
import type {CorruptionOwnership} from "./ownership.js";
import {corruptionHash} from "./stamps.js";

export const BLOCK_TENDRIL_KIND = 5,
  BLOCK_TENDRIL_JOURNAL = "decayed:block_tendrils_v1";
export type TendrilPlayer = {
  id: string;
  dimension: string;
  position: Position;
  velocity: Position;
  eligible: boolean;
};
export type TendrilCell = { type: string; air: boolean; owner?: number; kind?: number };
export type TendrilOptions = {
  enabled: boolean;
  pressure: number;
  maxActive: number;
  maxPerColony: number;
  cooldown: number;
  minStrength: number;
  minEnergy: number;
  energyCost: number;
  range: number;
  damage: number;
};
export interface TendrilEnvironment {
  read: (dimension: string, pos: Position) => TendrilCell | "defer";
  placeAir: (
    dimension: string,
    pos: Position,
    owner: number,
    type: string,
    kind: number,
  ) => "placed" | "blocked" | "defer";
  players: () => readonly TendrilPlayer[];
  player?: (id: string) => TendrilPlayer | undefined;
  mature?: (colony: number, node: number) => boolean;
  strike: (playerId: string, dimension: string, origin: Position, tip: Position, damage: number) => boolean;
  sound?: (dimension: string, pos: Position, phase: "emergence" | "growth" | "impact" | "completion") => void;
  save: (value: string) => void;
}
type SavedTendril = {
  colony: number;
  dimension: string;
  origin: Position;
  seed: number;
  target: string;
  started: number;
  phase: "grow" | "hold" | "decay";
  ended: number;
};
type Tendril = SavedTendril & {
  path: Position[];
  slice: number;
  cursor: number;
  cells?: Position[];
  lastTip?: Position;
  placed: number;
};
const GROW_TICKS = 80,
  MAX_CELLS = 80,
  MAX_JOURNAL = 16000;
const flesh = "decayed:hardened_storm_flesh",
  clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const validPosition = (p: Position): boolean =>
  !!p &&
  [p.x, p.y, p.z].every(Number.isFinite) &&
  Math.abs(p.x) <= 30000000 &&
  Math.abs(p.z) <= 30000000 &&
  p.y >= -2048 &&
  p.y < 2048;
const integer = (n: number): boolean => Number.isSafeInteger(n) && n >= 0;
const same = (a: Position, b: Position): boolean => a.x === b.x && a.y === b.y && a.z === b.z;
export const blockTendrilPath = (
  origin: Position,
  target: Position,
  velocity: Position,
  seed: number,
): Position[] => {
  if (!validPosition(origin) || !validPosition(target) || !validPosition(velocity) || !integer(seed))
    throw new Error("Invalid block tendril geometry.");
  const prediction = {
      x: clamp(velocity.x * 10, -2, 2),
      y: clamp(velocity.y * 6, -1, 1),
      z: clamp(velocity.z * 10, -2, 2),
    },
    dx = target.x + prediction.x - origin.x,
    dz = target.z + prediction.z - origin.z,
    length = Math.max(0.01, Math.hypot(dx, dz)),
    reach = Math.min(6, length),
    side = (seed & 1 ? 1 : -1) * 1.2;
  const a = { x: origin.x + 0.5, y: origin.y + 0.5, z: origin.z + 0.5 },
    d = {
      x: a.x + (dx / length) * reach,
      y: clamp(target.y + 0.8 + prediction.y, a.y - 1, a.y + 4),
      z: a.z + (dz / length) * reach,
    };
  const b = { x: a.x - (dz / length) * side, y: a.y + 3.2, z: a.z + (dx / length) * side },
    c = {
      x: d.x - (dx / length) * 1.2 - (dz / length) * side,
      y: Math.max(a.y, d.y) + 3.2,
      z: d.z - (dz / length) * 1.2 + (dx / length) * side,
    },
    path: Position[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48,
      s = 1 - t,
      p = {
        x: Math.floor(s * s * s * a.x + 3 * s * s * t * b.x + 3 * s * t * t * c.x + t * t * t * d.x),
        y: Math.floor(s * s * s * a.y + 3 * s * s * t * b.y + 3 * s * t * t * c.y + t * t * t * d.y),
        z: Math.floor(s * s * s * a.z + 3 * s * s * t * b.z + 3 * s * t * t * c.z + t * t * t * d.z),
      };
    if (!path.length) path.push(p);
    else
      while (!same(path[path.length - 1], p)) {
        const last = path[path.length - 1],
          next = { ...last };
        for (const axis of ["y", "x", "z"] as const)
          if (next[axis] !== p[axis]) {
            next[axis] += Math.sign(p[axis] - next[axis]);
            break;
          }
        path.push(next);
      }
  }
  return path;
};
export const blockTendrilSlice = (path: readonly Position[], index: number): Position[] => {
  const center = path[index],
    previous = path[Math.max(0, index - 1)],
    next = path[Math.min(path.length - 1, index + 1)],
    delta = {
      x: Math.abs(next.x - previous.x),
      y: Math.abs(next.y - previous.y),
      z: Math.abs(next.z - previous.z),
    },
    progress = index / Math.max(1, path.length - 1),
    width = progress < 0.2 ? 3 : progress < 0.75 ? 2 : 1,
    start = -Math.floor(width / 2),
    cells: Position[] = [];
  for (let a = start; a < start + width; a++)
    for (let b = start; b < start + width; b++)
      cells.push(
        delta.y >= Math.max(delta.x, delta.z)
          ? { x: center.x + a, y: center.y, z: center.z + b }
          : delta.x >= delta.z
            ? { x: center.x, y: center.y + a, z: center.z + b }
            : { x: center.x + a, y: center.y + b, z: center.z },
      );
  return cells.sort((a, b) => distanceSquared(a, center) - distanceSquared(b, center));
};

export class DecadenceBlockTendrils {
  private jobs: Tendril[] = [];
  private completed = new Map<number, number>();
  private cooldowns = new Map<number, number>();
  private cursor = 0;
  private colonyCursor = 0;
  private nodeCursors = new Map<number, number>();
  private nextScan = 0;
  private retryAt = 0;
  private journalInvalid = false;
  blocked = false;
  constructor(private readonly ownership: CorruptionOwnership) {}
  snapshot = (): string =>
    JSON.stringify({
      version: 2,
      completed: [...this.completed],
      cooldowns: [...this.cooldowns],
      jobs: this.jobs.map(({ colony, dimension, origin, seed, target, started, phase, ended }) => ({
        colony,
        dimension,
        origin,
        seed,
        target,
        started,
        phase,
        ended,
      })),
    });
  load = (raw: unknown, tick: number): void => {
    try {
      const data =
        raw === undefined
          ? { version: 1, cooldowns: [], jobs: [] }
          : typeof raw === "string" && raw.length <= MAX_JOURNAL
            ? JSON.parse(raw)
            : null;
      if (
        !data ||
        ![1, 2].includes(data.version) ||
        !Array.isArray(data.cooldowns) ||
        data.cooldowns.length > 16 ||
        !Array.isArray(data.jobs) ||
        data.jobs.length > 16
      )
        throw new Error("Malformed block tendril journal.");
      const cooldowns = new Map<number, number>(),
        jobs: Tendril[] = [],
        seen = new Set<number>();
      for (const entry of data.cooldowns) {
        if (
          !Array.isArray(entry) ||
          entry.length !== 2 ||
          !integer(entry[0]) ||
          entry[0] < 1 ||
          !integer(entry[1]) ||
          cooldowns.has(entry[0])
        )
          throw new Error("Malformed block tendril cooldown.");
        cooldowns.set(entry[0], entry[1]);
      }
      for (const saved of data.jobs as SavedTendril[]) {
        if (
          !integer(saved.colony) ||
          saved.colony < 1 ||
          seen.has(saved.colony) ||
          typeof saved.dimension !== "string" ||
          !/^[a-zA-Z0-9_:.-]{1,128}$/.test(saved.dimension) ||
          !validPosition(saved.origin) ||
          !integer(saved.seed) ||
          typeof saved.target !== "string" ||
          saved.target.length > 128 ||
          !integer(saved.started) ||
          !integer(saved.ended) ||
          !["grow", "hold", "decay"].includes(saved.phase)
        )
          throw new Error("Malformed block tendril job.");
        seen.add(saved.colony);
        cooldowns.set(saved.colony, Math.max(cooldowns.get(saved.colony) ?? 0, tick + 400));
      }
      for (const job of jobs) cooldowns.set(job.colony, Math.max(cooldowns.get(job.colony) ?? 0, tick + 400));
      const completed = new Map<number, number>();
      for (const entry of data.completed ?? []) {
        if (
          !Array.isArray(entry) ||
          entry.length !== 2 ||
          !integer(entry[0]) ||
          entry[0] < 1 ||
          !integer(entry[1]) ||
          completed.has(entry[0]) ||
          completed.size >= 16
        )
          throw new Error("Malformed completed tendril ownership.");
        completed.set(entry[0], entry[1]);
      }
      for (const saved of data.jobs) completed.set(saved.colony, (completed.get(saved.colony) ?? 0) + 1);
      this.completed = completed;
      this.jobs = jobs;
      this.cooldowns = cooldowns;
      this.nodeCursors.clear();
      this.blocked = false;
      this.journalInvalid = false;
    } catch (error) {
      this.blocked = true;
      this.journalInvalid = true;
      throw error;
    }
  };
  private persist = (env: TendrilEnvironment, tick: number): void => {
    try {
      env.save(this.snapshot());
      this.blocked = false;
    } catch (error) {
      this.blocked = true;
      this.retryAt = tick + 20;
      throw error;
    }
  };
  hasWork = (): boolean => this.jobs.length > 0;
  forget = (id: number, env: TendrilEnvironment, tick: number): void => {
    if (this.journalInvalid) throw Error("Block tendril journal is invalid; expiration deferred.");
    const changed =
      this.jobs.some((job) => job.colony === id) || this.completed.has(id) || this.cooldowns.has(id);
    this.jobs = this.jobs.filter((job) => job.colony !== id);
    this.completed.delete(id);
    this.cooldowns.delete(id);
    this.nodeCursors.delete(id);
    if (changed || this.blocked) this.persist(env, tick);
  };
  diagnostics = () => ({
    activeTendrils: this.jobs.filter((j) => j.phase === "grow").length,
    tendrilJobs: this.jobs.length,
    completedPersistentTendrils: [...this.completed.values()].reduce((a, b) => a + b, 0),
    tendrilPlaced: this.jobs.reduce((n, j) => n + j.placed, 0),
    tendrilJournalBytes: this.snapshot().length,
    tendrilSaveBlocked: this.blocked,
  });
  private stop = (job: Tendril, tick: number, env: TendrilEnvironment): void => {
    const index = this.jobs.indexOf(job);
    if (index < 0) return;
    this.jobs.splice(index, 1);
    this.completed.set(job.colony, (this.completed.get(job.colony) ?? 0) + 1);
    env.sound?.(job.dimension, job.lastTip ?? job.origin, "completion");
    this.persist(env, tick);
  };
  private acquire = (
    tick: number,
    colonies: readonly Colony[],
    players: readonly TendrilPlayer[],
    env: TendrilEnvironment,
    options: TendrilOptions,
  ): void => {
    if (
      tick < this.nextScan ||
      this.jobs.length >= clamp(Math.floor(options.maxActive), 0, 3) ||
      options.maxPerColony < 1
    )
      return;
    this.nextScan = tick + 20;
    for (let visited = 0; visited < Math.min(4, colonies.length); visited++) {
      const colony = colonies[this.colonyCursor++ % colonies.length];
      if (
        colony.paused ||
        colony.dissipating ||
        !colony.anchored ||
        colony.energy < Math.max(options.minEnergy, options.energyCost) ||
        (this.cooldowns.get(colony.id) ?? 0) > tick ||
        this.jobs.some((j) => j.colony === colony.id)
      )
        continue;
      for (let count = 0; count < Math.min(8, colony.nodes.length); count++) {
        const cursor = this.nodeCursors.get(colony.id) ?? 0,
          node = colony.nodes[cursor % colony.nodes.length];
        this.nodeCursors.set(colony.id, (cursor + 1) % colony.nodes.length);
        if (
          node.dormant ||
          node.strength < options.minStrength ||
          (env.mature && !env.mature(colony.id, node.id))
        )
          continue;
        const target = players.find(
          (p) =>
            p.eligible &&
            p.dimension === colony.dimension &&
            validPosition(p.position) &&
            validPosition(p.velocity) &&
            Math.hypot(p.position.x - node.pos.x, p.position.z - node.pos.z) >= 2.5 &&
            distanceSquared(p.position, node.pos) <= clamp(options.range, 2, 16) ** 2,
        );
        if (!target) continue;
        const ground = env.read(colony.dimension, node.pos);
        if (ground === "defer") return;
        if (ground.air || ground.owner !== colony.id || ground.kind === BLOCK_TENDRIL_KIND) continue;
        const origin = { x: node.pos.x, y: node.pos.y + 1, z: node.pos.z },
          seed = corruptionHash(origin.x, origin.y, origin.z, colony.id),
          path = blockTendrilPath(origin, target.position, target.velocity, seed);
        let blocked = false;
        for (const pos of blockTendrilSlice(path, 0)) {
          const cell = env.read(colony.dimension, pos);
          if (cell === "defer") return;
          if (!cell.air) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        const job: Tendril = {
          colony: colony.id,
          dimension: colony.dimension,
          origin,
          seed,
          target: target.id,
          started: tick,
          phase: "grow",
          ended: 0,
          path,
          slice: 0,
          cursor: 0,
          placed: 0,
        };
        const energy = colony.energy,
          previousCooldown = this.cooldowns.get(colony.id);
        this.jobs.push(job);
        this.cooldowns.set(colony.id, tick + clamp(options.cooldown, 100, 12000));
        colony.energy = Math.max(0, colony.energy - options.energyCost);
        try {
          this.persist(env, tick);
        } catch (error) {
          this.jobs.splice(this.jobs.indexOf(job), 1);
          if (previousCooldown === undefined) this.cooldowns.delete(colony.id);
          else this.cooldowns.set(colony.id, previousCooldown);
          colony.energy = energy;
          throw error;
        }
        env.sound?.(job.dimension, job.origin, "emergence");
        return;
      }
    }
  };
  step = (
    tick: number,
    colonySource: Iterable<Colony>,
    env: TendrilEnvironment,
    options: TendrilOptions,
  ): void => {
    if (!integer(tick)) throw new Error("Invalid block tendril tick.");
    if (this.journalInvalid) return;
    if (this.blocked) {
      if (tick >= this.retryAt) this.persist(env, tick);
      return;
    }
    const setting = (n: number, fallback: number, min: number, max: number) =>
      Number.isFinite(n) ? clamp(n, min, max) : fallback;
    options = {
      ...options,
      maxActive: Math.floor(setting(options.maxActive, 2, 0, 3)),
      maxPerColony: setting(options.maxPerColony, 1, 0, 1),
      cooldown: setting(options.cooldown, 400, 100, 12000),
      minStrength: setting(options.minStrength, 2, 1, 8),
      minEnergy: setting(options.minEnergy, 100, 0, 8192),
      energyCost: setting(options.energyCost, 40, 0, 8192),
      range: setting(options.range, 8, 2, 16),
      damage: setting(options.damage, 6, 0, 20),
      pressure: setting(options.pressure, 3, 0, 3),
    };
    const colonies = [...colonySource];
    for (const id of this.completed.keys()) if (!colonies.some((c) => c.id === id)) this.completed.delete(id);
    for (const id of this.cooldowns.keys()) if (!colonies.some((c) => c.id === id)) this.cooldowns.delete(id);
    for (const id of this.nodeCursors.keys())
      if (!colonies.some((c) => c.id === id)) this.nodeCursors.delete(id);
    const canGrow = options.enabled && options.pressure < 2,
      candidates = canGrow ? env.players().slice(0, 4) : [],
      players = [...candidates];
    if (canGrow && env.player)
      for (const job of this.jobs)
        if (job.phase === "grow" && !players.some((p) => p.id === job.target)) {
          const target = env.player(job.target);
          if (target) players.push(target);
        }
    for (const job of [...this.jobs]) {
      const colony = colonies.find((c) => c.id === job.colony);
      if (
        job.phase === "grow" &&
        (tick - job.started >= GROW_TICKS ||
          !canGrow ||
          !colony ||
          colony.paused ||
          colony.dissipating ||
          !players.some((p) => p.id === job.target && p.eligible && p.dimension === job.dimension))
      )
        this.stop(job, tick, env);
    }
    if (canGrow) this.acquire(tick, colonies, candidates, env, options);
    if (options.pressure >= 3 || !this.jobs.length) return;
    const growing = this.jobs.filter((j) => j.phase === "grow"),
      pool = growing.length ? growing : this.jobs,
      job = pool[this.cursor++ % pool.length];
    if (job.slice >= job.path.length || job.placed >= MAX_CELLS) {
      this.stop(job, tick, env);
      return;
    }
    if (tick - job.started < Math.floor((job.slice / job.path.length) * GROW_TICKS)) return;
    const cells = job.cells ?? (job.cells = blockTendrilSlice(job.path, job.slice));
    for (const pos of cells) {
      const cell = env.read(job.dimension, pos);
      if (cell === "defer") return;
      if (
        !cell.air &&
        !(cell.owner === job.colony && cell.kind === BLOCK_TENDRIL_KIND && cell.type === flesh)
      ) {
        this.stop(job, tick, env);
        return;
      }
    }
    while (job.cursor < cells.length) {
      const pos = cells[job.cursor],
        cell = env.read(job.dimension, pos);
      if (cell === "defer") return;
      if (cell.owner === job.colony && cell.kind === BLOCK_TENDRIL_KIND && cell.type === flesh) {
        job.cursor++;
        continue;
      }
      const result = env.placeAir(job.dimension, pos, job.colony, flesh, BLOCK_TENDRIL_KIND);
      if (result === "defer") return;
      if (result === "blocked") {
        this.stop(job, tick, env);
        return;
      }
      job.cursor++;
      job.placed++;
      if (job.placed === 1 || job.placed % 16 === 0) env.sound?.(job.dimension, pos, "growth");
      job.lastTip = { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 };
      const target = players.find((p) => p.id === job.target);
      if (
        target &&
        distanceSquared(
          { x: target.position.x, y: target.position.y + 0.9, z: target.position.z },
          job.lastTip,
        ) <=
          1.2 ** 2 &&
        env.strike(target.id, job.dimension, job.origin, job.lastTip, options.damage)
      ) {
        env.sound?.(job.dimension, job.lastTip, "impact");
        this.stop(job, tick, env);
        return;
      }
      break;
    }
    if (job.cursor >= cells.length) {
      job.slice++;
      job.cursor = 0;
      job.cells = undefined;
    }
  };
}

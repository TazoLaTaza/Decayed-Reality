import {DecadenceEcology} from "./ecology.js";
import type {EcologyJob} from "./ecology.js";
import {insideTerritory,provenance,sameTerritoryOrigin,validProvenance} from "./provenance.js";
import type {Provenance} from "./provenance.js";
import {DECADENCE_CONFIG as C} from "./config.js";
import {corruptionHash,stampArea,stampOffset} from "./stamps.js";
import type {CorruptionStamp,PatchWait} from "./stamps.js";
import {validVirtualCore} from "./cores.js";
import type {VirtualCore} from "./cores.js";
import {validCorruptionEpoch} from "./director.js";
import type {CorruptionEpoch} from "./director.js";
import {DECADENCE_VEGETATION} from "./vegetation.js";
export type Position = { x: number; y: number; z: number };
export type FrontStatus = "active" | "queued" | "unloaded" | "dormant";
export type NetworkNode = {
  id: number;
  pos: Position;
  parent: number;
  cost: number;
  strength: number;
  dormant: boolean;
  links: number[];
  widened: number;
  pulse?: boolean;
  pendingJunction?: boolean;
  mature?: boolean;
};
export type Front = {
  id: number;
  pos: Position;
  previous: Position;
  node: number;
  cost: number;
  heading: Position;
  status: FrontStatus;
  failures: number;
  steps: number;
  nextTick: number;
  surfaceTravel?: number;
  terrain?: Terrain;
  target?: Position;
  planned?: Position;
  realized?: Position;
  launch?: Position;
  bearing?: Position;
  core?: VirtualCore;
  completedAnchor?: Position;
};
export type ResourceSignal = { pos: Position; value: number; expires: number; kind: "death" | "prey" | "xp" };
export type MemoryCell = {
  key: string;
  seen: number;
  value: number;
  state: "explored" | "rich" | "depleted" | "dead" | "reinforced" | "dormant";
};
export type Colony = Provenance & {
  inactiveSince?: number;
  expired?: true;
  parkedEcology?: EcologyJob[];
  outbreakStarter?: true;
  outbreakSuspended?: true;
  automatic?: CorruptionEpoch;
  id: number;
  dimension: string;
  origin: Position;
  energy: number;
  paused: boolean;
  seed: number;
  nextId: number;
  nodes: NetworkNode[];
  fronts: Front[];
  signals: ResourceSignal[];
  memory: MemoryCell[];
  anchored?: boolean;
  bootstrapCursor?: number;
  bootstrapNextTick?: number;
  starterMass?: boolean;
  dissipating?: boolean;
  surgeUntil?: number;
  macro?: boolean;
  parked?: { jobs: ConversionJob[]; stamps: CorruptionStamp[] };
};
export type ConversionJob = {
  queuedAt?: number;
  colony: number;
  front: number;
  pos: Position;
  kind: "grow" | "widen";
  node: number;
  terrain?: Terrain;
  massCenter?: Position;
};
export type VegetationJob = {
  dimension: string;
  pos: Position;
  strength: number;
  colony: number;
  heading: Position;
  kind?: string;
  flora: boolean;
  rootIndex?: number;
  mushroom?: string;
};
export type Terrain = "surface" | "top" | "side" | "ceiling" | "interior";
export const isDecadenceTerrain = (sample: Sample): sample is Terrain =>
  ["surface", "top", "side", "ceiling", "interior"].includes(sample);
export const isDecadenceExposed = (sample: Sample): boolean =>
  ["surface", "top", "side", "ceiling"].includes(sample);
export type Sample = Terrain | "obstacle" | "unloaded" | "budget";
export type ConversionResult = "converted" | "existing" | "blocked" | "unloaded" | "budget" | "deferred";
export type DecadenceWork =
  | "forward"
  | "fill"
  | "widening"
  | "underground"
  | "relief"
  | "decoration"
  | "tendril";
export interface DecadenceEnvironment {
  node?: (colony: Colony, stamp: CorruptionStamp) => "ready" | "defer" | "blocked";
  deferral?: () => PatchWait;
  settings?: () => { speed: number; fronts: number; width: number; reach: number };
  sample: (dimension: string, pos: Position) => Sample;
  convert: (
    dimension: string,
    pos: Position,
    colony?: number,
    kind?: number,
    work?: DecadenceWork,
    lead?: Position,
  ) => ConversionResult;
  nearPlayer: (dimension: string, pos: Position) => boolean;
  enabled: () => boolean;
  anchor?: (
    dimension: string,
    origin: Position,
    cursor: number,
  ) => { pos?: Position; cursor: number; done: boolean };
  decorate?: (
    dimension: string,
    pos: Position,
    strength: number,
    colony?: number,
    heading?: Position,
    kind?: string,
  ) => void;
  infected?: (dimension: string, pos: Position) => boolean | "budget" | "unloaded";
  surface?: (
    dimension: string,
    pos: Position,
  ) => { pos: Position; terrain: Terrain } | "blocked" | "budget" | "unloaded";
}
export type NetworkSave = {
  ecologyState?: string;
  version: 1 | 2;
  ordering?: 2;
  nextColony: number;
  colonies: Colony[];
  jobs: ConversionJob[];
  stamps?: CorruptionStamp[];
  vegetation?: VegetationJob[];
  cursors?: number[];
};
const directions: Position[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  ...[-1, 1].flatMap((a) =>
    [-1, 1].flatMap((b) => [
      { x: a, y: b, z: 0 },
      { x: a, y: 0, z: b },
      { x: 0, y: a, z: b },
    ]),
  ),
];
const growthDirections = [...directions].sort((a, b) => Math.abs(a.y) - Math.abs(b.y));
export const distanceSquared = (a: Position, b: Position): number =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const add = (a: Position, b: Position): Position => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const cell = (p: Position): string =>
  `${Math.floor(p.x / C.memoryCellSize)},${Math.floor(p.y / C.memoryCellSize)},${Math.floor(p.z / C.memoryCellSize)}`;
const finitePosition = (p: unknown): p is Position =>
  !!p &&
  typeof p === "object" &&
  ["x", "y", "z"].every(
    (k) =>
      Number.isInteger((p as Record<string, unknown>)[k]) &&
      Math.abs(Number((p as Record<string, unknown>)[k])) <= 30000000,
  );
const natural = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
export class DecadenceNetwork {
  ecologyState?: string;
  private speed = 1;
  private tickNumber = 0;
  private activeLimit: number = C.maxActiveFronts;
  private width = 1;
  private reach: number = C.maxHorizontalReach;
  readonly colonies = new Map<number, Colony>();
  readonly jobs: ConversionJob[] = [];
  readonly stamps: CorruptionStamp[] = [];
  readonly vegetation: VegetationJob[] = [];
  readonly metrics = {
    lastSuccessfulOutwardExpansion: 0,
    maximumOutwardDistance: 0,
    converted: 0,
    mobsConsumed: 0,
    xpEstimated: 0,
    xpConsumed: 0,
    reinforcements: 0,
    pruned: 0,
    merged: 0,
    queueRefusals: 0,
    resourceRefusals: 0,
    surfaceConversions: 0,
    interiorConversions: 0,
    surfaceBranches: 0,
    interiorBranches: 0,
    surfaceWidening: 0,
    interiorWidening: 0,
    surfaceFill: 0,
    gapBridges: 0,
    completedFields: 0,
    patches: 0,
    maxPatchSize: 0,
  };
  dirty = false;
  readonly patches = new Map<
    string,
    { terrain: Terrain; center: Position; cells: Set<string>; min: Position; max: Position }
  >();
  patchDiagnostics = () => ({
    activePatches: this.stamps.filter(
      (s) => s.detailCursor === undefined && s.kind !== "vein" && !this.colonies.get(s.colony)?.paused,
    ).length,
    pausedPatches: this.stamps.filter((s) => this.colonies.get(s.colony)?.paused).length,
    blockedPatches: this.stamps.filter((s) => s.waiting).length,
    completedPatches: this.metrics.completedFields,
    patches: this.stamps.map((s) => ({
      colony: s.colony,
      route: s.route,
      lastConversion: s.lastConversion,
      stage:
        s.detailCursor !== undefined
          ? "details"
          : s.kind === "vein"
            ? "planning"
            : s.waiting === "veins" || s.waiting === "prerequisites"
              ? "invasion"
              : "conversion",
      reason: s.waiting,
      cursor: s.cursor,
      candidates: stampArea(s),
      retryCandidates: s.pending?.length ?? 0,
      age: this.tickNumber - (s.queuedAt ?? this.tickNumber),
      sinceAdvance: this.tickNumber - (s.lastAdvance ?? s.queuedAt ?? this.tickNumber),
      center: s.center,
      width: s.width,
    })),
  });
  massDiagnostics = () => {
    const patches = [...this.patches.values()],
      width = (p: (typeof patches)[number]) => {
        const spans = [p.max.x - p.min.x + 1, p.max.y - p.min.y + 1, p.max.z - p.min.z + 1].sort(
          (a, b) => b - a,
        );
        return spans[1];
      };
    return {
      surfaceMassDebt: this.jobs.filter((j) => j.kind === "widen" && j.massCenter).length,
      averagePatchWidth: patches.length ? patches.reduce((n, p) => n + width(p), 0) / patches.length : 0,
      patchMeasurement: "bounded last 64 patches; width is second largest converted bounding span",
      trackedPatches: patches.length,
    };
  };
  fieldDiagnostics = () => {
    const fields = this.stamps.filter((s) => s.kind === "field"),
      fronts = [...this.colonies.values()].flatMap((c) => c.fronts),
      backlog = (kind: string) =>
        this.stamps.filter((s) => s.kind === kind).reduce((n, s) => n + stampArea(s) - s.cursor, 0);
    return {
      oldestTerrainJobAge: Math.max(
        0,
        ...[...this.jobs, ...this.stamps].map((job) => this.tickNumber - (job.queuedAt ?? this.tickNumber)),
      ),
      terrainJobCapacity: C.maxJobs,
      terrainStampCapacity: C.maxStamps,
      plannedSurfaceMassWidth: fields.length ? fields.reduce((n, s) => n + s.width, 0) / fields.length : 0,
      surfaceMassDebt: fields.length,
      massCandidateDebt: fields.reduce((n, s) => n + stampArea(s) - s.cursor, 0),
      maximumMassDistance: Math.max(
        0,
        ...fronts
          .filter((f) => f.realized)
          .map((f) => Math.hypot(f.pos.x - f.realized!.x, f.pos.z - f.realized!.z)),
      ),
      workBacklog: {
        forward: backlog("vein"),
        fill: backlog("gap") + backlog("starter") + backlog("feeding") + backlog("junction"),
        widening: backlog("field"),
        underground: this.jobs.filter((j) => j.terrain === "interior").length,
      },
      stampCommitments:
        this.stamps.length + this.stamps.filter((s) => s.kind === "vein" && s.front !== undefined).length,
    };
  };
  private nextColony = 1;
  private cursor = 0;
  private maintenanceCursor = 0;
  private stampCursor = 0;
  private primaryCursor = 0;
  private gapCursor = 0;
  private junctionCursor = 0;
  invalidateCompletion = (dimension: string, pos: Position): void => {
    for (const colony of this.colonies.values())
      if (colony.dimension === dimension)
        for (const front of colony.fronts)
          if (front.completedAnchor && distanceSquared(front.completedAnchor, pos) <= C.patchMaxWidth ** 2) {
            delete front.completedAnchor;
            this.dirty = true;
          }
  };
  private readonly index = new Map<string, Set<{ colony: Colony; node: NetworkNode }>>();
  private readonly inbox: { dimension: string; signal: ResourceSignal }[] = [];
  private random = (colony: Colony): number => {
    colony.seed = (Math.imul(colony.seed, 1664525) + 1013904223) >>> 0;
    return colony.seed / 4294967296;
  };
  private stampCost = (stamp: CorruptionStamp): number =>
    stamp.kind === "vein" && stamp.front !== undefined ? 2 : 1;
  private stampShare = (): number => {
    const owners = new Set(this.stamps.map((stamp) => stamp.colony));
    let active = 0;
    for (const colony of this.colonies.values())
      if (
        !colony.paused &&
        !colony.dissipating &&
        (colony.fronts.some((front) => front.status !== "dormant") ||
          owners.has(colony.id) ||
          colony.parked?.stamps.length)
      )
        active++;
    return Math.max(2, Math.floor(C.maxStamps / Math.max(1, active)));
  };
  canAdmitStamp = (owner: number, slots = 1): boolean => {
    let cost = slots;
    for (const stamp of this.stamps) if (stamp.colony === owner) cost += this.stampCost(stamp);
    return cost <= this.stampShare();
  };
  private stampRoom = (slots = 1, primary = false, owner?: number): boolean =>
    this.stamps.reduce((n, s) => n + this.stampCost(s), 0) + slots <= C.maxStamps - (primary ? 0 : 2) &&
    (owner === undefined || this.canAdmitStamp(owner, slots));
  private balanceStamps = (): void => {
    const share = this.stampShare(),
      commitments = new Map<number, { cost: number; last: CorruptionStamp }>();
    for (const stamp of this.stamps) {
      const previous = commitments.get(stamp.colony);
      if (previous) {
        previous.cost += this.stampCost(stamp);
        previous.last = stamp;
      } else commitments.set(stamp.colony, { cost: this.stampCost(stamp), last: stamp });
    }
    for (const colony of this.colonies.values())
      if (!colony.paused && !colony.dissipating) {
        const owned = commitments.get(colony.id);
        if (!owned || owned.cost <= share) continue;
        const stamp = owned.last;
        colony.parked ??= { jobs: [], stamps: [] };
        if (colony.parked.stamps.length >= (colony.automatic ? C.maxNodes - 1 : C.maxStamps)) continue;
        colony.parked.stamps.push(stamp);
        this.stamps.splice(this.stamps.indexOf(stamp), 1);
        this.dirty = true;
        return;
      }
  };
  private launchDistance = (front: Front): number =>
    front.launch ? Math.hypot(front.pos.x - front.launch.x, front.pos.z - front.launch.z) : front.steps;
  private primaryFront = (colony: Colony): Front | undefined =>
    colony.fronts
      .filter((f) => f.status !== "dormant")
      .sort(
        (a, b) =>
          distanceSquared(a.pos, colony.origin) - distanceSquared(b.pos, colony.origin) || a.id - b.id,
      )[0];
  private queueGap = (colony: Colony, node: NetworkNode): void => {
    if (
      !this.stampRoom(1, false, colony.id) ||
      this.stamps.some((s) => s.colony === colony.id && s.kind === "gap")
    )
      return;
    for (let i = 0; i < Math.min(8, colony.nodes.length); i++) {
      const other = colony.nodes[this.gapCursor++ % colony.nodes.length],
        dx = other.pos.x - node.pos.x,
        dz = other.pos.z - node.pos.z,
        distance = Math.hypot(dx, dz);
      if (
        other.id === node.id ||
        other.id === node.parent ||
        other.parent === node.id ||
        distance < 6 ||
        distance > C.gapRange ||
        Math.abs(other.pos.y - node.pos.y) > 3
      )
        continue;
      const heading =
          Math.abs(dx) >= Math.abs(dz) ? { x: Math.sign(dx), y: 0, z: 0 } : { x: 0, y: 0, z: Math.sign(dz) },
        length = Math.max(Math.abs(dx), Math.abs(dz)),
        bend = dz * heading.x - dx * heading.z;
      this.stamps.push({
        colony: colony.id,
        center: { ...node.pos },
        heading,
        width: C.macroWidth,
        seed: corruptionHash(node.pos.x, 0, node.pos.z, colony.id),
        kind: "gap",
        cursor: 0,
        node: node.id,
        length,
        bend,
      });
      this.metrics.gapBridges++;
      this.dirty = true;
      break;
    }
  };
  private queueJunctions = (): void => {
    const colonies = [...this.colonies.values()];
    for (let i = 0; i < 2 && colonies.length && this.stampRoom(); i++) {
      const colony = colonies[this.junctionCursor++ % colonies.length];
      if (colony.paused || colony.dissipating || colony.parked || !this.stampRoom(1, false, colony.id))
        continue;
      const node = colony.nodes[Math.floor(this.junctionCursor / colonies.length) % colony.nodes.length];
      if (!node.pendingJunction) continue;
      this.stamps.push({
        colony: colony.id,
        center: { ...node.pos },
        heading: { x: 1, y: 0, z: 0 },
        width: C.centerWidth,
        seed: corruptionHash(node.pos.x, 0, node.pos.z, colony.id),
        kind: "junction",
        cursor: 0,
        node: node.id,
      });
      node.pendingJunction = false;
      this.metrics.patches++;
      this.dirty = true;
    }
  };
  private rebuildIndex = (): void => {
    this.index.clear();
    for (const colony of this.colonies.values())
      for (const node of colony.nodes) {
        const key = colony.dimension + ":" + cell(node.pos),
          bucket = this.index.get(key) ?? new Set();
        bucket.add({ colony, node });
        this.index.set(key, bucket);
      }
  };
  nearest = (
    dimension: string,
    pos: Position,
    radius = C.resourceRadius as number,
    excludeColony = 0,
  ): { colony: Colony; node: NetworkNode } | undefined => {
    let best: { colony: Colony; node: NetworkNode } | undefined,
      bestDistance = radius * radius;
    const span = Math.ceil(radius / C.memoryCellSize),
      base = pos;
    for (let x = -span; x <= span; x++)
      for (let y = -span; y <= span; y++)
        for (let z = -span; z <= span; z++)
          for (const entry of this.index.get(
            dimension +
              ":" +
              cell({
                x: base.x + x * C.memoryCellSize,
                y: base.y + y * C.memoryCellSize,
                z: base.z + z * C.memoryCellSize,
              }),
          ) ?? []) {
            if (
              entry.colony.automatic ||
              entry.colony.id === excludeColony ||
              entry.colony.paused ||
              entry.colony.dissipating
            )
              continue;
            const d = distanceSquared(pos, entry.node.pos);
            if (d <= bestDistance && (d < bestDistance || !best || entry.colony.id < best.colony.id)) {
              best = entry;
              bestDistance = d;
            }
          }
    return best;
  };
  start = (dimension: string, pos: Position, storm?: string): Colony => {
    if (!validProvenance({ storm }) || !dimension || dimension.length > 128 || !finitePosition(pos))
      throw new Error("Invalid Decadence origin.");
    for (const colony of this.colonies.values())
      if (
        !colony.dissipating &&
        colony.storm === storm &&
        colony.dimension === dimension &&
        distanceSquared(colony.origin, pos) === 0
      )
        return colony;
    if (
      this.colonies.size >= C.maxStoredColonies ||
      JSON.stringify(this.snapshot()).length > C.maxSaveChars - 4096
    )
      throw new Error(
        "Decadence persistence capacity reached (active or retained colonies). Inactive reclamation runs automatically; retry after it completes, or retire an active source.",
      );
    const id = this.nextColony++,
      node: NetworkNode = {
        id: 1,
        pos: { ...pos },
        parent: 0,
        cost: 0,
        strength: 1,
        dormant: false,
        links: [],
        widened: 0,
      };
    const colony: Colony = {
      ...(storm ? { storm } : {}),
      id,
      dimension,
      origin: { ...pos },
      energy: C.initialEnergy,
      paused: false,
      seed: corruptionHash(pos.x, pos.y, pos.z, id),
      nextId: 2,
      nodes: [node],
      fronts: [],
      signals: [],
      memory: [],
    };
    this.colonies.set(id, colony);
    for (const heading of directions.slice(0, 4)) this.addFront(colony, pos, 1, heading);
    this.limitActive(colony.id);
    this.rebuildIndex();
    this.dirty = true;
    return colony;
  };
  private addFront = (colony: Colony, pos: Position, node: number, heading: Position): Front | undefined => {
    if (colony.fronts.filter((f) => f.status !== "dormant").length >= this.activeLimit) return;
    if (colony.fronts.length >= C.maxFronts) {
      const dormant = colony.fronts.findIndex((f) => f.status === "dormant");
      if (dormant < 0) return;
      colony.fronts.splice(dormant, 1);
    }
    const front: Front = {
      id: colony.nextId++,
      pos: { ...pos },
      previous: { ...pos },
      node,
      cost: 0,
      heading: { ...heading },
      status: "active",
      failures: 0,
      steps: 0,
      nextTick: 0,
    };
    colony.fronts.push(front);
    this.dirty = true;
    return front;
  };
  remove = (id: number, complete = false): void => {
    for (let i = this.vegetation.length - 1; i >= 0; i--)
      if (this.vegetation[i].colony === id) this.vegetation.splice(i, 1);
    if (this.colonies.get(id)?.macro && !complete) {
      this.dissipate(id);
      return;
    }
    this.colonies.delete(id);
    for (const key of this.patches.keys()) if (key.startsWith(id + ":")) this.patches.delete(key);
    for (let i = this.jobs.length - 1; i >= 0; i--) if (this.jobs[i].colony === id) this.jobs.splice(i, 1);
    for (let i = this.stamps.length - 1; i >= 0; i--)
      if (this.stamps[i].colony === id) this.stamps.splice(i, 1);
    this.rebuildIndex();
    this.dirty = true;
  };
  dissipate = (id: number): void => {
    const colony = this.colonies.get(id);
    if (!colony) return;
    for (let i = this.vegetation.length - 1; i >= 0; i--)
      if (this.vegetation[i].colony === id) this.vegetation.splice(i, 1);
    colony.dissipating = true;
    colony.paused = true;
    delete colony.parked;
    delete colony.parkedEcology;
    colony.signals.length = 0;
    for (const front of colony.fronts) {
      front.status = "dormant";
      front.planned = undefined;
    }
    for (let i = this.jobs.length - 1; i >= 0; i--) if (this.jobs[i].colony === id) this.jobs.splice(i, 1);
    for (let i = this.stamps.length - 1; i >= 0; i--)
      if (this.stamps[i].colony === id) this.stamps.splice(i, 1);
    this.dirty = true;
  };
  private parkWork = (colony: Colony): void => {
    const jobs = this.jobs.filter((job) => job.colony === colony.id),
      stamps = this.stamps.filter((stamp) => stamp.colony === colony.id);
    if (jobs.length || stamps.length) {
      colony.parked ??= { jobs: [], stamps: [] };
      colony.parked.jobs.push(...jobs);
      colony.parked.stamps.push(...stamps);
    }
    for (let i = this.jobs.length - 1; i >= 0; i--)
      if (this.jobs[i].colony === colony.id) this.jobs.splice(i, 1);
    for (let i = this.stamps.length - 1; i >= 0; i--)
      if (this.stamps[i].colony === colony.id) this.stamps.splice(i, 1);
  };
  private restoreWork = (): void => {
    for (const colony of this.colonies.values()) {
      if (colony.automatic || colony.paused || colony.dissipating || !colony.parked) continue;
      const parked = colony.parked;
      while (parked.jobs.length && this.jobs.length < C.maxJobs) {
        this.jobs.push(parked.jobs.shift()!);
        this.dirty = true;
      }
      while (parked.stamps.length && this.stampRoom(this.stampCost(parked.stamps[0]), true, colony.id)) {
        this.stamps.push(parked.stamps.shift()!);
        this.dirty = true;
      }
      if (!parked.jobs.length && !parked.stamps.length) {
        delete colony.parked;
        this.dirty = true;
      }
    }
  };
  private limitActive = (preferred: number): void => {
    const active = [...this.colonies.values()]
      .filter((c) => !c.paused && !c.dissipating)
      .sort((a, b) => a.id - b.id);
    while (active.length > C.maxColonies) {
      const index = active.findIndex((c) => c.id !== preferred);
      if (index < 0) break;
      const paused = active.splice(index, 1)[0];
      paused.paused = true;
      this.parkWork(paused);
      this.dirty = true;
    }
  };
  setPaused = (id: number, paused: boolean): void => {
    const colony = this.colonies.get(id);
    if (!colony) throw new Error("Unknown colony.");
    if ((colony.dissipating || colony.dormant) && !paused)
      throw new Error("A completed or dissipating colony cannot resume.");
    delete colony.outbreakSuspended;
    colony.paused = paused;
    if (paused) this.parkWork(colony);
    else this.limitActive(id);
    this.dirty = true;
  };
  removeAll = (): number => {
    const ids = [...this.colonies.keys()];
    for (const id of ids) this.dissipate(id);
    return ids.length;
  };
  addEnergy = (id: number, amount: number): void => {
    const colony = this.colonies.get(id);
    if (!colony || !Number.isFinite(amount) || amount < 0 || amount > C.maxEnergy)
      throw new Error("Invalid colony or energy amount.");
    colony.energy = Math.min(C.maxEnergy, colony.energy + amount);
    this.dirty = true;
  };
  explore = (id: number): void => {
    const colony = this.colonies.get(id);
    if (!colony) throw new Error("Unknown colony.");
    if (colony.dormant || colony.dissipating) return;
    if (colony.fronts.filter((f) => f.status !== "dormant").length >= C.maxActiveFronts) return;
    for (const front of colony.fronts)
      if (front.status === "dormant") {
        front.status = "active";
        front.steps = 0;
        front.failures = 0;
        front.nextTick = 0;
        break;
      }
    this.dirty = true;
  };
  resource = (
    dimension: string,
    pos: Position,
    value: number,
    kind: ResourceSignal["kind"],
    tick: number,
  ): boolean => {
    if (!this.colonies.size || !finitePosition(pos) || !Number.isFinite(value) || value <= 0) return false;
    if (this.inbox.length >= C.maxSignals) {
      this.metrics.resourceRefusals++;
      return false;
    }
    this.inbox.push({
      dimension,
      signal: { pos: { ...pos }, value: Math.min(C.maxMobXp, value), kind, expires: tick + C.signalDuration },
    });
    return true;
  };
  private remember = (
    colony: Colony,
    pos: Position,
    tick: number,
    state: MemoryCell["state"],
    value = 0,
  ): void => {
    const key = cell(pos),
      previous = colony.memory.find((m) => m.key === key);
    if (previous) {
      previous.seen = tick;
      previous.state = state;
      previous.value = value;
      return;
    }
    if (colony.memory.length >= C.maxMemoryCells) colony.memory.shift();
    colony.memory.push({ key, seen: tick, state, value });
  };
  private queue = (job: ConversionJob): boolean => {
    if (this.jobs.length >= C.maxJobs) {
      this.metrics.queueRefusals++;
      return false;
    }
    if (this.jobs.some((j) => j.colony === job.colony && distanceSquared(j.pos, job.pos) === 0)) return false;
    job.queuedAt ??= this.tickNumber;
    this.jobs.push(job);
    this.dirty = true;
    return true;
  };
  private mass = (colony: Colony, pos: Position, node: number, terrain: Terrain, radius = 1): void => {
    if (terrain === "surface" || terrain === "interior") return;
    const offsets: Position[] = [];
    for (let x = -radius; x <= radius; x++)
      for (let y = -radius; y <= radius; y++)
        for (let z = -radius; z <= radius; z++)
          if (Math.abs(x) + Math.abs(y) + Math.abs(z) <= radius) {
            if (
              Math.abs(x) + Math.abs(y) + Math.abs(z) === radius &&
              radius > 1 &&
              this.random(colony) < 0.18
            )
              continue;
            offsets.push({ x, y, z });
          }
    offsets.sort(
      (a, b) => Math.abs(a.x) + Math.abs(a.y) + Math.abs(a.z) - Math.abs(b.x) - Math.abs(b.y) - Math.abs(b.z),
    );
    for (const offset of offsets)
      this.queue({
        colony: colony.id,
        front: 0,
        node,
        pos: add(pos, offset),
        kind: "widen",
        terrain,
        massCenter: { ...pos },
      });
    this.metrics.patches++;
  };
  private reinforce = (colony: Colony, nodeId: number, value: number): void => {
    let node = colony.nodes.find((n) => n.id === nodeId);
    for (let i = 0; i < C.maxNodes && node; i++) {
      node.strength = Math.min(
        C.maxStrength,
        node.strength + (C.reinforcementRate * value) / (1 + node.cost),
      );
      node.dormant = false;
      this.metrics.reinforcements++;
      node = colony.nodes.find((n) => n.id === node!.parent);
    }
  };
  private feed = (colony: Colony, front: Front | undefined, signal: ResourceSignal): void => {
    if (signal.kind === "prey") return;
    const routes = colony.fronts
      .filter((f) => distanceSquared(f.pos, signal.pos) <= C.attackRadius ** 2)
      .sort(
        (a, b) =>
          (colony.nodes.find((n) => n.id === a.node)?.cost ?? 0) +
          a.cost -
          (colony.nodes.find((n) => n.id === b.node)?.cost ?? 0) -
          b.cost,
      );
    if (routes[0] && front && routes[0].id !== front.id) {
      front.status = "dormant";
      front.planned = undefined;
      for (let i = this.jobs.length - 1; i >= 0; i--)
        if (
          this.jobs[i].colony === colony.id &&
          this.jobs[i].front === front.id &&
          this.jobs[i].kind === "grow"
        )
          this.jobs.splice(i, 1);
      for (let i = this.stamps.length - 1; i >= 0; i--)
        if (this.stamps[i].colony === colony.id && this.stamps[i].front === front.id)
          this.stamps.splice(i, 1);
      this.metrics.pruned++;
      front = routes[0];
    }
    colony.energy = Math.min(C.maxEnergy, colony.energy + signal.value * C.xpToEnergy);
    this.reinforce(colony, front?.node ?? colony.nodes[0].id, signal.value);
    if (front) {
      front.steps = 0;
      this.mass(colony, front.pos, front.node, front.terrain ?? "surface", 2);
    }
    const direction = front?.heading ?? { x: 1, y: 0, z: 0 },
      heading =
        Math.abs(direction.x) >= Math.abs(direction.z)
          ? { x: Math.sign(direction.x) || 1, y: 0, z: 0 }
          : { x: 0, y: 0, z: Math.sign(direction.z) || 1 };
    if (colony.macro && !colony.parked && this.stampRoom(1, true, colony.id))
      this.stamps.push({
        colony: colony.id,
        center: { ...signal.pos },
        heading,
        width: C.centerWidth + 4,
        seed: colony.seed,
        kind: "feeding",
        cursor: 0,
        node: front?.node ?? colony.nodes[0].id,
      });
    if (signal.kind === "death") {
      this.metrics.mobsConsumed++;
      this.metrics.xpEstimated += signal.value;
    } else this.metrics.xpConsumed += signal.value;
    colony.signals.splice(colony.signals.indexOf(signal), 1);
    this.dirty = true;
  };
  private processResources = (tick: number): void => {
    for (let i = 0; i < C.resourcesPerTick && this.inbox.length; i++) {
      const event = this.inbox.shift()!;
      if (event.signal.expires < tick) continue;
      const nearest = this.nearest(event.dimension, event.signal.pos);
      if (!nearest || nearest.colony.paused) continue;
      const { colony, node } = nearest;
      const existing = colony.signals.find(
        (s) => s.kind === event.signal.kind && distanceSquared(s.pos, event.signal.pos) < 4,
      );
      if (existing) {
        if (existing.kind !== "prey")
          existing.value = Math.min(C.maxMobXp, existing.value + event.signal.value);
        existing.expires = event.signal.expires;
        existing.pos = event.signal.pos;
      } else if (colony.signals.length < C.maxSignals) colony.signals.push(event.signal);
      else {
        this.metrics.resourceRefusals++;
        continue;
      }
      this.remember(colony, event.signal.pos, tick, "rich", event.signal.value);
      if (!colony.automatic && !colony.fronts.some((f) => f.status === "active" || f.status === "queued"))
        this.addFront(colony, node.pos, node.id, { x: 1, y: 0, z: 0 });
      const signal = existing ?? event.signal;
      if (distanceSquared(signal.pos, node.pos) <= C.attackRadius ** 2 && signal.kind !== "prey")
        this.feed(
          colony,
          colony.fronts.find((f) => f.node === node.id),
          signal,
        );
      this.dirty = true;
    }
  };
  private checkpoint = (colony: Colony, front: Front): void => {
    const parent = colony.nodes.find((n) => n.id === front.node)!;
    if (distanceSquared(parent.pos, front.pos) < C.nodeSpacing ** 2) return;
    if (colony.nodes.length >= C.maxNodes) {
      const victim = colony.nodes.find(
        (n) =>
          n.parent !== 0 &&
          !n.pendingJunction &&
          !colony.fronts.some((f) => f.node === n.id) &&
          !this.stamps.some((s) => s.colony === colony.id && s.node === n.id),
      );
      if (!victim) {
        front.status = "dormant";
        return;
      }
      for (const node of colony.nodes) {
        if (node.parent === victim.id) node.parent = victim.parent;
        node.links = node.links.filter((id) => id !== victim.id);
      }
      for (let i = this.jobs.length - 1; i >= 0; i--)
        if (this.jobs[i].colony === colony.id && this.jobs[i].node === victim.id) this.jobs.splice(i, 1);
      colony.nodes.splice(colony.nodes.indexOf(victim), 1);
    }
    const node: NetworkNode = {
      id: colony.nextId++,
      pos: { ...front.pos },
      parent: parent.id,
      cost: parent.cost + front.cost,
      strength: parent.strength,
      dormant: false,
      links: [],
      widened: 0,
    };
    colony.nodes.push(node);
    front.node = node.id;
    front.cost = 0;
    this.rebuildIndex();
  };
  private grow = (colony: Colony, front: Front, tick: number, env: DecadenceEnvironment): void => {
    if (
      front.status === "dormant" ||
      front.status === "queued" ||
      front.nextTick > tick ||
      colony.energy < C.growthCost
    )
      return;
    const strength = colony.nodes.find((n) => n.id === front.node)?.strength ?? 0;
    front.nextTick =
      tick +
      Math.max(
        1,
        Math.floor(C.explorationInterval / (this.speed * (1 + strength / C.reinforcedSpeedDivisor))),
      );
    let unknown = false,
      budget = false;
    const candidates: { pos: Position; heading: Position; score: number; terrain: Terrain }[] = [],
      signal = colony.signals
        .filter((s) => s.expires >= tick)
        .sort(
          (a, b) =>
            b.value / (1 + distanceSquared(a.pos, front.pos)) -
            a.value / (1 + distanceSquared(b.pos, front.pos)),
        )[0];
    front.target = signal?.pos;
    for (const heading of growthDirections) {
      const pos = add(front.pos, heading);
      if (distanceSquared(pos, front.previous) === 0) continue;
      const sample = env.sample(colony.dimension, pos);
      if (sample === "budget") {
        budget = true;
        break;
      }
      if (sample === "unloaded") {
        unknown = true;
        continue;
      }
      if (!isDecadenceTerrain(sample)) continue;
      if ((heading.x && heading.y) || (heading.x && heading.z) || (heading.y && heading.z)) {
        const bridges = [
          { x: heading.x, y: 0, z: 0 },
          { x: 0, y: heading.y, z: 0 },
          { x: 0, y: 0, z: heading.z },
        ].filter((p) => p.x || p.y || p.z);
        if (!bridges.some((p) => isDecadenceTerrain(env.sample(colony.dimension, add(front.pos, p)))))
          continue;
      }
      const memory = colony.memory.find((m) => m.key === cell(pos) && tick - m.seen < C.memoryDuration),
        node = colony.nodes.find((n) => n.id === front.node)!,
        alignment = heading.x * front.heading.x + heading.y * front.heading.y + heading.z * front.heading.z;
      const attraction = signal
        ? (C.deathAttraction *
            signal.value *
            (Math.sqrt(distanceSquared(front.pos, signal.pos)) -
              Math.sqrt(distanceSquared(pos, signal.pos)))) /
          (1 + Math.sqrt(distanceSquared(pos, signal.pos)))
        : 0;
      const crowded = colony.fronts.some(
        (f) => f.id !== front.id && f.status !== "dormant" && distanceSquared(f.pos, pos) < 2,
      );
      const penalty = memory
        ? memory.state === "dead"
          ? C.deadEndPenalty
          : memory.state === "depleted"
            ? C.depletedPenalty
            : C.exploredPenalty
        : 0;
      candidates.push({
        pos,
        heading,
        terrain: sample,
        score:
          (sample === "top"
            ? 6.0
            : sample === "side"
              ? 5.8
              : sample === "ceiling"
                ? 5.5
                : sample === "interior"
                  ? front.id % 6 === 4
                    ? 7
                    : -2
                  : 0) +
          attraction +
          alignment * C.headingBias * (sample !== "surface" && isDecadenceExposed(sample) ? 1.8 : 1) +
          this.random(colony) * C.variation -
          penalty -
          (crowded ? C.crowdingPenalty : 0) -
          Math.abs(heading.y) * (C.verticalPenalty + 2) +
          node.strength * C.strengthBias,
      });
    }
    candidates.sort((a, b) => b.score - a.score);
    if (!candidates.length) {
      if (unknown || budget) {
        front.status = unknown ? "unloaded" : "active";
        front.nextTick = tick + (unknown ? C.chunkRetryInterval : C.explorationInterval);
      } else if (++front.failures >= C.maxFailures) {
        front.status = "dormant";
        this.metrics.pruned++;
        this.remember(colony, front.pos, tick, "dead");
      }
      this.dirty = true;
      return;
    }
    front.status = "active";
    const chosen = candidates[0];
    front.planned = chosen.pos;
    if (
      this.queue({
        colony: colony.id,
        front: front.id,
        node: front.node,
        pos: chosen.pos,
        kind: "grow",
        terrain: chosen.terrain,
      })
    ) {
      front.status = "queued";
      if (
        candidates.length > 1 &&
        colony.fronts.filter((f) => f.node === front.node && f.status !== "dormant").length <
          C.maxBranchesPerNode &&
        this.random(colony) <
          C.branchProbability *
            (chosen.terrain === "interior" ? 0.1 : 1) *
            (signal ? C.resourceBranchMultiplier : 1)
      ) {
        const sibling =
            candidates.find((candidate, i) => i > 0 && isDecadenceExposed(candidate.terrain)) ??
            candidates[1],
          branch = this.addFront(colony, front.pos, front.node, sibling.heading);
        if (
          branch &&
          this.queue({
            colony: colony.id,
            front: branch.id,
            node: branch.node,
            pos: sibling.pos,
            kind: "grow",
            terrain: sibling.terrain,
          })
        ) {
          branch.status = "queued";
          branch.planned = sibling.pos;
          if (isDecadenceExposed(sibling.terrain)) this.metrics.surfaceBranches++;
          else this.metrics.interiorBranches++;
        }
      }
    }
    this.dirty = true;
  };
  private convert = (tick: number, env: DecadenceEnvironment): void => {
    const debt = this.jobs.filter((j) => j.massCenter).length;
    let growth = (debt >= 8 ? 1 : C.conversionsPerTick) as number,
      widen = (debt >= 8 ? 2 : C.wideningPerTick) as number;
    const count = this.jobs.length;
    let deferred = false;
    for (let i = 0; i < count && this.jobs.length && (growth > 0 || widen > 0); i++) {
      const job = this.jobs.shift()!,
        colony = this.colonies.get(job.colony),
        front = colony?.fronts.find((f) => f.id === job.front);
      if (!colony || (job.kind === "grow" && !front)) continue;
      if (
        colony.paused ||
        (job.kind === "grow" && (!growth || colony.energy < C.growthCost)) ||
        (job.kind === "widen" && (!widen || colony.energy < C.growthCost))
      ) {
        this.jobs.push(job);
        continue;
      }
      if (job.kind === "grow") growth--;
      else widen--;
      if (job.kind === "widen") {
        const surface = env.sample(colony.dimension, job.pos);
        if (surface === "unloaded" || surface === "budget") {
          this.jobs.push(job);
          deferred = true;
          continue;
        }
        if (!isDecadenceTerrain(surface)) continue;
        if (
          job.massCenter &&
          !isDecadenceExposed(surface) &&
          !(surface === "interior" && distanceSquared(job.massCenter, job.pos) === 1)
        )
          continue;
        job.terrain = surface;
      }
      if (job.massCenter && distanceSquared(job.massCenter, job.pos) > 0 && env.infected) {
        let connected = false,
          defer = false;
        for (const d of directions.slice(0, 6)) {
          const result = env.infected(colony.dimension, add(job.pos, d));
          if (result === true) {
            connected = true;
            break;
          }
          if (result === "budget" || result === "unloaded") defer = true;
        }
        if (!connected) {
          if (defer) {
            this.jobs.push(job);
            deferred = true;
          }
          continue;
        }
      }
      const result = !insideTerritory(colony, job.pos)
        ? "blocked"
        : env.convert(
            colony.dimension,
            job.pos,
            colony.id,
            job.massCenter ? 2 : 0,
            job.terrain === "interior" ? "underground" : job.kind === "widen" ? "widening" : "forward",
          );
      if (result === "budget" || result === "deferred") {
        this.jobs.push(job);
        deferred = true;
        continue;
      }
      if (result === "unloaded") {
        if (front && job.kind === "grow") {
          front.status = "unloaded";
          front.nextTick = tick + C.chunkRetryInterval;
          front.planned = undefined;
        } else {
          this.jobs.push(job);
          deferred = true;
        }
        this.dirty = true;
        continue;
      }
      if (result === "converted") {
        this.metrics.converted++;
        colony.energy -= C.growthCost;
        if (isDecadenceExposed(job.terrain ?? "surface")) this.metrics.surfaceConversions++;
        else this.metrics.interiorConversions++;
        if (job.kind === "widen") {
          if (isDecadenceExposed(job.terrain ?? "surface")) this.metrics.surfaceWidening++;
          else this.metrics.interiorWidening++;
        }
        if (job.massCenter) {
          const key = colony.id + ":" + job.massCenter.x + "," + job.massCenter.y + "," + job.massCenter.z;
          let patch = this.patches.get(key);
          if (!patch) {
            if (this.patches.size >= 64) this.patches.delete(this.patches.keys().next().value!);
            patch = {
              terrain: job.terrain ?? "surface",
              center: job.massCenter,
              cells: new Set(),
              min: { ...job.pos },
              max: { ...job.pos },
            };
            this.patches.set(key, patch);
          }
          patch.cells.add([job.pos.x, job.pos.y, job.pos.z].join(","));
          for (const axis of ["x", "y", "z"] as const) {
            patch.min[axis] = Math.min(patch.min[axis], job.pos[axis]);
            patch.max[axis] = Math.max(patch.max[axis], job.pos[axis]);
          }
          this.metrics.maxPatchSize = Math.max(this.metrics.maxPatchSize, patch.cells.size);
        }
      }
      if (result === "converted")
        env.decorate?.(
          colony.dimension,
          job.pos,
          colony.nodes.find((n) => n.id === job.node)?.strength ?? 1,
          colony.id,
          front?.heading,
        );
      if (job.kind === "grow" && front) {
        if (result === "blocked") {
          front.status = "active";
          front.failures++;
          front.cost += C.growthCost;
          front.planned = undefined;
          continue;
        }
        const old = front.pos;
        front.previous = old;
        front.pos = { ...job.pos };
        front.cost +=
          Math.sqrt(distanceSquared(old, job.pos)) + Math.abs(job.pos.y - old.y) * C.verticalPenalty;
        front.heading = { x: job.pos.x - old.x, y: job.pos.y - old.y, z: job.pos.z - old.z };
        front.status = "active";
        front.planned = undefined;
        front.failures = 0;
        front.steps++;
        front.terrain = job.terrain ?? "surface";
        if (isDecadenceExposed(front.terrain) && front.terrain !== "surface") {
          front.surfaceTravel = (front.surfaceTravel ?? 0) + 1;
          if (front.surfaceTravel >= 6 && this.jobs.length < C.maxJobs - 5) {
            this.mass(colony, front.pos, front.node, front.terrain);
            front.surfaceTravel = 0;
          }
        }
        this.checkpoint(colony, front);
        this.remember(colony, front.pos, tick, "explored");
        for (const signal of [...colony.signals])
          if (signal.kind !== "prey" && distanceSquared(signal.pos, front.pos) <= C.attackRadius ** 2) {
            this.feed(colony, front, signal);
            this.remember(colony, signal.pos, tick, "reinforced");
          }
        const junction = colony.nodes.find(
          (n) => n.id !== front.node && distanceSquared(n.pos, front.pos) < 2,
        );
        if (junction) {
          const node = colony.nodes.find((n) => n.id === front.node)!;
          if (node.links.length < C.maxBranchesPerNode && !node.links.includes(junction.id))
            node.links.push(junction.id);
          this.reinforce(colony, junction.id, C.junctionReward);
          this.mass(colony, front.pos, front.node, front.terrain ?? "surface", 2);
          front.status = "dormant";
        }
        const overlap = this.nearest(colony.dimension, front.pos, C.mergeDistance, colony.id);
        if (overlap) this.merge(colony.id, overlap.colony.id);
        if (front.steps >= C.maxUnrewardedSteps) {
          front.status = "dormant";
          this.metrics.pruned++;
          this.remember(colony, front.pos, tick, "dormant");
        }
      }
      this.dirty = true;
    }
    if (deferred && this.jobs.length > 1) {
      this.jobs.push(this.jobs.shift()!);
      this.dirty = true;
    }
  };
  merge = (a: number, b: number): boolean => {
    if (a === b) return false;
    const keep = this.colonies.get(Math.min(a, b)),
      retire = this.colonies.get(Math.max(a, b));
    if (!keep || !retire || keep.dimension !== retire.dimension || keep.paused !== retire.paused)
      return false;
    if (
      keep.storm !== retire.storm ||
      keep.territory ||
      retire.territory ||
      keep.macro ||
      retire.macro ||
      keep.dissipating ||
      retire.dissipating
    )
      return false;
    if (
      keep.nodes.length + retire.nodes.length > C.maxNodes ||
      keep.fronts.length + retire.fronts.length > C.maxFronts ||
      keep.fronts.filter((f) => f.status !== "dormant").length +
        retire.fronts.filter((f) => f.status !== "dormant").length >
        C.maxActiveFronts
    )
      return false;
    const ids = new Map<number, number>();
    for (const node of retire.nodes) ids.set(node.id, keep.nextId++);
    const nearest = keep.nodes.reduce(
      (a, n) => (distanceSquared(n.pos, retire.origin) < distanceSquared(a.pos, retire.origin) ? n : a),
      keep.nodes[0],
    );
    for (const node of retire.nodes)
      keep.nodes.push({
        ...node,
        id: ids.get(node.id)!,
        parent: node.parent ? ids.get(node.parent)! : nearest.id,
        cost: node.cost + nearest.cost + Math.sqrt(distanceSquared(nearest.pos, retire.origin)),
        links: node.links.map((id) => ids.get(id)!),
      });
    const fronts = new Map<number, number>();
    for (const front of retire.fronts) {
      const id = keep.nextId++;
      fronts.set(front.id, id);
      keep.fronts.push({ ...front, id, node: ids.get(front.node)! });
    }
    for (const job of this.jobs)
      if (job.colony === retire.id) {
        job.colony = keep.id;
        job.node = ids.get(job.node)!;
        if (job.kind === "grow") job.front = fronts.get(job.front)!;
      }
    keep.energy = Math.min(C.maxEnergy, keep.energy + retire.energy);
    keep.signals.push(...retire.signals.slice(0, C.maxSignals - keep.signals.length));
    for (const memory of retire.memory)
      if (!keep.memory.some((m) => m.key === memory.key) && keep.memory.length < C.maxMemoryCells)
        keep.memory.push(memory);
    this.colonies.delete(retire.id);
    this.rebuildIndex();
    this.metrics.merged++;
    this.dirty = true;
    return true;
  };
  private maintain = (tick: number): void => {
    const colonies = [...this.colonies.values()];
    if (!colonies.length) return;
    const processed = new Set<string>();
    for (let i = 0; i < C.maintenancePerTick; i++) {
      const colony = colonies[this.maintenanceCursor++ % colonies.length];
      if (colony.paused) continue;
      if (colony.automatic) {
        if (
          !processed.has("energy:" + colony.id) &&
          this.stamps.some((s) => s.colony === colony.id && s.detailCursor === undefined)
        ) {
          processed.add("energy:" + colony.id);
          colony.energy = Math.min(C.maxEnergy, colony.energy + C.ambientEnergyPerInterval);
          this.dirty = true;
        }
        continue;
      }
      if (!processed.has("energy:" + colony.id)) {
        processed.add("energy:" + colony.id);
        colony.energy = Math.min(C.maxEnergy, colony.energy + C.ambientEnergyPerInterval);
      }
      colony.signals = colony.signals.filter((s) => {
        if (s.expires > tick) return true;
        this.remember(colony, s.pos, tick, "depleted");
        return false;
      });
      colony.memory = colony.memory.filter((m) => tick - m.seen < C.memoryDuration);
      const node = colony.nodes[Math.floor(this.maintenanceCursor / colonies.length) % colony.nodes.length],
        key = colony.id + ":" + node.id;
      if (processed.has(key)) continue;
      processed.add(key);
      node.strength = Math.max(0, node.strength - C.routeDecay);
      node.dormant = node.strength === 0;
      const radius = Math.min(C.maxWideningRadius, Math.floor(node.strength / 2));
      if (!colony.macro && radius > node.widened && this.jobs.length + 6 < C.maxJobs) {
        const next = node.widened + 1;
        for (const direction of directions.slice(0, 6))
          this.queue({
            colony: colony.id,
            front: 0,
            node: node.id,
            pos: add(node.pos, { x: direction.x * next, y: direction.y * next, z: direction.z * next }),
            kind: "widen",
          });
        node.widened = next;
      }
      this.dirty = true;
    }
  };
  private planMacro = (colony: Colony, front: Front, tick: number, env: DecadenceEnvironment): void => {
    if (colony.territory && front.status === "dormant") return;
    if (front.core) {
      const anchor = front.core.path[0]?.support;
      if (!anchor || front.core.mergedWith !== undefined) return;
      if (front.completedAnchor && distanceSquared(front.completedAnchor, anchor) === 0) return;
      const infected = env.infected?.(colony.dimension, anchor);
      if (infected !== true) return;
      const radius = Math.hypot(anchor.x - colony.origin.x, anchor.z - colony.origin.z);
      if (radius > this.metrics.maximumOutwardDistance) {
        this.metrics.maximumOutwardDistance = radius;
        this.metrics.lastSuccessfulOutwardExpansion = tick;
      }
      if (distanceSquared(anchor, front.realized ?? front.pos) > 0) {
        front.cost += Math.sqrt(distanceSquared(anchor, front.pos));
        front.previous = { ...front.pos };
        front.pos = { ...anchor };
        front.realized = { ...anchor };
        front.status = "active";
        this.checkpoint(colony, front);
        this.dirty = true;
      }
      const width = Math.max(
        C.patchMinWidth,
        Math.min(
          colony.territory ? 48 : C.patchMaxWidth,
          Math.round(C.patchWidth * this.width * (colony.territory ? 1.5 * colony.territory.growth : 1)),
        ),
      );
      if (
        !this.stampRoom(1, true, colony.id) ||
        this.stamps.some(
          (s) =>
            s.colony === colony.id &&
            s.kind !== "vein" &&
            distanceSquared(s.center, anchor) < (Math.max(width, s.width) / 3) ** 2,
        )
      )
        return;
      const heading = front.core.heading,
        x = Math.abs(heading.x) >= Math.abs(heading.z) ? Math.sign(heading.x) || 1 : 0,
        z = x ? 0 : Math.sign(heading.z) || 1;
      this.stamps.push({
        colony: colony.id,
        center: { ...anchor },
        heading: { x, y: 0, z },
        width,
        seed: corruptionHash(anchor.x, anchor.y, anchor.z, colony.id),
        kind: "field",
        cursor: 0,
        node: front.node,
        route: front.id,
        end: { ...anchor },
        length: 1,
        queuedAt: tick,
      });
      this.metrics.patches++;
      this.dirty = true;
      return;
    }
    const primary = this.primaryFront(colony) === front,
      pending = this.stamps.filter(
        (s) => s.colony === colony.id && s.kind === "field" && s.route === front.id,
      );
    if (front.nextTick > tick || front.status === "queued" || !this.stampRoom(2, primary, colony.id)) return;
    if (front.status === "dormant") {
      if (colony.fronts.filter((candidate) => candidate.status !== "dormant").length >= this.activeLimit)
        return;
      front.status = "active";
      front.failures = 0;
      front.heading = { x: -front.heading.z, y: 0, z: front.heading.x };
      this.dirty = true;
    }
    const current = env.sample(colony.dimension, front.pos);
    if (current === "budget" || current === "unloaded") {
      if (current === "unloaded") front.status = "unloaded";
      front.nextTick = tick + (current === "unloaded" ? C.chunkRetryInterval : 1);
      return;
    }
    if (front.status === "unloaded") front.status = "active";
    if (current === "side" || current === "ceiling" || current === "interior") {
      this.grow(colony, front, tick, env);
      return;
    }
    if (!front.realized || (front.terrain === "interior" && !pending.length))
      front.realized = { ...front.pos };
    if (pending.length >= 2) return;
    if (pending.length) {
      let covered = 0;
      for (let x = -1; x <= 1; x++)
        for (let z = -1; z <= 1; z++) {
          const result = env.infected?.(colony.dimension, {
            x: front.pos.x + x,
            y: front.pos.y,
            z: front.pos.z + z,
          });
          if (result === "budget" || result === "unloaded") return;
          if (result === true) covered++;
        }
      if (covered < 5) return;
      front.realized = { ...front.pos };
    }
    if (Math.hypot(front.pos.x - front.realized.x, front.pos.z - front.realized.z) >= C.maxVisualDebt) return;
    if (!front.launch || !front.bearing) {
      front.launch = { ...front.pos };
      front.bearing =
        Math.abs(front.heading.x) >= Math.abs(front.heading.z)
          ? { x: Math.sign(front.heading.x) || 1, y: 0, z: 0 }
          : { x: 0, y: 0, z: Math.sign(front.heading.z) || 1 };
      this.dirty = true;
    }
    const bearing = front.bearing,
      phase = ((corruptionHash(front.id, 0, colony.id) % 1024) / 1024) * Math.PI * 2;
    const travel = this.launchDistance(front),
      length = Math.min(C.macroSegment, C.maxVisualDebt),
      bend = travel
        ? Math.round(Math.sin((travel + (corruptionHash(front.id, 0, colony.id) % 128)) / 24))
        : 0,
      choices: { heading: Position; pos: Position; terrain: Terrain; score: number }[] = [];
    const curl = 1.25 * Math.sin(travel / 9 + phase) + 0.75 * Math.sin(travel / 17 + phase * 1.7),
      flow = {
        x: bearing.x * Math.cos(curl) - bearing.z * Math.sin(curl),
        z: bearing.z * Math.cos(curl) + bearing.x * Math.sin(curl),
      };
    const signal = colony.signals.filter((s) => s.expires > tick).sort((a, b) => b.value - a.value)[0];
    let deferred = false;
    for (const heading of directions.slice(0, 4)) {
      const planned = add(front.pos, {
        x: heading.x * length - heading.z * bend,
        y: 0,
        z: heading.z * length + heading.x * bend,
      });
      if (
        !insideTerritory(colony, planned) ||
        Math.hypot(planned.x - colony.origin.x, planned.z - colony.origin.z) > this.reach
      )
        continue;
      const result = env.surface!(colony.dimension, planned);
      if (result === "budget" || result === "unloaded") {
        deferred = true;
        continue;
      }
      if (result === "blocked") continue;
      if (Math.hypot(result.pos.x - front.realized.x, result.pos.z - front.realized.z) > C.maxVisualDebt) {
        deferred = true;
        continue;
      }
      const infected = env.infected?.(colony.dimension, result.pos);
      if (infected === "budget" || infected === "unloaded") {
        deferred = true;
        continue;
      }
      const alignment = heading.x * front.heading.x + heading.z * front.heading.z,
        outward =
          (Math.hypot(planned.x - colony.origin.x, planned.z - colony.origin.z) -
            Math.hypot(front.pos.x - colony.origin.x, front.pos.z - colony.origin.z)) /
          length;
      const attraction = signal
        ? (Math.min(2, signal.value / 10) *
            (Math.sqrt(distanceSquared(front.pos, signal.pos)) -
              Math.sqrt(distanceSquared(result.pos, signal.pos)))) /
          length
        : 0;
      choices.push({
        heading,
        pos: result.pos,
        terrain: result.terrain,
        score:
          alignment * 0.4 +
          outward * 0.8 +
          1.2 * (heading.x * flow.x + heading.z * flow.z) -
          (infected === true ? 5 : 0) +
          attraction +
          (result.terrain === "top" ? C.macroSurfaceBias : 0) -
          Math.abs(result.pos.y - front.pos.y) * C.macroVerticalBias +
          this.random(colony) * 0.2,
      });
    }
    choices.sort((a, b) => b.score - a.score);
    if (!choices.length) {
      front.nextTick = tick + (deferred ? C.chunkRetryInterval : C.macroInterval);
      if (!deferred && ++front.failures >= C.maxFailures) {
        front.status = "dormant";
        front.nextTick = tick + C.maintenanceInterval * 4;
      }
      return;
    }
    const selected = choices[0];
    if (Math.abs(selected.pos.y - front.pos.y) > 1) {
      front.heading = { ...selected.heading, y: Math.sign(selected.pos.y - front.pos.y) };
      this.grow(colony, front, tick, env);
      return;
    }
    front.planned = selected.pos;
    front.status = "queued";
    front.nextTick = tick + Math.max(1, Math.round(C.macroInterval / this.speed));
    front.target = signal?.pos;
    this.stamps.push({
      colony: colony.id,
      center: { ...front.pos },
      heading: selected.heading,
      width: 1,
      seed: colony.seed,
      kind: "vein",
      cursor: 0,
      node: front.node,
      front: front.id,
      length,
      bend,
    });
    this.dirty = true;
  };
  reconcileOwners = (
    owners: readonly (Provenance & {
      expired?: true;
      automatic?: true;
      id: number;
      dimension: string;
      origin: Position;
    })[],
    nextOwner: number,
  ): void => {
    for (const owner of owners) {
      if (owner.expired) {
        const colony = this.colonies.get(owner.id);
        if (colony) {
          this.dissipate(colony.id);
          colony.expired = true;
          colony.fronts = [];
          colony.nodes.splice(1);
          this.dirty = true;
        }
        continue;
      }
      const existing = this.colonies.get(owner.id);
      if (existing) {
        if (
          existing.storm !== owner.storm ||
          !sameTerritoryOrigin(existing.territory, owner.territory) ||
          !!existing.automatic !== !!owner.automatic ||
          existing.dimension !== owner.dimension ||
          distanceSquared(existing.origin, owner.origin) !== 0
        )
          throw new Error("Conflicting Decadence ownership save.");
        if (existing.territory && owner.territory) existing.territory.growth = owner.territory.growth;
        if (owner.reclaiming) {
          existing.reclaiming = true;
          this.dissipate(existing.id);
        }
        continue;
      }
      if (owner.automatic)
        throw new Error("Automatic Decadence owner has no durable epoch; saved data retained.");
      if (this.colonies.size >= C.maxStoredColonies)
        throw new Error("Decadence recovery exceeds saved-colony limit.");
      const node: NetworkNode = {
          id: 1,
          pos: { ...owner.origin },
          parent: 0,
          cost: 0,
          strength: 1,
          dormant: false,
          links: [],
          widened: 0,
        },
        colony: Colony = {
          id: owner.id,
          dimension: owner.dimension,
          origin: { ...owner.origin },
          energy: C.initialEnergy,
          paused: false,
          seed: corruptionHash(owner.origin.x, owner.origin.y, owner.origin.z, owner.id),
          nextId: 2,
          nodes: [node],
          fronts: [],
          signals: [],
          memory: [],
          macro: true,
          ...provenance(owner),
        };
      this.colonies.set(owner.id, colony);
      for (const heading of directions.slice(0, 4)) this.addFront(colony, owner.origin, 1, heading);
      if (owner.reclaiming) this.dissipate(colony.id);
      else this.limitActive(colony.id);
      this.dirty = true;
    }
    this.nextColony = Math.max(this.nextColony, nextOwner);
    this.rebuildIndex();
  };
  private micro = (tick: number, env: DecadenceEnvironment): void => {
    const colonies = [...this.colonies.values()].filter((c) => !c.paused && !c.dissipating),
      deferredStamps = new Set<CorruptionStamp>(),
      retriedStamps = new Set<CorruptionStamp>();
    let writes = 0,
      primaryAttempts = 0,
      primaryWrites = 0;
    const find = (matches: (stamp: CorruptionStamp) => boolean) => {
      for (let n = 0; n < this.stamps.length; n++) {
        const candidate = (this.stampCursor + n) % this.stamps.length,
          stamp = this.stamps[candidate];
        if (!deferredStamps.has(stamp) && matches(stamp)) {
          this.stampCursor = candidate + 1;
          return candidate;
        }
      }
      return -1;
    };
    for (
      let attempts = 0,
        limit =
          this.speed === Infinity
            ? this.stamps.reduce((n, s) => n + stampArea(s) + (s.pending?.length ?? 0), 0)
            : Math.max(1, Math.ceil(48 * this.speed));
      attempts < limit &&
      writes < (C.conversionsPerTick + C.wideningPerTick) * this.speed &&
      this.stamps.length;
      attempts++
    ) {
      let index = -1;
      if (primaryAttempts < C.primaryAttempts && primaryWrites < 1)
        for (let i = 0; i < colonies.length; i++) {
          const colony = colonies[(this.primaryCursor + i) % colonies.length],
            front = this.primaryFront(colony);
          if (!front) continue;
          index = find((s) => s.colony === colony.id && s.kind === "field" && s.route === front.id);
          if (index < 0) index = find((s) => s.colony === colony.id && s.front === front.id);
          if (index < 0) index = find((s) => s.colony === colony.id && s.kind === "starter");
          if (index >= 0) break;
        }
      const primary = index >= 0;
      if (primary) primaryAttempts++;
      else {
        for (let n = 0; n < this.stamps.length; n++) {
          const candidate = this.stampCursor++ % this.stamps.length;
          if (
            this.stamps[candidate].underground &&
            attempts % 4 !== 3 &&
            this.stamps.some((s) => !s.underground && s.detailCursor === undefined)
          )
            continue;
          if (!deferredStamps.has(this.stamps[candidate])) {
            index = candidate;
            break;
          }
        }
        if (index < 0) break;
      }
      const stamp = this.stamps[index],
        colony = this.colonies.get(stamp.colony);
      if (!colony || colony.dissipating) {
        this.stamps.splice(index, 1);
        continue;
      }
      if (colony.paused) continue;
      if (stamp.outbreak !== undefined && env.node) {
        const node = env.node(colony, stamp);
        if (node === "defer") {
          deferredStamps.add(stamp);
          continue;
        }
        if (node === "blocked") {
          this.stamps.splice(index, 1);
          colony.nodes = colony.nodes.filter((n) => n.id !== stamp.node);
          colony.automatic!.rejected++;
          this.dirty = true;
          continue;
        }
        if (!stamp.rooted) {
          stamp.rooted = true;
          this.dirty = true;
        }
      }
      if (stamp.detailCursor !== undefined || (stamp.retryAt ?? 0) > tick) {
        deferredStamps.add(stamp);
        continue;
      }
      const retryLimit = C.patchRetries;
      if (
        retriedStamps.has(stamp) &&
        stamp.pending?.length &&
        (stamp.pending.length >= retryLimit || stamp.cursor >= stampArea(stamp))
      ) {
        deferredStamps.add(stamp);
        continue;
      }
      const retrying =
          stamp.kind !== "vein" &&
          !!stamp.pending?.length &&
          !retriedStamps.has(stamp) &&
          (stamp.retryNext || stamp.pending.length >= retryLimit || stamp.cursor >= stampArea(stamp)),
        candidate = retrying ? stamp.pending!.shift()! : stamp.cursor;
      if (retrying) retriedStamps.add(stamp);
      const retain = () => {
        if (retrying) stamp.pending!.unshift(candidate);
      };
      if (stamp.kind !== "vein" && stamp.cursor === 0 && stamp.radial === undefined) {
        stamp.radial = true;
        this.dirty = true;
      }
      const pos = stampOffset(stamp, candidate);
      if (pos && !stamp.blocked) {
        const surface = env.surface!(colony.dimension, pos);
        if (surface === "budget") {
          retain();
          stamp.waiting = "budget";
          break;
        }
        if (surface === "unloaded") {
          retain();
          stamp.waiting = "unloaded";
          stamp.retryAt = tick + C.chunkRetryInterval;
          deferredStamps.add(stamp);
          continue;
        }
        const center = stamp.kind === "vein" && stamp.cursor % (Math.floor(stamp.width / 2) * 2 + 1) === 0;
        if (surface !== "blocked") {
          const work: DecadenceWork = stamp.underground
              ? "underground"
              : stamp.kind === "vein"
                ? "forward"
                : stamp.kind === "field"
                  ? "widening"
                  : "fill",
            result = !insideTerritory(colony, surface.pos)
              ? "blocked"
              : stamp.kind === "vein"
                ? "existing"
                : env.convert(
                    colony.dimension,
                    surface.pos,
                    colony.id,
                    stamp.kind === "starter" ? 4 : 0,
                    work,
                  );
          if (result === "budget") {
            retain();
            stamp.waiting = "budget";
            break;
          }
          if (result === "unloaded" || result === "deferred") {
            stamp.waiting = result === "unloaded" ? "unloaded" : (env.deferral?.() ?? "prerequisites");
            if (result !== "unloaded" && stamp.kind !== "vein") {
              (stamp.pending ??= []).push(candidate);
              if (!retrying) stamp.cursor++;
              stamp.retryNext = !retrying;
              this.dirty = true;
            } else retain();
            if (
              result === "unloaded" ||
              stamp.pending?.length === retryLimit ||
              stamp.cursor >= stampArea(stamp)
            ) {
              stamp.retryAt = tick + (result === "unloaded" ? C.chunkRetryInterval : 2 + (stamp.seed % 3));
              deferredStamps.add(stamp);
            } else delete stamp.retryAt;
            if (primary) this.primaryCursor++;
            continue;
          }
          if (result === "converted" || result === "existing") stamp.covered = (stamp.covered ?? 0) + 1;
          if (result === "converted") {
            stamp.lastConversion = tick;
            if (colony.automatic) {
              colony.automatic.lastExpansion = tick;
              this.metrics.lastSuccessfulOutwardExpansion = tick;
              this.metrics.maximumOutwardDistance = Math.max(
                this.metrics.maximumOutwardDistance,
                Math.hypot(surface.pos.x - colony.origin.x, surface.pos.z - colony.origin.z),
              );
            }
            deferredStamps.clear();
            colony.energy = Math.max(0, colony.energy - C.growthCost);
            writes++;
            if (primary) {
              primaryWrites++;
              this.primaryCursor++;
            }
            this.metrics.converted++;
            if (!stamp.underground && isDecadenceExposed(surface.terrain)) this.metrics.surfaceConversions++;
            else this.metrics.interiorConversions++;
            if (!center) this.metrics.surfaceWidening++;
            if (work === "fill") this.metrics.surfaceFill++;
            env.decorate?.(
              colony.dimension,
              surface.pos,
              colony.nodes.find((n) => n.id === stamp.node)?.strength ?? 1,
              colony.id,
              stamp.heading,
              stamp.kind,
            );
          }
          if (center) {
            if (result === "converted" || result === "existing") stamp.visible = { ...surface.pos };
            else stamp.blocked = true;
          }
        } else if (center) stamp.blocked = true;
      }
      if (!retrying) stamp.cursor++;
      stamp.retryNext = !retrying;
      stamp.lastAdvance = tick;
      if (stamp.kind === "gap") stamp.retryAt = tick + 8;
      delete stamp.waiting;
      this.dirty = true;
      if (stamp.cursor < stampArea(stamp) || stamp.pending?.length) continue;
      if (stamp.outbreak !== undefined) {
        stamp.detailCursor = 0;
        delete stamp.retryAt;
        delete stamp.waiting;
        deferredStamps.add(stamp);
        this.dirty = true;
        continue;
      }
      this.stamps.splice(index, 1);
      if (stamp.kind === "field" && stamp.route !== undefined) {
        const route = colony.fronts.find((f) => f.id === stamp.route);
        if (route?.core) route.completedAnchor = { ...stamp.center };
      }
      const mature =
        (stamp.covered ?? 0) >= Math.floor(stamp.width * (stamp.width + (stamp.length ?? 0)) * 0.35);
      if (stamp.kind === "field" && stamp.route !== undefined && stamp.end) {
        const route = colony.fronts.find((f) => f.id === stamp.route);
        if (route) {
          if (mature) {
            if (
              !route.realized ||
              distanceSquared(route.pos, stamp.end) < distanceSquared(route.pos, route.realized)
            )
              route.realized = { ...stamp.end };
          } else if (route.realized && distanceSquared(route.pos, stamp.end) === 0) {
            route.pos = { ...route.realized };
            route.previous = { ...route.realized };
            route.status = "active";
            route.planned = undefined;
            route.nextTick = tick + C.maintenanceInterval * 4;
          }
        }
        this.metrics.completedFields++;
        const node = colony.nodes.find((n) => n.id === stamp.node);
        if (node) {
          if (mature) {
            node.strength = Math.max(2, node.strength);
            node.mature = true;
            node.dormant = false;
          }
          this.queueGap(colony, node);
        }
      }
      if (mature && (stamp.kind === "starter" || stamp.kind === "junction")) {
        const node = colony.nodes.find((n) => n.id === stamp.node);
        if (node) {
          node.mature = true;
          node.strength = Math.max(2, node.strength);
        }
      }
      const front = colony.fronts.find((f) => f.id === stamp.front);
      if (front) {
        const old = front.pos;
        front.previous = { ...old };
        if (stamp.visible) {
          const strength = colony.nodes.find((n) => n.id === front.node)!.strength,
            phase = ((corruptionHash(front.id, 0, colony.id) % 1024) / 1024) * Math.PI * 2;
          front.pos = { ...stamp.visible };
          front.heading = { ...stamp.heading };
          front.terrain = "top";
          front.steps += Math.max(Math.abs(front.pos.x - old.x), Math.abs(front.pos.z - old.z));
          front.cost += Math.sqrt(distanceSquared(front.pos, old));
          front.failures = 0;
          this.checkpoint(colony, front);
          front.status = "active";
          this.remember(colony, front.pos, tick, "explored");
          if (!stamp.blocked)
            this.stamps.push({
              colony: colony.id,
              center: { ...old },
              heading: { ...stamp.heading },
              width: Math.min(
                48,
                Math.max(
                  1,
                  Math.round(
                    this.width *
                      (strength >= C.huntMinStrength
                        ? C.strongWidth + Math.round(Math.sin(front.steps / 16 + phase))
                        : C.matureWidth + 2 * Math.round(Math.sin(front.steps / 20 + phase))),
                  ),
                ),
              ),
              seed: corruptionHash(front.id, 0, front.id, colony.id),
              kind: "field",
              cursor: 0,
              node: front.node,
              route: front.id,
              end: { ...front.pos },
              length: stamp.length,
              bend: stamp.bend,
            });
          if (
            front.steps >= 4 &&
            colony.fronts.filter((f) => f.status !== "dormant").length < this.activeLimit &&
            front.steps % 8 === 0
          ) {
            const heading = { x: -front.heading.z, y: 0, z: front.heading.x };
            if (this.addFront(colony, front.pos, front.node, heading)) {
              colony.nodes.find((n) => n.id === front.node)!.pendingJunction = true;
              this.metrics.surfaceBranches++;
            }
          }
        } else {
          front.status = ++front.failures >= C.maxFailures ? "dormant" : "active";
          front.nextTick = tick + C.macroInterval;
        }
        front.planned = undefined;
      }
    }
  };
  tick = (tick: number, env: DecadenceEnvironment, pressure = 0): void => {
    this.tickNumber = tick;
    for (const stamp of this.stamps)
      if (stamp.queuedAt === undefined) {
        stamp.queuedAt = tick;
        this.dirty = true;
      }
    const settings = env.settings?.();
    this.speed = settings?.speed ?? 1;
    this.activeLimit = settings?.fronts ?? C.maxActiveFronts;
    this.width = settings?.width ?? 1;
    this.reach = settings?.reach ?? C.maxHorizontalReach;
    this.processResources(tick);
    if (tick % C.maintenanceInterval === 0) this.maintain(tick);
    if (!env.enabled() || pressure >= 3) return;
    this.balanceStamps();
    this.restoreWork();
    if (env.anchor)
      for (const colony of this.colonies.values())
        if (!colony.paused) {
          const stale =
            colony.anchored === true &&
            colony.nodes.length === 1 &&
            tick % C.maintenanceInterval === 0 &&
            env.sample(colony.dimension, colony.nodes[0].pos) === "obstacle";
          if (colony.anchored === true && !stale) continue;
          if (!stale && (colony.nodes.length > 1 || colony.fronts.some((f) => f.steps > 0))) {
            colony.anchored = true;
            continue;
          }
          if (tick < (colony.bootstrapNextTick ?? 0)) continue;
          const result = env.anchor(colony.dimension, colony.origin, colony.bootstrapCursor ?? 0);
          colony.bootstrapCursor = result.done ? 0 : result.cursor;
          colony.bootstrapNextTick = result.done ? tick + C.bootstrapRetryInterval : tick + 1;
          if (result.pos) {
            colony.nodes[0].pos = { ...result.pos };
            for (const front of colony.fronts) {
              front.pos = { ...result.pos };
              front.previous = { ...result.pos };
              front.status = "active";
              front.failures = 0;
              if (stale) front.steps = 0;
            }
            colony.anchored = true;
            if (stale) colony.starterMass = false;
            this.rebuildIndex();
          }
          this.dirty = true;
          break;
        }
    for (const colony of this.colonies.values())
      if (!colony.paused && !colony.starterMass && (!env.anchor || colony.anchored)) {
        const pos = colony.nodes[0].pos,
          terrain = env.sample(colony.dimension, pos);
        if (terrain === "budget" || terrain === "unloaded") continue;
        if (isDecadenceTerrain(terrain)) {
          if (env.surface) {
            if (!this.stampRoom(1, true, colony.id)) continue;
            this.stamps.push({
              colony: colony.id,
              center: { ...pos },
              heading: { x: 1, y: 0, z: 0 },
              width: colony.territory
                ? Math.min(48, Math.round(C.centerWidth * colony.territory.growth))
                : C.centerWidth,
              seed: colony.seed,
              kind: "starter",
              cursor: 0,
              node: colony.nodes[0].id,
            });
          } else this.mass(colony, pos, colony.nodes[0].id, terrain, 2);
        }
        colony.starterMass = true;
        this.dirty = true;
      }
    if (env.surface) {
      this.convert(tick, env);
      this.queueJunctions();
      this.micro(tick, env);
      const fronts = [...this.colonies.values()]
        .filter((c) => !c.paused && !c.parked && (!env.anchor || c.anchored === true))
        .flatMap((colony) => {
          colony.macro = true;
          return colony.fronts.map((front) => ({ colony, front }));
        });
      let work = 0;
      for (let i = 0; i < fronts.length && work < (pressure >= 2 ? 1 : C.explorationsPerTick); i++) {
        const { colony, front } = fronts[this.cursor++ % fronts.length];
        if (front.nextTick <= tick && front.status !== "queued") {
          this.planMacro(colony, front, tick, env);
          work++;
        }
      }
      return;
    }
    this.convert(tick, env);
    const fronts = [...this.colonies.values()]
      .filter((c) => !c.paused && (!env.anchor || c.anchored === true))
      .flatMap((colony) => colony.fronts.map((front) => ({ colony, front })));
    let work = 0;
    for (let i = 0; i < fronts.length && work < (pressure >= 2 ? 1 : C.explorationsPerTick); i++) {
      const { colony, front } = fronts[this.cursor++ % fronts.length];
      if (front.status === "active" || front.status === "unloaded") {
        if (front.nextTick > tick) continue;
        this.grow(colony, front, tick, env);
        work++;
      }
    }
  };
  snapshot = (): NetworkSave => ({
    ...(this.ecologyState !== undefined ? { ecologyState: this.ecologyState } : {}),
    version: 2,
    ordering: 2,
    nextColony: this.nextColony,
    colonies: [...this.colonies.values()],
    jobs: this.jobs,
    vegetation: this.vegetation,
    cursors: [
      this.cursor,
      this.maintenanceCursor,
      this.stampCursor,
      this.primaryCursor,
      this.gapCursor,
      this.junctionCursor,
    ],
    ...(this.stamps.length ? { stamps: this.stamps } : {}),
  });
  restoreCompatible = (text: string): number => {
    try {
      this.restore(text);
      return 0;
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "Too many active Decadence fronts.") throw error;
      const data = JSON.parse(text) as NetworkSave;
      let parked = 0;
      for (const colony of data.colonies) {
        const active = colony.fronts
          .filter((front) => front.status !== "dormant")
          .sort((a, b) => Number(b.status === "queued") - Number(a.status === "queued") || a.id - b.id);
        if (active.filter((front) => front.status === "queued").length > C.maxActiveFronts) throw error;
        for (const front of active.slice(C.maxActiveFronts)) {
          front.status = "dormant";
          parked++;
        }
      }
      this.restore(JSON.stringify(data));
      this.dirty = true;
      return parked;
    }
  };
  restore = (text: string): void => {
    if (text.length > C.maxSaveChars) throw new Error("Decadence save exceeds size limit.");
    const data = JSON.parse(text) as NetworkSave;
    if (data.version !== 1 && data.version !== 2)
      throw new Error("Unsupported Decadence save schema. Original state retained.");
    if (data.ordering !== undefined && data.ordering !== 2)
      throw new Error("Unsupported Decadence stamp ordering. Original state retained.");
    if (
      !natural(data.nextColony) ||
      data.nextColony < 1 ||
      !Array.isArray(data.colonies) ||
      data.colonies.length > C.maxStoredColonies ||
      !Array.isArray(data.jobs) ||
      data.jobs.length > C.maxJobs
    )
      throw new Error("Malformed Decadence save.");
    if (data.stamps !== undefined && (!Array.isArray(data.stamps) || data.stamps.length > C.maxStamps))
      throw new Error("Malformed Decadence stamps.");
    if (
      data.cursors !== undefined &&
      (!Array.isArray(data.cursors) || data.cursors.length !== 6 || !data.cursors.every(natural))
    )
      throw new Error("Malformed Decadence scheduler cursors.");
    if (data.colonies.reduce((n, c) => n + (c.parkedEcology?.length ?? 0), 0) > 512)
      throw Error("Decadence parked ecology limit exceeded.");
    if (data.ecologyState !== undefined) new DecadenceEcology().load(data.ecologyState);
    const ids = new Set<number>();
    for (const c of data.colonies) {
      if (c.parkedEcology !== undefined) {
        if (
          !Array.isArray(c.parkedEcology) ||
          c.parkedEcology.length > 96 ||
          c.parkedEcology.some((job) => job.owner !== c.id || job.dimension !== c.dimension)
        )
          throw Error("Malformed parked Decadence ecology.");
        new DecadenceEcology().load(JSON.stringify(c.parkedEcology));
      }
      if (
        (c.expired !== undefined && (c.expired !== true || !c.dissipating)) ||
        (c.inactiveSince !== undefined && !natural(c.inactiveSince))
      )
        throw new Error("Malformed Decadence inactivity state.");
      if (!validProvenance(c) || (c.reclaiming && !c.dissipating) || (c.dormant && !c.paused))
        throw new Error("Malformed Decadence provenance.");
      if (
        (c.outbreakStarter !== undefined && (c.outbreakStarter !== true || c.automatic)) ||
        (c.outbreakSuspended !== undefined &&
          (c.outbreakSuspended !== true || !c.outbreakStarter || !c.paused))
      )
        throw new Error("Malformed Decadence outbreak starter state.");
      if (
        c.automatic !== undefined &&
        (data.version !== 2 || !validCorruptionEpoch(c.automatic) || c.fronts.length !== 0)
      )
        throw new Error("Malformed Decadence director epoch.");
      for (const key of ["dissipating", "macro"] as const)
        if (c[key] !== undefined && typeof c[key] !== "boolean")
          throw new Error("Malformed Decadence lifecycle.");
      if (c.surgeUntil !== undefined && !natural(c.surgeUntil)) throw new Error("Malformed Decadence surge.");
      if (c.starterMass !== undefined && typeof c.starterMass !== "boolean")
        throw new Error("Malformed Decadence mass state.");
      if (
        (c.anchored !== undefined && typeof c.anchored !== "boolean") ||
        (c.bootstrapCursor !== undefined && (!natural(c.bootstrapCursor) || c.bootstrapCursor > 343)) ||
        (c.bootstrapNextTick !== undefined && !natural(c.bootstrapNextTick))
      )
        throw new Error("Malformed Decadence bootstrap state.");
      if (
        !natural(c.id) ||
        c.id < 1 ||
        ids.has(c.id) ||
        c.id >= data.nextColony ||
        typeof c.dimension !== "string" ||
        c.dimension.length > 128 ||
        !finitePosition(c.origin) ||
        !Number.isFinite(c.energy) ||
        c.energy < 0 ||
        c.energy > C.maxEnergy ||
        typeof c.paused !== "boolean" ||
        !natural(c.seed) ||
        c.seed > 4294967295 ||
        !natural(c.nextId) ||
        !Array.isArray(c.nodes) ||
        !c.nodes.length ||
        c.nodes.length > C.maxNodes ||
        !Array.isArray(c.fronts) ||
        c.fronts.length > C.maxFronts ||
        !Array.isArray(c.signals) ||
        c.signals.length > C.maxSignals ||
        !Array.isArray(c.memory) ||
        c.memory.length > C.maxMemoryCells
      )
        throw new Error("Malformed Decadence colony.");
      ids.add(c.id);
      const local = new Set<number>();
      for (const n of c.nodes) {
        if (
          !natural(n.id) ||
          n.id < 1 ||
          n.id >= c.nextId ||
          local.has(n.id) ||
          !finitePosition(n.pos) ||
          !natural(n.parent) ||
          !Number.isFinite(n.cost) ||
          n.cost < 0 ||
          n.strength < 0 ||
          !Number.isFinite(n.strength) ||
          n.strength > C.maxStrength ||
          typeof n.dormant !== "boolean" ||
          !natural(n.widened) ||
          n.widened > C.maxWideningRadius ||
          !Array.isArray(n.links) ||
          n.links.length > C.maxBranchesPerNode ||
          (n.pulse !== undefined && typeof n.pulse !== "boolean") ||
          (n.pendingJunction !== undefined && typeof n.pendingJunction !== "boolean") ||
          (n.mature !== undefined && typeof n.mature !== "boolean")
        )
          throw new Error("Malformed Decadence node.");
        local.add(n.id);
      }
      for (const n of c.nodes) {
        if ((n.parent && !local.has(n.parent)) || n.links.some((id) => !local.has(id)))
          throw new Error("Broken Decadence route.");
        let current = n;
        const visited = new Set<number>();
        while (current.parent) {
          if (visited.has(current.id)) throw new Error("Cyclic Decadence route.");
          visited.add(current.id);
          current = c.nodes.find((node) => node.id === current.parent)!;
        }
      }
      const frontIds = new Set<number>();
      for (const f of c.fronts) {
        if (
          (f.surfaceTravel !== undefined &&
            (!natural(f.surfaceTravel) || f.surfaceTravel > C.maxUnrewardedSteps)) ||
          (f.terrain !== undefined && !isDecadenceTerrain(f.terrain))
        )
          throw new Error("Malformed Decadence surface front.");
        if (
          !natural(f.id) ||
          f.id < 1 ||
          f.id >= c.nextId ||
          local.has(f.id) ||
          frontIds.has(f.id) ||
          !local.has(f.node) ||
          !finitePosition(f.pos) ||
          !finitePosition(f.previous) ||
          !finitePosition(f.heading) ||
          !Number.isFinite(f.cost) ||
          f.cost < 0 ||
          !["active", "queued", "unloaded", "dormant"].includes(f.status) ||
          !natural(f.steps) ||
          !natural(f.failures) ||
          !natural(f.nextTick) ||
          (f.target && !finitePosition(f.target)) ||
          (f.planned && !finitePosition(f.planned)) ||
          (f.realized && !finitePosition(f.realized)) ||
          (f.launch !== undefined && !finitePosition(f.launch)) ||
          (f.bearing !== undefined &&
            (!finitePosition(f.bearing) ||
              f.bearing.y !== 0 ||
              Math.abs(f.bearing.x) + Math.abs(f.bearing.z) !== 1))
        )
          throw new Error("Malformed Decadence front.");
        frontIds.add(f.id);
      }
      if (c.fronts.filter((f) => f.status !== "dormant").length > C.maxActiveFronts)
        throw new Error("Too many active Decadence fronts.");
      if (
        c.fronts.some(
          (f) =>
            (f.completedAnchor !== undefined && !finitePosition(f.completedAnchor)) ||
            (f.core !== undefined && (!validVirtualCore(f.core) || f.core.mergedWith === f.id)),
        )
      )
        throw new Error("Malformed Decadence virtual core.");
      for (const s of c.signals)
        if (
          !finitePosition(s.pos) ||
          !Number.isFinite(s.value) ||
          s.value <= 0 ||
          s.value > C.maxMobXp ||
          !natural(s.expires) ||
          !["death", "prey", "xp"].includes(s.kind)
        )
          throw new Error("Malformed Decadence signal.");
      for (const m of c.memory)
        if (
          typeof m.key !== "string" ||
          !/^(-?\d+),(-?\d+),(-?\d+)$/.test(m.key) ||
          !natural(m.seen) ||
          !Number.isFinite(m.value) ||
          !["explored", "rich", "depleted", "dead", "reinforced", "dormant"].includes(m.state)
        )
          throw new Error("Malformed Decadence memory.");
    }
    for (const colony of data.colonies)
      if (colony.automatic) {
        const active = (data.stamps ?? []).filter((s) => s.colony === colony.id && s.outbreak !== undefined),
          patches = [...active, ...(colony.parked?.stamps ?? [])];
        if (
          active.length + colony.automatic.plans.length > C.directorPatches ||
          patches.length + colony.automatic.plans.length >= C.maxNodes ||
          new Set([...patches.map((s) => s.outbreak), ...colony.automatic.plans.map((p) => p.id)]).size !==
            patches.length + colony.automatic.plans.length
        )
          throw new Error("Malformed Decadence outbreak capacity.");
      }
    if (
      data.vegetation !== undefined &&
      (!Array.isArray(data.vegetation) ||
        data.vegetation.length > C.vegetationJobs ||
        data.vegetation.some(
          (j) =>
            !j ||
            !data.colonies.some((c) => c.id === j.colony && c.dimension === j.dimension) ||
            !finitePosition(j.pos) ||
            !finitePosition(j.heading) ||
            typeof j.flora !== "boolean" ||
            !Number.isFinite(j.strength) ||
            j.strength < 0 ||
            j.strength > C.maxStrength ||
            (j.kind !== undefined && (typeof j.kind !== "string" || j.kind.length > 32)) ||
            (j.rootIndex !== undefined && (!natural(j.rootIndex) || j.rootIndex > 4)) ||
            (j.mushroom !== undefined &&
              !DECADENCE_VEGETATION.some(
                (entry) => entry.id === j.mushroom && entry.id.endsWith("mushroom"),
              )),
        ))
    )
      throw new Error("Malformed Decadence vegetation queue.");
    const cores = data.colonies.flatMap((c) => c.fronts.flatMap((f) => (f.core ? [f.core] : [])));
    if (cores.length > 192 || cores.reduce((n, c) => n + c.path.length, 0) > 1024)
      throw new Error("Decadence virtual core storage exceeds its cap.");
    for (const colony of data.colonies)
      if (colony.parked) {
        const parked = colony.parked;
        if (
          !Array.isArray(parked.jobs) ||
          !Array.isArray(parked.stamps) ||
          parked.jobs.length > C.maxJobs ||
          parked.stamps.length > (colony.automatic ? C.maxNodes - 1 : C.maxStamps) ||
          parked.jobs.some((job) => job.colony !== colony.id) ||
          parked.stamps.some((stamp) => stamp.colony !== colony.id)
        )
          throw new Error("Malformed paused Decadence work.");
      }
    const allJobs = [...data.jobs, ...data.colonies.flatMap((c) => c.parked?.jobs ?? [])],
      allStamps = [...(data.stamps ?? []), ...data.colonies.flatMap((c) => c.parked?.stamps ?? [])];
    if (data.colonies.filter((c) => !c.paused && !c.dissipating).length > C.maxColonies)
      throw new Error("Too many active Decadence colonies.");
    if ([...allJobs, ...allStamps].some((job) => job.queuedAt !== undefined && !natural(job.queuedAt)))
      throw new Error("Malformed Decadence queued-work timestamp.");
    for (const job of allJobs) {
      if (
        (job.terrain !== undefined && !isDecadenceTerrain(job.terrain)) ||
        (job.massCenter !== undefined && !finitePosition(job.massCenter))
      )
        throw new Error("Malformed Decadence patch job.");
      const colony = data.colonies.find((c) => c.id === job.colony);
      if (
        !colony ||
        !finitePosition(job.pos) ||
        !["grow", "widen"].includes(job.kind) ||
        !colony.nodes.some((n) => n.id === job.node) ||
        (job.kind === "grow" && !colony.fronts.some((f) => f.id === job.front && f.status === "queued"))
      )
        throw new Error("Malformed Decadence job.");
    }
    for (const stamp of allStamps) {
      if (stamp.radial !== undefined && stamp.radial !== true)
        throw new Error("Malformed Decadence traversal.");
      if (stamp.rooted !== undefined && (stamp.outbreak === undefined || typeof stamp.rooted !== "boolean"))
        throw new Error("Malformed Decadence node state.");
      if (stamp.underground !== undefined && (stamp.underground !== true || stamp.outbreak === undefined))
        throw new Error("Malformed underground Decadence patch.");
      if (
        (stamp.outbreak !== undefined &&
          (!natural(stamp.outbreak) ||
            !data.colonies.some(
              (c) => c.id === stamp.colony && c.automatic && stamp.outbreak! < c.automatic.sequence,
            ))) ||
        (stamp.detailCursor !== undefined &&
          (stamp.outbreak === undefined ||
            !natural(stamp.detailCursor) ||
            stamp.detailCursor > stamp.cursor ||
            stamp.cursor !== stampArea(stamp) ||
            !!stamp.pending?.length))
      )
        throw new Error("Malformed Decadence outbreak progress.");
      if (
        (stamp.pending !== undefined &&
          (!Array.isArray(stamp.pending) ||
            stamp.pending.length > C.patchRetries ||
            new Set(stamp.pending).size !== stamp.pending.length ||
            stamp.pending.some(
              (index) => !natural(index) || index >= stamp.cursor || index >= stampArea(stamp),
            ))) ||
        (stamp.retryNext !== undefined && typeof stamp.retryNext !== "boolean") ||
        (stamp.retryAt !== undefined && !natural(stamp.retryAt)) ||
        (stamp.lastConversion !== undefined && !natural(stamp.lastConversion)) ||
        (stamp.lastAdvance !== undefined && !natural(stamp.lastAdvance)) ||
        (stamp.waiting !== undefined &&
          !["veins", "ecology", "foliage", "prerequisites", "unloaded", "budget"].includes(stamp.waiting))
      )
        throw new Error("Malformed Decadence patch progress.");
      const colony = data.colonies.find((c) => c.id === stamp.colony),
        limit = stamp.kind === "gap" ? C.gapRange : C.maxVisualDebt;
      if (
        !colony ||
        !finitePosition(stamp.center) ||
        !finitePosition(stamp.heading) ||
        Math.abs(stamp.heading.x) + Math.abs(stamp.heading.z) !== 1 ||
        stamp.heading.y !== 0 ||
        !natural(stamp.seed) ||
        stamp.seed > 4294967295 ||
        !natural(stamp.width) ||
        stamp.width < 1 ||
        stamp.width > 48 ||
        !natural(stamp.cursor) ||
        stamp.cursor > stampArea(stamp) ||
        (stamp.cursor === stampArea(stamp) && !stamp.pending?.length && stamp.detailCursor === undefined) ||
        !["vein", "field", "gap", "junction", "feeding", "starter", "surge"].includes(stamp.kind) ||
        !colony.nodes.some((n) => n.id === stamp.node) ||
        (stamp.visible && !finitePosition(stamp.visible)) ||
        (stamp.end && !finitePosition(stamp.end)) ||
        (stamp.length !== undefined &&
          (!natural(stamp.length) || stamp.length < 1 || stamp.length > limit)) ||
        (stamp.bend !== undefined &&
          (!Number.isInteger(stamp.bend) ||
            Math.abs(stamp.bend) > (stamp.kind === "gap" ? C.gapRange : 2) ||
            Math.hypot(stamp.length ?? 4, stamp.bend) > limit)) ||
        (stamp.covered !== undefined && (!natural(stamp.covered) || stamp.covered > stampArea(stamp))) ||
        (stamp.blocked !== undefined && typeof stamp.blocked !== "boolean") ||
        (stamp.front !== undefined &&
          !colony.fronts.some((f) => f.id === stamp.front && f.status === "queued")) ||
        (stamp.route !== undefined && !colony.fronts.some((f) => f.id === stamp.route)) ||
        (stamp.kind === "field" && (stamp.route === undefined || !stamp.end || stamp.length === undefined))
      )
        throw new Error("Malformed Decadence stamp.");
    }
    for (const colony of data.colonies)
      for (const front of colony.fronts)
        if (
          front.status === "queued" &&
          !allJobs.some((j) => j.colony === colony.id && j.front === front.id && j.kind === "grow") &&
          !allStamps.some((s) => s.colony === colony.id && s.front === front.id)
        )
          throw new Error("Missing queued Decadence job.");
    if (data.ordering === undefined)
      for (const stamp of allStamps)
        if (stamp.kind !== "vein") {
          stamp.cursor = 0;
          stamp.covered = 0;
        }
    [
      this.cursor,
      this.maintenanceCursor,
      this.stampCursor,
      this.primaryCursor,
      this.gapCursor,
      this.junctionCursor,
    ] = data.cursors ?? [0, 0, 0, 0, 0, 0];
    this.vegetation.splice(0, this.vegetation.length, ...(data.vegetation ?? []));
    this.patches.clear();
    this.ecologyState = data.ecologyState;
    this.colonies.clear();
    for (const colony of data.colonies) this.colonies.set(colony.id, colony);
    this.jobs.splice(0, this.jobs.length, ...data.jobs);
    this.stamps.splice(0, this.stamps.length, ...(data.stamps ?? []));
    this.nextColony = data.nextColony;
    this.inbox.length = 0;
    this.rebuildIndex();
    this.dirty = false;
  };
}

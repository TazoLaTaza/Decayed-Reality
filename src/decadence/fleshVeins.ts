import type {Position} from "./network.js";
import {DECADENCE_STARTER} from "./config.js";
import {corruptionHash} from "./stamps.js";
import {DECADENCE_VEGETATION_SUPPORT} from "./vegetation.js";
import {decadenceNoise} from "./biomes.js";
export const FLESH_VEINS = "decayed:withered_flesh_veins";
export const TORMENTED_FLESH_VEINS = "decayed:tormented_flesh_veins";
export const isFleshVeins = (type: string): boolean => type === FLESH_VEINS || type === TORMENTED_FLESH_VEINS;
export const WITHERED_VINE = "decayed:withered_vine";
export const ROTTED_VINE = "decayed:rotted_vine";
export const decadenceVine = (pos: Position, seed: number): string =>
  corruptionHash(Math.floor(pos.x / 4), Math.floor(pos.y / 4), Math.floor(pos.z / 4), seed + 137) % 4 === 0
    ? ROTTED_VINE
    : WITHERED_VINE;
export const isSurfaceLayer = (type: string): boolean =>
  isFleshVeins(type) || type === WITHERED_VINE || type === ROTTED_VINE;
export const vineTrail = (pos: Position, face: number, seed: number, depth: number): boolean => {
  const density = decadenceNoise((pos.x + pos.y * 0.37) / 5, (pos.z - pos.y * 0.19) / 5, seed + 59);
  return density > (depth < 2 ? 0.3 : 0.92) && corruptionHash(pos.x, pos.y, pos.z, seed + face) % 11 !== 0;
};
export const VEIN_FACES = ["down", "up", "north", "south", "east", "west"] as const;
export const VEIN_OFFSETS: Position[] = [
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: 0, z: -1 },
  { x: 0, y: 0, z: 1 },
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
];
export const veinOffset = (pos: Position, index: number): Position => ({
  x: pos.x + VEIN_OFFSETS[index].x,
  y: pos.y + VEIN_OFFSETS[index].y,
  z: pos.z + VEIN_OFFSETS[index].z,
});
export const veinMask = (states: Record<string, string | number | boolean>): number => {
  const explicit = VEIN_FACES.reduce(
    (mask, face, index) => mask | (states["decayed:" + face] === 1 ? 1 << index : 0),
    0,
  );
  const legacy = VEIN_FACES.indexOf(
    String(states["minecraft:block_face"]).toLowerCase() as (typeof VEIN_FACES)[number],
  );
  return explicit || (legacy < 0 ? 1 : 1 << (legacy ^ 1));
};
export const veinStates = (mask: number): Record<string, number> =>
  Object.fromEntries(VEIN_FACES.map((face, index) => ["decayed:" + face, (mask >> index) & 1]));
// Script API 2.8 has no solid-face query; accept known full cubes only.
const vanillaSupport =
  /^minecraft:(?:(?:grass|grass_block|dirt|coarse_dirt|rooted_dirt|podzol|mycelium|stone|cobblestone|mossy_cobblestone|deepslate|cobbled_deepslate|granite|diorite|andesite|tuff|calcite|bedrock|obsidian|crying_obsidian|netherrack|end_stone|clay|gravel|sand|red_sand|sandstone|red_sandstone|mud|packed_mud|moss_block|glass|ice|packed_ice|blue_ice|snow|bricks|stone_bricks|nether_bricks|red_nether_bricks|prismarine|dark_prismarine|sea_lantern)|[a-z_]+_(?:ore|planks|log|wood|concrete|concrete_powder|terracotta|wool)|(?:coal|iron|raw_iron|gold|raw_gold|copper|raw_copper|diamond|emerald|lapis|redstone|netherite|quartz|amethyst|bone|hay|dried_kelp|honeycomb)_block)$/;
export const veinSupport = (block: {
  isAir: boolean;
  isLiquid: boolean;
  isWaterlogged: boolean;
  typeId: string;
  getComponent: (id: string) => unknown;
}): boolean =>
  !block.isAir &&
  !block.isLiquid &&
  !block.getComponent("minecraft:inventory") &&
  (block.typeId === DECADENCE_STARTER ||
    vanillaSupport.test(block.typeId) ||
    DECADENCE_VEGETATION_SUPPORT.has(block.typeId));
export type VeinCell = {
  type: string;
  mask: number;
  solid: boolean;
  corrupted: boolean;
  owner?: number;
  terrain?: boolean;
  style?: number;
  replaceable?: boolean;
};
export type VeinEnvironment = {
  read: (dimension: string, pos: Position) => VeinCell | "defer" | "blocked";
  retain?: (dimension: string, pos: Position, owner?: number, face?: number) => boolean | "defer";
  valid: (owner: number) => boolean;
  write: (
    dimension: string,
    pos: Position,
    owner: number,
    mask: number,
    type: string,
    style?: number,
  ) => "placed" | "blocked" | "defer";
};
export const VEIN_INNER_WIDTH = 7;
export const veinRemnant = (pos: Position, owner: number, face = 0): boolean => {
  const a = face < 4 ? pos.x : pos.z,
    b = face < 2 ? pos.z : pos.y,
    gx = Math.floor(a / 24),
    gz = Math.floor(b / 24);
  for (let x = gx - 1; x <= gx + 1; x++)
    for (let z = gz - 1; z <= gz + 1; z++) {
      const h = corruptionHash(x, 0, z, owner + 149),
        dx = a - (x * 24 + ((h >>> 5) % 24)),
        dz = b - (z * 24 + ((h >>> 13) % 24)),
        radius = 5 + (h % 3);
      if (Math.abs(dx) > radius + 1 || Math.abs(dz) > radius + 1) continue;
      if (dx * dx * 0.85 + dz * dz * 1.15 < radius * radius) return true;
    }
  return false;
};
export const veinInnerBand = (
  pos: Position,
  owner: number,
  face: number,
  read: (pos: Position) => ReturnType<VeinEnvironment["read"]>,
): boolean | "defer" => {
  const width =
    VEIN_INNER_WIDTH -
    (corruptionHash(Math.floor(pos.x / 8), Math.floor(pos.y / 8), Math.floor(pos.z / 8), owner) % 2);
  for (const [index, direction] of VEIN_OFFSETS.entries())
    if (index >> 1 !== face >> 1)
      for (let step = 1; step <= width; step++) {
        const cell = read({
          x: pos.x + direction.x * step,
          y: pos.y + direction.y * step,
          z: pos.z + direction.z * step,
        });
        if (cell === "defer") return cell;
        if (
          typeof cell !== "string" &&
          !cell.corrupted &&
          !isSurfaceLayer(cell.type) &&
          (cell.type === "minecraft:air" || (cell.solid && cell.terrain))
        )
          return true;
      }
  return false;
};
export type VeinProofNode = { layer: Position; support: Position; face: number };
export const veinProofPath = (
  pos: Position,
  owner: number,
  read: (pos: Position) => ReturnType<VeinEnvironment["read"]>,
  heading?: Position,
): VeinProofNode[] | false | "defer" => {
  const cache = new Map<string, VeinProofNode[] | "defer">(),
    same = (a: Position, b: Position) => a.x === b.x && a.y === b.y && a.z === b.z;
  let deferred = false,
    steps = 0;
  const nodes = (layer: Position): VeinProofNode[] | "defer" => {
    const key = layer.x + "," + layer.y + "," + layer.z,
      known = cache.get(key);
    if (known) return known;
    if (cache.size >= 96) return "defer";
    const cell = read(layer),
      result: VeinProofNode[] = [];
    if (cell === "defer") return "defer";
    if (typeof cell !== "string" && cell.type === FLESH_VEINS && cell.owner === owner)
      for (let face = 0; face < 6; face++)
        if (cell.mask & (1 << face)) {
          const support = veinOffset(layer, face),
            block = read(support);
          if (block === "defer") return "defer";
          if (typeof block !== "string" && block.solid) result.push({ layer, support, face });
        }
    cache.set(key, result);
    return result;
  };
  const walk = (path: VeinProofNode[], forward?: Position): VeinProofNode[] | undefined => {
    const extent = new Set(path.map((node) => node.support.x + "," + node.support.y + "," + node.support.z))
      .size;
    if (extent === 5) return path;
    if (path.length >= 16) return;
    if (++steps > 256) {
      deferred = true;
      return;
    }
    const node = path[path.length - 1],
      points = [node.layer];
    for (const offset of VEIN_OFFSETS)
      if (
        offset.x * VEIN_OFFSETS[node.face].x +
          offset.y * VEIN_OFFSETS[node.face].y +
          offset.z * VEIN_OFFSETS[node.face].z ===
        0
      ) {
        const p = { x: node.layer.x + offset.x, y: node.layer.y + offset.y, z: node.layer.z + offset.z };
        points.push(p, veinOffset(p, node.face), veinOffset(p, node.face ^ 1));
      }
    for (const point of points) {
      const children = nodes(point);
      if (children === "defer") {
        deferred = true;
        continue;
      }
      for (const child of children) {
        const turn = same(child.support, node.support);
        if (
          path.some((old) => same(old.layer, child.layer) && old.face === child.face) ||
          (!turn && path.some((old) => same(old.support, child.support))) ||
          Math.abs(child.support.x - node.support.x) +
            Math.abs(child.support.y - node.support.y) +
            Math.abs(child.support.z - node.support.z) >
            2
        )
          continue;
        const distance =
          Math.abs(child.layer.x - node.layer.x) +
          Math.abs(child.layer.y - node.layer.y) +
          Math.abs(child.layer.z - node.layer.z);
        if (distance > 1 && child.face >> 1 === node.face >> 1) continue;
        let direction = forward;
        if (direction && child.face !== node.face) {
          const step = turn
            ? {
                x: child.layer.x - node.layer.x,
                y: child.layer.y - node.layer.y,
                z: child.layer.z - node.layer.z,
              }
            : {
                x: child.support.x - node.support.x,
                y: child.support.y - node.support.y,
                z: child.support.z - node.support.z,
              };
          if (step.x * direction.x + step.y * direction.y + step.z * direction.z < 0) continue;
          direction = VEIN_OFFSETS[distance === 0 ? node.face ^ 1 : node.face];
        }
        if (direction && !turn) {
          const delta = {
              x: child.support.x - node.support.x,
              y: child.support.y - node.support.y,
              z: child.support.z - node.support.z,
            },
            dot = delta.x * direction.x + delta.y * direction.y + delta.z * direction.z;
          if (dot < (extent === 1 ? 1 : 0)) continue;
          if (dot === 0) direction = delta;
        }
        const result = walk([...path, child], direction);
        if (result) return result;
        if (steps > 256) return;
      }
    }
  };
  for (let face = 0; face < 6; face++) {
    const roots = nodes(veinOffset(pos, face ^ 1));
    if (roots === "defer") {
      deferred = true;
      continue;
    }
    for (const root of roots)
      if (same(root.support, pos))
        for (const [index, direction] of VEIN_OFFSETS.entries())
          if (
            index >> 1 !== face >> 1 &&
            (!heading || direction.x * heading.x + direction.y * heading.y + direction.z * heading.z >= 1)
          ) {
            const path = [root];
            for (let step = 1; step < 5; step++) {
              const next = nodes({
                x: root.layer.x + direction.x * step,
                y: root.layer.y + direction.y * step,
                z: root.layer.z + direction.z * step,
              });
              if (next === "defer") {
                deferred = true;
                break;
              }
              const node = next.find((n) => n.face === face);
              if (!node) break;
              path.push(node);
            }
            if (path.length === 5) return path;
          }
  }
  for (let face = 0; face < 6; face++) {
    const roots = nodes(veinOffset(pos, face ^ 1));
    if (roots === "defer") {
      deferred = true;
      continue;
    }
    for (const root of roots)
      if (same(root.support, pos)) {
        const path = walk([root], heading);
        if (path) return path;
      }
  }
  return deferred ? "defer" : false;
};
export const veinAdvance = (
  pos: Position,
  owner: number,
  read: (pos: Position) => ReturnType<VeinEnvironment["read"]>,
  heading?: Position,
): boolean | "defer" => {
  const path = veinProofPath(pos, owner, read, heading);
  return Array.isArray(path) ? true : path;
};
export const veinStyle = (
  pos: Position,
  mask: number,
  read: (pos: Position) => ReturnType<VeinEnvironment["read"]>,
  type = FLESH_VEINS,
): number | "defer" => {
  const face = VEIN_FACES.findIndex((_, i) => !!(mask & (1 << i))),
    tangents = VEIN_OFFSETS.filter((_, i) => i >> 1 !== face >> 1),
    cache = new Map<string, boolean | "defer">(),
    variant = corruptionHash(pos.x, pos.y, pos.z, 97) % 4;
  const connected = (point: Position): boolean | "defer" => {
    const key = point.x + "," + point.y + "," + point.z,
      known = cache.get(key);
    if (known !== undefined) return known;
    const cell = read(point),
      value =
        cell === "defer"
          ? cell
          : typeof cell !== "string" && cell.type === type && !!(cell.mask & (1 << face));
    cache.set(key, value);
    return value;
  };
  const move = (point: Position, offset: Position): Position => ({
      x: point.x + offset.x,
      y: point.y + offset.y,
      z: point.z + offset.z,
    }),
    neighbors = tangents.map((offset) => connected(move(pos, offset)));
  if (neighbors.includes("defer")) return "defer";
  const along = tangents.filter((_, i) => neighbors[i] === true),
    strand =
      along.length === 2 &&
      along[0].x + along[1].x === 0 &&
      along[0].y + along[1].y === 0 &&
      along[0].z + along[1].z === 0;
  if (along.length < 4 && !strand) return 8 + variant;
  cache.set(pos.x + "," + pos.y + "," + pos.z, true);
  for (const offset of along) {
    const neighbor = move(pos, offset);
    for (const direction of strand ? [offset] : tangents) {
      const next = connected(move(neighbor, direction));
      if (next === "defer") return next;
      if (!next) return 4 + variant;
    }
  }
  return variant;
};
export const vineBoundaryDepth = (
  pos: Position,
  face: number,
  read: (pos: Position) => ReturnType<VeinEnvironment["read"]>,
): number | "defer" => {
  const tangent = VEIN_OFFSETS.filter((_, index) => index >> 1 !== face >> 1),
    inside: Position[] = [];
  const outside = (cell: ReturnType<VeinEnvironment["read"]>) =>
    typeof cell !== "string" &&
    !isSurfaceLayer(cell.type) &&
    !cell.corrupted &&
    (cell.solid || cell.type === "minecraft:air");
  for (const offset of tangent) {
    const point = { x: pos.x + offset.x, y: pos.y + offset.y, z: pos.z + offset.z },
      cell = read(point);
    if (cell === "defer") return "defer";
    if (outside(cell)) return 0;
    if (typeof cell !== "string" && cell.solid && cell.corrupted) inside.push(point);
  }
  for (const point of inside)
    for (const offset of tangent) {
      const next = { x: point.x + offset.x, y: point.y + offset.y, z: point.z + offset.z };
      if (next.x === pos.x && next.y === pos.y && next.z === pos.z) continue;
      const cell = read(next);
      if (cell === "defer") return "defer";
      if (outside(cell)) return 1;
    }
  return 2;
};
type Job = {
  retryAt?: number;
  retiring?: boolean;
  direct?: boolean;
  styleDirty?: boolean;
  turns?: number;
  queuedAt?: number;
  dimension: string;
  pos: Position;
  owner: number;
  depth: number;
  tries: number;
  refresh: boolean;
  type: string;
  trail?: boolean;
  required?: boolean;
};
export class DecadenceFleshVeins {
  private jobs = new Map<string, Job>();
  private tick = 0;
  private capacity = 128;
  setCapacity(nodes: number): void {
    this.capacity = Math.max(this.jobs.size, 128, Math.min(2048, Math.max(0, Math.floor(nodes)) * 64));
  }
  setTick(tick: number): void {
    this.tick = tick;
  }
  placed = 0;
  merged = 0;
  removed = 0;
  retired = 0;
  rejected = 0;
  requiredRetries = 0;
  get pending(): number {
    return this.jobs.size;
  }
  forget(owner: number): void {
    for (const [key, job] of this.jobs) if (job.owner === owner) this.jobs.delete(key);
  }
  private expand(job: Job, mask: number, read: VeinEnvironment["read"]): void {
    if (job.depth >= (job.type === FLESH_VEINS ? 4 : 2)) return;
    const offsets = [...VEIN_OFFSETS];
    for (let face = 0; face < 6; face++)
      if (mask & (1 << face))
        for (let tangent = 0; tangent < 6; tangent++)
          if (face >> 1 !== tangent >> 1) {
            const a = VEIN_OFFSETS[face],
              b = VEIN_OFFSETS[tangent];
            offsets.push({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
          }
    offsets.sort((a, b) => Math.abs(a.y) - Math.abs(b.y));
    for (const offset of offsets) {
      const pos = { x: job.pos.x + offset.x, y: job.pos.y + offset.y, z: job.pos.z + offset.z },
        cell = read(job.dimension, pos);
      if (cell === "blocked" || (typeof cell !== "string" && cell.solid)) continue;
      const turn =
          job.type === FLESH_VEINS &&
          VEIN_OFFSETS.some(
            (offset, face) =>
              !!(mask & (1 << face)) &&
              Math.abs(job.pos.x + offset.x - pos.x) +
                Math.abs(job.pos.y + offset.y - pos.y) +
                Math.abs(job.pos.z + offset.z - pos.z) ===
                1,
          ),
        turns = turn ? (job.turns ?? 0) + 1 : 0;
      if (turns <= 2)
        this.enqueue({
          ...job,
          pos,
          depth: job.depth + (turn ? 0 : 1),
          turns,
          retiring: false,
          direct: false,
          styleDirty: false,
          tries: 0,
        });
    }
  }
  private enqueue(job: Job): void {
    job.queuedAt ??= this.tick;
    const key = job.dimension + ":" + job.pos.x + "," + job.pos.y + "," + job.pos.z,
      existing = this.jobs.get(key);
    if (existing) {
      if (job.retiring) existing.retiring = true;
      job.retiring ||= existing.retiring;
      job.queuedAt = existing.queuedAt ?? job.queuedAt;
      if (job.styleDirty) existing.styleDirty = true;
      job.styleDirty ||= existing.styleDirty;
      if (
        existing.refresh ||
        (!job.refresh &&
          job.type === FLESH_VEINS &&
          (existing.type !== FLESH_VEINS ||
            job.depth < existing.depth ||
            (job.required && !existing.required) ||
            (job.direct && !existing.direct)))
      )
        this.jobs.set(key, job);
      return;
    }
    if (!job.retiring && (job.refresh || job.required === false) && this.jobs.size >= this.capacity - 32) {
      this.rejected++;
      return;
    }
    if (this.jobs.size >= this.capacity) {
      const refresh = [...this.jobs].find(
        ([, value]) =>
          value.refresh ||
          !value.required ||
          ((job.direct || job.retiring) && !value.direct && !value.retiring),
      );
      if (((!job.refresh && job.type === FLESH_VEINS) || job.retiring) && refresh)
        this.jobs.delete(refresh[0]);
      else {
        this.rejected++;
        return;
      }
    }
    this.jobs.set(key, job);
  }
  seed(
    dimension: string,
    pos: Position,
    owner: number,
    type = FLESH_VEINS,
    face?: number,
    required = true,
    spread = true,
  ): void {
    if (!isSurfaceLayer(type)) return;
    for (const i of face === undefined ? [0, 1, 2, 3, 4, 5] : [face ^ 1])
      this.enqueue({
        dimension,
        pos: veinOffset(pos, i),
        owner,
        depth: required && spread ? 0 : 4,
        tries: 0,
        refresh: false,
        type,
        required,
        direct: !spread,
      });
  }
  invade(dimension: string, pos: Position, owner: number, heading: Position): void {
    for (let step = 0; step <= 4; step++)
      for (const side of [0, -1, 1])
        this.seed(
          dimension,
          {
            x: pos.x + heading.x * step - heading.z * side,
            y: pos.y,
            z: pos.z + heading.z * step + heading.x * side,
          },
          owner,
          FLESH_VEINS,
          0,
          true,
          false,
        );
  }
  trail(dimension: string, pos: Position, owner: number, type = decadenceVine(pos, owner)): void {
    this.changed(dimension, pos);
    for (let face = 0; face < 6; face++)
      this.enqueue({
        dimension,
        pos: veinOffset(pos, face ^ 1),
        owner,
        depth: 2,
        tries: 0,
        refresh: false,
        type,
        trail: true,
      });
    for (let x = -2; x <= 2; x++)
      for (let z = -2; z <= 2; z++)
        if (Math.abs(x) + Math.abs(z) <= 2)
          this.enqueue({
            dimension,
            pos: { x: pos.x + x, y: pos.y + 1, z: pos.z + z },
            owner,
            depth: 2,
            tries: 0,
            refresh: false,
            type,
            trail: true,
          });
  }
  changed(dimension: string, pos: Position): void {
    for (const { x, y, z } of VEIN_OFFSETS)
      this.refresh(dimension, { x: pos.x + x * 2, y: pos.y + y * 2, z: pos.z + z * 2 });
    for (let i = 0; i < 6; i++)
      this.enqueue({
        dimension,
        pos: veinOffset(pos, i),
        owner: 0,
        depth: 2,
        tries: 0,
        refresh: true,
        type: FLESH_VEINS,
      });
    for (let x = -2; x <= 2; x++)
      for (let z = -2; z <= 2; z++)
        if (Math.abs(x) + Math.abs(z) <= 2)
          this.enqueue({
            dimension,
            pos: { x: pos.x + x, y: pos.y + 1, z: pos.z + z },
            owner: 0,
            depth: 2,
            tries: 0,
            refresh: true,
            type: WITHERED_VINE,
          });
  }
  refresh(dimension: string, pos: Position, retiring = false): void {
    this.enqueue({
      dimension,
      pos,
      owner: 0,
      depth: 2,
      tries: 0,
      refresh: true,
      type: WITHERED_VINE,
      retiring,
    });
  }
  step(
    env: VeinEnvironment,
    attempts = 8,
    phase: "all" | "growth" | "maintenance" = "all",
    scaled = false,
  ): void {
    const cells = new Map<string, ReturnType<VeinEnvironment["read"]>>(),
      read = (dimension: string, pos: Position) => {
        const key = dimension + ":" + pos.x + "," + pos.y + "," + pos.z;
        let cell = cells.get(key);
        if (cell === undefined) {
          cell = env.read(dimension, pos);
          cells.set(key, cell);
        }
        return cell;
      };
    for (
      let attempt = 0;
      attempt < (scaled ? attempts : Math.min(24, attempts)) && this.jobs.size;
      attempt++
    ) {
      let selected = this.jobs.entries().next().value!;
      if (phase === "all" && attempt % 2 === 0) {
        const required = [...this.jobs].find(
          ([, job]) => !job.refresh && job.type === FLESH_VEINS && job.required,
        );
        if (required) selected = required;
        else
          for (const entry of this.jobs)
            if (!entry[1].refresh && entry[1].type === FLESH_VEINS) {
              selected = entry;
              break;
            }
      }
      if (phase !== "all") {
        let found: typeof selected | undefined;
        for (const entry of this.jobs) {
          const growth = !entry[1].refresh && entry[1].type === FLESH_VEINS;
          if (phase === "growth" ? !growth : growth && !entry[1].styleDirty) continue;
          if (!found) found = entry;
          if (phase === "growth" && attempt % 4 !== 3 && entry[1].required) {
            found = entry;
            break;
          }
          if (phase === "maintenance" || attempt % 4 === 3) break;
        }
        if (!found) break;
        selected = found;
      }
      if (phase === "growth" && attempt % 4 === 3) {
        const direct = [...this.jobs].find(([, job]) => job.direct && !job.refresh);
        if (direct) selected = direct;
      }
      if (phase === "maintenance" && attempt % 2 === 0) {
        const retiring = [...this.jobs].find(([, job]) => job.refresh && job.retiring);
        if (retiring) selected = retiring;
      }
      const [key, job] = selected;
      this.jobs.delete(key);
      if (!job.refresh && !env.valid(job.owner)) continue;
      if ((job.retryAt ?? 0) > this.tick) {
        this.enqueue(job);
        continue;
      }
      const retry = (): void => {
        if (++job.tries < 120) this.enqueue(job);
        else if (job.required && !job.refresh) {
          job.tries = 0;
          job.retryAt = this.tick + 20;
          this.requiredRetries++;
          this.enqueue(job);
        } else this.rejected++;
      };
      const cell = read(job.dimension, job.pos);
      if (cell === "defer") {
        retry();
        continue;
      }
      if (cell === "blocked") continue;
      if (cell.type === TORMENTED_FLESH_VEINS) continue;
      const existing = isSurfaceLayer(cell.type);
      if (job.refresh && !existing && cell.type === "minecraft:air") {
        let owner: number | undefined,
          deferred = false;
        for (let face = 0; face < 6; face++) {
          const support = read(job.dimension, veinOffset(job.pos, face));
          if (support === "defer") {
            deferred = true;
            break;
          }
          if (
            typeof support !== "string" &&
            support.corrupted &&
            support.solid &&
            support.owner &&
            env.valid(support.owner)
          ) {
            owner = support.owner;
            break;
          }
        }
        if (deferred) {
          retry();
          continue;
        }
        if (!owner) continue;
        job.owner = owner;
        job.refresh = false;
        job.trail = true;
        job.type = decadenceVine(job.pos, owner);
      }
      if (
        job.refresh
          ? !existing
          : cell.type !== "minecraft:air" &&
            !/^minecraft:(flowing_)?water$/.test(cell.type) &&
            !(job.type === FLESH_VEINS && (cell.replaceable || (existing && cell.owner === job.owner))) &&
            (!existing || cell.type !== job.type || cell.owner !== job.owner)
      )
        continue;
      let mask = 0,
        edge = false,
        defer = false;
      for (let face = 0; face < 6; face++) {
        const point = veinOffset(job.pos, face),
          support = read(job.dimension, point);
        if (support === "defer") {
          defer = true;
          break;
        }
        if (support === "blocked" || !support.solid) continue;
        if (job.trail || (job.refresh && cell.owner && env.valid(cell.owner) && cell.type !== FLESH_VEINS)) {
          if (!support.corrupted) continue;
          const depth = vineBoundaryDepth(point, face, (p) => read(job.dimension, p));
          if (depth === "defer") {
            defer = true;
            break;
          }
          if ((job.trail || depth >= 2) && !vineTrail(point, face, cell.owner ?? job.owner, depth)) continue;
        }
        mask |= 1 << face;
        if (!support.corrupted) edge = true;
        else if (!job.refresh && job.type === FLESH_VEINS) {
          const retained = env.retain?.(job.dimension, point, cell.owner ?? job.owner, face);
          if (retained === "defer") {
            defer = true;
            break;
          }
          if (retained) edge = true;
        }
      }
      if (defer) {
        retry();
        continue;
      }
      if (job.refresh) mask &= cell.mask;
      if (cell.type === FLESH_VEINS && cell.owner && env.valid(cell.owner)) {
        for (let face = 0; face < 6; face++)
          if (mask & (1 << face)) {
            const point = veinOffset(job.pos, face),
              support = read(job.dimension, point);
            if (typeof support !== "string" && support.corrupted && !veinRemnant(job.pos, cell.owner, face)) {
              const retain = env.retain?.(job.dimension, point, cell.owner ?? job.owner, face);
              if (retain === "defer") {
                defer = true;
                break;
              }
              if (!retain) mask &= ~(1 << face);
            }
          }
      } else if (!existing && (!mask || (!job.trail && !edge && !veinRemnant(job.pos, job.owner)))) continue;
      if (defer) {
        retry();
        continue;
      }
      const style =
        mask && (job.refresh ? cell.type : job.type) === FLESH_VEINS
          ? phase === "growth"
            ? ((cell.type === FLESH_VEINS ? cell.style : undefined) ??
              8 + (corruptionHash(job.pos.x, job.pos.y, job.pos.z, 97) % 4))
            : veinStyle(job.pos, mask, (pos) => read(job.dimension, pos))
          : undefined;
      if (style === "defer") {
        retry();
        continue;
      }
      if (phase === "growth" && cell.type === FLESH_VEINS && mask === cell.mask) {
        this.expand(job, mask, read);
        this.enqueue({ ...job, refresh: true, required: false, depth: 4, styleDirty: true });
        continue;
      }
      if (existing && mask === cell.mask && (style === undefined || cell.style === style)) {
        if (!job.refresh) this.expand(job, mask, read);
        continue;
      }
      const result = env.write(
        job.dimension,
        job.pos,
        job.refresh ? (cell.owner ?? 0) : job.owner,
        mask,
        job.refresh ? cell.type : job.type,
        style,
      );
      if (result === "defer") {
        retry();
        continue;
      }
      if (result !== "placed") {
        this.rejected++;
        continue;
      }
      cells.delete(job.dimension + ":" + job.pos.x + "," + job.pos.y + "," + job.pos.z);
      cells.delete(job.dimension + ":" + job.pos.x + "," + (job.pos.y + 1) + "," + job.pos.z);
      if (phase === "growth" && mask && (job.refresh ? cell.type : job.type) === FLESH_VEINS)
        this.enqueue({ ...job, refresh: true, required: false, depth: 4, styleDirty: true });
      if (!mask) {
        this.removed++;
        if (job.retiring && cell.type === FLESH_VEINS) this.retired++;
      } else if (existing) this.merged++;
      else this.placed++;
      if ((job.refresh ? cell.type : job.type) === FLESH_VEINS)
        for (let x = -1; x <= 1; x++)
          for (let y = -1; y <= 1; y++)
            for (let z = -1; z <= 1; z++)
              if (x || y || z)
                this.enqueue({
                  dimension: job.dimension,
                  pos: { x: job.pos.x + x, y: job.pos.y + y, z: job.pos.z + z },
                  owner: 0,
                  depth: 2,
                  tries: 0,
                  refresh: true,
                  type: FLESH_VEINS,
                });
      if ((job.refresh ? cell.type : job.type) === FLESH_VEINS)
        for (const offset of VEIN_OFFSETS)
          this.refresh(job.dimension, {
            x: job.pos.x + offset.x * 2,
            y: job.pos.y + offset.y * 2,
            z: job.pos.z + offset.z * 2,
          });
      if (!job.refresh) this.expand(job, mask, read);
    }
  }
  diagnostics() {
    return {
      veinJobs: this.pending,
      veinJobCapacity: this.capacity,
      retiringVeinJobs: [...this.jobs.values()].filter((job) => job.retiring).length,
      veinPersistenceChance: 0.2,
      veinInnerBorder: { min: 6, max: VEIN_INNER_WIDTH },
      veinRemnants: "connected patches",
      oldestVeinJobAge: Math.max(
        0,
        ...[...this.jobs.values()].map((job) => this.tick - (job.queuedAt ?? this.tick)),
      ),
      veinLayersPlaced: this.placed,
      veinFacesUpdated: this.merged,
      veinLayersRemoved: this.removed,
      retiredVeinLayers: this.retired,
      veinRequiredRetries: this.requiredRetries,
      veinRejected: this.rejected,
    };
  }
}

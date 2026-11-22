import type {Position} from "./network.js";
import type {DecadenceBiome} from "./palette.js";
import type {DecadenceSourceFamily} from "./materials.js";
import {materialHash} from "./materials.js";
export type DecadenceStructureRule = {
  enabled: boolean;
  structure: string;
  chance: number;
  minStrength: number;
  maxStrength: number;
  regions: readonly DecadenceBiome[];
  sourceFamilies: readonly DecadenceSourceFamily[];
  minY: number;
  maxY: number;
  minDistanceFromStarter: number;
  maxDistanceFromStarter: number;
  minSpacing: number;
  rotation: "random_cardinal" | "none";
  yOffset: number;
  requireTopSurface: boolean;
  requireLoadedFootprint: boolean;
  minProceduralPoints: number;
};
// The reviewed stone totem reuses the supplied template; coordinates start above converted ground.
export const DECADENCE_STRUCTURE_RULES: readonly DecadenceStructureRule[] = [
  {
    enabled: true,
    structure: "decayed:outbreak_totem",
    chance: 0.025,
    minStrength: 1,
    maxStrength: 999,
    regions: ["soil", "stone", "charred", "root", "transition"],
    sourceFamilies: ["soil", "grass", "stone"],
    minY: -64,
    maxY: 300,
    minDistanceFromStarter: 12,
    maxDistanceFromStarter: 80,
    minSpacing: 80,
    rotation: "random_cardinal",
    yOffset: 0,
    requireTopSurface: true,
    requireLoadedFootprint: true,
    minProceduralPoints: 0,
  },
  {
    enabled: false,
    structure: "decayed:my_structure",
    chance: 0.01,
    minStrength: 2,
    maxStrength: 999,
    regions: ["soil"],
    sourceFamilies: ["soil", "grass"],
    minY: -64,
    maxY: 320,
    minDistanceFromStarter: 32,
    maxDistanceFromStarter: 600,
    minSpacing: 80,
    rotation: "random_cardinal",
    yOffset: 0,
    requireTopSurface: true,
    requireLoadedFootprint: true,
    minProceduralPoints: 0,
  },
  {
    enabled: false,
    structure: "decayed:stone_ruin",
    chance: 0.005,
    minStrength: 3,
    maxStrength: 999,
    regions: ["stone", "charred"],
    sourceFamilies: ["stone"],
    minY: -64,
    maxY: 320,
    minDistanceFromStarter: 48,
    maxDistanceFromStarter: 600,
    minSpacing: 96,
    rotation: "random_cardinal",
    yOffset: 0,
    requireTopSurface: true,
    requireLoadedFootprint: true,
    minProceduralPoints: 0,
  },
  {
    enabled: false,
    structure: "decayed:root_shrine",
    chance: 0.003,
    minStrength: 4,
    maxStrength: 999,
    regions: ["root", "transition"],
    sourceFamilies: ["soil", "grass"],
    minY: -64,
    maxY: 320,
    minDistanceFromStarter: 64,
    maxDistanceFromStarter: 600,
    minSpacing: 128,
    rotation: "none",
    yOffset: 0,
    requireTopSurface: true,
    requireLoadedFootprint: true,
    minProceduralPoints: 0,
  },
];
export type StructureSite = {
  encounter?: boolean;
  colony: number;
  dimension: string;
  pos: Position;
  origin: Position;
  strength: number;
  region: DecadenceBiome;
  sourceFamily: DecadenceSourceFamily;
  top: boolean;
  proceduralPoints: number;
};
export type StructureMark = { colony: number; dimension: string; pos: Position };
export const structureRuleEligible = (
  rule: DecadenceStructureRule,
  site: StructureSite,
  marks: readonly StructureMark[],
): boolean => {
  const distance = Math.hypot(site.pos.x - site.origin.x, site.pos.z - site.origin.z);
  return (
    (rule.structure !== "decayed:outbreak_totem" || !!site.encounter) &&
    (!site.encounter || !marks.some((mark) => mark.colony === site.colony)) &&
    rule.enabled &&
    /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(rule.structure) &&
    Number.isFinite(rule.chance) &&
    rule.chance > 0 &&
    rule.chance <= 1 &&
    Number.isFinite(rule.minSpacing) &&
    rule.minSpacing >= 1 &&
    site.strength >= rule.minStrength &&
    site.strength <= rule.maxStrength &&
    site.pos.y >= rule.minY &&
    site.pos.y <= rule.maxY &&
    distance >= rule.minDistanceFromStarter &&
    distance <= rule.maxDistanceFromStarter &&
    rule.regions.includes(site.region) &&
    rule.sourceFamilies.includes(site.sourceFamily) &&
    (!rule.requireTopSurface || site.top) &&
    site.proceduralPoints >= rule.minProceduralPoints &&
    marks.every(
      (mark) =>
        mark.dimension !== site.dimension ||
        Math.hypot(mark.pos.x - site.pos.x, mark.pos.z - site.pos.z) >= rule.minSpacing,
    ) &&
    materialHash(site.pos.x, site.pos.y, site.pos.z, site.colony) / 4294967296 < rule.chance
  );
};
export const structurePosition = (pos: Position, size: Position, rotation: number): Position =>
  rotation === 1
    ? { x: size.z - 1 - pos.z, y: pos.y, z: pos.x }
    : rotation === 2
      ? { x: size.x - 1 - pos.x, y: pos.y, z: size.z - 1 - pos.z }
      : rotation === 3
        ? { x: pos.z, y: pos.y, z: size.x - 1 - pos.x }
        : { ...pos };
export const structureStates = (
  states: Record<string, string | number | boolean>,
  rotation: number,
): Record<string, string | number | boolean> => {
  const result = { ...states },
    cardinals = ["north", "east", "south", "west"];
  for (const key of ["minecraft:cardinal_direction", "minecraft:facing_direction", "minecraft:block_face"]) {
    const index = cardinals.indexOf(String(states[key]));
    if (index >= 0) result[key] = cardinals[(index + rotation) % 4];
  }
  for (const prefix of ["minecraft:connection_", "decayed:connection_", "decayed:wall_connection_type_"])
    for (let i = 0; i < 4; i++)
      if (prefix + cardinals[i] in states)
        result[prefix + cardinals[(i + rotation) % 4]] = states[prefix + cardinals[i]];
  return result;
};
type StructureCell = { pos: Position; type: string; states: Record<string, string | number | boolean> };
type StructureSource = { size: Position; cell: (pos: Position) => Omit<StructureCell, "pos"> | undefined };
export interface StructureEnvironment {
  support?: (dimension: string, pos: Position) => "supported" | "blocked" | "defer";
  completed?: (site: StructureSite) => void;
  source: (id: string) => StructureSource | undefined;
  read: (dimension: string, pos: Position) => "air" | "blocked" | "defer";
  place: (site: StructureSite, cell: StructureCell) => "placed" | "blocked" | "defer";
  save: (marks: readonly StructureMark[]) => void;
  allowed: (type: string) => boolean;
  valid: (colony: number) => boolean;
  error: (error: unknown) => void;
}
export class DecadenceStructures {
  private job:
    | {
        site: StructureSite;
        rule: DecadenceStructureRule;
        source: StructureSource;
        rotation: number;
        scan: number;
        checked: number;
        cursor: number;
        cells: StructureCell[];
        reserved: boolean;
      }
    | undefined;
  private marks: StructureMark[] = [];
  private nextAttempt = 0;
  readonly metrics = { structureAttempts: 0, structurePlacements: 0, structureRejected: 0 };
  ready = (tick: number): boolean => !this.job && tick >= this.nextAttempt;
  load = (value: unknown): void => {
    if (value === undefined) return;
    const marks = typeof value === "string" && value.length <= 24000 ? JSON.parse(value) : null;
    if (
      !Array.isArray(marks) ||
      marks.length > 512 ||
      marks.some(
        (m) =>
          !m ||
          !Number.isSafeInteger(m.colony) ||
          m.colony < 1 ||
          typeof m.dimension !== "string" ||
          !m.pos ||
          ![m.pos.x, m.pos.y, m.pos.z].every(Number.isSafeInteger),
      )
    )
      throw new Error("Invalid Decadence structure spacing save.");
    this.marks = marks;
  };
  consider = (
    tick: number,
    site: StructureSite,
    env: StructureEnvironment,
    rules = DECADENCE_STRUCTURE_RULES,
  ): void => {
    if (this.job || tick < this.nextAttempt || !env.valid(site.colony)) return;
    this.nextAttempt = tick + 80;
    const rule = rules.find((rule) => structureRuleEligible(rule, site, this.marks));
    if (!rule) return;
    this.metrics.structureAttempts++;
    try {
      const source = env.source(rule.structure);
      if (
        !source ||
        ![source.size.x, source.size.y, source.size.z].every((n) => Number.isSafeInteger(n) && n > 0) ||
        source.size.x * source.size.y * source.size.z > 4096 ||
        this.marks.length >= 512
      )
        throw new Error("Structure missing or exceeds the 4096-cell footprint limit.");
      this.job = {
        site,
        rule,
        source,
        rotation:
          rule.rotation === "random_cardinal"
            ? materialHash(site.pos.x, site.pos.y, site.pos.z, site.colony) % 4
            : 0,
        scan: 0,
        checked: 0,
        cursor: 0,
        cells: [],
        reserved: false,
      };
    } catch (error) {
      this.metrics.structureRejected++;
      env.error(error);
    }
  };
  step = (env: StructureEnvironment): void => {
    const job = this.job;
    if (!job) return;
    if (!env.valid(job.site.colony)) {
      this.job = undefined;
      return;
    }
    try {
      const { size } = job.source,
        volume = size.x * size.y * size.z;
      for (let i = 0; i < 8 && job.scan < volume; i++, job.scan++) {
        const pos = {
            x: job.scan % size.x,
            y: Math.floor(job.scan / (size.x * size.z)),
            z: Math.floor(job.scan / size.x) % size.z,
          },
          cell = job.source.cell(pos);
        if (!cell || cell.type === "minecraft:air") continue;
        if (!env.allowed(cell.type) || job.cells.length >= 512)
          throw new Error("Structure requires immune corruption blocks and at most 512 placed cells.");
        const offset = structurePosition(pos, size, job.rotation);
        job.cells.push({
          type: cell.type,
          states: structureStates(cell.states, job.rotation),
          pos: {
            x: job.site.pos.x + offset.x,
            y: job.site.pos.y + 1 + job.rule.yOffset + offset.y,
            z: job.site.pos.z + offset.z,
          },
        });
      }
      if (job.scan < volume) return;
      if (!job.rule.requireLoadedFootprint) job.checked = job.cells.length;
      for (let i = 0; i < 8 && job.checked < job.cells.length; i++, job.checked++) {
        const result = env.read(job.site.dimension, job.cells[job.checked].pos);
        if (result === "defer") return;
        if (result !== "air") throw new Error("Structure footprint is obstructed.");
        const cell = job.cells[job.checked];
        if (env.support && cell.pos.y === job.site.pos.y + 1 + job.rule.yOffset) {
          const support = env.support(job.site.dimension, { ...cell.pos, y: cell.pos.y - 1 });
          if (support === "defer") return;
          if (support !== "supported") throw new Error("Structure foundation is unsupported.");
        }
      }
      if (job.checked < job.cells.length) return;
      if (!job.cells.length) throw new Error("Structure has no placeable corruption blocks.");
      if (!job.reserved) {
        const marks = [
          ...this.marks,
          { colony: job.site.colony, dimension: job.site.dimension, pos: { ...job.site.pos } },
        ];
        env.save(marks);
        this.marks = marks;
        job.reserved = true;
      }
      const result = env.place(job.site, job.cells[job.cursor]);
      if (result === "defer") return;
      if (result === "blocked") throw new Error("Structure footprint changed during placement.");
      if (++job.cursor === job.cells.length) {
        this.metrics.structurePlacements++;
        this.job = undefined;
        env.completed?.(job.site);
      }
    } catch (error) {
      this.job = undefined;
      this.metrics.structureRejected++;
      env.error(error);
    }
  };
  retire = (colony: number, env: StructureEnvironment): void => {
    if (this.job?.site.colony === colony) this.job = undefined;
    const marks = this.marks.filter((mark) => mark.colony !== colony);
    if (marks.length !== this.marks.length) {
      env.save(marks);
      this.marks = marks;
    }
  };
}

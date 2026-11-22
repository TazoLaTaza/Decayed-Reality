import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import type { Block, Dimension, Entity, Vector3 } from "@minecraft/server";
import { isStormHuntEligible } from "./stormHuntEligibility.js";
import { constructionWeight } from "./constructionBlocks.js";

export type StormDistractionKind = "firework" | "structure";
export type StormDistractionFocus = {
  kind: StormDistractionKind;
  anchor: Vector3;
  priority: number;
  score: number;
  until: number;
  sourceId?: string;
};

type FireworkSignal = { entity?: Entity; dimensionId: string; anchor: Vector3; born: number; until: number };
type StructureCandidate = { anchor: Vector3; score: number; foundTick: number };
type StormDistractionState = {
  seed: number;
  cursor: number;
  nextStructureScan: number;
  structureCooldownUntil: number;
  candidate?: StructureCandidate;
  active?: StormDistractionFocus;
  lastSeenTick: number;
};

const TPS = 20;
const FIREWORK_ID = "minecraft:fireworks_rocket";
const FIREWORK_RADIUS = 960;
const FIREWORK_LINGER = TPS * 14;
const STRUCTURE_RADIUS = 280;
const STRUCTURE_SCAN_INTERVAL = TPS;
const STRUCTURE_SAMPLES_PER_SCAN = 10;
const STRUCTURE_MIN_SCORE = 13;
const STRUCTURE_CANDIDATE_TTL = TPS * 20;
const STRUCTURE_STAY_MIN = TPS * 28;
const STRUCTURE_STAY_MAX = TPS * 52;
const STRUCTURE_COOLDOWN_MIN = TPS * 75;
const STRUCTURE_COOLDOWN_MAX = TPS * 135;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const fireworks = new Map<string, FireworkSignal>();
const states = new Map<string, StormDistractionState>();

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const randInt = (a: number, b: number): number => a + Math.floor(Math.random() * (b - a + 1));
const copy = (p: Vector3): Vector3 => ({ x: p.x, y: p.y, z: p.z });
const distSqXZ = (a: Vector3, b: Vector3): number => {
  const x = a.x - b.x,
    z = a.z - b.z;
  return x * x + z * z;
};
const valid = (e: Entity | undefined | null): e is Entity => {
  try {
    return !!e?.isValid;
  } catch (error) {
    reportCaughtError("systems/stormDistraction", "return !!e?.isValid at source line 50", error);
    return false;
  }
};
const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const stateFor = (storm: Entity): StormDistractionState => {
  let s = states.get(storm.id);
  if (s) return s;
  s = {
    seed: hash(storm.id),
    cursor: 0,
    nextStructureScan: 0,
    structureCooldownUntil: 0,
    lastSeenTick: system.currentTick,
  };
  states.set(storm.id, s);
  return s;
};

const loaded = (dimension: Dimension, p: Vector3): boolean => {
  try {
    return dimension.isChunkLoaded(p);
  } catch (error) {
    reportCaughtError(
      "systems/stormDistraction",
      "return dimension.isChunkLoaded(p) at source line 82",
      error,
    );
    return true;
  }
};

const surfaceBlock = (storm: Entity, x: number, z: number): Block | undefined => {
  const dim = storm.dimension;
  const probe = { x, y: storm.location.y + 96, z };
  if (!loaded(dim, probe)) return undefined;
  try {
    const hit =
      (countRuntimeOperation("raycasts"),
      dim.getBlockFromRay(
        probe,
        { x: 0, y: -1, z: 0 },
        { maxDistance: 320, includeLiquidBlocks: false, includePassableBlocks: false },
      ));
    return hit?.block;
  } catch (error) {
    reportCaughtError(
      "systems/stormDistraction",
      "const hit=dim.getBlockFromRay(probe,{x:0,y:-1,z:0},{maxDistance:320,includeLiquidBlocks:false,includePassableBlocks:false}); return hit?.blo at source line 92",
      error,
    );
    return undefined;
  }
};

const scoreCluster = (storm: Entity, seedBlock: Block): StructureCandidate | undefined => {
  const dim = storm.dimension,
    b = seedBlock.location;
  let score = 0,
    count = 0,
    sx = 0,
    sy = 0,
    sz = 0;
  // Sparse 7x7x7 probe: enough to distinguish a roof/wall cluster from one crafted block.
  for (const ox of [-3, 0, 3])
    for (const oz of [-3, 0, 3])
      for (const oy of [-3, 0, 3, 6]) {
        let block: Block | undefined;
        try {
          block =
            (countRuntimeOperation("blockQueries"), dim.getBlock({ x: b.x + ox, y: b.y + oy, z: b.z + oz }));
        } catch (error) {
          reportCaughtError(
            "systems/stormDistraction",
            "block=dim.getBlock({x:b.x+ox,y:b.y+oy,z:b.z+oz}) at source line 101",
            error,
          );
        }
        if (!block) continue;
        const w = constructionWeight(block.typeId);
        if (w <= 0) continue;
        score += w;
        count++;
        sx += block.location.x;
        sy += block.location.y;
        sz += block.location.z;
      }
  if (count < 6 || score < STRUCTURE_MIN_SCORE) return undefined;
  return {
    anchor: { x: sx / count + 0.5, y: sy / count + 2, z: sz / count + 0.5 },
    score,
    foundTick: system.currentTick,
  };
};

const scanStructures = (storm: Entity, s: StormDistractionState): void => {
  const now = system.currentTick;
  if (now < s.nextStructureScan || now < s.structureCooldownUntil) return;
  s.nextStructureScan = now + STRUCTURE_SCAN_INTERVAL;
  const origin = storm.location;
  let best = s.candidate && now - s.candidate.foundTick <= STRUCTURE_CANDIDATE_TTL ? s.candidate : undefined;
  for (let i = 0; i < STRUCTURE_SAMPLES_PER_SCAN; i++) {
    const n = s.cursor++,
      u = (n * 0.61803398875 + (s.seed & 1023) / 1024) % 1,
      r = 28 + Math.sqrt(u) * (STRUCTURE_RADIUS - 28),
      a = n * GOLDEN_ANGLE + (s.seed % 6283) / 1000;
    const x = origin.x + Math.cos(a) * r,
      z = origin.z + Math.sin(a) * r,
      top = surfaceBlock(storm, x, z);
    if (!top || constructionWeight(top.typeId) <= 0) continue;
    const candidate = scoreCluster(storm, top);
    if (candidate && (!best || candidate.score > best.score)) best = candidate;
  }
  s.candidate = best;
};

const cleanupFireworks = (): void => {
  const now = system.currentTick;
  for (const [id, f] of fireworks) {
    if (valid(f.entity)) {
      try {
        f.anchor = copy(f.entity.location);
      } catch (error) {
        reportCaughtError(
          "systems/stormDistraction",
          "f.anchor=copy(f.entity.location) at source line 130",
          error,
        );
      }
    }
    if (now > f.until) fireworks.delete(id);
  }
};

const bestFirework = (storm: Entity): StormDistractionFocus | undefined => {
  const now = system.currentTick,
    maxD2 = FIREWORK_RADIUS * FIREWORK_RADIUS;
  let best: StormDistractionFocus | undefined,
    bestValue = -Infinity;
  for (const [id, f] of fireworks) {
    if (f.dimensionId !== storm.dimension.id || now > f.until) continue;
    if (valid(f.entity)) {
      try {
        f.anchor = copy(f.entity.location);
      } catch (error) {
        reportCaughtError(
          "systems/stormDistraction",
          "f.anchor=copy(f.entity.location) at source line 140",
          error,
        );
      }
    }
    const d2 = distSqXZ(storm.location, f.anchor);
    if (d2 > maxD2) continue;
    const age = clamp((now - f.born) / FIREWORK_LINGER, 0, 1),
      value = 1000 - d2 / (FIREWORK_RADIUS * 1.8) - age * 120;
    if (value <= bestValue) continue;
    bestValue = value;
    best = {
      kind: "firework",
      anchor: copy(f.anchor),
      priority: 100,
      score: value,
      until: f.until,
      sourceId: id,
    };
  }
  return best;
};

/** Registers an explicit high-priority visual/noise distraction. */
export const registerFireworkDistraction = (entity: Entity): void => {
  if (!valid(entity) || entity.typeId !== FIREWORK_ID) return;
  fireworks.set(entity.id, {
    entity,
    dimensionId: entity.dimension.id,
    anchor: copy(entity.location),
    born: system.currentTick,
    until: system.currentTick + FIREWORK_LINGER,
  });
};

/**
 * Updates one storm's external distraction state. Fireworks always beat structures.
 * Structure scans are sparse and staggered; they never create scent nodes.
 */
export const updateStormDistraction = (storm: Entity): StormDistractionFocus | null => {
  const stormId = storm.id;
  if (!isStormHuntEligible(storm)) {
    states.delete(stormId);
    return null;
  }
  const now = system.currentTick,
    s = stateFor(storm);
  s.lastSeenTick = now;
  if (now % 20 === 0) cleanupFireworks();
  const rocket = bestFirework(storm);
  if (rocket) {
    s.active = rocket;
    return rocket;
  }

  scanStructures(storm, s);
  if (s.active?.kind === "structure" && now <= s.active.until) return s.active;
  if (s.active && now > s.active.until) s.active = undefined;

  const c = s.candidate;
  if (c && now - c.foundTick <= STRUCTURE_CANDIDATE_TTL && now >= s.structureCooldownUntil) {
    const duration = randInt(STRUCTURE_STAY_MIN, STRUCTURE_STAY_MAX);
    s.active = {
      kind: "structure",
      anchor: copy(c.anchor),
      priority: 45,
      score: c.score,
      until: now + duration,
    };
    s.structureCooldownUntil = now + duration + randInt(STRUCTURE_COOLDOWN_MIN, STRUCTURE_COOLDOWN_MAX);
    s.candidate = undefined;
    return s.active;
  }
  return null;
};

/** Read-only focus used by head animation. It never performs a structure scan. */
export const getStormDistractionFocus = (storm: Entity): StormDistractionFocus | null => {
  if (!isStormHuntEligible(storm)) return null;
  const s = states.get(storm.id),
    a = s?.active;
  if (!a || system.currentTick > a.until) return null;
  if (a.kind === "firework" && a.sourceId) {
    const f = fireworks.get(a.sourceId);
    if (f) {
      if (valid(f.entity)) {
        try {
          f.anchor = copy(f.entity.location);
        } catch (error) {
          reportCaughtError(
            "systems/stormDistraction",
            "f.anchor=copy(f.entity.location) at source line 185",
            error,
          );
        }
      }
      a.anchor = copy(f.anchor);
    }
  }
  return a;
};

export const clearStormDistraction = (storm: Entity): void => {
  states.delete(storm.id);
};

try {
  world.afterEvents.entitySpawn.subscribe(
    profileCallback("systems/stormDistraction/event:EntitySpawnAfterEventSignal", ({ entity }) => {
      if (entity?.typeId === FIREWORK_ID) registerFireworkDistraction(entity);
    }),
  );
} catch (error) {
  reportCaughtError(
    "systems/stormDistraction",
    "world.afterEvents.entitySpawn.subscribe(({entity})=>{if(entity?.typeId===FIREWORK_ID)registerFireworkDistraction(entity)}) at source line 191",
    error,
  );
}

try {
  scheduleInterval(
    "systems/stormDistraction",
    "gameplay",
    () => {
      const now = system.currentTick;
      for (const [id, s] of states) if (now - s.lastSeenTick > TPS * 45) states.delete(id);
    },
    TPS * 30,
  );
} catch (error) {
  reportCaughtError(
    "systems/stormDistraction",
    'scheduleInterval("systems/stormDistraction","gameplay",()=>{const now=system.currentTick;for(const [id,s] of states)if(now-s.lastSeenTick>TP at source line 193',
    error,
  );
}
onStormReloadCleanup((ids) => {
  for (const id of ids) states.delete(id);
});

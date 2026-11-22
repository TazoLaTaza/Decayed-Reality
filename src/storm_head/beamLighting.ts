import { world,system } from "@minecraft/server";
import type { Dimension,Vector3,Block,Entity } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { onStormReloadCleanup } from "../core/stormReloadGuard.js";

type Light = { dimension: string; point: Vector3; owners: Set<string>; checked?: number; level?: number };
type Session = {
  dimension: string;
  initialY: number;
  light?: string;
  rayY?: number;
  updated?: number;
  ownerPosition?: Vector3;
  body?: string;
  entity?: Entity;
  signature?: string;
  valid?: boolean;
};
type Contact = { block?: Block; point: Vector3; normal?: Vector3 };
export const BEAM_LIGHT_CFG = { enabled: true, maxLights: 64, operationsPerTick: 8, readsPerTick: 96 };
const journal = "decayed:beam_lights",
  lights = new Map<string, Light>(),
  sessions = new Map<string, Session>(),
  ended = new Map<string, string>();
onStormReloadCleanup((ids) => {
  for (const id of ids) end(id, "reload");
});
let initialized = false,
  budgetTick = -1,
  budget = 0,
  readBudget = 0,
  lastSaved: string | undefined,
  cleanupCursor = 0;
const key = (dimension: string, p: Vector3) => `${dimension}/${p.x}/${p.y}/${p.z}`;
const lightLevel = (type: string): number =>
  /^minecraft:light_block_(?:[1-9]|1[0-5])$/.test(type) ? Number(type.slice(type.lastIndexOf("_") + 1)) : 0;
const integerPoint = (p: Vector3) => p && [p.x, p.y, p.z].every(Number.isInteger);
const save = () => {
  const value = JSON.stringify({
    version: 3,
    lights: [...lights.values()].map((l) => ({
      dimension: l.dimension,
      point: l.point,
      level: l.level ?? 15,
    })),
    sessions: [...sessions].map(([owner, s]) => ({
      owner,
      dimension: s.dimension,
      initialY: s.initialY,
      light: s.light,
      body: s.body,
      ownerPosition: s.ownerPosition,
    })),
  });
  if (value !== lastSaved) {
    world.setDynamicProperty(journal, value);
    lastSaved = value;
  }
};
const initialize = () => {
  if (initialized) return;
  initialized = true;
  const value = world.getDynamicProperty(journal);
  if (typeof value !== "string") return;
  try {
    const data = JSON.parse(value),
      cells = Array.isArray(data) ? data : data.lights;
    for (const l of (Array.isArray(cells) ? cells : []).slice(0, BEAM_LIGHT_CFG.maxLights))
      if (typeof l.dimension === "string" && integerPoint(l.point))
        lights.set(key(l.dimension, l.point), {
          dimension: l.dimension,
          point: l.point,
          level: Number.isInteger(l.level) && l.level >= 1 && l.level <= 15 ? l.level : 15,
          owners: new Set(),
        });
    for (const s of (Array.isArray(data.sessions) ? data.sessions : []).slice(0, BEAM_LIGHT_CFG.maxLights))
      if (typeof s.owner === "string" && typeof s.dimension === "string" && Number.isInteger(s.initialY)) {
        const light = typeof s.light === "string" ? lights.get(s.light) : undefined;
        if (light && light.dimension !== s.dimension) continue;
        sessions.set(s.owner, {
          dimension: s.dimension,
          initialY: s.initialY,
          light: light ? s.light : undefined,
          body: typeof s.body === "string" ? s.body : undefined,
          ownerPosition: integerPoint(s.ownerPosition) ? s.ownerPosition : undefined,
        });
        light?.owners.add(s.owner);
      }
  } catch (error) {
    reportCaughtError("storm_head/beamLighting", "restore owned light journal", error);
  }
};
const resetBudget = () => {
  if (budgetTick !== system.currentTick) {
    budgetTick = system.currentTick;
    budget = BEAM_LIGHT_CFG.operationsPerTick;
    readBudget = BEAM_LIGHT_CFG.readsPerTick;
  }
};
const read = (dimension: Dimension, p: Vector3) => {
  if (
    readBudget <= 0 ||
    p.y < dimension.heightRange.min ||
    p.y >= dimension.heightRange.max ||
    !dimension.isChunkLoaded(p)
  )
    return;
  readBudget--;
  return (countRuntimeOperation("blockQueries"), dimension.getBlock(p));
};
const end = (owner: string, reason: string, persist = true) => {
  const s = sessions.get(owner);
  if (!s) return;
  lights.get(s.light ?? "")?.owners.delete(owner);
  sessions.delete(owner);
  if (ended.size >= 64) ended.delete(ended.keys().next().value!);
  ended.set(owner, reason);
  if (persist) save();
};
export const syncBeamLight = (
  owner: string,
  dimension: Dimension,
  contact?: Contact,
  entity?: Entity,
  body?: string,
): void => {
  initialize();
  resetBudget();
  let session = sessions.get(owner);
  if (session && session.dimension !== dimension.id) {
    end(owner, "dimension changed");
    session = undefined;
  }
  if (!session && sessions.size >= BEAM_LIGHT_CFG.maxLights) return;
  try {
    const validContact =
      contact?.block &&
      dimension.isChunkLoaded(contact.point) &&
      contact.block.isValid &&
      contact.block.dimension.id === dimension.id &&
      !contact.block.isAir
        ? contact
        : undefined;
    if (session) {
      session.entity = entity;
      session.body = body ?? session.body;
      if (entity?.isValid)
        session.ownerPosition = {
          x: Math.floor(entity.location.x),
          y: Math.floor(entity.location.y),
          z: Math.floor(entity.location.z),
        };
      session.rayY = validContact?.point.y;
    }
    if (!BEAM_LIGHT_CFG.enabled || budget <= 0 || (!session && !validContact)) return;
    const previous = session?.light,
      prior = previous ? lights.get(previous) : undefined;
    const p = validContact?.point ?? prior?.point;
    if (!p) return;
    const n = validContact?.normal ?? { x: 0, y: 1, z: 0 },
      initial = {
        x: Math.floor(p.x + n.x * 0.1),
        y: Math.floor(p.y + n.y * 0.1),
        z: Math.floor(p.z + n.z * 0.1),
      },
      y = session?.initialY ?? initial.y;
    const signature = key(dimension.id, { x: initial.x, y, z: initial.z });
    if (prior && session?.signature === signature && system.currentTick < (prior.checked ?? 0) + 20) return;
    const candidates = [{ x: initial.x, y, z: initial.z }];
    for (const [x, z] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ])
      candidates.push({ x: initial.x + x, y, z: initial.z + z });
    candidates.push({ x: initial.x, y: y + 1, z: initial.z });
    for (const point of candidates) {
      const id = key(dimension.id, point),
        existing = lights.get(id),
        block = read(dimension, point);
      if (!block) continue;
      if (
        (existing && lightLevel(block.typeId) > 0) ||
        (block.isAir && (existing || lights.size < BEAM_LIGHT_CFG.maxLights))
      ) {
        const light: Light = existing ?? {
          dimension: dimension.id,
          point,
          owners: new Set<string>(),
          level: 15,
        };
        const created = !session;
        session ??= {
          dimension: dimension.id,
          initialY: y,
          entity,
          body,
          rayY: validContact?.point.y,
          ownerPosition: entity?.isValid
            ? {
                x: Math.floor(entity.location.x),
                y: Math.floor(entity.location.y),
                z: Math.floor(entity.location.z),
              }
            : undefined,
        };
        const actual = lightLevel(block.typeId),
          changed =
            created || previous !== id || !light.owners.has(owner) || (actual > 0 && actual !== light.level);
        if (actual > 0) light.level = actual;
        lights.set(id, light);
        sessions.set(owner, session);
        light.owners.add(owner);
        session.light = id;
        if (changed) save();
        if (block.isAir || actual !== 15)
          try {
            block.setType("minecraft:light_block_15");
            light.level = 15;
            budget--;
          } catch (error) {
            light.owners.delete(owner);
            session.light = previous;
            if (!existing) lights.delete(id);
            if (created) sessions.delete(owner);
            save();
            throw error;
          }
        if (previous && previous !== id) {
          const old = lights.get(previous);
          old?.owners.delete(owner);
          if (old && !old.owners.size && budget > 0) {
            const retired = read(dimension, old.point);
            if (retired) {
              if (lightLevel(retired.typeId)) {
                retired.setType("minecraft:air");
                budget--;
              }
              lights.delete(previous);
            }
          }
        }
        light.checked = system.currentTick;
        session.updated = system.currentTick;
        session.signature = signature;
        session.valid = true;
        if (changed) save();
        return;
      }
    }
  } catch (error) {
    reportCaughtError("storm_head/beamLighting", "maintain anchored beam light", error, {
      cooldownTicks: 100,
    });
  }
};
export const cleanupBeamLights = (alive: Set<string>): void => {
  initialize();
  resetBudget();
  const ownerCount = sessions.size,
    lightCount = lights.size;
  if (!BEAM_LIGHT_CFG.enabled) for (const owner of sessions.keys()) end(owner, "lighting disabled", false);
  for (const [owner, s] of sessions) {
    if (alive.has(owner)) continue;
    let entity: Entity | undefined, body: Entity | undefined;
    try {
      entity = s.entity ?? world.getEntity(owner);
      body = s.body ? world.getEntity(s.body) : undefined;
    } catch (error) {
      end(owner, "invalid owner reference", false);
      reportCaughtError("storm_head/beamLighting", "retire invalid saved owner", error, {
        cooldownTicks: 100,
      });
      continue;
    }
    const dimension = world.getDimension(s.dimension);
    if (
      world.getDynamicProperty("decayed:removed_storm_" + owner) === true ||
      (s.body && world.getDynamicProperty("decayed:removed_storm_" + s.body) === true)
    ) {
      end(owner, "owner removed", false);
      continue;
    }
    if (
      (entity?.isValid && entity.dimension.id !== s.dimension) ||
      (body?.isValid && body.dimension.id !== s.dimension)
    ) {
      end(owner, "dimension changed", false);
      continue;
    }
    if (s.ownerPosition && !dimension.isChunkLoaded(s.ownerPosition)) continue;
    if (entity?.isValid || (s.entity && !s.entity.isValid) || (!s.ownerPosition && !s.body))
      end(owner, "beam or owner inactive", false);
  }
  const entries = [...lights];
  let changed = false,
    visited = 0;
  for (; visited < entries.length; visited++) {
    if (budget <= 0) break;
    const [id, light] = entries[(cleanupCursor + visited) % entries.length],
      level = light.level ?? 15;
    if (light.owners.size && level === 15) continue;
    try {
      const block = read(world.getDimension(light.dimension), light.point);
      if (!block) {
        lights.delete(id);
        lights.set(id, light);
        continue;
      }
      budget--;
      if (lightLevel(block.typeId)) {
        const next = light.owners.size ? 15 : 0;
        block.setType(next ? "minecraft:light_block_15" : "minecraft:air");
        light.level = next;
        changed = true;
        if (!next) lights.delete(id);
      } else if (!light.owners.size) {
        lights.delete(id);
        changed = true;
      }
    } catch (error) {
      reportCaughtError("storm_head/beamLighting", "remove retired owned light", error, {
        cooldownTicks: 100,
      });
    }
  }
  cleanupCursor = entries.length ? (cleanupCursor + Math.max(1, visited)) % entries.length : 0;
  if (changed || ownerCount !== sessions.size || lightCount !== lights.size) save();
};
const relinquish = (block: Block) => {
  initialize();
  const id = key(block.dimension.id, block.location),
    light = lights.get(id);
  if (!light) return;
  for (const owner of light.owners) {
    const s = sessions.get(owner);
    if (s) {
      s.light = undefined;
      s.signature = undefined;
      s.valid = false;
    }
  }
  lights.delete(id);
  save();
};
world.afterEvents.playerPlaceBlock.subscribe(({ block }) => relinquish(block));
world.afterEvents.playerBreakBlock.subscribe(({ block }) => relinquish(block));
world.afterEvents.explosion.subscribe(({ dimension }) => {
  for (const light of lights.values()) if (light.dimension === dimension.id) light.checked = -Infinity;
});
export const beamLightingDiagnostics = () => ({
  level: 15,
  budgetRemaining: budget,
  owners: sessions.size,
  activeLights: [...lights.values()].filter((l) => l.owners.size).length,
  lights: [...lights].map(([id, l]) => ({
    id,
    owners: [...l.owners],
    position: l.point,
    dimension: l.dimension,
    level: l.level ?? 15,
    targetLevel: l.owners.size ? 15 : 0,
    pendingCleanup: !l.owners.size,
  })),
  sessions: [...sessions].map(([owner, s]) => ({
    owner,
    initialY: s.initialY,
    rayY: s.rayY,
    terrainDifference: s.rayY === undefined ? undefined : s.initialY - s.rayY,
    position: lights.get(s.light ?? "")?.point,
    valid: s.valid,
    lastUpdateTick: s.updated,
  })),
  cleanupReasons: [...ended],
});

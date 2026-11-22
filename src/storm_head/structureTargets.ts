import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { system } from "@minecraft/server";
import type { Block, Entity, Vector3 } from "@minecraft/server";
import { reportCaughtError } from "../core/diagnostics.js";
import { constructionWeight } from "../systems/constructionBlocks.js";
import { getStormDistractionFocus } from "../systems/stormDistraction.js";
import { HEAD_CFG, STRUCTURE_TARGET_CFG } from "./config.js";
import { clamp, directionFromRotation, distSq, hash, normalize, sub, wrap180 } from "./math.js";
import { beamAimRotation, beamDirection, beamOrigin, isHeadActive, currentStormBodies, isSeveredPhase, phaseOf } from "./source.js";
import { carrierStates, explicitHeadTargets, headModeOverrides, headStates } from "./state.js";
import type { HeadState } from "./state.js";

export const STRUCTURE_SCAN_INTERVAL = 4,
  STRUCTURE_RAYS_PER_STEP = 3,
  STRUCTURE_NEIGHBOR_PROBES = 8,
  STRUCTURE_LOCK_TICKS = 160,
  STRUCTURE_CONTACT_GRACE = 40,
  STRUCTURE_HARD_TIMEOUT = 400,
  STRUCTURE_SEARCH_RADIUS = 14,
  STRUCTURE_MAX_TRACKED = 96,
  STRUCTURE_DISCOVERY_BUDGET = 12;
const probeOffsets = [
  [0, 1, 0],
  [0, 3, 0],
  [2, 1, 0],
  [-2, 1, 0],
  [0, 1, 2],
  [0, 1, -2],
  [4, 1, 0],
  [-4, 1, 0],
] as const;
const connectedOffsets = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
] as const;
let headCursor = 0;
const blockPoint = (block: Block): Vector3 => ({ x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 });
const blockKey = (point: Vector3): string =>
  `${Math.floor(point.x)}|${Math.floor(point.y)}|${Math.floor(point.z)}`;
const sameBlock = (a: Vector3 | undefined, b: Vector3): boolean => !!a && blockKey(a) === blockKey(b);
const clearFocus = (state: HeadState, nextCheck = system.currentTick + 1): void => {
  if (!state.structure) return;
  const focus = state.structure;
  focus.point = undefined;
  focus.block = undefined;
  focus.anchor = undefined;
  focus.expires = 0;
  focus.hardExpires = 0;
  focus.acquiredTick = undefined;
  focus.lastContactTick = undefined;
  focus.frontier.length = 0;
  focus.queued.clear();
  focus.tracked.length = 0;
  focus.nextCheck = nextCheck;
};
const liveSession = (head: Entity, focus: HeadState["structure"]): boolean =>
  !!focus &&
  focus.dimensionId === head.dimension.id &&
  system.currentTick < focus.hardExpires &&
  !!focus.anchor;
const validTrackedBlock = (
  head: Entity,
  point: Vector3,
  maxDistance: number = STRUCTURE_TARGET_CFG.keepDistance,
): Block | undefined => {
  try {
    if (distSq(point, beamOrigin(head)) > maxDistance ** 2 || !head.dimension.isChunkLoaded(point)) return;
    const block = (countRuntimeOperation("blockQueries"), head.dimension.getBlock(point));
    return block && constructionWeight(block.typeId) > 0 ? block : undefined;
  } catch {
    return undefined;
  }
};
const selectNextBlock = (state: HeadState): boolean => {
  const head = state.entity,
    focus = state.structure;
  if (!focus || !liveSession(head, focus)) return false;
  for (let i = 0; i < focus.tracked.length; i++) {
    const point = focus.tracked[i],
      block = validTrackedBlock(head, point);
    if (!block) continue;
    focus.block = { x: block.x, y: block.y, z: block.z };
    focus.point = blockPoint(block);
    focus.expires = system.currentTick + STRUCTURE_LOCK_TICKS;
    focus.acquiredTick = system.currentTick;
    focus.lastContactTick = undefined;
    return true;
  }
  focus.block = undefined;
  focus.point = undefined;
  return false;
};
export const isHeadStructureAttackActive = (head: Entity): boolean => {
  const state = headStates.get(head.id),
    focus = state?.structure;
  if (!state || !focus || focus.dimensionId !== head.dimension.id) return false;
  if (!focus.anchor) return system.currentTick < focus.expires && !!focus.point;
  if (!liveSession(head, focus)) return false;
  if (focus.block && validTrackedBlock(head, focus.block)) return true;
  if (focus.frontier.length) return true;
  return focus.tracked.some((point) => !!validTrackedBlock(head, point));
};
export const pauseHeadStructureSession = (head: Entity, ticks = 1): void => {
  const focus = headStates.get(head.id)?.structure;
  if (!focus?.anchor || focus.dimensionId !== head.dimension.id) return;
  const delta = Math.max(1, Math.floor(ticks));
  focus.expires += delta;
  focus.hardExpires += delta;
  focus.nextCheck += delta;
  if (focus.acquiredTick !== undefined) focus.acquiredTick += delta;
  if (focus.lastContactTick !== undefined) focus.lastContactTick += delta;
};
export const isStructureAttackActive = (storm: Entity): boolean => {
  for (const state of headStates.values())
    if (state.stormId === storm.id && state.entity.isValid && isHeadStructureAttackActive(state.entity))
      return true;
  return false;
};
export const getHeadStructureTarget = (head: Entity): Vector3 | undefined => {
  const focus = headStates.get(head.id)?.structure;
  if (!focus || focus.dimensionId !== head.dimension.id || system.currentTick >= focus.expires) return;
  return focus.anchor ? (liveSession(head, focus) ? focus.point : undefined) : focus.point;
};
export const getHeadStructureBlock = (head: Entity): Vector3 | undefined => {
  const focus = headStates.get(head.id)?.structure;
  if (
    !focus ||
    focus.dimensionId !== head.dimension.id ||
    system.currentTick >= focus.expires ||
    !focus.block
  )
    return;
  return focus.anchor && !liveSession(head, focus) ? undefined : { ...focus.block };
};
export const recordHeadStructureContact = (head: Entity, location: Vector3): void => {
  const focus = headStates.get(head.id)?.structure;
  if (focus?.block && sameBlock(focus.block, location)) focus.lastContactTick = system.currentTick;
};
export const acknowledgeHeadStructureConversion = (head: Entity, location: Vector3): boolean => {
  const state = headStates.get(head.id),
    focus = state?.structure;
  if (!state || !focus?.block || !sameBlock(focus.block, location)) return false;
  focus.tracked = focus.tracked.filter((point) => !sameBlock(point, location));
  focus.block = undefined;
  focus.point = undefined;
  selectNextBlock(state);
  return true;
};
export const scanHeadStructure = (state: HeadState, tick: number, hint?: Vector3): void => {
  const head = state.entity;
  if (!head.isValid) return;
  const source = {
    origin: beamOrigin(head),
    direction: beamDirection(head),
    maxDistance: STRUCTURE_TARGET_CFG.detectionDistance,
  };
  const dimension = head.dimension,
    range = dimension.heightRange,
    seed = hash(head.id),
    carrier = state.stormId ? carrierStates.get(state.stormId) : undefined;
  const storm = currentStormBodies().find((body) => body.id === state.stormId),
    severed = storm ? isSeveredPhase(phaseOf(storm)) : false;
  const yaw = carrier?.rotation.y ?? state.rotation.y,
    yawLimit = severed ? HEAD_CFG.severedYawLimit : HEAD_CFG.yawLimit;
  let focus = state.structure;
  if (!focus || focus.dimensionId !== dimension.id)
    state.structure = focus = {
      dimensionId: dimension.id,
      expires: 0,
      hardExpires: 0,
      nextCheck: 0,
      cursor: seed % 7,
      frontier: [],
      queued: new Set<string>(),
      tracked: [],
    };
  if (tick < focus.nextCheck) return;
  focus.nextCheck = tick + STRUCTURE_SCAN_INTERVAL;
  let rays = 0,
    probes = 0,
    best: Vector3 | undefined,
    bestBlock: Vector3 | undefined,
    bestScore = 0;
  const reachable = (point: Vector3, maxDistance: number = source.maxDistance): boolean => {
    const rotation = beamAimRotation(head, state.position, point);
    return (
      distSq(point, source.origin) <= maxDistance ** 2 &&
      Math.abs(wrap180(rotation.y - yaw)) <= yawLimit &&
      rotation.x >= (severed ? HEAD_CFG.severedPitchMin : HEAD_CFG.pitchMin) &&
      rotation.x <= (severed ? HEAD_CFG.severedPitchMax : HEAD_CFG.pitchMax)
    );
  };
  const cast = (
    origin: Vector3,
    direction: Vector3,
    maxDistance: number = source.maxDistance,
  ): Block | undefined => {
    if (rays >= STRUCTURE_RAYS_PER_STEP) return;
    rays++;
    if (origin.y < range.min || origin.y >= range.max || !dimension.isChunkLoaded(origin)) return;
    return (countRuntimeOperation("raycasts"),
    dimension.getBlockFromRay(origin, direction, {
      maxDistance,
      includeLiquidBlocks: false,
      includePassableBlocks: false,
    }))?.block;
  };
  const consider = (block: Block | undefined): void => {
    if (!block) return;
    const weight = constructionWeight(block.typeId);
    if (!weight) return;
    const point = blockPoint(block);
    if (!reachable(point)) return;
    const score = weight / (1 + distSq(point, source.origin) / 9216);
    if (score > bestScore) {
      best = point;
      bestBlock = { x: block.x, y: block.y, z: block.z };
      bestScore = score;
    }
  };
  const sample = (block: Block | undefined): void => {
    consider(block);
    if (!block || best) return;
    for (const [x, y, z] of probeOffsets) {
      if (probes >= STRUCTURE_NEIGHBOR_PROBES) break;
      probes++;
      const point = { x: block.x + x, y: block.y + y, z: block.z + z };
      if (point.y >= range.min && point.y < range.max && dimension.isChunkLoaded(point))
        consider((countRuntimeOperation("blockQueries"), dimension.getBlock(point)));
      if (best) break;
    }
  };
  const expandSession = (): void => {
    if (!focus.anchor) return;
    let budget = STRUCTURE_DISCOVERY_BUDGET;
    while (focus.frontier.length && budget > 0 && focus.tracked.length < STRUCTURE_MAX_TRACKED) {
      const current = focus.frontier.shift()!;
      for (const [x, y, z] of connectedOffsets) {
        if (budget-- <= 0 || focus.tracked.length >= STRUCTURE_MAX_TRACKED) break;
        const point = { x: current.x + x, y: current.y + y, z: current.z + z },
          key = blockKey(point);
        if (
          focus.queued.has(key) ||
          distSq(point, focus.anchor) > STRUCTURE_SEARCH_RADIUS ** 2 ||
          point.y < range.min ||
          point.y >= range.max ||
          !dimension.isChunkLoaded(point)
        )
          continue;
        const block = (countRuntimeOperation("blockQueries"), dimension.getBlock(point));
        if (!block || constructionWeight(block.typeId) <= 0) continue;
        const stored = { x: block.x, y: block.y, z: block.z };
        focus.queued.add(key);
        focus.tracked.push(stored);
        focus.frontier.push(stored);
      }
    }
  };
  try {
    if (focus.anchor) {
      if (
        tick >= focus.hardExpires ||
        distSq(focus.anchor, source.origin) > STRUCTURE_TARGET_CFG.keepDistance ** 2
      ) {
        clearFocus(state, tick + STRUCTURE_SCAN_INTERVAL);
        return;
      }
      if (focus.lastContactTick !== undefined && tick - focus.lastContactTick > STRUCTURE_CONTACT_GRACE) {
        clearFocus(state, tick + STRUCTURE_SCAN_INTERVAL);
        return;
      }
      expandSession();
      if (focus.block && dimension.isChunkLoaded(focus.block)) {
        const locked = (countRuntimeOperation("blockQueries"), dimension.getBlock(focus.block)),
          point = locked ? blockPoint(locked) : undefined;
        if (
          locked &&
          constructionWeight(locked.typeId) > 0 &&
          point &&
          reachable(point, STRUCTURE_TARGET_CFG.keepDistance)
        ) {
          focus.point = point;
          focus.expires = tick + STRUCTURE_LOCK_TICKS;
          return;
        }
        focus.tracked = focus.tracked.filter((candidate) => !sameBlock(candidate, focus.block!));
        focus.block = undefined;
        focus.point = undefined;
      }
      if (selectNextBlock(state)) {
        const point = focus.point;
        if (point && reachable(point, STRUCTURE_TARGET_CFG.keepDistance)) return;
        if (focus.block)
          focus.tracked = focus.tracked.filter((candidate) => !sameBlock(candidate, focus.block!));
        focus.block = undefined;
        focus.point = undefined;
      }
      expandSession();
      if (selectNextBlock(state) && focus.point && reachable(focus.point, STRUCTURE_TARGET_CFG.keepDistance))
        return;
      if (!focus.frontier.length) {
        clearFocus(state, tick + STRUCTURE_SCAN_INTERVAL);
        return;
      }
      return;
    }
    if (hint && reachable(hint)) sample(cast(source.origin, normalize(sub(hint, source.origin))));
    else sample(cast(source.origin, source.direction));
    while (!best && rays < STRUCTURE_RAYS_PER_STEP) {
      const n = focus.cursor++,
        slot = n % 7,
        angle = yaw + (slot === 0 ? 0 : (Math.ceil(slot / 2) * (slot % 2 ? 1 : -1) * yawLimit) / 3);
      const direction = directionFromRotation({ x: 0, y: angle }),
        radius = 16 + (Math.floor(n / 7) % 6) * 16;
      const origin = {
        x: source.origin.x + direction.x * radius,
        y: clamp(source.origin.y + 24, range.min, range.max - 1),
        z: source.origin.z + direction.z * radius,
      };
      sample(cast(origin, { x: 0, y: -1, z: 0 }, Math.min(source.maxDistance, origin.y - range.min)));
    }
    if (best && bestBlock) {
      const stored = { ...bestBlock };
      focus.anchor = stored;
      focus.point = best;
      focus.block = stored;
      focus.acquiredTick = tick;
      focus.lastContactTick = undefined;
      focus.expires = tick + STRUCTURE_LOCK_TICKS;
      focus.hardExpires = tick + STRUCTURE_HARD_TIMEOUT;
      focus.frontier = [stored];
      focus.queued = new Set([blockKey(stored)]);
      focus.tracked = [stored];
      focus.nextCheck = tick + STRUCTURE_SCAN_INTERVAL;
    }
  } catch (error) {
    clearFocus(state, tick + 20);
    reportCaughtError("storm_head/structureTargets", "sample visible construction target", error, {
      cooldownTicks: 200,
      details: { headId: head.id, dimensionId: dimension.id },
    });
  }
};
export const tickHeadStructureTargets = (): void => {
  const heads = [...headStates.values()];
  if (!heads.length) {
    headCursor = 0;
    return;
  }
  const state = heads[headCursor++ % heads.length],
    head = state.entity;
  if (
    !head.isValid ||
    !isHeadActive(head) ||
    headModeOverrides.get(head.id) === "idle" ||
    explicitHeadTargets.has(head.id)
  )
    return;
  const storm = currentStormBodies().find((body) => body.id === state.stormId),
    focus = storm ? getStormDistractionFocus(storm) : undefined;
  scanHeadStructure(state, system.currentTick, focus?.kind === "structure" ? focus.anchor : undefined);
};

import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { reportCaughtError } from "../core/diagnostics.js";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";
import type { BeamForceMode, HeadMode } from "./config.js";
import type { AttachmentFrame } from "./orientationMath.js";
import type {BeamSourceData} from "./source.js";

export type CarrierState = { rotation: Vector2; lastAnchor?: Vector3; lastSeen: number };
export type IdleState = {
  pitch: number;
  yaw: number;
  targetPitch: number;
  targetYaw: number;
  nextLook: number;
  a: number;
  b: number;
  c: number;
};
export type StructureFocus = {
  dimensionId: string;
  point?: Vector3;
  block?: Vector3;
  anchor?: Vector3;
  expires: number;
  hardExpires: number;
  nextCheck: number;
  cursor: number;
  acquiredTick?: number;
  lastContactTick?: number;
  frontier: Vector3[];
  queued: Set<string>;
  tracked: Vector3[];
};
export type HeadState = {
  visualOnlyTarget?: string;
  entity: Entity;
  stormId?: string;
  seatIndex?: number;
  position: Vector3;
  rotation: Vector2;
  roll?: number;
  mountFrame?: AttachmentFrame;
  attachmentOffset?: readonly [number, number, number];
  attachmentTarget?: Vector3;
  angularVelocity?: Vector2;
  structure?: StructureFocus;
  idle: IdleState;
  mode: Exclude<HeadMode, "auto">;
  lastSeen: number;
};
export type BeamLock = {
  beam?: BeamSourceData;
  missingSince?: number;
  entity: Entity;
  source: Entity;
  ownerId?: string;
  beamT: number;
  initialBeamT: number;
  capturedTick: number;
  lastHitTick: number;
  lastMoveTick: number;
  lastLocation: Vector3;
  lastSource: Vector3;
  manualTicks: number;
  lastFeedbackTick: number;
  orbitX?: number;
  orbitY?: number;
  orbitRadius?: number;
  orbitSign?: number;
  orbitBasisU?: Vector3;
  outsideSince?: number;
};
export type OutageState = {
  entity: Entity;
  nextOutage: number;
  disabledUntil: number;
  lastSeen: number;
  applied?: boolean;
};
export type RuntimeMetrics = {
  startedTick: number;
  lastTick: number;
  tickCount: number;
  headCount: number;
  sourceCount: number;
  lockCount: number;
  clusterLockCount: number;
  lastError?: string;
};

export const headBindings = new Map<string, string>();
export const carrierStates = new Map<string, CarrierState>();
export const headStates = new Map<string, HeadState>();
export const headModeOverrides = new Map<string, HeadMode>();
export const explicitHeadTargets = new Map<string, Entity>();
/** Pre-lock CWS-style attack candidates selected by head AI. */
export const headAimTargets = new Map<string, Entity>();
export const headCandidatePools = new Map<string, { entities: Entity[]; tick: number }>();
export type StormPrimaryTarget = { anchor: Vector3; entity?: Entity; entityId?: string; targetType: string };
export let readStormPrimaryTarget: (storm: Entity) => StormPrimaryTarget | null = () => null;
export const setStormPrimaryTargetReader = (read: typeof readStormPrimaryTarget): void => {
  readStormPrimaryTarget = read;
};
/** Live tractor-lock targets selected after beam acquisition. */
export const attackTargets = new Map<string, Entity>();
export const beamLocks = new Map<string, BeamLock>();
export const escapeCooldowns = new Map<string, number>();
export const beamForceModes = new Map<string, BeamForceMode>();
export const outageStates = new Map<string, OutageState>();

export const metrics: RuntimeMetrics = {
  startedTick: 0,
  lastTick: 0,
  tickCount: 0,
  headCount: 0,
  sourceCount: 0,
  lockCount: 0,
  clusterLockCount: 0,
};
const valid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("storm_head/state", "return !!entity?.isValid at source line 26", error);
    return false;
  }
};

export const clearHeadRuntime = (id: string): void => {
  headBindings.delete(id);
  headStates.delete(id);
  headModeOverrides.delete(id);
  explicitHeadTargets.delete(id);
  headAimTargets.delete(id);
  headCandidatePools.delete(id);
  attackTargets.delete(id);
};
export const pruneRuntimeState = (tick: number): void => {
  for (const [id, state] of headStates)
    if (!valid(state.entity) || tick - state.lastSeen > 80) clearHeadRuntime(id);
  for (const [id, state] of carrierStates) if (tick - state.lastSeen > 80) carrierStates.delete(id);
  for (const [id, target] of explicitHeadTargets) if (!valid(target)) explicitHeadTargets.delete(id);
  for (const [id, target] of headAimTargets) if (!valid(target)) headAimTargets.delete(id);
  for (const [id, target] of attackTargets) if (!valid(target)) attackTargets.delete(id);
  for (const [id, state] of outageStates)
    if (!valid(state.entity) || tick - state.lastSeen > 80) outageStates.delete(id);
  for (const [id, until] of escapeCooldowns) if (tick >= until) escapeCooldowns.delete(id);
};
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    clearHeadRuntime(id);
    carrierStates.delete(id);
    beamForceModes.delete(id);
    outageStates.delete(id);
    escapeCooldowns.delete(id);
  }
  for (const [head, owner] of headBindings) if (ids.has(owner)) clearHeadRuntime(head);
  for (const [id, lock] of beamLocks)
    if (ids.has(lock.source.id) || ids.has(lock.ownerId ?? "")) beamLocks.delete(id);
  for (const map of [explicitHeadTargets, headAimTargets, attackTargets])
    for (const [id, target] of map) if (ids.has(target.id)) map.delete(id);
});

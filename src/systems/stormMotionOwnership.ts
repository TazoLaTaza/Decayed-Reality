import { isCatalystState,isStormSegment,isActiveStormBody } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import type { Entity } from "@minecraft/server";

export const STORM_MOTION_OWNER = Object.freeze({
  HUNT: "hunt",
  SIDE: "side",
  COMMANDED: "commanded",
  DYNAMIC: "dynamic",
  CATALYST: "catalyst",
});
export type StormMotionOwner = (typeof STORM_MOTION_OWNER)[keyof typeof STORM_MOTION_OWNER];
interface MotionClaim {
  owner: StormMotionOwner;
  tick: number;
}
const claims = new WeakMap<Entity, MotionClaim>();
const OWNER_SET = new Set<string>(Object.values(STORM_MOTION_OWNER));

const MOTION_PRIORITY: Readonly<Record<StormMotionOwner, number>> = Object.freeze({
  [STORM_MOTION_OWNER.DYNAMIC]: 0,
  [STORM_MOTION_OWNER.COMMANDED]: 1,
  [STORM_MOTION_OWNER.HUNT]: 2,
  [STORM_MOTION_OWNER.SIDE]: 3,
  [STORM_MOTION_OWNER.CATALYST]: 4,
});

const valid = (entity: Entity | null | undefined): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError(
      "systems/stormMotionOwnership",
      'const v = entity?.isValid; return typeof v === "function" ? !!v.call(entity) : v !== false && !!entity; at source line 21',
      error,
    );
    return false;
  }
};

const componentNumber = (entity: Entity, id: "minecraft:variant" | "minecraft:skin_id"): number => {
  try {
    const value = entity.getComponent(id)?.value;
    return typeof value === "number" ? value : Number(value) || 0;
  } catch (error) {
    reportCaughtError(
      "systems/stormMotionOwnership",
      'const value = entity.getComponent(id)?.value; return typeof value === "number" ? value : Number(value) || 0; at source line 30',
      error,
    );
    return 0;
  }
};

const propertyString = (entity: Entity, id: string): string => {
  try {
    const value = entity.getProperty(id);
    return typeof value === "string" ? value : "";
  } catch (error) {
    reportCaughtError(
      "systems/stormMotionOwnership",
      'const value = entity.getProperty(id); return typeof value === "string" ? value : ""; at source line 39',
      error,
    );
    return "";
  }
};

/**
 * Recognizes the two detached Wither Storm bodies without depending on their helper tags.
 * The old movement code only trusted s_l/s_r; those tags are not guaranteed during every
 * severed transition, while variants 14/15 and decayed:storm_phases are authoritative.
 */
export const isSeveredStormBody = (entity: Entity | null | undefined): boolean => isStormSegment(entity);

export const isMainStormBody = (entity: Entity | null | undefined): boolean =>
  isActiveStormBody(entity) && !isStormSegment(entity);

/** Only awakened severed bodies participate in active movement; play-dead pieces stay still. */
export const isSideStormBody = (entity: Entity | null | undefined): boolean => {
  if (!valid(entity) || !isSeveredStormBody(entity)) return false;
  if (propertyString(entity, "decayed:storm_cycles") === "severed") return true;
  const phase = propertyString(entity, "decayed:storm_phases");
  const skin = componentNumber(entity, "minecraft:skin_id");
  const variant = componentNumber(entity, "minecraft:variant");
  return (
    skin === 3 &&
    (variant === 14 || variant === 15) &&
    (phase === "severed_left" || phase === "severed_right")
  );
};

export const isCommandedWitherBody = (entity: Entity | null | undefined): boolean => isCatalystState(entity);

/**
 * Dedicated movement systems beat generic flight in the same tick. If a lower-priority owner
 * already moved first, a higher-priority system may still claim afterward and place the final
 * position; lower-priority systems can never overwrite a dedicated claim later in that tick.
 */
export const claimStormMotionOwner = (
  entity: Entity | null | undefined,
  owner: StormMotionOwner,
  tick = 0,
): boolean => {
  if (!valid(entity) || !OWNER_SET.has(owner) || !Number.isSafeInteger(tick)) return false;
  const prev = claims.get(entity);
  if (prev && prev.tick === tick && prev.owner !== owner) {
    const previousPriority = MOTION_PRIORITY[prev.owner] ?? 0;
    const requestedPriority = MOTION_PRIORITY[owner] ?? 0;
    if (requestedPriority <= previousPriority) return false;
  }
  claims.set(entity, { owner, tick });
  return true;
};

export const getStormMotionOwner = (entity: Entity | null | undefined, tick = 0): StormMotionOwner | "" => {
  if (!valid(entity)) return "";
  const prev = claims.get(entity);
  if (!prev || prev.tick !== tick) return "";
  return prev.owner ?? "";
};

export const hasStormMotionOwner = (
  entity: Entity | null | undefined,
  owner: StormMotionOwner,
  tick = 0,
): boolean => getStormMotionOwner(entity, tick) === owner;

function hasTag(entity: Entity, tag: string): boolean {
  try {
    return !!entity.hasTag?.(tag) || (entity.getTags?.() ?? []).includes(tag);
  } catch (error) {
    reportCaughtError(
      "systems/stormMotionOwnership",
      "return !!entity.hasTag?.(tag) || (entity.getTags?.() ?? []).includes(tag); at source line 115",
      error,
    );
    return false;
  }
}

export const STORM_YAW_PAUSE_RADIUS = 35 * 1.45,
  STORM_YAW_RESUME_RADIUS = 40 * 1.45;
export const stormBodyOrientationHeld = (held: boolean, horizontal: number, vertical = 0) =>
  horizontal <= (held ? STORM_YAW_RESUME_RADIUS : STORM_YAW_PAUSE_RADIUS) &&
  Math.abs(vertical) <= (held ? STORM_YAW_RESUME_RADIUS : STORM_YAW_PAUSE_RADIUS) * 3;

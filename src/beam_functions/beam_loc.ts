import { isCatalystState } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";

export type BeamAim = { yaw: number; pitch: number };

/** Local offsets from the source entity origin. */
export const OFF_STORM_HEAD: Vector3 = { x: 0, y: 0, z: 0 };
export const OFF_DRAGON10: Vector3 = { x: 0, y: 0, z: 0 };
export const OFF_COMMANDED: Vector3 = { x: 0, y: 0, z: 0 };

export const AIM_STORM_HEAD: BeamAim = { yaw: 0, pitch: 0 };
export const AIM_DRAGON10: BeamAim = { yaw: 0, pitch: -1 };
export const AIM_COMMANDED: BeamAim = { yaw: 0, pitch: 0 };

export const getSkinId = (entity: Entity): number => {
  try {
    return Number(entity.getComponent("minecraft:skin_id")?.value ?? 0);
  } catch (error) {
    reportCaughtError(
      "beam_functions/beam_loc",
      'return Number(entity.getComponent("minecraft:skin_id")?.value??0) at source line 14',
      error,
    );
    return 0;
  }
};
export const isStormHead = (entity: Entity): boolean => entity.typeId === "decayed:storm_head";
export const isSkin10Dragon = (entity: Entity): boolean =>
  entity.typeId === "minecraft:ender_dragon" && getSkinId(entity) === 10;

export const norm = (vector: Vector3): Vector3 => {
  const magnitude = Math.hypot(vector.x, vector.y, vector.z);
  return !magnitude || !Number.isFinite(magnitude)
    ? { x: 0, y: 0, z: 1 }
    : { x: vector.x / magnitude, y: vector.y / magnitude, z: vector.z / magnitude };
};

export const dirFromRot = (rotation: Partial<Vector2>): Vector3 => {
  const yaw = ((rotation.y ?? 0) * Math.PI) / 180,
    pitch = ((rotation.x ?? 0) * Math.PI) / 180;
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    sy = Math.sin(yaw);
  return norm({ x: -sy * cp, y: -sp, z: Math.cos(yaw) * cp });
};

export const rotFromDir = (direction: Vector3): Vector2 => {
  const value = norm(direction);
  return {
    x: (Math.asin(-Math.max(-1, Math.min(1, value.y))) * 180) / Math.PI,
    y: (Math.atan2(-value.x, value.z) * 180) / Math.PI,
  };
};

const localOffset = (origin: Vector3, direction: Vector3, offset: Vector3): Vector3 => {
  const yaw = Math.atan2(-direction.x, direction.z),
    sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  return {
    x: origin.x + offset.x * cos - offset.z * sin,
    y: origin.y + offset.y,
    z: origin.z + offset.x * sin + offset.z * cos,
  };
};

/**
 * Returns the actual beam origin.
 * Skin-10 Ender Dragons are already standalone head entities, so their entity
 * location is authoritative. Calling getHeadLocation() on them points at the
 * vanilla dragon skeleton and produces the visible lock drift this patch fixes.
 */
export const getBeamLoc = (entity: Entity): Vector3 => {
  const origin = { ...entity.location };
  let direction: Vector3 = { x: 0, y: 0, z: 1 };
  try {
    direction = norm(entity.getViewDirection());
  } catch (error) {
    reportCaughtError(
      "beam_functions/beam_loc",
      "direction=norm(entity.getViewDirection()) at source line 48",
      error,
    );
    try {
      direction = dirFromRot(entity.getRotation());
    } catch (error) {
      reportCaughtError(
        "beam_functions/beam_loc",
        "direction=dirFromRot(entity.getRotation()) at source line 48",
        error,
      );
    }
  }
  if (isStormHead(entity)) return localOffset(origin, direction, OFF_STORM_HEAD);
  if (isSkin10Dragon(entity)) return localOffset(origin, direction, OFF_DRAGON10);
  if (isCatalystState(entity)) return localOffset(origin, direction, OFF_COMMANDED);
  try {
    const getHead = (entity as unknown as { getHeadLocation?: () => Vector3 }).getHeadLocation;
    if (typeof getHead === "function") return getHead.call(entity);
  } catch (error) {
    reportCaughtError(
      "beam_functions/beam_loc",
      'const getHead=(entity as unknown as {getHeadLocation?:()=>Vector3}).getHeadLocation; if(typeof getHead==="function")return getHead.call(enti at source line 55',
      error,
    );
  }
  return origin;
};

/** Uses the live look direction first, then falls back to entity rotation. */
export const getBeamDir = (entity: Entity): Vector3 => {
  let base: Vector3 | undefined;
  try {
    base = norm(entity.getViewDirection());
  } catch (error) {
    reportCaughtError(
      "beam_functions/beam_loc",
      "base=norm(entity.getViewDirection()) at source line 62",
      error,
    );
  }
  if (!base || Math.hypot(base.x, base.y, base.z) < 0.001)
    try {
      base = dirFromRot(entity.getRotation());
    } catch (error) {
      reportCaughtError(
        "beam_functions/beam_loc",
        "base=dirFromRot(entity.getRotation()) at source line 63",
        error,
      );
      base = { x: 0, y: 0, z: 1 };
    }

  const rotation = rotFromDir(base),
    aim = isSkin10Dragon(entity) ? AIM_DRAGON10 : isStormHead(entity) ? AIM_STORM_HEAD : AIM_COMMANDED;
  return dirFromRot({ x: rotation.x + aim.pitch, y: rotation.y + aim.yaw });
};

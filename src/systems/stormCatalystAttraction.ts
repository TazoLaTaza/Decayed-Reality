import { system } from "@minecraft/server";
import type { Entity,Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { isActiveStormBody,isCatalystState,isStormBodyDragon,isStormSegment } from "../core/stormIdentity.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { setRuntimeGauge } from "../core/RuntimePerformance.js";
import { STORM_MOTION_OWNER,claimStormMotionOwner } from "./stormMotionOwnership.js";
import { onStormReloadCleanup } from "../core/stormReloadGuard.js";

type TargetType = "catalyst" | "main" | "devour" | "severed_left" | "severed_right";
export const CATALYST_TARGET_MODES = ["nearest", "main", "severed", "catalyst", "any"] as const;
export type CatalystTargetMode = (typeof CATALYST_TARGET_MODES)[number];
export type CatalystControls = {
  enabled: boolean;
  mode: CatalystTargetMode;
  radius: number;
  separate: boolean;
  lockedId?: string;
  releasedId?: string;
};
type Settings = { enabled: boolean; cooldown: number; allowed: Record<TargetType, boolean> };
type Catalyst = {
  entity: Entity;
  position: Vector3;
  dimensionId: string;
  bodyId?: string;
  lockUntil: number;
  nextAcquire: number;
  controls: CatalystControls;
};
export type CatalystDestination = { catalystId: string; position: Vector3 };
export type CatalystStatus = {
  controls: CatalystControls;
  active: boolean;
  available: boolean;
  bodyId?: string;
  bodyType?: TargetType;
  distance?: number;
  parentId?: string;
  lockTicks: number;
};
const catalysts = new Map<string, Catalyst>(),
  reservations = new Map<string, string>();
onStormReloadCleanup((ids) => {
  for (const catalyst of catalysts.values())
    if (catalyst.bodyId && ids.has(catalyst.bodyId)) {
      catalyst.bodyId = undefined;
      catalyst.lockUntil = 0;
      catalyst.nextAcquire = 0;
    }
  for (const id of ids) reservations.delete(id);
});
const CONTROLS = "decayed:catalyst_controls";
const LOCK_TICKS = 200,
  RETAIN_RADIUS = 1.25,
  REPLACE_RATIO = 0.65,
  STOP_DISTANCE = 28,
  RESUME_DISTANCE = 40;
const chasing = new WeakMap<Entity, boolean>();
let settings: Settings | undefined,
  settingsTick = -1;
Config.onChange((keys) => {
  if (keys.some((key) => key.startsWith("catalyst.attraction."))) {
    settings = undefined;
    settingsTick = -1;
    for (const catalyst of catalysts.values()) catalyst.controls = readControls(catalyst.entity);
  }
});
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const number=(key:string,fallback:number,min:number,max:number)=>{const value=Number(Config.get(key,fallback));return Number.isFinite(value)?clamp(value,min,max):fallback};
export const stormMovementMultiplier=()=>1.2*number("stormBehavior.movement_multiplier",1,.25,2);
const readSettings = (): Settings => {
  if (settings && system.currentTick < settingsTick + 20) return settings;
  settingsTick = system.currentTick;
  const allowed = {} as Settings["allowed"];
  for (const type of ["catalyst", "main", "devour", "severed_left", "severed_right"] as const)
    allowed[type] = Config.get<boolean>("catalyst.attraction." + type, true) !== false;
  return (settings = {
    enabled: Config.get<boolean>("catalyst.attraction.enabled", true) !== false,
    cooldown: number("catalyst.attraction.reacquire_cooldown", 100, 20, 1200),
    allowed,
  });
};
const distanceSquared = (a: Vector3, b: Vector3) => {
  const x = a.x - b.x,
    y = a.y - b.y,
    z = a.z - b.z;
  return x * x + y * y + z * z;
};
const readControls = (entity: Entity): CatalystControls => {
  const defaults: CatalystControls = { enabled: true, mode: "nearest", radius: 1024, separate: true };
  try {
    const raw = entity.getDynamicProperty(CONTROLS);
    if (typeof raw !== "string") return defaults;
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object") return defaults;
    return {
      enabled: value.enabled !== false,
      mode: CATALYST_TARGET_MODES.includes(value.mode) ? value.mode : "nearest",
      radius: value.radius === 0 ? 0 : 1024,
      separate: true,
      releasedId:
        typeof value.releasedId === "string" && value.releasedId.length <= 256 ? value.releasedId : undefined,
      lockedId:
        typeof value.lockedId === "string" && value.lockedId.length <= 256 ? value.lockedId : undefined,
    };
  } catch (error) {
    reportCaughtError("stormCatalyst", "read saved controls", error, { cooldownTicks: 100 });
    return defaults;
  }
};
const targetType = (entity: Entity): TargetType | undefined => {
  if (
    !isStormBodyDragon(entity) ||
    (entity.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
    Number(entity.getProperty("decayed:death") ?? 0) > 0
  )
    return;
  const cycle = entity.getProperty("decayed:storm_cycles"),
    phase = entity.getProperty("decayed:storm_phases");
  if (cycle === "play_dead" || phase === "dead_body_center") return;
  if (isCatalystState(entity)) return "catalyst";
  if (!isActiveStormBody(entity)) return;
  if (isStormSegment(entity))
    return entity.getComponent("minecraft:variant")?.value === 14 || entity.hasTag("s_l")
      ? "severed_left"
      : "severed_right";
  return entity.getComponent("minecraft:skin_id")?.value === 3 ? "devour" : "main";
};
const eligible = (
  entity: Entity,
  catalyst: Catalyst,
  config: Settings,
  radius = catalyst.controls.radius,
): boolean => {
  try {
    const type = targetType(entity),
      { mode, separate, lockedId, releasedId } = catalyst.controls;
    if (!type || !config.allowed[type] || releasedId === entity.id || (lockedId && lockedId !== entity.id))
      return false;
    const severed = type === "severed_left" || type === "severed_right";
    if (
      (severed && !separate) ||
      (mode === "main" && type !== "main" && type !== "devour") ||
      (mode === "severed" && !severed) ||
      (mode === "catalyst" && type !== "catalyst")
    )
      return false;
    return (
      entity.dimension.id === catalyst.dimensionId &&
      (radius === 0 || distanceSquared(entity.location, catalyst.position) <= radius * radius)
    );
  } catch (error) {
    reportCaughtError("stormCatalyst", "validate body", error, { cooldownTicks: 100 });
    return false;
  }
};
const release = (catalyst: Catalyst, tick: number, config: Settings): void => {
  if (catalyst.bodyId && reservations.get(catalyst.bodyId) === catalyst.entity.id)
    reservations.delete(catalyst.bodyId);
  catalyst.bodyId = undefined;
  catalyst.nextAcquire = tick + config.cooldown;
  catalyst.lockUntil = 0;
};
export const removeStormCatalyst = (id: string): void => {
  const catalyst = catalysts.get(id);
  if (!catalyst) return;
  release(catalyst, system.currentTick, readSettings());
  catalysts.delete(id);
};
export const updateStormCatalyst = (entity: Entity, position: Vector3, active: boolean): void => {
  if (!active) {
    removeStormCatalyst(entity.id);
    return;
  }
  const existing = catalysts.get(entity.id);
  if (existing) {
    existing.entity = entity;
    existing.position = { ...position };
    existing.dimensionId = entity.dimension.id;
    return;
  }
  catalysts.set(entity.id, {
    entity,
    position: { ...position },
    dimensionId: entity.dimension.id,
    lockUntil: 0,
    nextAcquire: system.currentTick,
    controls: readControls(entity),
  });
};
export const stormCatalystStatus = (entity: Entity): CatalystStatus => {
  const catalyst = catalysts.get(entity.id),
    controls = catalyst?.controls ?? readControls(entity),
    body = catalyst?.bodyId ? cache.dragons.find((body) => body.id === catalyst.bodyId) : undefined;
  const available = entity.getProperty("decayed:active") === true;
  return {
    controls: { ...controls },
    available,
    active: available && controls.enabled && readSettings().enabled,
    bodyId: catalyst?.bodyId,
    bodyType: body ? targetType(body) : undefined,
    distance: body ? Math.sqrt(distanceSquared(body.location, catalyst!.position)) : undefined,
    parentId:
      body && isStormSegment(body)
        ? String(body.getDynamicProperty("decayed:revive_owner") ?? "Unassigned")
        : undefined,
    lockTicks: Math.max(0, (catalyst?.lockUntil ?? 0) - system.currentTick),
  };
};
export const configureStormCatalyst = (
  entity: Entity,
  changes: Partial<CatalystControls>,
  action?: "release" | "reacquire" | "lock" | "unlock",
): void => {
  const catalyst = catalysts.get(entity.id),
    current = catalyst?.controls ?? readControls(entity),
    controls = { ...current, ...changes };
  if (
    typeof controls.enabled !== "boolean" ||
    !CATALYST_TARGET_MODES.includes(controls.mode) ||
    !Number.isFinite(controls.radius) ||
    ![0, 1024].includes(controls.radius) ||
    typeof controls.separate !== "boolean"
  )
    throw new Error("Invalid Storm Catalyst controls");
  controls.separate = true;
  controls.lockedId = current.lockedId;
  controls.releasedId = current.releasedId;
  if (action === "release") controls.releasedId = catalyst?.bodyId;
  else if (
    action === "reacquire" ||
    changes.enabled === true ||
    changes.mode !== undefined ||
    changes.radius !== undefined
  )
    controls.releasedId = undefined;
  if (action === "lock") controls.lockedId = catalyst?.bodyId;
  if (action === "unlock" || action === "release" || action === "reacquire") controls.lockedId = undefined;
  entity.setDynamicProperty(CONTROLS, JSON.stringify(controls));
  if (catalyst) {
    catalyst.controls = controls;
    const body = catalyst.bodyId ? cache.dragons.find((body) => body.id === catalyst.bodyId) : undefined;
    if (
      action === "release" ||
      action === "reacquire" ||
      !controls.enabled ||
      (catalyst.bodyId && (!body || !eligible(body, catalyst, readSettings())))
    )
      release(catalyst, system.currentTick, readSettings());
    if (action === "reacquire" || (!current.enabled && controls.enabled))
      catalyst.nextAcquire = system.currentTick;
    reconcileStormCatalysts(new Set(catalysts.keys()));
  }
};
export const reconcileStormCatalysts = (loaded: Set<string>): void => {
  const tick = system.currentTick,
    config = readSettings();
  for (const id of catalysts.keys()) if (!loaded.has(id)) removeStormCatalyst(id);
  const bodies = new Map(cache.dragons.map((entity) => [entity.id, entity]));
  for (const catalyst of [...catalysts.values()].sort((a, b) => a.entity.id.localeCompare(b.entity.id))) {
    const current = catalyst.bodyId ? bodies.get(catalyst.bodyId) : undefined;
    if (!config.enabled || !catalyst.controls.enabled) {
      if (catalyst.bodyId) release(catalyst, tick, config);
      continue;
    }
    if (
      catalyst.bodyId &&
      (!current || !eligible(current, catalyst, config, catalyst.controls.radius * RETAIN_RADIUS))
    )
      release(catalyst, tick, config);
    if (tick < catalyst.nextAcquire || (current && catalyst.bodyId && tick < catalyst.lockUntil)) continue;
    let nearest: Entity | undefined,
      best = Infinity;
    for (const body of bodies.values()) {
      const reserved = reservations.get(body.id);
      if ((reserved && reserved !== catalyst.entity.id) || !eligible(body, catalyst, config)) continue;
      const distance = distanceSquared(body.location, catalyst.position);
      if (distance < best || (distance === best && nearest && body.id < nearest.id)) {
        nearest = body;
        best = distance;
      }
    }
    catalyst.nextAcquire = tick + config.cooldown;
    if (!nearest || nearest.id === catalyst.bodyId) continue;
    if (
      current &&
      catalyst.bodyId &&
      best >= distanceSquared(current.location, catalyst.position) * REPLACE_RATIO * REPLACE_RATIO
    )
      continue;
    if (catalyst.bodyId) release(catalyst, tick, config);
    catalyst.bodyId = nearest.id;
    catalyst.lockUntil = tick + LOCK_TICKS;
    reservations.set(nearest.id, catalyst.entity.id);
  }
  setRuntimeGauge("stormCatalyst/catalysts", "activeEntities", catalysts.size);
  setRuntimeGauge("stormCatalyst/reservations", "activeEntities", reservations.size);
};
export const stormCatalystDestination = (body: Entity): CatalystDestination | undefined => {
  const id = reservations.get(body.id),
    catalyst = id ? catalysts.get(id) : undefined;
  if (!catalyst) return;
  const config = readSettings();
  try {
    if (
      config.enabled &&
      catalyst.controls.enabled &&
      catalyst.entity.isValid &&
      catalyst.entity.getProperty("decayed:active") === true &&
      eligible(body, catalyst, config, catalyst.controls.radius * RETAIN_RADIUS)
    )
      return { catalystId: catalyst.entity.id, position: catalyst.position };
  } catch (error) {
    reportCaughtError("stormCatalyst", "read loaded catalyst", error, { cooldownTicks: 100 });
  }
  release(catalyst, system.currentTick, config);
};
export const steerStormToward = (
  entity: Entity,
  target: Vector3,
  speed = 0.24,
  stop = STOP_DISTANCE,
): boolean => {
  if (!claimStormMotionOwner(entity, STORM_MOTION_OWNER.CATALYST, system.currentTick)) return true;
  try {
    const position = entity.location,
      dx = target.x - position.x,
      dz = target.z - position.z,
      distance = Math.hypot(dx, dz);
    let chase = chasing.get(entity) ?? distance > stop;
    if (distance > stop + (RESUME_DISTANCE - STOP_DISTANCE)) chase = true;
    else if (distance < stop) chase = false;
    chasing.set(entity, chase);
    const velocity = entity.getVelocity(),
      cruise = chase ? speed * stormMovementMultiplier() * clamp((distance - stop) / 36, 0, 1) : 0;
    const desired = {
      x: distance > 0.001 ? (dx / distance) * cruise : 0,
      y: clamp((target.y - position.y) * 0.02, -0.12, 0.12),
      z: distance > 0.001 ? (dz / distance) * cruise : 0,
    };
    entity.applyImpulse({
      x: clamp((desired.x - velocity.x) * 0.12, -0.035, 0.035),
      y: clamp((desired.y - velocity.y) * 0.12, -0.025, 0.025),
      z: clamp((desired.z - velocity.z) * 0.12, -0.035, 0.035),
    });
    if (distance > stop) {
      const rotation = entity.getRotation(),
        yaw = (Math.atan2(-dx, dz) * 180) / Math.PI,
        delta = ((yaw - rotation.y + 540) % 360) - 180;
      entity.setRotation({ x: rotation.x, y: rotation.y + clamp(delta * 0.025, -0.45, 0.45) });
    }
    return true;
  } catch (error) {
    reportCaughtError("stormCatalyst", "steer reserved body", error, {
      cooldownTicks: 40,
      details: { bodyId: entity.id },
    });
    return true;
  }
};
export const steerStormCatalyst= (entity: Entity, hoverGain = 0): boolean => {
  const target = stormCatalystDestination(entity);
  if (!target) return false;
  const range = entity.dimension.heightRange,
    hover = isCatalystState(entity) ? 8 + hoverGain : 28;
  return steerStormToward(
    entity,
    { ...target.position, y: clamp(target.position.y + hover, range.min + 8, range.max - 12) },
    isCatalystState(entity) ? 0.16 : 0.24,
  );
};

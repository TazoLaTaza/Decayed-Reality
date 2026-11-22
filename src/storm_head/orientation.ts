import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { Player, system } from "@minecraft/server";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clamp, distSq, hash } from "./math.js";
import { headStates, headAimTargets, headCandidatePools, attackTargets, explicitHeadTargets, readStormPrimaryTarget } from "./state.js";
import { cache } from "../clusters/cache.js";
import { canBeamTarget, targetPoint } from "./targetEligibility.js";
import { advanceTiltMotion, attachmentFrame, makeTiltMotion, targetLeanAngles, STORM_TILT_DEFAULTS } from "./orientationMath.js";
import type { AttachmentFrame, TiltConfig, TiltMotion } from "./orientationMath.js";
import { STORM_TILT_RANGES } from "./orientationConfig.js";

// Dragon's 32 property slots are full. These channels have disjoint body/head roles.
export const BODY_PITCH_PROPERTY = "decayed:head_aim_pitch",
  BODY_ROLL_PROPERTY = "decayed:head_aim_yaw",
  HEAD_ROLL_PROPERTY = "decayed:proc_scale_x";
export const STORM_TILT_DEBUG_TAG = "decayed:storm_tilt_debug";
type LeanTarget = { id: string; type: string; point: Vector3; entity?: Entity; priority: number };
type OrientationState = {
  entity: Entity;
  motion: TiltMotion;
  frame: AttachmentFrame;
  lastSeen: number;
  dimensionId: string;
  active: boolean;
  target?: LeanTarget;
  targetLockUntil: number;
  targetDistance: number;
  targetAngles: { horizontal: number; vertical: number };
};
export const stormOrientations = new Map<string, OrientationState>();
let cachedConfig: TiltConfig = { ...STORM_TILT_DEFAULTS },
  configTick = -Infinity;
export const stormTiltConfig = (tick: number): TiltConfig => {
  if (tick - configTick < 20) return cachedConfig;
  configTick = tick;
  const number = (key: keyof typeof STORM_TILT_RANGES, fallback: number): number => {
    const value = Number(Config.get(`flight.tilt.${key}`, fallback)),
      [min, max] = STORM_TILT_RANGES[key];
    return Number.isFinite(value) ? clamp(value, min, max) : fallback;
  };
  const d = STORM_TILT_DEFAULTS;
  const version = Config.get<number>("flight.tilt.version", 0),
    legacyConfig = version < 2,
    intensityKeys = [
      "maxRoll",
      "maxPitch",
      "turnGain",
      "minMovingPitch",
      "maxMovingPitch",
      "targetPitchLimit",
      "targetRollLimit",
      "balanceRoll",
    ];
  cachedConfig = {
    ...d,
    enabled: true,
    targetEnabled: Config.get<boolean>("flight.tilt.target_enabled", true) !== false,
  };
  for (const key of Object.keys(d) as (keyof typeof d)[]) {
    if (
      key === "enabled" ||
      key === "targetEnabled" ||
      (legacyConfig && ["maxRoll", "maxPitch", "referenceSpeed", "accelerationGain"].includes(key))
    )
      continue;
    const setting = key.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()) as keyof typeof STORM_TILT_RANGES;
    const configured = Config.get<number | undefined>(`flight.tilt.${setting}`, undefined);
    (cachedConfig[key] as number) = number(setting, d[key]);
    if (
      version < 3 &&
      intensityKeys.includes(key) &&
      typeof configured === "number" &&
      Number.isFinite(configured)
    ) {
      const [min, max] = STORM_TILT_RANGES[setting];
      (cachedConfig[key] as number) = clamp(configured * 1.25, min, max);
    }
  }
  for (const key of intensityKeys)
    if (key !== "balanceRoll") (cachedConfig[key as keyof typeof d] as number) *= 0.5;
  if (Config.get<string>("flight.tilt.mode", "auto") === "manual") {
    const pitch = Number(Config.get("flight.tilt.manual_pitch", 0)),
      roll = Number(Config.get("flight.tilt.manual_roll", 0));
    cachedConfig.manual = {
      pitch: Number.isFinite(pitch) ? clamp(pitch, -180, 180) : 0,
      roll: Number.isFinite(roll) ? clamp(roll, -180, 180) : 0,
    };
  }
  return cachedConfig;
};
export const syncOrientationProperty = (
  entity: Entity,
  key: string,
  value: number,
  epsilon = 0.005,
): void => {
  const current = entity.getProperty(key);
  if (typeof current !== "number") return;
  if (Math.abs(current - value) > epsilon)
    (countRuntimeOperation("propertyWrites"), entity.setProperty(key, value));
};
const selectLeanTarget = (
  storm: Entity,
  state: OrientationState,
  config: TiltConfig,
  tick: number,
): LeanTarget | undefined => {
  const allowed = (entity: Entity, primary = false): boolean => {
    if (!entity.isValid) return false;
    const health = entity.getComponent("minecraft:health");
    return (
      entity.dimension.id === storm.dimension.id &&
      (entity.typeId === "minecraft:player" || !!health) &&
      (!health || health.currentValue > 0) &&
      entity.typeId !== "decayed:cluster" &&
      !entity.typeId.includes("tentacle") &&
      !entity.typeId.includes("hitbox") &&
      !entity.getEffect("minecraft:invisibility") &&
      (primary && entity instanceof Player
        ? !String(entity.getGameMode()).toLowerCase().includes("spectator") && !storm.hasTag("symbiont")
        : canBeamTarget(storm, entity)) &&
      distSq(storm.location, entity.location) <= config.awarenessRadius ** 2
    );
  };
  const primary = readStormPrimaryTarget(storm);
  if (
    primary &&
    (!primary.entity || allowed(primary.entity, true)) &&
    distSq(storm.location, primary.anchor) <= config.awarenessRadius ** 2
  ) {
    const next = {
      id: primary.entityId ?? primary.targetType,
      type: primary.entity?.typeId ?? primary.targetType,
      point: primary.entity ? targetPoint(primary.entity) : primary.anchor,
      entity: primary.entity,
      priority: 3,
    };
    state.targetLockUntil = tick + config.targetLockTicks;
    return next;
  }
  let best: LeanTarget | undefined;
  const consider = (entity: Entity, priority: number) => {
    if (!allowed(entity)) return;
    const distance = distSq(storm.location, entity.location);
    if (
      !best ||
      priority > best.priority ||
      (priority === best.priority && distance < distSq(storm.location, best.point))
    )
      best = { id: entity.id, type: entity.typeId, point: targetPoint(entity), entity, priority };
  };
  for (const player of cache.players ?? []) consider(player, 2);
  for (const head of headStates.values())
    if (head.stormId === storm.id) {
      const candidate =
        explicitHeadTargets.get(head.entity.id) ??
        attackTargets.get(head.entity.id) ??
        headAimTargets.get(head.entity.id);
      if (candidate) consider(candidate, candidate.typeId === "minecraft:player" ? 2 : 1);
      const pool = headCandidatePools.get(head.entity.id);
      if (pool && tick - pool.tick <= 80)
        for (const entity of pool.entities) consider(entity, entity.typeId === "minecraft:player" ? 2 : 1);
    }
  const current = state.target;
  if (current?.priority === 3) current.priority = current.entity?.typeId === "minecraft:player" ? 2 : 1;
  if (current?.entity && allowed(current.entity)) {
    current.point = targetPoint(current.entity);
    if (
      !best ||
      best.id === current.id ||
      (best.priority <= current.priority &&
        (tick < state.targetLockUntil ||
          distSq(storm.location, best.point) >=
            distSq(storm.location, current.point) * config.targetSwitchRatio ** 2))
    )
      return current;
  }
  if (best) state.targetLockUntil = tick + config.targetLockTicks;
  return best;
};
export const updateStormOrientation= (
  storm: Entity,
  origin: Vector3,
  raw: Vector2,
  legacy: Vector2,
  tick: number,
): AttachmentFrame => {
  const config = stormTiltConfig(tick),
    skin = storm.getComponent("minecraft:skin_id")?.value ?? 0,
    variant = storm.getComponent("minecraft:variant")?.value ?? 0,
    severed = skin === 2 && (variant === 14 || variant === 15),
    commanded = skin === 4 && storm.getProperty("decayed:catalyst") === true,
    eligible =
      storm.typeId === "minecraft:ender_dragon" &&
      (skin === 1 || skin === 3 || severed || commanded) &&
      (!storm.getProperty("decayed:catalyst") || commanded) &&
      !storm.getComponent("minecraft:is_chested") &&
      (storm.getComponent("minecraft:health")?.currentValue ?? 1) > 0 &&
      Number(storm.getProperty("decayed:death") ?? 0) === 0 &&
      (severed || storm.getProperty("decayed:storm_cycles") !== "play_dead");
  let state = stormOrientations.get(storm.id);
  const catalystStage = commanded ? Number(storm.getComponent("minecraft:mark_variant")?.value ?? 0) : 0,
    catalystHeadPhase = catalystStage >= 16 && catalystStage <= 39;
  if (!state || state.dimensionId !== storm.dimension.id) {
    state = {
      entity: storm,
      motion: makeTiltMotion(raw, origin, tick),
      frame: attachmentFrame(origin, legacy),
      lastSeen: tick,
      dimensionId: storm.dimension.id,
      active: false,
      targetLockUntil: 0,
      targetDistance: -1,
      targetAngles: { horizontal: 0, vertical: 0 },
    };
    stormOrientations.set(storm.id, state);
  }
  if (!eligible || (commanded && catalystHeadPhase)) state.motion = makeTiltMotion(raw, origin, tick);
  else {
    state.target = config.targetEnabled ? selectLeanTarget(storm, state, config, tick) : undefined;
    state.targetAngles = state.target
      ? targetLeanAngles(state.frame.pivot, raw, state.target.point)
      : { horizontal: 0, vertical: 0 };
    state.targetDistance = state.target ? Math.sqrt(distSq(origin, state.target.point)) : -1;
    const phase = storm.getProperty("decayed:storm_phases"),
      balance =
        !storm.hasTag("s_l") && !storm.hasTag("s_r") && (phase === "phase5" || phase === "phase5_5")
          ? Math.sin((tick * 2 * Math.PI) / config.balancePeriod + (hash(storm.id) % 6283) / 1000) *
            config.balanceRoll *
            1.5
          : 0;
    const intensity =
      skin === 1 || ((skin === 2 || skin === 3) && (variant === 14 || variant === 15)) ? 1.6 : 1;
    advanceTiltMotion(state.motion, raw, origin, tick, config, {
      intensity,
      pitch: clamp(state.targetAngles.vertical * 0.5, -config.targetPitchLimit, config.targetPitchLimit),
      roll: Math.sin((state.targetAngles.horizontal * Math.PI) / 180) * config.targetRollLimit,
      balance,
      pitchMultiplier: severed
        ? config.severedPitchMultiplier
        : skin === 3
          ? config.devourPitchMultiplier
          : skin === 1 &&
              (phase === "phase4" || phase === "phase4_extras") &&
              Number(storm.getComponent("minecraft:variant")?.value ?? 0) >= 1 &&
              Number(storm.getComponent("minecraft:variant")?.value ?? 0) <= 6
            ? 0.85
            : skin === 1 &&
                (phase === "phase5" || phase === "phase5_5") &&
                (Number(storm.getComponent("minecraft:variant")?.value ?? 0) >= 10 ||
                  storm.getProperty("decayed:proc_active") === true)
              ? 0.7
              : 1,
    });
  }
  const active =
    eligible &&
    !(commanded && catalystHeadPhase) &&
    (config.enabled || state.motion.pitch !== 0 || state.motion.roll !== 0);
  const pitch = Math.round(state.motion.pitch * 100) / 100,
    roll = Math.round(state.motion.roll * 100) / 100;
  if (eligible || state.active) {
    syncOrientationProperty(storm, BODY_PITCH_PROPERTY, pitch);
    syncOrientationProperty(storm, BODY_ROLL_PROPERTY, roll);
  }
  state.active = active;
  state.frame = attachmentFrame(origin, active ? raw : legacy, pitch, roll, active);
  state.lastSeen = tick;
  return state.frame;
};
export const pruneStormOrientations= (tick: number): void => {
  for (const [id, state] of stormOrientations)
    if (!state.entity.isValid || tick - state.lastSeen > 80) stormOrientations.delete(id);
};
export const stormTiltFrame = (
  storm: Entity,
  origin: Vector3,
  rotation: Vector2,
): AttachmentFrame | undefined => {
  const state = stormOrientations.get(storm.id);
  if (!state?.active) return;
  return attachmentFrame(
    origin,
    rotation,
    Math.round(state.motion.pitch * 100) / 100,
    Math.round(state.motion.roll * 100) / 100,
    true,
  );
};
export const stormTiltDiagnostic = (storm: Entity) => {
  const state = stormOrientations.get(storm.id);
  if (!state) return undefined;
  const m = state.motion;
  return {
    stormId: storm.id,
    active: state.active,
    mode: cachedConfig.manual ? "manual" : "auto",
    yaw: m.yaw,
    pitch: m.pitch,
    roll: m.roll,
    targetPitch: m.targetPitch,
    targetRoll: m.targetRoll,
    automaticIntensity: m.intensity,
    automaticRollCap: Math.min(60, cachedConfig.maxRoll * m.intensity),
    automaticPitchMultiplier: m.pitchMultiplier,
    automaticPitchCap: Math.min(60, cachedConfig.maxPitch * m.pitchMultiplier * m.intensity),
    actualSpeed: m.speed,
    filteredSpeed: m.filteredSpeed,
    normalizedSpeed: m.normalizedSpeed,
    speedPitch: m.speedPitch,
    desiredSpeedPitch: m.desiredSpeedPitch,
    stationary: !m.moving,
    discontinuous: m.discontinuous,
    target: state.target
      ? {
          id: state.target.id,
          type: state.target.type,
          distance: state.targetDistance,
          ...state.targetAngles,
        }
      : null,
    targetTiltActive: cachedConfig.targetEnabled && !!state.target && !cachedConfig.manual,
    targetPitchContribution: m.targetLeanPitch,
    targetRollContribution: m.targetLeanRoll,
    directionalBank: m.directionalBank,
    phaseBalance: m.phaseBalance,
    angularVelocity: { pitch: m.pitchVelocity, roll: m.rollVelocity },
    previous: m.previous,
    interpolation: {
      kind: "limited exponential response",
      tick: m.lastTick,
      responseHalfLife: cachedConfig.responseHalfLife,
      progress: 1 - Math.pow(0.5, 1 / cachedConfig.responseHalfLife),
    },
    pivot: state.frame.pivot,
    basis: state.frame.basis,
    heads: [...headStates.values()]
      .filter((h) => h.stormId === storm.id && h.entity.isValid)
      .slice(0, 3)
      .map((h) => ({
        headId: h.entity.id,
        localOffset: h.attachmentOffset,
        calculatedPosition: h.attachmentTarget,
        actualPosition: h.entity.location,
        attachmentError: h.attachmentTarget ? Math.sqrt(distSq(h.attachmentTarget, h.entity.location)) : null,
        aim: h.rotation,
        roll: h.roll,
      })),
  };
};
export const drawStormTiltDebug = (players: readonly Player[]): void => {
  for (const player of players) {
    if (!player.hasTag(STORM_TILT_DEBUG_TAG)) continue;
    const nearby = [...stormOrientations.values()]
      .filter(
        (s) =>
          s.entity.isValid &&
          s.dimensionId === player.dimension.id &&
          distSq(s.entity.location, player.location) < 96 ** 2,
      )
      .sort((a, b) => distSq(a.entity.location, player.location) - distSq(b.entity.location, player.location))
      .slice(0, 2);
    for (const s of nearby)
      for (const [axis, id] of [
        [s.frame.basis.left, "minecraft:critical_hit_emitter"],
        [s.frame.basis.up, "minecraft:villager_happy"],
        [s.frame.basis.forward, "minecraft:endrod"],
      ] as const)
        for (let i = 0; i <= 6; i += 2)
          player.dimension.spawnParticle(id, {
            x: s.frame.pivot.x + axis.x * i,
            y: s.frame.pivot.y + axis.y * i,
            z: s.frame.pivot.z + axis.z * i,
          });
    const m = nearby[0]?.motion;
    if (m)
      player.onScreenDisplay.setActionBar(
        `Storm tilt: yaw ${m.yaw.toFixed(1)} pitch ${m.pitch.toFixed(2)} roll ${m.roll.toFixed(2)} | target ${m.targetPitch.toFixed(2)}, ${m.targetRoll.toFixed(2)} | velocity ${m.pitchVelocity.toFixed(3)}, ${m.rollVelocity.toFixed(3)}`,
      );
  }
};
export const runStormTiltControl = (
  message: string,
  sourceEntity?: Entity,
  output?: (text: string) => void,
): void => {
  try {
    const [command, ...args] = message.trim().split(/\s+/),
      reply = (text: string) => {
        const line = "[Storm tilt] " + text;
        if (output) output(line);
        else if (sourceEntity instanceof Player) sourceEntity.sendMessage(line);
        else console.warn(line);
      },
      usage =
        "Usage: auto | off (clear manual) | strong | hold <pitch -180..180> <roll -180..180> | set <key> <number> | target_on | target_off | status | debug_on | debug_off | diagnose";
    const initialConfig = stormTiltConfig(system.currentTick),
      set = (values: Record<string, string | number | boolean>) => {
        if (Config.get<number>("flight.tilt.version", 0) < 3)
          for (const [key, value] of Object.entries({
            version: 3,
            max_pitch: initialConfig.maxPitch * 2,
            max_roll: initialConfig.maxRoll * 2,
            turn_gain: initialConfig.turnGain * 2,
            min_moving_pitch: initialConfig.minMovingPitch * 2,
            max_moving_pitch: initialConfig.maxMovingPitch * 2,
            target_pitch_limit: initialConfig.targetPitchLimit * 2,
            target_roll_limit: initialConfig.targetRollLimit * 2,
            balance_roll: initialConfig.balanceRoll,
            reference_speed: initialConfig.referenceSpeed,
            acceleration_gain: initialConfig.accelerationGain,
          }))
            Config.set(`flight.tilt.${key}`, value);
        for (const [key, value] of Object.entries(values)) Config.set(`flight.tilt.${key}`, value);
        configTick = -Infinity;
      };
    if ((command === "on" || command === "off") && !args.length) {
      set({ mode: "auto" });
      reply("Automatic tilting active; manual override cleared.");
    } else if (command === "auto" && !args.length) {
      set({ mode: "auto" });
      reply("Automatic movement tilt active.");
    } else if (command === "strong" && !args.length) {
      set({
        mode: "auto",
        max_roll: 37.5,
        max_pitch: 50,
        turn_gain: 10,
        reference_speed: 0.4,
        target_half_life: 6,
        response_half_life: 5,
        max_angular_velocity: 0.6,
        max_angular_acceleration: 0.05,
      });
      reply("Stronger automatic tilt: combined roll 18.75 degrees, pitch 25 degrees.");
    } else if (command === "hold" && args.length === 2) {
      const pitch = Number(args[0]),
        roll = Number(args[1]);
      if (
        !Number.isFinite(pitch) ||
        !Number.isFinite(roll) ||
        Math.abs(pitch) > 180 ||
        Math.abs(roll) > 180
      ) {
        reply(usage);
        return;
      }
      set({ mode: "manual", manual_pitch: pitch, manual_roll: roll });
      reply(
        `Holding pitch ${pitch}, roll ${roll} degrees on eligible storms. Smooth transition takes several seconds.`,
      );
    } else if (command === "set" && args.length === 2) {
      const [key, raw] = args,
        value = Number(raw);
      if (!Object.prototype.hasOwnProperty.call(STORM_TILT_RANGES, key)) {
        reply(`Unknown setting. Keys: ${Object.keys(STORM_TILT_RANGES).join(", ")}`);
        return;
      }
      const [min, max] = STORM_TILT_RANGES[key as keyof typeof STORM_TILT_RANGES];
      if (!Number.isFinite(value) || value < min || value > max) {
        reply(`${key} requires a number from ${min} to ${max}.`);
        return;
      }
      set({ [key]: value });
      reply(`${key} = ${value}`);
    } else if ((command === "target_on" || command === "target_off") && !args.length) {
      set({ target_enabled: command === "target_on" });
      reply(
        `Target leaning ${command === "target_on" ? "enabled" : "disabled"}; movement tilt remains active.`,
      );
    } else if (command === "status" && !args.length) {
      const config = stormTiltConfig(system.currentTick);
      reply(
        `Mode: ${config.manual ? "manual override" : "automatic speed tilt"}; automatic limits: pitch ${config.maxPitch}, roll ${config.maxRoll}; target leaning: ${config.targetEnabled}.`,
      );
      let count = 0;
      for (const state of stormOrientations.values())
        if (
          state.active &&
          state.entity.isValid &&
          (!sourceEntity ||
            (state.dimensionId === sourceEntity.dimension.id &&
              distSq(state.entity.location, sourceEntity.location) < config.awarenessRadius ** 2))
        ) {
          const m = state.motion,
            t = state.target;
          reply(
            `${state.entity.id}: automatic pitch multiplier ${m.pitchMultiplier.toFixed(3)}, cap ${Math.min(60, config.maxPitch * m.pitchMultiplier * m.intensity).toFixed(2)}; current pitch ${m.pitch.toFixed(2)}, roll ${m.roll.toFixed(2)}; speed ${m.speed.toFixed(4)} blocks/tick, normalized ${m.normalizedSpeed.toFixed(3)}, speed pitch ${m.speedPitch.toFixed(2)} -> desired ${m.desiredSpeedPitch.toFixed(2)}, stationary ${!m.moving}, correction ${m.discontinuous}.`,
          );
          reply(
            `Target ${t?.id ?? "none"} (${t?.type ?? "none"}), distance ${state.targetDistance.toFixed(1)}, local angles ${state.targetAngles.horizontal.toFixed(1)}, ${state.targetAngles.vertical.toFixed(1)}; contributions pitch ${m.targetLeanPitch.toFixed(2)}, roll ${m.targetLeanRoll.toFixed(2)}; bank ${m.directionalBank.toFixed(2)}, balance ${m.phaseBalance.toFixed(2)}, target tilt active ${config.targetEnabled && !!t && !config.manual}; final desired pitch ${m.targetPitch.toFixed(2)}, roll ${m.targetRoll.toFixed(2)}.`,
          );
          if (++count >= 3) break;
        }
      if (!count) reply("No tracked eligible storms nearby.");
    } else if (
      sourceEntity instanceof Player &&
      !args.length &&
      (command === "debug_on" || command === "debug_off")
    ) {
      if (command === "debug_on") sourceEntity.addTag(STORM_TILT_DEBUG_TAG);
      else sourceEntity.removeTag(STORM_TILT_DEBUG_TAG);
      reply(`Debug ${command === "debug_on" ? "enabled" : "disabled"}.`);
    } else if (command === "diagnose" && !args.length) {
      let count = 0;
      for (const s of stormOrientations.values())
        if (
          s.entity.isValid &&
          (!sourceEntity ||
            (s.dimensionId === sourceEntity.dimension.id &&
              distSq(s.entity.location, sourceEntity.location) < 160 ** 2))
        ) {
          console.warn("[Storm tilt] " + JSON.stringify(stormTiltDiagnostic(s.entity)));
          count++;
        }
      reply(`${count} tracked nearby storm(s); details written to Content Log.`);
    } else reply(usage);
  } catch (error) {
    reportCaughtError("storm_head/orientation", "experimental tilt control", error, { cooldownTicks: 40 });
  }
};
let controlsStarted = false;
export const startStormTiltControls = (): void => {
  if (controlsStarted) return;
  controlsStarted = true;
  system.afterEvents.scriptEventReceive.subscribe(
    profileCallback(
      "storm_head/orientation/event:ScriptEventCommandMessageAfterEventSignal",
      ({ id, message, sourceEntity }) => {
        if (id === "decayed:storm_tilt") runStormTiltControl(message, sourceEntity);
      },
    ),
  );
};
onStormReloadCleanup((ids) => {
  for (const id of ids) stormOrientations.delete(id);
});

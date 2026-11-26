// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import {pursuitActive,pursuitShotDue,pursuitShotAllowed} from "./stormPursuit.js";
import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { launchStormSkull, tickStormSkullFlights } from "./stormSkullLaunch.js";
import {STORM_SKULL_CYCLE,stormSkullSlowMode} from "./stormSkullCadence.js";
import { isCatalystState } from "../core/stormIdentity.js";
import { igniteTormentedCreeperBlast } from "./tormentedCreeperFire.js";

import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import type { Entity, Vector3 } from "@minecraft/server";
import { headBindings,explicitHeadTargets,headCandidatePools,attackTargets, headAimTargets } from "../storm_head/state.js";
import { beamOrigin, beamDirection, canBeamTarget, isBeamSource, isHeadActive } from "../storm_head/source.js";
import { system, world } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { StormAI } from "./stormAI.js";
import { Config } from "../customComponents/config.js";
import { commandedDashes } from "../ticking/commandedDash.js";
import {commandedSlotsForStage,commandedStage,commandedHeadOwner} from "../storm_head/commandedHeads.js";
import { stormCatalystDestination } from "./stormCatalystAttraction.js";

// ---- tiny utils ----
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const n = (k, d) => {
  const v = Config.get(k, d),
    x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : d;
};
const i = (k, d) => Math.floor(n(k, d));
const b = (k, d) => Config.get(k, d) !== false;
const rI = (a, b) => a + ((Math.random() * (b - a + 1)) | 0);
const ease = (t) => t * t * (3 - 2 * t);
const d2 = (A, B) => {
  const x = A.x - B.x,
    y = A.y - B.y,
    z = A.z - B.z;
  return x * x + y * y + z * z;
};

// ---- defaults ----
const DEF = {
  enabled: true,

  dash: {
    enabled: true,
    tick: 1,

    requireTargetEvent: false,
    requireGateComponent: true,
    gateComponent: "minecraft:is_sheared",

    propName: "decayed:dash",

    delayMin: 120,
    delayMax: 200,
    durMin: 40,
    durMax: 60,
    fwdDurMin: 50,
    fwdDurMax: 70,

    stepF: 0.3,
    stepS: 0.3,
    upF: 0.08,
    upS: 0.1,

    senseReuse: 4,
    senseRadius: 28,
    dotThreshold: 0.05,
    noTargetPostpone: 16,

    ai: {
      enabled: true,
      agMin: 120,
      agMax: 180,
      siegeMin: 160,
      siegeMax: 240,
      agForceFChance: 0.95,
      defForwardToSide: true,
      siegeSkipChance: 0.25,
      siegeSkipPostpone: 20,

      alertnessDelayScale: 0.02, // higher alertness -> faster cooldowns (0 disables)
      alertnessStepScale: 0.05, // higher alertness -> longer dash steps (0 disables)
      rotationBiasSideStrength: 0.25, // >0 uses StormAI.currentRotationBias to prefer left/right
    },
  },

  skull: {
    enabled: true,
    eventId: "decayed:wither_hurt_shoot_skull",
    onlyFrom: "decayed:storm_head",
    projectile: "decayed:flaming_wither_skull",
    speed: 1.2,
    pitchMin: 45,
    pitchMax: 90,
    variantChance: 0.08,
    architect: "decayed:flaming_wither_skull_architect",
    engineer: "decayed:flaming_wither_skull_engineer",
    rogue: "decayed:flaming_wither_skull_rogue",
    warrior: "decayed:flaming_wither_skull_warrior",
  },

  fire: {
    enabled: true,
    radius: 6,
    replace: "fire",
    tormented: "decayed:stormed_fire",
    warrior: "decayed:warrior_fire",
    rogue: "decayed:rogue_fire",
    engineer: "decayed:enginner_fire",
    architect: "decayed:architect_fire",
  },
};

const C = () => ({
  enabled: b("stormBehavior.combat.enabled", DEF.enabled),

  dash: {
    enabled: b("stormBehavior.combat.dash.enabled", DEF.dash.enabled),
    tick: clamp(i("stormBehavior.combat.dash.tick_interval", DEF.dash.tick), 1, 80),

    requireTargetEvent: b("stormBehavior.combat.dash.require_target_event", DEF.dash.requireTargetEvent),
    requireGateComponent: b(
      "stormBehavior.combat.dash.require_gate_component",
      DEF.dash.requireGateComponent,
    ),
    gateComponent: String(
      Config.get("stormBehavior.combat.dash.gate_component", DEF.dash.gateComponent) ??
        DEF.dash.gateComponent,
    ),

    propName: String(
      Config.get("stormBehavior.combat.dash.prop_name", DEF.dash.propName) ?? DEF.dash.propName,
    ),

    delayMin: clamp(i("stormBehavior.combat.dash.delay_min", DEF.dash.delayMin), 0, 9999),
    delayMax: clamp(i("stormBehavior.combat.dash.delay_max", DEF.dash.delayMax), 0, 9999),

    durMin: clamp(i("stormBehavior.combat.dash.duration_min", DEF.dash.durMin), 1, 999),
    durMax: clamp(i("stormBehavior.combat.dash.duration_max", DEF.dash.durMax), 1, 999),

    fwdDurMin: clamp(i("stormBehavior.combat.dash.forward_duration_min", DEF.dash.fwdDurMin), 1, 999),
    fwdDurMax: clamp(i("stormBehavior.combat.dash.forward_duration_max", DEF.dash.fwdDurMax), 1, 999),

    stepF: n("stormBehavior.combat.dash.step_forward", DEF.dash.stepF),
    stepS: n("stormBehavior.combat.dash.step_side", DEF.dash.stepS),
    upF: n("stormBehavior.combat.dash.up_forward", DEF.dash.upF),
    upS: n("stormBehavior.combat.dash.up_side", DEF.dash.upS),

    senseReuse: clamp(i("stormBehavior.combat.dash.sense_reuse_ticks", DEF.dash.senseReuse), 0, 200),
    senseRadius: clamp(i("stormBehavior.combat.dash.sense_radius", DEF.dash.senseRadius), 1, 80),
    dotThreshold: clamp(n("stormBehavior.combat.dash.forward_dot_threshold", DEF.dash.dotThreshold), -1, 1),
    noTargetPostpone: clamp(
      i("stormBehavior.combat.dash.no_target_postpone_ticks", DEF.dash.noTargetPostpone),
      0,
      9999,
    ),

    ai: {
      enabled: b("stormBehavior.combat.dash.ai.enabled", DEF.dash.ai.enabled),
      agMin: clamp(i("stormBehavior.combat.dash.ai.aggressive_delay_min", DEF.dash.ai.agMin), 0, 9999),
      agMax: clamp(i("stormBehavior.combat.dash.ai.aggressive_delay_max", DEF.dash.ai.agMax), 0, 9999),
      siegeMin: clamp(i("stormBehavior.combat.dash.ai.siege_delay_min", DEF.dash.ai.siegeMin), 0, 9999),
      siegeMax: clamp(i("stormBehavior.combat.dash.ai.siege_delay_max", DEF.dash.ai.siegeMax), 0, 9999),

      agForceFChance: clamp(
        n("stormBehavior.combat.dash.ai.aggressive_force_forward_chance", DEF.dash.ai.agForceFChance),
        0,
        1,
      ),
      defForwardToSide: b(
        "stormBehavior.combat.dash.ai.defensive_convert_forward_to_side",
        DEF.dash.ai.defForwardToSide,
      ),
      siegeSkipChance: clamp(
        n("stormBehavior.combat.dash.ai.siege_skip_chance", DEF.dash.ai.siegeSkipChance),
        0,
        1,
      ),
      siegeSkipPostpone: clamp(
        i("stormBehavior.combat.dash.ai.siege_skip_postpone_ticks", DEF.dash.ai.siegeSkipPostpone),
        0,
        9999,
      ),

      alertnessDelayScale: clamp(
        n("stormBehavior.combat.dash.ai.alertness_delay_scale", DEF.dash.ai.alertnessDelayScale),
        0,
        1,
      ),
      alertnessStepScale: clamp(
        n("stormBehavior.combat.dash.ai.alertness_step_scale", DEF.dash.ai.alertnessStepScale),
        0,
        2,
      ),
      rotationBiasSideStrength: clamp(
        n("stormBehavior.combat.dash.ai.rotation_bias_side_strength", DEF.dash.ai.rotationBiasSideStrength),
        0,
        1,
      ),
    },
  },

  skull: {
    enabled: b("stormBehavior.combat.skull.enabled", DEF.skull.enabled),
    eventId: String(
      Config.get("stormBehavior.combat.skull.event_id", DEF.skull.eventId) ?? DEF.skull.eventId,
    ),
    onlyFrom: String(
      Config.get("stormBehavior.combat.skull.only_from_type", DEF.skull.onlyFrom) ?? DEF.skull.onlyFrom,
    ),
    projectile: String(
      Config.get("stormBehavior.combat.skull.projectile_id", DEF.skull.projectile) ?? DEF.skull.projectile,
    ),
    speed: n("stormBehavior.combat.skull.speed", DEF.skull.speed),
    pitchMin: clamp(n("stormBehavior.combat.skull.pitch_min_deg", DEF.skull.pitchMin), -90, 90),
    pitchMax: clamp(n("stormBehavior.combat.skull.pitch_max_deg", DEF.skull.pitchMax), -90, 90),
    variantChance: clamp(n("stormBehavior.combat.skull.variant_chance", DEF.skull.variantChance), 0, 1),
    architect: String(
      Config.get("stormBehavior.combat.skull.architect", DEF.skull.architect) ?? DEF.skull.architect,
    ),
    engineer: String(
      Config.get("stormBehavior.combat.skull.engineer", DEF.skull.engineer) ?? DEF.skull.engineer,
    ),
    rogue: String(Config.get("stormBehavior.combat.skull.rogue", DEF.skull.rogue) ?? DEF.skull.rogue),
    warrior: String(Config.get("stormBehavior.combat.skull.warrior", DEF.skull.warrior) ?? DEF.skull.warrior),
  },

  fire: {
    enabled: b("stormBehavior.combat.fire.enabled", DEF.fire.enabled),
    radius: clamp(i("stormBehavior.combat.fire.radius", DEF.fire.radius), 0, 32),
    replace: String(
      Config.get("stormBehavior.combat.fire.replace_block", DEF.fire.replace) ?? DEF.fire.replace,
    ),
    tormented: String(
      Config.get("stormBehavior.combat.fire.tormented", DEF.fire.tormented) ?? DEF.fire.tormented,
    ),
    warrior: String(Config.get("stormBehavior.combat.fire.warrior", DEF.fire.warrior) ?? DEF.fire.warrior),
    rogue: String(Config.get("stormBehavior.combat.fire.rogue", DEF.fire.rogue) ?? DEF.fire.rogue),
    engineer: String(
      Config.get("stormBehavior.combat.fire.engineer", DEF.fire.engineer) ?? DEF.fire.engineer,
    ),
    architect: String(
      Config.get("stormBehavior.combat.fire.architect", DEF.fire.architect) ?? DEF.fire.architect,
    ),
  },
});

// ---- dash state ----
const dashState = commandedDashes; // id -> {w,st,dur,type}
const active = new Set(); // has target (scriptevent)
const senseCache = new Map(); // id -> {t,res}
const nextDash = new Map(); // id -> tick

// config is read every tick, only rebuild it every 2 sec
const COMBAT_CONFIG_REFRESH = 40;
let combatConfig = null;
let combatConfigAt = -1;
const getCombatConfig = () => {
  const now = system.currentTick;
  if (!combatConfig || now - combatConfigAt >= COMBAT_CONFIG_REFRESH) {
    combatConfig = C();
    combatConfigAt = now;
  }
  return combatConfig;
};

const dashVal = (t) => (t === "forward" ? "front" : t === "left" ? "left" : t === "right" ? "right" : "none");
const dashEvt = (v) =>
  v === "front"
    ? "decayed:storm_dash_front"
    : v === "left"
      ? "decayed:storm_dash_left"
      : v === "right"
        ? "decayed:storm_dash_right"
        : "decayed:storm_dash_none";
const dashAnim = (t) =>
  t === "forward"
    ? "animation.wither_admin.glide_forward"
    : t === "left"
      ? "animation.wither_admin.glide_left"
      : t === "right"
        ? "animation.wither_admin.glide_right"
        : "";
const setDash = (w, prop, v) => {
  if (
    w?.isValid &&
    isCatalystState(w) &&
    w.getProperty("decayed:dash") !== undefined &&
    w.getProperty("decayed:dash") !== v
  )
    w.setProperty("decayed:dash", v);
};
const hasComp = (w, comp) => {
  try {
    return !!w.getComponent(comp);
  } catch (error) {
    reportCaughtError("systems/WitherCombat", "return !!w.getComponent(comp); at source line 212", error);
    return false;
  }
};
const playDashAnim = (w, type) => {
  if (!w?.isValid) return;
  const anim = dashAnim(type);
  if (!anim) return;
  const cmd = `playanimation @s ${anim}`;
  try {
    w.runCommand(cmd);
  } catch (error) {
    reportCaughtError("systems/WitherCombat", "play dash animation", error);
  }
};

function pickDashType(w, c) {
  if (!w?.isValid) return null;
  const now = system.currentTick,
    id = w.id;
  const cached = senseCache.get(id);
  if (cached && now - cached.t < c.dash.senseReuse) return cached.res;

  let best = null,
    bestD = 1e18;
  try {
    for (const e of w.dimension.getEntities({
      location: w.location,
      maxDistance: c.dash.senseRadius,
      closest: 32,
      excludeFamilies: ["wither_storm"],
    })) {
      if (!e?.isValid) continue;
      const isP = e.typeId === "minecraft:player";
      if (!isP) {
        try {
          const fam = e.getComponent("minecraft:type_family");
          if (!fam?.hasTypeFamily("mob")) continue;
        } catch (error) {
          reportCaughtError(
            "systems/WitherCombat",
            'const fam=e.getComponent("minecraft:type_family"); if(!fam?.hasTypeFamily("mob")) continue; at source line 227',
            error,
          );
          continue;
        }
      }
      const dd = d2(e.location, w.location);
      if (dd < bestD) {
        bestD = dd;
        best = e;
      }
    }
  } catch (error) {
    reportCaughtError("systems/WitherCombat", "query eligible dash targets", error);
  }

  if (!best) return null;

  const view = w.getViewDirection();
  const relX = best.location.x - w.location.x,
    relZ = best.location.z - w.location.z;
  const dot = view.x * relX + view.z * relZ;
  const cross = view.x * relZ - view.z * relX;

  let type = "forward";
  if (dot < c.dash.dotThreshold) type = cross > 0 ? "left" : "right";

  // optional StormAI rotation bias: prefer a consistent side
  if (c.dash.ai.enabled && c.dash.ai.rotationBiasSideStrength > 0 && type !== "forward") {
    const bias = StormAI.currentRotationBias ?? 0;
    if (bias !== 0 && Math.random() < c.dash.ai.rotationBiasSideStrength) type = bias > 0 ? "left" : "right";
  }

  const res = { type };
  senseCache.set(id, { t: now, res });
  return res;
}

function scheduleNext(w, c, aiAction) {
  const now = system.currentTick;
  let mn = c.dash.delayMin,
    mx = c.dash.delayMax;

  if (c.dash.ai.enabled) {
    if (aiAction === 0) {
      mn = c.dash.ai.agMin;
      mx = c.dash.ai.agMax;
    } else if (aiAction === 2) {
      mn = c.dash.ai.siegeMin;
      mx = c.dash.ai.siegeMax;
    }

    const A = StormAI.alertness ?? 0;
    if (c.dash.ai.alertnessDelayScale > 0) {
      const sc = clamp(1 - A * c.dash.ai.alertnessDelayScale, 0.2, 3);
      mn = Math.floor(mn * sc);
      mx = Math.floor(mx * sc);
      if (mx < mn) mx = mn;
    }
  }

  const activeMul = active.has(w.id) ? 0.95 : 1.15;
  mn = Math.max(1, Math.floor(mn * activeMul));
  mx = Math.max(mn, Math.floor(mx * activeMul));
  mn = Math.max(1, Math.floor(mn * 0.8));
  mx = Math.max(mn, Math.floor(mx * 0.8));
  const t = now + (dashState.get(w.id)?.dur ?? 0) + rI(Math.max(120, mn), Math.max(120, mn, mx));
  nextDash.set(w.id, t);
  return t;
}

function startDash(w, type, c, force = false) {
  if (!isCatalystState(w) || (w.getComponent("minecraft:health")?.currentValue ?? 0) <= 1) return;
  if (commandedSlotsForStage(commandedStage(w)).length) return;
  if (!w?.isValid || dashState.has(w.id) || system.currentTick < (nextDash.get(w.id) ?? 0)) return;
  if (c.dash.requireGateComponent && !hasComp(w, c.dash.gateComponent)) {
    setDash(w, c.dash.propName, "none");
    return;
  }

  const fwd = type === "forward";
  const mn = fwd ? c.dash.fwdDurMin : c.dash.durMin,
    mx = fwd ? c.dash.fwdDurMax : c.dash.durMax;
  dashState.set(w.id, {
    w,
    st: system.currentTick,
    dur: rI(Math.max(40, mn), Math.max(40, mn, mx)),
    type,
    direction: w.getViewDirection(),
    lastTick: system.currentTick,
  });
  setDash(w, c.dash.propName, dashVal(type));
  playDashAnim(w, type);

  const ai = w.getDynamicProperty("q_last_action") ?? 0; // StormAI system
  scheduleNext(w, c, ai);
}

const lastHeadShot = new Map<string, number>();
const headSkullCooldown = (head: Entity): number => {
  const owner = commandedHeadOwner(head);
  return Math.max(
    owner && commandedStage(owner) >= 16 ? 160 : 0,
    stormSkullSlowMode(head) ? STORM_SKULL_CYCLE.slowCooldown : 0,
  );
};
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    active.delete(id);
    senseCache.delete(id);
    nextDash.delete(id);
    lastHeadShot.delete(id);
    commandedDashes.delete(id);
  }
});
export const fireStormHeadSkull = (s: Entity, aim?: Vector3, terrain = false): boolean => {
  const c = getCombatConfig();
  if (!s?.isValid || !c.enabled || !c.skull.enabled) return false;
  const pursuitOwner = headBindings.get(s.id);
  if (pursuitOwner && pursuitActive(pursuitOwner) && !pursuitShotAllowed(pursuitOwner, s.id)) return false;
  const isStormHead = s.typeId === c.skull.onlyFrom;
  const isHeadDragon = s.typeId === "minecraft:ender_dragon" && StormAI.getSkinId(s) === 10;
  if ((!isStormHead && !isHeadDragon) || !isHeadActive(s)) return false;
  const cooldown = isHeadDragon ? headSkullCooldown(s) : 0;
  if (cooldown && system.currentTick - (lastHeadShot.get(s.id) ?? -cooldown) < cooldown) return false;
  if (pursuitOwner && pursuitActive(pursuitOwner) && !pursuitShotDue(pursuitOwner, s.id)) return false;

  const dim = s.dimension;
  if (!dim) return false;
  let projId = c.skull.projectile;
  if (Math.random() < c.skull.variantChance) {
    const arr = [
      "decayed:flaming_wither_skull_tormented",
      c.skull.architect,
      c.skull.engineer,
      c.skull.rogue,
      c.skull.warrior,
    ].filter(Boolean);
    if (arr.length) projId = arr[(Math.random() * arr.length) | 0] || projId;
  }

  if (!aim) {
    const origin = beamOrigin(s),
      forward = beamDirection(s),
      horizontal = Math.hypot(forward.x, forward.z) || 1,
      pitch =
        ((Math.min(c.skull.pitchMin, c.skull.pitchMax) +
          Math.random() * Math.abs(c.skull.pitchMax - c.skull.pitchMin)) *
          Math.PI) /
        180;
    aim = {
      x: origin.x + (forward.x / horizontal) * Math.cos(pitch) * 30,
      y: origin.y - Math.sin(pitch) * 30,
      z: origin.z + (forward.z / horizontal) * Math.cos(pitch) * 30,
    };
  }
  if (!launchStormSkull(s, projId, c.skull.speed, aim, terrain)) return false;
  try {
    s.triggerEvent("shoot");
    if (isHeadDragon)
      (countRuntimeOperation("propertyWrites"),
        s.setProperty(
          "decayed:head_skull_shot",
          ((Number(s.getProperty("decayed:head_skull_shot")) || 0) + 1) % 65536,
        ));
  } catch (error) {
    reportCaughtError("systems/WitherCombat", "play head skull shot animation", error, {
      cooldownTicks: 100,
    });
  }
  lastHeadShot.set(s.id, system.currentTick);
  return true;
};
let headShotCursor = 0,
  nextHeadShotCheck = 0;
export const tickHeadSkulls = (): void => {
  const tick = system.currentTick;
  if (tick < nextHeadShotCheck) return;
  nextHeadShotCheck = tick + 20;
  const heads = cache.stormHeadDragons ?? [];
  for (const head of heads.slice(0, 48)) {
    const owner = headBindings.get(head.id);
    if (!owner || !pursuitActive(owner) || !head?.isValid || !isHeadActive(head)) continue;
    const pool = headCandidatePools.get(head.id),
      target = [
        explicitHeadTargets.get(head.id),
        attackTargets.get(head.id),
        headAimTargets.get(head.id),
        ...(pool && tick - pool.tick <= 80 ? pool.entities.slice(0, 8) : []),
        ...(cache.players ?? []),
      ].find(
        (e) =>
          e?.isValid &&
          e.dimension.id === head.dimension.id &&
          d2(e.location, head.location) <= 128 * 128 &&
          canBeamTarget(head, e),
      );
    if (!target || !pursuitShotAllowed(owner, head.id)) continue;
    try {
      fireStormHeadSkull(head, target.getHeadLocation());
    } catch (error) {
      reportCaughtError("storm/pursuit", "fire one head skull", error, { cooldownTicks: 100 });
    } finally {
      pursuitShotDue(owner, head.id);
    }
  }
  const alive = new Set(heads.map((head: Entity) => head.id));
  for (const id of lastHeadShot.keys()) if (!alive.has(id)) lastHeadShot.delete(id);
  for (let checked = 0; checked < Math.min(4, heads.length); checked++) {
    const head = heads[headShotCursor++ % heads.length];
    if (!head?.isValid || !isHeadActive(head) || pursuitActive(headBindings.get(head.id) ?? "")) continue;
    const beam = isBeamSource(head),
      slow = stormSkullSlowMode(head),
      cooldown = Math.max(headSkullCooldown(head), beam ? 80 : 40);
    if (tick - (lastHeadShot.get(head.id) ?? -cooldown) < cooldown) continue;
    if (beam && !slow && Math.random() >= 0.6) continue;
    const candidates = [
      attackTargets.get(head.id),
      headAimTargets.get(head.id),
      ...(cache.players ?? []).slice(0, 8),
    ];
    const target = candidates.find(
      (e: Entity | undefined) =>
        e?.isValid &&
        e.typeId !== "decayed:cluster" &&
        e.dimension.id === head.dimension.id &&
        d2(e.location, head.location) <= 96 * 96 &&
        canBeamTarget(head, e),
    );
    if (!target) continue;
    try {
      if (fireStormHeadSkull(head, target.getHeadLocation())) break;
    } catch (error) {
      reportCaughtError("systems/WitherCombat", "request head skull attack", error, { cooldownTicks: 100 });
    }
  }
};

// ---- script events (dash gating + skull) ----
system.afterEvents.scriptEventReceive.subscribe(
  profileCallback("systems/WitherCombat/event:ScriptEventCommandMessageAfterEventSignal", (ev) => {
    const c = getCombatConfig();
    if (!c.enabled) return;
    const s = ev.sourceEntity;
    if (!s?.isValid) return;

    if (ev.id === "decayed:wither_has_target" && isCatalystState(s)) {
      active.add(s.id);
      if (!nextDash.has(s.id))
        scheduleNext(
          s,
          c,
          (countRuntimeOperation("dynamicReads"), s.getDynamicProperty("q_last_action")) ?? 0,
        );
      return;
    }
    if (ev.id === "decayed:wither_lost_target" && isCatalystState(s)) {
      active.delete(s.id);
      dashState.delete(s.id);
      setDash(s, c.dash.propName, "none");
      nextDash.set(s.id, system.currentTick + 60);
      return;
    }
    if (ev.id === "decayed:debug_dash" && isCatalystState(s)) {
      if (c.dash.enabled) startDash(s, pickDashType(s, c)?.type || "forward", c, true);
      return;
    }

    if (ev.id === c.skull.eventId) fireStormHeadSkull(s);
  }),
);

// ---- dash loop (dynamic tick interval via modulo gate) ----
scheduleInterval(
  "systems/WitherCombat",
  "gameplay",
  () => {
    tickStormSkullFlights();
    tickHeadSkulls();
    if (!cache.commandedWithers?.length) {
      dashState.clear();
      return;
    }
    const c = getCombatConfig();
    if (!c.enabled || !c.dash.enabled) {
      for (const st of dashState.values()) setDash(st.w, c.dash.propName, "none");
      dashState.clear();
      return;
    }

    const now = system.currentTick;
    for (const owner of cache.commandedWithers)
      if (isCatalystState(owner) && commandedSlotsForStage(commandedStage(owner)).length) {
        if (dashState.has(owner.id) || owner.getProperty("decayed:dash") !== "none") {
          dashState.delete(owner.id);
          senseCache.delete(owner.id);
          nextDash.delete(owner.id);
          setDash(owner, c.dash.propName, "none");
        }
      }
    if (c.dash.tick > 1 && now % c.dash.tick !== 0) return;

    // update active dashes
    for (const [id, st] of dashState) {
      const w = st.w;
      if (w?.isValid && stormCatalystDestination(w)) {
        setDash(w, c.dash.propName, "none");
        dashState.delete(id);
        continue;
      }
      if (!isCatalystState(w) || (w.getComponent("minecraft:health")?.currentValue ?? 0) <= 1) {
        if (w?.isValid) setDash(w, c.dash.propName, "none");
        dashState.delete(id);
        active.delete(id);
        nextDash.delete(id);
        senseCache.delete(id);
        continue;
      }
      if (c.dash.requireGateComponent && !hasComp(w, c.dash.gateComponent)) {
        setDash(w, c.dash.propName, "none");
        dashState.delete(id);
        continue;
      }

      const t = (now - st.st) / st.dur;
      if (t >= 1) {
        setDash(w, c.dash.propName, "none");
        dashState.delete(id);
        continue;
      }

      const dt = clamp(now - st.lastTick, 0, 2);
      st.lastTick = now;
      const e = Math.sin(Math.PI * clamp(t, 0, 1));
      const f = st.direction,
        loc = w.location;
      const L = Math.hypot(f.x, f.z) || 1,
        fx = f.x / L,
        fz = f.z / L;

      let dx = fx,
        dz = fz,
        up = c.dash.upF,
        step = c.dash.stepF;
      if (st.type === "left") {
        dx = -fz;
        dz = fx;
        up = c.dash.upS;
        step = c.dash.stepS;
      } else if (st.type === "right") {
        dx = fz;
        dz = -fx;
        up = c.dash.upS;
        step = c.dash.stepS;
      }

      // optional StormAI alertness scaling (global)
      if (c.dash.ai.enabled && c.dash.ai.alertnessStepScale > 0) {
        const A = StormAI.alertness ?? 0;
        step *= 1 + A * c.dash.ai.alertnessStepScale;
      }

      const sStep = clamp(step, 0, 0.45) * e * dt;
      try {
        w.teleport(
          { x: loc.x + dx * sStep, y: loc.y + Math.min(up, 0.1) * e * dt, z: loc.z + dz * sStep },
          { keepVelocity: false },
        );
      } catch (error) {
        reportCaughtError(
          "systems/WitherCombat",
          "w.teleport({x:loc.x+dx*sStep,y:loc.y+up*e,z:loc.z+dz*sStep},{keepVelocity:false}); at source line 380",
          error,
        );
      }
    }

    // trigger new dashes
    const arr = cache.commandedWithers || [];
    for (const w of arr) {
      if (!isCatalystState(w)) continue;
      if (commandedSlotsForStage(commandedStage(w)).length) continue;
      if (stormCatalystDestination(w)) continue;
      const id = w.id;
      if (dashState.has(id)) continue;
      const ai = (countRuntimeOperation("dynamicReads"), w.getDynamicProperty("q_last_action")) ?? 0; // StormAI system

      const next = nextDash.get(id);
      if (next === undefined) {
        scheduleNext(w, c, ai);
        continue;
      }
      if (now < next) continue;

      let choice = pickDashType(w, c);
      if (!choice) {
        nextDash.set(id, now + c.dash.noTargetPostpone);
        continue;
      }

      // AI tactics (same logic as your original)
      if (c.dash.ai.enabled) {
        if (ai === 0) {
          if (Math.random() < c.dash.ai.agForceFChance) choice.type = "forward";
        } else if (ai === 1) {
          if (c.dash.ai.defForwardToSide && choice.type === "forward")
            choice.type = Math.random() < 0.5 ? "left" : "right";
        } else if (ai === 2) {
          if (Math.random() < c.dash.ai.siegeSkipChance) {
            nextDash.set(id, now + c.dash.ai.siegeSkipPostpone);
            continue;
          }
        }
      }

      startDash(w, choice.type, c, false);
    }

    if (senseCache.size > 256 && now % 200 === 0) senseCache.clear();
  },
  1,
);

// ---- explosion fire ----
world.beforeEvents.explosion.subscribe(
  profileCallback("systems/WitherCombat/event:ExplosionBeforeEventSignal", ({ source }) => {
    const c = getCombatConfig();
    if (!c.enabled || !c.fire.enabled) return;
    if (!source?.isValid) return;

    const dim = source.dimension,
      loc = source.location;
    if (!dim || !loc) return;

    const id = source.typeId;
    if (id === "decayed:withered_creeper") {
      if (!world.gameRules.mobGriefing) return;
      const radius = Math.min(c.fire.radius, source.getComponent("minecraft:is_charged") ? 6 : 4);
      const fireId = c.fire.tormented,
        blastLocation = { ...loc };
      deferNextTick("systems/WitherCombat/creeper-fire", "gameplay", () =>
        igniteTormentedCreeperBlast(dim, blastLocation, fireId, radius),
      );
      return;
    }
    let fire = null;
    if (id.endsWith("tormented")) fire = c.fire.tormented;
    else if (id.endsWith("warrior")) fire = c.fire.warrior;
    else if (id.endsWith("rogue")) fire = c.fire.rogue;
    else if (id.endsWith("engineer")) fire = c.fire.engineer;
    else if (id.endsWith("architect")) fire = c.fire.architect;
    else return;

    const ns = (x) => (x.includes(":") ? x : `minecraft:${x}`);
    const r = c.fire.radius,
      rep = ns(c.fire.replace),
      fireId = ns(fire);

    const bx = Math.floor(loc.x),
      by = Math.floor(loc.y),
      bz = Math.floor(loc.z);
    const cmd = `fill ${bx - r} ${by - r} ${bz - r} ${bx + r} ${by + r} ${bz + r} ${fireId} replace ${rep}`;

    // A radius-six cube is 2,197 block API calls. Let the native fill command perform
    // the same replacement atomically instead of monopolizing one script tick.
    deferNextTick("systems/WitherCombat", "gameplay", () => {
      try {
        dim.runCommand(cmd);
      } catch (error) {
        reportCaughtError("systems/WitherCombat", "apply projectile fire fill", error, { cooldownTicks: 40 });
      }
    });
  }),
);

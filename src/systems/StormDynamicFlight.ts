// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isCatalystState,isStormBodyDragon } from "../core/stormIdentity.js";

import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { Config } from "../customComponents/config.js";
import { STORM_MOTION_OWNER, claimStormMotionOwner, isCommandedWitherBody, isMainStormBody, isSideStormBody } from "./stormMotionOwnership.js";
import { stormCatalystDestination } from "./stormCatalystAttraction.js";
import {earlyDestroyerLowFlight} from "./stormLowFlight.js";
import {proceduralAttachmentGrowth} from "../procedural/attachmentGrowth.js";

const DEF = {
  enabled: true, // Master switch for this secondary storm flight/drift helper.
  tickInterval: 2, // Runs this logic every N ticks; higher is cheaper but choppier.
  terrainScanInterval: 30, // How often ground height is re-sampled under the storm.
  configRefreshInterval: 20, // How often Config values are re-read.
  fallbackRefreshInterval: 40, // How often fallback entity discovery refreshes if cache is empty.
  cleanupInterval: 200, // How long stale per-entity state can sit before cleanup.
  groundScanRadius: 5, // Horizontal radius used to find the highest nearby ground.
  groundScanDepth: 16, // Blocks below the storm scanned for terrain.
  hoverAmplitude: 0.9, // Extra vertical breathing around the chosen clearance.
  hoverPeriodTicks: 90, // Time for one slow hover wave.

  sideSwayAmplitude: 0.45, // Side-body visual sway amount.
  idleSwayAmplitude: 0.12, // Stored horizontal idle sway used for debug/secondary motion.
  idleSwayVerticalAmplitude: 0.08, // Stored vertical idle sway used for debug/secondary motion.
  idleSwayPeriodTicks: 32, // Speed of the stored idle sway waves.

  minClearance: 4, // Lowest allowed target height above sampled terrain.
  desiredClearance: 13, // Normal storm target height above terrain.
  desiredClearanceHuge: 35, // Huge/destroyer storm target height above terrain.
  desiredClearanceDevour: 30, // Devour variant target height above terrain.
  desiredClearanceCommanded: 5, // Commanded wither target height above terrain.

  liftStrength: 0.014, // Upward correction toward terrain clearance
  dropStrength: 0.024, // Downward correction when the storm is too high.

  nearGroundLift: 0.06, // Extra lift when below the near-ground threshold.
  nearGroundThreshold: 8, // Clearance where near-ground lift begins.
  lowCeilingLift: 0.012, // Small lift bias when target height is far below current height.
  lowCeilingThreshold: 6, // Difference needed before low-ceiling lift applies.

  aiEnabled: true, // Allows q_last_action to alter clearance.
  aiAggressiveMul: 1.18, // Clearance multiplier for aggressive AI action.
  aiDefensiveMul: 0.82, // Clearance multiplier for defensive AI action.
  aiSiegeMul: 1.06, // Clearance multiplier for siege AI action.

  maxClimbSpeed: 0.07, // Max upward terrain correction per tick.
  maxFallSpeed: 0.115, // Max downward terrain correction per tick.
  impulseDamping: 0.22, // Smoothing for vertical correction; lower feels heavier.
  minDelta: 0.08, // Minimum meaningful terrain delta/debug threshold.

  idleTeleportEvery: 1, // Applies idle teleport every N ticks; 1 is smoothest.
  idleVerticalStep: 0.03, // Up/down idle teleport amount; raise this to notice breathing more.
  idleHorizontalStep: 0.054, // Phase 5.2+ horizontal drift amount
  idleWobbleStep: 0.02, // Small random-feeling wobble added to idle drift.
  idleLerp: 0.5, // How quickly idle teleport reaches its wave target.
  emergencyTeleportEnabled: false, // Reserved hard snap switch keep off for heavy motion.
  emergencyTeleportDelta: 22, // Reserved hard snap distance if emergency teleport is enabled.
  emergencyTeleportCooldown: 80, // Reserved cooldown between hard snaps.
};

const MAX_SCAN_RADIUS = 6;
const AIR_BLOCKS = new Set(["minecraft:air", "minecraft:cave_air", "minecraft:void_air"]);
const OFFSETS = [];
for (let dx = -MAX_SCAN_RADIUS; dx <= MAX_SCAN_RADIUS; dx++)
  for (let dz = -MAX_SCAN_RADIUS; dz <= MAX_SCAN_RADIUS; dz++) {
    const r2 = dx * dx + dz * dz;
    if (r2 <= MAX_SCAN_RADIUS * MAX_SCAN_RADIUS) OFFSETS.push({ dx, dz, r2 });
  }
OFFSETS.sort((a, b) => a.r2 - b.r2);

const states = new Map();
const fallback = { tick: -99999, list: [] };
let cfgTick = -99999,
  cfgMemo = null;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
const hash01 = (str) => {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return (h >>> 0) / 0xffffffff;
};
const asNum = (v, d) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : d;
};
const asInt = (v, d) => Math.floor(asNum(v, d));
const cfgNum = (keys, d) => {
  for (const k of keys) {
    const v = Config.get(k, undefined);
    if (v !== undefined) return asNum(v, d);
  }
  return d;
};
const cfgInt = (keys, d) => {
  for (const k of keys) {
    const v = Config.get(k, undefined);
    if (v !== undefined) return asInt(v, d);
  }
  return d;
};

function readCfg() {
  const tick = system.currentTick;
  if (cfgMemo && tick - cfgTick < (cfgMemo.configRefreshInterval || DEF.configRefreshInterval))
    return cfgMemo;
  cfgTick = tick;
  cfgMemo = {
    enabled: Config.get("flight.enabled", DEF.enabled) !== false,
    tickInterval: clamp(cfgInt(["flight.tick_interval"], DEF.tickInterval), 1, 40),
    terrainScanInterval: clamp(cfgInt(["flight.terrain_scan_interval"], DEF.terrainScanInterval), 1, 240),
    configRefreshInterval: clamp(
      cfgInt(["flight.config_refresh_interval"], DEF.configRefreshInterval),
      5,
      200,
    ),
    fallbackRefreshInterval: clamp(
      cfgInt(["flight.fallback_refresh_interval"], DEF.fallbackRefreshInterval),
      10,
      400,
    ),
    cleanupInterval: clamp(cfgInt(["flight.cleanup_interval"], DEF.cleanupInterval), 40, 1200),
    groundScanRadius: clamp(cfgInt(["flight.ground_scan_radius"], DEF.groundScanRadius), 1, MAX_SCAN_RADIUS),
    groundScanDepth: clamp(cfgInt(["flight.ground_scan_depth"], DEF.groundScanDepth), 16, 192),
    hoverAmplitude: cfgNum(["flight.hover_amplitude", "flight.hover_base_amp"], DEF.hoverAmplitude),
    hoverPeriodTicks: clamp(cfgInt(["flight.hover_period_ticks"], DEF.hoverPeriodTicks), 20, 600),
    sideSwayAmplitude: cfgNum(["flight.side_sway_amplitude", "flight.side_sway_amp"], DEF.sideSwayAmplitude),
    idleSwayAmplitude: cfgNum(["flight.idle_sway_amplitude", "flight.idle_sway_amp"], DEF.idleSwayAmplitude),
    idleSwayVerticalAmplitude: cfgNum(
      ["flight.idle_sway_vertical_amplitude", "flight.idle_sway_vertical_amp"],
      DEF.idleSwayVerticalAmplitude,
    ),
    idleSwayPeriodTicks: clamp(cfgInt(["flight.idle_sway_period_ticks"], DEF.idleSwayPeriodTicks), 40, 1200),
    minClearance: cfgNum(["flight.min_clearance"], DEF.minClearance),
    desiredClearance: cfgNum(["flight.desired_clearance"], DEF.desiredClearance),
    desiredClearanceHuge: cfgNum(["flight.desired_clearance_huge"], DEF.desiredClearanceHuge),
    desiredClearanceDevour: cfgNum(["flight.desired_clearance_devour"], DEF.desiredClearanceDevour),
    desiredClearanceCommanded: cfgNum(["flight.desired_clearance_commanded"], DEF.desiredClearanceCommanded),
    liftStrength: cfgNum(["flight.lift_strength", "flight.lift_near"], DEF.liftStrength),
    dropStrength: cfgNum(["flight.drop_strength", "flight.drop_shallow"], DEF.dropStrength),
    nearGroundLift: cfgNum(["flight.near_ground_lift", "flight.lift_mid"], DEF.nearGroundLift),
    nearGroundThreshold: cfgNum(["flight.near_ground_threshold"], DEF.nearGroundThreshold),
    lowCeilingLift: cfgNum(["flight.low_ceiling_lift", "flight.lift_far"], DEF.lowCeilingLift),
    lowCeilingThreshold: cfgNum(["flight.low_ceiling_threshold"], DEF.lowCeilingThreshold),
    aiEnabled: Config.get("flight.ai.enabled", DEF.aiEnabled) !== false,
    aiAggressiveMul: asNum(Config.get("flight.ai.aggressive_mul", DEF.aiAggressiveMul), DEF.aiAggressiveMul),
    aiDefensiveMul: asNum(Config.get("flight.ai.defensive_mul", DEF.aiDefensiveMul), DEF.aiDefensiveMul),
    aiSiegeMul: asNum(Config.get("flight.ai.siege_mul", DEF.aiSiegeMul), DEF.aiSiegeMul),
    maxClimbSpeed: asNum(Config.get("flight.max_climb_speed", DEF.maxClimbSpeed), DEF.maxClimbSpeed),
    maxFallSpeed: asNum(Config.get("flight.max_fall_speed", DEF.maxFallSpeed), DEF.maxFallSpeed),
    impulseDamping: clamp(
      asNum(Config.get("flight.impulse_damping", DEF.impulseDamping), DEF.impulseDamping),
      0.02,
      0.95,
    ),
    minDelta: asNum(Config.get("flight.min_delta", DEF.minDelta), DEF.minDelta),
    idleTeleportEvery: clamp(
      asInt(Config.get("flight.idle_teleport_every", DEF.idleTeleportEvery), DEF.idleTeleportEvery),
      1,
      20,
    ),
    idleVerticalStep: clamp(
      asNum(Config.get("flight.idle_vertical_step", DEF.idleVerticalStep), DEF.idleVerticalStep),
      0,
      1.2,
    ),
    idleHorizontalStep: clamp(
      asNum(Config.get("flight.idle_horizontal_step", DEF.idleHorizontalStep), DEF.idleHorizontalStep),
      0,
      0.12,
    ),
    idleWobbleStep: clamp(
      asNum(Config.get("flight.idle_wobble_step", DEF.idleWobbleStep), DEF.idleWobbleStep),
      0,
      0.08,
    ),
    idleLerp: clamp(asNum(Config.get("flight.idle_lerp", DEF.idleLerp), DEF.idleLerp), 0.02, 0.8),
    emergencyTeleportEnabled:
      Config.get("flight.emergency_teleport.enabled", DEF.emergencyTeleportEnabled) !== false,
    emergencyTeleportDelta: asNum(
      Config.get("flight.emergency_teleport.delta", DEF.emergencyTeleportDelta),
      DEF.emergencyTeleportDelta,
    ),
    emergencyTeleportCooldown: clamp(
      asInt(
        Config.get("flight.emergency_teleport.cooldown", DEF.emergencyTeleportCooldown),
        DEF.emergencyTeleportCooldown,
      ),
      10,
      600,
    ),
  };
  return cfgMemo;
}

function isValidEntity(e) {
  if (!e) return false;
  try {
    const v = e.isValid;
    if (typeof v === "function") return !!v.call(e);
    if (typeof v === "boolean") return v;
  } catch (error) {
    reportCaughtError(
      "systems/StormDynamicFlight",
      'const v=e.isValid; if(typeof v==="function") return !!v.call(e); if(typeof v==="boolean") return v; at source line 133',
      error,
    );
  }
  return true;
}

function compVal(e, id, def = 0) {
  try {
    return e.getComponent(id)?.value ?? def;
  } catch (error) {
    reportCaughtError(
      "systems/StormDynamicFlight",
      "return e.getComponent(id)?.value??def; at source line 138",
      error,
    );
    return def;
  }
}

function hasFamily(e, fam) {
  try {
    return !!e.getComponent("minecraft:type_family")?.hasTypeFamily?.(fam);
  } catch (error) {
    reportCaughtError(
      "systems/StormDynamicFlight",
      'return !!e.getComponent("minecraft:type_family")?.hasTypeFamily?.(fam); at source line 142',
      error,
    );
    return false;
  }
}

function hasTag(e, tag) {
  try {
    return !!e.hasTag?.(tag);
  } catch (error) {
    reportCaughtError("systems/StormDynamicFlight", "return !!e.hasTag?.(tag); at source line 146", error);
    return false;
  }
}

function yawBasis(e) {
  let y = 0;
  try {
    y = e.getRotation?.().y ?? 0;
  } catch (error) {
    reportCaughtError("systems/StormDynamicFlight", "y=e.getRotation?.().y??0; at source line 151", error);
  }
  const r = (y * Math.PI) / 180,
    fx = Math.sin(r),
    fz = Math.cos(r);
  return { fx, fz, sx: -fz, sz: fx };
}

function isSolid(block) {
  const id = block?.typeId;
  return !!id && !AIR_BLOCKS.has(id);
}

function getState(e, tick) {
  let s = states.get(e.id);
  if (s) return s;
  let hash = 0;
  const id = e.id || "";
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  const phaseOffset = Math.abs(hash) % 360;
  s = {
    lastSeenTick: tick,
    nextScanTick: -99999,
    groundY: Math.floor(e.location.y) - 12,
    targetY: e.location.y,
    clearance: 0,
    impulseY: 0,
    emergencyTick: -99999,
    phaseOffset,
    swayX: 0,
    swayY: 0,
    swayZ: 0,
    idleX: 0,
    idleY: 0,
    idleZ: 0,
    wobbleA: hash01(`${e.id}_wobbleA`) * TAU,
    wobbleB: hash01(`${e.id}_wobbleB`) * TAU,
  };
  states.set(e.id, s);
  return s;
}

function detectPhase(e) {
  const type = e.typeId || "";
  if (isCatalystState(e)) return "commanded";
  const skin = compVal(e, "minecraft:skin_id", 0) | 0;
  const variant = compVal(e, "minecraft:variant", 0) | 0;
  const mark = compVal(e, "minecraft:mark_variant", 0) | 0;

  if (skin === 3 || variant >= 16 || hasTag(e, "devour") || hasTag(e, "devour_storm")) return "devour";
  if ((skin === 1 && variant >= 10) || hasTag(e, "huge") || hasTag(e, "huge_storm")) return "huge";
  return "normal";
}

function variantOf(e) {
  try {
    return e.getComponent("minecraft:variant")?.value ?? 0;
  } catch (error) {
    reportCaughtError(
      "systems/StormDynamicFlight",
      'return e.getComponent("minecraft:variant")?.value??0; at source line 203',
      error,
    );
    return 0;
  }
}

function isWitherStormBody(e) {
  if (!isValidEntity(e)) return false;
  if (e.typeId === "decayed:wither_storm") return true;
  if (e.typeId !== "minecraft:ender_dragon") return false;
  return isStormBodyDragon(e);
}

function getClearanceByPhase(phase, c) {
  if (phase === "commanded") return c.desiredClearanceCommanded;
  if (phase === "devour") return c.desiredClearanceDevour;
  if (phase === "huge") return c.desiredClearanceHuge;
  return c.desiredClearance;
}

function getActionMul(e, c) {
  if (!c.aiEnabled) return 1;
  let a = 0;
  try {
    a = asInt(e.getDynamicProperty("q_last_action"), 0);
  } catch (error) {
    reportCaughtError(
      "systems/StormDynamicFlight",
      'a=asInt(e.getDynamicProperty("q_last_action"),0); at source line 223',
      error,
    );
    a = 0;
  }
  if (a === 0) return c.aiAggressiveMul;
  if (a === 1) return c.aiDefensiveMul;
  if (a === 2) return c.aiSiegeMul;
  return 1;
}

function queryGroundY(e, c) {
  const dim = e.dimension,
    loc = e.location;
  if (!dim || !loc) return { found: false, y: Math.floor(loc?.y ?? 0) - 12 };
  const x0 = Math.floor(loc.x),
    z0 = Math.floor(loc.z),
    yTop = Math.floor(loc.y);
  const r2 = c.groundScanRadius * c.groundScanRadius;
  const yMin = Math.max(dim.heightRange?.min ?? -64, yTop - c.groundScanDepth);
  let bestY = yMin,
    found = false;
  for (let i = 0; i < OFFSETS.length; i++) {
    const o = OFFSETS[i];
    if (o.r2 > r2) break;
    for (let y = yTop; y >= yMin; y--) {
      let b;
      try {
        b = dim.getBlock({ x: x0 + o.dx, y, z: z0 + o.dz });
      } catch (error) {
        reportCaughtError(
          "systems/StormDynamicFlight",
          "b=dim.getBlock({x:x0+o.dx,y,z:z0+o.dz}); at source line 242",
          error,
        );
        continue;
      }
      if (!isSolid(b)) continue;
      if (y > bestY) bestY = y;
      found = true;
      break;
    }
  }
  return { found, y: found ? bestY : yTop - 12 };
}

function collectFromCache() {
  const out = [];
  const used = new Set();
  const groups = [cache?.dragons || [], cache?.commandedWithers || []];
  for (let g = 0; g < groups.length; g++)
    for (let i = 0; i < groups[g].length; i++) {
      const e = groups[g][i];
      if (!isValidEntity(e) || used.has(e.id)) continue;
      if (!isWitherStormBody(e) && !isCatalystState(e)) continue;
      out.push(e);
      used.add(e.id);
    }
  return out;
}

function collectFallback(tick, c) {
  if (tick - fallback.tick < c.fallbackRefreshInterval && fallback.list.length) return fallback.list;
  fallback.tick = tick;
  const out = [];
  // Discover loaded dimensions dynamically from players — works with any mod's custom dims
  const seen = new Set();
  const dims = [];
  try {
    for (const p of (countRuntimeOperation("entityQueries"), world.getAllPlayers())) {
      try {
        const d = p.dimension;
        if (d && !seen.has(d.id)) {
          seen.add(d.id);
          dims.push(d);
        }
      } catch (error) {
        reportCaughtError(
          "systems/StormDynamicFlight",
          "const d=p.dimension;if(d&&!seen.has(d.id)){seen.add(d.id);dims.push(d);} at source line 274",
          error,
        );
      }
    }
  } catch (error) {
    reportCaughtError(
      "systems/StormDynamicFlight",
      "for(const p of world.getAllPlayers()){ try{const d=p.dimension;if(d&&!seen.has(d.id)){seen.add(d.id);dims.push(d);}}catch{} } at source line 276",
      error,
    );
  }
  // Fallback if no players yet
  if (!dims.length) {
    for (const id of ["overworld", "nether", "the_end"]) {
      try {
        const d = world.getDimension(id);
        if (d) {
          dims.push(d);
        }
      } catch (error) {
        reportCaughtError(
          "systems/StormDynamicFlight",
          "const d=world.getDimension(id);if(d){dims.push(d);} at source line 280",
          error,
        );
      }
    }
  }
  for (let i = 0; i < dims.length; i++) {
    const dim = dims[i];
    let storms = [];
    try {
      storms = (countRuntimeOperation("entityQueries"), dim.getEntities({ type: "minecraft:ender_dragon" }));
    } catch (error) {
      reportCaughtError("systems/StormDynamicFlight", "query fallback storm dragons", error);
      storms = [];
    }
    for (let j = 0; j < storms.length; j++) {
      const e = storms[j];
      if (!isWitherStormBody(e) && !isCatalystState(e)) continue;
      out.push(e);
    }
  }
  fallback.list = out;
  return out;
}

function collectStorms(tick, c) {
  const fromCache = collectFromCache();
  if (fromCache.length) return fromCache;
  return collectFallback(tick, c);
}

function applyFlight(e, s, c, tick) {
  if (!isValidEntity(e)) return;
  const loc = e.location;
  if (!loc) return;
  if (!isMainStormBody(e) && !isCommandedWitherBody(e) && !isSideStormBody(e)) return;

  if (tick >= s.nextScanTick) {
    const g = queryGroundY(e, c);
    if (g.found) s.groundY = g.y;
    s.nextScanTick = tick + c.terrainScanInterval;
  }

  const phase = detectPhase(e);
  const aiMul = getActionMul(e, c),
    rawMark = phase === "commanded" ? compVal(e, "minecraft:mark_variant", 0) | 0 : -1,
    mark = rawMark >= 101 && rawMark <= 104 ? 10 : rawMark,
    earlyCommanded = phase === "commanded" && mark < 16;
  const clearanceBase = earlyCommanded
    ? Math.min(c.desiredClearanceCommanded, mark <= 10 ? 2.5 : 3.5)
    : getClearanceByPhase(phase, c);
  const normalClearance = earlyCommanded
      ? Math.max(2, clearanceBase)
      : Math.max(c.minClearance, clearanceBase * aiMul),
    targetClearance =
      lerp(normalClearance, Math.min(normalClearance, 12), earlyDestroyerLowFlight(e, tick)) +
      proceduralAttachmentGrowth(e).clearance;
  s.clearance = loc.y - s.groundY;

  const omega = (Math.PI * 2) / c.hoverPeriodTicks;
  const wobble = 1 + Math.sin(tick * 0.027 + s.wobbleA) * 0.2 + Math.sin(tick * 0.011 + s.wobbleB) * 0.1;
  const t = (tick + s.phaseOffset) * wobble;
  const hoverY =
    (Math.sin(t * omega) * 0.64 + Math.sin(t * omega * 2.61 + s.wobbleA) * 0.36) * c.hoverAmplitude * 1.5;

  s.targetY = Math.min(e.dimension.heightRange.max - 16, s.groundY + targetClearance + hoverY);
  const dy = s.targetY - loc.y;
  const clearance = loc.y - s.groundY;
  const hardCeiling = targetClearance * 5;

  let impulse = dy >= 0 ? dy * c.liftStrength : dy * c.dropStrength;

  if (s.clearance < (earlyCommanded ? 2 : c.nearGroundThreshold)) impulse += c.nearGroundLift;
  if (!earlyCommanded && loc.y - s.targetY > c.lowCeilingThreshold) impulse += c.lowCeilingLift;
  if (clearance > hardCeiling) {
    const excess = clearance - hardCeiling;
    impulse -= clamp(excess * 0.012, 0, 0.18);
    s.impulseY = lerp(s.impulseY, clamp(impulse, -c.maxFallSpeed, c.maxClimbSpeed), 0.18);
  }

  const maxUp = Math.max(0.001, c.maxClimbSpeed);
  const maxDown = Math.max(0.001, c.maxFallSpeed);
  impulse = clamp(impulse, -maxDown, maxUp);
  s.impulseY += (impulse - s.impulseY) * c.impulseDamping;
  s.impulseY = clamp(s.impulseY, -maxDown, maxUp);

  const swayT = ((tick + s.phaseOffset) / Math.max(1, c.idleSwayPeriodTicks)) * TAU;
  const swayX =
    (Math.sin(swayT + s.phaseOffset * 0.17) * 0.54 + Math.sin(swayT * 1.93 + s.wobbleA) * 0.46) *
    c.idleSwayAmplitude *
    1.5;
  const swayZ =
    (Math.cos(swayT * 1.13 + s.phaseOffset * 0.31) * 0.5 + Math.sin(swayT * 2.47 + s.wobbleB) * 0.5) *
    c.idleSwayAmplitude *
    1.5;
  const swayY =
    (Math.sin(swayT * 2.31 + s.phaseOffset * 0.23) * 0.58 + Math.cos(swayT * 2.89 + s.wobbleA) * 0.42) *
    c.idleSwayVerticalAmplitude *
    1.5;
  s.swayX = lerp(s.swayX, swayX, 0.09);
  s.swayY = lerp(s.swayY, swayY, 0.09);
  s.swayZ = lerp(s.swayZ, swayZ, 0.09);
  s.debug = {
    groundY: s.groundY,
    targetY: s.targetY,
    clearance: s.clearance,
    actualClearance: s.clearance,
    phase,
    profile: "sampled",
    aiMul,
    emergency: false,
    sampled: true,
  };
  applyIdleTeleport(e, s, c, tick, phase);
  return {
    groundY: s.groundY,
    targetY: s.targetY,
    clearance: s.clearance,
    actualClearance: s.clearance,
    phase,
    profile: "sampled",
    aiMul,
    emergency: false,
    climbSpeed: c.maxClimbSpeed,
    fallSpeed: c.maxFallSpeed,
    swayX: s.swayX,
    swayY: s.swayY,
    swayZ: s.swayZ,
  };
}

function applyIdleTeleport(e, s, c, tick, phase) {
  if (tick % c.idleTeleportEvery !== 0) return;
  if (!claimStormMotionOwner(e, STORM_MOTION_OWNER.DYNAMIC, tick)) return;
  const loc = e.location,
    rot = e.getRotation?.() ?? { x: 0, y: 0 };
  const variant = variantOf(e);
  const horizontal = e.typeId === "minecraft:ender_dragon" && variant >= 10 && variant < 16;
  const big = phase === "huge" ? 1.18 : phase === "devour" ? 1.35 : phase === "commanded" ? 0.72 : 1;
  const t = tick + s.phaseOffset;
  const yWave = Math.sin(t * 0.018 + s.wobbleA) * 0.62 + Math.sin(t * 0.007 + s.wobbleB) * 0.38;
  const xWave = horizontal
    ? Math.sin(t * 0.011 + s.wobbleB) * 0.7 + Math.cos(t * 0.004 + s.wobbleA) * 0.3
    : 0;
  const zWave = horizontal
    ? Math.cos(t * 0.01 + s.wobbleA) * 0.64 + Math.sin(t * 0.005 + s.wobbleB) * 0.36
    : 0;
  const wobX =
    (Math.sin(t * 0.043 + s.wobbleA) * 0.5 + Math.sin(t * 0.019 + s.wobbleB) * 0.5) * c.idleWobbleStep;
  const wobZ =
    (Math.cos(t * 0.039 + s.wobbleB) * 0.5 + Math.cos(t * 0.017 + s.wobbleA) * 0.5) * c.idleWobbleStep;
  const targetX = (xWave * c.idleHorizontalStep + wobX) * big;
  const targetY = yWave * c.idleVerticalStep * big * 1.15;
  const targetZ = (zWave * c.idleHorizontalStep + wobZ) * big;
  s.idleX = lerp(s.idleX, targetX, c.idleLerp);
  s.idleY = lerp(s.idleY, targetY, c.idleLerp);
  s.idleZ = lerp(s.idleZ, targetZ, c.idleLerp);
  if (Math.abs(s.idleX) + Math.abs(s.idleY) + Math.abs(s.idleZ) < 0.001) return;
  try {
    e.teleport(
      { x: loc.x + s.idleX, y: loc.y + s.idleY, z: loc.z + s.idleZ },
      { rotation: { x: rot.x, y: rot.y }, keepVelocity: false, checkForBlocks: false },
    );
  } catch (error) {
    reportCaughtError(
      "systems/StormDynamicFlight",
      "e.teleport({x:loc.x+s.idleX,y:loc.y+s.idleY,z:loc.z+s.idleZ},{rotation:{x:rot.x,y:rot.y},keepVelocity:false,checkForBlocks:false}); at source line 382",
      error,
    );
  }
}

function cleanupStates(tick, c, seen) {
  if (tick % c.cleanupInterval !== 0 && states.size < 320) return;
  for (const [id, st] of states) {
    if (seen.has(id)) continue;
    if (tick - st.lastSeenTick < Math.max(c.cleanupInterval, 80)) continue;
    states.delete(id);
  }
}

scheduleInterval(
  "systems/StormDynamicFlight",
  "gameplay",
  () => {
    const c = readCfg();
    if (!c.enabled) return;
    const tick = system.currentTick;
    if (tick % c.tickInterval !== 0) return;

    const storms = collectStorms(tick, c);
    if (!storms.length) {
      cleanupStates(tick, c, new Set());
      return;
    }

    const seen = new Set();
    for (let i = 0; i < storms.length; i++) {
      const e = storms[i];
      if (!isValidEntity(e)) continue;
      if (stormCatalystDestination(e)) continue;
      const id = e.id;
      seen.add(id);
      const st = getState(e, tick);
      st.lastSeenTick = tick;
      try {
        applyFlight(e, st, c, tick);
      } catch (error) {
        reportCaughtError(
          "systems/StormDynamicFlight",
          "applyFlight(e,st,c,tick); at source line 414",
          error,
        );
      }
    }

    cleanupStates(tick, c, seen);
  },
  1,
);
onStormReloadCleanup((ids) => {
  for (const id of ids) states.delete(id);
});

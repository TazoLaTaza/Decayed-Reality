import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { isStormBodyDragon,isCatalystState,isActiveStormBody } from "../core/stormIdentity.js";
import { ensureStormBodyHeads } from "../storm_head/commandedHeads.js";
import { registerStormFeeder } from "../storm_head/absorption.js";
import { setDeclaredProperty } from "../core/entityProperties.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { system,world } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { clusterAbsorptionTarget,STORM_CLUSTER_ABSORPTION,SEVERED_CLUSTER_ABSORPTION } from "../clusters/clusterConfig.js";
import { cache } from "../clusters/cache.js";
import { consumeClusterGroup, getClusterPullOwner, isClusterPullable } from "../clusters/clusterData.js";
import { isActiveMainStorm,isActiveClusterConsumer,isSeveredClusterConsumer } from "../clusters/clusterUtils.js";
import { addProceduralGrowth, getProceduralState, resetProceduralGrowth,isProceduralGrowthHeld } from "../procedural/index.js";
import { sbGet, sbSet } from "./WitherStormTick_utils.js";
import { getTickingConfig } from "./TickingConfig.js";
import { Config } from "../customComponents/config.js";

export type EvolutionStage = readonly [limit: number, event: string];
type ProceduralPhase = "destroyer" | "devour";
const slowerStages = (stages: readonly EvolutionStage[]): readonly EvolutionStage[] =>
  stages.map(([points, event]) => [points * 4, event]);

const O_DG = "ws_dg",
  O_DV = "ws_dv",
  O_VG = "ws_vg",
  O_VV = "ws_vv",
  O_DL = "ws_dl",
  O_PS = "ws_ps",
  O_PE = "ws_pe";
const PROCEDURAL_FORM_DP = "decayed:procedural_form";
const PACING = "decayed:evolution_pacing_v1";
const migrateGrowthPacing = (storm: Entity): void => {
  const saved = storm.getDynamicProperty(PACING);
  if (saved === true) return;
  const points =
    typeof saved === "string"
      ? JSON.parse(saved)
      : [sbGet(storm, O_DG), sbGet(storm, O_VG)].map((value) => Math.min(2147483647, Math.max(0, value) * 4));
  if (
    !Array.isArray(points) ||
    points.length !== 2 ||
    !points.every((value) => Number.isInteger(value) && value >= 0 && value <= 2147483647)
  )
    throw new Error("Invalid saved Storm growth pacing; progress preserved.");
  if (typeof saved !== "string") storm.setDynamicProperty(PACING, JSON.stringify(points));
  sbSet(storm, O_DG, points[0]);
  sbSet(storm, O_VG, points[1]);
  storm.setDynamicProperty(PACING, true);
};
const DRAGON_STAGES: readonly EvolutionStage[] = slowerStages([
  [1662, "decayed:phase4.1"],
  [2646, "decayed:phase4.2"],
  [3718, "decayed:phase4.3"],
  [4390, "decayed:phase4.4"],
  [5750, "decayed:phase4.5"],
  [6520, "decayed:phase5"],
  [7558, "decayed:phase5.1"],
  [8574, "decayed:phase5.2"],
  [9838, "decayed:phase5.3"],
  [10696, "decayed:phase5.4"],
  [12304, "decayed:phase5.5"],
  [14000, "decayed:procedural_evolve_on"],
  [15000, "devour:debris_vortex_level1"],
  [15500, "devour:debris_vortex_level2"],
  [16000, "devour:debris_vortex_level3"],
  [17000, "devour:debris_vortex_level4"],
  [18000, "devour:debris_vortex_level5"],
]);
const DEVOUR_STAGES: readonly EvolutionStage[] = slowerStages([
  [1120, "decayed:devour_phase2"],
  [2880, "decayed:devour_phase3"],
  [3840, "decayed:devour_phase4"],
  [5600, "decayed:devour_phase5"],
  [6400, "decayed:devour_phase6"],
  [8480, "decayed:devour_phase7"],
  [10000, "decayed:procedural_evolve_on"],
]);
const PROCEDURAL_UNLOCK: Record<ProceduralPhase, number> = { destroyer: 56000, devour: 40000 };
const DESTROYER_VARIANTS: Record<number, string> = {
  1: "decayed:phase4",
  2: "decayed:phase4.1",
  3: "decayed:phase4.2",
  4: "decayed:phase4.3",
  5: "decayed:phase4.4",
  6: "decayed:phase4.5",
  7: "decayed:phase5",
  8: "decayed:phase5.1",
  9: "decayed:phase5.2",
  10: "decayed:phase5.3",
  11: "decayed:phase5.4",
  12: "decayed:phase5.5",
};
const DEVOUR_VARIANTS: Record<number, string> = {
  16: "decayed:devour_phase1",
  17: "decayed:devour_phase2",
  18: "decayed:devour_phase3",
  19: "decayed:devour_phase4",
  20: "decayed:devour_phase5",
  21: "decayed:devour_phase6",
  22: "decayed:devour_phase7",
};
const VORTEX_PERCENTAGES = [0.1, 0.2, 0.3, 0.4, 0.5] as const;
const VORTEX_EVENTS = [
  "devour:debris_vortex_level1",
  "devour:debris_vortex_level2",
  "devour:debris_vortex_level3",
  "devour:debris_vortex_level4",
  "devour:debris_vortex_level5",
] as const;
const passiveNext = new Map<string, number>();
const growthCarry = new Map<string, number>();

const valid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      "return !!entity?.isValid at source line 24",
      error,
    );
    return false;
  }
};
const hasTag = (entity: Entity, tag: string): boolean => {
  try {
    return entity.hasTag(tag);
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      "return entity.hasTag(tag) at source line 26",
      error,
    );
    return false;
  }
};
const skin = (entity: Entity): number => {
  try {
    return Number(entity.getComponent("minecraft:skin_id")?.value ?? 0);
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      'return Number(entity.getComponent("minecraft:skin_id")?.value??0) at source line 27',
      error,
    );
    return 0;
  }
};
const variant = (entity: Entity): number => {
  try {
    return Number(
      entity.getComponent("minecraft:variant")?.value ??
        entity.getComponent("minecraft:mark_variant")?.value ??
        0,
    );
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      'return Number(entity.getComponent("minecraft:variant")?.value??entity.getComponent("minecraft:mark_variant")?.value??0) at source line 28',
      error,
    );
    return 0;
  }
};
const stringProperty = (entity: Entity, id: string): string => {
  try {
    const value = entity.getProperty(id);
    return typeof value === "string" ? value : "";
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      'const value=entity.getProperty(id);return typeof value==="string"?value:"" at source line 29',
      error,
    );
    return "";
  }
};
const dynamicString = (entity: Entity, id: string): string => {
  try {
    const value = (countRuntimeOperation("dynamicReads"), entity.getDynamicProperty(id));
    return typeof value === "string" ? value : "";
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      'const value=entity.getDynamicProperty(id);return typeof value==="string"?value:"" at source line 30',
      error,
    );
    return "";
  }
};
const setDynamicString = (entity: Entity, id: string, value: string): void => {
  try {
    (countRuntimeOperation("dynamicWrites"), entity.setDynamicProperty(id, value));
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      "entity.setDynamicProperty(id,value) at source line 31",
      error,
    );
  }
};
const setProperty = (entity: Entity, id: string, value: boolean): void => {
  try {
    setDeclaredProperty(entity, id, value);
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      "entity.setProperty(id,value as never) at source line 32",
      error,
    );
  }
};
const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const distSq = (a: Vector3, b: Vector3): number => {
  const x = a.x - b.x,
    y = a.y - b.y,
    z = a.z - b.z;
  return x * x + y * y + z * z;
};

const fire = (entity: Entity, event: string): void => {
  if (event === "decayed:procedural_evolve_on") sbSet(entity, O_PE, 1);
  else if (event === "decayed:procedural_evolve_off") sbSet(entity, O_PE, 0);
  try {
    entity.triggerEvent(event);
    return;
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      "entity.triggerEvent(event);return at source line 39",
      error,
    );
  }
  try {
    entity.runCommand(`event entity @s ${event}`);
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      "entity.runCommand(`event entity @s ${event}`) at source line 40",
      error,
    );
  }
};
const limitForEvent = (table: readonly EvolutionStage[], event: string | undefined): number => {
  if (!event) return 0;
  let best = 0;
  for (const [limit, id] of table) if (id === event && limit > best) best = limit;
  return best;
};
const indexFromGrowth = (table: readonly EvolutionStage[], growth: number): number => {
  let index = -1;
  for (let i = 0; i < table.length; i++) {
    if (growth >= table[i][0]) index = i;
    else break;
  }
  return index;
};
const triggerBetween = (entity: Entity, table: readonly EvolutionStage[], from: number, to: number): void => {
  for (let i = from + 1; i <= to; i++) fire(entity, table[i][1]);
};
const majorForm = (currentSkin: number): ProceduralPhase | undefined =>
  currentSkin === 1 ? "destroyer" : currentSkin === 3 ? "devour" : undefined;

const syncProceduralForm = (storm: Entity, currentSkin = skin(storm)): void => {
  const current = majorForm(currentSkin);
  if (!current) return;
  const previous = dynamicString(storm, PROCEDURAL_FORM_DP) as ProceduralPhase | "";
  if (!previous) {
    setDynamicString(storm, PROCEDURAL_FORM_DP, current);
    return;
  }
  if (previous === current) return;
  resetProceduralGrowth(storm);
  setDynamicString(storm, PROCEDURAL_FORM_DP, current);
};

const proceduralPhase = (
  storm: Entity,
  currentSkin = skin(storm),
  currentVariant = variant(storm),
): ProceduralPhase | undefined => {
  const cycle = stringProperty(storm, "decayed:storm_cycles"),
    phase = stringProperty(storm, "decayed:storm_phases");
  if (currentSkin === 1 && currentVariant === 12 && cycle === "destroyer" && phase === "phase5_5")
    return "destroyer";
  if (currentSkin === 3 && currentVariant === 22 && cycle === "devour" && phase === "phase_devour")
    return "devour";
  return undefined;
};

export const syncProceduralEvolutionState = (storm: Entity): void => {
  if (
    !valid(storm) ||
    !isStormBodyDragon(storm) ||
    isCatalystState(storm) ||
    storm.getProperty("decayed:proc_active") === undefined
  )
    return;
  migrateGrowthPacing(storm);
  const currentSkin = skin(storm),
    currentVariant = variant(storm);
  syncProceduralForm(storm, currentSkin);
  const mode = proceduralPhase(storm, currentSkin, currentVariant),
    eventActive = sbGet(storm, O_PE) !== 0 || hasTag(storm, "infinite_growth");
  if (!mode) {
    setProperty(storm, "decayed:proc_active", false);
    if (eventActive) fire(storm, "decayed:procedural_evolve_off");
    return;
  }
  const naturalGrowth = mode === "destroyer" ? sbGet(storm, O_DG) : sbGet(storm, O_VG),
    manualGrowth = getProceduralState(storm).level;
  const shouldBeActive = naturalGrowth >= PROCEDURAL_UNLOCK[mode] || manualGrowth > 0;
  setProperty(storm, "decayed:proc_active", shouldBeActive);
  if (shouldBeActive && !eventActive) fire(storm, "decayed:procedural_evolve_on");
  else if (!shouldBeActive && eventActive) fire(storm, "decayed:procedural_evolve_off");
};

const snapOnVariantChange = (storm: Entity): void => {
  if (!valid(storm)) return;
  migrateGrowthPacing(storm);
  const currentSkin = skin(storm),
    currentVariant = variant(storm);
  syncProceduralEvolutionState(storm);
  if (!isActiveMainStorm(storm)) return;
  const variantKey = currentSkin === 1 ? O_DV : currentSkin === 3 ? O_VV : undefined,
    pending =
      (countRuntimeOperation("dynamicReads"), storm.getDynamicProperty("decayed:natural_evolution_variant"));
  if (variantKey && pending === currentVariant) {
    sbSet(storm, variantKey, currentVariant);
    (countRuntimeOperation("dynamicWrites"), storm.setDynamicProperty("decayed:natural_evolution_variant"));
    return;
  }
  if (variantKey && typeof pending === "number" && currentVariant !== sbGet(storm, variantKey))
    (countRuntimeOperation("dynamicWrites"), storm.setDynamicProperty("decayed:natural_evolution_variant"));
  if (currentSkin === 1) {
    const previous = sbGet(storm, O_DV);
    if (currentVariant === previous) return;
    sbSet(storm, O_DV, currentVariant);
    sbSet(storm, O_DG, limitForEvent(DRAGON_STAGES, DESTROYER_VARIANTS[currentVariant]));
    syncProceduralEvolutionState(storm);
    return;
  }
  if (currentSkin === 3) {
    const previous = sbGet(storm, O_VV);
    if (currentVariant === previous) return;
    sbSet(storm, O_VV, currentVariant);
    sbSet(storm, O_VG, limitForEvent(DEVOUR_STAGES, DEVOUR_VARIANTS[currentVariant]));
    syncProceduralEvolutionState(storm);
  }
};

const applyGrowth = (storm: Entity, amount: number): number => {
  if (amount <= 0 || isProceduralGrowthHeld(storm)) return 0;
  try {
    (countRuntimeOperation("dynamicWrites"), storm.setDynamicProperty("last_fed_tick", system.currentTick));
  } catch (error) {
    reportCaughtError("ticking/WitherStormTick_evolution", "record feeding time", error);
  }
  const raw = Number(Config.get("evolution.growth_multiplier", 1)),
    multiplier = Number.isFinite(raw) ? Math.max(0.25, Math.min(3, raw)) : 1,
    total = amount * multiplier + (growthCarry.get(storm.id) ?? 0);
  amount = Math.floor(total);
  growthCarry.set(storm.id, total - amount);
  if (amount <= 0) return 0;
  const currentSkin = skin(storm),
    key = currentSkin === 1 ? O_DG : currentSkin === 3 ? O_VG : undefined,
    table = currentSkin === 1 ? DRAGON_STAGES : currentSkin === 3 ? DEVOUR_STAGES : undefined;
  if (!key || !table) return 0;
  const previous = sbGet(storm, key),
    next = previous + amount;
  sbSet(storm, key, next);
  const from = indexFromGrowth(table, previous),
    to = indexFromGrowth(table, next);
  if (to > from) {
    const variants = currentSkin === 1 ? DESTROYER_VARIANTS : DEVOUR_VARIANTS,
      expected = Object.entries(variants)
        .filter(([, event]) => table.slice(from + 1, to + 1).some(([, id]) => id === event))
        .pop()?.[0];
    if (expected !== undefined && Number(expected) !== variant(storm))
      (countRuntimeOperation("dynamicWrites"),
        storm.setDynamicProperty("decayed:natural_evolution_variant", Number(expected)));
    triggerBetween(storm, table, from, to);
  }
  syncProceduralEvolutionState(storm);
  return amount;
};

export const stormGrowthRecipient = (consumer: Entity): Entity | undefined => {
  if (
    !valid(consumer) ||
    !isActiveClusterConsumer(consumer) ||
    consumer.getComponent("minecraft:is_chested") ||
    Number(consumer.getProperty("decayed:death") ?? 0) > 0
  )
    return;
  if (!isSeveredClusterConsumer(consumer)) return consumer;
  const id = dynamicString(consumer, "decayed:revive_owner"),
    owner = id ? world.getEntity(id) : undefined;
  return valid(owner) &&
    isActiveMainStorm(owner) &&
    skin(owner) === 3 &&
    owner.getProperty("decayed:storm_phases") === "phase_devour" &&
    Number(owner.getProperty("decayed:death") ?? 0) === 0 &&
    owner.dimension.id === consumer.dimension.id &&
    !owner.getComponent("minecraft:is_chested")
    ? owner
    : undefined;
};
const clusterCredits = new Map<
  string,
  { consumer: string; recipient: string; points: number; tick: number }
>();
export const clusterGrowthDiagnostics = () => [...clusterCredits.values()];
export const getAbsorbCenter = clusterAbsorptionTarget;
export const awardStormEvolutionPoints = (storm: Entity, amount: number): number => {
  if (
    !valid(storm) ||
    !isActiveMainStorm(storm) ||
    ![1, 3].includes(skin(storm)) ||
    !Number.isFinite(amount) ||
    amount <= 0
  )
    return 0;
  snapOnVariantChange(storm);
  const key = skin(storm) === 3 ? O_VG : O_DG,
    before = sbGet(storm, key),
    points = applyGrowth(storm, Math.floor(amount));
  addProceduralGrowth(storm, points);
  return Math.max(0, sbGet(storm, key) - before);
};
export const getAbsorbRadius = (storm?: Entity): number =>
  isSeveredClusterConsumer(storm) ? SEVERED_CLUSTER_ABSORPTION.radius : STORM_CLUSTER_ABSORPTION.radius;

const consumeCursors = new Map<string, number>();
export const consumeClustersForMainStorm = (storms: readonly Entity[]): void => {
  storms = [
    ...new Map(
      [...storms, ...(cache.vortexSources ?? []).filter(isSeveredClusterConsumer)].map((storm) => [
        storm.id,
        storm,
      ]),
    ).values(),
  ];
  const active = new Set(storms.map((storm) => storm.id));
  for (const id of consumeCursors.keys()) if (!active.has(id)) consumeCursors.delete(id);
  if (!storms.length || !cache.shakingClusters?.length) return;
  const consumed = new Set<string>();
  for (const storm of storms) {
    if (!isActiveClusterConsumer(storm)) continue;
    const recipient = stormGrowthRecipient(storm);
    if (!recipient) continue;
    snapOnVariantChange(recipient);
    const center = getAbsorbCenter(storm),
      radius = getAbsorbRadius(storm),
      radiusSq = radius * radius;
    if (!storm.dimension.isChunkLoaded(center)) continue;
    let consumeCursor = consumeCursors.get(storm.id) ?? 0;
    for (let i = 0, n = Math.min(96, cache.shakingClusters.length); i < n; i++) {
      const cluster = cache.shakingClusters[consumeCursor++ % cache.shakingClusters.length];
      if (
        !valid(cluster) ||
        consumed.has(cluster.id) ||
        cluster.dimension.id !== storm.dimension.id ||
        !isClusterPullable(cluster) ||
        distSq(cluster.location, center) > radiusSq
      )
        continue;
      const owner = getClusterPullOwner(cluster);
      if (owner.mode === "beam" || (owner.sourceId && owner.sourceId !== storm.id)) continue;
      if (cluster.getDynamicProperty("decayed:terrain_impact") !== undefined) continue;
      consumed.add(cluster.id);
      const represented = consumeClusterGroup(cluster);
      if (!represented) continue;
      awardStormEvolutionPoints(recipient, represented);
      if (clusterCredits.size >= 16 && !clusterCredits.has(storm.id))
        clusterCredits.delete(clusterCredits.keys().next().value!);
      const previous = clusterCredits.get(storm.id);
      clusterCredits.set(storm.id, {
        consumer: storm.id,
        recipient: recipient.id,
        points: (previous?.recipient === recipient.id ? previous.points : 0) + represented,
        tick: system.currentTick,
      });
    }
    consumeCursors.set(storm.id, consumeCursor % cache.shakingClusters.length);
  }
};

export const passiveEvolutionTick = (storm: Entity, tick = system.currentTick): void => {
  if (!isActiveMainStorm(storm)) return;
  snapOnVariantChange(storm);
  const currentSkin = skin(storm);
  if (currentSkin !== 1 && currentSkin !== 3) return;
  const next = passiveNext.get(storm.id) ?? tick + getTickingConfig().passiveEvolutionInterval;
  if (tick < next) {
    passiveNext.set(storm.id, next);
    return;
  }
  passiveNext.set(storm.id, tick + getTickingConfig().passiveEvolutionInterval);
  applyGrowth(storm, 2);
};

export const tickDevourDamageVortex= (storm: Entity): void => {
  if (!isActiveMainStorm(storm) || storm.getComponent("minecraft:is_chested")) return;
  const currentSkin = skin(storm),
    previousSkin = sbGet(storm, O_PS);
  if (previousSkin !== currentSkin) {
    sbSet(storm, O_PS, currentSkin);
    sbSet(storm, O_DL, 0);
  }
  let health;
  try {
    health = storm.getComponent("minecraft:health");
  } catch (error) {
    reportCaughtError(
      "ticking/WitherStormTick_evolution",
      'health=storm.getComponent("minecraft:health") at source line 160',
      error,
    );
    return;
  }
  if (!health) return;
  const current = Number(health.currentValue ?? 0),
    maximum = Number(health.effectiveMax ?? health.defaultValue ?? 1000) || 1000;
  const damage = clamp01(1 - current / maximum);
  let level = sbGet(storm, O_DL) | 0;
  while (level < 5 && damage >= VORTEX_PERCENTAGES[level]) {
    level++;
    sbSet(storm, O_DL, level);
    try {
      storm.addTag(`vortex:l${level}`);
    } catch (error) {
      reportCaughtError(
        "ticking/WitherStormTick_evolution",
        "storm.addTag(`vortex:l${level}`) at source line 168",
        error,
      );
    }
    fire(storm, VORTEX_EVENTS[level - 1]);
  }
};

export const feedStorm= (storm: Entity, amount = 1): void => {
  if (!isActiveStormBody(storm)) return;
  if (isSeveredClusterConsumer(storm)) {
    const recipient = stormGrowthRecipient(storm);
    if (recipient) awardStormEvolutionPoints(recipient, amount);
    return;
  }
  snapOnVariantChange(storm);
  applyGrowth(storm, Math.max(1, Math.floor(amount)));
};

export const cleanupEvolutionState = (activeStormIds: Set<string>): void => {
  for (const id of [...passiveNext.keys()]) if (!activeStormIds.has(id)) passiveNext.delete(id);
  for (const id of growthCarry.keys()) if (!activeStormIds.has(id)) growthCarry.delete(id);
};

export const setDragonStage = (storm: Entity, form: ProceduralPhase, stage: string): void => {
  if (!isStormBodyDragon(storm) || isCatalystState(storm)) throw new Error("Expected a later storm body.");
  migrateGrowthPacing(storm);
  const variants = form === "destroyer" ? DESTROYER_VARIANTS : DEVOUR_VARIANTS,
    table = form === "destroyer" ? DRAGON_STAGES : DEVOUR_STAGES;
  const event = "decayed:" + (form === "destroyer" ? "phase" : "devour_phase") + stage,
    entry = Object.entries(variants).find(([, id]) => id === event);
  if (!entry)
    throw new Error(
      form === "destroyer"
        ? "Destroyer phase must be 4, 4.1-4.5, 5, or 5.1-5.5."
        : "Devour phase must be an integer from 1 to 7.",
    );
  (countRuntimeOperation("dynamicWrites"), storm.setDynamicProperty("decayed:natural_evolution_variant"));
  storm.triggerEvent("decayed:admin_phase_reset");
  storm.triggerEvent(form === "devour" && stage === "1" ? "decayed:devour_phase1_no_commands" : event);
  for (const tag of ["big", "devour", "splitted", "s_l", "s_r", "infinite_growth"])
    if (storm.hasTag(tag)) storm.removeTag(tag);
  if (form === "devour") {
    storm.addTag("splitted");
    storm.addTag("big");
  } else if (Number(stage) >= 5) storm.addTag("big");
  resetProceduralGrowth(storm);
  setDynamicString(storm, PROCEDURAL_FORM_DP, form);
  sbSet(storm, form === "destroyer" ? O_DG : O_VG, limitForEvent(table, event));
  sbSet(storm, form === "destroyer" ? O_DV : O_VV, Number(entry[0]));
  sbSet(storm, O_PE, 0);
  sbSet(storm, O_DL, 0);
  sbSet(storm, O_PS, form === "destroyer" ? 1 : 3);
  passiveNext.set(storm.id, system.currentTick + getTickingConfig().passiveEvolutionInterval);
  ensureStormBodyHeads(storm);
};
export const nextDragonStage = (storm: Entity): { form: ProceduralPhase; stage: string } | undefined => {
  const form = skin(storm) === 3 ? "devour" : "destroyer",
    table = form === "destroyer" ? DESTROYER_VARIANTS : DEVOUR_VARIANTS,
    next = table[variant(storm) + 1];
  return next
    ? { form, stage: next.replace(form === "destroyer" ? "decayed:phase" : "decayed:devour_phase", "") }
    : undefined;
};

registerStormFeeder("minecraft:ender_dragon", feedStorm);
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    passiveNext.delete(id);
    growthCarry.delete(id);
    consumeCursors.delete(id);
  }
  for (const [key, credit] of clusterCredits)
    if (ids.has(credit.consumer) || ids.has(credit.recipient)) clusterCredits.delete(key);
});

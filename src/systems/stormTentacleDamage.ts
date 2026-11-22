import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { system,world } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { Config } from "../customComponents/config.js";
import { STORM_GIANT_RIGS } from "./stormGiantRigData.js";
import { giantDamageStage } from "./stormGiantRig.js";
const records = new Map<
  string,
  { storm: Entity; hits: number[]; reaction: number[]; last: number[]; preview: (number | undefined)[] }
>();
const property = "decayed:tentacle_hurt",
  stages = STORM_GIANT_RIGS.map((r) =>
    Object.keys(r.damage)
      .map(Number)
      .sort((a, b) => a - b),
  );
export const TENTACLE_DAMAGE_METRICS = {
  hits: 0,
  duplicates: 0,
  writes: 0,
  hitboxMs: 0,
  hitMs: 0,
  stateMs: 0,
  syncMs: 0,
};
const record = (storm: Entity) => {
  let r = records.get(storm.id);
  if (r) {
    r.storm = storm;
    return r;
  }
  let hits: number[] = [];
  try {
    const saved = (countRuntimeOperation("dynamicReads"), storm.getDynamicProperty(property));
    if (typeof saved === "string") {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) hits = parsed;
    }
  } catch {}
  r = {
    storm,
    hits: Array.from({ length: 8 }, (_, i) =>
      Number.isInteger(hits[i]) && hits[i] >= 0 ? Math.min(10000, hits[i]) : 0,
    ),
    reaction: Array(8).fill(0),
    last: Array(8).fill(-1),
    preview: Array(8).fill(undefined),
  };
  records.set(storm.id, r);
  return r;
};
export const tentacleHitsPerTier = () =>
  Math.max(1, Math.min(100, Math.floor(Config.get<number>("tentacles.damage.hits_per_tier", 10)) || 10));
export const readTentacleDamage = (storm: Entity, owner: number) => {
  const r = record(storm),
    tier =
      r.preview[owner] ?? Math.min(stages[owner].length, Math.floor(r.hits[owner] / tentacleHitsPerTier())),
    local = tier ? stages[owner][tier - 1] : 0,
    global = giantDamageStage(storm.getComponent("minecraft:health")?.currentValue ?? 0);
  return {
    hits: r.hits[owner],
    tier,
    local,
    global,
    effective: Math.max(local, global),
    reaction: Math.max(0, r.reaction[owner] - system.currentTick),
  };
};
export const hurtTentacle = (storm: Entity, owner: number) => {
  const at = Date.now(),
    r = record(storm);
  if (r.last[owner] === system.currentTick) {
    TENTACLE_DAMAGE_METRICS.duplicates++;
    return false;
  }
  r.last[owner] = system.currentTick;
  r.hits[owner] = Math.min(10000, r.hits[owner] + 1);
  if (r.reaction[owner] <= system.currentTick) r.reaction[owner] = system.currentTick + 85;
  (countRuntimeOperation("dynamicWrites"), storm.setDynamicProperty(property, JSON.stringify(r.hits)));
  TENTACLE_DAMAGE_METRICS.writes++;
  TENTACLE_DAMAGE_METRICS.hits++;
  TENTACLE_DAMAGE_METRICS.hitMs += Date.now() - at;
  return true;
};
export const previewTentacleDamage = (storm: Entity, owner: number, tier: number | undefined) => {
  record(storm).preview[owner] =
    tier === undefined ? undefined : Math.max(0, Math.min(stages[owner].length, Math.floor(tier)));
};
export const reactTentacle = (storm: Entity, owner: number) => {
  const r = record(storm);
  if (r.reaction[owner] <= system.currentTick) r.reaction[owner] = system.currentTick + 85;
};
export const syncTentaclePresentation = (
  storm: Entity,
  holding: readonly boolean[],
  smacking: readonly boolean[],
  extending: readonly boolean[] = [],
) => {
  const at = Date.now(),
    r = record(storm);
  let damage = 0,
    flags = 0;
  for (let i = 0; i < 8; i++) {
    const d = readTentacleDamage(storm, i);
    damage += d.tier * 2 ** (i * 3);
    if (i < 6 && holding[i]) flags += 2 ** i;
    if (d.reaction > 0) flags += 2 ** (6 + i);
    if (smacking[i]) flags += 2 ** (14 + i);
  }
  // Body-only payloads; skin-10 heads retain their shot counter and literal scale.
  TENTACLE_DAMAGE_METRICS.stateMs += Date.now() - at;
  const extension = extending.slice(0, 6).reduce((bits, on, i) => bits + (on ? 2 ** i : 0), 0);
  for (const [key, value] of [
    ["decayed:tentacle_attack", extension],
    ["decayed:head_skull_shot", damage],
    ["decayed:head_scale", 1 + flags / 4194304],
  ] as const)
    if (storm.getProperty(key) !== value) {
      (countRuntimeOperation("propertyWrites"), storm.setProperty(key, value));
      TENTACLE_DAMAGE_METRICS.writes++;
    }
  TENTACLE_DAMAGE_METRICS.syncMs += Date.now() - at;
  for (const [id, state] of records) if (!state.storm.isValid) records.delete(id);
};
world.afterEvents.entityRemove.subscribe(
  profileCallback("systems/stormTentacleDamage/event:EntityRemoveAfterEventSignal", ({ removedEntityId }) =>
    records.delete(removedEntityId),
  ),
);
onStormReloadCleanup((ids) => {
  for (const id of ids) records.delete(id);
});

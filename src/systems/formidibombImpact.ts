import {EntityDamageCause,world,system} from "@minecraft/server";
import type {Entity} from "@minecraft/server";
import {Config} from "../customComponents/config.js";
import {getProceduralState,setProceduralGrowthState} from "../procedural/index.js";
import {gameplayTick} from "../core/GameplayClock.js";
import {isStormHostDragon,isCatalystState} from "../core/stormIdentity.js";
import {onStormReloadResume} from "../core/stormReloadGuard.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {profileCallback,countRuntimeOperation} from "../core/RuntimePerformance.js";
const STORE = "decayed:formidibomb_hit_v1",
  IMPACT = "decayed:formidibomb_impact_v1",
  EXPLOSION = "decayed:formidi_explosion",
  PRIMED = "decayed:primed_formidibomb";
type Weakened = {
  id: string;
  kind: "weaken";
  applied: boolean;
  state: { level: number; scaleX: number; scaleY: number; scaleZ: number; active: boolean };
  health: number;
  hits: number;
  until: number;
};
type Hit = Weakened | { id: string; kind: "finish" | "damage"; applied: true };
type Impact = { complete: boolean; targets: { id: string; kind: Hit["kind"] }[] };
const readImpact = (bomb: Entity): Impact => {
  const raw = bomb.getDynamicProperty(IMPACT);
  if (raw === undefined) return { complete: false, targets: [] };
  if (typeof raw !== "string" || raw.length > 8192) throw new Error("Invalid Formidibomb impact targets");
  const impact = JSON.parse(raw) as Impact;
  if (
    !impact ||
    typeof impact.complete !== "boolean" ||
    !Array.isArray(impact.targets) ||
    impact.targets.length > 32 ||
    impact.targets.some(
      (target) =>
        !target ||
        typeof target.id !== "string" ||
        !target.id.length ||
        target.id.length > 128 ||
        !["weaken", "finish", "damage"].includes(target.kind),
    ) ||
    new Set(impact.targets.map((target) => target.id)).size !== impact.targets.length
  )
    throw new Error("Invalid Formidibomb impact targets");
  return impact;
};
const read = (storm: Entity): Hit | undefined => {
  const raw = storm.getDynamicProperty(STORE);
  if (raw === undefined) return;
  if (typeof raw !== "string" || raw.length > 2048) throw new Error("Invalid Formidibomb journal");
  const hit = JSON.parse(raw) as Hit;
  if (
    typeof hit.id !== "string" ||
    typeof hit.applied !== "boolean" ||
    !["weaken", "finish", "damage"].includes(hit.kind)
  )
    throw new Error("Invalid Formidibomb journal");
  if (
    hit.kind === "weaken" &&
    (!hit.state ||
      typeof hit.state.active !== "boolean" ||
      ![hit.state.level, hit.state.scaleX, hit.state.scaleY, hit.state.scaleZ, hit.hits, hit.until].every(
        (value) => Number.isSafeInteger(value) && value >= 0,
      ) ||
      !Number.isFinite(hit.health) ||
      hit.health < 1)
  )
    throw new Error("Invalid weakened Storm state");
  return hit;
};
const apply = (storm: Entity, hit: Weakened) => {
  const health = storm.getComponent("minecraft:health");
  if (!health) throw new Error("Formidibomb target has no health");
  storm.setDynamicProperty("decayed:formidibomb_growth_hold_until", hit.until);
  setProceduralGrowthState(storm, hit.state);
  health.setCurrentValue(hit.health);
  storm.setDynamicProperty("decayed:formidibomb_hits", hit.hits);
  storm.setDynamicProperty(STORE, JSON.stringify({ ...hit, applied: true }));
};
export const applyFormidibombImpact = (bomb: Entity): number => {
  if (!bomb.isValid || ![PRIMED, EXPLOSION].includes(bomb.typeId)) return 0;
  const impact = readImpact(bomb);
  if (impact.complete) return 0;
  const remember = (storm: Entity, kind: Hit["kind"]) => {
    if (impact.targets.length >= 32) throw new Error("Formidibomb impact target limit exceeded");
    impact.targets.push({ id: storm.id, kind });
    bomb.setDynamicProperty(IMPACT, JSON.stringify(impact));
  };
  const legacy = bomb.typeId === EXPLOSION;
  countRuntimeOperation("entityQueries");
  const storms = bomb.dimension.getEntities({
    type: "minecraft:ender_dragon",
    families: ["main_wither_storm"],
    location: bomb.location,
    maxDistance: legacy ? 170 : 100,
    closest: 32,
  });
  let hits = 0;
  for (const storm of storms) {
    if (impact.targets.length >= 32) break;
    if (impact.targets.some((target) => target.id === storm.id)) continue;
    if (
      !isStormHostDragon(storm) ||
      isCatalystState(storm) ||
      (storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
      Number(storm.getProperty("decayed:death") ?? 0) > 0
    )
      continue;
    let previous = read(storm);
    if (previous?.kind === "weaken" && !previous.applied) {
      apply(storm, previous);
      previous = read(storm);
    }
    if (previous?.id === bomb.id) {
      remember(storm, previous.kind);
      continue;
    }
    const state = getProceduralState(storm),
      phase = storm.getProperty("decayed:storm_phases"),
      family = storm.getComponent("minecraft:type_family"),
      formidable = family?.hasTypeFamily("formidable") === true,
      devour = family?.hasTypeFamily("devour") === true;
    if (state.level >= 4000) {
      const value = Number(Config.get("formidibomb.growth_reduction", 4000)),
        reduction = Number.isFinite(value) ? Math.max(100, Math.min(100000, Math.floor(value))) : 4000,
        level = Math.max(0, state.level - reduction),
        ratio = level / state.level,
        health = storm.getComponent("minecraft:health")!;
      const hit: Weakened = {
        id: bomb.id,
        kind: "weaken",
        applied: false,
        state: {
          level,
          scaleX: Math.floor(state.scaleX * ratio),
          scaleY: Math.floor(state.scaleY * ratio),
          scaleZ: Math.floor(state.scaleZ * ratio),
          active: state.active,
        },
        health: Math.max(1, health.currentValue - 3000),
        hits: Math.max(0, Number(storm.getDynamicProperty("decayed:formidibomb_hits")) || 0) + 1,
        until: gameplayTick() + 100,
      };
      storm.setDynamicProperty(STORE, JSON.stringify(hit));
      apply(storm, hit);
    } else if ((phase === "phase5_5" && !devour) || (formidable && !devour)) {
      storm.setDynamicProperty(STORE, JSON.stringify({ id: bomb.id, kind: "finish", applied: true }));
      storm.triggerEvent("decayed:play_dead");
    } else if (!legacy && !formidable) {
      storm.setDynamicProperty(STORE, JSON.stringify({ id: bomb.id, kind: "damage", applied: true }));
      const player = bomb.dimension.getPlayers({ location: bomb.location, closest: 1 })[0];
      storm.applyDamage(3000, { cause: EntityDamageCause.entityAttack, damagingEntity: player ?? bomb });
    } else continue;
    remember(storm, read(storm)!.kind);
    hits++;
  }
  impact.complete = true;
  bomb.setDynamicProperty(IMPACT, JSON.stringify(impact));
  return hits;
};
const impact = (bomb: Entity) => {
  try {
    applyFormidibombImpact(bomb);
  } catch (error) {
    reportCaughtError("systems/formidibombImpact", "apply growth-dependent impact", error, {
      level: "error",
    });
  }
};
system.afterEvents.scriptEventReceive.subscribe(
  profileCallback("systems/formidibombImpact/event", ({ id, sourceEntity }) => {
    if (id === "decayed:formidibomb_impact" && sourceEntity) impact(sourceEntity);
  }),
);
world.afterEvents.entitySpawn.subscribe(
  profileCallback("systems/formidibombImpact/spawn", ({ entity }) => {
    if (entity.typeId === EXPLOSION) impact(entity);
  }),
);
world.beforeEvents.entityHurt.subscribe(
  profileCallback("systems/formidibombImpact/native-explosion", (event) => {
    const bomb = event.damageSource.damagingEntity,
      storm = event.hurtEntity;
    if (bomb?.typeId !== EXPLOSION || !isStormHostDragon(storm) || isCatalystState(storm)) return;
    try {
      const hit = read(storm);
      if (
        getProceduralState(storm).level >= 4000 ||
        (hit?.kind === "weaken" && hit.id === bomb.id) ||
        readImpact(bomb).targets.some((target) => target.id === storm.id && target.kind === "weaken")
      )
        event.cancel = true;
    } catch (error) {
      reportCaughtError("systems/formidibombImpact", "validate native explosion damage", error, {
        level: "error",
      });
    }
  }),
);
onStormReloadResume((actors) => {
  for (const storm of actors)
    if (storm.isValid && isStormHostDragon(storm) && !isCatalystState(storm))
      try {
        const hit = read(storm);
        if (hit?.kind === "weaken" && !hit.applied) apply(storm, hit);
      } catch (error) {
        reportCaughtError("systems/formidibombImpact", "resume interrupted impact", error, {
          level: "error",
        });
      }
});

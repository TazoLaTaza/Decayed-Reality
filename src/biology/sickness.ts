import { countRuntimeOperation,profileCallback } from "../core/RuntimePerformance.js";
import { EntityDamageCause,system,world } from "@minecraft/server";
import type { Entity,Player } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { gameplayTick } from "../core/GameplayClock.js";
import { amuletActionbarUntil,configBookOpen,standaloneTentacleVictims } from "../core/HudPriority.js";
import { stormTentacleVictims } from "../systems/stormTentacleReservations.js";
import { getSchedulerHealth,scheduleInterval } from "../core/Scheduler.js";
import { Config } from "../customComponents/config.js";
import { DECADENCE_CORRUPTED_IDS } from "../decadence/palette.js";
import {emitDecadenceParticle} from "../decadence/surfaceHazards.js";
import { sicknessExposure } from "./exposure.js";
import {inSporeMist} from "./sporeMist.js";
import {SICKNESS_OWNER,stormEncounterId,encounterDefeated,isPermanentStormDefeat,recordEncounterDefeat} from "../core/stormEncounterIdentity.js";
import {maintainSicknessInventory} from "./sicknessInventory.js";
import {resetSicknessEpisodes,tickSicknessEpisode} from "./sicknessEpisodes.js";
import {isMicroCorruption} from "../decadence/microOwnership.js";
import {sicknessStageProgress} from "./rules.js";
import {recordSicknessRadiation,resetSicknessOverlay,updateSicknessOverlay,withSicknessOverlay} from "./sicknessOverlay.js";
import { activeCycle,distanceSquared,SICKNESS_EXPOSURE,SICKNESS_STEP,sicknessCap,sicknessDiseaseStage,sicknessMobTypes } from "./rules.js";

const AGE = "decayed:sickness_age",
  DOSE = "decayed:sickness_exposure",
  IMMUNE = "decayed:sickness_immunity",
  STAGE = "decayed:sickness_stage";
const last = new WeakMap<Entity, number>(),
  contact = new WeakMap<Entity, number>(),
  exposureOwners = new WeakMap<Entity, Entity | undefined>(),
  dyingOwners = new Map<string, string>(),
  hud = new Map<string, { text: string; tick: number; stage: number }>();
const onsetShake = new WeakMap<Player, number>();
const radiationParticleAt = new WeakMap<Entity, number>();
const shakeOnset = (player: Player): void => {
  if (
    Config.get("sickness.camera_shake", true) !== true ||
    hudReserved(player) ||
    (onsetShake.get(player) ?? -Infinity) + 200 > system.currentTick
  )
    return;
  onsetShake.set(player, system.currentTick);
  try {
    player.runCommand("camerashake add @s 0.015 0.35 positional");
  } catch (error) {
    reportCaughtError("biology/sickness", "initial sickness shake", error, {
      cooldownTicks: 100,
    });
  }
};
const nearOffsets = [
  { x: 2, z: 0 },
  { x: -2, z: 0 },
  { x: 0, z: 2 },
  { x: 0, z: -2 },
];
let cursor = 0;
const read = (entity: Entity, key: string) => {
  countRuntimeOperation("dynamicReads");
  return entity.getDynamicProperty(key);
};
const number = (entity: Entity, key: string): number => {
  const value = read(entity, key);
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, value)
    : 0;
};
const write = (entity: Entity, key: string, value?: number): void => {
  if (read(entity, key) !== value) {
    countRuntimeOperation("dynamicWrites");
    entity.setDynamicProperty(key, value);
  }
};
const setting = (key: string, fallback = 1): number => {
  const value = Config.get(key, fallback);
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, value)
    : fallback;
};
export const sicknessEnabled = (): boolean =>
  Config.get<boolean>("wither_sickness_enabled", true) !== false;
export const canSickenMob = (entity: Entity): boolean => {
  const human = entity.typeId === "decayed:endertown_human";
  return (
    (human || sicknessMobTypes.has(entity.typeId)) &&
    (human || !entity.nameTag) &&
    !entity.hasTag("decayed:protected") &&
    (human || !entity.hasTag("decayed:story")) &&
    !entity.getComponent("minecraft:type_family")?.hasTypeFamily("boss") &&
    (!entity.getComponent("minecraft:is_baby") ||
      [
        "minecraft:cat",
        "minecraft:chicken",
        "minecraft:cow",
        "minecraft:pig",
        "minecraft:sheep",
      ].includes(entity.typeId)) &&
    !entity.getComponent("minecraft:tameable")?.isTamed &&
    !entity.getComponent("minecraft:leashable")?.isLeashed &&
    (human || !entity.getComponent("minecraft:inventory")) &&
    !entity.getComponent("minecraft:rideable")?.getRiders().length &&
    !read(entity, "decayed:sickness_cured")
  );
};
const eligible = (entity: Entity): boolean =>
  entity.isValid &&
  (entity.typeId === "minecraft:player"
    ? ["Survival", "Adventure"].includes((entity as Player).getGameMode())
    : canSickenMob(entity));
const hudReserved = (player: Player): boolean =>
  (amuletActionbarUntil.get(player.id) ?? 0) > system.currentTick ||
  configBookOpen.has(player.id) ||
  standaloneTentacleVictims.has(player.id) ||
  stormTentacleVictims.has(player.id) ||
  [
    "decayed:tractor_locked",
    "storm_debug_overlay",
    "decayed:storm_system_debug",
    "decayed:storm_tilt_debug",
  ].some((tag) => player.hasTag(tag));
const clearHud = (player: Player): void => {
  if (hud.delete(player.id) && !hudReserved(player))
    player.onScreenDisplay.setActionBar("");
};
const showHud = (player: Player, stage: number, dose: number): void => {
  if (hudReserved(player)) {
    hud.delete(player.id);
    return;
  }
  if (stage === 0 && dose <= 0) {
    clearHud(player);
    return;
  }
  const duration = Math.max(
      1,
      setting("sickness.stage_duration", SICKNESS_STEP * 4),
    ),
    age = number(player, AGE),
    percent = (value: number): string =>
      String(Math.max(0, Math.min(100, Math.floor(value)))).padStart(3, "0");
  const health =
    stage > 0
      ? Math.ceil(player.getComponent("minecraft:health")?.currentValue ?? 0)
      : 0;
  const dosePercent = percent((dose / SICKNESS_EXPOSURE) * 100),
    text = withSicknessOverlay(
      player,
      "!sh." +
        stage +
        (stage
          ? percent(sicknessStageProgress(age, duration) * 100)
          : dosePercent) +
        dosePercent +
        "!ds." +
        health,
    ),
    previous = hud.get(player.id),
    now = system.currentTick;
  if (!text) {
    clearHud(player);
    return;
  }
  if (
    previous &&
    previous.stage === stage &&
    now - previous.tick < 40 &&
    (previous.text === text || now - previous.tick < 20)
  )
    return;
  player.onScreenDisplay.setActionBar(text);
  hud.set(player.id, { text, tick: now, stage });
};
export const cureSickness = (entity: Entity): void => {
  const immunityUntil = gameplayTick() + 1200;
  write(entity, AGE);
  write(entity, DOSE);
  write(entity, STAGE);
  write(entity, IMMUNE, immunityUntil);
  entity.setDynamicProperty(SICKNESS_OWNER);
  entity.setDynamicProperty("decayed:sickness_causes");
  if (entity.typeId === "minecraft:player") {
    resetSicknessOverlay(entity as Player);
    maintainSicknessInventory(entity as Player, 0, true);
    resetSicknessEpisodes(entity as Player);
    clearHud(entity as Player);
  }
};
export const setSicknessStage = (player: Player, stage: number): void => {
  if (!Number.isInteger(stage) || stage < 0 || stage > 5)
    throw new Error("Sickness stage must be 0 through 5.");
  if (stage === 0) {
    cureSickness(player);
    return;
  }
  if (!sicknessEnabled() || !eligible(player))
    throw new Error(
      "Sickness requires Survival or Adventure and enabled Wither sickness.",
    );
  const owner = read(player, SICKNESS_OWNER);
  if (typeof owner === "string" && encounterDefeated(owner)) {
    player.setDynamicProperty(SICKNESS_OWNER);
    player.setDynamicProperty("decayed:sickness_causes");
  }
  const newlyInfected = read(player, AGE) === undefined;
  write(player, IMMUNE);
  write(
    player,
    AGE,
    (stage - 1) *
      Math.max(1, setting("sickness.stage_duration", SICKNESS_STEP * 4)),
  );
  write(player, DOSE, SICKNESS_EXPOSURE);
  write(player, STAGE, stage);
  if (newlyInfected) shakeOnset(player);
  last.set(player, system.currentTick);
  hud.delete(player.id);
  maintainSicknessInventory(player, stage, true);
  updateSicknessOverlay(
    player,
    stage,
    !!exposureOwners.get(player),
    sicknessStageProgress(
      number(player, AGE),
      setting("sickness.stage_duration", SICKNESS_STEP * 4),
    ),
  );
  showHud(player, stage, SICKNESS_EXPOSURE);
};
export const addSicknessExposure = (
  entity: Entity,
  amount: number,
  source = "exposure",
  owner?: Entity,
): boolean => {
  try {
    if (
      !sicknessEnabled() ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !eligible(entity) ||
      number(entity, IMMUNE) > gameplayTick()
    )
      return false;
    if (
      source === "beam" ||
      source === "tentacle" ||
      source === "storm-contact"
    ) {
      if ((contact.get(entity) ?? -Infinity) + 40 > system.currentTick)
        return false;
      contact.set(entity, system.currentTick);
    }
    const responsible = stormEncounterId(owner);
    if (responsible && read(entity, SICKNESS_OWNER) === undefined) {
      const raw = read(entity, "decayed:sickness_causes"),
        causes: Record<string, number> =
          typeof raw === "string" ? JSON.parse(raw) : {};
      if (Object.keys(causes).length < 8 || responsible in causes)
        causes[responsible] = (causes[responsible] ?? 0) + amount;
      const dominant = Object.entries(causes).sort(
        (a, b) => b[1] - a[1],
      )[0]?.[0];
      entity.setDynamicProperty(
        "decayed:sickness_causes",
        JSON.stringify(causes),
      );
      if (
        dominant &&
        (number(entity, DOSE) + amount >= SICKNESS_EXPOSURE ||
          read(entity, AGE) !== undefined)
      )
        entity.setDynamicProperty(SICKNESS_OWNER, dominant);
    }
    const previousDose = number(entity, DOSE),
      dose = Math.min(SICKNESS_EXPOSURE, previousDose + amount);
    write(entity, DOSE, dose);
    if (
      entity.typeId !== "minecraft:player" &&
      dose > previousDose &&
      system.currentTick >= (radiationParticleAt.get(entity) ?? -Infinity)
    ) {
      radiationParticleAt.set(entity, system.currentTick + 20);
      const pos = entity.location;
      emitDecadenceParticle(
        entity.dimension,
        { x: pos.x, y: pos.y + 0.6, z: pos.z },
        "decayed:block_decay",
        false,
      );
    }
    if (dose >= SICKNESS_EXPOSURE && read(entity, AGE) === undefined) {
      write(entity, AGE, 0);
      write(entity, STAGE, 1);
      if (entity.typeId === "minecraft:player") {
        const player = entity as Player;
        shakeOnset(player);
        player.sendMessage({ translate: "decayed.sickness.infected" });
        player.playSound("mob.zombie.say", { pitch: 0.6, volume: 0.5 });
      }
    }
    if (entity.typeId === "minecraft:player")
      recordSicknessRadiation(
        entity,
        Math.ceil((cache.players?.length ?? 0) / 4) * 5 + 10,
        Math.min(1, amount / 100),
      );
    return true;
  } catch (error) {
    reportCaughtError("biology/sickness", "apply exposure", error);
    return false;
  }
};
export const exposeSickness = (
  player: Player,
  amount: number,
  owner?: Entity,
): boolean => addSicknessExposure(player, amount, "exposure", owner);
sicknessExposure.add = addSicknessExposure;
export const sampleSicknessExposure = (
  entity: Entity,
  elapsed: number,
): number | undefined => {
  const location = entity.location,
    ground = {
      x: Math.floor(location.x),
      y: Math.floor(location.y) - 1,
      z: Math.floor(location.z),
    };
  const infected = (position: typeof ground): boolean => {
    countRuntimeOperation("blockQueries");
    const block = entity.dimension.getBlock(position);
    return (
      !!block &&
      DECADENCE_CORRUPTED_IDS.has(block.typeId) &&
      !isMicroCorruption(entity.dimension.id, position)
    );
  };
  let groundDose = 0;
  try {
    groundDose =
      infected(ground) || infected({ ...ground, y: ground.y + 1 })
        ? 0.25
        : nearOffsets.some((offset) =>
              infected({
                x: ground.x + offset.x,
                y: ground.y,
                z: ground.z + offset.z,
              }),
            )
          ? 0.0625
          : 0;
  } catch (error) {
    exposureOwners.delete(entity);
    reportCaughtError("biology/sickness", "sample loaded corruption", error, {
      cooldownTicks: 100,
    });
    return undefined;
  }
  let stormDose = 0,
    responsible: Entity | undefined;
  for (const storm of (cache.mainStormDragons ?? []).slice(0, 16))
    try {
      if (
        !storm.isValid ||
        storm.dimension.id !== entity.dimension.id ||
        !activeCycle(String(storm.getProperty("decayed:storm_cycles"))) ||
        (storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0
      )
        continue;
      const distance = Math.sqrt(distanceSquared(location, storm.location)),
        dose = distance < 96 ? (1 - distance / 96) * 0.025 : 0;
      if (dose > stormDose) {
        stormDose = dose;
        responsible = storm;
      }
    } catch (error) {
      reportCaughtError("biology/sickness", "sample cached Storm", error, {
        cooldownTicks: 100,
      });
    }
  if (
    responsible &&
    number(entity, DOSE) > 0 &&
    read(entity, SICKNESS_OWNER) === undefined
  ) {
    const id = stormEncounterId(responsible);
    if (id && read(entity, AGE) !== undefined)
      entity.setDynamicProperty(SICKNESS_OWNER, id);
  }
  exposureOwners.set(entity, responsible);
  if (entity.typeId === "minecraft:player" && (groundDose > 0 || stormDose > 0))
    recordSicknessRadiation(
      entity,
      Math.ceil((cache.players?.length ?? 0) / 4) * 5 + 10,
      Math.min(
        1,
        (groundDose / 0.25) * setting("sickness_corruption_exposure") +
          (stormDose / 0.025) * setting("sickness_storm_exposure"),
      ),
    );
  const dose =
    groundDose * setting("sickness_corruption_exposure") +
    stormDose * setting("sickness_storm_exposure");
  return (
    Math.max(0, elapsed) *
    (inSporeMist(entity.dimension.id, location, system.currentTick)
      ? Math.max(dose, 0.25 * setting("sickness_corruption_exposure")) * 3
      : dose)
  );
};
export const updateSickness = (entity: Entity, elapsed: number): number => {
  if (!sicknessEnabled() || !eligible(entity)) return 0;
  const health = entity.getComponent("minecraft:health");
  if (!health || health.currentValue <= 0) return 0;
  elapsed = Math.min(1200, Math.max(0, elapsed));
  const exposure = sampleSicknessExposure(entity, elapsed);
  if (exposure !== undefined) {
    if (exposure > 0)
      addSicknessExposure(
        entity,
        exposure,
        "exposure",
        exposureOwners.get(entity),
      );
    else if (number(entity, DOSE) > 0)
      write(
        entity,
        DOSE,
        Math.max(
          0,
          number(entity, DOSE) -
            elapsed * 0.05 * setting("sickness_dose_decay"),
        ),
      );
  }
  if (read(entity, AGE) === undefined) return 0;
  const previousAge = number(entity, AGE),
    age = previousAge + elapsed * setting("sickness_severity"),
    stage = sicknessDiseaseStage(
      age,
      setting("sickness.stage_duration", SICKNESS_STEP * 4),
    );
  write(entity, AGE, age);
  const previousStage = number(entity, STAGE);
  write(entity, STAGE, stage);
  if (entity.typeId !== "minecraft:player") {
    const cap = Math.max(1, (health.effectiveMax * sicknessCap(age)) / 20);
    if (health.currentValue > cap) health.setCurrentValue(cap);
  }
  if (
    stage >= 4 &&
    Math.floor(age / SICKNESS_STEP) > Math.floor(previousAge / SICKNESS_STEP)
  ) {
    const damage =
      entity.typeId === "minecraft:player"
        ? 2
        : Math.min(2, Math.max(0, health.currentValue - 1));
    if (damage > 0)
      entity.applyDamage(damage, { cause: EntityDamageCause.wither });
  }
  if (stage >= 2)
    entity.addEffect("weakness", Math.max(60, elapsed + 40), {
      amplifier: 0,
      showParticles: false,
    });
  // Old unowned Slowness expires naturally; removing it could clear a potion effect.
  if (entity.typeId === "minecraft:player") {
    const player = entity as Player;
    if (stage > previousStage && stage > 1)
      player.sendMessage("WITHER SICKNESS: stage " + stage + "/5");
    if (Math.floor(age / 600) > Math.floor(previousAge / 600))
      player.playSound("mob.zombie.say", { pitch: 0.6, volume: 0.3 });
  }
  const particleInterval = stage >= 4 ? 20 : stage >= 2 ? 60 : 100;
  if (
    getSchedulerHealth().pressure < 2 &&
    Math.floor(age / particleInterval) >
      Math.floor(previousAge / particleInterval)
  )
    entity.dimension.spawnParticle("decayed:wither_sickness", {
      ...entity.location,
      y: entity.location.y + 1,
    });
  return stage;
};
const tickPlayer = (player: Player): void => {
  const elapsed = Math.min(
    1200,
    Math.max(0, system.currentTick - (last.get(player) ?? system.currentTick)),
  );
  last.set(player, system.currentTick);
  const owner = read(player, SICKNESS_OWNER);
  if (typeof owner === "string" && encounterDefeated(owner))
    cureSickness(player);
  if (
    !sicknessEnabled() ||
    !["Survival", "Adventure"].includes(player.getGameMode())
  ) {
    resetSicknessOverlay(player, true);
    maintainSicknessInventory(player, number(player, STAGE));
    resetSicknessEpisodes(player, true);
    clearHud(player);
    return;
  }
  const stage = updateSickness(player, elapsed) || number(player, STAGE),
    dose = number(player, DOSE);
  updateSicknessOverlay(
    player,
    stage,
    !!exposureOwners.get(player),
    sicknessStageProgress(
      number(player, AGE),
      setting("sickness.stage_duration", SICKNESS_STEP * 4),
    ),
  );
  maintainSicknessInventory(player, stage);
  tickSicknessEpisode(player, stage);
  showHud(player, stage, dose);
};
scheduleInterval(
  "biology/sickness",
  "gameplay",
  () => {
    const players = cache.players ?? [];
    for (let n = 0; n < Math.min(4, players.length); n++) {
      const player = players[cursor++ % players.length];
      if (player?.isValid)
        try {
          tickPlayer(player);
        } catch (error) {
          reportCaughtError("biology/sickness", "update player", error);
        }
    }
  },
  5,
);
world.afterEvents.playerLeave.subscribe(
  profileCallback(
    "biology/sickness/event:PlayerLeaveAfterEventSignal",
    ({ playerId }) => {
      hud.delete(playerId);
    },
  ),
);
world.afterEvents.entityHealthChanged.subscribe(
  profileCallback("biology/sickness/capture-defeat", ({ entity, newValue }) => {
    if (newValue > 0) {
      dyingOwners.delete(entity.id);
      return;
    }
    if (isPermanentStormDefeat(entity)) {
      const id = stormEncounterId(entity);
      if (id) dyingOwners.set(entity.id, id);
    }
  }),
  { entityTypes: ["minecraft:ender_dragon"] },
);
world.afterEvents.entityDie.subscribe(
  profileCallback("biology/sickness/permanent-defeat", ({ deadEntity }) => {
    const captured = dyingOwners.get(deadEntity.id);
    dyingOwners.delete(deadEntity.id);
    if (deadEntity.isValid ? !isPermanentStormDefeat(deadEntity) : !captured)
      return;
    const id = captured ?? stormEncounterId(deadEntity);
    if (id) recordEncounterDefeat(id);
  }),
  { entityTypes: ["minecraft:ender_dragon"] },
);
world.afterEvents.playerSpawn.subscribe(
  profileCallback(
    "biology/sickness/event:PlayerSpawnAfterEventSignal",
    ({ player }) => {
      last.set(player, system.currentTick);
      resetSicknessOverlay(player);
      resetSicknessEpisodes(player);
      maintainSicknessInventory(player, number(player, STAGE), true);
    },
  ),
);
world.afterEvents.entityHurt.subscribe(
  profileCallback(
    "biology/sickness/event:EntityHurtAfterEventSignal",
    ({ hurtEntity, damageSource }) => {
      const attacker = damageSource.damagingEntity;
      if (!attacker?.isValid) return;
      if (
        cache.mainStormDragons?.some((storm) => storm.id === attacker.id) ||
        [
          "decayed:commanded_wither",
          "decayed:storm_head",
          "decayed:tentacle",
        ].includes(attacker.typeId) ||
        typeof attacker.getDynamicProperty("decayed:storm_owner") ===
          "string" ||
        typeof attacker.getDynamicProperty("decayed:commanded_owner") ===
          "string"
      )
        addSicknessExposure(hurtEntity, 100, "storm-contact", attacker);
    },
  ),
);
world.afterEvents.itemCompleteUse.subscribe(
  profileCallback(
    "biology/sickness/event:ItemCompleteUseAfterEventSignal",
    ({ source, itemStack }) => {
      try {
        if (
          /^decayed:(?:cooked_)?sickened_(?:beef|porkchop|chicken|mutton)$/.test(
            itemStack.typeId,
          )
        ) {
          const amplifier = Math.min(
              3,
              Math.floor(setting("sickness.food_amplifier", 0)),
            ),
            nausea = Math.min(
              2400,
              Math.floor(setting("sickness.food_nausea_ticks", 200)),
            ),
            wither = Math.min(
              1200,
              Math.floor(setting("sickness.food_wither_ticks", 100)),
            );
          if (nausea > 0) source.addEffect("nausea", nausea, { amplifier });
          if (wither > 0 && !itemStack.typeId.startsWith("decayed:cooked_"))
            source.addEffect("wither", wither, { amplifier });
        }
        if (itemStack.typeId === "decayed:withered_flesh") {
          if (Math.random() < 0.3) source.addEffect("weakness", 1300);
          if (Math.random() < 0.8) source.addEffect("wither", 300);
        }
        if (itemStack.typeId === "decayed:withered_spider_eye") {
          if (Math.random() < 0.3) source.addEffect("poison", 400);
          source.addEffect("wither", 160);
        }
      } catch (error) {
        reportCaughtError("biology/sickness", "consume food", error);
      }
    },
  ),
);

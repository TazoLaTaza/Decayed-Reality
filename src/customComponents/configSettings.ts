import { CommandPermissionLevel,PlayerPermissionLevel } from "@minecraft/server";
import type { Player } from "@minecraft/server";
import { Config } from "./config.js";
import { CONFIG_SCHEMA,configSetting,validateConfigValue,validateConfigRelations,registerConfigInvalidator } from "./configSchema.js";
import type { ConfigKey,ConfigSetting,ConfigSettingValue,ConfigValues } from "./configSchema.js";
import { getSkyboxEnabled,getStormFogEnabled,getSkyboxRenderDistance,RENDER_DISTANCE_PROPERTY } from "./guidebook.js";
import { invalidateProceduralConfig } from "../procedural/index.js";
import { invalidateTickingConfig } from "../ticking/TickingConfig.js";
import { BEAM_CFG,GROUND_BEAM_CFG,BEAM_RUNTIME_TUNING } from "../storm_head/config.js";
import { BEAM_LIGHT_CFG } from "../storm_head/beamLighting.js";
import { SPAWN_CONFIG,TERRAIN_CLUSTER_CONFIG,CLUSTER_TUNING,invalidateClusterPullConfig } from "../clusters/clusterConfig.js";
import { STORM_TENTACLE_COMBAT,STORM_TENTACLE_TUNING } from "../systems/stormTentacleCombatConfig.js";
import { STORM_GIANT } from "../systems/stormGiantConfig.js";
import { DECADENCE_CONFIG } from "../decadence/config.js";
import { reportCaughtError } from "../core/diagnostics.js";

export const canEditWorldConfig = (player: Player): boolean => {
  try {
    return (
      player.isValid &&
      (Config.isOwner(player) ||
        player.playerPermissionLevel === PlayerPermissionLevel.Operator ||
        player.commandPermissionLevel >= CommandPermissionLevel.Admin)
    );
  } catch {
    return false;
  }
};
export const getConfigSetting = <K extends ConfigKey>(key: K): ConfigSettingValue<K> => {
  const setting = configSetting(key)!,
    value = Config.get<unknown>(key, setting.default);
  return (validateConfigValue(setting, value) ? value : setting.default) as ConfigSettingValue<K>;
};
export const readConfigSetting = (setting: ConfigSetting, player: Player): boolean | number => {
  if (setting.key === "decayed:skybox_enabled") return getSkyboxEnabled(player);
  if (setting.key === "decayed:storm_fog_enabled") return getStormFogEnabled(player);
  if (setting.key === "decayed:skybox_render_distance") return getSkyboxRenderDistance(player);
  const stored = Config.get<unknown>(setting.key, setting.default);
  if (
    (setting.type === "boolean" && typeof stored === "boolean") ||
    (setting.type === "number" && typeof stored === "number" && Number.isFinite(stored))
  )
    return stored as boolean | number;
  return setting.default;
};
const beamDefaults = { ...BEAM_CFG },
  groundDefaults = { ...GROUND_BEAM_CFG },
  spawnDefaults = { ...SPAWN_CONFIG },
  combatDefaults = { ...STORM_TENTACLE_COMBAT },
  giantLowerDefaults = { ...STORM_GIANT.lower },
  giantSideDefaults = { ...STORM_GIANT.side },
  decadenceDefaults = { ...DECADENCE_CONFIG };
const setNumber = (object: object, key: string, value: number): void => {
  (object as Record<string, unknown>)[key] = value;
};
const applyRuntimeTuning = (): void => {
  const beam = getConfigSetting("beam.pull_multiplier"),
    frequency = getConfigSetting("tentacles.attack_frequency"),
    sideFrequency = frequency * getConfigSetting("tentacles.giant.side_attack_frequency");
  for (const key of [
    "entitySpeed",
    "entityNearSpeed",
    "entityMaxImpulse",
    "playerMaxSpeed",
    "playerNearSpeed",
    "playerMaxImpulse",
    "clusterBeamMaxStep",
  ] as const)
    setNumber(BEAM_CFG, key, beamDefaults[key] * beam);
  setNumber(
    GROUND_BEAM_CFG,
    "outputMultiplier",
    groundDefaults.outputMultiplier * getConfigSetting("beam.cluster_generation_multiplier"),
  );
  BEAM_LIGHT_CFG.enabled = getConfigSetting("beam.lighting.enabled");
  BEAM_RUNTIME_TUNING.enabled = getConfigSetting("beam.enabled");
  BEAM_RUNTIME_TUNING.playerEffects = getConfigSetting("beam.player_effects");
  BEAM_RUNTIME_TUNING.maxClusters = getConfigSetting("beam.max_clusters");
  const generation = getConfigSetting("clusters.generation_multiplier");
  setNumber(SPAWN_CONFIG, "generalSpawnScale", spawnDefaults.generalSpawnScale * generation);
  CLUSTER_TUNING.generationMultiplier = generation;
  CLUSTER_TUNING.absorptionMultiplier = getConfigSetting("clusters.absorption_multiplier");
  CLUSTER_TUNING.maxActive = getConfigSetting("clusters.max_active");
  setNumber(TERRAIN_CLUSTER_CONFIG, "spawnChance", getConfigSetting("clusters.terrain_frequency"));
  STORM_TENTACLE_TUNING.enabled = getConfigSetting("tentacles.procedural_enabled");
  STORM_TENTACLE_TUNING.grabPlayers = getConfigSetting("tentacles.player_grabbing");
  STORM_GIANT.grabPlayers = STORM_TENTACLE_TUNING.grabPlayers;
  STORM_GIANT.enabled = STORM_TENTACLE_TUNING.enabled;
  STORM_TENTACLE_COMBAT.cooldown = Math.max(1, Math.round(combatDefaults.cooldown / frequency));
  STORM_GIANT.lower.cooldownTicks = Math.max(1, Math.round(giantLowerDefaults.cooldownTicks / frequency));
  STORM_GIANT.side.cooldownTicks = Math.max(1, Math.round(giantSideDefaults.cooldownTicks / sideFrequency));
  STORM_GIANT.side.autonomousMinTicks = Math.max(
    1,
    Math.round(giantSideDefaults.autonomousMinTicks / sideFrequency),
  );
  STORM_GIANT.side.autonomousMaxTicks = Math.max(
    STORM_GIANT.side.autonomousMinTicks,
    Math.round(giantSideDefaults.autonomousMaxTicks / sideFrequency),
  );
  setNumber(
    DECADENCE_CONFIG,
    "macroVerticalBias",
    Config.has("decadence.vertical_bias")
      ? getConfigSetting("decadence.vertical_bias")
      : decadenceDefaults.macroVerticalBias,
  );
  setNumber(
    DECADENCE_CONFIG,
    "macroSurfaceBias",
    Config.has("decadence.surface_bias")
      ? getConfigSetting("decadence.surface_bias")
      : decadenceDefaults.macroSurfaceBias,
  );
  setNumber(
    DECADENCE_CONFIG,
    "cleanupPerTick",
    Config.has("decadence.cleanup_rate")
      ? getConfigSetting("decadence.cleanup_rate")
      : decadenceDefaults.cleanupPerTick,
  );
  invalidateClusterPullConfig();
};
registerConfigInvalidator("procedural", invalidateProceduralConfig);
registerConfigInvalidator("ticking", invalidateTickingConfig);
for (const group of ["beam", "clusters", "tentacles", "decadence"])
  registerConfigInvalidator(group, applyRuntimeTuning);
Config.onChange((keys) => {
  const callbacks = new Set<() => void>();
  for (const setting of CONFIG_SCHEMA) if (keys.includes(setting.key)) callbacks.add(setting.invalidate);
  for (const callback of callbacks) callback();
});

export const applyConfigSettings = (player: Player, values: Readonly<Partial<ConfigValues>>): boolean => {
  Config.ensureOwner(player);
  const entries = Object.entries(values),
    worldValues: Record<string, boolean | number> = {},
    visuals: Array<[string, boolean | number]> = [];
  for (const [key, value] of entries) {
    const setting = configSetting(key);
    if (
      !setting ||
      !validateConfigValue(setting, value) ||
      (setting.permission === "operator" && !canEditWorldConfig(player))
    )
      return false;
    if (setting.permission === "player") visuals.push([key, value as boolean | number]);
    else worldValues[key] = value as boolean | number;
  }
  const previous = new Map<string, boolean | number | undefined>();
  let previousRender: number | boolean | string | undefined;
  if (
    entries.some(([key]) => key.startsWith("tentacles.proximity.") || key.startsWith("sickness.episode_")) &&
    !validateConfigRelations((key) => worldValues[key] ?? getConfigSetting(key))
  )
    return false;
  try {
    for (const [key] of visuals) {
      const value = player.getDynamicProperty(key);
      previous.set(key, typeof value === "boolean" || typeof value === "number" ? value : undefined);
    }
    if (visuals.some(([key]) => key === "decayed:skybox_render_distance"))
      previousRender = player.getProperty(RENDER_DISTANCE_PROPERTY);
    for (const [key, value] of visuals) {
      player.setDynamicProperty(key, value);
      if (key === "decayed:skybox_render_distance") player.setProperty(RENDER_DISTANCE_PROPERTY, value);
    }
    if (Object.keys(worldValues).length && !Config.apply(worldValues))
      throw new Error("World configuration transaction failed; previous values retained.");
    return true;
  } catch (error) {
    for (const [key, value] of previous)
      try {
        player.setDynamicProperty(key, value);
      } catch (rollbackError) {
        reportCaughtError("Config Book", "restore personal setting", rollbackError, { level: "error" });
      }
    if (previousRender !== undefined)
      try {
        player.setProperty(RENDER_DISTANCE_PROPERTY, previousRender);
      } catch (rollbackError) {
        reportCaughtError("Config Book", "restore personal render distance", rollbackError, {
          level: "error",
        });
      }
    reportCaughtError("Config Book", "apply settings", error, { level: "error" });
    return false;
  }
};

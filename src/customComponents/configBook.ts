import { ItemStack,Player,world } from "@minecraft/server";
import { ActionFormData,ModalFormData } from "@minecraft/server-ui";
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleNextTick,scheduleTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { configBookOpen } from "../core/HudPriority.js";
import { Config } from "./config.js";
import { CONFIG_BOOK_CATEGORIES,CONFIG_BOOK_SETTINGS,CONFIG_SCHEMA,CONFIG_PRESETS,matchingConfigPreset } from "./configSchema.js";
import type { ConfigCategory,ConfigSetting,ConfigValues,PresetName } from "./configSchema.js";
import { applyConfigSettings,canEditWorldConfig,readConfigSetting } from "./configSettings.js";

export const CONFIG_BOOK_ID = "decayed:config_book";
const receivedTag = "decayed:config_book_received",
  open = new Set<string>();
export const CONFIG_CATEGORY_ICONS: Readonly<Record<ConfigCategory, string>> = {
  "Evolution": "evolution",
  "Storm Behavior": "storm_behavior",
  "Tractor Beam": "tractor_beam",
  "Clusters": "clusters",
  "Tentacles": "tentacles",
  "Environment": "environment",
  "Decadence": "decadence",
  "Sickness": "sickness",
  "Visuals": "visuals",
  "Bowels": "sickness",
  "Storm Catalyst Beacon": "storm_catalyst",
  "Advanced / Performance": "performance",
};
const sliderScale = (setting: ConfigSetting): number =>
  setting.type !== "number"
    ? 1
    : setting.step < 1
      ? 100
      : setting.key === "ticking.passive_evolution_interval"
        ? 1 / 20
        : setting.key === "sickness.stage_duration"
          ? 1 / 1200
          : 1;
const format = (setting: ConfigSetting, value: unknown): string =>
  typeof value === "boolean"
    ? value
      ? "On"
      : "Off"
    : `${Number((Number(value) * sliderScale(setting)).toFixed(4))}${setting.type === "number" && setting.step < 1 ? "%" : setting.key === "ticking.passive_evolution_interval" ? " seconds" : setting.key === "sickness.stage_duration" ? " minutes" : setting.key === "stormBehavior.stormAI.stop_distance" ? " blocks" : setting.key === "decayed:skybox_render_distance" ? " chunks" : ""}`;
const tell = (player: Player, message: string): void => {
  try {
    player.sendMessage(message);
  } catch (error) {
    reportCaughtError("Config Book", "notify player", error);
  }
};
export const ensureConfigBook = (player: Player): void => {
  if (!player.isValid || player.hasTag(receivedTag)) return;
  try {
    const container = player.getComponent("minecraft:inventory")?.container,
      book = new ItemStack(CONFIG_BOOK_ID, 1);
    const leftover = container ? container.addItem(book) : book;
    if (leftover) player.dimension.spawnItem(leftover, player.location);
    player.addTag(receivedTag);
  } catch (error) {
    reportCaughtError("Config Book", "deliver first Config Book", error);
  }
};
const showSetting = async (player: Player, setting: ConfigSetting): Promise<void> => {
  const current = readConfigSetting(setting, player);
  if (setting.permission === "operator" && !canEditWorldConfig(player)) {
    await new ActionFormData()
      .title(setting.displayName)
      .body(
        `${setting.description}\n\nCurrent: ${format(setting, current)}\n\nOnly the configuration owner or an operator may change world settings.`,
      )
      .button("Back")
      .show(player);
    return;
  }
  const form = new ModalFormData().title(setting.displayName);
  const label = `${setting.description}${setting.requiresReload ? "\nRequires reload." : ""}`;
  if (setting.type === "boolean") form.toggle(label, { defaultValue: current === true });
  else {
    const scale = sliderScale(setting);
    form.slider(
      `${label}\nCurrent: ${format(setting, current)}\nDefault: ${format(setting, setting.default)}\nSelected value`,
      Math.round(setting.min * scale),
      Math.round(setting.max * scale),
      {
        defaultValue: Math.round(
          Math.max(
            setting.min,
            Math.min(
              setting.max,
              setting.min + Math.round((Number(current) - setting.min) / setting.step) * setting.step,
            ),
          ) * scale,
        ),
        valueStep: Math.round(setting.step * scale),
      },
    );
  }
  const response = await form.submitButton("Save").show(player);
  if (!player.isValid || response.canceled) return;
  const submitted = response.formValues?.[0],
    value =
      setting.type === "number" && typeof submitted === "number"
        ? Number((submitted / sliderScale(setting)).toFixed(8))
        : submitted;
  if (!applyConfigSettings(player, { [setting.key]: value } as Partial<ConfigValues>))
    tell(
      player,
      "§cCould not save this setting. Your previous value was kept. Check that you still have permission to change it.§r",
    );
  else tell(player, `Saved: ${setting.displayName}: ${format(setting, value)}`);
};
const showCategory = async (player: Player, category: ConfigCategory): Promise<void> => {
  const settings = CONFIG_BOOK_SETTINGS.filter((setting) => setting.category === category);
  while (player.isValid) {
    const form = new ActionFormData()
      .title(`Config Book: ${category}`)
      .body(
        category === "Visuals"
          ? "These settings only affect your view."
          : canEditWorldConfig(player)
            ? "These settings affect everyone in this world. Select a setting, change it, then press Save."
            : "Only the configuration owner or an operator can change these world settings.",
      );
    for (const setting of settings)
      form.button(`${setting.displayName}: ${format(setting, readConfigSetting(setting, player))}`);
    const response = await form.button("Back").show(player);
    if (
      !player.isValid ||
      response.canceled ||
      response.selection === undefined ||
      response.selection >= settings.length
    )
      return;
    await showSetting(player, settings[response.selection]);
  }
};
const showPresets = async (player: Player): Promise<void> => {
  const names = Object.keys(CONFIG_PRESETS) as PresetName[],
    form = new ActionFormData()
      .title("Config Book: Presets")
      .body(
        "Preview the complete changes before applying. World settings require configuration owner or operator permission. Your personal visuals are included; other players keep their preferences.",
      );
  for (const name of names) form.button(name);
  const selected = await form.button("Back").show(player);
  if (
    !player.isValid ||
    selected.canceled ||
    selected.selection === undefined ||
    selected.selection >= names.length
  )
    return;
  const name = names[selected.selection],
    values = CONFIG_PRESETS[name],
    changes = Object.entries(values).filter(([key, value]) => {
      const setting = CONFIG_SCHEMA.find((entry) => entry.key === key)!;
      return readConfigSetting(setting, player) !== value;
    });
  const preview = changes
    .map(([key, value]) => {
      const setting = CONFIG_SCHEMA.find((entry) => entry.key === key)!;
      return `${setting.displayName}: ${format(setting, readConfigSetting(setting, player))} -> ${format(setting, value)}`;
    })
    .join("\n");
  const canApply = canEditWorldConfig(player),
    confirm = new ActionFormData()
      .title(`${name}: Preview`)
      .body(changes.length ? preview : "These settings already match this preset.");
  if (canApply && changes.length) confirm.button("Apply preset");
  else if (!canApply)
    confirm.body(
      `${preview || "These settings already match this preset."}\n\nOnly the configuration owner or an operator may apply world presets.`,
    );
  const response = await confirm.button("Back").show(player);
  if (!player.isValid || response.canceled || !canApply || !changes.length || response.selection !== 0)
    return;
  tell(
    player,
    applyConfigSettings(player, values)
      ? `§a${name} preset saved.§r`
      : "§cPreset was not applied. Previous world values were retained. Check permissions or the Content Log.§r",
  );
};
export const showConfigBook = async (player: Player): Promise<void> => {
  if (!player.isValid || open.has(player.id)) return;
  open.add(player.id);
  configBookOpen.add(player.id);
  try {
    Config.ensureOwner(player);
    while (player.isValid) {
      const preset = matchingConfigPreset((setting) => readConfigSetting(setting, player)),
        form = new ActionFormData()
          .title("Decayed Reality: Config Book")
          .body(
            `Preset: ${preset}\n\nChoose what you want to change. 100% means normal strength or speed. Presets change only the settings shown in this book.`,
          )
          .button("Presets", "textures/ui/config/presets");
      for (const category of CONFIG_BOOK_CATEGORIES)
        form.button(category, "textures/ui/config/" + CONFIG_CATEGORY_ICONS[category]);
      const response = await form.button("Close").show(player);
      if (
        !player.isValid ||
        response.canceled ||
        response.selection === undefined ||
        response.selection > CONFIG_BOOK_CATEGORIES.length
      )
        return;
      if (response.selection === 0) await showPresets(player);
      else await showCategory(player, CONFIG_BOOK_CATEGORIES[response.selection - 1]);
    }
  } catch (error) {
    reportCaughtError("Config Book", "show settings form", error);
  } finally {
    open.delete(player.id);
    configBookOpen.delete(player.id);
  }
};
world.afterEvents.itemUse.subscribe(
  profileCallback("ConfigBook/itemUse", ({ source, itemStack }) => {
    if (source instanceof Player && itemStack.typeId === CONFIG_BOOK_ID)
      scheduleNextTick("ConfigBook/open", "gameplay", () => void showConfigBook(source));
  }),
);
world.afterEvents.playerSpawn.subscribe(
  profileCallback("ConfigBook/playerSpawn", ({ player, initialSpawn }) => {
    if (initialSpawn) scheduleTimeout("ConfigBook/delivery", "gameplay", () => ensureConfigBook(player), 5);
  }),
);

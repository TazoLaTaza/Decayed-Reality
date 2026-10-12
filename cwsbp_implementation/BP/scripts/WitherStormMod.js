// BP/src/WitherStormMod.ts
import { CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, DimensionTypes, GameMode as GameMode13, ItemStack as ItemStack12, Player as Player16, system as system26, world as world22 } from "@minecraft/server";

// BP/src/Constants.ts
function getSetState(type, permutation, stateName, value) {
  const name = stateName;
  if (type === 0 /* Set */)
    return permutation.withState(name, value);
  return permutation.getState(name);
}
var WitherStormModConstants = class _WitherStormModConstants {
  static MOD_ID = "witherstormmod";
  static DATE = /* @__PURE__ */ new Date();
  static isAprilFools = _WitherStormModConstants.DATE.getMonth() === 3 && _WitherStormModConstants.DATE.getDate() === 1;
  static isHalloween = _WitherStormModConstants.DATE.getMonth() === 9 && _WitherStormModConstants.DATE.getDate() === 31;
  static isXmas = _WitherStormModConstants.DATE.getMonth() === 11 && _WitherStormModConstants.DATE.getDate() === 25;
};

// BP/src/items/FormidiBlade.ts
import { world as world5, ItemStack as ItemStack3, Player as Player2, EquipmentSlot as EquipmentSlot4, GameMode as GameMode3 } from "@minecraft/server";

// BP/src/exports.ts
import { Entity as Entity2, EquipmentSlot as EquipmentSlot3, GameMode as GameMode2, system as system4 } from "@minecraft/server";

// BP/src/config.ts
import { system, world } from "@minecraft/server";
import {
  ActionFormData,
  ModalFormData,
  FormCancelationReason
} from "@minecraft/server-ui";
var defaultValues = [
  ["witheredSymbiontInvulnerability", true],
  ["blockClusterBeam", true],
  ["blockClusterBeamDelay", 20],
  ["dynamicFlyingHeight", false],
  ["flyingHeight", 90],
  ["dynamicFlyingHeightTime", 30],
  ["normalFlyingSpeed", 0.06],
  ["chasingFlyingSpeed", 0.15],
  ["shouldChaseWhenTargetStopped", true],
  ["bedrockBalancing", true],
  ["evolutionSpeed", 1],
  ["skybox", false],
  ["distantRendering", true],
  ["renderDistance", 12],
  ["constantBlackhole", false]
  // add some more
];
var WitherStormModConfig = class _WitherStormModConfig {
  static #witheredSymbiontInvulnerability = null;
  static #blockClusterBeam = null;
  static #blockClusterBeamDelay = null;
  static #dynamicFlyingHeight = null;
  static #flyingHeight = null;
  static #dynamicFlyingHeightTime = null;
  static #normalFlyingSpeed = null;
  static #chasingFlyingSpeed = null;
  static #shouldChaseWhenTargetStopped = null;
  static #bedrockBalancing = null;
  static #evolutionSpeed = null;
  static #skybox = null;
  static #distantRendering = null;
  static #renderDistance = null;
  static #constantBlackhole = null;
  // more
  static get witheredSymbiontInvulnerability() {
    return this.#witheredSymbiontInvulnerability;
  }
  static get blockClusterBeam() {
    return this.#blockClusterBeam;
  }
  static get blockClusterBeamDelay() {
    return this.#blockClusterBeamDelay;
  }
  static get dynamicFlyingHeight() {
    return this.#dynamicFlyingHeight;
  }
  static get flyingHeight() {
    return this.#flyingHeight;
  }
  static get dynamicFlyingHeightTime() {
    return this.#dynamicFlyingHeightTime;
  }
  static get normalFlyingSpeed() {
    return this.#normalFlyingSpeed;
  }
  static get chasingFlyingSpeed() {
    return this.#chasingFlyingSpeed;
  }
  static get shouldChaseWhenTargetStopped() {
    return this.#shouldChaseWhenTargetStopped;
  }
  static get bedrockBalancing() {
    return this.#bedrockBalancing;
  }
  static get evolutionSpeed() {
    return this.#evolutionSpeed;
  }
  static get skybox() {
    return this.#skybox;
  }
  static get distantRendering() {
    return this.#distantRendering;
  }
  static get renderDistance() {
    return this.#renderDistance;
  }
  static get constantBlackhole() {
    return this.#constantBlackhole;
  }
  // more
  static changeWorldConfigValue = (t, k, v) => {
    const propertyKey = `${WitherStormModConstants.MOD_ID}:${String(k)}`;
    if (t === 0 /* Set */) {
      setProperty(world, propertyKey, v);
      return;
    }
    return getProperty(world, propertyKey);
  };
  static changeValue(key, v) {
    const value = v;
    switch (key) {
      case "witheredSymbiontInvulnerability":
        _WitherStormModConfig.#witheredSymbiontInvulnerability = value;
        break;
      case "blockClusterBeam":
        _WitherStormModConfig.#blockClusterBeam = value;
        break;
      case "blockClusterBeamDelay":
        _WitherStormModConfig.#blockClusterBeamDelay = value;
        break;
      case "dynamicFlyingHeight":
        _WitherStormModConfig.#dynamicFlyingHeight = value;
        break;
      case "flyingHeight":
        _WitherStormModConfig.#flyingHeight = value;
        break;
      case "dynamicFlyingHeightTime":
        _WitherStormModConfig.#dynamicFlyingHeightTime = value;
        break;
      case "normalFlyingSpeed":
        _WitherStormModConfig.#normalFlyingSpeed = value;
        break;
      case "chasingFlyingSpeed":
        _WitherStormModConfig.#chasingFlyingSpeed = value;
        break;
      case "shouldChaseWhenTargetStopped":
        _WitherStormModConfig.#shouldChaseWhenTargetStopped = value;
        break;
      case "bedrockBalancing":
        _WitherStormModConfig.#bedrockBalancing = value;
        break;
      case "evolutionSpeed":
        _WitherStormModConfig.#evolutionSpeed = value;
        break;
      case "skybox":
        _WitherStormModConfig.#skybox = value;
        break;
      case "distantRendering":
        _WitherStormModConfig.#distantRendering = value;
        break;
      case "renderDistance":
        _WitherStormModConfig.#renderDistance = value;
        break;
      case "constantBlackhole":
        _WitherStormModConfig.#constantBlackhole = value;
        break;
      //add some more
      default:
        break;
    }
  }
  changeInsideConfigValue(key, defaultValue) {
    if (_WitherStormModConfig[key] !== null) return;
    const value = defaultValue;
    if (_WitherStormModConfig.changeWorldConfigValue(1 /* Get */, key) === void 0)
      _WitherStormModConfig.changeWorldConfigValue(0 /* Set */, key, value);
    const signValue = _WitherStormModConfig.changeWorldConfigValue(1 /* Get */, key);
    _WitherStormModConfig.changeValue(key, signValue);
  }
  static #changeConfigValue(key, defaultValue) {
    const signValue = defaultValue;
    _WitherStormModConfig.changeWorldConfigValue(0 /* Set */, key, signValue);
    this.changeValue(key, signValue);
  }
  static get changeConfigValue() {
    return this.#changeConfigValue;
  }
  constructor() {
    for (const [key, defaultValue] of defaultValues) {
      if (_WitherStormModConfig[key] !== null) break;
      this.changeInsideConfigValue(key, defaultValue);
    }
  }
};
var configLists = [
  "Presets",
  // 0
  { translate: "entity.witherstormmod:withered_symbiont.name" },
  // 1
  "Tractor Beam",
  // 2
  "Wither Storm Flying",
  // 3
  "Preferences",
  // 4... you know the deal. one block jump for the chicken, one block vertical for beef
  "Evolution Speed Settings",
  { translate: "gui.config.bedrockBalancingOff.title" }
];
async function configFunctions(player) {
  const configUi = new ActionFormData().title("\xA75Cracker's \xA75Wither \xA75Storm \xA75Mod \xA75Config\xA7r");
  for (const configList of configLists) {
    configUi.button(configList);
    if (configList == "Presets") configUi.divider();
  }
  const { selection, cancelationReason } = await configUi.show(player);
  if (!player.isValid) return;
  if (cancelationReason === FormCancelationReason.UserClosed || cancelationReason === FormCancelationReason.UserBusy) return;
  const random = Math.random();
  if (random < 0.3)
    console.info("Hey there! You've found a secret message. More configs will be coming in 0.5.1, Don't tell anyone! ;] (I know you will. Not stopping ya)");
  if (random < 0.2) console.info("also cluster wuz here :3");
  switch (selection) {
    case 0:
      showConfigUi(player, "presets");
      break;
    case 1:
      showConfigUi(player, "symbiont");
      break;
    case 2:
      showConfigUi(player, "beam");
      break;
    case 3:
      showConfigUi(player, "flying");
      break;
    case 4:
      showConfigUi(player, "preferences");
      break;
    case 5:
      showConfigUi(player, "evolutionSpeed");
      break;
    case 6:
      showConfigUi(player, "bedrockBalancing");
      break;
    default:
      break;
  }
}
async function showConfigUi(player, id) {
  switch (id) {
    /**
     * PRESETS
     */
    case "presets":
      {
        const configUi = new ActionFormData().title("Presets");
        configUi.button("High destruction");
        configUi.button("Default");
        configUi.button("Low-end devices");
        const { selection, cancelationReason } = await configUi.show(player);
        if (!player.isValid) return;
        if (cancelationReason === FormCancelationReason.UserClosed) {
          configFunctions(player);
          return;
        }
        if (cancelationReason === FormCancelationReason.UserBusy) return;
        player.playSound("random.orb.ws", { pitch: 1.5 });
        switch (selection) {
          case 0:
            {
              for (const [key, defaultValue] of defaultValues) {
                if (WitherStormModConfig[key] == null) break;
                WitherStormModConfig.changeConfigValue(key, defaultValue);
              }
              WitherStormModConfig.changeConfigValue("blockClusterBeamDelay", 8);
              WitherStormModConfig.changeConfigValue("constantBlackhole", true);
            }
            break;
          case 1:
            {
              for (const [key, defaultValue] of defaultValues) {
                if (WitherStormModConfig[key] == null) break;
                WitherStormModConfig.changeConfigValue(key, defaultValue);
              }
            }
            break;
          case 2:
            {
              for (const [key, defaultValue] of defaultValues) {
                if (WitherStormModConfig[key] == null) break;
                WitherStormModConfig.changeConfigValue(key, defaultValue);
              }
              WitherStormModConfig.changeConfigValue("skybox", false);
              WitherStormModConfig.changeConfigValue("blockClusterBeam", false);
              WitherStormModConfig.changeConfigValue("constantBlackhole", false);
            }
            break;
          default:
            break;
        }
      }
      break;
    /**
     * SYMBIONT CONFIG
     */
    case "symbiont":
      {
        const guitText = "gui.config.attackableWhenNotVulnerable";
        const witheredSymbiont = new ModalFormData().title({ translate: "entity.witherstormmod:withered_symbiont.name" }).toggle({ translate: guitText + `${WitherStormModConfig.witheredSymbiontInvulnerability ? "On" : "Off"}.title` }, { defaultValue: WitherStormModConfig.witheredSymbiontInvulnerability }).label({ translate: guitText + ".description" }).submitButton("Save and exit");
        const { formValues, cancelationReason } = await witheredSymbiont.show(player);
        if (!player.isValid) return;
        if (cancelationReason === FormCancelationReason.UserClosed) {
          configFunctions(player);
          return;
        }
        if (cancelationReason === FormCancelationReason.UserBusy) return;
        const [toggle] = formValues;
        if (WitherStormModConfig.witheredSymbiontInvulnerability !== toggle) {
          player.playSound("random.orb.ws", { pitch: 1.5 });
        }
        WitherStormModConfig.changeConfigValue("witheredSymbiontInvulnerability", toggle);
        dimensions.forEach((dimension) => {
          const symbionts = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":withered_symbiont" });
          symbionts.forEach((entity) => entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability", toggle));
        });
      }
      break;
    /**
     * BEAM CONFIG
     */
    case "beam":
      {
        const ui = new ModalFormData().title({ translate: "Tractor Beam" }).toggle({ translate: "gui.config.tractorBeamPickupBlocks" }, { defaultValue: WitherStormModConfig.blockClusterBeam }).label({ translate: "gui.config.tractorBeamPickupBlocks.description" }).divider().slider({ translate: "gui.config.tractorBeamPickupDelay" }, 8, 40, { defaultValue: WitherStormModConfig.blockClusterBeamDelay }).label({ translate: "gui.config.tractorBeamPickupDelay.description" }).divider().submitButton("Save and exit");
        const { formValues, cancelationReason } = await ui.show(player);
        if (!player.isValid) return;
        if (cancelationReason === FormCancelationReason.UserClosed) {
          configFunctions(player);
          return;
        }
        if (cancelationReason === FormCancelationReason.UserBusy) return;
        const [toggleBoo, toggleNum] = formValues?.filter((item) => item !== void 0);
        if (WitherStormModConfig.blockClusterBeam !== toggleBoo || WitherStormModConfig.blockClusterBeamDelay !== toggleNum) {
          player.playSound("random.orb.ws", { pitch: 1.5 });
        }
        WitherStormModConfig.changeConfigValue("blockClusterBeam", toggleBoo);
        WitherStormModConfig.changeConfigValue("blockClusterBeamDelay", toggleNum);
        dimensions.forEach((dimension) => {
          const heads = dimension.getEntities({ families: ["wither_storm_head"] });
          heads.forEach((entity) => setProperty(entity, WitherStormModConstants.MOD_ID + ":tractor_beam_pick", toggleBoo));
        });
      }
      break;
    /**
     * FLYING CONFIG
     */
    case "flying":
      {
        const ui = new ModalFormData().title("Wither Storm Flying").toggle("Dynamic Flying Height", { defaultValue: WitherStormModConfig.dynamicFlyingHeight }).slider("Static Flying Height (8-120)", 8, 120, { defaultValue: WitherStormModConfig.flyingHeight }).slider("Dynamic Height Switch Interval (10-120s)", 10, 120, { defaultValue: WitherStormModConfig.dynamicFlyingHeightTime }).slider("Normal Flying Speed (0.01-0.20)", 0.01, 0.2, { defaultValue: WitherStormModConfig.normalFlyingSpeed, valueStep: 0.01 }).slider("Chasing Flying Speed (0.05-0.30)", 0.05, 0.3, { defaultValue: WitherStormModConfig.chasingFlyingSpeed, valueStep: 0.01 }).toggle("Chase When Target Stopped", { defaultValue: WitherStormModConfig.shouldChaseWhenTargetStopped }).submitButton("Save and exit");
        const { formValues, cancelationReason } = await ui.show(player);
        if (!player.isValid) return;
        if (cancelationReason === FormCancelationReason.UserClosed) {
          configFunctions(player);
          return;
        }
        if (cancelationReason === FormCancelationReason.UserBusy) return;
        const [dynamicHeight, staticHeight, switchTime, normalSpeed, chasingSpeed, chaseStopped] = formValues;
        const changed = WitherStormModConfig.dynamicFlyingHeight !== dynamicHeight || WitherStormModConfig.flyingHeight !== staticHeight || WitherStormModConfig.dynamicFlyingHeightTime !== switchTime || WitherStormModConfig.normalFlyingSpeed !== normalSpeed || WitherStormModConfig.chasingFlyingSpeed !== chasingSpeed || WitherStormModConfig.shouldChaseWhenTargetStopped !== chaseStopped;
        if (changed) {
          player.playSound("random.orb.ws", { pitch: 1.5 });
        }
        WitherStormModConfig.changeConfigValue("dynamicFlyingHeight", dynamicHeight);
        WitherStormModConfig.changeConfigValue("flyingHeight", staticHeight);
        WitherStormModConfig.changeConfigValue("dynamicFlyingHeightTime", switchTime);
        WitherStormModConfig.changeConfigValue("normalFlyingSpeed", normalSpeed);
        WitherStormModConfig.changeConfigValue("chasingFlyingSpeed", chasingSpeed);
        WitherStormModConfig.changeConfigValue("shouldChaseWhenTargetStopped", chaseStopped);
      }
      break;
    /**
     * PREFERENCES CONFIG
     */
    case "preferences":
      {
        const ui = new ModalFormData().title("Preferences").toggle("Custom skybox - \xA76EXPERIMENTAL", { defaultValue: WitherStormModConfig.skybox }).label("Specifies custom skybox should be applied whenever the storm reaches it's later phase or make it easier to see far away.\n\xA7cDisable this option if you are experiencing rendering/compatibility issues, flickering or if you are using Vibrant Visuals \n\xA7e\xA7lDefault Value: true").divider().slider("Skybox render distance", 8, 76, { defaultValue: player.getProperty(WitherStormModConstants.MOD_ID + ":render_distance") }).label("\xA7cUsing your current render distance (or below) is recommended\n\xA7rSpecifies the dark skybox's render distance").divider().toggle("Distant rendering", { defaultValue: WitherStormModConfig.distantRendering }).label("Specifies if the wither storm should be rendered from far away \n\xA7e\xA7lDefault Value: true").divider().toggle("Constant blackhole", { defaultValue: WitherStormModConfig.constantBlackhole }).label("\xA7cCAUTION THIS WILL BE EXTREMELY LAGGY, THIS SETS THE WITHER\nSTORM TO HAVE NO SMALL CLUSTER\nCOOLDOWN\n\xA7e\xA7lDefault Value: false").divider().toggle("Screen flash", { defaultValue: !player.hasTag("noScreenFlash") }).label("Specifies if a white overlay is applied during the Formidibomb's explosion\n\xA7e\xA7lDefault Value: true").submitButton("Save and exit");
        const { formValues, cancelationReason } = await ui.show(player);
        if (!player.isValid) return;
        if (cancelationReason === FormCancelationReason.UserClosed) {
          configFunctions(player);
          return;
        }
        if (cancelationReason === FormCancelationReason.UserBusy) return;
        const [skybox, renderDistance, distantRendering, constantBlackhole, screenFlashing] = formValues?.filter((item) => item !== void 0);
        const changed = WitherStormModConfig.skybox !== skybox || WitherStormModConfig.distantRendering !== distantRendering || player.getProperty(WitherStormModConstants.MOD_ID + ":render_distance") !== renderDistance || WitherStormModConfig.constantBlackhole !== constantBlackhole || !player.hasTag("noScreenFlash") !== screenFlashing;
        if (changed) {
          player.playSound("random.orb.ws", { pitch: 1.5 });
        }
        const foundWitherStorm = player.dimension.getEntities({ location: player.location, maxDistance: 410 }).filter((s) => isWitherStorm(s) && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead")).length > 0;
        if (skybox == false) {
          if (!foundWitherStorm && player.dimension.getEntities().filter((s) => isWitherStorm(s)).length > 0) player.runCommand("fog @s remove stormfog");
        } else if (!foundWitherStorm && player.dimension.getEntities().filter((s) => isWitherStorm(s)).length > 0) player.runCommand("fog @s push witherstormmod:phase4fog stormfog");
        WitherStormModConfig.changeConfigValue("skybox", skybox);
        WitherStormModConfig.changeConfigValue("distantRendering", distantRendering);
        WitherStormModConfig.changeConfigValue("renderDistance", renderDistance);
        WitherStormModConfig.changeConfigValue("constantBlackhole", constantBlackhole);
        player.setProperty(WitherStormModConstants.MOD_ID + ":render_distance", renderDistance);
        if (!screenFlashing) {
          player.addTag("noScreenFlash");
        } else player.removeTag("noScreenFlash");
      }
      break;
    /**
     * BEDROCK BALANCING CONFIG
     */
    case "bedrockBalancing":
      {
        const guitText = "gui.config.bedrockBalancing";
        const ui = new ModalFormData().title({ translate: guitText + "Off.title" }).toggle({ translate: guitText + `${WitherStormModConfig.bedrockBalancing ? "On" : "Off"}.title` }, { defaultValue: WitherStormModConfig.bedrockBalancing }).label({ translate: guitText + ".description" }).submitButton("Save and exit");
        const { formValues, cancelationReason } = await ui.show(player);
        if (!player.isValid) return;
        if (cancelationReason === FormCancelationReason.UserClosed) {
          configFunctions(player);
          return;
        }
        if (cancelationReason === FormCancelationReason.UserBusy) return;
        const [toggle] = formValues;
        if (WitherStormModConfig.bedrockBalancing !== toggle) {
          player.playSound("random.orb.ws", { pitch: 1.5 });
        }
        WitherStormModConfig.changeConfigValue("bedrockBalancing", toggle);
      }
      break;
    /**
     * Evolution Speed CONFIG
     */
    case "evolutionSpeed":
      {
        const ui = new ModalFormData().title("Evolution Speed Settings").slider("Evolution Speed Modifier (1 - 100.0)", 1, 100, { defaultValue: WitherStormModConfig.evolutionSpeed * 10 }).label("Java Mod Parity: Scales the block absorption requirement thresholds for the Wither Storm. A higher value means higher block requirements (SLOWER evolution), while a lower value makes it require less blocks (FASTER evolution).\n\xA7aThe final value will then be scaled down to 0.1\n\xA7e\xA7lDefault: 10.0").submitButton("Save and exit");
        const { formValues, cancelationReason } = await ui.show(player);
        if (!player.isValid) return;
        if (cancelationReason === FormCancelationReason.UserClosed) {
          configFunctions(player);
          return;
        }
        if (cancelationReason === FormCancelationReason.UserBusy) return;
        const [speed2] = formValues?.filter((item) => item !== void 0);
        const changed = WitherStormModConfig.evolutionSpeed !== speed2;
        if (changed) {
          player.playSound("random.orb.ws", { pitch: 1.5 });
        }
        WitherStormModConfig.changeConfigValue("evolutionSpeed", speed2 * 0.1);
      }
      break;
  }
}
system.runInterval(() => {
  dimensions.forEach((dimension) => {
    const stormHeads = dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm_head"] });
    const witherStorms = [
      ...dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm_body"] }),
      ...stormHeads
    ];
    const symbionts = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":withered_symbiont" });
    stormHeads.forEach((entity) => {
      const property = getProperty(entity, WitherStormModConstants.MOD_ID + ":tractor_beam_pick");
      let result;
      if (WitherStormModConfig.blockClusterBeam) {
        if (property) return;
        result = true;
      } else {
        if (!property) return;
        result = false;
      }
      setProperty(entity, WitherStormModConstants.MOD_ID + ":tractor_beam_pick", result);
    });
    symbionts.forEach((entity) => {
      const property = entity.getProperty(WitherStormModConstants.MOD_ID + ":invulnerability");
      let result;
      if (WitherStormModConfig.witheredSymbiontInvulnerability) {
        if (property) return;
        result = true;
      } else {
        if (!property) return;
        result = false;
      }
      entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability", result);
    });
    witherStorms.forEach((entity) => {
      const constantBlackholeProp = entity.getProperty(WitherStormModConstants.MOD_ID + ":constant_blackhole");
      let constantBlackhole;
      if (WitherStormModConfig.constantBlackhole) {
        if (constantBlackholeProp) return;
        constantBlackhole = true;
      } else {
        if (!constantBlackholeProp) return;
        constantBlackhole = false;
      }
      entity.setProperty(WitherStormModConstants.MOD_ID + ":constant_blackhole", constantBlackhole);
    });
    witherStorms.forEach((entity) => {
      const distantRenderingProp = entity.getProperty(WitherStormModConstants.MOD_ID + ":distant_rendering");
      let distantRendering;
      if (WitherStormModConfig.distantRendering) {
        if (distantRenderingProp) return;
        distantRendering = true;
      } else {
        if (!distantRenderingProp) return;
        distantRendering = false;
      }
      entity.setProperty(WitherStormModConstants.MOD_ID + ":distant_rendering", distantRendering);
    });
  });
}, 1);

// BP/src/entities/BlockCluster.ts
import {
  world as world3,
  system as system3,
  BlockVolume,
  BlockPermutation
} from "@minecraft/server";

// BP/src/Utils.ts
function isNaturalBlock(typeId) {
  const id = typeId.replace("minecraft:", "");
  if (id.includes("witherstormmod:") || id.includes("command_block")) return true;
  if (id.includes("air") || id.includes("water") || id.includes("lava") || id.includes("fire") || id.startsWith(WitherStormModConstants.MOD_ID + ":")) return true;
  if (id.includes("_ore") || id === "ancient_debris" || id === "quartz_ore") return true;
  if (id.includes("_log") && !id.includes("stripped") || id.includes("waterlily") || id == "melon_block" || id == "pumpkin" || id == "mangrove_roots" || id.includes("_leaves") || id === "cactus" || id === "bamboo") return true;
  if (id.startsWith("stone") || id.startsWith("deepslate") || id.includes("tuff") || id.includes("granite") || id.includes("diorite") || id.includes("andesite") || id === "calcite" || id === "obsidian") return true;
  if (id.includes("dirt_path") || id.includes("dirt") || id.includes("grass") || id === "podzol") return true;
  if (id.includes("sand") || id === "gravel" || id === "hay_block") return true;
  if (id.includes("sculk") || id === "clay" || id === "mycelium" || id === "mud") return true;
  if (id.includes("ice") || id.includes("snow") || id.includes("dripstone") || id === "moss" || id === "vine") return true;
  if (id === "netherrack" || id.includes("basalt") || id.includes("blackstone") || id === "magma" || id === "bedrock") return true;
  if (id.includes("mushroom") || id.includes("terracotta") || id === "hardened_clay" || id === "leaf_litter") return true;
  return false;
}
function meetsRequirements(recipe, block) {
  const req = recipe.requirements;
  if (!req)
    return true;
  if (req.centralBeacon && block.dimension.getEntities({ type: "misc:beam", location: alignToMiddle(block.location), maxDistance: 0.1 }).length > 0 != req.centralBeacon)
    return false;
  return true;
}
function matchesRecipe(entities, recipe) {
  if (entities.length !== recipe.ingredients.length)
    return false;
  const remaining = entities.map((e) => String(e.getDynamicProperty("itemId")));
  for (const ingredient of recipe.ingredients) {
    const index = remaining.findIndex(
      (item) => Array.isArray(ingredient) ? ingredient.includes(item) : item === ingredient
    );
    if (index === -1)
      return false;
    remaining.splice(index, 1);
  }
  return true;
}
var BEACON_RECIPES = [
  // mobs
  {
    ingredients: [
      "minecraft:wither_skeleton_skull",
      "minecraft:wither_skeleton_skull",
      "minecraft:wither_skeleton_skull"
    ],
    result: {
      entity: {
        typeId: "minecraft:ender_dragon",
        spawnEvent: "storm_phase4"
      }
    }
  },
  {
    ingredients: [
      "minecraft:wither_skeleton_skull",
      "witherstormmod:tainted_dust_block",
      "witherstormmod:infected_flesh_block",
      "witherstormmod:withered_bone",
      ...Array(2).fill("witherstormmod:withered_flesh")
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      entity: {
        typeId: "witherstormmod:withered_symbiont"
      }
    }
  },
  {
    ingredients: [
      "minecraft:name_tag",
      "witherstormmod:withered_flesh",
      ...Array(8).fill([
        "minecraft:wheat_seeds",
        "minecraft:pitcher_pod",
        "minecraft:torchflower_seeds",
        "minecraft:melon_seeds",
        "minecraft:beetroot_seeds",
        "minecraft:pumpkin_seeds"
      ])
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_parrot"
      }
    }
  },
  {
    ingredients: [
      "minecraft:feather",
      "witherstormmod:withered_flesh",
      "witherstormmod:withered_bone"
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_chicken"
      }
    }
  },
  {
    ingredients: [
      ...Array(3).fill("minecraft:gunpowder"),
      ...Array(3).fill("witherstormmod:tainted_dust")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_creeper"
      }
    }
  },
  {
    ingredients: [
      ...Array(3).fill("minecraft:porkchop"),
      ...Array(3).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_pig"
      }
    }
  },
  {
    ingredients: [
      ...Array(16).fill("minecraft:porkchop")
    ],
    result: {
      entity: {
        typeId: "minecraft:pig",
        nameTag: "Reuben",
        spawnEvent: "minecraft:entity_born"
      }
    }
  },
  {
    ingredients: [
      ...Array(3).fill("minecraft:bone"),
      ...Array(3).fill("witherstormmod:withered_bone")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_skeleton"
      }
    }
  },
  {
    ingredients: [
      "minecraft:crossbow",
      ...Array(2).fill("minecraft:arrow"),
      ...Array(3).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_pillager"
      }
    }
  },
  {
    ingredients: [
      "minecraft:iron_axe",
      "minecraft:emerald",
      ...Array(4).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_vindicator"
      }
    }
  },
  {
    ingredients: [
      "minecraft:name_tag",
      ...Array(2).fill("minecraft:bone"),
      ...Array(3).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_wolf"
      }
    }
  },
  {
    ingredients: [
      ...Array(2).fill("minecraft:beef"),
      ...Array(2).fill("minecraft:leather"),
      ...Array(2).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_cow"
      }
    }
  },
  {
    ingredients: [
      ...Array(2).fill("minecraft:beef"),
      ...Array(2).fill("witherstormmod:tainted_mushroom"),
      ...Array(2).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_cow"
      }
    }
  },
  {
    ingredients: [
      "minecraft:name_tag",
      ...Array(2).fill([
        "minecraft:salmon",
        "minecraft:cooked_salmon",
        "minecraft:cod",
        "minecraft:cooked_cod",
        "minecraft:pufferfish",
        "minecraft:tropical_fish"
      ])
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_cat"
      }
    }
  },
  {
    ingredients: [
      "minecraft:phantom_membrane",
      ...Array(2).fill("witherstormmod:withered_bone"),
      ...Array(2).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_phantom"
      }
    }
  },
  {
    ingredients: [
      "minecraft:golden_apple",
      ...Array(2).fill("minecraft:emerald"),
      ...Array(2).fill("minecraft:rotten_flesh"),
      ...Array(2).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_zombie_villager"
      }
    }
  },
  {
    ingredients: [
      ...Array(2).fill("witherstormmod:withered_spider_eye"),
      ...Array(2).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_spider"
      }
    }
  },
  {
    ingredients: [
      ...Array(4).fill("minecraft:honeycomb"),
      ...Array(2).fill("minecraft:honey_bottle"),
      ...Array(2).fill("witherstormmod:withered_flesh")
    ],
    result: {
      entity: {
        typeId: "witherstormmod:sickened_bee"
      }
    }
  },
  // items & blocks
  {
    ingredients: [
      ...Array(6).fill("minecraft:sand")
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:tainted_sand",
        amount: 1
      }
    }
  },
  {
    ingredients: [
      ...Array(4).fill("witherstormmod:tainted_flesh_block"),
      "witherstormmod:tainted_dust",
      "minecraft:carrot",
      "witherstormmod:command_block_sword"
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:eye_of_the_storm",
        amount: 1
      }
    }
  },
  {
    ingredients: [
      ...Array(6).fill("minecraft:end_crystal"),
      "witherstormmod:formidibomb",
      "witherstormmod:command_block_sword"
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:formidi_blade",
        amount: 1
      }
    }
  },
  {
    ingredients: [
      ...Array(3).fill("minecraft:torch")
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:tainted_torch",
        amount: 1
      }
    }
  },
  {
    ingredients: [
      ...Array(6).fill("minecraft:redstone")
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:tainted_dust",
        amount: 1
      }
    }
  },
  {
    ingredients: [
      ...Array(6).fill("minecraft:rotten_flesh")
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:withered_flesh",
        amount: 1
      }
    }
  },
  {
    ingredients: [
      ...Array(6).fill("minecraft:spider_eye")
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:withered_spider_eye",
        amount: 1
      }
    }
  },
  {
    ingredients: [
      ...Array(6).fill("minecraft:bone")
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:withered_bone",
        amount: 1
      }
    }
  },
  {
    ingredients: [
      ...Array(6).fill("minecraft:cobblestone")
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:tainted_cobblestone",
        amount: 1
      }
    }
  },
  {
    ingredients: [
      ...Array(6).fill("minecraft:dirt")
    ],
    requirements: {
      centralBeacon: true
    },
    result: {
      item: {
        typeId: "witherstormmod:tainted_dirt",
        amount: 1
      }
    }
  }
];
var tainted_blocks = [
  WitherStormModConstants.MOD_ID + ":tainted_jack_o_lantern",
  WitherStormModConstants.MOD_ID + ":tainted_carved_pumpkin",
  WitherStormModConstants.MOD_ID + ":tainted_dirt",
  WitherStormModConstants.MOD_ID + ":tainted_cobblestone",
  WitherStormModConstants.MOD_ID + ":tainted_cobblestone_stairs",
  WitherStormModConstants.MOD_ID + ":tainted_cobblestone_slab",
  WitherStormModConstants.MOD_ID + ":tainted_stone",
  WitherStormModConstants.MOD_ID + ":tainted_dust_block",
  WitherStormModConstants.MOD_ID + ":tainted_planks",
  WitherStormModConstants.MOD_ID + ":tainted_slab",
  WitherStormModConstants.MOD_ID + ":tainted_stairs",
  WitherStormModConstants.MOD_ID + ":tainted_glass",
  WitherStormModConstants.MOD_ID + ":tainted_sand",
  WitherStormModConstants.MOD_ID + ":tainted_pumpkin",
  WitherStormModConstants.MOD_ID + ":tainted_skeleton_wall",
  WitherStormModConstants.MOD_ID + ":tainted_zombie_lying",
  WitherStormModConstants.MOD_ID + ":tainted_zombie_sitting",
  WitherStormModConstants.MOD_ID + ":tainted_zombie_wall",
  WitherStormModConstants.MOD_ID + ":tainted_skull_ceiling",
  WitherStormModConstants.MOD_ID + ":tainted_leaves",
  WitherStormModConstants.MOD_ID + ":tainted_flesh_veins",
  WitherStormModConstants.MOD_ID + ":tainted_flesh_block",
  WitherStormModConstants.MOD_ID + ":tainted_mushroom",
  WitherStormModConstants.MOD_ID + ":tainted_cut_sandstone",
  WitherStormModConstants.MOD_ID + ":stripped_tainted_log",
  WitherStormModConstants.MOD_ID + ":tainted_wood",
  WitherStormModConstants.MOD_ID + ":withered_phlegm_block",
  WitherStormModConstants.MOD_ID + ":stripped_tainted_wood"
];

// BP/src/entities/WitherStormHead.ts
import {
  world as world2,
  system as system2,
  EntityDamageCause,
  GameMode,
  Player,
  EquipmentSlot
} from "@minecraft/server";
import {
  Entity
} from "@minecraft/server";
var targets = /* @__PURE__ */ new Map();
function wrapDegrees(degrees) {
  let wrapped = degrees % 360;
  if (wrapped >= 180) wrapped -= 360;
  if (wrapped < -180) wrapped += 360;
  return wrapped;
}
var rotationStates = /* @__PURE__ */ new Map();
var headPosStates = /* @__PURE__ */ new Map();
var carrierRotStates = /* @__PURE__ */ new Map();
function lerpAngle(current, target2, factor) {
  const diff = wrapDegrees(target2 - current);
  return wrapDegrees(current + diff * factor);
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function hashId(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function getOrCreateRotationState(head) {
  let state = rotationStates.get(head.id);
  if (!state) {
    const rot = head.getRotation();
    state = {
      currentXRot: rot.x,
      currentYRot: rot.y,
      lerpXRot: rot.x,
      lerpYRot: rot.y,
      lerpXSteps: 0,
      lerpYSteps: 0
    };
    rotationStates.set(head.id, state);
  }
  return state;
}
function lookAtLockedBlock(head, state, newHeadLoc) {
  if (!head?.isValid) return false;
  const x = getProperty(head, "lockedBlockX");
  const y = getProperty(head, "lockedBlockY");
  const z = getProperty(head, "lockedBlockZ");
  if (x === void 0 || y === void 0 || z === void 0) return false;
  const blockLoc = { x, y, z };
  const dimension = head.dimension;
  if (!dimension.isChunkLoaded(blockLoc)) return false;
  const block = dimension.getBlock(blockLoc);
  if (!block) return false;
  system2.runTimeout(() => {
    if (dimension.isChunkLoaded(blockLoc)) {
      const b = dimension.getBlock(blockLoc);
      if (b) b.setType("minecraft:air");
    }
  }, 800);
  if (isNaturalBlock(block.typeId) || block.isAir) {
    setProperty(head, "lockedBlockX", void 0);
    setProperty(head, "lockedBlockY", void 0);
    setProperty(head, "lockedBlockZ", void 0);
    return false;
  }
  const dx = x + 0.5 - (newHeadLoc ? newHeadLoc.x : head.location.x);
  const dy = y + 0.5 - (newHeadLoc ? newHeadLoc.y : head.location.y);
  const dz = z + 0.5 - (newHeadLoc ? newHeadLoc.z : head.location.z);
  const yaw = Math.atan2(-dx, dz) * 180 / Math.PI;
  const horizontalDistance = Math.sqrt(dx * dx + dz * dz) || 1e-3;
  const pitch = -Math.atan2(dy, horizontalDistance) * 180 / Math.PI;
  if (state) {
    state.currentYRot = yaw;
    state.currentXRot = Math.max(-90, Math.min(90, pitch));
  }
  return true;
}
function calculateWitherStormHeadRotation(head, parent, state, newHeadLoc) {
  const currentRot = {
    x: state.currentXRot,
    y: state.currentYRot
  };
  if (head.hasTag("NoAI")) return { x: 0, y: parent.getRotation().y };
  const headPos = newHeadLoc ?? head.getHeadLocation();
  const hasBeam = head.getProperty(WitherStormModConstants.MOD_ID + ":has_beam");
  const isTargetLocked = getProperty(head, WitherStormModConstants.MOD_ID + ":target_locked");
  const hasFoundTarget = getProperty(head, WitherStormModConstants.MOD_ID + ":has_found_target");
  let target2;
  let closestDistSq = 196 * 196;
  const markVariantComp = parent.getComponent("mark_variant");
  const phase = markVariantComp ? markVariantToPhase(parent.typeId, markVariantComp.value) : 1;
  const isSevered = phase === 6 || phase === 6.5 || phase === 7 || phase === 7.5;
  for (const [targetId, headId] of targets) {
    if (headId === head.id) {
      targets.delete(targetId);
    }
  }
  setProperty(head, "isSevered", isSevered);
  for (const entity of head.dimension.getEntities({
    location: headPos,
    maxDistance: isSevered ? 256 : 196,
    excludeFamilies: ["wither_storm", "block", "misc_sky", "ray", "inanimate"],
    excludeTypes: [
      WitherStormModConstants.MOD_ID + ":flaming_wither_skull",
      WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull",
      WitherStormModConstants.MOD_ID + ":falling_block",
      "minecraft:falling_block",
      "minecraft:boat",
      "minecraft:armor_stand",
      "minecraft:painting",
      "minecraft:tnt",
      "minecraft:salmon",
      "minecraft:cod",
      "minecraft:tropical_fish",
      "minecraft:squid",
      "minecraft:drowned",
      "minecraft:phantom",
      "minecraft:item",
      WitherStormModConstants.MOD_ID + ":skybox",
      "minecraft:minecart",
      "minecraft:chest_minecart",
      "minecraft:tnt_minecart",
      "minecraft:hopper_minecart",
      "minecraft:command_block_minecart",
      "minecraft:boat",
      "minecraft:chest_boat",
      "minecraft:xp_orb",
      "misc:phlegm_container"
    ],
    closest: 3
  })) {
    if (!head.getProperty(WitherStormModConstants.MOD_ID + ":has_beam") || !entity.getComponent("type_family") || entity.id === head.id || entity.id === parent.id || entity.getComponent("projectile") || !entity || !entity?.isValid || entity instanceof Player && (entity.getGameMode() == GameMode.Creative || entity.getGameMode() == GameMode.Spectator || isPlayerUnderground(entity)) || entity instanceof Player && head.hasTag("symbiont") || entity.getEffect("minecraft:invisibility") || entity instanceof Player && entity.isSneaking && entity.getComponent("equippable") && (entity.getComponent("equippable")?.getEquipment(EquipmentSlot.Mainhand) && entity.getComponent("equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId.includes("shield") || entity.getComponent("equippable")?.getEquipment(EquipmentSlot.Offhand) && entity.getComponent("equippable")?.getEquipment(EquipmentSlot.Offhand)?.typeId.includes("shield")) || entity.typeId == "minecraft:slime" && entity.getComponent("variant")?.value == 1 || entity.typeId == WitherStormModConstants.MOD_ID + ":formidibomb" && !entity.hasTag("pick_up") || getCeilingBlock(entity.dimension, entity.location)) continue;
    const targetedEntity = targets.get(entity.id);
    if (targetedEntity && targetedEntity !== head.id)
      continue;
    const pos = entity.getHeadLocation?.() ?? entity.location;
    const dx = pos.x - headPos.x;
    const dy2 = pos.y - headPos.y;
    const dz = pos.z - headPos.z;
    const distSq = dx * dx + dy2 * dy2 + dz * dz;
    if (distSq < closestDistSq) {
      closestDistSq = distSq;
      target2 = entity;
    }
  }
  if (target2 && head.getDynamicProperty(WitherStormModConstants.MOD_ID + ":has_target")) {
    if (!head.getDynamicProperty("trackingTarget")) {
      state.currentXRot = head.getRotation().x;
      setProperty(head, "trackingTarget", true);
    }
    const pos = target2.getHeadLocation?.() ?? target2.location;
    const dx = pos.x - headPos.x;
    const dy2 = pos.y - headPos.y;
    const dz = pos.z - headPos.z;
    const horizontal = Math.sqrt(dx * dx + dz * dz);
    const yaw = Math.atan2(-dx, dz) * 180 / Math.PI;
    const pitch = -Math.atan2(dy2, horizontal) * 180 / Math.PI;
    const parentYaw2 = parent.getRotation().y;
    const yawDiff = Math.abs(wrapDegrees(yaw - parentYaw2));
    if (yawDiff <= 110) {
      targets.set(target2.id, head.id);
      setProperty(target2, "targeted", true);
      setProperty(head, WitherStormModConstants.MOD_ID + ":target_locked", true);
      state.currentYRot = lerpAngle(
        state.currentYRot,
        yaw,
        target2.getComponent("type_family")?.hasTypeFamily("rocket") ? 0.4 : 0.04
      );
      state.currentXRot = lerp(
        state.currentXRot,
        pitch,
        target2.getComponent("type_family")?.hasTypeFamily("rocket") ? 0.4 : 0.04
      );
      return {
        x: state.currentXRot,
        y: state.currentYRot
      };
    }
  }
  for (const [targetId, headId] of targets) {
    if (headId === head.id) {
      targets.delete(targetId);
      break;
    }
  }
  setProperty(head, "lockPitch", void 0);
  setProperty(head, "prevXrot", void 0);
  setProperty(head, "trackingTarget", void 0);
  setProperty(head, WitherStormModConstants.MOD_ID + ":target_locked", false);
  const parentYaw = parent.getRotation().y;
  if (state.nextTurnTime === void 0)
    state.nextTurnTime = system2.currentTick + 40 + rangeValue(80, 140);
  if (state.turnSpeed === void 0)
    state.turnSpeed = 0.1;
  if (system2.currentTick >= state.nextTurnTime && !hasFoundTarget) {
    const seed = hashId(head.id + "|" + system2.currentTick);
    const r1 = (seed & 65535) / 65535;
    const r2 = (seed >>> 16 & 65535) / 65535;
    const randomYaw = (r1 * 2 - 1) * 90;
    state.lerpYRot = Math.max(
      -90,
      Math.min(90, randomYaw)
    );
    state.lerpXRot = (r2 * 2 - 1) * 2.8;
    state.nextTurnTime = system2.currentTick + Math.ceil(rangeValue(60, 100));
    if (hasBeam) state.turnSpeed = state.turnSpeed == 0 ? 0.04 : 0;
    if (!isTargetLocked)
      setProperty(head, WitherStormModConstants.MOD_ID + ":has_target", Math.random() <= 0.1 ? true : void 0);
  }
  if (!hasBeam) {
    state.turnSpeed = 0.8;
    setProperty(head, WitherStormModConstants.MOD_ID + ":has_found_target", void 0);
  }
  if (!head.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) state.turnSpeed = 1.3;
  if (head.dimension.getEntities({ location: head.location, maxDistance: 192 }).find((s) => s.getComponent("type_family")?.hasTypeFamily("rocket"))) {
  }
  state.lerpXRot ??= 0;
  state.lerpYRot ??= 0;
  state.idleX ??= 0;
  state.idleY ??= 0;
  state.idleX = lerp(
    state.idleX,
    state.lerpXRot,
    state.turnSpeed
  );
  state.idleY = lerpAngle(
    state.idleY,
    state.lerpYRot,
    state.turnSpeed
  );
  const hs = hashId(head.id);
  const p1 = 160 + (hs >>> 28 & 15) - 7;
  const p2 = Math.floor(p1 * 0.63);
  const p3 = Math.floor(p1 * 1.71);
  const t1 = (system2.currentTick + hs % p1) * Math.PI * 2 / p1;
  const t2 = (system2.currentTick + hs * 3 % p2) * Math.PI * 2 / p2;
  const t3 = (system2.currentTick + hs * 7 % p3) * Math.PI * 2 / p3;
  const amp = 35;
  let yawT = wrapDegrees(
    parentYaw + Math.sin(t1) * amp * 0.55 + Math.sin(t2) * amp * 0.25 + state.idleY
  );
  let pitchT = Math.sin(t3) * (isSevered ? 1.1 : 1.7) + state.idleX;
  let dy = wrapDegrees(yawT - parentYaw);
  const lock = isSevered ? 70 : 110;
  dy = Math.max(-lock, Math.min(lock, dy));
  yawT = parentYaw + dy;
  pitchT = isSevered ? Math.max(-6, Math.min(78, pitchT)) : Math.max(-65, Math.min(65, pitchT));
  const nextYaw = lerpAngle(
    currentRot.y,
    yawT,
    state.turnSpeed
  );
  const nextPitch = lerp(
    currentRot.x,
    pitchT,
    state.turnSpeed
  );
  state.currentXRot = nextPitch;
  state.currentYRot = nextYaw;
  return {
    x: 43 + Math.abs(nextPitch * 4),
    y: state.currentYRot
  };
}
function updateHeadPositions(witherStorm) {
  if (!witherStorm?.isValid) return;
  const markVariantComp = witherStorm.getComponent("mark_variant");
  if (!markVariantComp) return;
  const heads = witherStorm.dimension.getEntities({
    families: ["wither_storm_head"]
  }).filter((head) => getProperty(head, "stormId") === witherStorm.id);
  const phase = markVariantToPhase(witherStorm.typeId, markVariantComp.value);
  heads.forEach((head) => {
    if (!head?.isValid) return;
    const headPos = getProperty(head, "head_pos");
    const hasFoundTarget = getProperty(head, WitherStormModConstants.MOD_ID + ":has_found_target");
    if (!witherStorm) head.remove();
    try {
      const headPosition = {
        severeds: [
          relativePosition(witherStorm, 0, 13.4, 12),
          relativePosition(
            witherStorm,
            59.425 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_x") * 0.43,
            21 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_y_idle") * 0.43,
            46 - witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_z") * 0.43
          ),
          relativePosition(
            witherStorm,
            -61.425 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_x") * 0.43,
            21 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_y_idle") * 0.43,
            45.4 - witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_z") * 0.43
          )
        ],
        severeds_9_heads: [
          relativePosition(witherStorm, 0, 13.4, 12),
          relativePosition(
            witherStorm,
            59.425 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_x") * 0.43,
            21 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_y_idle") * 0.43,
            46 - witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_z") * 0.43
          ),
          relativePosition(
            witherStorm,
            -61.425 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_x") * 0.43,
            21 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_y_idle") * 0.43,
            45.4 - witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_z") * 0.43
          ),
          relativePosition(witherStorm, 7.8, 27.5, 18),
          relativePosition(witherStorm, -11.6, 27.1, 12.6),
          relativePosition(
            witherStorm,
            57 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_x") * 0.43,
            21 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_y_idle") * 0.43,
            43.5 - witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_z") * 0.43
          ),
          relativePosition(
            witherStorm,
            68 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_x") * 0.43,
            21 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_y_idle") * 0.43,
            46.5 - witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_z") * 0.43
          ),
          relativePosition(
            witherStorm,
            -56.425 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_x") * 0.43,
            21 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_y_idle") * 0.43,
            41.2 - witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_z") * 0.43
          ),
          relativePosition(
            witherStorm,
            -66.425 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_x") * 0.43,
            21 + witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_y_idle") * 0.43,
            45.8 - witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_z") * 0.43
          )
        ],
        destroyer: [
          relativePosition(witherStorm, 0, 13.4, 12),
          relativePosition(witherStorm, 7.8, 26.5, 19.7),
          relativePosition(witherStorm, -11.6, 27.1, 12.6)
        ]
      };
      const pos = phase >= 4 && phase <= 5.5 ? headPosition.destroyer : phase == 6 ? headPosition.severeds : phase > 6 ? headPosition.severeds_9_heads : void 0;
      if (pos && pos[headPos] !== void 0) {
        const targetPos = pos[headPos];
        const state = getOrCreateRotationState(head);
        const nextRot = calculateWitherStormHeadRotation(head, witherStorm, state, targetPos);
        head.teleport(targetPos);
        const x = getProperty(head, "lockedBlockX");
        const y = getProperty(head, "lockedBlockY");
        const z = getProperty(head, "lockedBlockZ");
        if (lookAtLockedBlock(head, state, head.location)) {
          head.lookAt({ x, y, z });
        } else
          head.setRotation(
            {
              x: Math.min(getProperty(head, WitherStormModConstants.MOD_ID + ":has_target") ? 72.5 : 50, nextRot.x),
              y: hasFoundTarget ? head.getRotation().y : nextRot.y
            }
          );
      } else if (head.isValid) head.remove();
    } catch {
      if (head.isValid) head.remove();
    }
  });
}
var headHurtTimers = /* @__PURE__ */ new Map();
system2.runInterval(() => {
  const processedHeads = /* @__PURE__ */ new Set();
  for (const dimension of dimensions) {
    const stormHeads = dimension.getEntities({ families: ["wither_storm_head"] });
    const witherStorms = dimension.getEntities({ type: "minecraft:ender_dragon" });
    for (const stormHead of stormHeads) {
      if (!stormHead.isValid)
        continue;
      processedHeads.add(stormHead.id);
      const stormId = getProperty(stormHead, "stormId");
      const stormExists = witherStorms.some(
        (storm) => storm.id === stormId && !storm.getProperty(
          WitherStormModConstants.MOD_ID + ":death"
        ) && !storm.getProperty(
          WitherStormModConstants.MOD_ID + ":is_playing_dead"
        )
      );
      if (stormHead.typeId === "minecraft:ender_dragon" && !stormExists) {
        stormHead.remove();
        continue;
      }
      let timer = headHurtTimers.get(stormHead.id) ?? 0;
      timer++;
      if (timer >= rangeValue(60, 120)) {
        timer = 0;
        if (!stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) {
          if (Math.random() < 0.3) {
            stormHead.playAnimation("animation.wither_storm_head.hurt");
            playSound(stormHead.dimension, stormHead.location, 250, "mob.wither_storm.hurt", 4);
          } else if (Math.random() > 0.7) {
            stormHead.playAnimation("animation.wither_storm_head.shake");
          }
        }
      }
      headHurtTimers.set(stormHead.id, timer);
      if (system2.currentTick % 3 !== 0 || !stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) continue;
      const targets2 = dimension.getEntities({
        location: stormHead.location,
        maxDistance: 6,
        closest: 1,
        excludeFamilies: ["wither_storm", "block", "misc_sky", "ray"]
      });
      for (const target2 of targets2) {
        if (!target2.isValid) continue;
        if (target2.typeId == "minecraft:creeper") target2.triggerEvent("minecraft:start_exploding_near");
        target2.applyDamage(4, { cause: EntityDamageCause.wither });
      }
    }
  }
  for (const id of headHurtTimers.keys()) {
    if (!processedHeads.has(id))
      headHurtTimers.delete(id);
  }
  for (const id of rotationStates.keys()) {
    if (!processedHeads.has(id)) {
      rotationStates.delete(id);
      headPosStates.delete(id);
      carrierRotStates.delete(id);
    }
  }
});
system2.runInterval(() => {
  for (const dimension of dimensions) {
    const stormHeads = dimension.getEntities({
      type: "minecraft:ender_dragon",
      families: ["wither_storm_head"]
    });
    for (const stormHead of stormHeads) {
      if (rangeValue(0, 8) <= 1) stormHead.triggerEvent("shoot");
    }
  }
}, rangeValue(80, 100));
world2.afterEvents.entityDie.subscribe((event) => {
  const entity = event.deadEntity;
  if (!entity?.isValid || entity.getComponent("type_family")?.hasTypeFamily("wither_storm")) return;
  const head = entity.dimension.getEntities({ location: entity.location, families: ["wither_storm_head"], maxDistance: 7 })[0];
  if (head) head.playAnimation("animation.wither_storm_head.bite");
});
world2.afterEvents.entityHurt.subscribe(({ damageSource: { damagingEntity }, hurtEntity }) => {
  if (!hurtEntity?.isValid || !hurtEntity) return;
  const hurtId = hurtEntity.typeId;
  if (damagingEntity?.typeId === "minecraft:ender_dragon") {
    if (!hurtEntity.getComponent("type_family")?.hasTypeFamily("wither_storm_head")) return;
    if (hurtEntity.getComponent("type_family")?.hasTypeFamily("player") || hurtEntity.hasComponent("projectile")) return;
    if (hurtId === "minecraft:creeper") {
      hurtEntity.triggerEvent("minecraft:start_exploding_near");
      return;
    }
    hurtEntity.kill();
  }
});
world2.beforeEvents.entityHurt.subscribe((data) => {
  const { damageSource, hurtEntity, damage } = data;
  const { cause, damagingEntity } = damageSource;
  const ridingEntity = hurtEntity.getComponent("riding")?.entityRidingOn;
  if (hurtEntity.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head") {
    if (cause === EntityDamageCause.magic) {
      data.cancel = true;
      return;
    }
    const variant = [
      (hurtEntity.getComponent("variant")?.value ?? 0) === 2,
      hurtEntity.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")
    ];
    const result = variant.every((t) => !!t) ? false : true;
    data.cancel = result;
    if (result) {
      system2.run(() => {
        if (ridingEntity?.isValid) {
          ridingEntity.applyDamage(damage, { cause, damagingEntity: damagingEntity?.isValid ? damagingEntity : void 0 });
        }
      });
      return;
    } else {
      system2.run(() => {
        if (hurtEntity?.isValid) {
          hurtEntity.getComponent("health")?.resetToMaxValue();
        }
      });
    }
  }
  if (damagingEntity?.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head") {
    damageSource.damagingEntity = ridingEntity;
  }
});
world2.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
  if (!entity?.isValid) return;
  if (eventId.startsWith("phase")) {
    if (entity.typeId != WitherStormModConstants.MOD_ID + ":commanded_wither_head") return;
    if ((entity.getComponent("variant")?.value ?? 0) === 3) return;
    const ridingComp = entity.getComponent("riding");
    const riding = ridingComp?.entityRidingOn;
    if (!riding?.isValid || !riding) return;
    const markVariant = riding.getComponent("mark_variant")?.value ?? 0;
    const evId = `phase${markVariant < 4 ? "0" : "2"}`;
    if (eventId === evId) return;
    entity.triggerEvent(evId);
  }
});
function offsetView(entity, degrees = 9) {
  const dir = entity.getViewDirection();
  const right = {
    x: dir.z,
    y: 0,
    z: -dir.x
  };
  const rl = Math.hypot(right.x, right.y, right.z);
  right.x /= rl;
  right.y /= rl;
  right.z /= rl;
  const rad = degrees * Math.PI / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: dir.x * cos + (right.y * dir.z - right.z * dir.y) * sin + right.x * (right.x * dir.x + right.y * dir.y + right.z * dir.z) * (1 - cos),
    y: dir.y * cos + (right.z * dir.x - right.x * dir.z) * sin + right.y * (right.x * dir.x + right.y * dir.y + right.z * dir.z) * (1 - cos),
    z: dir.z * cos + (right.x * dir.y - right.y * dir.x) * sin + right.z * (right.x * dir.x + right.y * dir.y + right.z * dir.z) * (1 - cos)
  };
}
world2.beforeEvents.entityRemove.subscribe(({ removedEntity }) => {
  if (removedEntity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") != "head") return;
  for (const player of removedEntity.dimension.getPlayers()) {
    system2.run(() => {
      player.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:beam on_exit`);
      setProperty(player, "beamId", void 0);
      player.setProperty(WitherStormModConstants.MOD_ID + ":is_beamed", false);
    });
  }
});
system2.runInterval(() => {
  for (const dimension of dimensions) {
    const stormHeads = dimension.getEntities({ families: ["wither_storm_head"] });
    const headMap = new Map(stormHeads.map((head) => [head.id, head]));
    for (const stormHead of stormHeads) {
      const entities = dimension.getEntities();
      const hitEntities = raycastEntities(stormHead, 196, 6.5, void 0, false, offsetView(stormHead), [
        WitherStormModConstants.MOD_ID + ":flaming_wither_skull",
        WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull",
        WitherStormModConstants.MOD_ID + ":falling_block",
        "minecraft:falling_block",
        "minecraft:arrow",
        "minecraft:fireball",
        "minecraft:dragon_fireball",
        "minecraft:ender_pearl",
        "minecraft:snowball",
        "minecraft:boat",
        "minecraft:armor_stand",
        "minecraft:painting",
        WitherStormModConstants.MOD_ID + ":skybox",
        "misc:phlegm_container"
      ], ["wither_storm", "block", "rocket", "misc_sky", "ray", "inanimate"]);
      const hitentities = new Set(
        hitEntities.filter((entity) => entity instanceof Entity).map((entity) => entity.id)
      );
      for (const entity of entities) {
        if (!hitentities.has(entity.id) || !(entity instanceof Player) || entity.typeId != WitherStormModConstants.MOD_ID + ":formidibomb") {
          setProperty(stormHead, WitherStormModConstants.MOD_ID + ":has_found_target", void 0);
          setProperty(stormHead, "setXRotation", void 0);
        }
        if (getProperty(entity, "beamId") !== stormHead.id)
          continue;
        if (!stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam") || !hitentities.has(entity.id)) {
          if (entity instanceof Player) {
            entity.setProperty(WitherStormModConstants.MOD_ID + ":is_beamed", false);
            entity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:beam on_exit`);
          }
          entity.removeTag("absorbed");
          setProperty(entity, "beamId", void 0);
        }
      }
      if (!stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam"))
        continue;
      for (const target2 of hitEntities) {
        setProperty(target2, "beamId", stormHead.id);
        if (target2 instanceof Player) {
          target2.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:beam on_entry`);
          if (target2.getGameMode() === GameMode.Creative || target2.getGameMode() === GameMode.Spectator || target2.getProperty(WitherStormModConstants.MOD_ID + ":is_beamed") || stormHead.hasTag("symbiont") || getProperty(target2, "immune")) continue;
        }
        if (target2.typeId == "minecraft:item" && target2.getComponent("item")?.itemStack.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool")) continue;
        target2.addTag("absorbed");
        if (target2 instanceof Player || target2.typeId == WitherStormModConstants.MOD_ID + ":formidibomb") setProperty(stormHead, WitherStormModConstants.MOD_ID + ":has_found_target", true);
        const ownerId = targets.get(target2.id);
        const pullHead = ownerId ? headMap.get(ownerId) ?? stormHead : stormHead;
        pullEntityWithVelocity(
          target2,
          pullHead,
          0.3,
          void 0,
          false
        );
      }
    }
  }
}, 1);
system2.runInterval(() => {
  for (const dimension of dimensions) {
    for (const head of dimension.getEntities().filter((s) => s.typeId == "minecraft:ender_dragon" && s.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "head")) {
      if (!head || !head.isValid) continue;
      const hit = head.dimension.getBlockFromRay(head.getHeadLocation(), offsetView(head), { maxDistance: 310, includeLiquidBlocks: false, includePassableBlocks: false });
      if (!hit || vectorLibrary.distance(head.dimension.getPlayers({ location: head.location, closest: 1 })[0].location, head.location) >= 512) {
        head.setProperty(WitherStormModConstants.MOD_ID + ":beam_scale", 0.5);
        continue;
      }
      const block = hit.block;
      const blockLocation = block.location;
      const dx = blockLocation.x + 0.5 - head.getHeadLocation().x;
      const dy = blockLocation.y + 0.5 - head.getHeadLocation().y;
      const dz = blockLocation.z + 0.5 - head.getHeadLocation().z;
      const distance5 = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const scale = -0.25 + Math.min(distance5 / 256, 1) * 0.8;
      head.setProperty(WitherStormModConstants.MOD_ID + ":beam_scale", scale);
    }
  }
}, 5);

// BP/src/entities/BlockCluster.ts
var { afterEvents } = world3;
function getDistance(entity, radius, e) {
  if (e.id === entity.id || radius <= 0) return;
  const dx = e.location.x - entity.location.x;
  const dy = e.location.y - entity.location.y;
  const dz = e.location.z - entity.location.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const closest = Math.min(dist, radius);
  const t = closest / radius;
  return t ** 8;
}
function distance(v1, v2) {
  return Math.sqrt((v1.x - v2.x) ** 2 + (v1.y - v2.y) ** 2 + (v1.z - v2.z) ** 2);
}
function calculateDistance(startLoc, endLoc) {
  return Math.sqrt(
    (startLoc.x - endLoc.x) ** 2 + (startLoc.y - endLoc.y) ** 2 + (startLoc.z - endLoc.z) ** 2
  );
}
function clusterRevert(entity, dimension) {
  const CLUSTERS = {
    0: {
      pos: 1,
      locs: [
        [
          { x: 0, y: 0, z: 0 }
        ]
      ]
    },
    1: {
      pos: 1,
      locs: [
        [
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: -1 }
        ],
        [
          { x: 1, y: 0, z: 0 },
          { x: 1, y: 0, z: 0 }
        ]
      ]
    },
    2: {
      pos: 1,
      locs: [
        [
          { x: 1, y: 0, z: -1 },
          { x: -1, y: -1, z: 1 }
        ]
      ],
      toDirtLocs: { x: -1, y: -1, z: 1 }
    },
    3: {
      pos: 1,
      locs: [
        [
          { x: 0, y: 0, z: 0 },
          { x: 0, y: -1, z: -1 }
        ],
        [
          { x: 1, y: 0, z: 0 },
          { x: 1, y: -1, z: 0 }
        ]
      ],
      toDirtLocs: { x: 0, y: -2, z: 0 }
    },
    4: {
      pos: 2,
      locs: [
        [
          { x: -1, y: -1, z: -1 },
          { x: 1, y: -1, z: 1 }
        ]
      ],
      toDirtLocs: [
        [
          { x: 0, y: -2, z: -1 },
          { x: 0, y: -2, z: 1 }
        ],
        [
          { x: 1, y: -2, z: 0 },
          { x: -1, y: -2, z: 0 }
        ]
      ]
    },
    5: {
      pos: 3,
      locs: [
        [
          { x: -2, y: -1, z: -2 },
          { x: 2, y: -1, z: 2 }
        ],
        [
          { x: 1, y: -1, z: 2 },
          { x: -1, y: -1, z: -2 }
        ],
        [
          { x: 2, y: -1, z: 1 },
          { x: -2, y: -1, z: -1 }
        ]
      ],
      toDirtLocs: [
        [
          { x: 1, y: -2, z: 2 },
          { x: -1, y: -2, z: -2 }
        ],
        [
          { x: 2, y: -2, z: 1 },
          { x: -2, y: -2, z: -1 }
        ],
        [
          { x: 1, y: -3, z: 1 },
          { x: -1, y: -3, z: -1 }
        ],
        [
          { x: 2, y: -3, z: 0 },
          { x: -2, y: -3, z: 0 }
        ],
        [
          { x: 0, y: -3, z: 2 },
          { x: 0, y: -3, z: -2 }
        ]
      ]
    },
    6: {
      pos: 3,
      locs: [
        [
          { x: 2, y: -1, z: 3 },
          { x: -2, y: -1, z: -3 }
        ],
        [
          { x: 3, y: -1, z: 2 },
          { x: -3, y: -1, z: -2 }
        ]
      ],
      toDirtLocs: [
        [
          { x: 1, y: -2, z: 3 },
          { x: -1, y: -2, z: -3 }
        ],
        [
          { x: 3, y: -2, z: 1 },
          { x: -3, y: -2, z: -1 }
        ],
        [
          { x: 2, y: -2, z: 2 },
          { x: -2, y: -2, z: -2 }
        ],
        [
          { x: 1, y: -3, z: 2 },
          { x: -1, y: -3, z: -2 }
        ],
        [
          { x: 2, y: -3, z: 1 },
          { x: -2, y: -3, z: -1 }
        ]
      ]
    },
    7: {
      pos: 5,
      locs: [
        [
          { x: 4, y: -1, z: 2 },
          { x: -4, y: -1, z: -2 }
        ],
        [
          { x: 2, y: -1, z: 4 },
          { x: -2, y: -1, z: -4 }
        ],
        [
          { x: 3, y: -1, z: 3 },
          { x: -3, y: -1, z: -3 }
        ]
      ],
      toDirtLocs: [
        [
          { x: 4, y: -2, z: 2 },
          { x: -4, y: -3, z: -2 }
        ],
        [
          { x: 2, y: -2, z: 4 },
          { x: -2, y: -3, z: -4 }
        ],
        [
          { x: 3, y: -2, z: 3 },
          { x: -3, y: -3, z: -3 }
        ],
        [
          { x: 3, y: -4, z: 2 },
          { x: -3, y: -4, z: -2 }
        ],
        [
          { x: 1, y: -4, z: 3 },
          { x: -1, y: -4, z: -3 }
        ],
        [
          { x: 2, y: -4, z: 3 },
          { x: -2, y: -4, z: -3 }
        ],
        [
          { x: 2, y: -4, z: 2 },
          { x: -2, y: -4, z: -2 }
        ],
        [
          { x: 2, y: -5, z: 2 },
          { x: -2, y: -5, z: -2 }
        ]
      ]
    }
  };
  const tag = getProperty(entity, WitherStormModConstants.MOD_ID + ":block_type");
  if (!tag) return;
  const cluster = CLUSTERS[entity.getComponent("minecraft:mark_variant").value];
  if (!cluster) return;
  const permutation = BlockPermutation.resolve(tag);
  const dirtPermutation = BlockPermutation.resolve("minecraft:dirt");
  const variant = entity.getComponent("minecraft:variant")?.value;
  const base = entity.location;
  const yOffset = cluster.pos;
  dimension.getBlock(base)?.setPermutation(permutation);
  for (const [from, to] of cluster.locs) {
    dimension.fillBlocks(
      new BlockVolume(
        {
          x: Math.floor(base.x + from.x),
          y: Math.floor(base.y + yOffset + from.y),
          z: Math.floor(base.z + from.z)
        },
        {
          x: Math.floor(base.x + to.x),
          y: Math.floor(base.y + yOffset + to.y),
          z: Math.floor(base.z + to.z)
        }
      ),
      permutation
    );
  }
  if (cluster.toDirtLoc) {
    dimension.getBlock({
      x: Math.floor(base.x + cluster.toDirtLoc.x),
      y: Math.floor(base.y + yOffset + cluster.toDirtLoc.y),
      z: Math.floor(base.z + cluster.toDirtLoc.z)
    })?.setPermutation(variant == 1 ? dirtPermutation : permutation);
  }
  for (const [from, to] of cluster.toDirtLocs ?? []) {
    dimension.fillBlocks(
      new BlockVolume(
        {
          x: Math.floor(base.x + from.x),
          y: Math.floor(base.y + yOffset + from.y),
          z: Math.floor(base.z + from.z)
        },
        {
          x: Math.floor(base.x + to.x),
          y: Math.floor(base.y + yOffset + to.y),
          z: Math.floor(base.z + to.z)
        }
      ),
      variant === 1 ? dirtPermutation : permutation
    );
  }
}
function getInverseDistance(entity, radius, e) {
  let closest = radius;
  if (e.id == entity.id || !closest || !closest) return;
  const dx = e.location.x - entity.location.x;
  const dy = e.location.y - entity.location.y;
  const dz = e.location.z - entity.location.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < closest)
    closest = dist;
  const t = 1 - closest / (radius ?? 1);
  const value = t ** 8;
  return value * 1.3;
}
function getPullSpeed(entity, radius, e) {
  let closest = radius;
  if (e.id == entity.id) return;
  const dx = e.location.x - entity.location.x;
  const dy = e.location.y - entity.location.y;
  const dz = e.location.z - entity.location.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < closest)
    closest = dist;
  return 1.4 - closest / radius;
}
function clamp(value, min = 0, max = 3) {
  if (!value) return;
  return Number.isNaN(value) ? min : Math.min(Math.max(value, min), max);
}
var activeBeamClusters = /* @__PURE__ */ new Map();
var stormCache = /* @__PURE__ */ new Map();
function updateStormCache(dimension) {
  stormCache.clear();
  for (const entity of dimension.getEntities({ type: "minecraft:ender_dragon" })) {
    stormCache.set(entity.id, entity);
  }
}
system3.runInterval(() => {
  for (const dimension of dimensions) {
    updateStormCache(dimension);
    const stormHeads = dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm_head"] });
    for (const stormHead of stormHeads) {
      if (!stormHead?.isValid) continue;
      if (!stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam") || stormHead.target || !getProperty(stormHead, WitherStormModConstants.MOD_ID + ":tractor_beam_pick")) continue;
      const nextTick = getProperty(stormHead, "nextTractorBeamTick");
      if (nextTick !== void 0 && system3.currentTick < nextTick) continue;
      const stormId = getProperty(stormHead, "stormId");
      const stormEntity = stormCache.get(stormId);
      if (!stormEntity?.isValid) continue;
      const mark = stormEntity.getComponent("mark_variant")?.value;
      if (mark === void 0) continue;
      const block = dimension.getBlockFromRay(
        stormHead.getHeadLocation(),
        offsetView(stormHead),
        { maxDistance: 319 }
      )?.block;
      if (!block || !block.dimension.isChunkLoaded(block.location)) continue;
      const cluster = dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":block_cluster", block.location, { spawnEvent: mark >= 5 ? "absorb3" : "absorb2" });
      if (!cluster?.isValid) continue;
      cluster.addTag("non_absorb");
      setProperty(cluster, "targetBlockX", block.location.x);
      setProperty(cluster, "targetBlockZ", block.location.z);
      setProperty(cluster, "headId", stormHead.id);
      activeBeamClusters.set(cluster.id, { cluster, stormHead, distance: calculateDistance(cluster.location, stormHead.location) || 0, storm: mark });
      const delay = WitherStormModConfig.blockClusterBeamDelay;
      setProperty(
        stormHead,
        "nextTractorBeamTick",
        system3.currentTick + Math.floor(rangeValue(delay, delay + (mark >= 5 ? rangeValue(-10, -8) : rangeValue(-10, -6))))
      );
      if (!isNaturalBlock(block.typeId) && !block.typeId.endsWith("_roots")) {
        setProperty(stormHead, "lockedBlockX", block.location.x);
        setProperty(stormHead, "lockedBlockY", block.location.y);
        setProperty(stormHead, "lockedBlockZ", block.location.z);
      }
    }
  }
}, 2);
system3.runInterval(() => {
  for (const [id, data] of activeBeamClusters) {
    const { cluster, stormHead } = data;
    if (!cluster.isValid || !stormHead.isValid || !stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) {
      activeBeamClusters.delete(id);
      try {
        cluster.removeTag("non_absorb");
      } catch {
      }
      continue;
    }
    if (cluster.hasTag("wait_short")) continue;
    const view = offsetView(stormHead);
    const head = stormHead.location;
    const pos = cluster.location;
    const dx = head.x + view.x * data.distance - pos.x;
    const dy = head.y + view.y * data.distance - pos.y;
    const dz = head.z + view.z * data.distance - pos.z;
    const distance5 = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance5 > 0.05) {
      const speed2 = Math.min(20, distance5);
      cluster.teleport({
        x: pos.x + dx / distance5 * speed2,
        y: pos.y + dy / distance5 * speed2,
        z: pos.z + dz / distance5 * speed2
      });
    }
    data.distance -= 2.3 * ((clamp(getPullSpeed(cluster, 64, stormHead)) ?? 1) * (data.storm >= 5 ? 1.2 : 0.75));
    if (data.distance <= 2) {
      cluster.removeTag("non_absorb");
      if (data.storm >= 5) {
        cluster.remove();
      }
      activeBeamClusters.delete(id);
    }
  }
});
world3.afterEvents.dataDrivenEntityTrigger.subscribe(async ({ entity, eventId }) => {
  if (!entity.isValid) return;
  if (entity.typeId !== WitherStormModConstants.MOD_ID + ":block_cluster") return;
  const { location, dimension } = entity;
  const markvariant = entity.getComponent("mark_variant")?.value ?? 0;
  if (eventId === "revert") {
    try {
      if (!entity.getProperty(WitherStormModConstants.MOD_ID + ":has_gravity")) return;
      await system3.waitTicks(1);
      const blockTag = getProperty(entity, WitherStormModConstants.MOD_ID + ":block_type");
      if (!blockTag) {
        entity.remove();
        return;
      }
      await system3.waitTicks(1);
      const getBlock = dimension.getBlock({ x: location.x, y: location.y - 1, z: location.z });
      if (!getBlock || getBlock?.isAir || getBlock?.isLiquid) return;
      try {
        clusterRevert(entity, entity.dimension);
      } catch {
      }
      await system3.waitTicks(1);
      entity.remove();
    } catch {
    }
  }
  if (eventId === "toggle_gravity") {
    let spreadTarget;
    const wx = getProperty(entity, "spreadX");
    const wy = getProperty(entity, "spreadY");
    const wz = getProperty(entity, "spreadZ");
    if (wx === void 0 || wy === void 0 || wz === void 0) {
      const angle = Math.random() * Math.PI * 2;
      const dist = markvariant < 3 || entity.hasTag("beamed_cluster") ? rangeValue(8, 13) : rangeValue(16, 32);
      spreadTarget = {
        x: entity.location.x + Math.cos(angle) * dist,
        y: entity.location.y + dist / 4,
        z: entity.location.z + Math.sin(angle) * dist
      };
      setProperty(entity, "spreadX", spreadTarget.x);
      setProperty(entity, "spreadY", spreadTarget.y);
      setProperty(entity, "spreadZ", spreadTarget.z);
    }
    const interval = system3.runInterval(() => {
      if (!entity || !entity.isValid) {
        system3.clearRun(interval);
        return;
      }
      const location2 = {
        x: getProperty(entity, "spreadX"),
        y: getProperty(entity, "spreadY"),
        z: getProperty(entity, "spreadZ")
      };
      if (distance(location2, entity.location) <= 8) {
        setProperty(entity, "spreadX", void 0);
        setProperty(entity, "spreadY", void 0);
        setProperty(entity, "spreadZ", void 0);
        system3.clearRun(interval);
        return;
      }
      if (!location2) {
        entity.remove();
        system3.clearRun(interval);
        return;
      }
      pullEntityWithVelocity(entity, location2, 0.15, void 0, true);
    });
  }
});
world3.afterEvents.worldLoad.subscribe(() => {
  const players = world3.getPlayers();
  for (const player of players) {
    const clusters = player.dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":block_cluster" });
    clusters.forEach((cluster) => {
      cluster.remove();
    });
  }
});
system3.runInterval(() => {
  for (const dimension of dimensions) {
    for (const cluster of dimension.getEntities({ families: ["wither_storm_darken"] })) {
      for (const entity of cluster.dimension.getEntities({ location: cluster.location, families: ["cluster_absorb"], closest: 1 })) {
        let value = clamp(getInverseDistance(cluster, entity.typeId == WitherStormModConstants.MOD_ID + ":wither_storm" ? 64 : 256, entity)) ?? 0;
        cluster.setProperty(
          WitherStormModConstants.MOD_ID + ":stormdist",
          value + 0.15
        );
      }
    }
  }
}, 1);
var denyBlocks = [
  "minecraft:air",
  "minecraft:bedrock",
  "minecraft:command_block",
  "minecraft:repeating_command_block",
  "minecraft:chain_command_block",
  "minecraft:structure_block",
  "minecraft:structure_void",
  "minecraft:jigsaw",
  "minecraft:allow",
  "minecraft:deny",
  "minecraft:jukebox",
  "minecraft:border",
  WitherStormModConstants.MOD_ID + ":withered_phlegm_block",
  WitherStormModConstants.MOD_ID + ":hardened_flesh",
  WitherStormModConstants.MOD_ID + ":formidibomb",
  WitherStormModConstants.MOD_ID + ":super_tnt"
];
system3.afterEvents.scriptEventReceive.subscribe(async ({ id, sourceEntity }) => {
  try {
    if (!sourceEntity || !sourceEntity.isValid) return;
    const eLoc = sourceEntity.location;
    const dimension = sourceEntity.dimension;
    const command = "function clusters/";
    const markvariant = sourceEntity.getComponent("mark_variant")?.value ?? 0;
    const topLoc = dimension.getBlock(offsetLocation(eLoc, 0, -1, 0));
    if (!topLoc) return;
    switch (id) {
      case WitherStormModConstants.MOD_ID + ":block":
        {
          const blockLoc = dimension.getBlock(offsetLocation(eLoc, 0, -2, 0));
          if (!blockLoc || denyBlocks.includes(blockLoc.typeId)) {
            sourceEntity.remove();
            return;
          }
          let blockType = blockLoc.typeId.split(":").at(1);
          switch (topLoc.typeId) {
            case "minecraft:snow_layer":
              if (blockType == "grass_block") blockType = "snowy_grass";
              break;
            case "minecraft:fire":
              {
                if (markvariant < 5) {
                  blockType = "fire";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
                break;
              }
              ;
            case "minecraft:short_grass":
              {
                if (markvariant < 5) {
                  blockType = "short_grass";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
                break;
              }
              ;
            case "minecraft:oak_leaves":
              {
                if (markvariant < 5) {
                  blockType = "oak_leaves";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
                break;
              }
              ;
            case "minecraft:birch_leaves":
              {
                if (markvariant < 5) {
                  blockType = "birch_leaves";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
                break;
              }
              ;
            case "minecraft:dark_oak_leaves":
              {
                if (markvariant < 5) {
                  blockType = "dark_oak_leaves";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
                break;
              }
              ;
            case "minecraft:cherry_leaves":
              {
                if (markvariant < 5) {
                  blockType = "cherry_leaves";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
                break;
              }
              ;
            case "minecraft:spruce_leaves":
              {
                if (markvariant < 5) {
                  blockType = "spruce_leaves";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
                break;
              }
              ;
            case "minecraft:jungle_leaves":
              {
                if (markvariant < 5) {
                  blockType = "jungle_leaves";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
                break;
              }
              ;
            case "minecraft:acacia_leaves":
              {
                if (markvariant < 5) {
                  blockType = "acacia_leaves";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
                break;
              }
              ;
            default:
              break;
          }
          if (!sourceEntity.isValid) return;
          if (!blockLoc.isAir) {
            setProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type", blockLoc.typeId);
          } else {
            sourceEntity.remove();
          }
          sourceEntity.runCommand(`event entity @s ${blockType}`);
          sourceEntity.runCommand(`${command}cluster${markvariant + 1}`);
          await system3.waitTicks(rangeValue(12, 25));
          await system3.waitTicks(rangeValue(26, 85));
          if (Math.random() <= 0.35 && markvariant >= 5) sourceEntity.triggerEvent("split");
        }
        break;
      case WitherStormModConstants.MOD_ID + ":block_cluster1":
        {
          const blockLoc = dimension.getBlock(offsetLocation(eLoc, 0, -2, 0));
          if (!sourceEntity.isValid) return;
          sourceEntity.addTag("beamed_cluster");
          if (!blockLoc || blockLoc.isAir || denyBlocks.includes(blockLoc.typeId)) {
            sourceEntity.remove();
            return;
          }
          let blockType = blockLoc.typeId.split(":").at(1);
          setProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type", blockLoc.typeId);
          switch (topLoc.typeId) {
            case "minecraft:snow_layer":
              if (blockType == "grass_block") blockType = "snowy_grass";
              break;
            case "minecraft:fire":
              {
                if (markvariant < 5) {
                  blockType = "fire";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
              }
              break;
            case "minecraft:short_grass":
              {
                if (markvariant < 5) {
                  blockType = "short_grass";
                  sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0));
                }
              }
              break;
            default:
              break;
          }
          sourceEntity.runCommand(`event entity @s ${blockType}`);
          sourceEntity.runCommand(`execute positioned ~ ~4 ~ run ${command}cluster${markvariant + 1}`);
          dimension.setBlockType(offsetLocation(eLoc, 0, -2, 0), "minecraft:air");
          system3.runTimeout(() => {
            if (!sourceEntity.isValid) return;
            sourceEntity.removeTag("wait_short");
            const targetLocX = getProperty(sourceEntity, "targetBlockX");
            const targetLocZ = getProperty(sourceEntity, "targetBlockZ");
            if (!sourceEntity.isValid) return;
            setProperty(sourceEntity, "xOffset", Math.floor(targetLocX - sourceEntity.location.x) + 1.5);
            setProperty(sourceEntity, "zOffset", Math.floor(targetLocZ - sourceEntity.location.z) + 1.5);
          }, 4);
        }
        break;
      case WitherStormModConstants.MOD_ID + ":revert_tainted_blocks":
        {
          if (markvariant == 4 && sourceEntity.isOnGround && getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_picked")) {
            try {
              dimension.setBlockType(eLoc, getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type"));
            } catch {
              sourceEntity.remove();
            }
            sourceEntity.remove();
          }
          if (markvariant == 4)
            return;
          dimension.setBlockType(eLoc, getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type"));
          if (markvariant == 5)
            world3.structureManager.place(`flesh${Math.floor(rangeValue(1, 6))}`, dimension, eLoc);
          sourceEntity.remove();
        }
        break;
      case WitherStormModConstants.MOD_ID + ":cluster_split":
        {
          if (markvariant < 5 || sourceEntity.getProperty(WitherStormModConstants.MOD_ID + ":has_gravity")) return;
          sourceEntity.triggerEvent("half1");
          const cluster = dimension.spawnEntity("witherstormmod:block_cluster", eLoc, { spawnEvent: `split_cluster${markvariant}` });
          const string = getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type").split(":").at(1) ?? "on:death";
          cluster.triggerEvent(string);
          cluster.triggerEvent("half2");
        }
        break;
    }
  } catch {
  }
});
afterEvents.entitySpawn.subscribe(async ({ entity }) => {
  if (entity.typeId != "witherstormmod:falling_block") return;
  const markvariant = entity.getComponent("mark_variant")?.value ?? 0;
  if (markvariant != 4) {
    const blocks = tainted_blocks[Math.floor(rangeValue(0, tainted_blocks.length))];
    entity.applyImpulse({ x: rangeValue(markvariant == 5 ? -6.5 : -8, markvariant == 5 ? 6.5 : 8), y: rangeValue(1, 2), z: rangeValue(markvariant == 5 ? -6.5 : -8, markvariant == 5 ? 6.5 : 8) });
    entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 1 ${blocks}`);
    setProperty(entity, WitherStormModConstants.MOD_ID + ":block_type", blocks);
    entity.applyImpulse({ x: rangeValue(-0.38, 0.38), y: 0, z: rangeValue(-0.38, 0.38) });
    return;
  }
  try {
    const getBlock = entity.dimension.getBlock(offsetLocation(entity.location, 0, -1, 0));
    const blocks = getBlock ? getBlock.typeId : "minecraft:air";
    entity.dimension.spawnParticle("witherstormmod:falling_dust_particle", offsetLocation(entity.location, 0, -1, 0));
    if (Math.random() > 0.7 || denyBlocks.includes(blocks)) {
      entity.remove();
      return;
    }
    entity.dimension.setBlockType(offsetLocation(entity.location, 0, -1, 0), "minecraft:air");
    entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 1 ${blocks}`);
    setProperty(entity, WitherStormModConstants.MOD_ID + ":block_type", blocks);
    await system3.waitTicks(3);
    setProperty(entity, WitherStormModConstants.MOD_ID + ":block_picked", true);
    await system3.waitTicks(2);
    entity.applyImpulse({ x: rangeValue(-0.38, 0.38), y: 0, z: rangeValue(-0.38, 0.38) });
  } catch {
  }
});
system3.runInterval(() => {
  for (const dimension of dimensions) {
    const items = dimension.getEntities({ type: "minecraft:item" });
    for (const item of items) {
      if (!item.getComponent("item")?.itemStack.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool") || !dimension.isChunkLoaded(item.location)) continue;
      item.dimension.spawnParticle(WitherStormModConstants.MOD_ID + ":command_block_item", item.location);
    }
  }
}, 1);

// BP/src/exports.ts
var dimensions = [];
var entityMap = /* @__PURE__ */ new Map();
function rangeValue(min = 0.8, max = 1.2) {
  return Math.random() * (max - min) + min;
}
function setProperty(entity, id, value) {
  entity.setDynamicProperty(id, value);
}
function getProperty(entity, id) {
  if (entity instanceof Entity2 ? entity.isValid : true)
    return entity.getDynamicProperty(id);
}
function toRadians(degrees) {
  return degrees * Math.PI / 180;
}
function wrapDegrees2(degrees) {
  let wrapped = degrees % 360;
  if (wrapped >= 180) wrapped -= 360;
  if (wrapped < -180) wrapped += 360;
  return wrapped;
}
function getCeilingBlock(dimension, location) {
  if (!location) return;
  const { x, y, z } = location;
  const blockX = Math.floor(x);
  const blockZ = Math.floor(z);
  const startY = Math.floor(y + 2);
  for (let yy = startY; yy <= 319; yy++) {
    const block = dimension.getBlock({
      x: blockX,
      y: yy,
      z: blockZ
    });
    if (!block)
      break;
    if (!block.isAir) {
      return block;
    }
  }
  return void 0;
}
function randomizeLocation(dimension, location, max_attempts = 20, radius) {
  for (let attempt = 0; attempt < max_attempts; attempt++) {
    let finalLoc;
    const attemptedLoc = offsetLocation(location, rangeValue(-radius, radius), rangeValue(-radius / 2, radius / 2), rangeValue(-radius, radius));
    finalLoc = { x: attemptedLoc.x, y: clamp(attemptedLoc.y, dimension.heightRange.min + 1, dimension.heightRange.max), z: attemptedLoc.z };
    if (!dimension.getBlock(finalLoc)?.isAir || !dimension.isChunkLoaded(finalLoc)) continue;
    return finalLoc;
  }
}
function isWitherStorm(entity) {
  return entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "storm" && !entity.getProperty(WitherStormModConstants.MOD_ID + ":death") ? true : false;
}
function relativePosition(entity, left = 0, up = 0, forward = 0) {
  const x = isWitherStorm(entity) ? Math.floor(entity.getRotation().x) : entity.getRotation().x;
  const y = isWitherStorm(entity) ? Math.floor(entity.getRotation().y) : entity.getRotation().y;
  const yaw = toRadians(y);
  const pitch = toRadians(x);
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);
  const sinPitch = Math.sin(pitch);
  const cosPitch = Math.cos(pitch);
  const fx = -sinYaw * cosPitch;
  const fy = -sinPitch;
  const fz = cosYaw * cosPitch;
  const lx = -cosYaw;
  const lz = -sinYaw;
  const pos = entity.location;
  return {
    x: pos.x + lx * left + fx * forward,
    y: pos.y + up + fy * forward,
    z: pos.z + lz * left + fz * forward
  };
}
function offsetLocation(location, offsetX, offsetY, offsetZ) {
  return { x: location.x + offsetX, y: location.y + offsetY, z: location.z + offsetZ };
}
function adjustAngle(currentAngle, targetAngle, lerpFactor) {
  const targetYaw = targetAngle - 90;
  const diff = wrapDegrees2(targetYaw - currentAngle.y);
  const t = lerpFactor * lerpFactor * (3 - 2 * lerpFactor);
  return currentAngle.y + diff * t;
}
function calculateAngle(mainVec, targetVec) {
  return Math.atan2(targetVec.z - mainVec.z, targetVec.x - mainVec.x) * 180 / Math.PI;
}
function pullEntityWithVelocity(entity, target2, strength, strengthY, keepVelocity = true) {
  if (!entity?.isValid) return;
  if (!target2) return;
  if (target2 instanceof Entity2 && !target2.isValid) return;
  if (keepVelocity === false) entity.clearVelocity();
  const eLoc = entity.location;
  let tLoc;
  let impulseVector = { x: 0, y: strengthY ?? 0, z: 0 };
  if (target2) {
    if (target2 instanceof Entity2) tLoc = target2.location;
    else tLoc = target2;
    const direction = vectorLibrary.subtract(tLoc, eLoc);
    const length = vectorLibrary.magnitude(direction);
    if (length === 0) return;
    for (const key of Object.keys(direction)) {
      direction[key] /= length;
    }
    const newPosSum = (key) => {
      return direction[key] * strength * (key === "y" ? 1.2 : 1);
    };
    impulseVector = {
      // Apply small movement towards the entity
      x: isNaN(newPosSum("x")) ? 0 : newPosSum("x"),
      y: strengthY ?? newPosSum("y"),
      z: newPosSum("z")
    };
  }
  try {
    entity.applyImpulse(impulseVector);
  } catch (error) {
    console.warn(`Failed to apply impulse to ${entity.typeId}: ${error}`);
    entity.remove();
  }
}
var VectorLibrary = class {
  /**
   * Subtracts vec2 from vec1
   */
  subtract(vec1, vec2) {
    const vector = { x: 0, y: 0, z: 0 };
    for (const key of Object.keys(vector)) {
      vector[key] = vec1[key] - vec2[key];
    }
    return vector;
  }
  /**
   * Get the magnitude (length) of a vector
   */
  magnitude(vec) {
    let vector = 0;
    for (const key of Object.keys(vec)) {
      vector += vec[key] ** 2;
    }
    return Math.sqrt(vector);
  }
  /**
   * Normalizes the vector (converts it to unit length)
   */
  normalize(vec) {
    const vector = vec;
    const length = this.magnitude(vector);
    if (length === 0) return { x: 0, y: 0, z: 0 };
    for (const key of Object.keys(vector)) {
      vector[key] /= length;
    }
    return vector;
  }
  /**
   * Calculates the dot product with another vector
   */
  dot(vec1, vec2) {
    let vector = 0;
    for (const key of Object.keys(vec1)) {
      vector += vec1[key] * vec2[key];
    }
    return vector;
  }
  /**
   * Calculates the distance between two vectors
   */
  distance(vec1, vec2) {
    return this.magnitude(this.subtract(vec1, vec2));
  }
};
var vectorLibrary = new VectorLibrary();
function findNearestBlock(dimension, center, maxRadius, type) {
  try {
    if (center.y >= dimension.heightRange.max || center.y <= dimension.heightRange.min) return void 0;
    const cx = Math.floor(center.x);
    const cy = Math.floor(center.y);
    const cz = Math.floor(center.z);
    for (let r = 0; r <= maxRadius; r++) {
      for (let x = -r; x <= r; x++) {
        for (let y = -r; y <= r; y++) {
          for (let z = -r; z <= r; z++) {
            if (Math.abs(x) !== r && Math.abs(y) !== r && Math.abs(z) !== r) continue;
            const block = dimension.getBlock({
              x: cx + x,
              y: cy + y,
              z: cz + z
            });
            if (!block)
              continue;
            if (block.typeId == type) {
              return block;
            }
          }
        }
      }
    }
    return void 0;
  } catch {
  }
}
function getNearestEntity(entity, target2) {
  if (!entity || !entity.isValid || !target2 || !target2.isValid) return 0;
  const eLoc = entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head" ? offsetLocation(entity.location, 0, 0, 0) : entity.location, tLoc = target2.location;
  let nearestDistance = Infinity;
  const distance5 = vectorLibrary.distance(eLoc, tLoc);
  if (distance5 < nearestDistance) {
    nearestDistance = distance5;
  }
  return nearestDistance;
}
function makeId() {
  let result = "";
  const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefjhijklmnopqrstuvwxyz0123456789";
  const charactersLength = characters.length;
  for (let i = 0; i < 32; i++) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength));
  }
  return result;
}
function findAmulet(player) {
  if (!player) return false;
  const inventory = player.getComponent("inventory")?.container;
  const equipOff = player.getComponent("equippable")?.getEquipment(EquipmentSlot3.Offhand);
  if (equipOff?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) {
    return true;
  }
  if (inventory) {
    for (let i = 0; i < inventory.size; i++) {
      const item = inventory.getItem(i);
      if (item?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) {
        return true;
      }
    }
  }
  return false;
}
var colorKeys = [
  "aqua",
  "green",
  "white",
  "red"
];
var formatColors = {
  aqua: "\xA7b",
  green: "\xA7a",
  white: "\xA77",
  red: "\xA7c",
  gray: "\xA77",
  reset: "\xA7r",
  purple: "\xA7d",
  orange: "\xA76"
};
function awaitChunkLoad(dimension, location, checkInterval = 10) {
  return new Promise((resolve) => {
    const interval = system4.runInterval(() => {
      const loaded = dimension.isChunkLoaded(location);
      if (loaded) {
        system4.clearRun(interval);
        resolve(true);
      }
    }, checkInterval);
  });
}
var consumedObjectsByPhase = {
  "0": 0,
  "1": 100,
  "1.1": 150,
  "1.2": 250,
  "2": 400,
  "2.1": 800,
  "3": 1200,
  "3.1": 2350,
  "3.2": 3500,
  "3.3": 15500,
  "4": 18500,
  "immediate_phase4": 18500,
  "4.5": 97500,
  "5": 195e3,
  "5.25": 270700,
  "5.5": 351400,
  "6": 351400,
  "dragon_to_phase6": 351400,
  "6.5": 501400,
  "7": 580800,
  "7.5": 2125e3
};
function getConsumedObjects(phase) {
  return consumedObjectsByPhase[phase] ?? 0;
}
function alignToMiddle(location) {
  return { x: Math.floor(location.x) + 0.5, y: location.y, z: Math.floor(location.z) + 0.5 };
}
var phaseMap = {
  [WitherStormModConstants.MOD_ID + ":wither_storm"]: {
    0: 0,
    1: 1,
    2: 1.1,
    3: 1.2,
    4: 2,
    5: 2.1,
    6: 3,
    7: 3.1,
    8: 3.2,
    9: 3.3,
    10: 4,
    11: 4.5,
    12: 5,
    13: 5.25,
    14: 5.5,
    15: 6,
    16: 6.5,
    17: 7,
    18: 7.5
  },
  [WitherStormModConstants.MOD_ID + ":wither_storm_play_dead"]: {
    5: 6
  },
  "minecraft:ender_dragon": {
    0: 4,
    1: 4.5,
    2: 5,
    3: 5.25,
    4: 5.5,
    5: 6,
    6: 6.5,
    7: 7,
    8: 7.5
  }
};
function markVariantToPhase(typeId, markVariant) {
  return phaseMap[typeId]?.[markVariant] ?? 0;
}
function resetStrangle(player) {
  player.inputPermissions.setPermissionCategory(2, true);
  player.removeTag("strangle");
}
function isPlayerUnderground(player) {
  const { dimension, location } = player;
  if (dimension.id === "minecraft:overworld") {
    if (location.y > 62) return false;
    let block = dimension.getTopmostBlock(location);
    if (!block) return false;
    if (location.y >= block.y) return false;
    while ((block?.isAir || block?.isLiquid) && block.y > dimension.heightRange.min) {
      if (location.y >= block.y) return false;
      block = block.below();
    }
    return true;
  } else return false;
}
function playSound(dimension, loc, maxDist, sound, volume = 1) {
  const players = dimension.getPlayers({ location: loc, maxDistance: maxDist });
  players.forEach((player) => player.playSound(sound, { volume }));
}
function getFacing(rotation) {
  let angle = rotation;
  if (angle < 0) angle = 360 - Math.abs(angle);
  if (225 < angle && angle <= 315) {
    return "East";
  } else if (45 <= angle && angle < 135) {
    return "West";
  } else if (135 < angle && angle <= 225) {
    return "North";
  } else {
    return "South";
  }
}
function raycastEntities(host, maxDistance, radius, type, includeSolidBlocks, direction, excludeTypes, excludeFamilies) {
  const dimension = host.dimension;
  const eye = host.getHeadLocation();
  const query = {
    location: eye,
    maxDistance,
    excludeFamilies,
    excludeTypes
  };
  if (type) query.type = type;
  const entities = dimension.getEntities(query);
  const ex = eye.x;
  const ey = eye.y;
  const ez = eye.z;
  const dirX = direction.x;
  const dirY = direction.y;
  const dirZ = direction.z;
  const radiusSq = radius * radius;
  let maxDistSq = maxDistance * maxDistance;
  if (includeSolidBlocks) {
    const hit = dimension.getBlockFromRay(eye, direction, {
      maxDistance,
      includeLiquidBlocks: false,
      includePassableBlocks: false
    });
    if (hit) {
      const loc = hit.block.location;
      const bx = loc.x + 0.5 - ex;
      const by = loc.y + 0.5 - ey;
      const bz = loc.z + 0.5 - ez;
      maxDistSq = bx * bx + by * by + bz * bz;
    }
  }
  const result = [];
  const distances = [];
  for (let i = 0, len = entities.length; i < len; i++) {
    const entity = entities[i];
    const id = entity.typeId;
    if (id.includes("misc")) continue;
    if (entity.getComponent("projectile")) continue;
    const pos = entity.getHeadLocation();
    const vx = pos.x - ex;
    const vy = pos.y - ey;
    const vz = pos.z - ez;
    const t = vx * dirX + vy * dirY + vz * dirZ;
    if (t < 0 || t * t > maxDistSq)
      continue;
    const dx = pos.x - (ex + dirX * t);
    const dy = pos.y - (ey + dirY * t);
    const dz = pos.z - (ez + dirZ * t);
    if (dx * dx + dy * dy + dz * dz > radiusSq)
      continue;
    let j = result.length;
    while (j > 0 && distances[j - 1] > t) {
      result[j] = result[j - 1];
      distances[j] = distances[j - 1];
      j--;
    }
    result[j] = entity;
    distances[j] = t;
  }
  return result;
}
function distance2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
function spiralPull(entity, target2, step, spiralStrength) {
  const eLoc = entity.location;
  const tLoc = target2.location;
  const direction = {
    x: tLoc.x - eLoc.x,
    y: tLoc.y - eLoc.y,
    z: tLoc.z - eLoc.z
  };
  const length = vectorLibrary.magnitude(direction);
  if (length === 0) return;
  direction.x /= length;
  direction.y /= length;
  direction.z /= length;
  const spiralX = -direction.z * spiralStrength;
  const spiralZ = direction.x * spiralStrength;
  const newPosition = {
    x: eLoc.x + direction.x * step + spiralX,
    y: eLoc.y + direction.y * step,
    z: eLoc.z + direction.z * step + spiralZ
  };
  entity.teleport(newPosition);
}
function itemDurabilityDecrease(itemStack, player, decreaseAmount = 1) {
  if (player.getGameMode() === GameMode2.Creative) return itemStack;
  const unbreakingLvl = itemStack.getComponent("enchantable")?.getEnchantment("unbreaking")?.level ?? 0;
  const breakChance = 100 / (unbreakingLvl + 1);
  const randomChance = Math.random() * 100;
  if (breakChance < randomChance) return itemStack;
  const durability = itemStack.getComponent("durability");
  if (!durability) return itemStack;
  try {
    durability.damage += decreaseAmount;
    return itemStack;
  } catch (error) {
    system4.run(() => {
      player.dimension.playSound("random.break", player.location);
    });
    return void 0;
  }
}
var phaseTriggers = {
  [WitherStormModConstants.MOD_ID + ":wither_storm"]: [
    { min: 100, max: 150, mark: 0, event: "phase1" },
    { min: 150, max: 250, mark: 1, event: "phase1.1" },
    { min: 250, max: 400, mark: 2, event: "phase1.2" },
    { min: 400, max: 800, mark: 3, event: "phase2" },
    { min: 800, max: 1200, mark: 4, event: "phase2.1" },
    { min: 1200, max: 2350, mark: 5, event: "phase3" },
    { min: 2350, max: 3500, mark: 6, event: "phase3.1" },
    { min: 3550, max: 15500, mark: 7, event: "phase3.2" },
    { min: 15500, max: 18800, mark: 7, event: "phase3.2_finale" },
    { min: 18800, max: 97500, mark: 7, event: "phase4" }
  ],
  "minecraft:ender_dragon": [
    { min: 97500, max: 99500, mark: 0, event: "phase4.5" },
    { min: 195e3, max: 27e4, mark: 1, event: "phase5" },
    { min: 27e4, max: 279700, mark: 2, event: "phase5.25" },
    { min: 351400, max: Infinity, mark: 3, event: "phase5.5" },
    { min: 501400, max: 504400, mark: 5, event: "phase6.5" },
    { min: 580800, max: 584800, mark: 6, event: "phase7" },
    { min: 2125e3, max: 2128e3, mark: 7, event: "phase7.5" }
  ]
};
function checkPhaseTriggers(witherStorm, consumedObjects) {
  if (!witherStorm.isValid) return;
  const markvariant = witherStorm.getComponent("mark_variant")?.value ?? 0;
  const triggers = phaseTriggers[witherStorm.typeId];
  if (triggers) {
    const run = () => {
      if (!witherStorm.isValid) return;
      const speed2 = WitherStormModConfig.evolutionSpeed;
      for (const trigger of triggers) {
        const min = trigger.min * speed2;
        const max = trigger.max === Infinity ? Infinity : trigger.max * speed2;
        if (consumedObjects > min && consumedObjects <= max && markvariant === trigger.mark) {
          witherStorm.triggerEvent(trigger.event);
          break;
        }
      }
    };
    if (witherStorm.typeId === "minecraft:ender_dragon") {
      system4.runTimeout(run, 10);
    } else {
      run();
    }
  }
}

// BP/src/items/FormidiBlade.ts
var { afterEvents: afterEvents2 } = world5;
function updateFormidiBlade(player, item, slot) {
  const itemId = item.typeId;
  item.setLore(["\xA7r\xA78By: MegaMathew200\nRight-click to charge. Attack to create an explosion."]);
  slot.setItem(item);
  if (itemId.endsWith(".cooldown")) {
    const cooldown = item.getComponent("cooldown");
    if (cooldown && cooldown.getCooldownTicksRemaining(player) === 0) {
      const enchantable = item.getComponent("enchantable");
      const enchantments = enchantable?.getEnchantments();
      const newItem = new ItemStack3(WitherStormModConstants.MOD_ID + ":formidi_blade");
      if (item.nameTag !== void 0) {
        const name = item.nameTag;
        newItem.nameTag = name;
      }
      if (enchantments && enchantments.length > 0) newItem.getComponent("enchantable")?.addEnchantments(enchantments);
      slot.setItem(newItem);
    }
  }
}
afterEvents2.itemReleaseUse.subscribe(({ source, itemStack, useDuration }) => {
  if (source.typeId !== "minecraft:player" || !itemStack) return;
  const itemId = itemStack.typeId;
  if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":formidi_blade")) {
    if (itemId.endsWith(".cooldown") || itemId.endsWith(".1")) return;
    const duration = Math.min(2, Math.floor((9999 * 20 - useDuration) / 20));
    const inventoryComp = source.getComponent("inventory");
    if (!inventoryComp) return;
    const item = inventoryComp.container;
    if (!item) return;
    const slot = source.selectedSlotIndex;
    const enchantable = itemStack.getComponent("enchantable");
    if (!enchantable) return;
    const enchantments = enchantable.getEnchantments();
    let bladeType = 0;
    if (duration >= (itemId.endsWith(".0") ? 1 : 2)) bladeType++;
    const newItem = new ItemStack3(`witherstormmod:formidi_blade.${bladeType}`);
    newItem.getComponent("enchantable")?.addEnchantments(enchantments);
    if (itemStack.nameTag !== void 0) {
      const name = itemStack.nameTag;
      newItem.nameTag = name;
    }
    item.setItem(slot, newItem);
  }
});
afterEvents2.itemCompleteUse.subscribe(({ source, itemStack }) => {
  if (!itemStack) return;
  const itemId = itemStack.typeId;
  if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":formidi_blade")) {
    if (itemId.endsWith(".cooldown") || itemId.endsWith(".1")) return;
    const inventoryComp = source.getComponent("inventory");
    if (!inventoryComp) return;
    const item = inventoryComp.container;
    if (!item) return;
    const slot = source.selectedSlotIndex;
    const enchantable = itemStack.getComponent("enchantable");
    if (!enchantable) return;
    const enchantments = enchantable.getEnchantments();
    const newItem = new ItemStack3(WitherStormModConstants.MOD_ID + ":formidi_blade.1");
    newItem.getComponent("enchantable")?.addEnchantments(enchantments);
    if (itemStack.nameTag !== void 0) {
      const name = itemStack.nameTag;
      newItem.nameTag = name;
    }
    item.setItem(slot, newItem);
  }
});
afterEvents2.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => {
  if (!damagingEntity?.isValid || !hitEntity.isValid || !(damagingEntity instanceof Player2)) return;
  const equippable = damagingEntity.getComponent("equippable");
  if (!equippable) return;
  const itemMain = equippable.getEquipmentSlot(EquipmentSlot4.Mainhand);
  const itemStack = itemMain?.getItem();
  if (!itemMain || !itemStack) return;
  const itemId = itemStack.typeId;
  if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":formidi_blade")) {
    if (itemId.endsWith("cooldown") || !itemId.includes(".") && damagingEntity.getGameMode() != GameMode3.Creative) return;
    hitEntity.dimension.playSound("formidi_blade.decharge", hitEntity.location, { pitch: rangeValue() });
    const explosionRange = 0.6 * (itemId.endsWith(".0") ? 4 : itemId.endsWith(".1") ? 6 : 1);
    hitEntity.dimension.createExplosion(hitEntity.location, explosionRange, { breaksBlocks: false, source: damagingEntity });
    const { x, y, z } = damagingEntity.location;
    const command = `execute positioned ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} run camerashake `;
    damagingEntity.dimension.runCommand(command + "stop @a[r=5]");
    for (let duration = 0.3; duration <= 1.5; duration += 0.3) {
      damagingEntity.dimension.runCommand(command + `add @a[r=5] 0.1 ${duration.toFixed(1)} positional`);
    }
    if (itemId.endsWith(".cooldown")) {
      const cooldown = itemStack.getComponent("cooldown");
      if (cooldown) cooldown.startCooldown(damagingEntity);
    } else {
      const enchantable = itemStack.getComponent("enchantable");
      if (!enchantable) return;
      const enchantments = enchantable.getEnchantments();
      const newItem = new ItemStack3(WitherStormModConstants.MOD_ID + ":formidi_blade.cooldown");
      newItem.getComponent("cooldown")?.startCooldown(damagingEntity);
      newItem.getComponent("enchantable")?.addEnchantments(enchantments);
      if (itemStack.nameTag !== void 0) {
        const name = itemStack.nameTag;
        newItem.nameTag = name;
      }
      itemMain.setItem(newItem);
    }
  }
});

// BP/src/blocks/BlockConnection.ts
function registerBlockConnection(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:block_connection`, {
    beforeOnPlayerPlace: (data, { params }) => {
      const { type } = params;
      const typeId = data.permutationToPlace.type.id;
      let warnMess;
      if (!type) {
        warnMess = "must require a type parameter!";
      } else if (type !== "wall" && type !== "glass_pane") {
        warnMess = `Invalid type parameter '${type}'. Only availables are 'wall' and 'glass_pane'`;
      }
      if (warnMess) {
        data.cancel = true;
        console.warn("Cannot place block " + typeId, warnMess);
      }
    },
    onTick: ({ block }, { params }) => {
      const { type } = params;
      let { permutation } = block;
      const north = block.north(), south = block.south(), east = block.east(), west = block.west();
      let checkConditions;
      let stateType;
      if (type === "wall") {
        stateType = `${WitherStormModConstants.MOD_ID}:wall_connection_type_`;
        const above = block.above();
        checkConditions = function checkConditions2(blockToCheck, detectState) {
          const isSolid = !blockToCheck.isAir && !blockToCheck.isLiquid;
          if (!isSolid) return false;
          const blockId = blockToCheck.typeId;
          const blockPerm = blockToCheck.permutation;
          if (!blockPerm) return false;
          const namespaces = blockId.split(":");
          const blockHalf = detectState === "above" ? namespaces[0] === "minecraft" ? !blockPerm.getState("top_slot_bit") : !blockPerm.getState("minecraft:vertical_half") : isSolid;
          if (blockId.endsWith("stairs") || blockHalf) return true;
          else return false;
        };
        if (above) {
          const tallState = checkConditions(above, "above");
          permutation = getSetState(0 /* Set */, permutation, `${WitherStormModConstants.MOD_ID}:wall_post_bit`, tallState);
        }
      } else {
        stateType = `${WitherStormModConstants.MOD_ID}:connection_`;
        checkConditions = function checkConditions2(blockToCheck) {
          const blockId = blockToCheck.typeId;
          const blockPerm = blockToCheck.permutation;
          if (!blockPerm) return false;
          const isSolid = !blockToCheck.isAir && !blockToCheck.isLiquid;
          if (!isSolid) return false;
          if (["stairs", "wall"].some((id) => blockId.endsWith(id)) || blockId.includes("glass") || blockToCheck.isSolid) return true;
          else return false;
        };
      }
      const connect = [
        [north, "north"],
        [south, "south"],
        [east, "east"],
        [west, "west"]
      ];
      for (const [neighbor, direction] of connect) {
        const connectState = neighbor ? checkConditions(neighbor) : false;
        permutation = getSetState(0 /* Set */, permutation, `${stateType}${direction}`, connectState);
      }
      if (block.isAir) return;
      block.setPermutation(permutation);
    }
  });
}

// BP/src/blocks/Button.ts
function registerButton(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:button`, {
    beforeOnPlayerPlace: (event) => {
      const { permutationToPlace } = event;
      if (permutationToPlace && getSetState(1 /* Get */, permutationToPlace, "minecraft:block_face") === "down") event.permutationToPlace = getSetState(0 /* Set */, permutationToPlace, `${WitherStormModConstants.MOD_ID}:placed_down`, true);
    },
    onTick: ({ block }) => {
      if (block.isAir || block.isLiquid) return;
      const { permutation } = block;
      const pushState = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:button_pressed_bit`);
      const bLoc = block.location;
      const soundId = `random.${block.hasTag("stone") ? "" : "wood_"}click`;
      block.setPermutation(getSetState(0 /* Set */, permutation, `${WitherStormModConstants.MOD_ID}:button_pressed_bit`, !pushState));
      block.dimension.playSound(soundId, bLoc, { pitch: 0.5 });
    },
    onPlayerInteract: ({ block }) => {
      const {
        permutation,
        location: bLoc
      } = block;
      const pushState = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:button_pressed_bit`);
      if (pushState) return;
      const soundId = `random.${block.hasTag("stone") ? "" : "wood_"}click`;
      block.setPermutation(getSetState(0 /* Set */, permutation, `${WitherStormModConstants.MOD_ID}:button_pressed_bit`, !pushState));
      block.dimension.playSound(soundId, bLoc, { pitch: 0.6 });
    }
  });
}

// BP/src/blocks/Door.ts
function registerDoor(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:door`, {
    onRedstoneUpdate: ({ block, powerLevel }) => {
      const {
        permutation,
        location: bLoc
      } = block;
      const isPowered = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`);
      const openState = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`);
      const hasRedstonePower = powerLevel > 0;
      const play = (action) => block.dimension.playSound(`${action ? "open" : "close"}.wooden_door`, bLoc);
      const event = (ev) => {
        if (isPowered && !hasRedstonePower) {
          if (openState) {
            ev();
          }
        } else if (!isPowered && hasRedstonePower) {
          if (!openState) {
            ev();
          }
        } else return false;
        return true;
      };
      const succeed = event(() => play(!openState));
      if (!succeed) return;
      block.getParts()?.forEach((part) => {
        let newPermutation = getSetState(0 /* Set */, part.permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`, !isPowered);
        const toggleOpen = () => newPermutation = getSetState(0 /* Set */, newPermutation, `${WitherStormModConstants.MOD_ID}:open_bit`, !openState);
        const succeed2 = event(toggleOpen);
        if (!succeed2) return;
        part.setPermutation(newPermutation);
      });
    },
    beforeOnPlayerPlace: (event) => {
      const { permutationToPlace, block } = event;
      const directionState = getSetState(1 /* Get */, permutationToPlace, "minecraft:cardinal_direction");
      const checkDoor = {
        x: directionState === "north" ? -1 : directionState === "south" ? 1 : 0,
        y: 0,
        z: directionState === "east" ? -1 : directionState === "west" ? 1 : 0
      };
      const checkBlock = {
        x: directionState === "north" ? 1 : directionState === "south" ? -1 : 0,
        y: 0,
        z: directionState === "east" ? 1 : directionState === "west" ? -1 : 0
      };
      const doorNeighbor = block.offset(checkDoor);
      let checked = doorNeighbor?.typeId.endsWith("door");
      for (let i = 0; i <= 1; i++) {
        if (checked) break;
        checkBlock.y += i;
        const blockNeighbor = block.offset(checkBlock);
        if (blockNeighbor?.isSolid) {
          checked = checked || true;
          break;
        }
      }
      if (!checked) return;
      const flipState = getSetState(0 /* Set */, permutationToPlace, `${WitherStormModConstants.MOD_ID}:door_hinge_bit`, true);
      event.permutationToPlace = flipState;
    },
    onPlayerInteract: ({ block }) => {
      const { permutation, dimension, location } = block;
      const openState = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`);
      const openClose = !openState ? "open" : "close";
      dimension.playSound(`${openClose}.wooden_door`, location);
      block.getParts()?.forEach((part) => {
        const setPerm = getSetState(0 /* Set */, part.permutation, `${WitherStormModConstants.MOD_ID}:open_bit`, !openState);
        part.setPermutation(setPerm);
      });
    }
  });
}

// BP/src/blocks/FenceGate.ts
function getBesides(blocks) {
  return blocks.filter((d) => d !== void 0);
}
function registerFenceGate(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:fence_gate`, {
    onRedstoneUpdate: ({ block, powerLevel }) => {
      const {
        location: bLoc,
        permutation
      } = block;
      const directionState = getSetState(1 /* Get */, permutation, "minecraft:cardinal_direction");
      const openState = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:gate_open_bit`) > 0 ? 0 : directionState === "north" || directionState === "west" ? 2 : 1;
      const isPowered = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`);
      const hasRedstonePower = powerLevel > 0;
      let newPermutation = getSetState(0 /* Set */, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`, !isPowered);
      const toggleOpen = () => newPermutation = getSetState(0 /* Set */, newPermutation, `${WitherStormModConstants.MOD_ID}:gate_open_bit`, openState);
      const play = (action) => block.dimension.playSound(`${action ? "close" : "open"}.fence_gate`, bLoc);
      if (isPowered && !hasRedstonePower) {
        if (!openState) {
          toggleOpen();
          play(!openState);
        }
      } else if (!isPowered && hasRedstonePower) {
        if (!!openState) {
          toggleOpen();
          play(!openState);
        }
      } else return;
      block.setPermutation(newPermutation);
    },
    onTick: ({ block }) => {
      const ns = getBesides([block.north(), block.south()]);
      const ew = getBesides([block.east(), block.west()]);
      const { permutation } = block;
      const directionState = getSetState(1 /* Get */, permutation, "minecraft:cardinal_direction") ?? "south";
      const direction = {
        north: ew,
        south: ew,
        east: ns,
        west: ns
      };
      const wallState = direction[directionState].some((b) => b.typeId.endsWith("wall")) ? true : false;
      block.setPermutation(getSetState(0 /* Set */, permutation, `${WitherStormModConstants.MOD_ID}:in_wall_bit`, wallState));
    },
    onPlayerInteract: ({ block, player }) => {
      const { permutation, location } = block;
      if (!player) return;
      const openState = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:gate_open_bit`);
      const openClose = (!openState ? "open" : "close") + ".fence_gate";
      let directionToOpen = 0;
      if (!openState) {
        const direction = getSetState(1 /* Get */, permutation, "minecraft:cardinal_direction");
        const rotation = player.getRotation().y;
        directionToOpen = Math.abs(rotation) > (direction.endsWith("th") ? 90 : 0) ? 1 : 2;
      }
      block.setPermutation(getSetState(0 /* Set */, permutation, `${WitherStormModConstants.MOD_ID}:gate_open_bit`, directionToOpen));
      block.dimension.playSound(openClose, location);
    }
  });
}

// BP/src/blocks/Formidibomb.ts
import {
  system as system5,
  world as world6,
  GameMode as GameMode4
} from "@minecraft/server";
var pulseSound = (block) => block.dimension.playSound("block.fbomb.pulse", block.location, { volume: 0.5 });
var getKey = (id, loc) => {
  const key = `${id}:${loc.x},${loc.y},${loc.z}`;
  return key;
};
var formidibombParticles = /* @__PURE__ */ new Map();
system5.runInterval(
  () => world6.getAllPlayers().forEach((player) => {
    if (player.getGameMode() === GameMode4.Creative) return;
    const pLoc = player.location;
    pLoc.x += 0.5;
    pLoc.z += 0.5;
    const inventory = player.getComponent("inventory").container;
    for (let i = 0; i < inventory.size; i++) {
      const item = inventory.getItem(i);
      if (!item) continue;
      const itemId = item.typeId;
      if (itemId !== `${WitherStormModConstants.MOD_ID}:formidibomb`) continue;
      const newItem = itemDurabilityDecrease(item, player);
      const durability = item.getComponent("durability");
      const detonate = durability.maxDurability - durability.damage;
      const guiText = "description.formidibomb.fuse";
      item.setLore([{ translate: guiText, with: [detonate.toString()] }]);
      inventory.setItem(i, newItem);
      if (detonate < 150) {
        const tnt = player.dimension.spawnEntity(itemId, pLoc);
        tnt.applyImpulse({ x: rangeValue(-0.1, 0.1), y: 0.2, z: rangeValue(-0.1, 0.1) });
        inventory.setItem(i, void 0);
      }
    }
  }),
  20
);
function registerFormidibomb(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:interactable`, {});
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:formidibomb_pulse`, {
    onPlace: ({ block }) => {
      pulseSound(block);
      const { dimension: { id }, location } = block;
      const key = getKey(id, location);
      const particle = system5.runInterval(() => {
        block.dimension.spawnParticle(`${WitherStormModConstants.MOD_ID}:formidibomb`, offsetLocation(location, 0.5, 0, 0.5));
      }, 5);
      formidibombParticles.set(key, particle);
      system5.runTimeout(() => {
        if (formidibombParticles.get(key) === particle) {
          system5.clearRun(particle);
          formidibombParticles.delete(key);
        }
      }, 200);
    },
    onTick: ({ block }) => {
      pulseSound(block);
      const { dimension: { id }, location } = block;
      const key = getKey(id, location);
      if (formidibombParticles.has(key))
        system5.clearRun(formidibombParticles.get(key));
      const particle = system5.runInterval(() => {
        block.dimension.spawnParticle(`${WitherStormModConstants.MOD_ID}:formidibomb`, offsetLocation(location, 0.5, 0, 0.5));
      }, 10);
      formidibombParticles.set(key, particle);
    },
    onBreak: ({ block }) => {
      const { dimension: { id }, location } = block;
      const key = getKey(id, location);
      const particle = formidibombParticles.get(key);
      if (particle !== void 0) {
        system5.clearRun(particle);
        formidibombParticles.delete(key);
      }
      block.dimension.runCommand("stopsound @p block.fbomb.pulse");
    }
  });
}

// BP/src/blocks/PressurePlate.ts
function registerPressurePlate(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:pressure_plate`, {
    onTick: ({ block }) => {
      const { permutation } = block;
      const beforePowerState = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`);
      let poweredState = false;
      const bLoc = block.center();
      bLoc.y = Math.floor(bLoc.y);
      const ifStone = block.hasTag("stone");
      const entities = block.dimension.getEntities({ location: bLoc, maxDistance: 0.83 });
      for (const entity of entities) {
        if (entity?.typeId === "minecraft:item" && ifStone) continue;
        if (entity?.isValid) {
          poweredState = true;
          break;
        }
      }
      if (block.isAir || beforePowerState === poweredState) return;
      const soundId = `click_${poweredState ? "on" : "off"}.${ifStone ? "stone" : "wooden"}_pressure_plate`;
      block.dimension.playSound(soundId, bLoc);
      block.setPermutation(getSetState(0 /* Set */, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`, poweredState));
    }
  });
}

// BP/src/blocks/Slab.ts
import {
  Direction,
  EquipmentSlot as EquipmentSlot5,
  GameMode as GameMode5,
  ItemStack as ItemStack4,
  system as system6
} from "@minecraft/server";
function registerSlab(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:slab_beforeplace`, {
    beforeOnPlayerPlace: (data) => {
      const { player, block, face: f } = data;
      if (!player?.isValid) return;
      const equipment = player.getComponent("equippable").getEquipmentSlot(EquipmentSlot5.Mainhand);
      if (!equipment.hasItem()) return;
      const face = { x: f === Direction.East ? -1 : f === Direction.West ? 1 : 0, y: f === Direction.Down ? 1 : f === Direction.Up ? -1 : 0, z: f === Direction.North ? 1 : f === Direction.South ? -1 : 0 };
      const blockToCheck = block.offset(face);
      if (!blockToCheck || getSetState(1 /* Get */, blockToCheck.permutation, `${WitherStormModConstants.MOD_ID}:is_double`) || blockToCheck.typeId !== equipment.typeId) return;
      if (f === Direction.Up || f === Direction.Down) {
        const state = getSetState(1 /* Get */, blockToCheck.permutation, "minecraft:vertical_half");
        const sound = blockToCheck.hasTag("wood") ? "wood" : "stone";
        if (f === Direction.Up && state === "bottom" || f === Direction.Down && state === "top") {
          data.cancel = true;
          if (player.getGameMode() !== GameMode5.Creative) {
            const { amount, typeId: id } = equipment.getItem();
            const newItem = amount > 1 ? new ItemStack4(id, amount - 1) : void 0;
            system6.run(() => equipment.setItem(newItem));
          }
          system6.run(() => {
            blockToCheck.setPermutation(getSetState(0 /* Set */, blockToCheck.permutation, `${WitherStormModConstants.MOD_ID}:is_double`, true));
            blockToCheck.setWaterlogged(false);
            blockToCheck.dimension.playSound(`place.${sound}`, blockToCheck.location, { pitch: 0.8 });
          });
        }
      }
    }
  });
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:slab_destroy`, {
    onPlayerBreak: ({ brokenBlockPermutation, player, block: { dimension, location } }) => {
      if (!player?.isValid) return;
      const equipment = player.getComponent("equippable").getEquipment(EquipmentSlot5.Mainhand);
      if (!equipment || player.getGameMode() == GameMode5.Creative) return;
      const hasST = equipment.getComponent("enchantable")?.hasEnchantment("silk_touch");
      if (!hasST) return;
      dimension.spawnItem(
        new ItemStack4(brokenBlockPermutation.type.id),
        location
      );
    }
  });
}

// BP/src/blocks/Tnt.ts
import { BlockPermutation as BlockPermutation2, system as system7 } from "@minecraft/server";
function registerTnt(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:tnt_fuse`, {
    onRedstoneUpdate: ({ block, powerLevel }, { params }) => {
      const { permutation, dimension } = block;
      const { sound } = params;
      const soundId = sound ?? "random.fuse";
      const blockId = block.typeId;
      const bLoc = block.location;
      let changeRotation;
      if (powerLevel > 0) {
        if (soundId === "block.fbomb.fuse") {
          dimension.runCommand("stopsound @a block.fbomb.pulse");
          playSound(block.dimension, bLoc, 256, soundId);
          const fDirection = permutation.getState("minecraft:cardinal_direction");
          if (fDirection) {
            const checkRotation = {
              north: 0,
              south: 180,
              east: 90,
              west: -90
            };
            changeRotation = checkRotation[fDirection];
          }
        } else dimension.playSound(soundId, bLoc);
        bLoc.x += 0.5;
        bLoc.z += 0.5;
        const tnt = dimension.spawnEntity(blockId, bLoc);
        if (tnt) {
          if (changeRotation !== void 0) tnt.setRotation({ x: 0, y: changeRotation });
          tnt.applyImpulse({ x: rangeValue(-0.1, 0.1), y: 0.25, z: rangeValue(-0.1, 0.1) });
        }
        if (!block.typeId.includes("firework_bundle")) {
          block.setType("minecraft:air");
        } else {
          block.setPermutation(BlockPermutation2.resolve("witherstormmod:has_lit", { "witherstormmod:has_lit": true }));
          system7.runTimeout(() => block.setType("minecraft:air"), 600);
        }
      }
    }
  });
}

// BP/src/blocks/Torch.ts
import {
  Direction as Direction2
} from "@minecraft/server";
function registerTorch(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:torch_particle`, {
    onTick: ({ block: { permutation, location, dimension } }) => {
      if (Math.floor(Math.random() * 10) != 0) return;
      const particles = [
        "minecraft:basic_smoke_particle",
        `${WitherStormModConstants.MOD_ID}:tainted_torch`
      ];
      const face = getSetState(1 /* Get */, permutation, "minecraft:block_face");
      location.x += 0.5;
      location.y += 0.7;
      location.z += 0.5;
      if (face === "up") {
        for (const particle of particles)
          dimension.spawnParticle(particle, location);
      } else {
        const direction = Direction2[face.charAt(0).toUpperCase() + face.slice(1)];
        const directionOffset = { x: direction === Direction2.East ? -1 : direction === Direction2.West ? 1 : 0, z: direction === Direction2.South ? -1 : direction === Direction2.North ? 1 : 0 };
        const xzOffset = 0.22;
        const yOffset = 0.27;
        for (const particle of particles) {
          dimension.spawnParticle(particle, {
            x: location.x + xzOffset * directionOffset.x,
            y: location.y + yOffset,
            z: location.z + xzOffset * directionOffset.z
          });
        }
      }
    }
  });
}

// BP/src/blocks/Trapdoor.ts
function registerTrapdoor(registry) {
  registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:trapdoor`, {
    onRedstoneUpdate: ({ block, powerLevel }) => {
      const {
        location: bLoc,
        permutation
      } = block;
      const openState = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`);
      const isPowered = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`);
      const hasRedstonePower = powerLevel > 0;
      let newPermutation = getSetState(0 /* Set */, permutation, `${WitherStormModConstants.MOD_ID}:powered_bit`, !isPowered);
      const toggleOpen = () => newPermutation = getSetState(0 /* Set */, newPermutation, `${WitherStormModConstants.MOD_ID}:open_bit`, !openState);
      const play = (action) => block.dimension.playSound((action ? "open" : "close") + ".wooden_trapdoor", bLoc);
      if (isPowered && !hasRedstonePower) {
        if (openState) {
          toggleOpen();
          play(!openState);
        }
        block.setPermutation(newPermutation);
      } else if (!isPowered && hasRedstonePower) {
        if (!openState) {
          toggleOpen();
          play(!openState);
        }
        block.setPermutation(newPermutation);
      }
    },
    onPlayerInteract: ({ block }) => {
      const { permutation } = block;
      const openState = getSetState(1 /* Get */, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`);
      const openClose = (openState ? "open" : "close") + ".wooden_trapdoor";
      block.setPermutation(getSetState(0 /* Set */, permutation, `${WitherStormModConstants.MOD_ID}:open_bit`, !openState));
      block.dimension.playSound(openClose, block.location);
    }
  });
}

// BP/src/blocks/SuperBeacon.ts
import { system as system9, world as world8 } from "@minecraft/server";

// BP/src/blocks/BlockInteractions.ts
import {
  world as world7,
  system as system8,
  GameMode as GameMode6,
  ItemStack as ItemStack5,
  BlockPermutation as BlockPermutation3
} from "@minecraft/server";
var beaconEntities = /* @__PURE__ */ new Map();
var tnts = ["formidibomb", "super_tnt", "firework_bundle"];
var { beforeEvents, afterEvents: afterEvents3 } = world7;
beforeEvents.playerBreakBlock.subscribe(({ block }) => {
  const blockId = block.type.id;
  if (blockId != `${WitherStormModConstants.MOD_ID}:firework_bundle`) return;
  block.dimension.getEntities({ type: `${WitherStormModConstants.MOD_ID}:firework_bundle`, location: alignToMiddle(block.location), maxDistance: 0.1 }).forEach((entity) => system8.run(() => entity.remove()));
});
afterEvents3.blockExplode.subscribe(({ block, explodedBlockPermutation }) => {
  const blockId = explodedBlockPermutation.type.id;
  if (tnts.every((b) => blockId !== `${WitherStormModConstants.MOD_ID}:${b}`)) return;
  const bLoc = block.location;
  let spawnOptions;
  if (blockId !== `${WitherStormModConstants.MOD_ID}:${tnts[2]}`) spawnOptions = {
    spawnEvent: "from_explosion"
  };
  let changeRotation;
  console.warn(blockId);
  if (blockId === `${WitherStormModConstants.MOD_ID}:${tnts[0]}`) {
    const fDirection = explodedBlockPermutation.getState("minecraft:cardinal_direction");
    if (fDirection) {
      const checkRotation = {
        "north": 0,
        "south": 180,
        "east": 90,
        "west": -90
      };
      changeRotation = checkRotation[fDirection];
    }
    block.dimension.runCommand("stopsound @a block.fbomb.pulse");
    playSound(block.dimension, bLoc, 256, "block.fbomb.fuse_fast");
  }
  const tnt = block.dimension.spawnEntity(blockId, bLoc, spawnOptions);
  if (tnt && changeRotation !== void 0) tnt.setRotation({ x: 0, y: changeRotation });
});
beforeEvents.playerInteractWithBlock.subscribe(async (data) => {
  const { block, itemStack, player, blockFace, isFirstEvent } = data;
  if (!isFirstEvent) return;
  const {
    typeId: blockId,
    permutation,
    location: bLoc,
    dimension
  } = block;
  let decreaseAmount;
  let afterFunc;
  if (block.typeId === "witherstormmod:super_beacon") {
    const key = `${block.dimension.id}:${block.location.x},${block.location.y},${block.location.z}`;
    let entities = beaconEntities.get(key);
    if (!entities) {
      entities = [];
      beaconEntities.set(key, entities);
    }
    const blockPermutation = block.permutation;
    const isLocked = blockPermutation.getState("witherstormmod:is_locked") == true;
    if (itemStack) {
      data.cancel = true;
      afterFunc = () => {
        if (!isLocked && entities.length <= 15) {
          const slot2 = player.selectedSlotIndex;
          if (player.getGameMode() != GameMode6.Creative) {
            if (itemStack.amount <= 1) {
              inv.setItem(slot2, void 0);
            } else {
              itemStack.amount--;
              inv.setItem(slot2, itemStack);
            }
          }
          const entity = block.dimension.spawnEntity("misc:beacon_items", alignToMiddle(block.location));
          entities.push(entity);
          player.dimension.playSound("random.pop", player.location);
          entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${itemStack.typeId}`);
          entity.setDynamicProperty("itemId", itemStack.typeId);
          entity.setRotation({ x: 0, y: player.getRotation().y + rangeValue(-180, 180) });
          for (const recipe of BEACON_RECIPES) {
            if (!matchesRecipe(entities, recipe))
              continue;
            if (!meetsRequirements(recipe, block))
              continue;
            const { result } = recipe;
            if (result.entity) {
              for (const entity2 of entities) {
                (async () => {
                  block.setPermutation(blockPermutation.withState("witherstormmod:is_locked", true));
                  await system8.waitTicks(1);
                  dimension.getEntities({ type: "misc:beam", location: alignToMiddle(block.location), closest: 1 }).forEach((beam) => beam.playAnimation("animation.beam.deactivate"));
                  entity2.playAnimation("animation.beacon_items.activate");
                  await system8.waitTicks(80);
                  beaconEntities.delete(key);
                  if (!entity2.isValid) return;
                  entity2.remove();
                })();
              }
              (async () => {
                await system8.waitTicks(1);
                playSound(dimension, bLoc, 64, "bowels.hurt");
                playSound(dimension, bLoc, 64, "ambient.tremble");
                await system8.waitTicks(70);
                if (!entity.isValid || !result.entity) return;
                const spawnedEntity = block.dimension.spawnEntity(
                  result.entity.typeId,
                  offsetLocation(alignToMiddle(bLoc), 0, 1, 0),
                  result.entity.spawnEvent ? { spawnEvent: result.entity.spawnEvent } : void 0
                );
                spawnedEntity.nameTag = result.entity.nameTag ? result.entity.nameTag : "";
                dimension.spawnParticle("witherstormmod:smoke", offsetLocation(alignToMiddle(bLoc), 0, 1, 0));
                playSound(dimension, bLoc, 64, "mob.commanded_wither.activate");
                if (result.entity.typeId == "minecraft:ender_dragon") {
                  const [crystal] = block.dimension.getEntities({
                    type: "misc:crystal",
                    location: alignToMiddle(bLoc),
                    maxDistance: 0,
                    closest: 1
                  });
                  crystal?.remove();
                }
                await system8.waitTicks(6);
                block.setPermutation(blockPermutation.withState("witherstormmod:is_locked", false));
              })();
            }
            if (result.item) {
              (async () => {
                if (entity.isValid) {
                  const item = block.dimension.spawnItem(
                    new ItemStack5(
                      result.item?.typeId,
                      result.item?.amount ?? 1
                    ),
                    offsetLocation(alignToMiddle(bLoc), 0, 2, 0)
                  );
                  item.applyImpulse({ x: rangeValue(-0.1, 0.1), y: 0, z: rangeValue(-0.1, 0.1) });
                  dimension.spawnParticle("witherstormmod:smoke", offsetLocation(alignToMiddle(bLoc), 0, 2, 0));
                  playSound(dimension, bLoc, 64, "mob.commanded_wither.activate");
                  await system8.waitTicks(1);
                  for (const entity2 of entities) {
                    beaconEntities.delete(key);
                    if (entity2.isValid) {
                      entity2.remove();
                    }
                  }
                }
              })();
            }
            break;
          }
        }
      };
    } else if (!isLocked) {
      system8.run(() => {
        const entities2 = beaconEntities.get(key);
        if (entities2 && entities2.length > 0) {
          const entity = entities2.pop();
          if (entity?.isValid) {
            entity.kill();
          }
          if (entities2.length === 0) {
            beaconEntities.delete(key);
          }
        }
      });
    }
  }
  if (!itemStack) return;
  const { typeId: itemId } = itemStack;
  const { selectedSlotIndex: slot } = player;
  const directionFaces = blockFace.toLowerCase();
  const directionMap = {
    "up": "above",
    "down": "below"
  };
  const direction = permutation.getState("minecraft:block_face");
  const inventoryComp = player.getComponent("inventory");
  if (!inventoryComp) return;
  const inv = inventoryComp.container;
  if (!inv) return;
  const offsetFuncName = directionMap[directionFaces] || directionFaces;
  if (typeof block[offsetFuncName] !== "function") return;
  let blockOffset = block[offsetFuncName]();
  if (!blockOffset) return;
  let blockOffId = blockOffset.typeId;
  if (blockOffId === itemId && blockOffId.endsWith("slab")) {
    const [namespace] = blockOffId.split(":");
    if (namespace !== WitherStormModConstants.MOD_ID) return;
    const isDouble = namespace + ":is_double";
    const sound = blockOffset.hasTag("wood") ? "wood" : "stone";
    if ((blockFace === "Up" || blockFace === "Down") && blockOffId === blockId)
      blockOffset = block;
    if (player.getGameMode() !== GameMode6.Creative) {
      const { amount } = itemStack;
      const newItem = amount > 1 ? itemStack : void 0;
      if (newItem) newItem.amount--;
      system8.run(() => decreaseAmount = () => inv.setItem(slot, newItem));
    }
    afterFunc = () => {
      if (decreaseAmount) decreaseAmount();
      blockOffset.dimension.playSound(`place.${sound}`, blockOffset.location, { pitch: 0.8 });
      blockOffset.setPermutation(blockOffset.permutation.withState(isDouble, true));
      blockOffset.setWaterlogged(false);
    };
  }
  if (tnts.some((typeId) => blockId === `${WitherStormModConstants.MOD_ID}:${typeId}`)) {
    const itemIds = [
      "minecraft:flint_and_steel",
      "minecraft:fire_charge"
    ];
    if (itemIds.some((id) => itemId === id)) {
      data.cancel = true;
      if (blockId == `${WitherStormModConstants.MOD_ID}:firework_bundle` && block.permutation.getState("witherstormmod:has_lit")) return;
      let newItem;
      if (itemId === itemIds[0])
        newItem = itemDurabilityDecrease(itemStack, player);
      else if (player.getGameMode() !== GameMode6.Creative) {
        const { amount } = itemStack;
        newItem = amount > 1 ? itemStack : void 0;
        if (newItem) newItem.amount--;
      }
      system8.run(() => decreaseAmount = () => inv.setItem(slot, newItem));
      let stopSoundId;
      let soundId;
      let distance5;
      let changeRotation;
      if (blockId === `${WitherStormModConstants.MOD_ID}:${tnts[1]}`)
        soundId = "block.super.fuse";
      else if (blockId === `${WitherStormModConstants.MOD_ID}:${tnts[0]}`) {
        stopSoundId = "block.fbomb.pulse";
        soundId = "block.fbomb.fuse";
        distance5 = 256;
        const fDirection = permutation.getState("minecraft:cardinal_direction");
        if (fDirection) {
          const checkRotation = {
            "north": 0,
            "south": 180,
            "east": 90,
            "west": -90
          };
          changeRotation = checkRotation[fDirection];
        }
      } else
        soundId = "random.fuse";
      afterFunc = () => {
        if (decreaseAmount) decreaseAmount();
        if (stopSoundId) block.dimension.runCommand(`stopsound @a ${stopSoundId}`);
        if (distance5) playSound(block.dimension, bLoc, distance5, soundId);
        else block.dimension.playSound(soundId, bLoc);
        const tnt = block.dimension.spawnEntity(blockId, { x: bLoc.x + 0.5, y: bLoc.y, z: bLoc.z + 0.5 });
        if (tnt) {
          if (changeRotation !== void 0) tnt.setRotation({ x: 0, y: changeRotation });
          tnt.applyImpulse({ x: rangeValue(-0.1, 0.1), y: 0.2, z: rangeValue(-0.1, 0.1) });
        }
        if (!block.typeId.includes("firework_bundle")) {
          block.setType("minecraft:air");
        } else {
          block.setPermutation(BlockPermutation3.resolve("witherstormmod:firework_bundle", { "witherstormmod:has_lit": true }));
          system8.runTimeout(() => block.setType("minecraft:air"), 600);
        }
      };
    }
  }
  if (itemId === "minecraft:shears" && blockId === WitherStormModConstants.MOD_ID + ":tainted_pumpkin") {
    afterFunc = () => {
      block.setType(blockId.replace("_", "_carved_"));
      block.dimension.playSound("pumpkin.carve", bLoc);
      block.setPermutation(block.permutation.withState("minecraft:cardinal_direction", directionFaces));
      if (world7.gameRules.doTileDrops)
        block.dimension.spawnItem(new ItemStack5("minecraft:pumpkin_seeds", 1), bLoc);
      const newItem = itemDurabilityDecrease(itemStack, player);
      inv.setItem(slot, newItem);
    };
  }
  if (itemStack.hasTag("minecraft:is_axe") && ["log", "wood"].some((id) => blockId === `witherstormmod:tainted_${id}`)) {
    afterFunc = () => {
      block.setType(blockId.replace(":", ":stripped_"));
      block.dimension.playSound("use.wood", bLoc);
      if (blockId.endsWith("_log"))
        block.setPermutation(block.permutation.withState("minecraft:block_face", direction));
      const newItem = itemDurabilityDecrease(itemStack, player);
      inv.setItem(slot, newItem);
    };
  }
  if (afterFunc) system8.run(() => {
    try {
      if (afterFunc) afterFunc();
    } catch (error) {
    }
  });
});

// BP/src/blocks/SuperBeacon.ts
world8.beforeEvents.playerBreakBlock.subscribe(({ block, player }) => {
  const blockId = block.type.id;
  if (blockId != `${WitherStormModConstants.MOD_ID}:super_beacon`) return;
  const key = `${block.dimension.id}:${block.location.x},${block.location.y},${block.location.z}`;
  block.dimension.getEntities({ location: alignToMiddle(block.location), maxDistance: 0.1, families: ["inanimate"] }).forEach((entity) => system9.run(() => {
    player.stopSound("ambient.super_beacon");
    if (entity.typeId == "misc:beacon_items") {
      entity.kill();
    } else {
      entity.remove();
    }
  }));
  beaconEntities.delete(key);
});
var BEAM_OWNER = "ownerCrystal";
system9.runInterval(() => {
  for (const dimension of dimensions) {
    const beams = dimension.getEntities({ type: "misc:beam" });
    try {
      for (const crystal of dimension.getEntities({ type: "misc:crystal" })) {
        const { x, y, z } = crystal.location;
        const bx = Math.floor(x);
        const by = Math.floor(y) - 1;
        const bz = Math.floor(z);
        let valid = true;
        for (let dx = -1; dx <= 1 && valid; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const block = dimension.getBlock({
              x: bx + dx,
              y: by,
              z: bz + dz
            });
            if (!block || block.typeId !== "minecraft:lapis_block") {
              valid = false;
              break;
            }
          }
        }
        if (dimension.getBlock(crystal.location)?.typeId !== "witherstormmod:super_beacon") crystal.remove();
        let beam = beams.find(
          (e) => e.getDynamicProperty(BEAM_OWNER) === crystal.id
        );
        if (valid) {
          if (!beam) {
            beam = dimension.spawnEntity(
              "misc:beam",
              crystal.location
            );
            beam.setDynamicProperty(BEAM_OWNER, crystal.id);
            playSound(dimension, beam.location, 64, "ambient.super_beacon.activate");
          }
        } else {
          if (beam?.isValid) {
            dimension.getPlayers({ location: beam.location, maxDistance: 64 }).forEach((player) => {
              if (!beam) return;
              player.stopSound("ambient.super_beacon");
              playSound(dimension, beam.location, 64, "ambient.super_beacon.deactivate");
            });
            beam.remove();
          }
        }
      }
      const crystals = new Set(
        dimension.getEntities({
          type: "misc:crystal"
        }).map((e) => e.id)
      );
      for (const beam of beams) {
        const owner = beam.getDynamicProperty(BEAM_OWNER);
        if (typeof owner === "string" && !crystals.has(owner)) {
          beam.remove();
        }
      }
    } catch {
    }
  }
}, 1);

// BP/src/blocks/WitheredPhlegm.ts
import { Player as Player4, system as system10, world as world9, ItemStack as ItemStack6 } from "@minecraft/server";

// BP/src/lootTables/bowels_general.ts
var bowels_general = [
  // witherstormmod
  WitherStormModConstants.MOD_ID + ":tainted_skeleton_wall",
  WitherStormModConstants.MOD_ID + ":tainted_zombie_lying",
  WitherStormModConstants.MOD_ID + ":tainted_zombie_sitting",
  WitherStormModConstants.MOD_ID + ":tainted_zombie_wall",
  WitherStormModConstants.MOD_ID + ":tainted_skull_ceiling",
  WitherStormModConstants.MOD_ID + ":withered_flesh",
  WitherStormModConstants.MOD_ID + ":withered_bone",
  // minerals
  "minecraft:diamond",
  "minecraft:emerald",
  "minecraft:gold_ingot",
  "minecraft:redstone",
  "minecraft:iron_axe",
  // armor
  "minecraft:diamond_chestplate",
  "minecraft:iron_boots",
  "minecraft:iron_ingot",
  "minecraft:iron_helmet",
  // crops
  "minecraft:carrot",
  "minecraft:wheat_seeds",
  "minecraft:wheat",
  "minecraft:potato",
  "minecraft:wheat",
  "minecraft:golden_carrot",
  "minecraft:golden_apple",
  "minecraft:enchanted_golden_apple",
  "minecraft:glow_berries",
  "minecraft:obsidian",
  // mob loot
  "minecraft:slime_ball",
  "minecraft:arrow",
  // misc
  "minecraft:name_tag"
];

// BP/src/blocks/WitheredPhlegm.ts
var { afterEvents: afterEvents4 } = world9;
afterEvents4.entityContainerOpened.subscribe(({ entity, openSource }) => {
  if (!(openSource.entity instanceof Player4) || entity.typeId != "misc:phlegm_container") return;
  playSound(entity.dimension, entity.location, 16, "withered_phlegm_block.open");
});
afterEvents4.entityContainerClosed.subscribe(({ entity, closeSource }) => {
  if (!(closeSource.entity instanceof Player4) || entity.typeId != "misc:phlegm_container") return;
  playSound(entity.dimension, entity.location, 16, "withered_phlegm_block.close");
});
afterEvents4.playerPlaceBlock.subscribe(({ block }) => {
  if (block.typeId != WitherStormModConstants.MOD_ID + ":withered_phlegm_block") return;
  block.dimension.spawnEntity("misc:phlegm_container", alignToMiddle(block.location));
});
afterEvents4.entitySpawn.subscribe(({ entity, cause }) => {
  if (entity.typeId != "misc:phlegm_container" || cause != "Event") return;
  for (let i = 0; i < 25; i++) {
    if (getProperty(entity, "has_generated_loot")) break;
    const itemName = `${bowels_general[Math.floor(rangeValue(0, bowels_general.length))]}`;
    if (Math.random() < 0.4) entity.getComponent("inventory")?.container.setItem(i, new ItemStack6(itemName, clamp(Math.floor(rangeValue(1, 8)), 1, new ItemStack6(itemName).maxAmount)));
    if (i >= 24) setProperty(entity, "has_generated_loot", true);
  }
});
system10.runInterval(() => {
  for (const dimension of dimensions) {
    for (const entity of dimension.getEntities({ type: "misc:phlegm_container" })) {
      const block = entity.dimension.getBlock(entity.location);
      if (block?.typeId !== WitherStormModConstants.MOD_ID + ":withered_phlegm_block") {
        entity.triggerEvent("despawn");
        continue;
      }
      if (entity.nameTag !== "Withered Phlegm Block") entity.nameTag = "Withered Phlegm Block";
      const player = dimension.getPlayers({ location: entity.location, maxDistance: 4, closest: 1 })[0];
      if (player) {
        entity.triggerEvent(player.isSneaking ? "enable_hitbox" : "disable_hitbox");
      }
    }
    for (const player of dimension.getPlayers()) {
      const nearestBeacon = findNearestBlock(dimension, player.location, 4, WitherStormModConstants.MOD_ID + ":super_beacon");
      if (!nearestBeacon) continue;
      const location = alignToMiddle(nearestBeacon.location);
      if (dimension.getEntities({ location, type: "misc:crystal", closest: 1, maxDistance: 0 }).length === 0) {
        dimension.spawnEntity("misc:crystal", location);
      }
    }
  }
});
system10.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
  blockComponentRegistry.registerCustomComponent("witherstormmod:withered_phlegm_block", {
    onTick: ({ block }) => {
      if (!block.dimension.isChunkLoaded(block.location) || block.dimension.getPlayers({ location: block.location, maxDistance: 16 }).length < 1) return;
      const center = alignToMiddle(block.location);
      let phlegmContainer = block.dimension.getEntities({ type: "misc:phlegm_container", location: center, closest: 1, maxDistance: 0 });
      if (phlegmContainer.length < 1) {
        block.dimension.spawnEntity("misc:phlegm_container", center, { spawnEvent: "naturally_generated" });
        phlegmContainer = block.dimension.getEntities({ type: "misc:phlegm_container", location: center, closest: 1, maxDistance: 0 });
      }
      const container = phlegmContainer[0];
      if (!container?.isValid) return;
      const inventory = container.getComponent("inventory")?.container;
      if (!inventory) return;
      const items = block.dimension.getEntities({ location: center, maxDistance: 8, minDistance: 0.1, type: "minecraft:item" });
      for (const entity of items) {
        if (!entity.isValid) continue;
        const dx = entity.location.x - center.x;
        const dy = entity.location.y - center.y;
        const dz = entity.location.z - center.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist <= 0) continue;
        pullEntityWithVelocity(entity, center, 0.12 / (dist * 0.1), void 0, false);
        if (dist > 1.1) continue;
        const item = entity.getComponent("item")?.itemStack;
        if (!item) continue;
        for (let i = 0; i < 25; i++) {
          const slot = inventory.getItem(i);
          if (!slot || slot.typeId === item.typeId && slot.amount < slot.maxAmount) {
            playSound(entity.dimension, entity.location, 16, "random.pop");
            entity.remove();
            inventory.setItem(i, slot ? new ItemStack6(item.typeId, clamp(slot.amount + item.amount, 0, slot.maxAmount)) : item);
            break;
          }
        }
      }
    }
  });
});

// BP/src/blocks/TotemSpawning.ts
import {
  world as world10,
  system as system11,
  BlockPermutation as BlockPermutation4,
  BlockVolume as BlockVolume2,
  Difficulty
} from "@minecraft/server";
world10.afterEvents.playerPlaceBlock.subscribe((event) => {
  const { block, player } = event;
  if (!player) return;
  if (world10.getDifficulty() === Difficulty.Peaceful) return;
  const structure = WitherStormModConstants.MOD_ID + ":tainted_carved_pumpkin", structureJack = WitherStormModConstants.MOD_ID + ":tainted_jack_o_lantern", centerIron = "minecraft:iron_block", centerSnow = "minecraft:snow", structureSkull = "minecraft:wither_skeleton_skull", centerCommand = "minecraft:command_block", soulSand = "minecraft:soul_sand", soulSoil = "minecraft:soul_soil", air = BlockPermutation4.resolve("minecraft:air"), blockHead = block;
  if (blockHead.typeId === structure || blockHead.typeId === structureJack) {
    const blockCenter = block.below();
    if (!blockCenter) return;
    const blockWest = blockCenter.west(), blockEast = blockCenter.east(), blockBelow = blockCenter.below(), blockNorth = blockCenter.north(), blockSouth = blockCenter.south();
    if (!blockWest || !blockEast || !blockBelow || !blockNorth || !blockSouth) return;
    if (blockCenter.typeId === centerIron && blockBelow.typeId === centerIron) {
      const East2West = blockEast.typeId === centerIron && blockWest.typeId === centerIron && blockEast.below()?.typeId === "minecraft:air" && blockWest.below()?.typeId === "minecraft:air", North2South = blockNorth.typeId === centerIron && blockSouth.typeId === centerIron && blockNorth.below()?.typeId === "minecraft:air" && blockSouth.below()?.typeId === "minecraft:air";
      if (East2West || North2South) {
        blockHead.setPermutation(air);
        blockCenter.setPermutation(air);
        blockBelow.setPermutation(air);
        if (East2West) {
          blockEast.setPermutation(air);
          blockWest.setPermutation(air);
        } else {
          blockNorth.setPermutation(air);
          blockSouth.setPermutation(air);
        }
        const spawnLoc = { x: blockBelow.location.x, y: blockBelow.location.y, z: blockBelow.location.z };
        const playerDimension = player.dimension;
        const playerValid = player?.isValid;
        system11.run(() => {
          if (playerValid) {
            playerDimension.spawnEntity(WitherStormModConstants.MOD_ID + ":sickened_iron_golem", spawnLoc);
          }
        });
      }
    }
    if (blockCenter.typeId === centerSnow && blockBelow.typeId === centerSnow) {
      blockHead.setPermutation(air);
      blockCenter.setPermutation(air);
      blockBelow.setPermutation(air);
      const spawnLoc = { x: blockBelow.location.x, y: blockBelow.location.y, z: blockBelow.location.z };
      const playerDimension = player.dimension;
      const playerValid = player?.isValid;
      system11.run(() => {
        if (playerValid) {
          playerDimension.spawnEntity(WitherStormModConstants.MOD_ID + ":sickened_snow_golem", spawnLoc);
        }
      });
    }
  }
  if (blockHead.typeId === structureSkull) {
    let blockCenter = block.below();
    if (!blockCenter) return;
    let blockEast = block.east(), blockWest = block.west(), blockNorth = block.north(), blockSouth = block.south(), blockCenEast = blockCenter.east(), blockCenWest = blockCenter.west(), blockCenNorth = blockCenter.north(), blockCenSouth = blockCenter.south(), blockBelow = blockCenter.below();
    if (!blockEast || !blockWest || !blockNorth || !blockSouth || !blockCenEast || !blockCenWest || !blockCenNorth || !blockCenSouth || !blockBelow) return;
    if (blockCenter.east()?.typeId === centerCommand) {
      blockCenter = blockCenter.east();
      blockEast = blockEast.east();
      blockWest = blockWest.east();
      blockNorth = blockNorth.east();
      blockSouth = blockSouth.east();
      blockCenEast = blockCenEast.east();
      blockCenWest = blockCenWest.east();
      blockCenNorth = blockCenNorth.east();
      blockCenSouth = blockCenSouth.east();
      blockBelow = blockBelow.east();
    } else if (blockCenter.west()?.typeId === centerCommand) {
      blockCenter = blockCenter.west();
      blockEast = blockEast.west();
      blockWest = blockWest.west();
      blockNorth = blockNorth.west();
      blockSouth = blockSouth.west();
      blockCenEast = blockCenEast.west();
      blockCenWest = blockCenWest.west();
      blockCenNorth = blockCenNorth.west();
      blockCenSouth = blockCenSouth.west();
      blockBelow = blockBelow.west();
    } else if (blockCenter.north()?.typeId === centerCommand) {
      blockCenter = blockCenter.north();
      blockEast = blockEast.north();
      blockWest = blockWest.north();
      blockNorth = blockNorth.north();
      blockSouth = blockSouth.north();
      blockCenEast = blockCenEast.north();
      blockCenWest = blockCenWest.north();
      blockCenNorth = blockCenNorth.north();
      blockCenSouth = blockCenSouth.north();
      blockBelow = blockBelow.north();
    } else if (blockCenter.south()?.typeId === centerCommand) {
      blockCenter = blockCenter.south();
      blockEast = blockEast.south();
      blockWest = blockWest.south();
      blockNorth = blockNorth.south();
      blockSouth = blockSouth.south();
      blockCenEast = blockCenEast.south();
      blockCenWest = blockCenWest.south();
      blockCenNorth = blockCenNorth.south();
      blockCenSouth = blockCenSouth.south();
      blockBelow = blockBelow.south();
    }
    if (blockCenter.typeId === centerCommand && (blockBelow.typeId === soulSand || blockBelow.typeId === soulSoil)) {
      const East2West = blockCenter.above()?.typeId === structureSkull && blockEast.typeId === structureSkull && blockWest.typeId === structureSkull && (blockCenEast.typeId === soulSand || blockCenEast.typeId === soulSoil) && (blockCenWest.typeId === soulSand || blockCenWest.typeId === soulSoil) && blockCenEast.below()?.typeId === "minecraft:air" && blockCenWest.below()?.typeId === "minecraft:air", North2South = blockCenter.above()?.typeId === structureSkull && blockNorth.typeId === structureSkull && blockSouth.typeId === structureSkull && (blockCenNorth.typeId === soulSand || blockCenNorth.typeId === soulSoil) && (blockCenSouth.typeId === soulSand || blockCenSouth.typeId === soulSoil) && blockCenNorth.below()?.typeId === "minecraft:air" && blockCenSouth.below()?.typeId === "minecraft:air", { x, y, z } = blockCenter.location;
      if (East2West || North2South) {
        let volume;
        if (East2West) {
          volume = new BlockVolume2({ x: x - 1, y: y - 1, z }, { x: x + 1, y: y + 1, z });
        } else {
          volume = new BlockVolume2({ x, y: y - 1, z: z - 1 }, { x, y: y + 1, z: z + 1 });
        }
        block.dimension.fillBlocks(volume, air);
        const blockBelowLoc = { x: blockBelow.location.x, y: blockBelow.location.y, z: blockBelow.location.z };
        const spawnLoc = {
          x: blockBelowLoc.x + 0.5,
          y: blockBelowLoc.y,
          z: blockBelowLoc.z + 0.5
        };
        const blockDimension = block.dimension;
        const playerDimension = player.dimension;
        const playerValid = player?.isValid;
        system11.run(() => {
          blockDimension.playSound("mob.commanded_wither.activate", blockBelowLoc);
          if (playerValid) {
            playerDimension.spawnEntity(WitherStormModConstants.MOD_ID + ":wither_storm", spawnLoc, { spawnEvent: "minecraft:spawned_invulnerable" });
          }
        });
      }
    }
  }
});

// BP/src/entities/WitherStorm.ts
import {
  world as world16,
  system as system17,
  GameMode as GameMode9,
  Entity as Entity6,
  Player as Player10,
  ItemStack as ItemStack9
} from "@minecraft/server";

// BP/src/lib/VanillaJukeBox.ts
var VanillaJukeBox = class _VanillaJukeBox {
  activeJukeboxes = /* @__PURE__ */ new Map();
  static posKey(pos) {
    return `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
  }
  scanForActiveJukeboxes(dimension, center, radius) {
    const players = dimension.getPlayers({
      location: center,
      maxDistance: radius
    });
    for (const player of players) {
      if (!player.isValid) continue;
      const ploc = player.location;
      const px = Math.floor(ploc.x);
      const pz = Math.floor(ploc.z);
      const scanRadius = 24;
      for (let x = px - scanRadius; x <= px + scanRadius; x += 2) {
        for (let z = pz - scanRadius; z <= pz + scanRadius; z += 2) {
          try {
            const block = dimension.getTopmostBlock({ x, z });
            if (!block) continue;
            const by = block.location.y;
            for (let y = by; y >= by - 8; y--) {
              const checkBlock = dimension.getBlock({ x, y, z });
              if (!checkBlock) continue;
              if (checkBlock.typeId === "minecraft:jukebox") {
                const recordPlayer = checkBlock.getComponent("record_player");
                if (recordPlayer && recordPlayer.isPlaying()) {
                  const key = _VanillaJukeBox.posKey(checkBlock.location);
                  this.activeJukeboxes.set(key, { x: checkBlock.location.x, y: checkBlock.location.y, z: checkBlock.location.z });
                }
              }
            }
          } catch (e) {
          }
        }
      }
    }
  }
  prune(dimension, center, maxDistance) {
    for (const [key, pos] of this.activeJukeboxes.entries()) {
      try {
        const dx = pos.x - center.x;
        const dy = pos.y - center.y;
        const dz = pos.z - center.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > maxDistance * maxDistance) {
          this.activeJukeboxes.delete(key);
          continue;
        }
        const block = dimension.getBlock(pos);
        if (!block || block.typeId !== "minecraft:jukebox") {
          this.activeJukeboxes.delete(key);
          continue;
        }
        const recordPlayer = block.getComponent("record_player");
        if (!recordPlayer || !recordPlayer.isPlaying()) {
          this.activeJukeboxes.delete(key);
        }
      } catch (e) {
        this.activeJukeboxes.delete(key);
      }
    }
  }
  getActivePositions() {
    return Array.from(this.activeJukeboxes.values());
  }
  hasActiveJukeboxes() {
    return this.activeJukeboxes.size > 0;
  }
  getNearestJukebox(pos) {
    let nearest = void 0;
    let minDistSq = Infinity;
    for (const jpos of this.activeJukeboxes.values()) {
      const dx = jpos.x - pos.x;
      const dy = jpos.y - pos.y;
      const dz = jpos.z - pos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < minDistSq) {
        minDistSq = distSq;
        nearest = jpos;
      }
    }
    return nearest;
  }
  clear() {
    this.activeJukeboxes.clear();
  }
};

// BP/src/lib/WitherStormFlying.ts
import { Entity as Entity4 } from "@minecraft/server";
var WitherStormFlying = class {
  currentFlyingHeight = 95;
  lastFlyingSwitchTime = 0;
  // Java line 705-729: Scans radius for highest terrain, returns Y velocity
  getHeightToAscendTo(storm, currentVelocityY, desiredHeight, ascendSpeed, phase) {
    let finalHeightY = currentVelocityY;
    const dimension = storm.dimension;
    const loc = storm.location;
    let radius = 2;
    if (phase === 4) radius = 6;
    else if (phase === 5) radius = 12;
    else if (phase >= 6) radius = 18;
    let highest = -140;
    const checkCoords = [
      { x: 0, z: 0 },
      { x: -radius, z: 0 },
      { x: radius, z: 0 },
      { x: 0, z: -radius },
      { x: 0, z: radius }
    ];
    for (const coord of checkCoords) {
      try {
        const block = dimension.getTopmostBlock({
          x: loc.x + coord.x,
          z: loc.z + coord.z
        });
        if (block && block.location.y > highest) {
          highest = block.location.y;
        }
      } catch (e) {
      }
    }
    if (highest === -140) {
      try {
        const block = dimension.getTopmostBlock(loc);
        if (block) highest = block.location.y;
      } catch (e) {
      }
    }
    const heightToAscendTo = highest + desiredHeight;
    if (loc.y < heightToAscendTo || loc.y < heightToAscendTo + 5) {
      finalHeightY = (heightToAscendTo - loc.y) * ascendSpeed;
    }
    return finalHeightY;
  }
  // Java line 580-587: Phase-aware speed calculation
  getFlyingSpeed(phase, distToTarget, isChasing, config) {
    if (phase > 3) {
      let flyingSpeed = 0.05;
      if (isChasing) {
        flyingSpeed += Math.min(config.chasingFlyingSpeed, distToTarget * 1e-3);
      } else if (distToTarget > 205) {
        flyingSpeed += config.normalFlyingSpeed + 0.15;
      } else {
        flyingSpeed += config.normalFlyingSpeed;
      }
      return flyingSpeed;
    }
    return 0.03;
  }
  // Java line 568-578: Should the storm speed up to chase?
  shouldSpeedUp(storm, targetPos, phase, isDistracted, config, isTargetStationary) {
    if (phase >= 4 && config.shouldChaseWhenTargetStopped && targetPos) {
      const loc = storm.location;
      const dx = targetPos.x - loc.x;
      const dy = targetPos.y - loc.y;
      const dz = targetPos.z - loc.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      return isTargetStationary && dist > 122 && !isDistracted;
    }
    return false;
  }
  // Java line 661-702: Full velocity calculation
  doFlying(storm, currentVelocity, target2, phase, config, isDistracted, currentTick, isTargetStationary) {
    let ascendSpeed = 0.02;
    if (phase > 3) {
      if (!config.dynamicFlyingHeight) {
        this.currentFlyingHeight = config.flyingHeight;
        ascendSpeed = 5e-3;
      } else {
        const timeDiff = currentTick - this.lastFlyingSwitchTime;
        if (this.lastFlyingSwitchTime === 0 || timeDiff >= config.dynamicFlyingHeightTime * 20) {
          this.lastFlyingSwitchTime = currentTick;
          this.currentFlyingHeight = Math.floor(rangeValue(60, 80));
        }
      }
    } else {
      this.currentFlyingHeight = 10;
    }
    setProperty(storm, WitherStormModConstants.MOD_ID + ":is_chasing", isTargetStationary);
    const finalHeight = this.getHeightToAscendTo(storm, currentVelocity.y, this.currentFlyingHeight, ascendSpeed, phase);
    let velX = currentVelocity.x;
    let velY = 0;
    let velZ = currentVelocity.z;
    const targetPos = target2 instanceof Entity4 ? target2.location : target2;
    if (targetPos) {
      const loc = storm.location;
      const dx = targetPos.x - loc.x;
      const dz = targetPos.z - loc.z;
      const horizontalDist = Math.sqrt(dx * dx + dz * dz);
      const getTopmostBlock = storm.dimension.getTopmostBlock(storm.location, storm.location.y)?.y;
      const heightAboveGround = Math.floor(storm.location.y - (getTopmostBlock ? getTopmostBlock : 0));
      const isChasing = this.shouldSpeedUp(storm, targetPos, phase, isDistracted, config, isTargetStationary);
      const speed2 = this.getFlyingSpeed(phase, horizontalDist, isChasing, config) + (isChasing && target2 instanceof Entity4 && isTargetStationary ? phase >= 6 ? 0.28 : 0.1 : 0);
      if (phase < 4) {
        if (horizontalDist > 4) {
          const normX = dx / horizontalDist;
          const normZ = dz / horizontalDist;
          velX = velX * 0.4 + normX * 0.3;
          velZ = velZ * 0.4 + normZ * 0.3;
        }
      } else {
        const minDistanceSq = target2 instanceof Entity4 ? 19200 : 6e3;
        const distSq = dx * dx + dz * dz;
        if (distSq > minDistanceSq) {
          const normX = dx / horizontalDist;
          const normZ = dz / horizontalDist;
          velX = velX * 0.4 + normX * speed2;
          velZ = velZ * 0.4 + normZ * speed2;
        }
        const targetHeight = WitherStormModConfig.flyingHeight;
        const heightDifference = heightAboveGround - targetHeight;
        if (heightDifference > 3) {
          velY = -0.1;
        } else if (heightDifference < -3) {
          velY = finalHeight;
        } else {
          velY = 0;
        }
      }
    }
    return { x: velX, y: velY, z: velZ };
  }
};

// BP/src/systems/PlayerEffectsSystem.ts
import { system as system16, Player as Player9, world as world15, GameMode as GameMode8, EquipmentSlot as EquipmentSlot8, EntityDamageCause as EntityDamageCause3, TextPrimitive } from "@minecraft/server";

// BP/src/items/Amulet.ts
import { world as world13, system as system14, Player as Player7, EquipmentSlot as EquipmentSlot7, PlatformType } from "@minecraft/server";

// BP/src/items/EyeOfTheStorm.ts
import { world as world12, system as system13, Player as Player6, GameMode as GameMode7, EquipmentSlot as EquipmentSlot6, ItemStack as ItemStack7 } from "@minecraft/server";

// BP/src/entities/WitheredSymbiont.ts
import {
  world as world11,
  system as system12,
  Player as Player5,
  EntityDamageCause as EntityDamageCause2
} from "@minecraft/server";
function hurtCancel(damagingEntity, hurtEntity) {
  if (!hurtEntity?.isValid || !damagingEntity?.isValid) return false;
  let toCancel = false;
  if (hurtEntity.typeId !== WitherStormModConstants.MOD_ID + ":withered_symbiont") return toCancel;
  const atLoc = damagingEntity.location;
  const hViewDir = hurtEntity.getViewDirection();
  const huLoc = hurtEntity.location;
  const toAttacker = {
    x: atLoc.x - huLoc.x,
    y: 0,
    z: atLoc.z - huLoc.z
  };
  const dirToAttacker = vectorLibrary.normalize(toAttacker);
  const vector = vectorLibrary.dot(hViewDir, dirToAttacker);
  if (vector >= -0.1) toCancel = true;
  return toCancel;
}
async function tentacleSpikeSpawn(hitEntity, attackingEntity, location, quantity, radius) {
  if (!hitEntity?.isValid) return false;
  let promise = false;
  const hLoc = location ?? hitEntity.location;
  for (let i = 0; i < quantity; i++) {
    if (!hitEntity.isValid) continue;
    const sinCos = (mathType = "sin") => {
      const degree = i * Math.PI * 2 / quantity;
      let result = Math.sin(degree);
      if (mathType === "cos") result = Math.cos(degree);
      return result * radius;
    };
    const spikeVector = {
      x: hLoc.x + sinCos("cos"),
      y: hLoc.y,
      z: hLoc.z + sinCos()
    };
    const topBlock = hitEntity.dimension.getTopmostBlock(spikeVector, spikeVector.y);
    spikeVector.y = topBlock ? topBlock.location.y + 1 : spikeVector.y;
    if (spikeVector.y < hLoc.y - 2 || spikeVector.y > hLoc.y + 2) continue;
    const tentacleSpike = hitEntity.dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":tentacle_spike", spikeVector);
    tentacleSpike.dimension.getEntities({ location: tentacleSpike.location, maxDistance: 1.6 }).filter((entity) => entity !== attackingEntity).forEach(
      (entity) => entity.applyDamage(7, { cause: EntityDamageCause2.magic, damagingEntity: attackingEntity })
    );
    if (i !== quantity - 1) await system12.waitTicks(1);
    else promise = true;
  }
  return promise;
}
world11.beforeEvents.entityHurt.subscribe((data) => {
  const { damageSource, hurtEntity } = data;
  const { damagingEntity } = damageSource;
  if (!hurtEntity?.isValid || !damagingEntity?.isValid) return;
  if (hurtEntity.typeId !== WitherStormModConstants.MOD_ID + ":withered_symbiont") return;
  const cancel = hurtCancel(damagingEntity, hurtEntity);
  data.cancel = cancel;
});
world11.afterEvents.entityHurt.subscribe(({ damageSource: { cause, damagingEntity }, hurtEntity }) => {
  const hurtId = hurtEntity.typeId;
  if (hurtId !== WitherStormModConstants.MOD_ID + ":withered_symbiont") return;
  if (!hurtEntity.isValid) return;
  const health = hurtEntity.getComponent("health");
  if (!health) return;
  if (getProperty(hurtEntity, "is_using_leap_spell") || cause === "void") return;
  if (health.currentValue <= 1) {
    hurtEntity.clearDynamicProperties();
    return;
  }
  if (cause === EntityDamageCause2.entityExplosion || hurtEntity.hasComponent("is_stunned")) {
    if (getProperty(hurtEntity, "get_up")) return;
    setProperty(hurtEntity, "get_up", true);
    hurtEntity.playAnimation("animation.withered_symbiont.casting", { blendOutTime: 2 });
    system12.runTimeout(() => {
      if (!hurtEntity?.isValid) return;
      if (health.currentValue <= 1) return;
      hurtEntity.clearDynamicProperties();
      hurtEntity.triggerEvent("melee");
    }, 16);
  } else {
    const damagerLoc = damagingEntity?.location;
    const hurtLoc = hurtEntity.location;
    const getEntityBlock = (entity, location) => {
      if (!entity?.isValid || !location) return 0;
      const topBlock = entity.dimension.getTopmostBlock(location, location.y);
      return topBlock ? topBlock.location.y + 1 : location.y + 1;
    };
    let blockLoc = getEntityBlock(damagingEntity, damagerLoc);
    if (!damagingEntity || !damagingEntity?.isValid) {
      blockLoc = getEntityBlock(hurtEntity, hurtLoc);
    }
    const asyncFunction = async () => {
      await system12.waitTicks(1);
      if (!hurtEntity?.isValid || !damagingEntity?.isValid || !damagerLoc) return;
      const damagerTP = {
        x: damagerLoc.x,
        y: blockLoc,
        z: damagerLoc.z
      };
      const pullStrength = getNearestEntity(hurtEntity, damagingEntity) / 9;
      pullEntityWithVelocity(hurtEntity, damagerTP, pullStrength, 2.5);
      if (hurtEntity.hasComponent("is_saddled") && !hurtEntity.hasComponent("is_stunned")) {
        hurtEntity.triggerEvent("melee");
      }
      let flame = void 0;
      try {
        const healthVal = hurtEntity.getComponent("health")?.currentValue ?? 0;
        if (healthVal <= 30 && healthVal > 0) {
          flame = system12.runInterval(() => {
            if (hurtEntity?.isValid) {
              hurtEntity.dimension.spawnParticle("minecraft:basic_flame_particle", hurtEntity.location);
            }
          }, 2);
        }
        await system12.waitTicks(26);
        if (!hurtEntity?.isValid) return;
        hurtEntity.teleport(damagerTP);
        let expRange = 1.6;
        const currentHealthVal = hurtEntity.getComponent("health")?.currentValue ?? 0;
        if (currentHealthVal <= 30) {
          expRange = 2.4;
          if (flame !== void 0) {
            system12.clearRun(flame);
            flame = void 0;
          }
        }
        hurtEntity.dimension.createExplosion(damagerTP, expRange);
      } finally {
        if (flame !== void 0) {
          system12.clearRun(flame);
          flame = void 0;
        }
      }
    };
    asyncFunction();
  }
});
world11.afterEvents.entityHurt.subscribe(({ damageSource: { cause, damagingEntity }, hurtEntity }) => {
  if (damagingEntity?.typeId === WitherStormModConstants.MOD_ID + ":withered_symbiont") {
    if (cause !== EntityDamageCause2.entityAttack) return;
    hurtEntity.applyKnockback({ x: 0, z: 0 }, 1);
  }
});
world11.afterEvents.dataDrivenEntityTrigger.subscribe(async ({ entity, eventId }) => {
  if (!entity.isValid) return;
  const { typeId, location, dimension } = entity;
  if (typeId !== WitherStormModConstants.MOD_ID + ":withered_symbiont") return;
  if (eventId === "leap_spell") {
    setProperty(entity, "is_using_leap_spell", true);
    const health = entity.getComponent("health");
    if (!health || health.currentValue <= 1) return;
    let chance = 1;
    const player = entity.target instanceof Player5 ? entity.target : dimension.getPlayers({ location }).find((p) => entity.target === p);
    if (!player || !player.isValid) return;
    let flame = void 0;
    try {
      while (chance > 0.4) {
        if (!entity?.isValid || !player?.isValid) break;
        chance = Math.random();
        const firstTicks = health.currentValue <= 30 ? 25 : 40;
        await system12.waitTicks(firstTicks);
        if (!entity?.isValid || !player?.isValid) break;
        const symbiontGetBlock = dimension.getTopmostBlock(location, location.y);
        if (!symbiontGetBlock) continue;
        const blockTag = symbiontGetBlock.getTags();
        const pLoc = player.location;
        if (!pLoc || isNaN(pLoc.x) || isNaN(pLoc.y) || isNaN(pLoc.z)) continue;
        const topmost = player.dimension.getTopmostBlock(pLoc, pLoc.y);
        const topmostY = topmost?.location.y;
        if (topmostY === void 0 || isNaN(topmostY)) continue;
        const blockLoc = topmostY + 1;
        const playerTP = {
          x: pLoc.x,
          y: blockLoc,
          z: pLoc.z
        };
        const blockId = symbiontGetBlock.typeId;
        let blockSound = "stone";
        if ((blockTag.includes("dirt") || blockTag.includes("gravel")) && !blockId.startsWith("minecraft:grass"))
          blockSound = "gravel";
        else if (blockId.startsWith("minecraft:grass"))
          blockSound = "grass";
        else if (blockTag.includes("pumpkin") || blockTag.includes("wood"))
          blockSound = "wood";
        else if (blockId === "minecraft:snow" || blockTag.includes("snow"))
          blockSound = "snow";
        else if (blockTag.includes("stone"))
          blockSound = "stone";
        else if (blockTag.includes("sand"))
          blockSound = "sand";
        let soundId = `dig.${blockSound}`;
        if (blockTag.includes("metal"))
          soundId = "break.iron";
        else if (blockId.includes("glass") || blockId.endsWith("ice"))
          soundId = "random.glass";
        try {
          player.playSound(soundId);
        } catch (error) {
        }
        const pullStrength = getNearestEntity(entity, player) / 9;
        pullEntityWithVelocity(entity, playerTP, pullStrength, 2.5);
        if (health.currentValue <= 1) break;
        if (chance <= 0.4)
          entity.triggerEvent("melee");
        if (health.currentValue <= 30) {
          if (flame !== void 0) {
            system12.clearRun(flame);
          }
          flame = system12.runInterval(() => {
            if (entity?.isValid) {
              dimension.spawnParticle("minecraft:basic_flame_particle", entity.location);
            }
          }, 2);
        }
        await system12.waitTicks(26);
        if (!entity?.isValid || !player?.isValid) break;
        entity.teleport(playerTP);
        let expRange = 1.6;
        if (health.currentValue <= 30) {
          expRange *= 1.5;
          if (flame !== void 0) {
            system12.clearRun(flame);
            flame = void 0;
          }
        }
        entity.dimension.createExplosion(playerTP, expRange);
        if (health.currentValue <= 1 || getProperty(entity, "is_using_leap_spell")) break;
      }
    } finally {
      if (flame !== void 0) {
        system12.clearRun(flame);
        flame = void 0;
      }
    }
  } else {
    setProperty(entity, "is_using_leap_spell", void 0);
  }
});
world11.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (!entity.isValid) return;
  if (entity.typeId === WitherStormModConstants.MOD_ID + ":withered_symbiont") {
    if (WitherStormModConfig.witheredSymbiontInvulnerability) return;
    else entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability", false);
  }
});

// BP/src/items/EyeOfTheStorm.ts
function updateEyeOfTheStorm(player, item, slot) {
  const itemId = item.typeId;
  let it = item;
  const enchantable = item.getComponent("enchantable");
  const enchantments = enchantable?.getEnchantments();
  const sharpnessLvl = enchantable?.getEnchantment("minecraft:sharpness")?.level ?? 0;
  const baseStats = 12 + Math.round(sharpnessLvl * 1.25);
  const healthComp = player.getComponent("health");
  if (!healthComp) return;
  const playerHealth = healthComp.currentValue / healthComp.effectiveMax * 5;
  const itemStats = player.getGameMode() === GameMode7.Creative || playerHealth < 1 ? void 0 : Math.round(playerHealth);
  const newItemId = itemId.includes(".") ? itemId.substring(0, itemId.lastIndexOf(".")) + `${!itemStats ? "" : `.${itemStats}`}` : itemId + `${!itemStats ? "" : `.${itemStats}`}`;
  if (!!item.getLore()[0] && itemId === newItemId) return;
  it = new ItemStack7(newItemId);
  if (item.nameTag !== void 0) {
    const name = item.nameTag;
    it.nameTag = name;
  }
  if (enchantable && enchantments) it.getComponent("enchantable")?.addEnchantments(enchantments);
  it.setLore([`\xA7r${!itemStats ? "" : `\xA73${baseStats.toString()} Base Damage
\xA7c-${itemStats} Attack Damage Reduced
`}\xA78By: blueskullz`]);
  slot.setItem(it);
}
function registerEyeOfTheStormComponents(itemComponentRegistry) {
  itemComponentRegistry.registerCustomComponent(WitherStormModConstants.MOD_ID + ":cure", {
    onConsume: ({ source }) => {
      if (source.hasTag("sick")) {
        if (!source.hasTag("eaten_soup")) {
          source.dimension.playSound("mob.zombie.remedy", source.location, {
            volume: rangeValue(1, 2),
            pitch: rangeValue(0.3, 1)
          });
        }
        source.addTag("eaten_soup");
      }
      const sequences = [
        ["regeneration", 60],
        ["absorption", 15]
      ];
      for (const [effectId, duration] of sequences) {
        source.addEffect(`minecraft:${effectId}`, duration * 20, { amplifier: 1 });
      }
    }
  });
  itemComponentRegistry.registerCustomComponent(WitherStormModConstants.MOD_ID + ":withered_flesh_effects", {
    onConsume: ({ source }) => {
      if (Math.random() < 0.3) source.addEffect("weakness", 65 * 20, { amplifier: 1 });
      if (Math.random() < 0.8) source.addEffect("wither", 15 * 20, { amplifier: 1 });
    }
  });
  itemComponentRegistry.registerCustomComponent(WitherStormModConstants.MOD_ID + ":withered_spider_eye_effects", {
    onConsume: ({ source }) => {
      if (Math.random() < 0.3) source.addEffect("poison", 20 * 20, { amplifier: 1 });
      source.addEffect("wither", 8 * 20, { amplifier: 1 });
    }
  });
}
world12.beforeEvents.entityHurt.subscribe((data) => {
  const damagingEntity = data.damageSource.damagingEntity;
  const hurtEntity = data.hurtEntity;
  if (!damagingEntity?.isValid) return;
  const cancel = hurtCancel(damagingEntity, hurtEntity);
  data.cancel = cancel;
  if (cancel) return;
  const ifAtPlayer = damagingEntity instanceof Player6;
  if (ifAtPlayer) {
    const equippable = damagingEntity.getComponent("equippable");
    if (!equippable) return;
    const equip = equippable.getEquipment(EquipmentSlot6.Mainhand);
    if (!equip?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":eye_of_the_storm")) return;
  } else if (!damagingEntity.hasTag("has_sword")) return;
  const healthComp = damagingEntity.getComponent("health");
  const hitHealthComp = hurtEntity.getComponent("health");
  if (!healthComp || !hitHealthComp) return;
  const damagerHealth = healthComp.currentValue / healthComp.effectiveMax;
  const ifThis = damagerHealth <= 0.05;
  let damagerSpike = ifThis ? 1 : Math.abs(damagerHealth - 1);
  if (ifAtPlayer) {
    const ifThisOrCreative = damagingEntity.getGameMode() === GameMode7.Creative || ifThis;
    damagerSpike = ifThisOrCreative ? 1 : Math.abs(damagerHealth - 1);
  }
  if (hurtEntity.getComponent("type_family")?.hasTypeFamily("wither_storm_head") || hurtEntity.hasComponent("can_fly")) return;
  if (damagerSpike >= Math.random()) {
    const eLoc = hurtEntity.location;
    system13.run(async () => {
      if (!hurtEntity?.isValid) return;
      hurtEntity.clearVelocity();
      const damagedHealth = hitHealthComp?.currentValue ?? 0;
      if (damagedHealth === 0) return;
      const spawningSequences = [
        [1, 0],
        [4, 0.9],
        [5, 1.3]
      ];
      for (const [quantity, radius] of spawningSequences) {
        const spawn = await tentacleSpikeSpawn(hurtEntity, damagingEntity, eLoc, quantity, radius);
        if (spawn) {
          await system13.waitTicks(2);
          continue;
        } else break;
      }
    });
  }
});

// BP/src/items/Amulet.ts
var { afterEvents: afterEvents5, beforeEvents: beforeEvents2 } = world13;
function amuletGlare(itemStack, player, storm, entities) {
  const pLoc = player.location;
  const viewDir = player.getViewDirection();
  const random = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":amulet_type");
  const equipment = player.getComponent("equippable");
  if (!equipment) return;
  const mainOrOff = [
    [equipment.getEquipment(EquipmentSlot7.Mainhand), EquipmentSlot7.Mainhand.toLowerCase()],
    [equipment.getEquipment(EquipmentSlot7.Offhand), EquipmentSlot7.Offhand.toLowerCase()]
  ];
  const isUpgrade = itemStack.typeId.endsWith(".upgrade");
  function getEntityByColor(color) {
    const dynamicKey = `witherstormmod:${color}_target_${random}`;
    const targetValue = itemStack.getDynamicProperty(dynamicKey);
    if (isUpgrade && typeof targetValue === "string") {
      return entities.find((entity) => entity.typeId === targetValue);
    }
    return entities.find((entity) => entity.getDynamicProperty(dynamicKey));
  }
  function glare(entity, color) {
    const setProperty2 = (shouldReset, num) => {
      for (const [equip, hand] of mainOrOff) {
        const type = equip?.getDynamicProperty(WitherStormModConstants.MOD_ID + ":amulet_type");
        if (type !== random) continue;
        const id = `witherstormmod:${hand}_${color}_glare`;
        if (!shouldReset) player.setProperty(id, num);
        else player.resetProperty(id);
      }
    };
    if (!entity)
      setProperty2(true);
    else {
      const eLoc = entity.location;
      const direction = vectorLibrary.subtract(eLoc, pLoc);
      const mag = vectorLibrary.magnitude(direction);
      if (mag === 0) return;
      const dot = vectorLibrary.dot(direction, viewDir) / mag;
      if (dot > 0)
        setProperty2(false, dot);
      else
        setProperty2(true);
    }
  }
  const glareCollection = [
    { entity: storm, color: "blue" }
  ];
  for (const color of colorKeys) {
    glareCollection.push({ entity: getEntityByColor(color), color });
  }
  for (const { entity, color } of glareCollection) {
    glare(entity, color);
  }
  if (!player.isSneaking || mainOrOff.every(([itemStack2]) => itemStack2?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet"))) return;
  function getDisplayName(entity, color) {
    const dynamicKey = `witherstormmod:${color}_target_${random}`;
    const targetValue = itemStack.getDynamicProperty(dynamicKey);
    if (entity instanceof Player7) return entity.name;
    if (isUpgrade && typeof targetValue === "string") {
      return `entity.${targetValue.replace("minecraft:", "")}.name`;
    }
    return entity?.localizationKey ?? "hudScreen.tooltip.empty";
  }
  const stormId = storm?.typeId;
  const stormName = storm ? stormId === "minecraft:ender_dragon" ? "entity.witherstormmod:wither_storm.name" : `entity.${stormId?.replace("command_block", "wither_storm")}.name` : "No Nearby Wither Storm";
  const rawtext = [
    { text: "\xA79" },
    { translate: stormName },
    { text: `: ${Math.floor(getNearestEntity(player, storm))}
` }
  ];
  colorKeys.forEach((color) => {
    const entity = getEntityByColor(color);
    const name = getDisplayName(entity, color);
    const distance5 = Math.floor(getNearestEntity(player, entity));
    rawtext.push({ text: formatColors[color] });
    rawtext.push({ translate: name });
    rawtext.push({ text: `: ${distance5}${color === "red" ? "" : "\n"}` });
  });
  player.onScreenDisplay.setActionBar({ rawtext });
}
function amuletAndOthers(player) {
  if (!player?.isValid) return;
  const entities = player.dimension.getEntities({ location: player.location });
  const equip = player.getComponent("equippable");
  if (!equip) return;
  const equipMain = equip.getEquipment(EquipmentSlot7.Mainhand);
  const equipOff = equip.getEquipment(EquipmentSlot7.Offhand);
  const storm = entities.find(
    (entity) => entity.typeId === WitherStormModConstants.MOD_ID + ":wither_storm" || entity.typeId === WitherStormModConstants.MOD_ID + ":command_block" || entity.typeId === "minecraft:ender_dragon" && entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm" && !entity.getProperty(WitherStormModConstants.MOD_ID + ":death")
  );
  const equips = [
    [equipMain, "main"],
    [equipOff, "off"]
  ];
  for (const [equipment, type] of equips) {
    if (!equipment || !equipment.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) continue;
    amuletGlare(equipment, player, storm, entities);
    let swapProperty = equipment.getDynamicProperty(WitherStormModConstants.MOD_ID + ":swap");
    if (swapProperty === void 0) swapProperty = 0;
    else swapProperty++;
    player.setProperty(`witherstormmod:${type}hand_swap`, swapProperty);
  }
  function amulet(item, slot) {
    if (!item) return;
    const itemId = item.typeId;
    const ifUpgrade = itemId.endsWith(".upgrade");
    if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":amulet") && !item.getLore()[0]) {
      const desc = "description.amulet";
      const device = player.clientSystemInfo.platformType;
      let deviceText = [];
      for (let i = 1; i <= 2; i++) {
        deviceText.push(desc + `.control${i}.desktop`);
      }
      switch (device) {
        case PlatformType.Mobile:
          deviceText = ["hudScreen.tooltip.basic.sneak", desc + ".control2.mobile"];
          break;
        case PlatformType.Console:
          deviceText = ["B/\u3007", "LT/ZL/L2"];
          break;
        default:
          break;
      }
      const rawtext = [
        { translate: desc, with: { rawtext: [{ translate: deviceText[0] }, { translate: deviceText[1] }] } }
      ];
      if (ifUpgrade) rawtext.push({ translate: desc + ".tracksEntityTypes" });
      item.setLore(rawtext);
      if (slot) slot.setItem(item);
      else equip?.setEquipment(EquipmentSlot7.Offhand, item);
    }
  }
  const inventoryComp = player.getComponent("inventory");
  if (!inventoryComp?.container) return;
  const inventory = inventoryComp.container;
  for (let i = 0; i < inventory.size; i++) {
    const slot = inventory.getSlot(i);
    const item = slot.getItem();
    if (!item) continue;
    const itemId = item.typeId;
    amulet(item, slot);
    if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":eye_of_the_storm")) {
      updateEyeOfTheStorm(player, item, slot);
    }
    if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":formidi_blade")) {
      updateFormidiBlade(player, item, slot);
    }
  }
  amulet(equipOff);
}
afterEvents5.itemUse.subscribe(({ source, itemStack }) => {
  if (source.isSneaking && itemStack.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) {
    const inventoryComp = source.getComponent("inventory");
    if (!inventoryComp) return;
    const equipment = inventoryComp.container;
    if (!equipment) return;
    const swap = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":swap");
    const cooldown = itemStack.getComponent("cooldown");
    if (!cooldown) return;
    if (cooldown.getCooldownTicksRemaining(source) > 0) return;
    source.playSound("amulet.swap");
    cooldown.startCooldown(source);
    let value;
    switch (swap) {
      default:
        value = 0;
        break;
      // green
      case 0:
        value = 1;
        break;
      // white
      case 1:
        value = 2;
        break;
      // red
      case 2:
        break;
    }
    itemStack.setDynamicProperty(WitherStormModConstants.MOD_ID + ":swap", value);
    equipment.setItem(source.selectedSlotIndex, itemStack);
    let swapProperty = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":swap");
    if (swapProperty === void 0) swapProperty = 0;
    else swapProperty++;
    source.setProperty(WitherStormModConstants.MOD_ID + ":mainhand_swap", swapProperty);
  }
});
beforeEvents2.playerInteractWithEntity.subscribe((data) => {
  const { itemStack, player, target: target2 } = data;
  if (!itemStack) return;
  const { typeId } = itemStack;
  const targetId = target2.typeId;
  const family = target2.getComponent("type_family");
  if (!player.isSneaking && typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) {
    let swapColor2 = function(swap2) {
      let result = colorKeys[0];
      switch (swap2) {
        default:
          break;
        // aqua
        case 0:
          result = colorKeys[1];
          break;
        // green
        case 1:
          result = colorKeys[2];
          break;
        // white
        case 2:
          result = colorKeys[3];
          break;
      }
      return result;
    };
    var swapColor = swapColor2;
    if (!family || targetId === "minecraft:ender_dragon" || targetId === "minecraft:armor_stand") return;
    const families = [
      "commanded_wither",
      "wither_storm_head",
      "withered_symbiont",
      "inanimate"
    ];
    if (families.some((family2) => targetId === family2)) return;
    const upgrade = typeId.endsWith(".upgrade");
    if (upgrade && target2 instanceof Player7) return;
    data.cancel = true;
    const playerEquip = player.getComponent("equippable");
    if (!playerEquip) return;
    const amuType = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":amulet_type");
    const random = amuType ?? makeId();
    if (!amuType) itemStack.setDynamicProperty(WitherStormModConstants.MOD_ID + ":amulet_type", random);
    const entities = player.dimension.getEntities().filter((e) => e !== target2);
    const swap = itemStack.getDynamicProperty(WitherStormModConstants.MOD_ID + ":swap");
    system14.run(() => {
      if (!player?.isValid || !playerEquip) return;
      if (upgrade) {
        if (colorKeys.every(
          (color) => itemStack.getDynamicProperty(`witherstormmod:${color}_target_${random}`) !== targetId
        )) {
          player.playSound("amulet.bind");
          const color = swapColor2(swap);
          itemStack.setDynamicProperty(`witherstormmod:${color}_target_${random}`, targetId);
        } else {
          player.playSound("amulet.unbind");
          for (const color of colorKeys) {
            const itemId = itemStack.getDynamicProperty(`witherstormmod:${color}_target_${random}`);
            if (itemId === targetId) {
              itemStack.setDynamicProperty(`witherstormmod:${color}_target_${random}`, void 0);
              break;
            }
          }
        }
        playerEquip.setEquipment(EquipmentSlot7.Mainhand, itemStack);
      } else {
        if (!target2?.isValid) return;
        if (colorKeys.every(
          (color) => !target2.getDynamicProperty(`witherstormmod:${color}_target_${random}`)
        )) {
          player.playSound("amulet.bind");
          const color = swapColor2(swap);
          entities.forEach((entity) => {
            if (entity.isValid) {
              entity.setDynamicProperty(`witherstormmod:${color}_target_${random}`, void 0);
            }
          });
          target2.setDynamicProperty(`witherstormmod:${color}_target_${random}`, true);
        } else {
          player.playSound("amulet.unbind");
          colorKeys.forEach(
            (color) => target2.setDynamicProperty(`witherstormmod:${color}_target_${random}`, void 0)
          );
        }
        if (!amuType) playerEquip.setEquipment(EquipmentSlot7.Mainhand, itemStack);
      }
    });
  } else return;
});

// BP/src/items/Phasometer.ts
import { world as world14, system as system15, EasingType, Entity as Entity5 } from "@minecraft/server";
var { afterEvents: afterEvents6 } = world14;
var activePhasometers = /* @__PURE__ */ new Map();
function phasometer(player, isUpgraded) {
  try {
    const viewEntities = raycastEntities(player, 5e3, 15, "minecraft:ender_dragon", false, player.getViewDirection());
    if (viewEntities.length === 0) {
      player.onScreenDisplay.setActionBar(formatColors.gray + "Searching...");
      return;
    }
    const witherStorm = viewEntities.find((s) => s.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "storm");
    if (!witherStorm?.isValid) {
      player.onScreenDisplay.setActionBar(formatColors.gray + "Searching...");
      return;
    }
    const markVariantComp = witherStorm.getComponent("mark_variant");
    if (!markVariantComp) {
      player.onScreenDisplay.setActionBar(formatColors.gray + "Searching...");
      return;
    }
    const markVariant = markVariantComp.value;
    let phase = Math.floor(markVariantToPhase(witherStorm.typeId, markVariant));
    let upgradedText = isUpgraded ? `${formatColors.purple}${target instanceof Entity5 ? `Ultimate Target: ${target.nameTag}
` : ""}Is going: ${getFacing(witherStorm.getRotation().y)}
Phase Progress: 100%` : "";
    let isFormidiableText = witherStorm.hasTag("formidiable") ? `${formatColors.orange}Is Formidibombable!
` : "";
    let isChasingText = getProperty(witherStorm, WitherStormModConstants.MOD_ID + ":is_chasing") ? `${formatColors.orange}Is Chasing!
` : witherStorm.hasTag("distract") ? `${formatColors.orange}Is Distracted!
` : "";
    player.onScreenDisplay.setActionBar(formatColors.green + `Phase: ${phase} 
` + isChasingText + isFormidiableText + upgradedText);
  } catch {
    player.onScreenDisplay.setActionBar(formatColors.gray + "Searching...");
  }
}
afterEvents6.itemStartUse.subscribe(({ source, itemStack }) => {
  if (source.typeId !== "minecraft:player") return;
  if (!itemStack?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":phasometer")) return;
  if (activePhasometers.has(source.id)) return;
  source.camera.setFov({
    fov: 30,
    easeOptions: {
      easeType: EasingType.InOutCubic,
      easeTime: 0.25
    }
  });
  playSound(source.dimension, source.location, 1, "item.spyglass.use");
  setProperty(source, "using_phasometer", true);
  source.onScreenDisplay.setTitle("\xA7s\xA7p\xA7y\xA7g\xA7l\xA7a\xA7s\xA7s");
  const interval = system15.runInterval(() => {
    if (!source.isValid || !getProperty(source, "using_phasometer")) {
      system15.clearRun(interval);
      activePhasometers.delete(source.id);
      return;
    }
    phasometer(source, itemStack.typeId.endsWith(".upgrade"));
  }, 1);
  activePhasometers.set(
    source.id,
    interval
  );
});
afterEvents6.itemCompleteUse.subscribe(({ source, itemStack }) => {
  if (!itemStack) return;
  const itemId = itemStack.typeId;
  if (itemId.startsWith(WitherStormModConstants.MOD_ID + ":phasometer")) {
    if (source.typeId !== "minecraft:player") return;
    if (!getProperty(source, "using_phasometer")) return;
    source.runCommand("camera @s fov_clear 0.25 in_out_cubic");
    setProperty(source, "using_phasometer", false);
    source.onScreenDisplay.setTitle(formatColors.green);
    updateSicknessHealth(source);
    playSound(source.dimension, source.location, 1, "item.spyglass.stop_using");
    const interval = activePhasometers.get(source.id);
    if (interval !== void 0) {
      system15.clearRun(interval);
      activePhasometers.delete(source.id);
    }
  }
});
afterEvents6.itemStopUse.subscribe(({ source, itemStack }) => {
  if (source.typeId !== "minecraft:player") return;
  if (!itemStack?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":phasometer")) return;
  if (!getProperty(source, "using_phasometer")) return;
  source.runCommand("camera @s fov_clear 0.25 in_out_cubic");
  setProperty(source, "using_phasometer", false);
  source.onScreenDisplay.setTitle(formatColors.green);
  updateSicknessHealth(source);
  playSound(source.dimension, source.location, 1, "item.spyglass.stop_using");
  const interval = activePhasometers.get(source.id);
  if (interval !== void 0) {
    system15.clearRun(interval);
    activePhasometers.delete(source.id);
  }
});

// BP/src/systems/PlayerEffectsSystem.ts
var { afterEvents: afterEvents7 } = world15;
afterEvents7.entityDie.subscribe(({ deadEntity }) => {
  if (deadEntity instanceof Player9) {
    setProperty(deadEntity, "sicknessTime", "pending");
    deadEntity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}beam on_exit`);
    const skyboxes = deadEntity.dimension.getEntities({ type: "witherstormmod:skybox" }).filter((e) => e.getDynamicProperty("playerId") == deadEntity.id);
    skyboxes.forEach(async (skybox) => {
      await system16.waitTicks(6);
      skybox.remove();
    });
  }
});
var playerRumbleTicks = /* @__PURE__ */ new Map();
function music(player, entities) {
  const isUnderground = isPlayerUnderground(player);
  const cWither = entities[0], storm = entities[1], symbiont = entities[2];
  const music2 = getProperty(player, "music");
  const stormMusic = "music.wither_storm.theme";
  if (symbiont) {
    const health = symbiont.getComponent("health")?.currentValue ?? 0;
    const beforeMusic = health > 30 ? 4 : 5;
    const ifIntense = health > 30 ? "" : ".intense";
    if (music2 === beforeMusic) return;
    setProperty(player, "music", beforeMusic);
    player.playMusic("music.withered_symbiont.theme" + ifIntense, {
      loop: true,
      fade: 1
    });
    player.onScreenDisplay.setActionBar({
      translate: "witherstormmod.watermark.withered_symbiont_theme"
    });
  } else if (cWither) {
    if (music2 === 1) return;
    setProperty(player, "music", 1);
    player.playMusic(stormMusic, {
      loop: true,
      volume: 0.6,
      fade: 3
    });
  } else if (storm && distance2(storm.location, player.location) <= 330) {
    const markVariant = storm.getComponent("mark_variant")?.value ?? 0;
    if (isUnderground) {
      player.setProperty("minecraft:in_cave", true);
      const RUMBLE_INTERVAL = 20 * rangeValue(5, 28);
      const currentTick = system16.currentTick;
      const lastRumbleTick = playerRumbleTicks.get(player.id) ?? 0;
      if (currentTick - lastRumbleTick >= RUMBLE_INTERVAL) {
        playerRumbleTicks.set(player.id, currentTick);
        for (let attempts = 0; attempts < Math.floor(rangeValue(32, 80)); attempts++) {
          const pLoc = player.location;
          const pos = randomizeLocation(
            player.dimension,
            pLoc,
            800,
            rangeValue(32, 48)
          );
          const block = getCeilingBlock(player.dimension, pos);
          if (block) {
            block.dimension.spawnEntity(
              "witherstormmod:falling_block",
              alignToMiddle(offsetLocation(block.location, 0, 1, 0)),
              { spawnEvent: "cave_blocks" }
            );
          }
        }
        player.runCommand("playsound ambient.world.rumble @s");
        player.runCommand("camerashake stop @s");
        for (let duration = 1; duration <= 5; duration++) {
          player.runCommand(
            `camerashake add @s 0.1 ${duration.toFixed(1)} positional`
          );
        }
      }
      if (music2 <= 0) return;
      setProperty(player, "music", 0);
      player.playMusic("mob.zombie.say", { fade: 5 });
      system16.runTimeout(() => player.stopMusic(), 99);
    } else {
      player.resetProperty("minecraft:in_cave");
      const musicOpt = {
        loop: true,
        volume: 0.6,
        fade: 3
      };
      const musicId = markVariant > 7 ? stormMusic + ".exposed" : markVariant == 3 ? stormMusic + ".formidibomb" : stormMusic;
      const musicNum = markVariant > 7 ? 3 : markVariant == 3 ? 2 : 1;
      if (music2 === musicNum) return;
      setProperty(player, "music", musicNum);
      player.playMusic(musicId, musicOpt);
    }
  } else {
    player.resetProperty("minecraft:in_cave");
    if (music2 <= 0) return;
    setProperty(player, "music", 0);
    player.playMusic("mob.zombie.say", { fade: 5 });
    system16.runTimeout(() => player.stopMusic(), 99);
  }
}
function fog(player, groupEntities) {
  if (!player?.isValid) return;
  const [witherStorm, nearbyStorm] = groupEntities;
  if (!witherStorm && !nearbyStorm) return;
  const stormMark = nearbyStorm?.getComponent("mark_variant")?.value ?? 0;
  const stormDist = nearbyStorm ? distance2(nearbyStorm.location, player.location) : Infinity;
  let fogId;
  if (player.dimension.id === WitherStormModConstants.MOD_ID + ":bowels") {
    fogId = WitherStormModConstants.MOD_ID + ":bowels_fog";
  } else if (nearbyStorm && stormDist <= 296) {
    const mark = stormMark;
    const consumedObjects = nearbyStorm?.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects") ?? witherStorm?.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects") ?? 0;
    if (mark > 3 && stormDist < 256) {
      fogId = WitherStormModConstants.MOD_ID + ":phase5.5fog";
    } else if (mark === 3 || mark > 3 && stormDist >= 256) {
      fogId = WitherStormModConstants.MOD_ID + ":phase5.25fog";
    } else if (consumedObjects >= 240700 && consumedObjects < 250700 && mark === 2) {
      fogId = WitherStormModConstants.MOD_ID + ":phase5fog";
    } else if (consumedObjects >= 250700 && consumedObjects < 270700 && mark === 2) {
      fogId = WitherStormModConstants.MOD_ID + ":post_phase5fog";
    } else {
      fogId = WitherStormModConstants.MOD_ID + ":phase4fog";
    }
  } else if (witherStorm) {
    fogId = WitherStormModConstants.MOD_ID + ":phase4fog";
  }
  const command = "fog @s push %s stormfog";
  const fogVal = getProperty(player, "fog");
  if (fogId) {
    if (fogVal !== fogId) {
      if (fogVal) player.runCommand("fog @s remove stormfog");
      setProperty(player, "fog", fogId);
      (async () => {
        if (stormMark <= 2 && WitherStormModConfig.skybox) player.runCommand("fog @s remove stormfog");
        await system16.waitTicks(15);
        player.runCommand(command.replace("%s", fogId));
      })();
    }
  } else {
    (async () => {
      if (!fogVal) return;
      setProperty(player, "fog", void 0);
      player.runCommand("fog @s remove stormfog");
      if (!nearbyStorm || !WitherStormModConfig.skybox) return;
      await system16.waitTicks(45);
      player.runCommand("fog @s push witherstormmod:phase4fog stormfog");
    })();
  }
}
system16.runInterval(() => {
  dimensions.forEach((dimension) => {
    const players = dimension.getPlayers();
    if (players.length === 0) return;
    players.forEach((player) => {
      const pLoc = player.location;
      const [nearbyWither] = player.dimension.getEntities({
        type: WitherStormModConstants.MOD_ID + ":wither_storm",
        location: pLoc,
        closest: 1,
        maxDistance: 256
      });
      const nearbyStorm = player.dimension.getEntities({
        type: "minecraft:ender_dragon",
        location: pLoc
      }).find((entity) => entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm" && !entity.getProperty(WitherStormModConstants.MOD_ID + ":death") && (!entity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") || entity.getProperty(WitherStormModConstants.MOD_ID + ":rising")));
      const nearbySymbiont = player.dimension.getEntities({
        type: WitherStormModConstants.MOD_ID + ":withered_symbiont",
        location: pLoc,
        maxDistance: 60
      }).find(
        (entity) => !entity.getProperty(WitherStormModConstants.MOD_ID + ":is_bowels") && !entity.getProperty(WitherStormModConstants.MOD_ID + ":death")
      );
      const groupEntities = [
        nearbyWither,
        nearbyStorm,
        nearbySymbiont
      ];
      const skyboxes = player.dimension.getEntities({ type: "witherstormmod:skybox" }).filter((e) => e.getDynamicProperty("playerId") == player.id);
      updateSicknessHealth(player);
      if (player.hasComponent("minecraft:is_charged")) {
        scriptevent(player, WitherStormModConstants.MOD_ID + ":sickness", "infect", void 0);
      } else setProperty(player, WitherStormModConstants.MOD_ID + ":sickness_amplifier", 1);
      if (!groupEntities) return;
      amuletAndOthers(player);
      music(player, groupEntities);
      fog(player, groupEntities);
      if (!nearbyStorm || !WitherStormModConfig.skybox) {
        for (const skybox of skyboxes) skybox.remove();
        if (!nearbyStorm) return;
      }
      const consumedObjects = nearbyStorm.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects");
      const stormDist = distance2(nearbyStorm.location, player.location);
      let darkSky;
      if (WitherStormModConfig.skybox) {
        if (skyboxes.length == 0 && !(consumedObjects < 240700 && stormDist <= 330)) {
          (async () => {
            let trigger = nearbyStorm && WitherStormModConfig.skybox ? consumedObjects < 240700 && stormDist <= 330 ? "despawn" : "phase5.5" : "despawn";
            const skybox = player.dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":skybox", offsetLocation(player.location, 0, 1, 0), { spawnEvent: skyboxes.length == 0 ? trigger : "despawn" });
            setProperty(skybox, "playerId", player.id);
            skybox.setProperty(WitherStormModConstants.MOD_ID + ":render_distance", player.getProperty(WitherStormModConstants.MOD_ID + ":render_distance") ?? 12);
          })();
        } else {
          skyboxes.forEach(async (skybox) => {
            if (skyboxes[0].isValid && skyboxes.length > 1 || !player.isValid || distance2(player.location, skybox.location) >= 16) skyboxes[0].remove();
            const alpha = clamp(Math.max(consumedObjects < 351400 ? consumedObjects < 240700 ? 0.75 : 0.25 : 0, getDistance(skybox, 330, nearbyStorm)), 0, 0.75);
            const currentAlpha = skybox.getProperty(WitherStormModConstants.MOD_ID + ":alpha");
            let trigger = nearbyStorm && WitherStormModConfig.skybox ? currentAlpha >= 0.68 && consumedObjects < 240700 && stormDist <= 330 ? "despawn" : "phase5.5" : "despawn";
            skybox.triggerEvent(trigger);
            if ((currentAlpha <= 0.25 || !WitherStormModConfig.skybox) && stormDist <= 330) {
              (async () => {
                darkSky = dimension.spawnEntity(currentAlpha <= 0.25 && distance2(nearbyStorm.location, player.location) > 300 ? "misc:sky_ambient" : "misc:dark_sky_ambient", offsetLocation(pLoc, 0, 10, 0));
                try {
                  await system16.waitTicks(3);
                  if (darkSky.isValid) darkSky.remove();
                } catch {
                }
              })();
            } else if (darkSky) darkSky.remove();
            if (currentAlpha < alpha) {
              if (consumedObjects < 240700 && stormDist <= 330 && currentAlpha >= 0.68) {
                skybox.remove();
                return;
              }
              skybox.setProperty(WitherStormModConstants.MOD_ID + ":alpha", Math.min(
                currentAlpha + 0.01,
                alpha
              ));
            } else if (currentAlpha > alpha) {
              skybox.setProperty(WitherStormModConstants.MOD_ID + ":alpha", Math.max(
                alpha,
                currentAlpha - 0.01
              ));
            }
          });
        }
      } else {
        if (!nearbyStorm) return;
        if (stormDist <= 330 && consumedObjects >= 240700) {
          (async () => {
            darkSky = dimension.spawnEntity(distance2(nearbyStorm.location, player.location) > 300 ? "misc:sky_ambient" : "misc:dark_sky_ambient", offsetLocation(pLoc, 0, 10, 0));
            try {
              await system16.waitTicks(3);
              if (darkSky.isValid) darkSky.remove();
            } catch {
            }
          })();
        }
      }
    });
  });
});
function scriptevent(sourceEntity, id, message, target2) {
  const boatTick = getProperty(sourceEntity, "boatTicks");
  if (!sourceEntity) return;
  if (id == WitherStormModConstants.MOD_ID + ":boating") {
    switch (message) {
      case "on_exit": {
        if (boatTick == void 0) break;
        sourceEntity.setDynamicProperty("boatTicks", void 0);
        break;
      }
      case "on_entry": {
        if (boatTick != void 0) break;
        sourceEntity.setDynamicProperty("boatTicks", system16.currentTick);
        break;
      }
      case "primitiveTextTest": {
        world15.primitiveShapesManager.addText(new TextPrimitive({ x: 0, y: 0, z: 0, dimension: world15.getDimension("overworld") }, "wowza"));
        break;
      }
      case "on_tick": {
        const elapsed = system16.currentTick - boatTick;
        if (!target2) return;
        if (elapsed >= 1200) {
          if (Math.random() < 0.6) {
            if (target2.hasTag("distracted")) break;
            target2.triggerEvent("distract");
          } else scriptevent(sourceEntity, WitherStormModConstants.MOD_ID + ":boating", "on_exit", void 0);
        }
        break;
      }
    }
  }
  if (id == WitherStormModConstants.MOD_ID + ":sickness") {
    const sicknessTime = getProperty(sourceEntity, "sicknessTime");
    const elapsed = system16.currentTick - sicknessTime;
    switch (message) {
      case "infect": {
        const amplifier = getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":sickness_amplifier") ?? 1;
        if (sicknessTime == void 0) {
          setProperty(sourceEntity, "sicknessTime", system16.currentTick);
          return;
        }
        if (elapsed > Math.floor(12e3 / (amplifier >= 10 ? amplifier * amplifier : amplifier))) {
          const health = sourceEntity.getComponent("health");
          if (health && health.currentValue <= 1) {
            sourceEntity.applyDamage(2, { cause: EntityDamageCause3.wither });
          }
          setProperty(sourceEntity, "sicknessTime", void 0);
          if (!sourceEntity.hasComponent("minecraft:is_charged")) return;
          const trigger = sourceEntity.hasTag("eaten_soup") ? "sickness_remove" : "sickness";
          sourceEntity.triggerEvent(trigger);
        }
      }
    }
  }
}
system16.afterEvents.scriptEventReceive.subscribe(async ({ sourceEntity, id, message }) => {
  if (!(sourceEntity instanceof Player9)) return;
  if (id == WitherStormModConstants.MOD_ID + ":scriptevent") {
    const scriptMessage = message.split(";");
    scriptevent(sourceEntity, scriptMessage?.at(0), scriptMessage?.at(1));
  }
  if (id == WitherStormModConstants.MOD_ID + ":beam") {
    const beamTick = getProperty(sourceEntity, "beamTicks");
    const hasPhasometer = activePhasometers.has(sourceEntity.id);
    const elapsed = system16.currentTick - beamTick;
    switch (message) {
      case "on_entry": {
        if (elapsed == 380 && (sourceEntity.getGameMode() != GameMode8.Creative && sourceEntity.getGameMode() != GameMode8.Spectator)) sourceEntity.triggerEvent("sickness");
        if (beamTick !== void 0) break;
        sourceEntity.setDynamicProperty("beamTicks", system16.currentTick);
        sourceEntity.setProperty(
          WitherStormModConstants.MOD_ID + ":is_on_beam",
          true
        );
        playSound(
          sourceEntity.dimension,
          sourceEntity.location,
          64,
          "mob.wither_storm.tractor_beam" + (Math.random() < 0.5 ? Math.floor(rangeValue(2, 3)) : ""),
          0.58
        );
        if (!hasPhasometer) {
          sourceEntity.onScreenDisplay.setTitle("\xA7o\xA7u\xA7t\xA7l\xA7i\xA7n\xA7e");
        }
        break;
      }
      case "on_exit": {
        (async () => {
          if (beamTick !== void 0) {
            await system16.waitTicks(8);
            sourceEntity.stopSound("mob.wither_storm.tractor_beam");
            sourceEntity.stopSound("mob.wither_storm.tractor_beam2");
            sourceEntity.stopSound("mob.wither_storm.tractor_beam3");
          }
          sourceEntity.setDynamicProperty("beamTicks", void 0);
          sourceEntity.setProperty(
            WitherStormModConstants.MOD_ID + ":is_on_beam",
            false
          );
          if (hasPhasometer || beamTick === void 0) return;
          if (elapsed > 100) {
            sourceEntity.onScreenDisplay.setTitle("\xA7o\xA7u\xA7t\xA7l\xA7i\xA7n\xA7e\xA7n\xA7d");
          } else if (elapsed > 30) {
            sourceEntity.onScreenDisplay.setTitle("\xA7o\xA7u\xA7t\xA7l\xA7i\xA7n\xA7e\xA7n\xA7e\xA7d");
          } else {
            sourceEntity.onScreenDisplay.setTitle("\xA7");
          }
        })();
        break;
      }
      case "debug":
        console.warn(
          beamTick,
          system16.currentTick,
          beamTick === void 0 ? "undefined" : system16.currentTick - beamTick
        );
        break;
    }
  }
});
var playerVelocity = /* @__PURE__ */ new Map();
system16.runInterval(() => {
  world15.getPlayers().forEach((player) => {
    updateSicknessHealth(player);
    const renderDistance = player.getProperty("witherstormmod:render_distance") ?? 12;
    if (player.hasComponent("minecraft:is_charged")) {
      scriptevent(player, WitherStormModConstants.MOD_ID + ":sickness", "infect", void 0);
    } else setProperty(player, WitherStormModConstants.MOD_ID + ":sickness_amplifier", 1);
    const skyboxes = player.dimension.getEntities({ type: "witherstormmod:skybox" }).filter((e) => e.getDynamicProperty("playerId") == player.id);
    skyboxes.forEach((skybox) => {
      updateSkyboxPosition(player, skybox);
      skybox.setProperty("witherstormmod:render_distance", renderDistance);
    });
  });
});
function updateSkyboxPosition(player, skybox) {
  const velocity = player.getVelocity();
  const previous = playerVelocity.get(player.id) ?? velocity;
  const ax = velocity.x - previous.x;
  const ay = velocity.y - previous.y;
  const az = velocity.z - previous.z;
  playerVelocity.set(player.id, velocity);
  const prediction = 4;
  const accelerationStrength = 8;
  const maxOffset = 8;
  const clamp2 = (v) => Math.max(-maxOffset, Math.min(maxOffset, v));
  const offsetX = clamp2(velocity.x * prediction + ax * accelerationStrength);
  const offsetY = clamp2(velocity.y * prediction + ay * accelerationStrength);
  const offsetZ = clamp2(velocity.z * prediction + az * accelerationStrength);
  skybox.teleport(offsetLocation(player.location, offsetX, offsetY + 1, offsetZ));
}
function updateSicknessHealth(player) {
  try {
    const equipment = player.getComponent("equippable");
    const health = player.getComponent("health");
    if (!equipment || !player || !health) return;
    if (player.getGameMode() != GameMode8.Creative && player.getGameMode() != GameMode8.Spectator && player.hasComponent("minecraft:is_charged") && !activePhasometers.has(player.id) && !(player.isSneaking && equipment.getEquipment(EquipmentSlot8.Mainhand)?.typeId.includes("amulet")) && !player.getEffect("minecraft:wither")) {
      player.onScreenDisplay.setActionBar(`!ws.${Math.ceil(health.currentValue)}`);
      setProperty(player, "alreadyShown", false);
    } else {
      if (getProperty(player, "alreadyShown")) return;
      player.onScreenDisplay.setActionBar("!ws.");
      setProperty(player, "alreadyShown", true);
    }
  } catch {
  }
}

// BP/src/entities/WitherStorm.ts
var jukeboxTracker = new VanillaJukeBox();
var stormFlying = new WitherStormFlying();
var commandedFlying = new WitherStormFlying();
var target;
var { afterEvents: afterEvents8, beforeEvents: beforeEvents3 } = world16;
function bowels(player, witherStorm) {
  player.teleport({ x: 0, y: 0, z: 0 }, { dimension: world16.getDimension(WitherStormModConstants.MOD_ID + ":bowels") });
}
var PROPERTY_NAMES = [
  "witherstormmod:segment1_x",
  "witherstormmod:segment1_y_idle",
  "witherstormmod:segment1_z",
  "witherstormmod:segment2_x",
  "witherstormmod:segment2_y_idle",
  "witherstormmod:segment2_z"
];
var bossbarActive = /* @__PURE__ */ new Set();
async function bossbarHealth(entity) {
  try {
    if (!entity?.isValid) return;
    if (bossbarActive.has(entity.id)) return;
    bossbarActive.add(entity.id);
    try {
      const health = entity.getComponent("health");
      if (!health) return;
      await system17.waitTicks(1);
      if (!entity?.isValid) {
        bossbarActive.delete(entity.id);
        return;
      }
      if (entity.getProperty(WitherStormModConstants.MOD_ID + ":death")) {
        entity.kill();
        bossbarActive.delete(entity.id);
        return;
      } else if (health.currentValue + 1 == 1025) {
        bossbarActive.delete(entity.id);
        return;
      }
      health.setCurrentValue(health.currentValue + 1);
      await system17.waitTicks(1);
    } finally {
      if (entity?.isValid) bossbarActive.delete(entity.id);
      else bossbarActive.delete(entity.id);
    }
  } catch {
  }
}
async function fixStormDistance(player, dimension) {
  if (!player?.isValid) return;
  const storms = dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm"], excludeTags: ["wither_storm_head"] }).filter((s) => s.getProperty(WitherStormModConstants.MOD_ID + ":distant_rendering"));
  const camera = player.camera;
  if (!camera) return;
  if (!storms[0]) return;
  const preLength = storms.length;
  let length = 0;
  for (const entity of storms) {
    if (!player?.isValid) return;
    if (!entity?.isValid) continue;
    const { location } = entity;
    length++;
    camera.setCamera("minecraft:free", { location });
    if (preLength === length) {
      let i = 0;
      const tick = system17.runInterval(() => {
        if (!player?.isValid) {
          system17.clearRun(tick);
          return;
        }
        camera.clear();
        if (i > 40) system17.clearRun(tick);
        i++;
      }, 1);
    } else await system17.waitTicks(1);
  }
}
system17.runInterval(() => {
  dimensions.forEach((dimension) => {
    const cWither = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":wither_storm" });
    for (const entity of cWither) {
      let newTime = entity.getProperty(WitherStormModConstants.MOD_ID + ":invulnerability_time");
      const markVariant = entity.getComponent("mark_variant")?.value ?? 0;
      entity.clearVelocity();
      if (newTime === 0) {
        entity.triggerEvent("vulnerable");
        entity.triggerEvent(`phase${markVariantToPhase(entity.typeId, markVariant)}`);
        playSound(dimension, entity.location, 64, "mob.wither.spawn", 0.5);
        dimension.createExplosion(entity.location, 12.1);
      }
      entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability_time", Math.max(-1, newTime - 1));
    }
  });
}, 20);
system17.runInterval(() => {
  dimensions.forEach((dimension) => {
    const witherStorm = dimension.getEntities({ type: "minecraft:ender_dragon" }).filter((entity) => entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm");
    const specialStatesEntities = dimension.getEntities();
    const commandedWither = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":wither_storm" });
    const darkSkies = dimension.getEntities({ families: ["dark_sky"] });
    const players = dimension.getPlayers();
    for (const sky of darkSkies) {
      try {
        const skyLoc = sky.location;
        const nearbyStorm = dimension.getEntities({
          families: ["wither_storm_body"]
        }).find((s) => s.id == getProperty(sky, "stormId") && !s.getProperty(WitherStormModConstants.MOD_ID + ":death") && (!s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") || s.getProperty(WitherStormModConstants.MOD_ID + ":has_risen")));
        if (!nearbyStorm) {
          sky.remove();
          continue;
        }
        const markVariant = nearbyStorm.getComponent("mark_variant")?.value ?? 0;
        if (nearbyStorm) sky.teleport(offsetLocation(nearbyStorm.location, 0, markVariant > 3 ? 40 : 10, 0));
        markVariant > 3 ? sky.addTag("dark_sky") : sky.removeTag("dark_sky");
        const skulls = dimension.getEntities({
          type: "minecraft:wither_skull_dangerous",
          location: skyLoc,
          maxDistance: 15
        });
        for (const skull of skulls) {
          try {
            skull.remove();
          } catch {
          }
        }
      } catch (e) {
        console.warn(e);
      }
    }
    witherStorm.forEach((storm) => {
      const isPlayingDead = storm.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead");
      const hasRisen = storm.getProperty(WitherStormModConstants.MOD_ID + ":has_risen");
      if (!storm?.isValid || !storm) return;
      const markVar = storm.getComponent("mark_variant")?.value ?? 0;
      try {
        if (storm.getProperty(WitherStormModConstants.MOD_ID + ":is_bowels_ready")) {
          const nearbyPlayers = dimension.getPlayers({
            location: relativePosition(storm, 0, isPlayingDead ? 25 : 41, isPlayingDead ? -41 : 25),
            maxDistance: 6.8,
            excludeGameModes: [GameMode9.Spectator]
          });
          if (nearbyPlayers.length > 0 && nearbyPlayers[0].dimension.id != WitherStormModConstants.MOD_ID + ":bowels") {
            bowels(nearbyPlayers[0], storm);
          }
        }
      } catch {
      }
      const sLoc = storm.location;
      let sky;
      if (storm.getProperty(WitherStormModConstants.MOD_ID + ":death")) {
        const velY = -0.1;
        const segment1 = relativePosition(storm, 80, 16, 32);
        const segment2 = relativePosition(storm, -80, 16, 32);
        if (Math.random() < 0.4) dimension.spawnEntity("witherstormmod:falling_block", Math.random() < 0.7 && markVar >= 5 ? sLoc : Math.random() < 0.7 && markVar >= 5 && dimension.isChunkLoaded(sLoc) ? segment1 : markVar >= 5 && dimension.isChunkLoaded(sLoc) ? segment2 : sLoc, { spawnEvent: Math.random() <= 0.4 ? "big_cluster" : "minecraft:entity_spawned" });
        storm.clearVelocity();
        storm.teleport({
          x: storm.location.x,
          y: storm.location.y + velY,
          z: storm.location.z
        }, {
          keepVelocity: false
        });
        updateHeadPositions(storm);
        return;
      } else {
        bossbarHealth(storm);
      }
      try {
        if (!darkSkies.find((s) => getProperty(s, "stormId") == storm.id)) {
          if (storm.hasTag("dark_sky") && (!storm.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") && storm.getProperty(WitherStormModConstants.MOD_ID + ":has_risen"))) {
            sky = storm.dimension.spawnEntity("misc:dark_sky", sLoc);
            sky.setDynamicProperty("stormId", storm.id);
            sky.setRotation(storm.getRotation());
          } else if (!storm.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead")) {
            sky = storm.dimension.spawnEntity("misc:sky", sLoc);
            sky.setDynamicProperty("stormId", storm.id);
            sky.setRotation(storm.getRotation());
          }
        }
      } catch {
      }
      const stormMarkComp = storm.getComponent("mark_variant");
      if (!stormMarkComp) return;
      const stormMark = stormMarkComp.value;
      const getTopmostBlock = storm.dimension.getTopmostBlock(sLoc, sLoc.y);
      const heightAboveGround = !getTopmostBlock ? WitherStormModConfig.flyingHeight : sLoc.y - getTopmostBlock.location.y;
      const speed2 = getProperty(storm, "fallingSpeed") ?? -0.15;
      const playerFol = players.find((p) => p.hasTag("follow"));
      const playerAmu = players.find((p) => findAmulet(p));
      if (system17.currentTick % 20 === 0) {
        jukeboxTracker.scanForActiveJukeboxes(storm.dimension, sLoc, 64);
        jukeboxTracker.prune(storm.dimension, sLoc, 128);
      }
      const nearestJukebox = jukeboxTracker.getNearestJukebox(sLoc);
      if (nearestJukebox && !storm.hasTag("distract")) {
        storm.addTag("distract");
      }
      if (heightAboveGround <= WitherStormModConfig.flyingHeight && hasRisen) {
        storm.teleport(offsetLocation(storm.location, 0, isPlayingDead ? 0.32 : 0, 0));
      }
      if (isPlayingDead) {
        const topBlock1 = dimension.getTopmostBlock(relativePosition(storm, 80, 16, 32));
        const topBlock2 = dimension.getTopmostBlock(relativePosition(storm, -80, 16, 32));
        const offset1 = topBlock1 ? (topBlock1.y - sLoc.y) * 2 - 48 : -48;
        const offset2 = topBlock2 ? (topBlock2.y - sLoc.y) * 2 - 48 : -48;
        storm.triggerEvent("phase" + markVariantToPhase("minecraft:ender_dragon", stormMark));
        if (!storm.getProperty(WitherStormModConstants.MOD_ID + ":rising")) {
          storm.setProperty("witherstormmod:segment1_y", offset1);
          storm.setProperty("witherstormmod:segment2_y", offset2);
        }
        if (heightAboveGround >= 8 && !dimension.getBlock(offsetLocation(sLoc, 0, -8, 0))?.isLiquid && !hasRisen) {
          if (!hasRisen) storm.teleport(offsetLocation(storm.location, 0, speed2, 0));
          if (Math.random() < 0.3) dimension.spawnEntity("witherstormmod:falling_block", sLoc);
          storm.setProperty(WitherStormModConstants.MOD_ID + ":on_ground", false);
        } else {
          storm.setProperty(
            WitherStormModConstants.MOD_ID + ":on_ground",
            !hasRisen
          );
          (async () => {
            try {
              if (getProperty(storm, "has_placed")) return;
              storm.setProperty(WitherStormModConstants.MOD_ID + "has_risen", false);
              await system17.waitTicks(40);
              setProperty(storm, "has_placed", true);
              world16.tickingAreaManager.createTickingArea("WS_DeadBody", { dimension: storm.dimension, from: offsetLocation(sLoc, -39, -17, -39), to: offsetLocation(sLoc, 39, -17, 39) });
              world16.structureManager.place("WS_DeadBody", storm.dimension, offsetLocation(sLoc, -39, -17, -39));
            } catch {
            }
          })();
        }
      }
      if (storm.hasTag("distract") && nearestJukebox) {
        target = nearestJukebox;
      } else if ((playerFol || playerAmu) && !isPlayingDead) {
        target = playerAmu || playerFol;
      }
      if (storm.hasTag("distract") && !isPlayingDead || target instanceof Player10 && target.getGameMode() == GameMode9.Spectator) {
        let wanderTarget;
        const wx = getProperty(storm, "wanderX");
        const wy = getProperty(storm, "wanderY");
        const wz = getProperty(storm, "wanderZ");
        if (wx === void 0 || wy === void 0 || wz === void 0) {
          wanderTarget = void 0;
        } else {
          wanderTarget = { x: wx, y: wy, z: wz };
        }
        if (!wanderTarget || distance2(sLoc, wanderTarget) >= 200 || distance2(sLoc, wanderTarget) < 80 && rangeValue(0, 80) < 1) {
          const angle = Math.random() * Math.PI * 2;
          const dist = rangeValue(100, 196);
          wanderTarget = {
            x: sLoc.x + Math.cos(angle) * dist,
            y: sLoc.y,
            z: sLoc.z + Math.sin(angle) * dist
          };
          setProperty(storm, "wanderX", wanderTarget.x);
          setProperty(storm, "wanderY", wanderTarget.y);
          setProperty(storm, "wanderZ", wanderTarget.z);
        }
        target = wanderTarget;
      }
      if (target && !isPlayingDead) {
        let isTargetStationary = true;
        if (target instanceof Player10 && target.getGameMode() != GameMode9.Spectator) {
          try {
            const vel = target.getVelocity();
            isTargetStationary = Math.abs(vel.x) < 0.01 && Math.abs(vel.y) < 0.01 && Math.abs(vel.z) < 0.01;
          } catch {
          }
          const riding = target.getComponent("riding");
          if (!isTargetStationary && riding) {
            if (riding.entityRidingOn) {
              scriptevent(target, WitherStormModConstants.MOD_ID + ":boating", "on_entry", storm);
              scriptevent(target, WitherStormModConstants.MOD_ID + ":boating", "on_tick", storm);
            }
          } else scriptevent(target, WitherStormModConstants.MOD_ID + ":boating", "on_exit", storm);
        }
        const phase = markVariantToPhase(storm.typeId, stormMark);
        const isDistracted = storm.hasTag("distract");
        const currentVelocity = storm.getVelocity();
        const velocity = stormFlying.doFlying(
          storm,
          currentVelocity,
          target,
          phase,
          WitherStormModConfig,
          isDistracted,
          system17.currentTick,
          isTargetStationary
        );
        const currentRot = storm.getRotation();
        let targetYaw = currentRot.y;
        const targetPos = target instanceof Entity6 ? target.location : target;
        const targetAngle = calculateAngle(sLoc, targetPos);
        targetYaw = adjustAngle(storm.getRotation(), targetAngle, 0.02);
        storm.clearVelocity();
        storm.teleport(
          {
            x: sLoc.x + velocity.x,
            y: sLoc.y + velocity.y,
            z: sLoc.z + velocity.z
          }
        );
        storm.setRotation(
          {
            x: currentRot.x,
            y: distance2(targetPos, sLoc) > (stormMark >= 5 ? 150 : 0) ? targetYaw : currentRot.y
          }
        );
      }
      updateHeadPositions(storm);
    });
    specialStatesEntities.forEach((entity) => {
      if (!entity.isValid || !entity.getComponent("type_family")?.hasTypeFamily("wither_storm") || entity.typeId != "minecraft:ender_dragon" && entity.typeId != WitherStormModConstants.MOD_ID + ":wither_storm" && entity.typeId != WitherStormModConstants.MOD_ID + ":commanded_wither_head" && entity.typeId != WitherStormModConstants.MOD_ID + ":wither_storm_head") return;
      const specialStates = WitherStormModConstants.isAprilFools ? "april_fools" : WitherStormModConstants.isHalloween ? "spooky" : WitherStormModConstants.isXmas ? "xmas" : void 0;
      if (specialStates) entity.setProperty(WitherStormModConstants.MOD_ID + ":special_states", specialStates);
      else entity.resetProperty(WitherStormModConstants.MOD_ID + ":special_states");
    });
    commandedWither.forEach((cWither) => {
      if (!cWither?.isValid) return;
      if (WitherStormModConfig.bedrockBalancing) {
        if (!cWither.getEffect("health_boost")) {
          try {
            const health = cWither.getComponent("health");
            if (health && cWither.getProperty(WitherStormModConstants.MOD_ID + ":invulnerable") == false) {
              const ratio = health.currentValue / health.effectiveMax;
              cWither.addEffect("health_boost", 2e7, { amplifier: 49, showParticles: false });
              system17.run(() => {
                if (cWither.isValid) {
                  const newHealth = cWither.getComponent("health");
                  if (newHealth) newHealth.setCurrentValue(Math.ceil(ratio * newHealth.effectiveMax));
                }
              });
            }
          } catch (e) {
            console.warn("Error applying bedrock balancing health boost:", e);
          }
        }
      } else {
        if (cWither.getEffect("health_boost")) {
          try {
            const health = cWither.getComponent("health");
            if (health) {
              const ratio = health.currentValue / health.effectiveMax;
              cWither.removeEffect("health_boost");
              system17.run(() => {
                if (cWither.isValid) {
                  const newHealth = cWither.getComponent("health");
                  if (newHealth) newHealth.setCurrentValue(Math.ceil(ratio * newHealth.effectiveMax));
                }
              });
            }
          } catch (e) {
            console.warn("Error removing bedrock balancing health boost:", e);
          }
        }
      }
      const cLoc = cWither.location;
      if (cWither.getProperty(WitherStormModConstants.MOD_ID + ":invulnerable") == true) {
        const aabb = { x: 1, y: 1, z: 1 };
        for (const key of ["x", "y", "z"]) {
          cLoc[key] += Math.random() * aabb[key];
        }
        try {
          dimension.spawnParticle(WitherStormModConstants.MOD_ID + ":invulnerable_particle", offsetLocation(cLoc, -1, 0, -1));
        } catch {
        }
        return;
      }
      let target2;
      const nearPlayers = cWither.dimension.getPlayers({
        location: cLoc,
        minDistance: 60
      }).filter(
        (p) => p.getGameMode() !== GameMode9.Spectator
      );
      const topmostBlock = cWither.dimension.getTopmostBlock(cLoc, cLoc.y);
      let getTopmostBlock = cLoc.y - (topmostBlock ? topmostBlock.y : 0);
      if (!topmostBlock) return;
      if (getTopmostBlock > 8) cWither.teleport(offsetLocation(cWither.location, 0, -0.03, 0));
      if (getTopmostBlock < 7) cWither.teleport(offsetLocation(cWither.location, 0, 0.05, 0));
      if (dimension.getBlock(offsetLocation(cWither.location, 0, -1, 0))?.isLiquid || dimension.getBlock(offsetLocation(cWither.location, 0, 0, 0))?.isSolid) cWither.teleport(offsetLocation(cWither.location, 0, 0.8, 0));
      const playerFol = nearPlayers[0];
      const playerAmu = nearPlayers.find((p) => findAmulet(p));
      const cWitherTarget = cWither.target;
      if ((playerFol || playerAmu) && !cWitherTarget) {
        target2 = playerAmu || playerFol;
      } else if (cWitherTarget) {
        target2 = cWitherTarget.location;
      }
      const wx = getProperty(cWither, "wanderX");
      const wy = getProperty(cWither, "wanderY");
      const wz = getProperty(cWither, "wanderZ");
      let wanderTarget;
      if (!(target2 instanceof Entity6)) {
        if (wx === void 0 || wy === void 0 || wz === void 0) {
          wanderTarget = void 0;
        } else {
          wanderTarget = { x: wx, y: wy, z: wz };
        }
        if (!wanderTarget || distance2(cWither.location, wanderTarget) >= 64 || distance2(cWither.location, wanderTarget) <= 21 && rangeValue(0, 100) < 0.5) {
          const angle = Math.random() * Math.PI * 2;
          const dist = rangeValue(32, 48);
          wanderTarget = {
            x: cWither.location.x + Math.cos(angle) * dist,
            y: cWither.location.y,
            z: cWither.location.z + Math.sin(angle) * dist
          };
          setProperty(cWither, "wanderX", wanderTarget.x);
          setProperty(cWither, "wanderY", wanderTarget.y);
          setProperty(cWither, "wanderZ", wanderTarget.z);
        }
        target2 = wanderTarget;
      } else wanderTarget = void 0;
      if (target2) {
        const currentRot = cWither.getRotation();
        let isTargetStationary = false;
        if (target2 instanceof Entity6 && target2.typeId == "minecraft:player") {
          try {
            const vel = target2.getVelocity();
            isTargetStationary = Math.abs(vel.x) < 0.01 && Math.abs(vel.y) < 0.01 && Math.abs(vel.z) < 0.01;
          } catch (e) {
          }
        }
        let targetYaw = currentRot.y;
        const targetPos = target2 instanceof Entity6 ? target2.location : target2;
        if (targetPos) {
          const targetAngle = calculateAngle(cWither.location, targetPos);
          targetYaw = adjustAngle(cWither.getRotation(), targetAngle, 1);
        }
        const currentVelocity = cWither.getVelocity();
        const velocity = commandedFlying.doFlying(
          cWither,
          currentVelocity,
          target2,
          3,
          // Phase <= 3
          WitherStormModConfig,
          false,
          // Commanded Wither not distracted
          system17.currentTick,
          isTargetStationary
        );
        cWither.clearVelocity();
        cWither.teleport({
          x: cWither.location.x + velocity.x,
          y: cWither.location.y + velocity.y,
          z: cWither.location.z + velocity.z
        });
        cWither.setRotation({ x: currentRot.x, y: targetYaw });
      }
    });
    witherStorm.forEach((storm) => {
      if (!storm?.isValid) return;
      if (storm.getProperty(WitherStormModConstants.MOD_ID + ":death")) return;
      const sLoc = storm.location;
      const [nearbySymbiont] = storm.dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":withered_symbiont", location: sLoc, closest: 1, maxDistance: 256 });
      const nearbyHead = storm.dimension.getEntities({ families: ["wither_storm_head"] }).filter((sH) => getProperty(sH, "stormId") == storm.id);
      if (!nearbySymbiont && !getProperty(storm, "symbiont")) {
        if (storm.hasTag("symbiont")) {
          system17.runTimeout(() => {
            if (storm?.isValid) {
              setProperty(storm, "symbiont", void 0);
              storm.triggerEvent("symbiont_cooldown");
            }
            return;
          }, 6e3);
          setProperty(storm, "symbiont", true);
        }
      } else {
        if (!storm.hasTag("symbiont")) {
          storm.addTag("symbiont");
          nearbyHead.forEach((head) => {
            if (head?.isValid) head.addTag("symbiont");
          });
        }
      }
    });
  });
});
afterEvents8.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
  if (!entity.isValid) return;
  if (entity.typeId !== WitherStormModConstants.MOD_ID + ":wither_storm" && entity.typeId !== "minecraft:ender_dragon") return;
  const dimension = entity.dimension;
  if (eventId === "minecraft:spawned_invulnerable") {
    const health = entity.getComponent("health");
    if (health) health.setCurrentValue(1);
    entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability_time", 50);
  }
  if (eventId.includes("phase")) {
    if (entity.typeId == WitherStormModConstants.MOD_ID + ":wither_storm" || entity.getComponent("type_family")?.hasTypeFamily("wither_storm_body")) {
      const phase = eventId.replace("phase", "").replace("storm_", "");
      let consumedObjects;
      if (phase.includes("immediate")) {
        consumedObjects = 18500;
      } else {
        consumedObjects = getConsumedObjects(phase);
      }
      try {
        if (markVariantToPhase("minecraft:ender_dragon", entity.getComponent("mark_variant")?.value) >= 4 && !entity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead")) entity.triggerEvent("bossbar");
      } catch {
      }
      consumedObjects = Math.round(consumedObjects * WitherStormModConfig.evolutionSpeed);
      entity.setProperty(WitherStormModConstants.MOD_ID + ":consumed_objects", consumedObjects);
      if (phase.includes("6") || phase.includes("7")) return;
      const clusters = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":block_cluster" });
      for (const cluster of clusters) {
        if (cluster.getComponent("mark_variant")?.value >= 6) {
          cluster.triggerEvent("toggle_gravity");
          cluster.addTag("falling");
        }
      }
    }
  }
  if (eventId === "immediate_phase4") {
    if (entity.typeId == "minecraft:ender_dragon") {
      playSound(dimension, entity.location, 32, "mob.wither.hurt");
      entity.getComponent("health")?.setCurrentValue(3);
      entity.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", true);
      system17.runTimeout(() => {
        if (!entity.isValid) return;
        entity.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", false);
      }, 9);
    }
  }
});
beforeEvents3.entityHurt.subscribe((data) => {
  const { damageSource } = data;
  const entity = data.hurtEntity;
  const storm = damageSource.damagingEntity;
  if (!entity || !storm || !(entity instanceof Player10)) return;
  if (storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "head" && !storm.getProperty("witherstormmod:has_beam") || storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "storm")
    data.cancel = true;
});
system17.afterEvents.scriptEventReceive.subscribe(async ({ id, sourceEntity, message }) => {
  try {
    if (!sourceEntity || !sourceEntity.isValid || sourceEntity.typeId !== "minecraft:ender_dragon") return;
    const dimension = sourceEntity.dimension;
    if (id === WitherStormModConstants.MOD_ID + ":dissolve" || id === WitherStormModConstants.MOD_ID + ":wissolve") {
      const values = id.endsWith(":wissolve") ? [5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5];
      for (const value of values) {
        sourceEntity.setProperty(
          WitherStormModConstants.MOD_ID + ":dissolve",
          value
        );
        await system17.waitTicks(5);
      }
    }
    if (id == WitherStormModConstants.MOD_ID + ":play_dead") {
      switch (message) {
        case "play_dead":
          {
            dimension.getPlayers().forEach((player) => {
              if (!player.dimension.getEntities({ location: player.location, maxDistance: 310 }).filter((s) => isWitherStorm(s) && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead"))[0]) {
                setProperty(player, "fog", void 0);
                player.runCommand("fog @s remove stormfog");
              }
            });
            sourceEntity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:dissolve`);
            await system17.waitTicks(80);
            if (getProperty(sourceEntity, "has_split")) return;
            setProperty(sourceEntity, "has_split", true);
            if (Math.floor(markVariantToPhase("minecraft:ender_dragon", sourceEntity.getComponent("mark_variant")?.value)) === 5) {
              sourceEntity.triggerEvent("phase6");
              for (const property of PROPERTY_NAMES) {
                sourceEntity.setProperty(property, 0);
                entityValues.delete(sourceEntity.id);
              }
            }
            playSound(
              sourceEntity.dimension,
              sourceEntity.location,
              256,
              "mob.wither_storm.split"
            );
            playSound(dimension, sourceEntity.location, 256, "ambient.wither_storm.tremble");
            await system17.waitTicks(164);
            setProperty(sourceEntity, "fallingSpeed", -0.6);
          }
          break;
        case "rise":
          const mod = WitherStormModConstants.MOD_ID;
          dimension.getPlayers({ minDistance: 310 }).forEach((player) => {
            if (!player.dimension.getEntities({ location: player.location, minDistance: 310 }).filter((s) => isWitherStorm(s) && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead"))[0]) {
              setProperty(player, "fog", void 0);
              player.runCommand("fog @s push witherstormmod:phase4fog stormfog");
            }
          });
          dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":flaming_wither_skull", relativePosition(sourceEntity, -2, 8, -12));
          sourceEntity.setProperty(`${mod}:rising`, true);
          sourceEntity.setProperty(`${mod}:has_risen`, true);
          dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":block_cluster", offsetLocation(sourceEntity.location, 0, -1, 0), { spawnEvent: WitherStormModConstants.MOD_ID + ":auto_cluster7" });
          await system17.waitTicks(1);
          sourceEntity.runCommand("function rise");
          sourceEntity.runCommand(`scriptevent ${mod}:wissolve`);
          playSound(sourceEntity.dimension, sourceEntity.location, 256, "mob.wither_storm.reactivate", 2);
          await system17.waitTicks(200);
          sourceEntity.triggerEvent("has_risen");
          await system17.waitTicks(17);
          sourceEntity.setProperty(`${mod}:rising`, false);
          setProperty(sourceEntity, "has_split", false);
          setProperty(sourceEntity, "fallingSpeed", -0.15);
          setProperty(sourceEntity, "has_placed", false);
          setProperty(sourceEntity, "segment_on_ground", false);
          world16.tickingAreaManager.removeTickingArea("WS_DeadBody");
          break;
        case "has_risen":
          {
            sourceEntity.setProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead", false);
            sourceEntity.triggerEvent(`phase${markVariantToPhase("minecraft:ender_dragon", sourceEntity.getComponent("mark_variant")?.value)}`);
            await system17.waitTicks(60);
            sourceEntity.triggerEvent("bossbar");
          }
          break;
      }
    }
    if (id === WitherStormModConstants.MOD_ID + ":spawn_heads") {
      if (sourceEntity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "storm") {
        const markVarComp = sourceEntity.getComponent("mark_variant");
        if (!markVarComp || sourceEntity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") || sourceEntity.getProperty(WitherStormModConstants.MOD_ID + ":death")) return;
        const markVar = markVarComp.value;
        const existingHeads = sourceEntity.dimension.getEntities({
          families: ["wither_storm_head"]
        }).filter(
          (head) => getProperty(head, "stormId") == sourceEntity.id && head.typeId == "minecraft:ender_dragon"
        );
        const requiredHeads = markVar < 6 ? 3 : 9;
        if (existingHeads.length >= requiredHeads) {
          return;
        }
        dimension.getPlayers({ location: sourceEntity.location, maxDistance: 256 }).forEach(
          (player) => playSound(dimension, player.location, 64, "mob.wither_storm.evolve")
        );
        for (let i = existingHeads.length; i < requiredHeads; i++) {
          const head = sourceEntity.dimension.spawnEntity(
            "minecraft:ender_dragon",
            sourceEntity.location,
            { spawnEvent: "head" }
          );
          head.setRotation(sourceEntity.getRotation());
          head.nameTag = "Wither Storm Head";
          setProperty(head, "head_pos", i);
          if (getProperty(head, "head_pos") > 2) {
            head.addTag("wither_storm_head");
          }
          setProperty(head, "stormId", sourceEntity.id);
          const players = dimension.getPlayers({ minDistance: 32, location: sourceEntity.location });
          players.forEach((player) => {
            (async () => {
              await system17.waitTicks(1);
              if (distance2(player.location, sourceEntity.location) >= 76) fixStormDistance(player, sourceEntity.dimension);
              await system17.waitTicks(40);
              player.camera.clear();
            })();
          });
        }
      }
    }
  } catch {
  }
});
afterEvents8.entitySpawn.subscribe(({ entity }) => {
  if (!entity.isValid) return;
  const { dimension, location, typeId } = entity;
  if (typeId === "minecraft:ender_dragon" && entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "storm") {
    const isPlayingDead = entity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead");
    const health = entity.getComponent("health");
    if (health) health.setCurrentValue(512);
    entity.runCommand(`scriptevent ${isPlayingDead ? `${WitherStormModConstants.MOD_ID}:dissolve` : `${WitherStormModConstants.MOD_ID}:wissolve`}`);
    if (isPlayingDead) entity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:play_dead play_dead`);
    setProperty(entity, "minecraft:life_time", system17.currentTick);
  } else if (entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "head") {
    if (WitherStormModConfig.blockClusterBeam) return;
    else setProperty(entity, WitherStormModConstants.MOD_ID + ":tractor_beam_pick", false);
  }
  if (typeId === WitherStormModConstants.MOD_ID + ":command_block") {
    dimension.getEntities({
      location,
      closest: 1,
      type: "minecraft:ender_dragon"
    })?.forEach((storm) => {
      entity.teleport(offsetLocation(storm.location, 0, 8, 0));
      const rot = storm.getRotation();
      entity.setRotation(rot);
      system17.runTimeout(() => {
        if (!entity?.isValid) return;
        const entityVector = {
          x: storm.location.x,
          y: storm.location.y + 8,
          z: storm.location.z
        };
        entityVector.x = Math.floor(entityVector.x) + 0.5;
        entityVector.z = Math.floor(entityVector.z) + 0.5;
        entity.teleport(entityVector);
      }, 2);
    });
  }
});
afterEvents8.entityHurt.subscribe(({ damageSource: { damagingEntity }, hurtEntity }) => {
  const hurtId = hurtEntity.typeId;
  if (!hurtEntity.isValid) return;
  if (hurtId === "minecraft:ender_dragon") {
    if (hurtEntity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") != "storm") return;
    const dimension = hurtEntity.dimension;
    dimension.getEntities({ families: ["wither_storm_head"] }).filter((sH) => getProperty(sH, "stormId") == hurtEntity.id).forEach((stormHead) => {
      stormHead.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", true);
      stormHead.playAnimation("animation.wither_storm_head.hurt");
      system17.runTimeout(() => {
        if (!stormHead.isValid) return;
        stormHead.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", false);
      }, 9);
    });
    system17.runTimeout(() => {
      if (!hurtEntity?.isValid) return;
      const healthComp = hurtEntity.getComponent("health");
      if (!healthComp) return;
      const healthValue = healthComp.currentValue ?? 1;
      if (healthValue > 1) return;
      hurtEntity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:dissolve`);
      const asyncFunction = (async () => {
        let i = healthComp.effectiveMax;
        await system17.waitTicks(1);
        world16.getPlayers().forEach((player) => {
          if (!player.dimension.getEntities({ location: player.location, maxDistance: 310 }).filter((s) => isWitherStorm(s) && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead"))[0]) {
            setProperty(player, "fog", void 0);
            player.runCommand("fog @s remove stormfog");
          }
        });
        if (!hurtEntity?.isValid) return;
        healthComp.resetToMaxValue();
        while (hurtEntity.isValid) {
          i = Math.max(1, i - 3);
          healthComp.setCurrentValue(i);
          const topBlock1 = dimension.getTopmostBlock(relativePosition(hurtEntity, 80, 16, 32));
          const topBlock2 = dimension.getTopmostBlock(relativePosition(hurtEntity, -80, 16, 32));
          const offset1 = topBlock1 ? (topBlock1.y - hurtEntity.location.y) * 2 - 48 : -48;
          const offset2 = topBlock2 ? (topBlock2.y - hurtEntity.location.y) * 2 - 48 : -48;
          hurtEntity.setProperty("witherstormmod:segment1_y", offset1);
          hurtEntity.setProperty("witherstormmod:segment2_y", offset2);
          if (healthComp.currentValue <= 1) {
            hurtEntity.triggerEvent("minecraft:start_death");
            if (!world16.gameRules.doMobLoot) break;
            const players = dimension.getPlayers({ location: hurtEntity.location, closest: 1 });
            players.forEach((player) => {
              const item = dimension.spawnItem(new ItemStack9("witherstormmod:withered_nether_star"), players.length > 0 ? offsetLocation(player.location, 0, 4, 0) : hurtEntity.location);
              const interval = system17.runInterval(() => {
                if (!item.isValid || !item) {
                  system17.clearRun(interval);
                  return;
                }
                item.clearVelocity();
              });
              interval;
              dimension.spawnXp(offsetLocation(player.location, 0, 3, 0), 600);
            });
            break;
          }
          await system17.waitTicks(1);
        }
      })();
      asyncFunction;
    }, 10);
  }
  if (hurtId === WitherStormModConstants.MOD_ID + ":wither_storm") {
    const rideable = hurtEntity.getComponent("rideable");
    if (rideable) {
      rideable.getRiders().forEach((entity) => {
        if (!entity.isValid) return;
        entity.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", true);
        system17.runTimeout(() => {
          if (!entity.isValid) return;
          entity.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", false);
        }, 9);
      });
    }
  }
});
system17.runInterval(() => {
  for (const dimension of dimensions) {
    const items = dimension.getEntities({ type: "minecraft:item" });
    const skulls = dimension.getEntities({ type: "witherstormmod:flaming_wither_skull" });
    const clusters = dimension.getEntities({ type: "witherstormmod:block_cluster" });
    items.push(...skulls);
    items.push(...clusters);
    for (const item of items) {
      if (item.typeId == "minecraft:item" && (item.getComponent("item")?.itemStack.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool") || !dimension.isChunkLoaded(item.location))) continue;
      item.remove();
    }
  }
}, 3e3);
var PROPERTY_RANGES = [
  { min: -50, max: 145 },
  // segment1_x
  { min: -36, max: 36 },
  // segment1_y_idle
  { min: -120, max: 120 },
  // segment1_z
  { min: -145, max: 50 },
  // segment2_x
  { min: -36, max: 36 },
  // segment2_y_idle
  { min: -120, max: 120 }
  // segment2_z
];
function uniqueRandomValues(ranges) {
  const values = [];
  for (const range of ranges) {
    let value;
    do {
      value = rangeValue(range.min, range.max);
    } while (values.includes(value));
    values.push(value);
  }
  return values;
}
var entityValues = /* @__PURE__ */ new Map();
var speed = rangeValue(0.08, 0.25);
system17.runInterval(() => {
  for (const dimension of dimensions) {
    for (const entity of dimension.getEntities({
      type: "minecraft:ender_dragon"
    }).filter((s) => isWitherStorm(s))) {
      if (entity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") || entity.getComponent("mark_variant")?.value < 5) continue;
      let data = entityValues.get(entity.id);
      if (!data) {
        data = {
          current: PROPERTY_NAMES.map(() => 0),
          target: uniqueRandomValues(PROPERTY_RANGES)
        };
        entityValues.set(entity.id, data);
      }
      let allReached = true;
      for (let i = 0; i < PROPERTY_NAMES.length; i++) {
        if (data.current[i] < data.target[i]) {
          data.current[i] = Math.min(
            data.current[i] + speed,
            data.target[i]
          );
        } else if (data.current[i] > data.target[i]) {
          data.current[i] = Math.max(
            data.current[i] - speed,
            data.target[i]
          );
        }
        entity.setProperty(PROPERTY_NAMES[i], data.current[i]);
        if (data.current[i] !== data.target[i]) {
          allReached = false;
        }
      }
      if (allReached) {
        data.target = uniqueRandomValues(PROPERTY_RANGES);
        speed = rangeValue(0.08, 0.25);
      }
    }
  }
});

// BP/src/entities/Minions.ts
import {
  world as world17,
  system as system18,
  Difficulty as Difficulty2,
  BlockPermutation as BlockPermutation5
} from "@minecraft/server";
var infectableEntities = /* @__PURE__ */ new Set([
  "minecraft:bee",
  "minecraft:cat",
  "minecraft:chicken",
  "minecraft:cow",
  "minecraft:creeper",
  "minecraft:iron_golem",
  "minecraft:mooshroom",
  "minecraft:parrot",
  "minecraft:phantom",
  "minecraft:pig",
  "minecraft:pillager",
  "minecraft:skeleton",
  "minecraft:snow_golem",
  "minecraft:spider",
  "minecraft:villager_v2",
  "minecraft:vindicator",
  "minecraft:wolf",
  "minecraft:zombie_villager_v2",
  "minecraft:zombie"
]);
world17.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (!entity.isValid) return;
  const { dimension, location, typeId } = entity;
  try {
    const blockBelow = dimension.getBlockBelow(location);
    if (!blockBelow) return;
    if (blockBelow.typeId.includes(WitherStormModConstants.MOD_ID + ":")) {
      const bowelsPlayer = dimension.getPlayers().find((player) => player.hasTag("bowels"));
      if (bowelsPlayer && !typeId.startsWith(WitherStormModConstants.MOD_ID + ":")) {
        if (infectableEntities.has(typeId)) {
          entity.triggerEvent("infect");
        } else {
          entity.remove();
        }
      }
    }
  } catch {
  }
});
world17.afterEvents.entityHurt.subscribe(({ damageSource: { damagingEntity }, hurtEntity }) => {
  if (!hurtEntity?.isValid) return;
  if (damagingEntity?.typeId === WitherStormModConstants.MOD_ID + ":sickened_phantom") {
    hurtEntity.addEffect("minecraft:wither", 100);
  }
});
world17.afterEvents.playerPlaceBlock.subscribe((event) => {
  const { block, player } = event;
  if (world17.getDifficulty() === Difficulty2.Peaceful) return;
  const structure = WitherStormModConstants.MOD_ID + ":tainted_carved_pumpkin", structureJack = WitherStormModConstants.MOD_ID + ":tainted_jack_o_lantern", centerIron = "minecraft:iron_block", centerSnow = "minecraft:snow", air = BlockPermutation5.resolve("minecraft:air"), blockHead = block;
  if (blockHead.typeId === structure || blockHead.typeId === structureJack) {
    const blockCenter = block.below();
    if (!blockCenter) return;
    const blockWest = blockCenter.west();
    const blockEast = blockCenter.east();
    const blockBelow = blockCenter.below();
    const blockNorth = blockCenter.north();
    const blockSouth = blockCenter.south();
    if (!blockWest || !blockEast || !blockBelow || !blockNorth || !blockSouth) return;
    if (blockCenter.typeId === centerIron && blockBelow.typeId === centerIron) {
      const eastBelow = blockEast.below();
      const westBelow = blockWest.below();
      const northBelow = blockNorth.below();
      const southBelow = blockSouth.below();
      const East2West = blockEast.typeId === centerIron && blockWest.typeId === centerIron && eastBelow?.typeId === "minecraft:air" && westBelow?.typeId === "minecraft:air";
      const North2South = blockNorth.typeId === centerIron && blockSouth.typeId === centerIron && northBelow?.typeId === "minecraft:air" && southBelow?.typeId === "minecraft:air";
      if (East2West || North2South) {
        blockHead.setPermutation(air);
        blockCenter.setPermutation(air);
        blockBelow.setPermutation(air);
        if (East2West) {
          blockEast.setPermutation(air);
          blockWest.setPermutation(air);
        } else {
          blockNorth.setPermutation(air);
          blockSouth.setPermutation(air);
        }
        const spawnLoc = {
          x: blockBelow.location.x,
          y: blockBelow.location.y,
          z: blockBelow.location.z
        };
        const playerDimension = player.dimension;
        const playerValid = player.isValid;
        system18.run(() => {
          if (playerValid) {
            playerDimension.spawnEntity(
              WitherStormModConstants.MOD_ID + ":sickened_iron_golem",
              spawnLoc
            );
          }
        });
      }
    }
    if (blockCenter.typeId === centerSnow && blockBelow.typeId === centerSnow) {
      blockHead.setPermutation(air);
      blockCenter.setPermutation(air);
      blockBelow.setPermutation(air);
      const spawnLoc = {
        x: blockBelow.location.x,
        y: blockBelow.location.y,
        z: blockBelow.location.z
      };
      const playerDimension = player.dimension;
      const playerValid = player.isValid;
      system18.run(() => {
        if (playerValid) {
          playerDimension.spawnEntity(
            WitherStormModConstants.MOD_ID + ":sickened_snow_golem",
            spawnLoc
          );
        }
      });
    }
  }
});

// BP/src/entities/ProjectileEvents.ts
import {
  world as world18,
  system as system19,
  Player as Player11,
  EquipmentSlot as EquipmentSlot9,
  ItemStack as ItemStack10
} from "@minecraft/server";
world18.afterEvents.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => {
  if (!damagingEntity?.isValid || !hitEntity.isValid || !(damagingEntity instanceof Player11)) return;
  const equippable = damagingEntity.getComponent("equippable");
  if (!equippable) return;
  const itemMain = equippable.getEquipmentSlot(EquipmentSlot9.Mainhand);
  const itemStack = itemMain?.getItem();
  if (!itemMain || !itemStack) return;
  if (hitEntity.typeId.includes("flaming_wither_skull") && itemStack.hasTag("minecraft:is_sword")) {
    const durComp = itemStack.getComponent("durability");
    if (!durComp) return;
    const durability = durComp.maxDurability + 1;
    if (isNaN(durability)) return;
    const skull = hitEntity;
    const projComp = skull.getComponent("projectile");
    if (!projComp) return;
    if (projComp.owner === damagingEntity) return;
    const inventoryComp = damagingEntity.getComponent("inventory");
    if (!inventoryComp) return;
    const inv = inventoryComp.container;
    if (!inv) return;
    const durDiv = ["diamond", "netherite", "iron"].some((tier) => itemStack.hasTag(`minecraft:${tier}_tier`)) ? rangeValue(2, itemStack.hasTag("minecraft:iron_tier") ? 3 : 5) : 1;
    const newItem = itemDurabilityDecrease(itemStack, damagingEntity, durability / durDiv);
    inv.setItem(damagingEntity.selectedSlotIndex, newItem);
    projComp.owner = damagingEntity;
    const viewDir = damagingEntity.getViewDirection();
    projComp.shoot(viewDir);
  }
});
world18.afterEvents.entitySpawn.subscribe(({ entity, cause }) => {
  if (!entity.isValid) return;
  const { dimension, location, typeId } = entity;
  if (cause === "Event") {
    const sound = typeId.startsWith(WitherStormModConstants.MOD_ID + ":wither_skull") ? "wither" : typeId.endsWith("fireball") ? "blaze" : void 0;
    if (!sound) return;
    if (sound === "wither") dimension.spawnParticle(WitherStormModConstants.MOD_ID + ":smoke", location);
    playSound(dimension, location, 70, `mob.${sound}.shoot`, 0.4);
  }
  if (typeId === "minecraft:ender_pearl") {
    const projComp = entity.getComponent("projectile");
    if (!projComp) return;
    const owner = projComp.owner;
    if (!owner) {
      const velocity = entity.getVelocity();
      entity.remove();
      for (const key of Object.keys(velocity)) {
        location[key] -= velocity[key];
        velocity[key] /= 7;
      }
      const item = dimension.spawnItem(new ItemStack10(typeId), location);
      item.applyImpulse(velocity);
    }
  }
  if (typeId === WitherStormModConstants.MOD_ID + ":flaming_wither_skull") {
    const ids = [
      "_storm",
      "ed_symbiont",
      "_storm_head",
      "_dragon"
    ];
    const shooter = dimension.getEntities({ location, maxDistance: 24 }).find(
      ({ typeId: typeId2 }) => ids.some((id) => typeId2 === `witherstormmod:wither${id}`)
    );
    if (!shooter) return;
    let toPlaySound = false;
    let toPlayAnimation = false;
    if (shooter.typeId === WitherStormModConstants.MOD_ID + ":wither_storm") {
      if ((shooter.getComponent("variant")?.value ?? 0) < 4) {
        toPlaySound = true;
      } else {
        toPlayAnimation = true;
      }
    } else if (shooter.typeId === WitherStormModConstants.MOD_ID + ":withered_symbiont") {
      toPlaySound = true;
    } else {
      toPlayAnimation = true;
      if (!shooter) return;
      if (!isWitherStorm(shooter)) entity.teleport(shooter.getHeadLocation());
      const projComp = entity.getComponent("projectile");
      if (!projComp) return;
      projComp.owner = shooter;
      const speedMulti = 0.85;
      let shoot;
      const viewDir = shooter.getViewDirection();
      shoot = {
        x: viewDir.x * speedMulti,
        y: viewDir.y * speedMulti,
        z: viewDir.z * speedMulti
      };
      projComp.shoot(shoot);
    }
    if (toPlaySound) playSound(shooter.dimension, shooter.location, 70, "mob.commanded_wither.shoot", 0.9);
    if (toPlayAnimation) shooter.playAnimation("animation.wither_storm_head.roar");
  }
  if (typeId === WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull") {
    const shooter = dimension.getEntities({ location, maxDistance: 3 }).find((e) => e.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head" || e.typeId == "minecraft:ender_dragon");
    if (!shooter) return;
    entity.teleport(shooter.getHeadLocation());
    const projComp = entity.getComponent("projectile");
    if (!projComp) return;
    projComp.owner = shooter;
    const speedMulti = 0.6;
    let shoot;
    if (shooter.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head") {
      shooter.playAnimation("animation.wither_storm_head.hurt_shot");
      const viewDir = shooter.getViewDirection();
      shoot = {
        x: viewDir.x * speedMulti,
        y: viewDir.y * speedMulti,
        z: viewDir.z * speedMulti
      };
    } else {
      if (!entity.hasComponent("is_sheared")) return;
      const angle = Math.random() * Math.PI * 2;
      shoot = {
        x: Math.cos(angle) * speedMulti,
        y: -45 * Math.PI / 180 * speedMulti,
        z: Math.sin(angle) * speedMulti
      };
    }
    projComp.shoot(shoot);
  }
});
world18.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
  if (!entity.isValid) return;
  const { typeId, location } = entity;
  if (typeId === WitherStormModConstants.MOD_ID + ":flaming_wither_skull") {
    const shooter = entity.dimension.getEntities({ location, maxDistance: 24 }).find((e) => e.typeId == "minecraft:ender_dragon");
    if (!shooter) return;
    if (!isWitherStorm(shooter)) entity.teleport(shooter.getHeadLocation());
    const projComp = entity.getComponent("projectile");
    if (!projComp) return;
    projComp.owner = shooter;
    const speedMulti = 0.85;
    let shoot;
    if (!isWitherStorm(shooter)) {
      const viewDir = offsetView(shooter, -7);
      shoot = {
        x: viewDir.x * speedMulti,
        y: viewDir.y * speedMulti,
        z: viewDir.z * speedMulti
      };
    } else {
      const angle = Math.random() * Math.PI * 4;
      shoot = {
        x: Math.cos(angle) * 0.75,
        y: -45 * Math.PI / 180 * 0.75,
        z: Math.sin(angle) * 0.75
      };
    }
    projComp.shoot(shoot);
  }
  if (typeId === WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull") {
    const shooter = entity.dimension.getEntities({ location: entity.location, maxDistance: 3 }).find((e) => e.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head" && e.getComponent("variant")?.value == 2 || e.typeId == "minecraft:ender_dragon");
    if (!shooter) return;
    entity.teleport(shooter.getHeadLocation(), { keepVelocity: false });
    const projComp = entity.getComponent("projectile");
    if (!projComp) return;
    projComp.owner = shooter;
    const speedMulti = 0.65;
    let shoot;
    if (shooter.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head") {
      shooter.playAnimation("animation.wither_storm_head.hurt_shot");
      const viewDir = shooter.getViewDirection();
      shoot = {
        x: viewDir.x * speedMulti,
        y: viewDir.y * speedMulti,
        z: viewDir.z * speedMulti
      };
    } else {
      if (!entity.hasComponent("is_sheared")) return;
      const angle = Math.random() * Math.PI * 2;
      shoot = {
        x: Math.cos(angle) * speedMulti,
        y: -45 * Math.PI / 180 * speedMulti,
        z: Math.sin(angle) * speedMulti
      };
    }
    projComp.shoot(shoot);
  }
});
world18.beforeEvents.entityRemove.subscribe(({ removedEntity }) => {
  if (removedEntity.typeId !== "misc:raycast") return;
  const viewDir = removedEntity.getVelocity();
  const { location, dimension } = removedEntity;
  const [stormHead] = dimension.getEntities({
    families: ["wither_storm_head"],
    location,
    closest: 1
  });
  if (!stormHead) return;
  system19.runTimeout(() => {
    if (!stormHead?.isValid) return;
    const [entity] = dimension.getEntities({
      type: WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull",
      location,
      closest: 1,
      maxDistance: 12
    });
    if (!entity?.isValid || entity.hasComponent("is_sheared")) return;
    const projComp = entity.getComponent("projectile");
    if (!projComp) return;
    const speedMulti = 0.6;
    const shoot = {
      x: viewDir.x * speedMulti,
      y: viewDir.y * speedMulti,
      z: viewDir.z * speedMulti
    };
    projComp.owner = stormHead;
    projComp.shoot(shoot);
  }, 4);
});
world18.afterEvents.projectileHitBlock.subscribe(({ projectile }) => {
  if (projectile?.isValid && projectile.typeId.includes("flaming_wither_skull")) {
    projectile.triggerEvent("minecraft:explode");
  }
});
world18.beforeEvents.explosion.subscribe(({ source }) => {
  if (!source) return;
  const { dimension, location, typeId } = source;
  if (typeId.includes("flaming_wither_skull")) {
    const command = `execute positioned ${location.x} ${location.y} ${location.z} run camerashake add @a[r=64] 0.01 `;
    system19.run(() => {
      for (let i = 1; i < 2; i += 2 / 15) {
        dimension.runCommand(command + `${i.toFixed(2)} positional`);
      }
      dimension.playSound("random.flaming_skull.explode_impact", location, { volume: 2 });
    });
  }
});

// BP/src/entities/CommandedWitherHead.ts
import { system as system20, Player as Player12, GameMode as GameMode11 } from "@minecraft/server";
function distance4(v1, v2) {
  return Math.sqrt((v1.x - v2.x) ** 2 + (v1.y - v2.y) ** 2 + (v1.z - v2.z) ** 2);
}
function isValidSurvivalPlayer(player) {
  try {
    const gm = player.getGameMode();
    return gm !== GameMode11.Creative && gm !== GameMode11.Spectator;
  } catch {
    return false;
  }
}
function wrapDegrees3(degrees) {
  let wrapped = degrees % 360;
  if (wrapped >= 180) wrapped -= 360;
  if (wrapped < -180) wrapped += 360;
  return wrapped;
}
function rotLerp(current, target2, maxChange) {
  let diff = wrapDegrees3(target2 - current);
  if (diff < -maxChange) diff = -maxChange;
  if (diff > maxChange) diff = maxChange;
  return current + diff;
}
var rotationStates2 = /* @__PURE__ */ new Map();
system20.runInterval(() => {
  const processedHeads = /* @__PURE__ */ new Set();
  for (const dimension of dimensions) {
    let heads;
    try {
      heads = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":commanded_wither_head" });
    } catch {
      continue;
    }
    for (const head of heads) {
      if (!head.isValid) continue;
      processedHeads.add(head.id);
      const ridingComp = head.getComponent("riding");
      const parent = ridingComp?.entityRidingOn;
      if (!parent || !parent.isValid) continue;
      const parentYaw = parent.getRotation().y;
      const headVariant = head.getComponent("variant")?.value ?? 0;
      const rideable = parent.getComponent("rideable");
      const riders = rideable?.getRiders() || [];
      const headIndex = riders.findIndex((r) => r.id === head.id);
      let state = rotationStates2.get(head.id);
      if (!state) {
        const rot = head.getRotation();
        state = {
          currentXRot: rot.x,
          currentYRot: rot.y,
          lerpXRot: rot.x,
          lerpYRot: rot.y,
          lerpXSteps: 0,
          lerpYSteps: 0
        };
        rotationStates2.set(head.id, state);
      }
      let target2 = void 0;
      const players = dimension.getPlayers();
      let closestDist = Infinity;
      let closestPlayer = void 0;
      for (const p of players) {
        if (!isValidSurvivalPlayer(p)) continue;
        const d = distance4(head.location, p.location);
        if (d < 8 && d < closestDist) {
          closestDist = d;
          closestPlayer = p;
        }
      }
      if (closestPlayer) {
        target2 = closestPlayer;
      } else {
        if (headVariant === 1 || headVariant === 2) {
          const parentTarget = parent.target;
          if (parentTarget && parentTarget.isValid) {
            target2 = parentTarget;
          }
        }
        if (!target2) {
          let nearby = [];
          try {
            nearby = dimension.getEntities({
              location: head.location,
              maxDistance: 64,
              excludeFamilies: ["wither_storm", "wither", "undead", "inanimate", "rocket"],
              excludeTypes: [
                WitherStormModConstants.MOD_ID + ":flaming_wither_skull",
                WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull",
                "minecraft:falling_block",
                "minecraft:boat",
                "minecraft:armor_stand",
                "minecraft:painting",
                "minecraft:tnt",
                "minecraft:salmon",
                "minecraft:cod",
                "minecraft:tropical_fish",
                "minecraft:squid",
                "minecraft:drowned",
                "minecraft:phantom",
                "minecraft:slime"
              ],
              closest: 9
            });
          } catch {
          }
          let closestMobDist = Infinity;
          for (const entity of nearby) {
            if (entity.id === head.id || entity.id === parent.id) continue;
            if (entity instanceof Player12 && !isValidSurvivalPlayer(entity)) continue;
            const dist = distance4(head.location, entity.location);
            if (dist < closestMobDist) {
              closestMobDist = dist;
              target2 = entity;
            }
          }
        }
      }
      let desiredYaw = parentYaw;
      let desiredPitch = 40;
      const currentRot = { x: state.currentXRot, y: state.currentYRot };
      let nextPitch = currentRot.x;
      let nextYaw = currentRot.y;
      if (target2 && target2.isValid) {
        const headLoc = head.getHeadLocation() || head.location;
        const targetLoc = target2.getHeadLocation() || target2.location;
        const deltaX = targetLoc.x - headLoc.x;
        const deltaY = targetLoc.y - headLoc.y;
        const deltaZ = targetLoc.z - headLoc.z;
        const d7 = Math.sqrt(deltaX * deltaX + deltaZ * deltaZ);
        desiredYaw = Math.atan2(deltaZ, deltaX) * (180 / Math.PI) - 90;
        desiredPitch = -Math.atan2(deltaY, d7) * (180 / Math.PI);
        state.lerpXRot = desiredPitch;
        state.lerpYRot = desiredYaw;
        state.lerpXSteps = 3;
        state.lerpYSteps = 3;
        state.nextTurnTime = void 0;
      } else {
        if (state.nextTurnTime === void 0) {
          state.nextTurnTime = system20.currentTick + 40 + Math.floor(Math.random() * 40);
        }
        if (state.lerpXSteps <= 0 && state.lerpYSteps <= 0 && system20.currentTick >= state.nextTurnTime) {
          const xRotDeg = -140 + Math.random() * 110;
          const xRot = xRotDeg * (Math.PI / 180);
          const randomYawOffset = -80 + Math.random() * 160;
          const yRot = (parentYaw + 90 + randomYawOffset) * (Math.PI / 180);
          const relX = Math.cos(yRot) * 30;
          const relY = Math.sin(xRot) * 30;
          const relZ = Math.sin(yRot) * 30;
          const d7 = Math.sqrt(relX * relX + relZ * relZ);
          const targetPitch = -Math.atan2(relY, d7) * (180 / Math.PI);
          const targetYaw = Math.atan2(relZ, relX) * (180 / Math.PI) - 90;
          state.lerpXRot = targetPitch;
          state.lerpYRot = targetYaw;
          state.lerpXSteps = 12;
          state.lerpYSteps = 12;
          state.nextTurnTime = system20.currentTick + 20 + Math.floor(Math.random() * 20);
        }
        let idleYaw = parentYaw;
        if (headIndex === 1) idleYaw = parentYaw - 30;
        else if (headIndex === 2) idleYaw = parentYaw + 30;
        desiredYaw = state.lerpYRot ?? idleYaw;
        desiredPitch = state.lerpXRot ?? 40;
      }
      if (state.lerpXSteps > 0) {
        const diff = wrapDegrees3(state.lerpXRot - currentRot.x);
        nextPitch = currentRot.x + diff / state.lerpXSteps;
        state.lerpXSteps -= 1;
      } else {
        nextPitch = rotLerp(currentRot.x, desiredPitch, 10);
      }
      if (state.lerpYSteps > 0) {
        const diff = wrapDegrees3(state.lerpYRot - currentRot.y);
        nextYaw = currentRot.y + diff / state.lerpYSteps;
        state.lerpYSteps -= 1;
      } else {
        let idleYaw = parentYaw;
        if (headIndex === 1) idleYaw = parentYaw - 30;
        else if (headIndex === 2) idleYaw = parentYaw + 30;
        nextYaw = rotLerp(currentRot.y, idleYaw, 10);
      }
      let relativeYaw = wrapDegrees3(nextYaw - parentYaw);
      relativeYaw = Math.max(-80, Math.min(80, relativeYaw));
      nextYaw = parentYaw + relativeYaw;
      nextPitch = Math.max(-80, Math.min(80, nextPitch));
      state.currentXRot = nextPitch;
      state.currentYRot = nextYaw;
      try {
        head.setRotation({ x: nextPitch, y: nextYaw });
      } catch {
      }
      if (headVariant === 2 && head.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) {
        continue;
      }
      let shootCooldown = getProperty(head, "shootCooldown") ?? 0;
      const variant = head.getComponent("variant")?.value ?? 0;
      if (shootCooldown > 0) {
        setProperty(head, "shootCooldown", shootCooldown - 1);
      } else if (target2 && target2.isValid) {
        const headLoc = head.getHeadLocation() || head.location;
        const viewDir = head.getViewDirection();
        const spawnLoc = {
          x: headLoc.x + viewDir.x * 1.5,
          y: headLoc.y + viewDir.y * 1.5,
          z: headLoc.z + viewDir.z * 1.5
        };
        const projType = headVariant === 3 ? WitherStormModConstants.MOD_ID + ":wither_skull" : WitherStormModConstants.MOD_ID + ":flaming_wither_skull";
        try {
          const projectile = dimension.spawnEntity(projType, spawnLoc);
          const projComp = projectile.getComponent("projectile");
          if (projComp) {
            projComp.owner = head;
            const speed2 = projType === WitherStormModConstants.MOD_ID + ":wither_skull" ? 1 : 0.85;
            projComp.shoot({
              x: viewDir.x * speed2,
              y: viewDir.y * speed2,
              z: viewDir.z * speed2
            });
          }
          if (projType === WitherStormModConstants.MOD_ID + ":wither_skull") {
            playSound(dimension, head.location, 60, "mob.wither.shoot", 1);
          } else {
            playSound(dimension, head.location, 70, "mob.commanded_wither.shoot", 0.9);
            if (variant == 2) head.playAnimation("animation.wither_storm_head.roar");
          }
        } catch (e) {
          console.warn(`Failed to spawn commanded wither head projectile: ${e}`);
        }
        const nextCooldown = headVariant === 3 ? rangeValue(40, 60) : rangeValue(80, 180);
        setProperty(head, "shootCooldown", nextCooldown);
      }
    }
  }
  for (const id of rotationStates2.keys()) {
    if (!processedHeads.has(id)) {
      rotationStates2.delete(id);
    }
  }
}, 1);

// BP/src/beam.ts
import { GameMode as GameMode12, Player as Player13 } from "@minecraft/server";

// BP/src/FallingBlock/manager.ts
import {
  world as world21,
  system as system22,
  BlockPermutation as BlockPermutation6,
  BlockVolume as BlockVolume4,
  EquipmentSlot as EquipmentSlot10
} from "@minecraft/server";

// BP/src/FallingBlock/fallingBlocks.ts
import { world as world20, ItemStack as ItemStack11 } from "@minecraft/server";
function dropFallingBlock(blockId, dimension, location) {
  if (!location) return;
  const centerLocation = { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 };
  if (world20.gameRules.doEntityDrops) dimension.spawnItem(new ItemStack11(blockId), centerLocation);
  dimension.spawnParticle(`${blockId}.break_particle`, centerLocation);
}
var FallingBlocks = {
  [WitherStormModConstants.MOD_ID + ":tainted_sand"]: {
    config: {
      type: "default",
      fallingSpeed: 0.15
    },
    onRemove: (dimension, location) => dropFallingBlock(WitherStormModConstants.MOD_ID + ":tainted_sand", dimension, location)
  }
};

// BP/src/FallingBlock/manager.ts
var lightBlockIds = Array.from({ length: 16 }, (_, i) => `minecraft:light_block_${i}`);
var FallingBlockUtils = class _FallingBlockUtils {
  // Stores falling block types for easy access
  static FallingBlockTypes = Object.keys(FallingBlocks);
  // Creates permutations of all FallingBlocks for easy access
  static FallingBlockPermutations;
  // Air Permutation
  static AirBlock;
  // The name of the states and properties used in layer blocks
  static LayerState = "falling_block:layers";
  static LayerProperty = "falling_block:layers";
  // These are the blocks that can be replaced by the falling blocks
  static ReplaceableBlocks = /* @__PURE__ */ new Set([
    "minecraft:air",
    "minecraft:structure_void",
    "minecraft:water",
    "minecraft:flowing_water",
    "minecraft:bubble_column",
    "minecraft:lava",
    "minecraft:flowing_lava",
    "minecraft:fire",
    "minecraft:soul_fire",
    "minecraft:vine",
    "minecraft:glow_lichen",
    "minecraft:deadbush",
    "minecraft:short_grass",
    "minecraft:tall_grass",
    "minecraft:fern",
    "minecraft:large_fern",
    "minecraft:seagrass",
    "minecraft:warped_roots",
    "minecraft:crimson_roots",
    "minecraft:nether_sprouts",
    ...lightBlockIds
  ]);
  // The Falling Blocks that are on top of these blocks will fall
  static PassableBlocks = /* @__PURE__ */ new Set([
    ..._FallingBlockUtils.ReplaceableBlocks,
    "minecraft:moss_carpet",
    "minecraft:pale_moss_carpet",
    "minecraft:pale_hanging_moss",
    "minecraft:acacia_sapling",
    "minecraft:bamboo_sapling",
    "minecraft:birch_sapling",
    "minecraft:cherry_sapling",
    "minecraft:dark_oak_sapling",
    "minecraft:jungle_sapling",
    "minecraft:mangrove_propagule",
    "minecraft:pale_oak_sapling",
    "minecraft:oak_sapling",
    "minecraft:spruce_sapling",
    "minecraft:kelp",
    "minecraft:sea_pickle",
    "minecraft:reeds",
    "minecraft:nether_wart",
    "minecraft:twisting_vines",
    "minecraft:warped_fungus",
    "minecraft:crimson_fungus",
    "minecraft:brown_mushroom",
    "minecraft:red_mushroom",
    WitherStormModConstants.MOD_ID + ":tainted_mushroom",
    "minecraft:small_dripleaf_block",
    "minecraft:snow_layer",
    "minecraft:cocoa",
    "minecraft:wheat",
    "minecraft:potatoes",
    "minecraft:carrots",
    "minecraft:beetroot",
    "minecraft:pumpkin_stem",
    "minecraft:melon_stem",
    "minecraft:pitcher_crop",
    "minecraft:torchflower_crop",
    "minecraft:sweet_berry_bush",
    "minecraft:brain_coral",
    "minecraft:brain_coral_fan",
    "minecraft:brain_coral_wall_fan",
    "minecraft:bubble_coral",
    "minecraft:bubble_coral_fan",
    "minecraft:bubble_coral_wall_fan",
    "minecraft:fire_coral",
    "minecraft:fire_coral_fan",
    "minecraft:fire_coral_wall_fan",
    "minecraft:horn_coral",
    "minecraft:horn_coral_fan",
    "minecraft:horn_coral_wall_fan",
    "minecraft:tube_coral",
    "minecraft:tube_coral_fan",
    "minecraft:tube_coral_wall_fan",
    "minecraft:dead_brain_coral",
    "minecraft:dead_brain_coral_fan",
    "minecraft:dead_brain_coral_wall_fan",
    "minecraft:dead_bubble_coral",
    "minecraft:dead_bubble_coral_fan",
    "minecraft:dead_bubble_coral_wall_fan",
    "minecraft:dead_fire_coral",
    "minecraft:dead_fire_coral_fan",
    "minecraft:dead_fire_coral_wall_fan",
    "minecraft:dead_horn_coral",
    "minecraft:dead_horn_coral_fan",
    "minecraft:dead_horn_coral_wall_fan",
    "minecraft:dead_tube_coral",
    "minecraft:dead_tube_coral_fan",
    "minecraft:dead_tube_coral_wall_fan",
    "minecraft:dandelion",
    "minecraft:poppy",
    "minecraft:blue_orchid",
    "minecraft:allium",
    "minecraft:azure_bluet",
    "minecraft:red_tulip",
    "minecraft:orange_tulip",
    "minecraft:white_tulip",
    "minecraft:pink_tulip",
    "minecraft:oxeye_daisy",
    "minecraft:cornflower",
    "minecraft:lily_of_the_valley",
    "minecraft:sunflower",
    "minecraft:lilac",
    "minecraft:rose_bush",
    "minecraft:peony",
    "minecraft:pitcher_plant",
    "minecraft:pink_petals",
    "minecraft:wither_rose",
    "minecraft:torchflower",
    "minecraft:open_eyeblossom",
    "minecraft:closed_eyeblossom"
  ]);
  // These entities can trigger falling blocks when spawning
  static TriggeringEntities = /* @__PURE__ */ new Set([
    "minecraft:tnt"
    /*, "minecraft:falling_block"*/
  ]);
  // Check if the block should fall
  static shouldFall(block, fb) {
    if (block.y <= block.dimension.heightRange.min) return false;
    const blockBelow = block.below();
    return blockBelow && (_FallingBlockUtils.PassableBlocks.has(blockBelow.typeId) || fb.config.type === "layers" && blockBelow.typeId === block.typeId && blockBelow.permutation.getState(_FallingBlockUtils.LayerState) < fb.config.maxLayers - 1);
  }
  // Check if the block is water
  static isWater(block) {
    return block && (block.typeId === "minecraft:water" || block.typeId === "minecraft:flowing_water");
  }
  // Resolves the permutation to be placed for the powder blocks
  static resolvePowderPermutation(permutation, solidBlock, isInWater = false) {
    return !solidBlock || !isInWater ? _FallingBlockUtils.FallingBlockPermutations[permutation] : solidBlock instanceof BlockPermutation6 ? solidBlock : BlockPermutation6.resolve(solidBlock);
  }
  // Custom component for placing powder blocks
  static PowderPlacement = { beforeOnPlayerPlace(data) {
    if (_FallingBlockUtils.isWater(data.block)) data.permutationToPlace = _FallingBlockUtils.resolvePowderPermutation(data.permutationToPlace.type.id, FallingBlocks[data.permutationToPlace.type.id]?.config?.solidBlock, true);
  } };
  // Custom component for placing layer blocks
  static LayerPlacement = {
    onPlayerInteract({ player, block }) {
      if (!player || !player.isValid) return;
      const equippableComp = player.getComponent("equippable");
      if (!equippableComp) return;
      const itemStack = equippableComp.getEquipment(EquipmentSlot10.Mainhand);
      if (itemStack?.typeId !== block.typeId) return;
      block.setPermutation(block.permutation.withState(_FallingBlockUtils.LayerState, block.permutation.getState(_FallingBlockUtils.LayerState) + 1));
      if (player.getGameMode() !== "Creative") {
        if (itemStack.amount <= 1) equippableComp.setEquipment(EquipmentSlot10.Mainhand, void 0);
        else {
          itemStack.amount--;
          equippableComp.setEquipment(EquipmentSlot10.Mainhand, itemStack);
        }
      }
    }
  };
  // Maps custom components with their respective identifiers
  static CustomComponents = {
    // "falling_block:powder_placement": FallingBlockUtils.PowderPlacement,
    // "falling_block:layer_placement": FallingBlockUtils.LayerPlacement
  };
};
var FallingBlockManager = class {
  // Pull the Falling Blocks stacked in sequence.
  pullAboveBlock(block) {
    if (block.y < block.dimension.heightRange.max) system22.runTimeout(() => this.startFalling(block.above()), 5);
  }
  // Handles the logic of causing the blocks to fall.
  startFalling(block) {
    const fb = FallingBlocks[block?.typeId];
    if (!fb || !FallingBlockUtils.shouldFall(block, fb)) return;
    const { typeId, permutation } = block;
    fb.onStartFalling?.(block.dimension, block.location);
    block.setPermutation(FallingBlockUtils.AirBlock);
    const fallingEntity = block.dimension.spawnEntity(`${typeId}.entity`, { x: block.x + 0.5, y: block.y, z: block.z + 0.5 });
    if (fallingEntity) {
      if (fb.config?.fallingSpeed) fallingEntity.applyImpulse({ x: 0, y: Math.min(1, -Math.abs(fb.config.fallingSpeed)), z: 0 });
      if (fb.config?.type === "layers") fallingEntity.setProperty(FallingBlockUtils.LayerProperty, permutation.getState(FallingBlockUtils.LayerState));
    }
    this.pullAboveBlock(block);
  }
  // Handles the logic of placing the blocks after falling.
  onGround(block, entity) {
    if (!block || !entity || !entity.isValid) return;
    const id = entity.typeId.replace(".entity", ""), fb = FallingBlocks[id];
    if (!fb) return;
    let permutationToPlace = null;
    const isReplaceable = FallingBlockUtils.ReplaceableBlocks.has(block.typeId), stackLayers = fb.config?.type === "layers" && block.typeId === id, action = !stackLayers && (fb.config?.destroyOnFall || !isReplaceable) ? "destroy" : fb.config?.type;
    switch (action) {
      case "destroy":
        break;
      case "powder":
        permutationToPlace = FallingBlockUtils.resolvePowderPermutation(id, fb.config?.solidBlock, entity.isInWater);
        break;
      case "layers": {
        const addLayers = 1 + entity.getProperty(FallingBlockUtils.LayerProperty);
        if (!stackLayers) {
          if (isReplaceable) permutationToPlace = FallingBlockUtils.FallingBlockPermutations[id].withState(FallingBlockUtils.LayerState, addLayers - 1);
          break;
        }
        const blockLayers = block.permutation.getState(FallingBlockUtils.LayerState) + addLayers;
        if (blockLayers < fb.config.maxLayers) {
          permutationToPlace = FallingBlockUtils.FallingBlockPermutations[id].withState(FallingBlockUtils.LayerState, blockLayers);
          break;
        }
        permutationToPlace = FallingBlockUtils.FallingBlockPermutations[id].withState(FallingBlockUtils.LayerState, fb.config.maxLayers - 1);
        if (block.y < block.dimension.heightRange.max) {
          const above = block.above();
          if (above) above.setPermutation(BlockPermutation6.resolve(id, { [FallingBlockUtils.LayerState]: blockLayers - fb.config.maxLayers }));
        }
        break;
      }
      default:
        permutationToPlace = FallingBlockUtils.FallingBlockPermutations[id];
        break;
    }
    entity.remove();
    if (permutationToPlace) {
      block.setPermutation(permutationToPlace);
      fb.onGround?.(block);
    } else fb.onRemove?.(block.dimension, block.location);
  }
};
var FBM = new FallingBlockManager();
function worldLoad() {
  FallingBlockUtils.FallingBlockPermutations = Object.fromEntries(Object.keys(FallingBlocks).map((id) => [id, BlockPermutation6.resolve(id)]));
  FallingBlockUtils.AirBlock = BlockPermutation6.resolve("minecraft:air");
}
world21.afterEvents.playerBreakBlock.subscribe(({ block }) => FBM.startFalling(block.dimension.getBlockFromRay(block.location, { x: 0, y: 1, z: 0 }, { maxDistance: 2 })?.block));
world21.afterEvents.playerPlaceBlock.subscribe(({ block }) => {
  FBM.startFalling(block);
}, { blockTypes: Object.keys(FallingBlocks) });
world21.afterEvents.explosion.subscribe((data) => {
  try {
    const impactedBlocks = data.getImpactedBlocks();
    for (let i = 0; i < impactedBlocks.length; i++) {
      const aboveBlock = impactedBlocks[i]?.above();
      if (FallingBlocks[aboveBlock?.typeId]) FBM.startFalling(aboveBlock);
    }
  } catch (error) {
  }
});
world21.afterEvents.pistonActivate.subscribe(async ({ piston, isExpanding }) => {
  if (!piston || !piston.isValid || !piston.block) return;
  const { block } = piston;
  if (block.typeId === "minecraft:piston" && !isExpanding) {
    const offset = { x: 0, y: 1, z: 0 };
    const facingDirection = block.permutation.getState("facing_direction");
    if (block.y === block.dimension.heightRange.max) return;
    switch (facingDirection) {
      case 0:
        offset.y = 0;
        break;
      case 1:
        if (block.y + 1 < block.dimension.heightRange.max) offset.y = 2;
        break;
      case 2:
        offset.z = 1;
        break;
      case 3:
        offset.z = -1;
        break;
      case 4:
        offset.x = 1;
        break;
      case 5:
        offset.x = -1;
        break;
      default:
        break;
    }
    if (offset.y) {
      const targetBlock = block.offset(offset);
      if (targetBlock) FBM.startFalling(targetBlock);
    }
    return;
  }
  const fallingBlockLocations = block.dimension.getBlocks(new BlockVolume4(
    { x: block.x - 13, y: block.y - 13, z: block.z - 13 },
    { x: block.x + 13, y: block.y + 13, z: block.z + 13 }
  ), { includeTypes: ["minecraft:moving_block"] })?.getBlockLocationIterator();
  await system22.waitTicks(2);
  if (!piston || !piston.isValid || !piston.block) return;
  if (fallingBlockLocations) {
    for (const location of fallingBlockLocations) {
      const targetBlock = block.dimension.getBlock(location);
      if (targetBlock) FBM.startFalling(targetBlock);
    }
  }
});
system22.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity }) => {
  try {
    if (id === "falling_block:is_on_ground") {
      if (!sourceEntity || !sourceEntity.isValid) return;
      const sourceEntityDimension = sourceEntity.dimension;
      const sourceEntityLocation = sourceEntity.location;
      if (sourceEntityLocation.y < sourceEntityDimension.heightRange.min || sourceEntityLocation.y > sourceEntityDimension.heightRange.max) sourceEntity.remove();
      else {
        const targetBlock = sourceEntityDimension.getBlock(sourceEntityLocation);
        if (targetBlock) FBM.onGround(targetBlock, sourceEntity);
      }
    }
  } catch {
  }
});
system22.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
  for (const [id, comp] of Object.entries(FallingBlockUtils.CustomComponents)) blockComponentRegistry.registerCustomComponent(id, comp);
});

// BP/src/platform.ts
import { BlockVolume as BlockVolume5, StructureRotation } from "@minecraft/server";
var platforms = [
  "",
  //first normal platform
  "desert_",
  "forest_",
  "jungle_",
  "order_temple_",
  "savanna_",
  "snowy_",
  "taiga_"
];
var platformBiomes = {
  "desert_": ["minecraft:desert", "minecraft:desert_hills", "minecraft:desert_mutated"],
  "forest_": [
    "minecraft:forest",
    "minecraft:forest_hills",
    "minecraft:flower_forest",
    "minecraft:birch_forest",
    "minecraft:birch_forest_hills",
    "minecraft:birch_forest_hills_mutated"
  ],
  "jungle_": [
    "minecraft:jungle",
    "minecraft:jungle_hills",
    "minecraft:jungle_mutated",
    "minecraft:jungle_edge",
    "minecraft:jungle_edge_mutated",
    "minecraft:bamboo_jungle",
    "minecraft:bamboo_jungle_hills"
  ],
  "order_temple_": ["minecraft:roofed_forest", "minecraft:roofed_forest_mutated"],
  "savanna_": [
    "minecraft:savanna",
    "minecraft:savanna_plateau",
    "minecraft:savanna_mutated",
    "minecraft:savanna_plateau_mutated",
    "minecraft:mesa",
    "minecraft:mesa_plateau_stone",
    "minecraft:mesa_plateau_stone_mutated",
    "minecraft:mesa_plateau",
    "minecraft:mesa_plateau_mutated",
    "minecraft:mesa_bryce"
  ],
  "snowy_": ["minecraft:ice_plains", "minecraft:ice_mountains", "minecraft:ice_plains_spikes", "minecraft:cold_beach", "minecraft:cold_taiga", "minecraft:cold_taiga_hills", "minecraft:cold_taiga_mutated", "minecraft:snowy_slopes"],
  "taiga_": [
    "minecraft:taiga",
    "minecraft:taiga_hills",
    "minecraft:taiga_mutated",
    "minecraft:cold_taiga",
    "minecraft:cold_taiga_hills",
    "minecraft:cold_taiga_mutated",
    "minecraft:mega_taiga",
    "minecraft:mega_taiga_hills",
    "minecraft:redwood_taiga_mutated",
    "minecraft:redwood_taiga_hills_mutated"
  ],
  "": [
    "minecraft:ocean",
    "minecraft:deep_ocean",
    "minecraft:cold_ocean",
    "minecraft:deep_cold_ocean",
    "minecraft:lukewarm_ocean",
    "minecraft:deep_lukewarm_ocean",
    "minecraft:warm_ocean",
    "minecraft:deep_warm_ocean",
    "minecraft:river",
    "minecraft:beach",
    "minecraft:stone_beach",
    "minecraft:plains",
    "minecraft:sunflower_plains",
    "minecraft:cherry_grove"
  ]
};
var platformSizes = {
  "": { x: -15, y: 0, z: -13 },
  "desert_": { x: -15, y: 0, z: -13 },
  "forest_": { x: -23, y: 0, z: -21 },
  "jungle_": { x: -15, y: 0, z: -13 },
  "order_temple_": { x: -22, y: 0, z: -23 },
  "ruins_": { x: -20, y: 0, z: -20 },
  "savanna_": { x: -15, y: 0, z: -13 },
  "snowy_": { x: -15, y: 0, z: -13 },
  "taiga_": { x: -16, y: 0, z: -13 }
};
async function setSpawnPlatform(world23, system27, dimension) {
  if (getProperty(world23, WitherStormModConstants.MOD_ID + ":spawned_platform")) return;
  const chance = Math.random() < 0.3;
  const zeroPoint = { x: 0, y: -64, z: 0 };
  await awaitChunkLoad(dimension, zeroPoint);
  setProperty(world23, WitherStormModConstants.MOD_ID + ":spawned_platform", true);
  const topBlock = dimension.getTopmostBlock(zeroPoint);
  const topBlockAbove = topBlock ? topBlock.above() : void 0;
  const ifWater = topBlock && topBlockAbove ? topBlockAbove.isLiquid : false;
  const topLoc = topBlock ? topBlock.location.y : -64;
  zeroPoint.y = topLoc;
  const platLocY = Math.max(ifWater ? 62 : -64, topLoc);
  for (const platform of platforms) {
    const containBiome = dimension.containsBiomes(new BlockVolume5(zeroPoint, zeroPoint), { includeBiomes: platformBiomes[platform] }, true);
    let p = chance && platform === "forest_" ? "ruins_" : platform;
    if (!containBiome) p = "";
    const id = `${p}storm_spawn_platform`;
    const size = { ...platformSizes[p] };
    for (const key in size) {
      const k = key;
      if (k === "y") {
        size[k] = platLocY;
        continue;
      }
      size[k] /= 2;
    }
    world23.structureManager.place(`mystructure:${id}`, dimension, size, { rotation: StructureRotation.Rotate180 });
    break;
  }
}

// BP/src/systems/ClusterAbsorbSystem.ts
import { system as system23 } from "@minecraft/server";
system23.runInterval(() => {
  dimensions.forEach((dimension) => {
    const segments = dimension.getEntities({ type: "minecraft:ender_dragon" }).filter((s) => s.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head" && getProperty(s, "isSevered") == true && (getProperty(s, "head_pos") == 1 || getProperty(s, "head_pos") == 2));
    const witherStorms = [
      ...segments,
      ...dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":wither_storm" }).filter((s) => !s.getProperty(WitherStormModConstants.MOD_ID + ":invulnerable")),
      ...dimension.getEntities({ type: "minecraft:ender_dragon" }).filter((s) => s.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm" && !s.getProperty(WitherStormModConstants.MOD_ID + ":death") && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead"))
    ];
    const witherStorm = witherStorms[0];
    witherStorms.forEach((storm) => {
      if (!storm.isValid) return;
      const markVariant = storm.getComponent("mark_variant")?.value ?? 0;
      const phase = markVariantToPhase(storm.typeId, markVariant);
      let spawnerTicks = storm.getDynamicProperty(WitherStormModConstants.MOD_ID + ":cluster_spawn_ticks") ?? 0;
      spawnerTicks++;
      const consumed = storm.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects") ?? 0;
      let interval = 80;
      if (phase < 4) {
        interval = 60 - Math.round(consumed * 375e-5);
        if (interval < 20) interval = 20;
        if (interval > 60) interval = 60;
      }
      if (spawnerTicks >= interval) {
        let count = 0;
        const phaseFloor = Math.floor(phase);
        if (phaseFloor >= 4 || storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head") count = 1;
        if (phaseFloor >= 6) count = Math.floor(rangeValue(1, 4));
        if (phaseFloor == 3) count = 12;
        if (phaseFloor < 3) count = 3;
        if (count > 0) {
          let radius = 12;
          if (phase < 4 && storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") !== "head") {
            radius = 12 + Math.round(consumed * 445e-5);
            if (radius < 12) radius = 12;
            if (radius > 80) radius = 80;
          } else {
            radius = storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head" ? 40 : 75;
          }
          for (let i = 0; i < count; i++) {
            let variant = 0;
            if (phaseFloor > 5 || storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head") {
              variant = 7;
            } else if (phaseFloor == 5) {
              variant = Math.floor(rangeValue(5, 6));
            } else if (phaseFloor == 4) {
              variant = 5;
            }
            const r = Math.random() * radius;
            const theta = Math.random() * 4 * Math.PI;
            const x = storm.location.x + r * Math.cos(theta);
            const z = storm.location.z + r * Math.sin(theta);
            try {
              const topmostBlock = dimension.getTopmostBlock({ x, z });
              if (topmostBlock) {
                const spawnLoc = topmostBlock.location;
                const spawnPos = alignToMiddle(offsetLocation(spawnLoc, 0, 2, 0));
                dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":block_cluster", spawnPos, {
                  spawnEvent: WitherStormModConstants.MOD_ID + `:auto_cluster${variant}`
                });
              }
            } catch (e) {
            }
          }
        }
        spawnerTicks = 0;
      }
      storm.setDynamicProperty(WitherStormModConstants.MOD_ID + ":cluster_spawn_ticks", spawnerTicks);
    });
    const skies = dimension.getEntities({ families: ["dark_sky"] });
    const clusters = [
      ...dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":block_cluster" }),
      ...dimension.getEntities({ type: "minecraft:item" }),
      ...dimension.getEntities({ type: "minecraft:slime" }).filter((s) => s.getComponent("variant")?.value == 1)
    ];
    clusters.forEach((entity) => {
      const allStormsAndSkies = [
        ...!entity.hasTag("auto_cluster") ? segments : [],
        ...witherStorm && witherStorm.typeId == WitherStormModConstants.MOD_ID + ":wither_storm" ? [witherStorm] : [],
        ...skies
      ];
      if (allStormsAndSkies.length === 0) return;
      if (!entity || !entity.isValid) return;
      const eLoc = entity.location;
      let closestStormOrSky;
      let closestDist = Infinity;
      for (const s of allStormsAndSkies) {
        if (!s.isValid) continue;
        if (s.typeId === WitherStormModConstants.MOD_ID + ":wither_storm" && s.getProperty(WitherStormModConstants.MOD_ID + ":invulnerable")) continue;
        const dist = vectorLibrary.distance(eLoc, s.location);
        if (dist < closestDist) {
          closestDist = dist;
          closestStormOrSky = s;
        }
      }
      if (entity.hasTag("non_absorb") && dimension.getEntities({ families: ["wither_storm_head"] }).filter((s) => s.id == entity.getDynamicProperty("headId")).length == 0) {
        entity.removeTag("non_absorb");
      }
      const storm = closestStormOrSky;
      if (!storm) return;
      if (entity.typeId === "minecraft:item") {
        const item = entity.getComponent("item")?.itemStack;
        if (item?.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool") || !item) return;
        const distance6 = storm.typeId === WitherStormModConstants.MOD_ID + ":wither_storm" ? 10 : item.typeId == "minecraft:kelp" ? 140 : 76;
        if (item.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool") || getNearestEntity(entity, storm) > distance6) return;
      }
      if (entity.typeId === "minecraft:slime") {
        const distance6 = storm.typeId === WitherStormModConstants.MOD_ID + ":wither_storm" ? 0 : 196;
        if (getNearestEntity(entity, storm) > distance6) return;
      }
      if (!entity.isValid) {
        entityMap.delete(entity);
        return;
      }
      if (!entityMap.has(entity))
        entityMap.set(entity, storm);
      const nearbyStorm = entityMap.get(entity);
      if (!nearbyStorm?.isValid) {
        entityMap.delete(entity);
        return;
      }
      if (!nearbyStorm.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) entity.removeTag("absorbed_cluster");
      const variant = entity.getComponent("mark_variant")?.value ?? 0;
      let distance5 = 1;
      let step = 0.7;
      let spiralStrength = -(step / 2) / (variant + 1);
      if (nearbyStorm.typeId.endsWith("sky") || !entity.hasTag("auto_cluster") && nearbyStorm.typeId.endsWith("dragon")) {
        const baseStep = (7 - variant) / 6;
        const isHalf = !entity.getProperty(WitherStormModConstants.MOD_ID + ":half1") && entity.getProperty(WitherStormModConstants.MOD_ID + ":half2");
        let bonus = (isHalf ? 0.435 : 0.535) + (nearbyStorm.hasTag("dark_sky") || nearbyStorm.typeId.endsWith("dragon") ? 0.2 : 0);
        step = baseStep + bonus;
        spiralStrength = variant == 0 && entity.hasTag("auto_cluster") ? -(step * 3.3) : -(step * 0.7);
        distance5 = 5;
      }
      if (nearbyStorm.hasComponent("is_charged")) {
        step *= 2.2;
        spiralStrength = -(step / 2.2);
      }
      if (!entity.hasTag("wait") && !entity.hasTag("wait_short") && !entity.hasTag("falling") && !entity.hasTag("non_absorb")) {
        spiralPull(entity, nearbyStorm, step, spiralStrength);
      }
      const nearEntity = getNearestEntity(nearbyStorm, entity);
      if (nearEntity <= distance5) {
        if (witherStorm) {
          const currentConsumed = witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects");
          let added = 1;
          if (entity.typeId === WitherStormModConstants.MOD_ID + ":block_cluster") {
            const clusterSizes = [1, 10, 20, 30, 50, 80, 100, 125];
            added = clusterSizes[variant] ?? 30;
            if (nearbyStorm.typeId.endsWith("sky")) {
              added = Math.round(added * 1.5);
            }
          } else {
            added = nearbyStorm.typeId.endsWith("sky") ? 10 * (variant === 0 ? 1 : variant) : variant === 0 ? 1 : variant * 5;
          }
          const consumedObjects = currentConsumed + added;
          witherStorm.setProperty(WitherStormModConstants.MOD_ID + ":consumed_objects", consumedObjects);
          checkPhaseTriggers(witherStorm, consumedObjects);
        }
        try {
          if (entity.isValid) {
            entity.remove();
          }
        } catch {
          try {
            entity.kill();
          } catch {
          }
        }
      }
    });
  });
});

// BP/src/systems/SpreadSystem.ts
import { system as system24 } from "@minecraft/server";
system24.afterEvents.scriptEventReceive.subscribe((event) => {
  const entity = event.sourceEntity;
  if (!entity || !entity.isValid) return;
  const dimension = entity.dimension;
  const origin = entity.location;
  if (event.id == WitherStormModConstants.MOD_ID + ":spread") {
    const spreadType = event.message.trim();
    if (!entity || !entity.isValid) return;
    const MAX_ATTEMPTS = 125;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const distance5 = Math.floor(rangeValue(1, spreadType == "beam" ? 5 : spreadType == "commanded" ? 28 : 80));
      const angle = Math.random() * Math.PI * 2;
      const x = Math.floor(origin.x + Math.cos(angle) * distance5);
      const z = Math.floor(origin.z + Math.sin(angle) * distance5);
      const startY = Math.floor(origin.y + 20);
      const minY = Math.floor(origin.y - 40);
      if (!dimension.isChunkLoaded({ x, y: startY, z })) continue;
      for (let y = startY; y >= minY; y--) {
        const ground = dimension.getBlock({ x, y, z });
        const feet = dimension.getBlock({ x, y: y + 1, z });
        const head = dimension.getBlock({ x, y: y + 2, z });
        if (!ground || !feet || !head) continue;
        if (!ground.isAir && !ground.isLiquid && ground.typeId != "minecraft:kelp") {
          if (entity.isValid) {
            entity.teleport({
              x: x + 0.5,
              y: y + 2,
              z: z + 0.5
            });
          }
          return;
        }
      }
    }
  }
});

// BP/src/systems/WitherSicknessSystem.ts
import { system as system25 } from "@minecraft/server";
system25.runInterval(() => {
  dimensions.forEach((dimension) => {
    const entities = [
      ...dimension.getPlayers(),
      ...dimension.getEntities({ families: ["mob"] })
    ];
    entities.forEach((entity) => {
      if (!entity.isValid) return;
      const id = entity.typeId === "minecraft:player" ? "charged" : "stunned";
      if (entity.typeId == WitherStormModConstants.MOD_ID + ":withered_symbiont") return;
      if (entity.hasComponent(`minecraft:is_${id}`)) {
        const { dimension: dim, location } = entity;
        const aabb = entity.getAABB().extent;
        for (const key of ["x", "y", "z"]) {
          location[key] += Math.random() * aabb[key];
        }
        try {
          dim.spawnParticle(WitherStormModConstants.MOD_ID + ":wither_sickness", location);
        } catch (error) {
        }
      }
    });
  });
}, 2);

// BP/src/systems/SymbiontShieldDisable.ts
import { EquipmentSlot as EquipmentSlot11, Player as Player15 } from "@minecraft/server";
function disableShield(data) {
  const { damagingEntity, hitEntity } = data;
  if (damagingEntity.typeId !== WitherStormModConstants.MOD_ID + ":withered_symbiont" || !(hitEntity instanceof Player15) || !hitEntity.isSneaking) return;
  const equip = hitEntity.getComponent("equippable");
  const slots = [equip.getEquipment(EquipmentSlot11.Mainhand), equip.getEquipment(EquipmentSlot11.Offhand)];
  for (const slot of slots) {
    if (slot?.typeId === "minecraft:shield") {
      slot.getComponent("cooldown").startCooldown(hitEntity);
      hitEntity.playSound("random.break");
      break;
    }
  }
}

// BP/src/WitherStormMod.ts
var { beforeEvents: wBeforeEvents, afterEvents: wAfterEvents } = world22;
var { beforeEvents: sBeforeEvents } = system26;
var dimensionTypes = DimensionTypes.getAll();
var WitherStormMod = class _WitherStormMod extends WitherStormModConstants {
  constructor() {
    super();
    this.registerEvents();
  }
  registerEvents() {
    wAfterEvents.worldLoad.subscribe(() => this.onWorldLoad());
    sBeforeEvents.startup.subscribe((data) => this.onStartup(data));
    wAfterEvents.itemCompleteUse.subscribe((data) => this.onItemCompleteUse(data));
    wAfterEvents.projectileHitBlock.subscribe((data) => this.onProjectileHitBlock(data));
    wAfterEvents.playerInventoryItemChange.subscribe((data) => this.onPlayerInventoryItemChange(data));
    wAfterEvents.entityHitEntity.subscribe((data) => disableShield(data));
    wAfterEvents.playerSpawn.subscribe((data) => this.onPlayerSpawn(data));
    wAfterEvents.playerGameModeChange.subscribe((data) => this.onPlayerGameModeChange(data));
    wAfterEvents.playerDimensionChange.subscribe((data) => this.onPlayerDimensionChange(data));
    wBeforeEvents.playerLeave.subscribe((data) => this.onPlayerLeave(data));
    wBeforeEvents.playerPlaceBlock.subscribe((data) => this.onBeforePlaceBlock(data));
  }
  onWorldLoad() {
    worldLoad();
    new WitherStormModConfig();
    const allDims = dimensionTypes.map((dim) => world22.getDimension(dim.typeId));
    dimensions.push(...allDims, world22.getDimension(`${WitherStormModConstants.MOD_ID}:bowels`));
    setSpawnPlatform(world22, system26, world22.getDimension("minecraft:overworld"));
  }
  onStartup({ dimensionRegistry, customCommandRegistry, blockComponentRegistry, itemComponentRegistry }) {
    dimensionRegistry.registerCustomDimension(`${WitherStormModConstants.MOD_ID}:bowels`);
    registerSlab(blockComponentRegistry);
    registerTorch(blockComponentRegistry);
    registerFormidibomb(blockComponentRegistry);
    registerTnt(blockComponentRegistry);
    registerTrapdoor(blockComponentRegistry);
    registerFenceGate(blockComponentRegistry);
    registerBlockConnection(blockComponentRegistry);
    registerDoor(blockComponentRegistry);
    registerPressurePlate(blockComponentRegistry);
    registerButton(blockComponentRegistry);
    registerEyeOfTheStormComponents(itemComponentRegistry);
    this.registerCommands(customCommandRegistry);
  }
  registerCommands(registry) {
    registry.registerEnum(`${WitherStormModConstants.MOD_ID}:evolve;get;set`, ["evolve", "get", "set"]);
    registry.registerCommand({
      cheatsRequired: false,
      name: `${WitherStormModConstants.MOD_ID}:config`,
      description: "Opens the configuration menu - BETA: more features coming soon",
      permissionLevel: CommandPermissionLevel.Admin
    }, ({ sourceEntity }) => {
      if (!(sourceEntity instanceof Player16)) {
        return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" };
      }
      system26.run(() => configFunctions(sourceEntity));
      return { status: CustomCommandStatus.Success };
    });
    registry.registerCommand({
      cheatsRequired: true,
      name: `${WitherStormModConstants.MOD_ID}:phase`,
      description: "Set's Wither Storm's phase - BETA: more features coming soon",
      permissionLevel: CommandPermissionLevel.Admin,
      mandatoryParameters: [
        { type: CustomCommandParamType.Enum, name: `${WitherStormModConstants.MOD_ID}:evolve;get;set` },
        { type: CustomCommandParamType.EntitySelector, name: "target" }
      ],
      optionalParameters: [
        { type: CustomCommandParamType.Float, name: "phase" }
      ]
    }, ({ sourceEntity }, enums, targets2, phase) => {
      const checkStorm = (entity) => {
        return entity.typeId === `${WitherStormModConstants.MOD_ID}:wither_storm` || entity.typeId === "minecraft:ender_dragon" && entity.getProperty(`${WitherStormModConstants.MOD_ID}:dragon_or_storm`) === "storm";
      };
      if ((isNaN(phase) || !phase) && enums == "set") {
        return { status: CustomCommandStatus.Failure, message: "Incorrect argument for command\nMissing parameters: [phase: float]" };
      }
      if (!(sourceEntity instanceof Player16)) {
        return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" };
      }
      if (targets2.every((entity) => !checkStorm(entity))) {
        return { status: CustomCommandStatus.Failure, message: "Entity argument must be a Wither Storm" };
      }
      let notStorm = "";
      if (enums === "set") {
        const phases = [
          [1, 0],
          [1.1, 1],
          [1.2, 1.1],
          [2, 1.2],
          [2.1, 2],
          [3, 2.1],
          [3.1, 3],
          [3.2, 3.1],
          [4, 3.2],
          [4.5, 4],
          [5, 4.5],
          [5.25, 5],
          [5.5, 5.25],
          [6, 5.5],
          [6.5, 6],
          [7, 6.5],
          [7.5, 7]
        ];
        const phaseValue = phases.find(([limit]) => phase < limit)?.[1] ?? 7.5;
        targets2.forEach((entity) => {
          if (!checkStorm(entity)) {
            const { typeId } = entity;
            if (typeId.includes("head") || notStorm.includes(typeId)) return;
            notStorm += `${typeId}, `;
            return;
          }
          system26.run(() => {
            if (entity.isValid) entity.triggerEvent(`phase${phaseValue}`);
          });
        });
        return {
          status: CustomCommandStatus.Success,
          message: `Set phase ${phaseValue} for Wither Storm${notStorm ? `
\xA7cUnable to set phase for ${notStorm.slice(0, -2)}. Entity argument must be a Wither Storm` : ""}`
        };
      }
      if (enums === "get") {
        let phaseNum;
        targets2.forEach((entity) => {
          if (!checkStorm(entity)) {
            const { typeId } = entity;
            if (typeId.includes("head") || notStorm.includes(typeId)) return;
            notStorm += `${typeId}, `;
            return;
          }
          const markVar = entity.getComponent("mark_variant")?.value;
          phaseNum = markVariantToPhase(entity.typeId, markVar);
        });
        if (phase) {
          return {
            status: CustomCommandStatus.Failure,
            message: `Incorrect argument for command
se get @w ${phase}<--[HERE]`
          };
        }
        if (phaseNum === void 0) {
          return {
            status: CustomCommandStatus.Failure,
            message: "No valid Wither Storm was found."
          };
        }
        return {
          status: CustomCommandStatus.Success,
          message: `The selected Wither Storm is at phase ${phaseNum}`
        };
      }
      return { status: CustomCommandStatus.Failure };
    });
    registry.registerCommand({
      cheatsRequired: true,
      name: `${WitherStormModConstants.MOD_ID}:bowels`,
      description: "Teleport player to the bowels of a selected Wither Storm",
      permissionLevel: CommandPermissionLevel.Admin
    }, ({ sourceEntity }) => {
      if (!(sourceEntity instanceof Player16)) {
        return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" };
      }
      const inBowels = sourceEntity.dimension.id === `${WitherStormModConstants.MOD_ID}:bowels`;
      const spawnLoc = { x: 0.5, y: inBowels ? 60 : 10, z: 0.5 };
      const dimension = world22.getDimension(inBowels ? "minecraft:overworld" : `${WitherStormModConstants.MOD_ID}:bowels`);
      system26.run(() => {
        if (sourceEntity.isValid) sourceEntity.teleport(spawnLoc, { dimension });
      });
      return { status: CustomCommandStatus.Success };
    });
    registry.registerCommand({
      cheatsRequired: true,
      name: `${WitherStormModConstants.MOD_ID}:sickness`,
      description: "Contracts a selected player with Wither Sickness",
      permissionLevel: CommandPermissionLevel.Admin,
      mandatoryParameters: [
        { type: CustomCommandParamType.PlayerSelector, name: "target" },
        { type: CustomCommandParamType.Integer, name: "amplifier" }
      ]
    }, ({ sourceEntity }, targets2, amplifier) => {
      if (!(sourceEntity instanceof Player16))
        return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" };
      if (amplifier > 255)
        return {
          status: CustomCommandStatus.Failure,
          message: `The number you have entered (${amplifier}) is too big. it must be at most 255`
        };
      if (amplifier < 1)
        return {
          status: CustomCommandStatus.Failure,
          message: `The number you have entered (${amplifier}) is too small. it must be at least 1`
        };
      targets2.forEach((entity) => system26.run(() => {
        sourceEntity.triggerEvent("sickness");
        setProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":sickness_amplifier", amplifier);
        scriptevent(entity, WitherStormModConstants.MOD_ID + ":sickness", "infact");
      }));
      return {
        status: CustomCommandStatus.Success,
        message: `Applied sickness to ${targets2.length} entities`
      };
    });
    registry.registerCommand({
      cheatsRequired: true,
      name: WitherStormModConstants.MOD_ID + ":explode",
      description: "no description yet",
      permissionLevel: CommandPermissionLevel.Admin,
      mandatoryParameters: [
        { type: CustomCommandParamType.EntitySelector, name: "target" }
      ]
    }, ({ sourceEntity }, targets2) => {
      const checkStorm = (entity) => {
        return entity.typeId === "minecraft:ender_dragon" && entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm";
      };
      if (!(sourceEntity instanceof Player16)) {
        return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" };
      }
      if (targets2.every((entity) => !checkStorm(entity))) {
        return { status: CustomCommandStatus.Failure, message: "Entity argument must be a Wither Storm" };
      }
      let notStorm = "";
      targets2.forEach((entity) => {
        if (!checkStorm(entity)) {
          const { typeId } = entity;
          if (typeId.includes("head") || notStorm.includes(typeId)) return;
          notStorm += `${typeId}, `;
          return;
        }
        system26.run(() => {
          if (entity.isValid) entity.triggerEvent("playing_dead");
        });
      });
      return {
        status: CustomCommandStatus.Success
        // message here
      };
    });
    registry.registerCommand({
      cheatsRequired: true,
      name: WitherStormModConstants.MOD_ID + ":revive",
      description: "no description yet",
      permissionLevel: CommandPermissionLevel.Admin,
      mandatoryParameters: [
        { type: CustomCommandParamType.EntitySelector, name: "target" }
      ]
    }, ({ sourceEntity }, targets2) => {
      const checkStorm = (entity) => {
        return entity.typeId === "minecraft:ender_dragon" && entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm";
      };
      if (!(sourceEntity instanceof Player16)) {
        return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player" };
      }
      if (targets2.every((entity) => !checkStorm(entity))) {
        return { status: CustomCommandStatus.Failure, message: "Entity argument must be a Wither Storm" };
      }
      let notStorm = "";
      targets2.forEach((entity) => {
        if (!checkStorm(entity)) {
          const { typeId } = entity;
          if (typeId.includes("head") || notStorm.includes(typeId)) return;
          notStorm += `${typeId}, `;
          return;
        }
        system26.run(() => {
          if (entity.isValid) entity.triggerEvent("rise");
        });
      });
      return {
        status: CustomCommandStatus.Success
        // message here
      };
    });
    registry.registerCommand({
      cheatsRequired: true,
      name: `${WitherStormModConstants.MOD_ID}:stormdist`,
      description: "Developer Exclusive: Test command for fixStormDistance function",
      permissionLevel: CommandPermissionLevel.Admin
    }, ({ sourceEntity }) => {
      if (!(sourceEntity instanceof Player16)) {
        return { status: CustomCommandStatus.Failure, message: "This command can only be executed by a player." };
      }
      system26.run(() => {
        if (sourceEntity.isValid) fixStormDistance(sourceEntity, sourceEntity.dimension);
      });
      return { status: CustomCommandStatus.Success };
    });
  }
  onItemCompleteUse({ source, itemStack }) {
    if (!itemStack) return;
    if (itemStack.typeId === "minecraft:chorus_fruit" && source.hasTag("strangle")) {
      resetStrangle(source);
    }
  }
  onProjectileHitBlock({ source, projectile }) {
    if (source instanceof Player16 && source.hasTag("strangle") && projectile?.isValid && projectile.typeId === "minecraft:ender_pearl") {
      resetStrangle(source);
    }
  }
  onPlayerInventoryItemChange({ itemStack, player, slot }) {
    if (!itemStack) return;
    const { typeId, amount } = itemStack;
    if (typeId !== "minecraft:ender_pearl") return;
    const container = player.getComponent("inventory")?.container;
    if (!container) return;
    container.setItem(slot, new ItemStack12(typeId.replace("minecraft", WitherStormModConstants.MOD_ID), amount));
  }
  onPlayerSpawn({ initialSpawn, player }) {
    const mode = player.getGameMode();
    player.inputPermissions.setPermissionCategory(2, true);
    if (mode === GameMode13.Creative || mode === GameMode13.Spectator)
      player.setProperty("minecraft:is_creative_or_spectator", true);
    else
      player.resetProperty("minecraft:is_creative_or_spectator");
    if (!initialSpawn) {
      setProperty(player, "sicknessTime", "pending");
      player.triggerEvent("sickness_remove");
      player.getComponent("health").resetToMaxValue;
      system26.runTimeout(() => setProperty(player, "sicknessTime", void 0), 20);
    } else {
      player.clearDynamicProperties();
      player.removeTag("follow");
      player.resetProperty(`${WitherStormModConstants.MOD_ID}:is_beamed`);
      if (world22.getAllPlayers().length === 1) {
        dimensions.forEach((dimension) => {
          const storms = dimension.getEntities({ families: ["wither_storm"] });
          if (!storms[0]) return;
          storms.forEach((entity) => {
            const id = entity.typeId;
            if (id === "minecraft:ender_dragon") {
              entity.triggerEvent("rejoined");
            } else if (id.endsWith("sky") || id.includes("command_block")) {
              entity.triggerEvent("despawn");
            }
          });
        });
      }
      system26.runTimeout(() => fixStormDistance(player, player.dimension), 2);
    }
  }
  onPlayerGameModeChange({ toGameMode, player }) {
    if (toGameMode === GameMode13.Creative || toGameMode === GameMode13.Spectator)
      player.setProperty("minecraft:is_creative_or_spectator", true);
    else
      player.resetProperty("minecraft:is_creative_or_spectator");
  }
  onPlayerDimensionChange({ player, fromDimension, toDimension }) {
    if (player?.isValid) {
      fixStormDistance(player, toDimension);
      setProperty(player, "fog", void 0);
      player.runCommand("fog @s pop stormfog");
    }
    if ([fromDimension, toDimension].some((dim) => dim.id === `${WitherStormModConstants.MOD_ID}:bowels`)) {
      player.stopSound("portal.travel");
      player.playSound("bowels.transport");
      if (toDimension.id === `${WitherStormModConstants.MOD_ID}:bowels`) {
        toDimension.setBlockType({ x: 0, y: 0, z: 0 }, "minecraft:command_block");
        player.runCommand(`fog @s push ${WitherStormModConstants.MOD_ID + ":bowels_fog"} stormfog`);
      }
    }
  }
  onPlayerLeave({ player }) {
    player.clearDynamicProperties();
    if (!player.hasTag("follow")) return;
    const leavingDimension = player.dimension;
    const candidates = leavingDimension.getPlayers().filter(
      (p) => p.dimension === leavingDimension && p.getGameMode() !== GameMode13.Spectator && !p.hasTag("follow")
    );
    const newFollower = candidates[Math.floor(Math.random() * candidates.length)];
    if (candidates.length > 0 && newFollower) {
      system26.run(() => {
        if (newFollower.isValid) newFollower.addTag("follow");
      });
    }
  }
  onBeforePlaceBlock(event) {
    const { permutationToPlace, block } = event;
    const { type: { id } } = permutationToPlace;
    if (!id.startsWith("minecraft:") || !id.endsWith("_door")) return;
    const directionState = getSetState(1 /* Get */, permutationToPlace, "minecraft:cardinal_direction");
    const checkDoor = {
      x: directionState === "east" ? -1 : directionState === "west" ? 1 : 0,
      y: 0,
      z: directionState === "north" ? 1 : directionState === "south" ? -1 : 0
    };
    const checkBlock = {
      x: directionState === "east" ? 1 : directionState === "west" ? -1 : 0,
      y: 0,
      z: directionState === "north" ? -1 : directionState === "south" ? 1 : 0
    };
    const doorNeighbor = block.offset(checkDoor);
    let checked = doorNeighbor?.typeId === `${_WitherStormMod.MOD_ID}:tainted_door`;
    let hingeBit = false;
    for (let i = 0; i <= 1; i++) {
      if (checked) break;
      checkBlock.y += i;
      const blockNeighbor = block.offset(checkBlock);
      if (blockNeighbor?.typeId.startsWith(_WitherStormMod.MOD_ID) && !blockNeighbor?.isSolid) {
        hingeBit = true;
        checked = checked || hingeBit;
        break;
      }
    }
    if (!checked) return;
    const upperBit = block.offset({ x: 0, y: 1, z: 0 });
    system26.run(() => {
      block.setPermutation(getSetState(0 /* Set */, permutationToPlace, "door_hinge_bit", !hingeBit));
      upperBit?.setPermutation(getSetState(0 /* Set */, upperBit.permutation, "door_hinge_bit", !hingeBit));
    });
  }
};
new WitherStormMod();
export {
  WitherStormMod
};

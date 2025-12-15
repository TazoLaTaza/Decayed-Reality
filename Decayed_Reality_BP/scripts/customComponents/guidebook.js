import { world, Player } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData } from "@minecraft/server-ui";
import { Config } from "./config.js";

// -------------------- GUIDE BOOK STARTUP --------------------
world.afterEvents.itemUse.subscribe((event) => {
  const item = event.itemStack;
  const source = event.source;

  if (!(source instanceof Player)) return;
  if (!item) return;

  if (item.typeId === "decayed:ivor_guide_book") {
    FormMain(source);
  }
});

// -------------------- UI HELPERS --------------------
function icon(path) {
  // Vanilla block placeholder icons (requested)
  return path;
}

function showBackHint() {
  return "§8(Back closes this screen.)§r";
}

function boolMark(isCustom) {
  return isCustom ? "§aCUSTOM§r" : "§7default§r";
}

function beamSummaryLines() {
  // Defaults (match beam.js defaults)
  const DEF = {
    maxDistance: 60,
    tickInterval: 2,
    coneDeg: 15,
    shortTicks: 4,
    longTicks: 6,
    baseRadius: 1,
    soundRadius: 40,
    pullAgg: 0.7,
    pullDef: -0.8,
    pullSiege: 0.4,
    siegeRadius: 2
  };

  const read = (k, def) => Config.get(k, def);
  const has = (k) => Config.has(k);

  const lines = [
    `§fMax Distance§r: ${read("beam.max_distance", DEF.maxDistance)}  ${boolMark(has("beam.max_distance"))}`,
    `§fTick Interval§r: ${read("beam.tick_interval", DEF.tickInterval)}  ${boolMark(has("beam.tick_interval"))}`,
    `§fCone Angle§r: ${read("beam.cone_deg", DEF.coneDeg)}°  ${boolMark(has("beam.cone_deg"))}`,
    `§fBreak (single)§r: ${read("beam.short_ticks", DEF.shortTicks)} ticks  ${boolMark(has("beam.short_ticks"))}`,
    `§fBreak (cluster)§r: ${read("beam.long_ticks", DEF.longTicks)} ticks  ${boolMark(has("beam.long_ticks"))}`,
    `§fBase Destroy Radius§r: ${read("beam.base_radius", DEF.baseRadius)}  ${boolMark(has("beam.base_radius"))}`,
    `§fSound Radius§r: ${read("beam.sound_radius", DEF.soundRadius)}  ${boolMark(has("beam.sound_radius"))}`,
    "",
    `§7(AI) Aggressive Pull§r: ${read("beam.pull_aggressive", DEF.pullAgg)}  ${boolMark(has("beam.pull_aggressive"))}`,
    `§7(AI) Defensive Repulse§r: ${read("beam.pull_defensive", DEF.pullDef)}  ${boolMark(has("beam.pull_defensive"))}`,
    `§7(AI) Siege Pull§r: ${read("beam.pull_siege", DEF.pullSiege)}  ${boolMark(has("beam.pull_siege"))}`,
    `§7(AI) Siege Destroy Radius§r: ${read("beam.siege_radius", DEF.siegeRadius)}  ${boolMark(has("beam.siege_radius"))}`
  ];

  return lines.join("\n");
}

// -------------------- MAIN --------------------
function FormMain(player) {
  const form = new ActionFormData()
    .title("§6Decayed Reality V2§r\n§7Guide Book§r")
    .body(
      "§fWelcome.§r\n" +
      "This book explains Decayed Reality systems and also lets you tune some gameplay settings!\n\n" +
      "§8Tip: Config values are overrides. If you never change something, the intented settings are used :D§r\n\n" +
      showBackHint()
    )
    .button("§fInfo / Lore§r", icon("textures/blocks/bookshelf"))
    .button("§fGameplay Basics§r", icon("textures/blocks/stonebrick"))
    .button("§eConfig / Tuning§r", icon("textures/blocks/redstone_block"))
    .button("§7Credits§r", icon("textures/blocks/quartz_block"));

  form.show(player).then((r) => {
    if (r.canceled) return;
    switch (r.selection) {
      case 0: FormInfo(player); break;
      case 1: FormGameplay(player); break;
      case 2: FormConfigMain(player); break;
      case 3: FormCredits(player); break;
    }
  }).catch(() => {});
}

// -------------------- INFO --------------------
function FormInfo(player) {
  const form = new ActionFormData()
    .title("§6Decayed Reality V2§r\n§7Info§r")
    .body(
      "§fDecayed Reality§r is a Minecraft Story Mode AU add-on by the Decayed Team.\n\n" +
      "Expect lore, secrets, structures, and (of course) the Wither Storm!\n\n" +
      showBackHint()
    )
    .button("§fStructures§r", icon("textures/blocks/ender_chest"))
    .button("§fWither Storm§r", icon("textures/blocks/command_block"))
    .button("§fDecayed Team§r", icon("textures/blocks/amethyst_block"))
    .button("§7Back§r", icon("textures/blocks/barrier"));

  form.show(player).then((r) => {
    if (r.canceled || r.selection === 3) { FormMain(player); return; }
    if (r.selection === 0) FormStructures(player);
    if (r.selection === 1) FormWS(player);
    if (r.selection === 2) FormCredits(player);
  }).catch(() => {});
}

function FormGameplay(player) {
  const form = new ActionFormData()
    .title("§6Gameplay Basics§r")
    .body(
      "Quick topics:\n" +
      "• Surviving storm phases\n" +
      "• Structures & loot\n" +
      "• Combat behaviors\n\n" +
      "§8(We’ll expand this later. Right now we’re focusing on the Beam config, LET ME REST)§r\n\n" +
      showBackHint()
    )
    .button("§7Back§r", icon("textures/blocks/barrier"));

  form.show(player).then((r) => {
    if (r.canceled) return;
    FormMain(player);
  }).catch(() => {});
}

function FormStructures(player) {
  const form = new ActionFormData()
    .title("§6Structures§r")
    .body("§fTwo major structures:§r\n• EnderTown\n• SkyCity\n\n" + showBackHint())
    .button("§fEnderTown§r", icon("textures/blocks/purpur_block"))
    .button("§fSkyCity§r", icon("textures/blocks/quartz_pillar"))
    .button("§7Back§r", icon("textures/blocks/barrier"));

  form.show(player).then((r) => {
    if (r.canceled || r.selection === 2) { FormInfo(player); return; }
    if (r.selection === 0) FormEndertown(player);
    if (r.selection === 1) FormSkyCity(player);
  }).catch(() => {});
}

function FormEndertown(player) {
  const form = new MessageFormData()
    .title("§6EnderTown§r")
    .body(
      "A civil town in peace: shops, houses, loot, secrets.\n\n" +
      "§7Located around: X -500, Z -500§r\n"
    )
    .button1("Back")
    .button2("Close");

  form.show(player).then((r) => {
    if (r.canceled) return;
    if (r.selection === 0) FormStructures(player);
  }).catch(() => {});
}

function FormSkyCity(player) {
  const form = new MessageFormData()
    .title("§6SkyCity§r")
    .body(
      "A paradise beyond the clouds.\n\n" +
      "Build a portal out of Quartz & Gold.\n" +
      "Light it with an Enchanted Flint & Steel (crafted from Diamond Blocks + Flint & Steel)."
    )
    .button1("Back")
    .button2("Close");

  form.show(player).then((r) => {
    if (r.canceled) return;
    if (r.selection === 0) FormStructures(player);
  }).catch(() => {});
}

function FormWS(player) {
  const form = new MessageFormData()
    .title("§6Wither Storm§r")
    .body(
      "The Wither Storm is the main beast of Decayed Reality.\n" +
      "It begins as a Wither with a Command Block, then grows by consuming land and structures.\n\n" +
      "As it evolves, it gains tentacles and Tractor Beams that abduct mobs/players."
    )
    .button1("Back")
    .button2("Close");

  form.show(player).then((r) => {
    if (r.canceled) return;
    if (r.selection === 0) FormInfo(player);
  }).catch(() => {});
}

function FormCredits(player) {
  const form = new MessageFormData()
    .title("§6Decayed Team§r")
    .body(
      "Created by the Decayed Team.\n\n" +
      "§7discord....?§r"
    )
    .button1("Back")
    .button2("Close");

  form.show(player).then((r) => {
    if (r.canceled) return;
    if (r.selection === 0) FormMain(player);
  }).catch(() => {});
}

// -------------------- CONFIG MAIN --------------------
function FormConfigMain(player) {
  const form = new ActionFormData()
    .title("§eConfig / Tuning§r")
    .body(
      "These settings override script defaults.\n" +
      "If you reset, you go back to whatever the code’s default currently is.\n\n" +
      showBackHint()
    )
    .button("§bBeam (Tractor Beam)§r", icon("textures/blocks/beacon"))
    .button("§7(Coming soon) Tentacles§r", icon("textures/blocks/sculk"))
    .button("§7(Coming soon) Movement/AI§r", icon("textures/blocks/crying_obsidian"))
    .button("§7Back§r", icon("textures/blocks/barrier"));

  form.show(player).then((r) => {
    if (r.canceled || r.selection === 3) { FormMain(player); return; }
    if (r.selection === 0) FormBeamConfigHub(player);
  }).catch(() => {});
}

// -------------------- BEAM CATEGORY --------------------
function FormBeamConfigHub(player) {
  const form = new ActionFormData()
    .title("§bBeam (Tractor Beam)§r")
    .body(
      "§fWhat it does§r\n" +
      "The beam pulls entities in a cone in front of the Storm Head / Commanded Wither.\n" +
      "It can also break blocks the beam is aiming at, turning them into display chunks.\n\n" +
      "§fAI Modes§r\n" +
      "• Aggressive: stronger pull\n" +
      "• Defensive: repulsor (push away)\n" +
      "• Siege: bigger destruction radius\n\n" +
      "§fCurrent values§r\n" +
      beamSummaryLines() +
      "\n\n" +
      showBackHint()
    )
    .button("§fEdit: Basic§r", icon("textures/blocks/redstone_lamp"))
    .button("§7Edit: Advanced (AI)§r", icon("textures/blocks/observer"))
    .button("§cReset Beam Overrides§r", icon("textures/blocks/tnt"))
    .button("§7Back§r", icon("textures/blocks/barrier"));

  form.show(player).then((r) => {
    if (r.canceled || r.selection === 3) { FormConfigMain(player); return; }
    if (r.selection === 0) FormBeamBasic(player);
    if (r.selection === 1) FormBeamAdvanced(player);
    if (r.selection === 2) {
      Config.resetPrefix("beam.");
      FormBeamConfigHub(player);
    }
  }).catch(() => {});
}

function FormBeamBasic(player) {
  // Defaults (must match beam.js)
  const DEF = {
    maxDistance: 60,
    tickInterval: 2,
    coneDeg: 15,
    shortTicks: 4,
    longTicks: 6,
    baseRadius: 1,
    soundRadius: 40
  };

  const cur = {
    maxDistance: Config.get("beam.max_distance", DEF.maxDistance),
    tickInterval: Config.get("beam.tick_interval", DEF.tickInterval),
    coneDeg: Config.get("beam.cone_deg", DEF.coneDeg),
    shortTicks: Config.get("beam.short_ticks", DEF.shortTicks),
    longTicks: Config.get("beam.long_ticks", DEF.longTicks),
    baseRadius: Config.get("beam.base_radius", DEF.baseRadius),
    soundRadius: Config.get("beam.sound_radius", DEF.soundRadius)
  };

  const form = new ModalFormData()
    .title("§bBeam Config — Basic§r")
    .slider("Max Beam Distance (blocks)", 10, 140, 1, cur.maxDistance)
    .slider("Tick Interval (lower = heavier, faster)", 1, 10, 1, cur.tickInterval)
    .slider("Cone Angle (degrees)", 5, 45, 1, cur.coneDeg)
    .slider("Break Block After (single) ticks", 2, 10, 1, cur.shortTicks)
    .slider("Break Cluster After ticks", 3, 18, 1, cur.longTicks)
    .slider("Base Destroy Radius", 0, 3, 1, cur.baseRadius)
    .slider("Activation Sound Radius", 5, 120, 1, cur.soundRadius);

  form.show(player).then((r) => {
    if (r.canceled) { FormBeamConfigHub(player); return; }

    const v = r.formValues;

    Config.set("beam.max_distance", Math.floor(v[0]));
    Config.set("beam.tick_interval", Math.floor(v[1]));
    Config.set("beam.cone_deg", Math.floor(v[2]));
    Config.set("beam.short_ticks", Math.floor(v[3]));
    Config.set("beam.long_ticks", Math.floor(v[4]));
    Config.set("beam.base_radius", Math.floor(v[5]));
    Config.set("beam.sound_radius", Math.floor(v[6]));

    FormBeamConfigHub(player);
  }).catch(() => FormBeamConfigHub(player));
}

function FormBeamAdvanced(player) {
  const DEF = {
    pullAgg: 0.7,
    pullDef: -0.8,
    pullSiege: 0.4,
    siegeRadius: 2
  };

  const cur = {
    pullAgg: Config.get("beam.pull_aggressive", DEF.pullAgg),
    pullDef: Config.get("beam.pull_defensive", DEF.pullDef),
    pullSiege: Config.get("beam.pull_siege", DEF.pullSiege),
    siegeRadius: Config.get("beam.siege_radius", DEF.siegeRadius)
  };

  const form = new ModalFormData()
    .title("§bBeam Config — Advanced (AI)§r")
    .slider("Aggressive Pull Strength", 0.1, 1.5, 0.05, cur.pullAgg)
    .slider("Defensive Repulse Strength (negative pushes away)", -1.5, -0.1, 0.05, cur.pullDef)
    .slider("Siege Pull Strength", 0.1, 1.2, 0.05, cur.pullSiege)
    .slider("Siege Destroy Radius", 1, 4, 1, cur.siegeRadius);

  form.show(player).then((r) => {
    if (r.canceled) { FormBeamConfigHub(player); return; }

    const v = r.formValues;

    Config.set("beam.pull_aggressive", Number(v[0]));
    Config.set("beam.pull_defensive", Number(v[1]));
    Config.set("beam.pull_siege", Number(v[2]));
    Config.set("beam.siege_radius", Math.floor(v[3]));

    FormBeamConfigHub(player);
  }).catch(() => FormBeamConfigHub(player));
}

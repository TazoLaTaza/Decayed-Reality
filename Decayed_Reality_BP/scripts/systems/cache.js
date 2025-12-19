import { system, world } from "@minecraft/server";

export const overworld = world.getDimension("overworld");

export const cache = {
  players: [],
  dragons: [],
  commandedWithers: [],
  s_r: [],
  s_l: [],
  directionHelpers: []
};

// Refresh every 20 ticks (~1s)
system.runInterval(() => {
  try {
    cache.players = world.getAllPlayers();
  } catch {
    cache.players = [];
  }

  try {
    cache.dragons = overworld.getEntities({ type: "minecraft:ender_dragon" });
  } catch {
    cache.dragons = [];
  }

  try {
    cache.commandedWithers = overworld.getEntities({
      type: "decayed:commanded_wither"
    });
  } catch {
    cache.commandedWithers = [];
  }

  try {
    cache.s_r = overworld.getEntities({ name: "s_r" });
    cache.s_l = overworld.getEntities({ name: "s_l" });
    cache.directionHelpers = (overworld.getEntities({ families: ["direction_helper"] }) || []).filter(e => e?.isValid?.() && e.typeId !== "minecraft:ender_dragon" && e.nameTag !== "s_l" && e.nameTag !== "s_r" && !e.hasTag?.("s_l") && !e.hasTag?.("s_r"));
  } catch {
    cache.s_r = [];
    cache.s_l = [];
    cache.directionHelpers = [];
  }
}, 20);


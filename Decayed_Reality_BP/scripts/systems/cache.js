import { system, world } from "@minecraft/server";

export const overworld = world.getDimension("overworld");

export const cache = {
  players: [],
  dragons: [],
  commandedWithers: [],
  s_r2: [],
  s_l2: [],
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
    cache.s_r2 = overworld.getEntities({ tags: ["s_r2"] });
    cache.s_l2 = overworld.getEntities({ tags: ["s_l2"] });
    cache.directionHelpers = overworld.getEntities({ tags: ["direction_helper"] });
  } catch {
    cache.s_r2 = [];
    cache.s_l2 = [];
    cache.directionHelpers = [];
  }
}, 20);
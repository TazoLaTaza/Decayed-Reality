import { system, world } from "@minecraft/server";

const DIMENSIONS = ["overworld", "nether", "the_end"].map(id => {
  try { return world.getDimension(id); } catch { return null; }
}).filter(Boolean);

export const overworld = world.getDimension("overworld");

export const cache = {
  players: [],
  dragons: [],
  commandedWithers: [],
  stormHeads: [],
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

  const newDragons = [];
  const newCommandedWithers = [];
  const newStormHeads = [];
  const newS_R2 = [];
  const newS_L2 = [];
  const newDirectionHelpers = [];

  for (const dim of DIMENSIONS) {
    try {
      newDragons.push(...dim.getEntities({ type: "minecraft:ender_dragon" }));
      newCommandedWithers.push(...dim.getEntities({ type: "decayed:commanded_wither" }));
      newStormHeads.push(...dim.getEntities({ type: "decayed:storm_head" }));
      newS_R2.push(...dim.getEntities({ tags: ["s_r2"] }));
      newS_L2.push(...dim.getEntities({ tags: ["s_l2"] }));
      newDirectionHelpers.push(...dim.getEntities({ tags: ["direction"] }));
    } catch {}
  }

  cache.dragons = newDragons;
  cache.commandedWithers = newCommandedWithers;
  cache.stormHeads = newStormHeads;
  cache.s_r2 = newS_R2;
  cache.s_l2 = newS_L2;
  cache.directionHelpers = newDirectionHelpers;
}, 20);
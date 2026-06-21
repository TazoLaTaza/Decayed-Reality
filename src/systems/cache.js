import { system, world } from "@minecraft/server";
import { overworld as getOverworld, playerDimensions as getDimensions } from "../core/world.js";

// Re-export for backward compat
export { getOverworld };

export const cache = {
  players: [],
  dragons: [],
  commandedWithers: [],
  stormHeads: [],
  s_r2: [],
  s_l2: [],
  directionHelpers: [],
  shakingClusters: []
};

const ENTITY_QUERIES = [
  ["dragons_dragon", { type: "minecraft:ender_dragon" }],
  ["dragons_custom", { type: "decayed:wither_storm_entity" }],
  ["commandedWithers", { type: "decayed:commanded_wither" }],
  ["stormHeads", { type: "decayed:storm_head" }],
  ["s_r2", { tags: ["s_r2"] }],
  ["s_l2", { tags: ["s_l2"] }],
  ["directionHelpers", { tags: ["direction"] }]
];

system.runInterval(() => {
  try { cache.players = world.getPlayers(); } catch { cache.players = []; }

  const dims = getDimensions();
  const next = {
    dragons_dragon: [],
    dragons_custom: [],
    commandedWithers: [],
    stormHeads: [],
    s_r2: [],
    s_l2: [],
    directionHelpers: []
  };

  for (const dim of dims) {
    for (const [key, query] of ENTITY_QUERIES) {
      try {
        const results = dim.getEntities(query);
        for (const e of results) next[key].push(e);
      } catch {}
    }
  }

  cache.dragons = [...next.dragons_dragon, ...next.dragons_custom];
  cache.commandedWithers = next.commandedWithers;
  cache.stormHeads = next.stormHeads;
  cache.s_r2 = next.s_r2;
  cache.s_l2 = next.s_l2;
  cache.directionHelpers = next.directionHelpers;
}, 20);

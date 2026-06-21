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
  ["dragons", { type: "minecraft:ender_dragon" }],
  ["commandedWithers", { type: "decayed:commanded_wither" }],
  ["stormHeads", { type: "decayed:storm_head" }],
  ["s_r2", { tags: ["s_r2"] }],
  ["s_l2", { tags: ["s_l2"] }],
  ["directionHelpers", { tags: ["direction"] }]
];

system.runInterval(() => {
  try { cache.players = world.getPlayers(); } catch { cache.players = []; }

  const dims = getDimensions();
  const next = { dragons: [], commandedWithers: [], stormHeads: [], s_r2: [], s_l2: [], directionHelpers: [] };
  for (const dim of dims) {
    for (const [key, query] of ENTITY_QUERIES) {
      try {
        const results = dim.getEntities(query);
        for (const e of results) next[key].push(e);
      } catch {}
    }
  }

  for (const [key] of ENTITY_QUERIES) cache[key] = next[key];
}, 20);

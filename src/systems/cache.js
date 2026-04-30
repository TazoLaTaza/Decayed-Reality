import { system, world } from "@minecraft/server";

let DIMENSIONS = null;
function getDimensions() {
  if (!DIMENSIONS || DIMENSIONS.length === 0) {
    DIMENSIONS = ["overworld", "nether", "the_end"].map(id => {
      try { return world.getDimension(id); } catch { return null; }
    }).filter(Boolean);
  }
  return DIMENSIONS;
}

let _overworld = null;
export function getOverworld() {
  if (!_overworld) try { _overworld = world.getDimension("overworld"); } catch {}
  return _overworld;
}
// Keep backward compat — re-export as a getter
export { _overworld as overworld };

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
  const next = Object.fromEntries(ENTITY_QUERIES.map(([k]) => [k, []]));
  for (const dim of dims) {
    for (const [key, query] of ENTITY_QUERIES) {
      try { next[key].push(...dim.getEntities(query)); } catch {}
    }
  }

  for (const [key] of ENTITY_QUERIES) cache[key] = next[key];
}, 20);


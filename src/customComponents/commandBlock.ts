import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval, scheduleNextTick } from "../core/Scheduler.js";
import { system, world } from "@minecraft/server";
import type { Dimension, Entity, Player, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";

const BLOCK_ID = "decayed:command_block";
const VISUAL_ID = "decayed:command_block_visuals";

// index of known command blocks per-dimension to avoid scanning volumes
const CMD_INDEX = new Map<string, Map<string, Vector3>>();

function posKey(pos: Vector3): string {
  return `${Math.floor(pos.x)}|${Math.floor(pos.y)}|${Math.floor(pos.z)}`;
}

function addToIndex(dimension: Dimension, pos: Vector3): void {
  try {
    const dimId = dimension.id;
    let m = CMD_INDEX.get(dimId);
    if (!m) {
      m = new Map();
      CMD_INDEX.set(dimId, m);
    }
    m.set(posKey(pos), { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) });
  } catch (error) {
    reportCaughtError(
      "customComponents/commandBlock",
      "const dimId = dimension.id; let m = CMD_INDEX.get(dimId); if (!m) { m = new Map(); CMD_INDEX.set(dimId, m); } m.set(posKey(pos), { x: Math.f at source line 24",
      error,
    );
  }
}

function removeFromIndex(dimension: Dimension, pos: Vector3): void {
  try {
    const dimId = dimension.id;
    const m = CMD_INDEX.get(dimId);
    if (!m) return;
    m.delete(posKey(pos));
    if (!m.size) CMD_INDEX.delete(dimId);
  } catch (error) {
    reportCaughtError(
      "customComponents/commandBlock",
      "const dimId = dimension.id; const m = CMD_INDEX.get(dimId); if (!m) return; m.delete(posKey(pos)); if (!m.size) CMD_INDEX.delete(dimId); at source line 34",
      error,
    );
  }
}

/* -------------------------------------------------- */
/* helpers                                            */
/* -------------------------------------------------- */

const ensureCommandBlockVisual = (dimension: Dimension, loc: Vector3, playDeadOwner?: Entity): void => {
  const pos = { x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) };
  let block;
  try {
    block = (countRuntimeOperation("blockQueries"), dimension.getBlock(pos));
  } catch (error) {
    reportCaughtError("customComponents/commandBlock", "read scripted command block", error);
    return;
  }
  if (block?.typeId !== BLOCK_ID) return;
  addToIndex(dimension, pos);
  try {
    const center = { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 },
      visual =
        (countRuntimeOperation("entityQueries"),
        dimension.getEntities({ type: VISUAL_ID, location: center, maxDistance: 0.6, closest: 1 }))[0] ??
        dimension.spawnEntity(VISUAL_ID, center);
    if (playDeadOwner) visual.setDynamicProperty("decayed:play_dead_visual_owner", playDeadOwner.id);
    const saved = visual.getDynamicProperty("decayed:play_dead_visual_owner"),
      owner = typeof saved === "string" ? world.getEntity(saved) : undefined,
      paused =
        typeof saved === "string" &&
        (!owner?.isValid || owner.getProperty("decayed:storm_cycles") === "play_dead");
    if (!paused && saved !== undefined)
      visual.setDynamicProperty("decayed:play_dead_visual_owner", undefined);
    const awake = visual.hasComponent("minecraft:is_sheared");
    if (awake === paused) visual.triggerEvent(paused ? "ParticleSleep" : "ParticleAwake");
  } catch (error) {
    reportCaughtError("customComponents/commandBlock", "spawn command-block visual", error);
  }
};

/**
 * Scan rules:
 * - No dragon alive  -> allow scan
 * - Dragon alive     -> allow ONLY if at least one has tag "cmd_scan"
 */
function stormAllowsScan(): boolean {
  const dragons = cache.dragons || [];

  // No dragon alive anywhere → free scan
  if (dragons.length === 0) return true;

  // At least one dragon alive → require tag
  for (const d of dragons) {
    try {
      if (d?.isValid && d.hasTag("cmd_scan")) return true;
    } catch (error) {
      reportCaughtError("customComponents/commandBlock", "inspect storm scan tag", error);
    }
  }

  return false;
}

/* -------------------------------------------------- */
/* place block -> spawn visuals immediately           */
/* -------------------------------------------------- */

world.afterEvents.playerPlaceBlock.subscribe(
  profileCallback(
    "customComponents/commandBlock/event:PlayerPlaceBlockAfterEventSignal",
    ({ block, dimension }) => {
      if (block.typeId !== BLOCK_ID) return;
      ensureCommandBlockVisual(dimension, block.location);
    },
  ),
);
world.afterEvents.entityLoad.subscribe(
  profileCallback("customComponents/commandBlock/visual-load", ({ entity }) => {
    if (entity.isValid && entity.typeId === VISUAL_ID)
      scheduleNextTick("customComponents/commandBlock/visual-load/" + entity.id, "gameplay", () => {
        if (entity.isValid) ensureCommandBlockVisual(entity.dimension, entity.location);
      });
  }),
);

system.afterEvents.scriptEventReceive.subscribe(
  profileCallback(
    "customComponents/commandBlock/event:ScriptEventCommandMessageAfterEventSignal",
    (event) => {
      if (event.id !== "decayed:play_dead_command_block") return;
      const source = event.sourceEntity;
      if (!source?.isValid) return;
      const location = {
        x: Math.floor(source.location.x),
        y: Math.floor(source.location.y) + 8,
        z: Math.floor(source.location.z),
      };
      scheduleNextTick("customComponents/commandBlock", "gameplay", () => {
        if (source.isValid) ensureCommandBlockVisual(source.dimension, location, source);
      });
    },
  ),
);

// keep index in sync when blocks are removed by players
world.afterEvents.playerBreakBlock.subscribe(
  profileCallback("customComponents/commandBlock/event:PlayerBreakBlockAfterEventSignal", (ev) => {
    const { block, dimension, brokenBlockPermutation } = ev;
    if (brokenBlockPermutation.type.id !== BLOCK_ID) return;

    const loc = block.location;
    removeFromIndex(dimension, loc);

    // despawn visuals at this location if any
    try {
      const visuals =
        (countRuntimeOperation("entityQueries"),
        dimension.getEntities({
          type: VISUAL_ID,
          location: { x: loc.x + 0.5, y: loc.y, z: loc.z + 0.5 },
          maxDistance: 0.6,
        }));
      for (const v of visuals) {
        try {
          v.triggerEvent?.("instant_despawn");
        } catch (error) {
          reportCaughtError(
            "customComponents/commandBlock",
            'v.triggerEvent?.("instant_despawn"); at source line 105',
            error,
          );
        }
      }
    } catch (error) {
      reportCaughtError(
        "customComponents/commandBlock",
        "const visuals = dimension.getEntities({ type: VISUAL_ID, location: { x: loc.x + 0.5, y: loc.y, z: loc.z + 0.5 }, maxDistance: 0.6 }); for (c at source line 107",
        error,
      );
    }
  }),
);

// handle explosions (remove impacted command blocks from index)
world.afterEvents.explosion.subscribe(
  profileCallback("customComponents/commandBlock/event:ExplosionAfterEventSignal", (ev) => {
    try {
      const impacted = ev.getImpactedBlocks();
      if (!impacted || !impacted.length) return;
      for (const b of impacted) {
        try {
          if (b && b.typeId === BLOCK_ID) {
            removeFromIndex(ev.dimension, b.location);
          }
        } catch (error) {
          reportCaughtError(
            "customComponents/commandBlock",
            "if (b && b.typeId === BLOCK_ID && ev.dimension) { removeFromIndex(ev.dimension, b.location ?? b); } at source line 120",
            error,
          );
        }
      }
    } catch (error) {
      reportCaughtError(
        "customComponents/commandBlock",
        "const impacted = ev.getImpactedBlocks(); if (!impacted || !impacted.length) return; for (const b of impacted) { try { if (b && b.typeId ===  at source line 122",
        error,
      );
    }
  }),
);

/* -------------------------------------------------- */
/* periodic visual scan                               */
/* -------------------------------------------------- */

scheduleInterval(
  "customComponents/commandBlock",
  "gameplay",
  () => {
    // Gatekeeper
    if (!stormAllowsScan()) return;

    const players = cache.players || [];
    if (!players.length) return;

    // group players by dimension id
    const playersByDim = new Map<string, Player[]>();
    for (const p of players) {
      if (!p?.isValid) continue;
      const id = p.dimension.id;
      const list = playersByDim.get(id);
      if (list) list.push(p);
      else playersByDim.set(id, [p]);
    }

    const R = 16;
    const RY = 4;

    // For each dimension that has players, iterate known command blocks in that dimension
    for (const [dimId, playersInDim] of playersByDim) {
      const index = CMD_INDEX.get(dimId);
      if (!index || !index.size) continue;

      const dim = playersInDim[0].dimension;

      for (const pos of index.values()) {
        // cheap bounding-box check against players to avoid unnecessary getBlock calls
        let near = false;
        for (const pl of playersInDim) {
          const l = pl.location;
          const dx = Math.abs(l.x - pos.x);
          const dy = Math.abs(l.y - pos.y);
          const dz = Math.abs(l.z - pos.z);
          if (dx <= R && dy <= RY && dz <= R) {
            near = true;
            break;
          }
        }
        if (!near) continue;

        let block;
        try {
          block = (countRuntimeOperation("blockQueries"), dim.getBlock(pos));
        } catch (error) {
          reportCaughtError(
            "customComponents/commandBlock",
            "block = dim.getBlock(pos); at source line 168",
            error,
          );
          continue;
        }
        if (!block || block.typeId !== BLOCK_ID) {
          // block no longer exists — remove from index and despawn any visuals
          removeFromIndex(dim, pos);
          try {
            const visuals =
              (countRuntimeOperation("entityQueries"),
              dim.getEntities({
                type: VISUAL_ID,
                location: { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 },
                maxDistance: 0.6,
              }));
            for (const v of visuals)
              try {
                v.triggerEvent?.("instant_despawn");
              } catch (error) {
                reportCaughtError(
                  "customComponents/commandBlock",
                  'v.triggerEvent?.("instant_despawn"); at source line 174',
                  error,
                );
              }
          } catch (error) {
            reportCaughtError(
              "customComponents/commandBlock",
              "const visuals = dim.getEntities({ type: VISUAL_ID, location: { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 }, maxDistance: 0.6 }); for (const v at source line 175",
              error,
            );
          }
          continue;
        }

        ensureCommandBlockVisual(dim, pos);
      }
    }
  },
  20,
);

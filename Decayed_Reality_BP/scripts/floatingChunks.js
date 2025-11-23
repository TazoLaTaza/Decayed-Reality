// ======================================================
// Floating Chunks System — Wither Storm + CmdW >= 6, 3–10 blocks, 2–5s
// ======================================================

import { world, system } from "@minecraft/server";
import { createDisplayEntity } from "./displayEntity.js";

const overworld = world.getDimension("overworld");

// --------- Vector Helpers ---------
function vLen(v) { return Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z); }
function vSub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function vNorm(v) {
  const l = vLen(v);
  return l === 0 ? { x: 0, y: 0, z: 0 } : { x: v.x / l, y: v.y / l, z: v.z / l };
}
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// --------- CONFIG ---------
// Loop runs every 10 ticks (0.5 s)
const TICK_INTERVAL = 20; // 10 game ticks ≈ 0.5s

// event interval in loop steps → 10–25 steps = 2–5s
const MIN_EVENT_INTERVAL_TICKS = 10;   // 10 * 0.2s (effective) = 2s
const MAX_EVENT_INTERVAL_TICKS = 25;   // 25 * 0.2s = 5s

const BLOCK_SCAN_RADIUS = 24;
const ASSEMBLY_HEIGHT = 40;
const RISE_HEIGHT = 10;
const RISE_SPEED = 0.5;
const ASSEMBLY_SPEED = 0.4;

// how far below the storm to search for blocks
const MAX_SCAN_DEPTH = 128;

// cluster count per event
const MIN_BLOCKS_PER_EVENT = 1;
const MAX_BLOCKS_PER_EVENT = 6;

const IGNORED = [
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
  "minecraft:fire",
  "minecraft:bedrock",
  "minecraft:barrier",
  "minecraft:end_portal_frame"
];

// --------- STATE ---------
let generateTimer = 0;
let currentInterval = randInt(MIN_EVENT_INTERVAL_TICKS, MAX_EVENT_INTERVAL_TICKS);
let isAssembling = false;
let assemblyCenter = null;
const animatingEntities = new Map();

// debug flag
let forceChunkSpawn = false;

// last known storm (for brief detection hiccups)
let lastStorm = null;
let lastMode = null;

// ======================================================
// SCRIPT EVENT: /scriptevent decayed:force_chunks
// ======================================================
system.afterEvents.scriptEventReceive.subscribe(ev => {
  if (ev.id === "decayed:force_chunks") {
    forceChunkSpawn = true;
    // force the next cycle to trigger generation
    generateTimer = currentInterval;
    isAssembling = false;
  }
});

// ======================================================
// Storm detection — main_wither_storm, then commanded_wither mark>=6,
// then dragon fallback, then safe lastStorm fallback
// ======================================================
function getStormInfo() {
// 1) Main storm or commanded wither >=6
const mains = overworld.getEntities({ families: ["main_wither_storm"] });
for (const m of mains) {
    // If it's a real storm body → accept  
    if (m.typeId !== "decayed:commanded_wither") {
        return { entity: m, mode: "storm" };
    }

    // If it's commanded wither → only accept when mark>=6
    try {
        const comp = m.getComponent("minecraft:mark_variant") ??
                     m.getComponent("minecraft:variant");
        const mark = comp?.value ?? 0;

        if (mark >= 6) {
            return { entity: m, mode: "commanded_v6" };
        }

    } catch {}
}
}

// ======================================================
// MAIN LOOP
// ======================================================
system.runInterval(() => {
  generateTimer++;

  // 1) resolve storm
  const info = getStormInfo();
  let storm = info?.entity ?? null;
  const mode = info?.mode ?? null;

  if (!storm && !forceChunkSpawn) {
    if (animatingEntities.size === 0) {
      isAssembling = false;
      assemblyCenter = null;
    }
    return;
  }

  if (!storm && forceChunkSpawn) {
    storm = {
      location: { x: 0, y: 80, z: 0 },
      dimension: overworld
    };
  }

  const stormLoc = storm.location;

  // ====================================================
  // 2) GENERATE NEW CHUNK every 2–5 SECONDS (random)
  // ====================================================
  if (!isAssembling && generateTimer >= currentInterval) {
    forceChunkSpawn = false;
    generateTimer = 0;
    currentInterval = randInt(MIN_EVENT_INTERVAL_TICKS, MAX_EVENT_INTERVAL_TICKS);
    isAssembling = true;

    assemblyCenter = {
      x: stormLoc.x,
      y: stormLoc.y + ASSEMBLY_HEIGHT,
      z: stormLoc.z
    };

    // radius still controls ring count
    const CHUNK_RADIUS = Math.floor(Math.random() * 3) + 1;

    const groundYStart = Math.floor(stormLoc.y);
    const potential = [];

    // scan blocks under storm within radius
    for (let i = 0; i < 200; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * BLOCK_SCAN_RADIUS;

      const bx = Math.floor(stormLoc.x + Math.cos(ang) * r);
      const bz = Math.floor(stormLoc.z + Math.sin(ang) * r);

      for (let dy = 0; dy < MAX_SCAN_DEPTH; dy++) {
        const y = groundYStart - dy;
        if (y < -64) break; // world bottom safety

        const pos = { x: bx, y, z: bz };
        try {
          const block = overworld.getBlock(pos);
          if (block && !IGNORED.includes(block.typeId)) {
            potential.push(block);
            break;
          }
        } catch {}
      }
    }

    if (potential.length === 0) {
      isAssembling = false;
    } else {
      // ==================================================
      // CIRCLE / RING-BASED TARGET POSITIONS
      // 3–10 blocks per event (less if commanded_v6)
      // ==================================================
      let placed = 0;

      let maxBlocksForThisEvent;
      if (mode === "commanded_v6") {
        // really small amount → 3–6
        maxBlocksForThisEvent = randInt(MIN_BLOCKS_PER_EVENT, 3);
      } else {
        // normal storm → 3–10
        maxBlocksForThisEvent = randInt(MIN_BLOCKS_PER_EVENT, MAX_BLOCKS_PER_EVENT);
      }

      for (let ring = 1; ring <= CHUNK_RADIUS && placed < maxBlocksForThisEvent; ring++) {
        const blocksOnRing = 8 * ring;

        for (let i = 0; i < blocksOnRing && placed < maxBlocksForThisEvent; i++) {
          if (potential.length === 0) break;

          const idx = Math.floor(Math.random() * potential.length);
          const block = potential.splice(idx, 1)[0];
          const typeId = block.typeId;
          const original = block.location;

          const angle = (i / blocksOnRing) * Math.PI * 2;

          // Circle in XZ, slight vertical offset per ring
          const targetPos = {
            x: assemblyCenter.x + Math.cos(angle) * ring,
            y: assemblyCenter.y + (ring - 1) * 0.7,
            z: assemblyCenter.z + Math.sin(angle) * ring
          };

          const risePos = {
            x: original.x,
            y: original.y + RISE_HEIGHT,
            z: original.z
          };

          try {
            block.setType("minecraft:air");
            const disp = createDisplayEntity(overworld, original, typeId);

            animatingEntities.set(disp, {
              state: "rising",
              targetPos,
              risePos
            });

            placed++;
          } catch {}
        }
      }
    }
  }

  // ====================================================
  // 3) ANIMATE CIRCLE CHUNKS — NO DRIFT, NO PULLING
  // ====================================================
  if (animatingEntities.size === 0) {
    if (isAssembling) {
      isAssembling = false;
      assemblyCenter = null;
    }
    return;
  }

  for (const [ent, data] of animatingEntities.entries()) {
    try {
      if (!ent.isValid) {
        animatingEntities.delete(ent);
        continue;
      }

      const pos = ent.location;
      let target = null;
      let speed = 0;

      // rising → go to risePos
      if (data.state === "rising") {
        target = data.risePos;
        speed = RISE_SPEED;
        if (vLen(vSub(pos, target)) < speed) data.state = "assembling";
      }

      // assembling → move to ring position
      else if (data.state === "assembling") {
        target = data.targetPos;
        speed = ASSEMBLY_SPEED;
        if (vLen(vSub(pos, target)) < speed) data.state = "assembled";
      }

      // assembled → NO MOVEMENT. FREEZE.
      else if (data.state === "assembled") {
        animatingEntities.delete(ent);
        continue;
      }

      if (target) {
        const dir = vNorm(vSub(target, pos));
        const next = {
          x: pos.x + dir.x * speed,
          y: pos.y + dir.y * speed,
          z: pos.z + dir.z * speed
        };
        ent.teleport(next);
      }
    } catch {
      animatingEntities.delete(ent);
    }
  }

}, TICK_INTERVAL);

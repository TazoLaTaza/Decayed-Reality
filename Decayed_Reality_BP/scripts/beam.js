import { world, system, Player, GameMode } from "@minecraft/server";
import { cache } from "./systems/cache.js";
import { Config } from "./customComponents/config.js";

import { createDisplayEntity } from "./clusters/displayEntity.js";
import { Vec3 } from "./utils/Vec3.js";
import { clusterHierarchy } from "./systems/clusterData.js";
import { StormAI } from "./systems/stormAI.js";

// -------------------- DEFAULTS (code truth) --------------------
const DEF = {
  shortTicks: 10,
  longTicks: 20,
  maxDistance: 80,
  tickInterval: 2,
  coneDeg: 15,
  baseRadius: 1,
  soundRadius: 40,

  pullAggressive: 0.7,
  pullDefensive: -0.8,
  pullSiege: 0.4,
  siegeRadius: 2
};

const IGNORED_BLOCKS = [
  "minecraft:air", "minecraft:water", "minecraft:flowing_water",
  "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire",
  "minecraft:bedrock", "minecraft:barrier", "minecraft:end_portal_frame"
];

// PRECOMPUTED SPHERE OFFSETS (Optimization)
// Generate offsets for max radius (e.g. 7) sorted by distance
const MAX_PRECOMP_RADIUS = 8;
const SPHERE_OFFSETS = [];
(function initSphere() {
    for (let x = -MAX_PRECOMP_RADIUS; x <= MAX_PRECOMP_RADIUS; x++) {
        for (let y = -MAX_PRECOMP_RADIUS; y <= MAX_PRECOMP_RADIUS; y++) {
            for (let z = -MAX_PRECOMP_RADIUS; z <= MAX_PRECOMP_RADIUS; z++) {
                const d2 = x*x + y*y + z*z;
                if (d2 <= MAX_PRECOMP_RADIUS*MAX_PRECOMP_RADIUS) {
                    SPHERE_OFFSETS.push({x, y, z, d2});
                }
            }
        }
    }
    // Sort by distance (Center out)
    SPHERE_OFFSETS.sort((a, b) => a.d2 - b.d2);
})();

// stormHeadId -> { pos: {x,y,z}, duration: number, offsetIndex: number }
const targetedBlocks = new Map();
const triggeredBeams = new Set(); // stormHeadId set for sound cooldown

// -------------------- CONFIG CACHE --------------------
const beamCfg = {
  shortTicks: DEF.shortTicks,
  longTicks: DEF.longTicks,
  maxDistance: DEF.maxDistance,
  tickInterval: DEF.tickInterval,
  coneDeg: DEF.coneDeg,
  cosThreshold: Math.cos((DEF.coneDeg * Math.PI) / 180),
  baseRadius: DEF.baseRadius,
  soundRadius: DEF.soundRadius,
  soundRadiusSq: DEF.soundRadius * DEF.soundRadius,

  pullAggressive: DEF.pullAggressive,
  pullDefensive: DEF.pullDefensive,
  pullSiege: DEF.pullSiege,
  siegeRadius: DEF.siegeRadius
};

function clamp(n, min, max) { return n < min ? min : n > max ? max : n; }
function clampInt(n, min, max) { return Math.floor(clamp(n, min, max)); }

function reloadBeamCfg() {
  // Basic
  beamCfg.maxDistance = clampInt(Config.get("beam.max_distance", DEF.maxDistance), 10, 140);
  beamCfg.tickInterval = clampInt(Config.get("beam.tick_interval", DEF.tickInterval), 1, 10);

  beamCfg.coneDeg = clampInt(Config.get("beam.cone_deg", DEF.coneDeg), 5, 60);
  beamCfg.cosThreshold = Math.cos((beamCfg.coneDeg * Math.PI) / 180);

  beamCfg.shortTicks = clampInt(Config.get("beam.short_ticks", DEF.shortTicks), 1, 20);
  beamCfg.longTicks = clampInt(Config.get("beam.long_ticks", DEF.longTicks), 2, 30);
  if (beamCfg.longTicks <= beamCfg.shortTicks) beamCfg.longTicks = beamCfg.shortTicks + 1;

  beamCfg.baseRadius = clampInt(Config.get("beam.base_radius", DEF.baseRadius), 0, 4);

  beamCfg.soundRadius = clampInt(Config.get("beam.sound_radius", DEF.soundRadius), 1, 200);
  beamCfg.soundRadiusSq = beamCfg.soundRadius * beamCfg.soundRadius;

  // Advanced (AI)
  beamCfg.pullAggressive = clamp(Config.get("beam.pull_aggressive", DEF.pullAggressive), 0.05, 2.0);
  beamCfg.pullDefensive = clamp(Config.get("beam.pull_defensive", DEF.pullDefensive), -2.0, -0.05);
  beamCfg.pullSiege = clamp(Config.get("beam.pull_siege", DEF.pullSiege), 0.05, 2.0);
  beamCfg.siegeRadius = clampInt(Config.get("beam.siege_radius", DEF.siegeRadius), 1, 6);
}

reloadBeamCfg();
// Hot reload every ~2s (cheap)
system.runInterval(reloadBeamCfg, 40);

// -------------------- UTILS --------------------
function isUnloadedChunkError(e) {
  if (!e) return false;
  if (e.name === "LocationInUnloadedChunkError") return true;
  const text = e.toString?.() ?? "";
  return text.includes("LocationInUnloadedChunkError");
}

function pullEntityWithVelocity(entity, target, strength = 0.4) {
  const eLoc = entity.location;
  const direction = new Vec3({
    x: target.x - eLoc.x,
    y: target.y - eLoc.y,
    z: target.z - eLoc.z
  });
  const length = direction.magnitude();
  if (length === 0) return;

  const impulse = {
    x: (direction.x / length) * strength,
    y: (direction.y / length) * strength * 1.2,
    z: (direction.z / length) * strength
  };

  try {
    entity.clearVelocity();
    entity.applyImpulse(impulse);
  } catch (e) {
    console.warn(`Impulse error for ${entity.typeId}: ${e}`);
  }
}

// -------------------- MAIN LOOP --------------------
// Run every tick, no staggering.
system.runInterval(() => {
  const overworld = world.getDimension("overworld");

  const players = (cache.players && cache.players.length) ? cache.players : world.getPlayers();

  const stormHeads = [
    ...overworld.getEntities({ type: "decayed:storm_head" }),
    ...(cache.commandedWithers ?? [])
  ];

  if (!stormHeads.length) return;

  const tick = system.currentTick; // Use tick directly for any internal checks

  for (const stormHead of stormHeads) {
    const id = stormHead.id;

    try {
      const isCmd = stormHead.typeId === "decayed:commanded_wither";
      // const variant = stormHead.getComponent("minecraft:mark_variant")?.value ?? 0; // Not needed if no variant check

      // Disabled if sheared (or cmd out of allowed phase)
      // FIX: Removed ALL variant checks for commanded withers.
      // Every stage of commanded wither now uses the beam.
      if (stormHead.hasComponent("minecraft:is_sheared") || (isCmd && stormHead.hasTag("disabled_beam"))) {
        targetedBlocks.delete(id);
        triggeredBeams.delete(id);
        continue;
      }

      const sLoc = stormHead.location;
      const viewDir = stormHead.getViewDirection();

      // Heavy scan (cone check) — limited by maxDistance
      const nearby = stormHead.dimension.getEntities({ location: sLoc, maxDistance: beamCfg.maxDistance });

      // --- AI INTEGRATION ---
      // 0=Aggressive, 1=Defensive, 2=Siege
      const aiAction = stormHead.getDynamicProperty("q_last_action") ?? 0;
      const frustration = stormHead.getDynamicProperty("storm_frustration") ?? 0;

      let pullStrength = 0.4;
      let destroyRadius = Math.max(3, beamCfg.baseRadius); // Enforce MINIMUM Radius 3 (Eldritch Standard)

      if (aiAction === 0) pullStrength = beamCfg.pullAggressive; // Aggressive: Turbo Pull
      if (aiAction === 1) pullStrength = beamCfg.pullDefensive;  // Defensive: Repulsor Beam
      if (aiAction === 2) {
        pullStrength = beamCfg.pullSiege;         // Siege: Standard Pull
        destroyRadius = beamCfg.siegeRadius;      // Siege: Big radius
      }

      // FRUSTRATION BOOST: If failing to hit player, increase power
      pullStrength += (frustration * 0.05);

      for (const entity of nearby) {
        if (
          entity.hasComponent("projectile") ||
          ["minecraft:ender_dragon", "decayed:storm_head", "decayed:commanded_wither"].includes(entity.typeId)
        ) continue;

        // Ignore display entities completely (floating chunks visual)
        if (entity.typeId === "minecraft:display") continue;

        // Ignore clusters that haven't finished shaking
        if (entity.typeId === "decayed:cluster" && !entity.hasTag("cluster_finished_shaking")) continue;

        const eLoc = entity.location;
        const dx = eLoc.x - sLoc.x;
        const dy = eLoc.y - sLoc.y;
        const dz = eLoc.z - sLoc.z;
        const mag = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (mag === 0) continue;

        const dot = (dx * viewDir.x + dy * viewDir.y + dz * viewDir.z) / mag;
        if (dot > beamCfg.cosThreshold) {
          if (entity instanceof Player) {
            const gm = entity.getGameMode();
            if (gm === GameMode.creative || gm === GameMode.spectator) continue;
          }
          pullEntityWithVelocity(entity, sLoc, pullStrength);
        }
      }

      // SOUND ACTIVATION BASED ON BLOCK RAYCAST (not player hit)
      let hit = null;
      try {
        hit = stormHead.dimension.getBlockFromRay(sLoc, viewDir, { maxDistance: beamCfg.maxDistance });
      } catch (e) {
        if (isUnloadedChunkError(e)) {
          targetedBlocks.delete(id);
          continue;
        } else {
          console.warn(`getBlockFromRay error for ${stormHead.typeId}: ${e}`);
        }
      }

      const block = hit?.block;

      // Play activation sound once per cooldown
      if (hit && !triggeredBeams.has(id)) {
        triggeredBeams.add(id);

        for (const player of players) {
          const ddx = player.location.x - sLoc.x;
          const ddy = player.location.y - sLoc.y;
          const ddz = player.location.z - sLoc.z;
          if (ddx * ddx + ddy * ddy + ddz * ddz < beamCfg.soundRadiusSq) {
            try {
              player.playSound("mob.wither_storm.tractor_beam.activate", {
                location: sLoc,
                volume: 1,
                pitch: 1
              });
            } catch {}
          }
        }

        system.runTimeout(() => triggeredBeams.delete(id), 80);
      }

      const track = targetedBlocks.get(id);

      // Convert current hit block to a simple position, but only if chunk is loaded
      let blockPos = null;
      if (block && !IGNORED_BLOCKS.includes(block.typeId)) {
        try {
          const loc = block.location;
          blockPos = { x: loc.x, y: loc.y, z: loc.z };
        } catch (e) {
          if (isUnloadedChunkError(e)) {
            targetedBlocks.delete(id);
            continue;
          } else {
            console.warn(`Error reading block.location in beam: ${e}`);
          }
        }
      }

      if (blockPos) {
        // WORLD EATER LOGIC: Check for adjacency to maintain "Heat" (Duration)
        let newDuration = 1;
        let newOffsetIndex = 0; // Default reset

        // In Siege OR Aggressive Mode, we skip warm-up and start destroying immediately
        if (aiAction === StormAI.ACTION_SIEGE || aiAction === StormAI.ACTION_AGGRESSIVE) {
             newDuration = beamCfg.shortTicks + 1;
        }

        if (track) {
             const dx = Math.abs(track.pos.x - blockPos.x);
             const dy = Math.abs(track.pos.y - blockPos.y);
             const dz = Math.abs(track.pos.z - blockPos.z);
             
             // CRATER CONTINUITY:
             const distSq = dx*dx + dy*dy + dz*dz;
             
             // If continuity holds, preserve the index!
             if (distSq <= 100 || aiAction === StormAI.ACTION_SIEGE) {
                 newDuration = Math.min(track.duration + 1, beamCfg.longTicks + 5); 
                 newOffsetIndex = track.offsetIndex; // RESUME DESTRUCTION
             }
        }

        targetedBlocks.set(id, { pos: blockPos, duration: newDuration, offsetIndex: newOffsetIndex });

        const current = targetedBlocks.get(id);
        const { duration } = current;

        // --- DYNAMIC GRADUAL DESTRUCTION ---
        let destructionRate = 0;
        if (aiAction === StormAI.ACTION_AGGRESSIVE) destructionRate = 60; 
        else if (aiAction === StormAI.ACTION_DEFENSIVE) destructionRate = 10; 
        else if (aiAction === StormAI.ACTION_SIEGE) destructionRate = 120; 

        destructionRate += (frustration * 10);

        if (duration >= beamCfg.shortTicks) { 
            let leaderEntity = null;
            let leaderRelPos = null;
            let blocksProcessedThisTick = 0; 

            // ELDRITCH SCALE: Massive Radius
            const actualRadius = (aiAction === StormAI.ACTION_SIEGE) ? (destroyRadius + 2) : (destroyRadius + 1);
            const actualRadiusSq = actualRadius * actualRadius;

            // OPTIMIZED LOOP: Use precomputed offsets + Resume Index
            let idx = current.offsetIndex;
            
            while (idx < SPHERE_OFFSETS.length && blocksProcessedThisTick < destructionRate) {
                const off = SPHERE_OFFSETS[idx];
                idx++; // Always advance index

                // Skip if offset is outside current dynamic radius
                if (off.d2 > actualRadiusSq) continue;

                const targetPos = { x: blockPos.x + off.x, y: blockPos.y + off.y, z: blockPos.z + off.z };
                try {
                  const blk = stormHead.dimension.getBlock(targetPos);
                  if (blk && !IGNORED_BLOCKS.includes(blk.typeId)) {
                    const typeId = blk.typeId;
                    
                    blk.setType("minecraft:air");

                    if (blocksProcessedThisTick < 60) { // Safety cap for visual entities
                        const ent = createDisplayEntity(
                          stormHead.dimension,
                          { x: targetPos.x + 0.5, y: targetPos.y + 0.5, z: targetPos.z + 0.5 },
                          typeId
                        );
    
                        if (!leaderEntity) {
                          leaderEntity = ent;
                          leaderRelPos = { x: off.x, y: off.y, z: off.z };
                        } else if (ent && ent.id) {
                          const offset = { x: off.x - leaderRelPos.x, y: off.y - leaderRelPos.y, z: off.z - leaderRelPos.z };
                          ent.addTag("cluster_child");
                          clusterHierarchy.set(ent.id, { leader: leaderEntity, offset });
                        }
                    }
                    blocksProcessedThisTick++; 
                  }
                } catch (e) {
                  if (!isUnloadedChunkError(e)) console.warn(`Beam cluster block error: ${e}`);
                }
            }
            
            // Save the new index for next tick
            current.offsetIndex = idx;
        }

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

// stormHeadId -> { pos: {x,y,z}, duration: number }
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
// Run every tick, but stagger work per head via cfg.tickInterval.
system.runInterval(() => {
  const overworld = world.getDimension("overworld");

  const players = (cache.players && cache.players.length) ? cache.players : world.getPlayers();

  const stormHeads = [
    ...overworld.getEntities({ type: "decayed:storm_head" }),
    ...(cache.commandedWithers ?? [])
  ];

  if (!stormHeads.length) return;

  let headIndex = 0;
  const tick = system.currentTick;

  for (const stormHead of stormHeads) {
    // Stagger beam processing to avoid running all heads on the same tick
    if ((tick + headIndex) % beamCfg.tickInterval !== 0) {
      headIndex++;
      continue;
    }
    headIndex++;

    const id = stormHead.id;

    try {
      const isCmd = stormHead.typeId === "decayed:commanded_wither";
      const variant = stormHead.getComponent("minecraft:mark_variant")?.value ?? 0;

      // Disabled if sheared (or cmd out of allowed phase)
      if (stormHead.hasComponent("minecraft:is_sheared") || (isCmd && (variant < 15 || variant > 100))) {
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
      let destroyRadius = beamCfg.baseRadius;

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

        // In Siege Mode (World Eater), we skip warm-up and start destroying immediately
        if (aiAction === StormAI.ACTION_SIEGE) {
             newDuration = beamCfg.shortTicks + 1;
        }

        if (track) {
             const dx = Math.abs(track.pos.x - blockPos.x);
             const dy = Math.abs(track.pos.y - blockPos.y);
             const dz = Math.abs(track.pos.z - blockPos.z);
             
             // CRATER CONTINUITY:
             // If we just blasted a hole, the next hit might be deep inside the crater (distance > 1).
             // Allow a jump of up to 6 blocks (radius of destruction) to maintain heat.
             const distSq = dx*dx + dy*dy + dz*dz;
             
             // If we moved to a neighbor block OR jumped across the crater, keep the heat!
             if (distSq <= 36 || aiAction === StormAI.ACTION_SIEGE) {
                 newDuration = Math.min(track.duration + 1, beamCfg.longTicks + 5); 
             }
        }

        targetedBlocks.set(id, { pos: blockPos, duration: newDuration });

        const { duration } = targetedBlocks.get(id);

        // --- DYNAMIC GRADUAL DESTRUCTION ---
        // AI Action determines how many blocks are processed per tick
        let destructionRate = 0;
        if (aiAction === StormAI.ACTION_AGGRESSIVE) destructionRate = 40; // Fast stream
        else if (aiAction === StormAI.ACTION_DEFENSIVE) destructionRate = 10; // Weak stream
        else if (aiAction === StormAI.ACTION_SIEGE) destructionRate = 120; // Massive stream (World Eater)

        // FRUSTRATION BOOST: The angrier it gets, the faster it shreds
        destructionRate += (frustration * 10);

        // Always proceed with destruction as long as duration is sufficient (continuous shredding)
        if (duration >= beamCfg.shortTicks) { // Use shortTicks as minimum "active" duration
            // This ensures the beam is continuously eating as long as it's active.
            // No reset here, duration only increases if hitting new block.
            
            let leaderEntity = null;
            let leaderRelPos = null;
            let blocksProcessedThisTick = 0; // Count how many blocks we've destroyed this tick

            // ELDRITCH SCALE: Massive Radius
            const actualRadius = (aiAction === StormAI.ACTION_SIEGE) ? (destroyRadius + 2) : (destroyRadius + 1);

            for (let ox = -actualRadius; ox <= actualRadius; ox++) {
              for (let oy = -actualRadius; oy <= actualRadius; oy++) {
                for (let oz = -actualRadius; oz <= actualRadius; oz++) {
                  // Stop processing if we hit our per-tick rate limit
                  if (blocksProcessedThisTick >= destructionRate) break;

                  // Sphere shape
                  if (ox * ox + oy * oy + oz * oz > actualRadius * actualRadius) continue;

                if (ox * ox + oy * oy + oz * oz > actualRadius * actualRadius) continue;

                const targetPos = { x: blockPos.x + ox, y: blockPos.y + oy, z: blockPos.z + oz };
                try {
                  const blk = stormHead.dimension.getBlock(targetPos);
                  if (blk && !IGNORED_BLOCKS.includes(blk.typeId)) {
                    const typeId = blk.typeId;
                    
                    // 1. DESTROY THE WORLD
                    blk.setType("minecraft:air");

                    // 2. SMART VISUALS (Lag Prevention handled by Event Horizon + Burst Cap)
                    // We still limit *visible* debris to prevent overwhelming the client, but destroy all blocks.
                    // Spawn limit is still 60 for visual stream.
                    if (blocksProcessedThisTick < 60) { // Safety cap for visual entities
                        const ent = createDisplayEntity(
                          stormHead.dimension,
                          { x: targetPos.x + 0.5, y: targetPos.y + 0.5, z: targetPos.z + 0.5 },
                          typeId
                        );
    
                        if (!leaderEntity) {
                          leaderEntity = ent;
                          leaderRelPos = { x: ox, y: oy, z: oz };
                        } else if (ent && ent.id) {
                          const offset = { x: ox - leaderRelPos.x, y: oy - leaderRelPos.y, z: oz - leaderRelPos.z };
                          ent.addTag("cluster_child");
                          clusterHierarchy.set(ent.id, { leader: leaderEntity, offset });
                        }
                    }
                    blocksProcessedThisTick++; // Increment counter for ALL processed blocks (destroyed or spawned)
                  }
                } catch (e) {
                  if (!isUnloadedChunkError(e)) console.warn(`Beam cluster block error: ${e}`);
                }
              }
            }
          }
        } else if (duration === beamCfg.shortTicks) {
          try {
            const blk = stormHead.dimension.getBlock(blockPos);
            if (blk && !IGNORED_BLOCKS.includes(blk.typeId)) {
              const typeId = blk.typeId;
              blk.setType("minecraft:air");
              createDisplayEntity(
                stormHead.dimension,
                { x: blockPos.x + 0.5, y: blockPos.y + 0.5, z: blockPos.z + 0.5 },
                typeId
              );
            }
          } catch (e) {
            if (isUnloadedChunkError(e)) targetedBlocks.delete(id);
            else console.warn(`Beam single block error: ${e}`);
          }
        }
      } else {
        targetedBlocks.delete(id);
      }
    } catch (e) {
      if (isUnloadedChunkError(e)) {
        targetedBlocks.delete(id);
        triggeredBeams.delete(id);
      } else {
        console.warn(`Unexpected beam error for ${stormHead.typeId}: ${e}`);
      }
    }
  }
}, 3);

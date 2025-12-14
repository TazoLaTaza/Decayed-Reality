import { world, system, Player, GameMode } from "@minecraft/server";
import { createDisplayEntity } from "./clusters/displayEntity.js";
import { Vec3 } from "./utils/Vec3.js";
import { clusterHierarchy } from "./systems/clusterData.js";
import { StormAI } from "./systems/stormAI.js";

const SHORT_DURATION_THRESHOLD = 15;
const LONG_DURATION_THRESHOLD = 20;
const MAX_BEAM_DISTANCE = 60;
const BEAM_TICK_INTERVAL = 2; // Spread heavy scans across ticks
const CHUNK_RADIUS = 1;
const COS_THRESHOLD = Math.cos(15 * Math.PI / 180);
const IGNORED_BLOCKS = [
  "minecraft:air", "minecraft:water", "minecraft:flowing_water",
  "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire",
  "minecraft:bedrock", "minecraft:barrier", "minecraft:end_portal_frame"
];

// stormHeadId -> { pos: {x,y,z}, duration: number }
const targetedBlocks = new Map();
const triggeredBeams = new Set(); // stormHeadId set for sound cooldown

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

system.runInterval(() => {
  const overworld = world.getDimension("overworld");
  const players = world.getPlayers();
  const stormHeads = [
    ...overworld.getEntities({ type: "decayed:storm_head" }),
    ...overworld.getEntities({ type: "decayed:commanded_wither" })
  ];

  if (!stormHeads.length) return;

  let headIndex = 0;

  for (const stormHead of stormHeads) {
    // Stagger beam processing to avoid running all heads on the same tick
    if ((system.currentTick + headIndex) % BEAM_TICK_INTERVAL !== 0) {
      headIndex++;
      continue;
    }
    headIndex++;

    const id = stormHead.id;

    try {
      const isCmd = stormHead.typeId === "decayed:commanded_wither";
      const variant = stormHead.getComponent("minecraft:mark_variant")?.value ?? 0;

      if (stormHead.hasComponent("minecraft:is_sheared") || (isCmd && (variant < 15 || variant > 100))) {
        targetedBlocks.delete(id);
        triggeredBeams.delete(id);
        continue;
      }

      const sLoc = stormHead.location;
      const viewDir = stormHead.getViewDirection();
      const nearby = stormHead.dimension.getEntities({ location: sLoc, maxDistance: MAX_BEAM_DISTANCE });

      // --- AI INTEGRATION ---
      // 0=Aggressive, 1=Defensive, 2=Siege
      const aiAction = stormHead.getDynamicProperty("q_last_action") ?? 0;
      
      let pullStrength = 0.4;
      let destroyRadius = CHUNK_RADIUS;

      if (aiAction === 0) pullStrength = 0.7;  // Aggressive: Turbo Pull
      if (aiAction === 1) pullStrength = -0.8; // Defensive: Repulsor Beam
      if (aiAction === 2) {
          pullStrength = 0.4; // Siege: Standard Pull
          destroyRadius = 2;  // Siege: World Eater (Double Radius)
      }

      let beamTriggered = false;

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
        if (dot > COS_THRESHOLD) {
          if (entity instanceof Player) {
            const gm = entity.getGameMode();
            if (gm === GameMode.creative || gm === GameMode.spectator) continue;
            beamTriggered = true;
          }
          pullEntityWithVelocity(entity, sLoc, pullStrength);
        }
      }

      // SOUND ACTIVATION BASED ON BLOCK RAYCAST (not player hit)
      let hit = null;
      try {
        hit = stormHead.dimension.getBlockFromRay(sLoc, viewDir, { maxDistance: MAX_BEAM_DISTANCE });
      } catch (e) {
        if (isUnloadedChunkError(e)) {
          // Chunk along the ray is unloaded; stop tracking this beam target for now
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
          const dx = player.location.x - sLoc.x;
          const dy = player.location.y - sLoc.y;
          const dz = player.location.z - sLoc.z;
          if (dx * dx + dy * dy + dz * dz < 1600) { // 40 block radius
            try {
              player.playSound("mob.wither_storm.tractor_beam.activate", {
                location: sLoc,
                volume: 1,
                pitch: 1
              });
            } catch (_) {}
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
            // The block is in an unloaded chunk; stop tracking it
            targetedBlocks.delete(id);
            continue;
          } else {
            console.warn(`Error reading block.location in beam: ${e}`);
          }
        }
      }

      if (blockPos) {
        if (
          !track ||
          track.pos.x !== blockPos.x ||
          track.pos.y !== blockPos.y ||
          track.pos.z !== blockPos.z
        ) {
          // New targeted block
          targetedBlocks.set(id, { pos: blockPos, duration: 1 });
        } else {
          // Same block, increase duration
          track.duration++;
        }

        const current = targetedBlocks.get(id);
        const { pos, duration } = current;

        if (duration === LONG_DURATION_THRESHOLD) {
          let leaderEntity = null;
          let leaderRelPos = null; // {x, y, z} relative to 'pos'

          // Destroy a small 3D cluster around the targeted block
          for (let ox = -destroyRadius; ox <= destroyRadius; ox++) {
            for (let oy = -destroyRadius; oy <= destroyRadius; oy++) {
              for (let oz = -destroyRadius; oz <= destroyRadius; oz++) {
                if (ox * ox + oy * oy + oz * oz > destroyRadius * destroyRadius) continue;
                const targetPos = { x: pos.x + ox, y: pos.y + oy, z: pos.z + oz };
                try {
                  const blk = stormHead.dimension.getBlock(targetPos);
                  if (blk && !IGNORED_BLOCKS.includes(blk.typeId)) {
                    const typeId = blk.typeId;
                    blk.setType("minecraft:air");
                    
                    const ent = createDisplayEntity(
                      stormHead.dimension,
                      { x: targetPos.x + 0.5, y: targetPos.y + 0.5, z: targetPos.z + 0.5 },
                      typeId
                    );
                    
                    if (!leaderEntity) {
                      leaderEntity = ent;
                      leaderRelPos = { x: ox, y: oy, z: oz };
                    } else if (ent && ent.id) {
                      // Calculate offset relative to leader
                      const offset = {
                        x: ox - leaderRelPos.x,
                        y: oy - leaderRelPos.y,
                        z: oz - leaderRelPos.z
                      };
                      
                      // Mark as child and store relationship
                      ent.addTag("cluster_child");
                      clusterHierarchy.set(ent.id, { 
                        leader: leaderEntity, 
                        offset: offset 
                      });
                    }

                  }
                } catch (e) {
                  if (isUnloadedChunkError(e)) {
                    // That block is in an unloaded chunk; just skip
                  } else {
                    console.warn(`Beam cluster block error: ${e}`);
                  }
                }
              }
            }
          }
        } else if (duration === SHORT_DURATION_THRESHOLD) {
          // Destroy just the single targeted block
          try {
            const blk = stormHead.dimension.getBlock(pos);
            if (blk && !IGNORED_BLOCKS.includes(blk.typeId)) {
              const typeId = blk.typeId;
              blk.setType("minecraft:air");
              createDisplayEntity(
                stormHead.dimension,
                { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 },
                typeId
              );
            }
          } catch (e) {
            if (isUnloadedChunkError(e)) {
              // Target block moved into an unloaded chunk; drop the target
              targetedBlocks.delete(id);
            } else {
              console.warn(`Beam single block error: ${e}`);
            }
          }
        }
      } else {
        // No valid hit block -> clear tracking
        targetedBlocks.delete(id);
      }
    } catch (e) {
      if (isUnloadedChunkError(e)) {
        // Storm head or its target is in an unloaded chunk; stop tracking
        targetedBlocks.delete(id);
        triggeredBeams.delete(id);
      } else {
        console.warn(`Unexpected beam error for ${stormHead.typeId}: ${e}`);
      }
    }
  }
}, BEAM_TICK_INTERVAL);

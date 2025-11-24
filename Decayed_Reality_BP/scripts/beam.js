import { world, system, Player, GameMode } from "@minecraft/server";
import { createDisplayEntity } from "./clusters/displayEntity.js";
import { Vec3 } from "./utils/Vec3.js";

const SHORT_DURATION_THRESHOLD = 20;
const LONG_DURATION_THRESHOLD = 40;
const MAX_BEAM_DISTANCE = 60;
const CHUNK_RADIUS = 1;
const COS_THRESHOLD = Math.cos(15 * Math.PI / 180);
const IGNORED_BLOCKS = [
  "minecraft:air", "minecraft:water", "minecraft:flowing_water",
  "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire",
  "minecraft:bedrock", "minecraft:barrier", "minecraft:end_portal_frame"
];

const targetedBlocks = new Map(); // stormHeadId -> { block, duration }
const triggeredBeams = new Set(); // stormHeadId set for sound cooldown

function pullEntityWithVelocity(entity, target, strength = 0.2) {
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
  const stormHeads = [...overworld.getEntities({ type: "decayed:storm_head" }),
    ...overworld.getEntities({ type: "decayed:commanded_wither" })
  ];

  for (const stormHead of stormHeads) {
    const id = stormHead.id;
    const isCmd = stormHead.typeId === "decayed:commanded_wither";
    const variant = stormHead.getComponent("minecraft:mark_variant")?.value ?? 0;

    if (stormHead.hasComponent("minecraft:is_sheared") || (isCmd && (variant < 15 || variant > 100))) {
      targetedBlocks.delete(id);
      triggeredBeams.delete(id);
      continue;
    }

    const sLoc = stormHead.location;
    const viewDir = stormHead.getViewDirection();
    const nearby = stormHead.dimension.getEntities({ location: sLoc, maxDistance: 60 });

    let beamTriggered = false;

    for (const entity of nearby) {
      if (entity.hasComponent("projectile") || ["minecraft:ender_dragon", "decayed:storm_head", "decayed:commanded_wither"].includes(entity.typeId))
        continue;
      // Ignore display entities completely (floating chunks visual)
if (entity.typeId === "minecraft:display") continue;

// Ignore clusters that haven't finished shaking
if (entity.typeId === "decayed:cluster" && !entity.hasTag("cluster_finished_shaking"))
    continue;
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
        pullEntityWithVelocity(entity, sLoc);
      }
    }

// SOUND ACTIVATION BASED ON BLOCK RAYCAST (not player hit)
const hit = stormHead.dimension.getBlockFromRay(sLoc, viewDir, { maxDistance: MAX_BEAM_DISTANCE });
const block = hit?.block;

// Play activation sound once per cooldown
if (hit && !triggeredBeams.has(id)) {
    triggeredBeams.add(id);

    for (const player of world.getPlayers()) {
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

    if (block && !IGNORED_BLOCKS.includes(block.typeId)) {
      if (!track || block.location.x !== track.block.location.x || block.location.y !== track.block.location.y || block.location.z !== track.block.location.z) {
        targetedBlocks.set(id, { block, duration: 1 });
      } else {
        track.duration++;
      }

      const { duration } = targetedBlocks.get(id);

      if (duration === LONG_DURATION_THRESHOLD) {
        for (let x = -CHUNK_RADIUS; x <= CHUNK_RADIUS; x++) {
          for (let y = -CHUNK_RADIUS; y <= CHUNK_RADIUS; y++) {
            for (let z = -CHUNK_RADIUS; z <= CHUNK_RADIUS; z++) {
              if (x * x + y * y + z * z > CHUNK_RADIUS * CHUNK_RADIUS) continue;
              const pos = { x: block.location.x + x, y: block.location.y + y, z: block.location.z + z };
              try {
                const blk = stormHead.dimension.getBlock(pos);
                if (blk && !IGNORED_BLOCKS.includes(blk.typeId)) {
                  blk.setType("minecraft:air");
                  createDisplayEntity(stormHead.dimension, blk.location, blk.typeId);
                }
              } catch (_) {}
            }
          }
        }
      } else if (duration === SHORT_DURATION_THRESHOLD) {
        try {
          const typeId = block.typeId;
          block.setType("minecraft:air");
          createDisplayEntity(stormHead.dimension, block.location, typeId);
        } catch (_) {}
      }
    } else {
      targetedBlocks.delete(id);
    }
  }
}, 1);

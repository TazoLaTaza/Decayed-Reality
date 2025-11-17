import { world, system, Player, GameMode } from "@minecraft/server";
import { createDisplayEntity } from "./displayEntity.js";
import { Vec3 } from "./Vec3";
const SHORT_DURATION_THRESHOLD = 10; // Ticks for single block pickup (1 second)
const LONG_DURATION_THRESHOLD = 20; // Ticks for chunk pickup (3 seconds)
const MAX_BEAM_DISTANCE = 60; // Max distance the beam can reach
const CHUNK_RADIUS = 1; // Radius for chunk pickup (1 = 3x3x3)
const COS_THRESHOLD = Math.cos(25 * Math.PI / 180); // 25° cone instead of 7°
const IGNORED_BLOCKS = [
    "minecraft:air", "minecraft:water", "minecraft:flowing_water",
    "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire",
    "minecraft:bedrock", "minecraft:barrier", "minecraft:end_portal_frame"
];
// Using a Map to track multiple storm heads independently
const targetedBlocks = new Map(); // Map<stormHeadId, { block, duration }>
/**
 * Pulls non-player entities toward a target location using applyImpulse.
 */
function pullEntityWithVelocity(entity, target, strength = 0.2) {
    const eLoc = entity.location;
    // Calculate direction vector from entity to target
    const direction = {
        x: target.x - eLoc.x,
        y: target.y - eLoc.y,
        z: target.z - eLoc.z
    };
    // Normalize the direction vector
    const length = new Vec3(direction).magnitude();
    if (length === 0)
        return; // Prevent division by zero
    direction.x /= length;
    direction.y /= length;
    direction.z /= length;
    // Scale the direction vector by the strength (with a slight boost on Y-axis)
    const impulseVector = {
        x: direction.x * strength,
        y: direction.y * strength * 1.2, // Slightly stronger Y-axis pull
        z: direction.z * strength
    };
    try {
        // Apply the impulse to the entity
        entity.clearVelocity();
        entity.applyImpulse(impulseVector);
    }
    catch (error) {
        console.warn(`Failed to apply impulse for ${entity.typeId}: ${error}`);
    }
}
system.runInterval(() => {
    const overworld = world.getDimension("minecraft:overworld");
    const stormHeads = [...overworld.getEntities({ type: "decayed:storm_head" }),
        ...overworld.getEntities({ type: "decayed:commanded_wither" })
    ];
    for (const stormHead of stormHeads) {
const isCommanded = stormHead.typeId === "decayed:commanded_wither";
const variant = stormHead.getComponent("minecraft:mark_variant")?.value ?? 0;

// If it's sheared → disable beam for all
if (stormHead.hasComponent("minecraft:is_sheared")) {
    targetedBlocks.delete(stormHead.id);
    continue;
}

// ONLY commanded withers use variant gating
if (isCommanded && (variant < 15 || variant > 100)) {
    targetedBlocks.delete(stormHead.id);
    continue;
}
        const viewDir = stormHead.getViewDirection();
        const sLoc = stormHead.location;
        // --- ENTITY PULLING LOGIC (Original) ---
        const nearbyEntities = stormHead.dimension.getEntities({ location: sLoc, maxDistance: 60 });
        nearbyEntities.forEach(entity => {
            const type = entity.typeId;
            if (entity.hasComponent("projectile") || type === "minecraft:ender_dragon" || type === "decayed:storm_head" || type === "decayed:commanded_wither")
                return;
            const eLoc = entity.location;
            const mag = new Vec3(eLoc)
                .subtract(sLoc)
                .magnitude();
            if (mag === 0)
                return;
            const dot = new Vec3(eLoc)
                .subtract(sLoc)
                .dot(viewDir) / mag;
            if (dot > COS_THRESHOLD) {
                if (entity instanceof Player) {
                    if (entity.getGameMode() === GameMode.creative || entity.getGameMode() === GameMode.spectator)
                        return;
                }
                pullEntityWithVelocity(entity, sLoc); // 0.2 strength
            }
        });
        // Chonker logic
        const raycastResult = stormHead.dimension.getBlockFromRay(sLoc, viewDir, { maxDistance: MAX_BEAM_DISTANCE });
        const hitBlock = raycastResult?.block;
        const targetedBlockInfo = targetedBlocks.get(stormHead.id);
        if (hitBlock && !IGNORED_BLOCKS.includes(hitBlock.typeId)) {
            // If looking at a new block, reset the timer.
            if (targetedBlockInfo?.block.location.x !== hitBlock.location.x ||
                targetedBlockInfo?.block.location.y !== hitBlock.location.y ||
                targetedBlockInfo?.block.location.z !== hitBlock.location.z) {
                targetedBlocks.set(stormHead.id, { block: hitBlock, duration: 1 });
            }
            else {
                // Increment duration for the currently targeted block.
                targetedBlockInfo.duration++;
            }
            const { block, duration } = targetedBlocks.get(stormHead.id);
            // Check for LONG duration (chunk pickup)
            if (duration === LONG_DURATION_THRESHOLD) {
                for (let x = -CHUNK_RADIUS; x <= CHUNK_RADIUS; x++) {
                    for (let y = -CHUNK_RADIUS; y <= CHUNK_RADIUS; y++) {
                        for (let z = -CHUNK_RADIUS; z <= CHUNK_RADIUS; z++) {
                            if ((x * x) + (y * y) + (z * z) > (CHUNK_RADIUS * CHUNK_RADIUS)) {
                                continue;
                            }
                            const pos = { x: block.location.x + x, y: block.location.y + y, z: block.location.z + z };
                            try {
                                const chunkBlock = stormHead.dimension.getBlock(pos);
                                if (chunkBlock && !IGNORED_BLOCKS.includes(chunkBlock.typeId)) {
                                    const typeId = chunkBlock.typeId;
                                    chunkBlock.setType('minecraft:air');
                                    createDisplayEntity(stormHead.dimension, chunkBlock.location, typeId);
                                }
                            }
                            catch (e) { }
                        }
                    }
                }
            }
            // Check for SHORT duration (single block pickup)
            else if (duration === SHORT_DURATION_THRESHOLD) {
                try {
                    const typeId = block.typeId;
                    block.setType('minecraft:air');
                    createDisplayEntity(stormHead.dimension, block.location, typeId);
                }
                catch (e) { }
            }
        }
        else {
            // Beam is not hitting a valid block, remove from tracking.
            targetedBlocks.delete(stormHead.id);
        }
    }
}, 1);

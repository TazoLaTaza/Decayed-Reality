import { system, world } from "@minecraft/server";
import { tryGenerateBowels, getBowelsSpawn } from "./bowelsGenerator.js";

// =============================================================================
// Bowels Portal System
// Detects when a player is near the belly of a devour phase 7 Wither Storm
// and teleports them into the bowels custom dimension.
// =============================================================================

const BOWELS_DIM_ID = "decayed:bowels";
const CHECK_INTERVAL = 10;           // check every 10 ticks (0.5s)
const BELLY_RADIUS = 5;              // blocks — proximity trigger radius
const TELEPORT_COOLDOWN = 200;       // 10 seconds between teleports
const EXIT_RADIUS = 3;               // blocks — proximity to command block to exit

// Belly offset from the wither storm entity position (in blocks).
// Derived from the devour phase 7 model bone hierarchy:
//   storm_devour_body [-24,1,88] → phases [-46,0,0] → belly_growth [-212,-139,0] → belly [0,0.2,0]
// Total pixel offset: [-282, -137.8, 88] → divide by 16 for blocks
const BELLY_OFFSET = { x: -17.6, y: -8.6, z: 5.5 };

// Command block position in the bowels arena (center pedestal top)
const COMMAND_BLOCK_POS = { x: 0, y: 69, z: 0 };

// Cooldown tracking
const portalCooldown = new Map();  // playerId → tick of last teleport

// Return position tracking — save where the player was before entering
const returnPositions = new Map(); // playerId → { x, y, z, dimensionId }

// =============================================================================
// Storm detection: find devour phase 7 storms (skin_id==3, variant>=22)
// =============================================================================
function getDevourPhase7Storms(dimension) {
    const storms = [];
    try {
        // The wither storm overrides minecraft:ender_dragon
        for (const entity of dimension.getEntities({ type: "minecraft:ender_dragon" })) {
            if (!entity.isValid) continue;
            try {
                const skinId = entity.getComponent("minecraft:skin_id")?.value;
                const variant = entity.getComponent("minecraft:variant")?.value;
                if (skinId === 3 && variant >= 22) {
                    storms.push(entity);
                }
            } catch { }
        }
    } catch { }
    return storms;
}

// =============================================================================
// Calculate belly world position from storm entity position + model offset
// =============================================================================
function getBellyWorldPos(stormEntity) {
    const pos = stormEntity.location;
    const rot = stormEntity.getRotation();
    
    // Rotate the belly offset by the entity's Y rotation (heading)
    const yaw = (rot.y * Math.PI) / 180;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    // Bedrock left-handed: rotate the offset around Y axis
    const rx = BELLY_OFFSET.x * cosY - BELLY_OFFSET.z * sinY;
    const rz = BELLY_OFFSET.x * sinY + BELLY_OFFSET.z * cosY;

    return {
        x: pos.x + rx,
        y: pos.y + BELLY_OFFSET.y,
        z: pos.z + rz,
    };
}

// =============================================================================
// Distance check (squared, no sqrt needed)
// =============================================================================
function distSq(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return dx * dx + dy * dy + dz * dz;
}

// =============================================================================
// Teleport player INTO the bowels
// =============================================================================
async function enterBowels(player) {
    const pid = player.id;
    portalCooldown.set(pid, system.currentTick);

    // Save return position
    returnPositions.set(pid, {
        x: player.location.x,
        y: player.location.y,
        z: player.location.z,
        dimensionId: player.dimension.id,
    });

    // Camera fade to deep pink
    try {
        player.runCommand("camera @s fade time 0.5 3 0.5 color 255 20 147");
        player.runCommand("title @s times 1 60 10");
        player.runCommand("title @s title §4§lEntering the Bowels§r");
        player.runCommand("title @s actionbar §cThe heart of the storm beats around you...");
    } catch { }

    // Get bowels dimension
    const bowelsDim = world.getDimension(BOWELS_DIM_ID);

    // Generate arena if needed (async, waits for completion)
    await tryGenerateBowels(bowelsDim);

    // Teleport after a brief delay for the fade
    system.runTimeout(() => {
        try {
            const spawn = getBowelsSpawn();
            player.teleport(spawn, { dimension: bowelsDim, keepVelocity: false });

            // Apply fog
            system.runTimeout(() => {
                try {
                    player.runCommand("fog @s push decayed:bowels_fog bowels_fog_layer");
                } catch { }
            }, 10);

            // Play ambient sound
            try {
                player.runCommand("playsound bowels.ambient @s ~ ~ ~ 1.0 1.0");
            } catch { }
        } catch (e) {
            console.error("[Bowels] Failed to teleport player:", e);
        }
    }, 15);
}

// =============================================================================
// Teleport player OUT of the bowels (back to overworld)
// =============================================================================
function exitBowels(player) {
    const pid = player.id;
    portalCooldown.set(pid, system.currentTick);

    try {
        player.runCommand("camera @s fade time 0.5 2 0.5 color 20 0 40");
        player.runCommand("title @s times 1 40 10");
        player.runCommand("title @s title §d§lEscaping the Storm§r");
    } catch { }

    system.runTimeout(() => {
        try {
            // Remove bowels fog
            player.runCommand("fog @s remove bowels_fog_layer");
        } catch { }

        const ret = returnPositions.get(pid);
        const targetDim = ret
            ? world.getDimension(ret.dimensionId)
            : world.getDimension("minecraft:overworld");
        const targetPos = ret
            ? { x: ret.x, y: ret.y, z: ret.z }
            : { x: 0, y: 70, z: 0 };

        try {
            player.teleport(targetPos, { dimension: targetDim, keepVelocity: false });
        } catch (e) {
            console.error("[Bowels] Failed to exit player:", e);
        }

        returnPositions.delete(pid);
    }, 15);
}

// =============================================================================
// Main tick loop
// =============================================================================
system.runInterval(() => {
    const tick = system.currentTick;

    for (const player of world.getPlayers()) {
        if (!player?.isValid) continue;
        const pid = player.id;

        // Check cooldown
        const lastTp = portalCooldown.get(pid) ?? 0;
        if (tick - lastTp < TELEPORT_COOLDOWN) continue;

        // --- CASE 1: Player in overworld, check proximity to storm belly ---
        if (player.dimension.id !== BOWELS_DIM_ID) {
            const storms = getDevourPhase7Storms(player.dimension);
            for (const storm of storms) {
                const bellyPos = getBellyWorldPos(storm);
                if (distSq(player.location, bellyPos) <= BELLY_RADIUS * BELLY_RADIUS) {
                    enterBowels(player);
                    break;
                }
            }
        }

        // --- CASE 2: Player in bowels, check proximity to command block to exit ---
        if (player.dimension.id === BOWELS_DIM_ID) {
            if (distSq(player.location, COMMAND_BLOCK_POS) <= EXIT_RADIUS * EXIT_RADIUS) {
                // Player reached the command block — exit
                exitBowels(player);
            }
        }
    }
}, CHECK_INTERVAL);

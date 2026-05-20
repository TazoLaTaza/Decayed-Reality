import { system, world, BlockPermutation } from "@minecraft/server";

// =============================================================================
// Bowels Arena Generator
// One-shot generator that builds the organic interior of the Wither Storm.
// Uses system.runJob() generator pattern (same as endertownGenerator.js).
// =============================================================================

const BOWELS_CENTER = { x: 0, y: 64, z: 0 };
const ARENA_RADIUS = 16;  // 32×32 arena
const ARENA_HEIGHT = 16;
const SPAWN_POS = { x: 0, y: 65, z: 0 };

// Organic block palette
const FLESH_BLOCKS = [
    "minecraft:nether_wart_block",
    "minecraft:crimson_stem",
    "minecraft:stripped_crimson_stem",
];
const FLOOR_BLOCK = "minecraft:crimson_nylium";
const LIGHT_BLOCK = "minecraft:shroomlight";
const CEILING_BLOCK = "minecraft:nether_wart_block";
const PEDESTAL_BLOCK = "minecraft:crying_obsidian";
const COMMAND_BLOCK = "minecraft:command_block";

// Simple seeded hash for deterministic block variety
function hash(x, y, z) {
    let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0;
    h = ((h ^ (h >> 13)) * 1103515245) | 0;
    return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

let failCount = 0;
let successCount = 0;
let lastError = "";

function setBlock(dim, x, y, z, typeId) {
    try {
        const block = dim.getBlock({ x, y, z });
        if (block) {
            block.setType(typeId);
            successCount++;
        } else {
            failCount++;
        }
    } catch (e) {
        failCount++;
        lastError = String(e);
    }
}

// =============================================================================
// Organic arena shape: ellipsoid cavity carved into netherwart
// =============================================================================
function* generateBowelsArena(dimension) {
    console.info("[Bowels] Starting arena generation...");
    failCount = 0;
    successCount = 0;
    lastError = "";

    const cx = BOWELS_CENTER.x;
    const cy = BOWELS_CENTER.y;
    const cz = BOWELS_CENTER.z;
    const r = ARENA_RADIUS;
    const h = ARENA_HEIGHT;

    // Pass 1: Build the solid organic shell
    for (let x = -r - 2; x <= r + 2; x++) {
        for (let z = -r - 2; z <= r + 2; z++) {
            for (let y = -2; y <= h + 2; y++) {
                const wx = cx + x;
                const wy = cy + y;
                const wz = cz + z;

                // Ellipsoid check: is this point inside the cavity?
                const dx = x / r;
                const dy = (y - h / 2) / (h / 2);
                const dz = z / r;
                const dist = dx * dx + dy * dy + dz * dz;

                if (dist > 1.0) {
                    // Outside cavity — solid organic wall
                    const rng = hash(wx, wy, wz);
                    if (rng < 0.05) {
                        setBlock(dimension, wx, wy, wz, LIGHT_BLOCK);
                    } else {
                        const fleshIdx = Math.floor(hash(wx + 1, wy, wz) * FLESH_BLOCKS.length);
                        setBlock(dimension, wx, wy, wz, FLESH_BLOCKS[fleshIdx]);
                    }
                }
                // else: leave as air (void dimension is already air)
            }
        }
        yield; // yield per X-column to prevent watchdog
    }

    // Pass 2: Floor surface — crimson nylium for the bottom of the cavity
    for (let x = -r; x <= r; x++) {
        for (let z = -r; z <= r; z++) {
            const dx = x / r;
            const dz = z / r;
            if (dx * dx + dz * dz > 0.9) continue; // skip corners

            setBlock(dimension, cx + x, cy, cz + z, FLOOR_BLOCK);
        }
        yield;
    }

    // Pass 3: Command block pedestal in the center
    // Pillar: 3 blocks of crying obsidian + command block on top
    for (let y = 0; y <= 3; y++) {
        setBlock(dimension, cx, cy + 1 + y, cz, PEDESTAL_BLOCK);
    }
    setBlock(dimension, cx, cy + 5, cz, COMMAND_BLOCK);
    yield;

    // Pass 4: Veins / tendrils hanging from ceiling (decorative)
    for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2;
        const vr = r * 0.6;
        const vx = Math.floor(cx + Math.cos(angle) * vr);
        const vz = Math.floor(cz + Math.sin(angle) * vr);
        const topY = cy + h - 1;

        // Hanging tendril 2-5 blocks long
        const len = 2 + Math.floor(hash(vx, topY, vz) * 4);
        for (let dy = 0; dy < len; dy++) {
            setBlock(dimension, vx, topY - dy, vz, "minecraft:crimson_stem");
        }
    }
    yield;

    world.sendMessage(`§5[Bowels Debug]§f Block placement complete. Success: §a${successCount}§f, Failures: §c${failCount}`);
    if (failCount > 0) {
        world.sendMessage(`§5[Bowels Debug]§c Last block error: ${lastError}`);
    }

    console.info("[Bowels] Arena generation complete.");
}

// =============================================================================
// Public API
// =============================================================================
let generating = false;

function isGenerated() {
    return world.getDynamicProperty("bowels_generated") === true;
}

function markGenerated() {
    world.setDynamicProperty("bowels_generated", true);
}

export function getBowelsSpawn() {
    return { ...SPAWN_POS };
}

export function tryGenerateBowels(dimension) {
    if (isGenerated() || generating) {
        world.sendMessage("§5[Bowels Debug]§e Generation already complete or currently running.");
        return Promise.resolve(true);
    }
    generating = true;

    return new Promise((resolve) => {
        system.run(async () => {
            world.sendMessage("§5[Bowels Debug]§f Initiating bowels generation...");
            const tickingAreaId = "bowels_generation_area";
            try {
                world.sendMessage("§5[Bowels Debug]§7 Creating ticking area...");
                // Preload the entire generation zone to prevent getBlock from returning undefined/throwing errors
                await world.tickingAreaManager.createTickingArea(tickingAreaId, {
                    dimension: dimension,
                    from: { 
                        x: BOWELS_CENTER.x - ARENA_RADIUS - 4, 
                        y: BOWELS_CENTER.y - 2, 
                        z: BOWELS_CENTER.z - ARENA_RADIUS - 4 
                    },
                    to: { 
                        x: BOWELS_CENTER.x + ARENA_RADIUS + 4, 
                        y: BOWELS_CENTER.y + ARENA_HEIGHT + 4, 
                        z: BOWELS_CENTER.z + ARENA_RADIUS + 4 
                    }
                });
                world.sendMessage("§5[Bowels Debug]§a Ticking area created successfully!");
            } catch (e) {
                world.sendMessage("§5[Bowels Debug]§c Error creating ticking area: " + e);
                console.warn("[Bowels] Warning creating ticking area: " + e);
            }

            system.runJob((function* () {
                try {
                    world.sendMessage("§5[Bowels Debug]§7 Running block generation job...");
                    yield* generateBowelsArena(dimension);
                    
                    // Clean up the ticking area after generation is complete
                    try {
                        world.tickingAreaManager.removeTickingArea(tickingAreaId);
                        world.sendMessage("§5[Bowels Debug]§7 Ticking area removed.");
                    } catch (e) {
                        world.sendMessage("§5[Bowels Debug]§c Error removing ticking area: " + e);
                    }

                    markGenerated();
                    generating = false;
                    world.sendMessage("§5[Bowels Debug]§a Generation complete! Teleporting now...");
                    resolve(true);
                } catch (jobError) {
                    world.sendMessage("§5[Bowels Debug]§c Error during generation job: " + jobError);
                    generating = false;
                    resolve(false);
                }
            })());
        });
    });
}

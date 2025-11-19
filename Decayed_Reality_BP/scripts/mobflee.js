import { world, system } from "@minecraft/server";

// =====================================================
// CONFIG
// =====================================================

const BASE_FLEE_STRENGTH = 0.20;
const RANDOM_SWAY = 0.10;
const RANDOM_OFFSET_STRENGTH = 0.20;

const GRAVITY_FIX = -0.20;
const FALL_SPEED = -0.45;

const TICK_RATE = 2;

// Base detection radii
const BASE_RADIUS_DRAGON = 80;
const BASE_RADIUS_WITHER = 35;

// Base flee distance
const FLEE_DISTANCE_MIN = 55;
const FLEE_DISTANCE_MAX = 70;

const FLYING_MOBS = [
    "minecraft:phantom",
    "minecraft:bat",
    "minecraft:allay",
    "minecraft:vex",
    "minecraft:parrot"
];

const IMMUNE_MOBS = [
    "minecraft:enderman",
    "minecraft:armor_stand",
    "minecraft:iron_golem",
    "minecraft:wolf",
    "minecraft:warden"
];

const NON_SOLID = [
    "minecraft:air",
    "minecraft:water",
    "minecraft:flowing_water",
    "minecraft:grass",
    "minecraft:short_grass",
    "minecraft:tall_grass",
    "minecraft:fern",
    "minecraft:large_fern",
    "minecraft:snow_layer",
    "minecraft:carpet",
    "minecraft:dandelion",
    "minecraft:poppy",
    "minecraft:red_flower",
    "minecraft:yellow_flower"
];

// Per-mob noise so they don't sync
const fleeNoise = new Map();


// =====================================================
// MAIN LOOP
// =====================================================
system.runInterval(() => {
    const overworld = world.getDimension("overworld");

    // Only real mobs (NO players, NO armor stands, NO immune mobs)
    const mobs = overworld.getEntities({ families: ["mob"] })
        .filter(e => !IMMUNE_MOBS.includes(e.typeId));

    const dragons = overworld.getEntities({ type: "minecraft:ender_dragon" });
    const withers = overworld.getEntities({ type: "decayed:commanded_wither" });

    if (dragons.length === 0 && withers.length === 0) return;

    for (const mob of mobs) {
        if (!mob.isValid()) continue;

        const pLoc = mob.location;

        let threat = null;
        let fleeRadius = null;

        // =====================================================
        // FIND NEAREST THREAT (ENDER DRAGON)
        // =====================================================
        for (const dragon of dragons) {
            const dLoc = dragon.location;

            const dx = pLoc.x - dLoc.x;
            const dy = pLoc.y - dLoc.y;
            const dz = pLoc.z - dLoc.z;

            const distSq = dx*dx + dy*dy + dz*dz;

            const variant = dragon.getComponent("minecraft:variant")?.value ?? 0;

            // VERY strong radius scaling
            const dragonRadius = BASE_RADIUS_DRAGON + variant * 3;

            if (distSq <= dragonRadius * dragonRadius) {
                threat = dragon;
                fleeRadius = dragonRadius;
                break;
            }
        }

        // =====================================================
        // FIND NEAREST THREAT (COMMANDED WITHER)
        // =====================================================
        if (!threat) {
            for (const wither of withers) {
                const wLoc = wither.location;

                const dx = pLoc.x - wLoc.x;
                const dy = pLoc.y - wLoc.y;
                const dz = pLoc.z - wLoc.z;

                const distSq = dx*dx + dy*dy + dz*dz;

                const variant = wither.getComponent("minecraft:mark_variant")?.value ?? 0;
                const witherRadius = BASE_RADIUS_WITHER + variant * 0.5;

                if (distSq <= witherRadius * witherRadius) {
                    threat = wither;
                    fleeRadius = witherRadius;
                    break;
                }
            }
        }

        if (!threat) continue;

        // =====================================================
        // FLEE VECTOR
        // =====================================================

        const tLoc = threat.location;

        const dx = pLoc.x - tLoc.x;
        const dy = pLoc.y - tLoc.y;
        const dz = pLoc.z - tLoc.z;

        const distSq = dx*dx + dy*dy + dz*dz;
        const mag = Math.sqrt(distSq);
        if (mag === 0) continue;

        let dir = { x: dx / mag, y: 0, z: dz / mag };

        // Unique per-mob noise
        let noise = fleeNoise.get(mob.id);
        if (!noise) {
            noise = {
                x: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH,
                z: (Math.random() - 0.5) * RANDOM_OFFSET_STRENGTH
            };
            fleeNoise.set(mob.id, noise);
        }

        dir.x += noise.x;
        dir.z += noise.z;

        // Chaotic wiggle
        dir.x += (Math.random() - 0.5) * RANDOM_SWAY;
        dir.z += (Math.random() - 0.5) * RANDOM_SWAY;

        // Normalize final flee direction
        const len = Math.sqrt(dir.x*dir.x + dir.z*dir.z);
        dir.x /= len;
        dir.z /= len;

        // =====================================================
        // DYNAMIC FLEE DISTANCE (depends on variant)
        // =====================================================

        let baseFlee =
            FLEE_DISTANCE_MIN + Math.random() * (FLEE_DISTANCE_MAX - FLEE_DISTANCE_MIN);

        let FLEE_DISTANCE = baseFlee;

        // Dragon scaling
        if (threat.typeId === "minecraft:ender_dragon") {
            const variant = threat.getComponent("minecraft:variant")?.value ?? 0;
            FLEE_DISTANCE = baseFlee + variant * 2;
        }

        // Commanded Wither scaling
        if (threat.typeId === "decayed:commanded_wither") {
            const variant = threat.getComponent("minecraft:mark_variant")?.value ?? 0;
            FLEE_DISTANCE = baseFlee + variant * 0.5;
        }

        // =====================================================
        // VERTICAL LOGIC (GROUND MOBS ONLY)
        // =====================================================

        let vertical = GRAVITY_FIX;

        if (!FLYING_MOBS.includes(mob.typeId)) {

            const forward = {
                x: pLoc.x + dir.x * 0.6,
                y: pLoc.y,
                z: pLoc.z + dir.z * 0.6
            };

            const frontBlock = overworld.getBlock(forward);
            const frontAbove = overworld.getBlock({
                x: forward.x,
                y: forward.y + 1,
                z: forward.z
            });

            const isJumpWorthy =
                frontBlock &&
                !NON_SOLID.includes(frontBlock.typeId) &&
                frontAbove &&
                frontAbove.typeId === "minecraft:air";

            if (isJumpWorthy) vertical = 0.35;

            const blockBelow = overworld.getBlock({
                x: pLoc.x,
                y: pLoc.y - 1,
                z: pLoc.z
            });

            if (!blockBelow || blockBelow.typeId === "minecraft:air") {
                vertical = FALL_SPEED;
            }

        } else {
            vertical = 0;
        }

        // =====================================================
        // APPLY MOVEMENT
        // =====================================================
        mob.clearVelocity();
        mob.applyImpulse({
            x: dir.x * BASE_FLEE_STRENGTH,
            y: vertical,
            z: dir.z * BASE_FLEE_STRENGTH
        });

        const yaw = Math.atan2(-dir.x, dir.z) * (180 / Math.PI);
        mob.setRotation({ x: mob.getRotation().x, y: yaw });
    }

}, TICK_RATE);
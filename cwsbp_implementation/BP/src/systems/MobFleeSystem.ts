import { system, Player } from "@minecraft/server";
import { WitherStormModConstants } from "../Constants"
import type { Entity } from "@minecraft/server";
import { dimensions } from "../exports";

system.runInterval(() => {
    const processedMobs = new Set<string>();

    dimensions.forEach(dimension => {
        let storms: Entity[];
        try {
            storms = dimension.getEntities({ families: ["wither_storm_entity"] });
        } catch {
            return;
        }

        if (storms.length === 0) return;

        for (const storm of storms) {
            if (!storm.isValid || storm.getProperty("witherstormmod:is_playing_dead")) continue;

            const stormMark = storm.getComponent("mark_variant")?.value ?? 0;
            // Determine search radius based on storm phase/size
            const threshold = storm.typeId === WitherStormModConstants.MOD_ID + ":wither_storm"
                ? (stormMark < 4 ? 64 : 96)
                : (stormMark >= 4 ? 400 : 256);

            let runningMobs: Entity[];
            try {
                runningMobs = dimension.getEntities({
                    location: storm.location,
                    maxDistance: threshold,
                    families: ["mob"],
                    excludeTypes: [
                        "minecraft:enderman", "minecraft:slime", "minecraft:magma_cube",
                        "minecraft:iron_golem", "minecraft:ravager", "minecraft:ghast",
                        "minecraft:blaze", "minecraft:wither", "minecraft:warden",
                        "minecraft:player"
                    ],
                    excludeFamilies:["block", "wither_storm", "inanimate"],
                    excludeTags: ["absorbed"]
                });
            } catch {
                continue;
            }

            for (const mob of runningMobs) {
                if (!mob.isValid || processedMobs.has(mob.id)) continue;
                // Exclude tamed mobs
                if (mob.getComponent("is_tamed") || !mob.getComponent("type_family")) continue;

                // Skip dead mobs
                const health = mob.getComponent("health");
                if (health && health.currentValue <= 0) continue;

                processedMobs.add(mob.id);

                try {
                    let vx = mob.location.x - storm.location.x;
                    let vz = mob.location.z - storm.location.z;

                    const mag = Math.sqrt(vx * vx + vz * vz);
                    if (mag === 0) continue;

                    vx /= mag;
                    vz /= mag;

                    // Force rotation away from storm every tick
                    // This aligns the vanilla AI pathfinder's walking direction to face away from the storm
                    const yaw = Math.atan2(-vx, vz) * (180 / Math.PI);
                    mob.setRotation({ x: 0, y: yaw });

                    // Only apply flee impulse if mob is on ground or in water
                    // Check if block below is solid
                    const blockBelow = mob.dimension.getBlock({
                        x: Math.floor(mob.location.x),
                        y: Math.floor(mob.location.y - 0.1),
                        z: Math.floor(mob.location.z)
                    });
                    const onGround = mob.isOnGround || (blockBelow && blockBelow.isSolid);
                    const currentBlock = mob.dimension.getBlock(mob.location);
                    const inLiquid = currentBlock?.isLiquid;

                    if (onGround || inLiquid) {
                        // Apply horizontal impulse
                        const speedMultiplier = inLiquid ? 0.02 : 0.08;
                        
                        mob.applyImpulse({
                            x: vx * speedMultiplier,
                            y: inLiquid ? 0.01 : 0, // slight upward push in water to swim
                            z: vz * speedMultiplier
                        });

                        // if there's a solid block in front, apply a jump impulse
                        const forwardPos = {
                            x: Math.round(mob.location.x + vx),
                            y: Math.round(mob.location.y),
                            z: Math.round(mob.location.z + vz)
                        };
                        const blockFront = mob.dimension.getBlock(forwardPos);
                        const blockFrontAbove = mob.dimension.getBlock({
                            x: forwardPos.x,
                            y: forwardPos.y + 1,
                            z: forwardPos.z
                        });

                        if (blockFront && blockFront.isSolid && blockFrontAbove && !blockFrontAbove.isSolid) {
                            const jumpForce = 0.48;
                            mob.applyImpulse({
                                x: vx * speedMultiplier * 2.0,
                                y: jumpForce,
                                z: vz * speedMultiplier * 2.0
                            });
                        }
                    }
                } catch {}
            }
        }
    });
}, 1);

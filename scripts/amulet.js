
import { world, system } from "@minecraft/server";

const AMULET_ITEM = "decayed:amulet";
const WITHER_STORM_FAMILY = "wither_storm";
const PARTICLE_ID = "decayed:blue_glow";

system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        const equipment = player.getComponent("minecraft:equippable");
        if (!equipment) continue;

        const mainHandItem = equipment.getEquipment("Mainhand");

        if (mainHandItem?.typeId === AMULET_ITEM) {
            const witherStorms = player.dimension.getEntities({
                families: [WITHER_STORM_FAMILY],
                location: player.location,
                maxDistance: 150 // Max distance to check for storms
            });

            if (witherStorms.length === 0) {
                continue;
            }

            let closestStorm = null;
            let minDistance = Infinity;

            for (const storm of witherStorms) {
                const pLoc = player.location;
                const sLoc = storm.location;
                const distance = Math.sqrt(Math.pow(pLoc.x - sLoc.x, 2) + Math.pow(pLoc.y - sLoc.y, 2) + Math.pow(pLoc.z - sLoc.z, 2));
                if (distance < minDistance) {
                    minDistance = distance;
                    closestStorm = storm;
                }
            }

            if (closestStorm) {
                // The closer the player, the higher the chance of particles.
                let spawnChance = 0;
                if (minDistance < 100) spawnChance = 0.1;
                if (minDistance < 50) spawnChance = 0.25;
                if (minDistance < 20) spawnChance = 0.5;
                if (minDistance < 10) spawnChance = 1.0;

                if (Math.random() < spawnChance) {
                    // Calculate direction from player's head to the storm's location
                    const headLoc = player.getHeadLocation();
                    const stormLoc = closestStorm.location;
                    let dx = stormLoc.x - headLoc.x;
                    let dy = stormLoc.y - headLoc.y;
                    let dz = stormLoc.z - headLoc.z;
                    const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
                    if (length !== 0) {
                        dx /= length;
                        dy /= length;
                        dz /= length;
                    }
                    const direction = {x: dx, y: dy, z: dz};

                    // Position the particle in front of the player, pointing towards the storm
                    const particlePos = {
                        x: player.getHeadLocation().x + direction.x * 2,
                        y: player.getHeadLocation().y + direction.y * 2,
                        z: player.getHeadLocation().z + direction.z * 2,
                    };

                    player.dimension.spawnParticle(PARTICLE_ID, particlePos);
                }
            }
        }
    }
}, 20); // Runs every second

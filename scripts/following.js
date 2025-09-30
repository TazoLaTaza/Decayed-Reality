import { world, system } from "@minecraft/server";
import { Vec3 } from "./Vec3";

const WANDER_RADIUS = 0.2; // Max wander distance
const ROTATE_RADIUS = 10; // Range within which the armor stand will wander
const FOLLOW_SPEED = 0.15; // Speed for following the player
const ROTATION_SPEED = 5; // Degrees to rotate per tick (lower = slower rotation)
const CHECK_INTERVAL = 5; // Interval to check for player distance (ticks)
const ANGLE_TOLERANCE = 5; // Degrees of tolerance for alignment before following

const armorStandType = "minecraft:armor_stand"; // Armor stand type

// Function to find the nearest player to the entity
function getNearestPlayer(entity) {
    let nearestPlayer = null;
    let nearestDistance = Infinity;

    [...world.getPlayers()].forEach((player) => {
        const eLoc = {
            x: entity.location.x,
            y: entity.location.y,
            z: entity.location.z
        }

        const distance = new Vec3(eLoc).distanceTo(player.location);
        if (distance < nearestDistance) {
            nearestDistance = distance;
            nearestPlayer = player;
        }
    });

    return { player: nearestPlayer, distance: nearestDistance };
}

// Helper function to calculate the angle between two points
function calculateAngle(x1, z1, x2, z2) {
    return (Math.atan2(z2 - z1, x2 - x1) * 180) / Math.PI; // Angle in degrees
}

// Helper function to calculate a point on a circle
function getPointOnCircle(center, radius, angle) {
    const radians = (angle * Math.PI) / 180; // Convert angle to radians
    return {
        x: center.x + Math.cos(radians) * radius,
        y: center.y,
        z: center.z + Math.sin(radians) * radius,
    };
}

// Helper function to adjust the current angle toward a target angle
function adjustAngle(currentAngle, targetAngle, speed) {
    const diff = ((targetAngle - currentAngle + 360) % 360) - 180;
    return currentAngle + Math.sign(diff) * Math.min(Math.abs(diff), speed);
}

// Main logic to control the armor stand behavior
system.runInterval(() => {
    const dimension = world.getDimension("overworld");
    const entities = [...dimension.getEntities()];

    // Filter for armor stands
    const armorStands = entities.filter(
        (entity) => entity.typeId === armorStandType
    );

    armorStands.forEach((armorStand) => {
        const basePosition = armorStand.location; // Base position for wandering
        const { player, distance } = getNearestPlayer(armorStand);

        if (!player) return; // Skip if no player is nearby

        // Initialize facing angle
        if (armorStand.facingAngle === undefined) {
            armorStand.facingAngle = 0; // Default facing angle
        }

        if (distance <= ROTATE_RADIUS) {
            // Player is within range: resume wandering
            const wanderX =
                basePosition.x +
                Math.sin(system.currentTick / 20) * WANDER_RADIUS;
            const wanderZ =
                basePosition.z +
                Math.cos(system.currentTick / 25) * WANDER_RADIUS;

            // Reset facing angle for wandering
            armorStand.facingAngle = 0;

            // Teleport the armor stand in a wandering pattern
            dimension.runCommand(
                `tp @e[type=${armorStandType},name="${armorStand.name}"] ${wanderX} ${basePosition.y} ${wanderZ}`
            );

            // Debugging: Log wandering state
            console.log(`Armor stand wandering at ${wanderX}, ${wanderZ}`);
        } else {
            // Player is outside range: rotate toward the player
            const playerPos = player.location;

            // Calculate the target angle to the player's position
            const targetAngle = calculateAngle(
                basePosition.x,
                basePosition.z,
                playerPos.x,
                playerPos.z
            );

            // Slowly adjust the facing angle toward the target angle
            armorStand.facingAngle = adjustAngle(
                armorStand.facingAngle,
                targetAngle,
                ROTATION_SPEED
            );

            // Calculate the facing coordinates on the circle
            const facingCoords = getPointOnCircle(
                basePosition,
                distance, // Circle radius is the player's distance
                armorStand.facingAngle
            );

            // Use /tp to rotate the armor stand around the circle
            dimension.runCommand(
                `tp @e[type=${armorStandType},name="${armorStand.name}"] ${basePosition.x} ${basePosition.y} ${basePosition.z} facing ${facingCoords.x} ${facingCoords.y} ${facingCoords.z}`
            );

            // Debugging: Log current state
            console.log(
                `Armor stand rotating: Facing angle = ${armorStand.facingAngle}, Target angle = ${targetAngle}`
            );

            // Check if the armor stand is aligned with the player's position
            if (Math.abs(targetAngle - armorStand.facingAngle) < ANGLE_TOLERANCE) {
                // Start following the player
                dimension.runCommand(
                    `tp @s ^^^${FOLLOW_SPEED} facing @p`
                );

                // Debugging: Log following state
                console.log(`Armor stand is following the player.`);
            }
        }
    });
}, CHECK_INTERVAL); // Run every few ticks

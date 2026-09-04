// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { clearScheduledRun, scheduleInterval } from "./core/Scheduler.js";
import { world, system } from "@minecraft/server";
import { cache } from "./clusters/cache.js";
// --- Configuration ---
const rotationSpeed = 0.005; // Increment in radians per tick (internal angle update)
const rotationSpeedDegrees = rotationSpeed * (180 / Math.PI); // For rotation update in degrees
const orbitRadius = 0.2; // Desired horizontal offset from the anchor (in blocks)
const DRIFT_THRESHOLD = 0.05; // Error threshold above which to perform teleport correction (blocks)
const MAX_ERROR_THRESHOLD = 0.5; // If error is very large, assume external movement & reinit
// --- Cache state per entity (keyed by entity.id) ---
const rotatingState = new Map();
// Run every tick; limit to entities of type "decayed:storm_head"
scheduleInterval("rotation","visual",() => {
    // Use centralized cache instead of getEntities every tick
    const entities = cache.stormHeads || [];
    for (const entity of entities) {
        // Retrieve or initialize state for this entity.
        let state = rotatingState.get(entity.id);
        if (!state) {
            // Initialize dynamically: store current location as anchor and start angle at 0.
            state = {
                anchor: { ...entity.location },
                angle: 0, // internal angle (radians) used to drive the orbit
                pitch: entity.getRotation().x, // Keep the initial pitch constant
            };
            rotatingState.set(entity.id, state);
        }
        // Update the internal angle by a fixed increment.
        state.angle += rotationSpeed;
        if (state.angle >= 2 * Math.PI)
            state.angle -= 2 * Math.PI;
        // Compute the expected horizontal (XZ) position along the orbit.
        const expectedX = state.anchor.x + orbitRadius * Math.cos(state.angle);
        const expectedZ = state.anchor.z + orbitRadius * Math.sin(state.angle);
        // Compute error between the current horizontal position and expected position.
        const errorX = expectedX - entity.location.x;
        const errorZ = expectedZ - entity.location.z;
        const errorMagnitude = Math.sqrt(errorX * errorX + errorZ * errorZ);
        // If error is huge, assume external movement and reinitialize the orbit.
        if (errorMagnitude > MAX_ERROR_THRESHOLD) {
            state.anchor = { ...entity.location };
            state.angle = 0;
        }
        // If there is moderate drift, correct via teleport.
        else if (errorMagnitude > DRIFT_THRESHOLD) {
            entity.teleport({ x: expectedX, y: state.anchor.y, z: expectedZ });
        }
        // Otherwise, if drift is minor, gently nudge the entity using an impulse.
        else {
            const correctionFactor = 0.5;
            const impulse = { x: errorX * correctionFactor, y: 0, z: errorZ * correctionFactor };
            entity.applyImpulse(impulse);
        }
        // Update Rotation 
        // We want the entity to face along the tangent of the circular path.
        // The tangent angle is the internal angle plus π/2.
        let desiredYaw = (state.angle + Math.PI / 2) * (180 / Math.PI);
        // Normalize to [0, 360)
        desiredYaw = ((desiredYaw % 360) + 360) % 360;
        // Set the entity's rotation using the cached pitch and the computed yaw.
        entity.setRotation({ x: state.pitch, y: desiredYaw });
    }
}, 1);

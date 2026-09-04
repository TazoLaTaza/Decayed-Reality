import { scheduleInterval } from "./core/Scheduler.js";
import { cache } from "./clusters/cache.js";
const rotationSpeed = 0.005;
const rotationSpeedDegrees = rotationSpeed * (180 / Math.PI);
const orbitRadius = 0.2;
const DRIFT_THRESHOLD = 0.05;
const MAX_ERROR_THRESHOLD = 0.5;
const rotatingState = new Map();
scheduleInterval("rotation", "visual", () => {
    const entities = cache.stormHeads || [];
    for (const entity of entities) {
        let state = rotatingState.get(entity.id);
        if (!state) {
            state = {
                anchor: { ...entity.location },
                angle: 0,
                pitch: entity.getRotation().x,
            };
            rotatingState.set(entity.id, state);
        }
        state.angle += rotationSpeed;
        if (state.angle >= 2 * Math.PI)
            state.angle -= 2 * Math.PI;
        const expectedX = state.anchor.x + orbitRadius * Math.cos(state.angle);
        const expectedZ = state.anchor.z + orbitRadius * Math.sin(state.angle);
        const errorX = expectedX - entity.location.x;
        const errorZ = expectedZ - entity.location.z;
        const errorMagnitude = Math.sqrt(errorX * errorX + errorZ * errorZ);
        if (errorMagnitude > MAX_ERROR_THRESHOLD) {
            state.anchor = { ...entity.location };
            state.angle = 0;
        }
        else if (errorMagnitude > DRIFT_THRESHOLD) {
            entity.teleport({ x: expectedX, y: state.anchor.y, z: expectedZ });
        }
        else {
            const correctionFactor = 0.5;
            const impulse = { x: errorX * correctionFactor, y: 0, z: errorZ * correctionFactor };
            entity.applyImpulse(impulse);
        }
        let desiredYaw = (state.angle + Math.PI / 2) * (180 / Math.PI);
        desiredYaw = ((desiredYaw % 360) + 360) % 360;
        entity.setRotation({ x: state.pitch, y: desiredYaw });
    }
}, 1);

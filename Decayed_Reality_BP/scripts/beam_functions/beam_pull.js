import { reportCaughtError } from "../core/diagnostics.js";
import { mag, sub } from "./beam_math.js";
const valid = (e) => { try {
    return !!e?.isValid;
}
catch (error) {
    reportCaughtError("beam_functions/beam_pull", "return !!e?.isValid at source line 4", error);
    return false;
} };
const entityLoc = (entity) => { try {
    return entity.location;
}
catch (error) {
    reportCaughtError("beam_functions/beam_pull", "return entity.location at source line 5", error);
    return undefined;
} };
const targetLoc = (target) => "typeId" in target ? entityLoc(target) : target;
const clamp = (v, min, max) => v < min ? min : v > max ? max : v;
const impulseTo = (entity, target, strength, strengthY) => {
    const eLoc = entityLoc(entity), tLoc = targetLoc(target);
    if (!eLoc || !tLoc)
        return undefined;
    const direction = sub(tLoc, eLoc);
    const length = mag(direction);
    if (!length || !Number.isFinite(length))
        return undefined;
    direction.x /= length;
    direction.y /= length;
    direction.z /= length;
    return {
        x: direction.x * strength,
        y: strengthY ?? direction.y * strength * 1.2,
        z: direction.z * strength
    };
};
export const pullEntityWithVelocity = (entity, target, strength, strengthY, keepVelocity = false) => {
    if (!valid(entity))
        return;
    if ("typeId" in target && !valid(target))
        return;
    if (!keepVelocity) {
        try {
            entity.clearVelocity();
        }
        catch (error) {
            reportCaughtError("beam_functions/beam_pull", "entity.clearVelocity() at source line 27", error);
        }
    }
    const impulse = impulseTo(entity, target, strength, strengthY);
    if (!impulse)
        return;
    try {
        entity.applyImpulse(impulse);
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_pull", "entity.applyImpulse(impulse) at source line 32", error);
    }
};
export const pullEntitySmooth = (entity, target, strength, strengthY, maxImpulse = 0.18, velocityDamp = 0.45) => {
    if (!valid(entity))
        return;
    if ("typeId" in target && !valid(target))
        return;
    const desired = impulseTo(entity, target, strength, strengthY);
    if (!desired)
        return;
    let velocity = { x: 0, y: 0, z: 0 };
    try {
        velocity = entity.getVelocity();
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_pull", "velocity=entity.getVelocity() at source line 43", error);
    }
    const impulse = {
        x: clamp(desired.x - velocity.x * velocityDamp, -maxImpulse, maxImpulse),
        y: clamp(desired.y - velocity.y * (velocityDamp * 0.65), -maxImpulse, maxImpulse),
        z: clamp(desired.z - velocity.z * velocityDamp, -maxImpulse, maxImpulse)
    };
    try {
        entity.applyImpulse(impulse);
    }
    catch (error) {
        reportCaughtError("beam_functions/beam_pull", "entity.applyImpulse(impulse) at source line 51", error);
    }
};

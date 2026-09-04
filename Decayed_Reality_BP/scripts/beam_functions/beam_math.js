import { norm } from "./beam_loc.js";
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const mul = (v, s) => ({ x: v.x * s, y: v.y * s, z: v.z * s });
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const mag = (v) => Math.hypot(v.x, v.y, v.z);
export const dist = (a, b) => mag(sub(a, b));
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const calculateAngle = (from, to) => Math.atan2(to.z - from.z, to.x - from.x) * 180 / Math.PI;
export const wrapDegrees = (degrees) => {
    let wrapped = degrees % 360;
    if (wrapped >= 180)
        wrapped -= 360;
    if (wrapped < -180)
        wrapped += 360;
    return wrapped;
};
export const adjustAngle = (current, targetAngle, lerpFactor) => {
    const targetYaw = targetAngle - 90;
    return current.y + wrapDegrees(targetYaw - current.y) * lerpFactor;
};
export const isInsideTractorBeam = (entityLoc, headLoc, viewDir, radius, cutoff = 300) => {
    const dir = norm(viewDir);
    const dx = entityLoc.x - headLoc.x, dy = entityLoc.y - headLoc.y, dz = entityLoc.z - headLoc.z;
    let t = dx * dir.x + dy * dir.y + dz * dir.z;
    t = clamp(t, 0, cutoff);
    const closestX = headLoc.x + dir.x * t, closestY = headLoc.y + dir.y * t, closestZ = headLoc.z + dir.z * t;
    const distanceToRay = Math.sqrt((entityLoc.x - closestX) ** 2 + (entityLoc.y - closestY) ** 2 + (entityLoc.z - closestZ) ** 2);
    const distanceFromHead = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const threshold = radius * ((distanceFromHead + 30) * 0.014);
    return distanceToRay <= threshold;
};

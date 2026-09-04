export { sbAdd, sbGet, sbObj, sbSet } from "../core/world.js";
export const norm = (value) => { const length = Math.hypot(value.x, value.y, value.z); return length ? { x: value.x / length, y: value.y / length, z: value.z / length } : { x: 0, y: 0, z: 0 }; };
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const scale = (value, factor) => ({ x: value.x * factor, y: value.y * factor, z: value.z * factor });
export const caretAxesFromForward = (forwardDirection) => {
    const f = norm(forwardDirection), pitch = -Math.asin(f.y), yaw = Math.atan2(f.x, f.z);
    const forward = norm({ x: Math.cos(pitch) * Math.sin(yaw), y: -Math.sin(pitch), z: Math.cos(pitch) * Math.cos(yaw) });
    let right = norm({ x: Math.sin(yaw - Math.PI / 2), y: 0, z: Math.cos(yaw - Math.PI / 2) });
    if (Math.abs(right.x) < 1e-6 && Math.abs(right.y) < 1e-6 && Math.abs(right.z) < 1e-6)
        right = { x: 1, y: 0, z: 0 };
    const up = norm({ x: -Math.sin(pitch) * Math.sin(yaw), y: Math.cos(pitch), z: -Math.sin(pitch) * Math.cos(yaw) });
    return { forward, right, up };
};

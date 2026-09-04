export const clamp = (v, min, max) => v < min ? min : v > max ? max : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap180 = (v) => { v %= 360; if (v > 180)
    v -= 360;
else if (v < -180)
    v += 360; return v; };
export const lerpAngle = (a, b, t) => wrap180(a + wrap180(b - a) * t);
export const halfLifeAlpha = (halfLife, deltaTicks = 1) => 1 - Math.pow(0.5, deltaTicks / Math.max(0.001, halfLife));
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul = (v, s) => ({ x: v.x * s, y: v.y * s, z: v.z * s });
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const mag = (v) => Math.hypot(v.x, v.y, v.z);
export const dist = (a, b) => mag(sub(a, b));
export const distSq = (a, b) => { const d = sub(a, b); return dot(d, d); };
export const normalize = (v) => { const m = mag(v); return !m || !Number.isFinite(m) ? { x: 0, y: 0, z: 1 } : mul(v, 1 / m); };
export const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const hash = (id) => { let h = 2166136261; for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
} return h >>> 0; };
export const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
export const directionFromRotation = (rotation) => {
    const yaw = ((rotation.y ?? 0) * Math.PI) / 180, pitch = ((rotation.x ?? 0) * Math.PI) / 180, cp = Math.cos(pitch);
    return normalize({ x: -Math.sin(yaw) * cp, y: -Math.sin(pitch), z: Math.cos(yaw) * cp });
};
export const rotationFromDirection = (direction) => {
    const d = normalize(direction);
    return { x: Math.asin(-clamp(d.y, -1, 1)) * 180 / Math.PI, y: Math.atan2(-d.x, d.z) * 180 / Math.PI };
};
export const basis = (rotation) => {
    const forward = directionFromRotation(rotation), upRef = Math.abs(forward.y) > .99 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
    const right = normalize(cross(upRef, forward)), up = normalize(cross(forward, right));
    return { forward, up, left: { x: -right.x, y: -right.y, z: -right.z } };
};
export const localToWorld = (origin, rotation, offset) => {
    const b = basis(rotation);
    return {
        x: origin.x + b.left.x * offset[0] + b.up.x * offset[1] + b.forward.x * offset[2],
        y: origin.y + b.left.y * offset[0] + b.up.y * offset[1] + b.forward.y * offset[2],
        z: origin.z + b.left.z * offset[0] + b.up.z * offset[1] + b.forward.z * offset[2]
    };
};
export const lookRotation = (from, to) => {
    const d = sub(to, from), horizontal = Math.hypot(d.x, d.z) || 0.001;
    return { x: -Math.atan2(d.y, horizontal) * 180 / Math.PI, y: Math.atan2(-d.x, d.z) * 180 / Math.PI };
};
export const clampMagnitude = (v, max) => { const m = mag(v); return m > max && m > 0 ? mul(v, max / m) : v; };
export const closestRayT = (point, origin, direction) => dot(sub(point, origin), normalize(direction));
export const pointOnRay = (origin, direction, t) => add(origin, mul(normalize(direction), t));

import type { Vector3 } from "@minecraft/server";

export const clamp = (value: number, min: number, max: number): number =>
    Math.max(min, Math.min(max, value));

const radians = Math.PI / 180;

export const rotateXYZ = (point: Vector3, angles: Vector3): Vector3 => {
    const x = angles.x * radians,
        y = angles.y * radians,
        z = angles.z * radians,
        cx = Math.cos(x),
        sx = Math.sin(x),
        cy = Math.cos(y),
        sy = Math.sin(y),
        cz = Math.cos(z),
        sz = Math.sin(z);
    const a = { x: point.x, y: point.y * cx - point.z * sx, z: point.y * sx + point.z * cx };
    const b = { x: a.x * cy + a.z * sy, y: a.y, z: -a.x * sy + a.z * cy };
    return { x: b.x * cz - b.y * sz, y: b.x * sz + b.y * cz, z: b.z };
};

export const tentacleLocalToWorld = (point: Vector3, rotation: { x: number; y: number }): Vector3 => {
    const pitched = rotateXYZ(point, { x: rotation.x, y: 0, z: 0 }),
        yaw = rotation.y * radians;
    return {
        x: pitched.x * Math.cos(yaw) - pitched.z * Math.sin(yaw),
        y: pitched.y,
        z: pitched.x * Math.sin(yaw) + pitched.z * Math.cos(yaw)
    };
};

export const tentacleWorldToLocal = (point: Vector3, rotation: { x: number; y: number }): Vector3 => {
    const yaw = rotation.y * radians;
    return rotateXYZ(
        {
            x: point.x * Math.cos(yaw) + point.z * Math.sin(yaw),
            y: point.y,
            z: -point.x * Math.sin(yaw) + point.z * Math.cos(yaw)
        },
        { x: -rotation.x, y: 0, z: 0 }
    );
};

export const tentacleDistance = (a: Vector3, b: Vector3): number =>
    Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export const closestTentacleDistalContact = (
    points: readonly Vector3[],
    target: Vector3,
    start = 38
): { point: Vector3; distance: number; segment: number } => {
    let point = points[Math.min(start, points.length - 1)],
        distance = tentacleDistance(point, target),
        segment = Math.min(start, points.length - 1);
    for (let index = start; index < points.length - 1; index++) {
        const a = points[index],
            b = points[index + 1],
            dx = b.x - a.x,
            dy = b.y - a.y,
            dz = b.z - a.z,
            t = clamp(
                ((target.x - a.x) * dx + (target.y - a.y) * dy + (target.z - a.z) * dz) /
                    Math.max(1e-12, dx * dx + dy * dy + dz * dz),
                0,
                1
            ),
            candidate = { x: a.x + dx * t, y: a.y + dy * t, z: a.z + dz * t },
            error = tentacleDistance(candidate, target);
        if (error < distance) {
            point = candidate;
            distance = error;
            segment = index;
        }
    }
    return { point, distance, segment };
};

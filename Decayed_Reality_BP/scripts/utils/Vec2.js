export const Vector3 = {
    fromYawPitch(yaw, pitch) {
        const radYaw = (yaw * Math.PI) / 180;
        const radPitch = (pitch * Math.PI) / 180;
        return {
            x: -Math.sin(radYaw) * Math.cos(radPitch),
            y: -Math.sin(radPitch),
            z: Math.cos(radYaw) * Math.cos(radPitch),
        };
    },
    add(vec1, vec2) {
        return {
            x: vec1.x + vec2.x,
            y: vec1.y + vec2.y,
            z: vec1.z + vec2.z,
        };
    },
    subtract(vec1, vec2) {
        return {
            x: vec1.x - vec2.x,
            y: vec1.y - vec2.y,
            z: vec1.z - vec2.z,
        };
    },
    multiply(vec, scalar) {
        return {
            x: vec.x * scalar,
            y: vec.y * scalar,
            z: vec.z * scalar,
        };
    },
    divide(vec, scalar) {
        return {
            x: vec.x / scalar,
            y: vec.y / scalar,
            z: vec.z / scalar,
        };
    },
    magnitude(vec) {
        return Math.sqrt(vec.x ** 2 + vec.y ** 2 + vec.z ** 2);
    },
    normalize(vec) {
        const mag = this.magnitude(vec);
        if (mag === 0)
            return { x: 0, y: 0, z: 0 };
        return this.divide(vec, mag);
    },
    dot(vec1, vec2) {
        return vec1.x * vec2.x + vec1.y * vec2.y + vec1.z * vec2.z;
    },
    cross(vec1, vec2) {
        return {
            x: vec1.y * vec2.z - vec1.z * vec2.y,
            y: vec1.z * vec2.x - vec1.x * vec2.z,
            z: vec1.x * vec2.y - vec1.y * vec2.x,
        };
    },
    distance(vec1, vec2) {
        return this.magnitude(this.subtract(vec1, vec2));
    },
    equals(vec1, vec2, tolerance = 0.0001) {
        return (Math.abs(vec1.x - vec2.x) < tolerance &&
            Math.abs(vec1.y - vec2.y) < tolerance &&
            Math.abs(vec1.z - vec2.z) < tolerance);
    },
};

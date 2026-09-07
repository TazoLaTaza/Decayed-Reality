import type { Vector3 as MinecraftVector3 } from "@minecraft/server";

interface VectorMath{
    fromYawPitch(yaw:number,pitch:number):MinecraftVector3;
    add(vec1:MinecraftVector3,vec2:MinecraftVector3):MinecraftVector3;
    subtract(vec1:MinecraftVector3,vec2:MinecraftVector3):MinecraftVector3;
    multiply(vec:MinecraftVector3,scalar:number):MinecraftVector3;
    divide(vec:MinecraftVector3,scalar:number):MinecraftVector3;
    magnitude(vec:MinecraftVector3):number;
    normalize(vec:MinecraftVector3):MinecraftVector3;
    dot(vec1:MinecraftVector3,vec2:MinecraftVector3):number;
    cross(vec1:MinecraftVector3,vec2:MinecraftVector3):MinecraftVector3;
    distance(vec1:MinecraftVector3,vec2:MinecraftVector3):number;
    equals(vec1:MinecraftVector3,vec2:MinecraftVector3,tolerance?:number):boolean;
}
export const Vector3:VectorMath = {
    // Create a vector from yaw and pitch (in degrees)
    fromYawPitch(yaw, pitch) {
        const radYaw = (yaw * Math.PI) / 180;
        const radPitch = (pitch * Math.PI) / 180;
        return {
            x: -Math.sin(radYaw) * Math.cos(radPitch),
            y: -Math.sin(radPitch),
            z: Math.cos(radYaw) * Math.cos(radPitch),
        };
    },
    // Add two vectors
    add(vec1, vec2) {
        return {
            x: vec1.x + vec2.x,
            y: vec1.y + vec2.y,
            z: vec1.z + vec2.z,
        };
    },
    // Subtract vec2 from vec1
    subtract(vec1, vec2) {
        return {
            x: vec1.x - vec2.x,
            y: vec1.y - vec2.y,
            z: vec1.z - vec2.z,
        };
    },
    // Multiply a vector by a scalar
    multiply(vec, scalar) {
        return {
            x: vec.x * scalar,
            y: vec.y * scalar,
            z: vec.z * scalar,
        };
    },
    // Divide a vector by a scalar
    divide(vec, scalar) {
        return {
            x: vec.x / scalar,
            y: vec.y / scalar,
            z: vec.z / scalar,
        };
    },
    // Get the magnitude (length) of a vector
    magnitude(vec) {
        return Math.sqrt(vec.x ** 2 + vec.y ** 2 + vec.z ** 2);
    },
    // Normalize a vector to a unit vector
    normalize(vec) {
        const mag = this.magnitude(vec);
        if (mag === 0)
            return { x: 0, y: 0, z: 0 };
        return this.divide(vec, mag);
    },
    // Calculate the dot product of two vectors
    dot(vec1, vec2) {
        return vec1.x * vec2.x + vec1.y * vec2.y + vec1.z * vec2.z;
    },
    // Calculate the cross product of two vectors
    cross(vec1, vec2) {
        return {
            x: vec1.y * vec2.z - vec1.z * vec2.y,
            y: vec1.z * vec2.x - vec1.x * vec2.z,
            z: vec1.x * vec2.y - vec1.y * vec2.x,
        };
    },
    // Calculate the distance between two vectors
    distance(vec1, vec2) {
        return this.magnitude(this.subtract(vec1, vec2));
    },
    // Check if two vectors are approximately equal (with tolerance)
    equals(vec1, vec2, tolerance = 0.0001) {
        return (Math.abs(vec1.x - vec2.x) < tolerance &&
            Math.abs(vec1.y - vec2.y) < tolerance &&
            Math.abs(vec1.z - vec2.z) < tolerance);
    },
};
// this wont be used for now

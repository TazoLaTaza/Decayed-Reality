import type { Vector3 } from "@minecraft/server";

export class Vec3 {
    readonly x:number;
    readonly y:number;
    readonly z:number;
    constructor(vector:Vector3) {
        this.x = vector.x;
        this.y = vector.y;
        this.z = vector.z;
    }
    // Add another vector to this vector
    add(vec:Vector3):Vec3 {
        const result = {
            x: this.x + vec.x,
            y: this.y + vec.y,
            z: this.z + vec.z
        };
        return new Vec3(result);
    }
    // Subtract another vector from this vector
    subtract(vec:Vector3):Vec3 {
        const result = {
            x: this.x - vec.x,
            y: this.y - vec.y,
            z: this.z - vec.z
        };
        return new Vec3(result);
    }
    // Multiply this vector by a scalar value
    multiply(scalar:number):Vec3 {
        const result = {
            x: this.x * scalar,
            y: this.y * scalar,
            z: this.z * scalar
        };
        return new Vec3(result);
    }
    // Divide this vector by a scalar value
    divide(scalar:number):Vec3 {
        if (scalar === 0) {
            throw new Error("Cannot divide by zero");
        }
        const result = {
            x: this.x / scalar,
            y: this.y / scalar,
            z: this.z / scalar
        };
        return new Vec3(result);
    }
    // Calculate the magnitude (length) of the vector
    magnitude():number {
        return Math.sqrt(this.x ** 2 + this.y ** 2 + this.z ** 2);
    }
    // Normalize the vector (make it unit length)
    normalize():Vec3 {
        const length = this.magnitude();
        if (length === 0) {
            return new Vec3({ x: 0, y: 0, z: 0 }); // Return a zero vector if magnitude is zero
        }
        return this.divide(length);
    }
    // Calculate the dot product with another vector
    dot(vec:Vector3):number {
        return this.x * vec.x + this.y * vec.y + this.z * vec.z;
    }
    // Calculate the cross product with another vector
    cross(vec:Vector3):Vec3 {
        const result = {
            x: this.y * vec.z - this.z * vec.y,
            y: this.z * vec.x - this.x * vec.z,
            z: this.x * vec.y - this.y * vec.x
        };
        return new Vec3(result);
    }
    // Calculate the distance between this vector and another vector
    distanceTo(vec:Vector3):number {
        const dx = this.x - vec.x;
        const dy = this.y - vec.y;
        const dz = this.z - vec.z;
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    // Return a string representation of the vector
    toString():string {
        return `Vec3(${this.x}, ${this.y}, ${this.z})`;
    }
    // Static method to create a Vec3 from another Vec3-like object
    static fromObject(obj:Partial<Vector3>):Vec3 {
        const result = {
            x: obj.x ?? 0,
            y: obj.y ?? 0,
            z: obj.z ?? 0
        };
        return new Vec3(result);
    }
}

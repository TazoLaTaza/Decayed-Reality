export class Vec3 {
    constructor(vector) {
        this.x = vector.x;
        this.y = vector.y;
        this.z = vector.z;
    }
    add(vec) {
        const result = {
            x: this.x + vec.x,
            y: this.y + vec.y,
            z: this.z + vec.z
        };
        return new Vec3(result);
    }
    subtract(vec) {
        const result = {
            x: this.x - vec.x,
            y: this.y - vec.y,
            z: this.z - vec.z
        };
        return new Vec3(result);
    }
    multiply(scalar) {
        const result = {
            x: this.x * scalar,
            y: this.y * scalar,
            z: this.z * scalar
        };
        return new Vec3(result);
    }
    divide(scalar) {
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
    magnitude() {
        return Math.sqrt(this.x ** 2 + this.y ** 2 + this.z ** 2);
    }
    normalize() {
        const length = this.magnitude();
        if (length === 0) {
            return new Vec3({ x: 0, y: 0, z: 0 });
        }
        return this.divide(length);
    }
    dot(vec) {
        return this.x * vec.x + this.y * vec.y + this.z * vec.z;
    }
    cross(vec) {
        const result = {
            x: this.y * vec.z - this.z * vec.y,
            y: this.z * vec.x - this.x * vec.z,
            z: this.x * vec.y - this.y * vec.x
        };
        return new Vec3(result);
    }
    distanceTo(vec) {
        const dx = this.x - vec.x;
        const dy = this.y - vec.y;
        const dz = this.z - vec.z;
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    toString() {
        return `Vec3(${this.x}, ${this.y}, ${this.z})`;
    }
    static fromObject(obj) {
        const result = {
            x: obj.x || 0,
            y: obj.y || 0,
            z: obj.z || 0
        };
        return new Vec3(result);
    }
}

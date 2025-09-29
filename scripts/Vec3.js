import { } from "@minecraft/server"


export class Vec3 {
    constructor(x = 0, y = 0, z = 0) {
        this.x = x

        this.y = y

        this.z = z

    }

    // Add another vector to this vector
    add(vec) {
        return new Vec3(this.x + vec.x, this.y + vec.y, this.z + vec.z)

    }

    // Subtract another vector from this vector
    subtract(vec) {
        return new Vec3(this.x - vec.x, this.y - vec.y, this.z - vec.z)

    }

    // Multiply this vector by a scalar value
    multiply(scalar) {
        return new Vec3(this.x * scalar, this.y * scalar, this.z * scalar)

    }

    // Divide this vector by a scalar value
    divide(scalar) {
        if (scalar === 0) {
            throw new Error("Cannot divide by zero")

        }
        return new Vec3(this.x / scalar, this.y / scalar, this.z / scalar)

    }

    // Calculate the magnitude (length) of the vector
    magnitude() {
        return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z)

    }

    // Normalize the vector (make it unit length)
    normalize() {
        const length = this.magnitude()

        if (length === 0) {
            return new Vec3(0, 0, 0)
 // Return a zero vector if magnitude is zero
        }
        return this.divide(length)

    }

    // Calculate the dot product with another vector
    dot(vec) {
        return this.x * vec.x + this.y * vec.y + this.z * vec.z

    }

    // Calculate the cross product with another vector
    cross(vec) {
        return new Vec3(
            this.y * vec.z - this.z * vec.y,
            this.z * vec.x - this.x * vec.z,
            this.x * vec.y - this.y * vec.x
        )

    }

    // Calculate the distance between this vector and another vector
    distanceTo(vec) {
        const dx = this.x - vec.x

        const dy = this.y - vec.y

        const dz = this.z - vec.z

        return Math.sqrt(dx * dx + dy * dy + dz * dz)

    }

    // Return a string representation of the vector
    toString() {
        return `Vec3(${this.x}, ${this.y}, ${this.z})`

    }

    // Static method to create a Vec3 from another Vec3-like object
    static fromObject(obj) {
        return new Vec3(obj.x || 0, obj.y || 0, obj.z || 0)

    }
}

import {
    world, system,
    Entity, Vector3, //VectorXZ, 
    Player, GameMode
} from "@minecraft/server"


/**
 * @author Refracted - Stella 
 * @remarks
 * i am so tired
 * WHERE DID ARTHUR HALLUCINATED THOSE INVALID METHODS FROM OMFG
 * give freedom ~ give me fire ~ give me sleeping ~ or i will die~
 * setVelocity is but a blissful dream~~~~~~
 * 
dunno if this is gonna be used later but yebadabadoo - persom
export class Vector {
    x: number
    y: number
    z: number


    constructor(x: number, y: number, z: number) {
        this.x = x
        this.y = y
        this.z = z
    }

    // Create a vector from two points
    static fromPoints(start: Vector3, end: Vector3): Vector {
        return new Vector(end.x - start.x, end.y - start.y, end.z - start.z)
    }

    // Calculate the length (magnitude) of the vector
    magnitude(): number {
        return Math.sqrt(this.x ** 2 + this.y ** 2 + this.z ** 2)
    }

    // Normalize the vector (convert to unit length)
    normalize(): Vector {
        const length = this.magnitude()
        if (length === 0) return new Vector(0, 0, 0)
        return new Vector(this.x / length, this.y / length, this.z / length)
    }

    // Scale the vector by a given factor
    scale(factor: number): Vector3 {
        return new Vector(this.x * factor, this.y * factor, this.z * factor)
    }

    // Add another vector to this one
    add(vector: Vector3): Vector {
        return new Vector(this.x + vector.x, this.y + vector.y, this.z + vector.z)
    }

    // Calculate dot product with another vector
    dot(vector: Vector3): number {
        return this.x * vector.x + this.y * vector.y + this.z * vector.z
    }

    // Calculate the angle between two vectors (in degrees)
    angleTo(vector: Vector): number {
        const dot = this.dot(vector)
        const magProduct = this.magnitude() * vector.magnitude()
        if (magProduct === 0) return 0
        return Math.acos(dot / magProduct) * (180 / Math.PI)
    }
} */

/**
 * Pulls non-player entities toward a target location using applyImpulse.
 *
 * @param {Entity} entity - The entity to pull.
 * @param {Vector3} target - The target location.
 * @param {number} strength - The magnitude of the impulse.
 */
function pullEntityWithVelocity(entity: Entity, target: Vector3, strength: number = 0.2): void {
    const eLoc = entity.location

    // Calculate direction vector from entity to target
    const direction: Vector3 = {
        x: target.x - eLoc.x,
        y: target.y - eLoc.y,
        z: target.z - eLoc.z
    }

    // Normalize the direction vector
    const length = Math.sqrt(direction.x ** 2 + direction.y ** 2 + direction.z ** 2)
    if (length === 0) return // Prevent division by zero

    direction.x /= length
    direction.y /= length
    direction.z /= length

    // Scale the direction vector by the strength (with a slight boost on Y-axis)
    const impulseVector = {
        x: direction.x * strength,
        y: direction.y * strength * 1.2, // Slightly stronger Y-axis pull
        z: direction.z * strength
    }

    try {
        // Apply the impulse to the entity (WHERE DID ARTHOR GET SETVELOCITY FROM. IT DOES NOT EXIST)
        entity.clearVelocity()
        entity.applyImpulse(impulseVector)
    } catch (error) {
        console.warn(`Failed to apply impulse for ${entity.typeId}: ${error}`)
    }
}


/* Function to pull players using knockback
function pullPlayerWithKnockback(player: Player, target: Vector3, strength: number = 0.3): void {
    const pLoc = player.location

    // Calculate XZ direction
    const dXZ = {
    x:target.x - pLoc.x,
    z:target.z - pLoc.z
    }
    const dy = target.y - pLoc.y

    const length = Math.sqrt(dx * dx + dz * dz)
    if (length === 0) return

    const direction = {
        x: dx / length, // Negative = pull
        z: dz / length
    }

    const verticalStrength = Math.max(0.025, dy * 0.025)

    player.applyKnockback(direction, verticalStrength)
}*/


// Precompute cosine of 6° (threshold for angle within ±6°)
// cos(6°) ≈ 0.99452
const COS_THRESHOLD = Math.cos(6 * Math.PI / 180)

// Cache the overworld dimension outside the interval loop

system.runInterval(() => {
    const overworld = world.getDimension("minecraft:overworld")
    // Get only storm heads of type "minecraftstorymode:storm_head"
    const stormHeads = overworld.getEntities({ type: "decayed:storm_head" })

    stormHeads.forEach(stormHead => {
        // If the storm head has the "sheared" component, skip it.
        if (stormHead.hasComponent("minecraft:is_sheared")) return

        // Cache storm head's current view direction and location
        const viewDir = stormHead.getViewDirection()  // Assume this is normalized
        const sLoc = stormHead.location

        // Get nearby entities (within 60 blocks) once per storm head
        const nearbyEntities = stormHead.dimension.getEntities({
            location: sLoc,
            maxDistance: 60
        })

        nearbyEntities.forEach(entity => {
            // Skip certain entity types from being pulled.
            const type = entity.typeId
            if (
                entity.hasComponent("projectile") || // Skip projectiles yadayada
                type === "minecraft:ender_dragon" ||
                type === "decayed:storm_head"
            ) return


            // Calculate the vector from storm head to entity.
            const eLoc = entity.location
            const dx = eLoc.x - sLoc.x
            const dy = eLoc.y - sLoc.y
            const dz = eLoc.z - sLoc.z

            // Calculate magnitude of the vector.
            const mag = Math.sqrt(dx * dx + dy * dy + dz * dz)
            if (mag === 0) return // Avoid division by zero

            // Normalize the vector and compute the dot product with viewDir.
            const dot = (dx * viewDir.x + dy * viewDir.y + dz * viewDir.z) / mag

            // If the dot product exceeds our threshold, the angle is within ~±6°.
            if (dot > COS_THRESHOLD) {
                // Pull the entity: if it's a player, use teleportation else, use velocity.
                if (entity instanceof Player) {
                    if (entity.getGameMode() === GameMode.creative || entity.getGameMode() === GameMode.spectator) return
                }
                pullEntityWithVelocity(entity, sLoc, 0.2)
            }
        })
    })
}, 1)
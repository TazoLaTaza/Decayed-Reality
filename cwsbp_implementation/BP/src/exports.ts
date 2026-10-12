import { Entity, EquipmentSlot, ItemStack, GameMode, system, world, World, EntityQueryOptions, Block } from "@minecraft/server"
import { WitherStormModConfig } from "./config"
import { WitherStormModConstants } from "./Constants"
import {
    Dimension, VectorXZ, Vector2,
    Player, Vector3
} from "@minecraft/server"
import { clamp } from "./entities/BlockCluster"


// Cache dimensions outside the interval loop
export let dimensions: Dimension[] = []

export const entityMap = new Map<Entity, Entity>()

/**
* @param {number} min
* @param {number} max
*/
export function rangeValue(min: number = 0.8, max: number = 1.2): number {
    return Math.random() * (max - min) + min
}

export function setProperty(entity: Entity | ItemStack | World, id: string, value?: boolean | number | string | Vector3) {
    entity.setDynamicProperty(id, value)
}

export function getProperty(entity: Entity | ItemStack | World, id: string) {
    if (entity instanceof Entity ? entity.isValid : true)
        return entity.getDynamicProperty(id)
}
export function toRadians(degrees: number): number {
    return degrees * Math.PI / 180;
}

export function toDegrees(radians: number): number {
    return radians * 180 / Math.PI;
}
export function wrapDegrees(degrees: number): number {
    let wrapped = degrees % 360;
    if (wrapped >= 180) wrapped -= 360;
    if (wrapped < -180) wrapped += 360;
    return wrapped;
}
export function getCeilingBlock(dimension: Dimension, location: Vector3 | undefined): Block | undefined {
    if (!location) return
    const { x, y, z } = location;

    const blockX = Math.floor(x);
    const blockZ = Math.floor(z);

    const startY = Math.floor(y + 2);

    for (let yy = startY; yy <= 319; yy++) {
        const block = dimension.getBlock({
            x: blockX,
            y: yy,
            z: blockZ
        });

        if (!block)
            break;

        if (!block.isAir) {
            return block;
        }
    }

    return undefined;
}

export function randomizeLocation(dimension: Dimension, location: Vector3, max_attempts = 20, radius: number) {
    for (let attempt = 0; attempt < max_attempts; attempt++) {
        let finalLoc: Vector3
        const attemptedLoc = offsetLocation(location, rangeValue(-radius, radius), rangeValue(-radius / 2, radius / 2), rangeValue(-radius, radius))
        finalLoc = { x: attemptedLoc.x, y: clamp(attemptedLoc.y, dimension.heightRange.min + 1, dimension.heightRange.max) as number, z: attemptedLoc.z }
        if (!dimension.getBlock(finalLoc)?.isAir || !dimension.isChunkLoaded(finalLoc)) continue
        return finalLoc
    }
}
export function isWitherStorm(entity: Entity): boolean {
    return entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "storm" && !entity.getProperty(WitherStormModConstants.MOD_ID + ":death") ? true : false
}
export function relativePosition(
    entity: Entity,
    left = 0,
    up = 0,
    forward = 0
): Vector3 {
    const x = isWitherStorm(entity) ? Math.floor(entity.getRotation().x) : entity.getRotation().x;
    const y = isWitherStorm(entity) ? Math.floor(entity.getRotation().y) : entity.getRotation().y;

    const yaw = toRadians(y);
    const pitch = toRadians(x);

    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);

    // Forward vector
    const fx = -sinYaw * cosPitch;
    const fy = -sinPitch;
    const fz = cosYaw * cosPitch;

    // Left vector
    const lx = -cosYaw;
    const lz = -sinYaw;

    const pos = entity.location;

    return {
        x: pos.x + lx * left + fx * forward,
        y: pos.y + up + fy * forward,
        z: pos.z + lz * left + fz * forward
    };
}
export function offsetLocation(location: Vector3, offsetX: number, offsetY: number, offsetZ: number): Vector3 {
    return { x: location.x + offsetX, y: location.y + offsetY, z: location.z + offsetZ }
}

export function adjustAngle(currentAngle: Vector2, targetAngle: number, lerpFactor: number): number {
    const targetYaw = targetAngle - 90;

    const diff = wrapDegrees(targetYaw - currentAngle.y);

    // Smoothstep easing
    const t = lerpFactor * lerpFactor * (3 - 2 * lerpFactor);

    return currentAngle.y + diff * t;
}

// Helper function to calculate the angle between two points
export function calculateAngle(mainVec: VectorXZ, targetVec: VectorXZ): number {
    return (Math.atan2(targetVec.z - mainVec.z, targetVec.x - mainVec.x) * 180) / Math.PI // Angle in degrees
}
/**
* Pulls entities toward a target location using applyImpulse.
*
* @param entity The entity to pull.
* @param target The target entity or vector, where to be pulled at. If undefined, forces to pull to strengthY when declared.
* @param strength The strength magnitude.
* @param strengthY The strength of the Y vector, replace the previous Y strength when declared.
* @param keepVelocity Self explanatory.
*/
export function pullEntityWithVelocity(entity: Entity, target: Entity | Vector3, strength: number, strengthY: number | undefined, keepVelocity: boolean = true): void {
    if (!entity?.isValid) return
    if (!target) return
    if (target instanceof Entity && !target.isValid) return

    if (keepVelocity === false) entity.clearVelocity()

    const eLoc = entity.location
    let tLoc: Vector3

    let impulseVector: Vector3 = { x: 0, y: strengthY ?? 0, z: 0 }

    if (target) {
        if (target instanceof Entity) tLoc = target.location
        else tLoc = target

        // Calculate direction vector from entity to target
        const direction: Vector3 = vectorLibrary.subtract(tLoc, eLoc)

        // Normalize the direction vector
        const length: number = vectorLibrary.magnitude(direction)
        if (length === 0) return // Prevent division by zero

        for (const key of Object.keys(direction) as (keyof Vector3)[]) {
            direction[key] /= length
        }

        const newPosSum = (key: "x" | "y" | "z"): number => {
            return direction[key] * strength * (key === "y" ? 1.2 : 1)
        }
        // Scale the direction vector by the strength
        impulseVector = { // Apply small movement towards the entity
            x: isNaN(newPosSum("x")) ? 0 : newPosSum("x"), y: strengthY ?? newPosSum("y"), z: newPosSum("z")
        }
    }
    try {
        // Apply the impulse to the entity
        entity.applyImpulse(impulseVector)
    } catch (error) {
        console.warn(`Failed to apply impulse to ${entity.typeId}: ${error}`)
        entity.remove()
    }
}
class VectorLibrary {
    /**
     * Subtracts vec2 from vec1
     */
    subtract(vec1: Vector3, vec2: Vector3): Vector3 {
        const vector = { x: 0, y: 0, z: 0 }
        for (const key of Object.keys(vector) as (keyof Vector3)[]) {
            vector[key] = vec1[key] - vec2[key]
        }
        return vector
    }
    /**
     * Get the magnitude (length) of a vector
     */
    magnitude(vec: Vector3): number {
        let vector: number = 0
        for (const key of Object.keys(vec) as (keyof Vector3)[]) {
            vector += vec[key] ** 2
        }
        return Math.sqrt(vector)
    }
    /**
     * Normalizes the vector (converts it to unit length)
     */
    normalize(vec: Vector3): Vector3 {
        const vector = vec
        const length = this.magnitude(vector)

        if (length === 0) return { x: 0, y: 0, z: 0 }

        for (const key of Object.keys(vector) as (keyof Vector3)[]) {
            vector[key] /= length
        }
        return vector
    }
    /**
     * Calculates the dot product with another vector
     */
    dot(vec1: Vector3, vec2: Vector3): number {
        let vector: number = 0
        for (const key of Object.keys(vec1) as (keyof Vector3)[]) {
            vector += vec1[key] * vec2[key]
        }
        return vector
    }
    /**
     * Calculates the distance between two vectors
     */
    distance(vec1: Vector3, vec2: Vector3): number {
        return this.magnitude(this.subtract(vec1, vec2))
    }
}
export const vectorLibrary = new VectorLibrary()

export function findNearestBlock(dimension: Dimension, center: Vector3, maxRadius: number, type: string): Block | undefined {
    try {
        if (center.y >= dimension.heightRange.max || center.y <= dimension.heightRange.min) return undefined
        const cx = Math.floor(center.x);
        const cy = Math.floor(center.y);
        const cz = Math.floor(center.z);

        for (let r = 0; r <= maxRadius; r++) {

            for (let x = -r; x <= r; x++) {
                for (let y = -r; y <= r; y++) {
                    for (let z = -r; z <= r; z++) {

                        if (
                            Math.abs(x) !== r &&
                            Math.abs(y) !== r &&
                            Math.abs(z) !== r
                        ) continue;

                        const block = dimension.getBlock({
                            x: cx + x,
                            y: cy + y,
                            z: cz + z
                        });

                        if (!block)
                            continue;

                        if (block.typeId == type) {
                            return block;
                        }
                    }
                }
            }
        }

        return undefined;
    } catch { }
}

export function getNearestEntity(entity: Entity, target: Entity | undefined): number {
    if (!entity || !entity.isValid || !target || !target.isValid) return 0
    const eLoc = entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head" ? offsetLocation(entity.location, 0, 0, 0) : entity.location, tLoc = target.location
    let nearestDistance: number = Infinity


    const distance = vectorLibrary.distance(eLoc, tLoc)
    if (distance < nearestDistance) {
        nearestDistance = distance
    }
    return nearestDistance
}

export function makeId(): string {
    let result: string = ""
    const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefjhijklmnopqrstuvwxyz0123456789"
    const charactersLength: number = characters.length
    for (let i = 0; i < 32; i++) {
        result += characters.charAt(Math.floor(Math.random() * charactersLength))
    }
    return result
}

export function findAmulet(player: Player): boolean {
    if (!player) return false
    const inventory = player.getComponent("inventory")?.container
    const equipOff = player.getComponent("equippable")?.getEquipment(EquipmentSlot.Offhand)

    if (equipOff?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) {
        return true
    }

    if (inventory) {
        for (let i = 0; i < inventory.size; i++) {
            const item = inventory.getItem(i)
            if (item?.typeId.startsWith(WitherStormModConstants.MOD_ID + ":amulet")) {
                return true
            }
        }
    }
    return false
}

export const colorKeys = [
    "aqua",
    "green",
    "white",
    "red"
] as const;

export const formatColors: Record<string, string> = {
    aqua: "§b",
    green: "§a",
    white: "§7",
    red: "§c",
    gray: "§7",
    reset: "§r",
    purple: "§d",
    orange: "§6"
};

export function awaitChunkLoad(
    dimension: Dimension,
    location: Vector3,
    checkInterval = 10
): Promise<boolean> {
    return new Promise(resolve => {
        const interval = system.runInterval(() => {
            const loaded = dimension.isChunkLoaded(location);

            if (loaded) {
                system.clearRun(interval);
                resolve(true);
            }
        }, checkInterval);
    });
}
export const consumedObjectsByPhase = {
    "0": 0,
    "1": 100,
    "1.1": 150,
    "1.2": 250,
    "2": 400,
    "2.1": 800,
    "3": 1200,
    "3.1": 2350,
    "3.2": 3500,
    "3.3": 15500,
    "4": 18500,
    "immediate_phase4": 18500,
    "4.5": 97500,
    "5": 195000,
    "5.25": 270700,
    "5.5": 351400,
    "6": 351400,
    "dragon_to_phase6": 351400,
    "6.5": 501400,
    "7": 580800,
    "7.5": 2125000
} as const;

export function getConsumedObjects(phase: string): number {
    return consumedObjectsByPhase[phase as keyof typeof consumedObjectsByPhase] ?? 0;
}
export function alignToMiddle(location: Vector3): Vector3 {
    return { x: Math.floor(location.x) + 0.5, y: location.y, z: Math.floor(location.z) + 0.5 }
}
export const phaseMap = {
    [WitherStormModConstants.MOD_ID + ":wither_storm"]: {
        0: 0,
        1: 1,
        2: 1.1,
        3: 1.2,
        4: 2,
        5: 2.1,
        6: 3,
        7: 3.1,
        8: 3.2,
        9: 3.3,
        10: 4,
        11: 4.5,
        12: 5,
        13: 5.25,
        14: 5.5,
        15: 6,
        16: 6.5,
        17: 7,
        18: 7.5
    },
    [WitherStormModConstants.MOD_ID + ":wither_storm_play_dead"]: {
        5: 6
    },
    "minecraft:ender_dragon": {
        0: 4,
        1: 4.5,
        2: 5,
        3: 5.25,
        4: 5.5,
        5: 6,
        6: 6.5,
        7: 7,
        8: 7.5
    }
} as const;

export function markVariantToPhase(typeId: string, markVariant: number | undefined): number {
    return phaseMap[typeId as keyof typeof phaseMap]?.[markVariant as keyof (typeof phaseMap)[keyof typeof phaseMap]] ?? 0;
}

export function resetStrangle(player: Player) {
    player.inputPermissions.setPermissionCategory(2, true)
    player.removeTag("strangle")
}

export function isPlayerUnderground(player: Player): boolean {
    const { dimension, location } = player
    if (dimension.id === "minecraft:overworld") {
        if (location.y > 62) return false


        let block = dimension.getTopmostBlock(location)
        if (!block) return false


        if (location.y >= block.y) return false

        while ((block?.isAir || block?.isLiquid) && block.y > dimension.heightRange.min) {
            if (location.y >= block.y) return false
            block = block.below()
        }
        return true

    } else return false
}

export function playSound(dimension: Dimension, loc: Vector3, maxDist: number, sound: string, volume: number = 1): void {
    const players = dimension.getPlayers({ location: loc, maxDistance: maxDist });
    players.forEach(player => player.playSound(sound, { volume: volume }));
}
export function getFacing(rotation: number): string {
    let angle = rotation
    if (angle < 0) angle = 360 - Math.abs(angle);
    if ((225 < angle) && (angle <= 315)) {
        return "East";
    } else if ((45 <= angle) && (angle < 135)) {
        return "West";
    } else if ((135 < angle) && (angle <= 225)) {
        return "North";
    } else {
        return "South";
    }
}

export function spread(sourceEntity: Entity): Vector3 | undefined {
    if (!sourceEntity || !sourceEntity.isValid) return;
    const r = rangeValue(0, 32);
    const theta = Math.random() * 2 * Math.PI;
    const x = sourceEntity.location.x + r * Math.cos(theta);
    const z = sourceEntity.location.z + r * Math.sin(theta);
    return sourceEntity.dimension.getTopmostBlock({ x, z });
}

export function raycastEntities(
    host: Entity,
    maxDistance: number,
    radius: number,
    type: string | undefined,
    includeSolidBlocks: boolean,
    direction: Vector3,
    excludeTypes?: string[],
    excludeFamilies?: string[]
): Entity[] {
    const dimension = host.dimension;
    const eye = host.getHeadLocation();

    const query: EntityQueryOptions = {
        location: eye,
        maxDistance,
        excludeFamilies,
        excludeTypes
    };


    if (type) query.type = type;

    const entities = dimension.getEntities(query);

    const ex = eye.x;
    const ey = eye.y;
    const ez = eye.z;

    const dirX = direction.x;
    const dirY = direction.y;
    const dirZ = direction.z;

    const radiusSq = radius * radius;

    let maxDistSq = maxDistance * maxDistance;

    if (includeSolidBlocks) {
        const hit = dimension.getBlockFromRay(eye, direction, {
            maxDistance,
            includeLiquidBlocks: false,
            includePassableBlocks: false
        });

        if (hit) {
            const loc = hit.block.location;

            const bx = loc.x + 0.5 - ex;
            const by = loc.y + 0.5 - ey;
            const bz = loc.z + 0.5 - ez;

            maxDistSq = bx * bx + by * by + bz * bz;
        }
    }

    const result: Entity[] = [];
    const distances: number[] = [];

    for (let i = 0, len = entities.length; i < len; i++) {
        const entity = entities[i];

        const id = entity.typeId;

        if (id.includes("misc")) continue;
        if (entity.getComponent("projectile")) continue;

        const pos = entity.getHeadLocation();

        const vx = pos.x - ex;
        const vy = pos.y - ey;
        const vz = pos.z - ez;

        const t = vx * dirX + vy * dirY + vz * dirZ;

        if (t < 0 || t * t > maxDistSq)
            continue;

        const dx = pos.x - (ex + dirX * t);
        const dy = pos.y - (ey + dirY * t);
        const dz = pos.z - (ez + dirZ * t);

        if (dx * dx + dy * dy + dz * dz > radiusSq)
            continue;

        // insertion sort (usually faster than sorting afterwards)
        let j = result.length;

        while (j > 0 && distances[j - 1] > t) {
            result[j] = result[j - 1];
            distances[j] = distances[j - 1];
            j--;
        }

        result[j] = entity;
        distances[j] = t;
    }

    return result;
}
export function distance(a: Vector3, b: Vector3): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;

    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function spiralPull(entity: Entity, target: Entity, step: number, spiralStrength: number): void {
    const eLoc = entity.location
    const tLoc = target.location

    // Calculate direction vector
    const direction: Vector3 = {
        x: tLoc.x - eLoc.x,
        y: tLoc.y - eLoc.y,
        z: tLoc.z - eLoc.z
    }

    // Normalize direction
    const length = vectorLibrary.magnitude(direction)
    if (length === 0) return

    direction.x /= length
    direction.y /= length
    direction.z /= length

    // Spiral effect: Apply perpendicular offset using simple rotation
    // Rotate vector 90 degrees in the XZ plane for a curve
    const spiralX = -direction.z * spiralStrength
    const spiralZ = direction.x * spiralStrength

    // New position (step forward and spiral offset)
    const newPosition: Vector3 = {
        x: eLoc.x + direction.x * step + spiralX,
        y: eLoc.y + direction.y * step,
        z: eLoc.z + direction.z * step + spiralZ
    }

    entity.teleport(newPosition)
}

export function itemDurabilityDecrease(itemStack: ItemStack, player: Player, decreaseAmount = 1): ItemStack | undefined {
    if (player.getGameMode() === GameMode.Creative) return itemStack;
    const unbreakingLvl = itemStack.getComponent("enchantable")
        ?.getEnchantment("unbreaking")
        ?.level ?? 0;

    const breakChance = 100 / (unbreakingLvl + 1);
    const randomChance = Math.random() * 100;
    if (breakChance < randomChance) return itemStack;

    const durability = itemStack.getComponent("durability");
    if (!durability) return itemStack;

    try {
        durability.damage += decreaseAmount;
        return itemStack;
    } catch (error) {
        system.run(() => {
            player.dimension.playSound("random.break", player.location);
        })
        return undefined;
    }
}

export const phaseTriggers = {
    [WitherStormModConstants.MOD_ID + ":wither_storm"]: [
        { min: 100, max: 150, mark: 0, event: "phase1" },
        { min: 150, max: 250, mark: 1, event: "phase1.1" },
        { min: 250, max: 400, mark: 2, event: "phase1.2" },
        { min: 400, max: 800, mark: 3, event: "phase2" },
        { min: 800, max: 1200, mark: 4, event: "phase2.1" },
        { min: 1200, max: 2350, mark: 5, event: "phase3" },
        { min: 2350, max: 3500, mark: 6, event: "phase3.1" },
        { min: 3550, max: 15500, mark: 7, event: "phase3.2" },
        { min: 15500, max: 18800, mark: 7, event: "phase3.2_finale" },
        { min: 18800, max: 97500, mark: 7, event: "phase4" }
    ],
    "minecraft:ender_dragon": [
        { min: 97500, max: 99500, mark: 0, event: "phase4.5" },
        { min: 195000, max: 270000, mark: 1, event: "phase5" },
        { min: 270000, max: 279700, mark: 2, event: "phase5.25" },
        { min: 351400, max: Infinity, mark: 3, event: "phase5.5" },
        { min: 501400, max: 504400, mark: 5, event: "phase6.5" },
        { min: 580800, max: 584800, mark: 6, event: "phase7" },
        { min: 2125000, max: 2128000, mark: 7, event: "phase7.5" }
    ]
} as const;

export function checkPhaseTriggers(witherStorm: Entity, consumedObjects: number): void {
    if (!witherStorm.isValid) return;
    const markvariant = witherStorm.getComponent("mark_variant")?.value ?? 0;
    const triggers = phaseTriggers[witherStorm.typeId as keyof typeof phaseTriggers];

    if (triggers) {
        const run = () => {
            if (!witherStorm.isValid) return;
            const speed = WitherStormModConfig.evolutionSpeed
            for (const trigger of triggers) {
                const min = trigger.min * speed;
                const max = trigger.max === Infinity ? Infinity : trigger.max * speed
                if (
                    consumedObjects > min &&
                    consumedObjects <= max &&
                    markvariant === trigger.mark
                ) {
                    witherStorm.triggerEvent(trigger.event);
                    break;
                }
            }
        };

        if (witherStorm.typeId === "minecraft:ender_dragon") {
            system.runTimeout(run, 10);
        } else {
            run();
        }
    }
}
